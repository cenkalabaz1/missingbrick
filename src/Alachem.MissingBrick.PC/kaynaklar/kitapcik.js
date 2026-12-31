/* Kitapçığın süresi ve yeniden eklenmesi. Sunucuda 3 gün durur (Koleksiyon.KitapcikSuresi) ya da elle silinir; liste ve işaretler kalır.
   PC programında bu bilgisayardaki kopya kendiliğinden geri eklenir (/pc/kitapcik). */
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const el = (etiket, sinif, metin) => { const n = document.createElement(etiket); if (sinif) n.className = sinif; if (metin) n.textContent = metin; return n; };
  const dugme = (metin, sinif, is) => { const b = el('button', sinif, metin); b.type = 'button'; b.onclick = is; return b; };
  const numara = setNumarasi;
  let kayit = null;
  window.kitapcikYok = false;

  /* ---------------- LEGO'dan tek dokunuşla indirme: sunucu indirir, 1 · 2 · 3 ayrı ayrı; ekran yalnız yüzdeyi izler */
  const izlenenSet = new Map(); let bekleyen = null;   // bekleyen: PDF yerinde inişi gösterilen kitapçık {set, sira}
  const ulasilamayan = new Set();   // kitapçık yok demek için sunucunun cevabı gerekir; bağlantı hatası 'yok' sayılmaz
  async function lego(set) {
    if (!/^\d{3,7}$/.test(numara(set))) return [];
    try { for (let i = 0; i < 6; i++) { const v = await api(`/api/setler/${encodeURIComponent(set)}/kitapciklar`); legoKitaplari.set(numara(set), v.kitaplar); ulasilamayan[v.ulasilamadi || v.araniyor ? 'add' : 'delete'](numara(set)); if (!v.araniyor) break; } } catch { ulasilamayan.add(numara(set)); }   // numara aranıyorsa sunucu 8 sn'ye dek bekletir; liste gelmezse eldekiler yine açılır
    const l = legoKitaplari.get(numara(set)) || [], suren = l.filter(k => k.suruyor).map(k => k.sira);
    if (suren.length) izle(set, ...suren);   // sayfa yenilendiyse yüzde donmasın
    return l;
  }
  const legoYeri = (set, sira) => legoKitaplari.get(numara(set))?.find(k => k.sira === sira);
  const duyur = (set, biten) => window.dispatchEvent(new CustomEvent('mb-kitapcik', { detail: { set, biten } }));
  /** siralar: inmesi beklenen kitapçıklar. İzleme sürüyorsa onun listesine eklenir, döngü onları da bekler. */
  async function izle(set, ...siralar) {
    const no = numara(set), suren = izlenenSet.get(no), beklenen = suren || new Map();
    for (const s of siralar) beklenen.set(s, 0);
    if (suren) return; izlenenSet.set(no, beklenen);
    try {
      for (let hata = 0; ;) {
        let l; try { l = await api(`/api/setler/${encodeURIComponent(set)}/kitapciklar`); hata = 0; } catch (e) { if (++hata > 20) throw e; await new Promise(r => setTimeout(r, 1500)); continue; }
        legoKitaplari.set(no, l.kitaplar);
        const { biten } = MissingBrickModel.izlemeAdimi(l.kitaplar, beklenen);
        if (biten.length) await refreshProjects().catch(() => {});
        duyur(set); for (const k of biten) duyur(set, k);
        if (!beklenen.size) return;   // duyurulardan sonra bakılır: o arada başlatılan iniş döngüyü sürdürür
        await new Promise(r => setTimeout(r, 400));
      }
    } catch {
      for (const k of legoKitaplari.get(no) || []) if (k.suruyor) Object.assign(k, { suruyor: false, hata: 'Bağlantı koptu. Yeniden dene.' });
      izlenenSet.delete(no); duyur(set);
    } finally { if (izlenenSet.get(no) === beklenen) izlenenSet.delete(no); }
  }
  async function indir(set, sira) {
    if (!projectView.hidden && activeSet === set) { bekleyen = { set, sira }; panel(); }
    const k = legoYeri(set, sira); if (!k) return; if (k.suruyor) { izle(set, sira); return; }
    Object.assign(k, { suruyor: true, yuzde: 0, boy: 0, hata: null, proje: null }); duyur(set);
    try { const d = await api(`/api/setler/${encodeURIComponent(set)}/kitapciklar/${sira}/indir`, { method: 'POST' }); Object.assign(legoYeri(set, sira) || k, d); izle(set, sira); }
    catch (e) { Object.assign(legoYeri(set, sira) || k, { suruyor: false, hata: e.message }); duyur(set); }
  }
  /** Yuvarlak indirme düğmesi: önce ok, inerken gaz gibi dolan yüzde. ciz(k) son durumu yazar. */
  function daire(ad, is) {
    const b = dugme('', 'kitapcik-indir', is), yazi = el('b'), alt = el('p', 'muted'); b.append(el('i', 'indir-logo'), yazi); alt.setAttribute('role', 'status');
    const ciz = k => {
      const s = !!k?.suruyor, y = s ? k.yuzde || 0 : 0; b.disabled = s; b.classList.toggle('iniyor', s); b.style.setProperty('--dolu', y + '%'); yazi.textContent = s ? '%' + y : ad;
      alt.textContent = !s ? k?.hata || '' : y >= 100 ? 'İndi, açılıyor…' : k.boy ? `${mb(k.inen)} / ${mb(k.boy)} MB` : 'Başlıyor…';
    };
    ciz(); return { b, alt, ciz };
  }
  window.addEventListener('mb-kitapcik', async ({ detail: { set, biten } }) => {
    if (projectView.hidden || activeSet !== set) return;
    kitaplar(); if (bekleyen) panel(); if (biten) renderParts(); else window.sonrakiCiz();   // yüzde yalnız düğmede değişir, liste yeniden kurulmaz
    // Arkada inen kitapçık: bu kitapçığın taraması bitince sıra ona gelir
    if (biten?.proje && bekleyen?.sira !== biten.sira && biten.proje !== projectId && !kardesler.some(k => k.id === biten.proje)) kardesler.push({ id: biten.proje, pages: libraryProjects.find(p => p.id === biten.proje)?.pages, parts: [] });
    if (biten && bekleyen?.sira === biten.sira) {
      // İnen kitapçık yerinde açılır, taraması kendiliğinden başlar; süren tarama varsa ekran ona döner, bitince buna geçilir (multi-scan.js)
      if (isBusy) { bekleyen = null; panel(); kitaplar(); kardesler.push({ id: biten.proje, pages: libraryProjects.find(p => p.id === biten.proje)?.pages, parts: [] }); return; }
      const p = libraryProjects.find(p => p.id === biten.proje); if (p) setAc(p);
    }
  });
  /** Kullanıcı başka sayfaya bakınca iniş panelde değil, yalnız 1 · 2 · 3 düğmesinde görünür. */
  window.bekleyeniBirak = () => { if (bekleyen) { bekleyen = null; panel(); } };

  /* ---------------- PC programının klasörü */
  async function pcListe(set) {
    if (!/^\d{3,7}$/.test(numara(set)) || !await window.MB_PC.durum()) return null;
    try { const r = await fetch('/pc/kitapcik?set=' + numara(set), { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch { return null; }
  }
  async function pcDosya(d) {
    const r = await fetch('/pc/kitapcik/dosya?ad=' + encodeURIComponent(d.ad)); if (!r.ok) throw Error('Kitapçık bu bilgisayardan okunamadı.');
    return new File([await r.blob()], d.ad, { type: 'application/pdf', lastModified: d.zaman });
  }
  /** LEGO penceresinden yeni inen dosyaları verir, pencere kapanınca bitti çağrılır; dugum ekrandan (ya da penceresi) kalkınca durur. */
  async function pcBekle(set, dugum, gelen, bitti) {
    const ilk = (await pcListe(set))?.dosyalar; if (!ilk) return null;
    const duruyor = () => dugum.isConnected && dugum.closest('dialog')?.open !== false; let acikti = false;
    const bilinen = new Set(ilk.map(d => d.ad + d.zaman));
    (async () => {
      while (duruyor()) {
        await new Promise(r => setTimeout(r, 1500));
        const l = await pcListe(set); if (!l) continue;
        for (const d of l.dosyalar) if (!bilinen.has(d.ad + d.zaman) && duruyor()) { bilinen.add(d.ad + d.zaman); await gelen(d); }
        if (acikti && !l.acik && duruyor()) bitti?.();
        acikti = l.acik;
      }
    })();
    return ilk;
  }

  /* ---------------- yeniden ekleme ve silme */
  async function gonder(dosya) {
    const govde = new FormData(); govde.append('pdf', dosya);
    const r = await fetch(`/api/projects/${projectId}/pdf`, { method: 'POST', body: govde }), d = await r.json().catch(() => null);
    if (!r.ok) throw Error(d?.error || 'Kitapçık eklenemedi.');
    return d;
  }
  async function yenile(dosya, sessiz) {
    const id = projectId, yazi = $('#kitapcikIleti');
    if (yazi) yazi.textContent = 'Kitapçık ekleniyor…';
    try { const d = await gonder(dosya); if (projectId === id) { durum(d); showPage(); refreshProjects().catch(() => {}); } return true; }
    catch (e) { if (yazi && projectId === id) yazi.textContent = sessiz ? '' : e.message; return false; }
  }
  async function sil() {
    if (isBusy || !projectId || !confirm('Kitapçık (PDF) sunucudan silinsin mi?\n\nParça listesi ve Var / Eksik işaretlerin kalır. Sayfaları görmek için kitapçığı yeniden eklemen gerekir.')) return;
    const id = projectId;
    try {
      const d = await api(`/api/projects/${id}/pdf/sil`, { method: 'POST' });
      // Bu bilgisayardaki kopya da silinir; yoksa kitapçık hemen geri gelirdi
      if (/^\d{3,7}$/.test(numara(activeSet)) && await window.MB_PC.durum()) await fetch('/pc/kitapcik/sil?set=' + numara(activeSet), { method: 'POST', headers: { 'X-Alachem': '1' } });
      if (projectId === id) { durum(d); showPage(); } refreshProjects().catch(() => {}); }
    catch (e) { $('#kitapcikSure').textContent = e.message; }
  }

  /* Sunucu arka planda indirir: başka sayfaya geçilebilir, bitince (set hâlâ açıksa) sayfa kendiliğinden gelir. */
  const izlenen = new Set();
  function yaz(id, metin, suruyor, yuzde = 0) {
    if (projectId !== id || !$('#kitapcikIleti')) return;
    $('#kitapcikIleti').textContent = metin; const b = $('#kitapcikYok .kitapcik-indir'); if (!b) return;
    b.disabled = suruyor; b.classList.toggle('iniyor', suruyor); b.style.setProperty('--dolu', yuzde + '%');
    b.querySelector('b').textContent = suruyor ? '%' + yuzde : 'İndir';
  }
  const mb = n => Math.round(n / 1048576).toLocaleString('tr-TR');
  async function indiriliyor(id) {
    if (izlenen.has(id)) return; izlenen.add(id);
    try {
      for (let ilk = true; ; ilk = false) {
        const d = await api(`/api/projects/${id}/pdf/indir`);
        if (d.suruyor) { yaz(id, d.yuzde >= 100 ? 'İndi, açılıyor…' : d.boy ? `${mb(d.inen)} / ${mb(d.boy)} MB · Arka planda iniyor, gezebilirsin` : 'Başlıyor…', true, d.yuzde); await new Promise(r => setTimeout(r, 400)); continue; }
        if (ilk) return;
        if (d.hata) { yaz(id, d.hata, false); return; }
        const k = await api('/api/projects/' + id); if (projectId === id) { durum(k); showPage(); }
        await refreshProjects().catch(() => {}); return;
      }
    } catch (e) { yaz(id, e.message, false); }
    finally { izlenen.delete(id); }
  }
  async function tekrarIndir(id) {
    yaz(id, 'Başlıyor…', true);
    try { await api(`/api/projects/${id}/pdf/indir?sira=${kitapYerleri(kayit).find(y => y.proje?.id === id)?.sira || 1}`, { method: 'POST' }); await indiriliyor(id); } catch (e) { yaz(id, e.message, false); }
  }

  const yildizEkle = kap => { const o = okunurluk(libraryProjects.find(p => p.id === projectId)?.year); if (o) kap.append(yildizlar(o)); };
  function panel() {
    const eski = $('#kitapcikYok'); $('#stage').classList.toggle('bekliyor', !!bekleyen);
    if (bekleyen && eski?.dataset.sira === String(bekleyen.sira)) { eski.ciz(legoYeri(bekleyen.set, bekleyen.sira)); return; }
    eski?.remove();
    if (bekleyen) {
      const { set, sira } = bekleyen, k = el('div'), i = daire('İndir', () => indir(set, sira)); k.id = 'kitapcikYok'; k.dataset.sira = sira; k.ciz = i.ciz; i.ciz(legoYeri(set, sira));
      k.append(i.b, el('b', '', `${sira}. kitapçık`), i.alt); yildizEkle(k); $('#stage').append(k); return;
    }
    if (!kitapcikYok) return;
    const kutu = el('div'); kutu.id = 'kitapcikYok';
    const sec = el('input'); sec.type = 'file'; sec.accept = 'application/pdf,.pdf'; sec.hidden = true; sec.onchange = () => { if (sec.files[0]) yenile(sec.files[0]); sec.value = ''; };
    const ileti = el('p', 'muted'); ileti.id = 'kitapcikIleti'; ileti.setAttribute('role', 'status');
    const eylem = el('div', 'setup-actions'), indirilir = !!(kayit.set_num && (kayit.lego_kod || legoYeri(kayit.set_num, kitapYerleri(kayit).find(y => y.proje?.id === kayit.id)?.sira)));
    eylem.append(dugme('PDF seç', indirilir ? '' : 'primary', () => sec.click()));
    const indir = dugme('', 'kitapcik-indir', () => tekrarIndir(projectId)); indir.append(el('i', 'indir-logo'), el('b', '', 'İndir'));
    kutu.append(...(indirilir ? [indir] : [el('b', '', 'Kitapçık sunucuda yok')]), el('span', '', 'Kitapçığın süresi doldu. Listen ve işaretlerin duruyor.'), ileti);
    if (indirilir) { const baska = el('details'); baska.append(el('summary', '', 'PDF elimde var'), eylem); kutu.append(baska); indiriliyor(projectId); } else kutu.append(eylem);
    kutu.append(sec);
    yildizEkle(kutu);
    $('#stage').append(kutu);
    // PC: önceden inmiş olan sessizce geri gelir, yeni inen de eklenir
    pcBekle(activeSet, kutu, d => pcDosya(d).then(yenile, () => {})).then(async ilk => { for (const d of ilk || []) if (kutu.isConnected && await yenile(await pcDosya(d), true)) return; }).catch(() => {});
  }
  /** Set sayfasındaki 1 · 2 · 3 düğmeleri: her kitapçık ayrı iner, ayrı taranır. */
  function kitaplar() {
    const kutu = $('#kitapciklar'), p = libraryProjects.find(p => p.id === projectId); kutu.hidden = !p?.set_num; if (kutu.hidden) return;
    const hepsi = kitapYerleri(p); kutu.hidden = hepsi.length < 2;
    kutu.replaceChildren(...hepsi.map(({ sira, proje: k, lego: l }) => {
      const iniyor = !k && l.suruyor;
      const b = dugme(k ? `${sira}. kitapçık` : `${sira}. ${iniyor ? '%' + l.yuzde : 'indir ↓'}`, '', () => { if (!k) indir(p.set_num, sira); else if (k.id !== projectId) setAc(k); else window.bekleyeniBirak(); });
      b.setAttribute('aria-pressed', String(bekleyen ? bekleyen.sira === sira : k?.id === projectId)); b.classList.toggle('iniyor', iniyor); if (iniyor) b.style.setProperty('--dolu', l.yuzde + '%');
      b.setAttribute('aria-label', `${sira}. kitapçık${k ? `, ${k.pages} sayfa${k.pdf_gone ? ', sunucuda yok' : ''}` : iniyor ? `, yüzde ${l.yuzde} indi` : ', indir'}`); b.classList.toggle('yok', !k || !!k.pdf_gone); return b;
    }));
    const acik = kutu.querySelector('[aria-pressed="true"]'); if (acik) requestAnimationFrame(() => { kutu.scrollLeft += acik.getBoundingClientRect().left - kutu.getBoundingClientRect().left - (kutu.clientWidth - acik.offsetWidth) / 2; });   // açık kitapçık hep görünür
  }
  function durum(k) {
    bekleyen = null;
    kayit = k; window.kitapcikYok = !!k.pdf_gone; projectBytes = k.pdf_bytes || 0;
    const son = k.pdf_until && new Date(k.pdf_until);
    $('#kitapcikSure').textContent = kitapcikYok ? 'Kitapçık sunucuda yok.' : son ? `Kitapçık ${son.toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} saatine kadar durur. Listen silinmez.` : 'Kitapçık süresiz duruyor.';
    $('#kitapcikSil').hidden = kitapcikYok;

    kitaplar(); panel();
  }
  /** Tararken PDF'in altındaki çubuk dolar. */
  window.taraCiz = oran => {
    const bar = $('#taraBar'), suruyor = oran != null, y = suruyor ? Math.round(oran * 100) : 0;
    bar.hidden = !suruyor; bar.style.setProperty('--dolu', y + '%'); bar.setAttribute('aria-valuenow', y); bar.lastElementChild.textContent = '%' + y;
    const taranmis = parts.some(p => Number(p.page) > 0);
    $('#allPagesScan').textContent = taranmis ? 'Yeniden tara' : 'Kitapçığı tara'; if (!suruyor && taranmis) $('#taraDurum').textContent = '';
  };
  $('#kitapcikSil').onclick = sil;
  $('#kitapcikEkle').onclick = () => { const p = libraryProjects.find(p => p.id === projectId); if (p && !isBusy) window.kitapcikEkle(p); };
  window.MB_KITAPCIK = { durum, ulasildi: set => !ulasilamayan.has(numara(set)), lego, indir, izle, daire };
})();
