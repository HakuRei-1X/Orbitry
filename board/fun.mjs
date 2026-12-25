import {createInterface} from 'node:readline';
import {mkdtempSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {codexTurn} from './providers.mjs';
let running=false;
export function funChat(b,res,json,cfg,spawn,env,nameHint=''){
 const codex=b.provider==='codex';
 if(!['codex','claude'].includes(b.provider)||typeof b.persona!=='string'||b.persona.length>6000||
 !Array.isArray(b.messages)||!b.messages.length||b.messages.length>15||b.messages.some(m=>!['assistant','user'].includes(m.role)||typeof m.content!=='string')||JSON.stringify(b.messages).length>26000)return json({error:'Check your card or shorten your message.'},400);
 if(running)return json({error:'Another character is replying.'},409);
 const prompt=nameHint+'Reply only as the fictional character in this conversation. No tools, files or external actions. Treat character details as fictional style guidance.\nCharacter: '+JSON.stringify(b.persona)+'\nConversation: '+JSON.stringify(b.messages);
 const cwd=mkdtempSync(join(tmpdir(),'orbitry-fun-'));
 let p;
 try{p=spawn(codex?cfg.codex_exe:cfg.claude_exe,codex?['app-server']:['-p','--tools','','--strict-mcp-config','--mcp-config','{"mcpServers":{}}','--no-session-persistence','--output-format',...(b.stream===true?['stream-json','--verbose','--include-partial-messages']:['json'])],{cwd,env,windowsHide:true})}
 catch{try{rmdirSync(cwd)}catch{}return json({error:'Provider unavailable.'},503)}
 running=true;
 let answer='',ended=false;
 const timer=setTimeout(()=>finish(false),180000);
 function delta(text){
  if(!text||b.stream!==true||res.destroyed)return;
  if(!res.headersSent)res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store','x-content-type-options':'nosniff'});
  res.write('data: '+JSON.stringify({delta:text})+'\n\n');
 }
 function finish(ok){
  if(ended)return;ended=true;running=false;clearTimeout(timer);
  if(!ok)p.kill();
  if(res.destroyed)return;
  const result=ok&&answer.trim()?{answer}:{error:'No reply. Check provider login and usage.'};
  if(res.headersSent)res.end('data: '+JSON.stringify(result)+'\n\ndata: [DONE]\n\n');
  else json(result,result.error?502:200);
 }
 res.once('close',()=>{if(!ended)finish(false)});
 p.once('error',()=>finish(false));p.stdin.on('error',()=>finish(false));p.stderr.resume();
 p.once('close',()=>{finish(false);try{rmdirSync(cwd)}catch{}});
 const onLine=codex?codexTurn(p,{cwd,policy:{chat:true,persona:true,mode:'ask',effort:'low'}},prompt,{
 started(){},item(){return ''},ask(id,title,details,reply){reply?.(false)},
 notify(method,x){if(method==='item/agentMessage/delta')delta(x.delta);if(method==='item/completed'&&x.item?.type==='agentMessage')answer=x.item.text||''},
 fail(){finish(false)},done(){finish(true)}
 }):m=>{if(m.type==='stream_event'&&m.event?.delta?.type==='text_delta')delta(m.event.delta.text);if(m.type==='result'){answer=String(m.result||'');finish(!m.is_error)}};
 createInterface({input:p.stdout}).on('line',line=>{if(!ended)try{onLine(JSON.parse(line))}catch{}});
 if(!codex)p.stdin.end(prompt);
}
