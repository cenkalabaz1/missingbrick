// MissingBrick PC uygulaması ve setup'ı (aynı exe).
//   Alachem.MissingBrick.PC.exe             uygulamayı açar; pencere kapanınca çıkar
//   Alachem.MissingBrick.PC.exe --adres     sunucu adresi penceresi
//   Alachem.MissingBrick.PC.exe --kaldir [--sessiz] [--veriyi-sil] [--yedekleri-sil]     --sessiz tek başına veri silmez
//   MissingBrick-Kur-<sürüm>.exe            kurar ya da günceller; --kur ile de açılır. Sessiz: --kur --sessiz [--hedef https://ad.ağ.ts.net] [--masaustu-yok]
//                                       --kur --sessiz --guncelle: açık uygulamayı kapatır, kurar, yeniden açar (Guncelle.cs başlatır); adres ve kısayol tercihi durur
//   --check                             sürümü yazar
//   --yonetici <boru>                   Program Files adımı; setup ve kaldırıcı kendisi açar (KurOrtak.cs)
// --sessiz: pencere sormaz, ileti hata çıkışına yazılır. Çıkış: 0 tamam, 1 hata, 2 adres yanlış ya da yok, 3 kurulu olan daha yeni, 4 kapı dolu.
using System.Diagnostics;
using System.Runtime.InteropServices;
using KurOrtak;
using Microsoft.Web.WebView2.Core;
using Alachem.MissingBrick.Paket;

namespace MissingBrick.PC;

static class Program
{
    static bool _sessiz;
    static void Bildir(string s) { if (_sessiz) Console.Error.WriteLine(s); else MessageBox.Show(s, "MissingBrick", MessageBoxButtons.OK, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button1, MessageBoxOptions.DefaultDesktopOnly); }

    [STAThread]
    static int Main(string[] arg)
    {
        if (Yardimci.Istendi(arg)) return Yardimci.Calis(arg, KurYerleri.Uygulama, Kurulum.KendindenDoldur);
        Environment.CurrentDirectory = Environment.SystemDirectory; // açtığımız programlar program klasörünü çalışma klasörü olarak devralıp kilitlemesin
        _sessiz = arg.Contains("--sessiz");
        if (arg.Contains("--check")) { Console.WriteLine("ok " + Surum.Bu); return 0; }
        ApplicationConfiguration.Initialize(); Yerli.KimlikVer();
        var kapi = PcAyar.VarsayilanKapi; var gunluk = new Gunluk(PcAyar.VarsayilanKok);
        try
        {
            if (arg.Contains("--kaldir")) return Kaldir(new(KurYerleri.Varsayilan(), kapi), arg.Contains("--veriyi-sil"), arg.Contains("--yedekleri-sil"));
            if (arg.Contains("--guncelle")) return KurGuncelle(new(KurYerleri.Varsayilan(), kapi));
            if (arg.Contains("--kur") || !string.Equals(Path.GetFileName(Environment.ProcessPath), KurYerleri.ExeAdi, StringComparison.OrdinalIgnoreCase)) return Kur(arg, kapi);
            return Uygulama(kapi, gunluk, arg.Contains("--adres"));
        }
        catch (Exception e) when (e is Kurulum.KurHatasi or AdimHatasi) { Bildir(e.Message); return 1; }
        catch (Exception e) { gunluk.Yaz("hata " + e.GetType().Name + " " + e.Message); Bildir("MissingBrick başlatılamadı.\n\n" + e.Message); return 1; }
    }

    static int Kur(string[] arg, int kapi)
    {
        if (!KurYerleri.Deneme) Yetki.NormalKullanici();
        var k = new Kurulum(KurYerleri.Varsayilan(), kapi); var on = k.OnAdres(Path.GetDirectoryName(Environment.ProcessPath)); if (on == "" && !KurYerleri.Deneme) on = Ag.Sunucumuz();
        if (!_sessiz)
        {
            using var e = new Sihirbaz(on, k); Application.Run(e);
            if (e.AcIstendi) Ac(KurYerleri.Varsayilan().Exe);
            return 0;
        }
        if (k.DahaYeniKurulu) { Bildir("Kurulu olan daha yeni: " + k.KuruluSurum); return 3; }
        var i = Array.IndexOf(arg, "--hedef");
        // Adres verilmediyse ve pakette de yoksa ilk açılışta sorulur; yanlış yazılmışsa kurulmaz
        var u = SunucuAdresi.Coz(i >= 0 ? arg.ElementAtOrDefault(i + 1) : on, PcAyar.GelistirmeMi); if (u is null && i >= 0) { Bildir(SunucuAdresi.Kural); return 2; }
        k.Kur(Environment.ProcessPath!, u, !arg.Contains("--masaustu-yok")); return 0;
    }

    static void Ac(string exe) { Yerli.AllowSetForegroundWindow(-1); Process.Start(new ProcessStartInfo(exe) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(exe) })?.Dispose(); }

    /// <summary>Uygulamanın başlattığı güncelleme. Ne olursa olsun sonunda uygulama açıktır: olduysa yenisi, olmadıysa eskisi ve nedeni.</summary>
    static int KurGuncelle(Kurulum k)
    {
        _sessiz = true; var yer = KurYerleri.Varsayilan(); string? hata = null; var kod = 0;
        if (!k.Kurulu) { Bildir("MissingBrick bu bilgisayarda kurulu değil."); return 1; }
        if (SurumNo.Karsilastir(Surum.Bu, k.KuruluSurum) <= 0 && k.KuruluSurum is not null) (hata, kod) = ("Kurulu olan daha yeni ya da aynı: " + k.KuruluSurum, 3);
        else
            try { if (!KurYerleri.Deneme) Yetki.NormalKullanici(); k.Kur(Environment.ProcessPath!, null, k.MasaustuVar); }
            catch (Exception e) { (hata, kod) = (e is Kurulum.KurHatasi or AdimHatasi ? e.Message : "Kurulamadı: " + e.Message, 1); }
        Guncelleyici.SonucYaz(yer.Veri, Surum.Bu, hata); if (hata is not null) Bildir(hata);
        if (!k.Calisiyor) Ac(k.KuruluExe);
        return kod;
    }

    static int Kaldir(Kurulum k, bool veriDe, bool yedekDe)
    {
        if (!KurYerleri.Deneme) Yetki.NormalKullanici();
        if (_sessiz) { k.Kaldir(veriDe, yedekDe); return 0; }
        var yer = KurYerleri.Varsayilan(); Kutu veri = Kutu.Veri(yer.Veri, "ayarın, oturumun, proje kopyan, inen kitapçıklar ve henüz gönderilmemiş değişiklikler"), yedek = Kutu.Yedek(yer.Yedekler);
        using var p = new KaldirPenceresi("MissingBrick", Simge.Al(), [veri, yedek], () => { k.Kaldir(veri.Secili, yedek.Secili); return ""; }); Application.Run(p);
        return p.Bitti ? 0 : 1;
    }

    static int Uygulama(int kapi, Gunluk gunluk, bool adresSor)
    {
        using var goster = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Alachem.MissingBrick.PC.Goster." + kapi);
        using var adres = new EventWaitHandle(adresSor, EventResetMode.AutoReset, @"Local\Alachem.MissingBrick.PC.Adres." + kapi);
        using var tek = new Mutex(false, @"Local\Alachem.MissingBrick.PC." + kapi);
        bool benim; try { benim = tek.WaitOne(0); } catch (AbandonedMutexException) { benim = true; }
        if (!benim)
        {
            // Zaten açık: öbürünün penceresi öne gelir
            Yerli.AllowSetForegroundWindow(-1); (adresSor ? adres : goster).Set(); return 0;
        }
        try { return Calis(kapi, gunluk, goster, adres); }
        finally { tek.ReleaseMutex(); }
    }

    static Uri? AdresSor(PcAyar ayar) { if (_sessiz) return null; using var e = new Ekran(ayar.Hedef is null ? "" : SunucuAdresi.Yaz(ayar.Hedef)); Application.Run(e); return e.Secilen; }

    static int Calis(int kapi, Gunluk gunluk, EventWaitHandle goster, EventWaitHandle adres)
    {
        if (Pencere.KapidakiProgram(kapi) is { } program) { gunluk.Yaz("kapı dolu " + program); Bildir(Pencere.KapiIletisi(program, kapi)); return 4; }
        using var kapat = new EventWaitHandle(false, EventResetMode.ManualReset, Kurulum.KapatAdi(kapi));
        while (true)
        {
            var ayar = PcAyar.Oku(kapi: kapi);
            if (ayar.Hedef is null)
            {
                // Adres sorulmaz: pakete yazılan ya da kendi sunucumuz. Yalnız ikisi de bulunamazsa (Tailscale kapalı) pencere çıkar
                if ((SunucuAdresi.Coz(PcAyar.PaketHedefi, PcAyar.GelistirmeMi) ?? (PcAyar.Deneme ? null : SunucuAdresi.Coz(Ag.Sunucumuz())) ?? AdresSor(ayar)) is not { } u) { if (_sessiz) Bildir(SunucuAdresi.Kural); return 2; }
                PcAyar.Yaz(ayar.Kok, u); ayar = PcAyar.Oku(kapi: kapi); adres.Reset();
            }
            if (Oturum(ayar, gunluk, goster, adres, kapat) is { } son) return son;
        }
    }

    static bool WebView2Var()
    {
        try { return !string.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString()); } catch (Exception e) when (e is WebView2RuntimeNotFoundException or DllNotFoundException or BadImageFormatException or COMException) { return false; }
    }

    static int _cokme;
    /// <summary>İletici ve pencere birlikte yaşar. Dönen: çıkış kodu; null ise (adres değişti, tarayıcı süreci durdu) yeniden açılsın.</summary>
    static int? Oturum(PcAyar ayar, Gunluk gunluk, EventWaitHandle goster, EventWaitHandle adres, EventWaitHandle kapat)
    {
        var kurulu = string.Equals(Environment.ProcessPath, KurYerleri.Varsayilan().Exe, StringComparison.OrdinalIgnoreCase);
        using var bag = new Baglanti(ayar); var yedek = new Yedek(ayar, bag, gunluk);
        // Yalnız setup'la kurulan kopya kendini günceller
        var guncelle = new Guncelleyici(ayar, bag, gunluk, kurulu ? PcAyar.PaketAnahtari : "");
        var iletici = new Iletici(ayar, bag, gunluk, () => { Yerli.AllowSetForegroundWindow(-1); adres.Set(); }, yedek, guncelle);
        try
        {
            Task.Run(iletici.AcAsync).GetAwaiter().GetResult();
            void Acildi() => gunluk.Yaz("açıldı " + Surum.Bu);
            CoreWebView2Environment.SetLoaderDllFolderPath(Kurulum.YukleyiciYeri(AppContext.BaseDirectory, ayar.Kok));
            yedek.Basla(); guncelle.Basla();
            if (WebView2Var())
            {
                using var p = new AnaPencere(ayar, gunluk, goster, adres, kapat, Acildi); Application.Run(p);
                switch (p.Sonuc)
                {
                    case AnaPencere.Bitis.Kapandi: gunluk.Yaz("kapandı"); return 0;
                    case AnaPencere.Bitis.AdresDegisti: return null;
                    case AnaPencere.Bitis.YenidenAc when ++_cokme < 4: return null;
                    case AnaPencere.Bitis.YenidenAc: Bildir("MissingBrick penceresi arka arkaya kapandı. Bilgisayarı yeniden başlatıp dene."); return 1;
                }
            }
            return EdgeIle(ayar, gunluk, goster, adres, kapat, Acildi);
        }
        finally { Task.Run(async () => { await iletici.DisposeAsync(); await guncelle.DisposeAsync(); await yedek.DisposeAsync(); }).GetAwaiter().GetResult(); }
    }

    /// <summary>WebView2 yoksa eski yol: Edge'in uygulama penceresi.</summary>
    static int? EdgeIle(PcAyar ayar, Gunluk gunluk, EventWaitHandle goster, EventWaitHandle adres, EventWaitHandle kapat, Action acildi)
    {
        if (Pencere.Tarayici() is not { } tarayici) { Bildir("MissingBrick penceresi açılamadı: bu bilgisayarda Microsoft Edge WebView2 yok. Microsoft'un sayfasından \"WebView2 Runtime\" kurup yeniden dene."); return 1; }
        gunluk.Yaz("WebView2 yok, Edge penceresi"); var yer = PencereYeri.Oku(ayar.Kok);
        if (!yer.EdgeUyarisi) { (yer with { EdgeUyarisi = true }).Yaz(ayar.Kok); Bildir("Bu bilgisayarda Microsoft Edge WebView2 yok. MissingBrick şimdilik Edge penceresinde açılacak.\n\nWindows güncellenince ya da WebView2 Runtime kurulunca kendi penceresinde açılır."); }
        var pencere = new Pencere(ayar);
        if (!pencere.Ac(tarayici)) throw new InvalidOperationException("Edge penceresi açılmadı.");
        acildi(); int kapali = 0, bos = 0; WaitHandle[] olaylar = [kapat, goster, adres];
        while (true)
        {
            switch (WaitHandle.WaitAny(olaylar, 500))
            {
                case 0: pencere.Kapat(15); gunluk.Yaz("setup kapattı"); return 0;
                case 1: if (!pencere.OneGetir()) pencere.Ac(tarayici); break;
                case 2:
                    if (AdresSor(ayar) is not { } yeni || yeni == ayar.Hedef) break;
                    if (!pencere.Kapat(15)) { Bildir("MissingBrick penceresi kapanmadı, adres değişmedi. Pencereyi kapatıp yeniden dene."); break; }
                    PcAyar.Yaz(ayar.Kok, yeni); OturumuSil(ayar.Profil); gunluk.Yaz("adres değişti"); return null;
            }
            // Edge kendini yeniden başlatırken kilit bir an kalkar: 3 saniye kapalı kalmalı
            kapali = pencere.Kilitli ? 0 : kapali + 1; if (kapali >= 6) break;
            // Penceresi kapanıp süreci arkada kalan Edge bizi açık tutmasın
            bos = pencere.Penceresiz ? bos + 1 : 0; if (bos >= 40) break;
        }
        gunluk.Yaz("kapandı"); return 0;
    }

    /// <summary>Eski adresin oturum çerezi silinir.</summary>
    static void OturumuSil(string profil)
    {
        foreach (var d in new[] { "Cookies", "Cookies-journal" })
            try { File.Delete(Path.Combine(profil, "Default", "Network", d)); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}
