/* plan preview: 3 ways to calm the area under the keyboard. window.BAR = 'two' | 'one' | 'tray' */
(function(){
const mode=(window.BAR||'two');if(mode==='two')return;
const compact=mode==='one'||mode==='top';
const el=(t,a,h)=>{const e=document.createElement(t);if(a)for(const k in a){if(k==='class')e.className=a[k];else e.setAttribute(k,a[k]);}if(h!==undefined)e.innerHTML=h;return e;};
const chips=$('chips');
if(mode==='top'){ // practice choices go up, right under the title; down below only time + ▶ ⟲5 speed loop
  $('stage').before(chips);
  document.head.append(el('style',null,`#chips{border-bottom:1px solid var(--line);padding:6px 10px!important}`));
}
if(compact){ // one compact row: short labels, nothing wraps
  document.head.append(el('style',null,`#chips{flex-wrap:nowrap!important;overflow-x:auto!important;justify-content:center;gap:6px}#chips>select.csel,#chips>button,#chips>select{font-size:13.5px!important;min-height:40px!important;padding:3px 4px!important;flex:0 1 auto;min-width:0}#chips>#waitbtn{flex:none!important;min-width:44px!important}#chips>select{-webkit-appearance:none;appearance:none;padding:3px 8px 3px 22px!important;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%238b93a5' stroke-width='1.6' fill='none'/%3E%3C/svg%3E")!important;background-repeat:no-repeat!important;background-position:left 6px center!important;text-align:center}`));
  const short={handsel:[['both','✋ שתיים'],['R','✋ ימין'],['L','✋ שמאל']],lhsel:[['orig','🎹 מקור'],['bass','🎹 בס'],['block','🎹 אקורד'],['arp','🎹 ארפ׳']]};
  const relabel=()=>{for(const id in short){const s=$(id);if(!s)continue;for(const [v,t] of short[id]){const o=s.querySelector('option[value="'+v+'"]');if(o&&o.textContent!==t)o.textContent=t;}}
    const ss=$('secsel');if(ss)for(const o of ss.options){if(o.value==='all')o.textContent='🎵 הכל';else if(o.value==='custom')o.textContent='🎵 לופ';else if(/^\d+$/.test(o.value)&&!o.textContent.startsWith('🎵'))o.textContent='🎵 '+(+o.value+1)+' '+o.textContent.replace(/^קטע \d+ · /,'').split(' ')[0];}
    const w=$('waitbtn');if(w&&!w.dataset.s){w.dataset.s=1;w.title='המתנה';}if(w&&w.textContent.trim()!=='⏸')w.textContent='⏸';};
  const _ui=ui;ui=function(){_ui.apply(this,arguments);relabel();};
  const _rs=renderSections;renderSections=function(){_rs.apply(this,arguments);relabel();};relabel();
}
if(mode==='tray'){ // no row: one "🎛 תרגול" button next to play opens the practice choices
  document.head.append(el('style',null,`#chips{display:none!important}
  #tray{position:fixed;inset:0;z-index:40;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.35)}#tray[hidden]{display:none}
  #tray .tb{background:var(--panel);border:1px solid var(--line);border-radius:16px 16px 0 0;width:min(560px,100%);padding:12px 14px 18px;display:grid;gap:8px}
  #tray .tb h3{margin:0;display:flex;justify-content:space-between;align-items:center;font-size:17px}
  #tray .tb select,#tray .tb button.w{width:100%;font-size:15px;min-height:46px;background:#232733;color:var(--text);border:1px solid var(--line);border-radius:10px;padding:4px 10px}#tray .tb button.w.on{border-color:var(--acc);color:var(--acc)}
  #traybtn small{display:block;font-size:11px;color:var(--mute);line-height:1.1}`));
  const tb=el('button',{id:'traybtn'},'🎛 תרגול<small id="traysum"></small>');$('ctrl').append(tb);
  const tr=el('div',{id:'tray',hidden:''});tr.innerHTML='<div class="tb"><h3><span>תרגול</span><button id="trayx">סגור</button></h3></div>';document.body.append(tr);
  const box=tr.firstChild;
  const move=()=>{for(const id of ['handsel','lhsel','secsel','waitbtn']){const e=$(id);if(e&&e.parentNode!==box){if(id==='waitbtn')e.classList.add('w');box.append(e);}}};
  tb.onclick=()=>{move();tr.hidden=false;};tr.onclick=e=>{if(e.target===tr)tr.hidden=true;};$('trayx').onclick=()=>tr.hidden=true;
  const sum=()=>{const h={both:'שתיים',R:'ימין',L:'שמאל'}[hand]||'';const s=loopOn&&secs?secs.findIndex(x=>Math.abs(A-x.a)<0.05):-1;$('traysum').textContent=h+(s>=0?' · קטע '+(s+1):'')+(waitOn?' · ⏸':'');};
  const _ui=ui;ui=function(){_ui.apply(this,arguments);sum();};move();sum();
}
})();
