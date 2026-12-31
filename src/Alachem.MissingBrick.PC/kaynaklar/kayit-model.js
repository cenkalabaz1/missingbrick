/* Parça listesinin satır satır kaydı: saf işlevler (sunucuya ve ekrana dokunmaz; tests/Alachem.MissingBrick.Testler/kayit.test.mjs dener).
   sunucu: Map satir -> sunucudaki son bilinen satır. satirlar: ekrandaki liste. Satırın kimliği "satir" (uuid); "id" parça numarasıdır.
   İş: {tur:'parca', proje, satir, sira?, alan, eski?} (eski yoksa yeni satır) ya da {tur:'parcaSil', proje, satir, eski}. Sözleşme: Koleksiyon.YazAsync. */
globalThis.MissingBrickKayit = (() => {
  'use strict';
  const GIZLI = new Set(['satir', 'sira', 'proje']);
  const deger = v => v === undefined || v === '' ? null : v;
  const ayni = (a, b) => JSON.stringify(deger(a)) === JSON.stringify(deger(b));
  const alanlar = (...s) => [...new Set(s.flatMap(x => Object.keys(x || {})))].filter(a => !GIZLI.has(a));
  const kopya = s => structuredClone(s);
  const harita = liste => new Map(liste.map(s => [s.satir, kopya(s)]));

  /** Kimliksiz, kopyalanmış ya da daha önce silinmiş satıra yeni kimlik verir (silinen satır dirilmez); yeniler sona eklenir. Satırları yerinde değiştirir. */
  function kimlikVer(sunucu, satirlar, silinmis, yeniKimlik) {
    const gorulen = new Set();
    let son = -1;
    for (const s of [...sunucu.values(), ...satirlar]) if (Number.isFinite(s.sira)) son = Math.max(son, Math.ceil(s.sira));
    for (const s of satirlar) {
      const kopyaMi = gorulen.has(s.satir);
      if (!s.satir || kopyaMi || (silinmis.has(s.satir) && !sunucu.has(s.satir))) { s.satir = yeniKimlik(); if (kopyaMi) delete s.sira; }
      if (!Number.isFinite(s.sira)) s.sira = ++son;
      gorulen.add(s.satir);
    }
  }

  /** Ekran ile sunucu arasındaki fark: gönderilecek işler. Önce kimlikVer çağrılır. */
  function fark(proje, sunucu, satirlar) {
    const isler = [], ekranda = new Set(satirlar.map(s => s.satir));
    for (const [satir, s] of sunucu) if (!ekranda.has(satir)) isler.push({ tur: 'parcaSil', proje, satir, eski: { status: s.status ?? 'unknown', qty: s.qty ?? 1 } });
    for (const s of satirlar) {
      const onceki = sunucu.get(s.satir), alan = {}, eski = {};
      for (const a of alanlar(onceki, s)) if (!onceki || !ayni(onceki[a], s[a])) { alan[a] = s[a] ?? null; if (onceki) eski[a] = onceki[a] ?? null; }
      if (!onceki) isler.push({ tur: 'parca', proje, satir: s.satir, sira: s.sira, alan });
      else if (Object.keys(alan).length) isler.push({ tur: 'parca', proje, satir: s.satir, alan, eski });
    }
    return isler;
  }

  /** Sunucunun kabul ettiği işleri son bilinen duruma işler. dusen: bu arada silindiği için uygulanmayan satırlar. */
  function onayla(sunucu, isler, dusen, silinmis) {
    const dus = new Set(dusen.map(d => d.satir));
    for (const i of isler) {
      if (i.tur === 'parcaSil' || dus.has(i.satir)) { sunucu.delete(i.satir); silinmis.add(i.satir); continue; }
      const s = sunucu.get(i.satir) || { satir: i.satir, sira: i.sira };
      for (const [a, v] of Object.entries(i.alan)) s[a] = kopya(v);
      sunucu.set(i.satir, s);
    }
  }

  const sirala = l => l.sort((a, b) => (a.sira ?? Infinity) - (b.sira ?? Infinity));

  /** Başka pencerede yapılan değişiklikleri ekrana işler. Ekranda dokunulmamış alan yeni değeri alır; ikisi de değiştirdiyse ekrana sunucudaki değer konur ve
      kullanıcının yazdığı "cakisma" listesinde kalır (hiçbir şey sessizce ezilmez). gelen: {tam, parcalar, silinenler}. */
  function birlestir(sunucu, satirlar, gelen, silinmis) {
    const cakisma = [], dusen = [], ekranda = new Map(satirlar.map(s => [s.satir, s]));
    const silinen = new Set((gelen.silinenler || []).filter(x => x.satir).map(x => x.satir));
    if (gelen.tam) { const olan = new Set(gelen.parcalar.map(p => p.satir)); for (const k of sunucu.keys()) if (!olan.has(k)) silinen.add(k); }
    for (const yeni of gelen.parcalar) {
      const onceki = sunucu.get(yeni.satir), ekran = ekranda.get(yeni.satir);
      sunucu.set(yeni.satir, kopya(yeni));
      if (!ekran) {
        if (onceki && !alanlar(onceki, yeni).every(a => ayni(onceki[a], yeni[a]))) cakisma.push({ satir: yeni.satir, parca: yeni.id, sil: true });
        if (!onceki || cakisma.at(-1)?.satir === yeni.satir) { const s = kopya(yeni); satirlar.push(s); ekranda.set(s.satir, s); }
        continue;
      }
      for (const a of alanlar(onceki, ekran, yeni)) {
        const benim = ekran[a];
        if (onceki && !ayni(benim, onceki[a]) && !ayni(benim, yeni[a]) && !ayni(onceki[a], yeni[a])) cakisma.push({ satir: yeni.satir, parca: yeni.id, alan: a, benim: benim ?? null, simdiki: yeni[a] ?? null });
        else if (onceki && !ayni(benim, onceki[a])) continue;   // yalnız burada değişti: gönderilmeyi bekliyor
        if (yeni[a] === undefined) delete ekran[a]; else ekran[a] = kopya(yeni[a]);
      }
      ekran.sira = yeni.sira;
    }
    for (const k of silinen) {
      const onceki = sunucu.get(k), ekran = ekranda.get(k); sunucu.delete(k); silinmis.add(k);
      if (!ekran) continue;
      if (onceki && !alanlar(onceki, ekran).every(a => ayni(onceki[a], ekran[a]))) dusen.push({ satir: k, parca: ekran.id });
      satirlar.splice(satirlar.indexOf(ekran), 1);
    }
    sirala(satirlar);
    return { cakisma, dusen };
  }

  /** Sayfa kapanmadan gönderilememiş işleri (yerel taslak) yeni açılan listeye uygular. */
  function taslakUygula(satirlar, isler) {
    const cakisma = [], olan = new Map(satirlar.map(s => [s.satir, s]));
    for (const i of isler) {
      const s = olan.get(i.satir);
      if (i.tur === 'parcaSil') {
        if (!s) continue;
        if (Object.entries(i.eski).every(([a, v]) => ayni(s[a], v))) { satirlar.splice(satirlar.indexOf(s), 1); olan.delete(i.satir); }
        else cakisma.push({ satir: i.satir, parca: s.id, sil: true });
      } else if (!i.eski) { if (!s) { const y = { ...kopya(i.alan), satir: i.satir, sira: i.sira }; satirlar.push(y); olan.set(i.satir, y); } }
      else if (s) for (const [a, v] of Object.entries(i.alan)) {
        if (ayni(s[a], v)) continue;
        if (ayni(s[a], i.eski[a])) s[a] = kopya(v);
        else cakisma.push({ satir: i.satir, parca: s.id, alan: a, benim: v, simdiki: s[a] ?? null });
      }
    }
    sirala(satirlar);
    return cakisma;
  }

  /** uuid v4; crypto.randomUUID yalnız https/localhost'ta vardır, tabletten http ile açılınca yoktur. */
  function yeniNo() {
    const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-');
  }

  return { yeniNo, harita, kimlikVer, fark, onayla, birlestir, taslakUygula, ayni };
})();
