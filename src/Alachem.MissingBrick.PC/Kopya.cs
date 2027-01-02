using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http;

namespace MissingBrick.PC;

/// <summary>
/// Sunucudaki verinin bu bilgisayardaki kopyası (BrickLab'deki gibi): asıl veri sunucudadır, sunucu kapalıyken setler buradan açılır.
/// Yalnız okuma yanıtları durur; yapılan işaretleme arayüzün kuyruğunda bekler (kayit.js). Kopya tek hesabındır: başka hesap girince ya da çıkış yapılınca silinir,
/// oturumu tutmayan isteğe verilmez. Her sunucu adresinin klasörü ayrıdır.
/// </summary>
sealed partial class Kopya(string klasor)
{
    const long EnCokDosya = 30 << 20, EnCokToplam = 1L << 30;
    readonly Lock _kilit = new();

    // Bağlantı ve katalog durumu, hesap bilgileri ve değişiklik akışı bilerek yok: onlar yalnız sunucudan gelir
    [GeneratedRegex("""^/(api/(hesap/durum|ayarlar|projects|eksikler|colors|parca/[^/]+|part-boxes/\d+|katalog-resim/[A-Z]/\d+/[^/]+|projects/[^/]+(/(cover|inventory|figurler(/\d+)?|tekrar|kitap-liste|page-parts/\d+|local-parts))?)|pages/\d+)\z""")] private static partial Regex Tutulan();
    [GeneratedRegex("""[?&]project=([^&]+)""")] private static partial Regex SoruProje();
    [GeneratedRegex("""([?&])v=\d+&?""")] private static partial Regex Tazelik();

    public static bool Tutulur(string yol) => Tutulan().IsMatch(yol);
    public static string Iz(string s) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(s)));
    public static string? Proje(string yol, string sorgu) => yol.StartsWith("/api/projects/", StringComparison.Ordinal) ? yol.Split('/')[3] : SoruProje().Match(sorgu) is { Success: true } m ? m.Groups[1].Value : null;
    static string ProjeKlasoru(string id) => "p-" + Iz(id)[..24];
    string Yer(string yol, string sorgu) => Path.Combine(klasor, Proje(yol, sorgu) is { } p ? ProjeKlasoru(p) : "genel", Iz(yol + Tazelik().Replace(sorgu, "$1").TrimEnd('?', '&')));
    string HesapYolu => Path.Combine(klasor, "hesap.json");

    /// <summary>Kopya bu oturumun mu?</summary>
    public bool Benim(string? oturum)
    {
        if (oturum is null) return false;
        lock (_kilit) try { return (string?)JsonNode.Parse(File.ReadAllText(HesapYolu))?["oturum"] == Iz(oturum); } catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException) { return false; }
    }

    /// <summary>Sunucu bu oturumun hesabını söyledi. Hesap değiştiyse eski kopya silinir.</summary>
    public void Gir(string hesap, string oturum)
    {
        lock (_kilit)
        {
            string? eski = null; try { eski = (string?)JsonNode.Parse(File.ReadAllText(HesapYolu))?["hesap"]; } catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException) { }
            if (eski != hesap) Sil();
            YazDosya(HesapYolu, Encoding.UTF8.GetBytes(new JsonObject { ["hesap"] = hesap, ["oturum"] = Iz(oturum) }.ToJsonString()));
        }
    }

    public void Sil() { lock (_kilit) try { if (Directory.Exists(klasor)) { File.Delete(HesapYolu); Directory.Delete(klasor, true); } } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } }

    // Dosya: ilk satır içerik türü, kalanı yanıt
    public void Yaz(string yol, string sorgu, string tur, ReadOnlySpan<byte> govde, string oturum)
    {
        if (govde.Length > EnCokDosya) return;
        var b = new byte[Encoding.UTF8.GetByteCount(tur) + 1 + govde.Length]; var n = Encoding.UTF8.GetBytes(tur, b); b[n] = (byte)'\n'; govde.CopyTo(b.AsSpan(n + 1));
        lock (_kilit) if (Benim(oturum)) YazDosya(Yer(yol, sorgu), b);
    }
    static void YazDosya(string yol, byte[] b)
    {
        try { Directory.CreateDirectory(Path.GetDirectoryName(yol)!); File.WriteAllBytes(yol + ".yeni", b); File.Move(yol + ".yeni", yol, true); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } // disk dolu: kopya eski kalır, uygulama sürer
    }

    public bool Var(string yol, string sorgu) => File.Exists(Yer(yol, sorgu));
    public (string Tur, ReadOnlyMemory<byte> Govde)? Oku(string yol, string sorgu, string? oturum)
    {
        lock (_kilit)
        {
            if (!Benim(oturum)) return null;
            try { var b = File.ReadAllBytes(Yer(yol, sorgu)); var n = Array.IndexOf(b, (byte)'\n'); return n < 0 ? null : (Encoding.UTF8.GetString(b, 0, n), b.AsMemory(n + 1)); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
        }
    }

    /// <summary>Artık olmayan setlerin kopyası silinir; toplam 1 GB'ı geçerse en eski sayfa resimleri.</summary>
    public void Ayikla(IEnumerable<string> projeler)
    {
        lock (_kilit) try
            {
                var kalan = projeler.Select(ProjeKlasoru).ToHashSet(); var d = new DirectoryInfo(klasor); if (!d.Exists) return;
                foreach (var k in d.GetDirectories("p-*")) if (!kalan.Contains(k.Name)) k.Delete(true);
                var toplam = 0L; foreach (var f in d.EnumerateFiles("*", SearchOption.AllDirectories).OrderByDescending(f => f.LastWriteTimeUtc)) if ((toplam += f.Length) > EnCokToplam && f.FullName != HesapYolu) f.Delete();
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}

/// <summary>Kopyayı doldurma ve sunucu yokken verme.</summary>
sealed partial class Iletici
{
    readonly Kopya _kopya; volatile string? _kopuk; volatile string? _sonProje; string? _sonOturum; readonly Dictionary<string, string> _alinan = []; readonly SemaphoreSlim _esitleme = new(1); int _bekleyen;

    async Task<bool> KopyaVer(HttpContext c, string yol, string sorgu)
    {
        if (!HttpMethods.IsGet(c.Request.Method) || !Kopya.Tutulur(yol) || _kopya.Oku(yol, sorgu, Oturum(c.Request)) is not { } k) return false;
        c.Response.StatusCode = 200; c.Response.ContentType = k.Tur; c.Response.ContentLength = k.Govde.Length; c.Response.Headers.CacheControl = "no-store"; c.Response.Headers["X-Kopya"] = "1";
        await c.Response.Body.WriteAsync(k.Govde); return true;
    }

    /// <summary>Bağlantı koptu: gelene kadar 5 saniyede bir yoklanır, o arada okumalar beklemeden kopyadan verilir.</summary>
    void Koptu(string kod)
    {
        if (Interlocked.Exchange(ref _kopuk, kod) is not null) return;
        var dur = _app.Lifetime.ApplicationStopping;
        _ = Task.Run(async () =>
        {
            try { while (_kopuk is not null) { await Task.Delay(5000, dur); if (_kopuk is not null && (await _bag.YoklaAsync(dur)).Kod is BagDurum.Bagli or BagDurum.SunucuEski or BagDurum.SurumEski) Geldi(); } }
            catch (OperationCanceledException) { }
        });
    }
    void Geldi() { if (Interlocked.Exchange(ref _kopuk, null) is not null) { EsitleSonra(0); _yedek?.Bagli(); } }

    /// <summary>Sunucudan gelen okuma yanıtı kopyaya yazılır. Oturum yanıtı kopyanın kimin olduğunu belirler.</summary>
    void Gelen200(string yol, string sorgu, string tur, ReadOnlySpan<byte> govde, string oturum)
    {
        if (yol == "/api/hesap/durum")
        {
            string? hesap = null; try { hesap = JsonNode.Parse(govde)?["me"]?["id"]?.ToString(); } catch (Exception e) when (e is JsonException or InvalidOperationException) { }
            if (hesap is null) return;
            _kopya.Gir(hesap, oturum); if (Interlocked.Exchange(ref _sonOturum, oturum) != oturum) { lock (_alinan) _alinan.Clear(); EsitleSonra(1500); }
        }
        _kopya.Yaz(yol, sorgu, tur, govde, oturum);
    }

    /// <summary>Kısa süre sonra bütün setler yenilenir; o arada gelen yeni istekler tek eşitlemede toplanır.</summary>
    void EsitleSonra(int ms)
    {
        if (_sonOturum is null || Interlocked.Exchange(ref _bekleyen, 1) == 1) return;
        var dur = _app.Lifetime.ApplicationStopping;
        _ = Task.Run(async () =>
        {
            try { await Task.Delay(ms, dur); await _esitleme.WaitAsync(dur); }
            catch (OperationCanceledException) { return; }
            try { Interlocked.Exchange(ref _bekleyen, 0); if (_sonOturum is { } o) await EsitleAsync(o, dur); }
            catch (Exception e) when (e is HttpRequestException or IOException or OperationCanceledException or JsonException or InvalidOperationException or KeyNotFoundException) { }
            finally { _esitleme.Release(); }
        });
    }

    async Task EsitleAsync(string oturum, CancellationToken dur)
    {
        async Task<byte[]?> Al(string yol)
        {
            using var sure = CancellationTokenSource.CreateLinkedTokenSource(dur); sure.CancelAfter(_bag.Sinir.Hareketsiz);
            using var m = Istek(HttpMethod.Get, new Uri(SunucuAdresi.Yaz(_ayar.Hedef!) + yol), oturum);
            using var r = await _bag.Istemci.SendAsync(m, sure.Token); if ((int)r.StatusCode != 200) return null;
            var b = await r.Content.ReadAsByteArrayAsync(sure.Token); _kopya.Yaz(yol, "", r.Content.Headers.ContentType?.ToString() ?? "application/json", b, oturum); return b;
        }
        if (await Al("/api/projects") is not { } liste || (JsonNode.Parse(liste) as JsonObject)?["projects"] is not JsonArray projeler) return;
        await Al("/api/eksikler"); await Al("/api/ayarlar"); if (!_kopya.Var("/api/colors", "")) await Al("/api/colors");
        var son = _sonProje; var idler = new List<string>();
        foreach (var p in projeler.OfType<JsonObject>())
        {
            if (p["id"]?.ToString() is not { Length: > 0 } id || !Kopya.Tutulur("/api/projects/" + id)) continue;
            idler.Add(id); var kok = "/api/projects/" + id; var hal = p.ToJsonString(); bool ayni; lock (_alinan) ayni = _alinan.GetValueOrDefault(id) == hal;
            if (ayni && id != son) continue;
            if (await Al(kok) is null) continue;
            // Bunlar set değişmedikçe aynıdır; biri gelmese de liste açılır
            if (!ayni) foreach (var ek in new[] { "/inventory", "/figurler", "/tekrar", "/cover" }) if (ek == "/inventory" || !_kopya.Var(kok + ek, "")) await Al(kok + ek);
            if (p["set_num"]?.ToString() is { Length: > 0 } no && "/api/katalog-resim/S/0/" + Uri.EscapeDataString(no) is var resim && Kopya.Tutulur(resim) && !_kopya.Var(resim, "")) await Al(resim);
            lock (_alinan) _alinan[id] = hal;
        }
        if (_kopya.Benim(oturum)) _kopya.Ayikla(idler);
    }
}
