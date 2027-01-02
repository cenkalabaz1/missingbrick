/* Parça sayfası. Yiğit (SQL). window.parcaAc({id, renk}): renk Rebrickable renk numarasıdır, boş olabilir.
   Dış metin yalnız textContent; renk örneği CSSOM ile (CSP). */
(() => {
  'use strict';
  const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const sayi = n => Number(n || 0).toLocaleString('tr-TR');
  const DURUM = { found: 'Var', missing: 'Eksik', unknown: 'Bakılmadı' };
  let istek = 0, onceki = 'kutuphane';

  function resim(src, cls, yok) {
    const i = el('img', cls); i.alt = ''; i.loading = 'lazy';
    i.addEventListener('error', () => i.replaceWith(el('span', cls + ' bos', yok)));
    i.src = src; return i;
  }

  const getir = async (id, renk, sayfa) => {
    const r = await fetch(`/api/parca/${encodeURIComponent(id)}?renk=${encodeURIComponent(renk)}&s=${sayfa}`);
    if (!r.ok) throw new Error(r.status === 404 ? 'Bu parça katalogda bulunamadı.' : 'Parça bilgisi alınamadı.');
    return r.json();
  };

  function setKarti(s) {
    const k = el('li', 'parca-set');
    k.append(s.image ? resim(s.image, 'parca-set-resim', 'Resim yok') : el('span', 'parca-set-resim bos', 'Resim yok'),
      el('strong', '', s.name), el('span', 'parca-soluk', [s.set_num, s.year].filter(Boolean).join(' · ')), el('b', '', '×' + sayi(s.qty)));
    return k;
  }

  function ciz(kok, d, renk) {
    const secili = d.colors.find(c => String(c.id) === renk);
    const gorsel = secili || d.colors.find(c => c.bl != null);
    const ust = el('header', 'parca-ust');
    const bilgi = el('div', 'parca-bilgi');
    const ad = el('h1', '', d.name); ad.tabIndex = -1;
    bilgi.append(ad, el('p', 'parca-soluk', [d.id, d.category].filter(Boolean).join(' · ')));
    const sec = el('div', 'parca-renk'), etiket = el('label', '', 'Renk'), liste = el('select');
    etiket.htmlFor = liste.id = 'parcaRenk';
    liste.append(new Option('Tüm renkler', ''));
    for (const c of d.colors) liste.append(new Option(`${c.name} (${sayi(c.sets)} set)`, c.id));
    if (renk && !secili) liste.append(new Option('Seçili renk (sette yok)', renk));
    liste.value = renk;
    liste.addEventListener('change', () => ac(d.id, liste.value, true));
    sec.append(etiket);
    if (/^[0-9A-F]{6}$/.test(secili?.rgb || '')) { const o = el('span', 'mb-swatch'); o.style.backgroundColor = '#' + secili.rgb; sec.append(o); }
    sec.append(liste); bilgi.append(sec);
    ust.append(gorsel?.bl != null ? resim(`/api/katalog-resim/P/${gorsel.bl}/${encodeURIComponent(d.id)}`, 'parca-resim', 'Resim yok') : el('span', 'parca-resim bos', 'Resim yok'), bilgi);

    const benim = el('section', 'parca-bolum'); benim.append(el('h2', '', 'Setlerimde'));
    if (!d.mine.length) benim.append(el('p', 'parca-soluk', 'Setlerinin parça listelerinde yok.'));
    else {
      const ul = el('ul', 'parca-benim');
      for (const m of d.mine) {
        const li = el('li'); li.append(el('span', 'parca-proje', m.name), el('span', 'parca-durum ' + m.status, DURUM[m.status] || m.status), el('b', '', '×' + sayi(m.qty)));
        ul.append(li);
      }
      benim.append(ul);
    }

    const setler = el('section', 'parca-bolum'); setler.append(el('h2', '', `Hangi setlerde? ${sayi(d.total)}`));
    const izgara = el('ul', 'parca-izgara'); for (const s of d.sets) izgara.append(setKarti(s));
    setler.append(d.total ? izgara : el('p', 'parca-soluk', 'Bu renkte hiçbir sette yok.'));
    let sayfa = 1;
    if (izgara.children.length < d.total) {
      const daha = el('button', 'parca-daha', 'Daha fazla'), hata = el('p', 'parca-soluk'); daha.type = 'button'; hata.setAttribute('role', 'status');
      const no = istek;
      daha.addEventListener('click', async () => {
        daha.disabled = true; hata.textContent = '';
        try {
          const y = await getir(d.id, renk, sayfa + 1);
          if (no !== istek) return;
          sayfa++; for (const s of y.sets) izgara.append(setKarti(s));
          if (!y.sets.length || izgara.children.length >= y.total) daha.remove();
        } catch (e) { hata.textContent = e.message; }
        daha.disabled = false;
      });
      setler.append(daha, hata);
    }
    kok.append(ust, benim, setler);
  }

  async function ac(id, renk, yerinde) {
    const hedef = document.getElementById('parcaSayfa');
    if (!hedef) return;
    const no = ++istek;
    const geri = el('button', 'geri', '‹ Geri'); geri.type = 'button';
    geri.addEventListener('click', () => { istek++; window.sayfaAc?.(onceki); });
    const govde = el('div', 'parca'), durum = el('p', 'parca-soluk', 'Yükleniyor…'); durum.setAttribute('role', 'status');
    govde.append(geri, durum);
    if (!yerinde) {
      const acik = document.querySelector('[data-sayfa]:not([hidden])')?.dataset.sayfa;
      if (acik && acik !== 'parca') onceki = acik;
      hedef.replaceChildren(govde);
      window.sayfaAc?.('parca');
    }
    window.parcaAc.acik = { id, renk, onceki };   // dil değişince aynı parçaya dönülür (kabuk.js)
    try {
      const d = await getir(id, renk, 1);
      if (no !== istek) return;
      durum.remove(); ciz(govde, d, renk);
    } catch (e) {
      if (no !== istek) return;
      durum.textContent = e.message;
    }
    hedef.replaceChildren(govde);
    (yerinde ? govde.querySelector('#parcaRenk') : govde.querySelector('h1'))?.focus({ preventScroll: true });
  }

  window.parcaAc = ({ id, renk, onceki: nereden } = {}) => { if (nereden) onceki = nereden; return id ? ac(String(id), renk == null ? '' : String(renk)) : undefined; };
})();
