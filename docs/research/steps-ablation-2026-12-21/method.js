const fs=require('fs'),path=require('path'),cp=require('child_process'),os=require('os');const {chromium}=require('playwright');
const ROOT=process.env.KIT||process.cwd();
const SLICE=JSON.parse(fs.readFileSync('slice.json','utf8'));const SIDES=(process.env.SIDES||'plain,kit').split(',');const LIMIT=Number(process.env.LIMIT||4);const OUT=process.env.OUT||'out';
const TOOLS='Read,Edit,Write,Grep,Glob,Agent,Skill,TodoWrite,Bash(node:*),Bash(npm:*),Bash(git:*),Bash(ls:*),Bash(cat:*),Bash(cd:*),Bash(mkdir:*)';
const HOME=fs.mkdtempSync(path.join(os.tmpdir(),'h-'));
const sh=(f,a,o)=>new Promise(r=>{const c=cp.spawn(f,a,Object.assign({env:process.env},o));let so='',se='';c.stdout.on('data',d=>so+=d);c.stderr.on('data',d=>se+=d);const t=setTimeout(()=>c.kill('SIGKILL'),(o&&o.timeout)||1500000);c.on('close',code=>{clearTimeout(t);r({code,so,se})});if(o&&o.input){c.stdin.write(o.input);c.stdin.end()}});
const suffix='\n\nDeliver the result as one self-contained file index.html in this folder (inline CSS and JS, no external resources, no build step). Test it.';
async function claude(d,prompt,resume,model,extra){const a=['-p',prompt,'--model',model||'haiku','--output-format','json','--allowedTools',TOOLS,'--setting-sources','project,local','--strict-mcp-config','--max-turns','120','--max-budget-usd','2'].concat(resume?['--resume',resume]:[]).concat(extra||[]);
 const t=Date.now();const r=await sh('claude',a,{cwd:d,timeout:1500000});let j={};try{j=JSON.parse(r.so)}catch(e){j={error:(r.se||r.so).slice(0,200)}}return {secs:(Date.now()-t)/1000,j};}
async function gen(task,side){const d=fs.mkdtempSync(path.join(os.tmpdir(),'ab-'+task.index+'-'+side+'-'));fs.writeFileSync(path.join(d,'package.json'),'{"name":"app","version":"1.0.0"}');
 const g=(...a)=>cp.spawnSync('git',['-c','user.email=e@x','-c','user.name=e'].concat(a),{cwd:d});g('init','-q');g('add','-A');g('commit','-qm','s');
 if(side.startsWith('kit')){cp.spawnSync('node',[path.join(ROOT,'install.js'),d],{env:Object.assign({},process.env,{HOME})});
  const sk=path.join(d,'.claude','skills','flow','SKILL.md');let t=fs.readFileSync(sk,'utf8');const L=t.split('\n');
  const iRev=L.findIndex(l=>l.startsWith('- Before `done`, tier 2 only: spawn `codebase-owner`'));const iNo=L.findIndex(l=>l.startsWith('Tier 0 and 1: no reviewer')||l.includes('Tier 0 and 1: no reviewer'));
  if(iRev<0)throw new Error('skill line not found');
  if(side==='kit-review'){L[iRev]=L[iRev].replace('tier 2 only','every tier');t=L.join('\n').replace(/ ?Tier 0 and 1: no reviewer; run the changed tests and read your own diff once\./,'');}
  else if(side==='kit-norev'){L.splice(iRev,1);t=L.join('\n').replace(/ ?Tier 0 and 1: no reviewer; run the changed tests and read your own diff once\./,' Run the changed tests and read your own diff once.');}
  fs.writeFileSync(sk,t);}
 const q=task.question.replace(/^You are a code expert\.[^\n]*?responses\.\s*/,'')+suffix;let secs=0,j,r,calls=0;
 if(side.startsWith('kit')){r=await claude(d,'/flow '+q);secs+=r.secs;j=r.j;calls++;for(let k=0;k<3&&j.session_id;k++){r=await claude(d,'go',j.session_id);secs+=r.secs;j=r.j;calls++;if(!/not approved|\?\s*$/.test(String(j.result||'').slice(-200)))break;}}
 else{r=await claude(d,q);secs=r.secs;j=r.j;calls=1;}
 const u=j.usage||{};return {dir:d,secs:Math.round(secs),calls,cost:+(j.total_cost_usd||0).toFixed(4),tokens:(u.input_tokens||0)+(u.output_tokens||0)+(u.cache_read_input_tokens||0)+(u.cache_creation_input_tokens||0),models:Object.fromEntries(Object.entries(j.modelUsage||{}).map(([m,x])=>[m.replace('claude-',''),+x.costUSD.toFixed(4)])),err:j.error};}
async function shoot(b,d,tag){const f=path.join(d,'index.html');if(!fs.existsSync(f))return {shots:[],errors:['no index.html']};fs.mkdirSync(path.join(OUT,'shots'),{recursive:true});const errors=[];const shots=[];
 const ctx=await b.newContext({viewport:{width:1100,height:760}});const pg=await ctx.newPage();pg.on('pageerror',e=>errors.push(String(e).slice(0,100)));
 try{await pg.goto('file://'+f,{waitUntil:'load',timeout:20000});await pg.waitForTimeout(800);
  const snap=async n=>{const p=path.join(OUT,'shots',tag+'-'+n+'.png');await pg.screenshot({path:p});shots.push(p)};
  await snap('t0');await pg.keyboard.press('Enter');await pg.keyboard.press('Space');for(const k of ['ArrowRight','ArrowUp','ArrowLeft','ArrowDown']){await pg.keyboard.press(k);await pg.waitForTimeout(250)}
  await pg.mouse.click(550,380);await pg.waitForTimeout(1500);await snap('t1');await pg.keyboard.press('ArrowRight');await pg.mouse.click(300,300);await pg.waitForTimeout(3500);await snap('t2');}catch(e){errors.push('FAIL '+String(e).slice(0,100))}
 await ctx.close();return {shots,errors};}
async function judge(task,side,d,shots,tag){if(!shots.length)return {total:0,items:[],note:'no output'};const code=fs.readFileSync(path.join(d,'index.html'),'utf8').slice(0,60000);
 let cl=[];try{cl=JSON.parse(task.checklist.replace(/'/g,'"'))}catch(e){cl=eval(task.checklist)}
 const prompt='You are a strict, impartial judge of a generated web artifact. The user request:\n"""\n'+task.question.slice(0,3000)+'\n"""\nThree screenshots of the running page (at load, after some key presses and clicks, and 3 seconds later) are at:\n'+shots.join('\n')+'\nLook at all three with the Read tool. The code (may be truncated) follows.\n```html\n'+code+'\n```\nScore each checklist item from 0 to 10 following its own description:\n'+cl.map(c=>c.id+'. '+c.title+' -- '+c.description).join('\n')+'\nReply with ONLY a JSON object: {"scores":[n,...in checklist order],"notes":"one short sentence"}.';
 const r=await claude(path.dirname(shots[0]),prompt,null,'sonnet',['--allowedTools','Read']);let o={};try{const m=/\{[\s\S]*\}/.exec(String(r.j.result||''));o=JSON.parse(m[0])}catch(e){o={scores:[],notes:'judge parse failed'}}
 const sc=(o.scores||[]).map(Number).filter(Number.isFinite);return {total:sc.length?Math.round(sc.reduce((a,b)=>a+b,0)/(10*cl.length)*1000)/10:null,items:sc,notes:o.notes,judgeCost:+(r.j.total_cost_usd||0).toFixed(4)};}


const ADV=fs.readFileSync(path.join(ROOT,'src/team/roles/user-advocate.md'),'utf8').replace(/^---[\s\S]*?---\n/,'');
function copyDir(a){const b=fs.mkdtempSync(a+'-v-');fs.cpSync(a,b,{recursive:true,filter:p=>!p.includes('/node_modules/')});const nm=path.join(a,'node_modules');if(fs.existsSync(nm))fs.symlinkSync(nm,path.join(b,'node_modules'));return b;}
const strip=(t)=>t.question.replace(/^You are a code expert\.[^\n]*?responses\.\s*/,'');
const PW='Playwright and Chromium are installed: in a node script, require("playwright") and chromium.launch() need no options; open file://'+'<this folder>/index.html.';
async function resultRun(task,dir){const r=await claude(dir,'Run the result you built in this folder and look at what it does before you call it done. '+PW.replace('<this folder>',dir)+' Take screenshots at 1280 and 390 px wide, press the keys and click what the task says the user does, read the screenshots, and fix what is wrong or missing against the task:\n"""\n'+strip(task).slice(0,3000)+'\n"""\nKeep index.html one self-contained file.');return {cost:+(r.j.total_cost_usd||0).toFixed(4),secs:Math.round(r.secs),note:String(r.j.result||'').slice(-600)};}
async function advocate(task,dir){const r=await claude(dir,ADV+'\n\n---\nYou are this role now. Use the page index.html in this folder as its users would, against the task it was built for:\n"""\n'+strip(task).slice(0,3000)+'\n"""\n'+PW.replace('<this folder>',dir)+' Report what a user would find broken, confusing or missing, one line each, most important first. End with exactly one line: VERDICT: ISSUES or VERDICT: FINE.',null,'sonnet',['--allowedTools','Read,Grep,Glob,Write,Bash(node:*),Bash(ls:*),Bash(cat:*)']);
 const f=String(r.j.result||'');let fx={j:{}};if(/VERDICT:\s*ISSUES/i.test(f))fx=await claude(dir,'A fresh user-advocate used the page index.html in this folder and reported:\n'+f.slice(-3000)+'\nFix what is real against the task; ignore the rest. Keep index.html one self-contained file. Test it.');
 return {verdict:/VERDICT:\s*ISSUES/i.test(f)?'ISSUES':'FINE',findings:f.slice(-1000),cost:+(r.j.total_cost_usd||0).toFixed(4),fixCost:+(fx.j.total_cost_usd||0).toFixed(4)};}
async function genVariant(task,mode){const d=fs.mkdtempSync(path.join(os.tmpdir(),'ab3-'+task.index+'-'+mode+'-'));fs.writeFileSync(path.join(d,'package.json'),'{"name":"app","version":"1.0.0"}');
 const g=(...a)=>cp.spawnSync('git',['-c','user.email=e@x','-c','user.name=e'].concat(a),{cwd:d});g('init','-q');g('add','-A');g('commit','-qm','s');
 cp.spawnSync('node',[path.join(ROOT,'install.js'),d],{env:Object.assign({},process.env,{HOME})});
 const q=strip(task)+suffix;let secs=0,j,r,calls=0;
 if(mode==='direct'){r=await claude(d,'/flow '+q+'\n\nThis is tier 0 for this run: no interview and no plan; start --approved and build it.');secs=r.secs;j=r.j;calls=1;if(/not approved|\?\s*$/.test(String(j.result||'').slice(-200))&&j.session_id){r=await claude(d,'go',j.session_id);secs+=r.secs;j=r.j;calls++;}}
 else{r=await claude(d,'/flow '+q);secs+=r.secs;j=r.j;calls++;for(let k=0;k<3&&j.session_id;k++){r=await claude(d,'go',j.session_id);secs+=r.secs;j=r.j;calls++;if(!/not approved|\?\s*$/.test(String(j.result||'').slice(-200)))break;}}
 return {dir:d,secs:Math.round(secs),calls,cost:+(j.total_cost_usd||0).toFixed(4)};}
(async()=>{fs.mkdirSync(OUT,{recursive:true});const REPS=Number(process.env.REPS||3);const jobs=[];for(let rp=0;rp<REPS;rp++)for(const t of SLICE)jobs.push([t,rp]);let res=[];try{res=JSON.parse(fs.readFileSync(path.join(OUT,'results.json'),'utf8')).filter(x=>!x.error)}catch(e){}const doneSet=new Set(res.map(x=>x.index+'-'+x.rep));for(let k=jobs.length-1;k>=0;k--)if(doneSet.has(jobs[k][0].index+'-'+jobs[k][1]))jobs.splice(k,1);const b=await chromium.launch();let i=0;
 async function worker(){while(i<jobs.length){const [t,rp]=jobs[i++];const tag=t.index+'-r'+rp;const o={index:t.index,cls:t.class,rep:rp};try{
   const d0=await genVariant(t,'direct');o.direct={secs:d0.secs,cost:d0.cost,calls:d0.calls};const s0=await shoot(b,d0.dir,tag+'-direct');o.direct.score=(await judge(t,'',d0.dir,s0.shots,tag)).total;
   const d1=await genVariant(t,'flow');o.flow={secs:d1.secs,cost:d1.cost,calls:d1.calls};const s1=await shoot(b,d1.dir,tag+'-flow');o.flow.score=(await judge(t,'',d1.dir,s1.shots,tag)).total;
   const dr=copyDir(d0.dir);const rr=await resultRun(t,dr);const sr=await shoot(b,dr,tag+'-result');o.result=Object.assign(rr,{score:(await judge(t,'',dr,sr.shots,tag)).total});
   const da=copyDir(d0.dir);const aa=await advocate(t,da);const sa=await shoot(b,da,tag+'-advocate');o.advocate=Object.assign(aa,{score:(await judge(t,'',da,sa.shots,tag)).total});
  }catch(e){o.error=String(e).slice(0,200)}
  res.push(o);fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify(res,null,1));console.log('done',tag)}}
 await Promise.all(Array.from({length:LIMIT},worker));await b.close();console.log('ALL DONE');})();
