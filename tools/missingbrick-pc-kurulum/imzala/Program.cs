// Güncelleme paketlerinin imza aracı.
//   imzala anahtar <ozel.dpapi> <acik.pem>     yeni P-256 çifti; özel anahtar bu Windows hesabına bağlı şifreli (DPAPI) yazılır, var olanın üstüne yazmaz
//   imzala pc <setup.exe> <surum> <tarih> <notlar.md> <ozel.dpapi> <acik.pem> <paket.tar>     sunucuya yüklenen PC paketi (pc.json + setup)
using System.Formats.Tar;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using Alachem.MissingBrick.Paket;

Console.OutputEncoding = new UTF8Encoding(false);
byte[] baglam = "MissingBrick imza"u8.ToArray();
try
{
    switch (args)
    {
        case ["anahtar", var ozel, var acik]:
        {
            foreach (var y in new[] { ozel, acik }) if (File.Exists(y)) throw new IOException("Zaten var, üstüne yazılmadı: " + y);
            using var k = ECDsa.Create(ECCurve.NamedCurves.nistP256); var duz = k.ExportPkcs8PrivateKey();
            try { using var f = new FileStream(ozel, FileMode.CreateNew); f.Write(ProtectedData.Protect(duz, baglam, DataProtectionScope.CurrentUser)); }
            finally { CryptographicOperations.ZeroMemory(duz); }
            File.WriteAllText(acik, PemEncoding.WriteString("PUBLIC KEY", k.ExportSubjectPublicKeyInfo()) + "\n"); return 0;
        }
        case ["pc", var setup, var surum, var tarih, var notDosyasi, var ozel, var acik, var tar]:
        {
            var notlar = File.ReadLines(notDosyasi).Where(x => x.StartsWith("- ", StringComparison.Ordinal)).Select(x => x[2..].Trim()).ToArray(); var ad = Path.GetFileName(setup);
            if (notlar.Length == 0) throw new IOException("Sürüm notu yok (\"- \" ile başlayan satır): " + notDosyasi);
            long boy; string oz; using (var f = File.OpenRead(setup)) { boy = f.Length; oz = Convert.ToHexStringLower(SHA256.HashData(f)); }
            var imza = Imzala(ozel, acik, Encoding.UTF8.GetBytes(PaketImza.Metin(surum, ad, boy, oz, tarih, notlar)));
            var json = JsonSerializer.SerializeToUtf8Bytes(new { surum, dosya = ad, boy, sha256 = oz, tarih, notlar, imza = Convert.ToBase64String(imza) }, new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping, WriteIndented = true });
            // Sunucunun ve programın okuduğu kodla denetlenir: ad, sürüm, tarih ve boy kuralları da orada
            using (var a = Acik(acik)) if (PcBilgi.Oku(json, a) is null) throw new IOException("Bilgi kurala uymuyor: ad, sürüm, tarih ya da boy.");
            TarYaz(tar, [("pc.json", new MemoryStream(json)), (ad, File.OpenRead(setup))]); return 0;
        }
        default: Console.Error.WriteLine("Kullanım: Program.cs'in başında."); return 2;
    }
}
catch (Exception e) when (e is IOException or UnauthorizedAccessException or CryptographicException or ArgumentException or InvalidCastException) { Console.Error.WriteLine(e.Message); return 1; }

static ECDsa Acik(string pem) { using var k = ECDsa.Create(); k.ImportFromPem(File.ReadAllText(pem)); return PaketImza.Oku(Convert.ToBase64String(k.ExportSubjectPublicKeyInfo())) ?? throw new CryptographicException("Açık anahtar P-256 değil."); }
byte[] Imzala(string ozel, string acik, byte[] metin)
{
    using var k = ECDsa.Create(); var duz = ProtectedData.Unprotect(File.ReadAllBytes(ozel), baglam, DataProtectionScope.CurrentUser);
    try { k.ImportPkcs8PrivateKey(duz, out _); } finally { CryptographicOperations.ZeroMemory(duz); }
    var s = Encoding.UTF8.GetString(metin); var imza = PaketImza.Imzala(k, s);
    // Programlara gömülen açık anahtar bu özel anahtarın eşi değilse paket hiçbir yerde kabul edilmez
    using var a = Acik(acik); return PaketImza.Dogru(a, s, imza) ? imza : throw new CryptographicException("Açık ve özel anahtar birbirinin eşi değil.");
}
static void TarYaz(string yol, IEnumerable<(string Ad, Stream Veri)> ic)
{
    using var h = File.Create(yol); using var w = new TarWriter(h, TarEntryFormat.Ustar);
    foreach (var (ad, v) in ic) using (v) w.WriteEntry(new UstarTarEntry(TarEntryType.RegularFile, ad) { DataStream = v });
}
