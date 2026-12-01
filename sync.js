// Notes (PDF / MIDI) + the original recording (audio or video) = one song:
// the notes stay as written (hands from the staves), their timing follows the recording (DTW alignment on pitch-class
// profiles + attacks), notes the recording does not play are marked ❓ to check, and "what you hear" can play the recording.
(()=>{
const $=id=>document.getElementById(id);
const fi=$('file');if(fi&&!/video/.test(fi.accept))fi.accept+=',video/*';
const tick=()=>new Promise(r=>setTimeout(r,0));
const LOW=19;               // bands below MIDI 40 (index 19) are too coarse in a 4096 FFT and full of hum: not used for chroma
const PAD=1.5;              // silent rows before/after the score, so the start and end lock onto silence→sound

// ---- features ----
function audioChroma(ps,K){
  const NA=Math.max(1,Math.floor(ps.frames/K)),A=new Float32Array(NA*12),E=new Float32Array(NA);
  // noise floor per band (20th percentile ×2): reverb tails, hiss and hum stop filling the profile
  const floor=new Float32Array(88),step=Math.max(1,Math.floor(ps.frames/400)),tmp=[];
  for(let i=LOW;i<88;i++){tmp.length=0;for(let f=0;f<ps.frames;f+=step)tmp.push(Math.sqrt(Math.sqrt(ps.bands[f*88+i])));tmp.sort((a,b)=>a-b);floor[i]=2*(tmp[Math.floor(tmp.length*0.2)]||0);}
  for(let j=0;j<NA;j++)for(let f=j*K;f<Math.min(ps.frames,(j+1)*K);f++){const b=f*88;
    for(let i=LOW;i<88;i++){const v=Math.sqrt(Math.sqrt(ps.bands[b+i]))-floor[i];if(v>0){A[j*12+(i+21)%12]+=v;E[j]+=v;}}}
  return {A,E,N:NA};
}
function scoreChroma(notes,N,dt){
  const S=new Float32Array(N*12),E=new Float32Array(N);
  for(const n of notes){const p=n.midi%12,i0=Math.max(0,Math.floor(n.start/dt)),i1=Math.min(N-1,Math.floor((n.start+n.dur+0.25)/dt));
    for(let i=i0;i<=i1;i++){const w=Math.exp(-Math.max(0,i*dt-n.start)/1.5)*(n.vel||0.7);
      S[i*12+p]+=w;S[i*12+(p+7)%12]+=0.3*w;S[i*12+(p+4)%12]+=0.12*w;E[i]+=w;}}
  return {A:S,E,N};
}
function audioOnsets(F){const O=new Float32Array(F.N*12);for(let j=1;j<F.N;j++)for(let k=0;k<12;k++){const d=F.A[j*12+k]-F.A[(j-1)*12+k];if(d>0)O[j*12+k]=d;}return O;}
function scoreOnsets(notes,N,dt){const O=new Float32Array(N*12);for(const n of notes){const i=Math.floor(n.start/dt);if(i>=0&&i<N){const p=n.midi%12,w=n.vel||0.7;O[i*12+p]+=w;O[i*12+(p+7)%12]+=0.3*w;if(i+1<N)O[(i+1)*12+p]+=0.4*w;}}return O;}
function normO(O,N){const Z=new Uint8Array(N),e=new Float32Array(N);let mx=0;
  for(let j=0;j<N;j++){let s=0;for(let k=0;k<12;k++)s+=O[j*12+k];e[j]=s;mx=Math.max(mx,s);}
  for(let j=0;j<N;j++){if(e[j]<mx*0.08){Z[j]=1;for(let k=0;k<12;k++)O[j*12+k]=0;continue;}let s=0;for(let k=0;k<12;k++)s+=O[j*12+k]**2;s=Math.sqrt(s)||1;for(let k=0;k<12;k++)O[j*12+k]/=s;}
  return {O,Z};}
function normalize(F){let mx=0;for(let j=0;j<F.N;j++)mx=Math.max(mx,F.E[j]);F.Z=new Uint8Array(F.N);
  for(let j=0;j<F.N;j++){if(F.E[j]<mx*0.03){F.Z[j]=1;continue;}let s=0;for(let k=0;k<12;k++)s+=F.A[j*12+k]**2;s=Math.sqrt(s)||1;for(let k=0;k<12;k++)F.A[j*12+k]/=s;}
  return F;}

// subsequence DTW over [silence + score + silence]; the recording may have extra time before and after
async function align(notesIn,ps,alive,prog){
  const notes=notesIn.map(n=>Object.assign({},n,{start:n.start+PAD}));
  const fps=ps.sr/ps.hop,sDur=notes.reduce((m,n)=>Math.max(m,n.start+n.dur),0)+PAD;
  let K=1;while(Math.ceil(sDur*fps/K)*Math.floor(ps.frames/K)>9e6)K++;
  const dt=K/fps,raw=audioChroma(ps,K),ao=normO(audioOnsets(raw),raw.N),Au=normalize(raw),NS=Math.max(2,Math.ceil(sDur/dt)),
    Sc=normalize(scoreChroma(notes,NS,dt)),so=normO(scoreOnsets(notes,NS,dt),NS),NA=Au.N;
  if(NA<4)throw new Error('ההקלטה קצרה מדי');
  const cost=(i,j)=>{const zs=Sc.Z[i],za=Au.Z[j];if(zs&&za)return 0;if(zs||za)return 0.9;let d=0;for(let k=0;k<12;k++)d+=Sc.A[i*12+k]*Au.A[j*12+k];
    let o;const os=so.Z[i],oa=ao.Z[j];if(os&&oa)o=1;else if(os||oa)o=0.3;else{o=0;for(let k=0;k<12;k++)o+=so.O[i*12+k]*ao.O[j*12+k];}
    return 1-(0.6*d+0.4*o);};
  const D=new Float32Array(NS*NA),B=new Uint8Array(NS*NA),PEN=0.03;
  for(let j=0;j<NA;j++)D[j]=cost(0,j);
  for(let i=1;i<NS;i++){
    const r=i*NA,q=r-NA;
    D[r]=D[q]+cost(i,0);B[r]=1;
    for(let j=1;j<NA;j++){const c=cost(i,j);let m=D[q+j-1],b=0;
      const v=D[q+j]+PEN;if(v<m){m=v;b=1;}const h=D[r+j-1]+PEN;if(h<m){m=h;b=2;}
      D[r+j]=c+m;B[r+j]=b;}
    if(i%150===0){prog&&prog(i/NS);await tick();if(alive&&!alive())return null;}
  }
  let j=0,best=Infinity;const last=(NS-1)*NA;for(let k=0;k<NA;k++)if(D[last+k]<best){best=D[last+k];j=k;}
  const sum=new Float64Array(NS),cnt=new Uint16Array(NS);let i=NS-1,steps=0,tot=0;
  while(i>=0){sum[i]+=j;cnt[i]++;tot+=cost(i,j);steps++;if(i===0)break;const b=B[i*NA+j];if(b===0){i--;j--;}else if(b===1)i--;else j--;if(j<0)j=0;}
  // how far apart unrelated moments are for this pair (fixed sample: same answer every time)
  let rnd=0,rn=0,seed=12345;const R=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
  for(let x=0;x<4000;x++){const ii=Math.floor(R()*NS),jj=Math.floor(R()*NA);if(Sc.Z[ii]||Au.Z[jj])continue;rnd+=cost(ii,jj);rn++;}
  const base=rn?rnd/rn:1;
  let a=[...sum].map((s,k)=>s/cnt[k]);
  a=a.map((_,k)=>{let s=0,n=0;for(let d=-2;d<=2;d++)if(a[k+d]!==undefined){s+=a[k+d];n++;}return s/n;});
  for(let k=1;k<NS;k++)if(a[k]<a[k-1])a[k]=a[k-1];
  const ctr=ps.N/2/ps.sr;// an analysis frame is centred half a window after its start
  const warp=t=>{const x=Math.max(0,(t+PAD)/dt),k=Math.min(NS-2,Math.floor(x)),f=Math.min(1,x-k);return (a[k]*(1-f)+a[k+1]*f)*dt+ctr;};
  const len=Math.max(0.1,sDur-2*PAD);
  return {warp,dt,avgCost:tot/steps,base,ratio:(tot/steps)/(base||1),span:(warp(len)-warp(0))/len};
}

const fpsOf=ps=>ps.sr/ps.hop,ctrOf=ps=>ps.N/2/ps.sr;
const lvl=(ps,f,m)=>f<0||f>=ps.frames||m<0||m>=88?0:Math.sqrt(ps.bands[f*88+m]);
// snap a note to the nearest clear attack of its pitch (within the alignment's own uncertainty)
function refine(n,ps,win){
  const fps=fpsOf(ps),m=n.midi<40?n.midi-9:n.midi-21;   // low notes: listen to the octave above (low bands have no bins)
  if(m<0||m>=88)return n.start;
  const c=Math.round((n.start-ctrOf(ps))*fps),w=Math.ceil(win*fps),lv=f=>lvl(ps,f,m)+0.5*lvl(ps,f,m+12);
  let best=0,bf=-1,mx=0;for(let f=c-w;f<=c+w;f++){const rise=lv(f)-lv(f-1),wgt=1-Math.abs(f-c)/(w+1)*0.5;if(rise*wgt>best){best=rise*wgt;bf=f;}mx=Math.max(mx,lv(f));}
  return bf>=0&&best>mx*0.25?Math.max(0,(bf*ps.hop+ps.N/2)/ps.sr-0.02):n.start;
}
// a written note the recording does not play at that moment → ❓ (check it against the sheet)
function notHeard(n,ps,written){
  const fps=fpsOf(ps),f0=Math.max(0,Math.floor((n.start-ctrOf(ps))*fps)-1),f1=Math.min(ps.frames-1,f0+Math.ceil(0.3*fps)+1);if(f1<=f0)return false;
  const low=n.midi<40,m=low?n.midi-9:n.midi-21,pw=Math.ceil(0.25*fps);   // low notes: octave above
  let v=0,ref=0,pre=0;const pc=new Float64Array(12);
  for(let f=f0;f<=f1;f++){let mx=0;for(let i=LOW;i<88;i++){const x=lvl(ps,f,i);if(x>mx)mx=x;pc[(i+21)%12]+=x;}ref+=mx;v+=lvl(ps,f,m)+0.5*lvl(ps,f,m+12);}
  for(let f=f0-pw;f<f0;f++)pre+=lvl(ps,f,m)+0.5*lvl(ps,f,m+12);
  const pmax=Math.max(...pc)||1,rises=v/(f1-f0+1)>1.5*pre/pw;   // its own attack is there, even if quiet (soft left hand)
  if(ref>0&&v/ref<0.06&&pc[n.midi%12]/pmax<0.2&&!rises)return true;
  if(low)return false;
  // wrong accidental (the most common reading slip): the semitone next to it is much louder, and nothing is written there
  let me=0,up=0,dn=0;for(let f=f0;f<=f1;f++){me+=lvl(ps,f,m);up+=lvl(ps,f,m+1);dn+=lvl(ps,f,m-1);}
  const near=Math.max(up,dn),k=up>dn?1:-1;
  return me>0&&near>me*2.5&&!(written&&written.has((n.midi+k)+'@'+Math.round(n.start*10)));
}

// saved songs keep which notes are ❓ (written but not heard)
const _unpack=unpackSong;
unpackSong=function(d){const s=_unpack.apply(this,arguments);
  if(d&&Array.isArray(d.uns)&&d.uns.length&&s.notes){const u=new Set(d.uns);for(const n of s.notes)if(u.has(noteKey(n)))n.unsure=true;}
  return s;};
let psCache=null;   // the analysis just made, so opening the synced song does not decode the file again
const _bf=backfillMatch;
backfillMatch=function(blob,my){if(psCache&&song&&psCache.id===song.id){song.ps=psCache.ps;psCache=null;return;}return _bf.apply(this,arguments);};

// practice marks (loop A/B, saved loops, position, deleted notes) follow the notes to their new times
function remapPractice(it,oldN,newN){
  if(!oldN.length||oldN.length!==newN.length)return {};
  const idx=oldN.map((n,i)=>i).sort((a,b)=>oldN[a].start-oldN[b].start),os=idx.map(i=>oldN[i].start);
  const mapT=T=>{if(typeof T!=='number'||!isFinite(T))return T;let lo=0,hi=os.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(os[mid]<T)lo=mid+1;else hi=mid;}
    if(lo>0&&Math.abs(os[lo-1]-T)<Math.abs(os[lo]-T))lo--;const i=idx[lo];return Math.max(0,newN[i].start+(T-oldN[i].start));};
  const out={};
  if(it.pr){const pr=Object.assign({},it.pr);for(const k of['A','B','pos','t'])if(typeof pr[k]==='number')pr[k]=mapT(pr[k]);
    if(Array.isArray(pr.loops))pr.loops=pr.loops.map(l=>Object.assign({},l,{a:mapT(l.a),b:mapT(l.b)}));out.pr=pr;}
  if(Array.isArray(it.del)&&it.del.length){const k2i=new Map(oldN.map((n,i)=>[noteKey(n),i]));out.del=it.del.map(k=>k2i.has(k)?noteKey(newN[k2i.get(k)]):null).filter(Boolean);}
  return out;
}

async function attachRec(f){
  if(!f||!song||!song.id)return;
  const id=song.id,it=lib.items.find(x=>x.id===id);if(!it){toast('קודם צריך שהשיר יישמר ברשימה');return;}
  if(it.fromAudio&&!it.score){toast('לשיר הזה כבר יש הקלטה');return;}
  if(f.size>400e6){toast('הקובץ גדול מדי (עד 400MB)');return;}
  const scoreRows=it.score||it.notes;let usedAlt=false,sc=_unpack({notes:scoreRows,kind:'notes',duration:it.scoreDur||it.duration}).notes.filter(n=>n.ch!==9);
  let oldN=_unpack({notes:it.notes,kind:'notes',duration:it.duration}).notes.filter(n=>n.ch!==9);
  const my=++loadSeq;playing=false;try{stopSrc();}catch(e){}
  $('result').hidden=true;$('sheet')&&($('sheet').hidden=true);busy('קורא את הסאונד מהקובץ…');
  try{
    ensureAc();let dec;
    try{dec=await ac.decodeAudioData(await f.arrayBuffer());}catch(e){throw new Error('לא הצלחתי לקרוא סאונד מהקובץ הזה');}
    if(my!==loadSeq)return;
    if(dec.duration>600)throw new Error('קובץ ארוך מדי (עד 10 דקות)');
    const duration=dec.duration;let mono=await toMono(dec);dec=null;if(my!==loadSeq)return;
    const ps=await analyse(mono,[],duration,my,'מנתח את ההקלטה…');if(!ps)return;
    let store=f;   // a video is kept as its sound only (much smaller)
    if(/^video\//.test(f.type||'')||/\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name||'')){const ab=new AudioBuffer({length:mono.length,numberOfChannels:1,sampleRate:22050});ab.copyToChannel(mono,0);store=wavBlob(ab);}
    mono=null;
    busy('מסנכרן תווים להקלטה… 0%');
    // the sheet has repeats: also try the piece without them (many recordings skip repeats) and keep the closer match
    const alt=it.alt||null;let altSc=alt?_unpack({notes:alt,kind:'notes',duration:0}).notes.filter(n=>n.ch!==9):null;
    const runs=altSc?2:1,prg=k=>p=>my===loadSeq&&busy('מסנכרן תווים להקלטה… '+Math.round((k+p)/runs*100)+'%');
    let al=await align(sc,ps,()=>my===loadSeq,prg(0));if(!al||my!==loadSeq)return;
    if(altSc){const a2=await align(altSc,ps,()=>my===loadSeq,prg(1));if(!a2||my!==loadSeq)return;
      if(a2.ratio<al.ratio-0.02){al=a2;sc=altSc;usedAlt=true;}}
    const refuse=()=>{throw new Error('ההקלטה לא תואמת לתווים (אולי שיר או עיבוד אחר?)');};
    if(al.ratio>0.5||al.span<0.3)refuse();
    const win=Math.max(0.15,1.5*al.dt);
    let notes=sc.map(n=>{const a=al.warp(n.start),b=al.warp(n.start+n.dur);return Object.assign({},n,{start:a,dur:Math.max(0.05,b-a)});});
    notes=notes.map(n=>{const a=refine(n,ps,win),e=n.start+n.dur;return Object.assign({},n,{start:a,dur:Math.max(0.05,e-a)});});
    const packed=packSong({notes,duration,fromAudio:true},it.name),sg=_unpack(packed);
    const written=new Set();for(const n of sg.notes)for(let d=-1;d<=1;d++)written.add(n.midi+'@'+(Math.round(n.start*10)+d));
    const unsSet=new Set(sg.notes.filter(n=>notHeard(n,ps,written)).map(noteKey));
    if(unsSet.size>sg.notes.length*0.2)refuse();
    // squeezed stretches = written but not played (e.g. a skipped repeat): mark them too
    let squeezed=0;sc.forEach((n,i)=>{const sl=(al.warp(n.start+1)-al.warp(n.start-1))/2;if(sl<0.2&&sg.notes[i]){unsSet.add(noteKey(sg.notes[i]));squeezed++;}});
    const uns=[...unsSet],match=matchSegments(ps,sg.notes,duration);
    const patch=Object.assign({notes:packed.notes,duration:packed.duration,fromAudio:true,kind:'notes',match,uns,prefix:'',score:scoreRows,scoreDur:it.scoreDur||it.duration},usedAlt?{}:remapPractice(it,oldN,sg.notes));
    if(patch.notes.length+patch.score.length>230000&&lib.db&&!it._local)toast('השיר גדול: ייתכן שיישמר רק במכשיר הזה');
    const put=await idb('audio','readwrite',st=>st.put(store,id));
    if(put===undefined)throw new Error('אין מספיק מקום במכשיר לשמור את ההקלטה');
    await libUpdate(id,patch);
    if(my!==loadSeq)return;
    $('busy').hidden=true;psCache={id,ps};await libOpen(id);
    const s=matchSummary(match);
    $('rtitle').textContent='🎤 התווים מסונכרנים להקלטה';
    $('rtxt').textContent=(s?'התאמה '+s.pct+'%. ':'')+(uns.length?uns.length+' תווים כתובים שלא שומעים בהקלטה סומנו ❓ לבדיקה. ':'כל התווים נשמעים בהקלטה. ')
      +(usedAlt?'בהקלטה דילגו על החזרות, אז גם התווים בלי חזרות. ':'')+(squeezed>3?'נראה שקטע מהתווים לא נוגן בהקלטה. ':'')+'⚙ ← מה שומעים: הקלטה, כדי לנגן עם המקור.';
    $('rcheck').hidden=!(s&&(s.bad||s.warn));$('result').hidden=false;$('rfix').hidden=false;
  }catch(e){if(my===loadSeq){$('busy').hidden=true;toast(e&&e.message||'הסנכרון נכשל');try{await libOpen(id);}catch(x){}}}
}
window.__attachRec=attachRec;window.__align=align;window.__notHeard=notHeard;

// ---- "fix by the recording": the recording decides ----
// W = the song's tiles (already in the recording's time), Hd = notes transcribed from the recording.
// A tile is kept when the recording plays that note name at that moment; notes the recording plays with no tile are added
// (with the hand of the notes around them); a held tile that the recording strikes again is cut where it is struck again.
function attackAt(midi,t,ps){ // the key's sound clearly starts here (not a long note heard again)
  const fps=fpsOf(ps),m=midi<40?midi-9:midi-21,f=Math.round((t-ctrOf(ps))*fps);
  let a=0;for(let k=f-1;k<=f+2;k++)a=Math.max(a,lvl(ps,k,m));const b=Math.min(lvl(ps,f-2,m),lvl(ps,f-3,m));
  return a>=1.3*b+1e-9;}
function fixNotes(W,Hd,Raw,ps){
  const tol=0.12,near=(a,b)=>Math.abs(a.start-b.start)<=tol,same=(a,b)=>a.midi===b.midi,oct=(a,b)=>Math.abs(a.midi-b.midi)===12;
  const H=Hd.filter(h=>!h.unsure&&(h.vel===undefined||h.vel>=0.25)),R=Raw&&Raw.length?Raw:Hd;
  if(!W.length||!H.length)return null;
  let lo=127,hi=0,t0=Infinity,t1=0;for(const w of W){lo=Math.min(lo,w.midi);hi=Math.max(hi,w.midi);t0=Math.min(t0,w.start);t1=Math.max(t1,w.start+w.dur);}lo-=5;hi+=5;
  const written=ps?new Set(W.flatMap(n=>[-1,0,1].map(d=>n.midi+'@'+(Math.round(n.start*10)+d)))):null;
  const OVER=[12,19,24,28,31];
  // a raw note that is just an overtone (much quieter than a note below it at an overtone interval) does not count as played
  const ghost=r=>R.some(g=>g!==r&&OVER.includes(r.midi-g.midi)&&g.start<=r.start+0.07&&g.start+g.dur>=r.start&&(r.amp||1)<0.35*(g.amp||1));
  const RR=R.filter(r=>!ghost(r));
  const keep=[],removed=[],octOnly=[];
  for(const w0 of W){const w=Object.assign({},w0);
    if(Hd.some(h=>same(h,w)&&near(h,w))||RR.some(h=>same(h,w)&&near(h,w))){keep.push(w);continue;}
    if(RR.some(h=>oct(h,w)&&near(h,w))){keep.push(w);octOnly.push(w);continue;}           // heard only an octave away: keep, ❓
    // the transcriber may miss a quiet note: trust the spectrum, unless the note sits on an overtone of a lower written note (then the spectrum can't tell)
    const onOvertone=W.some(o=>o!==w0&&OVER.includes(w.midi-o.midi)&&o.start<=w.start+0.05&&o.start+o.dur>=w.start);
    // …but if the transcriber did hear the other notes struck with it, it heard that chord: this one is really not there
    const heardWith=W.some(o=>o!==w0&&Math.abs(o.start-w.start)<0.06&&RR.some(h=>(same(h,o)||oct(h,o))&&near(h,o)));
    if(ps&&!onOvertone&&!heardWith&&!notHeard(w,ps,written)){keep.push(w);continue;}
    removed.push(w);}
  const handFor=h=>{const ctx=keep.filter(k=>Math.abs(k.start-h.start)<2),Rr=ctx.filter(k=>k.hand!=='L'),L=ctx.filter(k=>k.hand==='L');
    if(Rr.length&&L.length){const split=(Math.min(...Rr.map(k=>k.midi))+Math.max(...L.map(k=>k.midi)))/2;return h.midi<split?'L':'R';}
    if(Rr.length)return h.midi<Math.min(...Rr.map(k=>k.midi))-7?'L':'R';
    if(L.length)return h.midi>Math.max(...L.map(k=>k.midi))+7?'R':'L';
    return h.midi<60?'L':'R';};
  const added=[];
  for(const h of H){
    if(h.midi<lo||h.midi>hi||h.start<t0-0.5||h.start>t1+0.3)continue;                       // only inside the song
    if(keep.some(k=>(same(k,h)||oct(k,h))&&near(k,h))||added.some(a=>a.midi===h.midi&&near(a,h)))continue;
    const all=keep.concat(added);
    if(all.some(k=>OVER.includes(h.midi-k.midi)&&Math.abs(k.start-h.start)<=0.1)&&!(ps&&attackAt(h.midi,h.start,ps)&&Hd.some(x=>x===h)))continue;   // an overtone that starts with a lower note
    const held=all.filter(k=>k.midi===h.midi&&k.start<h.start-tol&&k.start+k.dur>h.start);
    if(held.length&&ps&&!attackAt(h.midi,h.start,ps))continue;                                // a long note heard in pieces, not struck again
    for(const k of held)k.dur=Math.max(0.05,h.start-k.start-0.02);
    const hand=handFor(h);
    added.push({midi:h.midi,start:h.start,dur:Math.max(0.08,h.dur),hand,track:hand==='L'?1:0,ch:0,vel:0.7});
  }
  const notes=keep.concat(added).sort((a,b)=>a.start-b.start||a.midi-b.midi);
  const last={};for(const n of notes){const p=last[n.midi];if(p&&p.start+p.dur>n.start-0.02)p.dur=Math.max(0.05,n.start-p.start-0.02);last[n.midi]=n;}   // same key never overlaps
  return {notes,removed,added,octOnly};
}
window.__fixNotes=fixNotes;
async function fixByRec(){
  if(!song||!song.id)return;
  const id=song.id,it=lib.items.find(x=>x.id===id);if(!it||!it.score){toast('קודם חבר הקלטה');return;}
  const blob=await idb('audio','readonly',st=>st.get(id));if(!blob){toast('ההקלטה שמורה במכשיר אחר: חבר אותה כאן קודם');return;}
  const my=++loadSeq;playing=false;try{stopSrc();}catch(e){}
  $('result').hidden=true;$('sheet')&&($('sheet').hidden=true);busy('מקשיב להקלטה…');
  try{
    ensureAc();let dec=await ac.decodeAudioData(await blob.arrayBuffer());if(my!==loadSeq)return;
    const duration=dec.duration;let mono=await toMono(dec);dec=null;if(my!==loadSeq)return;
    busy('טוען מנוע זיהוי…');await loadScript('transcribe.js',()=>window.audioToNotes);if(my!==loadSeq)return;
    const raw=await transcribeChunks(mono,my);if(!raw||my!==loadSeq)return;
    const heard=cleanAudioNotes(raw);
    const ps=await analyse(mono,[],duration,my,'בודק התאמה…');mono=null;if(!ps)return;
    const W=_unpack({notes:it.notes,kind:'notes',duration:it.duration}).notes;for(const n of W)n.hand=n.track===1?'L':'R';
    const r=fixNotes(W,heard,raw,ps);
    if(!r)throw new Error('לא שמעתי תווים בהקלטה');
    if(r.removed.length>W.length*0.4||r.added.length>W.length*0.6)throw new Error('ההקלטה שונה מדי מהתווים, לא שיניתי כלום');
    const packed=packSong({notes:r.notes,duration,fromAudio:true},it.name),sg=_unpack(packed);
    const oc=new Set(r.octOnly.map(n=>n.midi+'@'+n.start.toFixed(2)));
    const uns=sg.notes.filter(n=>[...oc].some(k=>{const [m,t]=k.split('@');return +m===n.midi&&Math.abs(+t-n.start)<0.01;})).map(noteKey);
    const match=matchSegments(ps,sg.notes,duration);
    await libUpdate(id,{notes:packed.notes,match,uns,prefix:it.prefix||it.notes,prefixUns:it.prefix?(it.prefixUns||[]):(it.uns||[]),prefixMatch:it.prefix?(it.prefixMatch||null):(it.match||null)});
    if(my!==loadSeq)return;
    $('busy').hidden=true;psCache={id,ps};await libOpen(id);
    const s=matchSummary(match);
    $('rtitle').textContent='🔧 תוקן לפי ההקלטה';
    $('rtxt').textContent=(r.removed.length?'הוסרו '+r.removed.length+' אריחים שלא מנגנים בהקלטה. ':'')+(r.added.length?'נוספו '+r.added.length+' נקישות שמנגנים בהקלטה. ':'')
      +(uns.length?uns.length+' תווים נשמעים באוקטבה אחרת: סומנו ❓. ':'')+(!r.removed.length&&!r.added.length?'הכל כבר תאם להקלטה. ':'')+(s?'התאמה '+s.pct+'%. ':'')+'⚙ ← ↩ בטל תיקון, להחזיר.';
    $('rcheck').hidden=!(s&&(s.bad||s.warn));$('result').hidden=false;$('rfix').hidden=true;
  }catch(e){if(my===loadSeq){$('busy').hidden=true;toast(e&&e.message||'התיקון נכשל');try{await libOpen(id);}catch(x){}}}
}
async function undoFix(){
  const id=song&&song.id,it=id&&lib.items.find(x=>x.id===id);if(!it||!it.prefix)return;
  await libUpdate(id,{notes:it.prefix,uns:it.prefixUns||[],match:it.prefixMatch||it.match,prefix:'',prefixUns:[],prefixMatch:null});
  await libOpen(id);toast('↩ חזרו האריחים לפי התווים');
}
window.__fixByRec=fixByRec;

// ---- UI: a picker for the recording, a button on the result card, a row in ⚙ ----
const pick=document.createElement('input');pick.type='file';pick.id='recfile';pick.accept='audio/*,video/*';pick.hidden=true;document.body.append(pick);
pick.onchange=e=>{const f=e.target.files[0];e.target.value='';attachRec(f);};
const canAttach=()=>{if(!song||!song.id||song.ex||document.body.classList.contains('exmode'))return false;const it=lib.items.find(x=>x.id===song.id);return !!it&&(!it.fromAudio||!!it.score);};
const rb=document.createElement('button');rb.id='rrec';rb.textContent='🎤 חבר הקלטה';rb.hidden=true;rb.onclick=()=>pick.click();
const rf=document.createElement('button');rf.id='rfix';rf.textContent='🔧 תקן לפי ההקלטה';rf.hidden=true;rf.onclick=()=>fixByRec();
const rrow=$('rgo')&&$('rgo').parentNode;if(rrow){rrow.insertBefore(rb,$('rgo'));rrow.insertBefore(rf,$('rgo'));}
const row=document.createElement('div');row.className='srow';row.id='rowrec';
row.innerHTML='<div class="lb">הקלטה מקורית<small>אודיו או סרטון: התווים יזוזו לפי הביצוע. 🔧 תקן = ההקלטה קובעת: מוחק מה שלא מנגנים ומוסיף מה שכן</small></div>';
const btn=document.createElement('button');btn.id='recbtn';btn.style.cssText='min-height:44px;border-radius:10px';btn.onclick=()=>{const sh=$('sheet');if(sh)sh.hidden=true;pick.click();};
const fixb=document.createElement('button');fixb.id='fixbtn';fixb.style.cssText='min-height:44px;border-radius:10px;margin-inline-start:6px';
fixb.onclick=()=>{const sh=$('sheet');if(sh)sh.hidden=true;const it=song&&lib.items.find(x=>x.id===song.id);(it&&it.prefix?undoFix:fixByRec)();};
row.append(btn,fixb);const anchor=$('rowver')||$('rowhear')||$('connrow');if(anchor)anchor.after(row);
function refresh(){const ok=canAttach();row.hidden=!ok;rb.hidden=!ok||!!(song&&song.url);
  const it=ok&&lib.items.find(x=>x.id===song.id),synced=!!(it&&it.score);
  if(ok)btn.textContent=synced?'🎤 החלף':'🎤 חבר';
  fixb.hidden=!synced;fixb.textContent=it&&it.prefix?'↩ בטל תיקון':'🔧 תקן';
  if(!synced||(it&&it.prefix))rf.hidden=true;}
const _ui=ui;ui=function(){const r=_ui.apply(this,arguments);try{refresh();}catch(e){}return r;};
})();
