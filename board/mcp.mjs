// Connectors: MCP servers the user adds once, for every model that works in a project. Secrets are encrypted with Windows (DPAPI)
// and never sent to the page. A model's call to one is asked for like a command.
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import readline from 'node:readline';import {randomBytes} from 'node:crypto';
const line=(s,n=300)=>String(s||'').replace(/\s+/g,' ').trim().slice(0,n),NAME=/^[a-z][a-z0-9-]{0,29}$/,KEY=/^[A-Za-z_][\w-]{0,79}$/;
export function createMcp({file,dpapi,spawn,kill,env,tmp=path.join(os.tmpdir(),'orbitry-connectors')}){
  let list=[];try{const v=JSON.parse(fs.readFileSync(file,'utf8'));if(Array.isArray(v))list=v.filter(x=>NAME.test(x?.name)&&(x.url||x.command))}catch{}
  try{for(const f of fs.readdirSync(tmp))fs.rmSync(path.join(tmp,f),{force:true})}catch{}
  const write=()=>{fs.writeFileSync(file+'.tmp',JSON.stringify(list,null,1));fs.renameSync(file+'.tmp',file)},opened=new Map();
  const secret=enc=>{if(!opened.has(enc)){const v=dpapi('unprotect',enc);if(!v)throw Error('A saved key could not be read. Type it again.');opened.set(enc,v)}return opened.get(enc)};
  const keysOf=x=>Object.fromEntries(Object.entries(x.keys||{}).map(([k,e])=>[k,secret(e)]));
  // npx, uvx and friends are scripts on Windows, which only cmd can start.
  const how=x=>{const bare=!/[\\/]/.test(x.command)&&!/\.exe$/i.test(x.command)&&!/^(node|python|py|docker|deno|bun|uv)$/i.test(x.command);return bare||/\.(cmd|bat)$/i.test(x.command)?{command:'cmd.exe',args:['/d','/c',x.command,...x.args]}:{command:x.command,args:x.args}};
  const view=x=>({name:x.name,on:x.on!==false,url:x.url||'',command:x.command||'',args:x.args||[],keys:Object.keys(x.keys||{}),tools:x.tools?.map(t=>({name:t.name,about:line(t.about,160)}))||null,ask:x.ask!==false});
  const split=s=>[...String(s||'').matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(m=>m[1]??m[2]??m[3]);
  const hello={protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'Orbitry',version:'1'}};
  // One open connection to a program on this PC.
  async function overStdio(x){
    const h=how(x),p=spawn(h.command,h.args,{cwd:os.tmpdir(),env:{...env(),...keysOf(x)},windowsHide:true});let err='',n=0,dead='';const waits=new Map();
    const fail=m=>{dead||=m;for(const [,no] of waits.values())no(Error(dead));waits.clear()},said=()=>err?' '+line(err.slice(-250)):'';
    p.stdin.on('error',()=>{});p.on('error',()=>fail('Could not start '+x.command+'. Is it installed?'));p.on('close',()=>fail('It stopped.'+said()));p.stderr.on('data',d=>err=(err+d).slice(-2000));
    readline.createInterface({input:p.stdout}).on('line',l=>{let o;try{o=JSON.parse(l)}catch{return}if(o.method){if(o.id!==undefined)p.stdin.write(JSON.stringify({jsonrpc:'2.0',id:o.id,error:{code:-32601,message:'Not available.'}})+'\n');return}const w=waits.get(o.id);if(!w)return;waits.delete(o.id);o.error?w[1](Error(line(o.error.message))):w[0](o.result)});
    const call=(method,params,ms=60000)=>new Promise((ok,no)=>{if(dead)return no(Error(dead));const id=++n,t=setTimeout(()=>{waits.delete(id);no(Error('It did not answer in time.'+said()))},ms),end=f=>v=>{clearTimeout(t);f(v)};waits.set(id,[end(ok),end(no)]);p.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')});
    try{await call('initialize',hello);p.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')}catch(e){kill(p);throw e}
    return {call,get dead(){return dead},close(){dead||='closed';kill(p)}};
  }
  async function overHttp(x){
    let session='',n=0;const call=async(method,params,ms=60000,note)=>{
      const r=await fetch(x.url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(ms),headers:{'content-type':'application/json',accept:'application/json, text/event-stream','mcp-protocol-version':'2025-06-18',...(session?{'mcp-session-id':session}:{}),...keysOf(x)},body:JSON.stringify({jsonrpc:'2.0',...(note?{}:{id:++n}),method,params})}).catch(e=>{throw Error(e.name==='TimeoutError'?'It did not answer in time.':'Could not reach that address.')});
      if(r.status===401||r.status===403)throw Error('It wants a key. Add one named Authorization, with the value Bearer and then your key.');if(!r.ok)throw Error('It answered '+r.status+'.');session=r.headers.get('mcp-session-id')||session;if(note){await r.body?.cancel();return}
      const s=await r.text(),l=/event-stream/.test(r.headers.get('content-type')||'')?s.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5)):[s];for(const j of l){let o;try{o=JSON.parse(j)}catch{continue}if(o.id===n){if(o.error)throw Error(line(o.error.message));return o.result}}throw Error('It sent an unexpected answer.')};
    await call('initialize',hello,30000);await call('notifications/initialized',undefined,30000,true);return {call,dead:'',close(){}};
  }
  const connect=x=>x.url?overHttp(x):overStdio(x);
  const toolsOf=async x=>{const c=await connect(x);try{const r=await c.call('tools/list',{});return (r?.tools||[]).filter(t=>/^[\w.-]{1,64}$/.test(t?.name||'')).slice(0,60).map(t=>({name:t.name,about:line(t.description,600),input:JSON.stringify(t.inputSchema||{}).length<20000&&t.inputSchema?.type==='object'?t.inputSchema:{type:'object',properties:{}}}))}finally{c.close()}};
  // Kept open for a few minutes, so the next call does not start the program again.
  const open=new Map(),shut=n=>{const c=open.get(n);if(!c)return;open.delete(n);clearTimeout(c.t);c.at.then(c=>c.close(),()=>{})};
  async function use(name,tool,args){
    const x=live().find(x=>x.name===name);if(!x||!x.tools?.some(t=>t.name===tool))throw Error('That connector is not available.');
    let c=open.get(name);if(c&&(await c.at.catch(()=>({dead:'x'}))).dead){shut(name);c=null}if(!c){c={at:connect(x)};open.set(name,c);c.at.catch(()=>open.delete(name))}
    clearTimeout(c.t);c.t=setTimeout(()=>shut(name),300000);c.t.unref?.();const r=await(await c.at).call('tools/call',{name:tool,arguments:args||{}},180000);
    const s=(r?.content||[]).map(p=>p.type==='text'?p.text:p.type==='resource'?p.resource?.text||p.resource?.uri||'':'['+p.type+']').join('\n')||JSON.stringify(r?.structuredContent??'');return {text:(r?.isError?'Error: ':'')+(s.length>40000?s.slice(0,40000)+'\n[The rest was left out]':s)};
  }
  const find=n=>{const x=list.find(x=>x.name===n);if(!x)throw Error('That connector is gone.');return x};
  const act={
    list:()=>({list:list.map(view)}),
    async save(b){
      const name=line(b.name,30).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');if(!NAME.test(name)||/^(orbitry|tandem)/.test(name))throw Error('Use a name with letters, for example github.');
      const old=list.find(x=>x.name===b.old),clash=list.find(x=>x.name===name&&x!==old);if(clash)throw Error('There is a connector called '+name+' already.');if(!old&&list.length>=20)throw Error('20 connectors at most.');
      const where=String(b.where||'').trim(),x={name,on:true,ask:old?.ask,keys:{}};if(/^https?:\/\//i.test(where)){const u=new URL(where);if(u.username||u.password)throw Error('Put the key in a key field, not in the address.');if(u.protocol==='http:'&&!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname))throw Error('Use an https address.');x.url=u.href}else{const [c,...a]=split(where);if(!c)throw Error('Type a command or an address.');x.command=c;x.args=a}
      for(const [k,v] of Object.entries(b.keys||{})){if(!KEY.test(k))throw Error('"'+line(k,40)+'" cannot be used as a key name.');if(typeof v!=='string'||!v){if(old?.keys?.[k])x.keys[k]=old.keys[k];continue}if(/[\r\n]/.test(v)||v.length>8000)throw Error('That key is not one line of text.');const e=dpapi('protect',v);if(!e)throw Error('Windows could not encrypt the key.');x.keys[k]=e}
      x.tools=await toolsOf(x);shut(x.name);if(old)shut(old.name);if(old)list[list.indexOf(old)]=x;else list.push(x);write();return {ok:true,item:view(x)};
    },
    async test(b){const x=find(b.name);shut(x.name);x.tools=await toolsOf(x);write();return {ok:true,item:view(x)}},
    on(b){const x=find(b.name);x.on=b.on===true;shut(x.name);write();return {ok:true}},
    ask(b){const x=find(b.name);x.ask=b.ask!==false;write();return {ok:true}},
    remove(b){const x=find(b.name);list=list.filter(y=>y!==x);shut(x.name);write();return {ok:true}}
  };
  const live=()=>list.filter(x=>x.on!==false);
  return {
    async handle(b){const f=Object.hasOwn(act,b?.action)&&act[b.action];if(!f)return {error:'Unknown action.'};try{return await f(b)}catch(e){return {error:line(e.message,500)}}},
    names:()=>live().map(x=>x.name),free:n=>list.find(x=>x.name===n)?.ask===false,
    // For Claude Code: a file, because a command line can be read by every program on the PC. It is removed when the reply ends.
    claude(){const l=live();if(!l.length)return null;const servers={};for(const x of l)try{servers[x.name]=x.url?{type:'http',url:x.url,headers:keysOf(x)}:{...how(x),env:keysOf(x)}}catch{}if(!Object.keys(servers).length)return null;
      fs.mkdirSync(tmp,{recursive:true});const f=path.join(tmp,randomBytes(12).toString('hex')+'.json');fs.writeFileSync(f,JSON.stringify({mcpServers:servers}),{mode:0o600});return {file:f,names:Object.keys(servers),done(){fs.rmSync(f,{force:true})}}},
    // For models that work through omp: Orbitry makes the calls itself, so omp never sees a key.
    tools:()=>live().flatMap(x=>(x.tools||[]).map(t=>({id:'mcp__'+x.name+'__'+t.name,link:x.name,tool:t.name,about:t.about||t.name,input:t.input}))).filter(t=>t.id.length<=64).slice(0,80),use,
    stop(){for(const n of [...open.keys()])shut(n)}
  };
}
