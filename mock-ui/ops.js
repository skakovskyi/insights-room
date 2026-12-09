/* The data side: what is expected, what arrived, the raw rows, and the clean models.
   Reads ops.json (built by extract_ops.py). Shares the shell, drawer and helpers
   defined in index.html: $, fm, card, tipAt, tipOff, V, show, dr, drc, scrim. */
let O=null;
const OX={};                       // lookups built once
const OS={ds:0,dsTab:'rows',dsDlv:'',model:'job',mTab:'rows',win:'5w',rq:'',rsrc:'',rstate:'',rhow:'',rper:'30',rn:40};
const DOW=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const MON3=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const pt=s=>new Date(s.length===10?s+'T00:00':s);
const p2=n=>String(n).padStart(2,'0');
const fDate=s=>{if(!s)return'—';const d=pt(s);return MON3[d.getMonth()]+' '+d.getDate();};
const fDow=s=>{const d=pt(s);return DOW[d.getDay()]+' '+MON3[d.getMonth()]+' '+d.getDate();};
const fTime=s=>{const d=pt(s);return p2(d.getHours())+':'+p2(d.getMinutes());};
const fAt=s=>s?fDate(s)+', '+fTime(s):'—';
const dayKey=s=>s.slice(0,10);
const addDays=(s,n)=>{const d=pt(dayKey(s));d.setDate(d.getDate()+n);return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());};
function rel(s){const ms=pt(s)-pt(O.now),a=Math.abs(ms),h=a/36e5,past=ms<0;
  const dd=Math.round((pt(dayKey(s))-pt(dayKey(O.now)))/864e5);
  if(dd===0)return h<1?(past?Math.round(a/6e4)+' min ago':'in '+Math.round(a/6e4)+' min'):(past?Math.round(h)+' h ago':'in '+Math.round(h)+' h');
  if(dd===-1)return'yesterday';if(dd===1)return'tomorrow';
  return past?(-dd)+' days ago':'in '+dd+' days';}
const fDateY=s=>{const d=pt(s);return MON3[d.getMonth()]+' '+d.getDate()+', '+d.getFullYear();};
const fMonY=s=>{const d=pt(s);return MON3[d.getMonth()]+' '+d.getFullYear();};
function span(a,b){if(!a&&!b)return'—';if(!a)return'through '+fDate(b);if(!b)return'from '+fDate(a);
  if(a.slice(0,4)!==b.slice(0,4))return fMonY(a)+' – '+fMonY(b);
  return a===b?fDate(a):fDate(a)+' – '+fDate(b);}
const fBytes=n=>n==null?'—':n>=1e6?(n/1e6).toFixed(1)+' MB':n>=1e3?Math.round(n/1e3)+' KB':n+' B';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

const STATE={
  ontime:['On time','g','●'],late:['Late','w','◐'],recovered:['Missed, then covered','w','↺'],
  overdue:['Overdue','c','!'],upcoming:['Expected','n','○'],
  loaded:['Loaded','g','●'],partial:['Loaded, rows held','w','◔'],failed:['Failed','c','✕'],
  duplicate:['Nothing new','n','⧉'],superseded:['Replaced since','n','⇄'],
  current:['Current','g','●'],behind:['Arrived late','w','◐'],missing:['Something missing','c','!']};
function chip(st,label){const s=STATE[st]||[st,'n','·'];
  return $('span',{class:'chip '+s[1]},[$('i',{text:s[2],'aria-hidden':'true'}),label||s[0]]);}
const chipH=(st,label)=>chip(st,label).outerHTML;

function prepOps(){
  OX.src={};O.sources.forEach(s=>OX.src[s.id]=s);
  OX.run={};OX.dlv={};
  O.runs.forEach(r=>{OX.run[r.id]=r;r.parts.forEach(p=>{p.run=r;OX.dlv[p.id]=p;});});
  OX.dsIdx={};O.datasets.forEach((d,i)=>{OX.dsIdx[d.id]=i;d.rowIdx=new Map(d.meta.map((m,j)=>[m[1],j]));});
  OX.model={};O.models.forEach(m=>OX.model[m.id]=m);
  // which shipped model rows are built from a given raw row
  OX.used=new Map();
  O.models.forEach(m=>m.rows.forEach((r,ri)=>r.lin.forEach(([d,k])=>{
    const key=d+'|'+k;if(!OX.used.has(key))OX.used.set(key,[]);OX.used.get(key).push([m.id,ri]);})));
  OX.slots={};O.slots.forEach(s=>{(OX.slots[s.src]=OX.slots[s.src]||[]).push(s);});
  // source status
  O.sources.forEach(s=>{
    const sl=OX.slots[s.id]||[],past=sl.filter(x=>x.st!=='upcoming');
    const ok=O.runs.filter(r=>r.src===s.id&&(r.state==='loaded'||r.state==='superseded'));
    s.last=ok[ok.length-1];
    s.next=sl.find(x=>x.st==='upcoming');
    s.open=sl.filter(x=>x.st==='overdue');
    const week=past.filter(x=>pt(O.now)-pt(x.due)<7*864e5);
    s.status=s.open.length?'missing':week.some(x=>x.st==='late')?'behind':'current';
    s.through=O.datasets.filter(d=>d.src===s.id).map(d=>d.hi).filter(Boolean).sort().pop();
    s.monthly=O.datasets.some(d=>d.src===s.id&&d.grain==='month');
    s.thru=!s.through?'—':s.monthly?fMonY(s.through):fDate(s.through);
    s.past=past;s.ontime=past.filter(x=>x.st==='ontime').length;});
}
const dsName=i=>O.datasets[i].id;
function goData(view,fn){if(fn)fn();show(view);}
function openRaw(i,o={}){OS.ds=i;OS.dsTab=o.tab||'rows';OS.dsDlv=o.dlv||'';OX.openRow=o.key||null;closeDr();show('raw');}
function openModel(id,o={}){if(!OX.model[id])return;OS.model=id;OS.mTab=o.tab||'rows';closeDr();show('models');}
function drawer(...nodes){drc.replaceChildren(...nodes.flat().filter(Boolean));dr.classList.add('on');scrim.classList.add('on');dr.scrollTop=0;}
const sec=(t,...b)=>$('section',{},[$('h4',{text:t}),...b.flat().filter(Boolean)]);
function kv(pairs){const d=$('dl',{class:'kv'});
  pairs.filter(Boolean).forEach(([k,v])=>{d.append($('dt',{text:k}));
    const dd=$('dd');if(v instanceof Node)dd.append(v);else dd.textContent=v==null||v===''?'—':String(v);d.append(dd);});return d;}
const link=(t,on)=>$('button',{class:'lnk',type:'button',text:t,onclick:on});
function tabs(items,cur,on){const w=$('div',{class:'tabs',role:'tablist'});
  items.forEach(([k,l,n])=>{const b=$('button',{type:'button',role:'tab','aria-selected':String(k===cur)},
    [l,n!=null?$('span',{class:'cnt',text:fm(n)}):null]);b.addEventListener('click',()=>on(k));w.append(b);});return w;}
const note=t=>$('p',{class:'base',style:'margin:0',text:t});

/* ---------------- a table that can be searched, filtered and sorted ---------------- */
function typeOfVals(rows,i){for(const r of rows){const v=r.v[i];if(v==null||v==='')continue;
  if(typeof v==='number')return'num';if(typeof v==='boolean')return'bool';
  return /^-?\d+(\.\d+)?$/.test(v)?'num':'text';}return'text';}
function cellText(v){if(v==null||v==='')return'';if(v===true)return'yes';if(v===false)return'no';
  if(typeof v==='number')return Number.isInteger(v)?String(v):v.toFixed(2);return String(v);}
function dataTable({cols,rows,pre=[],onRow,foot,open}){
  // rows: [{v:[...], ...}]; pre: [{n, get(row) -> string}] columns shown before the data columns
  const st={q:'',f:{},sort:null,dir:1,n:50};
  const types=cols.map((c,i)=>c.t==='integer'||c.t==='decimal'?'num':c.t==='boolean'?'bool':c.t?'text':typeOfVals(rows,i));
  const wrap=$('div',{class:'grid'});
  const tools=$('div',{class:'tools'});
  const q=$('input',{class:'inp',type:'search',placeholder:'Search every column',id:'q-'+Math.random().toString(36).slice(2,7),'aria-label':'Search rows'});
  const cnt=$('span',{class:'base'});
  const clr=$('button',{class:'lnk',type:'button',text:'Clear filters'});
  tools.append(q,cnt,clr);
  const tw=$('div',{class:'tw'}),tb=$('table',{class:'dt'}),th=$('thead'),h1=$('tr'),h2=$('tr',{class:'fr'}),body=$('tbody');
  pre.forEach(p=>{h1.append($('th',{text:p.n}));h2.append($('th'));});
  const finp=[];
  cols.forEach((c,i)=>{
    const b=$('button',{type:'button',class:'sh',text:c.n});
    b.addEventListener('click',()=>{if(st.sort===i)st.dir=-st.dir;else{st.sort=i;st.dir=1;}render();});
    h1.append($('th',{},[b]));
    const inp=$('input',{class:'finp',type:'text',placeholder:types[i]==='num'?'e.g. >100':types[i]==='bool'?'yes / no':'contains','aria-label':'Filter '+c.n});
    inp.addEventListener('input',()=>{st.f[i]=inp.value.trim();st.n=50;render();});
    finp.push(inp);h2.append($('th',{},[inp]));});
  th.append(h1,h2);tb.append(th,body);tw.append(tb);
  const more=$('button',{class:'btn',type:'button',text:'Show 50 more'});
  more.addEventListener('click',()=>{st.n+=50;render();});
  q.addEventListener('input',()=>{st.q=q.value.trim().toLowerCase();st.n=50;render();});
  clr.addEventListener('click',()=>{st.q='';st.f={};q.value='';finp.forEach(x=>x.value='');render();});
  function match(r){
    if(st.q&&!r.v.some(v=>cellText(v).toLowerCase().includes(st.q))&&!pre.some(p=>String(p.get(r)).toLowerCase().includes(st.q)))return false;
    for(const k in st.f){const f=st.f[k];if(!f)continue;const v=r.v[k],t=types[k];
      if(t==='num'){const m=f.match(/^(>=|<=|>|<|=)?\s*(-?[\d.]+)$/);
        if(!m){if(!cellText(v).includes(f))return false;continue;}
        const x=v==null||v===''?NaN:+v,y=+m[2],op=m[1]||'=';
        if(!(op==='>'?x>y:op==='<'?x<y:op==='>='?x>=y:op==='<='?x<=y:x===y))return false;}
      else if(!cellText(v).toLowerCase().includes(f.toLowerCase()))return false;}
    return true;}
  function render(){
    let out=rows.filter(match);
    if(st.sort!=null){const i=st.sort,t=types[i];
      out=[...out].sort((a,b)=>{let x=a.v[i],y=b.v[i];
        if(t==='num'){x=x==null||x===''?-Infinity:+x;y=y==null||y===''?-Infinity:+y;return(x-y)*st.dir;}
        return cellText(x).localeCompare(cellText(y))*st.dir;});}
    [...h1.querySelectorAll('.sh')].forEach((b,i)=>b.dataset.s=st.sort===i?(st.dir>0?'a':'d'):'');
    body.replaceChildren();
    out.slice(0,st.n).forEach(r=>{const tr=$('tr');
      pre.forEach(p=>tr.append($('td',{class:'pre',text:p.get(r)})));
      r.v.forEach((v,i)=>{const t=cellText(v);tr.append($('td',{class:types[i]==='num'?'num':'',text:t===''?'·':t,title:t.length>38?t:null}));});
      if(onRow)tr.addEventListener('click',()=>onRow(r));else tr.style.cursor='default';
      body.append(tr);});
    if(!out.length)body.append($('tr',{style:'cursor:default'},[$('td',{colspan:String(cols.length+pre.length),class:'empty',
      text:'No rows match. Clear a filter to see more.'})]));
    cnt.textContent=fm(out.length)+' of '+fm(rows.length)+' rows'+(foot?' · '+foot:'');
    clr.style.display=st.q||Object.values(st.f).some(Boolean)?'':'none';
    more.style.display=out.length>st.n?'':'none';}
  wrap.append(tools,tw,more);render();
  return wrap;}

/* ---------------- drawers ---------------- */
function runDrawer(id){const r=OX.run[id];if(!r)return;const s=OX.src[r.src];
  const head=[$('h3',{text:s.name+(r.kind==='backfill'?' backfill':'')}),
    $('div',{class:'sub'},[chip(r.state),' ',fDow(r.at)+', '+fTime(r.at)+' · '+O.how[r.how]+' · '+r.by])];
  const steps=[];
  if(r.due){const late=(pt(r.at)-pt(r.due))/6e4;
    steps.push(['Expected by',fAt(r.due)]);
    steps.push([r.state==='failed'?'Attempted':'Arrived',fAt(r.at)+(r.state==='failed'?'':late<=0?' · '+Math.round(-late)+' min early':late<120?' · '+Math.round(late)+' min after':late<2880?' · '+(late/60).toFixed(1)+' h after':' · '+Math.round(late/1440)+' days after')]);}
  else steps.push(['Arrived',fAt(r.at)+' · not on a schedule']);
  if(r.state==='failed')steps.push(['Result','Nothing was loaded']);
  else if(r.state==='duplicate')steps.push(['Result',fm(r.read)+' rows read, none new']);
  else{steps.push(['Checked','Against '+r.parts.length+' dataset contract'+(r.parts.length>1?'s':'')]);
    steps.push(['Loaded',fm(r.rows)+' rows'+(r.rej?' · '+r.rej+' held':'')]);
    const ms=O.models.filter(m=>m.inputs.some(i=>r.parts.some(p=>dsName(p.ds)===i)));
    if(ms.length)steps.push(['Models rebuilt',ms.map(m=>m.name).join(', ')]);}
  if(r.c0||r.c1)steps.push(['Covers',span(r.c0,r.c1)]);
  const body=[sec('What happened',kv(steps))];
  if(r.error)body.push(sec('Why it failed',$('div',{class:'callout c',text:r.error})));
  if(r.note)body.push(sec('Note',$('div',{class:'callout',text:r.note})));
  if(r.parts.length){const tb=$('table',{class:'mini'});
    tb.innerHTML='<thead><tr><th>Dataset</th><th>Rows</th><th>Usual</th><th>Held</th><th>Covers</th></tr></thead>';
    const b=$('tbody');r.parts.forEach(p=>{const tr=$('tr');
      tr.innerHTML=`<td>${esc(dsName(p.ds))}</td><td>${fm(p.rows)}</td><td>${p.usual!=null?'~'+fm(p.usual):'—'}</td><td>${p.rej||'—'}</td><td>${span(p.lo,p.hi)}</td>`;
      tr.title='Open these rows in Raw data';tr.addEventListener('click',()=>openRaw(p.ds,{dlv:p.id,tab:p.rej?'held':'rows'}));b.append(tr);});
    tb.append(b);
    body.push(sec('What it carried',$('div',{class:'tw0'},[tb]),
      $('p',{class:'base',style:'margin:6px 0 0',text:'One delivery per dataset. Usual is the median of the last four arrivals on the same weekday. Click a line to see its rows.'})));}
  const checks=[];
  if(r.state!=='failed'){
    checks.push([r.drift?'w':'g','Columns and types',r.drift||'Match the contract']);
    checks.push([r.rej?'w':'g','Every row readable',r.rej?r.rej+' rows could not be read and are held':'Yes']);
    checks.push([r.state==='duplicate'?'w':'g','Seen before',r.state==='duplicate'?'Every row already loaded':r.sum?'No: new checksum, new rows':'No']);
    const u=r.parts.filter(p=>p.usual!=null);
    if(u.length)checks.push(['g','Volume against usual','Within the usual range for a '+DOW[pt(r.at).getDay()]]);
    const cl=$('div',{class:'checks'});checks.forEach(([c,k,v])=>cl.append($('div',{class:'ck '+c},[$('i',{text:c==='g'?'✓':'!'}),$('b',{text:k}),$('span',{text:v})])));
    body.push(sec('Checks on arrival',cl));}
  const f=[];if(r.file)f.push(['Name',r.file]);if(r.bytes)f.push(['Size',fBytes(r.bytes)]);if(r.sum)f.push(['Checksum','sha256:'+r.sum+'…']);
  f.push(['Connection',r.how===s.how?s.conn:'Uploaded by hand in this screen'],['Arrival id',r.id]);
  if(r.parts.length)f.push(['Delivery ids',r.parts[0].id+(r.parts.length>1?' – '+r.parts[r.parts.length-1].id:'')]);
  body.push(sec(r.file?'The file':'Reference',$('div',{class:'prov'},[kv(f)])));
  drawer(head,body);}
function slotDrawer(sl){const s=OX.src[sl.src];
  const body=[$('h3',{text:s.name}),$('div',{class:'sub'},[chip(sl.st),' expected '+fDow(sl.due)+' by '+fTime(sl.due)])];
  const rows=[['Arrives by',O.how[s.how]],['Should cover',s.covers],['Who it depends on',s.owner]];
  if(sl.at)rows.push(['Arrived',fAt(sl.at)]);
  if(sl.st==='upcoming')rows.push(['Due',rel(sl.due)]);
  if(sl.st==='overdue')rows.push(['Overdue by',rel(sl.due).replace(' ago','')]);
  body.push(sec('The expectation',kv(rows)));
  if(sl.note)body.push(sec('What is known',$('div',{class:'callout c',text:sl.note})));
  if(sl.st==='overdue')body.push(sec('What it touches',$('div',{class:'callout',text:
    'Marketing spend, cost per booked job, acquisition cost and marketing % of revenue have no Offline print figure for November. They show "no data" for that channel and month rather than a zero.'}),
    $('p',{style:'margin:8px 0 0'},[link('See the gap in the Spend item model',()=>openModel('spend_item',{tab:'exc'}))])));
  if(sl.st==='recovered'){const fr=OX.run[sl.run],rc=OX.run[sl.rec];
    body.push(sec('What happened',$('div',{class:'callout c',text:fr.error}),
      $('p',{style:'margin:8px 0 0',class:'base',text:'Nothing was lost. The sync on '+fDate(rc.at)+' reached back to the last success and carried these days too.'}),
      $('p',{style:'margin:6px 0 0'},[link('Open the failed attempt',()=>runDrawer(fr.id)),' · ',link('Open the arrival that covered it',()=>runDrawer(rc.id))])));}
  else if(sl.run)body.push($('p',{},[link('Open this arrival',()=>runDrawer(sl.run))]));
  if(sl.st==='upcoming'&&s.how!=='api')body.push(sec('If it does not come',note(s.fail)));
  drawer(body);}
function sourceDrawer(id){const s=OX.src[id];
  const body=[$('h3',{text:s.name}),$('div',{class:'sub'},[chip(s.status),' '+O.how[s.how]+' · '+s.cadence.toLowerCase()])];
  body.push(sec('How it is expected to arrive',kv([['Connection',s.conn],['Transport',O.how[s.how]],['Schedule',s.cadence+(s.cadence.includes('by')?' at ':', by ')+s.due],
    ['Allowed lateness',s.grace_h?s.grace_h+' h':'None: the deadline is the deadline'],['Format',s.fmt],['Picks up from',s.inc],['Each arrival covers',s.covers],
    ['Depends on',s.owner],['If it fails',s.fail]])));
  body.push(sec('How it has behaved',kv([['On time',s.ontime+' of '+s.past.length+' since '+fDate(O.onboarded)],
    ['Last received',s.last?fAt(s.last.at):'—'],['Data through',s.thru],['Next expected',s.next?fDow(s.next.due)+', '+fTime(s.next.due):'—']])));
  const l=$('div',{class:'chips'});s.datasets.forEach(i=>l.append($('button',{class:'tag',type:'button',text:dsName(i),onclick:()=>openRaw(i)})));
  body.push(sec('Datasets it fills',l));
  body.push($('p',{},[link('See everything received from '+s.name,()=>{OS.rsrc=s.id;OS.rper='all';OS.rstate='';OS.rhow='';OS.rq='';closeDr();show('received');})]));
  drawer(body);}
function rawRowDrawer(di,j){const d=O.datasets[di],m=d.meta[j],p=OX.dlv[m[0]],r=p.run,s=OX.src[d.src];
  const body=[$('h3',{text:d.id}),$('div',{class:'sub',text:'Raw row · '+d.key+' = '+m[1]})];
  body.push(sec('As delivered',kv(d.cols.map((c,i)=>[c.n,d.rows[j][i]]))));
  body.push(sec('Where it came from',$('div',{class:'prov'},[kv([['Delivery',m[0]],['Received',fAt(r.at)],['Arrived by',O.how[r.how]+(r.file?' · '+r.file:'')],
    ['Sent by',r.by],['Place in source',m[2]],['Source',s.name]])]),
    $('p',{style:'margin:8px 0 0'},[link('Open the arrival',()=>runDrawer(r.id))])));
  const u=OX.used.get(di+'|'+m[1])||[];
  if(u.length){const l=$('div',{class:'lin'});u.slice(0,8).forEach(([mid,ri])=>{const mo=OX.model[mid];
    l.append($('button',{class:'linr',type:'button',onclick:()=>modelRowDrawer(mid,ri)},[$('b',{text:mo.name}),$('span',{text:mo.cols[0]+' = '+mo.rows[ri].v[0]})]));});
    body.push(sec('Model rows built from it',l));}
  else body.push(sec('Model rows built from it',note('None among the model rows loaded in this prototype.')));
  drawer(body);}
function modelRowDrawer(mid,ri){const m=OX.model[mid],r=m.rows[ri];
  const body=[$('h3',{text:m.name}),$('div',{class:'sub',text:'Model row · '+m.cols[0]+' = '+r.v[0]})];
  body.push(sec('The clean row',kv(m.cols.map((c,i)=>[c,cellText(r.v[i])]))));
  const l=$('div',{class:'lin'});
  r.lin.forEach(([di,k])=>{const d=O.datasets[di],j=d.rowIdx.get(k);if(j==null)return;const mm=d.meta[j],run=OX.dlv[mm[0]].run;
    l.append($('button',{class:'linr',type:'button',onclick:()=>rawRowDrawer(di,j)},[$('b',{text:d.id}),
      $('span',{text:d.key+' = '+k+' · '+mm[0]+' · received '+fDate(run.at)+' by '+O.how[run.how].toLowerCase()})]));});
  body.push(sec('Built from these raw rows',l,$('p',{class:'base',style:'margin:6px 0 0',text:'Every model row names the rows it came from, and every raw row names its delivery. Click one to follow it back.'})));
  const c=$('div',{class:'chips'});m.metrics.forEach(x=>c.append($('span',{class:'tag s',text:x})));
  body.push(sec('Measures that read this model',c));
  drawer(body);}

/* ---------------- views ---------------- */
const asOf=()=>'as of '+fDow(O.now)+', '+fTime(O.now);
function strip14(s){const w=$('div',{class:'strip'});
  for(let i=13;i>=0;i--){const day=addDays(O.now,-i),sl=(OX.slots[s.id]||[]).find(x=>dayKey(x.due)===day);
    const c=$('i',{class:'cell '+(sl?sl.st:'none')});
    if(sl){c.addEventListener('pointerenter',e=>tipAt(e,`<div style="font-weight:600">${fDow(sl.due)}</div>${STATE[sl.st][0]}${sl.at?' · arrived '+fTime(sl.at):''}`));
      c.addEventListener('pointerleave',tipOff);}
    w.append(c);}
  return w;}
function attention(){const out=[],wk=7*864e5,now=pt(O.now);
  O.slots.filter(x=>x.st==='overdue').forEach(x=>{const s=OX.src[x.src];out.push({c:'c',g:'!',
    t:s.name+': no row for November',d:'Due '+fDate(x.due)+', '+rel(x.due)+' · depends on '+s.owner+' · Offline print spend for November reads as no data',on:()=>slotDrawer(x)});});
  O.datasets.forEach((d,i)=>{if(d.rejected.length)out.push({c:'w',g:'◔',t:d.rejected.length+' rows of '+d.id+' are held',
    d:'Unreadable against the contract since the backfill on '+fDate(OX.dlv[d.rejected[0].dlv].run.at)+' · the other '+fm(d.total)+' rows loaded',on:()=>openRaw(i,{tab:'held'})});});
  O.slots.filter(x=>x.st==='late'&&now-pt(x.due)<wk).forEach(x=>{const s=OX.src[x.src];out.push({c:'w',g:'◐',
    t:s.name+' arrived '+Math.round((pt(x.at)-pt(x.due))/864e5)+' days late',d:'Expected '+fDow(x.due)+', arrived '+fDow(x.at)+' · covers '+span(OX.run[x.run].c0,OX.run[x.run].c1),on:()=>runDrawer(x.run)});});
  O.runs.filter(r=>r.state==='duplicate'&&now-pt(r.at)<wk).forEach(r=>out.push({c:'n',g:'⧉',t:r.file+' added nothing',
    d:'Uploaded '+rel(r.at)+' by '+r.by+' · '+fm(r.read)+' rows, all already loaded',on:()=>runDrawer(r.id)}));
  return out;}
V.data={t:'Status',data:1,sub:asOf,build(){
  const out=$('div',{class:'grid'});
  const cur=O.sources.filter(s=>s.status==='current').length,now=pt(O.now);
  const wkRuns=O.runs.filter(r=>now-pt(r.at)<7*864e5&&now>=pt(r.at));
  const nextWk=O.slots.filter(x=>x.st==='upcoming'&&pt(x.due)-now<7*864e5).length;
  const held=O.datasets.reduce((a,d)=>a+d.rejected.length,0);
  const tg=$('div',{class:'temps'});
  const tile=(k,v,sub,on,odd)=>{const t=$('button',{class:'t'+(odd?' odd':''),type:'button'});
    t.append($('div',{class:'k',style:'padding-right:0;min-height:0',text:k}),$('div',{class:'v',text:v}),$('div',{class:'d'},[$('span',{class:'base',text:sub})]));
    t.addEventListener('click',on);return t;};
  tg.append(tile('Sources current',cur+' of '+O.sources.length,'Not: '+O.sources.filter(s=>s.status!=='current').map(s=>s.name).join(', '),()=>show('expected'),cur<O.sources.length));
  tg.append(tile('Arrivals, last 7 days',fm(wkRuns.length),fm(wkRuns.reduce((a,r)=>a+r.rows,0))+' rows loaded',()=>{OS.rper='7';OS.rsrc=OS.rstate=OS.rhow=OS.rq='';show('received');}));
  tg.append(tile('Expected, next 7 days',fm(nextWk),'next by hand: '+(()=>{const x=O.slots.find(q=>q.st==='upcoming'&&OX.src[q.src].how!=='api');return OX.src[x.src].name+', '+fDow(x.due);})(),()=>show('expected')));
  tg.append(tile('Rows held back',fm(held),'unreadable, kept aside, not lost',()=>openRaw(0,{tab:'held'}),held>0));
  out.append(tg);
  const at=attention(),hl=$('div',{class:'hl'});
  at.forEach(a=>{const b=$('button',{class:'hr',type:'button'});
    b.append($('div',{class:'ic sc-'+a.c,style:'font-size:15px',text:a.g}));
    b.append($('div',{class:'tx'},[$('b',{text:a.t}),$('span',{text:a.d})]));
    b.append($('div',{class:'amt',html:'<small>open</small>'}));b.addEventListener('click',a.on);hl.append(b);});
  out.append(card('Worth a look','Ordered by what it does to the numbers. Everything else arrived as expected.',hl));
  const tw=$('div',{class:'tw'}),tb=$('table');
  tb.innerHTML='<thead><tr><th>Source</th><th style="text-align:left">Arrives by</th><th>Last received</th><th>Data through</th><th>Next expected</th><th style="text-align:left">Last 14 days</th><th style="text-align:left">State</th></tr></thead>';
  const bd=$('tbody');
  O.sources.forEach(s=>{const tr=$('tr');
    tr.innerHTML=`<td>${s.name}</td><td class="tx">${O.how[s.how]}</td><td>${s.last?fAt(s.last.at):'—'}</td><td>${s.thru}</td><td>${s.open.length?'<span class="dn">overdue since '+fDate(s.open[0].due)+'</span>':s.next?fDow(s.next.due)+', '+fTime(s.next.due):'—'}</td>`;
    tr.append($('td',{},[strip14(s)]),$('td',{class:'tx'},[chip(s.status)]));
    tr.addEventListener('click',()=>sourceDrawer(s.id));bd.append(tr);});
  tb.append(bd);tw.append(tb);
  out.append(card('Every source','Nine ways in, twenty-six datasets. Click a source for how it is set up and how it has behaved.',[tw,legend()]));
  return out;}};
function legend(){return $('div',{class:'lg'},['ontime','late','recovered','overdue','upcoming'].map(k=>
  $('div',{},[$('i',{class:'cell '+k,style:'margin-right:5px;vertical-align:-2px'}),STATE[k][0]])));}

V.expected={t:'Expected',data:1,sub:asOf,build(){
  const out=$('div',{class:'grid'});
  // coming up: dated arrivals that depend on a person or a file, then the nightly ones in one line
  const up=O.slots.filter(x=>(x.st==='upcoming'||x.st==='overdue')&&OX.src[x.src].how!=='api');
  const seen=new Set(),hl=$('div',{class:'hl'});
  up.sort((a,b)=>(a.st==='overdue'?0:1)-(b.st==='overdue'?0:1)||pt(a.due)-pt(b.due)).forEach(x=>{
    if(x.st==='upcoming'&&seen.has(x.src))return;seen.add(x.src);const s=OX.src[x.src];
    const b=$('button',{class:'hr',type:'button'});
    b.append($('div',{class:'ic sc-'+(x.st==='overdue'?'c':'n'),text:x.st==='overdue'?'!':'○'}));
    b.append($('div',{class:'tx'},[$('b',{text:s.name+(x.st==='overdue'?': November row':'')}),
      $('span',{text:O.how[s.how]+' · '+s.covers+' · depends on '+s.owner})]));
    b.append($('div',{class:'amt',html:`${fDow(x.due)}<small>${x.st==='overdue'?'overdue, '+rel(x.due):'by '+fTime(x.due)+' · '+rel(x.due)}</small>`}));
    b.addEventListener('click',()=>slotDrawer(x));hl.append(b);});
  const api=O.sources.filter(s=>s.how==='api');
  hl.append($('div',{class:'hr',style:'cursor:default'},[$('div',{class:'ic sc-n',text:'↻'}),
    $('div',{class:'tx'},[$('b',{text:'Every night, without anyone'}),$('span',{text:api.map(s=>s.name+' '+s.due).join(' · ')})]),
    $('div',{class:'amt',html:'tonight<small>'+api.length+' syncs</small>'})]));
  out.append(card('Coming up','What should arrive next, when, and who it depends on.',hl));

  // calendar: one row per source, one column per day
  const back=OS.win==='5w'?35:Math.round((pt(dayKey(O.now))-pt(O.onboarded))/864e5),fwd=14;
  const daysL=[];for(let i=-back;i<=fwd;i++)daysL.push(addDays(O.now,i));
  const today=dayKey(O.now);
  const cal=$('div',{class:'cal',style:`grid-template-columns:minmax(128px,auto) repeat(${daysL.length},15px)`});
  cal.append($('div',{class:'cl'}));
  const firstOfNext=daysL.findIndex(d=>pt(d).getDate()===1);
  daysL.forEach((d,ix)=>{const x=pt(d),first=x.getDate()===1||(ix===0&&(firstOfNext<0||firstOfNext>3));
    cal.append($('div',{class:'ch'+(d===today?' today':'')+(x.getDay()===0||x.getDay()===6?' we':'')},
      [first?$('b',{text:MON3[x.getMonth()]}):null,$('span',{text:x.getDay()===1||d===today?String(x.getDate()):''})]));});
  O.sources.forEach(s=>{
    cal.append($('button',{class:'cl',type:'button',text:s.name,onclick:()=>sourceDrawer(s.id)}));
    const by={};(OX.slots[s.id]||[]).forEach(x=>by[dayKey(x.due)]=x);
    daysL.forEach(d=>{const sl=by[d],x=pt(d);
      const c=$(sl?'button':'div',{class:'cc'+(d===today?' today':'')+(x.getDay()===0||x.getDay()===6?' we':''),type:sl?'button':null,
        'aria-label':sl?s.name+', '+fDow(d)+': '+STATE[sl.st][0]:null},[sl?$('i',{class:'cell '+sl.st}):null]);
      if(sl){c.addEventListener('click',()=>slotDrawer(sl));
        c.addEventListener('pointerenter',e=>tipAt(e,`<div style="font-weight:600">${s.name} · ${fDow(sl.due)}</div>
          <div class="r"><span>Expected by</span><b>${fTime(sl.due)}</b></div>${sl.at?`<div class="r"><span>Arrived</span><b>${fAt(sl.at)}</b></div>`:''}
          <div>${STATE[sl.st][0]}</div>`));c.addEventListener('pointerleave',tipOff);}
      cal.append(c);});});
  const sel=$('select',{class:'sel',style:'max-width:none',id:'calwin','aria-label':'Calendar window'});
  [['5w','Last 5 weeks and next 2'],['all','Since onboarding and next 2 weeks']].forEach(([v,l])=>sel.append($('option',{value:v,text:l})));
  sel.value=OS.win;sel.addEventListener('change',()=>{OS.win=sel.value;show('expected');});
  const cw=$('div',{class:'calw'},[cal]);
  out.append(card('Expected against received','One square per expected arrival. Today is outlined. Click a square for what happened.',
    [$('div',{class:'tools'},[sel]),cw,legend()]));
  requestAnimationFrame(()=>{const t=cw.querySelector('.ch.today');if(t)cw.scrollLeft=Math.max(0,t.offsetLeft-cw.clientWidth+15*16);});

  const tw=$('div',{class:'tw'}),tb=$('table');
  tb.innerHTML='<thead><tr><th>Source</th><th style="text-align:left">Arrives by</th><th style="text-align:left">When</th><th style="text-align:left">Each arrival covers</th><th style="text-align:left">Depends on</th><th>Datasets</th><th>On time</th></tr></thead>';
  const bd=$('tbody');
  O.sources.forEach(s=>{const tr=$('tr');
    tr.innerHTML=`<td>${s.name}</td><td class="tx">${O.how[s.how]}</td><td class="tx">${s.cadence}${s.cadence.includes('by')?' at ':', by '}${s.due}</td><td class="tx wrap">${s.covers}</td><td class="tx">${s.owner}</td><td>${s.datasets.length}</td><td>${s.ontime} of ${s.past.length}</td>`;
    tr.addEventListener('click',()=>sourceDrawer(s.id));bd.append(tr);});
  tb.append(bd);tw.append(tb);
  out.append(card('What each source is expected to deliver','The standing arrangement. On time is counted since onboarding on '+fDate(O.onboarded)+'.',tw));
  return out;}};

V.received={t:'Received',data:1,sub:asOf,build(){
  const out=$('div',{class:'grid'});
  const tools=$('div',{class:'tools'});
  const mk=(id,key,opts)=>{const s=$('select',{class:'sel',id,'aria-label':id});opts.forEach(([v,l])=>s.append($('option',{value:v,text:l})));
    s.value=OS[key];s.addEventListener('change',()=>{OS[key]=s.value;OS.rn=40;render();});return s;};
  const q=$('input',{class:'inp',type:'search',id:'rq',placeholder:'Search file, source, person or id',value:OS.rq,'aria-label':'Search arrivals'});
  q.addEventListener('input',()=>{OS.rq=q.value;OS.rn=40;render();});
  const cnt=$('span',{class:'base'});
  tools.append(q,mk('rsrc','rsrc',[['','All sources'],...O.sources.map(s=>[s.id,s.name])]),
    mk('rstate','rstate',[['','Any outcome'],['loaded','Loaded'],['late','Arrived late'],['failed','Failed'],['held','Rows held'],['duplicate','Nothing new'],['superseded','Replaced since'],['notes','With a note']]),
    mk('rhow','rhow',[['','Any way in'],...Object.entries(O.how)]),
    mk('rper','rper',[['7','Last 7 days'],['30','Last 30 days'],['all','Since onboarding']]),cnt);
  const lateRuns=new Set(O.slots.filter(x=>x.st==='late').map(x=>x.run));
  const tw=$('div',{class:'tw'}),tb=$('table');
  tb.innerHTML='<thead><tr><th>Received</th><th style="text-align:left">Source</th><th style="text-align:left">Way in</th><th style="text-align:left">Sent by</th><th style="text-align:left">What</th><th>Rows</th><th>Held</th><th>Covers</th><th style="text-align:left">Outcome</th></tr></thead>';
  const bd=$('tbody');tb.append(bd);tw.append(tb);
  const more=$('button',{class:'btn',type:'button',text:'Show 40 more'});more.addEventListener('click',()=>{OS.rn+=40;render();});
  function render(){const now=pt(O.now),ql=OS.rq.trim().toLowerCase();
    const rows=O.runs.filter(r=>{
      if(OS.rsrc&&r.src!==OS.rsrc)return false;if(OS.rhow&&r.how!==OS.rhow)return false;
      if(OS.rper!=='all'&&now-pt(r.at)>(+OS.rper)*864e5)return false;
      const st=OS.rstate;
      if(st==='late'&&!lateRuns.has(r.id))return false;if(st==='held'&&!r.rej)return false;if(st==='notes'&&!r.note&&!r.drift)return false;
      if(st&&!['late','held','notes'].includes(st)&&r.state!==st)return false;
      if(ql&&!(r.id+' '+OX.src[r.src].name+' '+r.by+' '+r.file+' '+r.parts.map(p=>p.id+' '+dsName(p.ds)).join(' ')).toLowerCase().includes(ql))return false;
      return true;}).reverse();
    bd.replaceChildren();
    rows.slice(0,OS.rn).forEach(r=>{const tr=$('tr'),s=OX.src[r.src];
      const what=r.file||(r.parts.length?r.parts.length+' dataset'+(r.parts.length>1?'s':''):r.state==='failed'?'nothing':'no changes');
      tr.innerHTML=`<td>${fAt(r.at)}</td><td class="tx">${s.name}${r.kind==='backfill'?' <span class="pill b">backfill</span>':''}</td><td class="tx">${O.how[r.how]}</td><td class="tx">${r.by}</td>
        <td class="tx" title="${esc(what)}">${esc(what.length>38?what.slice(0,36)+'…':what)}</td><td>${r.state==='failed'?'—':fm(r.rows)}</td><td>${r.rej||'·'}</td><td>${span(r.c0,r.c1)}</td>`;
      const c=$('td',{class:'tx'},[chip(r.rej?'partial':r.state),lateRuns.has(r.id)?chip('late'):null,r.drift?$('span',{class:'chip w'},[$('i',{text:'Δ'}),'Shape changed']):null]);
      tr.append(c);tr.addEventListener('click',()=>runDrawer(r.id));bd.append(tr);});
    if(!rows.length)bd.append($('tr',{style:'cursor:default'},[$('td',{colspan:'9',class:'empty',text:'Nothing arrived that matches. Widen the period or clear a filter.'})]));
    cnt.textContent=fm(rows.length)+' arrivals · '+fm(rows.reduce((a,r)=>a+r.rows,0))+' rows';
    more.style.display=rows.length>OS.rn?'':'none';}
  out.append(card('Everything that arrived','An arrival is one sync, one file or one sheet read. It lands as one delivery per dataset. Click a line for what it carried and how it was checked.',[tools,tw,more]));
  render();return out;}};

function dsPicker(){const s=$('select',{class:'sel big',id:'dspick','aria-label':'Dataset'});
  O.sources.forEach(src=>{const g=$('optgroup',{label:src.name});src.datasets.forEach(i=>g.append($('option',{value:String(i),text:dsName(i)+'  ·  '+fm(O.datasets[i].total)})));s.append(g);});
  s.value=String(OS.ds);s.addEventListener('change',()=>{OS.ds=+s.value;OS.dsTab='rows';OS.dsDlv='';show('raw');});return s;}
V.raw={t:'Raw data',data:1,sub:()=>'rows exactly as they arrived',build(){
  const out=$('div',{class:'grid'}),di=OS.ds,d=O.datasets[di],s=OX.src[d.src];
  const dl=O.runs.flatMap(r=>r.parts.filter(p=>p.ds===di));
  const lastD=[...dl].reverse().find(p=>p.state!=='duplicate');
  const head=$('div',{class:'c'});
  head.append($('div',{class:'dshead'},[dsPicker(),$('div',{class:'chips'},[
    $('button',{class:'tag',type:'button',text:s.name+' · '+O.how[s.how],onclick:()=>sourceDrawer(s.id)}),
    $('span',{class:'tag s',text:d.bind==='event'?'Each row is something that happened':'Each row is how something stood'}),
    $('span',{class:'tag s',text:'time: '+d.tf}),$('span',{class:'tag s',text:'known to the '+d.grain}),$('span',{class:'tag s',text:'key: '+d.key})])]));
  head.append($('div',{class:'facts'},[
    ['Rows',fm(d.total)],['Covers',span(d.lo,d.hi)],['Deliveries',fm(dl.length)],['Last delivery',lastD?fAt(lastD.run.at):'—'],['Held rows',String(d.rejected.length)]]
    .map(([k,v])=>$('div',{},[$('div',{class:'lbl',text:k}),$('div',{class:'mv',style:'font-size:15px',text:v})]))));
  out.append(head);
  out.append(tabs([['rows','Rows',d.total],['contract','Contract',d.cols.length],['held','Held rows',d.rejected.length],['deliveries','Deliveries',dl.length]],OS.dsTab,k=>{OS.dsTab=k;show('raw');}));
  if(OS.dsTab==='rows'){
    const inSlice=new Map();d.meta.forEach(m=>inSlice.set(m[0],(inSlice.get(m[0])||0)+1));
    const sel=$('select',{class:'sel',id:'dsdlv','aria-label':'Delivery'});
    sel.append($('option',{value:'',text:'All deliveries'}));
    [...inSlice.keys()].sort().reverse().forEach(id=>sel.append($('option',{value:id,text:id+' · '+fDate(OX.dlv[id].run.at)+' · '+inSlice.get(id)+' here'})));
    if(OS.dsDlv&&!inSlice.has(OS.dsDlv))sel.append($('option',{value:OS.dsDlv,text:OS.dsDlv+' · '+fDate(OX.dlv[OS.dsDlv].run.at)+' · none loaded here'}));
    sel.value=OS.dsDlv;sel.addEventListener('change',()=>{OS.dsDlv=sel.value;show('raw');});
    let rows=d.rows.map((v,j)=>({v,j,m:d.meta[j]}));
    if(OS.dsDlv)rows=rows.filter(r=>r.m[0]===OS.dsDlv);
    const t=dataTable({cols:d.cols,rows,pre:[{n:'delivery',get:r=>r.m[0]},{n:'received',get:r=>fDate(OX.dlv[r.m[0]].run.at)}],
      onRow:r=>rawRowDrawer(di,r.j),foot:fm(d.total)+' in the dataset'});
    t.querySelector('.tools').prepend(sel);
    out.append(card('Rows','Values are shown untouched: nothing renamed, converted or corrected. Type under a heading to filter that column.',[t,
      $('p',{class:'base',style:'margin:8px 0 0',text:'This prototype loads the most recent '+fm(d.rows.length)+' rows, plus any row a loaded model row was built from.'})]));
    if(OX.openRow!=null){const j=d.rowIdx.get(OX.openRow);OX.openRow=null;if(j!=null)setTimeout(()=>rawRowDrawer(di,j),0);}
  }else if(OS.dsTab==='contract'){
    const tw=$('div',{class:'tw'}),tb=$('table');
    tb.innerHTML='<thead><tr><th>Column</th><th style="text-align:left">Type</th><th style="text-align:left;min-width:150px">Filled</th><th style="text-align:left">Worth knowing</th></tr></thead>';
    const bd=$('tbody');d.cols.forEach(c=>{const tr=$('tr',{style:'cursor:default'});
      tr.innerHTML=`<td style="font-family:var(--mono)">${esc(c.n)}</td><td class="tx">${c.t}</td>
        <td class="tx"><div class="fill"><div class="mt"><div class="mf" style="width:${c.fill}%;background:${c.fill<70?'var(--serious)':'var(--seq-4)'}"></div></div><span class="mv">${c.fill}%</span></div></td>
        <td class="tx wrap">${esc(c.note)}</td>`;bd.append(tr);});
    tb.append(bd);tw.append(tb);
    const decl=`dataset ${d.id} {\n    origin        delivered\n    time_binding  ${d.bind}\n    time_field    ${d.tf}\n    time_grain    ${d.grain}\n    key           ${d.key}\n    feed          ${s.name}: ${O.how[s.how].toLowerCase()}, ${s.cadence.toLowerCase()}\n}`;
    out.append(card('What arriving rows are checked against','Types are read from every row in the dataset, not from the slice loaded here. Filled is the share of rows with a value.',[tw]));
    out.append(card('Declaration','The same thing as configuration.',$('pre',{class:'cfg',text:decl})));
  }else if(OS.dsTab==='held'){
    if(!d.rejected.length)out.append(card('Held rows','',note('Every row delivered to this dataset could be read. Nothing is held.')));
    else{const l=$('div',{class:'grid'});
      d.rejected.forEach(r=>{const run=OX.dlv[r.dlv].run;
        l.append($('div',{class:'held'},[$('div',{class:'hh'},[chip('partial','Held'),$('b',{text:'Line '+r.line}),
          $('span',{class:'base',text:r.dlv+' · received '+fDate(run.at)+' in the '+(run.kind==='backfill'?'backfill':'sync')}),link('Open the arrival',()=>runDrawer(run.id))]),
          $('p',{text:r.why}),$('pre',{class:'cfg',text:r.text})]));});
      out.append(card('Held rows','These arrived and could not be read against the contract. They are kept exactly as delivered, counted in no model and no measure, until someone decides.',l));}
  }else{
    const tw=$('div',{class:'tw'}),tb=$('table');
    tb.innerHTML='<thead><tr><th>Delivery</th><th>Received</th><th style="text-align:left">Way in</th><th>Rows</th><th>Usual</th><th>Held</th><th>Covers</th><th style="text-align:left">Outcome</th></tr></thead>';
    const bd=$('tbody');[...dl].reverse().slice(0,60).forEach(p=>{const tr=$('tr');
      tr.innerHTML=`<td style="font-family:var(--mono)">${p.id}</td><td>${fAt(p.run.at)}</td><td class="tx">${O.how[p.run.how]}</td><td>${fm(p.rows)}</td><td>${p.usual!=null?'~'+fm(p.usual):'—'}</td><td>${p.rej||'·'}</td><td>${span(p.lo,p.hi)}</td>`;
      tr.append($('td',{class:'tx'},[chip(p.state)]));tr.addEventListener('click',()=>runDrawer(p.run.id));bd.append(tr);});
    tb.append(bd);tw.append(tb);
    out.append(card('Deliveries into this dataset',dl.length>60?'The latest 60 of '+fm(dl.length)+'.':'All '+dl.length+'.',tw));}
  return out;}};

V.models={t:'Models',data:1,sub:()=>'clean rows the measures are calculated on',build(){
  const out=$('div',{class:'grid'}),m=OX.model[OS.model];
  const pick=$('div',{class:'mpick'});
  O.models.forEach(x=>{const b=$('button',{type:'button','aria-pressed':String(x.id===m.id)},[$('b',{text:x.name}),$('span',{text:fm(x.total)+' rows'})]);
    b.addEventListener('click',()=>{OS.model=x.id;OS.mTab='rows';show('models');});pick.append(b);});
  out.append(pick);
  const head=$('div',{class:'c'});
  head.append($('header',{},[$('h3',{style:'font-size:15px',text:m.name}),$('span',{class:'tag s',text:m.kind}),$('span',{class:'tag s',text:m.grain})]));
  head.append($('p',{class:'lead',text:m.desc}));
  const flow=$('div',{class:'flow'});
  const cin=$('div',{class:'fcol'},[$('div',{class:'lbl',text:'Reads'})]);
  m.inputs.forEach(i=>{const isM=!!OX.model[i];
    cin.append($('button',{class:'tag'+(isM?' m':''),type:'button',text:(isM?'model ':'')+i,onclick:()=>isM?openModel(i):openRaw(OX.dsIdx[i])}));});
  const cm=$('div',{class:'fcol mid'},[$('div',{class:'lbl',text:'Builds'}),$('div',{class:'fbox'},[$('b',{text:m.name}),$('span',{text:fm(m.total)+' rows'}),$('span',{text:'rebuilt '+fAt(m.built)})])]);
  const co=$('div',{class:'fcol'},[$('div',{class:'lbl',text:'Measured on it'})]);
  m.metrics.forEach(x=>co.append($('span',{class:'tag s',text:x})));
  flow.append(cin,$('div',{class:'arr','aria-hidden':'true',text:'→'}),cm,$('div',{class:'arr','aria-hidden':'true',text:'→'}),co);
  head.append(flow);
  head.append($('div',{class:'facts'},m.stats.map(([k,v])=>$('div',{},[$('div',{class:'lbl',text:k}),$('div',{class:'mv',style:'font-size:15px',text:fm(v)})]))));
  out.append(head);
  out.append(tabs([['rows','Rows',m.total],['def','How it is built'],m.exc?['exc','Exceptions',m.exc.n]:null].filter(Boolean),OS.mTab,k=>{OS.mTab=k;show('models');}));
  if(OS.mTab==='rows'){
    const rows=m.rows.map((r,ri)=>({v:r.v,ri}));
    out.append(card('Rows','One clean row each. Click a row to see the raw rows it was built from and the deliveries that carried them.',[
      dataTable({cols:m.cols.map(n=>({n})),rows,onRow:r=>modelRowDrawer(m.id,r.ri),foot:fm(m.total)+' in the model'}),
      $('p',{class:'base',style:'margin:8px 0 0',text:'This prototype loads the most recent '+fm(m.rows.length)+' rows. Counts above are for the whole model.'})]));
  }else if(OS.mTab==='def'){
    out.append(card('The rule, in words','',$('p',{class:'lead',style:'margin:0',text:m.rule})));
    out.append(card('The rule, as configuration','Declarative. A model may fold rows together or join them; it never adds amounts up. Adding up belongs to a measure.',$('pre',{class:'cfg',text:m.config})));
  }else{const e=m.exc,tw=$('div',{class:'tw'}),tb=$('table');
    tb.innerHTML='<thead><tr>'+e.cols.map(c=>`<th>${esc(c)}</th>`).join('')+'</tr></thead>';
    const bd=$('tbody');e.rows.forEach(r=>{const tr=$('tr',{style:'cursor:default'});
      r.forEach(v=>tr.append($('td',{class:typeof v==='number'?'':'tx',text:cellText(v)})));bd.append(tr);});
    tb.append(bd);tw.append(tb);
    out.append(card(e.title+' · '+fm(e.n),e.note,[tw,e.rows.length<e.n?$('p',{class:'base',style:'margin:8px 0 0',text:'The latest '+e.rows.length+' of '+fm(e.n)+'.'}):null]));}
  return out;}};
const ORDER_D=['data','expected','received','raw','models'];
