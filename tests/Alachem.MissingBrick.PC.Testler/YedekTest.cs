using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http;

namespace MissingBrick.PC.Testler;

/// <summary>Yedeği PC'ye alma (Yedek.cs, YedekUclari.cs): sahte sunucu, geçici klasör.</summary>
public sealed class YedekTest : IAsyncLifetime
{
    const int Kapi = 24976, PiKapi = 24977; const string Koken = "http://localhost:24976", Anahtar = "by1_abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ";
    static readonly X509Certificate2 Sertifika = SahteSunucu.Sertifika();
    readonly string _ust = Path.Combine(Path.GetTempPath(), "missingbrick-pc-test-" + Guid.NewGuid().ToString("N")); string Kok => Path.Combine(_ust, "MissingBrickPC"); string Klasor => Kok + "-Yedek";
    readonly SortedDictionary<string, byte[]> _pi = new(StringComparer.Ordinal); readonly List<string> _araliklar = []; Func<HttpContext, bool>? _once; int _kes = -1; string? _bozukOzet; SahteSunucu _sunucu = null!; Baglanti _bag = null!;

    public async Task InitializeAsync()
    {
        Directory.CreateDirectory(Kok); File.WriteAllText(Path.Combine(_ust, "kok.pem"), Sertifika.ExportCertificatePem());
        _sunucu = await SahteSunucu.Ac(PiKapi, Sertifika); _sunucu.Ozel = Isle; _bag = new(Ayar());
    }
    public async Task DisposeAsync() { _bag.Dispose(); await _sunucu.DisposeAsync(); Directory.Delete(_ust, true); }
    PcAyar Ayar(string hedef = "https://localhost:24977") => new(Kok, Kapi, SunucuAdresi.Coz(hedef, true), true, Path.Combine(_ust, "kok.pem"));
    Yedek Yeni(PcAyar? a = null) => new(a ?? Ayar(), _bag, new Gunluk(Kok)) { Bekle = TimeSpan.FromMilliseconds(20) };
    async Task<Yedek> Acik() { await Task.CompletedTask; var y = Yeni(); y.Ac(Anahtar, 7); return y; }
    static string Ad(int gun, string ek = "") => $"missingbrick-{new DateTime(2026, 11, 1).AddDays(gun):yyyyMMdd}-031500{ek}.tar.age";
    static string Oz(byte[] b) => Convert.ToHexStringLower(SHA256.HashData(b));
    string[] Dosyalar() => [.. Directory.GetFiles(Klasor).Select(x => Path.GetFileName(x)).Order(StringComparer.Ordinal)];

    string _giris = "", _anahtarGovde = ""; int _girisKodu = 200; bool _yonetici = true; const string _girisYaniti = """{"ok":true}""";

    async Task Isle(HttpContext c)
    {
        if (_once?.Invoke(c) == true) return;
        var yol = c.Request.Path.Value!;
        if (yol == "/api/hesap/giris")
        {
            _giris = await new StreamReader(c.Request.Body).ReadToEndAsync(); c.Response.StatusCode = _girisKodu; if (_girisKodu == 200) c.Response.Headers.Append("Set-Cookie", "__Host-missingbrick_oturum=yeni1; Path=/; Secure; HttpOnly; SameSite=Strict");
            c.Response.ContentType = "application/json"; await c.Response.WriteAsync(_girisYaniti); return;
        }
        if (yol == "/api/hesap/durum") { await c.Response.WriteAsJsonAsync(new { app = "missingbrick", me = new { admin = _yonetici } }); return; }
        if (yol == "/api/listeler") { await c.Response.WriteAsJsonAsync(new { }); return; }
        if (yol == "/api/yedek/anahtar") _anahtarGovde = await new StreamReader(c.Request.Body).ReadToEndAsync();
        if (yol is "/api/yedek/anahtar") { await c.Response.WriteAsJsonAsync(new { no = 7, anahtar = Anahtar }); return; }
        if (yol is "/api/yedek/anahtar-iptal") { await c.Response.WriteAsJsonAsync(new { }); return; }
        if (c.Request.Headers.Authorization != "Bearer " + Anahtar) { c.Response.StatusCode = 401; await c.Response.WriteAsJsonAsync(new { hata = "x", kod = "yedek-anahtar" }); return; }
        if (yol == "/api/yedek/liste")
        {
            await c.Response.WriteAsJsonAsync(new { yedekler = _pi.Reverse().Select(x => new { ad = x.Key, tur = "gece", zaman = DateTime.ParseExact(x.Key.Substring("missingbrick-".Length, 15), "yyyyMMdd-HHmmss", null).ToString("s") + "+03:00", boy = x.Value.Length, sha256 = _bozukOzet ?? Oz(x.Value) }) }); return;
        }
        var b = _pi[yol["/api/yedek/indir/".Length..]]; var bas = 0; _araliklar.Add(c.Request.Headers.Range.ToString());
        if (c.Request.GetTypedHeaders().Range is { } r && c.Request.Headers.IfRange == '"' + Oz(b) + '"') { bas = (int)r.Ranges.Single().From!; c.Response.StatusCode = 206; c.Response.Headers.ContentRange = $"bytes {bas}-{b.Length - 1}/{b.Length}"; }
        c.Response.ContentLength = b.Length - bas;
        if (_kes >= 0) { var n = Math.Min(_kes, b.Length - bas); _kes = -1; await c.Response.Body.WriteAsync(b.AsMemory(bas, n)); await c.Response.Body.FlushAsync(); await Task.Delay(100); c.Abort(); return; }
        await c.Response.Body.WriteAsync(b.AsMemory(bas));
    }

    [Fact]
    public async Task Eksikler_iner_tekrar_inmez_anahtar_acik_yazilmaz()
    {
        _pi[Ad(1)] = RandomNumberGenerator.GetBytes(300_000); _pi[Ad(2, "-elle")] = RandomNumberGenerator.GetBytes(1000);
        await using var y = await Acik(); await y.SimdiAl(); var d = y.Durum(); Assert.Null((string?)d["hata"]); Assert.Equal(new DateTimeOffset(2026, 11, 3, 3, 15, 0, TimeSpan.FromHours(3)), (DateTimeOffset)d["sonYedek"]!);
        Assert.Equal([Ad(1), Ad(2, "-elle")], Dosyalar()); foreach (var (ad, b) in _pi) Assert.Equal(b, File.ReadAllBytes(Path.Combine(Klasor, ad)));
        await y.SimdiAl(); Assert.Equal(2, _araliklar.Count);
        foreach (var f in Directory.GetFiles(Kok)) Assert.DoesNotContain(Anahtar, File.ReadAllText(f)); Assert.DoesNotContain(Anahtar, d.ToJsonString()); Assert.DoesNotContain("by1_", Encoding.Latin1.GetString(Convert.FromBase64String((string)JsonNode.Parse(File.ReadAllText(Path.Combine(Kok, "yedek.json")))!["Anahtar"]!)));
        // Yeniden açılınca sürer; başka sunucuya geçilince anahtar kullanılmaz
        await using var ayni = Yeni(); Assert.True(ayni.Acik); await using var baska = Yeni(Ayar("https://baska.ornek.ts.net")); Assert.False(baska.Acik);
    }

    [Fact]
    public async Task Yarim_indirme_surer()
    {
        var b = _pi[Ad(1)] = RandomNumberGenerator.GetBytes(500_000); _kes = 200_000;
        await using var y = await Acik(); await y.SimdiAl(); Assert.Null((string?)y.Durum()["hata"]); Assert.Equal(b, File.ReadAllBytes(Path.Combine(Klasor, Ad(1)))); Assert.Equal(["", "bytes=200000-"], _araliklar);
        // Uygulama kapanıp açılmış gibi: diskte yarım dosya
        var c = _pi[Ad(2)] = RandomNumberGenerator.GetBytes(400_000); File.WriteAllBytes(Path.Combine(Klasor, Ad(2) + ".yarim"), c[..123_456]);
        await y.SimdiAl(); Assert.Equal(c, File.ReadAllBytes(Path.Combine(Klasor, Ad(2)))); Assert.Equal("bytes=123456-", _araliklar[^1]); Assert.Equal(2, Dosyalar().Length);
    }

    [Fact]
    public async Task Bozuk_ozet_saklanmaz()
    {
        _pi[Ad(1)] = new byte[5000]; _bozukOzet = new string('a', 64); await using var y = await Acik(); await y.SimdiAl(); Assert.Contains("bozuk", (string)y.Durum()["hata"]!); Assert.Empty(Dosyalar()); Assert.Null((string?)y.Durum()["sonYedek"]);
        // Bozuk yarım parça da özette yakalanır, sonraki bakışta baştan iner
        _bozukOzet = null; File.WriteAllBytes(Path.Combine(Klasor, Ad(1) + ".yarim"), Enumerable.Repeat((byte)9, 100).ToArray()); await y.SimdiAl(); Assert.Empty(Dosyalar()); await y.SimdiAl(); Assert.Equal([Ad(1)], Dosyalar()); Assert.Null((string?)y.Durum()["hata"]);
    }

    [Fact]
    public async Task Son_30_kalir_yabanci_dosyaya_dokunulmaz()
    {
        Directory.CreateDirectory(Klasor); string[] yabanci = ["notlar.txt", "missingbrick-20200101-000000.tar", "missingbrick-20200101-000000.tar.age.eski", "kopya missingbrick-20200101-000000.tar.age", "missingbrick-20200101-000000-baska.tar.age", "resim.yarim"];
        foreach (var x in yabanci) File.WriteAllText(Path.Combine(Klasor, x), "x"); Directory.CreateDirectory(Path.Combine(Klasor, "missingbrick-20200101-000001.tar.age"));
        for (var i = 0; i < 28; i++) File.WriteAllText(Path.Combine(Klasor, Ad(i)), "eski"); File.WriteAllText(Path.Combine(Klasor, Ad(0) + ".yarim"), "x");
        for (var i = 20; i < 35; i++) _pi[Ad(i)] = Encoding.ASCII.GetBytes("yeni" + i);
        await using var y = await Acik(); await y.SimdiAl(); Assert.Null((string?)y.Durum()["hata"]);
        Assert.Equal(Enumerable.Range(5, 30).Select(i => Ad(i)).Concat(yabanci).Order(StringComparer.Ordinal), Dosyalar()); Assert.Equal(7, _araliklar.Count); Assert.True(Directory.Exists(Path.Combine(Klasor, "missingbrick-20200101-000001.tar.age")));
        Assert.Equal("eski", File.ReadAllText(Path.Combine(Klasor, Ad(27))));
        // Sunucuda daha eskiler varken 30'un dışındakiler boşuna inmez
        for (var i = 0; i < 5; i++) _pi[Ad(i)] = [1]; await y.SimdiAl(); Assert.Equal(7, _araliklar.Count);
    }

    [Fact]
    public async Task Gecmeyen_anahtar_silinir_yabanci_401_silmez()
    {
        await using var y = await Acik(); _once = c => { c.Response.StatusCode = 401; return true; }; await y.SimdiAl(); Assert.True(y.Acik); Assert.NotNull((string?)y.Durum()["hata"]);
        _once = c => { c.Request.Headers.Authorization = "x"; return false; }; await y.SimdiAl(); Assert.False(y.Acik); Assert.Contains("geçmiyor", (string)y.Durum()["hata"]!); await using var yeni = Yeni(); Assert.False(yeni.Acik);
    }

    [Fact]
    public async Task Yonlendirme_ve_kotu_liste()
    {
        await using var y = await Acik(); _once = c => { c.Response.Redirect("https://localhost:24978/x"); return true; }; await y.SimdiAl(); Assert.NotNull((string?)y.Durum()["hata"]); Assert.False(Directory.Exists(Klasor));
        _once = c => { c.Response.WriteAsync("""{"yedekler":[{"ad":"..\\..\\kotu.tar.age","zaman":"2026-11-01T00:00:00Z","boy":1,"sha256":"aa"}]}""").Wait(); return true; }; await y.SimdiAl(); Assert.Empty(Dosyalar());
    }

    [Fact]
    public async Task Pencere_uclari_anahtari_gostermez()
    {
        _pi[Ad(1)] = new byte[100]; await using var y = Yeni(); await using var i = new Iletici(Ayar(), _bag, new Gunluk(Kok), null, y); await i.AcAsync();
        using var c = new HttpClient(new SocketsHttpHandler { UseProxy = false, UseCookies = false }) { BaseAddress = new(Koken) };
        async Task<(int, string)> Iste(HttpMethod m, string yol, string? g = null, bool koken = true) { using var q = new HttpRequestMessage(m, yol); if (g is not null) q.Content = new StringContent(g, Encoding.UTF8, "application/json"); if (koken) { q.Headers.Add("Origin", Koken); q.Headers.Add("X-Alachem", "1"); } q.Headers.Add("Cookie", "missingbrick_oturum=o1"); using var r = await c.SendAsync(q); return ((int)r.StatusCode, await r.Content.ReadAsStringAsync()); }
        Assert.Equal(403, (await Iste(HttpMethod.Post, "/pc/yedek/ac", """{"parola":"p"}""", false)).Item1); Assert.Equal(400, (await Iste(HttpMethod.Post, "/pc/yedek/ac", "{}")).Item1); Assert.Equal(400, (await Iste(HttpMethod.Post, "/pc/yedek/simdi", "{}")).Item1);
        // Anahtar veren ve yedek indiren uçlar pencereden geçmez
        foreach (var x in new[] { "/api/yedek/anahtar", "/api/Yedek/Anahtar", "/api/yedek/liste", "/api/yedek/indir/" + Ad(1) }) Assert.Equal(404, (await Iste(HttpMethod.Post, x, "{}")).Item1); Assert.Empty(_sunucu.Istekler);
        var (kod, m) = await Iste(HttpMethod.Post, "/pc/yedek/ac", """{"parola":"gizli-parola"}"""); Assert.Equal(200, kod); Assert.DoesNotContain("by1_", m); Assert.True(y.Acik); var g = _sunucu.Istekler.First(); Assert.Contains("missingbrick_oturum=o1", g.Baslik["Cookie"]); Assert.Equal("https://localhost:24977", g.Baslik["Origin"]);
        await y.SimdiAl(); Assert.Equal([Ad(1)], Dosyalar());
        // Sunucu kabul etmezse (yönetici değil) açık kalır
        _once = c => { c.Response.StatusCode = 403; c.Response.WriteAsJsonAsync(new { hata = "Yönetici değil" }).Wait(); return true; }; var (k2, m2) = await Iste(HttpMethod.Post, "/pc/yedek/kapat", "{}"); Assert.Equal(403, k2); Assert.True(y.Acik);
        _once = null; Assert.Equal(200, (await Iste(HttpMethod.Post, "/pc/yedek/kapat", "{}")).Item1); Assert.False(y.Acik); Assert.Equal([Ad(1)], Dosyalar());
        Assert.DoesNotContain("gizli-parola", string.Concat(Directory.GetFiles(Kok).Select(File.ReadAllText)));
    }

    [Fact]
    public async Task Pencere_yarida_kapansa_da_anahtar_sahipsiz_kalmaz()
    {
        await using var y = Yeni(); await using var i = new Iletici(Ayar(), _bag, new Gunluk(Kok), null, y); await i.AcAsync(); _once = c => { if (c.Request.Path == "/api/yedek/anahtar") Thread.Sleep(700); return false; };
        using var c = new HttpClient(new SocketsHttpHandler { UseProxy = false }) { BaseAddress = new(Koken), Timeout = TimeSpan.FromMilliseconds(300) }; using var q = new HttpRequestMessage(HttpMethod.Post, "/pc/yedek/ac") { Content = new StringContent("""{"parola":"p"}""", Encoding.UTF8, "application/json") }; q.Headers.Add("Origin", Koken); q.Headers.Add("X-Alachem", "1");
        await Assert.ThrowsAsync<TaskCanceledException>(() => c.SendAsync(q)); for (var n = 0; n < 60 && !y.Acik; n++) await Task.Delay(50); Assert.True(y.Acik);
    }

    [Fact]
    public async Task Yonetici_girince_yedek_kendiliginden_acilir_kapatilan_bir_daha_acilmaz()
    {
        _pi[Ad(1)] = [1, 2, 3]; var y = Yeni(); var i = new Iletici(Ayar(), _bag, new Gunluk(Kok), null, y); await i.AcAsync(); int Anahtarlar() => _sunucu.Istekler.Count(x => x.Hedef == "/api/yedek/anahtar");
        using var c = new HttpClient(new SocketsHttpHandler { UseProxy = false, UseCookies = false }) { BaseAddress = new(Koken) };
        async Task<(int, string)> Gonder(string yol, string g) { using var q = new HttpRequestMessage(HttpMethod.Post, yol) { Content = new StringContent(g, Encoding.UTF8, "application/json") }; q.Headers.Add("Origin", Koken); q.Headers.Add("X-Alachem", "1"); using var r = await c.SendAsync(q); return ((int)r.StatusCode, await r.Content.ReadAsStringAsync()); }
        async Task Gir(int kod = 200) { Assert.Equal((kod, _girisYaniti), await Gonder("/api/hesap/giris", """{"username":"ada","password":"gizli-parola","remember":true}""")); Assert.Equal("""{"username":"ada","password":"gizli-parola","remember":true}""", _giris); await Task.Delay(400); }
        try
        {
            // Yetkisi olmayan: anahtar istenmez, hata yazılmaz
            _yonetici = false; await Gir(); Assert.False(y.Acik); Assert.Equal(0, Anahtarlar()); Assert.Null((string?)y.Durum()["hata"]); Assert.False(File.Exists(Path.Combine(Kok, "yedek.json")));
            // Yanlış parola: hiçbir şey olmaz
            _yonetici = true; _girisKodu = 400; await Gir(400); Assert.Equal(0, Anahtarlar()); _girisKodu = 200;
            // Sunucu anahtar vermezse (eski sunucu, yetki) giriş yine olur, hata görünmez
            _once = x => { if (x.Request.Path != "/api/yedek/anahtar") return false; x.Response.StatusCode = 403; return true; }; await Gir(); Assert.False(y.Acik); Assert.Null((string?)y.Durum()["hata"]); _once = null;
            await Gir(); for (var n = 0; n < 60 && !(Directory.Exists(Klasor) && Dosyalar().Length == 1); n++) await Task.Delay(50); Assert.True(y.Acik); Assert.Equal([Ad(1)], Dosyalar());
            var a = _sunucu.Istekler.Last(x => x.Hedef == "/api/yedek/anahtar"); Assert.Equal("__Host-missingbrick_oturum=yeni1; missingbrick_oturum=yeni1", a.Baslik["Cookie"]); Assert.Equal("https://localhost:24977", a.Baslik["Origin"]); Assert.Contains("gizli-parola", _anahtarGovde);
            var once = Anahtarlar(); await Gir(); Assert.Equal(once, Anahtarlar());   // açıkken yeniden anahtar alınmaz
            Assert.Equal(200, (await Gonder("/pc/yedek/kapat", "{}")).Item1); await Gir(); Assert.False(y.Acik); Assert.Equal(once, Anahtarlar());
            Assert.DoesNotContain("gizli-parola", string.Concat(Directory.GetFiles(Kok).Select(File.ReadAllText)));
        }
        finally { await i.DisposeAsync(); await y.DisposeAsync(); }
        // Karar dosyada kalır: program yeniden açılınca da, adres değişince de, eski sürümün dosyasında da
        await using (var z = Yeni()) Assert.False(z.KendiAcilir); await using (var z = Yeni(Ayar("https://baska.ornek.ts.net"))) Assert.False(z.KendiAcilir);
        var yol = Path.Combine(Kok, "yedek.json"); var j = JsonNode.Parse(File.ReadAllText(yol))!.AsObject(); Assert.True((bool)j["Kapatildi"]!); j.Remove("Kapatildi"); File.WriteAllText(yol, j.ToJsonString());
        await using (var z = Yeni()) { Assert.False(z.KendiAcilir); z.Ac(Anahtar, 7); Assert.True(z.Acik); } await using (var z = Yeni()) Assert.True(z.Acik);
        File.Delete(yol); await using (var z = Yeni()) Assert.True(z.KendiAcilir);
    }

    [Fact]
    public async Task Baglanti_geri_gelince_bir_kez_bakar_art_arda_kopmada_yormaz()
    {
        _pi[Ad(1)] = [1]; int Bakis() => _sunucu.Istekler.Count(x => x.Hedef == "/api/yedek/liste"); async Task Bekle(int n) { for (var i = 0; i < 100 && Bakis() < n; i++) await Task.Delay(50); Assert.Equal(n, Bakis()); }
        await using var y = new Yedek(Ayar(), _bag, new Gunluk(Kok)) { EnSik = TimeSpan.FromSeconds(2) }; y.Ac(Anahtar, 7); y.Basla(); await Bekle(1); File.WriteAllText(Path.Combine(Klasor, Ad(1)), "duran");
        await using var i = new Iletici(Ayar(), _bag, new Gunluk(Kok), null, y); await i.AcAsync(); using var c = new HttpClient(new SocketsHttpHandler { UseProxy = false }) { BaseAddress = new(Koken) };
        // Kopma yokken istekler bakışı öne almaz; art arda üç kopma süre dolunca tek bakış olur
        await c.GetAsync("/api/listeler"); var kapali = false; _once = x => { if (!kapali || x.Request.Path.StartsWithSegments("/api/yedek")) return false; x.Response.StatusCode = 502; return true; };
        _pi[Ad(2)] = [2]; for (var n = 0; n < 3; n++) { kapali = true; using (var r = await c.GetAsync("/api/listeler")) Assert.Equal(502, (int)r.StatusCode); kapali = false; using (await c.GetAsync("/api/listeler")) { } }
        Assert.Equal(1, Bakis()); await Bekle(2); for (var n = 0; n < 40 && Dosyalar().Length < 2; n++) await Task.Delay(50); await Task.Delay(2500); Assert.Equal(2, Bakis());
        Assert.Equal([Ad(1), Ad(2)], Dosyalar()); Assert.Equal("duran", File.ReadAllText(Path.Combine(Klasor, Ad(1))));   // yeni yedek eskinin üstüne yazmaz
    }

    [Fact]
    public async Task Basla_acilista_bakar_hemen_yeniden_acilinca_beklenir()
    {
        _pi[Ad(1)] = [1]; int Bakis() => _sunucu.Istekler.Count(x => x.Hedef == "/api/yedek/liste");
        await using (var y = await Acik()) { y.Basla(); for (var i = 0; i < 100 && y.Durum()["sonBakis"] is null; i++) await Task.Delay(50); Assert.Equal(1, Bakis()); }
        // Hemen yeniden açılan uygulama 5 dakika dolmadan bakmaz; sonra saati beklemeden bakar
        await using (var y = Yeni()) { y.Basla(); await Task.Delay(500); Assert.Equal(1, Bakis()); }
        await using (var y = new Yedek(Ayar(), _bag, new Gunluk(Kok)) { EnSik = TimeSpan.FromMilliseconds(1) }) { y.Basla(); for (var i = 0; i < 100 && Bakis() < 2; i++) await Task.Delay(50); Assert.Equal(2, Bakis()); }
    }

    [Fact]
    public async Task Eski_yedek_isareti()
    {
        _pi["missingbrick-20200101-031500.tar.age"] = [1]; await using var y = await Acik(); Assert.False((bool)y.Durum()["eski"]!); await y.SimdiAl(); Assert.True((bool)y.Durum()["eski"]!);
        _pi[$"missingbrick-{DateTime.UtcNow.AddHours(3).AddDays(-1):yyyyMMdd-HHmmss}.tar.age"] = [2]; await y.SimdiAl(); Assert.False((bool)y.Durum()["eski"]!); y.Kapat(); Assert.False((bool)y.Durum()["eski"]!);
    }
}
