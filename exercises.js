/* chord exercises = falling notes in the normal player. Uses globals + CH */
(function(){
const el=(tag,attrs,html)=>{const e=document.createElement(tag);if(attrs)for(const k in attrs){if(k==='class')e.className=attrs[k];else e.setAttribute(k,attrs[k]);}if(html!==undefined)e.innerHTML=html;return e;};
document.head.append(el('style',null,`
#exv{overflow:auto}
#exv .ctop{display:flex;align-items:center;gap:8px;padding:6px 10px;background:var(--panel);border-bottom:1px solid var(--line)}
#exv .ctop b{flex:1;font-size:16px}
#exv .ew{max-width:560px;margin:0 auto;padding:14px;display:flex;flex-direction:column;gap:8px;width:100%;box-sizing:border-box}
#exv h4{margin:10px 0 2px;color:var(--mute);font-size:13px;font-weight:600}
.exi{display:flex;align-items:center;gap:10px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px 14px;cursor:pointer;color:var(--text);font:inherit;text-align:start;width:100%;min-height:56px}
.exi b{display:block;font-size:16px;direction:ltr;text-align:right}.exi span{color:var(--mute);font-size:13px}.exi .dn{margin-inline-start:auto;color:var(--acc);font-size:14px;white-space:nowrap}
.exi.rec{border-color:#23573a;box-shadow:inset 0 0 0 1px #23573a}
#exmore{background:none;border:0;color:var(--mute);text-decoration:underline;min-height:40px}
body.exmode #secrow{display:none!important}
#exnext{min-height:44px;margin-inline-start:8px}
`));
const EX=CH.EXERCISES,exById=id=>EX.find(e=>e.id===id)||(id==='song'?{id:'song',t:'אקורדי השיר שלך'}:null);
let prog=store.get('ex',{});const saveP=()=>store.set('ex',prog);
const P=id=>prog[id]||(prog[id]={clean:0,best:0,done:false});
window.__exProg=()=>prog;
const findLvl=()=>store.get('findlvl',1);
// what to practice now (by stage of the path)
function recommended(){const st=window.__stage?window.__stage():0;
  if(st===0)return ['find','basic4'];
  if(st===1)return ['pair:C|G','pair:G|Am','pair:Am|F','pair:C|F','basic4'];
  return ['inv:C','inv:G','inv:Am','inv:F','vl:0','vl:7','vl:5','lh:block','lh:arp'];}
function nextEx(cur){const rec=recommended();const i=rec.indexOf(cur);for(let k=1;k<=rec.length;k++){const id=rec[(i+k+rec.length)%rec.length];if(!P(id).done||id==='find')return id;}return rec[0];}
window.__nextEx=nextEx;window.__recEx=recommended;
// ---------------- list screen ----------------
const v=el('div',{id:'exv',class:'view',hidden:''});v.innerHTML='<div class="ctop"><button id="exback">‹ שירים</button><b>🎹 תרגילים</b></div><div class="ew" id="exw"></div>';document.body.append(v);
$('exback').onclick=()=>show('home');
let showAll=false;
function item(id){const e=exById(id);if(!e)return null;const p=P(id),b=el('button',{class:'exi','data-ex':id});
  const st=id==='find'?'רמה '+findLvl()+' · '+CH.FINDORDER.slice(0,findLvl()).join(' '):p.done?'✓':p.best?Math.round(p.best*100)+'%':'';
  b.innerHTML='<div><b>'+e.t+'</b><span>'+e.s+'</span></div><span class="dn">'+st+' ▶</span>';b.onclick=()=>openEx(id);return b;}
function renderList(){const w=$('exw');w.textContent='';const rec=recommended(),st=window.__stage?window.__stage():0;
  w.append(el('h4',null,'מומלץ עכשיו · שלב '+(st+1)));for(const id of rec){const it=item(id);it.classList.add('rec');w.append(it);}
  const sc=window.__songChs&&song&&song.id?window.__songChs():[],pool=sc.length?CH.songPool(sc):[];
  if(pool.length){w.append(el('h4',null,'השיר שלך'));const b=el('button',{class:'exi','data-ex':'song'});b.innerHTML='<div><b>'+pool.slice(0,4).join(' ')+'</b><span>האקורדים של '+(song.name||'השיר')+'</span></div><span class="dn">▶</span>';b.onclick=()=>openEx('song');w.append(b);}
  let g='';const rest=EX.filter(e=>!rec.includes(e.id)&&(P(e.id).best||P(e.id).done));if(rest.length){w.append(el('h4',null,'תרגלת כבר'));for(const e of rest)w.append(item(e.id));}}
// ---------------- open an exercise in the player ----------------
let exSong=null;
function openEx(id){let opt={};if(id==='find')opt={lvl:findLvl(),seed:Date.now()%100000};
  if(id==='song'){const sc=window.__songChs?window.__songChs():[];opt={chords:CH.songPool(sc)};exSong=song;}
  const r=CH.exBuild(id,opt);if(!r)return;const e=exById(id);
  loadSeq++;load({notes:r.notes,duration:r.duration,pr:{speed:Math.max(0.5,P(id).speed||0.7),lh:'orig'}},'תרגיל: '+e.t,null);
  song.ex=id;document.body.classList.add('exmode');if(window.__layoutChips)window.__layoutChips();
  try{if(input&&!waitOn){waitOn=true;buildWait();}}catch(x){}
  ui();draw();}
window.__openEx=openEx;
// count clean passes of a whole exercise; 3 clean → faster, at 100% → done (+ "next" button)
const _ep=endPass;endPass=function(){const p=pass,r=_ep();
  if(r&&song&&song.ex&&p&&p.from<=0.7&&p.to>=song.duration-0.5){const id=song.ex,q=P(id);
    if(r.clean){q.clean++;q.best=Math.max(q.best,speed);let msg='';
      if(q.clean>=3){q.clean=0;
        if(speed<0.999){setSpeed(Math.min(1,Math.round((speed+0.1)*10)/10));q.speed=speed;msg='3 נקיים ✓ · מהירות '+Math.round(speed*100)+'%';}
        else{q.done=true;q.speed=1;msg='התרגיל הושלם ✓';if(id==='find'&&findLvl()<7){store.set('findlvl',findLvl()+1);q.done=false;q.speed=0.7;msg='✓ תו חדש: '+CH.FINDORDER[findLvl()-1];}
          showNext(id);}}
      else msg='נקי '+q.clean+'/3';
      saveP();toast(msg);}
    else{q.clean=0;saveP();}}
  return r;};
let nextT=null;
function showNext(id){const nx=nextEx(id),e=exById(nx);if(!e)return;clearTimeout(showPassCard.t);const pc=$('passcard');pc.hidden=false;
  let b=$('exnext');if(!b){b=el('button',{id:'exnext',class:'primary'});pc.append(b);}let s=$('exstop');if(!s){s=el('button',{id:'exstop'},'עצור');pc.append(s);}
  b.hidden=false;s.hidden=false;let n=3;const go=()=>{clearInterval(nextT);b.hidden=true;s.hidden=true;pc.hidden=true;openEx(nx);};
  const lab=()=>{b.textContent='▶ הבא: '+e.t+(n>0?' ('+n+')':'');};lab();clearInterval(nextT);nextT=setInterval(()=>{n--;lab();if(n<=0)go();},1000);
  b.onclick=go;s.onclick=()=>{clearInterval(nextT);s.hidden=true;n=0;lab();};}
window.__stopNext=()=>clearInterval(nextT);
// back from an exercise → the list
const _back=$('back').onclick;$('back').onclick=e=>{if(song&&song.ex){clearInterval(nextT);playing=false;try{stopSrc();}catch(x){}document.body.classList.remove('exmode');song=null;ui();show('home');return;}_back(e);};
// exercises are not saved in the song list
const _sp=savePractice;savePractice=function(){if(song&&song.ex)return;_sp();};
const _md=markDirty;markDirty=function(){if(song&&song.ex)return;_md();};
// views
const _show=show;show=function(w){v.hidden=w!=='ex';if(w==='ex'){for(const id of ['home','player','chv','pathv'])if($(id))$(id).hidden=true;renderList();return;}if(w!=='player')document.body.classList.remove('exmode');_show(w);};
window.openExList=()=>show('ex');
// home: "🎹 תרגילי אקורדים" opens the list
const hb=$('hchords');if(hb){hb.textContent='🎹 תרגילי אקורדים';hb.onclick=()=>show('ex');}
})();
