// Dil: BrickLab'deki dil.js'in aynısı, bu sayfalar modül kullanmadığı için düz betik. Arayüz Türkçe yazılır; İngilizce seçilince ekrana gelen yazılar sözlükten (en.js) çevrilir.
// Seçim bu cihazda durur, düğmeye basınca sayfa o dille yeniden açılır. Bütün sayfalarda ilk betiktir; en.js yalnız İngilizcede yüklenir.
// Ürün adı, kod ve not çevrilmez: onları taşıyan öğeler VERI içindedir ya da translate="no" taşır. Yasal metin yalnız Türkçedir.
window.Dil=(()=>{
'use strict';
const DIL=(()=>{try{return localStorage.getItem('dil')==='en'?'en':'tr';}catch{return 'tr';}})();
const VERI='[translate=no],.part-name,.library-card>strong,#fileName,#hesapAd,#ayarAd,#hesapAyarDurum,.yasal-metin,.sn-not,.kaldigin-yer strong,.parca-proje,.eksik-set h2,.mb-eksik-liste,.mb-set-kart strong,.bl-yok b,.oteki-satir>span',ATLA=VERI+',textarea,script,style',OZ=['aria-label','title','placeholder','alt'];
let sozluk=new Map(),kalip=[],parca=null;const asillar=new WeakMap(),yazilan=new Set(); // yazilan: bizim yazdıklarımız, bir daha çevrilmez ("Add set" > "Add sets" olmasın)
// Tam yazı, sonra kalıplar ("{} ürün"), sonra " · " ve satır parçaları ayrı ayrı
function cevir(s,dil=DIL){
 if(dil==='tr'||!s||!/\p{L}/u.test(s))return s;
 const [,b,m,a]=s.match(/^(\s*)([^]*?)(\s*)$/),y=bul(m);return y==null?s:b+y+a;
}
function bul(m){
 const t=sozluk.get(m);if(t!=null)return t;
 const i=m.indexOf(': ');if(i>0&&sozluk.has(m.slice(0,i+1))){const k=m.slice(i+2);return sozluk.get(m.slice(0,i+1))+' '+(bul(k)??k);}
 for(const [re,y,,tur] of kalip){const e=re.exec(m);if(e)return y.replace(/\{(\d)\}/g,(_,i)=>{const p=e[+i+1]??'';return tur[i]==='{=}'?p:bul(p)??p;});}
 if(m.includes(' · ')){let var_=false;const l=m.split(' · ').map(p=>{const y=bul(p.trim());if(y!=null)var_=true;return y??p;});if(var_)return l.join(' · ');}
 if(m.startsWith('· ')){const y=bul(m.slice(2));if(y!=null)return '· '+y;}
 // Birleştirilerek yazılan cümle: içindeki bilinen parçalar, uzunundan başlanarak çevrilir
 let var_=false;const y=m.replace(parca,x=>{var_=true;return sozluk.get(x);});return var_?y:null;
}
function sozlukKur(l){
 sozluk=new Map();kalip=[];
 for(const [t,e] of l){
  const tur=t.match(/\{=?\}/g);if(!tur){sozluk.set(t,e);continue;}
  let n=0;const re=new RegExp('^'+t.split(/\{=?\}/).map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('([^]+?)')+'$','u');kalip.push([re,e.replace(/\{=?\}/g,()=>'{'+n+++'}'),t.replace(/\{=?\}/g,'').length,tur]);
 }
 const l2=[...sozluk.keys()].filter(x=>x.length>4&&/[\p{L}:,.)…]$/u.test(x)).sort((a,b)=>b.length-a.length).map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
 parca=l2.length?new RegExp('(?:'+l2.map(x=>(/^[\p{L}\d]/u.test(x)?'(?<![\\p{L}\\d])':'')+x).join('|')+')(?!\\p{L})','gu'):/(?!)/g;
 kalip.sort((a,b)=>b[2]-a[2]); // önce en belirgin olan
}
function ekran(s){if(yazilan.has(s))return s;const y=cevir(s);if(y!==s)yazilan.add(y);return y;}
function gez(d){
 if(d.nodeType===3){const p=d.parentElement;if(p&&!p.closest(ATLA)){const y=ekran(d.data);if(y!==d.data){asillar.set(d,[d.data,y]);d.data=y;}}return;}
 if(d.nodeType!==1)return;oznitelik(d);
 for(const e of d.querySelectorAll('['+OZ.join('],[')+']'))oznitelik(e);
 const w=document.createTreeWalker(d,4);for(let n;n=w.nextNode();)gez(n);
}
function oznitelik(e){if(!e.closest(VERI))for(const a of OZ){const v=e.getAttribute(a);if(v){const y=ekran(v);if(y!==v)e.setAttribute(a,y);}}}
// Öğenin Türkçe yazısı: ekrandaki yazıya bakan kod çeviriden etkilenmez
function asil(d){if(d.nodeType===3){const a=asillar.get(d);return a&&a[1]===d.data?a[0]:d.data;}return [...d.childNodes].map(asil).join('');}
function dilSec(d){try{localStorage.setItem('dil',d);}catch{}location.reload();}
function dugme(){
 const k=document.createElement('div');k.className='dil';k.setAttribute('role','group');k.setAttribute('aria-label',cevir('Dil'));k.translate=false;
 for(const [d,y,t] of [['tr','TR','Türkçe'],['en','EN','English']]){const b=document.createElement('button');b.type='button';b.textContent=y;b.title=t;b.setAttribute('aria-label',t);b.setAttribute('aria-pressed',String(DIL===d));b.onclick=async()=>{if(DIL===d)return;try{await window.dilYer?.();}catch{}dilSec(d);};k.append(b);}
 return k;
}
if(DIL==='en'&&typeof document!=='undefined'){
 const kok=document.documentElement;kok.lang='en';kok.style.visibility='hidden'; // çevrilmeden önceki yazılar görünmesin
 document.write('<script src="/en.js"></'+'script>');
 // Tarihler de seçilen dille yazılır; sayı ve tutar biçimi değişmez
 for(const k of ['toLocaleString','toLocaleDateString','toLocaleTimeString']){const f=Date.prototype[k];Date.prototype[k]=function(d,o){return f.call(this,'en-GB',o);};}
 for(const k of ['confirm','alert']){const f=window[k].bind(window);window[k]=m=>f(cevir(m));}
 document.addEventListener('DOMContentLoaded',()=>{
  new MutationObserver(l=>{for(const m of l)if(m.type==='childList')m.addedNodes.forEach(gez);else if(m.type==='characterData')gez(m.target);else oznitelik(m.target);}).observe(kok,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:OZ});
  gez(kok);kok.style.visibility='';
 });
}
return {DIL,cevir,asil,sozlukKur,dugme};
})();
