using System.Drawing;
using KurOrtak;
using Microsoft.Win32;
using Alachem.MissingBrick.Paket;

namespace MissingBrick.PC.Testler;

public sealed class AyarTest
{
    /// Derleme, PC paketine girmemesi gereken dosyada durur; dosyasız geçer
    [Theory] [InlineData("x.sql")] [InlineData("sunucu.env")] [InlineData("Npgsql.dll")] [InlineData("Alachem.MissingBrick.dll")] [InlineData("OpenCvSharp.dll")] [InlineData(null)]
    public void YasakDosya_PaketeGiremez(string? ad)
    {
        var d = new DirectoryInfo(AppContext.BaseDirectory); while (!Directory.Exists(Path.Combine(d.FullName, "src", "Alachem.MissingBrick.PC"))) d = d.Parent!;
        var gecici = Directory.CreateTempSubdirectory("missingbrick-yasak-").FullName;
        try
        {
            var ek = Path.Combine(gecici, "ek.targets");
            if (ad is not null) File.WriteAllText(Path.Combine(gecici, ad), "x");
            File.WriteAllText(ek, ad is null ? "<Project/>" : $"""<Project><ItemGroup><None Include="{Path.Combine(gecici, ad)}" CopyToOutputDirectory="PreserveNewest"/></ItemGroup></Project>""");
            var b = new System.Diagnostics.ProcessStartInfo("dotnet") { RedirectStandardOutput = true, UseShellExecute = false, CreateNoWindow = true };
            foreach (var x in new[] { "msbuild", Path.Combine(d.FullName, "src", "Alachem.MissingBrick.PC", "Alachem.MissingBrick.PC.csproj"), "-nologo", "-nodeReuse:false", "-t:YasakDosyaDenetle", "-p:CustomAfterMicrosoftCommonTargets=" + ek }) b.ArgumentList.Add(x);
            using var s = System.Diagnostics.Process.Start(b)!; var cikti = s.StandardOutput.ReadToEnd(); s.WaitForExit();
            if (ad is null) Assert.True(s.ExitCode == 0, cikti);
            else { Assert.NotEqual(0, s.ExitCode); Assert.Contains(ad, cikti); }
        }
        finally { Directory.Delete(gecici, true); }
    }

    [Theory]
    [InlineData("https://missingbrick.ornek-ag.ts.net", "https://missingbrick.ornek-ag.ts.net")] [InlineData(" Missingbrick.Ornek.ts.net/ ", "https://missingbrick.ornek.ts.net")]
    [InlineData("http://missingbrick.ornek.ts.net", null)] [InlineData("https://missingbrick.ornek.ts.net:8443", "https://missingbrick.ornek.ts.net:8443")] [InlineData("https://missingbrick.ornek.ts.net/yol", null)] [InlineData("https://a@missingbrick.ornek.ts.net", null)]
    [InlineData("https://missingbrick.ornek.ts.net.kotu.com", null)] [InlineData("https://ornek.ts.net", null)] [InlineData("https://kotu.com", null)] [InlineData("https://localhost:24971", null)] [InlineData("https://-a.b.ts.net", null)]
    [InlineData("http://localhost:49753", "http://localhost:49753")] [InlineData(" http://LOCALHOST:49753/ ", "http://localhost:49753")] [InlineData("http://localhost:49741", null)] [InlineData("http://localhost", null)] [InlineData("http://localhost:49753/yol", null)] [InlineData("http://127.0.0.1:49753", null)] [InlineData("http://[::1]:49753", null)]
    [InlineData("https://localhost:49753", null)] [InlineData("localhost:49753", null)] [InlineData("http://localhost:49753@kotu.com", null)] [InlineData("http://a@localhost:49753", null)] [InlineData("http://localhost.kotu.com:49753", null)] [InlineData("http://localhost:497530", null)]
    [InlineData("Missingbrick.Ornek.ts.net:49755/", "https://missingbrick.ornek.ts.net:49755")] [InlineData("https://missingbrick.ornek.ts.net:443", "https://missingbrick.ornek.ts.net")] [InlineData("https://missingbrick.ornek.ts.net:0", null)] [InlineData("https://missingbrick.ornek.ts.net:65536", null)] [InlineData("https://missingbrick.ornek.ts.net:", null)] [InlineData("https://missingbrick.ornek.ts.net:8443/yol", null)] [InlineData("http://missingbrick.ornek.ts.net:8443", null)]
    [InlineData("https://a.b.ts.net\n", "https://a.b.ts.net")] [InlineData("", null)] [InlineData(null, null)]
    public void AdresKurali(string? yazi, string? beklenen) => Assert.Equal(beklenen, SunucuAdresi.Coz(yazi) is { } u ? SunucuAdresi.Yaz(u) : null);

    [Fact] public void YerelAdres_YalnizGelistirmede() { Assert.NotNull(SunucuAdresi.Coz("https://localhost:24971", true)); Assert.Null(SunucuAdresi.Coz("http://localhost:24971")); Assert.Null(SunucuAdresi.Coz("https://localhost:1@kotu.com", true)); }

    [Theory] [InlineData("4.0.0-beta.1", "4.0.0-beta.2", -1)] [InlineData("1.0.1", "1.0.0", 1)] [InlineData("4.0.0-beta.10", "4.0.0-beta.9", 1)] [InlineData("4.0.0", "4.0.0-beta.9", 1)] [InlineData("4.0.0", "4.0.0", 0)] [InlineData("4.10.0", "4.9.9", 1)] [InlineData("bozuk", "4.0.0", 0)]
    public void SurumSirasi(string a, string b, int f) => Assert.Equal(f, Math.Sign(SurumNo.Karsilastir(a, b)));

    [Fact] public void Profil_HerAdresteAyri() { var a = new PcAyar("k", 1, SunucuAdresi.Coz("a.b.ts.net")); Assert.NotEqual(a.Profil, (a with { Hedef = SunucuAdresi.Coz("c.b.ts.net") }).Profil); }

    [Fact] public void YerelAdres_AyardanOkunur()
    {
        var kok = Path.Combine(Path.GetTempPath(), "missingbrick-pc-test-" + Guid.NewGuid().ToString("N"));
        try { PcAyar.Yaz(kok, SunucuAdresi.Coz(Adres.Yerel)!); Assert.Equal(Adres.Yerel, SunucuAdresi.Yaz(PcAyar.Oku(kok, 1).Hedef!)); } finally { Directory.Delete(kok, true); }
        Assert.Contains("Bu bilgisayardaki", BagDurum.Yap(BagDurum.YanitYok, null, true).Ileti); Assert.Contains("Raspberry Pi", BagDurum.Yap(BagDurum.YanitYok).Ileti);
    }

    [Theory] [InlineData("http://localhost:49763/", true, false)] [InlineData("http://localhost:49731/", false, false)] [InlineData("https://localhost:49763/", false, false)] [InlineData("http://localhost:49763@kotu.com/", false, false)]
    [InlineData("https://www.bricklink.com/x?S=1", false, true)] [InlineData("file:///c:/x.exe", false, false)] [InlineData("ms-settings:", false, false)] [InlineData("https://a:b@site.com/", false, false)] [InlineData("http://127.0.0.1:80/", false, false)] [InlineData("javascript:alert(1)", false, false)] [InlineData(null, false, false)]
    public void Gezinme_YalnizUygulama_DisariYalnizWeb(string? adres, bool ic, bool dis) { Assert.Equal(ic, Gezinme.Ic(adres, "http://localhost:49763")); Assert.Equal(dis, Gezinme.Dis(adres)); }

    [Fact] public void PencereYeri_EkranDisindaysaKullanilmaz()
    {
        Rectangle[] e = [new(0, 0, 1920, 1040)]; Assert.Equal(new Rectangle(100, 100, 800, 700), new PencereYeri(100, 100, 800, 700).Uygun(e)); Assert.Null(new PencereYeri(2500, 100, 800, 700).Uygun(e)); Assert.Null(new PencereYeri(100, 1035, 800, 700).Uygun(e)); Assert.Null(new PencereYeri().Uygun(e));
    }

    [Fact] public void KapiIletisi_ProgramiSoyler() => Assert.Contains("(node)", Pencere.KapiIletisi("node", 49763));
}

public sealed class KurulumTest : IDisposable
{
    readonly string _kok = Path.Combine(Path.GetTempPath(), "missingbrick pc test ğü & % " + Guid.NewGuid().ToString("N")); readonly string _kayit = @"Software\AlachemDeneme-" + Guid.NewGuid().ToString("N");
    readonly KurYerleri _yer; readonly Kurulum _k; readonly string _setup;
    public KurulumTest()
    {
        _yer = new(Path.Combine(_kok, "Program"), Path.Combine(_kok, "Veri"), Path.Combine(_kok, "Masaustu"), Path.Combine(_kok, "Baslat"), _kayit); _k = Yap(_yer);
        Directory.CreateDirectory(_kok); _setup = Path.Combine(_kok, "MissingBrick-Kur.exe"); File.WriteAllText(_setup, "bir");
    }
    public void Dispose() { Registry.CurrentUser.DeleteSubKeyTree(_kayit, false); Directory.Delete(_kok, true); }
    static void Baglanti(string yer, string hedef)
    {
        using var p = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("cmd.exe") { ArgumentList = { "/d", "/c", "mklink", "/J", yer, hedef }, UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true })!; p.WaitForExit(); Assert.Equal(0, p.ExitCode);
    }
    static Kurulum Yap(KurYerleri y, Func<string, bool>? calisir = null, Func<string, Action<string>, IProgramIsi>? is_ = null) => new(y, 24973) { Calisir = calisir ?? (_ => true), IsAc = is_ ?? KurYerleri.Uygulama.Ac };
    object? Kayit(string ad) { using var a = Registry.CurrentUser.OpenSubKey(_kayit); return a?.GetValue(ad); }
    static readonly Uri A = SunucuAdresi.Coz("a.b.ts.net")!;

    [Fact] public void Kur_UstuneKur_Kaldir()
    {
        _k.Kur(_setup, A, true);
        Assert.Equal("bir", File.ReadAllText(_yer.Exe)); Assert.Equal(A, PcAyar.Oku(_yer.Veri, 1).Hedef); Assert.Equal(Surum.Bu, _k.KuruluSurum); Assert.Equal($"\"{_yer.Exe}\" --kaldir", Kayit("UninstallString"));
        foreach (var k in new[] { _yer.Masaustu, _yer.Baslat }) Assert.Equal(_yer.Exe, Kisayol.Hedef(Path.Combine(k, "MissingBrick.lnk")), true);
        Assert.True(new FileInfo(Path.Combine(_yer.Program, "LISANSLAR.md")).Length > 0);

        File.WriteAllText(_setup, "iki"); File.Delete(Path.Combine(_yer.Masaustu, "MissingBrick.lnk")); var kopya = Path.Combine(_yer.Veri, "pencere", "x"); Directory.CreateDirectory(kopya); File.WriteAllText(Path.Combine(kopya, "liste"), "1");
        _k.Kur(_setup, null, _k.MasaustuVar);
        Assert.Equal("iki", File.ReadAllText(_yer.Exe)); Assert.Equal(A, PcAyar.Oku(_yer.Veri, 1).Hedef); Assert.True(File.Exists(Path.Combine(kopya, "liste"))); Assert.False(File.Exists(Path.Combine(_yer.Masaustu, "MissingBrick.lnk")));
        Assert.Equal(SunucuAdresi.Yaz(A), _k.OnAdres(null));

        _k.Kaldir(false);
        Assert.False(Directory.Exists(_yer.Program)); Assert.Null(Kayit("DisplayName")); Assert.False(File.Exists(Path.Combine(_yer.Baslat, "MissingBrick.lnk"))); Assert.True(File.Exists(Path.Combine(kopya, "liste"))); Assert.Equal(A, PcAyar.Oku(_yer.Veri, 1).Hedef);
        File.WriteAllText(Path.Combine(_yer.Veri, "kullanicinin.txt"), "x"); _k.Kaldir(true);
        Assert.Equal(["kullanicinin.txt"], Directory.GetFileSystemEntries(_yer.Veri).Select(Path.GetFileName)); File.Delete(Path.Combine(_yer.Veri, "kullanicinin.txt")); _k.Kaldir(true); Assert.False(Directory.Exists(_yer.Veri));
    }

    [Fact] public void SecilenKlasor_KuralVeHatirlama()
    {
        var dolu = Path.Combine(_kok, "dolu", "MissingBrick"); Directory.CreateDirectory(dolu); File.WriteAllText(Path.Combine(dolu, "benim.txt"), "x");
        Assert.Contains("başka dosyalar", Assert.Throws<Kurulum.KurHatasi>(() => _k.KlasorSec(Path.Combine(_kok, "dolu"))).Message); Assert.Throws<Kurulum.KurHatasi>(() => _k.KlasorSec(@"\\sunucu\pay")); Assert.Equal(_yer.Program, _k.Klasor);
        var yeni = Path.Combine(_kok, "D yeri"); Directory.CreateDirectory(yeni); _k.KlasorSec(yeni); Assert.Equal(Path.Combine(yeni, "MissingBrick"), _k.Klasor); Assert.Empty(Directory.GetFileSystemEntries(yeni)); _k.KlasorSec(_k.Klasor); Assert.Equal(Path.Combine(yeni, "MissingBrick"), _k.Klasor);
        _k.Kur(_setup, A, false); Assert.True(File.Exists(Path.Combine(yeni, "MissingBrick", KurYerleri.ExeAdi))); Assert.Equal(_k.Klasor, Kayit("InstallLocation")); Assert.Equal(_k.Klasor, KurYerleri.Kayitli(_yer).Program);
        _k.Kaldir(false); Assert.False(Directory.Exists(_k.Klasor)); Assert.True(Directory.Exists(yeni)); Assert.Equal(_yer.Program, KurYerleri.Kayitli(_yer).Program);
    }

    [Fact] public void UygulamalarListesi_VeGorevCubuguKimligi()
    {
        _k.Kur(_setup, A, true); Assert.Equal(("MissingBrick", "ALACHEM", _yer.Exe, Surum.Bu), (Kayit("DisplayName"), Kayit("Publisher"), Kayit("DisplayIcon"), Kayit("DisplayVersion"))); Assert.IsType<int>(Kayit("EstimatedSize"));
        Assert.Equal(KurYerleri.UygulamaKimligi, Kisayol.KimlikOku(Path.Combine(_yer.Baslat, "MissingBrick.lnk"))); Assert.True(new FileInfo(Path.Combine(_yer.Program, "WebView2Loader.dll")).Length > 50_000);
        // Uygulamanın kendi klasörleri veriyle birlikte silinir
        foreach (var a in new[] { "uygulama", "guncelleme" }) { Directory.CreateDirectory(Path.Combine(_yer.Veri, a)); File.WriteAllText(Path.Combine(_yer.Veri, a, "x"), "1"); } File.WriteAllText(Path.Combine(_yer.Veri, "pencere.json"), "{}");
        _k.Kaldir(true); Assert.False(Directory.Exists(_yer.Veri)); Assert.False(Directory.Exists(_yer.Program));
    }

    [Fact] public void YaridaKalanKurulum_EskisiDurur()
    {
        _k.Kur(_setup, A, false); using (var a = Registry.CurrentUser.OpenSubKey(_kayit, true)!) a.SetValue("DisplayVersion", "1.0.0"); File.WriteAllText(_setup, "iki");
        void Durur() { Assert.Equal("bir", File.ReadAllText(_yer.Exe)); Assert.Equal("1.0.0", _k.KuruluSurum); Assert.Equal(A, PcAyar.Oku(_yer.Veri, 1).Hedef); foreach (var x in new[] { ".yeni", ".eski", ".yarim" }) Assert.False(Path.Exists(_yer.Program + x)); }
        // Yeni sürüm çalışmıyor
        Assert.Contains("çalışmadı", Assert.Throws<Kurulum.KurHatasi>(() => Yap(_yer, _ => false).Kur(_setup, null, false)).Message); Durur();
        // Yer değiştirdikten sonraki adım (kısayol) olmuyor
        File.WriteAllText(_yer.Masaustu, "klasör değil"); Assert.Throws<Kurulum.KurHatasi>(() => _k.Kur(_setup, null, true)); Durur(); File.Delete(_yer.Masaustu);
        // Exe'yi başka program tutuyor
        using (File.Open(_yer.Exe, FileMode.Open, FileAccess.Read, FileShare.Read)) Assert.Throws<Kurulum.KurHatasi>(() => _k.Kur(_setup, null, false)); Durur();
        // Elektrik yer değiştirirken kesildi: denenmemiş yenisi değil, .eski'deki sağlam sürüm tutulur
        Directory.Move(_yer.Program, _yer.Program + ".eski"); Directory.CreateDirectory(_yer.Program); File.WriteAllText(_yer.Exe, "yarım"); File.WriteAllText(_yer.Program + ".yarim", "");
        Assert.Throws<Kurulum.KurHatasi>(() => Yap(_yer, _ => false).Kur(_setup, null, false)); Durur();
        _k.Kur(_setup, null, false); Assert.Equal("iki", File.ReadAllText(_yer.Exe)); Assert.Equal(Surum.Bu, _k.KuruluSurum); Assert.False(Directory.Exists(_yer.Program + ".eski"));
    }

    [Fact] public void EskiYerdenTasima_TekKayit_VeriVeBaskaKlasorDurur()
    {
        var eski = Path.Combine(_kok, "Programs", "MissingBrick"); var sabit = Path.Combine(_kok, "Sabit"); var ilk = _yer with { EskiProgram = eski, Sabitler = [sabit] };
        Yap(ilk with { Program = eski }).Kur(_setup, A, true); File.WriteAllText(Path.Combine(eski, "WebView2Loader.dll.yeni"), "x"); File.WriteAllText(Path.Combine(_kok, "Programs", "komsu.txt"), "x");
        Directory.CreateDirectory(sabit); File.Copy(Path.Combine(_yer.Baslat, "MissingBrick.lnk"), Path.Combine(sabit, "MissingBrick.lnk")); File.WriteAllText(_setup, "iki");
        KurYerleri Y() => KurYerleri.Kayitli(ilk); string Hedef(string k) => Kisayol.Hedef(Path.Combine(k, "MissingBrick.lnk")); var klasorler = new[] { _yer.Baslat, _yer.Masaustu, sabit };
        Assert.Equal((_yer.Program, eski), (Y().Program, Y().Tasinacak)); Assert.True(Yap(Y()).Kurulu); Assert.True(Yap(Y()).MasaustuVar); Assert.Equal(Surum.Bu, Yap(Y()).KuruluSurum);
        // İzin verilmedi, yenisi çalışmadı: eski yer, kısayol ve kayıt olduğu gibi
        foreach (var k in new[] { Yap(Y(), is_: (_, _) => throw new AdimHatasi("Yönetici izni verilmedi.")), Yap(Y(), _ => false) })
        {
            Assert.Throws<Kurulum.KurHatasi>(() => k.Kur(_setup, null, true)); Assert.Equal("bir", File.ReadAllText(Path.Combine(eski, KurYerleri.ExeAdi))); Assert.Equal(eski, Kayit("InstallLocation")); Assert.False(Directory.Exists(_yer.Program));
            foreach (var x in klasorler) Assert.Equal(Path.Combine(eski, KurYerleri.ExeAdi), Hedef(x), true);
        }
        Yap(Y()).Kur(_setup, null, true); Assert.Equal("iki", File.ReadAllText(_yer.Exe)); Assert.False(Directory.Exists(eski)); Assert.True(File.Exists(Path.Combine(_kok, "Programs", "komsu.txt")));
        foreach (var x in klasorler) { Assert.Equal(_yer.Exe, Hedef(x), true); Assert.Single(Directory.GetFiles(x)); }
        Assert.Equal(_yer.Program, Kayit("InstallLocation")); Assert.Contains(_yer.Exe, (string)Kayit("UninstallString")!); Assert.Null(Y().Tasinacak); Assert.Equal(A, PcAyar.Oku(_yer.Veri, 1).Hedef);
        // Kullanıcının kendi seçtiği klasör taşınmaz
        Yap(Y()).Kaldir(false); var secilen = Path.Combine(_kok, "D", "MissingBrick"); Yap(ilk with { Program = secilen }).Kur(_setup, null, false); Assert.Equal((secilen, null), (Y().Program, Y().Tasinacak));
    }

    [Fact] public void Kaldir_VeriVeYedekAyri_KomsuVeBaglantiDurur()
    {
        _k.Kur(_setup, A, false); var komsu = Path.Combine(_kok, "Veri2", "pencere"); Directory.CreateDirectory(komsu); File.WriteAllText(Path.Combine(komsu, "benim"), "x");
        var yedek = Path.Combine(_yer.Yedekler, "missingbrick-20270101-030000.tar.age"); Directory.CreateDirectory(_yer.Yedekler); File.WriteAllText(yedek, "y"); File.WriteAllText(Path.Combine(_yer.Yedekler, "benim.txt"), "x");
        Baglanti(Path.Combine(_yer.Veri, "pencere"), komsu);   // içerideki bağlantının kendisi silinir, gösterdiği durur
        _k.Kaldir(false); Assert.True(File.Exists(Path.Combine(_yer.Veri, "ayar.json"))); Assert.True(File.Exists(yedek)); Assert.False(Directory.Exists(_yer.Program));
        _k.Kur(_setup, null, false); Assert.Equal(A, PcAyar.Oku(_yer.Veri, 1).Hedef);   // yeniden kurunca kaldığı yerden
        _k.Kaldir(true); Assert.False(Directory.Exists(_yer.Veri)); Assert.True(File.Exists(yedek)); Assert.True(File.Exists(Path.Combine(komsu, "benim")));
        _k.Kaldir(false, true); Assert.False(File.Exists(yedek)); Assert.True(File.Exists(Path.Combine(_yer.Yedekler, "benim.txt")));
        // Veri klasörünün kendisi bağlantıysa silinmez
        File.WriteAllText(Path.Combine(_kok, "Veri2", "ayar.json"), "x"); Baglanti(_yer.Veri, Path.Combine(_kok, "Veri2")); Assert.Contains("bağlantı", Assert.Throws<Kurulum.KurHatasi>(() => _k.Kaldir(true)).Message); Assert.True(File.Exists(Path.Combine(_kok, "Veri2", "ayar.json"))); Directory.Delete(_yer.Veri);
    }

    [Fact] public void TamSurumunKisayolu_Durur()
    {
        Directory.CreateDirectory(_yer.Masaustu); var tam = Path.Combine(_yer.Masaustu, "MissingBrick.lnk"); var baska = Path.Combine(_kok, "MissingBrick-ac.cmd"); File.WriteAllText(baska, ""); Kisayol.Yaz(tam, baska, "tam");
        _k.Kur(_setup, A, true); Assert.Equal(baska, Kisayol.Hedef(tam), true); Assert.Equal(_yer.Exe, Kisayol.Hedef(Path.Combine(_yer.Masaustu, "MissingBrick PC.lnk")), true);
        _k.Kaldir(true); Assert.True(File.Exists(tam)); Assert.False(File.Exists(Path.Combine(_yer.Masaustu, "MissingBrick PC.lnk")));
    }

    [Fact] public void DahaYeniKurulu_Bilinir() { _k.Kur(_setup, A, false); using (var a = Registry.CurrentUser.OpenSubKey(_kayit, true)!) a.SetValue("DisplayVersion", "99.0.0"); Assert.True(_k.DahaYeniKurulu); }

    [Fact] public void Sunucumuz_YalnizTailscaleKartindan()
    {
        Assert.Equal("https://missingbrick.ag1.ts.net", Ag.Sunucumuz([("Intel Wi-Fi", "kotu.ts.net"), ("Tailscale Tunnel", "Ag1.ts.net")]));
        foreach (var k in new[] { ("Intel Wi-Fi", "kotu.ts.net"), ("Tailscale Tunnel", ""), ("Tailscale Tunnel", "ev.local") }) Assert.Equal("", Ag.Sunucumuz([k]));
    }

    [Fact] public void OnAdres_YandakiDosyadan_KotuAdresAlinmaz()
    {
        Assert.Equal("", _k.OnAdres(_kok)); var d = Path.Combine(_kok, "MissingBrick-adres.txt"); File.WriteAllText(d, "http://a.b.ts.net"); Assert.Equal("", _k.OnAdres(_kok)); File.WriteAllText(d, "https://a.b.ts.net\r\n"); Assert.Equal("https://a.b.ts.net", _k.OnAdres(_kok));
    }

    [Fact] public void BozukAyar_BaskaAdreseGitmez() { Directory.CreateDirectory(_yer.Veri); foreach (var s in new[] { "{", "[]", "{\"hedef\":5}", "{\"hedef\":\"https://kotu.com\"}" }) { File.WriteAllText(Path.Combine(_yer.Veri, "ayar.json"), s); Assert.Null(PcAyar.Oku(_yer.Veri, 1).Hedef); } }
}
