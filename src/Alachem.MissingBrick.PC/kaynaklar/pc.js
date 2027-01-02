/* Sunucu bağlantısı ve PC programı. /pc/* uçları yalnız PC programında (Alachem.MissingBrick.PC) vardır; tarayıcıda 404 döner, o bölümler görünmez.
   - Sunucuya ulaşılamıyorsa nedenini yazan ekran; bağlantı gelince kendiliğinden devam eder.
   - Güncelleme: indirme, imza ve kurulum programın işidir (Guncelle.cs); ekranı guncelleme.js çizer. */
(() => {
  'use strict';
  const yap = (ad, sinif, yazi) => { const n = document.createElement(ad); if (sinif) n.className = sinif; if (yazi) n.textContent = yazi; return n; };
  const dugme = (yazi, is, ana) => { const b = yap('button', ana ? 'primary' : '', yazi); b.type = 'button'; b.onclick = is; return b; };
  async function iste(yol, yaz) {
    const r = await fetch(yol, { cache: 'no-store', ...(yaz ? { method: 'POST', headers: { 'X-Alachem': '1' } } : {}) }), j = await r.json().catch(() => null);
    if (!r.ok) throw Object.assign(Error(j?.error || 'Hata ' + r.status), { durum: r.status });
    return j;
  }
  // PC programındaysa bağlantı durumu, tarayıcıdaysa null
  const durum = () => iste('/pc/durum').then(d => d?.durum ? d : null).catch(() => null);
  // Parolayı sunucu denetler: sunucu yokken çıkan, bağlantı gelene kadar geri giremez
  const cikisSor = async () => { const d = await durum(); return !d || d.bagli || confirm('Sunucuya şu an ulaşılamıyor.\n\nÇıkarsan sunucu açılana kadar geri giremezsin ve setlerin bu bilgisayarda açılmaz. Yine de çıkılsın mı?'); };
  const adresSor = () => iste('/pc/ayar', true).catch(() => { });

  // ---------------------------------------------------------------- sunucu yok ekranı
  let ekran = null;
  async function baglantiYok(ileti) {
    if (ekran) return;
    ekran = yap('section', 'pc-ekran'); ekran.setAttribute('role', 'status');
    const yazi = yap('p', '', ileti || 'Sunucuya ulaşılamıyor.'), dugmeler = yap('div', 'pc-dugmeler');
    const dene = async () => { try { if ((await fetch('/api/hesap/durum', { cache: 'no-store' })).headers.get('X-Kopya')) throw Error('Sunucuya ulaşılamıyor.'); await iste('/api/hesap/durum'); location.reload(); } catch (e) { const d = await durum(); yazi.textContent = d && !d.bagli ? d.ileti : e.message; } };
    ekran.append(yap('i', 'pc-isik'), yap('h1', '', 'Sunucu bağlantısı yok'), yazi, yap('small', '', 'Bağlantı gelince kendiliğinden devam edilir.'), dugmeler);
    dugmeler.append(dugme('Yeniden dene', dene, true)); document.body.append(ekran);
    const d = await durum(); if (d) { if (!d.bagli) yazi.textContent = d.ileti; dugmeler.append(dugme('Sunucu adresi', adresSor)); }
    setInterval(dene, 4000);
  }

  // ---------------------------------------------------------------- güncelleme (görünüşü guncelleme.js, dört uygulamada aynı)
  let sayac = null;
  const surer = () => ['iniyor', 'kuruluyor'].includes(Guncelleme.durum?.durum);
  async function bak() {
    clearTimeout(sayac);
    try { const d = await iste('/pc/guncelleme'); if (typeof d?.var !== 'boolean') return; document.getElementById('updateOpen').hidden = false; Guncelleme.goster(d); } catch (e) { if (e.durum === 404) return; }
    sayac = setTimeout(bak, surer() ? 700 : Guncelleme.durum?.denetlendi === false ? 5000 : 60000);
  }
  Guncelleme.kur({ ad: 'MissingBrick', durur: 'Setlerin ve ayarların durur.', dugme: document.getElementById('guncellemeRay'), once: document.querySelector('#library > header'), cevir: window.Dil.cevir,
    baslat: async () => { Guncelleme.goster(await iste('/pc/guncelleme/baslat', true)); clearTimeout(sayac); sayac = setTimeout(bak, 300); } });
  async function guncellemeAc() { try { Guncelleme.goster(await iste('/pc/guncelleme/denetle', true)); } catch { } Guncelleme.ac(); }
  bak();

  window.MB_PC = { durum, adresSor, cikisSor, baglantiYok, guncellemeAc };
})();
