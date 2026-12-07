{
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>(n<0?'-':'')+'$'+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const money0=n=>'$'+Math.round(n).toLocaleString('en-US');
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const parse=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const monday=d=>{const x=new Date(d);x.setHours(0,0,0,0);x.setDate(x.getDate()-((x.getDay()+6)%7));return x};
const load=(k,f)=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v):f}catch(e){return f}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};

function sample(){
  const out=[],start=monday(new Date());start.setDate(start.getDate()-49);
  let s=7;const r=()=>(s=s*16807%2147483647)/2147483647;
  for(let w=0;w<8;w++){
    for(const dd of [0,2,4]){const d=new Date(start);d.setDate(d.getDate()+w*7+dd);out.push({date:ymd(d),job:'Amazon',type:'W2',hours:10,pay:176.67,miles:0,costs:0})}
    for(const dd of [5,6]){const d=new Date(start);d.setDate(d.getDate()+w*7+dd);const h=4+Math.round(r()*3);out.push({date:ymd(d),job:'Uber',type:'1099',hours:h,pay:+(h*(21+r()*9)).toFixed(2),miles:Math.round(h*(17+r()*6)),costs:0})}
  }
  return out.filter(e=>parse(e.date)<=new Date()).map((e,i)=>({...e,id:i+1}));
}

let shifts=load('gig.shifts',null)||sample();
let cfg=load('gig.cfg',{rate:28,car:0.25,irs:0.70});

function calc(e){
  const car=e.miles*cfg.car+ +e.costs;
  const ded=e.type==='1099'?e.miles*cfg.irs+ +e.costs:0;
  const tax=e.type==='1099'?Math.max(0,e.pay-ded)*cfg.rate/100:0;
  const keep=e.pay-car-tax;
  return {car,tax,keep,hr:e.hours>0?keep/e.hours:0};
}

function render(){
  shifts.sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
  const all=shifts.map(e=>({e,c:calc(e)}));
  const sum=(arr,f)=>arr.reduce((t,x)=>t+f(x),0);
  const wk0=monday(new Date());
  const thisWk=all.filter(x=>parse(x.e.date)>=wk0);
  const hours=sum(all,x=>x.e.hours),keep=sum(all,x=>x.c.keep),pay=sum(all,x=>x.e.pay),tax=sum(all,x=>x.c.tax);
  $('kpis').innerHTML=[
    [money(hours?keep/hours:0),'true hourly rate, all jobs','keep'],
    [money0(sum(thisWk,x=>x.c.keep)),'kept this week ('+sum(thisWk,x=>x.e.hours)+' h)',''],
    [money0(tax),'to set aside for taxes','tax'],
    [money0(pay),'gross pay logged ('+Math.round(hours)+' h)','']
  ].map(([v,l,c])=>`<div class="kpi"><b class="${c}">${v}</b><span>${l}</span></div>`).join('');

  const weeks=[];for(let i=7;i>=0;i--){const d=new Date(wk0);d.setDate(d.getDate()-i*7);weeks.push(d)}
  const wd=weeks.map(w=>{const end=new Date(w);end.setDate(end.getDate()+7);const xs=all.filter(x=>{const d=parse(x.e.date);return d>=w&&d<end});return{w,keep:Math.max(0,sum(xs,x=>x.c.keep)),tax:sum(xs,x=>x.c.tax),car:sum(xs,x=>x.c.car)}});
  const max=Math.max(1,...wd.map(w=>w.keep+w.tax+w.car));
  $('chart').innerHTML=wd.map(w=>{const t=w.keep+w.tax+w.car;return `<div class="col"><span class="v" style="bottom:calc(${t/max*100}% + 4px)">${t?money0(w.keep):''}</span><i style="height:${w.car/max*100}%;background:var(--cost)"></i><i style="height:${w.tax/max*100}%;background:var(--tax)"></i><i style="height:${w.keep/max*100}%;background:var(--keep)"></i></div>`}).join('').replace(/<i style="height:([\d.]+)%;background:var\(--cost\)"><\/i>(<i[^>]*--tax[^>]*><\/i>)(<i[^>]*--keep[^>]*><\/i>)/g,'$3$2<i style="height:$1%;background:var(--cost)"></i>');
  $('wk').innerHTML=wd.map(w=>`<span>${w.w.toLocaleDateString('en-US',{month:'short',day:'numeric'})}</span>`).join('');
  const best=wd.reduce((a,b)=>b.keep>a.keep?b:a,wd[0]);
  $('chartTitle').textContent=best.keep?`Best recent week: you kept ${money0(best.keep)}`:'Last 8 weeks';

  const jobs={};all.forEach(x=>{const j=jobs[x.e.job]||(jobs[x.e.job]={type:x.e.type,h:0,pay:0,keep:0,tax:0,miles:0});j.h+=+x.e.hours;j.pay+=+x.e.pay;j.keep+=x.c.keep;j.tax+=x.c.tax;j.miles+=+x.e.miles});
  const js=Object.entries(jobs).sort((a,b)=>b[1].keep/b[1].h-a[1].keep/a[1].h);
  $('jobs').innerHTML=js.length?js.map(([n,j])=>`<div class="job"><h3>${esc(n)} <small style="font-weight:400;color:var(--mute)">${j.type==='W2'?'W-2':'1099'}</small></h3><div class="rate keep">${money(j.h?j.keep/j.h:0)}<small style="font-size:15px;color:var(--mute)"> /hr kept</small></div><p>Paid ${money(j.h?j.pay/j.h:0)}/hr before costs and tax</p><p>${Math.round(j.h)} h · ${money0(j.pay)} gross${j.miles?' · '+Math.round(j.miles)+' mi':''}${j.tax?' · '+money0(j.tax)+' set aside':''}</p></div>`).join(''):'<p class="note">No shifts yet. Log your first one above.</p>';
  $('jobList').innerHTML=Object.keys(jobs).map(n=>`<option value="${esc(n)}">`).join('');

  $('log').innerHTML=all.length?all.map(({e,c})=>`<tr><td data-l="Date">${parse(e.date).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})}</td><td data-l="Job">${esc(e.job)}</td><td data-l="Type">${e.type==='W2'?'W-2':'1099'}</td><td class="n" data-l="Hours">${e.hours}</td><td class="n" data-l="Pay">${money(+e.pay)}</td><td class="n tax" data-l="Tax set-aside">${c.tax?money(c.tax):'–'}</td><td class="n" data-l="You keep">${money(c.keep)}</td><td class="n keep" data-l="True $/hr"><b>${money(c.hr)}</b></td><td class="n" data-l=""><button class="x" data-id="${e.id}" aria-label="Delete shift">Delete</button></td></tr>`).join(''):'<tr><td colspan="9" class="note">Nothing logged yet.</td></tr>';
  save('gig.shifts',shifts);save('gig.cfg',cfg);
}

function preview(){
  const e={type:$('fType').value,hours:+$('fHours').value,pay:+$('fPay').value,miles:+$('fMiles').value||0,costs:+$('fCosts').value||0};
  if(!e.pay||!e.hours){$('prev').textContent='Fill in pay and hours to see what you keep.';return}
  const c=calc(e);
  $('prev').innerHTML=`You keep <b class="keep">${money(c.keep)}</b> (${money(c.hr)}/hr)${c.tax?`, set aside <b class="tax">${money(c.tax)}</b>`:''}${c.car?`, costs ${money(c.car)}`:''}.`;
}

$('fDate').value=ymd(new Date());
['fType','fHours','fPay','fMiles','fCosts'].forEach(id=>$(id).addEventListener('input',preview));
$('fJob').addEventListener('change',()=>{const m=shifts.find(s=>s.job.toLowerCase()===$('fJob').value.trim().toLowerCase());if(m){$('fType').value=m.type;preview()}});
$('f').addEventListener('submit',ev=>{
  ev.preventDefault();
  const id=Math.max(0,...shifts.map(s=>s.id))+1;
  shifts.push({id,date:$('fDate').value,job:$('fJob').value.trim(),type:$('fType').value,hours:+$('fHours').value,pay:+$('fPay').value,miles:+$('fMiles').value||0,costs:+$('fCosts').value||0});
  ['fHours','fPay'].forEach(i=>$(i).value='');$('fMiles').value=0;$('fCosts').value=0;preview();render();
});
$('log').addEventListener('click',ev=>{const b=ev.target.closest('.x');if(!b)return;shifts=shifts.filter(s=>s.id!=b.dataset.id);render()});
const bindCfg=(id,k)=>{$(id).value=cfg[k];$(id).addEventListener('input',()=>{const v=parseFloat($(id).value);if(!isNaN(v)){cfg[k]=v;render();preview()}})};
bindCfg('sRate','rate');bindCfg('sCar','car');bindCfg('sIrs','irs');
let armed=false;
$('clear').addEventListener('click',()=>{if(!armed){armed=true;$('clear').textContent='Tap again to clear everything';setTimeout(()=>{armed=false;$('clear').textContent='Clear all shifts'},4000);return}shifts=[];armed=false;$('clear').textContent='Clear all shifts';render()});
$('sample').addEventListener('click',()=>{shifts=sample();render()});
render();
}
