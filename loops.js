/* loops: the "לופ" button becomes "לופ ▾": off · ➕ new loop from here · your saved loops · 💾 save this loop · 🗑 delete it.
   Saved per song (song.pr.loops). A/B are still dragged on the time bar; [ and ] still set them.
   + the colored strip above the time bar (how well the tiles match the recording) gets a legend on tap, or is hidden (window.MS='legend'|'hide'|'keep'). */
(function(){
const el=(t,a,h)=>{const e=document.createElement(t);if(a)for(const k in a){if(k==='class')e.className=a[k];else e.setAttribute(k,a[k]);}if(h!==undefined)e.innerHTML=h;return e;};
const LOOPS=window.LOOPS!==0;
const MS=window.MS||'legend';
if(LOOPS){
  const old=$('loop');
  const ls=el('select',{id:'loopsel','aria-label':'לופ'});
  ls.style.cssText='font-size:14px;min-height:44px;padding:4px 6px;background:#232733;color:var(--text);border:1px solid var(--line);border-radius:12px;width:auto;max-width:min(110px,27vw);flex:none;text-overflow:ellipsis';
  old.after(ls);old.style.display='none';
  const loops=()=>{if(!song)return [];song.pr=song.pr||{};return song.pr.loops||(song.pr.loops=[]);};
  const same=(x)=>loopOn&&Math.abs(A-x.a)<0.05&&Math.abs(B-x.b)<0.05;
  const rng=(a,b)=>'⁦'+fmt(a)+'–'+fmt(b)+'⁩';
  let key='';
  function fill(){
    if(!song){ls.hidden=true;return;}ls.hidden=false;
    const L=loops(),idx=L.findIndex(same),isSec=loopOn&&secs&&secs.some(x=>Math.abs(A-x.a)<0.05&&Math.abs(B-x.b)<0.05);
    const k=JSON.stringify([L,loopOn,loopOn?[A,B]:0,idx,isSec]);if(k===key)return;key=k;ls.textContent='';
    ls.append(el('option',{value:'off'},loopOn?'🔁 לופ: כבוי':'לופ'));
    if(loopOn&&idx<0)ls.append(el('option',{value:'cur'},'🔁 לופ ✓'));
    ls.append(el('option',{value:'new'},'➕ לופ חדש מכאן'));
    if(L.length){const g=el('optgroup',{label:'הלופים שלי'});L.forEach((x,i)=>g.append(el('option',{value:'L'+i},'🔁 '+(x.n||'לופ '+(i+1))+' · '+rng(x.a,x.b))));ls.append(g);}
    if(loopOn&&idx<0)ls.append(el('option',{value:'save'},'💾 שמור את הלופ הזה'));
    if(idx>=0)ls.append(el('option',{value:'del'},'🗑 מחק את הלופ הזה'));
    ls.value=!loopOn?'off':idx>=0?'L'+idx:'cur';
    ls.style.borderColor=loopOn?'var(--acc)':'';ls.style.color=loopOn?'var(--acc)':'';
  }
  ls.onchange=()=>{const v=ls.value,L=loops();
    if(v==='off'){if(loopOn)toggleLoop();}
    else if(v==='new'){const a=Math.max(0,Math.min(t,song.duration-4));loopTo(a,Math.min(song.duration,a+4));toast('לופ חדש · גרור את A ו‑B בפס הזמן, ואז 💾 שמור');}
    else if(v==='save'){let k=L.length+1;while(L.some(x=>x.n==='לופ '+k))k++;L.push({a:A,b:B,n:'לופ '+k});savePractice();toast('💾 נשמר: לופ '+k);}
    else if(v==='del'){const i=L.findIndex(same);if(i>=0){L.splice(i,1);savePractice();toast('🗑 נמחק');}}
    else if(v[0]==='L'){const x=L[+v.slice(1)];if(x)loopTo(x.a,x.b);}
    key='';fill();};
  const _sp=savePractice;savePractice=function(){const keep=song&&song.pr&&song.pr.loops;_sp();if(song&&keep){song.pr.loops=keep;}};
  const _ui=ui;ui=function(){_ui.apply(this,arguments);fill();};
  window.__loopsFill=fill;fill();
}
// colored strip above the time bar
const tm=$('tlmatch');
if(tm){
  if(MS==='hide')tm.style.display='none';
  if(MS==='legend'){tm.style.cursor='pointer';tm.title='כמה האריחים תואמים להקלטה';
    const lg=el('div',{id:'mslegend',hidden:''},'<b>הפס הצבעוני = כמה האריחים תואמים להקלטה</b><span><i style="background:#2f8a55"></i>ירוק: תואם</span><span><i style="background:#b7791f"></i>כתום: כדאי לבדוק</span><span><i style="background:#dc4b4b"></i>אדום: כנראה טעות</span><span><i style="background:#2a2f3a"></i>אפור: שקט</span><small>לחיצה על צבע = קפיצה לשם</small>');
    document.head.append(el('style',null,'#mslegend{position:fixed;left:50%;transform:translateX(-50%);bottom:150px;z-index:30;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 12px;display:grid;gap:4px;font-size:13.5px;box-shadow:0 10px 30px rgba(0,0,0,.5);width:min(320px,92vw)}#mslegend[hidden]{display:none}#mslegend span{display:flex;align-items:center;gap:8px}#mslegend i{width:22px;height:8px;border-radius:4px;display:inline-block}#mslegend small{color:var(--mute)}'));
    document.body.append(lg);
    tm.addEventListener('pointerdown',e=>{if(lg.hidden){e.stopPropagation();e.preventDefault();}lg.hidden=false;clearTimeout(lg.t);lg.t=setTimeout(()=>lg.hidden=true,3500);},true);
    document.addEventListener('pointerdown',e=>{if(!e.target.closest('#mslegend,#tlmatch'))lg.hidden=true;});}
}
})();
