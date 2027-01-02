/* Destek: güncelleme ve geliştiriciye haber verme. Kendiliğinden dışarı bir şey göndermez. */
(()=>{
 const $=s=>document.querySelector(s);
 const dialog=$('#workspaceDialog'),title=$('#workspaceTitle'),content=$('#workspaceContent');
 const make=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(text,cls='')=>{const b=make('button',text,cls);b.type='button';return b;};
 async function call(url,options={}){const r=await fetch(url,{headers:{'Content-Type':'application/json'},...options});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'İşlem tamamlanamadı.');return d;}
 function open(name){title.textContent=name;content.replaceChildren();const menu=$('#moreMenu');menu.classList.add('hidden');$('#more').setAttribute('aria-expanded','false');if(!dialog.open)dialog.showModal();}

 $('#updateOpen').onclick=()=>window.MB_PC.guncellemeAc();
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
