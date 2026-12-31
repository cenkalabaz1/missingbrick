using System.Text.RegularExpressions;

namespace Alachem.MissingBrick.Paket;

/// <summary>Sunucu adresi. Yalnız iki biçim geçer: https://ad.ağ.ts.net[:kapı] (kapalı ağ) ve bu bilgisayardaki sunucu, http://localhost:49753.</summary>
public static partial class Adres
{
    public const int SunucuKapisi = 49753, PcKapisi = 49763;
    public const string Yerel = "http://localhost:49753";

    [GeneratedRegex(@"^https://((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){2}ts\.net)(?::([1-9][0-9]{0,4}))?/?\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)] private static partial Regex Uzak();

    /// <summary>Tek yazılışı (küçük harf, sonda / yok, 443 yazılmaz); geçersizse null.</summary>
    public static string? Oku(string? s)
    {
        s = s?.Trim(); if (string.IsNullOrEmpty(s)) return null;
        if (s.TrimEnd('/').Equals(Yerel, StringComparison.OrdinalIgnoreCase)) return s.EndsWith("//", StringComparison.Ordinal) ? null : Yerel;
        if (Uzak().Match(s) is not { Success: true } m) return null;
        var kapi = m.Groups[2].Success ? int.Parse(m.Groups[2].Value) : 443;
        return kapi > 65535 ? null : "https://" + m.Groups[1].Value.ToLowerInvariant() + (kapi == 443 ? "" : ":" + kapi);
    }
}
