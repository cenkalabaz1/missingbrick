/* PDF part locations are kept separate from the user's ownership choices. */
(function installMultiPieceScan() {
  const partId = row => String(row.id).toLowerCase();
  const variantKey = row => JSON.stringify([partId(row), colorKey(row.color)]);
  const quantity = row => Math.max(0, Math.floor(Number(row.qty) || 0));

  function cellsFor(box, fine) {
    const ratio = box.width / Math.max(1, box.height);
    const columns = ratio >= 3 ? 3 : ratio >= 2.15 || fine ? 2 : 1;
    if (columns === 1) return [box];
    const width = box.width / columns;
    const overlap = Math.max(2, Math.round(box.width * .08));
    return Array.from({length: columns}, (_, index) => {
      const x = Math.max(box.x, box.x + index * width - overlap / 2);
      return {x, y: box.y, width: Math.min(box.x + box.width - x, width + overlap), height: box.height};
    });
  }

  let questions = [], failed = 0, skipped = 0, found = 0, stopping = false, progressLabel = '', secondsLeft = null, scanning = false, localParts = null;
  window.addEventListener('beforeunload', event => { if (scanning) event.preventDefault(); });
  const stopButton = document.createElement('button');
  stopButton.type = 'button';
  stopButton.textContent = 'Taramayı durdur';
  stopButton.hidden = true;
  stopButton.onclick = () => { stopping = true; stopButton.disabled = true; setScanProgress('Tarama durduruluyor…'); };
  document.querySelector('#taraDurum').after(stopButton);

  let ratio = null;
  // Taranan sayfa ekranda da görünür; bitince kullanıcının kendi sayfası geri gelir
  let gorunen = null;
  function sayfayiGoster(number) {
    if (gorunen === number || document.hidden || (gorunen !== null && !image.complete)) return;   // sayfa yavaş çiziliyorsa yarıda bırakılmaz
    gorunen = number; $('#empty').style.display = 'none'; image.style.display = 'block'; image.onload = null; image.src = `/pages/${number}?project=${projectId}`; $('#page').textContent = `Sayfa ${number + 1} / ${pages}`;
  }
  window.taramaSayfasiBirak = () => { if (gorunen == null) return; gorunen = null; showPage(); $('#page').textContent = `Sayfa ${page + 1} / ${pages}`; };
  function progress() {
    window.taraCiz(ratio);
    if (!stopping) setScanProgress(`${progressLabel} · ${found} parça bulundu · ${questions.length} sorulacak` + (secondsLeft ? ` · kalan ${minuteText(secondsLeft())}` : ''));
  }

  // Bütün sayfalar tek kuyruğu paylaşır: aynı anda en çok 8 tanıma.
  let running = 0;
  const queue = [];
  async function limited(task) {
    if (running >= 8) await new Promise(resolve => queue.push(resolve));
    else running += 1;
    try { return await task(); }
    finally { const next = queue.shift(); if (next) next(); else running -= 1; }
  }

  // Kitapçığın kendi parça listesiyle eşleşen parça (booklet) hazır gelir; kalanı Brickognize'a sorulur. Ulaşılamazsa sete göre yerel eşleşme kullanılır; kararsız kalan sona, kullanıcıya bırakılır (tarama beklemez).
  const inSet = item => (coverageInventory?.items || []).some(row => partId(row) === partId(item));
  const ask = (image, number, qty = 1, booklet = null, near = null, konum = null, adaylar = []) => limited(async () => {
    if (stopping) return null;
    if (booklet) return {item: booklet, crop: image, items: [booklet], qty, konum, kesin: true};
    try {
      let {candidate, items} = await recognizeUntilVerified(image);
      // Brickognize parçayı tanır ama rengi sık karıştırır (beyazı açık gri sanır): kitapçığın listesinde aynı parça varsa rengi oradan gelir.
      const kitapta = candidate && [...(near ? [near] : []), ...adaylar].filter(a => partId(a) === partId(candidate) && Number(a.score) >= 40).sort((a, b) => b.score - a.score)[0];
      if (kitapta) candidate = {...candidate, ...kitapta};
      else if (near && Number(near.score) >= 80) candidate = null;   // çizim listedekinin neredeyse aynısı: başka bir parça tahmini sayılmaz
      // Brickognize setin listesinde olmayan bir numara verdiyse (aynı parçanın başka kodu) kitapçıktaki en yakın parça geçerlidir.
      if (near && !(candidate && inSet(candidate))) return {item: near, crop: image, items: [near, ...items], qty, konum};
      const listesiVar = (coverageInventory?.items || []).length > 0;
      if (candidate && (!listesiVar || inSet(candidate) && resolve(candidate))) return {item: candidate, crop: image, items, qty, konum};
      if (listesiVar ? items.length || adaylar.length : items.some(verified) || Number(items[0]?.score) >= 70) questions.push({image, items, adaylar, page: number, qty, konum});
      else skipped += 1;
    } catch {
      failed += 1;
      await (localParts ||= prepareLocalParts());
      const {items = []} = await api('/api/recognize-local', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({image, project: projectId})}).catch(() => ({}));
      const local = pickCandidate(items.slice(0, 1)) || near;
      if (local) return {item: local, crop: image, items, qty, konum};
    }
    return null;
  });

  function askCrop(picture, crop, number) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(crop.width));
    canvas.height = Math.max(1, Math.round(crop.height));
    canvas.getContext('2d').drawImage(picture, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
    return ask(canvas.toDataURL('image/png'), number);
  }

  // Adet, parçanın altındaki "2x" yazısıdır; sayfadaki kutularınki toplanır.
  // Ayrı ayrı okunan parçalarda (topla) aynı parça iki kez çizildiyse ikisi de sayılır; üst üste binen kırpıntılarda sayılmaz.
  function tally(seen, sightings, topla = false) {
    const inBox = new Map();
    for (const sighting of sightings) if (sighting) {
      const key = variantKey(sighting.item) + (sighting.kesin ? '' : '?');
      inBox.set(key, {...sighting, qty: topla ? sighting.qty + (inBox.get(key)?.qty || 0) : Math.max(sighting.qty, inBox.get(key)?.qty || 0),
        konum: Math.min(sighting.konum ?? Infinity, inBox.get(key)?.konum ?? Infinity)});
    }
    for (const [key, sighting] of inBox) seen.set(key, {...sighting, qty: (seen.get(key)?.qty || 0) + sighting.qty, konum: Math.min(sighting.konum, seen.get(key)?.konum ?? Infinity)});
    for (const sighting of inBox.values()) found += sighting.qty;
    progress();
    return inBox.size;
  }

  // Parçalara ayrılamayan kutular sayfa önizlemesinden kesilerek taranır.
  async function scanBoxes(picture, boxes, number, fine, seen) {
    if (!validationReady) throw Error('PDF parça kodları veya Rebrickable envanteri doğrulanamadı.');
    await Promise.all(boxes.map(async box => {
      const cells = cellsFor(box, fine);
      // A box's cells are independent crops; recognize them together.
      const sightings = await Promise.all(cells.map(cell => askCrop(picture, cell, number)));
      if (!tally(seen, sightings) && cells.length > 1) tally(seen, [await askCrop(picture, box, number)]);
    }));
  }

  // Bir sayfanın bütün parça kutuları. Listeye yazmaz.
  async function scanPage(number, fine) {
    let result;
    for (let deneme = 1; !result; deneme++) try { result = await api('/api/projects/' + projectId + '/page-parts/' + number); }
    catch (e) { if ((e.durum && ![502, 503, 504].includes(e.durum)) || deneme > 4) throw e; await new Promise(r => setTimeout(r, deneme * 2000)); }   // kısa bir kopma bütün taramayı düşürmesin
    const boxes = result.boxes || [], seen = new Map(), fallback = [];
    await Promise.all(boxes.map(async (entry, kutu) => {
      if (!entry.pieces.length) { fallback.push(entry.box); return; }
      tally(seen, await Promise.all(entry.pieces.map((piece, i) => ask(piece.image, number + 1, piece.qty, piece.found, piece.near, kutu * 100 + i, piece.adaylar))), true);
    }));
    if (fallback.length && !stopping) await scanBoxes(await imageForPage(number), fallback, number + 1, fine, seen);
    return {page: [number + 1, [...seen.values()]], boxes: boxes.length};
  }

  function seedCatalogue() {
    return (coverageInventory?.items || []).map(item => ({
      ...item, page: null, status: 'unknown',
      source: 'Rebrickable envanteri · PDF sayfası henüz bulunamadı',
    }));
  }

  // Parçanın listeye yazılacak hâli. Rengi setteki çeşitlerle bağdaşmıyorsa null.
  function resolve(item) {
    const variants = (coverageInventory?.items || []).filter(row => partId(row) === partId(item));
    const reference = variants.find(row => variantKey(row) === variantKey(item))
      || (variants.length === 1 ? variants[0] : null);
    // An unknown or conflicting color cannot assign a multi-color set variant.
    return variants.length && !reference ? null : {reference, details: reference || item};
  }

  function addLocations(rows, observations, number, source) {
    let added = 0;
    for (const item of observations) {
      const target = resolve(item);
      if (!target) continue;
      const {reference, details} = target;
      if (!reference && (coverageInventory?.items || []).length) continue;   // sette olmayan parça listeye girmez
      const matches = row => variantKey(row) === variantKey(details);
      const onPage = rows.filter(row => matches(row) && Number(row.page) === number);
      let remaining = quantity(item) - onPage.reduce((total, row) => total + quantity(row), 0);
      // konum: sayfadaki okuma sırası (kutu, sonra kutunun içindeki yer)
      const konum = Number.isFinite(item.konum) ? {konum: item.konum} : {};
      for (const row of onPage) if (row.konum == null) Object.assign(row, konum);
      if (remaining <= 0) continue;

      // Move existing quantities onto their detected page, retaining Var/Yok.
      for (const row of rows.slice()) {
        if (!matches(row) || Number(row.page) > 0 || !quantity(row)) continue;
        const moved = Math.min(remaining, quantity(row));
        const located = {...row, status: row.status && row.status !== 'unknown' ? row.status : window.kardesDurumu(row), qty: moved, page: number, ...konum, score: item.score, source,
          ...(item.catalog ? {catalog: item.catalog, match: item.match, bl_color: item.bl_color} : {})};
        if (moved === quantity(row)) rows[rows.indexOf(row)] = located;
        else {
          row.qty = quantity(row) - moved;
          rows.push(located);
        }
        added += moved;
        remaining -= moved;
        if (!remaining) break;
      }
      if (!remaining) continue;

      if (reference) {
        const total = rows.filter(matches).reduce((count, row) => count + quantity(row), 0);
        remaining = Math.min(remaining, Math.max(0, quantity(reference) - total));
      }
      if (remaining) {
        rows.push({...details, qty: remaining, page: number, ...konum, score: item.score, status: 'unknown', source});
        added += remaining;
      }
    }
    return added;
  }

  // Fotoğraftan gelen parçanın sayfası yoktur: listede varsa dokunulmaz, yoksa eklenir.
  function addLoose(rows, item, source) {
    const target = resolve(item);
    if (!target || rows.some(row => variantKey(row) === variantKey(target.details))) return 0;
    rows.push({...target.details, qty: 1, page: null, score: item.score, status: 'unknown', source});
    return 1;
  }

  function announce(item, page, crop, adaylar, added) {
    const color = resolve(item)?.details.color ?? item.color;
    window.dispatchEvent(new CustomEvent('parca-bulundu', {detail: {item: {...item, color, eklendi: added}, page, crop, adaylar}}));
  }

  window.addRecognizedPart = async (item, number, source, crop = null, items = [item], qty = 1, konum = null) => {
    let added = 0;
    await MB_KAYIT.uygula(current => {
      const rows = current.length ? current : seedCatalogue();
      added = number ? addLocations(rows, [{...item, qty, konum}], number, source) : addLoose(rows, item, source);
      return added || !current.length ? rows : current;
    });
    announce(item, number, crop, items, added);
    return added;
  };

  // "Var yap": fotoğraftaki parça listede zaten varsa, işareti yalnız kullanıcı koyar.
  const unmarked = (rows, item) => {
    const target = resolve(item);
    return target && rows.find(row => variantKey(row) === variantKey(target.details) && row.status !== 'found');
  };
  window.canMarkFound = item => !!unmarked(parts, item);
  window.markFound = item => MB_KAYIT.uygula(current => {
    const row = unmarked(current, item);
    if (row) row.status = 'found';
    return current;
  });

  // "Yanlış": tanımanın eklediği adet geri alınır. Setin parçası sayfasız satıra döner, sette olmayan silinir.
  window.removeRecognizedPart = (item, number, count) => MB_KAYIT.uygula(current => {
    const target = resolve(item);
    if (!target || !count) return current;
    const matches = row => variantKey(row) === variantKey(target.details);
    let left = count;
    for (const row of current.slice()) {
      if (!left || !matches(row) || (number ? Number(row.page) !== number : Number(row.page) > 0)) continue;
      const taken = Math.min(left, quantity(row));
      left -= taken;
      const loose = number && target.reference ? current.find(other => other !== row && matches(other) && !(Number(other.page) > 0)) : null;
      if (loose) loose.qty = quantity(loose) + taken;
      if (taken < quantity(row)) {
        row.qty = quantity(row) - taken;
        if (!loose && number && target.reference) current.push({...row, satir: undefined, sira: undefined, qty: taken, page: null});
      } else if (!loose && number && target.reference) row.page = null;
      else current.splice(current.indexOf(row), 1);
    }
    return current;
  });

  // Setin parça resimleri bir kez indirilir; Brickognize'a ulaşılamazsa tarama bunlarla sürer.
  async function prepareLocalParts() {
    try {
      let state = await api('/api/projects/' + projectId + '/local-parts');
      if (state.state === 'ready') return true;
      if (state.catalog === false) return false;
      if (state.state !== 'working') state = await api('/api/projects/' + projectId + '/local-parts', {method: 'POST'});
      while (state.state === 'working') {
        setScanProgress(`Setin parça resimleri hazırlanıyor · ${state.done || 0} / ${state.total || '?'}`);
        await new Promise(resolve => setTimeout(resolve, 700));
        state = await api('/api/projects/' + projectId + '/local-parts');
      }
      return state.state === 'ready';
    } catch { return false; }
  }

  // Kitapçığın listesinden gelen kesin eşleşmeler önce yazılır: setteki adedi yanlış bir tahmin kapmasın.
  const kesin = s => !!s.kesin;
  // Gözlemleri listeye yazar ve kabul edilen her parçayı duyurur. pages: [[sayfa, gözlemler]]
  let yazilan = new Map();   // bu taramada yazılan adet: sayfa|parça
  async function commit(pages, replace) {
    for (const [number, seen] of pages) for (const s of seen) { const h = resolve(s.item)?.details, k = number + '|' + variantKey(h || s.item); yazilan.set(k, (yazilan.get(k) || 0) + s.qty); }
    let results = [];
    await MB_KAYIT.uygula(current => {
      const rows = replace || !current.length ? seedCatalogue() : current;
      results = [];
      for (const once of [true, false]) for (const [number, seen] of pages) for (const sighting of seen) if (kesin(sighting) === once) {
        const added = addLocations(rows, [{...sighting.item, qty: sighting.qty, konum: sighting.konum}], number, 'PDF görüntüsü + parça kodu doğrulandı');
        results.push({...sighting, number, added});
      }
      return rows;
    });
    for (const r of results) announce(r.item, r.number, r.crop, r.items, r.added);
    return results.reduce((sum, r) => sum + r.added, 0);
  }

  // ---- Sorular: yalnız setin gerçek listesindeki parça ve renkler; adedi dolanlar elenir, belli olan sorulmadan yazılır.
  let gercek = {id: null, satirlar: []};
  async function gercekListe() {
    if (gercek.id !== projectId) gercek = {id: projectId, satirlar: (await api('/api/projects/' + projectId + '/kitap-liste')).items || []};
    return gercek.satirlar;
  }
  function adayla(soru, liste, bulunan) {
    const puanlar = new Map(), ekle = (satir, puan) => { const k = variantKey(satir), o = puanlar.get(k); puanlar.set(k, {satir, puan: o ? Math.max(o.puan, puan) + 20 : puan}); };
    for (const a of soru.adaylar || []) { const s = liste.find(r => variantKey(r) === variantKey(a)); if (s) ekle(s, Number(a.score) || 0); }
    // Tanımanın açık ara birincisi varken düşük puanlı öbür tahminler seçenek sayılmaz
    const gorulen = new Set(), enIyi = Math.max(0, ...(soru.items || []).map(i => Number(i.score) || 0));
    for (const it of soru.items || []) if ((Number(it.score) || 0) >= Math.max(30, enIyi - 30)) for (const s of liste) if (partId(s) === partId(it) && !gorulen.has(variantKey(s))) {
      gorulen.add(variantKey(s));
      const ayni = colorKey(s.color) === colorKey(it.color);
      if (!ayni && liste.some(r => partId(r) === partId(it) && colorKey(r.color) === colorKey(it.color))) continue;   // renk listede tutuyorsa öbür renkler elenir
      ekle(s, (Number(it.result ?? it.score) || 0) - (ayni ? 0 : 25));
    }
    return [...puanlar.entries()].map(([k, {satir, puan}]) => ({...satir, qty: undefined, listede: quantity(satir), kalan: quantity(satir) - (bulunan.get(k) || 0), puan}))
      .sort((a, b) => b.puan - a.puan);
  }
  const bulunanlar = () => { const m = new Map(); for (const p of parts) if (Number(p.page) > 0) m.set(variantKey(p), (m.get(variantKey(p)) || 0) + quantity(p)); return m; };
  // Döner: {kabul: [[sayfa, gözlemler]], sor: [sorular]}
  async function ele(sorular) {
    const liste = await gercekListe(); if (!liste.length) return {kabul: [], sor: sorular};
    const bulunan = bulunanlar(), sayfada = new Map(), kabul = [], bekleyen = [], sor = [], olasi = {};
    const karar = soru => {
      const hepsi = adayla(soru, liste, bulunan), acik = hepsi.filter(a => a.kalan > 0);
      if (acik[0]?.puan >= 30 && acik[0].puan < 50) olasi[parcaAnahtari(acik[0])] ||= soru.page;   // sorulmayacak kadar belirsiz: listede "Belki sayfa N" diye durur
      if (!acik.length || acik[0].puan < 50) return {bitti: true};   // hiçbiri benzemiyor: kutudaki yazı ya da ok; ya da adayların hepsi zaten bulundu: eklenecek bir şey yok
      const [bir, iki] = acik;
      return {acik, fark: bir.puan - (iki?.puan ?? 0), net: bir.puan >= 60 && (!iki || bir.puan - iki.puan >= 12)};
    };
    for (const soru of sorular) bekleyen.push({soru, k: karar(soru)});
    // En belli olandan başlanır; her kabul öbürlerinin seçeneklerini azaltır
    for (;;) {
      const i = bekleyen.reduce((en, x, i) => x.k.net && (en < 0 || x.k.fark > bekleyen[en].k.fark) ? i : en, -1);
      if (i < 0) break;
      const {soru, k} = bekleyen.splice(i, 1)[0], a = k.acik[0];
      bulunan.set(variantKey(a), (bulunan.get(variantKey(a)) || 0) + soru.qty);
      // addLocations sayfadaki toplam adedi ister: o sayfada zaten bulunanlara eklenir
      const yer = soru.page + '|' + variantKey(a), once = sayfada.get(yer) ?? (yazilan.get(yer) || 0);   // önceki taramadan ya da elle konandan değil: o adet aynı çizimdir
      sayfada.set(yer, once + soru.qty);
      kabul.push([soru.page, [{item: {...a, score: Math.min(99, a.puan)}, crop: soru.image, items: k.acik, qty: once + soru.qty, konum: soru.konum}]]);
      for (const x of bekleyen) x.k = karar(x.soru);
    }
    // Aynı resim bir kez sorulur, cevap hepsine yazılır
    for (const {soru, k} of bekleyen) if (!k.bitti) {
      const es = sor.find(s => s.image === soru.image);
      if (es) es.esler.push(soru); else sor.push({...soru, hazir: k.acik.slice(0, 3), esler: []});
    }
    window.olasiYaz(projectId, olasi, new Set(sorular.map(s => s.page)));
    return {kabul, sor};
  }
  // Elle seçilen alan ve "Yanlış": aynı liste, ama kararı kullanıcı verir
  window.soruAdaylari = async soru => { const liste = await gercekListe(); return liste.length ? adayla(soru, liste, bulunanlar()).slice(0, 3) : null; };

  // Bitiş çubuğu; sekme arkadaysa ve izin varsa tarayıcı bildirimi.
  function report(text) {
    const project = projectId;
    if (!document.hidden && document.querySelector('#projectView').offsetParent) return window.taramaBildir('');   // sonuç zaten ekranda: baştaki çubuk kalkar
    window.taramaBildir(text, [['Listeyi aç', () => {
      if (projectId !== project) return;
      window.sayfaAc?.('kutuphane');
    }]]);
    if (document.hidden && window.Notification?.permission === 'granted') {
      try { new Notification('MissingBrick', {body: Dil.cevir(text)}); } catch {}
    }
  }

  function announceStart(seconds) {
    const buttons = window.Notification?.permission === 'default'
      ? [['Haber ver', button => { button.remove(); Notification.requestPermission(); }]] : [];
    window.taramaBildir(`Tarama yaklaşık ${minuteText(seconds).slice(1)} sürer. Başka sayfaya geçebilirsin, bitince haber veririm.`, buttons);
  }

  async function scanPages(numbers, {replace = false, fine = false} = {}) {
    const wasBusy = isBusy, long = numbers.length > 1;
    busy(true);
    try {
      setScanProgress('PDF taraması başlıyor…');
      questions = []; yazilan = new Map(); failed = 0; skipped = 0; found = 0; stopping = false; ratio = 0; secondsLeft = localParts = null;
      scanning = true;
      stopButton.hidden = stopButton.disabled = false;
      const estimate = numbers.length * pageSeconds();
      document.querySelector('.tarama-cubuk').hidden = true;
      if (estimate > 60) announceStart(estimate);
      if (!inventoryReady) await loadCoverage();
      if (!validationReady) await loadValidationParts();

      let scannedBoxes = 0, added = 0, done = 0, next = 0, error = null;
      const pending = [], sonra = [], active = [], started = Date.now();
      let written = started;
      secondsLeft = () => (numbers.length - done) * (done ? (Date.now() - started) / 1000 / done : pageSeconds());
      // Sıradaki sayfa ve sonraki 2'si birlikte hazırlanır.
      const fill = () => {
        while (!stopping && active.length < 3 && next < numbers.length) {
          const number = numbers[next++], task = scanPage(number, fine);
          task.catch(() => {});
          active.push({number, task});
        }
      };
      try {
        for (fill(); active.length; fill()) {
          progressLabel = `Sayfa ${active[0].number + 1} / ${pages}`; sayfayiGoster(active[0].number);
          progress();
          const result = await active[0].task;
          active.shift();
          done += 1; ratio = done / numbers.length;
          scannedBoxes += result.boxes;
          if (result.boxes) pending.push(result.page);
          // Liste sayfa sırasıyla, toplu yazılır; sıfırlamada yalnız tarama bitince değişir.
          // Kitapçıkta parça listesi varsa tahminler en sona kalır.
          if (!replace && pending.at(-1)?.[1].some(kesin)) { const [n, s] = pending.pop(); pending.push([n, s.filter(kesin)]); if (!s.every(kesin)) sonra.push([n, s.filter(x => !kesin(x))]); }
          if (!replace && pending.length && (pending.length >= 5 || Date.now() - written >= 3000)) {
            added += await commit(pending.splice(0), false);
            written = Date.now();
          }
        }
      } catch (problem) {
        error = problem;
        stopping = true;
      }
      // Hata olduysa yoldaki sayfalar beklenir; bitenler de yazılır.
      for (const rest of await Promise.allSettled(active.map(entry => entry.task))) {
        if (rest.status === 'fulfilled' && rest.value.boxes) pending.push(rest.value.page);
      }
      if (replace && (error || stopping)) throw error || Error('Tarama durduruldu; liste değiştirilmedi.');
      pending.push(...sonra);
      // Bütün kitapçık tarandı ve tek kutu çıkmadı: liste yerinde açıkça yazılır (parts-table.js)
      if (scannedBoxes) window.kutusuzYaz(projectId, false);
      else if (numbers.length === pages && !stopping && !error) window.kutusuzYaz(projectId, true);
      if (pending.length || !error) added += await commit(pending, replace);
      if (error) throw error;

      if (long && (done === numbers.length || done >= 3)) {
        try { localStorage.setItem('missingbrick.sayfaSn', String((Date.now() - started) / 1000 / done)); } catch {}
      }
      if (questions.length) {
        const {kabul, sor} = await ele(questions);
        if (kabul.length) added += await commit(kabul, false);
        questions = sor;
      }
      if (long && !error && !stopping) { const f = await figurleriBul(); added += f.added; failed += f.hatali; }
      questions.sort((a, b) => a.page - b.page);
      renderParts();
      const located = parts.reduce((sum, row) => sum + (Number(row.page) > 0 ? quantity(row) : 0), 0);
      setScanProgress(`Tarama ${stopping ? 'durduruldu' : 'tamamlandı'} · ${scannedBoxes} kutu · ${added} yeni eşleşme · ${located} parça sayfasıyla eşleşti` + (questions.length ? ` · ${questions.length} parçayı sen seç` : '') + (skipped ? ` · ${skipped} atlandı` : '') + (failed ? ` · ${failed} parçada Brickognize'a ulaşılamadı` : ''));
      if (long) report(`Tarama ${stopping ? 'durduruldu' : 'bitti'} · ${located} parça sayfasıyla bulundu` + (questions.length ? ` · ${questions.length} sorulacak` : ''));
      if (questions.length) window.askCandidate(questions);
    } catch (problem) {
      if (long) report('Tarama tamamlanamadı: ' + problem.message);
      throw problem;
    } finally {
      scanning = false;
      stopButton.hidden = true;
      busy(wasBusy);
    }
  }

  /** Figürler parça kutusuz çizilir: hazır figür sayfada tanınınca bütün parçaları o sayfaya yazılır. Hepsi bulununca durur. */
  async function figurleriBul() {
    const id = projectId, figurler = await api(`/api/projects/${id}/figurler`).catch(() => []); if (!figurler.length) return {added: 0, hatali: 0};
    window.figurler = {id, liste: figurler};
    const yerli = p => [parts, ...window.kardesler.filter(k => k.id !== id).map(k => k.parts)].flat().reduce((t, r) => t + (Number(r.page) > 0 && variantKey(r) === variantKey(p) ? quantity(r) : 0), 0);
    const kalan = new Map(figurler.filter(f => f.parcalar.some(p => yerli(p) < p.qty)).map(f => [f.no, f])); let next = 0, added = 0, hatali = 0, ust = 0;
    await Promise.all([0, 1, 2].map(async () => {
      while (kalan.size && next < pages && !stopping) {
        const number = next++; setScanProgress(`Figürler aranıyor · sayfa ${number + 1} / ${pages} · ${figurler.length - kalan.size} / ${figurler.length} figür`);
        const {bulunan, hata} = await api(`/api/projects/${id}/figurler/${number}`).catch(() => ({bulunan: [], hata: true}));
        if (!hata) ust = 0; else if (hatali++, ++ust >= 5) next = pages;   // tanıma hizmeti kesik: kalan sayfalar boşuna denenmez
        for (const no of bulunan) {
          const f = kalan.get(no); if (!f || projectId !== id) continue; kalan.delete(no);
          await MB_KAYIT.uygula(rows => {
            for (const p of f.parcalar) added += addLocations(rows, [{...p, qty: p.qty + rows.reduce((t, r) => t + (Number(r.page) === number + 1 && variantKey(r) === variantKey(p) && r.source?.startsWith('Figür · ') && r.source !== 'Figür · ' + f.ad ? quantity(r) : 0), 0)}], number + 1, 'Figür · ' + f.ad);
            return rows;
          });
        }
      }
    }));
    return {added, hatali};
  }

  function bindScan(id, run) {
    $(id).onclick = async () => {
      if (isBusy || !projectId) return;
      try { await run(); }
      catch (error) { setScanProgress('Tarama hatası: ' + error.message); }
    };
  }
  // Yarım kalan tarama (uygulama kapandı, bağlantı koptu) set yeniden açılınca baştan sürer; bulunanlar iki kez yazılmaz
  const YARIM = 'missingbrick.yarim', yarimlar = () => { try { return JSON.parse(localStorage.getItem(YARIM)) || []; } catch { return []; } };
  const yarimYaz = (id, var_) => { try { localStorage.setItem(YARIM, JSON.stringify([...yarimlar().filter(x => x !== id), ...(var_ ? [id] : [])].slice(-20))); } catch {} };
  window.yarimMi = id => yarimlar().includes(id);
  // Bütün kitapçık taranınca, kullanıcı hâlâ Tara'daysa listesi açılır
  window.scanAllProjectPages = async options => {
    const id = projectId, kilit = await navigator.wakeLock?.request('screen').catch(() => null);   // telefonun ekranı kapanırsa tarama durur
    if (!options?.replace) yarimYaz(id, true);
    let sonuc; try { sonuc = await scanPages(Array.from({length: pages}, (_, number) => number), options); yarimYaz(id, false); } finally { kilit?.release().catch(() => {}); }
    if (projectId !== id || stopping || window.kutusuzMu(id)) return sonuc;   // okunamadıysa yazı görünsün, başka kitapçığa geçilmez
    window.listeSayfasi();
    // Bu kitapçık bitti: setin hiç taranmamış sonraki kitapçığına geçilir, taraması kendiliğinden başlar
    const sonraki = window.komsuKitap(1), k = sonraki && window.kardesler.find(k => k.id === sonraki.id);
    if (k && !k.parts.length && !window.kutusuzMu(k.id) && !sonraki.pdf_gone && document.querySelector('#modal').classList.contains('hidden')) setTimeout(() => { if (projectId === id) setAc(sonraki); });
    return sonuc;
  };
  bindScan('#scan', () => scanPages([page], {fine: true}));
  bindScan('#partBoxesScan', () => scanPages([page]));
  bindScan('#allPagesScan', () => window.scanAllProjectPages());
})();
