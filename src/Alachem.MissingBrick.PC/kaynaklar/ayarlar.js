/* Ayarlar: BrickLab düzeni. Menü, sayfadaki kartlardan kurulur; sonradan gelen kartlar (BrickLab, Sunucu, Sunucu yedeği) da menüye girer.
   Bilgisayarda menü solda, bölüm sağda; telefonda önce menü, dokununca bölüm. */
(() => {
  'use strict';
  const duzen = document.querySelector('#ayarDuzen'), menu = document.querySelector('#ayarMenu'), izgara = duzen.querySelector('.kart-izgara');
  const GRUPLAR = [['Uygulama', ['Görünüm', 'Bağlantı', 'Sunucu']], ['Veri', ['Katalog ve tanıma', 'Kitapçık numaraları', 'BrickLab', 'Sunucu yedeği']], ['Destek', ['Yardım', 'Gizlilik ve yasal', 'Hakkında']]];
  const YEDEK_SIMGE = { 'Kitapçık numaraları': 'kitapcik', BrickLab: 'bricklab', Sunucu: 'sunucu' };
  const el = (etiket, sinif, metin) => { const n = document.createElement(etiket); if (sinif) n.className = sinif; if (metin) n.textContent = metin; return n; };
  const adi = kart => Dil.asil(kart.querySelector('h2')).trim();
  let secili = null;
  // Aramada adından başka sözlerle de bulunur
  const SOZLER = { Tema: 'renk koyu açık karanlık gece dark light colour', 'Satır aralığı': 'yoğunluk sıkı ferah liste density compact', 'Hesabım ve kişisel bilgiler': 'parola şifre ad e-posta profil kvkk password email profile privacy', 'Çıkış yap': 'oturum kapat', Güncelleme: 'sürüm yeni version', 'Geliştiriciye haber ver': 'hata öneri görüş destek bug feedback', 'Kataloğu aç': 'parça set yenile parts', 'Bağlantıyı dene': 'sunucu kopuk çevrimdışı server offline', 'Sunucuyu değiştir': 'adres ip pi tailscale', Bağla: 'bricklab eksik gönder connect send', 'Kitapçık numaraları': 'brickset anahtar api indir key download' };
  const ara = document.querySelector('#ayarAra'), kisi = document.querySelector('#ayarKisi');
  const duz = t => t.toLocaleLowerCase('tr').replace(/[çğıöşü]/g, c => 'cgiosu'['çğıöşü'.indexOf(c)]);
  const satirlar = kart => [...kart.querySelectorAll('.ayar-satir, .kart-eylem button')].filter(n => !n.hidden).map(n => ({ n, ad: Dil.asil(n.matches('button') ? n : n.firstElementChild).trim() }));
  function sonuclar() {
    const sozler = duz(ara.value).split(/\s+/).filter(Boolean), kutu = el('div', 'ayar-grup');
    for (const kart of izgara.children) for (const { n, ad } of [{ n: null, ad: adi(kart) }, ...satirlar(kart)]) {
      const yer = ' ' + duz(ad + ' ' + (SOZLER[ad] || '') + ' ' + Dil.cevir(ad));
      if (!sozler.every(s => yer.includes(' ' + s))) continue;
      const b = el('button'), yazi = el('span'); b.type = 'button'; b.dataset.bolum = adi(kart); yazi.append(el('strong', '', ad)); if (n) yazi.append(el('small', '', adi(kart)));
      b.append(simge(kart), yazi); b.onclick = () => { ara.value = ''; kur(); ac(adi(kart)); if (n) { n.classList.add('bulundu'); setTimeout(() => n.classList.remove('bulundu'), 1800); (n.matches('button') ? n : n.querySelector('button'))?.focus(); } }; kutu.append(b);
    }
    menu.replaceChildren(kutu.childElementCount ? kutu : el('p', 'ayar-bos', 'Böyle bir ayar yok.'));
  }
  ara.oninput = () => kur();

  function simge(kart) {
    const hazir = kart.querySelector('.kart-ikon svg'); if (hazir) return hazir.cloneNode(true);
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), kullan = document.createElementNS(ns, 'use');
    svg.setAttribute('class', 'g'); svg.setAttribute('viewBox', '0 0 64 64'); svg.setAttribute('aria-hidden', 'true'); kullan.setAttribute('href', '#g-' + (YEDEK_SIMGE[adi(kart)] || 'hakkinda')); svg.append(kullan);
    return svg;
  }
  function goster() {
    const kartlar = [...izgara.children], acik = kartlar.find(k => adi(k) === secili) || kartlar[0];
    for (const k of kartlar) k.classList.toggle('acik', k === acik);
    duzen.classList.toggle('bolumde', !!secili);
    for (const b of [kisi, ...menu.querySelectorAll('button')]) if (b.dataset.bolum === adi(acik)) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  }
  function ac(ad) {
    const onceki = secili; secili = ad; goster();
    duzen.closest('.sayfa').scrollTop = 0;
    // Telefonda menü ile bölüm yer değiştirir: odak görünen yere geçer
    if (ad && !menu.getClientRects().length) document.querySelector('#ayarGeri').focus();
    else if (!ad && onceki && duzen.contains(document.activeElement)) menu.parentElement.querySelector(`[data-bolum="${CSS.escape(onceki)}"]`)?.focus();
  }
  kisi.onclick = () => ac('Hesap');
  function kur() {
    if (ara.value.trim()) return sonuclar();
    const odak = menu.contains(document.activeElement) ? document.activeElement.dataset.bolum : null, kartlar = [...izgara.children], bilinen = GRUPLAR.flatMap(g => g[1]);
    menu.replaceChildren();
    for (const [grup, adlar] of GRUPLAR) {
      const bolum = kartlar.filter(k => adlar.includes(adi(k)) || grup === 'Uygulama' && adi(k) !== 'Hesap' && !bilinen.includes(adi(k))); if (!bolum.length) continue;
      const kutu = el('div', 'ayar-grup'); kutu.append(el('h2', '', grup));
      for (const kart of bolum) {
        const b = el('button'), yazi = el('span'); b.type = 'button'; b.dataset.bolum = adi(kart);
        yazi.append(el('strong', '', adi(kart)), el('small', '', (kart.querySelector('.menu-status')?.textContent.trim() || '').split(/ · |\. /)[0]));
        b.append(simge(kart), yazi); b.onclick = () => ac(adi(kart)); kutu.append(b);
      }
      menu.append(kutu);
    }
    goster();
    if (odak) menu.querySelector(`[data-bolum="${CSS.escape(odak)}"]`)?.focus();
  }
  let bekleyen = 0;
  new MutationObserver(() => { cancelAnimationFrame(bekleyen); bekleyen = requestAnimationFrame(kur); }).observe(izgara, { childList: true, subtree: true, characterData: true });
  document.querySelector('#ayarGeri').onclick = () => ac(null);
  document.querySelector('#hesapAyar').onclick = () => { location.href = '/hesap.html'; };
  document.querySelector('#cikisAyar').onclick = () => document.querySelector('#hesapCikis').click();
  const ad = document.querySelector('#hesapAd'), hesap = document.querySelector('#hesapAyarDurum');
  const adYaz = () => { hesap.textContent = document.querySelector('#ayarAd').textContent = ad.textContent; document.querySelector('#ayarAvatar').textContent = ad.textContent.trim()[0]?.toLocaleUpperCase('tr') || '?'; }; new MutationObserver(adYaz).observe(ad, { childList: true, characterData: true, subtree: true }); adYaz();
  // Bağlantı bölümü: üst şeritteki durumun aynısı
  const isik = document.querySelector('#durumSunucu'), bag = document.querySelector('#baglantiDurum'), dene = document.querySelector('#baglantiDene');
  const bagYaz = () => { const y = isik.lastChild.textContent.trim(); if (bag.textContent !== y) bag.textContent = y; bag.classList.toggle('kotu', isik.classList.contains('kotu')); }; new MutationObserver(bagYaz).observe(isik, { childList: true, characterData: true, subtree: true }); bagYaz();
  document.querySelector('#baglantiAdres').textContent = location.host;
  dene.onclick = async () => { dene.disabled = true; bag.textContent = 'Deneniyor…'; await window.durumYenile(); bagYaz(); dene.disabled = false; };
  window.ayarBolum = ac; window.ayarSecili = () => secili;
  kur();
})();
