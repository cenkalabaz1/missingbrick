using Alachem.MissingBrick.Paket;

// PC ve sunucu depolarında aynı dosya: imza metni ya da denetimi bir yanda değişirse burada kalır. Anahtar yalnız bu örnek içindir, özel yarısı saklanmadı.
public class ImzaOrnekTest
{
    const string Acik = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEwdpnZt6rAyYydoIbV1elh1pBc9WwDtUiRtIIu8NY5P5kSuk7Axhjlcp3XPvfHKjPjdv8sM9i45cjAq7A1bfuOg==";
    const string Imza = "MEQCIGinlaBQExNIMhpX7e5kaTatw9V/jobSzhvP/Qt/gpjrAiAvKcA9i58OY/D9PXuocYam1ouRo2NY+d4tVqnpPmIRPw==";

    [Fact] public void SabitOrnek()
    {
        var metin = PaketImza.Metin("1.0.1", "MissingBrick-Kur-1.0.1.exe", 12345, new string('0', 64), "2026-12-25", ["Örnek not"]);
        Assert.Equal("MissingBrick-PC-1\n1.0.1\nMissingBrick-Kur-1.0.1.exe\n12345\n" + new string('0', 64) + "\n2026-12-25\n[\"Örnek not\"]", metin);
        using var acik = PaketImza.Oku(Acik)!;
        Assert.True(PaketImza.Dogru(acik, metin, Convert.FromBase64String(Imza)));
        Assert.False(PaketImza.Dogru(acik, metin + " ", Convert.FromBase64String(Imza)));
    }
}
