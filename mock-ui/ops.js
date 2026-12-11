/* The data side: monitoring what arrives, and a catalog of the configurable objects behind it.
   Reads ops.json (built by extract_ops.py). Shares the shell, drawer and helpers defined in
   index.html: $, fm, card, tipAt, tipOff, V, show, dr, drc, scrim, closeDr, rail.

   Two rules shape this file.
   1. Nothing here knows how many sources, datasets, models or tables there are, or what they are
      called. Every object is reached through a list page and has a page of its own.
   2. Everything shown comes from one of four places: configuration (names, descriptions, schedules,
      contracts, definitions, declared checks), the engine (counters and check results, the same shape
      for every object of a kind), the source system (its messages, quoted), or a person (signed notes).
      There is no written commentary about the data. */
let O=null;
const OX={};                       // lookups built once
const OS={win:'5w',calHow:'',calOdd:false,rq:'',rsrc:'',rstate:'',rhow:'',rper:'30',rn:40,tab:{},dlv:{},preset:{},lf:{}};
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
const fMonY=s=>{const d=pt(s);return MON3[d.getMonth()]+' '+d.getFullYear();};
function span(a,b){if(!a&&!b)return'—';if(!a)return'through '+fDate(b);if(!b)return'from '+fDate(a);
  if(a.slice(0,4)!==b.slice(0,4))return fMonY(a)+' – '+fMonY(b);
  return a===b?fDate(a):fDate(a)+' – '+fDate(b);}
const fBytes=n=>n==null?'—':n>=1e6?(n/1e6).toFixed(1)+' MB':n>=1e3?Math.round(n/1e3)+' KB':n+' B';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const plural=(n,w)=>fm(n)+' '+(n===1?w:/[^aeiou]y$/.test(w)?w.slice(0,-1)+'ies':w+'s');
const pct=x=>x>0&&x<1e-4?'under 0.01%':(x*100<1&&x>0?(x*100).toFixed(2):(x*100).toFixed(1))+'%';
const slug=id=>id.replace(/[._]/g,'-');

const STATE={
  ontime:['On time','g','●'],late:['Late','w','◐'],recovered:['Missed, then covered','w','↺'],
  overdue:['Overdue','c','!'],upcoming:['Expected','n','○'],
  loaded:['Loaded','g','●'],partial:['Loaded, rows held','w','◔'],failed:['Failed','c','✕'],
  duplicate:['Nothing new','n','⧉'],superseded:['Replaced since','n','⇄'],
  current:['Current','g','●'],behind:['Arrived late','w','◐'],missing:['Arrival overdue','c','!']};
const chipX=(c,g,label)=>$('span',{class:'chip '+c},[$('i',{text:g,'aria-hidden':'true'}),label]);
function chip(st,label){const s=STATE[st]||[st,'n','·'];return chipX(s[1],s[2],label||s[0]);}
const GLYPH={c:'!',w:'△',n:'○'};
function stChip(o){if(o.kind==='source')return chip(o.status);
  if(!o.issues)return null;const i=o.issues[0];
  if(!i)return chipX('g','●','No issues');
  return chipX(i.c,GLYPH[i.c],i.t+(o.issues.length>1?' +'+(o.issues.length-1):''));}
const oname=o=>o.name||o.id;
const KIND={dashboard:'Dashboard',measure:'Measure',dimension:'Dimension',model:'Model',dataset:'Dataset',source:'Source',table:'Lookup table'};

/* ---------------- lookups, lineage and status: all computed, nothing listed by hand ---------------- */
function down(id){const seen=[],q=[id];
  while(q.length)(OX.readers[q.shift()]||[]).forEach(m=>{if(!seen.includes(m)){seen.push(m);q.push(m);}});return seen;}
function impact(ids){const ms=new Set();
  ids.forEach(id=>down(id).forEach(x=>ms.add(x)));
  const on=new Set([...ids,...ms]);      // a measure is reached when anything it stands on is: its own source, or a source of one of its inputs
  return{models:[...ms].filter(m=>!ids.includes(m)),measures:MX.list.filter(m=>m.objs.some(o=>on.has(o)))};}
const feeds=im=>im.measures.length?'feeds '+plural(im.measures.length,'measure')+(im.models.length?' through '+plural(im.models.length,'model'):''):'nothing downstream';
const rankOf=o=>(o.issues[0]?{c:0,w:1,n:2}[o.issues[0].c]:3)*2+(o.star?0:1);
function prepOps(){
  OX.src={};O.sources.forEach(s=>{OX.src[s.id]=s;s.kind='source';s.route='source-'+slug(s.id);});
  OX.run={};OX.dlv={};
  O.runs.forEach(r=>{OX.run[r.id]=r;r.parts.forEach(p=>{p.run=r;OX.dlv[p.id]=p;});});
  OX.ds={};
  O.datasets.forEach((d,i)=>{d.i=i;d.kind='dataset';d.route='dataset-'+slug(d.id);d.dl=[];OX.ds[d.id]=d;
    d.rowIdx=new Map(d.meta.map((m,j)=>[m[1],j]));});
  O.runs.forEach(r=>r.parts.forEach(p=>O.datasets[p.ds].dl.push(p)));
  OX.model={};O.models.forEach(m=>{OX.model[m.id]=m;m.kind='model';m.route='model-'+slug(m.id);});
  OX.table={};O.tables.forEach(t=>{OX.table[t.id]=t;t.kind='table';t.route='table-'+slug(t.id);});
  OX.all=[...O.sources,...O.datasets,...O.models,...O.tables];
  OX.route={};OX.all.forEach(o=>OX.route[o.route]=o);
  OX.readers={};O.models.forEach(m=>m.inputs.forEach(i=>(OX.readers[i]=OX.readers[i]||[]).push(m.id)));
  prepMeasures();      // definitions are read and checked here, so lineage below can reach them
  // which shipped model rows are built from a given raw row
  OX.used=new Map();
  O.models.forEach(m=>m.rows.forEach((r,ri)=>r.lin.forEach(([d,k])=>{
    const key=d+'|'+k;if(!OX.used.has(key))OX.used.set(key,[]);OX.used.get(key).push([m.id,ri]);})));
  OX.slots={};O.slots.forEach(s=>{(OX.slots[s.src]=OX.slots[s.src]||[]).push(s);});
  const now=pt(O.now);
  O.sources.forEach(s=>{
    const sl=OX.slots[s.id]||[],past=sl.filter(x=>x.st!=='upcoming');
    const ok=O.runs.filter(r=>r.src===s.id&&(r.state==='loaded'||r.state==='superseded'));
    s.runs=O.runs.filter(r=>r.src===s.id);
    s.last=ok[ok.length-1];s.next=sl.find(x=>x.st==='upcoming');s.open=sl.filter(x=>x.st==='overdue');
    const week=past.filter(x=>now-pt(x.due)<7*864e5);
    s.status=s.open.length?'missing':week.some(x=>x.st==='late')?'behind':'current';
    s.rank=s.status==='missing'?0:s.status==='behind'?1:2;
    s.through=s.datasets.map(i=>O.datasets[i].hi).filter(Boolean).sort().pop();
    s.monthly=s.datasets.some(i=>O.datasets[i].grain==='month');
    s.thru=!s.through?'—':s.monthly?fMonY(s.through):fDate(s.through);
    s.past=past;s.ontime=past.filter(x=>x.st==='ontime').length;
    s.im=impact(s.datasets.map(i=>O.datasets[i].id));});
  O.datasets.forEach(d=>{const s=OX.src[d.src];d.im=impact([d.id]);d.issues=[];
    d.last=[...d.dl].reverse().find(p=>p.state!=='duplicate');
    if(s.open.length)d.issues.push({c:'c',t:'Arrival overdue'});
    if(d.rejected.length)d.issues.push({c:'w',t:plural(d.rejected.length,'row')+' held'});
    const oc=d.checks.filter(c=>c.open&&!c.tab).length;if(oc)d.issues.push({c:'w',t:plural(oc,'check')+' failing'});});
  O.models.forEach(m=>{m.im=impact([m.id]);m.issues=[];
    m.tables=O.tables.filter(t=>t.used.includes(m.id));
    const stop=m.checks.filter(c=>c.fail&&c.sev==='stop').length,warn=m.checks.filter(c=>c.fail&&c.sev!=='stop').length;
    if(stop)m.issues.push({c:'c',t:'Build stopped'});
    if(warn)m.issues.push({c:'w',t:plural(warn,'check')+' warning'});
    const up=m.inputs.filter(i=>OX.ds[i]?OX.ds[i].issues.length:OX.model[i].checks.some(c=>c.fail)).length;
    if(up)m.issues.push({c:'n',t:plural(up,'input')+' with open issues'});});
  O.tables.forEach(t=>{const im=impact(t.used);t.im={models:[...new Set([...t.used,...im.models])],measures:im.measures};});
  [...O.datasets,...O.models].forEach(o=>o.rank=rankOf(o));
  prepMeasureState();
  OX.findings=findings();
  // saving a file: the platform's capability when the page is published, a plain download when opened from disk
  OX.saver=window.claude&&window.claude.use?window.claude.use('downloads').catch(()=>null):Promise.resolve('local');
}
/* Open findings. Each kind is a typed result the engine has anyway; the wording is assembled from it. */
function findings(){const out=[],wk=7*864e5,now=pt(O.now);
  const push=(c,g,kind,t,d,on,im)=>out.push({c,g,kind,t,d:d.filter(Boolean).join(' · '),on,n:im?im.measures.length:0});
  O.slots.filter(x=>x.st==='overdue').forEach(x=>{const s=OX.src[x.src];
    push('c','!','Expected arrival overdue',s.name+(x.period?': '+x.period+' not delivered':': nothing arrived'),
      ['due '+fDow(x.due)+', '+rel(x.due),x.rule?'rule: '+x.rule:null,'depends on '+s.owner,feeds(s.im)],()=>slotDrawer(x),s.im);});
  O.models.forEach(m=>m.checks.filter(c=>c.fail&&c.sev==='stop').forEach(c=>push('c','✕','Build stopped',m.name+': '+c.rule,
    [fm(c.fail)+' of '+fm(c.of)+' rows','build of '+fAt(m.built),feeds(m.im)],()=>openObj(m,{tab:'build'}),m.im)));
  O.datasets.forEach(d=>{
    if(d.rejected.length)push('w','◔','Rows held',d.id+': '+plural(d.rejected.length,'row')+' held',
      ['failed the contract on arrival','since '+fDate(OX.dlv[d.rejected[0].dlv].run.at),feeds(d.im)],()=>openObj(d,{tab:'held'}),d.im);
    d.checks.filter(c=>c.open&&!c.tab&&!O.slots.some(x=>x.st==='overdue'&&x.rule===d.id+' has '+c.rule)).forEach(c=>
      push('w','△','Check failing',d.id+': '+c.rule,[fm(c.fail)+' of '+fm(c.of)+' '+c.unit,c.detail,feeds(d.im)],()=>openObj(d,{tab:'contract'}),d.im));});
  O.models.forEach(m=>m.checks.filter(c=>c.fail&&c.sev!=='stop').forEach(c=>push('w','△','Check warning',m.name+': '+c.rule,
    [fm(c.fail)+' of '+fm(c.of)+' rows ('+pct(c.fail/c.of)+')','build of '+fAt(m.built),feeds(m.im)],()=>openObj(m,{tab:'build'}),m.im)));
  O.slots.filter(x=>x.st==='late'&&now-pt(x.due)<wk).forEach(x=>{const s=OX.src[x.src],h=(pt(x.at)-pt(x.due))/36e5;
    push('w','◐','Arrived late',s.name+': '+(h<48?Math.round(h)+' h':Math.round(h/24)+' days')+' after the deadline',
      ['expected '+fDow(x.due)+', arrived '+fDow(x.at),'covers '+span(OX.run[x.run].c0,OX.run[x.run].c1)],()=>runDrawer(x.run),s.im);});
  O.runs.filter(r=>now-pt(r.at)<wk&&now>=pt(r.at)).forEach(r=>{const s=OX.src[r.src];
    if(r.state==='failed'&&!O.slots.some(x=>x.run===r.id&&x.st==='recovered'))push('w','✕','Failed arrival',s.name+': '+r.error,[fAt(r.at),r.by],()=>runDrawer(r.id),s.im);
    if(r.drift)push('n','Δ','Shape changed',s.name+': '+r.drift,[fAt(r.at)],()=>runDrawer(r.id),s.im);
    if(r.state==='duplicate')push('n','⧉','Nothing new',(r.file||s.name)+': '+fm(r.read)+' rows read, none new',
      ['received '+rel(r.at),'from '+r.by,O.how[r.how]],()=>runDrawer(r.id));});
  MX.list.filter(m=>!m.ok).forEach(m=>{const used=m.down.length+m.dash.length;
    push(used?'c':'n','∅','Measure cannot be calculated',m.name+': '+m.errs[0].text,
      [m.errs.length>1?plural(m.errs.length-1,'more reason'):null,m.cfg.pack?'from pack '+m.cfg.pack:'local',used?'used by '+plural(m.down.length,'measure')+' and '+plural(m.dash.length,'dashboard'):'not on a dashboard'],()=>openObj(m,{tab:'config'}));});
  DX.list.forEach(d=>d.blocks.filter(b=>b.errs.length).forEach(b=>push(d.star?'c':'n','▦',drawable(b)?'Block drawn without a measure':'Block cannot be drawn',d.name+', '+btitle(b)+': '+b.errs[0].text,
    [b.errs.length>1?plural(b.errs.length-1,'more reason'):null,d.cfg.pack?'from pack '+d.cfg.pack:'local',d.star?'key: listed in the menu':'not in the menu'],()=>openObj(d,{tab:'blocks'}))));
  const rank={c:0,w:1,n:2};return out.sort((a,b)=>rank[a.c]-rank[b.c]||b.n-a.n);}

/* ---------------- routes, rail, bar ---------------- */
function resolveView(k){const o=OX.route&&OX.route[k];
  if(o)return{view:PAGE[o.kind],arg:o};
  if(k==='raw')return{view:V.datasets,arg:null,k:'datasets'};
  return null;}
function openObj(o,opt={}){if(!o)return;if(opt.tab)OS.tab[o.route]=opt.tab;
  if('dlv'in opt)OS.dlv[o.route]=opt.dlv;if('preset'in opt)OS.preset[o.route]=opt.preset;
  OX.openRow=opt.key||null;closeDr();show(o.route);}
const openModel=(id,opt)=>openObj(OX.model[id],opt);      // called from the Insights drawer
const setTab=(o,k)=>{OS.tab[o.route]=k;show(o.route);};
function dataRail(el){el.replaceChildren();
  const grp=t=>el.append($('div',{class:'ngrp',text:t}));
  const nav=(k,t,n,dot,cls)=>{const b=$('button',{class:'nav navd'+(cls?' '+cls:''),'data-k':k,type:'button',title:t},
    [$('span',{class:'nl',text:t}),dot?$('i',{class:'ndot '+dot,'aria-label':'has open issues'}):null,n!=null?$('span',{class:'ncnt',text:String(n)}):null]);
    b.addEventListener('click',()=>show(k));el.append(b);};
  const worst=OX.findings[0];
  // the menu lists the dashboards marked as key in configuration; every other one is reached from the list
  grp('Dashboards');
  DX.list.filter(d=>d.star).slice(0,14).forEach(d=>nav(d.route,d.name,null,d.issues[0]&&d.issues[0].c==='c'?'c':null));
  nav('dashboards','All dashboards',DX.list.length);
  grp('Monitor');
  nav('data','Data status',null,worst&&worst.c!=='n'?worst.c:null);nav('expected','Expected');nav('received','Received');
  grp('Catalog');
  nav('measures','Measures',MX.list.length);nav('dimensions','Dimensions',MX.dims.length);nav('models','Models',O.models.length);
  nav('datasets','Datasets',O.datasets.length);nav('sources','Sources',O.sources.length);nav('tables','Lookup tables',O.tables.length);nav('changes','Configuration');
  const key=[...MX.list,...O.models,...O.datasets].filter(o=>o.star);
  if(key.length){grp('Key objects');
    key.slice(0,16).forEach(o=>nav(o.route,oname(o),null,o.issues[0]&&o.issues[0].c!=='n'?o.issues[0].c:null,'obj'+(o.kind==='dataset'?' mono':'')));}
  const cur=el.querySelector('[data-k="'+S.view+'"]');if(cur)cur.setAttribute('aria-current','true');}
function setScope(s){OS.scope=s;document.body.dataset.scope=s;
  document.querySelectorAll('#scope button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.s===s)));}
function dataBar(){const el=document.getElementById('dctl');
  const label=o=>oname(o);
  const dl=$('datalist',{id:'jumpl'});OX.all.forEach(o=>dl.append($('option',{value:label(o),label:KIND[o.kind]})));
  const inp=$('input',{class:'inp jump',type:'search',list:'jumpl',id:'jump',placeholder:'Jump to a dashboard, measure, model, dataset or source','aria-label':'Jump to an object'});
  const jump=loose=>{const v=inp.value.trim().toLowerCase();if(!v)return;
    let o=OX.all.find(x=>label(x).toLowerCase()===v);
    if(!o&&loose){const c=OX.all.filter(x=>label(x).toLowerCase().includes(v));if(c.length)o=c[0];}
    if(o){inp.value='';inp.blur();show(o.route);}};
  inp.addEventListener('input',()=>jump(false));
  inp.addEventListener('keydown',e=>{if(e.key==='Enter')jump(true);});
  const seg=$('div',{class:'seg',id:'scope',role:'group','aria-label':'Scope',
    title:'In the product this is a permission on the account, not a switch. Review sees everything. Manage can also change it.'});
  [['review','Review'],['manage','Manage']].forEach(([k,l])=>seg.append($('button',{type:'button','data-s':k,text:l,onclick:()=>setScope(k)})));
  el.replaceChildren(inp,dl,$('span',{class:'sp'}),$('span',{class:'lbl',text:'Scope'}),seg);
  setScope('review');}

/* ---------------- small builders ---------------- */
function drawer(...nodes){dr.classList.remove('wide');drc.replaceChildren(...nodes.flat(4).filter(Boolean));dr.classList.add('on');scrim.classList.add('on');dr.scrollTop=0;}
const sec=(t,...b)=>$('section',{},[$('h4',{text:t}),...b.flat().filter(Boolean)]);
function kv(pairs){const d=$('dl',{class:'kv'});
  pairs.filter(Boolean).forEach(([k,v])=>{d.append($('dt',{text:k}));
    const dd=$('dd');if(v instanceof Node)dd.append(v);else dd.textContent=v==null||v===''?'—':String(v);d.append(dd);});return d;}
const link=(t,on)=>$('button',{class:'lnk',type:'button',text:t,onclick:on});
function tabs(items,cur,on){const w=$('div',{class:'tabs',role:'tablist'});
  items.filter(Boolean).forEach(([k,l,n])=>{const b=$('button',{type:'button',role:'tab','aria-selected':String(k===cur)},
    [l,n!=null?$('span',{class:'cnt',text:fm(n)}):null]);b.addEventListener('click',()=>on(k));w.append(b);});return w;}
const note=t=>$('p',{class:'base',style:'margin:0',text:t});
const act=(label,fn,cls)=>$('button',{class:'btn sm mg'+(cls?' '+cls:''),type:'button',text:label,onclick:fn});
const facts=list=>$('div',{class:'facts'},list.filter(Boolean).map(([k,v])=>$('div',{},[$('div',{class:'lbl',text:k}),
  v instanceof Node?v:$('div',{class:'mv',style:'font-size:15px',text:v})])));
const objTag=o=>$('button',{class:'tag'+(o.kind==='model'?' m':''),type:'button',text:(o.kind==='model'?'model ':o.kind==='table'?'table ':'')+oname(o),onclick:()=>openObj(o)});
const byId=id=>OX.ds[id]||OX.model[id]||OX.table[id];
function impactBlock(im){if(!im.models.length&&!im.measures.length)return note('Nothing reads this yet.');
  const w=$('div',{class:'grid',style:'gap:7px'});
  if(im.models.length)w.append($('div',{class:'chips'},[$('span',{class:'lbl',text:'Models'}),...im.models.map(m=>objTag(OX.model[m]))]));
  if(im.measures.length)w.append($('div',{class:'chips'},[$('span',{class:'lbl',text:'Measures'}),...im.measures.map(x=>mTag(x))]));
  return w;}
function pageHead({crumb,kind,title,mono,o,sub,acts=[]}){const h=$('div',{class:'ph'});
  if(crumb)h.append($('div',{class:'crumb'},[link(crumb[0],()=>show(crumb[1])),$('span',{text:'/'}),$('span',{text:kind})]));
  h.append($('div',{class:'row'},[$('h2',{class:mono?'mono':'',text:title}),
    o&&o.star?$('span',{class:'keyb',text:'◆ Key',title:'Marked as a key object in configuration'}):null,
    o?stChip(o):null,sub?$('span',{class:'vsub',text:sub}):null,
    acts.filter(Boolean).length?$('div',{class:'acts'},acts.filter(Boolean)):null]));
  return h;}
const starAct=o=>act(o.star?'Unmark as key':'Mark as key',()=>{o.star=!o.star;o.rank=rankOf(o);
  dataRail(rail);show(o.route);});
function cfgCard(o,decl,acts=[]){const c=o.cfg,body=[];
  if(decl)body.push($('pre',{class:'cfg',text:decl}));
  body.push($('div',{class:'prov',style:'margin-top:10px'},[kv([
    ['Origin',c.pack?'Pack '+c.pack:'Local: not part of a pack'],
    ['Local changes',c.changes.length?String(c.changes.length):c.pack?'None: exactly as the pack ships it':'None since it was created']])]));
  if(c.changes.length){const tb=$('table',{class:'mini',style:'margin-top:10px'});
    tb.innerHTML='<thead><tr><th>When</th><th class="tx">Who</th><th class="tx">What</th></tr></thead>';
    const b=$('tbody');c.changes.forEach(x=>{const tr=$('tr',{style:'cursor:default'});
      tr.innerHTML=`<td>${fAt(x.at)}</td><td class="tx">${esc(x.by)}</td><td class="tx wrap">${esc(x.what)}</td>`;b.append(tr);});
    tb.append(b);body.push($('div',{class:'tw0'},[tb]));}
  if(acts.length)body.push($('div',{class:'acts mg',style:'margin:10px 0 0'},acts));
  return card('Configuration','What is declared for this object, where it came from, and what has been changed here since.',body);}

/* ---------------- a table of rows that can be searched, filtered and sorted ---------------- */
function typeOfVals(rows,i){for(const r of rows){const v=r.v[i];if(v==null||v==='')continue;
  if(typeof v==='number')return'num';if(typeof v==='boolean')return'bool';
  return /^-?\d+(\.\d+)?$/.test(v)?'num':'text';}return'text';}
function cellText(v){if(v==null||v==='')return'';if(v===true)return'yes';if(v===false)return'no';
  if(typeof v==='number')return Number.isInteger(v)?String(v):v.toFixed(2);return String(v);}
function dataTable({cols,rows,pre=[],onRow,foot,init}){
  // rows: [{v:[...], ...}]; pre: [{n, get(row) -> string}] columns shown before the data columns
  // filter boxes: text "contains", "=exact", "(empty)"; numbers ">n", "<n", "=n"
  const st={q:'',f:{},sort:null,dir:1,n:50};
  const types=cols.map((c,i)=>c.t==='integer'||c.t==='decimal'?'num':c.t==='boolean'?'bool':c.t?'text':typeOfVals(rows,i));
  if(init)for(const k in init){const v=init[k];st.f[k]=types[k]==='text'&&v!=='(empty)'?'='+v:v;}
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
    if(st.f[i])inp.value=st.f[i];
    inp.addEventListener('input',()=>{st.f[i]=inp.value.trim();st.n=50;render();});
    finp.push(inp);h2.append($('th',{},[inp]));});
  th.append(h1,h2);tb.append(th,body);tw.append(tb);
  const more=$('button',{class:'btn',type:'button',text:'Show 50 more'});
  more.addEventListener('click',()=>{st.n+=50;render();});
  q.addEventListener('input',()=>{st.q=q.value.trim().toLowerCase();st.n=50;render();});
  clr.addEventListener('click',()=>{st.q='';st.f={};q.value='';finp.forEach(x=>x.value='');render();});
  function match(r){
    if(st.q&&!r.v.some(v=>cellText(v).toLowerCase().includes(st.q))&&!pre.some(p=>String(p.get(r)).toLowerCase().includes(st.q)))return false;
    for(const k in st.f){const f=st.f[k];if(!f)continue;const v=r.v[k],t=types[k],tx=cellText(v);
      if(f==='(empty)'){if(tx!=='')return false;continue;}
      if(t==='num'){const m=f.match(/^(>=|<=|>|<|=)?\s*(-?[\d.]+)$/);
        if(!m){if(!tx.includes(f))return false;continue;}
        const x=v==null||v===''?NaN:+v,y=+m[2],op=m[1]||'=';
        if(!(op==='>'?x>y:op==='<'?x<y:op==='>='?x>=y:op==='<='?x<=y:x===y))return false;}
      else if(f[0]==='='){if(tx.toLowerCase()!==f.slice(1).toLowerCase())return false;}
      else if(!tx.toLowerCase().includes(f.toLowerCase()))return false;}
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

/* ---------------- a list of objects: the same component for sources, datasets, models, tables ---------------- */
function listTable({id,items,cols,filters=[],ph,onRow,sorted}){
  // cols: [{n, get(o) -> value to sort and search on, cell(o) -> Node|string, num}]
  const st=OS.lf[id]=OS.lf[id]||{q:'',f:{},sort:null,dir:1,n:50};
  const wrap=$('div',{class:'grid'}),tools=$('div',{class:'tools'});
  const q=$('input',{class:'inp',type:'search',placeholder:ph,value:st.q,id:'lq-'+id,'aria-label':ph});
  q.addEventListener('input',()=>{st.q=q.value;st.n=50;render();});tools.append(q);
  filters.forEach(f=>{const s=$('select',{class:'sel',style:'max-width:210px',id:'lf-'+id+'-'+f.id,'aria-label':f.opts[0][1]});
    f.opts.forEach(([v,l])=>s.append($('option',{value:v,text:l})));s.value=st.f[f.id]||'';
    s.addEventListener('change',()=>{st.f[f.id]=s.value;st.n=50;render();});tools.append(s);});
  const cnt=$('span',{class:'base'});tools.append(cnt);
  const tw=$('div',{class:'tw'}),tb=$('table',{class:'lt'}),hr=$('tr'),bd=$('tbody');
  cols.forEach((c,i)=>{const b=$('button',{type:'button',class:'sh',text:c.n});
    b.addEventListener('click',()=>{if(st.sort===i)st.dir=-st.dir;else{st.sort=i;st.dir=1;}render();});
    hr.append($('th',{class:c.num?'':'tx'},[b]));});
  tb.append($('thead',{},[hr]),bd);tw.append(tb);
  const more=$('button',{class:'btn',type:'button',text:'Show 50 more'});more.addEventListener('click',()=>{st.n+=50;render();});
  function render(){const ql=st.q.trim().toLowerCase();
    let out=items.filter(o=>{
      if(ql&&!cols.some(c=>String(c.get(o)==null?'':c.get(o)).toLowerCase().includes(ql)))return false;
      return filters.every(f=>!st.f[f.id]||f.test(o,st.f[f.id]));});
    if(st.sort!=null){const c=cols[st.sort];
      out=[...out].sort((a,b)=>{const x=c.get(a),y=c.get(b);
        if(typeof x==='number'||typeof y==='number')return((x==null?-Infinity:x)-(y==null?-Infinity:y))*st.dir;
        return String(x==null?'':x).localeCompare(String(y==null?'':y))*st.dir;});}
    [...hr.querySelectorAll('.sh')].forEach((b,i)=>b.dataset.s=st.sort===i?(st.dir>0?'a':'d'):'');
    bd.replaceChildren();
    out.slice(0,st.n).forEach(o=>{const tr=$('tr');
      cols.forEach(c=>{const v=c.cell?c.cell(o):c.get(o),td=$('td',{class:c.num?'':'tx'+(c.wrap?' wrap':'')});
        if(v instanceof Node)td.append(v);else td.textContent=v==null||v===''?'—':typeof v==='number'?fm(v):String(v);tr.append(td);});
      tr.addEventListener('click',()=>onRow(o));bd.append(tr);});
    if(!out.length)bd.append($('tr',{style:'cursor:default'},[$('td',{colspan:String(cols.length),class:'empty',text:'Nothing matches. Clear the search or a filter.'})]));
    cnt.textContent=fm(out.length)+' of '+fm(items.length)+(st.sort==null&&sorted?' · '+sorted:'');
    more.style.display=out.length>st.n?'':'none';}
  wrap.append(tools,tw,more);render();return wrap;}
const nameCell=(o,mono)=>$('span',{class:'nm'+(mono?' mono':'')},[o.star?$('i',{class:'keyd',text:'◆',title:'Key object'}):null,oname(o)]);
const stateFilter=extra=>({id:'state',opts:[['','Any state'],['open','With open issues'],...extra,['key','Key objects only'],['ok','No open issues']],
  test:(o,v)=>v==='open'?o.issues.length>0:v==='ok'?!o.issues.length:v==='key'?!!o.star:v==='held'?o.rejected.length>0:true});
const checkCell=o=>{const f=o.checks.filter(c=>o.kind==='model'?c.fail:c.open).length;
  return $('span',{class:f?'dn':'',text:f?f+' of '+o.checks.length+' failing':o.checks.length+' pass'});};

/* ---------------- drawers ---------------- */
function evLog(ev){const w=$('div',{class:'evl'});
  ev.forEach(e=>w.append($('div',{class:'ev '+e.k},[$('time',{text:fAt(e.t)}),e.x,e.by?$('span',{class:'base',text:' · '+e.by}):null])));return w;}
function notesBlock(r,reopen){const w=$('div',{class:'grid',style:'gap:6px'});
  r.notes.forEach(n=>w.append($('div',{class:'pnote'},[$('div',{class:'who',text:n.by+' · '+fAt(n.at)}),n.text])));
  if(!r.notes.length)w.append(note('No one has left a note on this arrival.'));
  const ta=$('textarea',{'aria-label':'Note',placeholder:'A note for whoever looks at this next'});
  const add=$('div',{class:'form mg',style:'margin-top:4px'},[ta,$('button',{class:'btn sm',type:'button',text:'Add note',onclick:()=>{
    if(!ta.value.trim())return;r.notes.push({by:'You (in this prototype)',at:O.now,text:ta.value.trim()});reopen();}})]);
  w.append(add);return w;}
function runDrawer(id){const r=OX.run[id];if(!r)return;const s=OX.src[r.src];
  const head=[$('h3',{text:s.name+(r.kind==='backfill'?' backfill':'')}),
    $('div',{class:'sub'},[chip(r.rej&&r.state==='loaded'?'partial':r.state),' ',fDow(r.at)+', '+fTime(r.at)+' · '+O.how[r.how]+' · '+r.by])];
  const steps=[];
  if(r.due){const late=(pt(r.at)-pt(r.due))/6e4;
    steps.push(['Expected by',fAt(r.due)]);
    steps.push([r.state==='failed'?'Attempted':'Arrived',fAt(r.at)+(r.state==='failed'?'':late<=0?' · '+Math.round(-late)+' min early':late<120?' · '+Math.round(late)+' min after':late<2880?' · '+(late/60).toFixed(1)+' h after':' · '+Math.round(late/1440)+' days after')]);}
  else steps.push(['Arrived',fAt(r.at)+' · not on a schedule']);
  const im=impact(r.parts.map(p=>O.datasets[p.ds].id));
  if(r.state==='failed')steps.push(['Result','Nothing was loaded']);
  else if(r.state==='duplicate')steps.push(['Result',fm(r.read)+' rows read, '+fm(r.dupes)+' already loaded, none new']);
  else{steps.push(['Checked','Against '+plural(r.parts.length,'dataset contract')]);
    steps.push(['Loaded',fm(r.rows)+' rows'+(r.rej?' · '+r.rej+' held':'')]);
    if(im.models.length)steps.push(['Models rebuilt',im.models.map(m=>OX.model[m].name).join(', ')]);}
  if(r.c0||r.c1)steps.push(['Covers',span(r.c0,r.c1)]);
  const body=[sec('What happened',kv(steps))];
  if(r.error)body.push(sec('Message from the source',$('pre',{class:'cfg',text:r.error})));
  if(r.ev.length)body.push(sec('Log',evLog(r.ev)));
  if(r.parts.length){const tb=$('table',{class:'mini'});
    tb.innerHTML='<thead><tr><th>Dataset</th><th>Rows</th><th>Usual</th><th>Held</th><th>Covers</th><th class="tx"></th></tr></thead>';
    const b=$('tbody');r.parts.forEach(p=>{const d=O.datasets[p.ds],tr=$('tr');
      tr.innerHTML=`<td>${esc(d.id)}</td><td>${fm(p.rows)}</td><td>${p.usual!=null?'~'+fm(p.usual):'—'}</td><td>${p.rej||'—'}</td><td>${span(p.lo,p.hi)}</td>`;
      tr.append($('td',{class:'tx'},[link('Original',e=>{e.stopPropagation();originalDrawer(p);})]));
      tr.title='Open these rows';tr.addEventListener('click',()=>openObj(d,{dlv:p.id,tab:p.rej?'held':'rows'}));b.append(tr);});
    tb.append(b);
    body.push(sec('What it carried',$('div',{class:'tw0'},[tb]),
      $('p',{class:'base',style:'margin:6px 0 0',text:'One delivery per dataset, each with its original kept as received. Usual is the median of the last four arrivals on the same weekday. Click a line to see its rows.'})));}
  if(r.state!=='failed'){const checks=[];
    checks.push([r.drift?'w':'g','Columns match the contract',r.drift||'Yes']);
    checks.push([r.rej?'w':'g','Types, required fields, accepted values',r.rej?plural(r.rej,'row')+' failed and are held':'Every row passed']);
    checks.push([r.state==='duplicate'?'w':'g','Rows not already loaded',r.state==='duplicate'?'Every key already present with the same content':r.sum?'New content: checksum not seen before':'Yes']);
    const u=r.parts.filter(p=>p.usual);
    if(u.length){const off=u.filter(p=>p.rows<0.4*p.usual||p.rows>2.5*p.usual);
      checks.push([off.length?'w':'g','Row count within 0.4x to 2.5x of usual',off.length?off.map(p=>O.datasets[p.ds].id+': '+fm(p.rows)+' against ~'+fm(p.usual)).join(' · '):plural(u.length,'dataset')+' within range']);}
    const cl=$('div',{class:'checks'});checks.forEach(([c,k,v])=>cl.append($('div',{class:'ck '+c},[$('i',{text:c==='g'?'✓':'!'}),$('b',{text:k}),$('span',{text:v})])));
    body.push(sec('Checks on arrival',cl));}
  body.push(sec('Notes',notesBlock(r,()=>runDrawer(id))));
  const f=[];if(r.file)f.push(['Name',r.file]);if(r.bytes)f.push(['Size',fBytes(r.bytes)]);if(r.sum)f.push(['Checksum','sha256:'+r.sum+'…']);
  f.push(['Connection',r.how===s.how?s.conn:'Uploaded by hand'],['Arrival id',r.id]);
  if(r.parts.length)f.push(['Delivery ids',r.parts[0].id+(r.parts.length>1?' – '+r.parts[r.parts.length-1].id:'')]);
  body.push(sec(r.file?'The file':'Reference',$('div',{class:'prov'},[kv(f)]),
    r.parts.length===1?$('p',{style:'margin:8px 0 0'},[link(r.file?'Open or download the file as it arrived':'Open or download the response as it arrived',()=>originalDrawer(r.parts[0]))]):null));
  body.push($('div',{class:'acts mg',style:'margin:0'},[
    r.state==='failed'?act('Run it again',()=>runNow(s)):null,
    r.parts.length&&r.state!=='duplicate'?act('Withdraw this arrival',()=>withdraw(r),'dng'):null,
    link('Open '+s.name,()=>openObj(s))]));
  drawer(head,body);}
function slotDrawer(sl){const s=OX.src[sl.src];
  const body=[$('h3',{text:s.name}),$('div',{class:'sub'},[chip(sl.st),' expected '+fDow(sl.due)+' by '+fTime(sl.due)])];
  const rows=[['Arrives by',O.how[s.how]],['Should cover',s.covers],['Depends on',s.owner]];
  if(sl.at)rows.push(['Arrived',fAt(sl.at)]);
  if(sl.st==='upcoming')rows.push(['Due',rel(sl.due)]);
  if(sl.st==='overdue')rows.push(['Overdue by',rel(sl.due).replace(' ago','')]);
  body.push(sec('The expectation',kv(rows)));
  if(sl.rule){const lr=sl.last&&OX.run[sl.last];
    body.push(sec('The check that is open',kv([['Rule',sl.rule],['Absent',sl.period],['Present',sl.present.join(', ')],
      lr?['Last read',link(fAt(lr.at)+' · '+O.how[lr.how],()=>runDrawer(lr.id))]:null])));}
  if(sl.st==='recovered'){const fr=OX.run[sl.run],rc=OX.run[sl.rec];
    body.push(sec('Message from the source',$('pre',{class:'cfg',text:fr.error})));
    body.push(sec('Covered by',kv([['Arrival',link(fAt(rc.at)+' · '+rc.id,()=>runDrawer(rc.id))],['It covers',span(rc.c0,rc.c1)],
      ['Failed attempt',link(fAt(fr.at)+' · '+fr.id,()=>runDrawer(fr.id))]])));}
  else if(sl.run)body.push($('p',{},[link('Open this arrival',()=>runDrawer(sl.run))]));
  if(sl.st==='overdue'||sl.st==='upcoming'){
    body.push(sec('If it does not come',$('div',{class:'callout',text:s.fail}),$('p',{class:'base',style:'margin:5px 0 0',text:'The failure policy configured on this source.'})));
    body.push(sec('Downstream',impactBlock(s.im)));}
  body.push($('div',{class:'acts',style:'margin:0'},[
    sl.st==='overdue'||sl.st==='upcoming'?act('Remind '+s.owner.split(' ')[0],()=>actionDrawer({title:'Remind the owner',sub:s.name+' · due '+fDow(sl.due),
      fields:[{l:'To',v:s.owner},{l:'Message',area:1,v:s.name+' is expected by '+fDow(sl.due)+', '+fTime(sl.due)+'.'+(sl.period?' Missing: '+sl.period+'.':'')}],
      does:['Sends one message now. The schedule and the failure policy stay as they are.'],verb:'Send'})):null,
    sl.st==='overdue'||sl.st==='upcoming'?act('Not expected this time',()=>actionDrawer({title:'Mark as not expected',sub:s.name+' · due '+fDow(sl.due),
      fields:[{l:'Reason (shown to everyone who opens this slot)',area:1,v:''}],
      does:['Closes this one expected arrival without data. It stops counting as overdue or missed.','Later expected arrivals are unaffected.',
        sl.period?'Measures keep reporting '+sl.period+' as absent for this source, not as zero.':null].filter(Boolean),ids:s.datasets.map(i=>O.datasets[i].id),verb:'Mark'})):null,
    link('Open '+s.name,()=>openObj(s))]));
  drawer(body);}
function rawRowDrawer(d,j){const m=d.meta[j],p=OX.dlv[m[0]],r=p.run,s=OX.src[d.src];
  const body=[$('h3',{text:d.id}),$('div',{class:'sub',text:'Raw row · '+d.key+' = '+m[1]})];
  body.push(sec('As delivered',kv(d.cols.map((c,i)=>[c.n,d.rows[j][i]]))));
  body.push(sec('Where it came from',$('div',{class:'prov'},[kv([['Delivery',m[0]],['Received',fAt(r.at)],['Arrived by',O.how[r.how]+(r.file?' · '+r.file:'')],
    ['Sent by',r.by],['Place in source',m[2]],['Source',s.name]])]),
    $('p',{style:'margin:8px 0 0'},[link('Open the original at this '+m[2].split(' ')[0],()=>originalDrawer(p,{key:m[1]})),' · ',link('Open the arrival',()=>runDrawer(r.id))])));
  const u=OX.used.get(d.i+'|'+m[1])||[];
  if(u.length){const l=$('div',{class:'lin'});u.slice(0,8).forEach(([mid,ri])=>{const mo=OX.model[mid];
    l.append($('button',{class:'linr',type:'button',onclick:()=>modelRowDrawer(mo,ri)},[$('b',{text:mo.name}),$('span',{text:mo.cols[0]+' = '+mo.rows[ri].v[0]})]));});
    body.push(sec('Model rows built from it',l));}
  else body.push(sec('Model rows built from it',note('None among the model rows loaded in this prototype.')));
  drawer(body);}
function modelRowDrawer(m,ri){const r=m.rows[ri];
  const body=[$('h3',{text:m.name}),$('div',{class:'sub',text:'Model row · '+m.cols[0]+' = '+r.v[0]})];
  body.push(sec('The row',kv(m.cols.map((c,i)=>[c,cellText(r.v[i])]))));
  const l=$('div',{class:'lin'});
  r.lin.forEach(([di,k])=>{const d=O.datasets[di],j=d.rowIdx.get(k);if(j==null)return;const mm=d.meta[j],run=OX.dlv[mm[0]].run;
    l.append($('button',{class:'linr',type:'button',onclick:()=>rawRowDrawer(d,j)},[$('b',{text:d.id}),
      $('span',{text:d.key+' = '+k+' · '+mm[0]+' · received '+fDate(run.at)+' by '+O.how[run.how].toLowerCase()})]));});
  body.push(sec('Built from these raw rows',l.children.length?l:note('Its raw rows are outside the slice loaded in this prototype.'),
    $('p',{class:'base',style:'margin:6px 0 0',text:'Every model row records the rows it came from, and every raw row records its delivery.'})));
  const c=$('div',{class:'chips'});m.im.measures.forEach(x=>c.append(mTag(x)));
  body.push(sec('Measures that read this model',c));
  drawer(body);}

/* ---------------- originals: what arrived, kept as it arrived, one per delivery ---------------- */
const cap=t=>t[0].toUpperCase()+t.slice(1);
const csvCell=v=>/[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;
function jsonRecord(cols,vals){const o={};
  cols.forEach((c,i)=>{let v=vals[i]==null?'':vals[i];
    v=v===''?null:c.t==='boolean'&&TYPE_OK.boolean(v)?v==='true':(c.t==='integer'||c.t==='decimal')&&TYPE_OK.decimal(v)?+v:v;
    const path=c.n.split('.');let at=o;path.slice(0,-1).forEach(k=>at=at[k]=at[k]&&typeof at[k]==='object'?at[k]:{});at[path[path.length-1]]=v;});
  if(vals.length>cols.length)o._unmapped=vals.slice(cols.length);
  return JSON.stringify(o);}
const FMT={json:'API response, JSON',csv:'CSV file',sheet:'Sheet range, values as read',xlsx:'Excel workbook'};
function originalOf(p){const d=O.datasets[p.ds],r=p.run;
  const fmt=r.how==='api'?'json':/\.xlsx$/i.test(r.file)?'xlsx':r.how==='sheet'?'sheet':'csv';
  const items=[];d.meta.forEach((m,j)=>{if(m[0]===p.id)items.push({pos:m[3],key:m[1],vals:d.rows[j]});});
  d.rejected.forEach(x=>{if(x.dlv===p.id)items.push({pos:x.pos,held:1,vals:x.text.split(',')});});
  items.sort((a,b)=>a.pos-b.pos);
  const total=r.state==='duplicate'?r.read:p.rows+p.rej,complete=items.length===total;
  const js=fmt==='json',lines=[];let prev=0;
  lines.push({n:1,t:js?'[':d.cols.map(c=>csvCell(c.n)).join(',')});
  items.forEach((it,i)=>{if(it.pos>prev+1)lines.push({gap:it.pos-prev-1});prev=it.pos;
    lines.push({n:it.pos+1,key:it.key,held:it.held,pos:it.pos,
      t:js?jsonRecord(d.cols,it.vals)+(it.pos<total?',':''):it.vals.map(csvCell).join(',')});});
  if(prev<total)lines.push({gap:total-prev});
  if(js)lines.push({n:total+2,t:']'});
  const body=js?'[\n'+items.map(it=>jsonRecord(d.cols,it.vals)).join(',\n')+'\n]\n':lines.filter(l=>!l.gap).map(l=>l.t).join('\n')+'\n';
  const base=(js?d.id:r.file.replace(/\.(csv|xlsx)$/i,'')).replace(/[\/\\:]+/g,'-').replace(/\s+/g,' ').trim();
  return{d,r,p,fmt,lines,total,loaded:items.length,complete,body,
    name:js?d.id+'.json':r.file,save:base+(fmt==='xlsx'?' (sheet as read)':'')+(complete?'':' (partial)')+(js?'.json':'.csv')};}
async function saveFile(name,text){
  try{const d=await OX.saver;
    if(d==='local'){const a=$('a',{href:URL.createObjectURL(new Blob([text])),download:name});document.body.append(a);a.click();a.remove();return'Saved.';}
    if(!d)return'Saving a file is not available in this view. Copy still works.';
    await d.save({filename:name,data:text});return'Saved.';}
  catch(e){return e&&e.code==='declined'?'Not saved.':e&&e.code==='rate_limited'?'A save is already waiting. Try again in a moment.':'Could not save here. Copy still works.';}}
function originalDrawer(p,at={}){const o=originalOf(p),{d,r}=o,s=OX.src[r.src],unit=o.fmt==='json'?'record':'row';
  const pre=$('div',{class:'orig',role:'region','aria-label':'Original content',tabindex:'0'});let target=null;
  o.lines.forEach(l=>{
    if(l.gap){pre.append($('div',{class:'ol gap'},[$('span',{class:'ln'}),$('span',{class:'lt',text:'⋯ '+plural(l.gap,unit)+' not loaded in this prototype ⋯'})]));return;}
    const hit=(at.key!=null&&l.key===at.key)||(at.pos!=null&&l.pos===at.pos);
    const el=$('div',{class:'ol'+(l.held?' oheld':'')+(hit?' ohit':'')},[$('span',{class:'ln',text:String(l.n)}),$('span',{class:'lt',text:l.t})]);
    if(l.held)el.title='Held: failed the contract';if(hit)target=el;pre.append(el);});
  const msg=$('span',{class:'base',role:'status'});
  const dl=$('button',{class:'btn sm pri',type:'button',text:'Download',onclick:async()=>{msg.textContent='';msg.textContent=await saveFile(o.save,o.body);}});
  const cp=$('button',{class:'btn sm',type:'button',text:'Copy',onclick:async()=>{
    try{await navigator.clipboard.writeText(o.body);msg.textContent='Copied.';}catch(e){msg.textContent='Could not copy here. Select the text instead.';}}});
  const notes=[];
  if(o.fmt==='json')notes.push('The product keeps each response body as the API returned it, page by page. This prototype has no copy of those bodies: it shows the records, one per line.');
  if(o.fmt==='xlsx')notes.push('A workbook is binary. This is the sheet as the importer read it. In the product, Download returns the workbook itself.');
  if(o.fmt==='sheet')notes.push('A sheet has no file, so the values of the range are kept as they were at the moment it was read.');
  if(!o.complete)notes.push('This prototype holds '+fm(o.loaded)+' of the '+plural(o.total,unit)+' in this original, so Download and Copy give those '+fm(o.loaded)+'. The product keeps and returns all of it.');
  drawer($('h3',{text:o.name}),
    $('div',{class:'sub',text:'Original · '+s.name+' · received '+fAt(r.at)+' · '+O.how[r.how]+' · '+r.by}),
    $('div',{class:'prov'},[kv([['Format',FMT[o.fmt]],[cap(unit)+'s',fm(o.total)+(p.rej?' · '+p.rej+' held':'')],
      r.bytes&&r.parts.length===1?['Size',fBytes(r.bytes)]:null,r.sum&&r.parts.length===1?['Checksum','sha256:'+r.sum+'…']:null,
      ['Delivery',p.id+' into '+d.id],['Kept','As received, before anything was parsed or checked']])]),
    $('div',{class:'tools',style:'margin:12px 0 8px'},[dl,cp,msg]),pre,
    notes.map(t=>$('p',{class:'base',style:'margin:8px 0 0',text:t})),
    $('p',{style:'margin:12px 0 0'},[link('Open the arrival',()=>runDrawer(r.id)),' · ',link('Its rows in '+d.id,()=>openObj(d,{dlv:p.id,tab:'rows'}))]));
  dr.classList.add('wide');
  if(target)requestAnimationFrame(()=>target.scrollIntoView({block:'center'}));}

/* ---------------- manage: every action shows what it would touch, computed from lineage ---------------- */
function actionDrawer({title,sub,fields=[],does=[],ids,extra,verb='Apply'}){
  const form=$('div',{class:'form'});
  fields.forEach(f=>{const id='f-'+Math.random().toString(36).slice(2,8);let el;
    if(f.opts){el=$('select',{id});f.opts.forEach(o=>el.append($('option',{text:o})));el.value=f.v;}
    else if(f.area){el=$('textarea',{id});el.value=f.v||'';if(f.tall)el.style.minHeight='260px';}
    else el=$('input',{id,type:'text',value:f.v==null?'':f.v,placeholder:f.ph||null});
    if(f.on)el.addEventListener('input',()=>f.on(el.value));
    form.append($('label',{for:id},[f.l,el]));});
  const res=$('div',{style:'margin-top:10px'});
  const go=$('button',{class:'btn sm pri',type:'button',text:verb,onclick:()=>res.replaceChildren($('div',{class:'callout',
    text:'Not applied: this prototype reads a fixed snapshot. In the product the change is written to the change log with your name and the time, and can be reverted from there.'}))});
  const body=[$('h3',{text:title}),$('div',{class:'sub',text:sub||''})];
  if(fields.length)body.push(sec('Settings',form));
  if(extra)body.push(extra);
  if(does.length)body.push(sec('What this would do',$('ul',{class:'does'},does.map(t=>$('li',{text:t})))));
  if(ids)body.push(sec('Downstream',impactBlock(impact(ids))));
  body.push($('div',{class:'acts',style:'margin:0'},[go,$('button',{class:'btn sm',type:'button',text:'Cancel',onclick:closeDr})]),res);
  drawer(body);}
const dsIds=s=>s.datasets.map(i=>O.datasets[i].id);
const RUNVERB={api:'Sync now',sheet:'Read the sheet now',sftp:'Check the drop now',bot:'Check the inbox now'};
function runNow(s){actionDrawer({title:RUNVERB[s.how]||'Run now',sub:s.name+' · '+O.how[s.how],verb:'Run',ids:dsIds(s),does:[
  'Reads from '+s.conn+'.',
  s.last?'Picks up from the last successful arrival: '+fAt(s.last.at)+(s.last.c1?', which covered through '+fDate(s.last.c1):'')+'.':'Nothing has arrived before: this would be the first read.',
  'Lands as one arrival, with up to '+plural(s.datasets.length,'delivery')+', one per dataset.',
  'The schedule is unchanged: next expected '+(s.next?fDow(s.next.due)+', '+fTime(s.next.due):'—')+'.']});}
function editSource(s){actionDrawer({title:'Edit source',sub:s.name,ids:dsIds(s),fields:[
  {l:'Name',v:s.name},{l:'Way in',v:O.how[s.how],opts:Object.values(O.how)},{l:'Connection',v:s.conn},{l:'Schedule',v:s.cadence},
  {l:'Deadline',v:s.due},{l:'Allowed lateness, hours',v:s.grace_h},{l:'Depends on',v:s.owner},{l:'Each arrival covers',v:s.covers},{l:'If it fails',area:1,v:s.fail}],
  does:['Saved as a local change'+(s.cfg.pack?' over pack '+s.cfg.pack:'')+'.','Expected arrivals from now on follow the new schedule. Past ones keep the deadline they had.'],verb:'Save'});}
function pauseSource(s){const up=(OX.slots[s.id]||[]).filter(x=>x.st==='upcoming');
  actionDrawer({title:'Pause the schedule',sub:s.name,ids:dsIds(s),verb:'Pause',does:[
    plural(up.length,'expected arrival')+' in the next two weeks would not be expected, and not counted as missed.',
    'Data already loaded stays. Data through: '+s.thru+'.','Manual uploads into its datasets still work.']});}
function addSource(){actionDrawer({title:'Add a source',sub:'A system or a person that data arrives from',verb:'Create',fields:[
  {l:'Name',v:'',ph:'e.g. Housecall Pro'},{l:'Way in',v:O.how.api,opts:Object.values(O.how)},{l:'Connection',v:'',ph:'Account, folder, inbox or sheet'},
  {l:'Schedule',v:'Every night'},{l:'Deadline',v:'02:00'},{l:'Allowed lateness, hours',v:'2'},{l:'Depends on',v:''},{l:'If it fails',area:1,v:''}],
  does:['Creates a source with no datasets. Nothing is expected from it until a dataset is added.','A pack can supply all of this for a known system; then only the connection is asked for.']});}
function addDataset(s){actionDrawer({title:'Add a dataset',sub:s?'Filled by '+s.name:'One kind of row, as it arrives',verb:'Create',fields:[
  {l:'Source',v:s?s.name:O.sources[0].name,opts:O.sources.map(x=>x.name)},{l:'Name',v:'',ph:'source.thing'},{l:'Key',v:'',ph:'The column that identifies a row'},
  {l:'Each row is',v:'something that happened',opts:['something that happened','how something stood']},{l:'Time field',v:''},{l:'Known to the',v:'day',opts:['day','month']}],
  does:['The contract (columns, types, required, accepted values) is proposed from the first file or sync and saved once a person confirms it.',
    'No model reads a new dataset until a model is told to.']});}
function addModel(){actionDrawer({title:'Add a model',sub:'Clean rows built from datasets and other models',verb:'Validate and create',fields:[
  {l:'Name',v:''},{l:'One row per',v:''},{l:'Definition',area:1,tall:1,v:'model name {\n    from      \n    check     unique()   on fail stop\n}'}],
  does:['Validated before saving: every input exists, every column referenced is in a contract, every check parses.','Then built once. No measure reads it until a measure is told to.']});}
function withdraw(r){const ids=r.parts.map(p=>O.datasets[p.ds].id);
  actionDrawer({title:'Withdraw this arrival',sub:OX.src[r.src].name+' · '+fAt(r.at)+' · '+r.id,ids,verb:'Withdraw',does:[
    'Removes the '+fm(r.rows)+' rows carried by its '+plural(r.parts.length,'delivery')+'. Rows from other deliveries are untouched.',
    ...r.parts.slice(0,6).map(p=>O.datasets[p.ds].id+': '+fm(p.rows)+' rows'+(p.lo?', '+span(p.lo,p.hi):'')),
    r.parts.length>6?'and '+(r.parts.length-6)+' more datasets':null,
    'The arrival stays in the record, marked withdrawn, with who did it and when.'].filter(Boolean)});}
function rebuild(m){actionDrawer({title:'Rebuild '+m.name,sub:'Last built '+fAt(m.built),ids:[m.id],verb:'Rebuild',does:[
  'Reads '+m.inputs.join(', ')+' as they stand now.','Replaces all '+fm(m.total)+' rows and records where each one came from.',
  'Runs its '+plural(m.checks.length,'declared check')+'. A failing check set to stop keeps the previous build in place.']});}
function editModel(m){actionDrawer({title:'Edit definition',sub:m.name,ids:[m.id],verb:'Validate and save',
  fields:[{l:'Definition',area:1,tall:1,v:m.config}],does:['Validated before saving: every input exists, every column referenced is in a contract, every check parses.',
    'Saved as a local change'+(m.cfg.pack?' over pack '+m.cfg.pack:'')+', then rebuilt.']});}
/* declared checks are evaluated the same way everywhere, so a new one can be tried on the loaded rows before it is saved */
function addCheck(m){let kind='not_null',col=m.cols[0],sev='warn';const out=$('div',{class:'callout'});
  const run=()=>{const i=m.cols.indexOf(col),vals=m.rows.map(r=>r.v[i]);let bad=0;
    if(kind==='not_null')bad=vals.filter(v=>v==null||v==='').length;
    else{const seen=new Map();vals.forEach(v=>seen.set(v,(seen.get(v)||0)+1));bad=vals.filter(v=>seen.get(v)>1).length;}
    out.textContent=kind+'('+col+'), on fail '+sev+': '+bad+' of the '+m.rows.length+' rows loaded in this prototype fail. The product evaluates all '+fm(m.total)+' on the next build.';};
  actionDrawer({title:'Add a check',sub:m.name,verb:'Add',fields:[
    {l:'Rule',v:kind,opts:['not_null','unique'],on:v=>{kind=v;run();}},{l:'Column',v:col,opts:m.cols,on:v=>{col=v;run();}},
    {l:'On fail',v:sev,opts:['warn','stop'],on:v=>{sev=v;run();}}],extra:sec('Tried on the loaded rows',out),
    does:['Added to the definition as a local change. Evaluated on every build from then on.']});run();}
function editTable(t){actionDrawer({title:'Add a row',sub:'table '+t.id,ids:t.used,verb:'Add',fields:[{l:t.cols[0],v:''},{l:t.cols[1],v:''}],
  does:['Saved as a local change to the table.','Rebuilds every model that looks values up in it.']});}

/* contract rules, the same ones the importer applies */
const TYPE_OK={boolean:x=>x==='true'||x==='false',integer:x=>/^-?\d+$/.test(x),decimal:x=>/^-?\d+(\.\d+)?$/.test(x),
  timestamp:x=>/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(x)&&!isNaN(Date.parse(x.slice(0,10))),
  date:x=>/^\d{4}-\d\d-\d\d$/.test(x)&&!isNaN(Date.parse(x))};
function checkRow(cols,vals){const f=[];
  if(vals.length!==cols.length)f.push({col:'(row)',rule:cols.length+' fields',got:vals.length+' fields'});
  cols.forEach((c,i)=>{const v=vals[i]==null?'':String(vals[i]);
    if(v===''){if(c.req)f.push({col:c.n,rule:'required',got:'empty'});}
    else if(c.t!=='text'&&TYPE_OK[c.t]&&!TYPE_OK[c.t](v))f.push({col:c.n,rule:c.t,got:v});
    else if(c.accept&&!c.accept.includes(v))f.push({col:c.n,rule:'one of '+c.accept.join(', '),got:v});});
  return f;}
function failTable(fails){const tb=$('table',{class:'mini'});
  tb.innerHTML='<thead><tr><th>Column</th><th class="tx">Rule</th><th class="tx">Got</th></tr></thead>';
  const b=$('tbody');fails.forEach(f=>{const tr=$('tr',{style:'cursor:default'});
    tr.innerHTML=`<td>${esc(f.col)}</td><td class="tx wrap">${esc(f.rule)}</td><td class="tx" style="font-family:var(--mono)">${esc(f.got)}</td>`;b.append(tr);});
  tb.append(b);return $('div',{class:'tw0'},[tb]);}
function parseCSV(text,max){const out=[];let row=[],cur='',q=false;
  for(let i=0;i<text.length;i++){const ch=text[i];
    if(q){if(ch==='"'){if(text[i+1]==='"'){cur+='"';i++;}else q=false;}else cur+=ch;}
    else if(ch==='"')q=true;else if(ch===','){row.push(cur);cur='';}
    else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cur);out.push(row);row=[];cur='';if(out.length>=max)return out;}
    else cur+=ch;}
  if(cur||row.length){row.push(cur);out.push(row);}return out;}
function uploadDrawer(d){const res=$('div',{class:'grid',style:'gap:10px'});
  const inp=$('input',{type:'file',accept:'.csv,.txt,text/csv',id:'upf','aria-label':'File to check'});
  inp.addEventListener('change',async()=>{const f=inp.files[0];if(!f)return;
    const rows=parseCSV(await f.slice(0,600000).text(),1001),head=(rows.shift()||[]).map(h=>h.replace(/^\ufeff/,'').trim());
    const want=d.cols.map(c=>c.n),miss=want.filter(c=>!head.includes(c)),extra=head.filter(c=>!want.includes(c));
    const ck=$('div',{class:'checks'}),line=(ok,k,v)=>ck.append($('div',{class:'ck '+(ok?'g':'w')},[$('i',{text:ok?'✓':'!'}),$('b',{text:k}),$('span',{text:v})]));
    line(!miss.length&&!extra.length,'Columns match the contract',!miss.length&&!extra.length?head.length+' columns, all expected':
      [miss.length?'missing '+miss.join(', '):null,extra.length?'unexpected '+extra.join(', '):null].filter(Boolean).join(' · '));
    res.replaceChildren(sec('Checked against the contract of '+d.id,ck));
    if(miss.length){res.append(note('With columns missing the arrival would be held whole, and no row checked. A column alias in the contract is the usual fix when a source renames something.'));return;}
    const ix=want.map(c=>head.indexOf(c)),bad=[];let n=0;
    rows.forEach((r,li)=>{if(r.length===1&&r[0]==='')return;n++;const fl=checkRow(d.cols,r.length===head.length?ix.map(i=>r[i]):r);
      if(fl.length)bad.push({line:li+2,fl});});
    line(!bad.length,'Types, required fields, accepted values',bad.length?plural(bad.length,'row')+' of the first '+fm(n)+' would be held':'The first '+fm(n)+' rows pass');
    const ki=head.indexOf(d.key),known=ki<0?0:rows.filter(r=>d.rowIdx.has(r[ki])).length;
    if(ki>=0)line(true,'Keys already loaded',known+' of the first '+fm(n)+' match a row loaded in this prototype; those would replace it');
    bad.slice(0,3).forEach(b=>res.append(sec('Line '+b.line,failTable(b.fl))));
    if(bad.length>3)res.append(note('and '+(bad.length-3)+' more rows.'));});
  actionDrawer({title:'Upload a file',sub:'Into '+d.id,ids:[d.id],verb:'Load',
    extra:[sec('File',$('div',{class:'form'},[inp]),$('p',{class:'base',style:'margin:6px 0 0',
      text:'Choose a CSV to see the importer\u2019s checks run on it. The file is read in this browser tab and goes nowhere.'})),res],
    does:['Lands as one arrival with one delivery, marked as a manual upload with your name.','Rows that fail the contract are held, not dropped. The rest load.',
      'A row whose key is already loaded replaces the earlier one; the earlier delivery keeps its record.']});}
function contractDrawer(d){const cols=d.cols.map(c=>Object.assign({},c)),out=$('div',{class:'callout'});
  const run=()=>{const bad=d.rows.filter(r=>checkRow(cols,r).length).length;
    const ok=d.rejected.filter(r=>!checkRow(cols,r.text.split(',')).length).length;
    out.textContent='Under this contract: '+bad+' of the '+d.rows.length+' rows loaded in this prototype would be held'+
      (d.rejected.length?', and '+ok+' of the '+d.rejected.length+' held today would pass':'')+'. The product re-checks all '+fm(d.total)+' before saving.';};
  const tb=$('table',{class:'mini'});tb.innerHTML='<thead><tr><th>Column</th><th class="tx">Type</th><th class="tx">Required</th></tr></thead>';
  const b=$('tbody');cols.forEach((c,i)=>{const sel=$('select',{class:'sel','aria-label':'Type of '+c.n});
    ['text','integer','decimal','boolean','date','timestamp'].forEach(t=>sel.append($('option',{text:t})));sel.value=c.t;
    sel.addEventListener('change',()=>{c.t=sel.value;run();});
    const cb=$('input',{type:'checkbox','aria-label':c.n+' required'});cb.checked=c.req;cb.addEventListener('change',()=>{c.req=cb.checked;run();});
    b.append($('tr',{style:'cursor:default'},[$('td',{text:c.n}),$('td',{class:'tx'},[sel]),$('td',{class:'tx'},[cb])]));});
  tb.append(b);
  actionDrawer({title:'Edit contract',sub:d.id,ids:[d.id],verb:'Re-check and save',
    extra:[sec('Columns',$('div',{class:'tw0'},[tb])),sec('Tried on the loaded rows',out)],
    does:['Saved as a local change'+(d.cfg.pack?' over pack '+d.cfg.pack:'')+'.','Applies to every arrival from then on. Held rows are re-checked and released if they now pass.']});run();}
function heldFix(d,r){const out=$('div');const ta=$('textarea',{'aria-label':'The row'});ta.value=r.text;
  const run=()=>{const fl=checkRow(d.cols,ta.value.split(','));
    out.replaceChildren(fl.length?failTable(fl):$('div',{class:'ck g'},[$('i',{text:'✓'}),$('b',{text:'Passes every rule'}),$('span',{text:'It can be loaded.'})]));};
  ta.addEventListener('input',run);
  actionDrawer({title:'Correct and re-check',sub:d.id+' · '+r.ref+' of '+r.dlv,ids:[d.id],verb:'Load the corrected row',
    extra:[sec('The row, as delivered',$('div',{class:'form'},[ta])),sec('Checked as you type',out)],
    does:['The corrected row lands as a manual delivery of one row, with your name. The original stays on record as held, then superseded.',
      'The correction is to this copy only. The source still holds the row as it was.']});run();}

/* ---------------- monitor: status, expected, received ---------------- */
const asOf=()=>'as of '+fDow(O.now)+', '+fTime(O.now);
function slotTip(c,s,sl){
  c.addEventListener('pointerenter',e=>tipAt(e,`<div style="font-weight:600">${esc(s.name)} · ${fDow(sl.due)}</div>
    <div class="r"><span>Expected by</span><b>${fTime(sl.due)}</b></div>${sl.at?`<div class="r"><span>Arrived</span><b>${fAt(sl.at)}</b></div>`:''}
    <div>${STATE[sl.st][0]}</div>`));c.addEventListener('pointerleave',tipOff);}
function stripN(s,n){const w=$('div',{class:'strip'});
  s.past.slice(-n).forEach(sl=>{const c=$('i',{class:'cell '+sl.st});slotTip(c,s,sl);
    c.addEventListener('click',e=>{e.stopPropagation();slotDrawer(sl);});w.append(c);});
  return w;}
function legend(){return $('div',{class:'lg'},['ontime','late','recovered','overdue','upcoming'].map(k=>
  $('div',{},[$('i',{class:'cell '+k,style:'margin-right:5px;vertical-align:-2px'}),STATE[k][0]])));}
function hrow(a){const b=$('button',{class:'hr',type:'button'});
  b.append($('div',{class:'ic sc-'+a.c,style:'font-size:14px',text:a.g}));
  b.append($('div',{class:'tx'},[$('b',{},[a.kind?$('span',{class:'fk',text:a.kind}):null,a.t]),$('span',{text:a.d})]));
  b.append($('div',{class:'amt',html:a.amt||'<small>open</small>'}));b.addEventListener('click',a.on);return b;}
function sourcesTable(list){const tw=$('div',{class:'tw'}),tb=$('table');
  tb.innerHTML='<thead><tr><th>Source</th><th class="tx">Way in</th><th>Last received</th><th>Data through</th><th>Next expected</th><th class="tx">Last expected arrivals</th><th class="tx">State</th></tr></thead>';
  const bd=$('tbody');
  list.forEach(s=>{const tr=$('tr');
    tr.innerHTML=`<td>${esc(s.name)}</td><td class="tx">${O.how[s.how]}</td><td>${s.last?fAt(s.last.at):'—'}</td><td>${s.thru}</td><td>${s.open.length?'<span class="dn">overdue since '+fDate(s.open[0].due)+'</span>':s.next?fDow(s.next.due)+', '+fTime(s.next.due):'—'}</td>`;
    tr.append($('td',{class:'tx'},[stripN(s,14)]),$('td',{class:'tx'},[chip(s.status)]));
    tr.addEventListener('click',()=>openObj(s));bd.append(tr);});
  tb.append(bd);tw.append(tb);return tw;}
V.data={t:'Status',data:1,sub:asOf,build(){
  const out=$('div',{class:'grid'}),now=pt(O.now);
  const cur=O.sources.filter(s=>s.status==='current'),odd=O.sources.filter(s=>s.status!=='current');
  const wkRuns=O.runs.filter(r=>now-pt(r.at)<7*864e5&&now>=pt(r.at));
  const nextWk=O.slots.filter(x=>x.st==='upcoming'&&pt(x.due)-now<7*864e5);
  const heldDs=O.datasets.filter(d=>d.rejected.length),held=heldDs.reduce((a,d)=>a+d.rejected.length,0);
  const allChecks=[...O.datasets,...O.models].flatMap(o=>o.checks.map(c=>({o,c}))),failing=allChecks.filter(x=>x.o.kind==='model'?x.c.fail:x.c.open);
  const tg=$('div',{class:'temps'});
  const tile=(k,v,sub,on,oddc)=>{const t=$('button',{class:'t'+(oddc?' odd':''),type:'button'});
    t.append($('div',{class:'k',style:'padding-right:0;min-height:0',text:k}),$('div',{class:'v',text:v}),$('div',{class:'d'},[$('span',{class:'base',text:sub})]));
    t.addEventListener('click',on);return t;};
  const names=l=>l.slice(0,2).map(oname).join(', ')+(l.length>2?' and '+(l.length-2)+' more':'');
  tg.append(tile('Sources current',cur.length+' of '+O.sources.length,odd.length?'not: '+names(odd):'every source arrived as expected',()=>show('sources'),odd.length>0));
  tg.append(tile('Arrivals, last 7 days',fm(wkRuns.length),fm(wkRuns.reduce((a,r)=>a+r.rows,0))+' rows loaded',()=>{OS.rper='7';OS.rsrc=OS.rstate=OS.rhow=OS.rq='';show('received');}));
  const byHand=nextWk.find(x=>OX.src[x.src].how!=='api');
  tg.append(tile('Expected, next 7 days',fm(nextWk.length),byHand?'next that needs a person: '+OX.src[byHand.src].name+', '+fDow(byHand.due):'all of them scheduled syncs',()=>show('expected')));
  tg.append(tile('Rows held',fm(held),held?'in '+names(heldDs):'nothing is held',()=>{if(heldDs.length===1)openObj(heldDs[0],{tab:'held'});else{OS.lf.datasets={q:'',f:{state:'held'},sort:null,dir:1,n:50};show('datasets');}},held>0));
  tg.append(tile('Checks failing',failing.length+' of '+allChecks.length,failing.length?'on '+names([...new Set(failing.map(x=>x.o))]):'every declared check passes',
    ()=>{const k=failing.some(x=>x.o.kind==='model')?'models':'datasets';OS.lf[k]={q:'',f:{state:'open'},sort:null,dir:1,n:50};show(k);},failing.length>0));
  out.append(tg);
  const fl=OX.findings,hl=$('div',{class:'hl'});let shown=8;
  const draw=()=>{hl.replaceChildren(...fl.slice(0,shown).map(hrow));
    if(fl.length>shown)hl.append($('button',{class:'btn',type:'button',text:'Show all '+fl.length,onclick:()=>{shown=fl.length;draw();}}));
    if(!fl.length)hl.append(note('Nothing is open. Every expected arrival came, no row is held, and every declared check passes.'));};
  draw();
  out.append(card('Open findings · '+fl.length,'Overdue arrivals, held rows, failing checks and measures that cannot be calculated, as the importer, the model builds and the definition check reported them. Ordered by severity, then by how many measures sit downstream.',hl));
  const key=[...O.models,...O.datasets].filter(o=>o.star);
  if(key.length){const g=$('div',{class:'ko'});
    key.forEach(o=>g.append($('button',{class:'kob',type:'button',onclick:()=>openObj(o)},[
      $('div',{class:'kk'},[$('span',{text:KIND[o.kind]}),stChip(o)]),$('b',{class:o.kind==='dataset'?'mono':'',text:oname(o)}),
      $('span',{class:'m',text:fm(o.total)+' rows · '+(o.kind==='model'?'built '+fAt(o.built):'last delivery '+(o.last?fAt(o.last.run.at):'—'))}),
      $('span',{class:'m',text:feeds(o.im)})])));
    out.append(card('Key objects','Marked as key in configuration. The measures people look at most stand on these.',g));}
  const srt=[...O.sources].sort((a,b)=>a.rank-b.rank),top=srt.slice(0,8);
  out.append(card('Sources',top.length<srt.length?'The '+top.length+' that most need a look, of '+srt.length+'.':'Every way data comes in. Click one for its page.',
    [sourcesTable(top),legend(),$('p',{style:'margin:9px 0 0'},[link('All '+plural(O.sources.length,'source'),()=>show('sources'))])]));
  return out;}};

V.expected={t:'Expected',data:1,sub:asOf,build(){
  const out=$('div',{class:'grid'});
  const nexts=O.sources.map(s=>s.open[0]||s.next).filter(Boolean);
  const person=nexts.filter(x=>OX.src[x.src].how!=='api').sort((a,b)=>(a.st==='overdue'?0:1)-(b.st==='overdue'?0:1)||pt(a.due)-pt(b.due));
  const auto=nexts.filter(x=>OX.src[x.src].how==='api').sort((a,b)=>pt(a.due)-pt(b.due));
  const hl=$('div',{class:'hl'});
  person.slice(0,12).forEach(x=>{const s=OX.src[x.src];
    hl.append(hrow({c:x.st==='overdue'?'c':'n',g:x.st==='overdue'?'!':'○',t:s.name+(x.period?': '+x.period:''),
      d:O.how[s.how]+' · '+s.covers+' · depends on '+s.owner,on:()=>slotDrawer(x),
      amt:`${fDow(x.due)}<small>${x.st==='overdue'?'overdue, '+rel(x.due):'by '+fTime(x.due)+' · '+rel(x.due)}</small>`}));});
  if(person.length>12)hl.append(note('and '+(person.length-12)+' more. The calendar below has all of them.'));
  if(auto.length)hl.append($('div',{class:'hr',style:'cursor:default'},[$('div',{class:'ic sc-n',text:'↻'}),
    $('div',{class:'tx'},[$('b',{text:plural(auto.length,'scheduled sync')+' that need no one'}),
      $('span',{text:auto.slice(0,6).map(x=>OX.src[x.src].name+' '+fTime(x.due)).join(' · ')+(auto.length>6?' · and '+(auto.length-6)+' more':'')})]),
    $('div',{class:'amt',html:fDow(auto[0].due)+'<small>next at '+fTime(auto[0].due)+'</small>'})]));
  out.append(card('Coming up','The next arrival expected from each source that depends on a person or a file, then the ones that run on their own.',hl));

  // calendar: one row per source, one column per day
  const back=OS.win==='5w'?35:Math.round((pt(dayKey(O.now))-pt(O.onboarded))/864e5),fwd=14;
  const daysL=[];for(let i=-back;i<=fwd;i++)daysL.push(addDays(O.now,i));
  const today=dayKey(O.now),inWin=x=>dayKey(x.due)>=daysL[0]&&dayKey(x.due)<=daysL[daysL.length-1];
  const srcs=O.sources.filter(s=>(!OS.calHow||s.how===OS.calHow)&&(!OS.calOdd||(OX.slots[s.id]||[]).some(x=>inWin(x)&&x.st!=='ontime'&&x.st!=='upcoming')));
  const cal=$('div',{class:'cal',style:`grid-template-columns:minmax(128px,auto) repeat(${daysL.length},15px)`});
  cal.append($('div',{class:'cl'}));
  const firstOfNext=daysL.findIndex(d=>pt(d).getDate()===1);
  daysL.forEach((d,ix)=>{const x=pt(d),first=x.getDate()===1||(ix===0&&(firstOfNext<0||firstOfNext>3));
    cal.append($('div',{class:'ch'+(d===today?' today':'')+(x.getDay()===0||x.getDay()===6?' we':'')},
      [first?$('b',{text:MON3[x.getMonth()]}):null,$('span',{text:x.getDay()===1||d===today?String(x.getDate()):''})]));});
  srcs.forEach(s=>{
    cal.append($('button',{class:'cl',type:'button',text:s.name,onclick:()=>openObj(s)}));
    const by={};(OX.slots[s.id]||[]).forEach(x=>by[dayKey(x.due)]=x);
    daysL.forEach(d=>{const sl=by[d],x=pt(d);
      const c=$(sl?'button':'div',{class:'cc'+(d===today?' today':'')+(x.getDay()===0||x.getDay()===6?' we':''),type:sl?'button':null,
        'aria-label':sl?s.name+', '+fDow(d)+': '+STATE[sl.st][0]:null},[sl?$('i',{class:'cell '+sl.st}):null]);
      if(sl){c.addEventListener('click',()=>slotDrawer(sl));slotTip(c,s,sl);}
      cal.append(c);});});
  const mk=(id,key,opts)=>{const s=$('select',{class:'sel',style:'max-width:none',id,'aria-label':opts[0][1]});opts.forEach(([v,l])=>s.append($('option',{value:v,text:l})));
    s.value=OS[key];s.addEventListener('change',()=>{OS[key]=s.value;show('expected');});return s;};
  const hows=[...new Set(O.sources.map(s=>s.how))];
  const cb=$('input',{type:'checkbox',id:'calodd'});cb.checked=OS.calOdd;cb.addEventListener('change',()=>{OS.calOdd=cb.checked;show('expected');});
  const cw=$('div',{class:'calw'},[srcs.length?cal:note('No source matches these filters.')]);
  out.append(card('Expected against received','One square per expected arrival, one line per source. Today is outlined. Click a square for what happened, a name for the source.',
    [$('div',{class:'tools'},[mk('calwin','win',[['5w','Last 5 weeks and next 2'],['all','Since onboarding and next 2 weeks']]),
      mk('calhow','calHow',[['','Any way in'],...hows.map(h=>[h,O.how[h]])]),
      $('label',{class:'cbl',for:'calodd'},[cb,'Only sources with something late or missed']),
      $('span',{class:'base',text:srcs.length+' of '+plural(O.sources.length,'source')})]),cw,legend()]));
  requestAnimationFrame(()=>{const t=cw.querySelector('.ch.today');if(t)cw.scrollLeft=Math.max(0,t.offsetLeft-cw.clientWidth+15*16);});
  return out;}};

function arrivalsTable(all,o={}){const lateRuns=OX.lateRuns=OX.lateRuns||new Set(O.slots.filter(x=>x.st==='late').map(x=>x.run));
  const st={n:o.n||40};
  const tw=$('div',{class:'tw'}),tb=$('table');
  tb.innerHTML='<thead><tr><th>Received</th>'+(o.noSrc?'':'<th class="tx">Source</th>')+'<th class="tx">Way in</th><th class="tx">Sent by</th><th class="tx">What</th><th>Rows</th><th>Held</th><th>Covers</th><th class="tx">Outcome</th></tr></thead>';
  const bd=$('tbody');tb.append(bd);tw.append(tb);
  const more=$('button',{class:'btn',type:'button',text:'Show 40 more'});more.addEventListener('click',()=>{st.n+=40;render(st.rows);});
  function render(rows){st.rows=rows;bd.replaceChildren();
    rows.slice(0,st.n).forEach(r=>{const tr=$('tr'),s=OX.src[r.src];
      const what=r.file||(r.parts.length?plural(r.parts.length,'dataset'):r.state==='failed'?'nothing':'no changes');
      tr.innerHTML=`<td>${fAt(r.at)}</td>${o.noSrc?'':`<td class="tx">${esc(s.name)}${r.kind==='backfill'?' <span class="pill b">backfill</span>':''}</td>`}<td class="tx">${O.how[r.how]}</td><td class="tx">${esc(r.by)}</td>
        <td class="tx" title="${esc(what)}">${esc(what.length>38?what.slice(0,36)+'…':what)}</td><td>${r.state==='failed'?'—':fm(r.rows)}</td><td>${r.rej||'·'}</td><td>${span(r.c0,r.c1)}</td>`;
      tr.append($('td',{class:'tx'},[chip(r.rej&&r.state==='loaded'?'partial':r.state),lateRuns.has(r.id)?chip('late'):null,
        r.drift?chipX('w','Δ','Shape changed'):null,r.notes.length?chipX('n','✎',plural(r.notes.length,'note')):null]));
      tr.addEventListener('click',()=>runDrawer(r.id));bd.append(tr);});
    if(!rows.length)bd.append($('tr',{style:'cursor:default'},[$('td',{colspan:'9',class:'empty',text:'Nothing arrived that matches. Widen the period or clear a filter.'})]));
    more.style.display=rows.length>st.n?'':'none';}
  render(all);return{el:[tw,more],render};}
V.received={t:'Received',data:1,sub:asOf,build(){
  const out=$('div',{class:'grid'}),tools=$('div',{class:'tools'});
  const mk=(id,key,opts)=>{const s=$('select',{class:'sel',id,'aria-label':opts[0][1]});opts.forEach(([v,l])=>s.append($('option',{value:v,text:l})));
    s.value=OS[key];s.addEventListener('change',()=>{OS[key]=s.value;render();});return s;};
  const q=$('input',{class:'inp',type:'search',id:'rq',placeholder:'Search file, source, dataset, person or id',value:OS.rq,'aria-label':'Search arrivals'});
  q.addEventListener('input',()=>{OS.rq=q.value;render();});
  const cnt=$('span',{class:'base'});
  tools.append(q,mk('rsrc','rsrc',[['','All sources'],...O.sources.map(s=>[s.id,s.name])]),
    mk('rstate','rstate',[['','Any outcome'],['loaded','Loaded'],['late','Arrived late'],['failed','Failed'],['held','Rows held'],['duplicate','Nothing new'],['superseded','Replaced since'],['drift','Shape changed'],['notes','With a note']]),
    mk('rhow','rhow',[['','Any way in'],...Object.entries(O.how)]),
    mk('rper','rper',[['7','Last 7 days'],['30','Last 30 days'],['all','Since onboarding']]),cnt);
  const t=arrivalsTable([]);
  function render(){const now=pt(O.now),ql=OS.rq.trim().toLowerCase(),late=OX.lateRuns;
    const rows=O.runs.filter(r=>{
      if(OS.rsrc&&r.src!==OS.rsrc)return false;if(OS.rhow&&r.how!==OS.rhow)return false;
      if(OS.rper!=='all'&&now-pt(r.at)>(+OS.rper)*864e5)return false;
      const st=OS.rstate;
      if(st==='late'&&!late.has(r.id))return false;if(st==='held'&&!r.rej)return false;if(st==='notes'&&!r.notes.length)return false;if(st==='drift'&&!r.drift)return false;
      if(st&&!['late','held','notes','drift'].includes(st)&&r.state!==st)return false;
      if(ql&&!(r.id+' '+OX.src[r.src].name+' '+r.by+' '+r.file+' '+r.parts.map(p=>p.id+' '+O.datasets[p.ds].id).join(' ')).toLowerCase().includes(ql))return false;
      return true;}).reverse();
    t.render(rows);cnt.textContent=plural(rows.length,'arrival')+' · '+fm(rows.reduce((a,r)=>a+r.rows,0))+' rows';}
  out.append(card('Everything that arrived','An arrival is one sync, one file or one sheet read. It lands as one delivery per dataset. Click a line for what it carried and how it was checked.',[tools,...t.el]));
  render();return out;}};

/* ---------------- catalog: lists ---------------- */
const listHead=(title,sub,acts)=>()=>pageHead({title,sub:typeof sub==='function'?sub():sub,acts});
V.sources={t:'Sources',data:1,head:listHead('Sources',()=>plural(O.sources.length,'way')+' data comes in',[act('Add a source',addSource,'pri')]),build(){
  const owners=[...new Set(O.sources.map(s=>s.owner))],hows=[...new Set(O.sources.map(s=>s.how))];
  return card('','',listTable({id:'sources',items:[...O.sources].sort((a,b)=>a.rank-b.rank),ph:'Search sources',onRow:openObj,sorted:'needing a look first',
    filters:[{id:'how',opts:[['','Any way in'],...hows.map(h=>[h,O.how[h]])],test:(s,v)=>s.how===v},
      {id:'st',opts:[['','Any state'],['current','Current'],['behind','Arrived late'],['missing','Arrival overdue']],test:(s,v)=>s.status===v},
      {id:'own',opts:[['','Anyone'],...owners.map(o=>[o,o])],test:(s,v)=>s.owner===v}],
    cols:[{n:'Source',get:s=>s.name,cell:s=>nameCell(s)},{n:'State',get:s=>s.rank,cell:s=>chip(s.status)},{n:'Way in',get:s=>O.how[s.how]},{n:'Schedule',get:s=>s.cadence+(s.cadence.includes('by')?' at ':', by ')+s.due},
      {n:'Depends on',get:s=>s.owner},{n:'Datasets',get:s=>s.datasets.length,num:1},
      {n:'Last received',get:s=>s.last?s.last.at:'',cell:s=>s.last?fAt(s.last.at):'—',num:1},{n:'Next expected',get:s=>s.open.length?s.open[0].due:s.next?s.next.due:'',cell:s=>s.open.length?$('span',{class:'dn',text:'overdue since '+fDate(s.open[0].due)}):s.next?fDow(s.next.due)+', '+fTime(s.next.due):'—',num:1},
      {n:'Last expected arrivals',get:s=>s.ontime/Math.max(1,s.past.length),cell:s=>stripN(s,10)}]}));}};
V.datasets={t:'Datasets',data:1,head:listHead('Datasets',()=>plural(O.datasets.length,'kind')+' of row, exactly as they arrive',[act('Add a dataset',()=>addDataset(),'pri')]),build(){
  return card('','',listTable({id:'datasets',items:[...O.datasets].sort((a,b)=>a.rank-b.rank),ph:'Search datasets',onRow:openObj,sorted:'open issues first, then key objects',
    filters:[{id:'src',opts:[['','All sources'],...O.sources.map(s=>[s.id,s.name])],test:(d,v)=>d.src===v},stateFilter([['held','Rows held']]),
      {id:'bind',opts:[['','Events and states'],['event','Things that happened'],['state','How things stood']],test:(d,v)=>d.bind===v}],
    cols:[{n:'Dataset',get:d=>d.id,cell:d=>nameCell(d,1)},{n:'State',get:d=>d.rank,cell:stChip},{n:'Source',get:d=>OX.src[d.src].name},{n:'Rows',get:d=>d.total,num:1},
      {n:'Covers',get:d=>d.lo||'',cell:d=>span(d.lo,d.hi),num:1},{n:'Last delivery',get:d=>d.last?d.last.run.at:'',cell:d=>d.last?fAt(d.last.run.at):'—',num:1},
      {n:'Held',get:d=>d.rejected.length,cell:d=>d.rejected.length?$('span',{class:'dn',text:String(d.rejected.length)}):'·',num:1},
      {n:'Checks',get:d=>d.checks.filter(c=>c.open).length,cell:checkCell},
      {n:'Feeds',get:d=>d.im.measures.length,cell:d=>d.im.models.length?plural(d.im.models.length,'model')+' · '+plural(d.im.measures.length,'measure'):'—'}]}));}};
V.models={t:'Models',data:1,head:listHead('Models',()=>plural(O.models.length,'kind')+' of clean row the measures are calculated on',[act('Add a model',addModel,'pri')]),build(){
  return card('','',listTable({id:'models',items:[...O.models].sort((a,b)=>a.rank-b.rank),ph:'Search models',onRow:openObj,sorted:'open issues first, then key objects',
    filters:[stateFilter([]),{id:'in',opts:[['','Reads anything'],...O.sources.map(s=>['s:'+s.id,'Reads '+s.name])],
      test:(m,v)=>m.inputs.some(i=>OX.ds[i]&&OX.ds[i].src===v.slice(2))}],
    cols:[{n:'Model',get:m=>m.name,cell:m=>nameCell(m)},{n:'State',get:m=>m.rank,cell:stChip},{n:'One row per',get:m=>m.grain.replace(/^One row per /,'')},{n:'Rows',get:m=>m.total,num:1},
      {n:'Reads',get:m=>m.inputs.length,cell:m=>plural(m.inputs.length,'input')},{n:'Last built',get:m=>m.built,cell:m=>fAt(m.built),num:1},
      {n:'Checks',get:m=>m.checks.filter(c=>c.fail).length,cell:checkCell},
      {n:'Measures',get:m=>m.im.measures.length,cell:m=>String(m.metrics.length)+(m.im.measures.length>m.metrics.length?' · '+(m.im.measures.length-m.metrics.length)+' more downstream':'')}]}));}};
V.tables={t:'Lookup tables',data:1,head:listHead('Lookup tables',()=>'value-to-value tables that models look things up in',[act('Add a table',()=>actionDrawer({title:'Add a lookup table',sub:'Maps a value as it arrives to the value to use',
    fields:[{l:'Name',v:''},{l:'From',v:'',ph:'The value as it arrives'},{l:'To',v:'',ph:'The value to use'},{l:'When a value is not in the table',v:'keep the value as entered',opts:['keep the value as entered','leave it empty','stop the build']}],
    does:['Creates an empty table. A model uses it once its definition says lookup(column, table: name).'],verb:'Create'}),'pri')]),build(){
  return card('','',listTable({id:'tables',items:O.tables,ph:'Search tables',onRow:openObj,
    cols:[{n:'Table',get:t=>t.id,cell:t=>nameCell(t,1)},{n:'From',get:t=>t.cols[0]},{n:'To',get:t=>t.cols[1]},{n:'Rows',get:t=>t.rows.length,num:1},
      {n:'Used by',get:t=>t.used.map(m=>OX.model[m].name).join(', ')},{n:'When a value is absent',get:t=>t.miss},
      {n:'Origin',get:t=>t.cfg.pack?'Pack':'Local'},{n:'Last changed',get:t=>t.cfg.changes.length?t.cfg.changes[t.cfg.changes.length-1].at:'',cell:t=>t.cfg.changes.length?fAt(t.cfg.changes[t.cfg.changes.length-1].at):'—',num:1}]}));}};
V.changes={t:'Configuration',data:1,head:listHead('Configuration',()=>'pack '+O.pack,[act('Export',()=>actionDrawer({title:'Export configuration',sub:'Everything declared here, as files',
    does:['One file per source, dataset, model and table, plus the pack reference. Local changes are kept as overrides, separate from the pack.'],verb:'Export'})),
    act('Check for a newer pack',()=>actionDrawer({title:'Update the pack',sub:'Installed: '+O.pack,does:['Compares the installed pack with the newest one and lists what would change, object by object.',
      'Local changes are kept. Where the pack and a local change touch the same setting, you choose.'],verb:'Compare'}))]),build(){
  const out=$('div',{class:'grid'}),objs=OX.all;
  const ch=objs.flatMap(o=>o.cfg.changes.map(c=>({o,c}))).sort((a,b)=>b.c.at.localeCompare(a.c.at));
  const by=k=>objs.filter(o=>o.kind===k),loc=l=>l.filter(o=>o.cfg.changes.length||!o.cfg.pack).length;
  out.append(card('Where the configuration comes from','A pack supplies measures, dimensions, models, datasets, sources and tables for a kind of business. Anything changed here is kept as a local change on top of it.',
    facts([['Pack',O.pack],...Object.keys(KIND).map(k=>[KIND[k]+'s',by(k).length+' · '+loc(by(k))+' changed or local'])])));
  out.append(card('Change log','Every local change, newest first. Click one to open the object.',listTable({id:'changes',items:ch,ph:'Search changes',onRow:x=>openObj(x.o,{tab:'config'}),
    filters:[{id:'kind',opts:[['','Any kind of object'],...Object.entries(KIND)],test:(x,v)=>x.o.kind===v},
      {id:'by',opts:[['','Anyone'],...[...new Set(ch.map(x=>x.c.by))].map(b=>[b,b])],test:(x,v)=>x.c.by===v}],
    cols:[{n:'When',get:x=>x.c.at,cell:x=>fAt(x.c.at)+', '+x.c.at.slice(0,4)},{n:'Object',get:x=>oname(x.o),cell:x=>nameCell(x.o,x.o.kind==='dataset'||x.o.kind==='table')},
      {n:'Kind',get:x=>KIND[x.o.kind]},{n:'What changed',get:x=>x.c.what,wrap:1},{n:'Who',get:x=>x.c.by}]})));
  return out;}};

/* ---------------- catalog: one page per object ---------------- */
const PAGE={};
PAGE.source={data:1,nav:()=>'sources',
  head:s=>pageHead({crumb:['Sources','sources'],kind:'Source',title:s.name,o:s,sub:O.how[s.how]+' · '+s.cadence.toLowerCase(),acts:[
    RUNVERB[s.how]?act(RUNVERB[s.how],()=>runNow(s)):null,s.datasets.length===1?act('Upload a file',()=>uploadDrawer(O.datasets[s.datasets[0]])):null,
    act('Pause',()=>pauseSource(s)),act('Edit',()=>editSource(s))]}),
  build(s){const out=$('div',{class:'grid'}),tab=OS.tab[s.route]||'overview',ds=s.datasets.map(i=>O.datasets[i]);
    out.append($('div',{class:'c'},[facts([['On time',s.ontime+' of '+s.past.length+' since '+fDate(O.onboarded)],['Last received',s.last?fAt(s.last.at):'—'],
      ['Data through',s.thru],['Next expected',s.open.length?'overdue since '+fDate(s.open[0].due):s.next?fDow(s.next.due)+', '+fTime(s.next.due):'—'],['Depends on',s.owner]])]));
    out.firstChild.querySelector('.facts').style.cssText='border:0;padding:0';
    out.append(tabs([['overview','Overview'],['datasets','Datasets',ds.length],['arrivals','Arrivals',s.runs.length],['config','Configuration']],tab,k=>setTab(s,k)));
    if(tab==='overview'){
      const cells=$('div',{class:'cellrow'});
      (OX.slots[s.id]||[]).filter(x=>x.st!=='upcoming').slice(-70).concat((OX.slots[s.id]||[]).filter(x=>x.st==='upcoming').slice(0,6)).forEach(sl=>{
        const c=$('button',{class:'cc1',type:'button','aria-label':fDow(sl.due)+': '+STATE[sl.st][0]},[$('i',{class:'cell '+sl.st})]);
        slotTip(c,s,sl);c.addEventListener('click',()=>slotDrawer(sl));cells.append(c);});
      out.append(card('Expected against received','Its expected arrivals in order, oldest first, then the next few still to come. Click one for what happened.',[cells,legend()]));
      const t=arrivalsTable([...s.runs].reverse().slice(0,8),{noSrc:1});
      out.append(card('Latest arrivals','',[...t.el,$('p',{style:'margin:9px 0 0'},[link('All '+plural(s.runs.length,'arrival')+' from '+s.name,()=>setTab(s,'arrivals'))])]));
      out.append(card('Downstream','What stands on this source, worked out from the model definitions.',impactBlock(s.im)));
    }else if(tab==='datasets'){
      out.append(card('Datasets it fills','',[listTable({id:'srcds-'+s.id,items:ds,ph:'Search these datasets',onRow:openObj,
        cols:[{n:'Dataset',get:d=>d.id,cell:d=>nameCell(d,1)},{n:'Rows',get:d=>d.total,num:1},{n:'Covers',get:d=>d.lo||'',cell:d=>span(d.lo,d.hi),num:1},
          {n:'Last delivery',get:d=>d.last?d.last.run.at:'',cell:d=>d.last?fAt(d.last.run.at):'—',num:1},
          {n:'Held',get:d=>d.rejected.length,cell:d=>d.rejected.length?String(d.rejected.length):'·',num:1},
          {n:'Feeds',get:d=>d.im.measures.length,cell:d=>d.im.models.length?plural(d.im.models.length,'model')+' · '+plural(d.im.measures.length,'measure'):'—'},
          {n:'State',get:d=>d.rank,cell:stChip}]}),
        $('div',{class:'acts mg',style:'margin:10px 0 0'},[act('Add a dataset',()=>addDataset(s))])]));
    }else if(tab==='arrivals'){
      const t=arrivalsTable([...s.runs].reverse(),{noSrc:1});
      out.append(card('Everything received from '+s.name,plural(s.runs.length,'arrival')+' since '+fDate(O.onboarded)+'.',t.el));
    }else{
      out.append(card('How it is expected to arrive','',kv([['Connection',s.conn],['Way in',O.how[s.how]],['Schedule',s.cadence+(s.cadence.includes('by')?' at ':', by ')+s.due],
        ['Allowed lateness',s.grace_h?s.grace_h+' h':'None: the deadline is the deadline'],['Format',s.fmt],['Picks up from',s.inc],['Each arrival covers',s.covers],
        ['Depends on',s.owner],['If it fails',s.fail]])));
      out.append(cfgCard(s,null,[act('Edit',()=>editSource(s)),s.cfg.changes.length&&s.cfg.pack?act('Reset to the pack',()=>actionDrawer({title:'Reset to the pack',sub:s.name,ids:dsIds(s),
        does:['Removes '+plural(s.cfg.changes.length,'local change')+': '+s.cfg.changes.map(c=>c.what).join('; ')+'.','The change log keeps the record that they existed.'],verb:'Reset'})):null].filter(Boolean)));}
    return out;}};

function checksTable(o){const isM=o.kind==='model',tw=$('div',{class:'tw'}),tb=$('table');
  tb.innerHTML='<thead><tr><th>Rule</th><th class="tx">On fail</th><th>Checked</th><th>Failed</th><th class="tx">Result</th><th class="tx"></th></tr></thead>';
  const bd=$('tbody');o.checks.forEach(c=>{const tr=$('tr',{style:'cursor:default'});
    tr.innerHTML=`<td style="font-family:var(--mono)">${esc(c.rule)}</td><td class="tx">${esc(c.sev)}</td><td>${fm(c.of)}${isM?'':' '+esc(c.unit)}</td><td>${c.fail?fm(c.fail)+(isM?' · '+pct(c.fail/c.of):''):'0'}</td>`;
    const open=isM?c.fail>0:c.open;
    tr.append($('td',{class:'tx'},[open?chipX(c.sev==='stop'?'c':'w','!',isM?(c.sev==='stop'?'Stopped the build':'Warning'):'Open')
      :c.fail?chipX('n','✓','Failed before, closed since'):chipX('g','✓','Pass'),c.detail?$('span',{class:'base',text:c.detail}):null]));
    const go=isM?(Array.isArray(c.f)?()=>openObj(o,{tab:'rows',preset:{i:c.f[0],f:c.f[1],label:c.rule+' · failing rows'}}):null):(c.tab?()=>setTab(o,c.tab):null);
    tr.append($('td',{class:'tx'},[go&&c.fail?link('See the rows',go):null]));bd.append(tr);});
  tb.append(bd);tw.append(tb);return tw;}
PAGE.dataset={data:1,nav:()=>'datasets',
  head:d=>pageHead({crumb:['Datasets','datasets'],kind:'Dataset',title:d.id,mono:1,o:d,acts:[act('Upload a file',()=>uploadDrawer(d)),act('Edit contract',()=>contractDrawer(d)),starAct(d)]}),
  build(d){const out=$('div',{class:'grid'}),s=OX.src[d.src],tab=OS.tab[d.route]||'rows',dlv=OS.dlv[d.route]||'';
    out.append($('div',{class:'c'},[$('div',{class:'dshead'},[$('div',{class:'chips'},[
      $('button',{class:'tag',type:'button',text:'source '+s.name+' · '+O.how[s.how],onclick:()=>openObj(s)}),
      $('span',{class:'tag s',text:d.bind==='event'?'Each row is something that happened':'Each row is how something stood'}),
      $('span',{class:'tag s',text:'time: '+d.tf}),$('span',{class:'tag s',text:'known to the '+d.grain}),$('span',{class:'tag s',text:'key: '+d.key})])]),
      facts([['Rows',fm(d.total)],['Covers',span(d.lo,d.hi)],['Deliveries',fm(d.dl.length)],['Last delivery',d.last?fAt(d.last.run.at):'—'],
        ['Held rows',String(d.rejected.length)],['Feeds',d.im.models.length?plural(d.im.models.length,'model')+' · '+plural(d.im.measures.length,'measure'):'nothing yet']])]));
    out.append(tabs([['rows','Rows',d.total],['contract','Contract and checks',d.checks.length],['held','Held rows',d.rejected.length],['deliveries','Deliveries',d.dl.length],
      ['used','Used by',d.im.models.length+d.metrics.length],['config','Configuration']],tab,k=>setTab(d,k)));
    if(tab==='rows'){
      let rows=d.rows.map((v,j)=>({v,j,m:d.meta[j]}));
      if(dlv)rows=rows.filter(r=>r.m[0]===dlv);
      const t=dataTable({cols:d.cols,rows,pre:[{n:'delivery',get:r=>r.m[0]},{n:'received',get:r=>fDate(OX.dlv[r.m[0]].run.at)}],
        onRow:r=>rawRowDrawer(d,r.j),foot:fm(d.total)+' in the dataset'});
      const body=[];
      if(dlv)body.push($('div',{class:'tools'},[$('button',{class:'fchip',type:'button',onclick:()=>openObj(d,{dlv:'',tab:'rows'})},
        [$('span',{text:'Delivery '}),$('b',{text:dlv}),$('span',{text:' · received '+fDate(OX.dlv[dlv].run.at)+' ×'})])]));
      body.push(t,$('p',{class:'base',style:'margin:8px 0 0',text:'This prototype loads the most recent '+fm(d.rows.length)+' rows, plus any row a loaded model row was built from. To see one delivery, open it from the Deliveries tab.'}));
      out.append(card('Rows','Values as delivered: nothing renamed, converted or corrected. Type under a heading to filter that column.',body));
      if(OX.openRow!=null){const j=d.rowIdx.get(OX.openRow);OX.openRow=null;if(j!=null)setTimeout(()=>rawRowDrawer(d,j),0);}
    }else if(tab==='contract'){
      out.append(card('Checks','Declared on the dataset and run on every arrival. Counts are since onboarding.',checksTable(d)));
      const tw=$('div',{class:'tw'}),tb=$('table');
      tb.innerHTML='<thead><tr><th>Column</th><th class="tx">Type</th><th class="tx">Required</th><th class="tx">Accepted values</th><th class="tx" style="min-width:150px">Filled</th><th class="tx">Description</th></tr></thead>';
      const bd=$('tbody');d.cols.forEach(c=>{const tr=$('tr',{style:'cursor:default'});
        tr.innerHTML=`<td style="font-family:var(--mono)">${esc(c.n)}</td><td class="tx">${c.t}</td><td class="tx">${c.req?'yes':'·'}</td><td class="tx wrap">${c.accept?esc(c.accept.join(', ')):'·'}</td>
          <td class="tx"><div class="fill"><div class="mt"><div class="mf" style="width:${c.fill}%;background:${c.fill<70?'var(--serious)':'var(--seq-4)'}"></div></div><span class="mv">${c.fill}%</span></div></td>
          <td class="tx wrap">${c.desc?esc(c.desc):'·'}</td>`;bd.append(tr);});
      tb.append(bd);tw.append(tb);
      out.append(card('Contract','What every arriving row is checked against. Type, required and accepted values are configuration; so is the description, written by whoever set the dataset up. Filled is measured.',
        [tw,$('div',{class:'acts mg',style:'margin:10px 0 0'},[act('Edit contract',()=>contractDrawer(d))])]));
    }else if(tab==='held'){
      if(!d.rejected.length)out.append(card('Held rows','',note('No row delivered to this dataset has failed the contract. Nothing is held.')));
      else{const l=$('div',{class:'grid'});
        d.rejected.forEach(r=>{const run=OX.dlv[r.dlv].run;
          l.append($('div',{class:'held'},[$('div',{class:'hh'},[chip('partial','Held'),$('b',{text:cap(r.ref)}),
            $('span',{class:'base',text:r.dlv+' · received '+fDate(run.at)+' · '+plural(r.fails.length,'rule')+' failed'}),
            link('Open the original here',()=>originalDrawer(OX.dlv[r.dlv],{pos:r.pos})),link('Open the arrival',()=>runDrawer(run.id))]),
            failTable(r.fails),$('pre',{class:'cfg',style:'margin-top:8px',text:r.text}),
            $('div',{class:'acts mg',style:'margin:9px 0 0'},[act('Correct and re-check',()=>heldFix(d,r)),act('Change the contract',()=>contractDrawer(d)),
              act('Discard',()=>actionDrawer({title:'Discard a held row',sub:d.id+' · '+r.ref,does:['The row is never loaded. It stays on record as discarded, with who decided and when, and it stays in the original.',
                'Nothing downstream changes: a held row is already counted nowhere.'],verb:'Discard'}),'dng')])]));});
        out.append(card('Held rows','Rows that arrived and failed a rule in the contract. Each one lists the rules it failed and what was found. They are kept as delivered and counted in no model until someone decides.',l));}
    }else if(tab==='deliveries'){
      const tw=$('div',{class:'tw'}),tb=$('table');let n=60;
      tb.innerHTML='<thead><tr><th>Delivery</th><th>Received</th><th class="tx">Way in</th><th>Rows</th><th>Usual</th><th>Held</th><th>Covers</th><th class="tx">Outcome</th><th class="tx"></th></tr></thead>';
      const bd=$('tbody'),all=[...d.dl].reverse(),more=$('button',{class:'btn',type:'button',text:'Show 60 more',onclick:()=>{n+=60;draw();}});
      const draw=()=>{bd.replaceChildren();all.slice(0,n).forEach(p=>{const tr=$('tr');
        tr.innerHTML=`<td style="font-family:var(--mono)">${p.id}</td><td>${fAt(p.run.at)}</td><td class="tx">${O.how[p.run.how]}</td><td>${fm(p.rows)}</td><td>${p.usual!=null?'~'+fm(p.usual):'—'}</td><td>${p.rej||'·'}</td><td>${span(p.lo,p.hi)}</td>`;
        tr.append($('td',{class:'tx'},[chip(p.state)]),$('td',{class:'tx'},[link('Original',e=>{e.stopPropagation();originalDrawer(p);}),p.rows?' · ':null,p.rows?link('Its rows',e=>{e.stopPropagation();openObj(d,{dlv:p.id,tab:'rows'});}):null]));
        tr.addEventListener('click',()=>runDrawer(p.run.id));bd.append(tr);});more.style.display=all.length>n?'':'none';};
      draw();tb.append(bd);tw.append(tb);
      out.append(card('Deliveries into this dataset',plural(d.dl.length,'delivery')+'. Each keeps its original: the file or the response as it arrived. Click a line for the arrival it was part of.',[tw,more]));
    }else if(tab==='used'){
      const direct=(OX.readers[d.id]||[]).map(m=>OX.model[m]);
      if(!direct.length&&!d.metrics.length)out.append(card('Used by','',note('No model or measure reads this dataset yet. Its rows are kept and can be browsed, and nothing is calculated from them.')));
      if(d.metrics.length)out.append(card('Measured directly','Measures whose definition reads this dataset, without a model in between.',listTable({id:'usedm-'+d.id,items:d.metrics,ph:'Search these measures',onRow:openObj,
        cols:[{n:'Measure',get:m=>m.name,cell:m=>nameCell(m)},{n:'State',get:m=>m.rank,cell:stChip},{n:'Calculation',get:m=>m.expr||'SQL',cell:m=>code(m.expr||'SQL')},{n:'Time field',get:m=>m.time}]})));
      if(direct.length)out.append(card('Read directly by','Models whose definition names this dataset, with the step that reads it.',listTable({id:'used-'+d.id,items:direct,ph:'Search these models',onRow:openObj,
          cols:[{n:'Model',get:m=>m.name,cell:m=>nameCell(m)},{n:'Step',get:m=>{const s=m.steps.find(x=>x.text.includes(d.id));return s?s.op+' '+s.text:'';},wrap:1},
            {n:'Rows',get:m=>m.total,num:1},{n:'Last built',get:m=>m.built,cell:m=>fAt(m.built),num:1},{n:'State',get:m=>m.rank,cell:stChip}]})));
      if(direct.length||d.metrics.length)out.append(card('Everything downstream','Followed through the definitions: models that read those models, and every measure that stands on any of them.',impactBlock(d.im)));
    }else{
      const decl=`dataset ${d.id} {\n    origin        delivered\n    source        ${s.name}\n    time_binding  ${d.bind}\n    time_field    ${d.tf}\n    time_grain    ${d.grain}\n    key           ${d.key}\n`+
        d.cols.map(c=>`    column        ${c.n.padEnd(Math.max(...d.cols.map(x=>x.n.length)))}  ${c.t}${c.req?'  required':''}${c.accept?'  in('+c.accept.join(', ')+')':''}`).join('\n')+'\n'+
        d.checks.map(c=>`    check         ${c.rule.padEnd(42)} on fail ${c.sev}`).join('\n')+'\n}';
      out.append(cfgCard(d,decl,[act('Edit contract',()=>contractDrawer(d))]));}
    return out;}};

PAGE.model={data:1,nav:()=>'models',
  head:m=>pageHead({crumb:['Models','models'],kind:'Model',title:m.name,o:m,sub:m.grain,acts:[act('Rebuild',()=>rebuild(m)),act('Edit definition',()=>editModel(m)),starAct(m)]}),
  build(m){const out=$('div',{class:'grid'}),tab=OS.tab[m.route]||'rows',pre=OS.preset[m.route];
    const head=$('div',{class:'c'});
    head.append($('p',{class:'lead',text:m.desc}));
    const flow=$('div',{class:'flow'});
    const cin=$('div',{class:'fcol'},[$('div',{class:'lbl',text:'Reads'})]);
    m.inputs.forEach(i=>cin.append(objTag(byId(i))));
    const cm=$('div',{class:'fcol mid'},[$('div',{class:'lbl',text:'Builds'}),$('div',{class:'fbox'},[$('b',{text:m.name}),$('span',{text:fm(m.total)+' rows'}),$('span',{text:'built '+fAt(m.built)})])]);
    const co=$('div',{class:'fcol'},[$('div',{class:'lbl',text:'Measured on it'})]);
    m.metrics.forEach(x=>co.append(mTag(x)));if(!m.metrics.length)co.append($('span',{class:'base',text:'No measure reads it directly'}));
    flow.append(cin,$('div',{class:'arr','aria-hidden':'true',text:'→'}),cm,$('div',{class:'arr','aria-hidden':'true',text:'→'}),co);
    head.append(flow);out.append(head);
    out.append(tabs([['rows','Rows',m.total],['build','Build',m.steps.length],['lineage','Lineage'],['config','Configuration']],tab,k=>setTab(m,k)));
    if(tab==='rows'){
      const rows=m.rows.map((r,ri)=>({v:r.v,ri})),body=[];
      if(pre)body.push($('div',{class:'tools'},[$('button',{class:'fchip',type:'button',onclick:()=>openObj(m,{preset:null,tab:'rows'})},
        [$('span',{text:'From the build: '}),$('b',{text:pre.label}),$('span',{text:' ×'})])]));
      body.push(dataTable({cols:m.cols.map(n=>({n})),rows,onRow:r=>modelRowDrawer(m,r.ri),foot:fm(m.total)+' in the model',init:pre?{[pre.i]:pre.f}:null}),
        $('p',{class:'base',style:'margin:8px 0 0',text:'This prototype loads '+fm(m.rows.length)+' rows: the most recent, plus a few for each counter on the Build tab. Counts on the Build tab are for the whole model.'}));
      out.append(card('Rows','One clean row each. Click a row for the raw rows it was built from and the deliveries that carried them.',body));
    }else if(tab==='build'){
      const st=$('div',{class:'steps'});
      m.steps.forEach((s,i)=>{const cn=$('div',{class:'cn'});
        s.counts.forEach(c=>{const inner=[$('span',{text:c.k}),$('b',{text:fm(c.n)})];
          if(Array.isArray(c.f)&&c.n)cn.append($('button',{class:'cnt2',type:'button',title:'See these rows',onclick:()=>openObj(m,{tab:'rows',preset:{i:c.f[0],f:c.f[1],label:s.op+' · '+c.k}})},inner));
          else if(c.f&&c.f.keys&&c.n)cn.append($('button',{class:'cnt2',type:'button',title:'See them',onclick:()=>drawer($('h3',{text:c.k}),$('div',{class:'sub',text:m.name+' · '+s.op+' · '+c.f.of}),
            sec(plural(c.f.keys.length,'value'),$('pre',{class:'cfg',text:c.f.keys.join('\n')})))},inner));
          else cn.append($('span',{class:'cnt2'},inner));});
        st.append($('div',{class:'stp'},[$('span',{class:'no',text:String(i+1)}),$('span',{class:'op',text:s.op}),$('span',{class:'tx',text:s.text}),cn]));});
      out.append(card('Last build · '+fAt(m.built),'One line per step in the definition, with what the step counted. Every model reports the same way. A counter with an arrow opens the rows behind it.',[st,
        $('div',{class:'acts mg',style:'margin:10px 0 0'},[act('Rebuild',()=>rebuild(m))])]));
      out.append(card('Declared checks','Written in the definition, evaluated on every build. A check set to stop keeps the previous build in place when it fails; one set to warn lets the build through and reports here.',
        [checksTable(m),$('div',{class:'acts mg',style:'margin:10px 0 0'},[act('Add a check',()=>addCheck(m))])]));
    }else if(tab==='lineage'){
      const ins=m.inputs.map(byId);
      out.append(card('Upstream','What this model reads.',listTable({id:'up-'+m.id,items:ins,ph:'Search inputs',onRow:openObj,
        cols:[{n:'Input',get:oname,cell:o=>nameCell(o,o.kind==='dataset')},{n:'Kind',get:o=>KIND[o.kind]},{n:'Rows',get:o=>o.total,num:1},
          {n:'Last changed',get:o=>o.kind==='model'?o.built:o.last?o.last.run.at:'',cell:o=>o.kind==='model'?'built '+fAt(o.built):o.last?'delivery '+fAt(o.last.run.at):'—',num:1},
          {n:'State',get:o=>o.rank,cell:stChip}]})));
      if(m.tables.length)out.append(card('Lookup tables','Tables this model looks values up in.',$('div',{class:'chips'},m.tables.map(objTag))));
      out.append(card('Downstream','Models that read this one, and every measure that stands on it or on them.',impactBlock(m.im)));
    }else out.append(cfgCard(m,m.config,[act('Edit definition',()=>editModel(m)),act('Add a check',()=>addCheck(m))]));
    return out;}};

PAGE.table={data:1,nav:()=>'tables',
  head:t=>pageHead({crumb:['Lookup tables','tables'],kind:'Lookup table',title:t.id,mono:1,acts:[act('Add a row',()=>editTable(t))]}),
  build(t){const out=$('div',{class:'grid'});
    out.append($('div',{class:'c'},[facts([['Rows',fm(t.rows.length)],['From',t.cols[0]],['To',t.cols[1]],['When a value is absent',t.miss],['Used by',t.used.map(m=>OX.model[m].name).join(', ')]])]));
    out.firstChild.querySelector('.facts').style.cssText='border:0;padding:0';
    out.append(card('Rows','',dataTable({cols:t.cols.map(n=>({n,t:'text'})),rows:t.rows.map(v=>({v}))})));
    out.append(card('Used by','Models that look values up here, and what stands on them.',impactBlock(t.im)));
    out.append(cfgCard(t,null,[act('Add a row',()=>editTable(t))]));
    return out;}};
