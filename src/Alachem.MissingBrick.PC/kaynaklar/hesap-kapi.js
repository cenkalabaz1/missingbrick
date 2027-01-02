// MissingBrick hesap kapısı: özgün arayüzü değiştirmeden hesabı zorunlu kılar. Uygulama betiklerinden ÖNCE yüklenir.
//  - Oturum yoksa ayrı giriş sayfasına (/giris.html) gider.
//  - Değiştiren /api/ isteklerine X-Alachem başlığı ekler (sahte istek koruması); 401 gelirse giriş sayfasına döner.
//  - Sol çubuktaki "Hesabım" ve "Çıkış" düğmeleri.
(() => {
  'use strict';
  try {
    const x = new XMLHttpRequest();
    x.open('GET', '/api/hesap/durum', false);   // kasıtlı eşzamanlı: uygulama betikleri oturumsuz başlamasın
    x.send();
    const d = x.status === 200 ? JSON.parse(x.responseText) : null;
    if (!d || !d.me) { location.replace('/giris.html'); return; }
    // "Hatırla" seçilmeden açılan oturum yalnız giriş yapılan pencere içindir (kisisel.js ile aynı kural): uygulama
    // yeniden açıldıysa oturum kapatılır, parola yeniden istenir.
    let pencere = true; try { pencere = sessionStorage.getItem('ks-pencere-' + d.app) === '1'; } catch (_) { }
    if (!d.me.remembered && !pencere) {
      try { const c = new XMLHttpRequest(); c.open('POST', '/api/hesap/cikis', false); c.setRequestHeader('Content-Type', 'application/json'); c.setRequestHeader('X-Alachem', '1'); c.send('{}'); } catch (_) { }
      location.replace('/giris.html'); return;
    }
    window.mbHesap = d.me;
  } catch (_) { location.replace('/giris.html'); return; }

  const onceki = window.fetch.bind(window);
  window.fetch = (girdi, secenek = {}) => {
    const yol = typeof girdi === 'string' ? girdi : (girdi?.url || '');
    const yontem = (secenek.method || girdi?.method || 'GET').toUpperCase();
    if (yol.includes('/api/') && yontem !== 'GET' && yontem !== 'HEAD') {
      const h = new Headers(secenek.headers || undefined);
      h.set('X-Alachem', '1'); secenek = { credentials: 'same-origin', ...secenek, headers: h };
    }
    return onceki(girdi, secenek).then(r => { if (r.status === 401) location.replace('/giris.html'); return r; });
  };

  document.addEventListener('DOMContentLoaded', () => {
    const ac = document.getElementById('hesapOpen'), cik = document.getElementById('hesapCikis');
    if (ac) ac.onclick = () => { if (window.sayfaAc && matchMedia('(max-width: 999px)').matches) window.sayfaAc('ayarlar'); else location.href = '/hesap.html'; };
    if (cik) cik.onclick = async () => {
      if (!await window.MB_PC.cikisSor()) return;
      try { await fetch('/api/hesap/cikis', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); } catch (_) { }
      location.replace('/giris.html');
    };
    // Sol çubukta hesap: baş harfler ve ad.
    const me = window.mbHesap, ad = me.name || me.username || 'Hesabım';
    const av = document.getElementById('hesapAvatar'), yaz = document.getElementById('hesapAd');
    if (av) av.textContent = ad.split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toLocaleUpperCase('tr-TR')).join('') || '?';
    if (yaz) yaz.textContent = ad;
    if (ac) ac.title = ad + (me.admin ? ' · Yönetici' : '') + ' — Hesabım ve kişisel bilgiler';
    // Katalog kontrol/güncelleme yalnız yöneticiye açık (sunucu da denetler).
    document.getElementById('paketOpen').hidden = !window.mbHesap.admin;
    if (!window.mbHesap.admin) for (const id of ['menuCheck', 'menuUpdate']) { const b = document.getElementById(id); if (b) b.hidden = true; }
  });
})();
