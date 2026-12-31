// /yasal.html: oturum gerektirmeyen "Gizlilik ve yasal" sayfası. #kvkk, #gizlilik, #kosullar, #lisans ile bölüm seçilir.
(() => {
  'use strict';
  const Y = window.ALACHEM_YASAL;
  const sekmeler = document.getElementById('yasalSekmeler'), metin = document.getElementById('yasalMetin');
  const goster = Y.ciz(sekmeler, metin, location.hash.slice(1) || Y.bolumler[0].id);
  sekmeler.addEventListener('ay-sekme', ev => history.replaceState(null, '', '#' + ev.detail));
  window.addEventListener('hashchange', () => goster(location.hash.slice(1)));
  const ad = Y.profil.ad;
  document.title = `${ad} · Gizlilik ve yasal`;
  for (const el of document.querySelectorAll('[data-ay-ad]')) el.textContent = ad;
  const alt = document.getElementById('yasalAlt');
  if (alt) alt.textContent = `© ${new Date().getFullYear()} ${Y.sirket.unvan} · Yasal metin sürümü ${Y.surum}`;
})();
