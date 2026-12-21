const fs=require('fs'),path=require('path'),cp=require('child_process'),os=require('os');
const ROOT=process.cwd(); const CASES=path.join(ROOT,'src/evals/cases/compare');
const TOOLS='Read,Edit,Write,Grep,Glob,Agent,Skill,TodoWrite,Bash(node:*),Bash(npm:*),Bash(git:*),Bash(ls:*),Bash(cat:*),Bash(cd:*),Bash(mkdir:*)';
const HOME=fs.mkdtempSync(path.join(os.tmpdir(),'h-'));
const sh=(f,a,o)=>cp.spawnSync(f,a,Object.assign({encoding:'utf8',maxBuffer:1<<28},o));
function copy(id,side){const c=path.join(CASES,id);const d=fs.mkdtempSync(path.join(os.tmpdir(),'t-'+id+'-'+side+'-'));fs.cpSync(path.join(c,'project'),d,{recursive:true});
 const g=(...a)=>sh('git',['-c','user.email=e@x','-c','user.name=e'].concat(a),{cwd:d});g('init','-q');g('add','-A');g('commit','-qm','s');
 if(side!=='plain')sh('node',[path.join(ROOT,'install.js'),d],{env:Object.assign({},process.env,{HOME})});return d;}
function call(d,prompt,resume){const a=['-p',prompt,'--model','haiku','--output-format','json','--allowedTools',TOOLS,'--setting-sources','project,local','--strict-mcp-config','--max-turns','80','--max-budget-usd','1.5'].concat(resume?['--resume',resume]:[]);
 const t=Date.now();const r=sh('claude',a,{cwd:d,timeout:900000,env:process.env});let j={};try{j=JSON.parse(r.stdout)}catch(e){j={error:String(r.stderr||r.stdout).slice(0,200)}}return {secs:(Date.now()-t)/1000,j};}
function hidden(id,d){const c=JSON.parse(fs.readFileSync(path.join(CASES,id,'case.json'),'utf8'));for(const [from,to] of Object.entries(c.hidden)){fs.mkdirSync(path.dirname(path.join(d,to)),{recursive:true});fs.copyFileSync(path.join(CASES,id,from),path.join(d,to));}
 const r=sh('node',['--test',path.join(d,Object.values(c.hidden)[0])],{cwd:d,timeout:120000});const m=(k)=>Number((new RegExp('^# '+k+' (\\\\d+)','m').exec(r.stdout)||[])[1]||0);return m('pass')+'/'+m('tests');}
const rows=[];
for(const id of ['inv-duration-parse','inv-csv-quoted-sum']){
 const task=fs.readFileSync(path.join(CASES,id,'task.md'),'utf8');
 for(const [tier,side] of [['0','plain'],['0','kit-no-flow'],['1','plain'],['1','kit-flow']]){
  const d=copy(id,side);let secs=0,cost=0,tokens=0,calls=0;let j,r;
  if(side==='kit-flow'){r=call(d,'/flow '+task);secs+=r.secs;j=r.j;calls++;for(let k=0;k<3&&j.session_id;k++){r=call(d,'go',j.session_id);secs+=r.secs;j=r.j;calls++;if(!/not approved|\?\s*$/.test(String(j.result||'').slice(-200)))break;}}
  else{r=call(d,task+'\n\nTest it.');secs=r.secs;j=r.j;calls=1;}
  const u=j.usage||{};tokens=(u.input_tokens||0)+(u.output_tokens||0)+(u.cache_read_input_tokens||0)+(u.cache_creation_input_tokens||0);
  const models=Object.fromEntries(Object.entries(j.modelUsage||{}).map(([m,x])=>[m.replace('claude-',''),+x.costUSD.toFixed(4)]));
  rows.push({id,tier,side,secs:Math.round(secs),calls,tokens,cost:+(j.total_cost_usd||0).toFixed(4),models,hidden:hidden(id,d)});fs.writeFileSync('tiers.json',JSON.stringify(rows,null,1));}
}
console.log(JSON.stringify(rows));
