using System.Diagnostics;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;

namespace MissingBrick.PC;

/// <summary>
/// Yedek yol: bilgisayarda WebView2 yoksa uygulama bu Edge penceresinde açılır (asıl pencere UygulamaPenceresi.cs). Kendi veri klasörüyle çalışır. Açan sürecin bitmesi pencerenin kapandığı anlamına gelmez: Edge güncellenince ya da
/// aynı klasörle zaten açıkken kendini yeniden başlatıp o süreci bitirir. Bu yüzden Edge'in klasördeki kilidine (lockfile) bakılır.
/// </summary>
sealed class Pencere(PcAyar ayar)
{
    readonly string _kilit = Path.Combine(ayar.Profil, "lockfile");
    int _pid;

    /// <summary>Edge, yoksa Chrome. Normal tarayıcıda açılmaz: oturum çerezini başka yerel sayfalar da alırdı.</summary>
    public static string? Tarayici() => new[]
    {
        (Environment.SpecialFolder.ProgramFilesX86, @"Microsoft\Edge\Application\msedge.exe"), (Environment.SpecialFolder.ProgramFiles, @"Microsoft\Edge\Application\msedge.exe"),
        (Environment.SpecialFolder.ProgramFiles, @"Google\Chrome\Application\chrome.exe"), (Environment.SpecialFolder.LocalApplicationData, @"Google\Chrome\Application\chrome.exe")
    }.Select(x => Path.Combine(Environment.GetFolderPath(x.Item1), x.Item2)).FirstOrDefault(File.Exists);

    public bool Ac(string tarayici)
    {
        Directory.CreateDirectory(ayar.Profil);
        var p = new ProcessStartInfo(tarayici) { UseShellExecute = false };
        foreach (var a in new[] { "--app=" + ayar.Yerel, "--user-data-dir=" + ayar.Profil, "--no-first-run", "--no-default-browser-check", "--disable-background-mode", "--disable-sync", "--disable-extensions", "--window-size=1280,860" }) p.ArgumentList.Add(a);
        Process.Start(p)?.Dispose();
        for (var i = 0; i < 150; i++) { if (Kilitli) return true; Thread.Sleep(200); }
        return false;
    }

    public bool Kilitli
    {
        get
        {
            try { using var f = File.Open(_kilit, FileMode.Open, FileAccess.Read, FileShare.None); return false; }
            catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException) { return false; }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return true; }
        }
    }

    /// <summary>Kilidi tutan Edge süreci; bulunamazsa 0.</summary>
    int Pid()
    {
        if (_pid != 0) try { using var p = Process.GetProcessById(_pid); if (!p.HasExited) return _pid; } catch (Exception e) when (e is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception) { }
        return _pid = Yerli.DosyayiTutan(_kilit);
    }

    List<nint> Pencereler() => Pid() is not 0 and var p ? Yerli.Pencereler(p) : [];
    /// <summary>Edge açık ama görünen penceresi yoksa true (süreç arkada kalmış). Süreç bulunamazsa false.</summary>
    public bool Penceresiz => Pid() is not 0 and var p && Yerli.Pencereler(p).Count == 0;
    public bool OneGetir()
    {
        if (Pencereler() is not [var w, ..]) return false;
        Yerli.OneGetir(w); return true;
    }
    /// <summary>Pencereye kapat der (çarpıya basmak gibi) ve bekler. Süreç zorla sonlandırılmaz.</summary>
    public bool Kapat(int saniye)
    {
        foreach (var w in Pencereler()) Yerli.Kapat(w);
        for (var i = 0; i < saniye * 5; i++) { if (!Kilitli) return true; Thread.Sleep(200); }
        return !Kilitli;
    }

    /// <summary>Kapıyı tutan programın adı (küçük harf), boşsa null.</summary>
    public static string? KapidakiProgram(int kapi)
    {
        if (!IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Any(x => x.Port == kapi)) return null;
        using var p = Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "netstat.exe"), "-ano") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true })!;
        var cikti = p.StandardOutput.ReadToEnd(); p.WaitForExit();
        foreach (var s in cikti.Split('\n'))
        {
            var a = s.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
            if (a.Length < 5 || !a[1].EndsWith(":" + kapi, StringComparison.Ordinal) || a[2] is not ("0.0.0.0:0" or "[::]:0") || !int.TryParse(a[^1], out var id)) continue;
            try { using var x = Process.GetProcessById(id); return x.ProcessName.ToLowerInvariant(); } catch (Exception e) when (e is ArgumentException or InvalidOperationException) { }
        }
        return "";
    }

    public static string KapiIletisi(string program, int kapi) => $"{kapi} kapısını başka bir program kullanıyor{(program == "" ? "" : " (" + program + ")")}. MissingBrick açılmadı.\n\nO programı kapatıp yeniden dene.";
}

/// <summary>Windows çağrıları.</summary>
static class Yerli
{
    delegate bool PencereIsi(nint w, nint l);
    [DllImport("user32.dll")] static extern bool EnumWindows(PencereIsi i, nint l);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(nint w, out int pid);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(nint w);
    [DllImport("user32.dll")] static extern bool IsIconic(nint w);
    [DllImport("user32.dll")] static extern bool ShowWindow(nint w, int ne);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(nint w);
    [DllImport("user32.dll")] static extern bool PostMessageW(nint w, uint ileti, nint a, nint b);
    [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int pid);

    public static List<nint> Pencereler(int pid)
    {
        var l = new List<nint>();
        EnumWindows((w, _) => { GetWindowThreadProcessId(w, out var p); if (p == pid && IsWindowVisible(w)) l.Add(w); return true; }, 0);
        return l;
    }
    public static void OneGetir(nint w) { if (IsIconic(w)) ShowWindow(w, 9); SetForegroundWindow(w); }
    public static void Kapat(nint w) => PostMessageW(w, 0x10, 0, 0);

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SetCurrentProcessExplicitAppUserModelID(string kimlik);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(nint w, int ne, ref int deger, int boy);
    public static void KimlikVer() => SetCurrentProcessExplicitAppUserModelID(KurYerleri.UygulamaKimligi);
    /// <summary>Koyu başlık çubuğu. Renk Windows 11'de, koyu kip Windows 10'da da geçer; bilmeyen Windows yok sayar.</summary>
    public static void KoyuBaslik(Form f)
    {
        void Uygula()
        {
            foreach (var (ne, d) in new[] { (20, 1), (35, 0x261b16), (36, 0xf6f5f5) }) { var x = d; DwmSetWindowAttribute(f.Handle, ne, ref x, 4); } // renkler BGR: #161b26, #f5f5f6
        }
        f.HandleCreated += (_, _) => Uygula(); if (f.IsHandleCreated) Uygula();
    }

    // Restart Manager: bir dosyayı hangi süreç açık tutuyor
    [StructLayout(LayoutKind.Sequential)] struct RmSurec { public int Pid; public System.Runtime.InteropServices.ComTypes.FILETIME Baslama; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct RmBilgi
    {
        public RmSurec Surec;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string Ad;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string Hizmet;
        public int Tur; public uint Durum; public uint Oturum; [MarshalAs(UnmanagedType.Bool)] public bool Yeniden;
    }
    [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmStartSession(out uint o, int bayrak, char[] anahtar);
    [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmRegisterResources(uint o, uint n, string[] dosya, uint nu, nint u, uint nh, nint h);
    [DllImport("rstrtmgr.dll")] static extern int RmGetList(uint o, out uint gerek, ref uint n, [In, Out] RmBilgi[] l, ref uint neden);
    [DllImport("rstrtmgr.dll")] static extern int RmEndSession(uint o);

    public static int DosyayiTutan(string yol)
    {
        if (RmStartSession(out var o, 0, new char[33]) != 0) return 0;
        try
        {
            var l = new RmBilgi[8]; uint n = 8, neden = 0;
            return RmRegisterResources(o, 1, [yol], 0, 0, 0, 0) == 0 && RmGetList(o, out _, ref n, l, ref neden) == 0 && n > 0 ? l[0].Surec.Pid : 0;
        }
        finally { RmEndSession(o); }
    }
}
