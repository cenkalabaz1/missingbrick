using System.Diagnostics;
using System.Net;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http;
using Alachem.MissingBrick.Paket;

namespace MissingBrick.PC.Testler;

public sealed class IleticiTest : IAsyncLifetime
{
    const int Kapi = 24970, PiKapi = 24971; const string Koken = "http://localhost:24970";
    static readonly X509Certificate2 Iyi = SahteSunucu.Sertifika();
    readonly string _kok = Path.Combine(Path.GetTempPath(), "missingbrick-pc-test-" + Guid.NewGuid().ToString("N"));
    readonly List<IAsyncDisposable> _acik = []; readonly List<IDisposable> _kapat = []; int _ayarAcildi;
    readonly HttpClient _i = new(new SocketsHttpHandler { UseProxy = false, UseCookies = false, AllowAutoRedirect = false }) { BaseAddress = new(Koken), Timeout = TimeSpan.FromSeconds(30) };

    public Task InitializeAsync() { Directory.CreateDirectory(_kok); return Task.CompletedTask; }
    public async Task DisposeAsync() { _i.Dispose(); foreach (var a in _acik) await a.DisposeAsync(); foreach (var k in _kapat) k.Dispose(); Directory.Delete(_kok, true); }

    async Task<SahteSunucu> Pi(X509Certificate2? s = null, int kapi = PiKapi) { var p = await SahteSunucu.Ac(kapi, s ?? Iyi); _acik.Add(p); return p; }
    async Task Iletici(string? hedef = "https://localhost:24971", X509Certificate2? kok = null, bool guven = true, Sinirlar? sinir = null, Func<string?>? eksik = null)
    {
        var pem = Path.Combine(_kok, "kok.pem"); File.WriteAllText(pem, (kok ?? Iyi).ExportCertificatePem());
        var ayar = new PcAyar(_kok, Kapi, hedef is null ? null : SunucuAdresi.Coz(hedef, true), true, guven ? pem : null);
        var bag = new Baglanti(ayar, sinir, eksik); var i = new Iletici(ayar, bag, new Gunluk(_kok), () => _ayarAcildi++); await i.AcAsync(); _acik.Insert(0, i); _kapat.Add(bag);
    }
    static HttpRequestMessage Istek(HttpMethod y, string yol, HttpContent? g = null, string? koken = Koken, params (string, string)[] ek)
    {
        var m = new HttpRequestMessage(y, yol) { Content = g }; if (koken is not null) m.Headers.Add("Origin", koken);
        if (y != HttpMethod.Get) m.Headers.Add("X-Alachem", "1"); foreach (var (a, d) in ek) m.Headers.TryAddWithoutValidation(a, d); return m;
    }
    async Task<(int Kod, JsonObject J)> Al(HttpRequestMessage m) { using var r = await _i.SendAsync(m); var s = await r.Content.ReadAsStringAsync(); return ((int)r.StatusCode, s.StartsWith('{') ? (JsonObject)JsonNode.Parse(s)! : []); }
    async Task<string> Durum() => (string)(await Al(Istek(HttpMethod.Get, "/pc/durum"))).J["durum"]!;

    [Fact] public async Task GirisCerezi_CevrilirVeGeriGider()
    {
        var pi = await Pi(); await Iletici();
        using var r = await _i.SendAsync(Istek(HttpMethod.Post, "/api/hesap/giris", new StringContent("{}", Encoding.UTF8, "application/json")));
        var c = Assert.Single(r.Headers.GetValues("Set-Cookie"));
        Assert.StartsWith("missingbrick_oturum=abc%2B123;", c); Assert.Contains("httponly", c); Assert.Contains("samesite=strict", c); Assert.Contains("max-age=2592000", c); Assert.DoesNotContain("secure", c);
        Assert.False(r.Headers.Contains("Access-Control-Allow-Origin")); Assert.False(r.Headers.Contains("Server")); Assert.Equal("nosniff", r.Headers.GetValues("X-Content-Type-Options").Single());
        await Al(Istek(HttpMethod.Get, "/api/listeler?x=1", null, Koken, ("Cookie", "baska=9; missingbrick_oturum=abc%2B123"), ("Authorization", "Bearer x"), ("X-Forwarded-For", "1.2.3.4"), ("Tailscale-User-Login", "a@b"), ("Forwarded", "for=1")));
        var g = pi.Istekler.Last(); Assert.Equal("/api/listeler?x=1", g.Hedef);
        Assert.Equal("__Host-missingbrick_oturum=abc%2B123; missingbrick_oturum=abc%2B123", g.Baslik["Cookie"]);
        Assert.Equal("localhost:24971", g.Baslik["Host"]); Assert.Equal("https://localhost:24971", g.Baslik["Origin"]); Assert.Equal(Surum.Bu, g.Baslik["X-MissingBrick-Surum"]);
        foreach (var x in new[] { "Authorization", "X-Forwarded-For", "Tailscale-User-Login", "Forwarded", "traceparent" }) Assert.False(g.Baslik.ContainsKey(x), x);
    }

    [Fact] public async Task Kitapcik_YalnizKendiKlasoru()
    {
        const string S = "https://www.lego.com/tr-tr/service/building-instructions/42160";
        Assert.Equal("42160", Kitapcik.SetNo(S)); Assert.Equal("42160", Kitapcik.SetNo(S + "?age-gate=grown_up"));
        foreach (var u in new[] { "http" + S[5..], S.Replace("lego.com", "lego.com.kotu.net"), S.Replace("www.lego", "kotulego"), S.Replace("https://", "https://a@"), S + "/../x", "https://www.lego.com/tr-tr/" }) Assert.Null(Kitapcik.SetNo(u));
        Assert.True(Kitapcik.LegoPdf("https://assets.prod.dbix.i.lego.com/pdf/42160/6499548.pdf")); Assert.False(Kitapcik.LegoPdf("https://kotu.net/6499548.pdf"));
        Assert.Equal("42160-6499548.pdf", Kitapcik.Ad("42160", "https://a.lego.com/pdf/6499548.pdf"));
        await Iletici(null); var k = Directory.CreateDirectory(Kitapcik.Klasor(_kok)).FullName;
        File.WriteAllText(Path.Combine(_kok, "gizli.pdf"), "x"); File.WriteAllText(Path.Combine(k, "42160-1.pdf"), "%PDF-a"); File.WriteAllText(Path.Combine(k, "42160-2.pdf.yarim"), "x"); File.WriteAllText(Path.Combine(k, "4216-1.pdf"), "%PDF-b");
        var (kod, j) = await Al(Istek(HttpMethod.Get, "/pc/kitapcik?set=42160")); Assert.Equal(200, kod); Assert.Equal("42160-1.pdf", (string)Assert.Single(j["dosyalar"]!.AsArray())!["ad"]!);
        Assert.Equal("%PDF-a", await _i.GetStringAsync("/pc/kitapcik/dosya?ad=42160-1.pdf"));
        foreach (var a in new[] { "..%2Fgizli.pdf", "..%5Cgizli.pdf", "42160-2.pdf.yarim", "42160-9.pdf" }) Assert.Equal(404, (await Al(Istek(HttpMethod.Get, "/pc/kitapcik/dosya?ad=" + a))).Kod);
        Assert.Equal(403, (await Al(Istek(HttpMethod.Post, "/pc/kitapcik/sil?set=42160", null, "http://kotu.net"))).Kod);
        Assert.Empty((await Al(Istek(HttpMethod.Get, "/pc/kitapcik?set=*"))).J["dosyalar"]!.AsArray());
        Assert.Equal(200, (await Al(Istek(HttpMethod.Post, "/pc/kitapcik/sil?set=42160"))).Kod); Assert.False(File.Exists(Path.Combine(k, "42160-1.pdf"))); Assert.True(File.Exists(Path.Combine(k, "4216-1.pdf")));
    }

    [Fact] public async Task SifremiUnuttum_SunucuyaGecer_EskiVeKapaliSunucuAnlasilir()
    {
        var pi = await Pi(); string govde = ""; var kod = 200; await Iletici();
        pi.Ozel = async c => { govde = await new StreamReader(c.Request.Body).ReadToEndAsync(); c.Response.StatusCode = kod; await c.Response.WriteAsJsonAsync(new { ok = kod == 200 }); };
        StringContent G() => new("{\"username\":\"ada\"}", Encoding.UTF8, "application/json");
        foreach (var y in new[] { "/api/sifre/unuttum", "/api/sifre/yenile" }) { govde = ""; Assert.Equal(200, (await Al(Istek(HttpMethod.Post, y, G()))).Kod); Assert.Equal((y, "{\"username\":\"ada\"}"), (pi.Istekler.Last().Hedef, govde)); }
        Assert.Equal(403, (await Al(Istek(HttpMethod.Post, "/api/sifre/unuttum", G(), "https://kotu.net"))).Kod);
        foreach (var k in new[] { 401, 404 }) { kod = k; Assert.Equal(k, (await Al(Istek(HttpMethod.Post, "/api/sifre/unuttum", G()))).Kod); }   // arayüz "Sunucunun güncellenmesi gerekiyor." der
        await pi.DisposeAsync(); _acik.Remove(pi); var (sonKod, j) = await Al(Istek(HttpMethod.Post, "/api/sifre/unuttum", G())); Assert.Equal(502, sonKod); Assert.NotEmpty((string)j["error"]!);
    }

    [Fact] public async Task CikisCerezi_Siler() { await Task.CompletedTask; Assert.Contains("expires=Thu, 01 Jan 1970", Iletici_Cevir("__Host-missingbrick_oturum=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/")); Assert.Null(MissingBrick.PC.Iletici.CerezCevir("baska=1; path=/")); }
    static string Iletici_Cevir(string s) => MissingBrick.PC.Iletici.CerezCevir(s)!;

    [Fact] public async Task BuyukYanitVeGovde()
    {
        await Pi(); await Iletici(sinir: new() { Istek = 151L << 20 });
        var b = await _i.GetByteArrayAsync("/api/buyuk"); Assert.Equal(40 << 20, b.Length); Assert.All(new[] { b[0], b[^1] }, x => Assert.Equal(7, x));
        using var r = await _i.SendAsync(Istek(HttpMethod.Post, "/api/yansit", new ByteArrayContent(new byte[60 << 20]))); Assert.Equal((60 << 20).ToString(), await r.Content.ReadAsStringAsync());
        Assert.Equal(413, (await Al(Istek(HttpMethod.Post, "/api/yansit", new ByteArrayContent(new byte[152 << 20])))).Kod);
        // PC paketi bu sınırın dışındadır; yalnız o yol ve PUT
        Assert.NotEqual(413, (await Al(Istek(HttpMethod.Put, "/api/pc/paket", new ByteArrayContent(new byte[152 << 20])))).Kod);
        Assert.Equal(413, (await Al(Istek(HttpMethod.Post, "/api/pc/paket", new ByteArrayContent(new byte[152 << 20])))).Kod);
        // Boyu söylenmeyen büyük gövde de sınırda kesilir
        var parca = Istek(HttpMethod.Post, "/api/yansit", new StreamContent(new MemoryStream(new byte[152 << 20]))); parca.Headers.TransferEncodingChunked = true;
        try { Assert.Equal(413, (await Al(parca)).Kod); } catch (HttpRequestException) { } // sunucu yüklemeyi yarıda kapatabilir
    }

    [Fact] public async Task YanitSiniriVeYarimYanit()
    {
        await Pi(); await Iletici(sinir: new() { Yanit = 1 << 20 });
        Assert.Equal(502, (await Al(Istek(HttpMethod.Get, "/api/buyuk"))).Kod);
        await Assert.ThrowsAnyAsync<HttpRequestException>(() => _i.GetStringAsync("/api/yarim"));
    }

    [Fact] public async Task CanliBaglanti_GecikmezVeIkiYandaKapanir()
    {
        var pi = await Pi(); await Iletici();
        var s = Stopwatch.StartNew(); var r = await _i.SendAsync(Istek(HttpMethod.Get, "/api/canli"), HttpCompletionOption.ResponseHeadersRead);
        Assert.True(s.ElapsedMilliseconds < 290, "başlık bekledi: " + s.ElapsedMilliseconds); Assert.Equal("text/event-stream", r.Content.Headers.ContentType!.MediaType);
        using (var o = new StreamReader(await r.Content.ReadAsStreamAsync()))
        {
            var g = new List<long>(); while (g.Count < 5) if (await o.ReadLineAsync() is { Length: > 0 } x) g.Add(DateTimeOffset.Now.ToUnixTimeMilliseconds() - long.Parse(x.Split(' ')[2]));
            Assert.True(g.Order().ElementAt(2) < 150, "gecikme " + string.Join(' ', g));   // ortanca: yavaş makinede tek takılma testi düşürmez, biriktirme düşürür
        }
        r.Dispose(); await pi.CanliBitti.Task.WaitAsync(TimeSpan.FromSeconds(5));
    }

    [Fact] public async Task CanliBaglanti_PiGidinceKapanir_GeriGelinceCalisir()
    {
        var pi = await Pi(); await Iletici(); Assert.Equal("bagli", await Durum());
        using var r = await _i.SendAsync(Istek(HttpMethod.Get, "/api/canli"), HttpCompletionOption.ResponseHeadersRead); using var g = await r.Content.ReadAsStreamAsync(); Assert.True(await g.ReadAsync(new byte[10]) > 0);
        await pi.DisposeAsync(); _acik.Remove(pi);
        await Assert.ThrowsAnyAsync<IOException>(async () => { var b = new byte[4096]; using var sure = new CancellationTokenSource(8000); while (await g.ReadAsync(b, sure.Token) > 0) { } });
        var (kod, j) = await Al(Istek(HttpMethod.Get, "/api/ayar")); Assert.Equal(502, kod); Assert.Equal("yanit-yok", (string)j["kod"]!); Assert.NotEqual("", (string)j["error"]!);
        Assert.Equal(200, (await Al(Istek(HttpMethod.Get, "/"))).Kod); // arayüz yine açılır
        await Pi(); Assert.Equal(404, (await Al(Istek(HttpMethod.Get, "/api/ayar"))).Kod); await Task.Delay(2100); Assert.Equal("bagli", await Durum());
    }

    [Fact] public async Task CanliBaglanti_SessizKalincaKapanir()
    {
        var pi = await Pi(); pi.Ozel = async c => { c.Response.ContentType = "text/event-stream"; await c.Response.Body.FlushAsync(); await Task.Delay(-1, c.RequestAborted).ContinueWith(_ => { }); };
        await Iletici(sinir: new() { Canli = TimeSpan.FromSeconds(1) });
        using var r = await _i.SendAsync(Istek(HttpMethod.Get, "/api/canli"), HttpCompletionOption.ResponseHeadersRead);
        await Assert.ThrowsAnyAsync<IOException>(async () => { using var g = await r.Content.ReadAsStreamAsync(); await g.ReadAsync(new byte[10]).AsTask().WaitAsync(TimeSpan.FromSeconds(5)); });
    }

    [Fact] public async Task YanitVermeyenSunucu_SureDolar()
    {
        var pi = await Pi(); pi.Ozel = c => Task.Delay(-1, c.RequestAborted).ContinueWith(_ => { }); await Iletici(sinir: new() { Hareketsiz = TimeSpan.FromSeconds(1) });
        var (kod, j) = await Al(Istek(HttpMethod.Get, "/api/ayar")); Assert.Equal((502, "yanit-yok"), (kod, (string)j["kod"]!));
    }

    [Theory] [InlineData("guvenilmeyen")] [InlineData("yanlis-ad")] [InlineData("suresi-gecmis")]
    public async Task KotuSertifika_Reddedilir(string tur)
    {
        var s = tur switch { "yanlis-ad" => SahteSunucu.Sertifika("baska.ornek.ts.net"), "suresi-gecmis" => SahteSunucu.Sertifika(gun: -1), _ => Iyi };
        var pi = await Pi(s); await Iletici(kok: s, guven: tur != "guvenilmeyen");
        var (kod, j) = await Al(Istek(HttpMethod.Get, "/api/ayar")); Assert.Equal((502, "sertifika"), (kod, (string)j["kod"]!)); Assert.Equal("sertifika", await Durum()); Assert.Empty(pi.Istekler);
    }

    [Fact] public async Task GelistirmeKoku_YalnizLocalhostIcin()
    {
        await Task.CompletedTask; using var b = new Baglanti(new PcAyar(_kok, Kapi, SunucuAdresi.Coz("https://a.b.ts.net"), true, Path.Combine(_kok, "olmayan.pem"))); // dosya hiç okunmaz, yoksa hata verirdi
        Assert.NotNull(b.Istemci);
    }

    [Theory]
    [InlineData("GET", "Host", "baska.ornek:24970")] [InlineData("GET", "Host", "127.0.0.1:24970")] [InlineData("GET", "Origin", "http://localhost:3000")] [InlineData("GET", "Origin", "null")]
    [InlineData("GET", "Sec-Fetch-Site", "cross-site")] [InlineData("GET", "Sec-Fetch-Site", "same-site")] [InlineData("POST", "Origin", "https://localhost:24971")] [InlineData("POST", "Origin", null)] [InlineData("POST", "X-Alachem", null)]
    public async Task YabanciIstek_Reddedilir(string yontem, string ad, string? deger)
    {
        var pi = await Pi(); await Iletici();
        foreach (var yol in new[] { "/api/ayar", "/pc/ayar" })
        {
            var m = Istek(new(yontem), yol); m.Headers.Remove(ad); if (deger is not null) m.Headers.TryAddWithoutValidation(ad, deger);
            Assert.Equal(403, (await Al(m)).Kod);
        }
        Assert.Empty(pi.Istekler); Assert.Equal(0, _ayarAcildi);
    }

    [Theory]
    [InlineData("/API/projects")] [InlineData("/resim/x")] [InlineData("/panel.html")] [InlineData("/static/giris.html")] [InlineData("/pc/yedek")]
    [InlineData("/api/../yapi")] [InlineData("/api/%2e%2e/yapi")] [InlineData("/api/x%2f..%2fy")] [InlineData("/api//aile")] [InlineData("/api/./aile")] [InlineData("/api/a\\b")] [InlineData("/api/")] [InlineData("/pc/baska")] [InlineData("/ayar.json")]
    [InlineData("//baska.ornek/api/x")] [InlineData("http://baska.ornek/api/x")] [InlineData("/api/x@baska.ornek")] [InlineData("/api/%61ile")]
    public async Task IzinsizYol_Gitmez(string yol)
    {
        var pi = await Pi(); await Iletici(); Assert.InRange(await Ham(yol), 400, 404); Assert.Empty(pi.Istekler);
    }
    // HttpClient adresi düzeltir; olduğu gibi gitmesi için elle yazılır
    static async Task<int> Ham(string yol)
    {
        using var t = new System.Net.Sockets.TcpClient(); await t.ConnectAsync(IPAddress.Loopback, Kapi); var s = t.GetStream();
        await s.WriteAsync(Encoding.ASCII.GetBytes($"GET {yol} HTTP/1.1\r\nHost: localhost:{Kapi}\r\nConnection: close\r\n\r\n")); return int.Parse((await new StreamReader(s).ReadLineAsync())!.Split(' ')[1]);
    }

    [Theory] [InlineData("/api/projects")] [InlineData("/pages/3?project=ab-1")] [InlineData("/api/projects/3f2a-9/cover")] [InlineData("/api/veri?proje=1&sonra=2&kusak=")]
    public async Task IzinliYol_Gider(string yol) { var pi = await Pi(); await Iletici(); Assert.Equal(404, await Ham(yol)); Assert.Equal(yol, Assert.Single(pi.Istekler).Hedef); }

    [Fact] public async Task Yonlendirme_IzlenmezGecirilmez()
    {
        await Pi(); var baska = await Pi(kapi: 24972); await Iletici();
        using var r = await _i.SendAsync(Istek(HttpMethod.Get, "/api/git")); Assert.Equal(502, (int)r.StatusCode); Assert.Null(r.Headers.Location); Assert.Contains("sunucu-degil", await r.Content.ReadAsStringAsync()); Assert.Empty(baska.Istekler);
    }

    [Fact] public async Task DurumKodlari()
    {
        var pi = await Pi(); await Iletici();
        async Task Bak(string kod, RequestDelegate o) { pi.Ozel = o; using var b = new Baglanti(new PcAyar(_kok, Kapi, SunucuAdresi.Coz("https://localhost:24971", true), true, Path.Combine(_kok, "kok.pem"))); Assert.Equal(kod, (await b.YoklaAsync()).Kod); }
        await Bak("surum", c => c.Response.WriteAsJsonAsync(new { app = "missingbrick", surum = "99.0.0", enEskiPc = "98.0.0" })); await Bak("bagli", c => c.Response.WriteAsJsonAsync(new { app = "missingbrick" }));
        await Bak("sunucu-eski", c => c.Response.WriteAsJsonAsync(new { app = "missingbrick", surum = "0.9.0" })); await Bak("sunucu-degil", c => c.Response.WriteAsync("<html>")); await Bak("sunucu-degil", c => c.Response.WriteAsJsonAsync(new { app = "bricklab" }));
        await Bak("izin-yok", c => { c.Response.StatusCode = 403; return Task.CompletedTask; }); await Bak("sunucu-kapali", c => { c.Response.StatusCode = 502; return Task.CompletedTask; }); await Bak("surum", c => { c.Response.StatusCode = 426; return Task.CompletedTask; });
        pi.Ozel = c => { c.Response.StatusCode = 502; return Task.CompletedTask; }; Assert.Equal("sunucu-kapali", (string)(await Al(Istek(HttpMethod.Get, "/api/ayar"))).J["kod"]!);
    }

    [Theory] [InlineData("tailscale-yok")] [InlineData("tailscale-kapali")] [InlineData("internet-yok")]
    public async Task BilgisayardakiNeden(string kod) { await Iletici(eksik: () => kod); Assert.Equal(kod, (string)(await Al(Istek(HttpMethod.Get, "/api/ayar"))).J["kod"]!); Assert.Equal(kod, await Durum()); }

    [Fact] public async Task AdresYoksa_ArayuzAcilir_AyarPenceresiIstenir()
    {
        await Iletici(hedef: null); Assert.Equal("adres-yok", await Durum()); Assert.Equal(502, (await Al(Istek(HttpMethod.Get, "/api/ayar"))).Kod);
        Assert.Equal(200, (await Al(Istek(HttpMethod.Post, "/pc/ayar"))).Kod); Assert.Equal(1, _ayarAcildi);
    }

    static string Kaynak([System.Runtime.CompilerServices.CallerFilePath] string b = "") => Path.GetFullPath(Path.Combine(Path.GetDirectoryName(b)!, "..", "..", "src", "Alachem.MissingBrick.PC"));
    [Fact] public async Task Arayuz_KaynaklaAyni_BasliklarDogru()
    {
        await Iletici(hedef: null);
        foreach (var d in Directory.GetFiles(Path.Combine(Kaynak(), "kaynaklar")))
        {
            var ad = Path.GetFileName(d); Assert.Equal(File.ReadAllBytes(d), await _i.GetByteArrayAsync(ad == "panel.html" ? "/" : "/" + ad));
            if (!ad.EndsWith(".html")) Assert.Equal(File.ReadAllBytes(d), await _i.GetByteArrayAsync("/static/" + ad));
        }
        using var r = await _i.GetAsync("/"); Assert.Equal("text/html", r.Content.Headers.ContentType!.MediaType); Assert.Equal(SayfaKurali.Csp, r.Headers.GetValues("Content-Security-Policy").Single());
    }
}
