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
