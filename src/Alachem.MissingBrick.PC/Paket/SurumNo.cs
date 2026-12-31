using System.Text.RegularExpressions;

namespace Alachem.MissingBrick.Paket;

/// <summary>Sürüm sırası: 1.0.1-beta.1 &lt; 1.0.1-beta.2 &lt; 1.0.1 &lt; 1.0.2. Sunucu, PC programı ve kurucu aynı kuralı kullanır.</summary>
public static partial class SurumNo
{
    [GeneratedRegex(@"^([0-9]{1,6})\.([0-9]{1,6})\.([0-9]{1,6})(?:-([0-9A-Za-z]{1,20}(?:\.[0-9A-Za-z]{1,20}){0,3}))?\z")] private static partial Regex Desen();
    public static bool Gecerli(string? s) => s is not null && Desen().IsMatch(s);

    /// <summary>Biri okunamıyorsa 0.</summary>
    public static int Karsilastir(string? a, string? b)
    {
        if (!Gecerli(a) || !Gecerli(b)) return 0;
        Match x = Desen().Match(a!), y = Desen().Match(b!);
        for (var i = 1; i <= 3; i++) if (int.Parse(x.Groups[i].Value).CompareTo(int.Parse(y.Groups[i].Value)) is not 0 and var f) return f;
        string p = x.Groups[4].Value, q = y.Groups[4].Value;
        if (p == "" || q == "") return (p == "" ? 1 : 0) - (q == "" ? 1 : 0);
        string[] k = p.Split('.'), m = q.Split('.');
        for (var i = 0; i < Math.Min(k.Length, m.Length); i++)
        {
            bool s1 = long.TryParse(k[i], out var n1), s2 = long.TryParse(m[i], out var n2);
            var f = s1 && s2 ? n1.CompareTo(n2) : s1 != s2 ? (s1 ? -1 : 1) : string.CompareOrdinal(k[i], m[i]);
            if (f != 0) return f;
        }
        return k.Length.CompareTo(m.Length);
    }
}
