using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace MissingBrick.PC;

/// <summary>
/// Pi'deki şifreli gece yedeğini bu bilgisayara indirir. Yalnız uygulama açıkken çalışır: açılınca, bağlantı geri gelince (Bagli, en sık 5 dakikada bir) ve saatte bir bakar.
/// Yönetici bu programdan giriş yapınca kendiliğinden açılır (YedekUclari.KendiAc); bir kez kapatıldıysa yalnız elle açılır.
/// Dosyayı açmaz, açamaz. &lt;ad&gt;.yarim'a indirir, kesilirse kaldığı yerden sürdürür; boy ve SHA-256 tutunca adını verir.
/// Ayar: yedek.json. Cihaz anahtarı Windows DPAPI ile (bu Windows kullanıcısı) ve sunucu adresine bağlı şifrelenir; günlüğe, arayüze, başka adrese gitmez.
/// Yedekler ayar klasörünün yanındaki "...-Yedek" klasöründedir: uygulama kaldırılınca silinmez.
/// </summary>
sealed partial class Yedek : IAsyncDisposable
{
    public const int Sakla = 30;
    static readonly TimeSpan Aralik = TimeSpan.FromHours(1), Eskime = TimeSpan.FromDays(2);

    [GeneratedRegex(@"^missingbrick-[0-9]{8}-[0-9]{6}(-guncelleme|-elle)?\.tar\.age\z")] private static partial Regex AdDeseni();
    [GeneratedRegex(@"^by1_[A-Za-z0-9_-]{43}\z")] private static partial Regex AnahtarDeseni();
    [GeneratedRegex(@"^[0-9a-f]{64}\z")] private static partial Regex OzetDeseni();
    const string Yarim = ".yarim";

    /// <summary>Kullanıcıya gösterilen hata. Kapat: anahtar artık geçmiyor.</summary>
    sealed class YedekHatasi(string ileti, bool kapat = false) : Exception(ileti) { public bool Kapat => kapat; }
    sealed record Dosya(string Ad, DateTimeOffset Zaman, long Boy, string Sha256);
    sealed record Kayit
    {
        public string Hedef { get; init; } = ""; public string Anahtar { get; init; } = ""; public long No { get; init; }
        public DateTimeOffset? SonYedek { get; init; } public DateTimeOffset? SonBakis { get; init; } public DateTimeOffset? Acilis { get; init; } public string? Hata { get; init; }
        /// <summary>Kapatma kararı; yalnız elle açınca kalkar. Eski sürümün yedek.json'ında yoktur (null).</summary>
        public bool? Kapatildi { get; init; }
    }

    readonly PcAyar _ayar; readonly Baglanti _bag; readonly Gunluk _gunluk; readonly string _yol, _hedef;
    readonly CancellationTokenSource _dur = new(); readonly Lock _kilit = new();
    Kayit _k; Task _is = Task.CompletedTask, _dongu = Task.CompletedTask; volatile bool _calisiyor;
    public string Klasor { get; }
    /// <summary>Kopan indirmeyi sürdürmeden önce beklenen süre.</summary>
    internal TimeSpan Bekle { get; init; } = TimeSpan.FromSeconds(5);
    /// <summary>Açılışta ve bağlantı geri gelince iki bakış arasındaki en kısa süre.</summary>
    internal TimeSpan EnSik { get; init; } = TimeSpan.FromMinutes(5);
    readonly SemaphoreSlim _geldi = new(0); long _sonDeneme = -1L << 40;

    public Yedek(PcAyar ayar, Baglanti bag, Gunluk gunluk)
    {
        (_ayar, _bag, _gunluk) = (ayar, bag, gunluk); _yol = Path.Combine(ayar.Kok, "yedek.json"); Klasor = Path.TrimEndingDirectorySeparator(ayar.Kok) + "-Yedek";
        _hedef = ayar.Hedef is null ? "" : SunucuAdresi.Yaz(ayar.Hedef);
        Kayit? k = null;
        try { k = JsonSerializer.Deserialize<Kayit>(File.ReadAllBytes(_yol)); } catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException) { }
        // Başka sunucunun kaydı kullanılmaz: anahtar yalnız alındığı adrese gider
        var kapali = k is not null && (k.Kapatildi ?? (k.Anahtar == "" && k.Acilis is not null));
        _k = k is not null && k.Hedef == _hedef ? k with { Kapatildi = kapali } : new() { Hedef = _hedef, Kapatildi = kapali };
    }

    public bool Acik => _k.Anahtar != "";
    /// <summary>Hiç kapatılmadıysa yöneticinin girişinde kendiliğinden açılabilir.</summary>
    public bool KendiAcilir => !Acik && _k.Kapatildi != true;
    public long No => _k.No;
    byte[] Baglam => Encoding.UTF8.GetBytes("MissingBrick yedek\n" + _hedef);

    /// <summary>Diske yazılamazsa false; bellekteki kayıt yine değişir.</summary>
    bool Yaz(Func<Kayit, Kayit> degis)
    {
        lock (_kilit)
            try
            {
                _k = degis(_k); Directory.CreateDirectory(_ayar.Kok); var yeni = _yol + ".yeni";
                File.WriteAllBytes(yeni, JsonSerializer.SerializeToUtf8Bytes(_k)); File.Move(yeni, _yol, true); return true;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { _gunluk.Yaz("yedek kaydı yazılamadı"); return false; }
    }
    void HataYaz(string ileti, bool kapat = false)
    {
        // Bu sırada kullanıcı kapattıysa hata artık onu ilgilendirmez
        if (!Acik) return;
        if (kapat) Kapat(ileti); else Yaz(k => k with { Hata = ileti });
    }

    public JsonObject Durum()
    {
        var k = _k; var son = k.SonYedek;
        return new()
        {
            ["acik"] = Acik, ["no"] = Acik ? k.No : null, ["klasor"] = Klasor, ["calisiyor"] = _calisiyor, ["hata"] = k.Hata, ["sonBakis"] = k.SonBakis, ["sonYedek"] = son,
            // İlk iki gün yedek beklenir; sonra en yeni yedek iki günden eskiyse işaret
            ["eski"] = Acik && DateTimeOffset.Now - (son ?? k.Acilis ?? DateTimeOffset.MinValue) > Eskime
        };
    }

    // ---- Anahtar
    public void Ac(string anahtar, long no)
    {
        if (!AnahtarDeseni().IsMatch(anahtar)) throw new InvalidDataException("Sunucu geçerli anahtar vermedi.");
        var s = ProtectedData.Protect(Encoding.ASCII.GetBytes(anahtar), Baglam, DataProtectionScope.CurrentUser);
        if (!Yaz(k => k with { Hedef = _hedef, Anahtar = Convert.ToBase64String(s), No = no, Acilis = DateTimeOffset.Now, SonBakis = null, Hata = null, Kapatildi = false })) { _k = _k with { Anahtar = "", No = 0 }; throw new IOException("yedek.json"); }
        _gunluk.Yaz("yedek açıldı");
    }
    /// <summary>Anahtarı bu bilgisayardan siler; inmiş yedeklere dokunmaz.</summary>
    public void Kapat(string? hata = null) { Yaz(k => k with { Anahtar = "", No = 0, Hata = hata, Kapatildi = true }); _gunluk.Yaz("yedek kapandı"); }
    string Anahtar()
    {
        try { return Encoding.ASCII.GetString(ProtectedData.Unprotect(Convert.FromBase64String(_k.Anahtar), Baglam, DataProtectionScope.CurrentUser)); }
        catch (Exception e) when (e is CryptographicException or FormatException) { throw new YedekHatasi("Yedek anahtarı bu Windows hesabında açılamadı. Yeniden aç.", true); }
    }

    // ---- Zamanlama
    public void Basla() => _dongu = Task.Run(async () =>
    {
        try
        {
            // Program arka arkaya açılıp kapanırsa da sunucuya sık gidilmez
            if (Acik && _k.SonBakis is { } s) await Dinlen(DateTimeOffset.Now - s);
            while (true)
            {
                if (Acik) await SimdiAl();
                if (await _geldi.WaitAsync(Aralik, _dur.Token)) { await Dinlen(TimeSpan.FromMilliseconds(Environment.TickCount64 - _sonDeneme)); _geldi.Wait(0); }
            }
        }
        catch (OperationCanceledException) { }
    });

    /// <summary>Son bakıştan beri EnSik dolmadıysa kalanını bekler. Saat geri alınmışsa beklemez.</summary>
    Task Dinlen(TimeSpan gecen) => gecen >= TimeSpan.Zero && gecen < EnSik ? Task.Delay(EnSik - gecen, _dur.Token) : Task.CompletedTask;

    /// <summary>Sunucuyla bağlantı geri geldi: saat dolmadan bir kez bakılır. Arka arkaya gelen haberler tek bakışta toplanır.</summary>
    public void Bagli() { lock (_kilit) if (_geldi.CurrentCount == 0) _geldi.Release(); }

    /// <summary>Bakıp eksikleri indirir. Zaten sürüyorsa onu bekler. Hata Durum'da görünür, atılmaz.</summary>
    public Task SimdiAl()
    {
        lock (_kilit) return !_is.IsCompleted ? _is : _is = Task.Run(async () =>
        {
            _calisiyor = true; _sonDeneme = Environment.TickCount64;
            try { await Bak(_dur.Token); Yaz(k => k with { SonBakis = DateTimeOffset.Now, Hata = null }); }
            catch (OperationCanceledException) when (_dur.IsCancellationRequested) { }
            catch (YedekHatasi e) { _gunluk.Yaz("yedek alınamadı: " + e.Message); HataYaz(e.Message, e.Kapat); }
            catch (Exception e) when (e is HttpRequestException or OperationCanceledException) { var kod = _bag.Neden(e); _gunluk.Yaz("yedek bağlantı " + kod); HataYaz(_bag.Durum(kod).Ileti); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { _gunluk.Yaz("yedek yazılamadı " + e.GetType().Name); HataYaz("Yedek bu bilgisayara yazılamadı: " + e.Message); }
            catch (Exception e) { _gunluk.Yaz("yedek hata " + e.GetType().Name); HataYaz("Yedek alınamadı."); }
            finally { _calisiyor = false; }
        });
    }

    // ---- İndirme
    static DateTime AdZamani(string ad) => DateTime.TryParseExact(ad.AsSpan("missingbrick-".Length, 15), "yyyyMMdd-HHmmss", null, System.Globalization.DateTimeStyles.None, out var z) ? z : DateTime.MinValue;
    List<string> Olanlar() => Directory.Exists(Klasor) ? Directory.EnumerateFiles(Klasor).Select(x => Path.GetFileName(x)).Where(x => AdDeseni().IsMatch(x)).ToList() : [];

    async Task Bak(CancellationToken iptal)
    {
        if (_ayar.Hedef is null) throw new YedekHatasi("Sunucu adresi yazılmamış.");
        var anahtar = Anahtar(); var liste = await Liste(anahtar, iptal);
        Directory.CreateDirectory(Klasor); var var_ = Olanlar().ToHashSet(StringComparer.Ordinal);
        // En yeni 30'un dışında kalanı indirmenin anlamı yok: hemen silinirdi
        var tut = var_.Concat(liste.Select(x => x.Ad)).Distinct().OrderByDescending(AdZamani).ThenByDescending(x => x, StringComparer.Ordinal).Take(Sakla).ToHashSet();
        foreach (var d in liste.Where(x => tut.Contains(x.Ad) && !var_.Contains(x.Ad)).OrderByDescending(x => AdZamani(x.Ad)))
        {
            await Indir(d, anahtar, iptal); _gunluk.Yaz("yedek indi " + d.Ad);
            if (_k.SonYedek is null || d.Zaman > _k.SonYedek) Yaz(k => k with { SonYedek = d.Zaman });
        }
        // Yalnız buranın indirdiği addaki dosyalar silinir; klasördeki başka dosyaya dokunulmaz
        foreach (var ad in Olanlar().OrderByDescending(AdZamani).ThenByDescending(x => x, StringComparer.Ordinal).Skip(Sakla)) File.Delete(Path.Combine(Klasor, ad));
        foreach (var y in Directory.EnumerateFiles(Klasor, "*" + Yarim).Where(y => AdDeseni().IsMatch(Path.GetFileName(y)[..^Yarim.Length])).ToList()) File.Delete(y);
        // Dosyalar elle silinmiş ya da yeniden kurulmuş olabilir: son yedek, klasörde gerçekten duranın zamanıdır
        var kalan = Olanlar(); var son = liste.Where(x => kalan.Contains(x.Ad)).MaxBy(x => x.Zaman);
        if (son is not null) Yaz(k => k with { SonYedek = son.Zaman }); else if (kalan.Count == 0) Yaz(k => k with { SonYedek = null });
    }

    HttpRequestMessage Istek(string yol, string anahtar)
    {
        var m = new HttpRequestMessage(HttpMethod.Get, new Uri(_ayar.Hedef!, yol)) { Version = HttpVersion.Version11, VersionPolicy = HttpVersionPolicy.RequestVersionExact };
        m.Headers.Authorization = new("Bearer", anahtar); m.Headers.TryAddWithoutValidation("X-Alachem", "1"); m.Headers.TryAddWithoutValidation("X-MissingBrick-Surum", Surum.Bu); return m;
    }

    async Task Denetle(HttpResponseMessage r, CancellationToken iptal)
    {
        if (r.IsSuccessStatusCode) return;
        await using var g = await r.Content.ReadAsStreamAsync(iptal); var b = new byte[4096]; var n = await g.ReadAtLeastAsync(b, b.Length, false, iptal);
        JsonObject? j; try { j = JsonNode.Parse(b.AsSpan(0, n)) as JsonObject; } catch (JsonException) { j = null; }
        // Yalnız sunucunun açık yanıtı anahtarı siler; araya giren başka bir 401 silmez
        if (r.StatusCode == HttpStatusCode.Unauthorized && j?["kod"] is JsonValue v && v.TryGetValue<string>(out var kod) && kod == "yedek-anahtar") throw new YedekHatasi("Bu bilgisayarın yedek anahtarı artık geçmiyor. Yeniden aç.", true);
        throw new YedekHatasi(Baglanti.ArkaKapali(r) ? _bag.Durum(BagDurum.SunucuKapali).Ileti : (int)r.StatusCode switch
        {
            403 => BagDurum.Yap(BagDurum.IzinYok).Ileti, 404 => "Sunucuda yedek bulunamadı.", 426 => BagDurum.Yap(BagDurum.SurumEski).Ileti, 429 => "Sunucu şimdilik kabul etmiyor, sonra yeniden denenecek.", var k => "Sunucu yedeği vermedi (" + k + ")."
        });
    }

    async Task<List<Dosya>> Liste(string anahtar, CancellationToken iptal)
    {
        using var sure = CancellationTokenSource.CreateLinkedTokenSource(iptal); sure.CancelAfter(_bag.Sinir.Hareketsiz);
        using var m = Istek("/api/yedek/liste", anahtar); using var r = await _bag.Istemci.SendAsync(m, sure.Token); await Denetle(r, sure.Token);
        await using var g = await r.Content.ReadAsStreamAsync(sure.Token); var b = new byte[1 << 20]; var n = await g.ReadAtLeastAsync(b, b.Length, false, sure.Token);
        try
        {
            var l = new List<Dosya>();
            foreach (var x in JsonNode.Parse(b.AsSpan(0, n))!["yedekler"]!.AsArray())
                if ((string?)x!["ad"] is { } ad && AdDeseni().IsMatch(ad) && (string?)x["sha256"] is { } oz && OzetDeseni().IsMatch(oz) && (long)x["boy"]! is > 0 and var boy && DateTimeOffset.TryParse((string?)x["zaman"], System.Globalization.CultureInfo.InvariantCulture, out var z))
                    l.Add(new(ad, z, boy, oz));
            return l;
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or NullReferenceException or FormatException) { throw new YedekHatasi("Sunucunun yedek listesi okunamadı."); }
    }

    async Task Indir(Dosya d, string anahtar, CancellationToken iptal)
    {
        var yarim = Path.Combine(Klasor, d.Ad + Yarim);
        try { await Indirme.Al(_bag, yarim, d.Boy, d.Sha256, () => Istek("/api/yedek/indir/" + d.Ad, anahtar), Denetle, Bekle, null, iptal); }
        catch (IndirmeHatasi e) { throw new YedekHatasi("Yedek alınamadı: " + e.Message + " Sonra yeniden denenecek."); }
        File.Move(yarim, Path.Combine(Klasor, d.Ad));
    }

    public async ValueTask DisposeAsync() { await _dur.CancelAsync(); await Task.WhenAll(_is, _dongu); }
}
