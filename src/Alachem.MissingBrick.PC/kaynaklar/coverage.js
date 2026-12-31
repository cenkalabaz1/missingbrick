// A diagnostic of the current list, not a claim that recognition is correct.
let coverageInventory = null;
async function loadCoverage() {
  const requestedProject = projectId, requestedSet = activeSet;
  coverageInventory = null;
  if (!activeSet) return;
  try {
    const loaded = await api('/api/projects/' + requestedProject + '/inventory?v=' + Date.now());
    if (projectId !== requestedProject || activeSet !== requestedSet) return;
    coverageInventory = loaded;
    allowedParts = new Set((coverageInventory.parts || []).map(value => String(value).toLowerCase()));
    inventoryReady = !!coverageInventory.ready;
    renderParts();
    if (!inventoryReady) document.querySelector('#saveState').textContent = 'Bu setin parça listesi katalogda yok';
  } catch (error) {
    document.querySelector('#saveState').textContent = 'Set listesi okunamadı: ' + error.message;
  }
}
