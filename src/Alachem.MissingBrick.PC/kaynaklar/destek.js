/* Destek: güncelleme ve geliştiriciye haber verme. Kendiliğinden dışarı bir şey göndermez. */
(()=>{
 const $=s=>document.querySelector(s);
 const dialog=$('#workspaceDialog'),title=$('#workspaceTitle'),content=$('#workspaceContent');
 const make=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(text,cls='')=>{const b=make('button',text,cls);b.type='button';return b;};
 async function call(url,options={}){const r=await fetch(url,{headers:{'Content-Type':'application/json'},...options});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'İşlem tamamlanamadı.');return d;}
 function open(name){title.textContent=name;content.replaceChildren();const menu=$('#moreMenu');menu.classList.add('hidden');$('#more').setAttribute('aria-expanded','false');if(!dialog.open)dialog.showModal();}

 // Güncelleme: bu bilgisayardaki programın yeni sürümü (pc.js) ve yönetici için sunucuya imzalı PC paketi yükleme.
 $('#updateOpen').onclick=()=>{open('Güncelleme');showUpdate();};
 async function showUpdate(){
  const d=await window.MB_PC.durum(),g=window.MB_PC.guncelleme;
  if(d){
   const current=make('p','','update-versions'),status=make('p','','destek-status');current.append(make('span',`Bu bilgisayarda ${d.surum}`,'update-ver'));content.append(current,status);
   if(g?.var){
    current.append(make('i','→'),make('span',`Yeni ${g.surum}`,'update-ver new'));status.textContent='Yeni sürüm hazır. MissingBrick kapanıp yeniden açılır; kayıtların sunucudadır.';
    const n=make('div','','update-notes');n.append(make('b','Sürüm notları'),make('p',g.notlar.join('\n')||'Bu sürüm için not yazılmamış.'));
    const row=make('div','','destek-actions'),b=button('İndir ve kur','primary');b.onclick=()=>{dialog.close();window.MB_PC.guncelle();};row.append(b);content.append(n,row);
   }else{status.textContent='Bu bilgisayardaki program güncel.';status.dataset.tone='ok';}
  }
  if(!window.mbHesap?.admin){if(!d)content.append(make('p','Sunucuyu yönetici günceller. Tarayıcıda kurulacak bir şey yok.','muted'));return;}
  const bilgi=make('p','','destek-status'),row=make('div','','destek-actions'),sec=button('Paket yükle (.tar)'),dosya=Object.assign(make('input'),{type:'file',accept:'.tar',hidden:true});
  const oku=()=>call('/api/pc').then(p=>`Sunucudaki paket: ${p.surum} (${p.tarih})`).catch(()=>'Sunucuya bilgisayar programı yüklenmemiş.').then(t=>{bilgi.textContent=t;delete bilgi.dataset.tone;});
  sec.onclick=()=>dosya.click();
  dosya.onchange=async()=>{
   const f=dosya.files[0];dosya.value='';if(!f)return;sec.disabled=true;bilgi.textContent='Yükleniyor ve imzası denetleniyor…';
   try{const r=await call('/api/pc/paket',{method:'PUT',headers:{'Content-Type':'application/x-tar'},body:f});await oku();bilgi.textContent=`${r.version} yüklendi. Bilgisayarlar en geç bir saat içinde görür.`;bilgi.dataset.tone='ok';}
   catch(e){bilgi.textContent=e.message;bilgi.dataset.tone='warn';}
   sec.disabled=false;
  };
  row.append(sec,dosya);content.append(make('h3','Bilgisayar programı paketi (yönetici)'),make('p','Yalnız imzası doğru ve yüklü olandan yeni paket alınır.','muted'),bilgi,row);oku();
  const git=make('p','','destek-status'),gitRow=make('div','','destek-actions'),bak=button('GitHub’a şimdi bak');
  const gitOku=async yaz=>{
   const g=await call('/api/pc/depo',yaz?{method:'POST'}:{}).catch(e=>({hata:e.message}));
   git.textContent=g.kapali?'GitHub’dan alma kapalı; paketi elle yükleyebilirsin.':g.suruyor?'GitHub’a bakılıyor…':g.hata||[g.son?'GitHub’dan otomatik alınıyor.':'GitHub’a henüz bakılmadı.',g.yeni?`Sunucunun yeni sürümü var: ${g.yeni}. Sunucu bilgisayarında yeni setup’ı aç (Pi: yeni paketle kur.sh); öncesinde yedek alınır.`:''].join(' ');
   git.dataset.tone=g.hata||g.yeni?'warn':'';bak.hidden=!!g.kapali;
   if(g.suruyor&&git.isConnected)setTimeout(()=>gitOku().then(oku),3000);
  };
  bak.onclick=()=>gitOku(true);gitRow.append(bak);content.append(git,gitRow);gitOku();
 }

 $('#reportOpen').onclick=async()=>{
  open('Geliştiriciye haber ver');
  content.append(make('p','Bildirim MissingBrick kayıtlarına yazılır; yönetici görür. İstersen metnini dosya olarak indirebilirsin. E-posta kendiliğinden gönderilmez.','muted'));
  let categories=['Hata / yanlış çalışıyor','Arayüz','Çökme / donma','Performans','Öneri','Görüş','Diğer'];
  try{categories=(await call('/api/destek/kategoriler')).categories;}catch{}
  const form=make('form','','destek-form');
  const field=(label,control)=>{const l=make('label','','destek-field');l.append(make('span',label),control);form.append(l);return control;};
  const cat=make('select');for(const c of categories){const o=make('option',c);o.value=c;cat.append(o);}
  field('Kategori',cat);
  const head=field('Başlık',Object.assign(make('input'),{maxLength:120,placeholder:'Kısaca ne oldu?'}));
  const desc=field('Ne oldu?',Object.assign(make('textarea'),{rows:5,maxLength:8000}));
  const steps=field('Nasıl oldu? (isteğe bağlı)',Object.assign(make('textarea'),{rows:3,maxLength:4000}));
  const contact=field('E-postan (isteğe bağlı, sana dönüş için)',Object.assign(make('input'),{type:'email',maxLength:120}));
  const hint=make('p','','destek-status'),actions=make('div','','destek-actions'),send=button('Bildir','primary');
  actions.append(send);form.append(hint,actions);content.append(form);head.focus();
  form.onsubmit=e=>e.preventDefault();
  send.onclick=async()=>{
   send.disabled=true;hint.textContent='';
   try{
    const d=await call('/api/destek/bildir',{method:'POST',body:JSON.stringify({category:cat.value,title:head.value,description:desc.value,steps:steps.value,contact:contact.value})});
    const file=button('Rapor dosyasını indir');file.onclick=()=>{const u=URL.createObjectURL(new Blob(['\ufeff'+d.text],{type:'text/plain;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download=d.file;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);};
    const row=make('div','','destek-actions');row.append(file);
    if(d.to){const m=make('a','E-posta ile de gönder','btn');m.href='mailto:'+d.to+'?subject='+encodeURIComponent('MissingBrick: '+head.value)+'&body='+encodeURIComponent(d.text.slice(0,1500));row.append(m);}
    content.replaceChildren(make('p','Bildirimin kaydedildi. Teşekkürler.','destek-status'),row);
   }catch(e){hint.textContent=e.message;hint.dataset.tone='warn';send.disabled=false;}
  };
 };
})();
