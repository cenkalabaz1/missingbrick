using System.Buffers;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.Net.Http.Headers;
using Alachem.MissingBrick.Paket;
using BadHttpRequestException = Microsoft.AspNetCore.Http.BadHttpRequestException;

namespace MissingBrick.PC;

/// <summary>
/// http://localhost:49763: arayüzü exe'nin içinden verir, /api ve /pages isteklerini tek sabit adrese (sunucu) iletir.
/// Yeni yetki vermez: kimlik yine hesabın oturumudur.
///   GET  /pc/durum   {durum, ileti, bagli, hedef, surum, sunucuSurum}; durum kodları BagDurum'da
///   POST /pc/ayar    bu bilgisayarda adres penceresini açar (adres istekten alınmaz)
///   /pc/yedek, /pc/guncelleme, /pc/kitapcik   YedekUclari.cs, GuncelleUclari.cs, Kitapcik.cs
/// Bağlantı hatasında uçlar 502 ve {error, kod} verir; kod BagDurum'dakidir. Okunan set verisi bu bilgisayardaki kopyadan gelir (Kopya.cs, X-Kopya: 1).
/// </summary>
sealed partial class Iletici : IAsyncDisposable
{
    readonly PcAyar _ayar; readonly Baglanti _bag; readonly Gunluk _gunluk; readonly Action? _ayarAc; readonly Yedek? _yedek; readonly Guncelleyici? _guncelle;
    readonly string _host, _koken; readonly WebApplication _app;
    readonly SemaphoreSlim _yoklama = new(1); BagDurum? _son; long _sonZaman;

    const string Cerez = "missingbrick_oturum", UzakCerez = "__Host-missingbrick_oturum";
    static readonly HashSet<string> Yontemler = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"];

    // Parça noktayla başlayamaz (.. geçmez); % ve \ hiç yok, adres iki yanda aynı okunur
    [GeneratedRegex("""^/(api|pages)(/[A-Za-z0-9_~-][A-Za-z0-9._~-]*)+\z""")] private static partial Regex YolDeseni();
    [GeneratedRegex("""^\?[\x21\x22\x24-\x7e]*\z""")] private static partial Regex SorguDeseni();

    /// <summary>Yedek anahtarını veren ve yedeği indiren uçlar (YedekUclari.cs); pencereden hiç geçmez.</summary>
    [GeneratedRegex("""^/api/yedek/(anahtar|liste|indir)(/|\z)""", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)] private static partial Regex Kapali();

    static readonly string[] IstekBasliklari = ["Accept", "User-Agent", "X-Alachem", "Last-Event-ID"];

    static readonly Dictionary<string, string> Turler = new()
    {
        [".html"] = "text/html; charset=utf-8", [".css"] = "text/css; charset=utf-8", [".js"] = "text/javascript; charset=utf-8", [".webmanifest"] = "application/manifest+json",
        [".png"] = "image/png", [".svg"] = "image/svg+xml", [".ico"] = "image/x-icon", [".webp"] = "image/webp", [".woff2"] = "font/woff2", [".json"] = "application/json"
    };
    /// <summary>Sunucunun verdiği başlıkların aynısı (test karşılaştırır).</summary>
    internal static readonly (string Ad, string Deger)[] Basliklar =
    [
        ("X-Content-Type-Options", "nosniff"), ("X-Frame-Options", "DENY"), ("Referrer-Policy", "no-referrer"), ("Cache-Control", "no-store"),
        ("Permissions-Policy", "camera=(), microphone=(), geolocation=()"),
        ("Content-Security-Policy", SayfaKurali.Csp)
    ];

    /// <summary>Arayüz dosyaları exe'nin içindedir; diskten dosya verilmez.</summary>
    static readonly Dictionary<string, (byte[] Govde, string Tur)> Dosyalar = Yukle();
    static Dictionary<string, (byte[], string)> Yukle()
    {
        var a = Assembly.GetExecutingAssembly(); var d = new Dictionary<string, (byte[], string)>(StringComparer.Ordinal);
        foreach (var ad in a.GetManifestResourceNames().Where(x => x.StartsWith("arayuz/", StringComparison.Ordinal)))
        {
            if (!Turler.TryGetValue(Path.GetExtension(ad), out var tur)) continue;
            using var s = a.GetManifestResourceStream(ad)!; var b = new byte[s.Length]; s.ReadExactly(b); d[ad["arayuz".Length..]] = (b, tur);
        }
        d["/"] = d["/panel.html"]; d.Remove("/panel.html");
        foreach (var ad in d.Keys.Where(x => !x.EndsWith(".html", StringComparison.Ordinal) && x != "/").ToList()) d["/static" + ad] = d[ad]; // panelin kullandığı eski adres
        return d;
    }

    public Iletici(PcAyar ayar, Baglanti bag, Gunluk gunluk, Action? ayarAc = null, Yedek? yedek = null, Guncelleyici? guncelle = null)
    {
        (_ayar, _bag, _gunluk, _ayarAc, _yedek, _guncelle) = (ayar, bag, gunluk, ayarAc, yedek, guncelle); _host = "localhost:" + ayar.Kapi; _koken = "http://" + _host; _kopya = new(ayar.Kopya);
        var b = WebApplication.CreateEmptyBuilder(new());
        b.WebHost.UseKestrelCore().ConfigureKestrel(o =>
        {
            o.AddServerHeader = false; o.Limits.MaxRequestBodySize = bag.Sinir.Istek; o.Limits.MaxConcurrentConnections = 256;
            foreach (var a in Adresler(ayar.Kapi)) o.Listen(a, l => l.Protocols = HttpProtocols.Http1);
        });
        _app = b.Build(); _app.Run(Isle);
    }

    /// <summary>Tarayıcı localhost için önce ::1'e gider: orası başka programdaysa hiç açılmayız. Bilgisayarda IPv6 yoksa yalnız 127.0.0.1.</summary>
    static IEnumerable<IPEndPoint> Adresler(int kapi)
    {
        yield return new(IPAddress.Loopback, kapi);
        var alti = new IPEndPoint(IPAddress.IPv6Loopback, kapi);
        try { using var s = new Socket(AddressFamily.InterNetworkV6, SocketType.Stream, ProtocolType.Tcp); s.Bind(alti); }
        catch (SocketException e) when (e.SocketErrorCode is SocketError.AddressNotAvailable or SocketError.AddressFamilyNotSupported) { yield break; }
        catch (SocketException) { } // dolu: Kestrel de tutamaz, açılış hata verir
        yield return alti;
    }

    public Task AcAsync() => _app.StartAsync();

    public async ValueTask DisposeAsync()
    {
        // Açık canlı bağlantılar kapanışı bekletmesin
        using var sure = new CancellationTokenSource(500);
        try { await _app.StopAsync(sure.Token); } catch (OperationCanceledException) { }
        await _app.DisposeAsync();
    }

    static Task Json(HttpContext c, int kod, JsonObject n)
    {
        c.Response.StatusCode = kod; c.Response.Headers.CacheControl = "no-store"; c.Response.ContentType = "application/json; charset=utf-8";
        var b = JsonSerializer.SerializeToUtf8Bytes(n); c.Response.ContentLength = b.Length;
        return HttpMethods.IsHead(c.Request.Method) ? Task.CompletedTask : c.Response.Body.WriteAsync(b, 0, b.Length);
    }
    static Task Hata(HttpContext c, int kod, string ileti, string? sabit = null)
    {
        var n = new JsonObject { ["error"] = ileti }; if (sabit is not null) n["kod"] = sabit; return Json(c, kod, n);
    }
    Task BaglantiHatasi(HttpContext c, string kod)
    {
        _gunluk.Yaz("bağlantı " + kod); if (kod != BagDurum.AdresYok) Koptu(kod);
        // Sunucu yokken çıkış: çerez burada silinir, bağlantı gelince kendiliğinden girilmesin
        if (c.Request.Path == "/api/hesap/cikis") c.Response.Headers.Append("Set-Cookie", CerezCevir($"{UzakCerez}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/"));
        return Hata(c, 502, _bag.Durum(kod).Ileti, kod);
    }

    async Task Isle(HttpContext c)
    {
        var q = c.Request; var y = c.Response;
        foreach (var (ad, d) in Basliklar) y.Headers[ad] = d;
        // Başka bir ad (DNS oyunu, 127.0.0.1) bu uygulamaya ulaşamaz
        if (q.Headers.Host.ToString() != _host) { y.StatusCode = 403; return; }
        var ham = c.Features.Get<IHttpRequestFeature>()!.RawTarget;
        var soru = ham.IndexOf('?'); string yol = soru < 0 ? ham : ham[..soru], sorgu = soru < 0 ? "" : ham[soru..];
        var oku = HttpMethods.IsGet(q.Method) || HttpMethods.IsHead(q.Method);

        if (oku && Dosyalar.TryGetValue(yol, out var dosya))
        {
            y.ContentType = dosya.Tur; y.ContentLength = dosya.Govde.Length;
            if (HttpMethods.IsGet(q.Method)) await y.Body.WriteAsync(dosya.Govde); return;
        }
        if (oku && yol == "/yapi") { y.ContentType = "text/plain"; await y.WriteAsync("pc-" + Surum.Bu); return; }

        // Başka bir site ya da yerel sayfa buraya istek atamasın
        var koken = q.Headers.Origin.ToString();
        if (koken != "" && koken != _koken || !oku && (koken == "" || q.Headers["X-Alachem"] != "1") || q.Headers["Sec-Fetch-Site"].ToString() is not ("" or "same-origin" or "none"))
        { await Hata(c, 403, "İzin yok"); return; }

        if (yol == "/pc/durum" && oku) { await Durum(c); return; }
        if (yol == "/pc/ayar" && HttpMethods.IsPost(q.Method)) { _ayarAc?.Invoke(); await Json(c, 200, new() { ["tamam"] = _ayarAc is not null }); return; }
        if (yol == "/pc/guncelleme" || yol.StartsWith("/pc/guncelleme/", StringComparison.Ordinal)) { await GuncelleIsle(c, yol, oku); return; }
        if (yol == "/pc/kitapcik" || yol.StartsWith("/pc/kitapcik/", StringComparison.Ordinal)) { await KitapcikIsle(c, yol, oku); return; }
        if (yol == "/pc/yedek" || yol.StartsWith("/pc/yedek/", StringComparison.Ordinal)) { await YedekIsle(c, yol, oku); return; }
        if (!YolDeseni().IsMatch(yol) || sorgu != "" && !SorguDeseni().IsMatch(sorgu) || Kapali().IsMatch(yol)) { await Hata(c, 404, "Bulunamadı"); return; }
        if (!Yontemler.Contains(q.Method)) { await Hata(c, 405, "İzin yok"); return; }
        var sinir = _bag.Sinir.Istek;
        if (HttpMethods.IsPut(q.Method) && yol is "/api/guncelleme/paket" or "/api/pc/paket")
        {
            sinir = yol == "/api/pc/paket" ? _bag.Sinir.PcPaket : _bag.Sinir.Paket;
            if (c.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } g) g.MaxRequestBodySize = sinir;
        }
        if (q.ContentLength > sinir) { await Hata(c, 413, "Gönderilen veri çok büyük."); return; }
        if (_ayar.Hedef is null) { await BaglantiHatasi(c, BagDurum.AdresYok); return; }
        if (_kopuk is not null && await KopyaVer(c, yol, sorgu)) return;
        // Çıkışta kopya hemen gider, sunucuya ulaşılamasa da
        if (yol == "/api/hesap/cikis") { _kopya.Sil(); _sonOturum = null; }
        await Ilet(c, new Uri(SunucuAdresi.Yaz(_ayar.Hedef) + yol + sorgu), yol, sorgu);
        if (yol == "/api/hesap/kapat" && c.Response.StatusCode == 200) { _kopya.Sil(); _sonOturum = null; }   // hesap silindi; parola yanlışsa kopya kalır
    }

    async Task Durum(HttpContext c)
    {
        BagDurum d;
        await _yoklama.WaitAsync(c.RequestAborted);
        // Sonuç 2 saniye geçerli: arka arkaya sorular sunucuyu yormasın
        try { if (_son is null || Environment.TickCount64 - _sonZaman > 2000) { _son = await _bag.YoklaAsync(c.RequestAborted); _sonZaman = Environment.TickCount64; } d = _son; }
        catch (OperationCanceledException) { return; }
        finally { _yoklama.Release(); }
        await Json(c, 200, new()
        {
            ["durum"] = d.Kod, ["ileti"] = d.Ileti, ["bagli"] = d.Kod is BagDurum.Bagli or BagDurum.SunucuEski,
            ["hedef"] = _ayar.Hedef is null ? null : SunucuAdresi.Yaz(_ayar.Hedef), ["surum"] = Surum.Bu, ["sunucuSurum"] = d.SunucuSurum
        });
    }

    /// <summary>Okunan her parçada süreyi baştan başlatır: yavaş ama ilerleyen yükleme kesilmez.</summary>
    sealed class Gelen(Stream alt, Action hareket) : Stream
    {
        public override async ValueTask<int> ReadAsync(Memory<byte> b, CancellationToken iptal = default) { var n = await alt.ReadAsync(b, iptal); hareket(); return n; }
        public override Task<int> ReadAsync(byte[] b, int bas, int adet, CancellationToken iptal) => ReadAsync(b.AsMemory(bas, adet), iptal).AsTask();
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override int Read(byte[] b, int bas, int adet) => throw new NotSupportedException();
        public override long Seek(long y, SeekOrigin n) => throw new NotSupportedException();
        public override void SetLength(long n) => throw new NotSupportedException();
        public override void Write(byte[] b, int bas, int adet) => throw new NotSupportedException();
    }

    /// <summary>Sunucuya giden istek: sürüm ve oturum. Sunucu https'te __Host- adını, bu bilgisayardaysa düz adı okur; ikisi de gider, öbür çerezler gitmez.</summary>
    static HttpRequestMessage Istek(HttpMethod yontem, Uri adres, string? oturum)
    {
        var m = new HttpRequestMessage(yontem, adres) { Version = HttpVersion.Version11, VersionPolicy = HttpVersionPolicy.RequestVersionExact };
        m.Headers.TryAddWithoutValidation("Sec-Fetch-Site", "same-origin"); m.Headers.TryAddWithoutValidation("X-MissingBrick-Surum", Surum.Bu); m.Headers.TryAddWithoutValidation("Accept-Encoding", "identity");
        if (oturum is not null) m.Headers.TryAddWithoutValidation("Cookie", $"{UzakCerez}={oturum}; {Cerez}={oturum}");
        return m;
    }

    async Task Ilet(HttpContext c, Uri adres, string yol, string sorgu)
    {
        var q = c.Request; var y = c.Response; var sinir = _bag.Sinir; var oturum = Oturum(q); byte[]? giris = null;
        // İstemci giderse, süre dolarsa ya da uygulama kapanırsa iki yan birlikte kapanır
        using var sure = CancellationTokenSource.CreateLinkedTokenSource(c.RequestAborted, _app.Lifetime.ApplicationStopping); sure.CancelAfter(sinir.Hareketsiz);
        try
        {
            using var m = Istek(new HttpMethod(q.Method), adres, oturum);
            foreach (var ad in IstekBasliklari) if (q.Headers[ad] is { Count: 1 } d) m.Headers.TryAddWithoutValidation(ad, d.ToString());
            // Köken yukarıda denetlendi, şimdi hedefin adına çevrilir. Gelen vekil, Tailscale ve yetki başlıkları hiç alınmaz.
            if (q.Headers.Origin.Count > 0) m.Headers.TryAddWithoutValidation("Origin", SunucuAdresi.Yaz(_ayar.Hedef!));
            if (c.Features.Get<IHttpRequestBodyDetectionFeature>()?.CanHaveBody == true)
            {
                // Girişin gövdesi küçüktür; yedek kendiliğinden açılabilecekse parola bu iş bitene kadar bellekte kalır
                if (yol == "/api/hesap/giris" && _yedek?.KendiAcilir == true && q.ContentLength is > 0 and <= 4096) { giris = new byte[(int)q.ContentLength]; await q.Body.ReadExactlyAsync(giris, sure.Token); }
                m.Content = giris is not null ? new ByteArrayContent(giris) : new StreamContent(new Gelen(q.Body, () => sure.CancelAfter(sinir.Hareketsiz)));
                if (q.ContentLength is { } boy) m.Content.Headers.ContentLength = boy;
                if (q.ContentType is { } tur) m.Content.Headers.TryAddWithoutValidation("Content-Type", tur);
            }
            // Kopyası olan açılış sorusu ve kopukken okuma, bağlantı süresinin dolmasını beklemez
            var tut = oturum is not null && HttpMethods.IsGet(q.Method) && Kopya.Tutulur(yol);
            if (HttpMethods.IsGet(q.Method) && (_kopuk is not null || tut && yol == "/api/hesap/durum" && _kopya.Benim(oturum))) sure.CancelAfter(TimeSpan.FromSeconds(4));
            using var r = await _bag.Istemci.SendAsync(m, sure.Token);
            var kod = (int)r.StatusCode;
            if (Baglanti.ArkaKapali(r)) { Koptu(BagDurum.SunucuKapali); if (!await KopyaVer(c, yol, sorgu)) await BaglantiHatasi(c, BagDurum.SunucuKapali); return; }
            // Sunucu hiç yönlendirmez ve sıkıştırma istenmedi: ikisi de başka bir sunucuya işaret eder
            if (kod is < 200 or >= 300 and < 400 || r.Content.Headers.ContentEncoding.Any(x => x != "identity") || r.Content.Headers.ContentLength > sinir.Yanit) { await BaglantiHatasi(c, BagDurum.SunucuDegil); return; }

            Geldi(); if (kod < 300 && !HttpMethods.IsGet(q.Method) && !HttpMethods.IsHead(q.Method)) EsitleSonra(3000);
            if (tut && kod == 200 && Kopya.Proje(yol, sorgu) is { } acik) _sonProje = acik;
            y.StatusCode = kod;
            var b = r.Content.Headers;
            if (b.TryGetValues("Content-Type", out var ct)) y.ContentType = ct.First();
            if (b.TryGetValues("Content-Disposition", out var cd)) y.Headers.ContentDisposition = cd.First();
            if (r.Headers.TryGetValues("Cache-Control", out var cc)) y.Headers.CacheControl = string.Join(", ", cc);
            if (r.Headers.TryGetValues("Set-Cookie", out var sc)) foreach (var x in sc) if (CerezCevir(x) is { } yeni)
            {
                y.Headers.Append("Set-Cookie", yeni);
                if (giris is not null && kod == 200 && SetCookieHeaderValue.Parse(yeni).Value.Value is { Length: > 0 } yeniOturum) _ = KendiAc(giris, yeniOturum);
            }
            if (kod == 204) return;
            if (b.ContentLength is { } uz) y.ContentLength = uz;
            if (HttpMethods.IsHead(q.Method)) return;

            var canli = b.ContentType?.MediaType == "text/event-stream"; var bekle = canli ? sinir.Canli : sinir.Hareketsiz;
            // Canlı bağlantıda ilk olay gecikebilir; başlıklar hemen gitsin
            await y.StartAsync(sure.Token); if (canli) await y.Body.FlushAsync(sure.Token);
            await using var g = await r.Content.ReadAsStreamAsync(sure.Token);
            var p = ArrayPool<byte>.Shared.Rent(65536); long toplam = 0; using var kopya = tut && kod == 200 ? new MemoryStream() : null;
            try
            {
                sure.CancelAfter(bekle);
                for (int n; (n = await g.ReadAsync(p, sure.Token)) > 0; sure.CancelAfter(bekle))
                {
                    if ((toplam += n) > sinir.Yanit) throw new IOException("Yanıt çok büyük");
                    if (toplam <= 30 << 20) kopya?.Write(p, 0, n);
                    await y.Body.WriteAsync(p.AsMemory(0, n), sure.Token);
                }
                if (kopya is not null && kopya.Length == toplam) Gelen200(yol, sorgu, y.ContentType ?? "application/json", kopya.GetBuffer().AsSpan(0, (int)kopya.Length), oturum!);
            }
            finally { ArrayPool<byte>.Shared.Return(p); }
        }
        catch (Exception) when (c.RequestAborted.IsCancellationRequested) { } // pencere gitti; sunucuya giden bağlantı da kapandı
        catch (Exception e) when (e is HttpRequestException or IOException or OperationCanceledException or BadHttpRequestException)
        {
            // Yarım yanıt tamammış gibi görünmesin
            if (y.HasStarted) { _gunluk.Yaz("yanıt yarıda kaldı"); c.Abort(); return; }
            y.Headers.Remove("Set-Cookie"); y.Headers.ContentLength = null;
            if (Govde(e) is { } kotu) { await Hata(c, kotu.StatusCode, kotu.StatusCode == 413 ? "Gönderilen veri çok büyük." : "İstek okunamadı."); return; }
            var neden = _bag.Neden(e); Koptu(neden); if (!await KopyaVer(c, yol, sorgu)) await BaglantiHatasi(c, neden);
        }
    }

    /// <summary>Tarayıcıdaki oturum çerezi, geldiği yazılışla (q.Cookies %'li yazılışı çözer).</summary>
    static string? Oturum(HttpRequest q) => CookieHeaderValue.TryParseList(q.Headers.Cookie, out var l)
        && l.FirstOrDefault(x => x.Name == Cerez)?.Value.Value is { Length: > 0 and < 1000 } d ? d : null;

    static BadHttpRequestException? Govde(Exception? e) { for (; e is not null; e = e.InnerException) if (e is BadHttpRequestException b) return b; return null; }

    /// <summary>
    /// Yalnız oturum çerezi, bu adrese göre yeniden yazılarak geçer. __Host- adı ve Secure http://localhost'ta kullanılamaz.
    /// </summary>
    internal static string? CerezCevir(string satir)
    {
        if (!SetCookieHeaderValue.TryParse(satir, out var s) || s.Name.Value is not (Cerez or UzakCerez)) return null;
        return new SetCookieHeaderValue(Cerez, s.Value) { Path = "/", HttpOnly = true, SameSite = Microsoft.Net.Http.Headers.SameSiteMode.Strict, MaxAge = s.MaxAge, Expires = s.Expires }.ToString();
    }
}
