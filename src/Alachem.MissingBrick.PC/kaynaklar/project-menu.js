const library = document.querySelector('#library');
const projectView = document.querySelector('#projectView');
const libraryGrid = document.querySelector('#libraryGrid');
const libraryStatus = document.querySelector('#libraryStatus');
const librarySearch = document.querySelector('#projectSearch');
const libraryAdd = libraryGrid.querySelector('[data-pick-pdf]');
let libraryProjects = [];

// Sayfa başına saniye: son taramada ölçülen; henüz ölçüm yoksa 0,8.
function pageSeconds() {
  try { return Number(localStorage.getItem('missingbrick.sayfaSn')) || .8; } catch { return .8; }
}
const minuteText = seconds => `~${Math.max(1, Math.round(seconds / 60))} dk`;

// Kategoriler (LEGO teması) hepsi görünür; yanında iki görünüm: kart ve satır listesi
const OTHER = 'Diğer', VIEW = 'missingbrick.gorunum2';
const categoryOf = project => project.category || OTHER;
let categoryFilter = null, listView = matchMedia('(max-width: 760px)').matches;   // telefonda satır, bilgisayarda kart
try { listView = (localStorage.getItem(VIEW) || (listView ? 'liste' : 'kart')) === 'liste'; } catch {}
const sizeBar = document.createElement('div');
sizeBar.className = 'kategori-satir';
const setBaslik = document.createElement('div'), setSayisi = document.createElement('h2'), bilgiDugme = document.createElement('button');
setBaslik.className = 'bolum-bas'; bilgiDugme.type = 'button'; bilgiDugme.id = 'yildizBilgi'; bilgiDugme.textContent = 'Hangi kitapçık okunur?';
setBaslik.append(setSayisi, bilgiDugme);
libraryGrid.before(sizeBar, setBaslik);
const suzAc = document.querySelector('#suzAc');
suzAc.onclick = () => suzAc.setAttribute('aria-expanded', String(library.classList.toggle('suz-acik')));
function renderCategoryBar() {
  const counts = new Map();
  for (const p of new Map(libraryProjects.map(p => [p.set_num && !p.ownerless ? p.set_num : p.id, p])).values()) counts.set(categoryOf(p), (counts.get(categoryOf(p)) || 0) + 1);
  const names = [...counts.keys()].sort((a, b) => (a === OTHER) - (b === OTHER) || a.localeCompare(b, 'tr'));
  if (!counts.has(categoryFilter)) categoryFilter = null;
  const chips = document.createElement('div'), views = document.createElement('div');
  chips.className = 'kategoriler'; chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Kategoriye göre süz');
  const add = (parent, text, pressed, act, cls) => {
    const b = document.createElement('button'); b.type = 'button'; b.append(...text); b.setAttribute('aria-pressed', String(pressed)); if (cls) { b.className = cls; b.setAttribute('aria-label', cls === 'g-kart' ? 'Kart görünümü' : 'Liste görünümü'); }
    b.onclick = () => { act(); window.renderLibrary(); }; parent.append(b);
  };
  const count = n => { const s = document.createElement('small'); s.textContent = n; return s; };
  add(chips, ['Hepsi', count([...counts.values()].reduce((a, n) => a + n, 0))], categoryFilter === null, () => { categoryFilter = null; });
  for (const name of names) add(chips, [name, count(counts.get(name))], categoryFilter === name, () => { categoryFilter = name; });
  const gruplar = new Set(libraryProjects.map(okuGrubu));
  if (!gruplar.has(okuSuzgec)) okuSuzgec = null;
  for (const [grup, ad] of [['iyi', 'Okunur'], ['zor', 'Zor okunur']])   // yeniden basınca kalkar
    if (gruplar.has(grup)) add(chips, [ad], okuSuzgec === grup, () => { okuSuzgec = okuSuzgec === grup ? null : grup; });
  views.className = 'gorunum-sec'; views.setAttribute('role', 'group'); views.setAttribute('aria-label', 'Listeleme görünümü');
  const view = value => () => { listView = value; try { localStorage.setItem(VIEW, value ? 'liste' : 'kart'); } catch {} };
  add(views, [], !listView, view(false), 'g-kart'); add(views, [], listView, view(true), 'g-liste');
  sizeBar.hidden = setBaslik.hidden = !libraryProjects.length; suzAc.classList.toggle('suzulu', categoryFilter !== null || !!okuSuzgec);
  sizeBar.replaceChildren(chips, views);
  libraryGrid.classList.toggle('satirlar', listView);
}

// Kartın alt satırı: tek bilgi (eksik, tamam ya da ne kadarı var) ve çubuk
function setDurumu(p) {
  const total = Number(p.inventory_total_parts) || 0, owned = Number(p.owned_parts) || 0, missing = Number(p.missing_parts) || 0;
  const n = value => value.toLocaleString('tr-TR'), state = document.createElement('small');
  state.className = 'set-durum';
  state.dataset.durum = p.ownerless ? 'sahipsiz' : missing ? 'eksik' : total && owned >= total ? 'tamam' : owned ? 'suruyor' : 'yok';
  const yuzde = total ? Math.min(100, Math.floor(100 * owned / total)) : 0, sol = document.createElement('span'); state.append(sol);
  sol.textContent = p.ownerless ? 'Sahipsiz' : total && owned >= total ? 'Tamam' : owned ? `%${yuzde}` : p.detected_parts || missing ? 'Başlanmadı' : 'Taranmadı';
  if (missing && !p.ownerless) { const eksik = document.createElement('span'); eksik.className = 'eksik'; eksik.textContent = `${n(missing)} eksik`; state.append(eksik); }
  const bar = document.createElement('span'), fill = document.createElement('i');
  bar.className = 'mb-bar'; fill.style.width = (total ? 100 * Math.min(1, owned / total) : 0).toFixed(1) + '%';
  bar.append(fill);
  return [bar, state];
}
// Kitapçığın okunurluğu setin yılına göre; sınırlar ölçüme göre yalnız burada değişir. [ilk yıl, yıldız, yıllar, ad, açıklama]
const OKUNURLUK = [
  [2011, 5, '2011 ve sonrası', 'İyi okunur', 'Parça kutuları net.'],
  [2003, 4, '2003–2010', 'Çoğu okunur', 'Sayfalar resim olarak taranır.'],
  [1996, 2, '1996–2002', 'Zor okunur', 'Çoğunda parça kutusu yok.'],
  [0, 1, '1995 ve öncesi', 'Kitapçık çoğunlukla yok', 'Elinde PDF varsa ekle.'],
];
const okunurluk = yil => yil ? OKUNURLUK.find(k => yil >= k[0]) : null;
function yildizlar([, adet, , ad]) {
  const kutu = document.createElement('span'), ns = 'http://www.w3.org/2000/svg';
  kutu.className = 'yildizlar'; kutu.title = ad; kutu.setAttribute('role', 'img'); kutu.setAttribute('aria-label', `${adet} yıldız: ${ad}`);
  for (let i = 0; i < adet; i++) {   // BrickLab'deki dört uçlu yıldız
    const svg = document.createElementNS(ns, 'svg'), yol = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    yol.setAttribute('d', 'M12 1c.35 7.3 3.7 10.65 11 11-7.3.35-10.65 3.7-11 11-.35-7.3-3.7-10.65-11-11 7.3-.35 10.65-3.7 11-11z');
    svg.append(yol); kutu.append(svg);
  }
  return kutu;
}
function yildizBilgi() {
  const dialog = document.querySelector('#workspaceDialog'), tablo = document.createElement('table'), not = document.createElement('p');
  document.querySelector('#workspaceTitle').textContent = 'Kitapçık yıldızları';
  tablo.className = 'okunurluk';
  for (const k of OKUNURLUK) {
    const satir = tablo.insertRow(), ad = document.createElement('b'), aciklama = document.createElement('small');
    satir.insertCell().textContent = k[2];
    ad.textContent = k[3]; aciklama.textContent = k[4];
    satir.insertCell().append(yildizlar(k), ad, aciklama);
  }
  not.textContent = 'Zor kitapçıkta da parça listesi setin kendi listesinden gelir; sayfa sayfa okuma eksik kalabilir.';
  document.querySelector('#workspaceContent').replaceChildren(tablo, not);
  if (!dialog.open) dialog.showModal();
}
document.querySelector('#yildizBilgi').onclick = yildizBilgi;
let okuSuzgec = null;   // 'iyi' (4-5 yıldız) | 'zor' (1-2 yıldız)
const okuGrubu = p => { const k = okunurluk(p.year); return k && (k[1] >= 4 ? 'iyi' : 'zor'); };

// "Kaldığın yer": en son açılan 5 set, sağa kayar
const LAST_SET = 'missingbrick.sonSet';
function sonSetler() { try { const v = localStorage.getItem(LAST_SET) || '[]'; return v[0] === '[' ? JSON.parse(v) : [v]; } catch { return []; } }
const resume = document.createElement('div');
resume.className = 'kaldigin-yer';
const resumeBas = document.createElement('div'); resumeBas.className = 'bolum-bas'; resumeBas.append(Object.assign(document.createElement('h2'), {textContent: 'Kaldığın yer'}));
sizeBar.before(resumeBas, resume);
function renderResume() {
  const kaydirma = resume.scrollLeft;
  resume.replaceChildren(...sonSetler().map(id => {
    const project = libraryProjects.find(p => String(p.id) === id && !p.ownerless);
    const card = project && libraryGrid.querySelector(`[data-project-id="${CSS.escape(String(setKitapciklari(project)[0].id))}"]`);
    if (!card) return null;
    const button = document.createElement('button'), image = document.createElement('img'), text = document.createElement('span');
    button.type = 'button'; button.onclick = () => setAc(project);
    image.alt = ''; image.src = card.querySelector('img')?.getAttribute('src') || ''; image.onerror = () => { image.hidden = true; };
    const satir = [['strong', project.name], ['small', `Sayfa ${(Number(project.page) || 0) + 1} / ${project.pages}`]].map(([tag, value]) => { const n = document.createElement(tag); n.textContent = value; return n; });
    text.append(...satir, ...setDurumu(project)); button.append(image, text); return button;
  }).filter(Boolean));
  resume.hidden = resumeBas.hidden = !resume.childElementCount || !!librarySearch.value; resume.scrollLeft = kaydirma;
}
resume.addEventListener('wheel', ev => { if (ev.deltaY && !ev.deltaX && resume.scrollWidth > resume.clientWidth) { ev.preventDefault(); resume.scrollLeft += ev.deltaY; } }, {passive: false});

window.komsuKitap = yon => {
  const p = libraryProjects.find(p => p.id === projectId); if (!p?.set_num) return null;
  const l = kitapYerleri(p).map(y => y.proje).filter(Boolean); return l[l.indexOf(p) + yon] || null;
};
// Bir setin birden çok kitapçığı olabilir: her biri ayrı kayıttır, kütüphanede tek kart, set sayfasında 1 · 2 · 3 düğmesidir (kitapcik.js).
function setKitapciklari(project) {
  return (project.set_num && !project.ownerless ? libraryProjects.filter(p => p.set_num === project.set_num && !p.ownerless) : [project])
    .sort((a, b) => kitapSirasi(a) - kitapSirasi(b) || String(a.created_at).localeCompare(String(b.created_at)));
}
// Setin bilinen bütün kitapçıkları (kitapcik.js doldurur): set numarası → [{sira, kodlar, suruyor, yuzde, hata, proje}]
const legoKitaplari = new Map();
const setNumarasi = set => String(set || '').replace(/-\d+$/, '');
/** Kitapçığın 1 · 2 · 3 sırası: LEGO dosya numarasından; bilinmiyorsa sona, eklenme sırasıyla. */
function kitapSirasi(p) { return legoKitaplari.get(setNumarasi(p.set_num))?.find(k => k.kodlar.includes(p.lego_kod))?.sira || 99; }
/** Set sayfasının 1 · 2 · 3 yerleri: hesapta olan (proje) ya da daha inmemiş (lego). */
function kitapYerleri(project) {
  const lego = legoKitaplari.get(setNumarasi(project.set_num)) || [], var_ = setKitapciklari(project), bos = var_.filter(p => kitapSirasi(p) === 99);
  const yerler = lego.map(k => ({ sira: k.sira, lego: k, proje: var_.find(p => kitapSirasi(p) === k.sira) || null }));
  if (yerler.filter(y => !y.proje).length === bos.length) for (const y of yerler) if (!y.proje) y.proje = bos.shift();   // elle eklenen dosyanın yeri ancak bu kadar kesinse bilinir; yoksa inmemiş kitapçık inmiş görünürdü
  for (const p of bos) yerler.push({ sira: yerler.length + 1, lego: null, proje: p });
  return yerler;
}
/** Açık kitapçıktan sonraki yer; hesapta yoksa git() indirir. */
window.sonrakiYer = () => {
  const p = libraryProjects.find(p => p.id === projectId); if (!p?.set_num) return null;
  const l = kitapYerleri(p), y = l[l.findIndex(y => y.proje?.id === p.id) + 1]; if (!y) return null;
  const iniyor = !y.proje && y.lego?.suruyor && `${y.sira}. kitapçık iniyor %${y.lego.yuzde || 0}`;
  return { ...y, yazi: iniyor || (y.proje ? `${y.sira}. kitapçığa devam et` : `${y.sira}. kitapçığı indir`), kisa: iniyor || (y.proje ? `${y.sira}. kitapçık ›` : `${y.sira}. kitapçığı indir ↓`),
    git: () => y.proje ? setAc(y.proje, 'ilk') : MB_KITAPCIK.indir(p.set_num, y.sira) };
};
// Set tek ekrandır: solda kitapçık, sağda parçalar. sayfa: 'ilk' | 'son' (öbür kitapçıktan geçerken) ya da sayfa sırası (dil değişince, kabuk.js)
async function setAc(project, sayfa) {
  if (isBusy) return;
  if (project.ownerless) { assignProject(project); return; }
  busy(true);
  let opened = false;
  try {
    await openProject(project.id);
    if (sayfa != null) { page = sayfa === 'son' ? pages - 1 : Math.min(Number(sayfa) || 0, pages - 1); showPage(); }
    library.hidden = true;
    projectView.hidden = false;
    document.querySelector('.inventory-body').scrollTop = 0; sayfaIsaretle(true);   // önceki setin kaydığı yer kalmasın; liste kaldığın sayfadan açılır
    if (sayfa == null) window.listeSayfasi();
    window.taraCiz?.(null);
    opened = true;
    if (!history.state?.set) history.pushState({ set: true }, '');   // telefonun geri tuşu Setlerim'e döndürür (kabuk.js)
    const kendi = new Set(setKitapciklari(project).map(p => String(p.id)));
    try { localStorage.setItem(LAST_SET, JSON.stringify([String(project.id), ...sonSetler().filter(id => !kendi.has(id))].slice(0, 5))); } catch {}
  } catch (error) {
    if (library.hidden) document.querySelector('#saveState').textContent = error.message; else libraryStatus.textContent = error.message;
  } finally {
    busy(false);
    if (opened) document.querySelector('#libraryBack').focus({preventScroll:true});
  }
  // Hiç taranmamış kitapçık (yeni eklenen) açılınca tarama kendiliğinden başlar.
  if (opened && (!parts.length || window.yarimMi(project.id)) && !kitapcikYok && !window.kutusuzMu(project.id)) {
    try { await window.scanAllProjectPages(); await refreshProjects().catch(() => {}); }
    catch (error) { setScanProgress('Tarama tamamlanamadı: ' + error.message); }
  }
}
function renderLibrary() {
  renderCategoryBar();
  const visible = MissingBrickModel.filterProjects(libraryProjects, librarySearch.value)
    .filter(project => categoryFilter === null || categoryOf(project) === categoryFilter)
    .filter(project => okuSuzgec === null || okuGrubu(project) === okuSuzgec);
  libraryGrid.replaceChildren(libraryAdd);
  libraryGrid.classList.toggle('is-empty', !libraryProjects.length);
  libraryAdd.disabled = isBusy;
  const cizilen = new Set(); setSayisi.textContent = `${librarySearch.value || categoryFilter !== null || okuSuzgec ? 'Bulunan setler' : 'Bütün setler'} · ${new Set(visible.map(p => p.set_num && !p.ownerless ? p.set_num : p.id)).size.toLocaleString('tr-TR')}`;
  if (!visible.length && (categoryFilter !== null || okuSuzgec) && !librarySearch.value) libraryGrid.append(Object.assign(document.createElement('p'), {textContent: 'Bu süzgece uyan set yok. Yukarıdan “Hepsi”ye bas ya da süzgeci kaldır.'}));
  for (const found of visible) {
    const kitaplar = setKitapciklari(found), project = kitaplar[0];
    if (cizilen.has(project.id)) continue;
    cizilen.add(project.id);
    const topla = alan => kitaplar.reduce((t, p) => t + (Number(p[alan]) || 0), 0);
    const ozet = { ...project, owned_parts: topla('owned_parts'), missing_parts: topla('missing_parts'), detected_parts: topla('detected_parts') };
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'library-card';
    button.dataset.projectId = project.id;
    button.disabled = isBusy;
    const cover = document.createElement('span');
    cover.className = 'library-cover';
    const image = document.createElement('img');
    image.alt = '';
    image.loading = cizilen.size > 12 ? 'lazy' : 'eager';
    // Setin kendi resmi; katalogda yoksa kitapçığın kapağı
    const cover2 = '/api/projects/' + project.id + '/cover';
    image.src = project.set_num ? '/api/katalog-resim/S/0/' + encodeURIComponent(project.set_num) : cover2;
    image.onerror = () => { if (image.getAttribute('src') !== cover2) image.src = cover2; else image.replaceWith('PDF'); };
    cover.append(image);
    const title = document.createElement('strong');
    title.textContent = project.name;
    title.title = project.name;
    const info = document.createElement('small');
    info.textContent = [project.set_num?.replace(/-1$/, '') || 'Set kodu yok', categoryOf(project), project.year, kitaplar.length > 1 && kitaplar.length + ' kitapçık', project.pdf_gone && 'kitapçık yok'].filter(Boolean).join(' · ');
    button.append(cover, title, info, ...setDurumu(ozet));
    button.onclick = () => setAc(project);
    libraryGrid.append(button);
  }
  setOzetiYaz();
  renderResume();
}
// Aramanın yanında bütün setlerin sayıları (geniş ekranda; süzgeçten etkilenmez)
function setOzetiYaz() {
  let kutu = document.querySelector('#kitaplikOzet');
  if (!kutu) { kutu = document.createElement('dl'); kutu.id = 'kitaplikOzet'; document.querySelector('.library-header').append(kutu); }
  const setler = new Map();
  for (const p of libraryProjects) {
    if (p.ownerless) continue;
    const s = setler.get(p.set_num || p.id) || { toplam: 0, var: 0, eksik: 0 }; setler.set(p.set_num || p.id, s);
    s.toplam = Math.max(s.toplam, Number(p.inventory_total_parts) || 0); s.var += Number(p.owned_parts) || 0; s.eksik += Number(p.missing_parts) || 0;
  }
  const l = [...setler.values()], tamam = l.filter(s => s.toplam && s.var >= s.toplam).length, suren = l.filter(s => s.var || s.eksik).length - tamam;
  kutu.hidden = !l.length;
  kutu.replaceChildren(...[['Set', l.length], ['Tamam', tamam], ['Süren', suren], ['Eksik parça', l.reduce((t, s) => t + s.eksik, 0)]].map(([ad, sayi]) => {
    const div = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = ad; dd.textContent = sayi.toLocaleString('tr-TR'); if (ad === 'Eksik parça' && sayi) dd.className = 'eksik';
    div.append(dt, dd); return div;
  }));
}
async function refreshProjects() {
  const result = await api('/api/projects');
  libraryProjects = result.projects;
  renderLibrary();
}
function setScanProgress(message) {
  document.querySelector('#hint').textContent = document.querySelector('#taraDurum').textContent = message;
  if (!library.hidden) libraryStatus.textContent = message;
}
librarySearch.addEventListener('input', () => {
  renderLibrary();
  if (!isBusy) libraryStatus.textContent = librarySearch.value && libraryGrid.children.length === 1
    ? 'Bu set sende yok.' : '';
  if (libraryStatus.textContent === 'Bu set sende yok.') { const b = document.createElement('button'), q = librarySearch.value.trim(); b.type = 'button'; b.className = 'primary'; b.textContent = `“${q}” katalogda ara`; b.onclick = () => window.setEkleAc(q); libraryStatus.append(' ', b); }
});
document.querySelector('#libraryBack').onclick = async () => {
  if (isBusy) return;
  busy(true);
  try {
    const saved = await MB_KAYIT.bitir();
    MB_KAYIT.kapat(); projectId = null;
    projectView.hidden = true;
    library.hidden = false;
    if (history.state?.set) history.back();
    libraryStatus.textContent = saved ? '' : 'Son değişiklikler sunucuya gönderilemedi; bu tarayıcıda duruyor. Projeyi yeniden açınca kaydedilir.';
    await refreshProjects();
  } catch (error) {
    if (library.hidden) {
      document.querySelector('#saveState').textContent =
        'Değişiklikler kaydedilemedi. Setlerime dönmek için kaydı yeniden dene: ' + error.message;
    } else {
      libraryStatus.textContent = error.message;
    }
  } finally {
    busy(false);
    if (!library.hidden && matchMedia('(hover: hover)').matches) librarySearch.focus({preventScroll:true});   // telefonda klavye kendiliğinden açılmasın
  }
};

document.querySelector('#deleteProject').onclick = async event => {
  if (isBusy || !projectId) return;
  const proje = libraryProjects.find(p => p.id === projectId), yerler = proje?.set_num ? kitapYerleri(proje) : [], yer = yerler.find(y => y.proje === proje), oteki = proje ? setKitapciklari(proje).length - 1 : 0;
  if (!confirm(`"${projectName}" ${oteki > 0 ? `setinin yalnız ${yer ? yer.sira + '.' : 'açık olan'} kitapçığı` : 'kitapçığı'} silinsin mi?\n\nBu kitapçığın parça listesi, Var ve Eksik işaretleri silinir; PDF'i başka yerde kullanılmıyorsa o da silinir.${oteki > 0 ? ` Setin öbür ${oteki} kitapçığı ve işaretleri kalır.` : ''} Geri alınamaz.`)) return;
  const button = event.currentTarget, id = projectId;
  button.disabled = true;
  try {
    await api('/api/projects/' + id + '/sil', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'});
    MB_KAYIT.sil(); projectId = null; parts = [];
    projectView.hidden = true; library.hidden = false;
    libraryStatus.textContent = 'Proje silindi.';
    await refreshProjects().catch(() => {});
  } catch (error) { document.querySelector('#saveState').textContent = 'Silinemedi: ' + error.message; }
  finally { button.disabled = false; }
};

/** Yönetici: sahibi kayıtlı olmayan eski projeyi bir hesaba verir. */
async function assignProject(project) {
  const dialog = document.querySelector('#workspaceDialog'), content = document.querySelector('#workspaceContent');
  document.querySelector('#workspaceTitle').textContent = 'Sahipsiz proje';
  const text = value => { const p = document.createElement('p'); p.textContent = value; return p; };
  content.replaceChildren(text(`"${project.name}" hesaplardan önce eklenmiş; sahibi kayıtlı değil. Yalnız yöneticiler görür. Bir hesaba verince o hesabın kütüphanesine geçer ve yalnız o kişi görür.`));
  if (!dialog.open) dialog.showModal();
  const status = text(''), select = document.createElement('select'), give = document.createElement('button');
  select.setAttribute('aria-label', 'Projenin verileceği hesap');
  give.type = 'button'; give.className = 'primary'; give.textContent = 'Bu hesaba ver'; give.disabled = true;
  const actions = document.createElement('div'); actions.className = 'setup-actions'; actions.append(select, give);
  content.append(actions, status);
  try {
    for (const account of (await api('/api/hesap/hesaplar')).filter(a => a.durum === 'etkin')) {
      const option = document.createElement('option'); option.value = account.id; option.textContent = `${account.ad} (${account.kullanici_adi})`;
      option.selected = account.id === window.mbHesap?.id; select.append(option);
    }
    give.disabled = !select.options.length;
  } catch (error) { status.textContent = error.message; }
  give.onclick = async () => {
    give.disabled = true;
    try {
      await api('/api/projects/' + project.id + '/sahip', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({hesap: Number(select.value)})});
      dialog.close(); await refreshProjects();
    } catch (error) { status.textContent = error.message; give.disabled = false; }
  };
}

/** Eksikler sayfası: bütün setlerde "Eksik" denenler. Satıra basınca set o sayfada açılır. */
window.eksiklerCiz = async () => {
  const kok = document.querySelector('#eksikler'), el = (tag, cls, yazi) => { const n = document.createElement(tag); if (cls) n.className = cls; if (yazi != null) n.textContent = yazi; return n; };
  const bos = yazi => kok.replaceChildren(el('p', 'emptylist', yazi));
  if (!kok.childElementCount) bos('Yükleniyor…');
  try {
    await MB_KAYIT.bitir(); const setler = await api('/api/eksikler'); if (!setler.length) return bos('Eksik dediğin parça yok. Bir seti açıp olmayan parçaya ✕ bas, burada toplanır.');
    const renkler = renkHaritasi();
    const satirlar = setler.flatMap(s => s.parcalar.map(p => ({ s, p }))), toplam = satirlar.reduce((t, x) => t + x.p.qty, 0).toLocaleString('tr-TR'), no = s => s.set_num?.replace(/-1$/, '') || '';
    const ust = el('div', 'eksik-ust'), liste = el('div'), kutu = el('div', 'eksik-liste'), indir = el('button', '', 'İndir'), kopya = el('button', '', 'Kopyala'); indir.type = kopya.type = 'button'; indir.title = 'Eksik parçaları CSV dosyası olarak indir';
    indir.onclick = () => csvIndir('eksikler.csv', [['Set', 'Set adı', 'Parça', 'Ad', 'Renk', 'Adet', 'Sayfa'], ...satirlar.map(({ s, p }) => [no(s), s.ad, p.id, p.name, p.color, p.qty, p.page > 0 ? p.page : ''])], '\ufeff');
    kopya.onclick = async () => {
      const metin = setler.map(s => [[s.ad, no(s)].filter(Boolean).join(' · '), ...s.parcalar.map(p => [`${p.qty} ×`, p.id, p.color, p.name].filter(Boolean).join(' '))].join('\n')).join('\n\n');
      try { await navigator.clipboard.writeText(metin); kopya.textContent = 'Kopyalandı ✓'; } catch { kopya.textContent = 'Kopyalanamadı'; }
      setTimeout(() => { kopya.textContent = 'Kopyala'; }, 2500);
    };
    ust.append(el('p', '', `${toplam} eksik · ${setler.length.toLocaleString('tr-TR')} set`), indir, kopya); kutu.append(liste); kok.replaceChildren(ust, kutu);
    liste.replaceChildren(...setler.map(s => {
      const kart = el('section', 'eksik-set'), bas = el('div', 'bolum-bas'), grup = el('div', 'eksik-grup parts-table'); const sayac = el('span', 'muted', `${s.parcalar.reduce((t, p) => t + p.qty, 0).toLocaleString('tr-TR')} eksik`); sayac.setAttribute('role', 'status'); const ad = el('h2', '', s.ad); if (no(s)) { const r = el('img', 'eksik-set-resim'); r.alt = ''; r.loading = 'lazy'; r.src = '/api/katalog-resim/S/0/' + encodeURIComponent(s.set_num); r.onerror = () => r.remove(); bas.append(r); ad.append(el('small', '', no(s))); }
      bas.append(ad, sayac);
      for (const p of s.parcalar) {
        const satir = el('button', 'eksik-satir'), resim = el('span', 'satir-resim'), bilgi = el('span', 'satir-bilgi'); satir.type = 'button'; resim.append(resimKur(p, renkler));
        bilgi.append(el('b', 'part-name', p.name || p.id), el('small', '', [p.color, p.id, p.page > 0 && `sayfa ${p.page}`].filter(Boolean).join(' · ')));
        satir.append(resim, bilgi, el('b', 'eksik-adet', `${p.qty}×`));
        satir.onclick = async () => { const proje = libraryProjects.find(x => x.id === (p.proje || s.proje)); if (!proje) return; if (isBusy) return sayac.textContent = 'Tarama sürüyor, bitince aç'; window.sayfaAc('kutuphane'); if (projectId !== proje.id || projectView.hidden) await setAc(proje); if (projectId === proje.id && !projectView.hidden && p.page > 0) { sayfayaGit(p.page); sayfaIsaretle(true); } };
        grup.append(satir);
      }
      kart.append(bas, grup); return kart;
    }));
  } catch (error) { bos('Eksikler açılamadı: ' + error.message); }
};
