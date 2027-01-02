using System.ComponentModel;
using System.Diagnostics;

namespace MissingBrick.PC;

/// <summary>
/// Setup'ın adım adım penceresi: hoş geldin, izin, klasör ve kısayol, kuruluyor, bitti. Sunucu adresi sorulmaz (kullanıcı kararı): paketin içindeki kullanılır;
/// pakette yoksa uygulama ilk açılışta sorar (Ekran.cs). Tailscale gerekiyorsa ve yoksa son sayfada kurma düğmesi çıkar.
/// </summary>
sealed class Sihirbaz : Form
{
    enum Sayfa { Hos, Izin, Yer, Kuruluyor, Son }

    static readonly Color Koyu = Color.FromArgb(16, 20, 29);
    readonly Kurulum _kurulum; readonly string _exe; readonly Uri? _hedef;
    readonly Panel _govde = new() { Dock = DockStyle.Fill }, _baslik = new() { Dock = DockStyle.Top, Height = 64, BackColor = SystemColors.Window, Padding = new(20, 10, 12, 8) };
    readonly Label _ad = new() { AutoSize = true, Location = new(20, 10), Font = new("Segoe UI Semibold", 11) }, _alt = new() { AutoSize = true, Location = new(20, 34) };
    readonly Button _geri = Dugme("< &Geri"), _ileri = Dugme("&İleri >"), _iptal = Dugme("İptal");
    readonly RadioButton _izin = new() { Text = "Koşulları okudum, &kabul ediyorum", AutoSize = true, Margin = new(0, 10, 0, 2) }, _red = new() { Text = "Kabul &etmiyorum", AutoSize = true, Checked = true, Margin = new(0, 2, 0, 0) };
    readonly CheckBox _masaustu = new() { Text = "&Masaüstüne kısayol koy", AutoSize = true };
    readonly CheckBox _ac = new() { Text = "MissingBrick'i şimdi &aç", AutoSize = true, Checked = true };
    readonly Label _sonuc = Yazi(""); readonly Button _tailscale = Dugme("Tailscale'i kur");
    readonly Dictionary<Sayfa, Control> _sayfalar = []; Sayfa _simdi; bool _kuruldu, _mesgul; string? _hata;

    /// <summary>Kurulum bitti ve "MissingBrick'i şimdi aç" işaretli.</summary>
    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)] public bool AcIstendi { get; private set; }

    static Button Dugme(string yazi) => new() { Text = yazi, AutoSize = true, MinimumSize = new(92, 30), Margin = new(4, 0, 4, 0), UseVisualStyleBackColor = true };
    static Label Yazi(string s) => new() { Text = s, AutoSize = true, MaximumSize = new(500, 0), Margin = new(0, 0, 0, 12) };

    public Sihirbaz(string adres, Kurulum kurulum)
    {
        (_kurulum, _exe, _hedef) = (kurulum, Environment.ProcessPath!, SunucuAdresi.Coz(adres, PcAyar.GelistirmeMi));
        var yeni = !kurulum.Kurulu; _masaustu.Checked = yeni || kurulum.MasaustuVar;
        Text = "MissingBrick Kurulumu"; Icon = Simge.Al(); Font = new("Segoe UI", 9.5f); AutoScaleDimensions = new(96, 96); AutoScaleMode = AutoScaleMode.Dpi;
        FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen; ClientSize = new(560, 400); BackColor = SystemColors.Window;

        _sayfalar[Sayfa.Hos] = Hos(yeni);
        _sayfalar[Sayfa.Izin] = Dizi(Yazi("MissingBrick'i kurmak için aşağıdaki koşulları kabul etmen gerekir."), Kosullar(), _izin, _red);
        var yol = new TextBox { Text = kurulum.Klasor, ReadOnly = true, Width = 398, Margin = new(0, 3, 6, 0), AccessibleName = "Kurulacak klasör" }; var gozat = Dugme("Gö&zat…"); gozat.Enabled = yeni; // kurulu program yerinde güncellenir
        gozat.Click += (_, _) =>
        {
            using var d = new FolderBrowserDialog { Description = "MissingBrick nereye kurulsun?", UseDescriptionForTitle = true, InitialDirectory = Path.GetDirectoryName(kurulum.Klasor) ?? "" };
            if (d.ShowDialog(this) != DialogResult.OK) return;
            try { kurulum.KlasorSec(d.SelectedPath); yol.Text = kurulum.Klasor; } catch (Kurulum.KurHatasi e) { MessageBox.Show(this, e.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning); }
        };
        var yer = new FlowLayoutPanel { AutoSize = true, WrapContents = false, Margin = new(0, 0, 0, 14) }; yer.Controls.AddRange(yol, gozat);
        _sayfalar[Sayfa.Yer] = Dizi(Yazi("MissingBrick şu klasöre kurulacak:"), yer, Yazi("Gereken yer: yaklaşık " + Math.Max(1, new FileInfo(_exe).Length >> 20) + " MB" + (KurYerleri.Uygulama.ProgramFilesta(kurulum.Klasor) ? "\nWindows yönetici izni isteyecek." : "") + (kurulum.Tasinacak is { } t ? "\nEski yerindeki program kaldırılır, verilerin durur: " + t : "")), _masaustu, Yazi("\nBaşlamak için " + (yeni ? "Kur" : "Güncelle") + " düğmesine bas."));
        _sayfalar[Sayfa.Kuruluyor] = Dizi(Yazi("Dosyalar kopyalanıyor. Birkaç saniye sürer."), new ProgressBar { Style = ProgressBarStyle.Marquee, MarqueeAnimationSpeed = 25, Size = new(500, 20) });
        _sayfalar[Sayfa.Son] = Dizi(_sonuc, _tailscale, _ac);

        _baslik.Controls.AddRange([_ad, _alt, new PictureBox { Image = Resim(40), SizeMode = PictureBoxSizeMode.Zoom, Size = new(40, 40), Location = new(506, 12) }]);
        var dugmeler = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 54, FlowDirection = FlowDirection.RightToLeft, Padding = new(8, 12, 8, 8), BackColor = SystemColors.Control };
        _iptal.Margin = new(16, 0, 4, 0); dugmeler.Controls.AddRange(_iptal, _ileri, _geri); _geri.TabIndex = 1; _ileri.TabIndex = 0; _iptal.TabIndex = 2;
        Controls.Add(_govde); Controls.Add(_baslik); Controls.Add(new Label { Dock = DockStyle.Bottom, Height = 1, BackColor = SystemColors.ControlDark }); Controls.Add(dugmeler);

        AcceptButton = _ileri; CancelButton = _iptal; _izin.CheckedChanged += (_, _) => Yenile();
        _geri.Click += (_, _) => Git(_simdi - 1); _iptal.Click += (_, _) => Close(); _ileri.Click += async (_, _) => await Ileri(); _tailscale.Click += async (_, _) => await TailscaleKur();
        Shown += (_, _) => Activate(); Git(Sayfa.Hos);
    }

    static Bitmap Resim(int boy) { using var i = Simge.Al(); using var b = new Icon(i, 256, 256); return new(b.ToBitmap(), boy * 2, boy * 2); }
    static FlowLayoutPanel Dizi(params Control[] ic) { var p = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, WrapContents = false, Padding = new(28, 16, 20, 8) }; p.Controls.AddRange(ic); return p; }

    Panel Hos(bool yeni)
    {
        var p = new Panel { Dock = DockStyle.Fill }; var sol = new Panel { Dock = DockStyle.Left, Width = 168, BackColor = Koyu };
        sol.Controls.Add(new PictureBox { Image = Resim(88), SizeMode = PictureBoxSizeMode.Zoom, Size = new(88, 88), Location = new(40, 48) });
        sol.Controls.Add(new Label { Text = "MissingBrick", ForeColor = Color.White, Font = new("Segoe UI Semibold", 16), TextAlign = ContentAlignment.MiddleCenter, Bounds = new(0, 146, 168, 34) });
        sol.Controls.Add(new Label { Text = "ALACHEM", ForeColor = Color.FromArgb(170, 176, 188), TextAlign = ContentAlignment.MiddleCenter, Bounds = new(0, 180, 168, 22) });
        var y = Dizi(new Label { Text = yeni ? "MissingBrick kurulumuna\nhoş geldin" : "MissingBrick'i güncelle", AutoSize = true, Font = new("Segoe UI Semibold", 15), Margin = new(0, 0, 0, 16) },
            Yazi(yeni ? $"MissingBrick {Surum.Bu} bu bilgisayara kurulacak." : $"Kurulu sürüm: {_kurulum.KuruluSurum ?? "?"}\nYeni sürüm: {Surum.Bu}\n\nAyarın durur."),
            Yazi("Devam etmek için İleri, çıkmak için İptal düğmesine bas."));
        foreach (Control c in y.Controls) c.MaximumSize = new(330, 0);
        p.Controls.Add(y); p.Controls.Add(sol); return p;
    }

    // Yalnız programın gerçekten yaptığı yazılır; davranış değişirse burası da değişir
    static readonly (string Baslik, string Metin)[] Maddeler =
    [
        ("Ne kurulur", "MissingBrick Program Files klasörüne kurulur; Windows bunun için bir kez yönetici izni ister. İzni yalnız dosyaları koyan adım kullanır, program yetkisiz çalışır. Başlat menüsüne, istersen masaüstüne kısayol konur."),
        ("Verilerin", "Projelerin, parça listelerin ve talimat PDF'lerin MissingBrick sunucusunda durur. Bu bilgisayarda yalnız ayarın, oturumun ve bağlantı yokken gönderilemeyen değişikliklerin tutulur."),
        ("Güncellemeler", "Uygulama yeni sürüm olup olmadığını sunucuya kendiliğinden sorar. Yeni sürüm ancak sen Güncelle düğmesine basınca kurulur. Windows yine izin ister; vermezsen eski sürüm çalışmayı sürdürür. İmzası doğrulanmayan sürüm kurulmaz."),
        ("Kaldırma", "MissingBrick, Windows Ayarlar'daki Uygulamalar bölümünden kaldırılır. Verilerin durur; silinmesini istersen o pencerede ayrıca işaretlersin. Sunucudaki projelere dokunulmaz."),
        ("Lisanslar", "Kullanılan açık kaynak parçaların lisansları kurulum klasöründeki LISANSLAR.md dosyasındadır. Kullanım koşulları ve kişisel veri metinleri uygulamada Gizlilik bölümündedir.")
    ];
    static Panel Kosullar()
    {
        // Çerçeve panelden: metin kutusunun kendi çerçevesi yazıya yapışır
        var p = new Panel { Size = new(504, 172), BorderStyle = BorderStyle.FixedSingle, Padding = new(10, 8, 2, 8), BackColor = SystemColors.Window, Margin = new(0) };
        var m = new RichTextBox { Dock = DockStyle.Fill, ReadOnly = true, BorderStyle = BorderStyle.None, BackColor = SystemColors.Window, ScrollBars = RichTextBoxScrollBars.Vertical, DetectUrls = false, AccessibleName = "Kurulum koşulları" };
        var koyu = new Font("Segoe UI Semibold", 9.5f); var duz = new Font("Segoe UI", 9.5f);
        for (var i = 0; i < Maddeler.Length; i++)
        {
            m.SelectionFont = koyu; m.AppendText($"{i + 1}. {Maddeler[i].Baslik}\n"); m.SelectionFont = duz; m.AppendText(Maddeler[i].Metin + (i < Maddeler.Length - 1 ? "\n\n" : ""));
        }
        m.Select(0, 0); p.Controls.Add(m); return p;
    }

    void Git(Sayfa s)
    {
        _simdi = s; _govde.Controls.Clear(); _govde.Controls.Add(_sayfalar[s]); _baslik.Visible = s != Sayfa.Hos;
        (_ad.Text, _alt.Text) = s switch
        {
            Sayfa.Izin => ("Kurulum koşulları", "Devam etmeden önce koşulları oku."),
            Sayfa.Yer => ("Klasör ve kısayol", "MissingBrick nereye kurulacak?"),
            Sayfa.Kuruluyor => ("Kuruluyor", "Bitene kadar bekle."),
            Sayfa.Son => (_kuruldu ? "Kurulum tamamlandı" : "Kurulamadı", _kuruldu ? "MissingBrick kullanıma hazır." : "Bilgisayarında bir şey değişmedi."),
            _ => ("", "")
        };
        Yenile();
    }

    void Yenile()
    {
        _geri.Visible = _simdi is Sayfa.Izin or Sayfa.Yer || _simdi == Sayfa.Son && !_kuruldu; _iptal.Visible = !_kuruldu; _iptal.Enabled = _simdi != Sayfa.Kuruluyor;
        _ileri.Text = _simdi switch { Sayfa.Yer => _kurulum.Kurulu ? "&Güncelle" : "&Kur", Sayfa.Son => _kuruldu ? "&Son" : "&Yeniden dene", _ => "&İleri >" };
        _ileri.Enabled = !_mesgul && _simdi != Sayfa.Kuruluyor && (_simdi != Sayfa.Izin || _izin.Checked); _geri.Enabled = !_mesgul;
        _ac.Visible = _kuruldu; _tailscale.Visible = _kuruldu && TailscaleGerek; _tailscale.Enabled = !_mesgul;
    }

    async Task Ileri()
    {
        switch (_simdi)
        {
            case Sayfa.Hos: Git(Sayfa.Izin); break;
            case Sayfa.Izin: Git(Sayfa.Yer); break;
            case Sayfa.Yer: await Kur(); break;
            case Sayfa.Son when _kuruldu: AcIstendi = _ac.Checked; Close(); break;
            case Sayfa.Son: await Kur(); break;
        }
        if (!IsDisposed && _ileri.Enabled) _ileri.Focus();
    }

    async Task Kur()
    {
        if (_kurulum.DahaYeniKurulu && MessageBox.Show(this, $"Kurulu olan daha yeni ({_kurulum.KuruluSurum}). Eski sürüm ({Surum.Bu}) kurulsun mu?", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        if (_kurulum.Acik && MessageBox.Show(this, "MissingBrick açık. Kapatılıp kurulsun mu?", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
        Git(Sayfa.Kuruluyor); var masaustu = _masaustu.Checked; _hata = null; _mesgul = true;
        try { await Task.WhenAll(Task.Run(() => _kurulum.Kur(_exe, _hedef, masaustu)), Task.Delay(800)); _kuruldu = true; }
        catch (Kurulum.KurHatasi e) { _hata = e.Message; }
        finally { _mesgul = false; }
        _sonuc.Text = _hata ?? "MissingBrick " + Surum.Bu + " bu bilgisayara kuruldu." + (TailscaleGerek ? "\n\nSunucuya bağlanmak için Tailscale gerekli, bu bilgisayarda kurulu değil." : ""); Git(Sayfa.Son);
    }

    /// <summary>Kurulum sürerken pencere kapanmaz.</summary>
    protected override void OnFormClosing(FormClosingEventArgs e) { if (_simdi == Sayfa.Kuruluyor && e.CloseReason == CloseReason.UserClosing) e.Cancel = true; base.OnFormClosing(e); }

    /// <summary>Sunucu bu bilgisayardaysa Tailscale aranmaz.</summary>
    bool TailscaleGerek => !Ag.TailscaleKurulu && !SunucuAdresi.YerelMi(_hedef);

    async Task TailscaleKur()
    {
        if (MessageBox.Show(this, "Tailscale, Windows'un kendi aracıyla (winget) resmî kaynağından kurulacak. Windows yönetici izni isteyecek; koşulları açılan pencerede sen onaylarsın.\n\nDevam edilsin mi?", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        if (KurYerleri.Deneme) { _sonuc.Text = "Deneme kurulumunda program kurulmaz."; return; }
        var winget = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Microsoft\WindowsApps\winget.exe");
        if (!File.Exists(winget)) { Process.Start(new ProcessStartInfo("https://tailscale.com/download/windows") { UseShellExecute = true })?.Dispose(); _sonuc.Text = "Bu bilgisayarda winget yok. Açılan resmî sayfadan Tailscale'i kur."; return; }
        _mesgul = true; Yenile(); _sonuc.Text = "Tailscale kuruluyor. Açılan pencereyi izle.";
        try { using var p = Process.Start(new ProcessStartInfo(winget, $"install --id {Kurulum.Winget} --exact --source winget") { UseShellExecute = true }); if (p is not null) await p.WaitForExitAsync(); }
        catch (Win32Exception e) { if (!IsDisposed) _sonuc.Text = "Tailscale kurulamadı: " + e.Message; return; }
        finally { _mesgul = false; if (!IsDisposed) Yenile(); }
        if (!IsDisposed) _sonuc.Text = Ag.TailscaleKurulu ? "Tailscale kuruldu. Saatin yanındaki simgesinden giriş yap, sonra MissingBrick'i aç." : "Tailscale kurulmadı. Yeniden deneyebilir ya da sonra kurabilirsin.";
    }
}
