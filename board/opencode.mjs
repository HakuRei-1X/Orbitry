// OpenCode (opencode.ai): its models work in Orbitry when it is installed. Orbitry starts it with its own rules:
// everything it wants to change or run comes here first, and you say yes or no. Anything not listed is refused.
import {PC,isPc,pcStep} from './pc.mjs';import {isSub,subStep} from './kids.mjs';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import readline from 'node:readline';import {nda,SENDS} from './nda.mjs';import {randomBytes} from 'node:crypto';
import {closedCall,closed} from './private.mjs';
export function createOpencode({guardRisky=async()=>{},trim=()=>false,exe,env,spawn,kill,about,home,share,file='',dpapi=()=>'',tmp=path.join(os.tmpdir(),'orbitry-opencode')}){
  const {runs,allow,inside,hidden}=share;let known={at:0,models:[]},asking=null;
  // ---------- the user's own keys for services OpenCode can use ----------
  // Encrypted with Windows here. OpenCode gets them in a file that is gone again once it has started, never in its
  // environment, which every command a model runs could read.
  let saved={};try{const v=JSON.parse(fs.readFileSync(file,'utf8'));if(v&&typeof v==='object')saved=v}catch{}
  try{for(const f of fs.readdirSync(tmp))fs.rmSync(path.join(tmp,f),{force:true})}catch{}
  const write=()=>{fs.writeFileSync(file+'.tmp',JSON.stringify(saved,null,1));fs.renameSync(file+'.tmp',file)},opened=new Map();
  const secret=enc=>{if(!opened.has(enc))opened.set(enc,dpapi('unprotect',enc)||'');return opened.get(enc)};
  function keyFile(){
    const provider={};for(const [id,x] of Object.entries(saved)){const k=secret(x.enc);if(k)provider[id]={options:{apiKey:k}}}if(!Object.keys(provider).length)return null;
    fs.mkdirSync(tmp,{recursive:true});const f=path.join(tmp,randomBytes(12).toString('hex')+'.json');fs.writeFileSync(f,JSON.stringify({provider}),{mode:0o600});return {f,done(){fs.rmSync(f,{force:true})}};
  }
  const root=()=>env().USERPROFILE||os.homedir(),ID=/^[a-z0-9][a-z0-9._-]{0,59}$/i;
  // OpenCode's own list of services. These are the ones to offer before it has fetched it.
  const FEW=[['opencode','OpenCode Zen'],['opencode-go','OpenCode Go'],['openrouter','OpenRouter'],['anthropic','Anthropic'],['openai','OpenAI'],['google','Google'],['groq','Groq'],['deepseek','DeepSeek'],['xai','xAI'],['mistral','Mistral']];let book={at:0,list:[]};
  function services(){
    try{const f=path.join(root(),'.cache','opencode','models.json'),at=fs.statSync(f).mtimeMs;if(at!==book.at){const d=JSON.parse(fs.readFileSync(f,'utf8'));book={at,list:Object.values(d).filter(p=>ID.test(p?.id||'')&&p.env?.length===1).map(p=>({id:p.id,name:String(p.name||p.id).slice(0,60),api:/^https:\/\/[^${}]+$/.test(p.api||'')?p.api:'',doc:/^https:\/\//.test(p.doc||'')?p.doc:'',models:Object.keys(p.models||{}).length}))}}}catch{}
    const l=book.list.length?book.list:FEW.map(([id,name])=>({id,name,api:'',doc:'',models:0})),top=i=>{const n=FEW.findIndex(x=>x[0]===i);return n<0?99:n};
    return [...l].map(x=>x.id==='opencode'?{...x,name:'OpenCode Zen'}:x).sort((a,b)=>top(a.id)-top(b.id)||a.name.localeCompare(b.name));
  }
  // Accounts you signed in to with OpenCode itself. Only their names are read.
  const accounts=()=>{try{return Object.entries(JSON.parse(fs.readFileSync(path.join(root(),'.local','share','opencode','auth.json'),'utf8'))).filter(([k])=>k.length<=200).map(([id,v])=>({id,key:v?.type==='api'}))}catch{return []}};
  const KNOWN={openai:['https://api.openai.com/v1'],anthropic:['https://api.anthropic.com/v1',k=>({'x-api-key':k,'anthropic-version':'2023-06-01'})],groq:['https://api.groq.com/openai/v1'],google:['https://generativelanguage.googleapis.com/v1beta/openai'],xai:['https://api.x.ai/v1'],mistral:['https://api.mistral.ai/v1']};
  // true: the service took the key. false: it refused it. null: it does not say before you use it.
  async function test(s,key){
    const [base,head=k=>({authorization:'Bearer '+k})]=KNOWN[s.id]||[s.api];if(!base)return null;
    const ask=async k=>{try{const r=await fetch(base.replace(/\/$/,'')+'/models',{redirect:'error',headers:k?head(k):{},signal:AbortSignal.timeout(15000)});await r.body?.cancel();return r.status}catch{return 0}};
    const [open,mine]=await Promise.all([ask(''),ask(key)]);return [401,403].includes(mine)||mine===400&&s.id==='google'?false:mine===200&&open!==200?true:null;
  }
  async function manage(b){
    if(b.action==='remove'){if(!Object.hasOwn(saved,b.service||''))return {error:'That key is gone already.'};delete saved[b.service];write()}
    else if(b.action==='save'){
      const s=services().find(x=>x.id===b.service),key=String(b.key||'').trim();if(!s)return {error:'Choose a service.'};if(!key)return {error:'Paste your key first.'};if(key.length>2000||/\s/.test(key))return {error:'That does not look like a key.'};
      const good=await test(s,key);if(good===false)return {error:s.name+' did not accept this key.'};const enc=dpapi('protect',key);if(!enc)return {error:'Windows could not encrypt the key.'};
      saved[s.id]={enc,name:s.name};write();known.at=0;if(asking)await asking;known.at=0;await look();const n=known.models.filter(m=>m.startsWith(s.id+'/')).length;
      return {ok:true,tested:good===true,models:n};
    }else if(b.action==='signout'){
      const id=String(b.service||'');if(!exe()||!accounts().some(a=>a.id===id))return {error:'That account is gone already.'};
      await new Promise(ok=>{const p=spawn(exe(),['auth','logout',id],{env:env(),windowsHide:true,stdio:'ignore'}),t=setTimeout(()=>kill(p),20000);p.once('error',ok);p.once('close',()=>{clearTimeout(t);ok()})});if(accounts().some(a=>a.id===id))return {error:'OpenCode could not sign out. Try: opencode auth logout'};
    }else if(b.action!=='refresh')return {error:'Unknown action.'};
    known.at=0;if(asking)await asking;known.at=0;await look();return {ok:true};
  }
  const rules=(mode,more=[],pc)=>mode==='chat'?{'*':'deny',todowrite:'allow'}:{'*':'deny',read:{'*':'allow','*.env':'deny','*.env.*':'deny'},glob:'allow',grep:'allow',list:'allow',todowrite:'allow',external_directory:more.length?Object.fromEntries([['*','deny'],...more.map(f=>[f.path.replace(/\\/g,'/')+'/**','allow'])]):'deny',webfetch:'ask','connectors_*':'allow',...(pc?{[PC+'_*']:'allow'}:{}),...(mode==='read'?{}:mode==='check'?{bash:'ask'}:{edit:'ask',bash:'ask'})};
  function open(cwd,mode,more,pc){
    if(mode!=='chat'&&closed(cwd,{search:true,strict:true}))throw Error('This folder also holds private files. Choose a smaller project folder.');
    const permission=rules(mode,more,pc),e=Object.fromEntries(Object.entries(env()).filter(([k])=>!/^(ORBITRY_|HARNESS_|OPENCODE_|CLAUDE)|_API_KEY$|_TOKEN$/i.test(k)));
    // The project's own OpenCode settings are left out: a folder must not be able to loosen the rules.
    Object.assign(e,{OPENCODE_DISABLE_PROJECT_CONFIG:'1',OPENCODE_CONFIG_CONTENT:JSON.stringify({share:'disabled',autoupdate:false,...(trim()?{compaction:{prune:true}}:{}),permission,default_agent:'orbitry',agent:{orbitry:{mode:'primary',description:'Works in Orbitry',permission}}})});
    const keys=keyFile();if(keys)e.OPENCODE_CONFIG=keys.f;
    let p;try{p=spawn(exe(),['acp'],{cwd,env:e,windowsHide:true})}catch(x){keys?.done();throw x}p.once('close',()=>keys?.done());const waits=new Map(),on={};let n=0;
    const put=o=>{if(p.stdin.writable)p.stdin.write(JSON.stringify({jsonrpc:'2.0',...o})+'\n')},fail=m=>{for(const [,no] of waits.values())no(Error(m));waits.clear();on.end?.(m)};
    p.stdin.on('error',()=>{});p.stderr.resume();p.on('error',()=>fail('Could not start OpenCode.'));p.on('close',()=>fail('OpenCode stopped early.'));
    readline.createInterface({input:p.stdout}).on('line',l=>{
      let o;try{o=JSON.parse(l)}catch{return}
      if(!o.method){const w=waits.get(o.id);if(w){waits.delete(o.id);o.error?w[1](Error(o.error.message||'OpenCode error')):w[0](o.result)}return}
      if(o.method==='session/update')return on.update?.(o.params?.update||{});
      if(o.id===undefined)return;
      if(o.method==='session/request_permission'&&on.ask)return on.ask(o.params||{}).catch(()=>false).then(yes=>{const c=o.params?.options?.find(x=>x.kind===(yes?'allow_once':'reject_once'));put({id:o.id,result:{outcome:c?{outcome:'selected',optionId:c.optionId}:{outcome:'cancelled'}}})});
      put({id:o.id,error:{code:-32601,message:'Not available.'}});
    });
    return {p,on,started(){keys?.done()},call:(method,params)=>new Promise((ok,no)=>{waits.set(++n,[ok,no]);put({id:n,method,params})}),
      hello(){return this.call('initialize',{protocolVersion:1,clientCapabilities:{fs:{readTextFile:false,writeTextFile:false},terminal:false},clientInfo:{name:'orbitry',version:'1'}})}};
  }
  const modelsOf=r=>(r?.configOptions?.find(x=>x.id==='model')?.options||[]).map(x=>x.value).filter(x=>typeof x==='string'&&x.length<=200).slice(0,1500);
  // Which models it offers. Asked in the background and kept for an hour.
  function look(){
    if(!exe()||asking||Date.now()-known.at<36e5)return asking;
    return asking=(async()=>{let c;try{fs.mkdirSync(home,{recursive:true});c=open(home,'chat');const late=new Promise((_,no)=>setTimeout(()=>no(Error('late')),30000).unref());
      await Promise.race([c.hello(),late]);known={at:Date.now(),models:modelsOf(await Promise.race([c.call('session/new',{cwd:home,mcpServers:[]}),late]))}}
      catch{known.at=Date.now()-33e5}finally{if(c)kill(c.p);asking=null}})();
  }
  const row=()=>({services:services().map(({id,name,doc,models})=>({id,name,doc,models})),saved:Object.entries(saved).map(([id,x])=>({id,name:x.name||id})),accounts:accounts(),id:'opencode',name:'OpenCode',maker:'Free models, your own keys or an account',own:true,installed:!!exe(),connected:!!exe()&&known.models.length>0,models:exe()?known.models:[],info:{},keys:'https://opencode.ai'});
  async function turn(b,res,json,{cwd,prompt,again,mode}){
    if(!exe())return json({error:'OpenCode is not installed. Get it at opencode.ai.'},409);
    if(!b.kid&&[...runs.values()].filter(r=>!r.kid).length>=4)return json({error:'Too many models are working at once.'},429);
    const talk=mode==='chat',model=String(b.model||'').replace(/^opencode:/,'');let c;try{c=open(cwd,mode,b.more,!!b.pcUse)}catch{return json({error:'Could not start OpenCode.'},500)}
    res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store','x-content-type-options':'nosniff'});
    const reach=['edit','ask','check'].includes(mode),link=reach||b.kids?await share.bridge?.(cwd,{kids:b.kids,links:reach}):null,servers=link?[{name:'connectors',command:link.command,args:link.args,env:Object.entries(link.env).map(([name,value])=>({name,value}))}]:[];
    if(b.pcUse)servers.push({name:PC,command:b.pcUse.server.command,args:b.pcUse.server.args,env:Object.entries(b.pcUse.server.env).map(([name,value])=>({name,value}))});
    const key=randomBytes(24).toString('hex'),raw=o=>{if(!res.writableEnded&&!res.destroyed)res.write('data: '+(typeof o==='string'?o:JSON.stringify(o))+'\n\n')};
    // Plain chat uses the same form as every connected service.
    const send=o=>{if(!talk)return raw(o);if(o.delta)raw({choices:[{delta:{content:o.delta}}]});else if(o.think)raw({choices:[{delta:{reasoning_content:o.think}}]});else if(o.error)raw({error:{message:o.error}});else if(o.done)raw('[DONE]')};
    // It retries quietly when its service refuses, for example when the free limit is used up. Say so instead of looking stuck.
    let heard=Date.now();const slow=setInterval(()=>{if(Date.now()-heard>40000&&!b.kids?.busy()&&![...run.gates.values()].some(g=>!g.value)){heard=Date.now();send({note:'Still waiting for OpenCode. If this is a free model, its limit may be used up for now.'})}},5000);slow.unref();
    const run={kid:!!b.kid,id:randomBytes(8).toString('hex'),chat:String(b.chat||''),mode,cwd,gates:new Map(),over:false,send};link?.gated(run);b.kids?.wire({send});runs.set(key,run);send({run:run.id,...(b.before?{before:b.before}:{})});
    let said='',last='';const shown=new Set();
    const end=o=>{if(run.over)return;b.pcUse?.flush();run.over=true;b.kids?.stop();link?.done();clearTimeout(timer);clearInterval(slow);for(const g of run.gates.values())g.done('no');runs.delete(key);if(o)send(o);res.end();kill(c.p)};
    const timer=setTimeout(()=>end({error:'Stopped after an hour.'}),36e5);timer.unref();res.once('close',()=>end());
    if(b.pcUse){b.pcUse.onShot=shot=>send({shot});b.pcUse.onStop=()=>end({error:'You stopped PC control.'})}
    c.on.end=m=>end({error:m});
    c.on.ask=async({toolCall:t={}})=>{
      const i=t.rawInput||{};let ask;if(run.over||closedCall(String(t.kind||''),{...i,path:i.filePath??i.path},{cwd:run.cwd||''}))return false;
      if(t.kind==='execute'&&['check','edit','ask'].includes(mode)){if(typeof i.command!=='string'||!i.command)return false;ask={kind:'command',text:i.command,where:''}}
      else if(t.kind==='edit'&&['edit','ask'].includes(mode)){
        const files=[...new Set([...(t.locations||[]).map(x=>x.path),...(t.content||[]).map(x=>x.path),i.filepath].filter(x=>typeof x==='string'&&x))].map(x=>path.resolve(cwd,x));
        if(!files.length||files.some(f=>{const root=inside(cwd,f)?cwd:(b.more||[]).find(x=>x.edit&&inside(x.path,f))?.path;return !root||hidden.test(f.slice(root.length))}))return false;
        if(mode==='edit')return true;
        const d=(t.content||[]).find(x=>x.type==='diff')||{};ask={kind:'edit',text:files.map(f=>path.relative(cwd,f)).join(', '),old:d.oldText||undefined,put:String(d.newText??i.diff??'')};
      }else if(t.kind==='fetch')ask={kind:'web',text:String(i.url||t.title||'').slice(0,500)};
      else return false;
      if(nda.find(cwd)&&(ask.kind==='web'||ask.kind==='command'&&SENDS.test(ask.text)))return false;
      if(ask.kind==='web'&&allow.every()==='all')return true;
      if(ask.kind==='command'){if(allow.covers(cwd,'',ask.text)){await guardRisky(cwd,ask.text,b.name);return true}ask.always=allow.offer(cwd,ask.text)}
      const id=String(t.toolCallId||randomBytes(6).toString('hex'));let done;const said=new Promise(r=>done=r),g={ask,said,done,value:null};run.gates.set(id,g);said.then(v=>g.value=v);
      send({ask:{id,...ask}});const v=await said;if(v==='always'&&ask.kind==='command')allow.add(cwd,'',ask.text);
      return v!=='no';
    };
    const one=s=>String(s??'').replace(/\s+/g,' ').slice(0,160),lines=s=>s?String(s).split('\n').length:0,NAME={bash:'Bash',read:'Read',edit:'Edit',write:'Write',grep:'Grep',glob:'Glob',webfetch:'WebFetch'},names=new Map();
    let quiet=true;
    c.on.update=u=>{
      heard=Date.now();
      if(quiet)return;const id=String(u.toolCallId||'');
      if(u.sessionUpdate==='agent_message_chunk'&&typeof u.content?.text==='string'){const gap=said&&last&&u.messageId!==last?'\n\n':'';last=u.messageId||last;said+=gap+u.content.text;send({delta:gap+u.content.text})}
      else if(u.sessionUpdate==='agent_thought_chunk'&&u.content?.text)send({think:u.content.text});
      else if(u.sessionUpdate==='tool_call')names.set(id,String(u.title||'').replace(/^connectors_/,''));
      if(/^tool_call/.test(u.sessionUpdate||'')){
        const i=u.rawInput||{},k=names.get(id)||'';
        if(!shown.has(id)&&(Object.keys(i).some(x=>!['cwd','workdir'].includes(x))||['completed','failed'].includes(u.status))){shown.add(id);if(isPc(k)||isSub(k)){send({step:{id,...(isPc(k)?pcStep(k,i):subStep(i))}});if(['completed','failed'].includes(u.status))send({stepDone:{id,ok:u.status==='completed'}});return}const f=i.filePath?path.relative(cwd,i.filePath)||i.filePath:'';send({step:{id,tool:NAME[k]||one(k).slice(0,30)||'Tool',text:one(i.command||i.pattern||i.url||f||i.path||''),...(k==='write'?{add:lines(i.content)}:k==='edit'?{add:lines(i.newString),del:lines(i.oldString)}:{})}})}
        if(['completed','failed'].includes(u.status))send({stepDone:{id,ok:u.status==='completed'}});
      }else if(u.sessionUpdate==='usage_update'&&u.used>0)send({ctx:{used:u.used,size:u.size||0}});
    };
    try{
      await c.hello();let sid='',words=about+'\n\n'+prompt;const old=/^ses_[A-Za-z0-9]{10,60}$/.test(b.session||'')?b.session:'';
      if(old)try{await c.call('session/resume',{sessionId:old,cwd,mcpServers:servers});sid=old;words=again}catch{}
      if(!sid)sid=(await c.call('session/new',{cwd,mcpServers:servers})).sessionId;
      const set=await c.call('session/set_config_option',{sessionId:sid,configId:'model',value:model});
      if(set?.configOptions?.find(x=>x.id==='model')?.currentValue!==model)throw Error('OpenCode does not have '+model+' any more. Choose another model.');c.started();
      send({session:sid});quiet=false;await c.call('session/prompt',{sessionId:sid,prompt:[{type:'text',text:words}]});
      await new Promise(r=>setTimeout(r,60));if(!said.trim())send({delta:'Done.'});end({done:true});
    }catch(e){end({error:e.message})}
  }
  return {turn,look,row,manage};
}
