/* MissingBrick Studio kabuğu: sayfalar ve alttaki menü, üst şerit, katalog ölçüleri, gizlilik sekmeleri.
   Kütüphane ve proje görünümünün kendi durumu (project-menu.js) korunur; kabuk yalnız sayfa kaplarını gösterir/gizler. */
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const sayi = n => Number(n || 0).toLocaleString('tr-TR');
  const sayfalar = [...document.querySelectorAll('[data-sayfa]')];
  const ogeler = [...document.querySelectorAll('#altMenu [data-menu]')];
  const proje = $('#projectView');
  const ADLAR = { kutuphane: 'Setlerim', eksikler: 'Eksikler', ayarlar: 'Ayarlar', katalog: 'Katalog', gizlilik: 'Gizlilik', parca: 'Parça' };
  let yasalGoster = null, sayfa = 'kutuphane';

  // Menüde seçili öğe ve üstteki sayfa adı
  function isaretle() {
    const secili = sayfa === 'kutuphane' ? 'setler' : sayfa === 'eksikler' ? 'eksikler' : sayfa === 'parca' ? null : 'ayarlar';
    for (const o of ogeler) if (o.dataset.menu === secili) o.setAttribute('aria-current', 'page'); else o.removeAttribute('aria-current');
    if ($('#sayfaAdi').textContent !== ADLAR[sayfa]) $('#sayfaAdi').textContent = ADLAR[sayfa];
  }

  function git(ad, sekme) {
    if (!sayfalar.some(s => s.dataset.sayfa === ad)) ad = 'kutuphane';
    for (const s of sayfalar) s.hidden = s.dataset.sayfa !== ad;
    const onceki = sayfa; sayfa = ad; isaretle();
    if (ad === 'gizlilik') {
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
  window.durumYenile = durumYenile;
  async function durumYenile() {
    const s = $('#durumSunucu'), dondu = s.classList.contains('kotu');
    try {
      const k = await json('/api/catalog/status');
      s.classList.remove('kotu'); s.title = s.lastChild.textContent = 'Sunucu bağlı';
      if (dondu) surumYaz();   // sunucu güncellenip geri gelmiş olabilir
      const t = k.last_updated ? new Date(k.last_updated).toLocaleDateString('tr-TR') : null;
      $('#durumKatalog').textContent = k.state === 'updating' ? `Katalog güncelleniyor %${k.progress}` : t ? `Katalog ${t}` : 'Katalog yok';
      $('#durumKatalog').classList.toggle('uyari', !t || !!k.needs_update);
      return k;
    } catch {
      s.classList.add('kotu'); const d = await window.MB_PC.durum(); s.title = s.lastChild.textContent = d && !d.bagli ? d.ileti : 'Sunucuya ulaşılamıyor';
      return null;
    }
  }
  (async function dongu() { const k = await durumYenile(); setTimeout(dongu, k ? 30000 : 5000); })();   // kesilince sık bakılır: ışık kendiliğinden yeşile döner
  // Güncelleme yeri (üst şerit): yalnız PC programında; sürüm ve durum.
  document.addEventListener('mb-guncelleme', ev => { const b = $('#guncellemeRay'), d = ev.detail; if (!d) return;
    const is = d.durum === 'iniyor' || d.durum === 'kuruluyor'; b.hidden = false; $('#durumSurum').hidden = true;
    b.className = 'surum-yeri' + (is ? ' suruyor' : d.var ? ' yeni' : '');
    b.children[1].textContent = d.var ? 'Yeni sürüm ' + d.surum : 'Sürüm ' + (d.kurulu || $('#durumSurum').textContent);
    b.children[2].textContent = d.durum === 'iniyor' ? `iniyor %${d.yuzde}` : d.durum === 'kuruluyor' ? 'kuruluyor' : d.durum === 'hata' ? 'kurulamadı' : d.var ? 'indir ve kur' : d.denetlendi ? 'güncel' : 'kurulu';
    b.title = 'Güncelleme'; });
  $('#guncellemeRay').addEventListener('click', () => window.MB_PC.guncellemeAc());
  function surumYaz() { json('/api/hesap/durum').then(async d => {
    $('#baglantiSurum').textContent = d.surum;
    const pc = await window.MB_PC.durum(); $('#adresOpen').hidden = !pc; $('#adresOpen').onclick = window.MB_PC.adresSor; if (pc?.hedef) $('#baglantiAdres').textContent = String(pc.hedef).replace(/^https?:\/\//, '');
    $('#durumSurum').textContent = pc?.surum || d.surum;
    $('#hakkindaSurum').textContent = `MissingBrick Studio ${pc ? `${pc.surum} · sunucu ${d.surum}` : d.surum} · yasal metin sürümü ${window.ALACHEM_YASAL?.surum || '—'} · © ${new Date().getFullYear()} ALACHEM`;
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
})();
