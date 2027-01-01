/* Ayarlar'da "Sunucu" kartı: sürüm, güncelleme, geri dönüş, yedek. Yalnız Pi'de ve yöneticide görünür (GET /api/guncelleme 200 dönerse). Tarık (Bağlantı).
   Parola tutulmaz: alandan okunur, alan hemen boşaltılır, yalnız isteğin gövdesinde gider. */
(() => {
  'use strict';
  const ISLER = { 'guncelle': 'Güncelle', 'geri-don': 'Önceki sürüme dön', 'ileri-don': 'Geri dönmekten vazgeç', 'yedek': 'Şimdi yedek al' };
  const izgara = document.querySelector('.sayfa[data-sayfa="ayarlar"] .kart-izgara');
  if (!izgara) return;

  const el = (etiket, metin, sinif) => { const n = document.createElement(etiket); if (metin) n.textContent = metin; if (sinif) n.className = sinif; return n; };
  const dugme = (metin, sinif, is, tur = 'button') => { const b = el('button', metin, sinif); b.type = tur; if (is) b.onclick = is; return b; };
  const bekle = ms => new Promise(r => setTimeout(r, ms));
  const zaman = t => new Date(t).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

  async function iste(yol, govde, yontem = govde ? 'POST' : 'GET') {
    let r;
    try {
      r = await fetch(yol, { method: yontem, cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-Alachem': '1' }, body: govde && JSON.stringify(govde) });
    } catch (_) { throw Error('Sunucuya ulaşılamadı.'); }
    const d = await r.json().catch(() => null);
    if (!r.ok || !d) throw Object.assign(Error(d?.error || d?.hata || 'İşlem tamamlanamadı.'), { kod: r.status });
    return d;
  }
  const yoksa = yol => iste(yol).catch(() => null);

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0')).join('');
  }

  /* ---------------- kart ---------------- */
  const kart = el('section', '', 'kart sn-kart'), bas = el('div', '', 'kart-bas'), yazi = el('div');
  const surum = el('p', '', 'menu-status'), yeni = el('p', '', 'menu-status'), isYazi = el('p', '', 'sn-is'), yedek = el('p', '', 'menu-status');
  const notlar = el('details'), notYazi = el('p', '', 'sn-not'), eylem = el('div', '', 'kart-eylem');
  isYazi.setAttribute('role', 'status');
  yazi.append(el('h2', 'Sunucu'), surum, yeni); bas.append(yazi);
  notlar.append(el('summary', 'Kurulu sürümün notları'), notYazi);
  kart.append(bas, notlar, yedek, isYazi, eylem);

  let d = null, depo = null, suren = null;

  function ciz() {
    const simdiki = d.simdiki?.surum, paket = d.paket?.surum !== simdiki ? d.paket?.surum : null;
    surum.textContent = 'Kurulu sürüm: ' + (simdiki || 'bilinmiyor');
    yeni.textContent = paket ? 'Yeni sürüm hazır: ' + paket
      : depo?.suruyor ? 'GitHub’a bakılıyor…'
      : depo?.hata || (depo?.yeni ? 'Yeni sürüm var: ' + depo.yeni + '. Paketi henüz inmedi.' : depo?.son ? 'Yeni sürüm yok. Son denetim: ' + zaman(depo.son) : 'Kurulmayı bekleyen sürüm yok.');
    eylem.replaceChildren();
    if (suren) return;
    const ekle = (is, s) => eylem.append(dugme(ISLER[is] + (s ? ' (' + s + ')' : ''), is === 'guncelle' ? 'primary' : '', () => sor(is, false)));
    if (paket) ekle('guncelle', paket);
    if (d.onceki) ekle('geri-don', d.onceki.surum);
    if (d.ileri) ekle('ileri-don', d.ileri.surum);
    ekle('yedek');
    if (depo && !depo.kapali) { const b = dugme('Şimdi denetle', '', () => denetle(b)); b.disabled = !!depo.suruyor; eylem.append(b); }
  }

  async function yenile() {
    d = await iste('/api/guncelleme');
    depo = await yoksa('/api/pc/depo');
    ciz();
  }

  async function denetle(b) {
    b.disabled = true; isYazi.textContent = '';
    try {
      depo = await iste('/api/pc/depo', null, 'POST'); ciz();
      for (let i = 0; depo.suruyor && i < 150; i++) { await bekle(2000); depo = await iste('/api/pc/depo'); }
      await yenile();
    } catch (e) { isYazi.textContent = e.message; b.disabled = false; }
  }

  // Yedeğin kendisi yalnız bilgisayar programında görülür (/pc/yedek); tarayıcıda bu uç yoktur.
  async function yedekOku() {
    const y = await yoksa('/pc/yedek');
    yedek.hidden = typeof y?.acik !== 'boolean';
    if (yedek.hidden) return;
    yedek.textContent = (y.sonYedek ? 'Bu bilgisayardaki son yedek: ' + zaman(y.sonYedek) + (y.eski ? ' (iki günden eski)' : '') : y.acik ? 'Bu bilgisayara henüz yedek inmedi.' : 'Bu bilgisayara yedek indirme kapalı.') + (y.hata ? '. ' + y.hata : '');
  }

  /* ---------------- iş izleme ---------------- */
  // İş sırasında sunucu kapanır: kopan bağlantı beklenir, dönünce durum okunur.
  async function izle() {
    ciz();
    let metin = 'Sırada…';
    for (;;) {
      isYazi.textContent = metin;
      await bekle(3000);
      let is;
      try { d = await iste('/api/guncelleme'); is = d.is; } catch (_) { metin = 'Sunucu yeniden açılıyor…'; continue; }
      if (!is || is.no !== suren.no) { metin = 'Sırada…'; continue; }
      if (is.durum === 'calisiyor') { metin = is.ileti || 'Sürüyor…'; continue; }
      const ad = suren.is, tamam = is.durum === 'tamam';
      suren = null; isYazi.textContent = is.ileti || (tamam ? 'Tamamlandı.' : 'Olmadı.');
      await yenile().catch(() => {}); await yedekOku();
      if (is.kod === 'sema-onay-gerekli') return sor(ad, true, is.ileti);
      if (tamam && ad !== 'yedek') eylem.append(dugme('Sayfayı yenile', 'primary', () => location.reload()));
      return;
    }
  }

  /* ---------------- onay penceresi ---------------- */
  const pencere = el('dialog', '', 'workspace-dialog sn-dialog'), baslik = el('h2'), aciklama = el('p'), form = el('form');
  const kapat = dugme('', 'close', () => pencere.close()), alan = el('label', '', 'sn-alan'), parola = el('input'), hata = el('p', '', 'sn-hata');
  kapat.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg>';
  const alt = el('div', '', 'setup-actions'), onayla = dugme('', 'primary', null, 'submit');
  baslik.id = 'sunucuBaslik'; kapat.setAttribute('aria-label', 'Pencereyi kapat'); pencere.setAttribute('aria-labelledby', baslik.id);
  parola.type = 'password'; parola.required = true; parola.autocomplete = 'off'; hata.setAttribute('role', 'alert');
  alan.append(el('span', 'MissingBrick parolan'), parola); alt.append(dugme('Vazgeç', '', () => pencere.close()), onayla);
  form.append(alan, hata, alt); pencere.append(baslik, kapat, aciklama, form); document.body.append(pencere);
  pencere.addEventListener('keydown', e => e.stopPropagation());
  let istenen = null, acan = null;
  pencere.addEventListener('close', () => { parola.value = ''; (acan?.isConnected ? acan : eylem.querySelector('button'))?.focus(); });

  function sor(is, semaOnay, ileti) {
    istenen = { is, semaOnay, no: uuid() }; acan = document.activeElement;
    baslik.textContent = ISLER[is];
    aciklama.textContent = semaOnay ? (ileti || 'Veritabanı yapısı değişiyor.') + ' Yine de sürdürmek istiyor musun?'
      : is === 'yedek' ? 'Sunucudaki verinin şifreli yedeği alınır.'
      : 'Önce veri yedeği alınır. MissingBrick birkaç dakika kapanır.';
    onayla.textContent = semaOnay ? 'Yine de sürdür' : ISLER[is];
    hata.textContent = ''; parola.value = ''; onayla.disabled = false;
    pencere.showModal(); parola.focus();
  }

  form.onsubmit = async e => {
    e.preventDefault();
    const x = istenen, istek = iste('/api/guncelleme', { ...x, parola: parola.value });
    parola.value = ''; onayla.disabled = true; hata.textContent = '';
    try { await istek; }
    catch (y) { hata.textContent = y.message; onayla.disabled = false; parola.focus(); return; }
    suren = x; pencere.close(); izle();
  };

  /* ---------------- açılış ---------------- */
  yenile().then(async () => {
    izgara.append(kart);
    yedekOku();
    const n = await yoksa('/api/guncelleme/notlar');
    notlar.hidden = !n?.notlar; notYazi.textContent = n?.notlar || '';
    if (d.is?.durum === 'calisiyor') { suren = { no: d.is.no, is: d.is.is }; izle(); }
    else if (d.is?.durum === 'hata') isYazi.textContent = d.is.ileti || 'Son iş tamamlanmadı.';
  }, () => {});   // Pi değil (404) ya da yönetici değil (403): kart hiç eklenmez
})();

/* Ayarlar'da "Kitapçık numaraları": Brickset API anahtarı. Yalnız yöneticide ve sunucuda uç varsa görünür.
   Anahtar geri okunmaz: alandan gider, alan hemen boşaltılır. */
(() => {
  'use strict';
  const izgara = document.querySelector('.sayfa[data-sayfa="ayarlar"] .kart-izgara'), YOL = '/api/yonetim/brickset';
  if (!izgara) return;
  const el = (etiket, metin, sinif) => { const n = document.createElement(etiket); if (metin) n.textContent = metin; if (sinif) n.className = sinif; return n; };
  async function iste(govde) {
    let r;
    try { r = await fetch(YOL, { method: govde ? 'POST' : 'GET', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-Alachem': '1' }, body: govde && JSON.stringify(govde) }); }
    catch (_) { throw Error('Sunucuya ulaşılamadı.'); }
    const d = await r.json().catch(() => null);
    if (!r.ok || !d) throw Error(d?.error || d?.hata || 'İşlem tamamlanamadı.');
    return d;
  }

  const kart = el('section', '', 'kart sn-kart'), bas = el('div', '', 'kart-bas'), yazi = el('div'), durum = el('p', '', 'menu-status');
  const form = el('form'), alan = el('label', '', 'sn-alan'), giris = el('input'), hata = el('p', '', 'sn-is'), eylem = el('div', '', 'kart-eylem');
  const kaydet = el('button', 'Kaydet', 'primary'), kaldir = el('button', 'Kaldır');
  giris.type = 'password'; giris.autocomplete = 'off'; giris.required = true; kaydet.type = 'submit'; kaldir.type = 'button'; hata.setAttribute('role', 'alert');
  yazi.append(el('h2', 'Kitapçık numaraları'), durum); bas.append(yazi);
  alan.append(el('span', 'Brickset API anahtarı'), giris); eylem.append(kaydet, kaldir); form.append(alan, hata, eylem);
  kart.append(bas, el('p', 'Yeni setlerin kitapçıkları tek dokunuşla insin diye. Ücretsiz anahtarı Brickset\u2019ten alırsın.', 'dipnot'), form);

  const ciz = var_ => { durum.textContent = var_ ? 'Bağlı' : 'Bağlı değil'; kaldir.hidden = !var_; };
  async function gonder(anahtar) {
    kaydet.disabled = kaldir.disabled = true; hata.textContent = ''; giris.value = '';
    try { await iste({ anahtar }); ciz((await iste()).var); }
    catch (e) { hata.textContent = e.message; }
    finally { kaydet.disabled = kaldir.disabled = false; }
  }
  form.onsubmit = e => { e.preventDefault(); const a = giris.value.trim(); if (a) gonder(a); };
  kaldir.onclick = () => { if (confirm('Brickset anahtarı kaldırılsın mı?')) gonder(''); };

  iste().then(d => { if (typeof d.var !== 'boolean') return; ciz(d.var); izgara.append(kart); }, () => {});
})();
