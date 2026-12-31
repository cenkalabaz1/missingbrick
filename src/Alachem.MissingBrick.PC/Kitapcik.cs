using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http;
using Microsoft.Web.WebView2.Core;

namespace MissingBrick.PC;

/// <summary>Bu bilgisayara inen kitapçıklar: &lt;kök&gt;\kitapcik\&lt;set&gt;-&lt;ad&gt;.pdf. Kullanıcı "Kitapçığı sil" deyince silinir.</summary>
static partial class Kitapcik
{
    public const long EnBuyuk = 600L * 1024 * 1024;   // sunucunun PDF sınırı
    [GeneratedRegex(@"^/[a-z]{2}-[a-z]{2}/service/building-instructions/([0-9]{3,7})/?\z")] private static partial Regex SayfaDeseni();
    [GeneratedRegex(@"^[0-9]{3,7}-[A-Za-z0-9_-]{1,80}\.pdf\z")] private static partial Regex AdDeseni();
    [GeneratedRegex(@"^[0-9]{3,7}\z")] private static partial Regex SetDeseni();

    /// <summary>LEGO penceresi açık olan set; arayüz pencere kapanınca eklenen ilk kitapçığı açar.</summary>
    public static volatile string? AcikSet;
    public static string Klasor(string kok) => Path.Combine(kok, "kitapcik");
    public static bool Lego(string? uri) => Uri.TryCreate(uri, UriKind.Absolute, out var u) && u is { Scheme: "https", IsDefaultPort: true, UserInfo: "" } && (u.Host == "lego.com" || u.Host.EndsWith(".lego.com", StringComparison.Ordinal));
    public static bool LegoPdf(string? uri) => Lego(uri) && new Uri(uri!).AbsolutePath.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase);
    /// <summary>LEGO talimat sayfasının set numarası; başka adreste null.</summary>
    public static string? SetNo(string? uri) => Lego(uri) && SayfaDeseni().Match(new Uri(uri!).AbsolutePath) is { Success: true } m ? m.Groups[1].Value : null;
    public static string Ad(string set, string uri) { var a = Regex.Replace(Path.GetFileNameWithoutExtension(new Uri(uri).AbsolutePath), "[^A-Za-z0-9_-]", ""); return set + "-" + (a == "" ? "kitapcik" : a[..Math.Min(a.Length, 80)]) + ".pdf"; }
    public static string? Yol(string kok, string? ad) => ad is not null && AdDeseni().IsMatch(ad) && File.Exists(Path.Combine(Klasor(kok), ad)) ? Path.Combine(Klasor(kok), ad) : null;
    public static FileInfo[] Listele(string kok, string? set) => set is null || !SetDeseni().IsMatch(set) || !Directory.Exists(Klasor(kok)) ? [] :
        [.. new DirectoryInfo(Klasor(kok)).GetFiles(set + "-*.pdf").Where(f => AdDeseni().IsMatch(f.Name)).OrderBy(f => f.LastWriteTimeUtc)];

    /// <summary>Kullanıcının İndir'e bastığı PDF'i indirir. Yarım kalan dosya listede görünmez.</summary>
    public static async Task IndirAsync(HttpClient h, string kok, string set, string uri, Action<int> yuzde, CancellationToken ct)
    {
        if (!LegoPdf(uri)) throw new InvalidDataException("adres");
        Directory.CreateDirectory(Klasor(kok)); var son = Path.Combine(Klasor(kok), Ad(set, uri)); var yari = son + ".yarim";
        try
        {
            using var r = await h.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, ct); r.EnsureSuccessStatusCode();
            var boy = r.Content.Headers.ContentLength ?? 0; long n = 0; var once = -1;
            await using (var g = await r.Content.ReadAsStreamAsync(ct)) await using (var f = File.Create(yari))
            {
                var t = new byte[128 * 1024];
                for (int k; (k = await g.ReadAtLeastAsync(t, t.Length, false, ct)) > 0;)
                {
                    if (n == 0 && !t.AsSpan(0, k).StartsWith("%PDF-"u8) || (n += k) > EnBuyuk) throw new InvalidDataException("PDF değil ya da çok büyük");
                    await f.WriteAsync(t.AsMemory(0, k), ct);
                    if (boy > 0 && (int)(n * 100 / boy) is var y && y != once) yuzde(once = y);
                }
            }
            if (n == 0 || boy > 0 && n != boy) throw new InvalidDataException("yarım kaldı");
            File.Move(yari, son, true); File.SetLastWriteTimeUtc(son, DateTime.UtcNow);
        }
        finally { try { File.Delete(yari); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } }
    }
}

/// <summary>LEGO'nun talimat sayfası. Yalnız lego.com içinde gezinir; İndir'e basılan PDF programın klasörüne iner ve pencere kapanır.</summary>
sealed class LegoPencere : WebPencere
{
    static readonly HttpClient Http = new(new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false }) { Timeout = TimeSpan.FromMinutes(30) };
    readonly string _set, _uri; readonly CancellationTokenSource _dur = new(); readonly HashSet<string> _inen = []; bool _iniyor;
    public LegoPencere(PcAyar ayar, Gunluk gunluk, Color zemin, string set, string uri) : base(ayar, gunluk, zemin)
    {
        (_set, _uri) = (set, uri); Kitapcik.AcikSet = set; Text = $"LEGO talimatı {set} · İndir’e bas"; StartPosition = FormStartPosition.CenterParent; ShowInTaskbar = false;
        var o = DeviceDpi / 96.0; var alan = Screen.PrimaryScreen!.WorkingArea; Size = new(Math.Min((int)(1100 * o), alan.Width), Math.Min((int)(780 * o), alan.Height));
    }
    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        try { await Hazirla(await CoreWebView2Environment.CreateAsync(null, Path.Combine(Ayar.Kok, "lego-profil"), new() { Language = "tr-TR", AreBrowserExtensionsEnabled = false })); Web.CoreWebView2.Navigate(_uri); }
        catch (Exception x) when (x is not ObjectDisposedException) { if (IsDisposed) return; Gunluk.Yaz("LEGO penceresi açılmadı " + x.GetType().Name); Close(); DisariAc(_uri); }
    }
    protected override bool IcAdres(string? uri) => Kitapcik.Lego(uri);
    protected override bool CerceveAdresi(string? uri) => uri?.StartsWith("https://", StringComparison.Ordinal) == true;
    protected override bool Yakala(string uri) { if (!Kitapcik.LegoPdf(uri)) return false; Indir(uri); return true; }
    protected override void YeniPencere(object? s, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; if (!e.IsUserInitiated || Yakala(e.Uri)) return; if (Kitapcik.Lego(e.Uri)) Web.CoreWebView2.Navigate(e.Uri); else DisariAc(e.Uri); }
    async void Indir(string uri)
    {
        if (_iniyor) return; _iniyor = true;
        try
        {
            Text = "Kitapçık iniyor…";
            await Kitapcik.IndirAsync(Http, Ayar.Kok, _set, uri, y => { if (!IsDisposed) Text = $"Kitapçık iniyor… %{y}"; }, _dur.Token);
            Gunluk.Yaz("kitapçık indi " + _set); if (IsDisposed) return;
            // Tek kitapçık varsa iş bitti; birden çoksa kullanıcı ötekilere de basar
            var kac = await Web.CoreWebView2.ExecuteScriptAsync("new Set([...document.querySelectorAll('a[href]')].map(a=>a.href).filter(h=>/\\.pdf($|\\?)/i.test(h))).size");
            _inen.Add(uri); if (int.TryParse(kac, out var n) && n > _inen.Count) Text = $"{_inen.Count} / {n} kitapçık indi · Ötekine de İndir’e bas, bitince pencereyi kapat"; else Close();
        }
        catch (OperationCanceledException) when (_dur.IsCancellationRequested) { }
        catch (Exception x) when (x is HttpRequestException or IOException or InvalidDataException or UnauthorizedAccessException or OperationCanceledException) { Gunluk.Yaz("kitapçık inmedi " + x.GetType().Name); if (!IsDisposed) Text = "Kitapçık inmedi. İndir’e yeniden bas."; }
        finally { _iniyor = false; }
    }
    protected override void OnFormClosing(FormClosingEventArgs e) { _dur.Cancel(); base.OnFormClosing(e); }
    protected override void OnFormClosed(FormClosedEventArgs e) { if (Kitapcik.AcikSet == _set) Kitapcik.AcikSet = null; base.OnFormClosed(e); }
}

/// <summary>GET /pc/kitapcik?set=N {acik, dosyalar:[{ad,zaman,boy}]} · GET /pc/kitapcik/dosya?ad= · POST /pc/kitapcik/sil?set=N. Köken denetimi Isle'de yapılmıştır.</summary>
sealed partial class Iletici
{
    async Task KitapcikIsle(HttpContext c, string yol, bool oku)
    {
        string? set = c.Request.Query["set"], ad = c.Request.Query["ad"];
        if (oku && yol == "/pc/kitapcik")
            await Json(c, 200, new() { ["acik"] = Kitapcik.AcikSet is { } a && a == set, ["dosyalar"] = new JsonArray([.. Kitapcik.Listele(_ayar.Kok, set).Select(f => (JsonNode)new JsonObject { ["ad"] = f.Name, ["zaman"] = new DateTimeOffset(f.LastWriteTimeUtc).ToUnixTimeMilliseconds(), ["boy"] = f.Length })]) });
        else if (oku && yol == "/pc/kitapcik/dosya" && Kitapcik.Yol(_ayar.Kok, ad) is { } dosya)
        {
            await using var f = new FileStream(dosya, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete);
            c.Response.ContentType = "application/pdf"; c.Response.ContentLength = f.Length;
            if (HttpMethods.IsGet(c.Request.Method)) await f.CopyToAsync(c.Response.Body, c.RequestAborted);
        }
        else if (yol == "/pc/kitapcik/sil" && HttpMethods.IsPost(c.Request.Method))
        {
            var n = 0; foreach (var f in Kitapcik.Listele(_ayar.Kok, set)) try { f.Delete(); n++; } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
            await Json(c, 200, new() { ["silinen"] = n });
        }
        else await Hata(c, 404, "Bulunamadı");
    }
}
