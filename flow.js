/* App flow without the learning path: two tabs, 🎵 שירים and 🎹 אקורדים.
   Chord practice: "תרגול ▾" · "יד ▾" · "סטטי | נופלים" · "אקורדים ▾" · ⚙ (metronome, without looking…).
   Falling = the chords fall in the player, the song waits for each chord (or keeps time). window.FLOW=0 turns it off. */
(function(){
if(window.FLOW===0)return;
const el=(t,a,h)=>{const e=document.createElement(t);if(a)for(const k in a){if(k==='class')e.className=a[k];else e.setAttribute(k,a[k]);}if(h!==undefined)e.innerHTML=h;return e;};
document.body.classList.add('flow');
document.head.append(el('style',null,`
body.flow #hpath,body.flow #hpractice,body.flow #pathv{display:none!important}
/* one button style everywhere: same height, radius, font */
body.flow button,body.flow select{min-height:44px;border-radius:12px;font-size:15px}
body.flow #chips>select.csel,body.flow #chips>button,body.flow #ctrl>button,body.flow #ctrl>select,body.flow #ctrl .seg{min-height:44px!important;border-radius:12px!important}
body.flow #chips>select.csel,body.flow #chips>select{padding:4px 8px 4px 24px!important}
/* bottom tabs, like an iPhone app */
#tabs{position:fixed;left:0;right:0;bottom:0;z-index:20;display:flex;background:rgba(22,25,32,.96);border-top:1px solid var(--line);padding:4px 8px calc(4px + env(safe-area-inset-bottom));backdrop-filter:blur(10px)}
#tabs[hidden]{display:none}
#tabs button{flex:1;background:none;border:0;min-height:52px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:var(--mute);font-size:12px;border-radius:12px}
#tabs button b{font-size:22px;line-height:1;font-weight:400}
#tabs button.on{color:var(--acc)}
body.flow.tabbed #home,body.flow.tabbed #chv{padding-bottom:76px}
/* chord practice bar */
body.flow #chv #chmodes{display:none!important}
body.flow #chv #chmrow{display:flex!important;flex-wrap:wrap;gap:8px;padding:10px 12px;border-bottom:1px solid var(--line)}
body.flow #chv #chmrow select{flex:1 1 150px;min-height:44px;font-size:15px;background:#232733;color:var(--text);border:1px solid var(--line);border-radius:12px;padding:4px 10px}
body.flow #chv #chmrow .seg{display:inline-flex;border:1px solid var(--line);border-radius:12px;overflow:hidden;flex:none}
body.flow #chv #chmrow .seg button{border:0;border-radius:0;min-height:42px;padding:2px 14px;background:#1d212a;color:var(--text)}
body.flow #chv #chmrow .seg button.on{background:#1f2a22;color:var(--acc)}
body.flow #chv #chmrow #chgear{flex:none;width:48px}
body.flow #chv #chmrow #chfgo{flex:none;min-width:96px}body.flow #chmidi{min-height:44px}body.flow #ctrl{gap:8px}body.flow #ctrl>*{position:relative}body.flow #rew{flex:none;z-index:1}
body.flow #chv.opts #chopts{display:flex!important;flex-wrap:wrap;gap:8px;padding:8px 12px}
body.flow #chv #chconn{display:flex!important}
body.flow #chv #chcv{display:block!important}
body.flow #chv #chnotb{display:none!important}
`));
// tabs
const tabs=el('div',{id:'tabs'});tabs.innerHTML='<button data-t="home"><b>🎵</b>שירים</button><button data-t="chords"><b>🎹</b>אקורדים</button>';document.body.append(tabs);
let tab='home';
tabs.onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.t==='chords')window.openChords&&window.openChords(window.__chS?window.__chS.mode:'flash');else show('home');};
const _show=show;show=function(w){const r=_show.apply(this,arguments);if(w==='home'||w==='chords')tab=w;const on=w==='home'||w==='chords';tabs.hidden=!on;document.body.classList.toggle('tabbed',on);
  for(const b of tabs.children)b.classList.toggle('on',b.dataset.t===w);if(w==='chords')fixChords();return r;};
// chord practice row: type ▾ · hand ▾ · static|falling · chords ▾ · ⚙
const row=$('chmrow'),msel=$('chmodesel'),gear=$('chgear');
const hsel=el('select',{id:'chhand','aria-label':'יד'});[['R','יד: ימין'],['L','יד: שמאל'],['both','יד: שתיים']].forEach(([v,t])=>hsel.append(el('option',{value:v},t)));
const seg=el('span',{class:'seg',id:'chview'},'<button data-v="static" class="on">סטטי</button><button data-v="fall">נופלים</button>');
const psel=el('select',{id:'chfpool','aria-label':'אקורדים'});
const POOLS=[['C G Am F','C G Am F'],['C G','C ↔ G'],['G Am','G ↔ Am'],['Am F','Am ↔ F'],['C F','C ↔ F'],['Am F C G','Am F C G'],['C Am F G','C Am F G'],['G D Em C','G D Em C']];
POOLS.forEach(([v,t])=>psel.append(el('option',{value:v},'אקורדים: '+t)));
const go=el('button',{id:'chfgo',class:'primary'},'▶ התחל');const tsel=el('select',{id:'chtempo','aria-label':'קצב'});[['wait','קצב: מחכה לי'],['keep','קצב: קבוע']].forEach(([v,t])=>tsel.append(el('option',{value:v},t)));
msel.after(hsel,seg,psel,tsel,go);row.append(gear);
msel.addEventListener('change',()=>{store.set('chmode',msel.value);hsel.hidden=!['flash','changes','prog','inv'].includes(msel.value);});try{const m=store.get('chmode',null);if(m&&window.__chS)window.__chS.mode=m;}catch(x){}
window.__chHand=store.get('chhand','R');hsel.value=window.__chHand;
hsel.onchange=()=>{window.__chHand=hsel.value;store.set('chhand',hsel.value);if(window.__chStart)window.__chStart();};
let view='static';
const setView=v=>{view=v;for(const b of seg.children)b.classList.toggle('on',b.dataset.v===v);psel.hidden=v!=='fall';tsel.hidden=v!=='fall';go.hidden=v!=='fall';store.set('chview',v);};go.onclick=()=>startFall();
seg.onclick=e=>{const b=e.target.closest('button');if(!b)return;setView(b.dataset.v);};
psel.value=store.get('chfallpool','C G Am F');psel.onchange=()=>store.set('chfallpool',psel.value);
tsel.value=store.get('chtempo','wait');tsel.onchange=()=>store.set('chtempo',tsel.value);
function fixChords(){setView(store.get('chview','static'));hsel.hidden=!['flash','changes','prog','inv'].includes(window.__chS?window.__chS.mode:'flash');hsel.value=window.__chHand;const t=document.querySelector('#chv .ctop b');if(t)t.textContent='🎹 תרגול אקורדים';const bk=$('chback');if(bk)bk.hidden=true;}
// falling chords: in the player, the song waits for each chord (or keeps time)
let fromChords=false,savedWait=null;
function startFall(){const names=psel.value.split(' '),H=window.__chHand||'R';
  const lh=H==='R'?'none':H==='L'?'block':'root',reps=names.length<=2?6:3;
  let r=CH.exChords(names,{lh,reps,vl:true});
  if(H==='L')r={notes:r.notes.filter(n=>n.track===1),duration:r.duration};
  if(!$('busy').hidden){toast('רגע, שיר עדיין נטען');return;}
  loadSeq++;load({notes:r.notes,duration:r.duration,pr:{speed:0.7,lh:'orig'}},'אקורדים נופלים: '+names.join(' → '),null);
  for(const n of song.notes)n.hand=n.track===1?'L':'R';if(typeof rebuildView==='function')rebuildView();
  song.ex='chfall';document.body.classList.add('exmode');if(!fromChords)savedWait=waitOn;fromChords=true;{const bk=$('back');if(bk){bk.dataset.t=bk.dataset.t||bk.textContent;bk.textContent='אקורדים ›';}}
  setHand(H==='both'?'both':H==='L'?'L':'R');
  try{if(input){waitOn=tsel.value==='wait';buildWait&&buildWait();}}catch(x){}
  ui();draw();}
// back from falling chords → chords tab
const back=$('back')||document.querySelector('#ptop button');
if(back)back.addEventListener('click',e=>{if(fromChords&&song&&song.ex==='chfall'){e.stopImmediatePropagation();fromChords=false;playing=false;try{stopSrc();}catch(x){}$('result').hidden=true;if(savedWait!==null){waitOn=savedWait;savedWait=null;}if(back.dataset.t)back.textContent=back.dataset.t;document.body.classList.remove('exmode');window.openChords&&window.openChords(window.__chS.mode);}},true);
// start on the songs tab
setTimeout(()=>{if(!$('home').hidden){tabs.hidden=false;document.body.classList.add('tabbed');tabs.firstChild.classList.add('on');}},0);
window.__fall=startFall;
})();
;(()=>{const t=document.getElementById('tabs');if(!t)return;const sync=()=>{const h=!$('home').hidden&&$('player').hidden;t.hidden=!h&&$('chv').hidden;document.body.classList.toggle('tabbed',!t.hidden);for(const b of t.children)b.classList.toggle('on',b.dataset.t===(!$('chv').hidden?'chords':'home'));};sync();setTimeout(sync,300);})();
