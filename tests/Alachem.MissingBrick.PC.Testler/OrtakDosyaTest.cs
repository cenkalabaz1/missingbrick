using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using Xunit;

/// <summary>KurOrtak.cs ve KaldirPenceresi.cs dört uygulamada aynı dosyadır (Alachemin ayrı depodadır, o yüzden özet yazılı). Bilerek değiştirdiysen: dosyayı dört uygulamaya kopyala, buradaki özeti dört testte yenile.</summary>
public class OrtakDosyaTest
{
    [Theory]
    [InlineData("KurOrtak.cs", "44b6aa22a286e86000437d61ec97bf8ecd1cc823a92af39c4261d083734c37f8")]
    [InlineData("KaldirPenceresi.cs", "a2c5bf6b79d9b19d32b08405149734ddda058943dc051adfaf9062fa5b285ee5")]
    public void Dort_uygulamada_ayni(string dosya, string ozet)
    {
        var k = AppContext.BaseDirectory; while (!Directory.Exists(Path.Combine(k, "src", "Alachem.MissingBrick.PC"))) k = Path.GetDirectoryName(k)!;
        var ic = File.ReadAllText(Path.Combine(k, "src", "Alachem.MissingBrick.PC", dosya), Encoding.Latin1).Replace("\r\n", "\n");
        Assert.Equal(ozet, Convert.ToHexString(SHA256.HashData(Encoding.Latin1.GetBytes(ic))), ignoreCase: true);
    }

    /// <summary>Güncelleme ekranı MissingBrick, TabletDeck ve Alachemin'de aynı dosyadır. Değiştirdiysen üçüne kopyala, üç testte özeti yenile.</summary>
    [Fact]
    public void Guncelleme_ekrani_ayni_surum_notu_guncel()
    {
        var k = AppContext.BaseDirectory; while (!Directory.Exists(Path.Combine(k, "src", "Alachem.MissingBrick.PC"))) k = Path.GetDirectoryName(k)!;
        var ic = File.ReadAllText(Path.Combine(k, "src/Alachem.MissingBrick.PC/kaynaklar/guncelleme.js"), Encoding.Latin1).Replace("\r\n", "\n");
        Assert.Equal("185ee67e70f4ead5ad3e79fdeb673123f37c45ce12c58ccf488a37e064d72436", Convert.ToHexString(SHA256.HashData(Encoding.Latin1.GetBytes(ic))), ignoreCase: true);
        var surum = System.Text.Json.JsonDocument.Parse(File.ReadAllText(Path.Combine(k, "src/Alachem.MissingBrick.PC/kaynaklar/surum-notu.json"))).RootElement.GetProperty("surum").GetString();
        Assert.Contains($"<Version>{surum}<", File.ReadAllText(Path.Combine(k, "src/Alachem.MissingBrick.PC/Directory.Build.props")));
    }
}
