// ALACHEM ortak istek koruması ve sağ üst hata bildirimi (05.12.2026) — ana kopya: Sunucu\kaynak\tasarim\bildirim.js
// Alastok, Alatakip ve Yönetim bu dosyanın kopyasını kendi kaynak klasöründe "bildirim.js" adıyla, app.js'ten ÖNCE yükler.
// Alacore'un bildirim.js kalıbı: bütün /api/ istekleri buradan geçer.
//  - 15 sn zaman aşımı (dosya yüklemede 120 sn): sunucu yanıt vermezse istek kesilir, sağ üstte söylenir, çağıran hata alır.
//  - Sunucuya ulaşılamazsa kalıcı bildirim; bağlantı gelince kendiliğinden kalkar.
//  - 5xx yanıtlar sağ üstte gösterilir. 4xx (yetki, doğrulama) uygulamanın kendi işidir; uygulama hata iletisini
//    window.alachemBildir(mesaj) ile buraya gönderir (aynı ileti birkaç saniye içinde bir kez gösterilir).
(() => {
  'use strict';
  const ZAMAN_ASIMI = 15000, YUKLEME_ZAMAN_ASIMI = 120000;
  const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ---------------------------------------------------------------- sağ üst bildirim
  let kutu = null; const son = new Map();
  function kutuAl() {
    if (!kutu) { kutu = document.createElement('div'); kutu.className = 'ab-stack'; kutu.setAttribute('role', 'status'); kutu.setAttribute('aria-live', 'polite'); document.body.appendChild(kutu) }
    return kutu
  }
  function bildir(mesaj, tur = 'hata', sure = 8000) {
    mesaj = String(mesaj || 'Bilinmeyen hata'); const anahtar = tur + '|' + mesaj, simdi = Date.now();
    if (simdi - (son.get(anahtar) || 0) < 4000) return;          // aynı ileti 4 sn içinde bir kez
    son.set(anahtar, simdi);
    const t = document.createElement('div'); t.className = 'ab-toast ab-' + tur;
    const baslik = { hata: 'Hata', uyari: 'Uyarı', bilgi: 'Bilgi' }[tur] || 'Bilgi';
    t.innerHTML = `<span class="ab-icon" aria-hidden="true">${tur === 'bilgi' ? '✓' : '!'}</span><div class="ab-body"><b>${baslik}</b><span>${e(mesaj)}</span></div><button type="button" class="ab-close" aria-label="Kapat">×</button>`;
    t.querySelector('.ab-close').addEventListener('click', () => t.remove());
    const k = kutuAl(); k.prepend(t); while (k.children.length > 4) k.lastElementChild.remove();
    if (sure) setTimeout(() => t.remove(), sure);
    return t
  }
  window.alachemBildir = bildir;

  // ---------------------------------------------------------------- fetch: zaman aşımı + bağlantı/sunucu hatası
  const asilFetch = window.fetch.bind(window);
  let baglantiYok = false;
  window.fetch = async function (girdi, secenek = {}) {
    const yol = typeof girdi === 'string' ? girdi : (girdi?.url || '');
    if (!yol.includes('/api/')) return asilFetch(girdi, secenek);
    const sinir = secenek.body instanceof FormData ? YUKLEME_ZAMAN_ASIMI : ZAMAN_ASIMI;
    const ac = new AbortController(); let zamanAsti = false;
    const sayac = setTimeout(() => { zamanAsti = true; ac.abort() }, sinir);
    if (secenek.signal) { if (secenek.signal.aborted) ac.abort(); else secenek.signal.addEventListener('abort', () => ac.abort(), { once: true }) }
    let r;
    try { r = await asilFetch(girdi, { ...secenek, signal: ac.signal }) }
    catch (err) {
      if (zamanAsti) {
        const m = `Sunucu ${sinir / 1000} saniye içinde yanıt vermedi; işlem tamamlanmamış olabilir. Ekranı yenileyip sonucu kontrol edin.`;
        bildir(m, 'hata', 12000); throw new Error(m)
      }
      if (err?.name === 'AbortError') throw err;
      if (!baglantiYok) { baglantiYok = true; bildir('Sunucuya ulaşılamadı. Bağlantı gelince yeniden deneyin; ekrandaki son veriler korunuyor.', 'hata', 0) }
      throw new Error('Sunucuya ulaşılamadı.')
    } finally { clearTimeout(sayac) }
    if (baglantiYok) {
      baglantiYok = false;
      document.querySelectorAll('.ab-toast.ab-hata').forEach(t => { if ((window.Dil?.asil(t) ?? t.textContent).includes('ulaşılamadı')) t.remove() });
      bildir('Bağlantı yeniden kuruldu.', 'bilgi', 4000)
    }
    if (r.status >= 500) {
      let m = 'Sunucu hatası (HTTP ' + r.status + ')';
      try { const x = await r.clone().json(); if (x?.error) m = x.error } catch (_) { }
      bildir(m)
    }
    return r
  };
  window.addEventListener('error', ev => { if (ev.message) bildir('Ekranda bir hata oluştu; sayfayı yenileyin. (' + ev.message + ')') });
})();
