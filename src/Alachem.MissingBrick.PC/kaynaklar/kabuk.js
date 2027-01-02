/* MissingBrick kabuğu: sayfalar ve alttaki menü, üst şerit, katalog ölçüleri, gizlilik sekmeleri.
   Kütüphane ve proje görünümünün kendi durumu (project-menu.js) korunur; kabuk yalnız sayfa kaplarını gösterir/gizler. */
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const sayi = n => Number(n || 0).toLocaleString('tr-TR');
  const sayfalar = [...document.querySelectorAll('[data-sayfa]')];
  const ogeler = [...document.querySelectorAll('#altMenu [data-menu]')];
  const proje = $('#projectView');
  const ADLAR = { kutuphane: 'Setlerim', eksikler: 'Eksikler', ayarlar: 'Ayarlar', katalog: 'Katalog', gizlilik: 'Gizlilik', parca: 'Parça' };
  let yasalGoster = null, yasalSekme = 'kvkk', sayfa = 'kutuphane';
  $('#yasalSekmeler').addEventListener('ay-sekme', ev => { yasalSekme = ev.detail; });

  // Menüde seçili öğe ve üstteki sayfa adı
  function isaretle() {
    const secili = sayfa === 'kutuphane' ? 'setler' : sayfa === 'eksikler' ? 'eksikler' : sayfa === 'parca' ? null : 'ayarlar';
    for (const o of ogeler) if (o.dataset.menu === secili) o.setAttribute('aria-current', 'page'); else o.removeAttribute('aria-current');
    if (Dil.asil($('#sayfaAdi')) !== ADLAR[sayfa]) $('#sayfaAdi').textContent = ADLAR[sayfa];
  }

  const YER = 'missingbrick.dilYer';
  function git(ad, sekme) {
    // Parça sayfası adresten açılamaz; dil değişince parcaAc onu yeniden doldurur
    if (!sayfalar.some(s => s.dataset.sayfa === ad) || ad === 'parca' && !$('#parcaSayfa').firstElementChild && !sessionStorage.getItem(YER)) ad = 'kutuphane';
    for (const s of sayfalar) s.hidden = s.dataset.sayfa !== ad;
    const onceki = sayfa; sayfa = ad; isaretle();
    if (ad === 'gizlilik') {
      if (sekme) yasalSekme = sekme;
      if (!yasalGoster && window.ALACHEM_YASAL) yasalGoster = window.ALACHEM_YASAL.ciz($('#yasalSekmeler'), $('#yasalMetin'), sekme || 'kvkk');
      else if (sekme && yasalGoster) yasalGoster(sekme);
    }
    if (ad === 'katalog') katalogOlcu();
    if (ad === 'eksikler') window.eksiklerCiz();
    // Setlerim'den çıkılan sayfa ve parça sayfası geçmişe eklenir: geri tuşu uygulamadan çıkarmaz, gelinen sayfaya döndürür.
    if (location.hash.slice(1) === (ad === 'kutuphane' ? '' : ad)) return;
    if (ad === 'kutuphane') { if (history.state?.alt) history.back(); else history.replaceState(null, '', location.pathname); }
    else if (ad === 'parca') history.pushState(null, '', '#parca');
    else history[onceki === 'kutuphane' ? 'pushState' : 'replaceState']({ alt: onceki === 'kutuphane' || !!history.state?.alt }, '', '#' + ad);
  }
  window.sayfaAc = git;

  function menu(secim) {
    if (secim === 'eksikler') return git('eksikler');
    if (secim === 'ayarlar') { window.ayarBolum?.(null); return git('ayarlar'); }
    // Ayarlar'dan açık sete, setin içinden bütün setlere dönülür (çıkış kaydı da yapar)
    if (sayfa === 'kutuphane' && !proje.hidden) $('#libraryBack').click(); else git('kutuphane');
  }
  for (const o of ogeler) o.addEventListener('click', ev => { ev.stopPropagation(); menu(o.dataset.menu); });

  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-git]'); if (!b) return;
    ev.preventDefault(); git(b.dataset.git, b.dataset.sekme);
  });
  // Ürün eklenince (dosya seçildi) kütüphaneye dön; ekleme penceresi her sayfadan açılabilir.
  $('#file').addEventListener('change', () => git('kutuphane'));
  // Geri tuşu: önce açık pencere, sonra açık set kapanır.
  window.addEventListener('popstate', () => {
    if (sayfa !== 'kutuphane' || proje.hidden || history.state?.set) return;
    const pencere = $('dialog[open]'); pencere?.close();
    if (pencere || isBusy) history.pushState({ set: true }, ''); else $('#libraryBack').click();
  });
  window.addEventListener('hashchange', () => git(location.hash.slice(1) || 'kutuphane'));

  // ---------------------------------------------------------------- bağlantı noktası ve katalog tarihi
  async function json(yol) { const r = await fetch(yol); if (!r.ok) throw Error(r.status); return r.json(); }
  // Durum penceresi: ışığın altında açılır, dört uygulamada aynı. veri() satırları, notları ve düğmeleri verir; ciz() açık pencereyi tazeler.
  const durumPen = { d: null, veri: null,
    ac(isik, veri) {
      this.d?.close(); const yap = (ad, sinif, ...ic) => { const n = document.createElement(ad); if (sinif) n.className = sinif; n.append(...ic); return n; };
      const d = this.d = yap('dialog', 'durum-pen'), kapat = yap('button', 'durum-kapat'), k = isik.getBoundingClientRect(); this.veri = veri; this.yap = yap;
      kapat.type = 'button'; kapat.setAttribute('aria-label', 'Kapat'); kapat.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg>'; kapat.onclick = () => d.close();
      d.setAttribute('aria-label', 'Durum'); d.append(yap('div', 'durum-bas', yap('h2', '', 'Durum'), kapat), this.ic = yap('div'), this.alt = yap('div', 'durum-dugme'));
      d.style.setProperty('--x', Math.max(12, Math.min(k.left, innerWidth - 356)) + 'px'); d.style.setProperty('--y', k.bottom + 8 + 'px');
      d.addEventListener('close', () => { d.remove(); if (this.d === d) this.d = null; }); d.addEventListener('click', e => { if (e.target !== d) return; const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); });
      for (const [yazi, is, ana] of veri().dugme) { const b = yap('button', ana ? 'primary' : '', yazi); b.type = 'button'; b.onclick = async () => { b.disabled = true; try { await is(d); } finally { b.disabled = false; this.ciz(); } }; this.alt.append(b); }
      document.body.append(d); this.ciz(); d.showModal();
    },
    ciz() {
      if (!this.d) return; const { yap } = this, v = this.veri(), dl = yap('dl');
      for (const [ad, deger] of v.satir) dl.append(yap('dt', '', ad), yap('dd', '', deger));
      this.ic.replaceChildren(dl, ...v.not.filter(Boolean).map(y => yap('p', '', y)));
    } };
  let katalogYazi = 'Bakılıyor…', sonBag = null, pcSon = null;
  function isikYaz(d, yazi) { const s = $('#durumSunucu'); s.dataset.d = d; s.classList.toggle('kotu', d === 'kirmizi'); s.title = yazi; if (Dil.asil(s.lastChild) !== yazi) s.lastChild.textContent = yazi; durumPen.ciz(); }
  $('#durumSunucu').addEventListener('click', ev => durumPen.ac(ev.currentTarget, () => {
    const d = $('#durumSunucu').dataset.d, yok = d === 'kirmizi';
    return { satir: [['Sunucu', yok ? 'Ulaşılamıyor' : d === 'yesil' ? 'Bağlı' : 'Bağlanıyor'], ['Adres', $('#baglantiAdres').textContent], ['Katalog', katalogYazi], ['Son bağlantı', sonBag ? sonBag.toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'Henüz yok']],
      not: yok ? [$('#durumSunucu').title, pcSon ? 'Setlerin bu bilgisayardaki kopyadan açılıyor. İşaretlediklerin bağlantı gelince kendiliğinden gönderilir.' : 'Bağlantı gelince ışık kendiliğinden yeşile döner.'] : [],
      dugme: [...(pcSon ? [['Sunucu adresini değiştir', window.MB_PC.adresSor]] : []), ['Yeniden dene', durumYenile, true]] };
  }));
  window.durumYenile = durumYenile;
  async function durumYenile() {
    const s = $('#durumSunucu'), dondu = s.classList.contains('kotu');
    try {
      const k = await json('/api/catalog/status');
      sonBag = new Date();
      if (dondu) surumYaz();   // sunucu güncellenip geri gelmiş olabilir
      const t = k.last_updated ? new Date(k.last_updated).toLocaleDateString('tr-TR') : null;
      $('#durumKatalog').textContent = k.state === 'updating' ? `Katalog güncelleniyor %${k.progress}` : t ? `Katalog ${t}` : 'Katalog yok';
      $('#durumKatalog').classList.toggle('uyari', !t || !!k.needs_update);
      katalogYazi = k.state === 'updating' ? `Güncelleniyor, %${k.progress}` : t || 'Yok'; isikYaz('yesil', 'Sunucu bağlı');
      return k;
    } catch {
      const d = await window.MB_PC.durum(); katalogYazi = 'Bakılamadı'; isikYaz('kirmizi', d && !d.bagli ? d.ileti : 'Sunucuya ulaşılamıyor');
      return null;
    }
  }
  (async function dongu() { const k = await durumYenile(); setTimeout(dongu, k ? 30000 : 5000); })();   // kesilince sık bakılır: ışık kendiliğinden yeşile döner
  // Güncelleme yeri (üst şerit): yalnız PC programında; sürüm ve durum.
  document.addEventListener('mb-guncelleme', ev => { const b = $('#guncellemeRay'), d = ev.detail; if (!d) return;
    const is = d.durum === 'iniyor' || d.durum === 'kuruluyor'; b.hidden = false;
    b.className = 'surum-yeri' + (is ? ' suruyor' : d.var ? ' yeni' : '');
    const s = 'Sürüm ' + (d.kurulu || $('#durumSurum').textContent); b.children[1].textContent = d.var ? 'Güncelleme' : d.denetlendi ? 'Güncel' : s;
    b.children[2].textContent = d.durum === 'iniyor' ? `iniyor %${d.yuzde}` : d.durum === 'kuruluyor' ? 'kuruluyor' : d.durum === 'hata' ? 'kurulamadı' : ''; b.children[2].hidden = !b.children[2].textContent;
    b.title = d.var ? 'Yeni sürüm ' + d.surum : s; });
  $('#guncellemeRay').addEventListener('click', () => window.MB_PC.guncellemeAc());
  function surumYaz() { json('/api/hesap/durum').then(async d => {
    $('#baglantiSurum').textContent = d.surum;
    const pc = pcSon = await window.MB_PC.durum(); $('#adresOpen').hidden = !pc; $('#adresOpen').onclick = window.MB_PC.adresSor; if (pc?.hedef) $('#baglantiAdres').textContent = String(pc.hedef).replace(/^https?:\/\//, '');
    $('#durumSurum').textContent = pc?.surum || d.surum;
    $('#hakkindaSurum').textContent = `MissingBrick ${pc ? `${pc.surum} · sunucu ${d.surum}` : d.surum} · yasal metin sürümü ${window.ALACHEM_YASAL?.surum || '—'} · © ${new Date().getFullYear()} ALACHEM`;
  }).catch(() => { }); }
  surumYaz();

  // ---------------------------------------------------------------- katalog ölçüleri
  const ETIKET = { sets: 'Set', parts: 'Parça', colors: 'Renk', minifigs: 'Minifigür', inventories: 'Envanter', inventory_parts: 'Envanter satırı', elements: 'Element', themes: 'Tema' };
  async function katalogOlcu() {
    const k = await durumYenile(); const dl = $('#katalogOlcu'); if (!k || !dl) return;
    dl.replaceChildren();
    let sat = k.row_counts || {};
    if (typeof sat === 'string') try { sat = JSON.parse(sat); } catch { sat = {}; }
    for (const [anahtar, ad] of Object.entries(ETIKET)) {
      if (sat[anahtar] == null) continue;
      const d = document.createElement('div'); const dt = document.createElement('dt'); const dd = document.createElement('dd');
      dt.textContent = ad; dd.textContent = sayi(sat[anahtar]); d.append(dd, dt); dl.append(d);
    }
    if (!dl.children.length) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = 'Yerel katalog yok. Yönetici "Kataloğu güncelle" ile indirebilir.'; dl.append(p); }
  }

  git(location.hash.slice(1) || 'kutuphane');

  // ---------------------------------------------------------------- dil (dil.js): üst şeritte de durur; sayfa yeniden açılınca kalınan yere dönülür. Sayfa adresteki #'tedir, gerisi bir kerelik buraya yazılır.
  $('#durumSunucu').before(Dil.dugme());
  window.dilYer = async () => {
    sessionStorage.setItem(YER, JSON.stringify({ set: proje.hidden ? null : projectId, page, bolum: window.ayarSecili(), sekme: yasalSekme, parca: sayfa === 'parca' ? window.parcaAc.acik : null }));
    await MB_KAYIT.bitir();
  };
  (async () => {
    let y; try { y = JSON.parse(sessionStorage.getItem(YER)); sessionStorage.removeItem(YER); } catch { } if (!y) return;
    if (y.bolum) window.ayarBolum(y.bolum);
    if (sayfa === 'gizlilik') git('gizlilik', y.sekme);
    if (y.parca) window.parcaAc(y.parca);
    if (!y.set) return;
    await refreshProjects().catch(() => { }); const p = libraryProjects.find(p => p.id === y.set); if (!p) return;
    const gecmis = history.state; history.replaceState({ ...gecmis, set: true }, '');   // set zaten geçmişte: setAc ikinci kez eklemesin
    const acilis = setAc(p, y.page); if (sayfa !== 'kutuphane') acilis.finally(() => { if (sayfa !== 'kutuphane' && history.state?.set) history.replaceState(gecmis, ''); });
  })();
})();
