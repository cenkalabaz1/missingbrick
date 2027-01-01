using System.Security.Cryptography.X509Certificates;
using System.Text;
using Microsoft.AspNetCore.Http;

namespace MissingBrick.PC.Testler;

/// <summary>Sunucu kapalıyken setler bu bilgisayardaki kopyadan açılır (Kopya.cs); kopya yalnız onu alan hesabın oturumuna verilir.</summary>
public sealed class KopyaTest : IAsyncLifetime
{
    const int Kapi = 24981, PiKapi = 24982; const string Koken = "http://localhost:24981";
    static readonly X509Certificate2 Iyi = SahteSunucu.Sertifika();
    readonly string _kok = Path.Combine(Path.GetTempPath(), "missingbrick-pc-test-" + Guid.NewGuid().ToString("N"));
    readonly HttpClient _i = new(new SocketsHttpHandler { UseProxy = false, UseCookies = false }) { BaseAddress = new(Koken), Timeout = TimeSpan.FromSeconds(30) };
    PcAyar _ayar = null!; Baglanti _bag = null!; Iletici _ilet = null!; SahteSunucu? _pi; string _hesap = "7", _ad = "Mustang"; int _parcaIstek;

    public async Task InitializeAsync()
    {
        Directory.CreateDirectory(_kok); var pem = Path.Combine(_kok, "kok.pem"); File.WriteAllText(pem, Iyi.ExportCertificatePem());
        _ayar = new(_kok, Kapi, new("https://localhost:24982"), true, pem); await PcAc(); await PiAc();
    }
    public async Task DisposeAsync() { _i.Dispose(); await PcKapat(); if (_pi is not null) await _pi.DisposeAsync(); Directory.Delete(_kok, true); }
    async Task PcAc() { _bag = new(_ayar); _ilet = new(_ayar, _bag, new Gunluk(_kok)); await _ilet.AcAsync(); }
    async Task PcKapat() { await _ilet.DisposeAsync(); _bag.Dispose(); }
    async Task PiAc()
    {
        _pi = await SahteSunucu.Ac(PiKapi, Iyi);
        _pi.Ozel = async c =>
        {
            object? j = c.Request.Path.Value switch
            {
                "/api/hesap/durum" => new { app = "missingbrick", surum = Surum.Bu, me = c.Request.Headers.Cookie.Count > 0 ? new { id = _hesap } : null },
                "/api/projects" => new { projects = new[] { new { id = "a1", name = _ad, set_num = "42083-1" }, new { id = "b2", name = "Ev", set_num = "10220-1" } } },
                "/api/projects/a1" or "/api/projects/b2" => new { id = c.Request.Path.Value[^2..], name = _ad, parts = new[] { 1, 2 } },
                "/api/eksikler" or "/api/ayarlar" or "/api/colors" or "/api/yaz" or "/api/hesap/cikis" or "/api/catalog/status" => new { ok = true }, _ => null
            };
            if (c.Request.Path == "/api/projects/b2") Interlocked.Increment(ref _parcaIstek);
            if (j is null) c.Response.StatusCode = 404; await c.Response.WriteAsJsonAsync(j ?? new { error = "Yok" });
        };
    }
    async Task PiKapat() { await _pi!.DisposeAsync(); _pi = null; }
    async Task<(int Kod, string Govde, bool Kopya)> Al(string yol, string? oturum = "abc", bool yaz = false)
    {
        using var m = new HttpRequestMessage(yaz ? HttpMethod.Post : HttpMethod.Get, yol); if (oturum is not null) m.Headers.TryAddWithoutValidation("Cookie", "missingbrick_oturum=" + oturum);
        if (yaz) { m.Headers.Add("Origin", Koken); m.Headers.Add("X-Alachem", "1"); m.Content = new StringContent("{}", Encoding.UTF8, "application/json"); }
        using var r = await _i.SendAsync(m); return ((int)r.StatusCode, await r.Content.ReadAsStringAsync(), r.Headers.Contains("X-Kopya"));
    }
    static async Task Bekle(Func<bool> tamam) { for (var i = 0; i < 150 && !tamam(); i++) await Task.Delay(100); Assert.True(tamam()); }
    bool Dosyada(string yol) => new Kopya(_ayar.Kopya).Var(yol, "");

    [Fact] public async Task SunucuKapaninca_AcilmamisSetDeKopyadanAcilir_ProgramYenidenAcilsaBile()
    {
        Assert.False((await Al("/api/hesap/durum")).Kopya); await Bekle(() => Dosyada("/api/projects/b2") && Dosyada("/api/eksikler"));   // hiç açılmadı, arkada alındı
        await PiKapat(); await PcKapat(); await PcAc();
        var (kod, govde, kopya) = await Al("/api/hesap/durum"); Assert.Equal(200, kod); Assert.True(kopya); Assert.Contains("\"id\":\"7\"", govde);
        foreach (var y in new[] { "/api/projects", "/api/projects/b2", "/api/eksikler" }) { var c = await Al(y); Assert.Equal(200, c.Kod); Assert.True(c.Kopya, y); }
        Assert.Equal(502, (await Al("/api/catalog/status")).Kod);          // bağlantı durumu kopyadan söylenmez
        Assert.Equal(502, (await Al("/api/yaz", yaz: true)).Kod);          // yazma kopyaya gitmez; arayüzün kuyruğunda bekler
        foreach (var o in new[] { "baska", null }) Assert.Equal(502, (await Al("/api/projects", o)).Kod);
    }

    [Fact] public async Task SunucuGelince_KopyaYenilenir()
    {
        await Al("/api/hesap/durum"); await Bekle(() => Dosyada("/api/projects/b2")); await PiKapat(); Assert.True((await Al("/api/projects")).Kopya);
        _ad = "Yeni ad"; await PiAc(); await Bekle(() => !Al("/api/projects").GetAwaiter().GetResult().Kopya);
        await Bekle(() => Encoding.UTF8.GetString(new Kopya(_ayar.Kopya).Oku("/api/projects/a1", "", "abc")!.Value.Govde.Span).Contains("Yeni ad"));
        // Değişmeyen set yeniden istenmez
        var once = _parcaIstek; await Al("/api/yaz", yaz: true); await Task.Delay(4500); Assert.Equal(once, _parcaIstek);
    }

    [Fact] public async Task CikisVeBaskaHesap_KopyayiSiler()
    {
        await Al("/api/hesap/durum"); await Bekle(() => Dosyada("/api/projects/b2")); _hesap = "8"; await Al("/api/hesap/durum", "def"); Assert.False(Dosyada("/api/projects/b2")); Assert.False(new Kopya(_ayar.Kopya).Benim("abc"));
        await Bekle(() => Dosyada("/api/projects/b2")); await PiKapat(); using (var m = new HttpRequestMessage(HttpMethod.Post, "/api/hesap/cikis")) { m.Headers.Add("Origin", Koken); m.Headers.Add("X-Alachem", "1"); m.Headers.TryAddWithoutValidation("Cookie", "missingbrick_oturum=def"); using var r = await _i.SendAsync(m); Assert.Contains("expires=Thu, 01 Jan 1970", r.Headers.GetValues("Set-Cookie").Single()); }
        Assert.False(Directory.Exists(_ayar.Kopya)); Assert.Equal(502, (await Al("/api/projects", "def")).Kod);
    }

    [Fact] public void KopyaYeri_VeTutulanlar()
    {
        var k = new Kopya(Path.Combine(_kok, "k")); k.Gir("1", "o"); k.Yaz("/pages/3", "?project=a1&v=123", "image/png", [1, 2], "o"); k.Yaz("/api/colors", "", "application/json", [3], "o");
        Assert.Equal([1, 2], k.Oku("/pages/3", "?project=a1&v=999", "o")!.Value.Govde.ToArray()); Assert.NotNull(k.Oku("/pages/3", "?project=a1", "o")); Assert.Null(k.Oku("/pages/3", "?project=b2", "o")); Assert.Null(k.Oku("/pages/3", "?project=a1", "x"));
        k.Ayikla(["b2"]); Assert.Null(k.Oku("/pages/3", "?project=a1", "o")); Assert.NotNull(k.Oku("/api/colors", "", "o"));
        foreach (var y in new[] { "/api/hesap/profil", "/api/hesap/hesaplar", "/api/yedek/liste", "/api/catalog/status", "/api/akis", "/api/veri", "/api/projects/a1/pdf/indir" }) Assert.False(Kopya.Tutulur(y), y);
    }
}
