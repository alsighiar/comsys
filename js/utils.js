export const $=s=>document.querySelector(s);
export const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const r2=n=>Math.round((Number(n)+Number.EPSILON)*100)/100;
export const money=n=>{n=r2(n);if(Object.is(n,-0))n=0;return n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})};
export const fm=n=>{n=r2(n);return n<0?'('+money(-n)+')':money(n)};
export const num=s=>{s=String(s==null?'':s).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g,'.').replace(/[,٬\s]/g,'');const x=parseFloat(s);return isFinite(x)?x:0};
export const pad=(n,l=2)=>String(n).padStart(l,'0');
export const dstr=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
export const today=()=>dstr(new Date());
export const fd=d=>d?d.split('-').reverse().join('/'):'';
export const norm=s=>String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
export function hash(s){let h1=0xdeadbeef,h2=0x41c6ce57;for(let i=0,ch;i<s.length;i++){ch=s.charCodeAt(i);h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677)}h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);return(4294967296*(2097151&h2)+(h1>>>0)).toString(36)}
export const H=p=>hash('paints$'+p+'$acc');
export function toast(m,t){const e=$('#toast');e.textContent=m;e.className=t==='err'?'err':'';e.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>e.hidden=true,t==='err'?5000:2500)}
export function openModal(h){$('#mbox').innerHTML=h;$('#mbg').hidden=false}
export function closeModal(){$('#mbg').hidden=true;$('#mbox').innerHTML=''}
export function printDoc(modal){if(modal)document.body.classList.add('pm');window.print();setTimeout(()=>document.body.classList.remove('pm'),400)}
