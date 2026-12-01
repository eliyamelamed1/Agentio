// Sheet music PDF → falling tiles. Each page is cut into systems (lines of music), Claude reads them,
// and the notes come back per staff: top staff = right hand, bottom staff = left hand.
(()=>{
const $=id=>document.getElementById(id);
const fi=$('file');if(fi&&!/pdf/.test(fi.accept))fi.accept+=',.pdf,application/pdf';
const isPdfFile=f=>!!f&&(/\.pdf$/i.test(f.name||'')||f.type==='application/pdf');

let pdfjs=null;
async function getPdfjs(){
  if(!pdfjs){pdfjs=await import(new URL('pdf.min.mjs',location.href).href);
    pdfjs.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',location.href).href;}
  return pdfjs;
}

// ---- find the systems on a rendered page ----
// staff lines = rows with a long horizontal dark run; 5 evenly spaced lines = a staff;
// staves joined by a vertical bar line at their left edge = one system (piano: 2, voice+piano: 3, lead sheet: 1)
const DARK=600;
function deskew(cv){ // phone scans are often a little tilted: find the angle that makes rows sharpest and rotate back
  const w=600,h=Math.round(cv.height*w/cv.width),t=document.createElement('canvas');t.width=w;t.height=h;
  t.getContext('2d').drawImage(cv,0,0,w,h);const d=t.getContext('2d').getImageData(0,0,w,h).data,pts=[];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const o=(y*w+x)*4;if(d[o]+d[o+1]+d[o+2]<DARK)pts.push(x,y);}
  t.width=t.height=0;if(pts.length<200)return cv;
  let best=0,bs=-1;
  for(let a=-2;a<=2.0001;a+=0.1){const tg=Math.tan(a*Math.PI/180),hist=new Float64Array(h+w);
    for(let i=0;i<pts.length;i+=2){const yy=Math.round(pts[i+1]-pts[i]*tg+w*0.05);if(yy>=0&&yy<hist.length)hist[yy]++;}
    let sc=0;for(const v of hist)sc+=v*v;if(sc>bs){bs=sc;best=a;}}
  if(Math.abs(best)<0.15)return cv;
  const r=document.createElement('canvas');r.width=cv.width;r.height=cv.height;const x=r.getContext('2d');
  x.fillStyle='#fff';x.fillRect(0,0,r.width,r.height);x.translate(r.width/2,r.height/2);x.rotate(-best*Math.PI/180);x.drawImage(cv,-cv.width/2,-cv.height/2);x.setTransform(1,0,0,1,0,0);
  return r;
}
function findSystems(cv){
  const W=cv.width,H=cv.height,d=cv.getContext('2d').getImageData(0,0,W,H).data;
  const dark=(x,y)=>{const o=(y*W+x)*4;return d[o]+d[o+1]+d[o+2]<DARK;};
  const longRun=new Int32Array(H),runL=new Int32Array(H);
  for(let y=0;y<H;y++){let run=0,best=0,bl=0,o=y*W*4;
    for(let x=0;x<W;x++,o+=4){if(d[o]+d[o+1]+d[o+2]<DARK){run++;if(run>best){best=run;bl=x-run+1;}}else run=0;}
    longRun[y]=best;runL[y]=bl;}
  const minRun=W*0.06,lines=[];
  for(let y=0;y<H;y++)if(longRun[y]>=minRun){const l=lines[lines.length-1];if(l&&y-l.y1<=1)l.y1=y;else lines.push({y0:y,y1:y,x:runL[y]});}
  const mids=lines.map(l=>(l.y0+l.y1)/2),staves=[];
  for(let i=0;i+4<mids.length;){
    const g=[1,2,3,4].map(k=>mids[i+k]-mids[i+k-1]),avg=g.reduce((a,b)=>a+b)/4;
    if(avg>3&&g.every(x=>Math.abs(x-avg)<=Math.max(2,avg*0.25))){staves.push({top:mids[i],bot:mids[i+4],sp:avg,x:Math.min(...lines.slice(i,i+5).map(l=>l.x))});i+=5;}else i++;
  }
  if(!staves.length)return [{y0:0,y1:H,staves:0}];
  // is staff i joined to staff i+1 by a vertical line near their left edge?
  const joined=i=>{const a=staves[i],b=staves[i+1],y0=Math.ceil(a.bot)+2,y1=Math.floor(b.top)-2;if(y1<=y0)return true;
    const lx=Math.max(0,Math.min(a.x,b.x)-6),rx=Math.min(W-1,Math.max(a.x,b.x)+Math.round(a.sp*3));
    for(let x=lx;x<=rx;x++){let n=0;for(let y=y0;y<=y1;y++)if(dark(x,y))n++;if(n>=(y1-y0+1)*0.92)return true;}return false;};
  const link=staves.slice(0,-1).map((_,i)=>joined(i));
  let groups=[];
  if(link.some(Boolean)){let g=[staves[0]];for(let i=1;i<staves.length;i++){if(link[i-1])g.push(staves[i]);else{groups.push(g);g=[staves[i]];}}groups.push(g);}
  else{ // no bar lines found: pair staves only when the gaps alternate small/large (piano), else one staff per line
    const gap=staves.slice(1).map((s,i)=>s.top-staves[i].bot),ev=gap.filter((_,i)=>i%2===0),od=gap.filter((_,i)=>i%2===1);
    const mean=a=>a.length?a.reduce((x,y)=>x+y)/a.length:0;
    const pair=staves.length%2===0&&staves.length>=2&&(!od.length||mean(ev)<mean(od)*0.75);
    for(let i=0;i<staves.length;i+=pair?2:1)groups.push(staves.slice(i,i+(pair?2:1)));}
  const sys=groups.map(g=>({top:g[0].top,bot:g[g.length-1].bot,sp:g[0].sp,staves:g.length,sts:g.map(x=>[x.top,x.bot])}));
  return sys.map((s,i)=>{const pad=s.sp*4.5,prev=sys[i-1],next=sys[i+1];
    const y0=Math.max(0,prev?Math.max(s.top-pad,(prev.bot+s.top)/2):s.top-pad*1.6);
    const y1=Math.min(H,next?Math.min(s.bot+pad,(s.bot+next.top)/2):s.bot+pad*1.5);
    return {y0:Math.round(y0),y1:Math.round(y1),staves:s.staves,sts:s.sts};});
}
// x of the bar line closest to the middle of the system (a full-height line through every staff), or -1
function barNearMid(cv,sts){
  const W=cv.width,y0=Math.floor(sts[0][0]),y1=Math.ceil(sts[sts.length-1][1]),d=cv.getContext('2d').getImageData(0,y0,W,y1-y0+1).data,H=y1-y0+1;
  const dark=(x,y)=>{const o=((y-y0)*W+x)*4;return d[o]+d[o+1]+d[o+2]<600;};
  let L=W,R=0;{const y=Math.round(sts[0][0]);for(let x=0;x<W;x++)if(dark(x,y)){L=Math.min(L,x);R=Math.max(R,x);}}
  if(R-L<W*0.5)return -1;
  const mid=(L+R)/2;let best=-1;
  for(let x=Math.round(L+(R-L)*0.3);x<=L+(R-L)*0.7;x++){
    const full=sts.every(([a,b])=>{let n=0,t=0;for(let y=Math.ceil(a);y<=Math.floor(b);y++){t++;if(dark(x,y))n++;}return t>0&&n/t>=0.97;});
    if(full&&(best<0||Math.abs(x-mid)<Math.abs(best-mid)))best=x;}
  return best;
}
function crop(cv,y0,y1,x0,x1){x0=x0||0;x1=x1||cv.width;const c=document.createElement('canvas');c.width=x1-x0;c.height=y1-y0;
  const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(cv,x0,y0,x1-x0,y1-y0,0,0,x1-x0,y1-y0);
  return new Promise(r=>c.toBlob(b=>{c.width=c.height=0;r(b);},'image/png'));}

const MAXP=12;
async function pdfToStrips(buf,onPage,alive){
  const pj=await getPdfjs(),doc=await pj.getDocument({data:new Uint8Array(buf)}).promise,out=[];
  try{const N=Math.min(doc.numPages,MAXP);
    for(let p=1;p<=N;p++){if(alive&&!alive())return null;onPage&&onPage(p,N);
      const pg=await doc.getPage(p),v1=pg.getViewport({scale:1}),sc=2600/v1.width,vp=pg.getViewport({scale:sc});
      let cv=document.createElement('canvas');cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
      const cx=cv.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,cv.width,cv.height);
      await pg.render({canvasContext:cx,viewport:vp}).promise;pg.cleanup();
      const r=deskew(cv);if(r!==cv){cv.width=cv.height=0;cv=r;}
      for(const s of findSystems(cv)){
        // a long system is read in two halves (each twice as large for Claude), cut at the bar line nearest the middle
        const bx=s.sts?barNearMid(cv,s.sts):-1;
        if(bx>0){out.push({page:p,staves:s.staves,half:1,blob:await crop(cv,s.y0,s.y1,0,bx+6)});out.push({page:p,staves:s.staves,half:2,blob:await crop(cv,s.y0,s.y1,bx-6,cv.width)});}
        else out.push({page:p,staves:s.staves,blob:await crop(cv,s.y0,s.y1)});}
      cv.width=cv.height=0;}
    return {strips:out,pages:doc.numPages};
  }finally{try{await doc.destroy();}catch(e){}}
}

// ---- ask Claude ----
const PROMPT=(ctx,staves)=>`You read piano sheet music. The ${staves.length} image(s) are consecutive systems (lines) of one score, in reading order${ctx.first?', starting at the beginning of the piece':''}. Staves per image (detected, may be off): ${staves.map((n,i)=>'image '+(i+1)+': '+(n.staves||'?')+(n.half===1?', LEFT half of a system':n.half===2?', RIGHT half of the same system (continues the previous image: same clefs, key and time; it may show no clef)':'')).join(', ')}.
In a 2-staff piano system the TOP staff is the RIGHT hand ("R") and the BOTTOM staff is the LEFT hand ("L"). In a 3-staff system the top staff is a vocal line: skip it and use the two piano staves below. A single staff is one melody line: use "R" (treble clef) or "L" (bass clef).
${ctx.first?'':`Context from the systems before these: key ${ctx.key}, time ${ctx.time}, tempo ${ctx.bpm} quarter notes per minute, ${ctx.count} measures so far. If the first measure here continues a tie from the previous system, do NOT repeat the tied note.`}
Transcribe EVERY note of every measure.
- Pitch in scientific notation with the accidental actually sounding: apply the key signature, accidentals (they last to the end of the measure) and clef changes. Middle C = C4. Examples: "F#4", "Bb2", "C5".
- "b" = beat where the note starts, in quarter notes from the start of its measure (0, 0.5, 1, 1.5…; triplet eighths 0, 0.333, 0.667). "d" = length in quarter notes (dotted half = 3, eighth = 0.5).
- Notes tied across beats or bar lines: write ONE note with the full length, in the measure where it starts.
- A chord = several notes with the same "b". Skip rests, grace notes, ornaments, lyrics, fingering and chord symbols.
- Check each staff: notes + rests must fill the measure.
- Mark repeats: "rs":true on a measure that starts with a repeat sign |:, "re":true on one that ends with :|, "e":[1] / "e":[2] (or [1,2]) on 1st/2nd ending measures.
- Jumps: "segno":true where the segno sign is, "coda":true on the measure starting the Coda, "dc":true / "ds":true on the measure ending with D.C. / D.S., "fine":true on the measure marked Fine, "tocoda":true on the measure marked To Coda.
- A pickup (anacrusis) first measure: "pk":true, and give "b" as if the measure were complete (a 1-beat pickup in 4/4 starts at b=3).
Reply with ONLY this JSON (no other text):
{"key":"G","time":"4/4","bpm":90,"measures":[{"n":[["R","B4",0,1],["R","D5",1,1],["L","G2",0,2]]},{"rs":true,"time":"3/4","key":"D","n":[...]}]}
"key","time","bpm" = the values at the START of these images (bpm from a tempo mark, else ${ctx.bpm||'a typical tempo for the style'}). Put "time"/"bpm"/"key" inside a measure only where they change. One object per measure, in order, across all images.`;

const ERR={not_granted:'צריך לאשר ל־Claude לקרוא את הקובץ',sampling_disabled:'Claude לא זמין בחשבון הזה',rate_limited:'יותר מדי בקשות, נסה שוב בעוד כמה דקות',
  session_expired:'צריך להתחבר שוב ל־Claude',image_rejected:'עמוד לא נקרא, נסה PDF אחר',refused:'Claude לא קרא את הקובץ',invalid_json:'Claude לא החזיר תווים קריאים, נסה שוב',
  images_unavailable:'קריאת תמונות לא זמינה כאן',not_declared:'הקריאה לא מופעלת באפליקציה'};

const NOTE={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
function toMidi(s){const m=/^([A-Ga-g])(##|bb|--|#|b|x|n|-|♯|♭|𝄪|𝄫|♮)?(-?\d)$/.exec(String(s).replace(/\s+/g,''));if(!m)return null;
  const acc={'#':1,'♯':1,'##':2,x:2,'𝄪':2,b:-1,'-':-1,'♭':-1,bb:-2,'--':-2,'𝄫':-2,n:0,'♮':0}[m[2]||'n']||0;return 12*(+m[3]+1)+NOTE[m[1].toUpperCase()]+acc;}
const tsLen=t=>{const m=/^(\d+)\/(\d+)$/.exec(t||'');return m?(+m[1])*4/(+m[2]):4;};

// play order: repeats with numbered endings, then D.C./D.S. al Fine / al Coda (no repeats after the jump, last ending)
function playOrder(ms){
  const n=ms.length,E=ms.map(m=>m.e==null?[]:[].concat(m.e).map(Number).filter(x=>x>0));
  const runMax=new Array(n).fill(0);
  for(let i=0;i<n;){if(!E[i].length){i++;continue;}let j=i,mx=0;while(j<n&&E[j].length){mx=Math.max(mx,...E[j]);j++;}for(let k=i;k<j;k++)runMax[k]=mx;i=j;}
  const segno=Math.max(0,ms.findIndex(m=>m.segno)),coda=ms.findIndex(m=>m.coda);
  const seq=[],done=new Map();let i=0,start=0,pass=1,inBlock=false,jumped=false,guard=0;
  while(i<n&&guard++<5000){const m=ms[i],e=E[i];
    if(pass>1&&!e.length&&i>0&&E[i-1].length){pass=1;inBlock=false;start=i;}   // left the endings
    if(m.rs&&!inBlock){start=i;inBlock=true;}
    if(e.length&&!e.includes(jumped?runMax[i]:pass)){i++;continue;}
    seq.push(m);
    if(jumped&&m.fine)break;
    if(jumped&&m.tocoda&&coda>i){i=coda;continue;}
    if(m.re&&!jumped){const c=done.get(start)||0,mx=Math.max(runMax[i],i+1<n?runMax[i+1]:0),times=mx>1?mx-1:1;
      if(c<times){done.set(start,c+1);pass=c+2;i=start;continue;}}
    if(m.re&&!e.length){pass=1;inBlock=false;start=i+1;}
    if((m.dc||m.ds)&&!jumped){jumped=true;pass=1;inBlock=false;i=m.ds?segno:0;start=i;continue;}
    i++;}
  return seq;
}
function toSong(ms,bpm0,time0){
  let t=0,bpm=bpm0||90,time=time0||'4/4';const notes=[];
  ms=ms.filter(m=>m&&typeof m==='object').map(m=>{if(m.time)time=m.time;if(+m.bpm>20)bpm=+m.bpm;return Object.assign({},m,{_ts:time,_bpm:bpm});});// tempo/meter by written position
  playOrder(ms).forEach((m,k)=>{
    if(m.pk&&k>0)return;                       // a pickup is played once
    const q=60/m._bpm,ns=Array.isArray(m.n)?m.n.filter(x=>Array.isArray(x)):[];
    let len=tsLen(m._ts),off=0;
    if(m.pk){const b0=ns.reduce((a,x)=>Math.min(a,+x[2]>=0?+x[2]:a),len);if(b0<len)off=b0;len-=off;}
    for(const x of ns){const midi=toMidi(x[1]),b=+x[2]-off,d=+x[3];
      if(midi===null||!(midi>=21&&midi<=108)||!(b>=0)||!(d>0))continue;
      notes.push({midi,start:t+b*q,dur:Math.max(0.05,d*q*0.97),track:/^l/i.test(String(x[0]))?1:0,ch:0,vel:0.7});}
    t+=len*q;});
  notes.sort((a,b)=>a.start-b.start||a.midi-b.midi);
  return {notes,duration:notes.reduce((m,n)=>Math.max(m,n.start+n.dur),0)};
}
window.__pdfToSong=toSong;window.__findSystems=findSystems;window.__deskew=deskew;window.__pdfToStrips=pdfToStrips;window.__pdfPrompt=PROMPT;

async function readPdf(f){
  $('herr').textContent='';
  const my=++loadSeq;playing=false;try{stopSrc();}catch(e){}
  const name=(f.name||'תווים').replace(/\.pdf$/i,'');
  let sample=null;
  try{sample=window.claude&&typeof claude.use==='function'?await claude.use('sample'):null;}
  catch(e){if(my===loadSeq)fail(ERR[e&&e.code]||'קריאת PDF לא זמינה כאן');return;}
  if(my!==loadSeq)return;
  if(!sample){fail('קריאת PDF עובדת רק כשהנגן פתוח בתוך Claude');return;}
  const lim=await sample.limits().catch(()=>null);
  if(!lim||!lim.images){fail('קריאת תמונות לא זמינה כאן');return;}
  show('player');$('ptitle').textContent=name;busy('פותח את ה־PDF…');
  let strips,pages=0;
  try{const buf=await f.arrayBuffer();const r=await pdfToStrips(buf,(p,n)=>my===loadSeq&&busy('מכין עמוד '+p+' מ־'+n+'…'),()=>my===loadSeq);
    if(!r||my!==loadSeq)return;strips=r.strips;pages=r.pages;}
  catch(e){if(my===loadSeq)fail('לא הצלחתי לפתוח את ה־PDF: '+(e&&e.message||e));return;}
  if(my!==loadSeq)return;
  if(!strips.length){fail('לא מצאתי תווים ב־PDF');return;}
  const per=Math.max(1,Math.min(6,lim.images.maxCount||4)),ms=[];let ctx={first:true,key:'C',time:'4/4',bpm:0,count:0},bpm0=0,time0='',curTime='4/4',curBpm=0;
  const nSys=strips.filter(x=>x.half!==2).length;let sysDone=0;
  for(let i=0,n;i<strips.length;i+=n){
    n=Math.min(per,strips.length-i);if(n>1&&strips[i+n-1].half===1)n--;   // keep both halves of a line in one call
    const part=strips.slice(i,i+n),k=part.filter(x=>x.half!==2).length,from=sysDone+1,to=sysDone+k;sysDone+=k;
    const lbl='קורא תווים · שורות '+from+(to>from?'–'+to:'')+' מתוך '+nSys;busy(lbl+'…');
    const ctl=new AbortController(),watch=setInterval(()=>{if(my!==loadSeq)ctl.abort();},300);
    let r;
    try{r=await sample.json(PROMPT(ctx,part),{images:part.map(s=>s.blob),modelTier:'complex',signal:ctl.signal,
        onText:({text})=>{if(my===loadSeq)busy(lbl+' · '+((text.match(/"n"\s*:/g)||[]).length)+' תיבות');}});}
    catch(e){clearInterval(watch);if(my!==loadSeq)return;fail('קריאת התווים נכשלה: '+(ERR[e&&e.code]||e&&e.message||'שגיאה'));return;}
    clearInterval(watch);if(my!==loadSeq)return;
    if(!r||typeof r!=='object'||!Array.isArray(r.measures)){fail(ERR.invalid_json);return;}
    const got=r.measures.filter(m=>m&&typeof m==='object');
    if(!got.length){fail('Claude לא מצא תווים בשורות '+from+'–'+to+', נסה שוב');return;}
    if(!ctx.first&&got[0]){if(r.time&&r.time!==curTime&&!got[0].time)got[0].time=r.time;if(+r.bpm>20&&+r.bpm!==curBpm&&!got[0].bpm)got[0].bpm=+r.bpm;}
    if(ctx.first){bpm0=+r.bpm||0;time0=r.time||'';curTime=time0||'4/4';curBpm=bpm0;}
    let key=r.key||ctx.key;
    for(const m of got){ms.push(m);if(m.time)curTime=m.time;if(+m.bpm>20)curBpm=+m.bpm;if(m.key)key=m.key;}
    ctx={first:false,key,time:curTime,bpm:curBpm||90,count:ms.length};
  }
  const sg=toSong(ms,bpm0||ctx.bpm,time0||ctx.time);
  if(!sg.notes.length){fail('לא זוהו תווים ב־PDF');return;}
  try{const packed=packSong(sg,name),s2=unpackSong(packed);// the same piece played without its repeats (many recordings skip them): kept so a recording can be matched to either
    const hasRep=ms.some(m=>m.rs||m.re||m.e!=null||m.dc||m.ds);let extra={};
    if(hasRep){const E=m=>m.e==null?[]:[].concat(m.e).map(Number);const plain=ms.filter(m=>{const e=E(m);return !(e.length&&!e.includes(Math.max(...ms.map(x=>Math.max(0,...E(x))))));})
      .map(m=>Object.assign({},m,{rs:false,re:false,e:null,dc:false,ds:false}));extra={alt:packSong(toSong(plain,bpm0||ctx.bpm,time0||ctx.time),name).notes};}
    const id=await libSave(packed,null,extra);if(my!==loadSeq)return;
    $('busy').hidden=true;load(s2,withSaved(s2,id)||name,id);
    $('rtitle').textContent='זוהו '+sg.notes.length+' תווים ב־'+ms.length+' תיבות';
    $('rtxt').textContent='יד ימין = מפתח עליון, יד שמאל = מפתח תחתון. כדאי להאזין ולבדוק מול התווים.'+(pages>MAXP?' נקראו '+MAXP+' עמודים ראשונים מתוך '+pages+'.':'');
    $('rcheck').hidden=true;$('result').hidden=false;}
  catch(e){fail('לא הצלחתי לשמור: '+(e&&e.message||e));}
}
window.__readPdf=readPdf;

const orig=readFile;
readFile=function(f){if(isPdfFile(f))return readPdf(f);return orig.apply(this,arguments);};
})();
