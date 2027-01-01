using System.Net;
using System.Net.NetworkInformation;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json;
using System.Text.Json.Nodes;
using Alachem.MissingBrick.Paket;

namespace MissingBrick.PC;

/// <summary>Boy ve süre sınırları.</summary>
sealed record Sinirlar
{
    /// <summary>İstek gövdesi; sunucudaki sınırla aynı (600 MB talimat PDF'i ve form payı).</summary>
    public long Istek { get; init; } = 601L << 20;
    /// <summary>Yalnız PC uygulamasının paketi (PUT /api/pc/paket); sunucudaki sınırla aynı.</summary>
    /// <summary>Yalnız güncelleme paketi (PUT /api/guncelleme/paket); sunucudaki sınırla aynı.</summary>
    public long Paket { get; init; } = 600L << 20;
    public long PcPaket { get; init; } = PcBilgi.EnCok;
    /// <summary>Yanıt gövdesi (en büyüğü setup indirme).</summary>
    public long Yanit { get; init; } = 512L * 1024 * 1024;
    public TimeSpan Baglanma { get; init; } = TimeSpan.FromSeconds(10);
    /// <summary>İki yönde de hiç bayt geçmeden beklenecek en uzun süre.</summary>
    public TimeSpan Hareketsiz { get; init; } = TimeSpan.FromSeconds(60);
    /// <summary>Canlı bağlantıda (text/event-stream) aynı süre. Sunucu bundan sık, en çok 30 saniyede bir yoklama satırı göndermeli.</summary>
    public TimeSpan Canli { get; init; } = TimeSpan.FromSeconds(90);
    public TimeSpan Yoklama { get; init; } = TimeSpan.FromSeconds(12);
}

/// <summary>Kod arayüze ve /pc/durum'a gider, değişmez; Ileti kullanıcıya gösterilir.</summary>
sealed record BagDurum(string Kod, string Ileti, string? SunucuSurum = null)
{
    public const string Bagli = "bagli", AdresYok = "adres-yok", InternetYok = "internet-yok", TailscaleYok = "tailscale-yok", TailscaleKapali = "tailscale-kapali",
        AdresYanlis = "adres-bulunamadi", YanitYok = "yanit-yok", SunucuKapali = "sunucu-kapali", Sertifika = "sertifika", IzinYok = "izin-yok", SunucuDegil = "sunucu-degil",
        SurumEski = "surum", SunucuEski = "sunucu-eski";

    /// <param name="yerel">Sunucu bu bilgisayarda.</param>
    public static BagDurum Yap(string kod, string? sunucu = null, bool yerel = false) => new(kod, kod switch
    {
        YanitYok or SunucuKapali when yerel => "Bu bilgisayardaki MissingBrick Sunucu çalışmıyor.",
        SunucuEski when yerel => "MissingBrick Sunucu bu programdan eski. Sunucuyu yeni setup'ıyla güncelle.",
        Bagli => "Sunucuya bağlandı.",
        AdresYok => "Sunucu adresi yazılmamış.",
        InternetYok => "Bu bilgisayarın internet bağlantısı yok.",
        TailscaleYok => "Bu bilgisayarda Tailscale kurulu değil.",
        TailscaleKapali => "Tailscale kapalı ya da giriş yapılmamış. Saatin yanındaki Tailscale simgesinden aç.",
        AdresYanlis => "Bu adreste bir sunucu bulunamadı. Adresi denetle.",
        YanitYok => "Raspberry Pi yanıt vermiyor. Açık ve internete bağlı olduğunu denetle.",
        SunucuKapali => "Raspberry Pi açık ama MissingBrick sunucusu çalışmıyor.",
        Sertifika => "Sunucunun güvenlik sertifikası doğrulanamadı, bağlanılmadı. Bilgisayarın saatini ve adresi denetle.",
        IzinYok => "Sunucu bu Tailscale hesabına izin vermiyor. Yöneticiye söyle.",
        SunucuDegil => "Bu adresteki sunucu MissingBrick değil. Adresi denetle.",
        SurumEski => "Bu bilgisayardaki MissingBrick eski. İndir ve kur'a bas ya da yeni setup'ı kur.",
        SunucuEski => "Raspberry Pi'deki MissingBrick bu programdan eski. Yönetici sunucuyu güncellemeli.",
        _ => throw new ArgumentOutOfRangeException(nameof(kod), kod, null)
    }, sunucu);
}

/// <summary>Bu bilgisayardaki ağın ve Tailscale'in durumu. Yalnız okur, program çalıştırmaz.</summary>
static class Ag
{
    public static bool TailscaleKurulu => File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Tailscale", "tailscale.exe"));

    /// <summary>Bağlıyken Tailscale kartı açıktır ve 100.64.0.0/10'dan bir adresi vardır.</summary>
    static bool TailscaleBagli() => NetworkInterface.GetAllNetworkInterfaces().Any(k => k.OperationalStatus == OperationalStatus.Up
        && (k.Description + " " + k.Name).Contains("Tailscale", StringComparison.OrdinalIgnoreCase)
        && k.GetIPProperties().UnicastAddresses.Any(a => a.Address.AddressFamily == AddressFamily.InterNetwork && a.Address.GetAddressBytes() is [100, >= 64 and < 128, _, _]));

    static bool Internet() => NetworkInterface.GetAllNetworkInterfaces().Any(k => k.OperationalStatus == OperationalStatus.Up
        && k.NetworkInterfaceType != NetworkInterfaceType.Loopback && !(k.Description + " " + k.Name).Contains("Tailscale", StringComparison.OrdinalIgnoreCase)
        && k.GetIPProperties().GatewayAddresses.Any(g => !g.Address.Equals(IPAddress.Any)));

    /// <summary>Kendi sunucumuz: bağlı Tailscale ağındaki "missingbrick" servisi. Ağın adı koda yazılmaz, Tailscale kartından okunur; başka kartın söylediği ada güvenilmez. Tailscale kapalıysa boş.</summary>
    public static string Sunucumuz() => Sunucumuz(NetworkInterface.GetAllNetworkInterfaces().Where(k => k.OperationalStatus == OperationalStatus.Up).Select(k => (k.Description, k.GetIPProperties().DnsSuffix)));
    internal static string Sunucumuz(IEnumerable<(string Kart, string Ek)> kartlar) => kartlar.FirstOrDefault(k => k.Kart.StartsWith("Tailscale", StringComparison.OrdinalIgnoreCase) && k.Ek.EndsWith(".ts.net", StringComparison.OrdinalIgnoreCase)).Ek is { } e ? "https://missingbrick." + e.ToLowerInvariant() : "";

    /// <summary>Bağlanılamamasının bu bilgisayardaki nedeni; yoksa null.</summary>
    public static string? Eksik() => !TailscaleKurulu ? BagDurum.TailscaleYok : !Internet() ? BagDurum.InternetYok : !TailscaleBagli() ? BagDurum.TailscaleKapali : null;
}

/// <summary>Tek sabit hedefe giden HTTPS bağlantısı: tam sertifika doğrulaması, yönlendirme izlenmez, vekil ve çerez kutusu yok.</summary>
sealed class Baglanti : IDisposable
{
    readonly PcAyar _ayar; readonly Func<string?> _eksik;
    public Sinirlar Sinir { get; }
    public HttpMessageInvoker Istemci { get; }

    public Baglanti(PcAyar ayar, Sinirlar? sinir = null, Func<string?>? eksik = null)
    {
        _ayar = ayar; Sinir = sinir ?? new();
        // Geliştirme adresi yereldir, Tailscale aranmaz
        _eksik = eksik ?? (ayar.Hedef?.Host == "localhost" ? () => null : Ag.Eksik);
        var h = new SocketsHttpHandler
        {
            AllowAutoRedirect = false, UseProxy = false, UseCookies = false, AutomaticDecompression = DecompressionMethods.None, ActivityHeadersPropagator = null,
            ConnectTimeout = Sinir.Baglanma, PooledConnectionLifetime = TimeSpan.FromMinutes(5), PooledConnectionIdleTimeout = TimeSpan.FromSeconds(50), MaxResponseHeadersLength = 64
        };
        // Sunucu yalnız 127.0.0.1'i dinleyebilir; önce ::1 denenirse her yeni bağlantı 2 saniye gecikir
        if (ayar.Hedef?.Scheme == "http") h.ConnectCallback = async (b, iptal) =>
        {
            var s = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
            try { await s.ConnectAsync(IPAddress.Loopback, b.DnsEndPoint.Port, iptal); return new NetworkStream(s, true); } catch { s.Dispose(); throw; }
        };
        // Deneme sertifikası: doğrulama kapanmaz, yalnız localhost için verilen kök güvenilir sayılır
        if (ayar is { Gelistirme: true, GelistirmeKok: { } kok, Hedef.Host: "localhost" })
        {
            var zincir = new X509ChainPolicy { TrustMode = X509ChainTrustMode.CustomRootTrust, RevocationMode = X509RevocationMode.NoCheck };
            zincir.CustomTrustStore.Add(X509CertificateLoader.LoadCertificateFromFile(kok));
            h.SslOptions = new SslClientAuthenticationOptions { CertificateChainPolicy = zincir };
        }
        Istemci = new(h);
    }

    /// <summary>Bağlantı hatasının nedeni (BagDurum kodu).</summary>
    public string Neden(Exception e)
    {
        for (var x = e; x is not null; x = x.InnerException) if (x is AuthenticationException) return BagDurum.Sertifika;
        if (_eksik() is { } eksik) return eksik;
        return e is HttpRequestException { HttpRequestError: HttpRequestError.NameResolutionError } ? BagDurum.AdresYanlis : BagDurum.YanitYok;
    }

    public BagDurum Durum(string kod, string? sunucu = null) => BagDurum.Yap(kod, sunucu, SunucuAdresi.YerelMi(_ayar.Hedef));

    /// <summary>Tailscale Serve ayakta, arkasındaki MissingBrick kapalıyken JSON olmayan 502/503/504 gelir.</summary>
    public static bool ArkaKapali(HttpResponseMessage r) => (int)r.StatusCode is 502 or 503 or 504 && r.Content.Headers.ContentType?.MediaType != "application/json";

    /// <summary>Sunucuya gerçekten bağlanıp MissingBrick olduğuna ve sürümüne bakar. Oturum gerekmez, çerez gönderilmez.</summary>
    public async Task<BagDurum> YoklaAsync(CancellationToken iptal = default)
    {
        if (_ayar.Hedef is null) return Durum(BagDurum.AdresYok);
        using var sure = CancellationTokenSource.CreateLinkedTokenSource(iptal); sure.CancelAfter(Sinir.Yoklama);
        try
        {
            using var m = new HttpRequestMessage(HttpMethod.Get, new Uri(_ayar.Hedef, "/api/hesap/durum"));
            m.Headers.TryAddWithoutValidation("X-Alachem", "1"); m.Headers.TryAddWithoutValidation("X-MissingBrick-Surum", Surum.Bu); m.Headers.TryAddWithoutValidation("Accept", "application/json");
            using var r = await Istemci.SendAsync(m, sure.Token);
            if (ArkaKapali(r)) return Durum(BagDurum.SunucuKapali);
            if (r.StatusCode == HttpStatusCode.UpgradeRequired) return Durum(BagDurum.SurumEski);
            if (r.StatusCode == HttpStatusCode.Forbidden) return Durum(BagDurum.IzinYok);
            var j = await Oku(r, sure.Token);
            if (r.StatusCode == HttpStatusCode.ServiceUnavailable) return Durum(BagDurum.SunucuKapali);
            if (r.StatusCode != HttpStatusCode.OK || Metin(j, "app") != "missingbrick") return Durum(BagDurum.SunucuDegil);
            string? sunucu = Metin(j, "surum") is { } s && SurumNo.Gecerli(s) ? s : null;
            return Durum(SurumNo.Karsilastir(Surum.Bu, Metin(j, "enEskiPc")) < 0 ? BagDurum.SurumEski
                : sunucu is not null && SurumNo.Karsilastir(Surum.Bu, sunucu) > 0 ? BagDurum.SunucuEski : BagDurum.Bagli, sunucu);
        }
        catch (Exception e) when (!iptal.IsCancellationRequested && e is HttpRequestException or IOException or OperationCanceledException) { return Durum(Neden(e)); }
    }

    static string? Metin(JsonObject? j, string ad) => j?[ad] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
    static async Task<JsonObject?> Oku(HttpResponseMessage r, CancellationToken iptal)
    {
        // Yabancı bir sunucu sonsuz yanıt verebilir: en çok 64 KB okunur
        await using var g = await r.Content.ReadAsStreamAsync(iptal); var b = new byte[65536];
        var n = await g.ReadAtLeastAsync(b, b.Length, false, iptal);
        try { return JsonNode.Parse(b.AsSpan(0, n)) as JsonObject; } catch (JsonException) { return null; }
    }

    public void Dispose() => Istemci.Dispose();
}
