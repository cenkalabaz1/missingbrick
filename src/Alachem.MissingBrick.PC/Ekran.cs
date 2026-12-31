using System.ComponentModel;
using System.Diagnostics;

namespace MissingBrick.PC;

/// <summary>
/// Tek pencere, iki iş: kurulum (setup) ve kurulu uygulamada sunucu adresi. İkisinde de adres denenir, sonuç yazılır; bağlanmadan da devam edilebilir.
/// </summary>
sealed class Ekran : Form
{
    readonly TextBox _adres = new() { Dock = DockStyle.Top, AccessibleName = "Sunucu adresi" };
    readonly Label _sonuc = new() { AutoSize = true, MaximumSize = new(460, 0), Margin = new(3, 8, 3, 8) };
    readonly CheckBox _masaustu = new() { Text = "Masaüstüne kısayol koy", AutoSize = true, Checked = true };
    readonly Button _dene = Dugme("Bağlantıyı dene"), _tailscale = Dugme("Tailscale'i kur"), _tamam = Dugme("Kur"), _vazgec = Dugme("Vazgeç");
    readonly Kurulum? _kurulum; readonly string _exe; bool _bitti;

    /// <summary>Adres penceresinde kabul edilen adres.</summary>
    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)] public Uri? Secilen { get; private set; }
    /// <summary>Kurulum bitti ve "MissingBrick'i aç" denildi.</summary>
    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)] public bool AcIstendi { get; private set; }

    static Button Dugme(string yazi) => new() { Text = yazi, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Padding = new(8, 3, 8, 3) };

    /// <param name="kurulum">Verilirse setup, verilmezse yalnız adres penceresi.</param>
    public Ekran(string adres, Kurulum? kurulum = null)
    {
        _kurulum = kurulum; _exe = Environment.ProcessPath!;
        Text = kurulum is null ? "MissingBrick: sunucu adresi" : "MissingBrick kurulumu " + Surum.Bu;
        Icon = Simge.Al(); Yerli.KoyuBaslik(this); Font = new("Segoe UI", 10); AutoScaleMode = AutoScaleMode.Font;
        FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = false; MinimizeBox = kurulum is not null; StartPosition = FormStartPosition.CenterScreen;
        AutoSize = true; AutoSizeMode = AutoSizeMode.GrowAndShrink; Padding = new(16);
        _adres.Text = adres; _adres.PlaceholderText = "https://missingbrick.ornek-ag.ts.net";
        var kutu = new TableLayoutPanel { ColumnCount = 1, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Dock = DockStyle.Fill };
        kutu.ColumnStyles.Add(new(SizeType.Absolute, 480));
        if (kurulum is not null) kutu.Controls.Add(Yazi(kurulum.Kurulu ? $"Kurulu sürüm: {kurulum.KuruluSurum ?? "?"}. Üstüne kurulur, ayarın durur." : "Bu bilgisayara yalnız program kurulur. Projelerin sunucudadır."));
        kutu.Controls.Add(Yazi("Sunucu adresi")); kutu.Controls.Add(_adres); kutu.Controls.Add(_sonuc);
        var orta = new FlowLayoutPanel { AutoSize = true, Margin = new(0) }; orta.Controls.AddRange(_dene, _tailscale); kutu.Controls.Add(orta);
        if (kurulum is not null) { _masaustu.Checked = !kurulum.Kurulu || kurulum.MasaustuVar; kutu.Controls.Add(_masaustu); }
        var alt = new FlowLayoutPanel { AutoSize = true, Margin = new(0, 12, 0, 0), FlowDirection = FlowDirection.RightToLeft, Dock = DockStyle.Fill };
        alt.Controls.AddRange(_vazgec, _tamam); kutu.Controls.Add(alt); Controls.Add(kutu);
        _tamam.Text = kurulum is null ? "Kaydet" : kurulum.Kurulu ? "Güncelle" : "Kur";
        _tailscale.Visible = TailscaleGerek; AcceptButton = _tamam; CancelButton = _vazgec;
        _dene.Click += async (_, _) => await Dene(); _tailscale.Click += async (_, _) => await TailscaleKur(); _tamam.Click += async (_, _) => await Tamam();
        _vazgec.Click += (_, _) => Close();
        Shown += async (_, _) => { Activate(); if (kurulum is not null && TailscaleGerek) await TailscaleKur(); else if (_adres.Text != "") await Dene(); };
    }

    /// <summary>Sunucu bu bilgisayardaysa Tailscale aranmaz.</summary>
    bool TailscaleGerek => !Ag.TailscaleKurulu && !SunucuAdresi.YerelMi(SunucuAdresi.Coz(_adres.Text));
    static Label Yazi(string s) => new() { Text = s, AutoSize = true, MaximumSize = new(460, 0), Margin = new(3, 6, 3, 6) };
    void Yaz(string s, bool iyi = false) { _sonuc.Text = s; _sonuc.ForeColor = iyi ? Color.FromArgb(0, 110, 50) : SystemColors.ControlText; }
    void Mesgul(bool m) { foreach (Control k in new Control[] { _adres, _dene, _tailscale, _tamam, _masaustu }) k.Enabled = !m; UseWaitCursor = m; }

    Uri? Oku()
    {
        if (SunucuAdresi.Coz(_adres.Text, PcAyar.GelistirmeMi) is { } u) { _adres.Text = SunucuAdresi.Yaz(u); return u; }
        Yaz(SunucuAdresi.Kural); _adres.Focus(); return null;
    }

    async Task Dene()
    {
        if (Oku() is not { } u) return;
        Mesgul(true); Yaz("Bağlanıyor…");
        try { using var b = new Baglanti(PcAyar.Oku() with { Hedef = u }); var d = await b.YoklaAsync(); if (!IsDisposed) Yaz(d.Ileti, d.Kod == BagDurum.Bagli); }
        finally { if (!IsDisposed) { Mesgul(false); _tailscale.Visible = TailscaleGerek; } }
    }

    async Task TailscaleKur()
    {
        // Varsayılan düğme Hayır: pencere öne gelirken basılan bir tuş program kurdurmasın
        if (MessageBox.Show(this, "Sunucuya bağlanmak için Tailscale gerekli, bu bilgisayarda kurulu değil.\n\nWindows'un kendi aracıyla (winget) resmî kaynağından kurulsun mu? Windows yönetici izni isteyecek; koşulları açılan pencerede sen onaylarsın.",
            "Tailscale", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) { Yaz("Tailscale kurulu değil. MissingBrick kurulabilir ama sunucuya bağlanamaz."); return; }
        if (KurYerleri.Deneme) { Yaz("Deneme kurulumunda program kurulmaz."); return; }
        var winget = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Microsoft\WindowsApps\winget.exe");
        if (!File.Exists(winget)) { Process.Start(new ProcessStartInfo("https://tailscale.com/download/windows") { UseShellExecute = true })?.Dispose(); Yaz("Bu bilgisayarda winget yok. Açılan resmî sayfadan Tailscale'i kur, sonra Bağlantıyı dene'ye bas."); return; }
        Mesgul(true); Yaz("Tailscale kuruluyor. Açılan pencereyi izle.");
        try { using var p = Process.Start(new ProcessStartInfo(winget, $"install --id {Kurulum.Winget} --exact --source winget") { UseShellExecute = true }); if (p is not null) await p.WaitForExitAsync(); }
        catch (Win32Exception e) { Yaz("Tailscale kurulamadı: " + e.Message); return; }
        finally { if (!IsDisposed) { Mesgul(false); _tailscale.Visible = TailscaleGerek; } }
        Yaz(Ag.TailscaleKurulu ? "Tailscale kuruldu. Saatin yanındaki simgesinden giriş yap, sonra Bağlantıyı dene'ye bas." : "Tailscale kurulmadı. Yeniden deneyebilir ya da MissingBrick'i şimdi, Tailscale'i sonra kurabilirsin.");
    }

    async Task Tamam()
    {
        if (_bitti) { AcIstendi = true; Close(); return; }
        if (Oku() is not { } u) return;
        if (_kurulum is null) { Secilen = u; Close(); return; }
        if (_kurulum.DahaYeniKurulu && MessageBox.Show(this, $"Kurulu olan daha yeni ({_kurulum.KuruluSurum}). Eski sürüm ({Surum.Bu}) kurulsun mu?", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return;
        if (_kurulum.Acik && MessageBox.Show(this, "MissingBrick açık. Kapatılıp kurulsun mu?", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
        Mesgul(true); Yaz("Kuruluyor…"); var masaustu = _masaustu.Checked;
        try
        {
            await Task.Run(() => _kurulum.Kur(_exe, u, masaustu));
            using var b = new Baglanti(PcAyar.Oku() with { Hedef = u }); var d = await b.YoklaAsync();
            _bitti = true; Mesgul(false); _adres.Enabled = _masaustu.Enabled = false; _tamam.Text = "MissingBrick'i aç"; _vazgec.Text = "Kapat"; Yaz("Kuruldu. " + d.Ileti, d.Kod == BagDurum.Bagli);
        }
        catch (Kurulum.KurHatasi e) { Mesgul(false); Yaz(e.Message); }
    }
}
