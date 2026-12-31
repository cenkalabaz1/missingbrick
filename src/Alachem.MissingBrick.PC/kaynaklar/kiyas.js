/* Tarama sonucu: talimattan kesilen parça, katalog resimleriyle yan yana. Aday seçilince listeye eklenir; birden çok soru sırayla sorulur. */
(() => {
  'use strict';
  const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const modal = $('#modal'), liste = $('#candidates');
  let sorular = [], sira = 0, yaziyor = false;
  const setteki = p => (coverageInventory?.items || []).filter(r => (p.type || 'part') === 'part' && String(r.id).toLowerCase() === String(p.id).toLowerCase());

  // Karta dokunmak seçer, listeye yazar ve sıradaki soruya geçer.
  function kart(p) {
    const k = el('button', 'candidate'); k.type = 'button';
    const img = el('img'); img.src = partImageSource(p); img.alt = '';
    const bilgi = el('span'), adet = p.listede ?? setteki(p).filter(r => colorKey(r.color) === colorKey(p.color)).reduce((t, r) => t + (Number(r.qty) || 0), 0);
    bilgi.append(el('strong', '', p.name || p.id), el('small', '', [p.id, p.color].filter(Boolean).join(' · ')));
    if (adet) bilgi.append(el('small', 'kiyas-var', `Listede ${adet} adet` + (p.kalan > 0 && p.kalan < adet ? `, ${p.kalan} tanesi aranıyor` : '')));
    k.append(img, bilgi); k.onclick = () => sec(p);
    return k;
  }
  async function goster() {
    const s = sorular[sira];
    if (!s) { modal.classList.add('hidden'); sorular = []; return; }
    const adaylar = s.hazir || await window.soruAdaylari(s).catch(() => null) || [...s.items].sort((a, b) => Number(b.result ?? b.score) - Number(a.result ?? a.score)).slice(0, 3);
    if (sorular[sira] !== s) return;
    $('#candidateTitle').textContent = adaylar.length ? 'Hangisi?' : 'Listede benzeri yok';
    $('#candidateInfo').textContent = [sorular.length > 1 ? `${sira + 1} / ${sorular.length}` : '', s.page ? `Sayfa ${s.page}` : 'Fotoğraf'].filter(Boolean).join(' · ');
    $('#candidateCrop').src = s.image;
    liste.replaceChildren(...adaylar.map(kart));
    modal.classList.remove('hidden');
  }

  // Açık soru varken gelenler sıraya girer, sorulan soru değişmez.
  window.askCandidate = yeni => {
    if (sira < sorular.length && !modal.classList.contains('hidden')) { sorular.push(...yeni); return; }
    sorular = [...yeni]; sira = 0; goster();
  };
  const ilerle = () => { sira += 1; return goster(); };
  $('#candidateSkip').onclick = () => { if (!yaziyor) ilerle(); };
  $('#close').onclick = () => { sorular = []; modal.classList.add('hidden'); };
  async function sec(p) {
    if (yaziyor) return; yaziyor = true;
    const soru = sorular[sira];
    try {
      const {result, sure, category, listede, kalan, puan, ...satir} = p; let eklendi = 0;
      for (const s of [soru, ...(soru.esler || [])]) eklendi += await window.addRecognizedPart(satir, s.page, 'Brickognize · katalog resmiyle karşılaştırıldı', s.image, s.hazir || s.items, s.qty, s.konum);
      setScanProgress(eklendi ? `${p.id} listeye eklendi.` : `${p.id} zaten listede.`);
      await ilerle();
    } catch (e) { $('#candidateInfo').textContent = 'Eklenemedi: ' + e.message; }
    finally { yaziyor = false; }
  }
  modal.addEventListener('keydown', e => { if (e.key === 'Escape') $('#close').click(); });

  // "Son bulunan": talimattaki kırpıntı ile katalog resmi yan yana; "Yanlış" eklenen adedi geri alır ve adayları sorar.
  const kutu = el('section', 'son-bulunan');
  kutu.hidden = true; kutu.setAttribute('aria-label', 'Son bulunan parça');
  $('#pdfPanel').append(kutu);
  function resim(adres, ad) { const i = el('img'); i.src = adres; i.alt = ad; return i; }
  window.addEventListener('parca-bulundu', ({detail: {item, page, crop, adaylar}}) => {
    const proje = projectId, benzerlik = item.match == null ? `%${item.score} puan` : `%${item.match} aynı`;
    const bilgi = el('div', 'son-bilgi'), durum = el('small', item.eklendi ? 'kiyas-var' : 'muted', `${benzerlik}, ${item.eklendi ? 'eklendi' : 'zaten listede'}`);
    durum.setAttribute('role', 'status');
    bilgi.append(el('small', 'muted', 'Son bulunan'), el('strong', '', item.id), el('small', '', item.color || 'Renk belirtilmemiş'), durum);
    const yanlis = el('button', '', 'Yanlış'); yanlis.type = 'button';
    yanlis.onclick = async () => {
      if (projectId !== proje) return;
      yanlis.disabled = true;
      try {
        await window.removeRecognizedPart(item, page, item.eklendi);
        kutu.hidden = true;
        if (crop) window.askCandidate([{image: crop, items: adaylar, page}]);
      } catch (e) { yanlis.disabled = false; durum.textContent = 'Geri alınamadı: ' + e.message; }
    };
    kutu.replaceChildren(...(crop ? [resim(crop, 'Taranan görüntü')] : []), resim(partImageSource(item), 'Katalog resmi'), bilgi, yanlis);
    if (!page && !item.eklendi && window.canMarkFound(item)) {
      const varYap = el('button', '', 'Var yap'); varYap.type = 'button';
      varYap.onclick = async () => {
        if (projectId !== proje) return;
        varYap.disabled = true;
        try { await window.markFound(item); varYap.remove(); durum.textContent = `${benzerlik}, Var işaretlendi`; }
        catch (e) { varYap.disabled = false; durum.textContent = 'İşaretlenemedi: ' + e.message; }
      };
      yanlis.before(varYap);
    }
    kutu.hidden = false;
  });
  // Alttaki bildirim çubuğu (BrickLab'deki gibi): kapatılana kadar durur. dugmeler: [[yazı, işlev]]
  const cubuk = el('div', 'tarama-cubuk'); cubuk.hidden = true; cubuk.setAttribute('role', 'status');
  document.body.append(cubuk);
  window.taramaBildir = (yazi, dugmeler = []) => {
    if (!yazi) { cubuk.hidden = true; return; }
    const dugme = (metin, is) => { const b = el('button', '', metin); b.type = 'button'; b.onclick = () => is(b); return b; };
    const kapat = dugme('×', () => { cubuk.hidden = true; }); kapat.setAttribute('aria-label', 'Kapat');
    cubuk.replaceChildren(el('span', '', yazi), ...dugmeler.map(([metin, is]) => dugme(metin, is)), kapat);
    cubuk.hidden = false;
  };
  // Başka proje açılınca eski sorular, kutu ve çubuk kalmaz.
  window.addEventListener('missingbrick-project', () => { sorular = []; modal.classList.add('hidden'); kutu.hidden = true; cubuk.hidden = true; });
})();
