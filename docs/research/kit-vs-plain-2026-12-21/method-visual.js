const fs=require('fs'),path=require('path'),cp=require('child_process'),os=require('os');
const ROOT=process.cwd();
const TOOLS='Read,Edit,Write,Grep,Glob,Agent,Skill,TodoWrite,Bash(node:*),Bash(npm:*),Bash(git:*),Bash(ls:*),Bash(cat:*),Bash(cd:*),Bash(mkdir:*)';
const HOME=fs.mkdtempSync(path.join(os.tmpdir(),'h-'));
const sh=(f,a,o)=>cp.spawnSync(f,a,Object.assign({encoding:'utf8',maxBuffer:1<<28},o));
const TASKS={
 snake:"Build a Snake game as a single file index.html (no libraries, no build step, canvas). Requirements: arrow keys and WASD steer; the snake grows when it eats food; score and best score (kept in localStorage) shown above the board; the speed increases every 5 foods; hitting a wall or itself shows a Game Over overlay with the score and a Restart button (Enter also restarts); Space pauses; a start screen with the title and 'Press any key'; it must look polished (a dark theme, a grid, rounded segments, a distinct head) and work on a phone (touch swipes steer, the board scales to the screen). Add a short README.",
 dashboard:"Build a single-page sales dashboard as a single file index.html (no libraries, no build step, inline SVG charts, data inline as JSON). Data: 12 months of revenue and costs for 4 regions (invent plausible numbers). Requirements: KPI cards (total revenue, profit, best region, month-over-month growth); a bar chart of revenue per month; a line chart of profit; a region filter (all or one region) that updates every number and chart; a sortable table of region by month; a dark mode toggle that remembers its choice; accessible (labels, contrast, keyboard) and responsive down to a 360px phone. It must look polished. Add a short README."};
function copy(side){const d=fs.mkdtempSync(path.join(os.tmpdir(),'v-'+side+'-'));fs.writeFileSync(path.join(d,'package.json'),'{"name":"app","version":"1.0.0"}');
 const g=(...a)=>sh('git',['-c','user.email=e@x','-c','user.name=e'].concat(a),{cwd:d});g('init','-q');g('add','-A');g('commit','-qm','s');if(side==='kit')sh('node',[path.join(ROOT,'install.js'),d],{env:Object.assign({},process.env,{HOME})});return d;}
function call(d,prompt,resume){const a=['-p',prompt,'--model','haiku','--output-format','json','--allowedTools',TOOLS,'--setting-sources','project,local','--strict-mcp-config','--max-turns','120','--max-budget-usd','4'].concat(resume?['--resume',resume]:[]);
 const t=Date.now();const r=sh('claude',a,{cwd:d,timeout:1500000,env:process.env});let j={};try{j=JSON.parse(r.stdout)}catch(e){j={error:String(r.stderr||r.stdout).slice(0,200)}}return {secs:(Date.now()-t)/1000,j};}
const rows=[];
for(const [name,task] of Object.entries(TASKS)) for(const side of ['plain','kit']){
 const d=copy(side);let secs=0,j,r,calls=0;
 if(side==='kit'){r=call(d,'/flow '+task);secs+=r.secs;j=r.j;calls++;for(let k=0;k<3&&j.session_id;k++){r=call(d,'go',j.session_id);secs+=r.secs;j=r.j;calls++;if(!/not approved|\?\s*$/.test(String(j.result||'').slice(-200)))break;}}
 else{r=call(d,task+'\n\nTest it.');secs=r.secs;j=r.j;calls=1;}
 const u=j.usage||{};const tokens=(u.input_tokens||0)+(u.output_tokens||0)+(u.cache_read_input_tokens||0)+(u.cache_creation_input_tokens||0);
 const models=Object.fromEntries(Object.entries(j.modelUsage||{}).map(([m,x])=>[m.replace('claude-',''),+x.costUSD.toFixed(4)]));
 rows.push({name,side,dir:d,secs:Math.round(secs),calls,tokens,cost:+(j.total_cost_usd||0).toFixed(4),models,turns:j.num_turns});fs.writeFileSync('vis/rows.json',JSON.stringify(rows,null,1));}
console.log('done');
