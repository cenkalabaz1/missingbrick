using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Alachem.MissingBrick.Paket;

namespace MissingBrick.PC;

/// <summary>Sunucunun adresi: https://ad.ağ.ts.net[:kapı] ya da bu bilgisayardaki sunucu. Kural Paket/Adres.cs'te, sunucuyla ortaktır.</summary>
static partial class SunucuAdresi
{
    [GeneratedRegex("""^https?://localhost:[0-9]{1,5}\z""")] private static partial Regex Deneme();

    public const string Kural = "Adres https://ad.ağ.ts.net:49753 biçiminde olmalı. Sunucu bu bilgisayardaysa: " + Adres.Yerel;
    /// <summary>Sunucu bu bilgisayarda: Tailscale aranmaz.</summary>
    public static bool YerelMi(Uri? u) => u is { Host: "localhost" };

    /// <summary>Yazılanı düzeltip doğrular: "ad.ağ.ts.net" da olur. Uymuyorsa null. deneme: başka kapıdaki localhost'a izin.</summary>
    public static Uri? Coz(string? yazi, bool deneme = false)
    {
        var s = (yazi ?? "").Trim().ToLowerInvariant(); if (!s.Contains("://")) s = "https://" + s;
        return Adres.Oku(s) is { } a ? new(a) : deneme && Deneme().IsMatch(s) && Uri.TryCreate(s, UriKind.Absolute, out var u) ? u : null;
    }

    public static string Yaz(Uri u) => u.GetLeftPart(UriPartial.Authority);
}

/// <summary>
/// Kapı, klasör ve sunucu adresi. Adres klasördeki ayar.json'dadır ({"hedef": "https://ad.ağ.ts.net"}), setup yazar.
/// Klasör %LOCALAPPDATA%\MissingBrickPC; sunucunun ve 1.0.0'ın klasörlerinden ayrıdır.
/// Yalnız deneme için ortam: MISSINGBRICK_PC_KOK (klasör), MISSINGBRICK_PC_PORT, MISSINGBRICK_PC_GELISTIRME=1 (localhost'un başka kapısına izin),
/// MISSINGBRICK_PC_GELISTIRME_KOK (o adres için güvenilecek kök sertifika, PEM). Doğrulama hiçbir durumda kapanmaz.
/// </summary>
sealed record PcAyar(string Kok, int Kapi, Uri? Hedef, bool Gelistirme = false, string? GelistirmeKok = null)
{
    static string? Ortam(string ad) => Environment.GetEnvironmentVariable(ad) is { Length: > 0 } d ? d : null;
    public static string VarsayilanKok => Path.GetFullPath(Ortam("MISSINGBRICK_PC_KOK") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MissingBrickPC"));
    public static int VarsayilanKapi => int.TryParse(Ortam("MISSINGBRICK_PC_PORT"), out var p) && p is > 0 and < 65536 ? p : Adres.PcKapisi;
    public static bool GelistirmeMi => Ortam("MISSINGBRICK_PC_GELISTIRME") == "1";
    /// <summary>Paketlenirken verilen adres; yoksa boş.</summary>
    public static string PaketHedefi => Assembly.GetExecutingAssembly().GetCustomAttributes<AssemblyMetadataAttribute>().FirstOrDefault(a => a.Key == "Hedef")?.Value ?? "";

    /// <summary>Güncelleme imzasının açık anahtarı (SPKI, base64); gömülmediyse boş, güncelleme kapalı.</summary>
    public static string PaketAnahtari => Assembly.GetExecutingAssembly().GetCustomAttributes<AssemblyMetadataAttribute>().FirstOrDefault(a => a.Key == "AcikAnahtar")?.Value ?? "";
    public static bool Deneme => Ortam("MISSINGBRICK_PC_KOK") is not null;

    public string Yerel => "http://localhost:" + Kapi;
    /// <summary>Her sunucu adresinin kendi pencere klasörü: oturum çerezi ve cihazdaki kopya başka adrese hiç gitmez.</summary>
    public string Profil => Path.Combine(Kok, "pencere", HedefIzi);
    /// <summary>WebView2 penceresinin klasörü. Edge penceresininkinden (Profil) ayrıdır: ikisi aynı klasörü açamaz.</summary>
    public string WebProfil => Path.Combine(Kok, "uygulama", HedefIzi);
    /// <summary>Sunucudaki verinin bu bilgisayardaki kopyası (Kopya.cs).</summary>
    public string Kopya => Path.Combine(Kok, "kopya", HedefIzi);
    string HedefIzi => Hedef is null ? "yok" : Convert.ToHexStringLower(SHA256.HashData(Encoding.ASCII.GetBytes(SunucuAdresi.Yaz(Hedef))))[..12];

    /// <summary>Ayar bozuk ya da adres kurala uymuyorsa Hedef null döner; adres sorulur, başka adrese gidilmez.</summary>
    public static PcAyar Oku(string? kok = null, int? kapi = null)
    {
        kok ??= VarsayilanKok; Uri? hedef = null;
        try { hedef = SunucuAdresi.Coz((JsonNode.Parse(File.ReadAllText(Path.Combine(kok, "ayar.json"))) as JsonObject)?["hedef"]?.GetValue<string>(), GelistirmeMi); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException or FormatException) { }
        return new(kok, kapi ?? VarsayilanKapi, hedef, GelistirmeMi, Ortam("MISSINGBRICK_PC_GELISTIRME_KOK"));
    }

    public static void Yaz(string kok, Uri hedef)
    {
        Directory.CreateDirectory(kok);
        var yol = Path.Combine(kok, "ayar.json"); var yeni = yol + ".yeni";
        File.WriteAllText(yeni, new JsonObject { ["hedef"] = SunucuAdresi.Yaz(hedef) }.ToJsonString());
        File.Move(yeni, yol, true);
    }
}

/// <summary>Programın sürümü; tek yeri Directory.Build.props (PC projesinin yanında).</summary>
static class Surum { public static readonly string Bu = Assembly.GetExecutingAssembly().GetCustomAttribute<AssemblyInformationalVersionAttribute>()!.InformationalVersion; }

/// <summary>Kısa olay günlüğü (gunluk.log). Adres yolu, hesap, yanıt gövdesi yazılmaz.</summary>
sealed class Gunluk(string kok)
{
    readonly Lock _kilit = new(); string _son = ""; long _sonZaman;
    public void Yaz(string olay)
    {
        lock (_kilit)
            try
            {
                // Bağlantı yokken aynı satır yüzlerce kez yazılmasın
                if (olay == _son && Environment.TickCount64 - _sonZaman < 60_000) return;
                _son = olay; _sonZaman = Environment.TickCount64;
                Directory.CreateDirectory(kok); var yol = Path.Combine(kok, "gunluk.log");
                if (new FileInfo(yol) is { Exists: true, Length: > 500_000 }) File.Move(yol, yol + ".eski", true);
                File.AppendAllText(yol, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {olay}\n");
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}
