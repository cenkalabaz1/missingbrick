using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;
using Alachem.MissingBrick.Paket;

namespace MissingBrick.PC;

/// <summary>
/// Kurulan yerler. Hepsi kullanıcının kendi hesabındadır, yönetici izni istenmez.
/// Deneme için MISSINGBRICK_PC_KUR_KOK (bütün klasörler onun altında) ile MISSINGBRICK_PC_KUR_KAYIT (HKCU altında anahtar) birlikte verilir.
/// </summary>
sealed record KurYerleri(string Program, string Veri, string Masaustu, string Baslat, string Kayit)
{
    public const string ExeAdi = "Alachem.MissingBrick.PC.exe";
    /// <summary>Görev çubuğu kimliği; kısayollarda da yazar, sabitlenen simge açılan pencereyle birleşir.</summary>
    public const string UygulamaKimligi = "ALACHEM.MissingBrick";
    public string Exe => Path.Combine(Program, ExeAdi);

    public static bool Deneme => Environment.GetEnvironmentVariable("MISSINGBRICK_PC_KUR_KOK") is { Length: > 0 };

    /// <summary>Kurulu program hangi klasördeyse orası (kullanıcı seçmiş olabilir); kurulu değilse varsayılan.</summary>
    public static KurYerleri Varsayilan() => Kayitli(Ilk());
    internal static KurYerleri Kayitli(KurYerleri y)
    {
        using var k = Registry.CurrentUser.OpenSubKey(y.Kayit);
        return k?.GetValue("InstallLocation") is string { Length: > 0 } p && File.Exists(Path.Combine(p, ExeAdi)) ? y with { Program = p } : y;
    }

    static KurYerleri Ilk()
    {
        if (Environment.GetEnvironmentVariable("MISSINGBRICK_PC_KUR_KOK") is { Length: > 0 } kok)
        {
            var kayit = Environment.GetEnvironmentVariable("MISSINGBRICK_PC_KUR_KAYIT");
            if (string.IsNullOrEmpty(kayit)) throw new InvalidOperationException("MISSINGBRICK_PC_KUR_KAYIT da verilmeli.");
            kok = Path.GetFullPath(kok);
            return new(Path.Combine(kok, "Program"), Path.Combine(kok, "Veri"), Path.Combine(kok, "Masaustu"), Path.Combine(kok, "Baslat"), kayit);
        }
        static string K(Environment.SpecialFolder k) => Environment.GetFolderPath(k);
        return new(Path.Combine(K(Environment.SpecialFolder.LocalApplicationData), "Programs", "MissingBrick"), PcAyar.VarsayilanKok,
            K(Environment.SpecialFolder.DesktopDirectory), K(Environment.SpecialFolder.Programs), @"Software\Microsoft\Windows\CurrentVersion\Uninstall\MissingBrickPC");
    }
}

/// <summary>Kurma, üstüne kurma ve kaldırma. Ekran sormaz; hata KurHatasi ile döner.</summary>
sealed class Kurulum(KurYerleri yer, int kapi)
{
    public sealed class KurHatasi(string ileti) : Exception(ileti);
    public const string Winget = "Tailscale.Tailscale"; // `winget show` ile doğrulandı: yayıncı Tailscale Inc., paket pkgs.tailscale.com (23.12.2026)

    const string Yukleyici = "WebView2Loader.dll";
    public static string KapatAdi(int kapi) => @"Local\Alachem.MissingBrick.PC.Kapat." + kapi;

    public bool Kurulu => File.Exists(yer.Exe);
    public string Klasor => yer.Program;
    /// <summary>Kullanıcının seçtiği yer. Program hep kendi adını taşıyan klasöre kurulur; içinde başkasının dosyası olan ya da yazılamayan klasör alınmaz.</summary>
    public void KlasorSec(string secilen)
    {
        var k = Path.GetFullPath(secilen); if (k.Length < 3 || k[1] != ':') throw new KurHatasi("Bu bilgisayardaki bir klasörü seç.");
        k = string.Equals(Path.GetFileName(k.TrimEnd('\\')), "MissingBrick", StringComparison.OrdinalIgnoreCase) ? k.TrimEnd('\\') : Path.Combine(k, "MissingBrick");
        if (Directory.Exists(k) && !File.Exists(Path.Combine(k, KurYerleri.ExeAdi)) && Directory.EnumerateFileSystemEntries(k).Any()) throw new KurHatasi("Bu klasörde başka dosyalar var:\n" + k + "\n\nBaşka bir klasör seç.");
        var u = k; while (u is not null && !Directory.Exists(u)) u = Path.GetDirectoryName(u);
        try { if (u is null) throw new IOException(); var d = Path.Combine(u, "deneme-" + Guid.NewGuid().ToString("N")); Directory.CreateDirectory(d); Directory.Delete(d); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { throw new KurHatasi("Bu klasöre yazılamıyor:\n" + k + "\n\nProgram Files gibi klasörler yönetici izni ister. Başka bir klasör seç."); }
        yer = yer with { Program = k };
    }
    public string? KuruluSurum { get { using var k = Registry.CurrentUser.OpenSubKey(yer.Kayit); return Kurulu ? k?.GetValue("DisplayVersion") as string : null; } }
    public bool DahaYeniKurulu => SurumNo.Karsilastir(KuruluSurum, Surum.Bu) > 0;
    public bool MasaustuVar => Kisayollar(yer.Masaustu).Any();

    /// <summary>Setup'ın dolu göstereceği adres: kurulu ayar, setup'ın yanındaki MissingBrick-adres.txt, pakete yazılan. Hiçbiri yoksa boş.</summary>
    public string OnAdres(string? setupKlasoru)
    {
        if (PcAyar.Oku(yer.Veri, kapi).Hedef is { } h) return SunucuAdresi.Yaz(h);
        try { if (setupKlasoru is not null && SunucuAdresi.Coz(File.ReadLines(Path.Combine(setupKlasoru, "MissingBrick-adres.txt")).FirstOrDefault(), PcAyar.GelistirmeMi) is { } d) return SunucuAdresi.Yaz(d); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return SunucuAdresi.Coz(PcAyar.PaketHedefi, PcAyar.GelistirmeMi) is { } p ? SunucuAdresi.Yaz(p) : "";
    }

    static bool Bos(string exe)
    {
        try { using var f = File.Open(exe, FileMode.Open, FileAccess.ReadWrite, FileShare.None); return true; }
        catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException) { return true; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
    }
    public bool Acik => !Bos(yer.Exe) && EventWaitHandle.TryOpenExisting(KapatAdi(kapi), out var o) && Birak(o);
    /// <summary>Bu kapıda bir MissingBrick çalışıyor (kapanmaktaysa da).</summary>
    public bool Calisiyor => EventWaitHandle.TryOpenExisting(KapatAdi(kapi), out var o) && Birak(o);
    static bool Birak(EventWaitHandle o) { o.Dispose(); return true; }

    /// <summary>Açık MissingBrick'ten kapanmasını ister, zorla sonlandırmaz.</summary>
    bool AcigiKapat(int saniye = 20)
    {
        if (!EventWaitHandle.TryOpenExisting(KapatAdi(kapi), out var o)) return true;
        using (o) o.Set();
        for (var i = 0; i < saniye * 5; i++) { if (!EventWaitHandle.TryOpenExisting(KapatAdi(kapi), out var x)) return true; x.Dispose(); Thread.Sleep(200); }
        return false;
    }

    static string Ozet(string yol) { using var f = File.OpenRead(yol); return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(f)); }
    static void YerineKoy(string yeni, string yer) => Birkac(() => File.Move(yeni, yer, true));
    static void Kaynaktan(string ad, string yol)
    {
        using var l = Assembly.GetExecutingAssembly().GetManifestResourceStream(ad)!;
        // Aynısı duruyorsa dokunulmaz: açık bir pencere yükleyiciyi tutuyor olabilir
        var b = new byte[l.Length]; l.ReadExactly(b); if (File.Exists(yol) && File.ReadAllBytes(yol).AsSpan().SequenceEqual(b)) return;
        File.WriteAllBytes(yol + ".yeni", b); YerineKoy(yol + ".yeni", yol);
    }
    /// <summary>Uygulama kendi yanındaki yükleyiciyi bulamazsa (elle silinmiş) yeniden koyar.</summary>
    public static void YukleyiciKoy(string klasor) => Kaynaktan(Yukleyici, Path.Combine(klasor, Yukleyici));

    /// <summary>
    /// Kurar ya da üstüne kurar. hedef null ise kayıtlı adres olduğu gibi kalır. Yeni dosya, eski uygulama açıkken yanına yazılıp denetlenir; sonra tek adımda yerine geçer.
    /// Bir adım olmazsa eski exe geri konur. Eskisi (.eski) yeni sürüm sorunsuz açılınca silinir (EskiyiSil).
    /// </summary>
    public void Kur(string kaynakExe, Uri? hedef, bool masaustu)
    {
        string yeni = yer.Exe + ".yeni", eski = yer.Exe + ".eski"; bool degisti = false, vardi = false;
        try
        {
            Directory.CreateDirectory(yer.Program); var baska = !string.Equals(Path.GetFullPath(kaynakExe), Path.GetFullPath(yer.Exe), StringComparison.OrdinalIgnoreCase);
            if (baska)
            {
                File.Copy(kaynakExe, yeni, true); File.SetAttributes(yeni, FileAttributes.Normal);
                if (Ozet(yeni) != Ozet(kaynakExe)) throw new IOException("Dosya doğru kopyalanmadı.");
            }
            if (!AcigiKapat()) throw new KurHatasi("MissingBrick açık ve kapanmadı. Penceresini kapatıp yeniden dene.");
            if (baska) { vardi = Kurulu; if (vardi) File.Copy(yer.Exe, eski, true); YerineKoy(yeni, yer.Exe); degisti = true; }
            Kaynaktan("LISANSLAR.md", Path.Combine(yer.Program, "LISANSLAR.md")); YukleyiciKoy(yer.Program);
            if (hedef is not null) PcAyar.Yaz(yer.Veri, hedef);
            KisayolKoy(yer.Baslat); if (masaustu) KisayolKoy(yer.Masaustu);
            using var k = Registry.CurrentUser.CreateSubKey(yer.Kayit);
            k.SetValue("DisplayName", "MissingBrick"); k.SetValue("DisplayVersion", Surum.Bu); k.SetValue("Publisher", "ALACHEM"); k.SetValue("DisplayIcon", yer.Exe);
            k.SetValue("InstallLocation", yer.Program); k.SetValue("InstallDate", DateTime.Now.ToString("yyyyMMdd")); k.SetValue("UninstallString", $"\"{yer.Exe}\" --kaldir"); k.SetValue("QuietUninstallString", $"\"{yer.Exe}\" --kaldir --sessiz");
            k.SetValue("EstimatedSize", (int)(new FileInfo(yer.Exe).Length / 1024), RegistryValueKind.DWord); k.SetValue("NoModify", 1, RegistryValueKind.DWord); k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        }
        catch (Exception e)
        {
            try { File.Delete(yeni); if (degisti && vardi) YerineKoy(eski, yer.Exe); else if (!degisti) File.Delete(eski); } catch (Exception x) when (x is IOException or UnauthorizedAccessException) { }
            if (e is IOException or UnauthorizedAccessException or System.Security.SecurityException or COMException) throw new KurHatasi("Kurulamadı: " + e.Message);
            throw;
        }
    }

    /// <summary>Yeni sürüm açıldı: yedekteki eski exe ve yarım kalmış kurulumun kalıntısı silinir.</summary>
    public void EskiyiSil() { foreach (var u in new[] { ".eski", ".yeni" }) try { File.Delete(yer.Exe + u); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } }

    /// <summary>Programı, kısayolları ve kaydı siler. veriDe: bu bilgisayardaki ayar, ve oturum da silinir; sunucudaki projelere dokunulmaz.</summary>
    public void Kaldir(bool veriDe)
    {
        if (!AcigiKapat()) throw new KurHatasi("MissingBrick açık ve kapanmadı. Penceresini kapatıp yeniden dene.");
        try
        {
            foreach (var y in Kisayollar(yer.Baslat).Concat(Kisayollar(yer.Masaustu)).ToList()) File.Delete(y);
            if (veriDe && Directory.Exists(yer.Veri))
            {
                // Yalnız bu uygulamanın yazdıkları; klasörde başka dosya varsa klasörle birlikte kalır
                foreach (var a in new[] { "pencere", "uygulama", "guncelleme", "kopya" }) if (Path.Combine(yer.Veri, a) is var p && Directory.Exists(p)) KlasoruSil(p);
                foreach (var d in new[] { "ayar.json", "ayar.json.yeni", "gunluk.log", "gunluk.log.eski", "yedek.json", "yedek.json.yeni", "pencere.json", "pencere.json.yeni" }) File.Delete(Path.Combine(yer.Veri, d));
                BosKlasoruSil(yer.Veri);
            }
            Registry.CurrentUser.DeleteSubKeyTree(yer.Kayit, false);
            if (Directory.Exists(yer.Program)) foreach (var d in new[] { "LISANSLAR.md", "LISANSLAR.md.yeni", Yukleyici, Yukleyici + ".yeni", KurYerleri.ExeAdi + ".yeni", KurYerleri.ExeAdi + ".eski" }) DosyayiSil(Path.Combine(yer.Program, d));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { throw new KurHatasi("Tam kaldırılamadı: " + e.Message + "\nMissingBrick'in kapalı olduğunu denetleyip yeniden dene."); }
        if (!Kurulu) BosKlasoruSil(yer.Program); else if (Bos(yer.Exe)) { File.Delete(yer.Exe); BosKlasoruSil(yer.Program); } else KendiniSil();
    }

    // Kapanan uygulama ve tarayıcı süreçleri dosyaları birkaç saniye daha tutabilir
    static void Birkac(Action a) { for (var i = 0; ; i++) try { a(); return; } catch (Exception e) when (i < 25 && e is IOException or UnauthorizedAccessException) { Thread.Sleep(200); } }
    static void KlasoruSil(string y) => Birkac(() => { if (Directory.Exists(y)) Directory.Delete(y, true); });
    static void DosyayiSil(string y) => Birkac(() => File.Delete(y));
    static void BosKlasoruSil(string k) { if (Directory.Exists(k) && !Directory.EnumerateFileSystemEntries(k).Any()) Directory.Delete(k); }

    /// <summary>Çalışan exe kendini silemez: kapanınca cmd siler. Yollar komuta değil ortama yazılır (addaki % ve &amp; işaretleri komut sayılmasın).</summary>
    void KendiniSil()
    {
        var p = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"))
        {
            UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Path.GetTempPath(),
            Arguments = "/d /v:on /c \"(for /l %i in (1,1,60) do @if exist \"!MB_EXE!\" (del /f /q \"!MB_EXE!\" 2>nul & if exist \"!MB_EXE!\" ping -n 2 127.0.0.1 >nul)) & rd \"!MB_KLASOR!\"\""
        };
        p.Environment["MB_EXE"] = yer.Exe; p.Environment["MB_KLASOR"] = yer.Program;
        Process.Start(p)?.Dispose();
    }

    /// <summary>Bu klasördeki, bizim exe'yi açan kısayollar.</summary>
    IEnumerable<string> Kisayollar(string klasor) => new[] { "MissingBrick.lnk", "MissingBrick PC.lnk" }.Select(a => Path.Combine(klasor, a)).Where(y => File.Exists(y) && string.Equals(Kisayol.Hedef(y), yer.Exe, StringComparison.OrdinalIgnoreCase));

    /// <summary>Adı MissingBrick; o ad başka bir programın (1.0.0) kısayolundaysa ona dokunulmaz, "MissingBrick PC" olur.</summary>
    void KisayolKoy(string klasor)
    {
        Directory.CreateDirectory(klasor);
        var y = Kisayollar(klasor).FirstOrDefault() ?? Path.Combine(klasor, File.Exists(Path.Combine(klasor, "MissingBrick.lnk")) ? "MissingBrick PC.lnk" : "MissingBrick.lnk");
        Kisayol.Yaz(y, yer.Exe, "MissingBrick");
    }
}

/// <summary>.lnk dosyası yazma ve okuma.</summary>
static class Kisayol
{
    [ComImport, Guid("00021401-0000-0000-C000-000000000046")] class ShellLink;
    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
    interface IShellLinkW
    {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder yol, int n, nint bul, uint b);
        void GetIDList(out nint p); void SetIDList(nint p);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string s);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string s);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string s);
        void GetHotkey(out short k); void SetHotkey(short k); void GetShowCmd(out int c); void SetShowCmd(int c);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n, out int i); void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string s, int i);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string s, uint r); void Resolve(nint w, uint b); void SetPath([MarshalAs(UnmanagedType.LPWStr)] string s);
    }

    [StructLayout(LayoutKind.Sequential, Pack = 4)] struct Anahtar { public Guid Tur; public uint No; }
    [StructLayout(LayoutKind.Sequential)] struct Deger { public ushort Tur; ushort _1, _2, _3; public nint Isaretci; nint _4; }
    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")]
    interface IPropertyStore { void GetCount(out uint n); void GetAt(uint i, out Anahtar a); void GetValue(ref Anahtar a, out Deger d); void SetValue(ref Anahtar a, ref Deger d); void Commit(); }
    static Anahtar Kimlik => new() { Tur = new("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), No = 5 }; // System.AppUserModel.ID
    static void KimlikYaz(IPropertyStore s)
    {
        var a = Kimlik; var d = new Deger { Tur = 31, Isaretci = Marshal.StringToCoTaskMemUni(KurYerleri.UygulamaKimligi) }; // VT_LPWSTR
        try { s.SetValue(ref a, ref d); s.Commit(); } finally { Marshal.FreeCoTaskMem(d.Isaretci); }
    }
    internal static string? KimlikOku(string lnk)
    {
        var o = new ShellLink();
        try { ((System.Runtime.InteropServices.ComTypes.IPersistFile)o).Load(lnk, 0); var a = Kimlik; ((IPropertyStore)o).GetValue(ref a, out var d); if (d.Tur != 31) return null; var s = Marshal.PtrToStringUni(d.Isaretci); Marshal.FreeCoTaskMem(d.Isaretci); return s; }
        finally { Marshal.FinalReleaseComObject(o); }
    }

    public static void Yaz(string lnk, string exe, string aciklama)
    {
        var o = new ShellLink();
        try
        {
            var l = (IShellLinkW)o; l.SetPath(exe); l.SetWorkingDirectory(Path.GetDirectoryName(exe)!); l.SetDescription(aciklama); l.SetIconLocation(exe, 0); KimlikYaz((IPropertyStore)o);
            ((System.Runtime.InteropServices.ComTypes.IPersistFile)o).Save(lnk, true);
        }
        finally { Marshal.FinalReleaseComObject(o); }
    }

    public static string Hedef(string lnk)
    {
        var o = new ShellLink();
        try { ((System.Runtime.InteropServices.ComTypes.IPersistFile)o).Load(lnk, 0); var s = new StringBuilder(1024); ((IShellLinkW)o).GetPath(s, s.Capacity, 0, 4); return s.ToString(); }
        catch (Exception e) when (e is COMException or IOException or UnauthorizedAccessException) { return ""; }
        finally { Marshal.FinalReleaseComObject(o); }
    }
}
