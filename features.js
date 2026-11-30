/* 1) every song has a "chords only" version: right hand plays the song's chords (close voicing, on the song's own timing),
      left hand per the left-hand dropdown (original → bass note). Picked in "גרסה ▾", saved per song.
   2) home: songs as a simple list (one row per song) instead of cards.
   Each part can be switched off with window.FT={ver,list} (plan preview). Loaded after controls.js. */
(function(){
const F=Object.assign({ver:1,list:1},window.FT||{});
const el=(tag,attrs,html)=>{const e=document.createElement(tag);if(attrs)for(const k in attrs){if(k==='class')e.className=attrs[k];else e.setAttribute(k,attrs[k]);}if(html!==undefined)e.innerHTML=html;return e;};
if(F.list)document.head.append(el('style',null,`
#cards{display:flex!important;flex-direction:column;gap:0!important;background:var(--panel);border:1px solid var(--line);border-radius:14px;overflow:visible}
#cards .card{display:grid;grid-template-columns:minmax(0,1fr) 130px auto auto;column-gap:14px;row-gap:1px;align-items:center;background:none;border:0;border-radius:0;border-bottom:1px solid var(--line);padding:9px 14px}
#cards .card:last-child{border-bottom:0}
#cards .card:hover{background:#1b1f27}
#cards .card .row1{display:contents}
#cards .card .nm{grid-column:1;grid-row:1}
#cards .card .st{grid-column:3;grid-row:1/3}
#cards .card .more{grid-column:4;grid-row:1/3}
#cards .card .meta:not(:last-child){grid-column:1;grid-row:2;font-size:12.5px}
#cards .card .pbar{grid-column:2;grid-row:1;height:4px}
#cards .card .meta:last-child{grid-column:2;grid-row:2;font-size:12px}
@media(max-width:560px){#cards .card{grid-template-columns:minmax(0,1fr) 70px auto;column-gap:10px}#cards .card .st{display:none}#cards .card .more{grid-column:3}#cards .card .meta:last-child{display:none}#cards .card .pbar{grid-row:1/3}}
#cards .card .more{min-height:44px;min-width:44px}
`));
if(!F.ver)return;
const chips=$('chips');
const vs=el('select',{id:'versel',class:'csel','aria-label':'גרסה'});
vs.append(el('option',{value:'notes'},'תווים'),el('option',{value:'chords'},'רק אקורדים'));
// "how the song looks" → lives in ⚙, under "תצוגה ושמע"
const vrow=el('div',{class:'srow',id:'rowver'},'<div class="lb">גרסה<small>תווים מלאים, או רק האקורדים של השיר</small></div>');
vs.style.cssText='background:#232733;color:var(--text);border:1px solid var(--line);border-radius:10px;min-height:44px;padding:4px 8px;font-size:15px';
vrow.append(vs);const anchor=$('rowhear')||$('rowchl')||$('connrow');anchor.after(vrow);
let ver='notes';
const songChs=()=>{try{return (window.__songChs?window.__songChs():[]).filter(c=>!c.unk&&c.root!=null&&c.t1-c.t0>=0.15&&(c.manual||!(c.conf<CH.UNSURE)));}catch(e){return [];}};
function chordNotes(){
  const cs=songChs();let prev=null;const R=[];
  for(const c of cs){const dur=Math.max(0.2,(c.t1-c.t0)*0.95),ch={root:c.root,q:c.q};
    const v=(CH.nearest(prev,ch,55,79)||{}).notes||CH.voicing(ch,0,60);prev=v;
    for(const m of v)R.push({midi:m,start:c.t0,dur,vel:0.7,hand:'R',track:0,gen:true,chordOnly:true});}
  const lm=typeof window.__lhMode==='function'?window.__lhMode():'orig';
  let L=[];try{L=CH.lhNotes(cs,lm==='orig'?'bass':lm).map(n=>Object.assign({},n,{hand:'L',gen:true,chordOnly:true}));}catch(e){}
  return R.concat(L).sort((a,b)=>a.start-b.start||a.midi-b.midi);}
const _rb=rebuildView;
rebuildView=function(){
  if(song&&song!==rebuildView.so){rebuildView.so=song;ver=(song.pr&&song.pr.ver==='chords')?'chords':'notes';}
  _rb.apply(this,arguments);
  if(song&&ver==='chords'&&!document.body.classList.contains('exmode')){const ns=chordNotes();if(ns.length){view=ns;pass=null;if(typeof waitActive==='function'&&waitActive())buildWait();}}};
const _sp=savePractice;savePractice=function(){if(song){song.pr=song.pr||{};song.pr.ver=ver;}_sp();if(song&&song.pr)song.pr.ver=ver;};
// a pass in the chords version is its own practice: it does not mark the song's sections / best speed
const _stp=startPass;startPass=function(){_stp();if(pass&&ver==='chords')pass.full=false;};
vs.onchange=()=>{ver=vs.value;rebuildView();ui();draw();markDirty();toast(ver==='chords'?'רק אקורדים · '+songChs().length+' אקורדים':'כל התווים');};
function sync(){const show=!!song&&!document.body.classList.contains('exmode')&&songChs().length>=2;vrow.hidden=!show;if(show&&vs.value!==ver&&document.activeElement!==vs)vs.value=ver;}
const _ui=ui;ui=function(){_ui.apply(this,arguments);sync();};
window.__ver=()=>ver;
sync();
})();
