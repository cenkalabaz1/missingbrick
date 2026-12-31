/* MissingBrick "Brick Neon" eklentileri — özgün betiklerin üstüne, en son yüklenir.
   - Kütüphane özeti (set, katalog parçası, elimde, tamamlanma) ve kartlarda ilerleme çubuğu
   - Parça listesinde Rebrickable renk örnekleri ve satır durum şeridi
   - Eksik parçalar: Rebrickable CSV indirme ve kopyalanabilir alışveriş listesi
   - Klavye kısayolları (← → sayfa, / ara, ? yardım)
   Özgün işlevlere dokunmaz; yalnız renderLibrary/renderPartsTable çıktısını süsler. CSP: dinamik değerler CSSOM ile. */
(() => {
  'use strict';
  const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const sayi = n => Number(n || 0).toLocaleString('tr-TR');

  // ---------------------------------------------------------------- renkler (Rebrickable kataloğu)
  let renkId = new Map(), renkAd = new Map();
  const anahtar = v => String(v || '').toLowerCase().replaceAll('grey', 'gray').replace(/[^a-z0-9]/g, '');
  fetch('/api/colors').then(r => r.ok ? r.json() : null).then(d => {
    if (!d?.colors) return;
    for (const c of d.colors) { renkId.set(c.id, c); renkAd.set(anahtar(c.name), c); }
    if (projectId) renderPartsTable();
  }).catch(() => { });
  const renkBul = p => renkId.get(p.color_id) || renkAd.get(anahtar(p.color));
  function ornek(renk) {
    const s = el('span', 'mb-swatch' + (renk.trans ? ' trans' : ''));
    s.style.backgroundColor = '#' + renk.rgb; s.title = renk.name + (renk.trans ? ' (saydam)' : '');
    return s;
  }

  // ---------------------------------------------------------------- kütüphane özeti + kart ilerlemesi

  // ---------------------------------------------------------------- eksik parçalar
  // bütün kitapçıklar; sayfası bulunmayan yalnız set ekranında görünen adediyle sayılır
  const eksikler = () => setinKitaplari().flatMap(k => k.parts.map(p => Number(p.page) > 0 ? p : {...p, qty: k.id === ozet?.ana ? ozet.gorunen.get(p) || 0 : 0})).filter(p => p.status === 'missing' && p.qty > 0);
  function indir(ad, metin, tur) {
    const url = URL.createObjectURL(new Blob(['﻿' + metin], { type: tur }));
    const a = el('a'); a.href = url; a.download = ad; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  const csvHucre = v => /[",\r\n]/.test(String(v)) ? '"' + String(v).replaceAll('"', '""') + '"' : String(v);
  function eksikCsv() {
    const e = eksikler();
    if (!e.length) { $('#saveState').textContent = 'Eksik dediğin parça yok.'; return; }
    // Rebrickable "parça listesi içe aktar" biçimi: Part,Color,Quantity (renk = Rebrickable renk no; bilinmiyorsa -1)
    const satirlar = ['Part,Color,Quantity', ...e.map(p => [p.id, p.color_id ?? renkBul(p)?.id ?? -1, p.qty || 1].map(csvHucre).join(','))];
    indir(`eksik-parcalar-${(activeSet || 'set').replace(/[^\w-]/g, '')}.csv`, satirlar.join('\r\n') + '\r\n', 'text/csv;charset=utf-8');
    $('#saveState').textContent = `${e.length} eksik satır Rebrickable CSV olarak indirildi.`;
  }
  function eksikPencere() {
    const d = $('#workspaceDialog'), c = $('#workspaceContent'); $('#workspaceTitle').textContent = 'Eksik parçalar';
    c.replaceChildren();
    const e = eksikler(), adet = e.reduce((s, p) => s + (Number(p.qty) || 0), 0);
    c.append(el('p', 'muted', e.length ? `${projectName || 'Bu set'} için ${e.length} satır, toplam ${sayi(adet)} adet parça eksik.` : 'Eksik dediğin parça yok. Olmayan parçaya ✕ bas, burada toplanır.'));
    if (e.length) {
      const metin = e.map(p => `${String(p.qty || 1).padStart(3)} × ${p.id}  ${p.color || renkBul(p)?.name || 'renk ?'}  ${p.name || ''}`.trimEnd()).join('\n');
      c.append(el('pre', 'mb-eksik-liste', metin));
      const eylem = el('div', 'setup-actions');
      const kopya = el('button', '', 'Listeyi kopyala'); kopya.type = 'button';
      kopya.onclick = async () => { try { await navigator.clipboard.writeText(metin); kopya.textContent = 'Kopyalandı ✓'; } catch { kopya.textContent = 'Kopyalanamadı'; } };
      const csv = el('button', 'primary', 'Rebrickable CSV indir'); csv.type = 'button'; csv.onclick = eksikCsv;
      eylem.append(kopya, csv); c.append(eylem);
    }
    if (!d.open) d.showModal();
  }
  const menu = $('#inventoryActions');
  if (menu) {
    const baslik = el('span', 'menu-heading', 'Eksik parçalar');
    const goster = el('button', '', 'Listeyi göster'); goster.type = 'button'; goster.onclick = eksikPencere;
    const csv = el('button', '', 'Rebrickable CSV indir'); csv.type = 'button'; csv.onclick = eksikCsv;
    menu.prepend(baslik, goster, csv);
  }

  // ---------------------------------------------------------------- klavye kısayolları
  function yardim() {
    const d = $('#workspaceDialog'), c = $('#workspaceContent'); $('#workspaceTitle').textContent = 'Klavye kısayolları';
    const k = el('div', 'mb-kisayol');
    for (const [tus, ne] of [['←  →', 'PDF’te önceki / sonraki sayfa'], ['/', 'Aramaya git (kütüphane veya parça listesi)'], ['E', 'Eksik parça listesini aç'], ['Esc', 'Pencereyi veya menüyü kapat'], ['?', 'Bu yardım']]) k.append(el('kbd', '', tus), el('span', '', ne));
    c.replaceChildren(k); if (!d.open) d.showModal();
  }
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, select, textarea, [contenteditable]') || $('#workspaceDialog').open || !$('#modal').classList.contains('hidden')) return;
    const projede = !$('#projectView').hidden;
    if (e.key === '/') { e.preventDefault(); (projede ? $('#partSearch') : $('#projectSearch'))?.focus(); }
    else if (e.key === '?') { e.preventDefault(); yardim(); }
    else if (projede && (e.key === 'e' || e.key === 'E')) { e.preventDefault(); eksikPencere(); }
    else if (projede && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.target.closest?.('.parts-table')) {
      const b = $(e.key === 'ArrowLeft' ? '#prev' : '#next'); if (b && !b.disabled) { e.preventDefault(); b.click(); }
    }
  });
  const kisayolAc = $('#kisayolAc'); if (kisayolAc) kisayolAc.onclick = yardim;

  // ---------------------------------------------------------------- Set ekle: bilgisayardan PDF ya da Rebrickable'da set ara
  // LEGO'nun sayfası programa kapalı, dosya sunucusu açık: numarası bilinen kitapçığı sunucu indirir, bilinmeyeni kullanıcı bir kez ekler.
  // Seçilen set kodu PDF ile birlikte gider (app.js), ardından tarama başlar.
  const dosya = $('#file');
  dosya.addEventListener('cancel', () => { window.MB_SECILEN_SET = null; });
  const pdfSec = set => { window.MB_SECILEN_SET = set || null; $('#workspaceDialog').close(); dosya.click(); };
  const setAlt = s => [s.set_num, s.year, s.num_parts ? sayi(s.num_parts) + ' parça' : '', s.theme].filter(Boolean).join(' · ');
  const dugme = (metin, cls, tik) => { const b = el('button', cls, metin); b.type = 'button'; b.onclick = tik; return b; };

  const TEMALAR = ['Technic', 'Star Wars', 'City', 'Icons', 'Creator', 'Friends', 'Harry Potter', 'Ninjago', 'Super Heroes Marvel', 'Speed Champions', 'Ideas'];
  function urunEkle(aranan) {
    const d = $('#workspaceDialog'), c = $('#workspaceContent'); $('#workspaceTitle').textContent = 'Set ekle';
    const form = el('form', 'mb-ara-form');
    const kutu = el('input'); kutu.type = 'search'; kutu.placeholder = 'Numara ya da ad (örn. 42160)'; kutu.autocomplete = 'off'; kutu.setAttribute('aria-label', 'Set numarası ya da ad'); if (typeof aranan === 'string') kutu.value = aranan;
    form.append(kutu, dugme('PDF seç', '', () => pdfSec(null)));
    const temalar = el('div', 'kategoriler'), durum = el('p', 'muted'), liste = el('div', 'mb-set-liste'); durum.setAttribute('role', 'status');
    temalar.setAttribute('role', 'group'); temalar.setAttribute('aria-label', 'Kategori');
    let sira = 0, tema = '', bekle;
    for (const t of ['', ...TEMALAR]) { const b = dugme(t || 'Hepsi', '', () => { tema = t; for (const x of temalar.children) x.setAttribute('aria-pressed', String(x === b)); ara(); }); b.setAttribute('aria-pressed', String(!t)); temalar.append(b); }
    async function ara() {
      const q = kutu.value.trim(), no = ++sira; if (q.length === 1) return;
      try {
        const v = await api(`/api/sets/search?q=${encodeURIComponent(q)}&tema=${encodeURIComponent(tema)}`);
        if (no !== sira) return;
        const kat = v.sets.length ? null : await api('/api/catalog/status'); if (no !== sira) return;
        if (kat && !kat.local_exists) {   // yeni kurulum: resim, ad ve parça listesi katalogla gelir
          durum.textContent = kat.state === 'updating' ? `Set kataloğu iniyor (%${kat.progress}). Birkaç dakika sürer, bitince setler ve resimler burada görünür.` : 'Set kataloğu inmedi, birazdan yeniden denenecek.';
          liste.replaceChildren(); clearTimeout(bekle); bekle = setTimeout(() => { if (durum.isConnected && d.open) ara(); }, 3000); return;
        }
        const numara = /^(\d{3,7})(-\d+)?$/.exec(q);
        durum.textContent = v.sets.length ? (q ? 'Setini seç.' : tema ? `${tema}: kitapçığı inen en yeni setler` : 'Kitapçığı inen en yeni setler') : 'Sonuç yok. Set numarasıyla dene.';
        liste.replaceChildren(...v.sets.map(s => { const b = dugme('', 'mb-set-kart', () => kitapcikGoster(s)); b.append(setResmi(s), setBilgi(s)); if (q) b.append(el('small', s.kitapcik ? 'mb-iner' : 'muted', s.kitapcik ? '↓ Kitapçık iner' : 'Kitapçık yok')); return b; }));
        if (!v.sets.length && numara) liste.append(dugme(`${numara[1]} kitapçığına bak`, '', () => kitapcikGoster({ aranan: numara[1], name: 'Set ' + numara[1] })));
        liste.scrollTop = 0;
      } catch (err) { if (no === sira) durum.textContent = 'Arama yapılamadı: ' + err.message; }
    }
    kutu.oninput = () => { clearTimeout(bekle); bekle = setTimeout(ara, 250); }; form.onsubmit = e => { e.preventDefault(); clearTimeout(bekle); ara(); };
    c.replaceChildren(form, temalar, durum, liste); ara();
    if (!d.open) d.showModal();
    kutu.focus();
  }

  /** Set seçildi: kitapçıkları 1 · 2 · 3 yan yana, her biri ayrı iner; ilk inen açılır ve taranır. Numarası bilinmiyorsa yalnız PDF eklenir. */
  async function kitapcikGoster(s) {
    const c = $('#workspaceContent'), d = $('#workspaceDialog'); $('#workspaceTitle').textContent = 'Kitapçığı indir';
    const bekliyor = el('p', 'muted', 'Kitapçıklar aranıyor… İlk seferde birkaç saniye sürebilir.'); c.replaceChildren(bekliyor);
    const l = s.set_num ? await MB_KITAPCIK.lego(s.set_num) : []; if (!bekliyor.isConnected) return;
    if (!l.length) { kitapcikElle(s); return; }
    const kart = el('div', 'mb-set-onay'), sira = el('div', 'kitapcik-sira'), sag = el('div'); sag.append(setBilgi(s), sira); kart.append(setResmi(s), sag);
    const eylem = el('div', 'setup-actions'); eylem.append(dugme('← Başka set', '', () => urunEkle()), dugme('PDF elimde var', '', () => pdfSec(s.set_num)));
    const ac = id => { d.close(); window.yeniKitapcikAc(id); };
    const daireler = kitapYerleri({ set_num: s.set_num }).map(y => {
      const i = MB_KITAPCIK.daire(y.proje ? 'Aç' : 'İndir', () => y.proje ? ac(y.proje.id) : MB_KITAPCIK.indir(s.set_num, y.sira)), k = el('div', 'kitapcik-bir'); if (y.proje) i.b.classList.add('var');
      if (y.lego) i.ciz(y.proje ? null : y.lego); k.append(i.b, el('strong', '', l.length > 1 ? `${y.sira}. kitapçık` : 'Kitapçık'), i.alt); sira.append(k); return { ...y, ...i };
    });
    const inecek = daireler.filter(y => !y.proje); let ilk = 0;   // Hepsini indir: ilki açılır, öbürleri arkada iner ve sırayla taranır
    if (inecek.length > 1) { const h = dugme('Hepsini indir', 'primary', async () => {
      ilk = inecek[0].sira; h.disabled = true; for (const y of inecek) y.alt.textContent = 'Sırada';
      for (const y of inecek) {   // sunucu hesap başına en çok 4 indirme yapar
        while ((legoKitaplari.get(setNumarasi(s.set_num)) || []).filter(k => k.suruyor).length >= 3) await new Promise(r => setTimeout(r, 500));
        await MB_KITAPCIK.indir(s.set_num, y.sira);
      }
    }); eylem.append(h); }
    c.replaceChildren(kart, eylem);
    const dinle = ({ detail: { set, biten } }) => {
      if (!kart.isConnected || !d.open) { window.removeEventListener('mb-kitapcik', dinle); return; }
      if (set !== s.set_num) return;
      for (const y of daireler) if (!y.proje) { const k = legoKitaplari.get(setNumarasi(set))?.find(k => k.sira === y.sira); y.ciz(k); if (ilk && !k?.suruyor && !k?.hata) y.alt.textContent = k?.proje ? 'İndi' : 'Sırada'; }
      if (biten && (!ilk || biten.sira === ilk)) { window.removeEventListener('mb-kitapcik', dinle); ac(biten.proje); }
    };
    window.addEventListener('mb-kitapcik', dinle);
  }

  /** Kitapçık numarası bilinmeyen set: indirilemez, elindeki PDF eklenebilir. */
  function kitapcikElle(s) {
    const ulasildi = !s.set_num || MB_KITAPCIK.ulasildi(s.set_num); $('#workspaceTitle').textContent = ulasildi ? 'Kitapçık yok' : 'Kitapçığa ulaşılamadı';
    const kart = el('div', 'mb-set-onay'), sag = el('div'), eylem = el('div', 'setup-actions'); sag.append(setBilgi(s), el('p', 'muted', ulasildi ? 'Bu setin kitapçığı buradan indirilemiyor. PDF’i sende varsa ekleyebilirsin.' : 'Kitapçık listesi şu an cevap vermiyor. Biraz sonra yeniden dene.'));
    kart.append(setResmi(s), sag); eylem.append(dugme('← Başka set', '', () => urunEkle()), dugme('PDF elimde var', '', () => pdfSec(s.set_num))); if (!ulasildi) eylem.append(dugme('Yeniden dene', 'primary', () => kitapcikGoster(s)));
    $('#workspaceContent').replaceChildren(kart, eylem);
  }

  window.setEkleAc = urunEkle;
  window.kitapcikEkle = s => { kitapcikGoster(s); const d = $('#workspaceDialog'); if (!d.open) d.showModal(); };
  function setResmi(s) {
    if (s.set_num) { const i = el('img'); i.src = `/api/katalog-resim/S/0/${encodeURIComponent(s.set_num)}`; i.alt = s.name || s.set_num; i.loading = 'lazy'; i.referrerPolicy = 'no-referrer'; i.onerror = () => i.replaceWith(el('span', 'mb-set-yok', 'Resim yok')); return i; }
    return el('span', 'mb-set-yok', 'Resim yok');
  }
  function setBilgi(s) { const b = el('span', 'mb-set-bilgi'); b.append(el('strong', '', s.name || s.set_num), el('small', '', setAlt(s))); const oku = okunurluk(s.year); if (oku) b.append(yildizlar(oku)); return b; }

  for (const b of document.querySelectorAll('[data-pick-pdf]')) b.onclick = () => urunEkle();

  if (typeof libraryProjects !== 'undefined' && libraryProjects.length) window.renderLibrary();
})();
