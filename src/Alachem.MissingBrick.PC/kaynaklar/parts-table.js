let rowAnchor=-1,rowCursor=-1,selectedRows=new Set(),selectionProject=null;
let inventoryResetBackup = null;
const undoInventoryReset = document.querySelector('#undoInventoryReset');
const DURUM_SEKMELERI = [['all','Hepsi'],['unknown','Bakılmadı'],['missing','Eksik']];
const BOS_SEKME = {missing:'Eksik dediğin parça yok.', found:'Var dediğin parça yok.', unknown:'Bakılmamış parça kalmadı.'};
const el = (etiket, sinif, metin) => { const n = document.createElement(etiket); if (sinif) n.className = sinif; if (metin != null) n.textContent = metin; return n; };
const paraYaz = tl => { const hane = Math.round(tl * 100) % 100 ? 2 : 0; return tl.toLocaleString('tr-TR', {minimumFractionDigits: hane, maximumFractionDigits: hane}) + ' TL'; };
const SVG = 'http://www.w3.org/2000/svg';
function copSimgesi() {
  const svg = document.createElementNS(SVG, 'svg'), yol = document.createElementNS(SVG, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  yol.setAttribute('d', 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5');
  svg.append(yol);
  return svg;
}
// Dar ekranda adet, durum ve sil satırın altında açılır; aynı anda tek satır.
let acikSatir = null;
function acKapat(row) {
  const ac = !row.classList.contains('acik');
  for (const diger of row.parentNode.querySelectorAll('.satir')) {
    diger.classList.toggle('acik', ac && diger === row);
    diger.querySelector('.satir-ozet').setAttribute('aria-expanded', String(ac && diger === row));
  }
  acikSatir = ac ? row.dataset.anahtar : null;
}

window.secilenSatirlar = () => [...selectedRows].sort((a, b) => a - b).map(i => parts[i]).filter(p => p?.satir)
  .map(p => ({satir: p.satir, id: p.id, name: p.name, color: p.color, qty: gorunenAdet(p)}));

function paintSelection() {
  for (const row of document.querySelectorAll('#parts .satir')) {
    const selected = selectedRows.has(Number(row.dataset.partIndex));
    if (row.classList.contains('selected-row') === selected) continue;
    row.classList.toggle('selected-row', selected);
    row.querySelector('.part-pick').checked = selected;
  }
  altCiz();
}

// ---------------------------------------------------------------- alt çubuk
let altParcalar = null;
function altKur() {
  const root = document.querySelector('#listeAlt');
  const bilgi = document.querySelector('#selectionCount');
  const eylem = el('div', 'alt-eylem');
  const durumlar = [['Var','found'],['Eksik','missing'],['Bakılmadı','unknown']].map(([label, value]) => {
    const button = el('button', '', label); button.type = 'button';
    button.setAttribute('aria-label', `Seçilenleri ${label} yap`);
    button.onclick = async () => {
      if (isBusy) return;
      selectedRows.forEach(index => { if (parts[index]) parts[index].status = value; });
      try { await save(); }
      catch (error) { document.querySelector('#saveState').textContent = 'Seçimler kaydedilemedi: ' + error.message; }
    };
    eylem.append(button);
    return button;
  });
  const gonder = el('button', 'primary alt-gonder'); gonder.type = 'button';
  gonder.onclick = async () => {
    const satirlar = window.secilenSatirlar().map(p => p.satir);
    if (isBusy || !satirlar.length) return;
    try { await window.MB_BRICKLAB?.gonder(satirlar); }
    catch (error) { document.querySelector('#saveState').textContent = 'BrickLab’e gönderilemedi: ' + error.message; }
  };
  eylem.append(gonder);
  root.replaceChildren(bilgi, eylem);
  return {root, bilgi, durumlar, gonder};
}
function altCiz() {
  const {root, bilgi, durumlar, gonder} = altParcalar ||= altKur();
  const n = selectedRows.size;
  root.hidden = !n;
  let toplam = 0, fiyatli = 0;
  for (const i of selectedRows) {
    const birim = Number(fiyatlar[parts[i]?.satir]);
    if (birim >= 0) { toplam += birim * gorunenAdet(parts[i]); fiyatli++; }
  }
  bilgi.textContent = `${n} seçili` + (fiyatli ? ` · ${paraYaz(toplam)}` + (fiyatli < n ? ` (${n - fiyatli} fiyatsız)` : '') : '');
  gonder.hidden = !window.MB_BRICKLAB;
  gonder.textContent = `BrickLab’e gönder (${n})`;
}

// ---------------------------------------------------------------- fiyatlar (liste değişince bir kez, gecikmeli)
let fiyatlar = {}, fiyatImza = '', fiyatProje = null, fiyatSayac = 0, fiyatSira = 0;
function fiyatSor(zorla = false) {
  if (fiyatProje !== projectId) { fiyatProje = projectId; fiyatlar = {}; }
  const imza = JSON.stringify([projectId, parts.map(p => [p.satir, p.id, p.color])]);
  if (!zorla && imza === fiyatImza) return;
  fiyatImza = imza;
  clearTimeout(fiyatSayac);
  const sira = ++fiyatSira;
  fiyatSayac = setTimeout(async () => {
    const satirlar = parts.map(p => p.satir).filter(Boolean);
    let gelen = {};
    if (satirlar.length) { try { gelen = await window.MB_BRICKLAB?.fiyatlar(satirlar) || {}; } catch { gelen = {}; } }
    if (sira !== fiyatSira) return;
    fiyatlar = gelen;
    fiyatCiz();
  }, 800);
}
function fiyatCiz() {
  const liste = document.querySelector('#parts .parts-table');
  if (liste) {
    liste.classList.toggle('fiyatli', Object.keys(fiyatlar).length > 0);
    for (const row of liste.querySelectorAll('.satir')) for (const alan of row.querySelectorAll('.fiyat')) fiyatYaz(alan, parts[Number(row.dataset.partIndex)]);
  }
  altCiz();
}
function fiyatYaz(alan, p) {
  const birim = Number(fiyatlar[p?.satir]);
  alan.textContent = birim >= 0 ? paraYaz(birim) : '—';
}
document.addEventListener('bricklab-degisti', () => fiyatSor(true));

// ---------------------------------------------------------------- katalog resmi
let renkSozu = null;
function renkHaritasi() {
  return renkSozu ||= fetch('/api/colors').then(r => r.ok ? r.json() : Promise.reject(Error('renk'))).then(({colors}) => {
    // no/ad: BrickLink no (katalog resmi). kimlik/blKimlik: Rebrickable renk no (parça sayfası).
    const no = new Map(), ad = new Map(), kimlik = new Map(), blKimlik = new Map(), bilgi = new Map();
    for (const r of colors) {
      kimlik.set(colorKey(r.name), r.id);
      bilgi.set(r.id, r);
      if (r.bl != null) { no.set(r.id, r.bl); ad.set(colorKey(r.name), r.bl); blKimlik.set(r.bl, r.id); }
    }
    return {no, ad, kimlik, blKimlik, bilgi};
  }).catch(() => { renkSozu = null; return null; });
}
function resimKur(p, renkler) {
  const img = el('img'); img.width = 44; img.height = 40; img.loading = 'lazy'; img.decoding = 'async';
  img.alt = p.name || String(p.id);
  const yedek = () => partImageSource({...p, catalog: null});
  const yukle = src => {
    img.onerror = () => { img.onerror = null; const sonraki = yedek(); if (img.getAttribute('src') !== sonraki) img.src = sonraki; };
    img.src = src;
  };
  if (p.catalog) yukle(partImageSource(p));
  else renkler.then(h => {
    const bl = p.bl_color || h?.no.get(p.color_id) || (p.color ? h?.ad.get(colorKey(p.color)) : null);
    yukle(bl ? `/api/katalog-resim/P/${Number(bl)}/${encodeURIComponent(p.id)}` : yedek());
  });
  return img;
}

// ---------------------------------------------------------------- taranıp hiç parça kutusu bulunamayan kitapçıklar (multi-scan.js yazar)
const KUTUSUZ = 'missingbrick.kutusuz', KUTUSUZ_YAZI = 'Bu kitapçıkta parça kutuları okunamadı. Parçaları elle işaretleyebilirsin.';
const kutusuzYazi = () => okunurluk(libraryProjects.find(p => p.id === projectId)?.year)?.[1] <= 2
  ? 'Bu eski kitapçıkta parça kutusu yok. Parçalar setin listesinden gösteriliyor.' : KUTUSUZ_YAZI;
function kutusuzlar() { try { return JSON.parse(localStorage.getItem(KUTUSUZ)) || []; } catch { return []; } }
window.kutusuzMu = id => kutusuzlar().includes(String(id));
window.kutusuzYaz = (id, yok) => { try { localStorage.setItem(KUTUSUZ, JSON.stringify([...(yok ? [String(id)] : []), ...kutusuzlar().filter(x => x !== String(id))].slice(0, 100))); } catch {} };

// ---------------------------------------------------------------- setin tek sayımı ve süzme
// Setin öbür kitapçıkları: [{id, pages, parts}] (openProject yükler). Sayılar hepsinden birlikte çıkar; liste açık kitapçığındır.
window.kardesler = [];
let durumSecim = 'all', sayfaSecim = null, ozet = null;   // sayfaSecim: null (Hepsi) | 'yok' (sayfası bulunmayanlar)
const sayi = n => Number(n || 0).toLocaleString('tr-TR');
const parcaAnahtari = p => String(p.id).toLowerCase() + '|' + colorKey(p.color);
function setinKitaplari() {
  const acik = libraryProjects.find(p => p.id === projectId), sira = acik ? kitapYerleri(acik).filter(y => y.proje) : [{sira: 1, proje: {id: projectId}}];
  return sira.map(({proje: k, sira: no}) => ({id: k.id, no, proje: k, parts: k.id === projectId ? parts : kardesler.find(x => x.id === k.id)?.parts || []}));
}
const ozetle = () => ozet = MissingBrickModel.setOzeti(coverageInventory?.items || [], setinKitaplari(), parcaAnahtari);
/** Öbür kitapçıktayken "sayfası bulunmayan" diye işaretlenmiş parça burada bulununca işareti gelir. */
window.kardesDurumu = p => kardesler.flatMap(k => k.parts).find(x => !(Number(x.page) > 0) && x.status && x.status !== 'unknown' && parcaAnahtari(x) === parcaAnahtari(p))?.status || 'unknown';
// Satırın ekrandaki adedi: sayfası bulunmayandan öbür kitapçıkta bulunan düşülür
const gorunenAdet = window.gorunenAdet = p => Number(p.page) > 0 ? Number(p.qty) || 0 : ozet?.ana === projectId ? ozet.gorunen.get(p) ?? 0 : 0;
function visiblePartRows() {
  return MissingBrickModel.filterParts(parts, document.querySelector('#partSearch').value, durumSecim)
    .map(v => ({...v, adet: gorunenAdet(v.part)}))
    .filter(v => v.adet > 0 && (sayfaSecim === null || !(Number(v.part.page) > 0)));
}
function sec(durum, sayfa) { durumSecim = durum; sayfaSecim = sayfa; selectedRows.clear(); renderPartsTable(); document.querySelector('.inventory-body').scrollTop = 0; }
function selectRange(index,extend){const visible=visiblePartRows().map(v=>v.index);if(!extend||!visible.includes(rowAnchor))rowAnchor=index;rowCursor=index;const a=visible.indexOf(rowAnchor),b=visible.indexOf(index);selectedRows=new Set(visible.slice(Math.min(a,b),Math.max(a,b)+1));paintSelection()}
function sekmeCiz() {
  const root = document.querySelector('#listeSekme'), yazi = document.querySelector('#setOzet');
  if (!root.childElementCount) for (const [deger, ad] of DURUM_SEKMELERI) {
    const b = el('button'); b.type = 'button'; b.dataset.durum = deger; b.append(el('span', '', ad), el('b'));
    b.onclick = () => sec(deger, null);
    root.append(b);
  }
  const n = {unknown: ozet.bakilmadi, missing: ozet.eksik};
  for (const b of root.children) { b.setAttribute('aria-pressed', String(b.dataset.durum === durumSecim && sayfaSecim === null)); b.lastElementChild.textContent = b.dataset.durum === 'all' ? '' : sayi(n[b.dataset.durum]); }
  const [varCubuk, eksikCubuk] = document.querySelectorAll('.ilerleme-cubuk i'), pay = x => (ozet.toplam ? 100 * Math.min(1, x / ozet.toplam) : 0).toFixed(1) + '%';
  varCubuk.style.width = pay(ozet.var); eksikCubuk.style.width = pay(ozet.eksik);
  document.querySelector('#setSayim').textContent = `${sayi(ozet.var)} / ${sayi(ozet.toplam)}`;
  document.querySelector('#partsPanel').classList.toggle('suzulu', durumSecim !== 'all');
  yazi.replaceChildren();
  if (!ozet.bulunan) return;
  const acik = libraryProjects.find(p => p.id === projectId), inmeyen = acik ? kitapYerleri(acik).filter(y => !y.proje).map(y => y.sira + '.') : [];
  if (inmeyen.length) { yazi.append(el('span', '', `${new Intl.ListFormat('tr').format(inmeyen)} kitapçık daha inmedi`)); return; }   // kalanlar orada olabilir
  if (ozet.yok) {
    const b = el('button', 'ozet-yok', `${sayi(ozet.yok)} parçanın sayfası bulunamadı`); b.type = 'button';
    b.onclick = () => sec('all', 'yok');
    b.setAttribute('aria-pressed', String(sayfaSecim === 'yok')); yazi.append(b);
  }
  if (ozet.kagit) yazi.append(el('span', '', 'Çıkartma kâğıdının sayfası olmaz.'));
}
window.sonrakiCiz = () => {
  const s = window.sonrakiYer(); if (!s) return;
  for (const b of document.querySelectorAll('.sonraki-kitap')) b.textContent = b.classList.contains('gecis') ? s.kisa : s.yazi;
};
/** Listenin sonu: öbür kitapçığa geçiş; "Eksik" süzülmüşse öbür kitapçıklardaki eksikler de yazılır. */
function listeSonu(liste, renkler) {
  // Yeri bulunmayanlar setin ilk listesinde durur; başka kitapçık açıkken de buradan onun sayfasına konabilir
  if (sayfaSecim === 'yok' && ozet.ana !== projectId) {
    const satirlar = (kardesler.find(k => k.id === ozet.ana)?.parts || []).map(part => ({part, adet: ozet.gorunen.get(part) || 0})).filter(v => v.adet > 0);
    for (const [figur, s] of figurGruplari(satirlar)) {
      const bas = sayfaBasligi(0, s, figur); bas.querySelector('.sayfa-hepsi')?.remove(); liste.append(bas);
      for (const {part, adet} of s) {
        const satir = el('div', 'satir oteki-yok'), bilgi = el('div', 'satir-bilgi'), yer = el('div', 'satir-yer'), resim = el('span', 'satir-resim');
        resim.append(resimKur(part, renkler)); bilgi.append(el('span', 'part-name', part.name || part.id), el('div', 'satir-kunye', `${part.id} · ${part.color || ''}`));
        for (const [yazi, n] of [[`Yeri burası · sayfa ${page + 1}`, adet], ...(adet > 1 ? [['1 tanesi burada', 1]] : [])]) {
          const b = el('button', n === adet ? 'burasi' : '', yazi); b.type = 'button';
          b.onclick = () => { const {satir, sira, ...p} = part; parts.push({...p, qty: n, page: page + 1, konum: null, source: ELLE}); save(); }; yer.append(b);
        }
        satir.append(resim, bilgi, el('b', 'satir-ozet', `×${adet}`), yer); liste.append(satir);
      }
    }
    return;
  }
  if (sayfaSecim !== null) return;
  const kitaplar = setinKitaplari();
  if (durumSecim === 'missing') for (const k of kitaplar) if (k.id !== projectId) {
    const eksik = k.parts.filter(p => p.status === 'missing' && Number(p.page) > 0); if (!eksik.length) continue;
    liste.append(Object.assign(el('div', 'sayfa-ayrac'), {textContent: `${k.no}. kitapçıkta eksik`}));
    for (const p of MissingBrickModel.filterParts(eksik, '').map(v => v.part)) {
      const b = el('button', 'oteki-satir'); b.type = 'button'; b.append(resimKur(p, renkler), el('span', '', `${p.name || p.id}`), el('small', '', `Sayfa ${p.page}`), el('b', '', `×${p.qty}`));
      b.onclick = async () => { await setAc(k.proje); if (projectId === k.id) { sec('all', null); sayfayaGit(Number(p.page)); } };
      liste.append(b);
    }
  }
  const sonraki = window.sonrakiYer?.(); if (!sonraki || durumSecim === 'missing') return;
  const b = el('button', 'primary devam sonraki-kitap', sonraki.yazi); b.type = 'button'; b.onclick = sonraki.git; liste.append(b);
}

// Durumu yazar; aynı yerdeki aynı durumlu eş satırla birleştirir (4 parçanın 1'i eksikse iki satırdır).
function durumKoy(p, durum) {
  p.status = durum;
  const es = parts.find(o => o !== p && o.status === durum && String(o.id) === String(p.id) && o.color === p.color && Number(o.page) === Number(p.page) && o.konum === p.konum && Number(p.page) > 0);
  if (!es) return;
  es.qty = Number(es.qty) + Number(p.qty);
  parts.splice(parts.indexOf(p), 1);
}

// ---------------------------------------------------------------- yeri bulunmayan parça: tahmin (multi-scan.js yazar) ve elle yerleştirme
const ELLE = 'Elle yerleştirildi', OLASI = 'missingbrick.olasi';
const olasilar = () => { try { return JSON.parse(localStorage.getItem(OLASI)) || {}; } catch { return {}; } };
window.olasiYaz = (id, yeni, taranan) => { try { const {[id]: eski = {}, ...o} = olasilar(); localStorage.setItem(OLASI, JSON.stringify(Object.fromEntries([...Object.entries(o).slice(-30), [id, {...Object.fromEntries(Object.entries(eski).filter(([, s]) => !taranan.has(s))), ...yeni}]]))); } catch {} };
/** Parçanın adet kadarını açık sayfaya taşır; kalanı yeri bulunmayanda durur. */
function yerineKoy(p, adet) {
  let y = p;
  if (adet < Number(p.qty)) { p.qty = Number(p.qty) - adet; const {satir, sira, ...kalan} = p; y = {...kalan, qty: adet}; parts.push(y); }
  Object.assign(y, {page: page + 1, konum: null, source: ELLE}); durumKoy(y, y.status || 'unknown'); save();
}
function yerKur(p, gorunen) {
  const kutu = el('div', 'satir-yer'), dugme = (yazi, is, sinif = '') => { const b = el('button', sinif, yazi); b.type = 'button'; b.onclick = is; kutu.append(b); };
  if (Number(p.page) > 0) dugme('Yerini kaldır', () => {
    const es = parts.find(o => o !== p && !(Number(o.page) > 0) && o.status === p.status && parcaAnahtari(o) === parcaAnahtari(p));
    if (es) { es.qty = Number(es.qty) + Number(p.qty); parts.splice(parts.indexOf(p), 1); } else { p.page = null; p.source = ''; }
    save();
  });
  else {
    const olasi = Number(olasilar()[projectId]?.[parcaAnahtari(p)]);
    if (olasi > 0 && olasi <= pages) dugme(`Belki sayfa ${olasi}`, () => sayfayaGit(olasi), 'olasi');
    dugme(`Yeri burası · sayfa ${page + 1}`, () => yerineKoy(p, gorunen), 'burasi');
    if (gorunen > 1) dugme('1 tanesi burada', () => yerineKoy(p, 1));
  }
  return kutu;
}

/** Yeri bulunmayanlar figür figür ayrılır; figüre ait olmayan sona kalır. Satır bir figüre yazılır. */
function figurGruplari(satirlar) {
  const kalan = new Set(satirlar), gruplar = [];
  for (const f of window.figurler?.id === projectId ? window.figurler.liste : []) {
    const uye = new Set(f.parcalar.map(parcaAnahtari)), s = [...kalan].filter(v => uye.has(parcaAnahtari(v.part)));
    if (s.length) { gruplar.push([f, s]); s.forEach(v => kalan.delete(v)); }
  }
  return [...gruplar, ...(kalan.size ? [[null, [...kalan]]] : [])];
}
function sayfaBasligi(no, satirlar, figur) {
  const bas = el('div', 'sayfa-ayrac'); bas.dataset.sayfa = no || '';
  if (figur) { const img = el('img', 'figur-resim'); img.alt = ''; img.loading = 'lazy'; img.src = `/api/katalog-resim/M/0/${encodeURIComponent(figur.no)}`; img.onerror = () => img.remove(); bas.append(img); }
  const ad = el(no ? 'button' : 'span', 'sayfa-ad', no ? `Sayfa ${no}` : figur ? `Figür · ${figur.ad}` : 'Sayfası bulunmayan'); if (no) { ad.type = 'button'; ad.onclick = () => sayfayaGit(no); }
  bas.append(ad, el('span', 'sayfa-sayi', `${sayi(satirlar.reduce((t, v) => t + v.adet, 0))} parça`));
  const kat = no && window.tekrarlar?.id === projectId ? window.tekrarlar.liste.filter(t => no >= t.bas && no <= t.son).reduce((c, t) => c * t.kac, 1) : 1;
  if (kat > 1) { const not = el('span', 'sayfa-kat', `${kat} kez yapılıyor`); not.title = 'Bu bölüm kitapçıkta tekrar ediliyor; adetler hepsinin toplamıdır'; bas.append(not); }
  if (satirlar.some(v => v.part.status !== 'found')) {
    const hepsi = el('button', 'sayfa-hepsi', '✓ Hepsi var'); hepsi.title = 'Bu bölümdeki bütün parçaları Var işaretle'; hepsi.type = 'button';
    hepsi.onclick = () => { for (const {part} of satirlar) durumKoy(part, 'found'); save(); };
    bas.append(hepsi);
  } else bas.append(el('span', 'sayfa-tamam', 'Tamam'));
  return bas;
}
let elleGidildi = false;
function sayfayaGit(no, oto) { if (isBusy) return; if (!oto) window.bekleyeniBirak(); page = no - 1; elleGidildi = true; showPage(); elleGidildi = false; }
window.listeSayfasi = () => { const ilk = Math.min(...parts.map(p => Number(p.page)).filter(n => n > 0)); if (Number.isFinite(ilk) && !parts.some(p => Number(p.page) === page + 1)) sayfayaGit(ilk, true); };
// Son kitapçığın son sayfası: bütün setten "Eksik" denenler ve bakılmayan kaldıysa sayısı
function sonOzet(root) {
  root.querySelector('.son-ozet')?.remove();
  if (!(pages > 0 && page === pages - 1 && parts.length > 0) || window.sonrakiYer?.()) return;
  const kutu = el('div', 'son-ozet');
  kutu.dataset.durum = ozet.eksik ? 'eksik' : ozet.bakilmadi ? 'suruyor' : 'tamam';
  kutu.append(el('strong', '', ozet.eksik ? `Bu sette ${sayi(ozet.eksik)} parça eksik` : ozet.bakilmadi ? 'Eksik dediğin parça yok' : 'Set tamam, eksik yok'));
  const git = (yazi, durum) => { const b = el('button', '', yazi); b.type = 'button'; b.onclick = () => sec(durum, null); kutu.append(b); };
  if (ozet.eksik) git('Eksikleri göster', 'missing');
  if (ozet.bakilmadi) git(`${sayi(ozet.bakilmadi)} parçaya bakılmadı · Göster`, 'unknown');
  root.prepend(kutu);
}
// Açık sayfanın satırlarını öne çıkarır; kaydir: liste oraya gelir.
function sayfaIsaretle(kaydir) {
  const root = document.querySelector('#parts'); let ilk = null;
  for (const n of root.querySelectorAll('.satir, .sayfa-ayrac')) {
    const burasi = n.querySelector('.burasi'); if (burasi) burasi.textContent = `Yeri burası · sayfa ${page + 1}`;
    const simdi = sayfaSecim === null && n.dataset.sayfa === String(page + 1); n.classList.toggle('simdi', simdi);
    if (simdi) ilk ||= n;
  }
  sonOzet(root);
  ilk ||= root.querySelector('.son-ozet');   // son sayfada listenin başındaki özet görünür
  if (kaydir && !elleGidildi && sayfaSecim === null) ilk?.scrollIntoView({block: 'start'});
}
window.sayfaIsaretle = sayfaIsaretle;

const cizgi = yol => { const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), y = document.createElementNS(ns, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); y.setAttribute('d', yol); s.append(y); return s; };
function satirKur(p, i, renkler, gorunen) {
  const row = el('div', 'satir'), number = Number(p.page); row.setAttribute('role', 'listitem');
  row.dataset.partIndex = String(i);
  row.dataset.status = p.status || 'unknown'; row.dataset.sayfa = Number(p.page) > 0 ? p.page : '';

  const pickBox = el('label', 'satir-sec');
  const pick = el('input', 'part-pick'); pick.type = 'checkbox';
  pick.checked = selectedRows.has(i);
  if (pick.checked) row.classList.add('selected-row');
  pick.setAttribute('aria-label', `${p.id} · ${i + 1}. satırı seç`);
  pick.onchange = () => {
    if (pick.checked) selectedRows.add(i);
    else selectedRows.delete(i);
    rowAnchor = rowCursor = i;
    row.classList.toggle('selected-row', pick.checked);
    altCiz();
  };
  pickBox.append(pick, 'Seç');

  const picture = el('span', 'satir-resim');
  picture.append(resimKur(p, renkler));

  const renkNo = h => p.color_id ?? (p.color ? h?.kimlik.get(colorKey(p.color)) : null) ?? (p.bl_color ? h?.blKimlik.get(Number(p.bl_color)) : null);
  const parcaSayfasi = () => renkler.then(h => {
    const renk = renkNo(h);
    window.parcaAc?.(renk == null ? {id: p.id} : {id: p.id, renk});
  });
  const bilgi = el('div', 'satir-bilgi');
  const ad = el('button', 'satir-ad'); ad.type = 'button';
  ad.append(el('span', 'part-name', p.name || String(p.id)));
  ad.title = [p.name, p.source].filter(Boolean).join(' · ');
  ad.onclick = parcaSayfasi;
  const kunye = el('div', 'satir-kunye');
  const kod = el('button', 'satir-kod', String(p.id)); kod.type = 'button';
  kod.setAttribute('aria-label', `${p.id} parça sayfasını aç`);
  kod.onclick = parcaSayfasi;
  const catalogColors = coverageInventory?.colors?.[p.id] || [];
  const renkAdi = p.color || (catalogColors.length ? catalogColors.join(', ') : 'Bilinmiyor');
  const ornek = el('span', 'mb-swatch'); ornek.hidden = true;
  renkler.then(h => {
    const renk = h?.bilgi.get(renkNo(h));
    if (!renk) return;
    ornek.style.backgroundColor = '#' + renk.rgb;
    ornek.classList.toggle('trans', !!renk.trans);
    ornek.title = renk.name + (renk.trans ? ' (saydam)' : '');
    ornek.hidden = false;
  });
  const renkYazi = el('span', 'satir-renk', renkAdi); renkYazi.title = renkAdi;
  kunye.append(kod, el('span', 'ayrac', ' · '), ornek, renkYazi);
  if (validationReady && !verified(p)) { row.classList.add('eslesmedi'); kunye.append(el('span', 'validation-badge', 'eşleşmedi')); }
  bilgi.append(ad, kunye);

  const degerler = el('div', 'satir-alt');
  const adet = el('label', 'satir-adet');
  const quantity = el('input');
  quantity.type = 'number'; quantity.min = '1'; quantity.max = '99999'; quantity.step = '1'; quantity.value = gorunen; quantity.disabled = gorunen !== Number(p.qty);
  quantity.setAttribute('aria-label', `${p.id} adet`);
  quantity.onchange = () => { const value = Number(quantity.value); if (!Number.isInteger(value) || value < 1 || value > 99999) { quantity.value = p.qty; return; } p.qty = value; save(); };
  adet.append(el('span', '', '×'), quantity);
  const fiyat = el('span', 'fiyat'); fiyat.title = 'Birim fiyat';
  fiyatYaz(fiyat, p);
  degerler.append(pickBox, adet, fiyat);

  const ozet = el('button', 'satir-ozet'); ozet.type = 'button';
  const ozetFiyat = el('span', 'fiyat');
  fiyatYaz(ozetFiyat, p);
  ozet.append(el('b', '', `${gorunen}×`), ozetFiyat);
  ozet.title = 'Seç, adet ve sil';
  ozet.onclick = () => acKapat(row);
  row.dataset.anahtar = p.satir || String(i);
  if (row.dataset.anahtar === acikSatir) row.classList.add('acik');
  ozet.setAttribute('aria-expanded', String(row.dataset.anahtar === acikSatir));

  const remove = el('button', 'remove'); remove.type = 'button';
  remove.append(copSimgesi()); remove.title = 'Sil';
  remove.setAttribute('aria-label', `${p.id} satırını sil`); remove.onclick = () => window.removePart(i);

  // Var / Eksik: ikinci dokunuş işareti kaldırır
  const durum = el('div', 'satir-durum'); durum.setAttribute('role', 'group'); durum.setAttribute('aria-label', `${p.id} durumu`);
  for (const [deger, yazi] of [['found', 'Var'], ['missing', 'Eksik']]) {
    const dugme = el('button', 'durum-' + deger); dugme.type = 'button'; dugme.title = yazi; dugme.append(cizgi(deger === 'found' ? 'M5 12.5l4.5 4.5L19 7.5' : 'M7 7l10 10M17 7L7 17'), el('span', 'sr', yazi));
    dugme.setAttribute('aria-pressed', String(p.status === deger));
    dugme.onclick = () => { durumKoy(p, p.status === deger ? 'unknown' : deger); save(); };
    durum.append(dugme);
  }
  if (p.status === 'missing' && gorunen === Number(p.qty) && gorunen > 1) {
    const biri = el('button', 'durum-biri', '1 tanesi var'); biri.type = 'button';
    biri.onclick = () => { p.qty = Number(p.qty) - 1; const {satir, sira, ...kalan} = p; const yeni = {...kalan, qty: 1}; parts.push(yeni); durumKoy(yeni, 'found'); save(); };
    bilgi.append(biri);
  }

  degerler.append(remove);
  row.append(picture, bilgi, ozet, durum, degerler);
  if (Number(p.page) > 0 ? p.source === ELLE : pages > 0) row.append(yerKur(p, gorunen));
  return row;
}

function renderPartsTable() {
  undoInventoryReset.disabled = inventoryResetBackup?.id !== projectId || !inventoryResetBackup;
  if (selectionProject !== projectId) {
    selectedRows.clear(); rowAnchor = rowCursor = -1; selectionProject = projectId; acikSatir = null;
    durumSecim = 'all'; sayfaSecim = null; document.querySelector('.inventory-body').scrollTop = 0;
  }
  ozetle(); sekmeCiz();
  const root = document.querySelector('#parts');
  const visible = visiblePartRows();
  // Sekmeden düşen satır seçili kalmaz: toplu işlem görünmeyen satıra uygulanmasın.
  const gorunen = new Set(visible.map(v => v.index));
  selectedRows = new Set([...selectedRows].filter(i => gorunen.has(i)));
  fiyatSor();
  const renkler = renkHaritasi();
  const okunamadi = window.kutusuzMu(projectId) && !parts.some(p => Number(p.page) > 0);
  if (!visible.length) {
    const arama = document.querySelector('#partSearch').value.trim(), bos = el('div', 'emptylist'), liste = el('div', 'parts-table');
    const taranmamis = !parts.some(p => Number(p.page) > 0);
    bos.append(el('p', '', okunamadi && !arama && durumSecim === 'all' ? kutusuzYazi() : !parts.length ? 'Bu kitapçık daha taranmadı.' : arama ? 'Aramana uyan parça yok.' : sayfaSecim === 'yok' ? 'Hepsinin sayfası bulundu.' : taranmamis && durumSecim === 'all' ? 'Parçaların sayfası daha bulunmadı.' : BOS_SEKME[durumSecim] || 'Parça yok.'));
    const git = (yazi, is) => { const b = el('button', 'primary', yazi); b.type = 'button'; b.onclick = is; bos.append(b); };
    if (taranmamis && !okunamadi && !kitapcikYok && !arama) git('Kitapçığı tara', () => document.querySelector('#allPagesScan').click());
    listeSonu(liste, renkler);
    root.replaceChildren(bos, ...((parts.length || okunamadi) && liste.childElementCount ? [liste] : []));
    if (parts.length) sayfaIsaretle();
    altCiz();
    return;
  }
  const liste = el('div', 'parts-table');
  liste.tabIndex = 0;
  liste.classList.toggle('fiyatli', Object.keys(fiyatlar).length > 0);
  liste.setAttribute('role', 'list');
  liste.setAttribute('aria-label', 'Parça listesi; Shift ve ok tuşları ile aralık seçin');
  liste.onkeydown = e => {
    if (e.target.matches('input,select,button')) return;
    const indices = visible.map(v => v.index);
    if (['ArrowDown','ArrowUp'].includes(e.key)) { e.preventDefault(); const next = MissingBrickModel.rowPosition(indices, rowCursor, e.key); selectRange(indices[next], e.shiftKey); liste.querySelectorAll('.satir')[next]?.scrollIntoView({block: 'nearest'}); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'a') { e.preventDefault(); rowAnchor = indices[0]; selectRange(indices.at(-1), true); }
  };
  liste.onclick = e => {
    const row = e.target.closest('.satir');
    if (!row || e.target.closest('button,input,select,label,.satir-alt')) return;
    const no = Number(row.dataset.sayfa);
    if (no > 0) sayfayaGit(no);
    if (e.shiftKey || e.ctrlKey || e.metaKey) { selectRange(Number(row.dataset.partIndex), e.shiftKey); liste.focus({preventScroll: true}); } else if (!no) acKapat(row);
  };
  for (let i = 0; i < visible.length;) {
    const no = Number(visible[i].part.page) || 0; let j = i; while (j < visible.length && (Number(visible[j].part.page) || 0) === no) j++;
    for (const [figur, satirlar] of no ? [[null, visible.slice(i, j)]] : figurGruplari(visible.slice(i, j))) liste.append(sayfaBasligi(no, satirlar, figur), ...satirlar.map(({part, index, adet}) => satirKur(part, index, renkler, adet)));
    i = j;
  }
  listeSonu(liste, renkler);
  root.replaceChildren(...(okunamadi ? [el('p', 'okunamadi', kutusuzYazi())] : []), liste); sayfaIsaretle();
  altCiz();
}


window.addEventListener('load', () => {
  const status = $('#saveState');
  $('#resetInventory').onclick = async () => {
    if (isBusy || !projectId) return;
    if (parts.length && !window.confirm('Mevcut liste ve Var/Eksik işaretleri yeniden oluşturulacak. Devam edilsin mi?')) return;
    const backup = {id: projectId, parts: structuredClone(parts)};
    status.textContent = 'Liste yeniden taranıyor…';
    try {
      await window.scanAllProjectPages({replace:true});
      inventoryResetBackup = backup;
      undoInventoryReset.disabled = false;
      status.textContent = 'Liste yeniden tarandı. ⋯ › Diğer içinden sıfırlamayı geri alabilirsin.';
    } catch (error) {
      status.textContent = 'Liste yeniden taranamadı: ' + error.message;
    }
  };
  undoInventoryReset.onclick = async () => {
    if (isBusy || inventoryResetBackup?.id !== projectId) return;
    const current = parts;
    busy(true);
    try {
      parts = inventoryResetBackup.parts;
      selectedRows.clear();
      await save();
      inventoryResetBackup = null;
      undoInventoryReset.disabled = true;
      status.textContent = 'Sıfırlamadan önceki liste geri yüklendi.';
    } catch (error) {
      parts = current;
      renderParts();
      status.textContent = 'Liste geri yüklenemedi: ' + error.message;
    } finally {
      busy(false);
    }
  };
});
document.querySelector('#araAc').onclick = ev => {
  const acik = document.querySelector('#partsPanel').classList.toggle('arama-acik'), kutu = document.querySelector('#partSearch'); ev.currentTarget.setAttribute('aria-expanded', String(acik));
  if (acik) kutu.focus(); else if (kutu.value) document.querySelector('#clearPartFilters').click();
};
