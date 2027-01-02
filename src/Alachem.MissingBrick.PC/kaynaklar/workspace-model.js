/* Local collection helpers. Validation and personal possession stay separate. */
window.MissingBrickModel={
 /* Kitapçık inişini izlemenin bir adımı. kitaplar: sunucunun son listesi, beklenen: sıra → haber alınamayan yoklama sayısı (yerinde değişir).
    Döner: {biten: yeni inenler, surer: yoklama sürsün mü}. İlk yoklamadan önce biten de sırası beklendiği için sayılır. */
 izlemeAdimi(kitaplar,beklenen){
  const biten=[];
  for(const k of kitaplar){
   if(k.suruyor){beklenen.set(k.sira,0);continue;}
   if(!beklenen.has(k.sira))continue;
   if(k.proje){biten.push(k);beklenen.delete(k.sira);}
   else if(k.hata||beklenen.get(k.sira)>2)beklenen.delete(k.sira);   // eski yanıt olabilir: birkaç yoklama daha beklenir
   else beklenen.set(k.sira,beklenen.get(k.sira)+1);
  }
  return{biten,surer:beklenen.size>0};
 },
 /* Setin bütün kitapçıkları tek sayım. envanter: setin satırları, kitaplar: [{id, parts}] sırayla, anahtar: parça+renk.
    Sayfası bulunmayanlar yalnız ilk listede (ana) durur; öbür kitapçıkta bulunan oradan düşülür. */
 setOzeti(envanter,kitaplar,anahtar){
  const adet=p=>Math.max(0,Math.floor(Number(p.qty)||0)),sayfali=p=>Number(p.page)>0,ekle=(m,k,n)=>m.set(k,(m.get(k)||0)+n);
  const set=new Map(),yeri=new Map(),durum={found:new Map(),missing:new Map()};for(const p of envanter)ekle(set,anahtar(p),adet(p));
  for(const k of kitaplar)for(const p of k.parts)if(sayfali(p))ekle(yeri,anahtar(p),adet(p));
  const ana=kitaplar.find(k=>k.parts.length)||null,kalan=new Map(),gorunen=new Map(),kagit=new Set(envanter.filter(p=>/^sticker sheet/i.test(p.name||'')).map(anahtar));
  for(const[k,n]of set)kalan.set(k,Math.max(0,n-(yeri.get(k)||0)));
  const sira=new Map(kalan);
  for(const p of ana?.parts||[])if(!sayfali(p)){const k=anahtar(p),n=set.size?Math.min(adet(p),sira.get(k)||0):adet(p);gorunen.set(p,n);if(set.size)sira.set(k,(sira.get(k)||0)-n);}
  for(const k of kitaplar)for(const p of k.parts)if(durum[p.status])ekle(durum[p.status],anahtar(p),sayfali(p)?adet(p):gorunen.get(p)||0);
  let toplam=0,bulunan=0,kagitYok=0,varOlan=0,eksik=0;
  if(set.size)for(const[k,n]of set){toplam+=n;const y=Math.min(n,yeri.get(k)||0);bulunan+=y;if(kagit.has(k))kagitYok+=n-y;const v=Math.min(n,durum.found.get(k)||0);varOlan+=v;eksik+=Math.min(n-v,durum.missing.get(k)||0);}
  else{for(const k of kitaplar)for(const p of k.parts){const n=sayfali(p)?adet(p):gorunen.get(p)||0;toplam+=n;if(sayfali(p))bulunan+=n;}for(const n of durum.found.values())varOlan+=n;for(const n of durum.missing.values())eksik+=n;}
  return{toplam,bulunan,kagit:kagitYok,yok:toplam-bulunan-kagitYok,var:varOlan,eksik,bakilmadi:toplam-varOlan-eksik,ana:ana?.id??null,gorunen};
 },
 /* Ayarlar › Görünüm: dört uygulamada aynı renkler (renk.css) */
 RENKLER:[['MissingBrick',[['system','Cihazla aynı'],['light','Açık'],['dark','Koyu']]],['Açık renkler',[['inci','İnci'],['buzul','Buzul'],['leylak','Leylak'],['kum','Kum']]],['Koyu renkler',[['aurora','Aurora'],['gece','Gece'],['nebula','Nebula'],['karbon','Karbon'],['gul','Gül kuvars'],['siyah','Gece yarısı']]]],
 preferences(value){const saved=value&&typeof value==='object'&&!Array.isArray(value)?value:{};return{theme:this.RENKLER.flatMap(g=>g[1]).some(([k])=>k===saved.theme)?saved.theme:'system',density:saved.density==='compact'?'compact':'comfortable'};},
 normalize(value){return String(value??'').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('ı','i').trim();},
 filterProjects(items,query){const q=this.normalize(query);return items.filter(p=>!q||this.normalize([p.name,p.set_num,p.filename].join(' ')).includes(q));},
 filterParts(items,query,status='all'){const q=this.normalize(query);return items.map((part,index)=>({part,index})).filter(({part})=>(status==='all'||(part.status||'unknown')===status)&&(!q||this.normalize([part.id,part.name,part.color,part.source].join(' ')).includes(q))).sort((a,b)=>this.sayfaSirasi(a.part,b.part));},
 /* Kitapçık sırası: sayfa, sayfadaki yer; sayfası bilinmeyen en sonda. */
 sayfaSirasi(a,b){const k=p=>Number(p.page)>0?Number(p.page):Infinity,y=p=>p.konum??Infinity;return k(a)===k(b)?(y(a)===y(b)?0:y(a)-y(b)):k(a)-k(b);},
 rowPosition(indices,cursor,key){const at=indices.indexOf(cursor);return at<0?(key==='ArrowDown'?0:indices.length-1):Math.max(0,Math.min(indices.length-1,at+(key==='ArrowDown'?1:-1)));},
 coverage(items,inventory){const grouped=new Map(),matched=new Set();let unmatched=0,located=0;for(const part of items){const id=String(part.id),qty=Math.max(0,Math.floor(Number(part.qty)||0));if(Number(part.page)>0)located+=qty;if(inventory.quantities?.[id])matched.add(id);else unmatched+=qty;if(part.status==='found')grouped.set(id,(grouped.get(id)||0)+qty);}let owned=0;for(const[id,qty]of grouped)owned+=Math.min(qty,inventory.quantities?.[id]||0);return{owned,matchedTypes:matched.size,unmatched,located};}
};
