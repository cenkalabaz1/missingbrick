/* Sunucu bağlantısı ve PC programı. /pc/* uçları yalnız PC programında (Alachem.MissingBrick.PC) vardır; tarayıcıda 404 döner, o bölümler görünmez.
   - Sunucuya ulaşılamıyorsa nedenini yazan ekran; bağlantı gelince kendiliğinden devam eder.
   - Ayarlar'da "Sunucu yedeği" kartı (yönetici).
   - Yeni sürüm şeridi: indirme, imza ve kurulum programın işidir (Guncelle.cs), burası gösterir ve kullanıcı isteyince başlatır. */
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

  // ---------------------------------------------------------------- yeni sürüm şeridi
  const SONRA = 'missingbrick.sonra'; let son = null, sayac = null, serit = null, onceki = '';
  const sonra = v => { try { if (v === undefined) return sessionStorage.getItem(SONRA); sessionStorage.setItem(SONRA, v); } catch { } return null; };
  const surer = () => son?.durum === 'iniyor' || son?.durum === 'kuruluyor';
  function ciz() {
    const gizli = !son?.var || !surer() && sonra() === son.surum, metin = gizli ? '' : son.durum === 'iniyor' ? 'İndiriliyor, %' + son.yuzde
      : son.durum === 'kuruluyor' ? 'Kuruluyor. MissingBrick kapanıp yeniden açılacak.' : son.durum === 'hata' ? 'Güncellenemedi: ' + son.hata : 'Yeni sürüm hazır: ' + son.surum;
    document.dispatchEvent(new CustomEvent('mb-guncelleme', { detail: son }));
    if (metin === onceki) return; onceki = metin;
    if (!serit) { serit = yap('div', 'pc-serit'); serit.setAttribute('role', 'status'); document.body.append(serit); }
    serit.hidden = gizli; if (gizli) return;
    serit.replaceChildren(yap('span', '', metin));
    if (!surer()) serit.append(dugme('Sonra', () => { sonra(son.surum); ciz(); }), dugme(son.durum === 'hata' ? 'Yeniden dene' : 'İndir ve kur', guncelle, true));
  }
  async function guncelle() { try { son = await iste('/pc/guncelleme/baslat', true); } catch (e) { son = { ...son, durum: 'hata', hata: e.message }; } sonra(''); ciz(); clearTimeout(sayac); sayac = setTimeout(bak, 500); }
  async function bak() {
    clearTimeout(sayac);
    try { son = await iste('/pc/guncelleme'); if (typeof son?.var !== 'boolean') return; ciz(); } catch (e) { if (e.durum === 404) return; }
    sayac = setTimeout(bak, surer() ? 700 : 60000);
  }
  // Üst şeritteki güncelleme yeri: yeni sürüm varsa şeridi yeniden açar, yoksa hemen denetler
  async function guncellemeAc() { sonra(''); onceki = ''; if (!son?.var) try { son = await iste('/pc/guncelleme/denetle', true); } catch { } ciz(); }
  bak();

  // ---------------------------------------------------------------- sunucu yedeği (Ayarlar; yalnız PC programında ve yöneticide)
  // İşi PC programı yapar (Yedek.cs, /pc/yedek); burası yalnız gösterir. Anahtar arayüze hiç gelmez.
  function yedekKur() {
    const sayfa = document.querySelector('.sayfa[data-sayfa="ayarlar"]'), izgara = sayfa?.querySelector('.kart-izgara');
    if (!izgara) return;
    let kart = null, govde = null, hata = null, d = null, cihazlar = [], bekleyen = null;
    async function gonder(yol, veri) {
      const r = await fetch(yol, { cache: 'no-store', ...(veri ? { method: 'POST', headers: { 'X-Alachem': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(veri) } : {}) }), j = await r.json().catch(() => null);
      if (!r.ok) throw Object.assign(Error(j?.error || j?.hata || 'Hata ' + r.status), { durum: r.status });
      return j;
    }
    const gun = t => new Date(t).toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const yap2 = (yazi, is, ana) => { const b = dugme(yazi, async () => { b.disabled = true; hata.textContent = ''; try { await is(); await yenile(true); } catch (e) { hata.textContent = e.message; } b.disabled = false; }, ana); return b; };

    function kartKur() {
      kart = yap('section', 'kart pc-yedek');
      const bas = yap('div', 'kart-bas'), ikon = yap('span', 'kart-ikon'), baslik = yap('div'), ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg'), yol = document.createElementNS(ns, 'path');
      svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); yol.setAttribute('d', 'M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4'); svg.append(yol); ikon.append(svg);
      baslik.append(yap('h2', '', 'Sunucu yedeği'), yap('p', 'menu-status', 'Sunucunun şifreli gece yedeği istersen bu bilgisayara da iner.'), yap('p', 'dipnot', 'Gerekmez: projelerin sunucuda ve bu programda durur. Açarsan program çalışırken saatte bir bakılır, son 30 yedek durur.')); bas.append(ikon, baslik);
      govde = yap('div', 'pc-yedek-govde'); hata = yap('p', 'pc-yedek-hata'); hata.setAttribute('role', 'alert');
      kart.append(bas, govde, hata); izgara.append(kart);
    }

    function acmaFormu() {
      const form = yap('form'), etiket = yap('label', '', 'Parolan'), parola = yap('input'), ac = yap('button', 'primary', 'Yedeği aç');
      parola.type = 'password'; parola.autocomplete = 'current-password'; parola.required = true; parola.maxLength = 256; etiket.append(parola);
      form.append(yap('p', 'dipnot', 'Yedek bütün hesapların verisini içerir, şifrelidir ve burada açılamaz. Kapalıyken kendiliğinden açılmaz; açmak için parolanı yaz.'), etiket, ac);
      form.onsubmit = async e => {
        e.preventDefault(); ac.disabled = true; hata.textContent = '';
        try { d = await gonder('/pc/yedek/ac', { parola: parola.value }); parola.value = ''; await yenile(true); } catch (x) { hata.textContent = x.message; }
        ac.disabled = false;
      };
      return form;
    }

    function ciz() {
      const parcalar = [], satir = (ad, deger, veri) => { const p = yap('p', 'pc-yedek-satir'), y = yap('span', '', deger); y.translate = !veri; p.append(yap('b', '', ad), y); return p; };
      if (d.acik || d.sonYedek) parcalar.push(satir('Son yedek', d.sonYedek ? gun(d.sonYedek) : d.calisiyor ? 'İlk yedek alınıyor.' : 'Henüz yedek inmedi.'), satir('Klasör', d.klasor, true));
      if (d.eski && d.sonYedek) parcalar.push(yap('p', 'pc-yedek-eski', 'Son yedek iki günden eski.'));
      if (d.hata) parcalar.push(yap('p', 'pc-yedek-hata', d.hata));
      if (d.acik) {
        const eylem = yap('div', 'kart-eylem'), simdi = yap2(d.calisiyor ? 'Alınıyor…' : 'Şimdi al', () => gonder('/pc/yedek/simdi', {}), true);
        simdi.disabled = d.calisiyor;
        eylem.append(simdi, yap2('Yedeği kapat', async () => { if (confirm('Bu bilgisayara yeni yedek inmez, inmiş dosyalar kalır. Sen açmadıkça yeniden açılmaz. Kapatılsın mı?')) await gonder('/pc/yedek/kapat', {}); }));
        parcalar.push(eylem);
      } else parcalar.push(acmaFormu());
      const oteki = cihazlar.filter(x => !d.acik || x.no !== d.no);
      if (oteki.length) parcalar.push(yap('h3', '', 'Yedek alabilen öbür bilgisayarlar'));
      for (const x of oteki) {
        const s = satir(x.cihaz, x.kisi + (x.gecerli ? '' : ', artık yönetici değil') + '. ' + (x.sonKullanim ? 'Son: ' + gun(x.sonKullanim) : 'Hiç kullanılmadı')); s.firstChild.translate = false;
        s.append(yap2('İptal et', async () => { if (confirm(x.cihaz + ' artık yedek alamaz. İptal edilsin mi?')) await gonder('/api/yedek/anahtar-iptal', { no: x.no }); }));
        parcalar.push(s);
      }
      govde.replaceChildren(...parcalar);
    }

    async function yenile(listele) {
      clearTimeout(bekleyen);
      try {
        if (!(await gonder('/api/hesap/durum'))?.me?.admin) { kart?.remove(); kart = null; return; }
        const y = await gonder('/pc/yedek'); if (typeof y?.acik !== 'boolean') return; d = y;
      } catch (e) { if (kart) hata.textContent = e.message; return; } // tarayıcıda /pc/yedek 404: kart hiç kurulmaz
      if (!kart) kartKur();
      if (listele) { const l = await gonder('/api/yedek/anahtarlar').catch(() => null); if (Array.isArray(l)) cihazlar = l; }
      ciz(); if (d.calisiyor && !sayfa.hidden) bekleyen = setTimeout(() => yenile(false), 1500);
    }
    new MutationObserver(() => { if (!sayfa.hidden) yenile(true); }).observe(sayfa, { attributes: true, attributeFilter: ['hidden'] });
    yenile(true);
  }
  yedekKur();

  window.MB_PC = { durum, adresSor, cikisSor, baglantiYok, guncelle, guncellemeAc, get guncelleme() { return son; } };
})();
