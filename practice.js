/* chord practice view, daily session, and chords inside songs. Uses globals from index.html + chords.js (CH) */
(function(){
const el=(tag,attrs,html)=>{const e=document.createElement(tag);if(attrs)for(const k in attrs){if(k==='class')e.className=attrs[k];else e.setAttribute(k,attrs[k]);}if(html!==undefined)e.innerHTML=html;return e;};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// ---------------- styles ----------------
document.head.append(el('style',null,`
#chv{gap:0}
#chv .ctop{display:flex;align-items:center;gap:8px;padding:6px 10px;background:var(--panel);border-bottom:1px solid var(--line)}
#chv .ctop b{flex:1;font-size:16px}
#chmodes{display:flex;gap:6px;flex-wrap:wrap;padding:8px 10px;flex:none}
#chmodes button{flex:none;min-height:40px;font-size:14px;padding:4px 12px;white-space:nowrap}
#chmrow{display:none;gap:8px;padding:8px 10px}#chmrow select{flex:1;min-height:44px;font-size:16px;background:#232733;color:var(--text);border:1px solid var(--line);border-radius:10px}#chmrow button{min-height:44px;min-width:48px}
#chobg{display:none}
@media(max-width:520px){#chmodes{display:none!important}#chmrow{display:flex}#chv #chopts{display:none}
 #chv.opts #chobg{display:block;position:absolute;inset:0;background:rgba(0,0,0,.45);z-index:9}
 #chv.opts #chopts{display:flex;flex-direction:column;align-items:stretch;position:absolute;left:0;right:0;bottom:0;z-index:10;background:var(--panel);border-top:1px solid var(--line);border-radius:16px 16px 0 0;padding:14px 14px calc(16px + env(safe-area-inset-bottom))}
 #chv.opts #chopts select,#chv.opts #chopts button{min-height:46px;font-size:15px}}
body.sess #chmrow select{display:none}
#chv #chmodes,#chv #chmrow,#chv #chopts,#chv #chnotb,#chv #chcv,#chv #chconn{display:none!important}
body.sess #chmodes,body.sess #chback{display:none}
#chcard.okf{box-shadow:inset 0 0 0 3px #4ade8088}#chcard.badf{box-shadow:inset 0 0 0 3px #fb923c88}
#chbeat{display:flex;gap:6px;justify-content:center;min-height:12px}#chbeat i{width:10px;height:10px;border-radius:50%;background:#2a2f3a}#chbeat i.on{background:var(--acc)}
#chhint{font-size:12px;color:var(--mute)}
#hplan{color:var(--mute);font-size:13px;margin:-8px 0 14px}
#chmodes button.sel{background:#2c3140;box-shadow:inset 0 -3px 0 var(--acc)}
#chopts{display:flex;gap:6px;flex-wrap:wrap;padding:0 10px 8px;align-items:center}#chopts .ohead,#chopts .oclose{display:none}#chv.opts #chopts .oclose{display:block;margin-top:6px}#chv.opts #chopts .ohead{display:block;margin-bottom:4px}
#chopts select,#chopts button{min-height:36px;font-size:14px;padding:3px 10px}
#chopts select{background:#232733;color:var(--text);border:1px solid var(--line);border-radius:10px}
#chopts button.on{border-color:#23573a;color:var(--acc);background:#173524}
#chcard{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:8px;text-align:center;position:relative}
#chname{font-size:64px;font-weight:800;line-height:1.05;direction:ltr}
#chname small{font-size:22px;color:var(--mute);font-weight:600;margin-inline-start:8px}
#chsub{color:var(--mute);font-size:15px;min-height:22px}
#chfb{font-size:18px;font-weight:700;min-height:26px}
#chfb.ok{color:var(--acc)}#chfb.bad{color:#fb923c}
#chstat{color:var(--mute);font-size:14px;direction:rtl}
#chbtns{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
#chbtns button{min-height:48px;min-width:96px;font-size:16px}
#chv #chcv{position:relative;inset:auto;width:100%;height:clamp(120px,26vh,190px);display:block;flex:none;touch-action:none}
#chconn{display:flex;gap:6px;align-items:center;padding:6px 10px;color:var(--mute);font-size:13px;flex-wrap:wrap;border-top:1px solid var(--line)}
#chconn button{min-height:34px;font-size:13px;padding:2px 10px}
#hpractice{display:flex;gap:8px;margin:-4px 0 16px;flex-wrap:wrap}
#hpractice button{min-height:48px;font-size:15px;flex:1;min-width:150px}
#sessbar{position:fixed;top:0;left:0;right:0;z-index:50;display:flex;align-items:center;gap:8px;padding:6px 10px;padding-top:calc(6px + env(safe-area-inset-top));background:#173524;border-bottom:1px solid #23573a;color:var(--text);font-size:14px}
#sessbar b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#sessbar button{min-height:40px;font-size:14px;padding:2px 12px}
#sessbar.due #sessnext{background:var(--acc);color:#06210f;animation:pulse 1.2s infinite}@keyframes pulse{50%{opacity:.6}}
#sessbar.due{background:#2b2412;border-color:#5c4613}
body.sess .view{top:calc(53px + env(safe-area-inset-top))}
#chpop{direction:rtl;position:absolute;z-index:30;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:8px;box-shadow:0 8px 30px #000a;min-width:230px}
#chpop .r{display:flex;gap:6px;flex-wrap:wrap}
#chpop select{background:#232733;color:var(--text);border:1px solid var(--line);border-radius:8px;min-height:36px;font-size:14px}
#chpop button{min-height:36px;font-size:14px;padding:3px 10px}
#sesssum{position:absolute;inset:0;background:#0f1115ee;display:flex;align-items:center;justify-content:center;z-index:20}
#sesssum .b{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:18px;max-width:420px;width:92%;text-align:start}
#sesssum h3{margin:0 0 10px}
#sesssum table{width:100%;border-collapse:collapse;font-size:15px}#sesssum td{padding:4px 2px;border-bottom:1px solid var(--line)}#sesssum td:last-child{text-align:end;font-weight:700}
@media(max-width:520px){#chname{font-size:52px}}
`));
// ---------------- state ----------------
const S={fstats:store.get('chfind',{}),fpool:store.get('chfpool',['C']),rh:{pat:store.get('chrhpat','q'),bpm:store.get('chrhbpm',70),best:store.get('chrhbest',null)},progok:store.get('chprogok',{}),mode:'flash',pool:store.get('chpool','basic'),custom:store.get('chcustom',null),stats:store.get('chstats',{}),ear:store.get('chear',{n:0,ok:0}),best:store.get('chbest',{}),
  not:store.get('chnot','i'),blind:false,vl:store.get('chvl',true),prog:store.get('chprog','pop'),key:store.get('chkey',0),tempo:store.get('chtempo',60),metro:store.get('chmetro',true),
  lh:store.get('chlhp','block'),pair:store.get('chpair','C|Am'),
  target:null,steps:null,idx:0,shown:0,missed:false,fresh:false,held:new Set(),taps:new Map(),maxHeld:0,last:null,fb:'',fbc:'',fbAt:0,
  ch:null,prev:null,beat:0,loopClean:true,laps:0,sess:{ok:0,bad:0,rt:[]},invChord:null};
window.__ch=S;
const saveStats=()=>{store.set('chfind',S.fstats);store.set('chfpool',S.fpool);store.set('chprogok',S.progok);store.set('chstats',S.stats);store.set('chear',S.ear);store.set('chbest',S.best);};
const nm=(c,inv)=>CH.chordName(Object.assign({},c,{inv:inv===undefined?c.inv:inv}),{style:S.not==='slash'?'slash':'i'});
const nm2=(c,inv)=>CH.chordName(Object.assign({},c,{inv:inv===undefined?c.inv:inv}),{style:S.not==='slash'?'i':'slash'});
const pcs=c=>CH.QUAL[c.q].map(x=>(c.root+x)%12);
const noteNm=m=>NAMES[((m%12)+12)%12];
// ---------------- view ----------------
const cview=el('div',{id:'chv',class:'view',hidden:''});
cview.innerHTML=`<div class="ctop"><button id="chback">‹ שירים</button><b>אוזן: שמח או עצוב?</b><button id="chnotb" title="איך לכתוב היפוכים"></button></div>
<div id="chmodes"></div><div id="chmrow"><select id="chmodesel" aria-label="מצב תרגול"></select><button id="chgear" aria-label="אפשרויות">⚙</button></div><div id="chobg"></div><div id="chopts"></div>
<div id="chcard"><div id="chhint"></div><div id="chname"></div><div id="chsub"></div><div id="chbeat"></div><div id="chfb"></div><div id="chbtns"></div><div id="chstat"></div></div>
<canvas id="chcv"></canvas>
<div id="chconn"><span id="chconntxt"></span><button id="chmidi">🎹 חבר פסנתר</button></div>`;
document.body.append(cview);
const MODES=[['find','מצא את התו'],['rhythm','קצב'],['flash','שם ← נגן'],['changes','החלפות בדקה'],['prog','רצפים'],['lh','יד שמאל'],['inv','היפוכים'],['ear','אוזן'],['scale','סולם']];
const mbox=$('chmodes'),msel=$('chmodesel');for(const [id,t] of MODES){const b=el('button',{'data-m':id},t);b.onclick=()=>setMode(id);mbox.append(b);msel.append(el('option',{value:id},'מצב: '+t));}
msel.onchange=()=>setMode(msel.value);
$('chgear').onclick=()=>{cview.classList.add('opts');if(!$('chodone')){}};$('chobg').onclick=()=>cview.classList.remove('opts');
$('chback').onclick=()=>{stopMetro();show('home');};
$('chmidi').onclick=async()=>{ensureAc();await connectMidi();renderConn();};
$('chnotb').onclick=()=>{S.not=S.not==='i'?'slash':'i';store.set('chnot',S.not);renderAll();};
function renderConn(){const t=input==='midi'?'🎹 מחובר: '+(inputName||'פסנתר'):!navigator.requestMIDIAccess?'🎹 לא מחובר · באייפון: פתח באפליקציה MIDIWeb Browser · בינתיים: לחיצה על המקלדת במסך':'🎹 לא מחובר · בינתיים: לחיצה על המקלדת במסך';$('chconntxt').textContent=t;$('chmidi').hidden=input==='midi';}
// ---------------- pools ----------------
let chCache={id:null,key:'',v:[]},effCache={key:'',v:[]};
function songChs(){ // detected chords of the open song, with manual fixes
  if(!song)return [];const del=song.del||new Set();let lastDel='';for(const x of del)lastDel=x;
  if(!song.__sid)song.__sid=Math.random();const k=song.__sid+'|'+del.size+'|'+lastDel+'|'+song.notes.length;
  if(chCache.key!==k){chCache={key:k,v:CH.songChords(song.notes.filter(n=>!del.has(noteKey(n))&&!n.gen),song.duration)};}
  const ed=(song.pr&&song.pr.chEdit)||{},ek=k+'|'+JSON.stringify(ed);if(effCache.key===ek)return effCache.v;
  // a fix applies to the detected chord whose middle falls inside the fixed range (or the nearest start within 0.15 s)
  const eds=Object.entries(ed).map(([kk,v])=>Object.assign({t0:+kk,t1:+kk+0.3},v==='?'?{unk:true}:v));
  const v=chCache.v.map(c=>{const mid=(c.t0+c.t1)/2;let e=eds.find(x=>mid>=x.t0&&mid<x.t1);if(!e)e=eds.find(x=>Math.abs(x.t0-c.t0)<0.15);if(!e)return c;
    if(e.unk)return Object.assign({},c,{conf:0,unk:true,manual:false});return Object.assign({},c,{root:e.root,q:e.q,inv:e.inv},{conf:1,manual:true});});
  effCache={key:ek,v};return v;
}
window.__songChs=songChs;
window.__chPool=()=>poolList();window.__chStart=()=>start();window.__chS=S;
function poolList(){
  if(S.pool==='song'){const p=CH.songPool(songChs());if(p.length)return p;}
  if(S.pool==='more')return CH.POOLS.more;
  if(S.pool==='weak'){const all=Object.keys(S.stats).filter(k=>CH.parseChord(k));const w=all.sort((a,b)=>(S.stats[a].box-S.stats[b].box)||((S.stats[b].bad/(S.stats[b].n+1))-(S.stats[a].bad/(S.stats[a].n+1)))).slice(0,3);return w.length>=2?w:CH.POOLS.basic;}
  const base=S.custom||CH.POOLS.basic;const g=CH.growPool(base,S.stats);if(g.length!==base.length){S.custom=g;store.set('chcustom',g);toast('כל האקורדים ידועים 👏 נוסף אקורד חדש: '+g[g.length-1]);}
  return g;
}
// ---------------- options per mode ----------------
function mkSel(id,opts,val,on){const s=el('select',{id});for(const [v,t] of opts){const o=el('option',{value:v},esc(t));if(String(v)===String(val))o.selected=true;s.append(o);}s.onchange=()=>on(s.value);return s;}
const KEYNM=k=>CH.chordName({root:k,q:'maj'},{flat:k===10});
function renderOpts(){const o=$('chopts');o.textContent='';const ob=el('b',{class:'ohead'},'אפשרויות');o.append(ob);setTimeout(()=>{if(o.querySelector('.oclose'))return;const cb=el('button',{class:'oclose primary'},'סגור');cb.onclick=()=>cview.classList.remove('opts');o.append(cb);},0);
  const songOk=!!(song&&CH.songPool(songChs()).length);
  if(['flash','changes','inv'].includes(S.mode))o.append(mkSel('chpoolsel',[['basic','בסיסיים: C G Am F (+1 כשיודעים)'],['more','מורחב: 9 אקורדים'],['weak','החלשים שלי']].concat(songOk?[['song','מהשיר: '+(song.name||'')]]:[]),S.pool==='song'&&!songOk?'basic':S.pool,v=>{S.pool=v;store.set('chpool',v);start();}));
  if(S.mode==='changes'){const pl=poolList(),pairs=[];for(let i=0;i<pl.length;i++)for(let j=i+1;j<pl.length;j++)pairs.push(pl[i]+'|'+pl[j]);if(!pairs.includes(S.pair))pairs.unshift(S.pair);
    o.append(mkSel('chpairsel',pairs.map(p=>[p,p.replace('|',' ↔ ')]),S.pair,v=>{S.pair=v;store.set('chpair',v);start();}));}
  if(S.mode==='rhythm'){o.append(mkSel('chrhpat',[['q','רבעים ♩ (פעם בכל קליק)'],['h','חצאים 𝅗𝅥 (כל קליק שני)'],['e','שמיניות ♫ (פעמיים בכל קליק)']],S.rh.pat,v=>{S.rh.pat=v;store.set('chrhpat',v);start();}));
    o.append(mkSel('chrhbpm',[60,70,80,90,100,110,120].map(b=>[b,'קצב '+b]),S.rh.bpm,v=>{S.rh.bpm=+v;store.set('chrhbpm',+v);start();}));}
  if(['prog','lh','scale'].includes(S.mode))o.append(mkSel('chkeysel',CH.KEYS.map(k=>[k,'סולם '+KEYNM(k)]),S.key,v=>{S.key=+v;store.set('chkey',+v);start();}));
  if(['prog','lh'].includes(S.mode))o.append(mkSel('chprogsel',CH.PROGS.map(p=>[p.id,CH.progChords(p.id,S.key).map(c=>nm(c,0)).join('‑')+' · '+p.name]),S.prog,v=>{S.prog=v;store.set('chprog',v);start();}));
  if(S.mode==='lh')o.append(mkSel('chlhsel',[['bass','1. רק הבס'],['block','2. אקורד מלא'],['arp','3. ארפג׳ו (תו אחרי תו)']],S.lh,v=>{S.lh=v;store.set('chlhp',v);start();}));
  if(S.mode==='prog'){const vb=el('button',{id:'chvl',class:S.vl?'on':''},'יד קרובה '+(S.vl?'✓':''));vb.title='הכלי בוחר את הסדר הכי קרוב, כך שהיד כמעט לא זזה';vb.onclick=()=>{S.vl=!S.vl;store.set('chvl',S.vl);start();};o.append(vb);
    const mb=el('button',{id:'chmet',class:S.metro?'on':''},'מטרונום '+(S.metro?S.tempo+' ✓':'כבוי'));mb.onclick=()=>{S.metro=!S.metro;store.set('chmetro',S.metro);start();};o.append(mb);}
  if(['flash','prog','inv','changes'].includes(S.mode)){const bb=el('button',{id:'chblind',class:S.blind?'on':''},'בלי לראות '+(S.blind?'✓':''));bb.title='המקלדת במסך מוסתרת: היד צריכה לדעת לבד';bb.onclick=()=>{S.blind=!S.blind;renderOpts();renderAll();};o.append(bb);}
  $('chnotb').textContent='כתיב היפוך: '+(S.not==='i'?'Ci':'C/E');
}
// ---------------- drill engine ----------------
function setMode(m){stopMetro();S.mode=m;for(const b of mbox.children)b.classList.toggle('sel',b.dataset.m===m);msel.value=m;cview.classList.remove('opts');renderOpts();start();}
// hand for chord practice (window.__chHand): R = right hand (default) · L = same chord an octave lower, left-hand fingers · both = right chord + left bass root
function chordStep(c,inv,lo,exact){const H=window.__chHand||'R';let L=lo===undefined?60:lo;if(H==='L'&&L>=55)L=Math.max(36,L-17);
  let v=CH.voicing(c,inv||0,L),fing=CH.fingers(inv||0,L<55);
  if(H==='both'&&L>=55){const b=CH.voicing({root:c.root,q:c.q},0,43)[0];v=[b].concat(v);fing=[5].concat(fing);exact=false;}
  return {type:'chord',c:Object.assign({},c,{inv:inv||0}),v,needInv:!!exact,fing};}
function noteStep(m,f,label){return {type:'note',midi:m,fing:[f],label};}
function start(){
  stopMetro();clearTimeout(settleT);S.laps=0;S.steps=null;S.idx=0;S.missed=false;S.ch=null;S.prev=null;S.loopClean=true;S.fb='';S.taps.clear();
  const ks=S.key;
  if(S.mode==='flash'){nextFlash();}
  else if(S.mode==='find'){nextFind();}
  else if(S.mode==='rhythm'){startRhythm();}
  else if(S.mode==='changes'){const [a,b]=S.pair.split('|').map(CH.parseChord);S.ch={a,b,count:0,end:0,running:false,turn:0};S.steps=[chordStep(a),chordStep(b)];S.idx=0;show1();}
  else if(S.mode==='prog'){const cs=CH.progChords(S.prog,ks);let prev=null;S.steps=cs.map(c=>{if(S.vl){const nn=CH.nearest(prev,c,55,79);prev=nn.notes;const st=chordStep(c,nn.inv,nn.notes[0],true);st.keep=[];return st;}return chordStep(c,0,60);});
    if(S.vl){for(let i=0;i<S.steps.length;i++){const p=S.steps[(i+S.steps.length-1)%S.steps.length];S.steps[i].keep=CH.common(p.v,S.steps[i].v);}}
    show1();if(S.metro)startMetro();}
  else if(S.mode==='lh'){const cs=CH.progChords(S.prog,ks),st=[];for(const c of cs){const v=CH.voicing(c,0,48);
      if(S.lh==='bass')st.push(noteStep(v[0],5,nm(c,0)));else if(S.lh==='block'){const s=chordStep(c,0,48);s.fing=[5,3,1];st.push(s);}else [[0,5],[1,3],[2,1],[1,3]].forEach(([i,f])=>st.push(noteStep(v[i],f,nm(c,0))));}
    S.steps=st;show1();}
  else if(S.mode==='inv'){const pl=poolList();S.invChord=CH.parseChord(S.invChord&&pl.includes(CH.chordName(S.invChord))?CH.chordName(S.invChord):pl[0]);const c=S.invChord;
    S.steps=[0,1,2,1,0].map(i=>chordStep(c,i,55,true));show1();}
  else if(S.mode==='scale'){const sc=CH.scale(ks,ks>=7?55:60),up=CH.scaleFingers(ks),fs=up.concat(up.slice(0,-1).reverse());S.steps=sc.map((m,i)=>noteStep(m,fs[i]));show1();}
  else if(S.mode==='ear'){nextEar();}
  renderAll();
}
function nextFlash(){const pl=poolList();const n=CH.pickNext(pl,S.stats,S.last,Date.now());S.last=n;S.target=chordStep(CH.parseChord(n));S.target.name=n;S.shown=performance.now();S.missed=false;S.fresh=false;S.maxHeld=0;}
function show1(){S.target=S.steps[S.idx];S.target.done=false;S.shown=performance.now();S.missed=false;S.fresh=false;S.maxHeld=0;}
// ---- find the note: one white key at a time, any octave; grows from C ----
const FINDORDER=['C','G','E','D','F','A','B'];
function nextFind(){let pool=S.fpool;if(pool.every(n=>CH.known(S.fstats[n]))){const nx=FINDORDER.find(n=>!pool.includes(n));if(nx){pool=S.fpool=pool.concat([nx]);saveStats();toast('תו חדש: '+nx);}}
  const n=pool.length===1?pool[0]:CH.pickNext(pool,S.fstats,S.last,Date.now());S.last=n;const pc=CH.PC.indexOf(n);
  S.target={type:'note',midi:60+pc,fing:[''],find:n,any:true};S.shown=performance.now();S.missed=false;S.maxHeld=0;}
// ---- rhythm: play any key with the click; we measure early/late ----
let RH=null;
function startRhythm(){if(!ensureAc())return;try{ac.resume();}catch(e){}const spb=60/S.rh.bpm,f={q:1,h:2,e:0.5}[S.rh.pat];
  RH={t0:performance.now()+spb*4000,spb,step:spb*f*1000,errs:[],last:-9,n:16,done:false};S.target={type:'rhythm'};S.missed=false;}
function rhythmHit(){if(!RH||RH.done)return;const now=performance.now();if(now<RH.t0-RH.step/2){fb('עוד לא · חכה לספירה','bad');return;}
  const k=Math.round((now-RH.t0)/RH.step);if(k===RH.last){return;}RH.last=k;const err=now-(RH.t0+k*RH.step);RH.errs.push(err);
  const a=Math.abs(err);fb(a<50?'✓ בזמן':a<110?(err<0?'קצת מוקדם':'קצת מאוחר'):(err<0?'מוקדם':'מאוחר'),a<110?'ok':'bad');cnt(a<110);
  if(RH.errs.length>=RH.n){RH.done=true;const av=RH.errs.reduce((x,y)=>x+y,0)/RH.errs.length,abs=RH.errs.reduce((x,y)=>x+Math.abs(y),0)/RH.errs.length;
    const sd=Math.sqrt(RH.errs.reduce((x,y)=>x+(y-av)*(y-av),0)/RH.errs.length);RH.result={av,abs,sd};
    if(S.rh.best===null||abs<S.rh.best){S.rh.best=Math.round(abs);store.set('chrhbest',S.rh.best);}
    fb('סיום: בממוצע '+Math.round(Math.abs(av))+'ms '+(av<0?'מוקדם':'מאוחר')+(sd<45?' · יציב ✓':' · לא יציב עדיין'),'ok');S.fbAt=performance.now()+1e7;window.__rhDone=RH.result;}}
function rhythmTick(now){if(!RH||cview.hidden||S.mode!=='rhythm')return;const b=Math.floor((now-RH.t0)/(RH.spb*1000));if(b===RH.lb)return;RH.lb=b;if(!RH.done||b<0)click(((b%4)+4)%4===0);S.beat=b;}
window.__rh=()=>RH;
function curHint(){if(S.blind||S.mode==='ear')return 0;const t=S.target;if(!t)return 0;
  if(S.mode==='flash'||S.mode==='changes'){return CH.hintLevel(S.stats[t.name||CH.chordName(t.c)],S.missed);}
  if(S.mode==='find')return CH.hintLevel(S.fstats[t.find],S.missed);
  return S.missed?2:(S.laps>=1&&S.mode==='prog'?1:2);}
function statKey(t){return S.mode==='inv'?CH.chordName(t.c,{style:'i'}):CH.chordName({root:t.c.root,q:t.c.q});}
function cnt(ok){if(ok)S.sess.ok++;else S.sess.bad++;if(SS){if(ok)SS.ok=(SS.ok||0)+1;else SS.bad=(SS.bad||0)+1;store.set('sessrun',SS);}}
function success(){
  const rt=(performance.now()-S.shown)/1000,t=S.target;t.done=true;
  if(S.mode==='find'){S.fstats[t.find]=CH.grade(S.fstats[t.find],!S.missed,rt,Date.now());saveStats();}
  if(t.type==='chord'&&['flash','changes','prog','inv'].includes(S.mode)){const k=statKey(t);S.stats[k]=CH.grade(S.stats[k],!S.missed,rt,Date.now());saveStats();}
  if(!S.missed){cnt(true);S.sess.rt.push(rt);}
  window.__chlog=(window.__chlog||[]);window.__chlog.push({mode:S.mode,ok:!S.missed,rt,name:t.type==='chord'?CH.chordName(t.c):noteNm(t.midi)});
  fb(S.missed?'✓ (אחרי טעות)':'✓ '+rt.toFixed(1)+' שנ׳','ok');
  S.taps.clear();
  if(S.mode==='flash'){setTimeout(()=>{if(S.mode==='flash'&&S.target===t){nextFlash();renderAll();}},260);return;}
  if(S.mode==='find'){setTimeout(()=>{if(S.mode==='find'&&S.target===t){nextFind();renderAll();}},260);return;}
  if(S.mode==='changes'){const c=S.ch;if(!c.running){c.running=true;c.end=performance.now()+60000;c.count=0;}else c.count++;S.idx=1-S.idx;show1();renderAll();return;}
  if(S.mode==='prog'&&S.metro){renderAll();return;} // the beat moves on
  if(S.missed)S.loopClean=false;
  S.idx++;if(S.idx>=S.steps.length){S.idx=0;loopDone();}
  show1();renderAll();
}
function loopDone(){
  if(S.mode==='prog'||S.mode==='lh'||S.mode==='scale'||S.mode==='inv'){
    if(S.loopClean){S.laps++;fb('סבב נקי '+Math.min(S.laps,3)+'/3','ok');
      if(S.mode==='prog'&&S.laps>=3){S.progok[S.prog+'|'+S.key]=true;saveStats();}
      if(S.mode==='prog'&&S.metro&&S.laps>=3){S.tempo=Math.min(140,S.tempo+5);store.set('chtempo',S.tempo);S.laps=0;toast('הקצב עלה ל‑'+S.tempo);renderOpts();}
      if(S.mode==='inv'&&S.laps>=2){const pl=poolList(),i=pl.indexOf(CH.chordName(S.invChord));S.invChord=CH.parseChord(pl[(i+1)%pl.length]);S.laps=0;start();toast('עוברים ל‑'+CH.chordName(S.invChord));return;}}
    else S.laps=0;
    S.loopClean=true;}
}
function wrong(){const h=heldArr();S.played=h.length?h.slice().sort((a,b)=>a-b).map(noteNm).join('‑'):'';if(!S.missed){S.missed=true;cnt(false);S.loopClean=false;window.__chlog=(window.__chlog||[]);window.__chlog.push({mode:S.mode,ok:false});}fb('לא זה'+(S.played?' · ניגנת \u2066'+S.played+'\u2069':'')+' · נסה שוב','bad');renderAll();}
function fb(x,c){S.fb=x;S.fbc=c;S.fbAt=performance.now();}
function heldArr(){const now=performance.now();for(const [m,e] of S.taps)if(e<now)S.taps.delete(m);return [...new Set([...S.held,...S.taps.keys()])];}
let settleT=null;
function judge(isOn,m){
  if(!cview.hidden&&S.mode==='rhythm'){if(isOn)rhythmHit();return;}
  if(cview.hidden||!S.target||S.mode==='ear'||S.target.done)return;
  const t=S.target,h=heldArr();
  if(t.type==='note'){if(!isOn)return;if(((m-t.midi)%12+12)%12===0)success();else wrong();return;}
  if(isOn)S.fresh=true;S.maxHeld=Math.max(S.maxHeld,new Set(h.map(x=>x%12)).size);
  if(S.fresh&&CH.matches(h,t.c,t.needInv)){clearTimeout(settleT);success();return;}
  // a wrong chord counts only once the hand has settled (moving from the last chord is not a mistake)
  clearTimeout(settleT);const tgt=t;
  settleT=setTimeout(()=>{if(S.target!==tgt||tgt.done)return;const h2=heldArr();if(new Set(h2.map(x=>x%12)).size>=3&&!CH.matches(h2,tgt.c,tgt.needInv)){wrong();S.taps.clear();}},S.taps.size?60:350);
  if(!isOn&&h.length===0&&S.maxHeld>=3){clearTimeout(settleT);wrong();S.maxHeld=0;}
  drawKb();
}
// note input from the piano (MIDI) while this view is open
window.__chNote=(m,on)=>{if(on)S.held.add(m);else S.held.delete(m);if(on&&soundOn&&input!=='midi'){}judge(on,m);drawKb();};
// ---------------- metronome for progressions ----------------
let met=null;window.__met=()=>met;
function startMetro(){stopMetro();if(!ensureAc())return;try{ac.resume();}catch(e){}const spb=60/S.tempo;met={t0:performance.now()+1000*spb*4,spb,beat:-4,lastBeat:-5};S.target.done=false;}
function stopMetro(){met=null;}
function click(hi){if(!ac||!soundOn)return;try{const o=ac.createOscillator(),g=ac.createGain(),n=ac.currentTime;o.frequency.value=hi?1600:1000;g.gain.setValueAtTime(0.25,n);g.gain.exponentialRampToValueAtTime(0.0001,n+0.05);o.connect(g).connect(out());o.start(n);o.stop(n+0.06);}catch(e){}}
function metroTick(now){if(!met)return;const b=Math.floor((now-met.t0)/(met.spb*1000));if(b===met.lastBeat)return;met.lastBeat=b;click(((b%4)+4)%4===0);
  if(b>=0&&b%4===0&&b>0){ // a new chord starts: was the last one played in time?
    if(!S.target.done){const T=S.target;if(!S.missed)cnt(false);S.missed=true;S.loopClean=false;fb('פספוס · ממשיכים','bad');(window.__chlog=window.__chlog||[]).push({mode:'prog',ok:false});
      const k=statKey(T);S.stats[k]=CH.grade(S.stats[k],false,0,Date.now());saveStats();}
    S.idx++;const t0=S.tempo;if(S.idx>=S.steps.length){S.idx=0;loopDone();}
    if(met&&S.tempo!==t0){met.spb=60/S.tempo;met.t0=now-b*met.spb*1000;met.lastBeat=b;}
    show1();S.target.done=false;renderAll();}
  S.beat=b;}
// ---------------- ear training ----------------
function nextEar(){const q=Math.random()<0.5?'maj':'min',root=Math.floor(Math.random()*12);S.target={type:'ear',c:{root,q,inv:0}};S.missed=false;setTimeout(()=>{if(S.mode==='ear')playEar();},250);}
async function playEar(){if(!ensureAc())return;try{await ac.resume();}catch(e){}loadSamples();const v=CH.voicing(S.target.c,0,55);for(const m of v)try{voice(m,1.4,0.6);}catch(e){}window.__earPlayed=v;}
function earAnswer(q){const T=S.target;if(!T||T.done)return;const ok=q===T.c.q;if(!S.missed){S.ear.n++;if(ok)S.ear.ok++;S.ear.h=(S.ear.h||[]).concat([ok?1:0]).slice(-10);saveStats();}
  if(ok){T.done=true;fb('✓ '+(q==='maj'?'מז׳ור (שמח)':'מינור (עצוב)')+' · '+CH.chordName(T.c),'ok');if(!S.missed)cnt(true);setTimeout(()=>{if(S.mode==='ear'&&S.target===T){nextEar();renderAll();}},900);}else{if(!S.missed)cnt(false);S.missed=true;fb('לא · תקשיב שוב','bad');playEar();}
  (window.__chlog=window.__chlog||[]).push({mode:'ear',ok});renderAll();}
// ---------------- rendering ----------------
function renderAll(){if(cview.hidden)return;renderConn();const t=S.target,nameEl=$('chname'),sub=$('chsub'),btns=$('chbtns');btns.textContent='';
  if(S.mode==='rhythm'){const r=RH,now=performance.now();nameEl.textContent=!r?'':now<r.t0?String(Math.max(1,Math.ceil((r.t0-now)/(r.spb*1000)))):r.done?'✓':(r.errs.length+'/'+r.n);
    sub.textContent=!r?'':now<r.t0?'מקשיבים… ואז מנגנים כל תו עם הקליק':({q:'קליד אחד בכל קליק',h:'קליד אחד כל קליק שני',e:'שני קלידים בכל קליק'})[S.rh.pat];
    if(r&&r.done){const b=el('button',{id:'chrhagain',class:'primary'},'שוב');b.onclick=()=>{startRhythm();renderAll();};btns.append(b);}}
  else if(S.mode==='ear'){nameEl.textContent='🔊';sub.textContent='מה שמעת? מז׳ור נשמע שמח, מינור עצוב';
    for(const [q,l] of [['maj','מז׳ור (שמח)'],['min','מינור (עצוב)']]){const b=el('button',{'data-q':q},l);b.onclick=()=>earAnswer(q);btns.append(b);}
    const a=el('button',{id:'chagain'},'🔊 שוב');a.onclick=playEar;btns.append(a);}
  else if(t){if(t.type==='chord'){nameEl.innerHTML=esc(nm(t.c))+(t.c.inv?'<small>'+esc(nm2(t.c))+'</small>':'');
      const h=curHint();sub.textContent=(h>=1?'\u2066'+t.v.map(noteNm).join('‑')+'\u2069 · אצבעות \u2066'+t.fing.join('‑')+'\u2069 ('+(window.__chHand==='both'?'ימין אקורד + שמאל בס':t.v[0]<55?'יד שמאל':'יד ימין')+')':h===0&&!S.blind?'נגן מהזיכרון':'')+(t.keep&&t.keep.length?' · \u2066'+t.keep.map(noteNm).join(', ')+'\u2069 נשאר במקום':'');}
    else if(t.find){nameEl.textContent=t.find;sub.textContent='לחץ על '+t.find+' בפסנתר (באיזה גובה שתרצה)';}
    else{nameEl.textContent=noteNm(t.midi);sub.textContent=(t.label?t.label+' · ':'')+'אצבע '+t.fing[0]+' ('+(S.mode==='lh'?'יד שמאל':'יד ימין')+')';}}
  const hl=S.mode==='ear'||!t?'':S.blind?'בלי לראות':['רמז: בלי · מהזיכרון','רמז: חלקי','רמז: מלא'][curHint()];$('chhint').textContent=hl+(hl&&(S.mode==='flash'||S.mode==='changes')?' · הרמז נעלם ככל שאתה מצליח':'');
  const fresh=performance.now()-S.fbAt<500;$('chcard').classList.toggle('okf',fresh&&S.fbc==='ok');$('chcard').classList.toggle('badf',fresh&&S.fbc==='bad');
  const bt=$('chbeat');bt.innerHTML=S.mode==='prog'&&met?[0,1,2,3].map(i=>'<i class="'+((((S.beat%4)+4)%4)===i&&S.beat>=0?'on':'')+'"></i>').join(''):'';
  const f=$('chfb');f.textContent=performance.now()-S.fbAt<1600?S.fb:'';f.className=S.fbc;
  let st='';const pl=S.mode==='flash'||S.mode==='changes'?poolList():null;
  if(S.mode==='changes'&&S.ch){const c=S.ch,left=c.running?Math.max(0,Math.ceil((c.end-performance.now())/1000)):60;st=(c.running?'⏱ '+left+' שנ׳ · החלפות נקיות: '+c.count:'מתחילים כשתנגן '+nm(c.a)+' · דקה אחת · כמה החלפות נקיות תספיק')+(S.best[S.pair]?' · שיא: '+S.best[S.pair]:'');if(!c.running&&!(performance.now()-S.fbAt<1600))sub.textContent='▶ נגן '+nm(c.a)+' כדי להתחיל';}
  else if(S.mode==='ear')st='נכון '+S.ear.ok+' מ‑'+S.ear.n;
  else if(S.mode==='rhythm')st=(RH&&RH.errs.length?'סטייה ממוצעת '+Math.round(RH.errs.reduce((x,y)=>x+Math.abs(y),0)/RH.errs.length)+'ms':'')+(S.rh.best!==null?' · שיא: '+S.rh.best+'ms':'');
  else if(S.mode==='find')st='יודע '+S.fpool.filter(n=>CH.known(S.fstats[n])).length+' מ‑'+S.fpool.length+' תווים'+(S.fpool.length<7?' · תו חדש כשתדע את כולם':'');
  else{const n=S.sess.ok+S.sess.bad,avg=S.sess.rt.length?S.sess.rt.reduce((a,b)=>a+b,0)/S.sess.rt.length:0;st=(n?S.sess.ok+' נכונים מ‑'+n+(avg?' · '+avg.toFixed(1)+' שנ׳ בממוצע':''):'');
    if(pl)st+=(st?' · ':'')+'יודע '+pl.filter(x=>CH.known(S.stats[x])).length+' מ‑'+pl.length+' (יודע = נכון ומהר כמה פעמים)';
    if(S.steps&&S.mode!=='changes')st+=(st?' · ':'')+(S.steps[0].type==='note'?'תו ':'אקורד ')+(S.idx+1)+' מ‑'+S.steps.length+(S.laps?' · סבבים נקיים '+S.laps:'');}
  $('chstat').textContent=st;drawKb();}
const kc=$('chcv'),kx=kc.getContext('2d');let krects=[];
function kbRange(){const w=kc.clientWidth||360;let span=w<520?24:36;let lo=S.mode==='lh'?(w<520?43:36):(w<520?55:48);
  const ns=[];for(const st of (S.steps||[]).concat(S.target?[S.target]:[]))if(st.type==='chord')ns.push(...st.v);else if(st.type==='note')ns.push(st.midi);
  if(ns.length){const a=Math.min(...ns),b=Math.max(...ns);if(b-a+2>span)span=b-a+2;if(a<lo)lo=a-2;if(b>lo+span)lo=b-span;if(a<lo)lo=a;}
  while(isBlack(lo))lo--;let hi=lo+span;while(isBlack(hi))hi++;return {lo,hi};}
window.__kbRange=()=>kbRange();
function drawKb(){if(cview.hidden)return;const dpr=window.devicePixelRatio||1,w=kc.clientWidth,h=kc.clientHeight;if(!w||!h)return;if(kc.width!==Math.round(w*dpr)){kc.width=Math.round(w*dpr);kc.height=Math.round(h*dpr);}kx.setTransform(dpr,0,0,dpr,0,0);
  kx.fillStyle='#050506';kx.fillRect(0,0,w,h);
  if(S.blind){kx.fillStyle='#1f232c';kx.fillRect(0,0,w,h);kx.fillStyle='#8b93a5';kx.font='600 16px system-ui';kx.textAlign='center';kx.direction='rtl';kx.fillText('🙈 המקלדת מוסתרת · נגן בפסנתר',w/2,h/2);kx.direction='ltr';krects=[];return;}
  const {lo,hi}=kbRange();let whites=0;for(let m=lo;m<=hi;m++)if(!isBlack(m))whites++;const ww=w/whites,pos={};let i=0;
  for(let m=lo;m<=hi;m++){if(isBlack(m))pos[m]={x:i*ww-ww*0.3,w:ww*0.6,b:1};else{pos[m]={x:i*ww,w:ww,b:0};i++;}}
  const t=S.target,hint=curHint(),want=new Map(),keep=new Set(t&&t.keep||[]);
  if(t&&t.type==='chord'&&hint>0)t.v.forEach((m,j)=>want.set(m,t.fing[j]));if(t&&t.type==='note'&&hint>0)want.set(t.midi,t.fing[0]);
  const held=new Set(heldArr()),tp=t&&t.type==='chord'?new Set(pcs(t.c)):t&&t.type==='note'?new Set([t.midi%12]):new Set();
  const col=m=>held.has(m)?(tp.has(m%12)?'#4ade80':'#fb923c'):want.has(m)?(keep.has(m)?'#86efac':hint===2?'#7da2ff':'#7da2ff55'):null;
  krects=[];const bh=h*0.62;
  for(const pass of [0,1])for(let m=lo;m<=hi;m++){const k=pos[m];if(k.b!==pass)continue;const c=col(m);
    kx.fillStyle=c||(k.b?'#15161a':'#f4f5f7');const x=k.x+(k.b?0:0.5),ww2=k.w-(k.b?0:1),hh=k.b?bh:h-2;rr2(x,0,ww2,hh,3);kx.fill();
    if(!k.b){kx.strokeStyle='#9ca3af';kx.lineWidth=1;kx.stroke();}
    krects.push({m,x,w:ww2,h:hh,b:k.b});
    if(want.has(m)&&hint>=1){kx.fillStyle=k.b?'#fff':'#111827';kx.font='700 '+(k.b?11:14)+'px system-ui';kx.textAlign='center';kx.fillText(String(want.get(m)),x+ww2/2,hh-(k.b?8:12));}
    if(!k.b&&ww>=16&&!(want.has(m)&&hint>=1)){kx.fillStyle=m===60?'#2563eb':'#9ca3af';kx.font=(m%12===0?'700 ':'')+'10px system-ui';kx.textAlign='center';kx.fillText(noteNm(m)+(m%12===0?(Math.floor(m/12)-1):''),x+ww2/2,hh-8);}
    if(m===60&&!k.b){kx.fillStyle='#2563eb';kx.beginPath();kx.arc(x+ww2/2,10,3.5,0,7);kx.fill();}}
}
function rr2(x,y,w,h,r){kx.beginPath();kx.moveTo(x,y);kx.lineTo(x+w,y);kx.lineTo(x+w,y+h-r);kx.arcTo(x+w,y+h,x+w-r,y+h,r);kx.lineTo(x+r,y+h);kx.arcTo(x,y+h,x,y+h-r,r);kx.closePath();}
kc.addEventListener('pointerdown',e=>{const r=kc.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let hit=null;
  for(const k of krects)if(k.b&&x>=k.x&&x<=k.x+k.w&&y<=k.h){hit=k;break;}if(!hit)for(const k of krects)if(!k.b&&x>=k.x&&x<=k.x+k.w){hit=k;break;}
  if(!hit)return;ensureAc();try{ac.resume();}catch(x){}loadSamples();if(soundOn)try{voice(hit.m,0.6,0.6);}catch(x){}
  S.taps.set(hit.m,performance.now()+1500);judge(true,hit.m);
    drawKb();});
function tick(){const now=performance.now();if(!cview.hidden){metroTick(now);rhythmTick(now);
    if(S.mode==='changes'&&S.ch&&S.ch.running&&now>=S.ch.end){const c=S.ch;c.running=false;const best=S.best[S.pair]||0;if(c.count>best){S.best[S.pair]=c.count;saveStats();}fb(c.count+' החלפות בדקה'+(c.count>best&&best?' · שיא חדש!':''),'ok');window.__changesDone=c.count;S.idx=0;show1();}
    if(Math.floor(now/250)!==tick.q){tick.q=Math.floor(now/250);renderAll();}}
  sessTick(now);requestAnimationFrame(tick);}
requestAnimationFrame(tick);
window.addEventListener('resize',()=>drawKb());
// ---------------- routing: show / MIDI / keys ----------------
const _show=show;
show=function(which){closePop();if(which==='home')setTimeout(renderPlan,0);if((which==='chords')!==!cview.hidden)clearHeld();cview.hidden=which!=='chords';if(which==='chords'){$('home').hidden=true;$('player').hidden=true;playing=false;try{stopSrc();}catch(e){}ui();renderOpts();if(!S.target)setMode(S.mode);else renderAll();requestAnimationFrame(drawKb);return;}stopMetro();_show(which);};
window.openChords=(mode,pool)=>{if(pool){S.pool=pool;}show('chords');setMode(mode||S.mode);};
const _midi=onMidiMsg;
onMidiMsg=function(e){const d=e.data;if(!d||d.length<2)return;const hi=d[0]&0xf0,m=d[1],v=d.length>2?d[2]:0,off=hi===0x80||(hi===0x90&&v===0);
  if(off){S.held.delete(m);if(!cview.hidden){window.__chNote(m,false);return;}return _midi(e);}
  if(!cview.hidden){if(hi===0x90)window.__chNote(m,true);return;}return _midi(e);};
function clearHeld(){S.held.clear();S.taps.clear();for(const [m,f] of keyFx){f.held=false;}}
document.addEventListener('keydown',e=>{if(!cview.hidden){e.stopImmediatePropagation();}},true);
// ---------------- home buttons ----------------
const hp=el('div',{id:'hpractice'});hp.innerHTML='<button id="hsess" class="primary">▶ התחל · 20 דק׳</button><button id="hchords" hidden>🎹 תרגילים</button>';
const htop=document.querySelector('#home .htop');htop.after(hp);
$('hchords').onclick=()=>openChords();
const hplan=el('div',{id:'hplan'});hp.after(hplan);
function renderPlan(){const n=streakDays();hplan.textContent=n?'🔥 '+n+' ימים ברצף':'';hplan.hidden=!n;}renderPlan();
$('hsess').onclick=()=>startSession();
// ---------------- daily session (mixed, relaxed 20 min) ----------------
const PLAN=[{k:'scale',min:1,t:'חימום: סולם'},{k:'flash',min:4,t:'אקורדים: שם ← נגן'},{k:'song',min:12,t:'השיר: הקטע הבא'},{k:'weak',min:2,t:'האקורדים החלשים'},{k:'ear',min:1,t:'אוזן: שמח או עצוב'}];
let SS=store.get('sessrun',null);window.__sess=()=>SS;
const bar=el('div',{id:'sessbar',hidden:''});bar.innerHTML='<b id="sesstxt"></b><button id="sessnext">הבא ›</button><button id="sessend" aria-label="סיים סשן">✕</button>';document.body.append(bar);
$('sessnext').onclick=()=>sessStep(SS.i+1);$('sessend').onclick=()=>{if(confirm('לסיים את הסשן עכשיו?'))endSession(true);};
window.__startSession=()=>startSession();
function startSession(){const plan=window.__sessionPlan?window.__sessionPlan():PLAN;SS={i:-1,t0:Date.now(),ok:0,bad:0,known0:knownCount(),pool0:S.pool,steps:plan.map(p=>Object.assign({},p))};sessStep(0);}
function knownCount(){return Object.keys(S.stats).filter(k=>CH.parseChord(k)&&CH.known(S.stats[k])).length;}
async function sessStep(i,resume){if(!SS)return;SS.i=i;if(i>=SS.steps.length){endSession(false);return;}const st=SS.steps[i];if(!resume||!st.at)st.at=Date.now();store.set('sessrun',SS);
  bar.hidden=false;document.body.classList.add('sess');
  if(st.k==='song'){const lastId=store.get('last',null),it=lib.items.find(x=>x.id===lastId)||lib.items[0];
    const cur=song&&!song.ex?song:null;document.body.classList.remove('exmode');
    if(cur&&(!it||cur.id===it.id||!cur.id))show('player');
    else if(it)await libOpen(it.id);
    else{toast('אין שיר עדיין · מדלגים');sessStep(i+1);return;}setTimeout(()=>{const b=$('secnext');if(b&&!$('secrow').hidden)b.click();},400);}
  else if(st.k==='ex'){window.__openEx(st.id==='next'?window.__nextEx(null):st.id);}
  else if(st.k==='weak'){S.pool='weak';openChords('flash','weak');}
  else if(st.k==='flash'){openChords('flash',st.pool||(song&&CH.songPool(songChs()).length?'song':(store.get('chpool','basic')==='song'?'basic':store.get('chpool','basic'))));}
  else if(st.k==='changes'){if(st.pair){S.pair=st.pair;}openChords('changes');}
  else openChords(st.k);
  sessTick(performance.now(),true);}
function sessTick(now,force){if(!SS||SS.i<0||SS.i>=SS.steps.length)return;if(!force&&Math.floor(now/500)===sessTick.q)return;sessTick.q=Math.floor(now/500);
  const st=SS.steps[SS.i],left=Math.max(0,st.min*60-(Date.now()-st.at)/1000),due=left<=0;
  bar.classList.toggle('due',due);const gs=[...new Set(SS.steps.map(x=>x.g||x.t))],gi=gs.indexOf(st.g||st.t);$('sesstxt').textContent=gs.map((g,i)=>i===gi?'['+g+']':g).join(' ← ')+' · '+(st.g?st.t+' · ':'')+(due?'הזמן נגמר':Math.floor(left/60)+':'+String(Math.floor(left%60)).padStart(2,'0'));
  $('sessnext').textContent=SS.i===SS.steps.length-1?'סיום ✓':'הבא ›';}
function endSession(cancel){bar.hidden=true;document.body.classList.remove('sess');const s=SS;SS=null;store.set('sessrun',null);if(!s)return;
  S.pool=s.pool0||store.get('chpool','basic');const mins=Math.min(240,Math.round((Date.now()-s.t0)/60000)),ok=s.ok||0,bad=s.bad||0,kn=knownCount();
  const log=store.get('sessions',[]);log.push({d:Date.now(),mins,ok,bad,done:!cancel});store.set('sessions',log.slice(-200));
  if(cancel){toast('הסשן הופסק');return;}
  show('chords');stopMetro();const sm=el('div',{id:'sesssum'});
  const streak=(()=>{const days=new Set(log.filter(x=>x.done).map(x=>new Date(x.d).toDateString()));let n=0,d=new Date();while(days.has(d.toDateString())){n++;d.setDate(d.getDate()-1);}return n;})();
  sm.innerHTML='<div class="b"><h3>✓ סשן הושלם</h3><table><tr><td>זמן</td><td>'+mins+' דק׳</td></tr><tr><td>נכונים בפעם הראשונה</td><td>'+ok+' מ‑'+(ok+bad)+'</td></tr><tr><td>אקורדים שאתה יודע</td><td>'+kn+(kn>s.known0?' (+'+(kn-s.known0)+')':'')+'</td></tr><tr><td>ימים ברצף</td><td>'+streak+'</td></tr></table><p style="color:var(--mute);margin:10px 0 0">מחר: '+esc(tomorrow())+'</p><div style="display:flex;justify-content:flex-end;margin-top:12px"><button id="sessok" class="primary">סגור</button></div></div>';
  $('chcard').append(sm);$('sessok').onclick=()=>sm.remove();window.__sessDone={mins,ok,bad,kn};}
function tomorrow(){const w=Object.keys(S.stats).filter(k=>CH.parseChord(k)&&!CH.known(S.stats[k]));return w.length?'שוב '+w.slice(0,3).join(', ')+' + הקטע הבא בשיר':'אקורד חדש + הקטע הבא בשיר';}
function streakDays(){const log=store.get('sessions',[]);const days=new Set(log.filter(x=>x.done).map(x=>new Date(x.d).toDateString()));let n=0,d=new Date();if(!days.has(d.toDateString()))d.setDate(d.getDate()-1);while(days.has(d.toDateString())){n++;d.setDate(d.getDate()-1);}return n;}
// resume an unfinished session (only if it started less than 2 hours ago), after the song list has loaded
if(SS&&(SS.i<0||Date.now()-SS.t0>2*3600e3)){SS=null;store.set('sessrun',null);}
if(SS){const st=SS.steps[SS.i];if(st&&st.k==='song')Promise.resolve(window.__libReady).catch(()=>{}).then(()=>{if(SS)sessStep(SS.i,true);});else setTimeout(()=>{if(SS)sessStep(SS.i,true);},300);}
// ---------------- chords inside songs ----------------
let lane=store.get('chlane',true),lhMode='orig';
const chips=$('chips'),lb=el('button',{id:'chlanebtn',title:'שמות האקורדים מעל האריחים'}),lhb=el('button',{id:'lhbtn',title:'יד שמאל פשוטה לפי האקורדים'});
const pb=el('button',{id:'chpractbtn',title:'תרגל את האקורדים של השיר'},'🎹 אקורדי השיר');
chips.append(lb,lhb,pb);
const LHN={orig:'מקור',bass:'בס',block:'אקורד',arp:'ארפג׳ו'},LHO=['orig','bass','block','arp'];
function chipUi(){lb.textContent='🎼 אקורדים';lb.classList.toggle('on',lane);const cs=song?songChs():[],has=cs.some(c=>c.conf>=CH.UNSURE||c.manual);lb.hidden=!cs.length;lhb.hidden=!has;pb.hidden=!has||window.innerWidth<760||!CH.songPool(cs).length;lhb.textContent='יד שמאל: '+LHN[lhMode];lhb.classList.toggle('on',lhMode!=='orig');}
lb.onclick=()=>{lane=!lane;store.set('chlane',lane);chipUi();draw();};
lhb.onclick=()=>{lhMode=LHO[(LHO.indexOf(lhMode)+1)%4];if(song){song.pr=song.pr||{};song.pr.lh=lhMode;markDirty();}rebuildView();chipUi();syncAudio();ui();draw();toast(lhMode==='orig'?'יד שמאל: כמו במקור':'יד שמאל: '+LHN[lhMode]+' לפי האקורדים · שומעים פסנתר');};
pb.onclick=()=>openChords('flash','song');
const _ui=ui;ui=function(){_ui();chipUi();};
const _ho=hearOrig;hearOrig=function(){return _ho()&&lhMode==='orig';};
const _rb=rebuildView;
rebuildView=function(){if(song!==rebuildView.so){rebuildView.so=song;lhMode=song&&song.pr&&LHN[song.pr.lh]?song.pr.lh:'orig';closePop();}if(!song)lhMode='orig';_rb();
  if(song&&lhMode!=='orig'){const chs=songChs();if(chs.length){const gen=CH.lhNotes(chs,lhMode);view=view.filter(n=>n.hand!=='L').concat(gen).sort((a,b)=>a.start-b.start);if(waitActive())buildWait();}}};
const _sp=savePractice;savePractice=function(){if(song){song.pr=song.pr||{};song.pr.lh=lhMode;}_sp();if(song&&song.pr)song.pr.lh=lhMode;};
// a pass with the simplified left hand is practice, not the real thing: it does not mark sections / best speed
const _stp=startPass;startPass=function(){_stp();if(pass&&lhMode!=='orig')pass.full=false;};
const _bs=bestSpeed;bestSpeed=function(){if(lhMode==='orig')_bs();};
window.__lhMode=()=>lhMode;
let laneRects=[];
const _draw=draw;
draw=function(){laneRects=[];_draw();rects=rects.filter(r=>!r.n.gen); // generated left-hand tiles cannot be deleted
  if(!song||!lane||!W||!H||$('player').hidden)return;if(memStage>=2)return;
  const chs=songChs();if(!chs.some(c=>c.conf>=CH.UNSURE||c.manual))return;
  const tv=waitOn&&input?t:t-(typeof visLag==='function'?visLag():syncOffset()),kh=kbH(),fh=H-kh,pps=fh/WINDOW;laneRects=[];
  cx.save();cx.textAlign='left';cx.direction='ltr';
  // the lowest note of each chord decides its inversion: outline it
  const bassKeys=new Set();for(const c of chs){if(c.t0>tv+WINDOW||c.t1<tv)continue;let lo=null;for(const r of rects){const n=r.n;if(n.start>=c.t0-0.03&&n.start<c.t0+0.15&&(!lo||n.midi<lo.n.midi))lo=r;}if(lo&&c.inv)bassKeys.add(lo);}
  for(const r of bassKeys){cx.lineWidth=2;cx.strokeStyle='#fbbf24';rr(r.x-1.5,r.y-1.5,r.w+3,r.h+3,99);cx.stroke();}
  for(const c of chs){if(c.t1<tv||c.t0>tv+WINDOW)continue;const cur=c.t0<=tv&&tv<c.t1;let y=fh-(c.t0-tv)*pps;
    if(!cur){cx.strokeStyle='rgba(255,255,255,.10)';cx.setLineDash([4,6]);cx.lineWidth=1;cx.beginPath();cx.moveTo(0,y);cx.lineTo(W,y);cx.stroke();cx.setLineDash([]);}
    if(cur)y=fh-6;
    const unk=c.conf<CH.UNSURE&&!c.manual,txt=unk?'?':CH.chordName(c,{style:S.not==='slash'?'slash':'i'});cx.font=(cur?'800 18px':'700 14px')+' system-ui,sans-serif';
    const tw=cx.measureText(txt).width+16,hh=cur?28:22,yy=Math.max(4,y-hh-2);
    // left edge, unless a tile is there: then the right edge
    const hit=x0=>rects.some(r=>r.x<x0+tw+4&&r.x+r.w>x0-4&&r.y<yy+hh+4&&r.y+r.h>yy-4);let x=8;if(hit(8))x=hit(W-tw-8)?8:W-tw-8;
    cx.fillStyle=cur?'#4ade80':unk?'rgba(43,36,18,.92)':'rgba(24,27,34,.92)';rr(x,yy,tw,hh,7);cx.fill();
    cx.fillStyle=cur?'#06210f':unk?'#fbbf24':'#e8eaf0';cx.fillText(txt,x+8,yy+hh/2+(cur?6:5));
    laneRects.push({c,x,y:yy,w:tw,h:hh});}
  cx.restore();};
window.__laneRects=()=>laneRects;
// tap a chord name: fix it (saved with the song)
cv.addEventListener('pointerdown',e=>{if(!lane||!laneRects.length||playing)return; // fixing a chord: only while paused (like deleting a tile)
const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  const hit=laneRects.find(q=>x>=q.x&&x<=q.x+q.w&&y>=q.y&&y<=q.y+q.h);if(!hit)return;e.stopImmediatePropagation();e.preventDefault();openPop(hit,r);},true);
cv.addEventListener('pointerup',e=>{if(window.__popJust){e.stopImmediatePropagation();window.__popJust=false;}},true);
function openPop(hit,r){window.__popJust=true;closePop();const c=hit.c,p=el('div',{id:'chpop'});
  const roots=CH.PC.map((n,i)=>[i,n]);
  p.innerHTML='<b>תיקון אקורד</b>';const row=el('div',{class:'r'});
  const sr=mkSel('chproot',roots,c.root,()=>{}),sq=mkSel('chpq',[['maj','מז׳ור'],['min','מינור']],c.q,()=>{}),si=mkSel('chpinv',[[0,'רגיל (השורש למטה)'],[1,'היפוך 1 · '+CH.chordName(Object.assign({},c,{inv:1}))],[2,'היפוך 2 · '+CH.chordName(Object.assign({},c,{inv:2}))]],c.inv||0,()=>{});row.append(sr,sq,si);p.append(row);
  const r2=el('div',{class:'r'}),ok=el('button',{class:'primary'},'שמור'),unk=el('button',null,'לא יודע ?'),cn=el('button',null,'ביטול');r2.append(ok,unk,cn);p.append(r2);
  const k=c.t0.toFixed(2),forSong=song;const put=v=>{if(song!==forSong){closePop();return;}song.pr=song.pr||{};const ed=Object.assign({},song.pr.chEdit||{});ed[k]=v==='?'?{t1:+c.t1.toFixed(2),unk:true}:Object.assign({t1:+c.t1.toFixed(2)},v);song.pr.chEdit=ed;markDirty();savePractice();closePop();rebuildView();chipUi();draw();};
  ok.onclick=()=>put({root:+sr.value,q:sq.value,inv:+si.value});unk.onclick=()=>put('?');cn.onclick=closePop;
  p.style.left=Math.min(hit.x,Math.max(0,r.width-250))+'px';p.style.top=Math.min(hit.y+hit.h+6,r.height-150)+'px';$('stage').append(p);}
function closePop(){const p=$('chpop');if(p)p.remove();}
})();
