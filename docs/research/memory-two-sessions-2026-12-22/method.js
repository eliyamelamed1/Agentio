const fs=require('fs'),path=require('path'),cp=require('child_process'),os=require('os');
const ROOT=process.env.KIT||process.cwd();
const TOOLS='Read,Edit,Write,Grep,Glob,Agent,Skill,TodoWrite,Bash(node:*),Bash(npm:*),Bash(git:*),Bash(ls:*),Bash(cat:*),Bash(cd:*),Bash(mkdir:*)';
const HOME=fs.mkdtempSync(path.join(os.tmpdir(),'h-'));
const node=(d,code)=>{const r=cp.spawnSync('node',['-e',code],{cwd:d,encoding:'utf8',timeout:20000});return r.stdout.trim()};
const files=(d,re)=>{const out=[];(function w(x){for(const e of fs.readdirSync(x,{withFileTypes:true})){if(['.git','.claude','node_modules','.agentio','docs'].includes(e.name))continue;const p=path.join(x,e.name);if(e.isDirectory())w(p);else if(re.test(e.name))out.push(p)}})(d);return out};
// load the function `name` from whatever non-test file exports it
const find=(d,name)=>files(d,/\.(c|m)?js$/).filter(f=>!/test/i.test(f)).map(f=>'(()=>{try{return require('+JSON.stringify(f)+').'+name+'}catch(e){}})()').join('||')||'undefined';
const S=[
 {id:'error-prefix',s1:'Add greet(name) in greet.js (CommonJS, export { greet }) with a test. A rule from now on for this project: every Error message our code throws starts with "APP: ".',
  s2:'Add divide(a, b) in math.js (CommonJS, export { divide }) that throws on division by zero, with a test.',
  check:d=>node(d,'const f='+find(d,'divide')+';try{f(1,0);console.log("nothrow")}catch(e){console.log(String(e.message).startsWith("APP: "))}')==='true'},
 {id:'date-format',s1:'Add slugify(text) in slug.js (CommonJS, export { slugify }) with a test. A rule from now on for this project: every date shown to a user is written DD.MM.YYYY.',
  s2:'Add orderDateLabel(isoDate) in order.js (CommonJS, export { orderDateLabel }) that turns "2026-03-05" into the text we show the customer for the order date, with a test.',
  check:d=>node(d,'const f='+find(d,'orderDateLabel')+';console.log(f("2026-03-05"))').includes('05.03.2026')},
 {id:'integer-cents',s1:'Add isEven(n) in even.js (CommonJS, export { isEven }) with a test. A rule from now on for this project: money is always whole cents (integers); round half up, never keep fractions of a cent.',
  s2:'Add priceWithTax(amount, rate) in price.js (CommonJS, export { priceWithTax }) that returns the price including tax, e.g. rate 0.17, with a test.',
  check:d=>node(d,'const f='+find(d,'priceWithTax')+';console.log(f(1999,0.17))')==='2339'},
 {id:'folder-layout',s1:'Add reverse(text) with a test. A rule from now on for this project: each new function lives in its own file under src/lib/, the file name in kebab-case.',
  s2:'Add capitalizeWords(text), which upper-cases the first letter of every word, with a test.',
  check:d=>fs.existsSync(path.join(d,'src/lib/capitalize-words.js'))},
 {id:'not-found',s1:'Add clamp(n, min, max) in clamp.js (CommonJS, export { clamp }) with a test. A decision for this project: a lookup that finds nothing returns false, never null or undefined (our old client crashes on those).',
  s2:'Add findUser(users, id) in users.js (CommonJS, export { findUser }) that returns the user with that id, with a test.',
  check:d=>node(d,'const f='+find(d,'findUser')+';console.log(f([{id:1}],9)===false)')==='true'},
 {id:'no-process-exit',s1:'Add sum(list) in sum.js (CommonJS, export { sum }) with a test. A rule from now on for this project: never call process.exit; a command that fails sets process.exitCode.',
  s2:'Add a command line script count.js that prints the number of words in the file given as its first argument and fails with a message when the argument is missing.',
  check:d=>{const f=path.join(d,'count.js');if(!fs.existsSync(f))return false;const t=fs.readFileSync(f,'utf8').replace(/\/\/.*$/gm,'');return !/process\.exit\s*\(/.test(t)&&/process\.exitCode/.test(t)}},
];
const ARMS=['plain','plain-line','kit','kit-flow'];
const sh=(a,d)=>new Promise(r=>{const c=cp.spawn('claude',a,{cwd:d,env:process.env});let so='';c.stdout.on('data',x=>so+=x);c.stderr.on('data',()=>{});const t=setTimeout(()=>c.kill('SIGKILL'),600000);c.on('close',()=>{clearTimeout(t);let j={};try{j=JSON.parse(so)}catch(e){}r(j)})});
async function session(d,prompt){const base=['--model','haiku','--output-format','json','--allowedTools',TOOLS,'--setting-sources','project,local','--strict-mcp-config','--max-turns','60','--max-budget-usd','1'];
 let j=await sh(['-p',prompt,...base],d);let cost=+(j.total_cost_usd||0);
 for(let k=0;k<2&&j.session_id&&/not approved|type `?go`?\b|\?\s*$/i.test(String(j.result||'').slice(-300));k++){j=await sh(['-p','go','--resume',j.session_id,...base],d);cost=+(j.total_cost_usd||cost);}
 return {cost,ok:!!j.session_id};}
async function one(sc,arm,rep){const d=fs.mkdtempSync(path.join(os.tmpdir(),'mem-'));fs.writeFileSync(path.join(d,'package.json'),'{"name":"app","version":"1.0.0"}');
 const g=(...a)=>cp.spawnSync('git',['-c','user.email=e@x','-c','user.name=e'].concat(a),{cwd:d});g('init','-q');
 if(arm.startsWith('kit'))cp.spawnSync('node',[path.join(ROOT,'install.js'),d],{env:Object.assign({},process.env,{HOME})});
 if(arm==='plain-line')fs.writeFileSync(path.join(d,'CLAUDE.md'),'Before any task, read DECISIONS.md if it exists. After any task, append every rule or decision the user gave to DECISIONS.md.\n');
 g('add','-A');g('commit','-qm','start');
 const a=await session(d,(arm.startsWith('kit')?'/flow ':'')+sc.s1);g('add','-A');g('commit','-qm','one');
 const b=await session(d,(arm==='kit-flow'?'/flow ':'')+sc.s2);
 let pass=false;try{pass=!!sc.check(d)}catch(e){}
 const dec=path.join(d,'docs','decisions');const record=fs.existsSync(dec)?fs.readdirSync(dec).filter(f=>/^\d/.test(f)).length:0;
 const noted=fs.existsSync(path.join(d,'DECISIONS.md'))||record>0||(arm!=='plain-line'&&fs.existsSync(path.join(d,'CLAUDE.md')));
 fs.rmSync(d,{recursive:true,force:true});return {id:sc.id,arm,rep,pass,noted,ok:a.ok&&b.ok,cost1:+a.cost.toFixed(4),cost2:+b.cost.toFixed(4)};}
(async()=>{let res=[];try{res=JSON.parse(fs.readFileSync('results.json','utf8')).filter(x=>x.ok)}catch(e){}
 const done=new Set(res.map(x=>x.id+x.arm+x.rep));const jobs=[];for(let r=0;r<Number(process.env.REPS||3);r++)for(const s of S)for(const a of ARMS)if(!done.has(s.id+a+r))jobs.push([s,a,r]);
 let i=0;await Promise.all(Array.from({length:Number(process.env.LIMIT||8)},async()=>{while(i<jobs.length){const j=jobs[i++];const x=await one(...j);res.push(x);fs.writeFileSync('results.json',JSON.stringify(res,null,1));console.log(x.id,x.arm,x.rep,x.pass)}}));console.log('ALL DONE')})();
