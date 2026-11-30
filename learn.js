/* learning path (program A: chords first), first-time intro, simple session plan, mobile player layout. Uses globals + CH + window.__ch */
(function(){
const el=(tag,attrs,html)=>{const e=document.createElement(tag);if(attrs)for(const k in attrs){if(k==='class')e.className=attrs[k];else e.setAttribute(k,attrs[k]);}if(html!==undefined)e.innerHTML=html;return e;};
const S=window.__ch;
document.head.append(el('style',null,`
#pathv{gap:0;overflow:auto}
#pathv .ctop{display:flex;align-items:center;gap:8px;padding:6px 10px;background:var(--panel);border-bottom:1px solid var(--line)}
#pathv .ctop b{flex:1;font-size:16px}
#pathv .pw{max-width:640px;margin:0 auto;padding:14px;display:flex;flex-direction:column;gap:12px;width:100%;box-sizing:border-box}
.stg{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px 14px}
.stg.cur{border-color:var(--acc);box-shadow:0 0 0 1px var(--acc) inset}.stg.done{opacity:.65}.stg.lock{opacity:.45}
.stg h3{margin:0 0 4px;font-size:16px;display:flex;gap:8px;align-items:center}.stg h3 span{flex:1}
.stg p{margin:0 0 8px;color:var(--mute);font-size:14px}
.stg ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.stg li{display:flex;gap:8px;align-items:flex-start;font-size:14px}.stg li i{font-style:normal;width:18px;flex:none}.stg li small{color:var(--mute);display:block}
.stg li button{min-height:32px;font-size:13px;padding:2px 10px;margin-inline-start:auto}
#hpath{min-height:48px;font-size:15px;width:100%;text-align:start;display:flex;justify-content:space-between;margin:-6px 0 14px}
#onb{position:fixed;inset:0;z-index:60;background:#0f1115f2;display:flex;align-items:center;justify-content:center;padding:16px}
#onb .b{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:20px;max-width:440px;width:100%;display:flex;flex-direction:column;gap:12px}
#onb h3{margin:0;font-size:20px}#onb p{margin:0;font-size:16px;line-height:1.55}#onb .dots{color:var(--mute);font-size:13px}
#onb .r{display:flex;gap:8px;justify-content:space-between}#onb .r button{min-height:46px;min-width:96px;font-size:15px}
#onb svg{width:100%;height:auto;direction:ltr}
#moresheet .sbox{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#moresheet .sbox h3{grid-column:1/3}
#moresheet .mo{display:flex;flex-direction:column;gap:3px}#moresheet .mo[hidden]{display:none}#moresheet .mo button{min-height:48px;font-size:15px;width:100%}#moresheet .mo small{color:var(--mute);font-size:12px;text-align:center}
#morebtn.on{border-color:#23573a;color:var(--acc)}
`));
// ---------------- the path (program A) ----------------
const lib0=()=>(typeof lib!=='undefined'&&lib.items)||[];
const EXP=()=>(window.__exProg?window.__exProg():{}),exDone=id=>!!(EXP()[id]&&EXP()[id].done),exBest=id=>(EXP()[id]&&EXP()[id].best)||0;
const ckFind=()=>store.get('findlvl',1)>=2;
const ckChords=()=>['C','G','Am','F'].filter(n=>CH.known(S.stats[n])).length;
const ckEar=()=>(S.ear.h||[]).reduce((a,b)=>a+b,0);
const PAIRS=['C|G','G|Am','Am|F','C|F'];
const ckPairs=()=>PAIRS.filter(p=>exDone('pair:'+p)).length;
const ckSong80=()=>lib0().some(it=>it.pr&&(it.pr.best||0)>=0.8&&(it.pr.plays||0)>=3);
const ckRhythm=()=>S.rh.best!==null&&S.rh.best<=60;
const ckKnownSongs=()=>lib0().filter(it=>it.status==='known').length;
const ckProgKeys=()=>['0','7','5'].filter(k=>exDone('vl:'+k)).length;
const ckKnown8=()=>Object.keys(S.stats).filter(k=>CH.parseChord(k)&&CH.known(S.stats[k])).length;
const manual=()=>store.get('pathman',{});
const STAGES=[
 {t:'היכרות + 4 אקורדים',d:'איפה C, אצבעות, C G Am F ביד ימין, שמח/עצוב',checks:[
   {t:'מצא את C: 3 פעמים נקי, במהירות מלאה',v:()=>ckFind()?'✓':'עוד לא',ok:ckFind,ex:'find'},
   {t:'C G Am F נקי ב‑70% מהירות',v:()=>exBest('basic4')?Math.round(exBest('basic4')*100)+'%':'עוד לא',ok:()=>exBest('basic4')>=0.7,ex:'basic4'},
   {t:'8 מ‑10 באוזן (שמח/עצוב)',v:()=>ckEar()+' מ‑10 האחרונים',ok:()=>ckEar()>=8,go:['ear']}]},
 {t:'שיר ראשון',d:'החלפות בין אקורדים, השיר שלך קטע אחרי קטע',checks:[
   {t:'4 תרגילי החלפות הושלמו (C↔G, G↔Am, Am↔F, C↔F)',v:()=>ckPairs()+' מ‑4',ok:()=>ckPairs()>=4,ex:'next'},
   {t:'C G Am F ב‑100% מהירות',v:()=>exDone('basic4')?'✓':(exBest('basic4')?Math.round(exBest('basic4')*100)+'%':'עוד לא'),ok:()=>exDone('basic4'),ex:'basic4'},
   {t:'שיר שלם, 3 פעמים, במהירות 80%',v:()=>ckSong80()?'✓':'עוד לא',ok:ckSong80,go:['song']}]},
 {t:'שתי ידיים + היפוכים',d:'יד שמאל ארפג׳ו, היפוכים, יד קרובה',checks:[
   {t:'2 שירים מסומנים "יודע"',v:()=>ckKnownSongs()+' מ‑2',ok:()=>ckKnownSongs()>=2,go:['song']},
   {t:'רצף ביד קרובה, ב‑C, G ו‑F',v:()=>ckProgKeys()+' מ‑3',ok:()=>ckProgKeys()>=3,ex:'next'},
   {t:'היפוכים: 2 אקורדים + יד שמאל ארפג׳ו',v:()=>(['inv:C','inv:G','inv:Am','inv:F'].filter(exDone).length)+' מ‑2 · ארפג׳ו '+(exDone('lh:arp')?'✓':'—'),ok:()=>['inv:C','inv:G','inv:Am','inv:F'].filter(exDone).length>=2&&exDone('lh:arp'),ex:'next'}]},
 {t:'עצמאות',d:'שירים חדשים לבד מדף אקורדים',checks:[
   {t:'ניגנתי שיר חדש מדף אקורדים, בלי עזרה מהאפליקציה',man:'self',v:()=>manual().self?'✓':'',ok:()=>!!manual().self}]},
];
function stageNow(){for(let i=0;i<STAGES.length;i++)if(!STAGES[i].checks.every(c=>c.ok()))return i;return STAGES.length-1;}
window.__stage=stageNow;window.__STAGES=STAGES;
// session plan by stage: always 3 simple parts — warm-up → chords → song
window.__sessionPlan=()=>{const st=stageNow(),nx=window.__nextEx?window.__nextEx(null):'basic4';
  const warm=[{k:'ex',id:'find',min:2,t:'מצא את התו',g:'חימום'}].concat(st<2?[{k:'ear',min:1,t:'אוזן',g:'חימום'}]:[]);
  const ch=st===0?[{k:'ex',id:'basic4',min:10,t:'C G Am F',g:'אקורדים'}]:[{k:'ex',id:nx,min:10,t:'התרגיל הבא',g:'אקורדים'}];
  return warm.concat(ch,[{k:'song',min:7,t:'הקטע הבא',g:'שיר'}]);};
// ---------------- path screen ----------------
const pv=el('div',{id:'pathv',class:'view',hidden:''});pv.innerHTML='<div class="ctop"><button id="pathback">‹ שירים</button><b>המסלול שלי</b></div><div class="pw" id="pathw"></div>';document.body.append(pv);
$('pathback').onclick=()=>show('home');
let lastStage=store.get('pathstage',0);
function renderPath(){const w=$('pathw');w.textContent='';const cur=stageNow();
  const top=el('p',{style:'margin:0;color:var(--mute)'},'כל יום: חימום ← אקורדים ← שיר. כשהכול ירוק, עוברים שלב לבד.');w.append(top);
  const go=el('button',{class:'primary',id:'pathgo',style:'min-height:48px;font-size:16px'},'▶ סשן היום · שלב '+(cur+1));go.onclick=()=>{show('home');window.__startSession();};w.append(go);
  STAGES.forEach((s,i)=>{const done=i<cur||(i===cur&&s.checks.every(c=>c.ok())),c=el('div',{class:'stg'+(i===cur?' cur':done?' done':i>cur?' lock':'')});
    c.innerHTML='<h3><span>'+(done?'✓ ':'')+'שלב '+(i+1)+' · '+s.t+'</span>'+(i===cur?'<small style="color:var(--acc)">אתה כאן</small>':'')+'</h3>'+(i===cur?'<p>'+s.d+'</p>':'');if(i!==cur){w.append(c);return;}
    const ul=el('ul');for(const k of s.checks){const ok=k.ok(),li=el('li');li.innerHTML='<i>'+(ok?'✅':'○')+'</i><div>'+k.t+'<small>'+k.v()+'</small></div>';
      if(k.man&&i<=cur){const b=el('button',null,ok?'בטל':'סמן ✓');b.onclick=()=>{const m=manual();m[k.man]=!m[k.man];store.set('pathman',m);renderPath();};li.append(b);}
      else if(!ok&&i<=cur&&(k.go||k.ex)){const b=el('button',null,'תרגל');b.onclick=()=>{if(k.ex)window.__openEx(k.ex==='next'?window.__nextEx(null):k.ex);else if(k.go[0]==='song')show('home');else window.openChords(k.go[0]);};li.append(b);}
      ul.append(li);}
    c.append(ul);w.append(c);});
  const lk=el('div',{style:'display:flex;gap:8px;flex-wrap:wrap'});const b1=el('button',{id:'pathex'},'🎹 כל התרגילים');b1.onclick=()=>window.openExList();const b2=el('button',{id:'pathintro'},'היכרות (5 דק׳)');b2.onclick=intro;lk.append(b1,b2);w.append(lk);}
// ---------------- home: one clear entry per thing ----------------
const hp=$('hpractice'),pb=el('button',{id:'hpath'});hp.after(pb);
function renderHomePath(){const st=stageNow();pb.innerHTML='<span>🧭 המסלול שלי · שלב '+(st+1)+': '+STAGES[st].t+'</span><span>›</span>';
  if(st>lastStage){toast('🎉 עברת לשלב '+(st+1)+': '+STAGES[st].t);lastStage=st;store.set('pathstage',st);}}
pb.onclick=()=>show('path');

const _show=show;show=function(w){pv.hidden=w!=='path';if(w==='path'){for(const id of ['home','player','chv','exv'])if($(id))$(id).hidden=true;renderPath();pv.scrollTop=0;return;}_show(w);if(w==='home')renderHomePath();};
renderHomePath();
// ---------------- first-time intro (4 cards) ----------------
const KB=(hl,label)=>{let x=0,w='',b='';const names=['C','D','E','F','G','A','B'];for(let o=0;o<2;o++)for(let i=0;i<7;i++){const on=hl.includes(o*7+i);w+='<rect x="'+x+'" y="0" width="26" height="90" rx="3" fill="'+(on?'#7da2ff':'#f4f5f7')+'" stroke="#9ca3af"/><text x="'+(x+13)+'" y="82" font-size="11" text-anchor="middle" fill="#374151">'+names[i]+'</text>';if([0,1,3,4,5].includes(i))b+='<rect x="'+(x+18)+'" y="0" width="16" height="56" rx="2" fill="#15161a"/>';x+=26;}
  return '<svg viewBox="0 0 364 96">'+w+b+(label||'')+'</svg>';};
const CARDS=[
 {h:'1. ישיבה ויד',p:'שב מול אמצע הפסנתר, מרפקים בערך בגובה הקלידים. אצבעות מעוגלות, כאילו אתה מחזיק כדור קטן. כף היד רפויה.'},
 {h:'2. איפה C',p:'C תמיד נמצא משמאל לזוג הקלידים השחורים. ה‑C הכי קרוב לאמצע הפסנתר הוא "C האמצעי".',x:KB([0,7])},
 {h:'3. מספרי אצבעות',p:'1 = אגודל · 2 = אצבע · 3 = אמה · 4 = קמיצה · 5 = זרת. אותם מספרים בשתי הידיים. כשכתוב "אצבעות 1‑3‑5", זה אגודל, אמה וזרת.'},
 {h:'4. מה זה אקורד',p:'אקורד = 3 תווים יחד. למשל C = C‑E‑G (מדלגים על קליד לבן אחד בין כל תו). עם 4 אקורדים (C, G, Am, F) אפשר לנגן הרבה מאוד שירי פופ. מתחילים מהם.',x:KB([0,2,4])},
];
function intro(){const o=el('div',{id:'onb'});let i=0;document.body.append(o);
  const r=()=>{const c=CARDS[i];o.innerHTML='<div class="b"><span class="dots">היכרות · '+(i+1)+' מ‑'+CARDS.length+'</span><h3>'+c.h+'</h3><p>'+c.p+'</p>'+(c.x||'')+'<div class="r"><button id="onbskip">דלג</button><button id="onbnext" class="primary">'+(i<CARDS.length-1?'הבא ›':'בוא נמצא את C ›')+'</button></div></div>';
    $('onbskip').onclick=done;$('onbnext').onclick=()=>{if(i<CARDS.length-1){i++;r();}else{done();window.__openEx('find');}};};
  const done=()=>{store.set('onb',true);o.remove();};r();}
window.__intro=intro;
if(!store.get('onb',false))setTimeout(()=>{if(!store.get('onb',false)&&!$('home').hidden)intro();},500);

// ---------------- mobile player: one row + "⋯ עוד" (design A) ----------------
const ms=el('div',{id:'moresheet',hidden:''});ms.innerHTML='<div class="sbox"><h3><span>אפשרויות תרגול</span><button id="moreclose">סגור</button></h3></div>';
$('stage').parentNode.append(ms);ms.style.cssText='position:absolute;inset:0;background:rgba(0,0,0,.45);z-index:8;display:flex;align-items:flex-end;justify-content:center';
const msb=ms.querySelector('.sbox');$('moreclose').onclick=()=>{ms.hidden=true;};ms.onclick=e=>{if(e.target===ms)ms.hidden=true;};
const mb=el('button',{id:'morebtn'},'⋯ עוד');$('chips').append(mb);mb.onclick=()=>{ms.hidden=false;ms.style.display='flex';};
const MOVE=window.__CTL_MOVE||['chpractbtn']; // during-play controls (hands, level, left hand, section, wait) stay outside
const HELP={waitbtn:'הנגינה מחכה עד שתלחץ נכון',chlanebtn:'שם האקורד בצד',membtn:'מסתיר את התווים לאט לאט',lvlbtn:'פחות תווים = קל יותר',lhbtn:'יד שמאל פשוטה לפי האקורדים',chpractbtn:'תרגיל מהאקורדים של השיר'};
function layoutChips(){const narrow=window.innerWidth<760,chips=$('chips');
  for(const id of MOVE){const b=$(id);if(!b)continue;if(narrow&&!b.closest('#moresheet')){const w=el('div',{class:'mo','data-for':id});w.append(b,el('small',null,HELP[id]||''));msb.append(w);}
    if(!narrow&&b.parentNode!==chips){const w=b.parentNode;chips.insertBefore(b,mb);if(w&&w.classList&&w.classList.contains('mo'))w.remove();}}
  for(const w of msb.querySelectorAll('.mo')){if(!w.querySelector('button')){w.remove();continue;}const b=w.firstChild;w.hidden=!b||b.hidden||(document.body.classList.contains('exmode')&&['lvlbtn','lhbtn','chpractbtn'].includes(b.id));}
  mb.hidden=!narrow;if(!narrow)ms.hidden=true;const sl=document.querySelector('#secrow .sl');if(sl)sl.style.display=narrow?'none':'';}
const obs=()=>{if(ms.hidden)ms.style.display='none';else layoutChips();};new MutationObserver(obs).observe(ms,{attributes:true,attributeFilter:['hidden']});obs();
window.addEventListener('resize',layoutChips);layoutChips();
// the settings sheet opens over everything: close this one first
new MutationObserver(()=>{if(!$('sheet').hidden)ms.hidden=true;}).observe($('sheet'),{attributes:true,attributeFilter:['hidden']});
// a dot on "עוד" when something inside is switched on
const _ui=ui;ui=function(){_ui();const on=MOVE.filter(id=>id!=='chlanebtn').some(id=>{const b=$(id);return b&&!b.hidden&&b.classList.contains('on');});mb.classList.toggle('on',on);mb.textContent=on?'⋯ עוד •':'⋯ עוד';};
window.__layoutChips=layoutChips;
})();
