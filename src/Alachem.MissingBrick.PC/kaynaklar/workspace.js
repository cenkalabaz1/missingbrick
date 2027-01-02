/* MissingBrick çalışma alanı; no background worker, tracking or automatic download. */
(()=>{
 const $=s=>document.querySelector(s),key='missingbrick.workspace.v1';let saved={};try{saved=JSON.parse(localStorage.getItem(key)||'{}');}catch{}
 const make=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
 const prefs=MissingBrickModel.preferences(saved);
 const system=matchMedia('(prefers-color-scheme:light)');
 function apply(){const k=prefs.theme==='system'?(system.matches?'light':'dark'):prefs.theme;document.documentElement.dataset.theme=['light','inci','buzul','leylak','kum'].includes(k)?'light':'dark';document.documentElement.dataset.renk=k;document.documentElement.dataset.density=prefs.density;gorunumCiz();}
 function storeLocal(){try{localStorage.setItem(key,JSON.stringify(prefs));}catch{}}
 // Tercihler hesaba da yazılır (tema, yoğunluk, karşılama görüldü); başka cihazda girişte aynı görünüm gelir. Koleksiyon bundan ayrıdır.
 const setupKey='missingbrick.library.setup.v1';
 let setupDone=false;try{setupDone=localStorage.getItem(setupKey)==='done';}catch{}
 let saveTimer,saveNote;
 function saveAccount(){clearTimeout(saveTimer);saveTimer=setTimeout(async()=>{try{const r=await fetch('/api/ayarlar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...prefs,setup:setupDone})});if(!r.ok)throw Error();$('#workspaceStatus').textContent='Kaydedildi';clearTimeout(saveNote);saveNote=setTimeout(()=>{$('#workspaceStatus').textContent='';},2500);}catch{$('#workspaceStatus').textContent='Tercih hesaba kaydedilemedi; bu tarayıcıda uygulanıyor.';}},400);}
 function store(){storeLocal();saveAccount();}
 const accountLoaded=(async()=>{try{const r=await fetch('/api/ayarlar');if(!r.ok)return;const a=await r.json();
   if(a.theme||a.density){Object.assign(prefs,MissingBrickModel.preferences({...prefs,...a}));apply();storeLocal();}
   else if(Object.keys(saved).length)saveAccount();   // ilk kez: bu tarayıcıdaki tercih hesaba taşınır
   if(a.setup&&!setupDone){setupDone=true;try{localStorage.setItem(setupKey,'done');}catch{}}
   else if(setupDone&&!a.setup)saveAccount();
 }catch{}})();
 apply();system.addEventListener('change',apply);

 const dialog=$('#workspaceDialog'),title=$('#workspaceTitle'),content=$('#workspaceContent');
 const toolsButton=$('#more'), toolsMenu=$('#moreMenu');
 function closeTools(){toolsMenu.classList.add('hidden');toolsButton.setAttribute('aria-expanded','false');}
 toolsButton.onclick=()=>{
   const opening=toolsMenu.classList.contains('hidden');
   toolsMenu.classList.toggle('hidden',!opening);
   toolsButton.setAttribute('aria-expanded',String(opening));
 };
 toolsMenu.addEventListener('click',event=>{if(event.target.closest('button:not(#testRecognition, #menuCheck, #menuUpdate)'))closeTools();});
 document.addEventListener('click',event=>{if(!event.target.closest('.tools-menu'))closeTools();});
 document.addEventListener('keydown',event=>{
   if(event.key==='Escape'&&!toolsMenu.classList.contains('hidden')){closeTools();toolsButton.focus();}
 });
 const actionMenus = [...document.querySelectorAll('.action-menu')];
 for (const menu of actionMenus) {
   menu.addEventListener('toggle', () => {
     if (menu.open) for (const other of actionMenus) if (other !== menu) other.open = false;
   });
   menu.addEventListener('click', event => {
     if (event.target.closest('.menu-popover button')) {
       menu.open = false;
       menu.querySelector('summary').focus({preventScroll:true});
     }
   });
 }
 document.addEventListener('click', event => {
   for (const menu of actionMenus) if (!menu.contains(event.target)) menu.open = false;
 });
 document.addEventListener('keydown', event => {
   if (event.key !== 'Escape') return;
   for (const menu of actionMenus) if (menu.open) {
     menu.open = false;
     menu.querySelector('summary').focus();
   }
 });
 for(const button of document.querySelectorAll('[data-pick-pdf]'))button.onclick=()=>$('#file').click();
 function open(name){title.textContent=name;content.replaceChildren();closeTools();if(!dialog.open)dialog.showModal();}
 // Görünüm: seçince hemen uygulanır ve hesaba kaydedilir
 function gorunumCiz(){
   const kutu=$('#gorunumAyar');if(!kutu)return;
   const renkler=MissingBrickModel.RENKLER,satirlar=[['Satır aralığı','density',[['comfortable','Ferah'],['compact','Sıkı']]]];
   $('#gorunumDurum').textContent=[['Tema','theme',renkler.flatMap(g=>g[1])],...satirlar].map(([,ozellik,s])=>s.find(x=>x[0]===prefs[ozellik])?.[1]).filter(Boolean).map((x,i)=>i?x.toLocaleLowerCase('tr'):x).join(', ');
   kutu.replaceChildren(...satirlar.map(([ad,ozellik,secenekler])=>{
     const satir=make('div',null,'ayar-satir'),grup=make('div',null,'ayar-secim');grup.setAttribute('role','group');grup.setAttribute('aria-label',ad);
     for(const[deger,yazi]of secenekler){const b=make('button',yazi);b.type='button';b.setAttribute('aria-pressed',String(prefs[ozellik]===deger));b.onclick=()=>{prefs[ozellik]=deger;apply();store();$('#gorunumAyar [aria-label="'+ad+'"] [aria-pressed="true"]').focus();};grup.append(b);}
     satir.append(make('span',ad),grup);return satir;
   }));
   const tema=make('div',null,'renkler');
   for(const[ad,liste]of renkler){
     const grup=make('div',null,'renk-grup'),sira=make('div',null,'renk-sira');grup.setAttribute('role','group');grup.setAttribute('aria-label',ad);
     for(const[k,yazi]of liste){const b=make('button',null,'renk-kart'),ornek=make('span',null,'renk-ornek');b.type='button';b.setAttribute('aria-pressed',String(prefs.theme===k));ornek.dataset.renk=k==='system'?(system.matches?'light':'dark'):k;b.append(ornek,make('span',yazi));b.onclick=()=>{prefs.theme=k;apply();store();$('#gorunumAyar .renk-kart[aria-pressed="true"]').focus();};sira.append(b);}
     grup.append(make('span',ad),sira);tema.append(grup);
   }
   kutu.prepend(tema);
   const dil=make('div',null,'ayar-satir');dil.append(make('span','Dil'),Dil.dugme());kutu.append(dil);
 }
 gorunumCiz();
 $('#workspaceClose').onclick=()=>dialog.close();dialog.addEventListener('click',e=>{if(e.target===dialog&&!setupActive)dialog.close();});
 let partTimer;function partsChanged(){clearTimeout(partTimer);partTimer=setTimeout(()=>{selectedRows.clear();renderParts();},100);}
 $('#partSearch').addEventListener('input',partsChanged);$('#clearPartFilters').onclick=()=>{$('#partSearch').value='';selectedRows.clear();renderParts();$('#partSearch').focus();};
 $('#saveInventory').onclick = async () => {
   if (!projectId) return;
   const id = projectId;
   const button = $('#saveInventory');
   button.disabled = true;
   $('#saveState').textContent = 'Set listesi kaydediliyor…';
   try {
     const result = await api('/api/projects/' + id + '/inventory', {method:'POST'});
     if (!result.ready || !result.saved_at) throw new Error(result.message || 'Katalog envanteri hazır değil.');
     if (projectId !== id) return;
     await loadCoverage();
     if (projectId === id) $('#saveState').textContent = 'Set listesi kaydedildi.';
   } catch (error) {
     if (projectId === id) $('#saveState').textContent = 'Envanter kaydedilemedi: ' + error.message;
   } finally {
     button.disabled = false;
   }
 };
 let setupActive = false;
 dialog.addEventListener('cancel', event => { if (setupActive) event.preventDefault(); });
 function showSetup(step) {
   setupActive = true;
   open(step === 0 ? 'MissingBrick’e hoş geldin' : 'Setlerin hazır');
   $('#workspaceClose').hidden = true;
   const actions = make('div', '', 'setup-actions');
   const next = make('button', step === 0 ? 'Başla' : 'Setlerime geç', 'primary');
   if (step === 0) {
     const icon = make('img', '', 'setup-logo');
     icon.src = '/missingbrick-logo-256.png';
     icon.alt = '';
     content.append(icon, make('p', 'PDF talimatlarını ve elindeki parçaları tek kütüphanede takip et.'));
   } else {
     content.append(make('p', 'Setlerim sayfasındaki Set ekle ile talimat PDF’ini seç ya da Rebrickable kataloğunda setini bul. Kartına basınca MissingBrick sayfaları tarar ve parça listesini çıkarır.'));
     content.append(make('p', 'Tema ve yoğunluk Ayarlar sayfasından değiştirilir. Verilerinin nerede durduğunu Ayarlar › Gizlilik bölümünde görebilirsin.', 'muted'));
     const back = make('button', 'Geri');
     back.onclick = () => showSetup(0);
     actions.append(back);
   }
   next.onclick = () => {
     if (step === 0) { showSetup(1); return; }
     try { localStorage.setItem(setupKey, 'done'); } catch {}
     setupDone = true; saveAccount();
     setupActive = false;
     $('#workspaceClose').hidden = false;
     dialog.close();
     (libraryAdd.offsetParent ? libraryAdd : document.querySelector('.primary.set-ekle')).focus();
   };
   actions.append(next);
   content.append(actions);
   next.focus();
 }
 accountLoaded.then(() => { if (!setupDone) showSetup(0); });
})();
