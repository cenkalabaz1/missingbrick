namespace Alachem.MissingBrick.Paket;

/// <summary>Arayüzün içerik güvenlik kuralı (CSP). Sunucu da, arayüzü kendi içinden veren PC programı da bunu gönderir.</summary>
public static class SayfaKurali
{
    public const string Csp = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: https:; connect-src 'self'; " +
                              "object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'";
}
