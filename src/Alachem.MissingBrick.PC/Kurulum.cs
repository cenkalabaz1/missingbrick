using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using KurOrtak;
using Microsoft.Win32;
using Alachem.MissingBrick.Paket;

namespace MissingBrick.PC;

/// <summary>
/// Kurulan yerler. Program %ProgramFiles%\MissingBrick'da (yönetici yardımcısı yazar, KurOrtak.cs), veri, kısayol ve kayıt kullanıcının kendi hesabındadır.
/// Deneme için MISSINGBRICK_PC_KUR_KOK (bütün klasörler onun altında) ile MISSINGBRICK_PC_KUR_KAYIT (HKCU altında anahtar) birlikte verilir.
/// </summary>
sealed record KurYerleri(string Program, string Veri, string Masaustu, string Baslat, string Kayit)
{
    public const string ExeAdi = "Alachem.MissingBrick.PC.exe";
    /// <summary>Görev çubuğu kimliği; kısayollarda da yazar, sabitlenen simge açılan pencereyle birleşir.</summary>
    public const string UygulamaKimligi = "ALACHEM.MissingBrick";
    public static readonly Uygulama Uygulama = new("MissingBrick", ExeAdi, "LISANSLAR.md", "WebView2Loader.dll");
    public string Exe => Path.Combine(Program, ExeAdi);
    /// <summary>1.0.9 ve öncesinin varsayılan yeri (%LOCALAPPDATA%\Programs). Oradaki program yeni yere taşınır.</summary>
    public string? EskiProgram { get; init; }
    /// <summary>Taşınacak eski program klasörü; taşınacak bir şey yoksa null.</summary>
    public string? Tasinacak { get; init; }
    /// <summary>Görev çubuğuna ve Başlat'a sabitlenen kısayollar; yalnız eski yeri gösterenler çevrilir.</summary>
    public string[] Sabitler { get; init; } = [];
    /// <summary>Şu an kurulu olan exe (taşınmadıysa eski yerdeki).</summary>
    public string KuruluExe => Tasinacak is { } t && !File.Exists(Exe) ? Path.Combine(t, ExeAdi) : Exe;
    /// <summary>Sunucudan inen şifreli yedekler (Yedek.cs). Program ve veriden ayrı silinir.</summary>
    public string Yedekler => Veri + "-Yedek";

    public static bool Deneme => Environment.GetEnvironmentVariable("MISSINGBRICK_PC_KUR_KOK") is { Length: > 0 };

    /// <summary>Kurulu program hangi klasördeyse orası (kullanıcı seçmiş olabilir); kurulu değilse varsayılan.</summary>
    public static KurYerleri Varsayilan() => Kayitli(Ilk());
    internal static KurYerleri Kayitli(KurYerleri y)
    {
        using var k = Registry.CurrentUser.OpenSubKey(y.Kayit); var p = k?.GetValue("InstallLocation") as string;
        if (string.IsNullOrEmpty(p) || !File.Exists(Path.Combine(p, ExeAdi)) && !File.Exists(Path.Combine(p + ".eski", ExeAdi))) p = null;
        // Kullanıcının kendi seçtiği klasör korunur; yalnız eski varsayılan yer taşınır
        var eski = y.EskiProgram is { } e && File.Exists(Path.Combine(e, ExeAdi)) ? e : null;
        return p is not null && !string.Equals(p.TrimEnd('\\'), y.EskiProgram, StringComparison.OrdinalIgnoreCase) ? y with { Program = p } : eski is not null && !File.Exists(y.Exe) ? y with { Tasinacak = eski } : y;
    }

    static KurYerleri Ilk()
    {
        if (Environment.GetEnvironmentVariable("MISSINGBRICK_PC_KUR_KOK") is { Length: > 0 } kok)
        {
            var kayit = Environment.GetEnvironmentVariable("MISSINGBRICK_PC_KUR_KAYIT");
            if (string.IsNullOrEmpty(kayit)) throw new InvalidOperationException("MISSINGBRICK_PC_KUR_KAYIT da verilmeli.");
            kok = Path.GetFullPath(kok);
            return new(Path.Combine(kok, "Program"), Path.Combine(kok, "Veri"), Path.Combine(kok, "Masaustu"), Path.Combine(kok, "Baslat"), kayit) { EskiProgram = Path.Combine(kok, "EskiProgram") };
        }
        static string K(Environment.SpecialFolder k) => Environment.GetFolderPath(k);
        var sabit = Path.Combine(K(Environment.SpecialFolder.ApplicationData), @"Microsoft\Internet Explorer\Quick Launch\User Pinned");
        return new(Uygulama.ProgramFiles, PcAyar.VarsayilanKok,
            K(Environment.SpecialFolder.DesktopDirectory), K(Environment.SpecialFolder.Programs), @"Software\Microsoft\Windows\CurrentVersion\Uninstall\MissingBrickPC")
            { EskiProgram = Path.Combine(K(Environment.SpecialFolder.LocalApplicationData), "Programs", "MissingBrick"), Sabitler = [Path.Combine(sabit, "TaskBar"), Path.Combine(sabit, "StartMenu")] };
    }
}

/// <summary>Kurma, üstüne kurma ve kaldırma. Ekran sormaz; hata KurHatasi ile döner.</summary>
sealed class Kurulum(KurYerleri yer, int kapi)
{
    public sealed class KurHatasi(string ileti) : Exception(ileti);
    public const string Winget = "Tailscale.Tailscale"; // `winget show` ile doğrulandı: yayıncı Tailscale Inc., paket pkgs.tailscale.com (23.12.2026)

    const string Yukleyici = "WebView2Loader.dll";
    public static string KapatAdi(int kapi) => @"Local\Alachem.MissingBrick.PC.Kapat." + kapi;

    public bool Kurulu => File.Exists(yer.KuruluExe);
    public string KuruluExe => yer.KuruluExe;
    public string? Tasinacak => yer.Tasinacak;
    /// <summary>Program klasörünü değiştiren iş ve yeni sürümün denenmesi; testte sahteleri verilir.</summary>
    internal Func<string, Action<string>, IProgramIsi> IsAc { get; init; } = KurYerleri.Uygulama.Ac;
    internal Func<string, bool> Calisir { get; init; } = Dosyalar.Calisir;
    public string Klasor => yer.Program;
    /// <summary>Kullanıcının seçtiği yer (kural: Uygulama.KlasorSec).</summary>
    public void KlasorSec(string secilen) { try { yer = yer with { Program = KurYerleri.Uygulama.KlasorSec(secilen) }; } catch (AdimHatasi e) { throw new KurHatasi(e.Message); } }
    public string? KuruluSurum { get { using var k = Registry.CurrentUser.OpenSubKey(yer.Kayit); return Kurulu ? k?.GetValue("DisplayVersion") as string : null; } }
    public bool DahaYeniKurulu => SurumNo.Karsilastir(KuruluSurum, Surum.Bu) > 0;
    public bool MasaustuVar => Kisayollar(yer.Masaustu, yer.KuruluExe).Any();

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
    public bool Acik => !Bos(yer.KuruluExe) && EventWaitHandle.TryOpenExisting(KapatAdi(kapi), out var o) && Birak(o);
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

    static void Kaynaktan(string ad, string yol)
    {
        using var l = Assembly.GetExecutingAssembly().GetManifestResourceStream(ad)!; using var f = File.Create(yol); l.CopyTo(f);
    }
    /// <summary>Yükleyicinin klasörü: programın yanı. Orada yoksa (geliştirme derlemesi, elle silinmiş) veri klasörüne konur; program kendi klasörüne yazmaz.</summary>
    public static string YukleyiciYeri(string program, string veri)
    {
        if (File.Exists(Path.Combine(program, Yukleyici))) return program;
        var k = Path.Combine(veri, "yukleyici"); Directory.CreateDirectory(k); var y = Path.Combine(k, Yukleyici);
        try { Kaynaktan(Yukleyici, y); } catch (Exception e) when (File.Exists(y) && e is IOException or UnauthorizedAccessException) { } // açık bir pencere tutuyor
        return k;
    }

    static void Doldur(Stream exe, string klasor)
    {
        using (var f = File.Create(Path.Combine(klasor, KurYerleri.ExeAdi))) exe.CopyTo(f);
        foreach (var a in new[] { "LISANSLAR.md", Yukleyici }) Kaynaktan(a, Path.Combine(klasor, a));
    }
    /// <summary>Yönetici yardımcısının koyduğu paket: çalışan setup'ın kendisi.</summary>
    internal static void KendindenDoldur(string klasor) { using var f = Goruntu.Ac(); Doldur(f, klasor); }

    /// <summary>
    /// Kurar ya da üstüne kurar. hedef null ise kayıtlı adres olduğu gibi kalır. Yönetici izni (gerekiyorsa) uygulama kapatılmadan istenir.
    /// Yeni klasör yana hazırlanır, yer değiştirir ve denenir; bir adım olmazsa eskisi geri konur. Eski yerdeki program en son kalkar.
    /// </summary>
    public void Kur(string kaynakExe, Uri? hedef, bool masaustu)
    {
        var cevrildi = false;
        try
        {
            var baska = !string.Equals(Path.GetFullPath(kaynakExe), Path.GetFullPath(yer.Exe), StringComparison.OrdinalIgnoreCase);
            using var p = baska ? IsAc(yer.Program, k => { using var f = File.OpenRead(kaynakExe); Doldur(f, k); }) : null;
            p?.Hazirla();
            if (!AcigiKapat()) throw new KurHatasi("MissingBrick açık ve kapanmadı. Penceresini kapatıp yeniden dene.");
            p?.Degistir();
            if (p is not null && !Calisir(yer.Exe)) throw new KurHatasi("Yeni sürüm bu bilgisayarda çalışmadı; geri alındı.");
            if (hedef is not null) PcAyar.Yaz(yer.Veri, hedef);
            if (yer.Tasinacak is not null) { cevrildi = true; KisayollariCevir(Path.Combine(yer.Tasinacak!, KurYerleri.ExeAdi), yer.Exe); }
            KisayolKoy(yer.Baslat); if (masaustu) KisayolKoy(yer.Masaustu);
            using (var k = Registry.CurrentUser.CreateSubKey(yer.Kayit))
            {
                k.SetValue("DisplayName", "MissingBrick"); k.SetValue("DisplayVersion", Surum.Bu); k.SetValue("Publisher", "ALACHEM"); k.SetValue("DisplayIcon", yer.Exe);
                k.SetValue("InstallLocation", yer.Program); k.SetValue("InstallDate", DateTime.Now.ToString("yyyyMMdd")); k.SetValue("UninstallString", $"\"{yer.Exe}\" --kaldir"); k.SetValue("QuietUninstallString", $"\"{yer.Exe}\" --kaldir --sessiz");
                k.SetValue("EstimatedSize", (int)(new FileInfo(yer.Exe).Length / 1024), RegistryValueKind.DWord); k.SetValue("NoModify", 1, RegistryValueKind.DWord); k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
            p?.Onayla();
        }
        catch (Exception e)
        {
            if (cevrildi) try { KisayollariCevir(yer.Exe, Path.Combine(yer.Tasinacak!, KurYerleri.ExeAdi)); } catch (Exception x) when (x is IOException or UnauthorizedAccessException or COMException) { }
            if (e is AdimHatasi) throw new KurHatasi(e.Message);
            if (e is IOException or UnauthorizedAccessException or System.Security.SecurityException or COMException) throw new KurHatasi("Kurulamadı: " + e.Message);
            throw;
        }
        EskiYeriSil();
    }

    static readonly string[] ProgramDosyalari = [.. new[] { KurYerleri.ExeAdi, "LISANSLAR.md", Yukleyici }.SelectMany(a => new[] { a, a + ".yeni", a + ".eski" })];
    /// <summary>Yeni yerdeki program çalıştı: eski program klasörü kalkar. Kalkmazsa kurulum yine tamamdır.</summary>
    void EskiYeriSil()
    {
        if (yer.Tasinacak is not { } t) return;
        try { Dosyalar.VeriSil(Path.GetDirectoryName(t)!, t, a => ProgramDosyalari.Contains(a, StringComparer.OrdinalIgnoreCase)); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        yer = yer with { Tasinacak = null };
    }

    /// <summary>Uygulamanın veri klasörüne yazdıkları. Klasörde başka dosya varsa klasörle birlikte kalır.</summary>
    static readonly string[] Yazdiklari = ["pencere", "uygulama", "guncelleme", "yukleyici", "ayar.json", "ayar.json.yeni", "gunluk.log", "gunluk.log.eski", "yedek.json", "yedek.json.yeni", "pencere.json", "pencere.json.yeni", "kopya", "kitapcik", "lego-profil"];
    /// <summary>Programı, kısayolları ve kaydı siler. veriDe: bu bilgisayardaki ayar, oturum, proje kopyası ve kitapçıklar de silinir; yedekDe: sunucudan inen yedekler de. Sunucudakilere dokunulmaz.</summary>
    public void Kaldir(bool veriDe, bool yedekDe = false)
    {
        try
        {
            var exe = yer.KuruluExe; var program = Path.GetDirectoryName(exe)!; using var p = Directory.Exists(program) ? IsAc(program, _ => { }) : null;
            if (!AcigiKapat()) throw new KurHatasi("MissingBrick açık ve kapanmadı. Penceresini kapatıp yeniden dene.");
            p?.Kaldir();
            foreach (var y in new[] { yer.Baslat, yer.Masaustu }.SelectMany(k => Kisayollar(k, exe)).ToList()) File.Delete(y);
            Registry.CurrentUser.DeleteSubKeyTree(yer.Kayit, false);
            if (veriDe) Dosyalar.VeriSil(Path.GetDirectoryName(yer.Veri)!, yer.Veri, a => Yazdiklari.Contains(a, StringComparer.OrdinalIgnoreCase));
            if (yedekDe) Dosyalar.VeriSil(Path.GetDirectoryName(yer.Yedekler)!, yer.Yedekler, a => a.StartsWith("missingbrick-", StringComparison.Ordinal) && a.Contains(".tar.age", StringComparison.Ordinal));
        }
        catch (AdimHatasi e) { throw new KurHatasi(e.Message); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { throw new KurHatasi("Tam kaldırılamadı: " + e.Message + "\nMissingBrick'in kapalı olduğunu denetleyip yeniden dene."); }
    }

    /// <summary>Klasördeki, verilen exe'yi açan kısayollar.</summary>
    static IEnumerable<string> Kisayollar(string klasor, string exe) => new[] { "MissingBrick.lnk", "MissingBrick PC.lnk" }.Select(a => Path.Combine(klasor, a)).Where(y => File.Exists(y) && string.Equals(Kisayol.Hedef(y), exe, StringComparison.OrdinalIgnoreCase));
    void KisayollariCevir(string eski, string yeni) { foreach (var y in new[] { yer.Baslat, yer.Masaustu }.Concat(yer.Sabitler).SelectMany(k => Kisayollar(k, eski)).ToList()) Kisayol.Yaz(y, yeni, "MissingBrick"); }

    /// <summary>Adı MissingBrick; o ad başka bir programın (1.0.0) kısayolundaysa ona dokunulmaz, "MissingBrick PC" olur.</summary>
    void KisayolKoy(string klasor)
    {
        Directory.CreateDirectory(klasor);
        var y = Kisayollar(klasor, yer.Exe).FirstOrDefault() ?? Path.Combine(klasor, File.Exists(Path.Combine(klasor, "MissingBrick.lnk")) ? "MissingBrick PC.lnk" : "MissingBrick.lnk");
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
