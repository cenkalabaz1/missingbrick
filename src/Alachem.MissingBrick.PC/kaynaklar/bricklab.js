/* BrickLab'e gönderme penceresi, fiyatlar ve Ayarlar'daki BrickLab kartı. Tarık (Bağlantı).
   Parola hiçbir yerde tutulmaz: alandan okunur, alan hemen boşaltılır, yalnız bağlama isteğinin gövdesinde gider. */
window.MB_BRICKLAB = (() => {
  'use strict';
  const NEDEN = { renk: 'rengin BrickLink karşılığı yok', kod: 'bu kod ve renk BrickLink kataloğunda bulunamadı' };
  let durum = null, durumSozu = null, sifir = false;
  let bekleyen = null;   // yanıtı alınamayan gönderim {imza, istek}: aynı içerik aynı numarayla yinelenir
  let nesil = 0, acan = null;

  const el = (etiket, metin, sinif) => { const n = document.createElement(etiket); if (metin) n.textContent = metin; if (sinif) n.className = sinif; return n; };
  const dugme = (metin, sinif, is, tur = 'button') => { const b = el('button', metin, sinif); b.type = tur; if (is) b.onclick = is; return b; };

  async function iste(yol, yontem = 'GET', govde) {
    let r;
    try {
      r = await fetch('/api/bricklab' + yol, { method: yontem, headers: { 'Content-Type': 'application/json', 'X-Alachem': '1' }, body: govde && JSON.stringify(govde) });
    } catch (_) { throw Error('Sunucuya ulaşılamadı. Bağlantını denetleyip yeniden dene.'); }
    const d = await r.json().catch(() => null);
    if (!r.ok || !d) throw Error(d?.error || 'İşlem tamamlanamadı.');
    return d;
  }

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0')).join('');
  }

  /* ---------------- durum ---------------- */
  function durumYaz(yeni) {
    const degisti = durum ? durum.bagli !== yeni.bagli || durum.kullanici !== yeni.kullanici : yeni.bagli;
    durum = { bagli: !!yeni.bagli, ad: yeni.ad || null, kullanici: yeni.kullanici || null };
    kartYaz();
    if (degisti) document.dispatchEvent(new CustomEvent('bricklab-degisti', { bubbles: true, detail: { ...durum } }));
    return { ...durum };
  }
  // Bir kez sorulur; soru başarısız olursa sonraki çağrı yeniden sorar.
  function durumAl() {
    if (durum) return Promise.resolve({ ...durum });
    return durumSozu ||= iste('').then(durumYaz, () => ({ bagli: false, ad: null, kullanici: null })).finally(() => { durumSozu = null; });
  }
  const hesapAdi = () => durum?.ad || durum?.kullanici || 'BrickLab hesabı';

  async function kes() { await iste('', 'DELETE'); bekleyen = null; durumYaz({ bagli: false }); }

  /* ---------------- Ayarlar kartı ---------------- */
  const kartDurum = el('p', 'Denetleniyor…', 'menu-status'), kartBagla = dugme('Bağla', 'primary', () => pencereAc(null)), kartKes = dugme('Kes');
  kartDurum.setAttribute('role', 'status');
  kartBagla.hidden = kartKes.hidden = true;
  kartKes.onclick = async () => {
    kartKes.disabled = true;
    try { await kes(); kartBagla.focus(); } catch (e) { kartDurum.textContent = e.message; }
    kartKes.disabled = false;
  };
  function kartYaz() {
    kartDurum.textContent = durum.bagli ? 'Bağlı: ' + hesapAdi() : 'Bağlı değil. Eksik parçaları BrickLab listene göndermek için bağla.';
    kartBagla.hidden = durum.bagli; kartKes.hidden = !durum.bagli;
  }
  const izgara = document.querySelector('.sayfa[data-sayfa="ayarlar"] .kart-izgara');
  if (izgara) {
    const kart = el('section', '', 'kart bl-kart'), bas = el('div', '', 'kart-bas'), yazi = el('div'), eylem = el('div', '', 'kart-eylem');
    yazi.append(el('h2', 'BrickLab'), kartDurum); bas.append(yazi); eylem.append(kartBagla, kartKes); kart.append(bas, eylem); izgara.append(kart);
  }

  /* ---------------- pencere ---------------- */
  const pencere = el('dialog', '', 'workspace-dialog bl-dialog'), baslik = el('h2'), govde = el('div'), kapat = dugme('', 'close', () => pencere.close());
  kapat.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg>';
  pencere.id = 'bricklabDialog'; baslik.id = 'bricklabBaslik'; baslik.tabIndex = -1; kapat.setAttribute('aria-label', 'Pencereyi kapat');
  pencere.setAttribute('aria-labelledby', baslik.id);
  pencere.append(baslik, kapat, govde); document.body.append(pencere);
  // Alttaki sayfanın klavye kısayolları pencere açıkken çalışmasın.
  pencere.addEventListener('keydown', e => e.stopPropagation());
  pencere.addEventListener('click', e => { if (e.target === pencere) pencere.close(); });
  pencere.addEventListener('close', () => {
    if (pencere.open) return;
    nesil++; govde.replaceChildren();
    if (acan?.isConnected && !acan.disabled && acan.getClientRects().length) acan.focus();
  });

  const durumSatiri = metin => { const p = el('p', metin, 'bl-durum'); p.setAttribute('role', 'status'); return p; };
  const hataSatiri = metin => { const p = el('p', metin, 'bl-hata'); p.setAttribute('role', 'alert'); return p; };
  const eylemler = (...d) => { const k = el('div', '', 'setup-actions'); k.append(...d); return k; };

  function pencereAc(is) {
    if (!pencere.open) { acan = document.activeElement; pencere.showModal(); }
    nesil++;
    if (durum?.bagli && is) return gonderEkrani(is);
    return baglaEkrani(is);
  }

  function baglaEkrani(is) {
    baslik.textContent = 'BrickLab’i bağla';
    const form = el('form'), ad = el('input'), parola = el('input'), hata = hataSatiri(''), gir = dugme('Bağla', 'primary', null, 'submit');
    ad.type = 'text'; ad.required = true; ad.autocomplete = 'off'; ad.autocapitalize = 'none'; ad.spellcheck = false;
    parola.type = 'password'; parola.required = true; parola.autocomplete = 'off';
    const kod = el('input'); kod.type = 'text'; kod.autocomplete = 'off'; kod.autocapitalize = 'none'; kod.spellcheck = false; kod.maxLength = 20;
    const alan = (metin, girdi) => { const l = el('label', '', 'bl-alan'); l.append(el('span', metin), girdi); return l; };
    form.append(alan('BrickLab kullanıcı adı', ad), alan('BrickLab parolası', parola), alan('Doğrulama kodu (iki adımlı giriş açıksa)', kod), el('p', 'Parolan saklanmaz, bir kez sorulur.', 'muted'), hata, eylemler(gir));
    form.onsubmit = async e => {
      e.preventDefault();
      const n = nesil, istek = iste('', 'POST', { username: ad.value.trim(), password: parola.value, code: kod.value.trim() || undefined });
      parola.value = ''; gir.disabled = true; hata.textContent = '';
      try {
        durumYaz(await istek);
        if (n !== nesil) return;
        if (is) gonderEkrani(is); else { pencere.close(); kartKes.focus(); }
      } catch (x) {
        if (n !== nesil) return;
        hata.textContent = x.message; gir.disabled = false; parola.focus();
      }
    };
    govde.replaceChildren(form); ad.focus();
  }

  async function gonderEkrani(is) {
    const n = ++nesil;
    baslik.textContent = 'BrickLab’e gönder';
    govde.replaceChildren(durumSatiri('Parçalar denetleniyor…')); baslik.focus();
    let ozet, listeler;
    try {
      if (!is.project || !is.satirlar.length) throw Error('Gönderilecek parça seç.');
      // Sunucu kayıtlı listeyi okur: ekrandaki değişiklikler önce kaydedilir.
      if (window.MB_KAYIT && !await MB_KAYIT.bitir()) throw Error('Son değişiklikler kaydedilemedi. Bağlantı gelince yeniden dene.');
      const [deneme, l] = await Promise.all([
        iste('/gonder', 'POST', { project: is.project, satirlar: is.satirlar, adetler: is.adetler, sifir, deneme: true }),
        iste('/listeler')]);
      ozet = deneme; listeler = l.listeler || [];
    } catch (e) {
      if (n !== nesil) return;
      // Anahtar geçersizleşmiş olabilir: yeniden bağlanma yolu da verilir.
      const yeniden = dugme('Bağlantıyı yenile', '', async () => {
        yeniden.disabled = true;
        try { await kes(); if (n === nesil) baglaEkrani(is); } catch (x) { if (n === nesil) { hata.textContent = x.message; yeniden.disabled = false; } }
      });
      const hata = hataSatiri(e.message), dene = dugme('Yeniden dene', 'primary', () => gonderEkrani(is));
      govde.replaceChildren(hata, eylemler(yeniden, dene)); dene.focus();
      return;
    }
    if (n !== nesil) return;
    formCiz(is, ozet, listeler);
  }

  function formCiz(is, ozet, listeler) {
    const yok = ozet.eslesmeyen || [], form = el('form');
    form.append(durumSatiri(`${ozet.gidecek} parça gidecek` + (ozet.adet ? ` (${ozet.adet} adet)` : '') + (yok.length ? `, ${yok.length} parça eşleşmedi` : '')));
    if (yok.length) {
      const ul = el('ul', '', 'bl-yok'); ul.tabIndex = 0; ul.setAttribute('aria-label', 'Eşleşmeyen parçalar');
      for (const p of yok) {
        const li = el('li');
        li.append(el('b', [p.name || p.id, p.color].filter(Boolean).join(' · ')), el('span', [p.id, NEDEN[p.neden] || p.neden].filter(Boolean).join(': ')));
        ul.append(li);
      }
      form.append(ul);
    }
    const secenek = (grup, ad, secili) => { const l = el('label', '', 'bl-secenek'), r = el('input'); r.type = 'radio'; r.name = grup; r.checked = secili; l.append(r, el('span', ad)); return [l, r]; };
    const kume = (ad, ...c) => { const f = el('fieldset'); f.append(el('legend', ad), ...c); return f; };

    const [yeniL, yeniR] = secenek('bl-hedef', 'Yeni liste', true), [varL, varR] = secenek('bl-hedef', 'Var olan liste', false);
    const yeniAd = el('input'), liste = el('select');
    yeniAd.type = 'text'; yeniAd.maxLength = 100; yeniAd.required = true; yeniAd.value = is.oneri; yeniAd.setAttribute('aria-label', 'Yeni listenin adı');
    liste.setAttribute('aria-label', 'Var olan liste'); liste.hidden = true;
    for (const x of listeler) { const o = el('option', `${x.ad} (${x.urun ?? 0} ürün)`); o.value = String(x.id); liste.append(o); }
    varR.disabled = !listeler.length;
    const hedefSec = () => { yeniAd.hidden = !yeniR.checked; yeniAd.required = yeniR.checked; liste.hidden = !varR.checked; };
    yeniR.onchange = varR.onchange = hedefSec;
    const [ikinciL, ikinciR] = secenek('bl-durum', 'İkinci el', !sifir), [sifirL, sifirR] = secenek('bl-durum', 'Sıfır', sifir);
    ikinciR.onchange = sifirR.onchange = () => { sifir = sifirR.checked; };

    const hata = hataSatiri(''), gir = dugme('Gönder', 'primary', null, 'submit');
    gir.disabled = !ozet.gidecek;
    form.append(kume('Hedef liste', yeniL, varL, yeniAd, liste), kume('Parçaların durumu', ikinciL, sifirL), hata, eylemler(dugme('Vazgeç', '', () => pencere.close()), gir));
    form.onsubmit = async e => {
      e.preventDefault();
      const hedef = varR.checked ? { liste: liste.value } : { yeniAd: yeniAd.value.trim() };
      if (!hedef.liste && !hedef.yeniAd) { hata.textContent = 'Listeye bir ad ver.'; yeniAd.focus(); return; }
      const icerik = { project: is.project, satirlar: is.satirlar, adetler: is.adetler, sifir, ...hedef };
      const imza = JSON.stringify([icerik, ozet.gidecek, ozet.adet]);
      if (bekleyen?.imza !== imza) bekleyen = { imza, istek: uuid() };
      const n = nesil, istekNo = bekleyen.istek;
      gir.disabled = true; hata.textContent = ''; gir.textContent = 'Gönderiliyor…';
      try {
        const y = await iste('/gonder', 'POST', { ...icerik, istek: istekNo, deneme: false });
        if (bekleyen?.istek === istekNo) bekleyen = null;
        if (n !== nesil) return;
        const tamam = dugme('Kapat', 'primary', () => pencere.close()), atlanan = (y.eslesmeyen || []).length;
        govde.replaceChildren(durumSatiri(`${y.eklenen ?? 0} eklendi, ${y.artan ?? 0} arttı` + (atlanan ? `. ${atlanan} parça eşleşmediği için gitmedi.` : '')), eylemler(tamam));
        tamam.focus();
      } catch (x) {
        if (n !== nesil) return;
        hata.textContent = x.message + ' Yeniden gönderirsen iki kez eklenmez.'; gir.disabled = false; gir.textContent = 'Yeniden gönder'; gir.focus();
      }
    };
    govde.replaceChildren(form);
    (gir.disabled ? kapat : yeniAd).focus();
  }

  /* ---------------- dışa açık ---------------- */
  async function gonder(satirNolari) {
    // Açık set, pencere açılırken sabitlenir (projectId, projectName, activeSet: app.js).
    const is = { project: projectId, satirlar: [...(satirNolari || [])].map(String), adetler: Object.fromEntries(parts.map(p => [p.satir, window.gorunenAdet(p)])), oneri: [activeSet, projectName, Dil.cevir('eksikler')].filter(Boolean).join(' ').slice(0, 100) };
    await durumAl();
    pencereAc(is);
  }

  async function fiyatlar(satirNolari) {
    const project = projectId, satirlar = [...(satirNolari || [])].map(String);
    if (!project || !satirlar.length || !(await durumAl()).bagli) return {};
    try { return (await iste('/fiyat', 'POST', { project, satirlar, sifir })).fiyatlar || {}; } catch (_) { return {}; }
  }

  durumAl().then(d => { if (!durum) { kartDurum.textContent = 'Bağlantı durumu okunamadı.'; kartBagla.hidden = d.bagli; } });

  return { durum: durumAl, gonder, fiyatlar, degisti: 'bricklab-degisti' };
})();
