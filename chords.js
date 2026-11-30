/* chord theory + drill logic (no DOM). Loaded by index.html and by test.js */
(function(G){
const PC=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const FLAT={1:'Db',3:'Eb',6:'Gb',8:'Ab',10:'Bb'};
const QUAL={maj:[0,4,7],min:[0,3,7],dim:[0,3,6]};
const pcName=(pc,flat)=>flat&&FLAT[pc]?FLAT[pc]:PC[((pc%12)+12)%12];
// one spelling per chord (so stats, pools and names always agree)
const MAJN=['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'],MINN=['Cm','C#m','Dm','Ebm','Em','Fm','F#m','Gm','G#m','Am','Bbm','Bm'];
const rootName=(pc,q)=>{pc=((pc%12)+12)%12;return q==='min'?MINN[pc].slice(0,-1):q==='dim'?PC[pc]:MAJN[pc];};
// "Am" -> {root:9,q:'min'}; "Bb" -> {root:10,q:'maj'}; "Bdim"
function parseChord(s){const m=/^([A-G])([#b]?)(m|dim)?$/.exec(String(s).trim());if(!m)return null;
  let r={C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0);r=(r+12)%12;
  return {root:r,q:m[3]==='m'?'min':m[3]==='dim'?'dim':'maj'};}
function chordName(c,opt){opt=opt||{};if(!c)return '?';const b=rootName(c.root,c.q)+(c.q==='min'?'m':c.q==='dim'?'dim':'');
  if(!c.inv)return b;
  if(opt.style==='slash'){const bass=(c.root+QUAL[c.q][c.inv])%12,fl=MAJN[c.root].length>1&&MAJN[c.root][1]==='b';return b+'/'+pcName(bass,fl||[5,10,3,8,1].includes(c.root));}
  if(opt.style==='words')return b+' היפוך '+c.inv;
  return b+(c.q==='maj'?'':' ')+(c.inv===1?'i':'ii');}
// midi notes of a triad: lowest note >= lo (default around C4)
function voicing(c,inv,lo){lo=lo===undefined?60:lo;const iv=QUAL[c.q];inv=inv||0;
  const pcs=[0,1,2].map(i=>(c.root+iv[(i+inv)%3])%12);let prev=lo-1;const out=[];
  for(const p of pcs){let m=prev+1;while(((m%12)+12)%12!==p)m++;out.push(m);prev=m;}
  return out;}
// identify a set of held midi notes as a triad (pitch classes must be exactly a triad; doubling allowed)
function identify(midis){if(!midis||!midis.length)return null;const s=[...new Set(midis.map(m=>((m%12)+12)%12))];if(s.length!==3)return null;
  const bass=((Math.min(...midis)%12)+12)%12;
  for(const r of s)for(const q of ['maj','min','dim']){const want=QUAL[q].map(x=>(r+x)%12);if(want.every(p=>s.includes(p))){const inv=want.indexOf(bass);return {root:r,q,inv:inv<0?0:inv};}}
  return null;}
const same=(a,b)=>!!a&&!!b&&a.root===b.root&&a.q===b.q;
// does what is held match the target? needInv: the lowest note must also match the inversion
function matches(held,target,needInv){const c=identify(held);if(!c||!same(c,target))return false;return !needInv||(c.inv===(target.inv||0));}
// keys of the target the player already holds (for live feedback)
function heldPart(held,target){const want=QUAL[target.q].map(x=>(target.root+x)%12);const hp=new Set(held.map(m=>((m%12)+12)%12));
  return {ok:want.filter(p=>hp.has(p)).length,wrong:[...hp].filter(p=>!want.includes(p)).length};}
// nearest inversion of c to the previous voicing (least total hand movement)
function nearest(prev,c,lo,hi){lo=lo===undefined?53:lo;hi=hi===undefined?79:hi;let best=null,bd=1e9;
  for(let base=lo;base<=hi-7;base++)for(let inv=0;inv<3;inv++){const v=voicing(c,inv,base);if(v[0]!==base)continue;if(v[2]>hi)continue;
    const d=prev?v.reduce((s,m,i)=>s+Math.abs(m-prev[i]),0):Math.abs(v[0]-60);if(d<bd){bd=d;best={notes:v,inv};}}
  return best;}
// common tones between two voicings (midi equal)
const common=(a,b)=>a.filter(m=>b.includes(m));
// fingering: right hand 1-3-5 root position, 1-2-5 for inversions; left hand 5-3-1 / 5-3-1, 5-2-1
function fingers(inv,handL){if(handL)return inv===0?[5,3,1]:inv===1?[5,3,1]:[5,2,1];return inv===0?[1,3,5]:[1,2,5];}
// diatonic chords of a major key: degree 1..7 (roman), used for progressions
const DEG=[[0,'maj'],[2,'min'],[4,'min'],[5,'maj'],[7,'maj'],[9,'min'],[11,'dim']];
function degreeChord(key,deg){const [o,q]=DEG[deg-1];return {root:(key+o)%12,q};}
const PROGS=[{id:'pop',deg:[1,5,6,4],name:'פופ'},{id:'pop2',deg:[6,4,1,5],name:'פופ מהשישית'},{id:'fifties',deg:[1,6,4,5],name:'שנות ה‑50'},{id:'jazz',deg:[2,5,1,1],name:'ג׳אז קצר'}];
function progChords(id,key){const p=PROGS.find(x=>x.id===id)||PROGS[0];return p.deg.map(d=>degreeChord(key,d));}
const KEYS=[0,7,5,2,9,4,10]; // C G F D A E Bb (easy to hard)
// chord pools (beginner order)
const POOLS={basic:['C','G','Am','F'],more:['C','G','Am','F','Dm','Em','D','E','A'],all:['C','G','Am','F','Dm','Em','D','E','A','Bm','Bb','Eb','F#m','C#m','Gm','Cm','Fm','B','Ab','Db','F#','G#m','Ebm','Bbm']};
// major scale (one octave up and down)
function scale(key,lo){lo=lo===undefined?60:lo;const st=[0,2,4,5,7,9,11,12];let b=lo;while(((b%12)+12)%12!==key)b++;const up=st.map(s=>b+s);return up.concat(up.slice(0,-1).reverse());}
const SCALE_FINGERS_R=[1,2,3,1,2,3,4,5]; // C/G/D/A/E major
const SCALE_FING={5:[1,2,3,4,1,2,3,4],10:[4,1,2,3,1,2,3,4]}; // F, Bb major (right hand)
const scaleFingers=key=>SCALE_FING[key]||SCALE_FINGERS_R;
// ---- spaced repetition per chord (Leitner boxes) ----
// stat: {n, ok, bad, rt(avg sec), box 0..5, due (ms), streak}
const BOXDAYS=[0,0,1,3,7,16];
function grade(stat,ok,rt,now){stat=Object.assign({n:0,ok:0,bad:0,rt:0,box:0,due:0,streak:0},stat||{});stat.n++;
  if(ok){stat.ok++;stat.streak++;stat.rt=stat.rt?stat.rt*0.7+rt*0.3:rt;if(stat.streak>=3&&rt<4){stat.box=Math.min(5,stat.box+1);stat.streak=0;}}
  else{stat.bad++;stat.streak=0;stat.box=Math.max(0,stat.box-1);}
  stat.due=now+BOXDAYS[stat.box]*864e5;return stat;}
const known=s=>!!s&&s.box>=3;
// hint level for a chord: 2 = keys lit, 1 = faint, 0 = none.  falls with the current streak, back to 2 after a miss
function hintLevel(stat,missedNow){if(missedNow)return 2;if(!stat||!stat.n)return 2;if(stat.box>=2)return 0;return stat.streak>=2?0:stat.streak>=1?1:2;}
// choose the next chord: weak and due chords more often, never the same twice in a row
function pickNext(pool,stats,last,now,rnd){rnd=rnd||Math.random;const ws=pool.map(n=>{const s=stats[n];let w=1;
    if(!s||!s.n)w=3;else{w=1+(5-s.box)*1.2+(s.bad/(s.n+1))*4+(s.rt>2.5?1.5:0);if(s.due&&s.due<=now)w+=2;}
    return n===last&&pool.length>1?0:w;});
  const tot=ws.reduce((a,b)=>a+b,0);let r=rnd()*tot;for(let i=0;i<pool.length;i++){r-=ws[i];if(r<=0)return pool[i];}return pool[pool.length-1];}
// when every chord of the pool is known, add the next chord from the bigger list (one at a time)
function growPool(pool,stats){if(!pool.every(n=>known(stats[n])))return pool;const nx=POOLS.all.find(n=>!pool.includes(n));return nx?pool.concat([nx]):pool;}
// ---- chords in a song: from the notes (not from a chord sheet) ----
// windows at each onset cluster; pitch-class weights by duration and loudness; best triad template; merge repeats
function songChords(notes,dur){
  if(!notes||!notes.length)return [];
  const ns=notes.slice().sort((a,b)=>a.start-b.start),out=[];
  // segment: at least 0.45 s, split at clusters with a new bass note
  const cl=[];for(const n of ns){const c=cl[cl.length-1];if(c&&n.start-c.t<0.08)c.n.push(n);else cl.push({t:n.start,n:[n]});}
  let segs=[],cur=null;
  const sounding=tt=>{let lo=1e9,st=1e9;for(const n of ns){if(n.start>tt+0.13)break;if(n.start+n.dur>tt+0.13&&n.midi<lo)lo=n.midi;if(n.start>=tt-0.03&&n.midi<st)st=n.midi;}return Math.min(lo,st);};
  for(const c of cl){const bass=sounding(c.t);
    if(!cur||(c.t-cur.t>=0.45&&(Math.abs(bass-cur.bass)>0||c.t-cur.t>=2))){cur={t:c.t,bass,n:[]};segs.push(cur);}cur.n.push(...c.n);}
  for(let i=0;i<segs.length;i++){const s=segs[i],end=i+1<segs.length?segs[i+1].t:(dur||s.t+2);
    const w=new Array(12).fill(0);let lo=1e9;
    for(const n of ns){const a=Math.max(n.start,s.t),b=Math.min(n.start+n.dur,end);if(b<=a)continue;const pc=n.midi%12;
      w[pc]+=(b-a)*(0.4+(n.vel||0.7))*(n.midi<55?1.4:1);}
    lo=sounding(s.t);
    const tot=w.reduce((x,y)=>x+y,0);if(tot<=0){continue;}
    let best=null,bs=-1e9,second=-1e9;
    for(let r=0;r<12;r++)for(const q of ['maj','min']){const iv=QUAL[q],tones=iv.map(x=>(r+x)%12);
      let sc=tones.reduce((x,p,k)=>x+w[p]*(k===0?1.15:1),0)/tot-0.6*w.reduce((x,v,p)=>x+(tones.includes(p)?0:v),0)/tot;
      if(lo<1e9&&lo%12===r)sc+=0.08;
      if(sc>bs){second=bs;bs=sc;best={root:r,q};}else if(sc>second)second=sc;}
    const bass=lo<1e9?lo%12:best.root,inv=QUAL[best.q].map(x=>(best.root+x)%12).indexOf(bass);
    const tones=QUAL[best.q].map(x=>(best.root+x)%12),strong=tones.filter(p=>w[p]>0.1*tot).length;
    let conf=Math.max(0,Math.min(1,(bs-0.25)/0.6))*(bs-second>0.06?1:0.6);if(strong<2)conf=0;
    out.push({t0:s.t,t1:end,root:best.root,q:best.q,inv:inv<0?0:inv,conf});}
  // merge equal neighbours
  const m=[];for(const c of out){const p=m[m.length-1];if(p&&p.root===c.root&&p.q===c.q&&p.inv===c.inv&&c.t0-p.t1<0.05){p.t1=c.t1;p.conf=Math.max(p.conf,c.conf);}else m.push(Object.assign({},c));}
  return m;}
const UNSURE=0.45;
// distinct chords of a song for practice (root position names), most used first
function songPool(chs){const tm=new Map();for(const c of chs){if(c.conf<UNSURE)continue;const n=chordName({root:c.root,q:c.q});tm.set(n,(tm.get(n)||0)+(c.t1-c.t0));}
  return [...tm.entries()].sort((a,b)=>b[1]-a[1]).map(x=>x[0]).slice(0,8);}
// ---- left hand from chords: 1 bass, 2 chord, 3 arpeggio (else original) ----
function lhNotes(chs,mode,lo){lo=lo===undefined?43:lo;const out=[];
  for(const c of chs){if(c.conf<UNSURE&&!c.manual)continue;const len=c.t1-c.t0;if(len<0.15)continue;
    const v=voicing(c,0,lo),root=v[0];
    if(mode==='bass')out.push({midi:root,start:c.t0,dur:Math.min(len,2)*0.95,vel:0.6,hand:'L',gen:1});
    else if(mode==='block')for(const m of v)out.push({midi:m,start:c.t0,dur:Math.min(len,2)*0.95,vel:0.55,hand:'L',gen:1});
    else if(mode==='arp'){const pat=[v[0],v[1],v[2],v[1]],step=Math.max(0.18,Math.min(0.5,len/4));let k=0;
      for(let tt=c.t0;tt<c.t1-0.05;tt+=step,k++)out.push({midi:pat[k%4],start:tt,dur:step*0.9,vel:0.5,hand:'L',gen:1});}}
  return out;}

// ---- falling exercises (generated notes; R = track 0, L = track 1) ----
const FINDORDER=['C','G','E','D','F','A','B'];
function rng(seed){let x=seed>>>0||1;return ()=>{x^=x<<13;x>>>=0;x^=x>>17;x^=x<<5;x>>>=0;return x/4294967296;};}
function exFind(lvl,seed){const pool=FINDORDER.slice(0,Math.max(1,Math.min(7,lvl))),r=rng(seed||7),ns=[];let last=null;
  for(let i=0;i<12;i++){let n=pool[Math.floor(r()*pool.length)];if(pool.length>1)while(n===last)n=pool[Math.floor(r()*pool.length)];last=n;
    ns.push({midi:60+PC.indexOf(n),start:0.6+i*1.6,dur:0.9,vel:0.75,track:0,ch:0});}
  return {notes:ns,duration:0.6+12*1.6+0.6,pool};}
// chords falling: right hand chord, left hand pattern ('root' | 'none' | 'bass' | 'block' | 'arp'); vl = nearest voicings
function exChords(names,o){o=o||{};const gap=o.gap||2.2,reps=o.reps||2,lh=o.lh||'root',ns=[];let prev=null,k=0;
  for(let r=0;r<reps;r++)for(const nm of names){const c=typeof nm==='string'?parseChord(nm):nm,t0=0.6+k*gap;k++;
    let v;if(o.vl){const nn=nearest(prev,c,55,79);v=nn.notes;prev=v;}else v=voicing(c,c.inv||0,o.lo||60);
    for(const m of v)ns.push({midi:m,start:t0,dur:gap*0.75,vel:0.7,track:0,ch:0});
    const b=voicing({root:c.root,q:c.q},0,48);
    if(lh==='root'||lh==='bass')ns.push({midi:b[0],start:t0,dur:gap*0.75,vel:0.6,track:1,ch:0});
    else if(lh==='block')for(const m of b)ns.push({midi:m,start:t0,dur:gap*0.75,vel:0.55,track:1,ch:0});
    else if(lh==='arp'){const pat=[b[0],b[1],b[2],b[1]],st=gap/4;pat.forEach((m,j)=>ns.push({midi:m,start:t0+j*st,dur:st*0.9,vel:0.5,track:1,ch:0}));}}
  return {notes:ns,duration:0.6+k*gap+0.4};}
function exInv(name){const c=parseChord(name),ns=[];[0,1,2,1,0].forEach((inv,i)=>{for(const m of voicing(c,inv,55))ns.push({midi:m,start:0.6+i*2.2,dur:1.6,vel:0.7,track:0,ch:0});});return {notes:ns,duration:0.6+5*2.2+0.4};}
const EXERCISES=[
 {id:'find',g:'בסיס',t:'מצא את התו',s:'תווים בודדים נופלים'},
 {id:'basic4',g:'בסיס',t:'C G Am F',s:'4 האקורדים הבסיסיים'},
 {id:'pair:C|G',g:'החלפות',t:'C ↔ G',s:'מעבר בין שני אקורדים'},
 {id:'pair:G|Am',g:'החלפות',t:'G ↔ Am',s:'מעבר בין שני אקורדים'},
 {id:'pair:Am|F',g:'החלפות',t:'Am ↔ F',s:'מעבר בין שני אקורדים'},
 {id:'pair:C|F',g:'החלפות',t:'C ↔ F',s:'מעבר בין שני אקורדים'},
 {id:'pair:C|Am',g:'החלפות',t:'C ↔ Am',s:'מעבר בין שני אקורדים'},
 {id:'inv:C',g:'היפוכים',t:'C · Ci · Cii',s:'אותם תווים, סדר אחר'},
 {id:'inv:G',g:'היפוכים',t:'G · Gi · Gii',s:'אותם תווים, סדר אחר'},
 {id:'inv:Am',g:'היפוכים',t:'Am · Am i · Am ii',s:'אותם תווים, סדר אחר'},
 {id:'inv:F',g:'היפוכים',t:'F · Fi · Fii',s:'אותם תווים, סדר אחר'},
 {id:'vl:0',g:'יד קרובה',t:'C G Am F ביד קרובה',s:'היד כמעט לא זזה'},
 {id:'vl:7',g:'יד קרובה',t:'G D Em C ביד קרובה',s:'אותו רצף בסולם G'},
 {id:'vl:5',g:'יד קרובה',t:'F C Dm Bb ביד קרובה',s:'אותו רצף בסולם F'},
 {id:'lh:block',g:'יד שמאל',t:'יד שמאל: אקורד',s:'C G Am F, יד שמאל מנגנת אקורד'},
 {id:'lh:arp',g:'יד שמאל',t:'יד שמאל: ארפג׳ו',s:'C G Am F, יד שמאל תו אחרי תו'},
];
function exBuild(id,opt){opt=opt||{};
  if(id==='find')return exFind(opt.lvl||1,opt.seed);
  if(id==='basic4')return exChords(['C','G','Am','F'],{lh:'none'});
  if(id.startsWith('pair:')){const [a,b]=id.slice(5).split('|');return exChords([a,b],{reps:4,gap:2,lh:'none'});}
  if(id.startsWith('inv:'))return exInv(id.slice(4));
  if(id.startsWith('vl:'))return exChords(progChords('pop',+id.slice(3)),{vl:true,lh:'root'});
  if(id.startsWith('lh:'))return exChords(['C','G','Am','F'],{lh:id.slice(3)});
  if(id==='song')return exChords((opt.chords||['C','G','Am','F']).slice(0,4));
  return null;}
const api={EXERCISES,exBuild,exFind,exChords,exInv,FINDORDER,rootName,scaleFingers,PC,QUAL,parseChord,chordName,voicing,identify,matches,heldPart,nearest,common,fingers,degreeChord,PROGS,progChords,KEYS,POOLS,scale,SCALE_FINGERS_R,grade,known,hintLevel,pickNext,growPool,songChords,songPool,lhNotes,UNSURE,same};
G.CH=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
