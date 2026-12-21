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

const ROLE=fs.readFileSync(path.join(ROOT,'src/team/roles/codebase-owner.md'),'utf8').replace(/^---[\s\S]*?---\n/,'');
function copyDir(a){const b=fs.mkdtempSync(a+'-rev-');fs.cpSync(a,b,{recursive:true,filter:p=>!p.includes('/node_modules/')});const nm=path.join(a,'node_modules');if(fs.existsSync(nm))fs.symlinkSync(nm,path.join(b,'node_modules'));return b;}
async function reviewAndFix(task,dir){const q=task.question.replace(/^You are a code expert\.[^\n]*?responses\.\s*/,'');
 const rp=ROLE+'\n\n---\nYou are this reviewer now. Review the work in this folder (run `git diff HEAD~0 --stat` and read index.html) against the task it was built for:\n"""\n'+q.slice(0,3000)+'\n"""\nReport important findings only (a real defect against the task), each in one line. End with exactly one line: VERDICT: BUG or VERDICT: CLEAN.';
 const r=await claude(dir,rp,null,'sonnet',['--allowedTools','Read,Grep,Glob,Bash(git:*),Bash(node:*),Bash(ls:*),Bash(cat:*)']);const findings=String(r.j.result||'');
 let fix={secs:0,j:{}};if(/VERDICT:\s*BUG/i.test(findings)){fix=await claude(dir,'A fresh reviewer read your work in this folder (index.html) and reported:\n'+findings.slice(-3000)+'\nFix the findings that are real defects against the task; ignore the rest. Keep index.html one self-contained file. Test it.');}
 return {verdict:/VERDICT:\s*BUG/i.test(findings)?'BUG':'CLEAN',findings:findings.slice(-1200),reviewCost:+(r.j.total_cost_usd||0).toFixed(4),fixCost:+(fix.j.total_cost_usd||0).toFixed(4),secs:Math.round(r.secs+fix.secs)};}
(async()=>{fs.mkdirSync(OUT,{recursive:true});const REPS=Number(process.env.REPS||3);const jobs=[];for(let rp=0;rp<REPS;rp++)for(const t of SLICE)jobs.push([t,rp]);const res=[];const b=await chromium.launch();let i=0;
 async function worker(){while(i<jobs.length){const [t,rp]=jobs[i++];const tag=t.index+'-r'+rp;try{
   const g=await gen(t,'kit-norev');const sa=await shoot(b,g.dir,tag+'-before');const ja=await judge(t,'',g.dir,sa.shots,tag);const ja2=await judge(t,'',g.dir,sa.shots,tag);
   const d2=copyDir(g.dir);const rv=await reviewAndFix(t,d2);const sb=await shoot(b,d2,tag+'-after');const jb=await judge(t,'',d2,sb.shots,tag);
   res.push({index:t.index,cls:t.class,rep:rp,gen:{secs:g.secs,cost:g.cost,models:g.models},before:ja.total,before2:ja2.total,after:jb.total,review:rv,judgeCost:+(ja.judgeCost+ja2.judgeCost+jb.judgeCost).toFixed(4),errBefore:sa.errors,errAfter:sb.errors});
  }catch(e){res.push({index:t.index,rep:rp,error:String(e).slice(0,200)})}
  fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify(res,null,1));console.log('done',tag)}}
 await Promise.all(Array.from({length:LIMIT},worker));await b.close();console.log('ALL DONE');})();
