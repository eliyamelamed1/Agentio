/* player controls: during-play choices stay outside as dropdowns (hands, left hand, section) + ⏸ wait;
   how the song looks/sounds lives in the ⚙ popper (chord names, what you hear, ...). 🧠 memory button removed.
   Level is always 'full' and not shown (the user's choice). Each part can be switched off with window.CTL={dd,lh,sec,pop,chl,hear,mem,grp}. Loaded last. */
(function(){
const F=Object.assign({dd:1,lvl:1,lh:1,sec:1,pop:1,chl:1,hear:1,mem:1,grp:1},window.CTL||{});
const el=(tag,attrs,html)=>{const e=document.createElement(tag);if(attrs)for(const k in attrs){if(k==='class')e.className=attrs[k];else e.setAttribute(k,attrs[k]);}if(html!==undefined)e.innerHTML=html;return e;};
const hide=[F.dd&&'#handseg',F.lvl&&'#lvlbtn',F.lh&&'#lhbtn',F.mem&&'#membtn',F.chl&&'#chlanebtn',F.hear&&'#srcbtn',F.sec&&'#secrow'].filter(Boolean);
document.head.append(el('style',null,`
#chips>select.csel{font-size:14px;min-height:40px;padding:4px 8px;flex:none;background:#232733;color:var(--text);border:1px solid var(--line);border-radius:10px;max-width:100%}
#chips>select.csel.on{border-color:#2c4372;color:var(--blue)}
${hide.length?hide.join(',')+'{display:none!important}':''}
${F.pop?`#sheet{background:transparent!important;align-items:flex-start!important;justify-content:flex-start!important}
#sheet .sbox{position:absolute;top:54px;left:8px;width:min(440px,calc(100% - 16px));max-height:calc(100% - 66px);border-radius:14px!important;margin:0!important;box-shadow:0 14px 40px rgba(0,0,0,.6);padding-bottom:14px}
#sheet .sbox{max-height:min(72%,calc(100% - 66px))!important;overflow:auto}
@media(max-width:759px){#sheet .sbox{max-height:52%!important}}
#gear.open{border-color:var(--blue);color:var(--blue)}`:''}
${F.grp?`#connrow{flex-wrap:wrap}#connrow .lb{flex:1 1 100%}`:''}
#keyshelp .kgrid span.kgone{display:none}
#sheet .sgrp{font-size:12px;color:var(--mute);margin:12px 0 2px;font-weight:600}
`));
const chips=$('chips'),mk=(id,label)=>el('select',{id,class:'csel','aria-label':label});
const hs=mk('handsel','ידיים'),lhs=mk('lhsel','יד שמאל'),ss=mk('secsel','קטע');
for(const [v,t] of [['both','שתיים'],['R','ימין'],['L','שמאל']])hs.append(el('option',{value:v},'ידיים: '+t));
const LHN={orig:'מקור',bass:'בס',block:'אקורד',arp:'ארפג׳ו'};
for(const k of Object.keys(LHN))lhs.append(el('option',{value:k},'יד שמאל: '+LHN[k]));
const mine=[F.dd&&hs,F.lh&&lhs,F.sec&&ss].filter(Boolean);chips.prepend(...mine);
hs.onchange=()=>setHand(hs.value);
const lhNow=()=>{if(typeof window.__lhMode==='function')return window.__lhMode();const b=$('lhbtn');if(!b)return 'orig';const t=b.textContent.split(':').pop().trim();return Object.keys(LHN).find(k=>LHN[k]===t)||'orig';};
lhs.onchange=()=>{const want=lhs.value;let n=0;while(lhNow()!==want&&n++<4)$('lhbtn').click();sync();};
ss.onchange=()=>{const v=ss.value;
  if(v==='all'||v==='custom'){if(loopOn)toggleLoop();memStage=0;if(typeof waitActive==='function'&&waitActive())buildWait();syncAudio();renderSections();}
  else if(v==='next')$('secnext').click();
  else{const x=secs[+v];if(x){memStage=0;loopTo(x.a,x.b);}}
  fillSec();};
let secKey='';
function fillSec(){if(!F.sec)return;const show=!!song&&secs&&secs.length>1&&!document.body.classList.contains('exmode');ss.hidden=!show;if(!show){secKey='';return;}
  let st=[];try{st=secStats();}catch(e){}
  const nx0=$('secnext'),key=secs.map(x=>x.a+'-'+x.b).join()+'|'+JSON.stringify(st)+'|'+(nx0&&!nx0.hidden?nx0.textContent:'');
  if(key!==secKey){secKey=key;ss.textContent=''; // rebuild only when something changed, so an open list is not closed under the finger
  ss.append(el('option',{value:'all'},'קטע: כל השיר'));
  secs.forEach((x,i)=>{const s=st[i]||{c:0},c=Math.min(3,s.c||0);ss.append(el('option',{value:String(i)},'קטע '+(i+1)+' · \u2066'+fmt(x.a)+'–'+fmt(x.b)+'\u2069'+(s.l?' ✓':' '+'●'.repeat(c)+'○'.repeat(3-c))));});
  const nx=$('secnext');if(nx&&nx.textContent&&!nx.hidden)ss.append(el('option',{value:'next'},nx.textContent));
  }
  const cur=loopOn?secs.findIndex(x=>Math.abs(A-x.a)<0.05&&Math.abs(B-x.b)<0.05):-1;
  let cu=ss.querySelector('option[value=custom]');if(loopOn&&cur<0){if(!cu){cu=el('option',{value:'custom'});ss.insertBefore(cu,ss.firstChild.nextSibling);}cu.textContent='קטע: לופ \u2066'+fmt(A)+'–'+fmt(B)+'\u2069'+' (בחר "כל השיר" לביטול)';}else if(cu)cu.remove();
  const want=cur>=0?String(cur):loopOn?'custom':'all';if(ss.value!==want)ss.value=want;ss.classList.toggle('on',loopOn);}
const _rs=renderSections;renderSections=function(){_rs.apply(this,arguments);fillSec();};
// level: always full, no button, D key off
if(F.lvl){cycleLevel=function(){if(level!=='full'){level='full';rebuildView();ui();}};}
const memx=el('button',{id:'memexit',hidden:''},'✕ יציאה ממבחן זיכרון');chips.append(memx);
if(F.mem)cycleMem=function(){if(memStage>0){memStage=0;try{memClean=0;}catch(e){}if(song&&song.pr)song.pr.mem=0;rebuildView();ui();markDirty();draw();}}; // 🧠 button gone; M / the chip only leave the final memory test
memx.onclick=()=>cycleMem();
// ⚙: chord names + what you hear move here
const conn=$('connrow');
const rowChords=el('div',{class:'srow',id:'rowchl'},'<div class="lb">🎼 שמות אקורדים מעל האריחים<small>בשירים מהקלטה</small></div>');
const chb=el('button',{class:'sw',id:'chlsw'});chb.onclick=()=>{$('chlanebtn').click();sync();};rowChords.append(chb);
const rowHear=el('div',{class:'srow',id:'rowhear'},'<div class="lb">מה שומעים<small id="hearsub">בשירים מהקלטה</small></div>');
const hsel=el('select',{id:'hearsel','aria-label':'מה שומעים'});hsel.style.cssText='background:#232733;color:var(--text);border:1px solid var(--line);border-radius:10px;min-height:40px;padding:4px 8px;font-size:14px';
hsel.append(el('option',{value:'piano'},'פסנתר'),el('option',{value:'rec'},'הקלטה'));hsel.onchange=()=>{if((hsel.value==='rec')!==useOrig)toggleSrc();sync();};rowHear.append(hsel);
const rows=[F.chl&&rowChords,F.hear&&rowHear].filter(Boolean);if(rows.length)conn.after(...rows);
if(F.grp){const g=(t,b)=>b&&b.before(el('div',{class:'sgrp'},t));g('חיבור',conn);if(rows.length)g('תצוגה ושמע',rows[0]);}
const setT=(e,t)=>{if(e&&e.textContent!==t)e.textContent=t;},setV=(e,v)=>{if(e&&e.value!==v&&document.activeElement!==e)e.value=v;};
function sync(){
  if(F.mem)memx.hidden=!(song&&memStage>0);
  if(!song)return;
  setV(hs,hand);hs.classList.toggle('on',hand!=='both');
  lhs.hidden=!$('lhbtn')||$('lhbtn').hidden||hand==='R';setV(lhs,lhNow());lhs.classList.toggle('on',lhNow()!=='orig');
  const chl=$('chlanebtn');rowChords.hidden=!chl||!song.fromAudio;if(chl){const on=chl.classList.contains('on');setT(chb,on?'פועל':'כבוי');chb.classList.toggle('on',on);}
  rowHear.hidden=!(song&&song.url);setV(hsel,useOrig?'rec':'piano');const lhm=lhNow(),why=hand!=='both'?'ביד אחת שומעים תמיד פסנתר':lhm!=='orig'?'עם יד שמאל +LHN[lhm]+ שומעים פסנתר':'בשירים מהקלטה';hsel.disabled=hand!=='both'||lhm!=='orig';setT(rowHear.querySelector('#hearsub'),why);
  const mb=$('morebtn');if(mb){const any=[...document.querySelectorAll('#moresheet .mo')].some(w=>!w.hidden&&w.querySelector('button:not([hidden])'));mb.hidden=!any;}
  fillSec();}
const _ui=ui;ui=function(){_ui.apply(this,arguments);sync();};
const _load=load;load=function(){$('sheet').hidden=true;const r=_load.apply(this,arguments);
  if(F.lvl&&level!=='full'){level='full';rebuildView();ui();draw();}
  // a new recording starts on piano (the user's choice); "listen to recording" still switches to it
  try{if(F.hear&&song&&song.url&&song.pr&&song.pr.useOrig===undefined&&useOrig){useOrig=false;syncAudio();}}catch(e){}sync();return r;};
// any page change or new file closes ⚙ (it must never cover the next screen)
const _show=show;show=function(){$('sheet').hidden=true;const r=_show.apply(this,arguments);sync();return r;};
addEventListener('resize',()=>sync());
$('file').addEventListener('change',()=>{$('sheet').hidden=true;},true);
for(const k of document.querySelectorAll('#keyshelp kbd')){if(/^[DM]$/.test(k.textContent)){const a=k.parentNode,b=a.nextElementSibling;a.classList.add('kgone');if(b)b.classList.add('kgone');}}
// gear shows when ⚙ is open
new MutationObserver(()=>$('gear').classList.toggle('open',!$('sheet').hidden)).observe($('sheet'),{attributes:true,attributeFilter:['hidden']});
// ⏸ without piano/mic: say why right at the button (⚙ opens on "חיבור")
$('waitbtn').addEventListener('click',()=>{try{if(!input)toast('⏸ המתנה צריכה פסנתר או מיקרופון · חבר ב⚙ ← חיבור');}catch(e){}},true);
// loop label: keep the time range left-to-right
const lp=$('loop');if(lp)new MutationObserver(()=>{const t=lp.textContent,m=t.match(/(\d+:\d\d)\s*[–-]\s*(\d+:\d\d)/);if(m&&!t.includes('\u2066')){lp.textContent=t.replace(m[0],'\u2066'+m[1]+'–'+m[2]+'\u2069');}}).observe(lp,{childList:true,characterData:true,subtree:true});
window.__ctlSync=sync;
sync();
})();
