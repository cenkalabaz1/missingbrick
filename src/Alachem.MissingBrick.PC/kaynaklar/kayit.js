/* Kayıt kuyruğu: ekrandaki "parts" ile sunucudaki liste arasındaki fark satır satır gönderilir (POST /api/yaz).
   - Aynı anda tek istek; bağlantı koparsa AYNI istek numarasıyla yeniden denenir, iki kez işlenmez.
   - Başka pencerede değişen alan sessizce ezilmez: iki değer de gösterilir, kullanıcı seçer.
   - Gönderilemeyen değişiklik bu tarayıcıda taslak olarak durur; proje yeniden açılınca gönderilir.
   - /api/akis "değişti" deyince yalnız yeni değişiklikler istenir. */
window.MB_KAYIT = (() => {
  'use strict';
  const M = MissingBrickKayit, ALAN = { status: 'Durum', qty: 'Adet', page: 'Sayfa', color: 'Renk', id: 'Parça kodu', name: 'Ad', source: 'Kaynak', image: 'Resim', color_id: 'Renk no', score: 'Güven' };
  const DURUM = { unknown: 'Bakılmadı', missing: 'Eksik', found: 'Var' };
  const goster = (a, v) => v === null || v === undefined || v === '' ? 'boş' : a === 'status' ? DURUM[v] || v : String(v);
  const yaz = m => { document.querySelector('#saveState').textContent = m; };
  let d = null;   // açık proje: {proje, sunucu, silinmis, sira, kusak, bekleyen, surec, cakisma, deneme}
  class Degisti extends Error { constructor() { super('Liste bu sırada başka bir pencerede değişti.'); } }

  const taslakAdi = proje => `missingbrick.taslak.${window.mbHesap?.id ?? window.mbHesap?.username}.${proje}`;
  function taslakYaz(k, isler) { try { if (isler.length) localStorage.setItem(taslakAdi(k.proje), JSON.stringify(isler)); else localStorage.removeItem(taslakAdi(k.proje)); return true; } catch { return !isler.length; } }
  function taslakOku(proje) { try { const t = JSON.parse(localStorage.getItem(taslakAdi(proje)) || '[]'); return Array.isArray(t) ? t : []; } catch { return []; } }

  function ac(kayit) {
    clearTimeout(d?.sayac);
    d = { proje: kayit.id, sunucu: M.harita(kayit.parts), silinmis: new Set(), sira: kayit.sira, kusak: kayit.kusak, bekleyen: null, surec: null, cakisma: [], deneme: 0 };
    const taslak = taslakOku(kayit.id);
    if (taslak.length) { d.cakisma = M.taslakUygula(kayit.parts, taslak); yaz('Önceki oturumda gönderilemeyen değişiklikler kaydediliyor…'); }
    cakismaCiz();
    return taslak.length > 0;
  }
  function kapat() { clearTimeout(d?.sayac); d = null; cakismaCiz(); }

  const farkAl = k => { M.kimlikVer(k.sunucu, parts, k.silinmis, M.yeniNo); return M.fark(k.proje, k.sunucu, parts); };

  async function gonder(govde) {
    let r, v;
    try { r = await fetch('/api/yaz', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: govde }); v = await r.json(); }
    catch { throw Object.assign(Error('Sunucuya ulaşılamadı; değişiklik duruyor ve yeniden denenecek.'), { yeniden: true }); }
    if (r.ok) return v;
    if (r.status >= 500 || r.status === 429) throw Object.assign(Error(v.error || 'Sunucu yanıt veremedi; yeniden denenecek.'), { yeniden: true });
    throw Object.assign(Error(v.error || 'Kaydedilemedi'), { durum: r.status, cakisma: v.cakisma, degisti: v.degisti });
  }

  /** Sunucudaki yeni değişiklikleri alır ve ekrana işler. */
  async function cek(k) {
    const v = await api(`/api/veri?proje=${k.proje}&sonra=${k.sira}&kusak=${k.kusak || ''}`);
    if (d !== k) return;
    if (v.silinenler.some(x => !x.satir) || (v.tam && !v.projeler.length)) { projeGitti(k); return; }
    k.sira = v.sira; k.kusak = v.kusak;
    if (!v.parcalar.length && !v.silinenler.length && !v.tam) return;
    const secili = new Set([...selectedRows].map(i => parts[i]?.satir));
    const { cakisma, dusen } = M.birlestir(k.sunucu, parts, v, k.silinmis);
    selectedRows = new Set(parts.map((p, i) => secili.has(p.satir) ? i : -1).filter(i => i >= 0));
    k.cakisma.push(...cakisma);
    if (dusen.length) k.cakisma.push({ not: `Başka pencerede silindiği için kaydedilmedi: ${dusen.map(x => x.parca).join(', ')}` });
    cakismaCiz(); renderParts();
  }
  function projeGitti(k) {
    taslakYaz(k, []); kapat(); projectId = null; parts = [];
    document.querySelector('#projectView').hidden = true; document.querySelector('#library').hidden = false;
    refreshProjects().catch(() => {}); document.querySelector('#libraryStatus').textContent = 'Bu proje başka bir pencerede silindi.';
  }

  async function bosalt(k, temelli) {
    for (let tur = 0; tur < 8; tur++) {
      if (d !== k) return;
      if (!k.bekleyen) {
        const isler = farkAl(k);
        taslakYaz(k, isler);
        if (!isler.length) break;
        k.bekleyen = { isler, govde: JSON.stringify({ istek: M.yeniNo(), ...(temelli ? { temel: k.sira } : {}), isler }) };
      }
      const { isler, govde } = k.bekleyen;
      yaz('Kaydediliyor…');
      let yanit;
      try { yanit = await gonder(govde); }
      catch (hata) {
        if (!hata.yeniden) k.bekleyen = null;
        if (hata.degisti) { await cek(k); throw new Degisti(); }
        if (hata.cakisma) { await cek(k); continue; }   // çakışan alanlar ekranda; kalanlar yeniden gönderilir
        if (hata.durum === 404) { projeGitti(k); return; }
        throw hata;
      }
      k.bekleyen = null; k.deneme = 0; temelli = false;
      M.onayla(k.sunucu, isler, yanit.dusen, k.silinmis);
      if (yanit.dusen.length && d === k) {
        const dus = new Set(yanit.dusen.map(x => x.satir));
        parts = parts.filter(p => !dus.has(p.satir) || k.sunucu.has(p.satir)); renderParts();
        const kayip = isler.filter(i => dus.has(i.satir) && i.tur === 'parca').length;
        if (kayip) { k.cakisma.push({ not: `${kayip} satır başka pencerede silindiği için kaydedilmedi.` }); cakismaCiz(); }
      }
      if (yanit.onceki === k.sira) k.sira = Math.max(k.sira, yanit.sira); else await cek(k);
    }
    if (d === k) yaz(k.cakisma.length ? 'Kaydedildi; seçim bekleyen değişiklik var.' : 'Kaydedildi');
  }

  /** Bekleyen her şeyi kaydeder. temelli: tarama sonucu; liste bu arada değiştiyse Degisti hatası verir. */
  function kaydet({ temelli = false } = {}) {
    const k = d; if (!k) return Promise.resolve();
    clearTimeout(k.sayac);
    const is = (k.surec || Promise.resolve()).catch(() => {}).then(() => bosalt(k, temelli));
    k.surec = is;
    is.catch(hata => {
      if (hata instanceof Degisti) return;
      if (d === k) { taslakYaz(k, farkAl(k)); yaz(hata.yeniden ? 'Bu cihazda duruyor; bağlantı gelince gönderilir.' : 'Kaydedilemedi: ' + hata.message); }
      if (hata.yeniden && d === k) k.sayac = setTimeout(() => kaydet(), Math.min(30000, 3000 * 2 ** k.deneme++));
    });
    return is;
  }

  /** Listeyi, sunucunun son hâli üstünde "kur" ile yeniden oluşturup kaydeder (tarama, parça ekleme). Liste bu arada değişirse aynı gözlem yeni listeye yeniden uygulanır. */
  let sira = Promise.resolve();   // aynı anda gelenler sırayla yazılır: biri çakışınca ötekinin yazdığı silinmesin
  function uygula(kur) { const k = d, is = sira.then(() => uygulaTek(k, kur)); sira = is.catch(() => {}); return is; }
  async function uygulaTek(k, kur) {
    if (!k || d !== k) return;
    await kaydet();
    for (let deneme = 1; ; deneme++) {
      const onceki = structuredClone(parts), yeni = kur(structuredClone(parts));
      if (JSON.stringify(yeni) === JSON.stringify(onceki)) return;
      parts = yeni; selectedRows.clear(); renderParts();
      try { await kaydet({ temelli: true }); return; }
      catch (hata) {
        if (!(hata instanceof Degisti) || d !== k) throw hata;
        parts = [...k.sunucu.values()].map(s => structuredClone(s)).sort((a, b) => a.sira - b.sira); renderParts();   // gözlem yeni listeye yeniden uygulanır
        k.cakisma = []; cakismaCiz();
        if (deneme >= 4) throw hata;
      }
    }
  }

  // ---------------------------------------------------------------- çakışma kutusu
  function cakismaCiz() {
    const kutu = document.querySelector('#cakismalar'); if (!kutu) return;
    kutu.replaceChildren(); kutu.hidden = !d?.cakisma.length;
    if (!d) return;
    const k = d, el = (t, m) => { const n = document.createElement(t); n.textContent = m; return n; };
    if (k.cakisma.length) kutu.append(el('b', 'Başka bir pencerede değişti'));
    for (const c of k.cakisma) {
      const s = document.createElement('div'); s.className = 'cakisma';
      s.append(el('span', c.not ? c.not : c.sil ? `${c.parca}: sen silmiştin, bu arada değiştirildi.` : `${c.parca} · ${ALAN[c.alan] || c.alan}: senin yazdığın ${goster(c.alan, c.benim)}, şimdiki ${goster(c.alan, c.simdiki)}.`));
      const dugme = (m, yap) => { const b = el('button', m); b.type = 'button'; b.onclick = () => { if (isBusy) return; k.cakisma.splice(k.cakisma.indexOf(c), 1); yap(); cakismaCiz(); }; s.append(b); };
      if (c.not) { dugme('Tamam', () => {}); kutu.append(s); continue; }
      dugme(c.sil ? 'Yine de sil' : 'Benimkini yaz', () => {
        const i = parts.findIndex(p => p.satir === c.satir); if (i < 0) return;
        if (c.sil) { parts.splice(i, 1); selectedRows.clear(); } else parts[i][c.alan] = c.benim;
        save();
      });
      dugme(c.sil ? 'Kalsın' : 'Şimdikini kullan', () => {});
      kutu.append(s);
    }
  }

  // ---------------------------------------------------------------- "değişti" bildirimi (yalnız görünür sekmede: tarayıcının bağlantı sınırı dolmasın)
  let akis = null, yenileSayac = 0;
  function dinle() {
    if (document.hidden) { akis?.close(); akis = null; return; }
    if (akis) return;
    akis = new EventSource('/api/akis');
    akis.onopen = olay => { degisti(olay); bekleyenler(); }; akis.onmessage = degisti;
    akis.onerror = () => { if (akis?.readyState === 2) { akis.close(); akis = null; setTimeout(dinle, 15000); } };
  }
  function degisti(olay) {
    clearTimeout(yenileSayac);
    yenileSayac = setTimeout(() => {
      const k = d;
      if (k && projectId === k.proje) {
        if (olay?.data && Number(olay.data) <= k.sira) return;
        k.surec = (k.surec || Promise.resolve()).catch(() => {}).then(() => d === k && !k.bekleyen ? cek(k).catch(() => {}) : undefined);
      } else if (!isBusy && olay?.data) refreshProjects().catch(() => {});
    }, 250);
  }
  document.addEventListener('visibilitychange', dinle);
  window.addEventListener('load', dinle);
  window.addEventListener('online', () => { if (d) kaydet(); });
  window.addEventListener('beforeunload', olay => { if (d && (d.bekleyen || farkAl(d).length)) olay.preventDefault(); });

  /** Sunucu yokken kapatılmış setlerde bekleyen değişiklikler, set açılmadan gönderilir. Çakışan varsa dokunulmaz: set açılınca kullanıcı seçer. */
  let bekleyenSurec = null;
  function bekleyenler() { return bekleyenSurec ||= bekleyenGonder().catch(() => {}).finally(() => { bekleyenSurec = null; }); }
  async function bekleyenGonder() {
    const bas = taslakAdi('');
    for (const ad of Object.keys(localStorage).filter(a => a.startsWith(bas))) {
      const proje = ad.slice(bas.length), taslak = taslakOku(proje); if (!taslak.length || d?.proje === proje) continue;
      const r = await fetch('/api/projects/' + proje); if (r.headers.get('X-Kopya')) return; if (!r.ok) continue;
      const satirlar = (await r.json()).parts, sunucu = M.harita(satirlar); if (M.taslakUygula(satirlar, taslak).length) continue;
      const isler = M.fark(proje, sunucu, satirlar); if (d?.proje === proje) continue;
      if (isler.length) try { await gonder(JSON.stringify({ istek: M.yeniNo(), isler })); } catch (hata) { if (hata.yeniden) return; continue; }
      if (d?.proje !== proje) localStorage.removeItem(ad);
    }
  }

  /** Projeden çıkmadan önce: kaydetmeyi dener; olmazsa taslak bu tarayıcıda kalır. Taslak da yazılamıyorsa hata verir. */
  async function bitir() {
    const k = d; if (!k) return true;
    try { await kaydet(); return true; }
    catch (hata) { if (d === k && taslakYaz(k, farkAl(k))) return false; throw hata; }
  }
  /** Proje silindi: taslağı da kaldır. */
  function sil() { if (d) taslakYaz(d, []); kapat(); }
  return { ac, kapat, sil, kaydet, uygula, bitir, taslakVar: p => taslakOku(p).length > 0 };
})();
