using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Alachem.MissingBrick.Paket;

/// <summary>PC paketinin bilgisi (pc.json). Yalnız biçimi tam ve imzası doğru olan okunur.</summary>
public sealed partial record PcBilgi(string Surum, string Dosya, long Boy, string Sha256, string Tarih, string[] Notlar)
{
    public const long EnCok = 250L << 20;
    [GeneratedRegex(@"^[0-9a-f]{64}\z")] private static partial Regex OzetDeseni();

    /// <summary>Biçim, ad ya da imza tutmuyorsa null.</summary>
    public static PcBilgi? Oku(ReadOnlySpan<byte> json, ECDsa acik)
    {
        try
        {
            if (JsonNode.Parse(json, null, new JsonDocumentOptions { AllowDuplicateProperties = false }) is not JsonObject j) return null;
            string S(string ad) => j[ad]!.GetValue<string>();
            var p = new PcBilgi(S("surum"), S("dosya"), j["boy"]!.GetValue<long>(), S("sha256"), S("tarih"), j["notlar"]!.AsArray().Select(x => x!.GetValue<string>()).ToArray());
            if (!SurumNo.Gecerli(p.Surum) || p.Dosya != $"MissingBrick-Kur-{p.Surum}.exe" || p.Boy is <= 0 or > EnCok || !OzetDeseni().IsMatch(p.Sha256)
                || !DateOnly.TryParseExact(p.Tarih, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _) || p.Notlar.Length > 100) return null;
            return PaketImza.Dogru(acik, PaketImza.Metin(p.Surum, p.Dosya, p.Boy, p.Sha256, p.Tarih, p.Notlar), Convert.FromBase64String(S("imza"))) ? p : null;
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or FormatException or NullReferenceException or ArgumentException) { return null; }
    }
}
