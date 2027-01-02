const $=s=>document.querySelector(s);let pages=0,page=0,start=null,box=null,selectedImage=null,allowedParts=new Set(),lastPageParts=new Set(),validationReady=false,inventoryReady=false;let parts=[]; let projectId=null, projectName='', activeSet=null, projectBytes=0;
let isBusy=false;
const verified=p=>{const id=String(p?.id||'').toLowerCase();return allowedParts.has(id)||lastPageParts.has(id)};
const colorKey=value=>String(value||'').toLowerCase().replaceAll('grey','gray').replace(/[^a-z0-9]/g,'');
// Brickognize ilk bakışta emin olunacak sonuç vermezse resim hafif yakınlaştırılıp bir kez daha sorulur.
function closerCrop(data) {
  return new Promise((resolve, reject) => {
    const picture = new Image();
    picture.onerror = reject;
    picture.onload = () => {
      const crop = .92, x = (picture.width - picture.width * crop) / 2, y = (picture.height - picture.height * crop) / 2;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(180, Math.round(picture.width * 1.6));
      canvas.height = Math.max(180, Math.round(picture.height * 1.6));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(picture, x, y, picture.width * crop, picture.height * crop, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/png'));
    };
    picture.src = data;
  });
}
// Tek seçim kuralı: en yüksek aday kabul edilir (setin listesi varsa settekilerin en yükseği). Yalnız puanı ya da resim benzerliği çok düşükse null döner ve sorulur.
function pickCandidate(items, type = 'part') {
  const pool = type === 'part' && allowedParts.size ? (items || []).filter(verified) : items || [];
  const best = pool.reduce((a, b) => !a || Number(b.result ?? b.score) > Number(a.result ?? a.score) ? b : a, null);
  return best && Number(best.score) >= 40 && (best.match == null || Number(best.match) >= 35) ? best : null;
}
async function recognizeUntilVerified(data) {
  const items = await recognize(data);
  const candidate = pickCandidate(items);
  if (candidate) return {candidate, items};
  const again = await recognize(await closerCrop(data));
  const second = pickCandidate(again);
  return {candidate: second, items: second || !items.length ? again : items};
}
let catalogTimer = 0;
let catalogStatusBusy = false, catalogActionBusy = false, catalogRevision = 0;
function disableCatalogActions(disabled) {
  for (const id of ['menuCheck', 'menuUpdate']) $('#' + id).disabled = disabled;
}
async function catalogStatus() {
  clearTimeout(catalogTimer);
  if (document.hidden || catalogActionBusy) return;
  if (catalogStatusBusy) {
    catalogTimer = setTimeout(catalogStatus, 1200);
    return;
  }
  catalogStatusBusy = true;
  const revision = catalogRevision;
  try {
    const state = await api('/api/catalog/status');
    if (revision !== catalogRevision) return;
    const updating = state.state === 'updating';
    disableCatalogActions(updating);
    if (updating) {
      $('#catalogStatus').textContent = `${state.message} (${state.progress}%)`;
      catalogTimer = setTimeout(catalogStatus, 1200);
    } else if (['done', 'error'].includes(state.state) && state.message) {
      $('#catalogStatus').textContent = state.message;
    } else {
      const stamp = state.last_updated ? new Date(state.last_updated).toLocaleDateString('tr-TR') : 'tarih bilgisi yok';
      $('#catalogStatus').textContent = state.local_exists
        ? `Son güncelleme: ${stamp}${state.needs_update ? ' · güncelleme isteğe bağlı' : ''}`
        : 'Yerel katalog yok · menüden indirebilirsin';
    }
  } catch (error) {
    if (revision === catalogRevision) {
      disableCatalogActions(false);
      $('#catalogStatus').textContent = 'Katalog durumu okunamadı: ' + error.message;
    }
  } finally {
    catalogStatusBusy = false;
  }
}
async function runCatalogAction(action) {
  if (catalogActionBusy) return;
  const update = action === 'update';
  let updating = false;
  catalogActionBusy = true;
  catalogRevision++;
  clearTimeout(catalogTimer);
  disableCatalogActions(true);
  $('#catalogStatus').textContent = update ? 'Katalog güncellemesi başlatılıyor…' : 'Katalog kontrol ediliyor…';
  try {
    const result = await api('/api/catalog/' + action, {method:'POST'});
    if (!(update ? result.started : result.ok)) throw new Error(result.error || 'İşlem tamamlanamadı.');
    updating = update;
    $('#catalogStatus').textContent = updating ? 'Katalog güncellemesi başladı.'
      : result.update_available ? 'Güncelleme hazır.' : 'Rebrickable katalog kontrol edildi.';
  } catch (error) {
    $('#catalogStatus').textContent = (update ? 'Güncelleme başlatılamadı: ' : 'Katalog kontrol edilemedi: ') + error.message;
  } finally {
    catalogActionBusy = false;
    disableCatalogActions(updating);
    if (updating) catalogTimer = setTimeout(catalogStatus, 1200);
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) catalogStatus(); });
$('#menuCheck').onclick = () => runCatalogAction('check');
$('#menuUpdate').onclick = () => runCatalogAction('update');
catalogStatus();
$('#testRecognition').onclick = async event => {
  const button = event.currentTarget;
  const status = $('#recognitionStatus');
  button.disabled = true;
  status.removeAttribute('data-result');
  status.textContent = 'Brickognize bağlantısı kontrol ediliyor…';
  try {
    const result = await api('/api/brickognize/status');
    if (!result.ok) throw new Error(result.error || 'Hizmet yanıt vermedi.');
    status.dataset.result = 'success';
    status.textContent = 'Brickognize bağlantısı başarılı.';
  } catch (error) {
    status.dataset.result = 'error';
    status.textContent = 'Brickognize bağlantı hatası: ' + error.message;
  } finally {
    button.disabled = false;
  }
};
const image=$('#pdfImage'),stage=$('#stage');
async function loadValidationParts() {
  const requested = projectId;
  if (!requested) return null;
  const out = await api('/api/projects/' + requested + '/crosscheck', {method:'POST'});
  if (projectId !== requested) return null;
  lastPageParts = new Set((out.instruction_parts || []).map(value => String(value).toLowerCase()));
  for (const value of out.rebrickable_parts || []) allowedParts.add(String(value).toLowerCase());
  validationReady = allowedParts.size > 0 || lastPageParts.size > 0;
  return out;
}
const crosscheckButton=document.createElement('button'); crosscheckButton.textContent='Kodları doğrula'; crosscheckButton.type='button'; crosscheckButton.onclick=async()=>{if(!projectId)return;crosscheckButton.disabled=true;try{const out=await loadValidationParts();if(!out)return;renderParts();$('#hint').textContent=`Son ${out.scanned_pages} sayfa ve Rebrickable hazır: ${allowedParts.size+lastPageParts.size} doğrulama kodu.`}catch(e){$('#hint').textContent='Eşleştirme yapılamadı: '+e.message}finally{crosscheckButton.disabled=false}}; $('#digerMenu')?.prepend(crosscheckButton);
// Validation checks codes; personal Var/Yok choices are never inferred or auto-saved.
/** Ekrandaki listeyi gösterir ve değişen satırları kaydeder (kayit.js). Hata orada gösterilir; bekleyen çağıran da hatayı alır. */
function save() {
  renderParts();
  return MB_KAYIT.kaydet();
}
function renderParts(){renderPartsTable()}
window.removePart=i=>{
  parts.splice(i,1);
  selectedRows=new Set([...selectedRows].filter(index=>index!==i).map(index=>index>i?index-1:index));
  rowAnchor=rowCursor=-1;
  save();
};renderParts();
// Aynı dosya, bağlantı kesildikten sonra yeniden seçilirse aynı istek numarasıyla gider: iki kez eklenmez.
let lastUpload = null;
/** fetch yüklemenin ilerlemesini vermez: 100 MB'lık kitapçık telefondan dakikalar sürebilir. */
const gonderYuzdeli = (adres, govde, ilerle) => new Promise((tamam, hata) => {
  const x = new XMLHttpRequest(); x.open('POST', adres); x.setRequestHeader('X-Alachem', '1');
  x.upload.onprogress = e => { if (e.lengthComputable) ilerle(Math.floor(e.loaded * 100 / e.total)); };
  x.onload = () => { try { tamam({ok: x.status >= 200 && x.status < 300, status: x.status, data: JSON.parse(x.responseText)}); } catch (e) { hata(e); } };
  x.onerror = x.onabort = () => hata(Error('bağlantı')); x.send(govde);
});
async function uploadPdf(file, setNum, ilerle = () => {}) {
  const key = [file.name, file.size, file.lastModified, setNum || ''].join('|');
  if (lastUpload?.key !== key) lastUpload = {key, istek: MissingBrickKayit.yeniNo(), yine: false};
  for (let attempt = 1; ; attempt++) {
    const body = new FormData();
    body.append('pdf', file); body.append('istek', lastUpload.istek);
    if (setNum) body.append('set_num', setNum);
    if (lastUpload.yine) body.append('yine', '1');
    let response, data;
    try { response = await gonderYuzdeli('/api/projects', body, ilerle); data = response.data; }
    catch { if (attempt < 3) { await new Promise(resolve => setTimeout(resolve, 1500)); continue; } throw Error('Sunucuya ulaşılamadı. Aynı dosyayı yeniden seçebilirsin; iki kez eklenmez.'); }
    if (response.ok) { lastUpload = null; return data; }
    if (response.status === 409 && data.mevcut && !lastUpload.yine) {
      if (!confirm(`Bu PDF kütüphanende zaten var: ${data.mevcut.name}\n\nİkinci bir kopya eklensin mi?`)) { lastUpload = null; return null; }
      lastUpload = {key, istek: MissingBrickKayit.yeniNo(), yine: true}; continue;
    }
    lastUpload = null;
    throw Error(data.error || 'PDF eklenemedi');
  }
}
$('#file').onchange = event => {
  const files = [...event.target.files], setNum = window.MB_SECILEN_SET;
  window.MB_SECILEN_SET = null;
  if (files.length) window.pdfEkle(files, setNum);
};
/** Kitapçıkları sırayla kütüphaneye ekler, ilkini açar; tarama orada kendiliğinden başlar (project-menu.js). acma: yalnız ekler. Eklenenlerin kimlikleri döner. */
window.pdfEkle = async (files, setNum, acma) => {
  if (isBusy) return [];
  const yeni = [];
  busy(true);
  try {
    await MB_KAYIT.bitir();
    for (const [i, file] of files.entries()) {
      const ad = files.length > 1 ? `${i + 1}. kitapçık (${files.length} tane)` : 'Kitapçık'; setScanProgress(ad + ' ekleniyor…');
      const result = await uploadPdf(file, setNum, y => setScanProgress(y < 100 ? `${ad} yükleniyor: %${y}` : `${ad} yüklendi, açılıyor…`));
      if (result) yeni.push(result.id);
    }
    setScanProgress(yeni.length ? `${yeni.length} kitapçık eklendi.` : 'Eklenmedi; setini kartından açabilirsin.');
  } catch (error) {
    setScanProgress('PDF eklenemedi: ' + error.message);
    if (acma) throw error;
  } finally {
    librarySearch.value = '';
    await refreshProjects().catch(() => {});
    $('#file').value = '';
    busy(false);
  }
  if (!acma) window.yeniKitapcikAc(yeni[0]);
  return yeni;
};
window.yeniKitapcikAc = id => { const p = libraryProjects.find(p => p.id === id); if (p) setAc(p); };
function showPage(){start=null;selectedImage=null;if(box){box.remove();box=null}document.querySelectorAll('.autoBox,.focusMask').forEach(el=>el.remove());const hazir=()=>{$('#empty').style.display='none';image.style.display=kitapcikYok?'none':'block';$('#page').textContent=`Sayfa ${page+1} / ${pages}`;sayfaDugmeleri();for(const id of ['#scan','#partBoxesScan','#allPagesScan'])$(id).disabled=isBusy||kitapcikYok;if(!isBusy)$('#hint').textContent='Bir parçayı elle taramak için çevresini çiz.'};image.onload=hazir;window.sayfaIsaretle?.(true);if(kitapcikYok){hazir();return;}image.src=`/pages/${page}?project=${projectId}&v=${Date.now()}`;}
// Kitapçığın sonunda ileri, öbür kitapçığa geçer; başında geri, öncekinin sonuna
function sayfaDugmeleri() {
  for (const [id, uc, yon] of [['#prev', page === 0, -1], ['#next', page === pages - 1, 1]]) {
    const k = uc && window.komsuKitap?.(yon); $(id).disabled = isBusy || (uc && !k); $(id).title = k ? `${yon > 0 ? 'Sonraki' : 'Önceki'} kitapçığa geç` : '';
  }
}
const cevir = yon => { window.bekleyeniBirak(); if (yon < 0 ? page > 0 : page < pages - 1) { page += yon; showPage(); return; } const k = window.komsuKitap(yon); if (k) setAc(k, yon < 0 ? 'son' : 'ilk'); };
$('#prev').onclick = () => cevir(-1); $('#next').onclick = () => cevir(1);
function imagePoint(event, rect) {
  return {
    x: Math.min(rect.width, Math.max(0, event.clientX - rect.left)),
    y: Math.min(rect.height, Math.max(0, event.clientY - rect.top))
  };
}
function selectionRect(event, rect) {
  const end = imagePoint(event, rect);
  return {
    x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y)
  };
}
stage.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !event.isPrimary || isBusy || !projectId || !image.complete || event.target !== image) return;
  event.preventDefault();
  box?.remove();
  start = imagePoint(event, image.getBoundingClientRect());
  box = document.createElement('div');
  box.id = 'selection';
  stage.append(box);
  stage.setPointerCapture(event.pointerId);
});
stage.addEventListener('pointermove', event => {
  if (!start || !event.isPrimary) return;
  const imageRect = image.getBoundingClientRect();
  const stageRect = stage.getBoundingClientRect();
  const area = selectionRect(event, imageRect);
  Object.assign(box.style, {
    left: (imageRect.left - stageRect.left + area.x) + 'px',
    top: (imageRect.top - stageRect.top + area.y) + 'px',
    width: area.width + 'px', height: area.height + 'px'
  });
});
stage.addEventListener('pointercancel', event => {
  if (!start || !event.isPrimary) return;
  start = null;
  box.remove();
  box = null;
});
stage.addEventListener('pointerup', async event => {
  if (!start || !event.isPrimary) return;
  const rect = image.getBoundingClientRect();
  const area = selectionRect(event, rect);
  start = null;
  if (area.width < 12 || area.height < 12) {
    box.remove();
    box = null;
    return;
  }
  const sx = image.naturalWidth / rect.width, sy = image.naturalHeight / rect.height;
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1600 / Math.max(area.width * sx, area.height * sy));
  canvas.width = Math.max(1, Math.round(area.width * sx * scale));
  canvas.height = Math.max(1, Math.round(area.height * sy * scale));
  canvas.getContext('2d').drawImage(image, area.x * sx, area.y * sy, area.width * sx, area.height * sy,
    0, 0, canvas.width, canvas.height);
  selectedImage = canvas.toDataURL('image/png');
  await scanSelection();
});
async function scanSelection() {
  if (!selectedImage || isBusy) return;
  await scanSingle(selectedImage, $('#scanType').value, page + 1);
}
// Tek görsel: seçili alan (number = sayfa) ya da fotoğraf (number = null).
async function scanSingle(data, type, number) {
  busy(true);
  try {
    setScanProgress(number ? 'Seçili alan taranıyor…' : 'Fotoğraf taranıyor…');
    if (!inventoryReady) await loadCoverage();
    if (!validationReady) await loadValidationParts();
    const result = type === 'part' ? await recognizeUntilVerified(data) : {items: await recognize(data, type)};
    const items = result.items, best = type === 'part' ? result.candidate : pickCandidate(items, type);
    if (!items.length) { setScanProgress(number ? 'Bu alanda tanınan bir şey yok. Parçayı daha yakından seç.' : 'Fotoğrafta tanınan bir şey yok. Parçayı düz zeminde, yakından çek.'); return; }
    if (best) {
      const added = await window.addRecognizedPart(best, number, number ? 'Brickognize · katalog resmiyle doğrulandı' : 'Brickognize · fotoğraftan', data, items);
      setScanProgress(`${best.id} ${best.name || ''} · %${best.match ?? best.score} aynı · ` + (added ? 'listeye eklendi.' : 'zaten listede.'));
      return;
    }
    setScanProgress('Emin olunamadı, doğru olanı sen seç.');
    window.askCandidate([{image: data, items, page: number}]);
  } catch (error) {
    setScanProgress('Tarama hatası: ' + error.message);
  } finally {
    busy(false);
  }
}
// Telefonda kamera, bilgisayarda dosya seçici: tek parçanın fotoğrafı açık projenin listesine eklenir.
const cameraInput = document.createElement('input');
cameraInput.type = 'file';
cameraInput.accept = 'image/*';
cameraInput.setAttribute('capture', 'environment');
cameraInput.hidden = true;
const cameraButton = document.createElement('button');
cameraButton.type = 'button';
cameraButton.textContent = 'Fotoğrafla parça tara';
cameraButton.onclick = () => window.tekParcaTara();
document.body.append(cameraInput);
$('.tarama-tur').append(cameraButton);
window.tekParcaTara = () => {
  if (isBusy) return;
  if (!projectId) { setScanProgress('Önce bir set aç, sonra parçanın fotoğrafını çek.'); return; }
  cameraInput.value = '';
  cameraInput.click();
};
function readPhoto(file) {
  return new Promise((resolve, reject) => {
    const fail = () => reject(Error('Fotoğraf okunamadı.'));
    const reader = new FileReader(), picture = new Image();
    reader.onerror = picture.onerror = fail;
    reader.onload = () => { picture.src = reader.result; };
    picture.onload = () => {
      const scale = Math.min(1, 1000 / Math.max(picture.width, picture.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(picture.width * scale));
      canvas.height = Math.max(1, Math.round(picture.height * scale));
      canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', .92));
    };
    reader.readAsDataURL(file);
  });
}
cameraInput.onchange = async () => {
  const file = cameraInput.files[0];
  if (!file || !projectId || isBusy) return;
  try { await scanSingle(await readPhoto(file), 'part', null); }
  catch (error) { setScanProgress('Tarama hatası: ' + error.message); }
};
function imageForPage(number) {
  return new Promise((resolve, reject) => {
    const picture = new Image();
    picture.onload = () => resolve(picture);
    picture.onerror = () => reject(Error(`PDF sayfası ${number + 1} açılamadı.`));
    picture.src = `/pages/${number}?project=${projectId}`;
  });
}
async function recognize(data, type = 'part') {
  const out = await api('/api/recognize', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({image: data, type, project: projectId})});
  return out.items || [];
}
// Bütün resimler sunucudan gelir; renk bilinmiyorsa 0.
function partImageSource(part) {
  return /^\/api\/katalog-resim\/[PMS]\/\d+\//.test(part.catalog || '') ? part.catalog : `/api/katalog-resim/P/${Number(part.bl_color) || 0}/${encodeURIComponent(part.id)}`;
}
$('#export').onclick = () => {
  const rows = [['part_no','part_name','color','quantity','instruction_page','confidence','source','status'],
    ...parts.map(part => [part, window.gorunenAdet(part)]).filter(([, adet]) => adet > 0).map(([part, adet]) => [part.id,part.name,part.color,adet,part.page,part.score,part.source,Dil.cevir({found:'Var',missing:'Eksik'}[part.status] || 'Bakılmadı')])];
  csvIndir('missingbrick-parca-listesi.csv', rows);
};
function csvIndir(dosya, rows, bas = '') {
  const csv = bas + rows.map((row, sira) => row.map(value => {
    let cell = String(sira ? value ?? '' : Dil.cevir(value));
    if (typeof value === 'string' && /^[\t\r\n]|^\s*[=+\-@＝＋－＠]/u.test(cell)) cell = "'" + cell;
    return '"' + cell.replaceAll('"', '""') + '"';
  }).join(',')).join('\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
  link.download = dosya;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
async function api(url, options){const response=await fetch(url,options), data=await response.json();if(!response.ok)throw Object.assign(Error(data.error||'İşlem tamamlanamadı'),{durum:response.status});return data}
function busy(value) {
  isBusy = value;
  if (!value) { window.taraCiz?.(null); window.taramaSayfasiBirak?.(); }
  document.querySelectorAll('.page-jump').forEach(button => button.disabled = value || button.textContent === '—');
  document.querySelectorAll('[data-pick-pdf], .library-card, #libraryBack').forEach(button => button.disabled = value);
  $('#file').disabled = value;
  $('.inventory-body').inert = value;
  for (const id of ['prev','next','partBoxesScan','allPagesScan','scan']) {
    $('#' + id).disabled = value || !projectId;
  }
  if (projectId) sayfaDugmeleri();
}
async function openProject(id, withInventory = true) {
  await MB_KAYIT.bitir();
  const kayit = libraryProjects.find(p => p.id === id), oteki = kayit ? setKitapciklari(kayit).filter(k => k.id !== id) : [];
  if (kayit?.set_num) MB_KITAPCIK.lego(kayit.set_num).then(() => window.dispatchEvent(new CustomEvent('mb-kitapcik', {detail: {set: kayit.set_num}})));   // açılış aramayı beklemez
  const [record, ...kardes] = await Promise.all([...[id, ...oteki.map(k => k.id)].map(no => api('/api/projects/' + no))]);
  window.kardesler = kardes.map(k => ({id: k.id, pages: k.pages, parts: k.parts}));
  projectId = record.id;
  projectName = record.name;
  window.dispatchEvent(new CustomEvent('missingbrick-project',{detail:{id:String(record.id),label:record.name}}));
  activeSet = record.set_num;
  projectBytes = record.pdf_bytes || 0;
  api('/api/projects/' + id + '/figurler').then(liste => { if (projectId !== record.id || !liste.length) return; window.figurler = {id: record.id, liste}; renderPartsTable(); }, () => {});
  if (!record.pdf_gone) api('/api/projects/' + id + '/tekrar').then(liste => { if (projectId !== record.id || !liste.length) return; window.tekrarlar = {id: record.id, liste}; renderPartsTable(); }, () => {});   // yalnız başlıktaki not; gelmezse liste yine çalışır
  const draft = MB_KAYIT.ac(record);   // önceki oturumdan kalan taslak varsa record.parts'a işlenir
  parts = record.parts;
  pages = record.pages;
  page = record.page || 0;
  selectedImage = null;
  coverageInventory = null;
  allowedParts = new Set();
  lastPageParts = new Set();
  validationReady = inventoryReady = false;
  $('#modal').classList.add('hidden');
  $('#fileName').textContent = record.name;
  const kart = libraryProjects.find(p => p.id === record.id);
  $('#projectMeta').textContent = [activeSet ? activeSet.replace(/-1$/, '') : 'Set kodu yok', kart?.category, kart?.year].filter(Boolean).join(' · ') || pages + ' sayfa';
  $('#saveState').textContent = 'PDF açıldı';
  MB_KITAPCIK.durum(record);
  renderParts();
  showPage();
  if (draft) await save().catch(() => {});
  if (withInventory) {
    await loadCoverage();
    try {
      await loadValidationParts();
      if (!draft) $('#saveState').textContent = validationReady ? 'Kaydedildi' : 'Doğrulama listesi bekliyor';
      renderParts();
    } catch (error) {
      $('#saveState').textContent = 'Doğrulama bekliyor: ' + error.message;
    }
  }
}
refreshProjects().then(() => {
  if (!isBusy) libraryStatus.textContent = '';
}).catch(error => { libraryStatus.textContent = error.message; });
