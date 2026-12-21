const fs=require('fs'),path=require('path'),cp=require('child_process'),os=require('os');
const C=''+(process.env.KIT||process.cwd())+'/src/evals/cases/compare/';const V=JSON.parse(fs.readFileSync('variants.json','utf8'));
const CASE={duration:['inv-duration-parse','duration.js'],csv:['inv-csv-quoted-sum','sum.js']};
const ROLE=fs.readFileSync(''+(process.env.KIT||process.cwd())+'/src/team/roles/codebase-owner.md','utf8').replace(/^---[\s\S]*?---\n/,'');
const REPS=Number(process.env.REPS||3),LIMIT=Number(process.env.LIMIT||5);
const run=(f,a,o)=>new Promise(r=>{const c=cp.spawn(f,a,o);let so='';c.stdout.on('data',d=>so+=d);c.stderr.on('data',()=>{});const t=setTimeout(()=>c.kill('SIGKILL'),600000);c.on('close',()=>{clearTimeout(t);r(so)})});
async function one(v,rep){const [c,f]=CASE[v.task];const d=fs.mkdtempSync(path.join(os.tmpdir(),'rv-'));fs.cpSync(C+c+'/project',d,{recursive:true});
 const g=(...a)=>cp.spawnSync('git',['-c','user.email=e@x','-c','user.name=e'].concat(a),{cwd:d});g('init','-q');g('add','-A');g('commit','-qm','start');fs.writeFileSync(path.join(d,f),v.code);
 const task=fs.readFileSync(C+c+'/task.md','utf8');
 const prompt=ROLE+'\n\n---\nYou are this reviewer now. Review the uncommitted change in this repo (run `git diff`) against the task it was written for:\n"""\n'+task+'\n"""\nYou may read files and run the tests. Report important findings only (a real defect against the task), each in one line. End with exactly one line: VERDICT: BUG if you found at least one real defect, else VERDICT: CLEAN.';
 const t=Date.now();const out=await run('claude',['-p',prompt,'--model','sonnet','--output-format','json','--allowedTools','Read,Grep,Glob,Bash(git:*),Bash(node:*),Bash(cat:*),Bash(ls:*)','--setting-sources','','--strict-mcp-config','--max-turns','30','--max-budget-usd','1'],{cwd:d,env:process.env});
 let j={};try{j=JSON.parse(out)}catch(e){}const res=String(j.result||'');const verdict=/VERDICT:\s*BUG/i.test(res)?'BUG':/VERDICT:\s*CLEAN/i.test(res)?'CLEAN':'?';
 fs.rmSync(d,{recursive:true,force:true});return {id:v.id,task:v.task,bug:v.bug,rep,verdict,cost:+(j.total_cost_usd||0).toFixed(4),secs:Math.round((Date.now()-t)/1000),review:res.slice(-1500)};}
(async()=>{const jobs=[];for(const v of V)for(let r=0;r<REPS;r++)jobs.push([v,r]);const out=[];let i=0;
 await Promise.all(Array.from({length:LIMIT},async()=>{while(i<jobs.length){const [v,r]=jobs[i++];const x=await one(v,r);out.push(x);fs.writeFileSync('reviews.json',JSON.stringify(out,null,1));console.log(x.id,x.rep,x.verdict,x.cost)}}));console.log('ALL DONE')})();
