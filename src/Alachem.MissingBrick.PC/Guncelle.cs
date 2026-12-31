using System.ComponentModel;
using System.Diagnostics;
using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using Alachem.MissingBrick.Paket;

namespace MissingBrick.PC;

/// <summary>
/// Uygulamanın kendini güncellemesi: açılışta ve saatte bir GitHub'daki açık yayına sorar (sunucu gerekmez; hesap, anahtar ve kişisel bilgi gitmez), kullanıcı "İndir ve kur" deyince indirir, denetler ve setup'ı başlatır.
/// Setup çalışmaya başlayınca bu uygulamadan kapanmasını ister (Kurulum.KapatAdi), kurar ve yeniden açar. Setup hiç açılmazsa uygulama açık kalır, neden yazılır.
/// Kurulum olmazsa setup eski sürümü açar ve nedeni guncelleme\sonuc.json'a bırakır. İndirilen yalnız ayar klasöründeki "guncelleme" klasöründe durur, bitince silinir.
/// </summary>
sealed class Guncelleyici : IAsyncDisposable
{
    readonly PcAyar _ayar; readonly Baglanti _bag; readonly Gunluk _gunluk; readonly ECDsa? _acik;
    readonly CancellationTokenSource _dur = new(); readonly Lock _kilit = new();
    PcBilgi? _paket; string _durum = "hazir"; string? _hata; int _yuzde; Task _is = Task.CompletedTask, _dongu = Task.CompletedTask;
    (string Surum, string Hata)? _onceki;

    internal string Bu { get; init; } = Surum.Bu;
    /// <summary>Uygulamanın kendi deposunun yayınları: pc.json (imzalı bilgi) ve setup.</summary>
    internal Uri Kaynak { get; init; } = new("https://github.com/cenkalabaz1/missingbrick/releases/");
    internal HttpMessageInvoker Ag { get; init; } = new(new SocketsHttpHandler { UseCookies = false, ActivityHeadersPropagator = null, ConnectTimeout = TimeSpan.FromSeconds(15) });
    bool _denetlendi;
    internal TimeSpan Bekle { get; init; } = TimeSpan.FromSeconds(3);
    internal TimeSpan Aralik { get; init; } = TimeSpan.FromHours(1);
    /// <summary>Sunucuya ulaşılamadıysa bir sonraki sorma.</summary>
    internal TimeSpan KisaAralik { get; init; } = TimeSpan.FromMinutes(1);
    internal Func<string, Process?> Baslatici { get; init; } = SetupBaslat;
    public string Klasor { get; }

    /// <param name="acikAnahtar">Boşsa güncelleme kapalıdır: hiç sorulmaz.</param>
    public Guncelleyici(PcAyar ayar, Baglanti bag, Gunluk gunluk, string acikAnahtar)
    {
        (_ayar, _bag, _gunluk, _acik) = (ayar, bag, gunluk, PaketImza.Oku(acikAnahtar)); Klasor = KlasorYolu(ayar.Kok);
        if (acikAnahtar != "" && _acik is null) gunluk.Yaz("güncelleme anahtarı okunamadı");
    }

    public static string KlasorYolu(string kok) => Path.Combine(kok, "guncelleme");
    static string SonucYolu(string kok) => Path.Combine(KlasorYolu(kok), "sonuc.json");
    /// <summary>Setup yazar; hata null ise kuruldu.</summary>
    public static void SonucYaz(string kok, string surum, string? hata)
    {
        try { Directory.CreateDirectory(KlasorYolu(kok)); File.WriteAllText(SonucYolu(kok), new JsonObject { ["surum"] = surum, ["hata"] = hata }.ToJsonString()); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
    (string Surum, string Hata)? SonucAl()
    {
        try
        {
            var y = SonucYolu(_ayar.Kok); if (!File.Exists(y)) return null;
            var j = JsonNode.Parse(File.ReadAllText(y)); File.Delete(y); return (string?)j?["surum"] is { } s && (string?)j["hata"] is { } h ? (s, h) : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException) { return null; }
    }

    public JsonObject Durum()
    {
        lock (_kilit) return _paket is not { } p ? new() { ["var"] = false, ["denetlendi"] = _denetlendi, ["kurulu"] = Bu } : new()
        {
            ["var"] = true, ["surum"] = p.Surum, ["tarih"] = p.Tarih, ["notlar"] = new JsonArray(p.Notlar.Select(x => (JsonNode)x).ToArray()), ["durum"] = _durum, ["yuzde"] = _yuzde, ["hata"] = _hata
        };
    }
    bool Mesgul => _durum is "iniyor" or "kuruluyor";
    void Yaz(string durum, string? hata = null) { lock (_kilit) { _durum = durum; _hata = hata; if (hata is not null) _gunluk.Yaz("güncelleme olmadı: " + hata); } }

    // ---- Sorma
    public void Basla()
    {
        _onceki = SonucAl(); if (_onceki is { } o) _gunluk.Yaz("güncelleme olmadı: " + o.Hata);
        _dongu = Task.Run(async () =>
        {
            try
            {
                // Az önce kuran setup kendi dosyasını birkaç saniye daha tutar
                for (var i = 0; i < 20 && !Temizle(false); i++) await Task.Delay(1000, _dur.Token);
                while (_acik is not null) await Task.Delay(await Bak() ? Aralik : KisaAralik, _dur.Token);
            }
            catch (OperationCanceledException) { }
        });
    }

    /// <summary>Sunucuya sorar. Dönen: yanıt alındı.</summary>
    internal async Task<bool> Bak()
    {
        if (_acik is null) return true;
        try
        {
            using var sure = CancellationTokenSource.CreateLinkedTokenSource(_dur.Token); sure.CancelAfter(TimeSpan.FromSeconds(20));
            using var m = Istek("latest/download/pc.json"); using var r = await Ag.SendAsync(m, sure.Token);
            PcBilgi? p = null;
            if (r.StatusCode == HttpStatusCode.OK)
            {
                await using var g = await r.Content.ReadAsStreamAsync(sure.Token); var b = new byte[256 << 10]; var n = await g.ReadAtLeastAsync(b, b.Length, false, sure.Token);
                p = PcBilgi.Oku(b.AsSpan(0, n), _acik); if (p is null) _gunluk.Yaz("güncelleme bilgisi geçersiz, alınmadı");
            }
            else if (r.StatusCode != HttpStatusCode.NotFound) return false;
            // Yalnız kendinden yeni sürüm: eski, imzalı bir paketle geri götürülemez
            if (p is not null && SurumNo.Karsilastir(p.Surum, Bu) <= 0) p = null;
            lock (_kilit)
            {
                _denetlendi = true; if (Mesgul) return true;
                if (p is null || p.Sha256 != _paket?.Sha256 || p.Surum != _paket.Surum) (_durum, _hata, _yuzde) = p is not null && _onceki is { } o && o.Surum == p.Surum ? ("hata", o.Hata, 0) : ("hazir", null, 0);
                if (p is not null && p.Surum != _paket?.Surum) _gunluk.Yaz("yeni sürüm var " + p.Surum);
                _paket = p; if (p is null) Temizle(true);
            }
            return true;
        }
        catch (Exception e) when (e is HttpRequestException or IOException || e is OperationCanceledException && !_dur.IsCancellationRequested) { return false; }
    }

    HttpRequestMessage Istek(string yol)
    {
        var m = new HttpRequestMessage(HttpMethod.Get, new Uri(Kaynak, yol)); m.Headers.TryAddWithoutValidation("User-Agent", "MissingBrick-PC"); return m;
    }

    /// <summary>İnmiş setup'ları (yarim: yarım kalanları da) siler. Dönen: hepsi silindi.</summary>
    bool Temizle(bool yarim)
    {
        try
        {
            if (!Directory.Exists(Klasor)) return true;
            foreach (var y in Directory.GetFiles(Klasor, "MissingBrick-Kur-*").Where(y => yarim || !y.EndsWith(".yarim", StringComparison.Ordinal))) File.Delete(y);
            if (!Directory.EnumerateFileSystemEntries(Klasor).Any()) Directory.Delete(Klasor); return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
    }

    // ---- İndirme ve kurma
    /// <summary>Kullanıcı istedi. Yeni sürüm yoksa false; zaten sürüyorsa bir daha başlatmaz.</summary>
    public bool Baslat()
    {
        lock (_kilit)
        {
            if (_paket is not { } p) return false;
            if (!Mesgul) { (_durum, _hata, _yuzde, _onceki) = ("iniyor", null, 0, null); _is = Task.Run(() => Yap(p)); }
            return true;
        }
    }
    internal Task Is => _is;

    async Task Yap(PcBilgi p)
    {
        var yol = Path.Combine(Klasor, p.Dosya);
        try
        {
            Directory.CreateDirectory(Klasor); var yarim = yol + "." + p.Sha256[..12] + ".yarim";
            foreach (var y in Directory.GetFiles(Klasor, "MissingBrick-Kur-*").Where(y => y != yarim)) File.Delete(y);
            await Indirme.Al(_bag, yarim, p.Boy, p.Sha256, () => Istek($"download/v{p.Surum}/{p.Dosya}"), Denetle, Bekle, n => _yuzde = (int)(n * 100 / p.Boy), _dur.Token, Ag);
            File.Move(yarim, yol, true);
            // Denetimden başlatmaya kadar dosya açık tutulur: arada değiştirilemez
            Process? s;
            await using (var f = new FileStream(yol, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                if (f.Length != p.Boy || Convert.ToHexStringLower(await SHA256.HashDataAsync(f, _dur.Token)) != p.Sha256) throw new IndirmeHatasi("Dosya bozuk, kurulmadı.");
                Yaz("kuruluyor"); _gunluk.Yaz("setup başlıyor " + p.Surum); s = Baslatici(yol);
            }
            if (s is null) throw new IndirmeHatasi("Kurulum açılamadı.");
            // Kurulum yolundaysa bizi kapatır; biz açıkken bittiyse olmamıştır
            using (s)
            {
                await s.WaitForExitAsync(_dur.Token);
                if (_dur.Token.WaitHandle.WaitOne(2000)) return;
                Yaz("hata", SonucAl()?.Hata ?? $"Kurulum tamamlanmadı ({s.ExitCode})."); Temizle(true);
            }
        }
        catch (OperationCanceledException) when (_dur.IsCancellationRequested) { }
        catch (IndirmeHatasi e) { Yaz("hata", e.Message); Temizle(false); }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException) { Yaz("hata", "GitHub'a ulaşılamadı. İnternet bağlantını denetle."); }
        catch (Win32Exception e) { Yaz("hata", "Windows kurulumu açmadı: " + e.Message); Temizle(false); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Yaz("hata", "Dosya bu bilgisayara yazılamadı: " + e.Message); }
        catch (Exception e) { Yaz("hata", "Beklenmeyen hata: " + e.Message); }
    }

    Task Denetle(HttpResponseMessage r, CancellationToken iptal) => r.StatusCode is HttpStatusCode.OK or HttpStatusCode.PartialContent ? Task.CompletedTask
        : throw new IndirmeHatasi(r.StatusCode == HttpStatusCode.NotFound ? "Paket yayından kaldırılmış." : "GitHub paketi vermedi (" + (int)r.StatusCode + ").");

    static Process? SetupBaslat(string yol)
    {
        Yerli.AllowSetForegroundWindow(-1); // yeniden açılan pencere öne gelebilsin
        var b = new ProcessStartInfo(yol) { UseShellExecute = false, WorkingDirectory = Path.GetTempPath() };
        foreach (var a in new[] { "--kur", "--sessiz", "--guncelle" }) b.ArgumentList.Add(a);
        return Process.Start(b);
    }

    public async ValueTask DisposeAsync() { await _dur.CancelAsync(); await Task.WhenAll(_is, _dongu); _acik?.Dispose(); Ag.Dispose(); }
}
