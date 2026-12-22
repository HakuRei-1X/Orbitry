// Cloud AIs connected with the user's own API key. Keys are encrypted with Windows DPAPI (only this Windows account can
// read them), kept in board/connections.json, sent only to the provider's fixed address below, and never to the page.
import fs from 'node:fs';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {ABOUT} from './team.mjs';

export const PROVIDERS=[
  {id:'gemini',name:'Gemini',maker:'Google',base:'https://generativelanguage.googleapis.com/v1beta/openai',keys:'https://aistudio.google.com/apikey'},
  {id:'grok',name:'Grok',maker:'xAI',base:'https://api.grok.com/v1',keys:'https://console.x.ai/team/default/api-keys',responses:true},
  {id:'sonar',name:'Sonar',maker:'Perplexity',base:'https://api.perplexity.ai',keys:'https://www.perplexity.ai/account/api/keys',fixed:['sonar','sonar-pro','sonar-reasoning-pro','sonar-deep-research']},
  {id:'nova',name:'Nova',maker:'Amazon',base:'https://api.nova.amazon.com/v1',keys:'https://nova.amazon.com/dev/api'},
  {id:'deepseek',name:'DeepSeek',maker:'DeepSeek',base:'https://api.deepseek.com',keys:'https://platform.deepseek.com/api_keys'},
  {id:'qwen',name:'Qwen',maker:'Alibaba',keys:'https://modelstudio.console.alibabacloud.com/',regions:[
    ['intl','International (Singapore)','https://dashscope-intl.aliyuncs.com/compatible-mode/v1'],['us','US (Virginia)','https://dashscope-us.aliyuncs.com/compatible-mode/v1'],['cn','China (Beijing)','https://dashscope.aliyuncs.com/compatible-mode/v1']]},
  {id:'kimi',name:'Kimi',maker:'Moonshot AI',keys:'https://platform.moonshot.ai/console/api-keys',regions:[['intl','International','https://api.moonshot.ai/v1'],['cn','China','https://api.moonshot.cn/v1']]},
  {id:'glm',name:'GLM',maker:'Z.ai',keys:'https://z.ai/manage-apikey/apikey-list',regions:[['api','Pay as you go','https://api.z.ai/api/paas/v4'],['plan','Coding Plan','https://api.z.ai/api/coding/paas/v4']]},
  {id:'mistral',name:'Mistral',maker:'Mistral AI',base:'https://api.mistral.ai/v1',keys:'https://console.mistral.ai/api-keys'},
  {id:'openrouter',name:'OpenRouter',maker:'Llama, Gemma and hundreds more with one key',base:'https://openrouter.ai/api/v1',keys:'https://openrouter.ai/settings/keys',list:'/models/user'}
];
const NOT_CHAT=/embed|rerank|tts|whisper|speech|audio|transcri|image|imagen|veo|video|moderation|ocr|realtime|native-audio|-live\b|\baqa\b/i;
const find=id=>PROVIDERS.find(p=>p.id===id);
const base=(p,region)=>p.base||(p.regions.find(r=>r[0]===region)||p.regions[0])[2];

export function createConnect(file,dpapi){
  let saved={};try{const v=JSON.parse(fs.readFileSync(file,'utf8'));if(v&&typeof v==='object')saved=v}catch{}
  const cache=new Map();
  const write=()=>{fs.writeFileSync(file+'.tmp',JSON.stringify(saved,null,1));fs.renameSync(file+'.tmp',file)};
  function keyOf(id){
    const enc=saved[id]?.enc;if(!enc)return '';
    if(cache.get(id)?.enc!==enc){const key=dpapi('unprotect',enc);if(!key)return '';cache.set(id,{enc,key})}
    return cache.get(id).key;
  }
  // Provider messages can echo part of a key back; never pass that on.
  const safe=(text,key)=>String(text||'').split(key||'\0').join('[key]').replace(/\*{2,}\S*/g,'[key]').replace(/\s+/g,' ').trim().slice(0,240);
  async function problem(p,r,key,testing){
    const body=await r.text().catch(()=>''),bad=[401,403].includes(r.status)||(r.status===400&&/api.?key/i.test(body));
    if(bad)return p.name+' did not accept this key.'+(testing&&p.regions?' Check the region too.':testing?'':' Update it in Connect an AI.');
    let said='';try{const j=JSON.parse(body),x=Array.isArray(j)?j[0]:j;said=x.error?.message||(typeof x.error==='string'?x.error:'')||x.message||x.detail||''}catch{}
    if(typeof said!=='string')said='';
    if(r.status===402)return p.name+' says this account has no credit left.';
    if(r.status===429)return p.name+' is limiting requests or this account is out of quota. Try again later.';
    if(r.status>=500)return p.name+' has a problem right now ('+r.status+'). Try again later.';
    return p.name+' refused the request ('+r.status+').'+(said?' '+safe(said,key):'');
  }
  const call=(p,region,key,path,opt={})=>fetch(base(p,region)+path,{redirect:'error',...opt,headers:{authorization:'Bearer '+key,...(opt.body?{'content-type':'application/json'}:{})}});
  const offline=(p,e)=>e.name==='TimeoutError'?p.name+' did not answer in time.':'Could not reach '+p.name+'. Check your internet connection.';

  // Checks the key and returns the chat models it can use.
  async function models(p,region,key){
    let r;
    try{
      if(p.fixed){
        r=await call(p,region,key,'/chat/completions',{method:'POST',body:JSON.stringify({model:p.fixed[0],max_tokens:16,messages:[{role:'user',content:'Hi'}]}),signal:AbortSignal.timeout(30000)});
        if(!r.ok)return {error:await problem(p,r,key,true)};
        await r.body?.cancel();return {models:p.fixed};
      }
      r=await call(p,region,key,p.list||'/models',{signal:AbortSignal.timeout(20000)});
      if(!r.ok)return {error:await problem(p,r,key,true)};
      const d=await r.json(),rows=Array.isArray(d?.data)?d.data:Array.isArray(d)?d:[];
      const list=rows.filter(m=>typeof m?.id==='string'&&m.id.length<=200).map((m,i)=>({id:m.id.replace(/^models\//,''),at:+m.created||0,i})).filter(m=>!NOT_CHAT.test(m.id))
        .sort((a,b)=>b.at-a.at||(p.id==='gemini'?b.i-a.i:a.i-b.i)).map(m=>m.id);
      const ids=[...new Set(list)].slice(0,500);
      return ids.length?{models:ids}:{error:p.name+' accepted the key but listed no chat models for it.'};
    }catch(e){return {error:e instanceof SyntaxError?p.name+' sent an unexpected reply.':offline(p,e)}}
  }
  const view=()=>PROVIDERS.map(p=>({id:p.id,name:p.name,maker:p.maker,keys:p.keys,regions:p.regions?.map(r=>r.slice(0,2)),connected:!!saved[p.id],region:saved[p.id]?.region||'',models:saved[p.id]?.models||[]}));

  async function manage(b){
    if(b.action==='list')return {providers:view()};
    const p=find(b.id);if(!p)return {error:'Unknown provider.'};
    if(b.action==='remove'){delete saved[p.id];cache.delete(p.id);write();return {ok:true,providers:view()}}
    if(b.action==='save'){
      const typed=typeof b.key==='string'?b.key.trim():'',key=typed||keyOf(p.id);
      if(!key)return {error:'Paste your '+p.name+' key first.'};
      if(key.length>500||/[^\x21-\x7e]/.test(key))return {error:'That does not look like an API key.'};
      const region=p.regions?(p.regions.find(r=>r[0]===b.region)||p.regions[0])[0]:'';
      const got=await models(p,region,key);if(got.error)return got;
      const enc=typed?dpapi('protect',key):saved[p.id].enc;if(!enc)return {error:'Windows could not encrypt the key, so it was not saved.'};
      saved[p.id]={enc,region,models:got.models};if(typed)cache.set(p.id,{enc,key});write();
      return {ok:true,providers:view()};
    }
    return {error:'Unknown action.'};
  }

  // xAI's current API streams its own events; the page expects chat-completion chunks.
  async function* fromResponses(body){
    let buf='';
    for await(const part of body.pipeThrough(new TextDecoderStream())){
      buf+=part;const lines=buf.split('\n');buf=lines.pop();
      for(const line of lines){
        if(!line.startsWith('data:'))continue;let e;try{e=JSON.parse(line.slice(5))}catch{continue}
        if(e.type==='response.output_text.delta'&&typeof e.delta==='string')yield 'data: '+JSON.stringify({choices:[{delta:{content:e.delta}}]})+'\n\n';
        else if(e.type==='response.failed'||e.type==='error'){yield 'data: '+JSON.stringify({error:{message:safe(e.response?.error?.message||e.message||'The model stopped with an error.')}})+'\n\n';return}
      }
    }
    yield 'data: [DONE]\n\n';
  }
  async function chat(b,res,json,nameHint=''){
    const p=find(b.id);if(!p||!saved[p.id])return json({error:'Connect '+(p?.name||'this AI')+' first, in Connect an AI.'},409);
    if(typeof b.model!=='string'||!b.model||b.model.length>200)return json({error:'Choose a model.'},400);
    if(!Array.isArray(b.messages)||!b.messages.length||b.messages.length>20||b.messages.some(m=>!['user','assistant'].includes(m?.role)||typeof m.content!=='string')||JSON.stringify(b.messages).length>200000)return json({error:'Shorten the message or start a new chat.'},400);
    const key=keyOf(p.id);if(!key)return json({error:'Windows could not read the saved '+p.name+' key. Add it again in Connect an AI.'},409);
    const stop=new AbortController();res.once('close',()=>stop.abort());
    const messages=[{role:'system',content:nameHint+'You are '+b.model+' by way of '+p.name+', in Tandem. '+ABOUT+' Text only: you cannot open files, run commands or see the screen, so do not claim to.'},...b.messages.map(({role,content})=>({role,content}))];
    try{
      const r=await call(p,saved[p.id].region,key,p.responses?'/responses':'/chat/completions',{method:'POST',signal:AbortSignal.any([stop.signal,AbortSignal.timeout(600000)]),
        body:JSON.stringify(p.responses?{model:b.model,stream:true,store:false,input:messages}:{model:b.model,stream:true,messages})});
      if(!r.ok)return json({error:await problem(p,r,key)},502);
      res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store','x-content-type-options':'nosniff'});
      await pipeline(p.responses?Readable.from(fromResponses(r.body)):Readable.fromWeb(r.body),res);
    }catch(e){
      if(!res.headersSent&&!res.destroyed)return json({error:offline(p,e)},502);
      if(!res.destroyed)res.destroy();
    }
  }
  return {manage,chat};
}
