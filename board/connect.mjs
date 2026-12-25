// Cloud AIs connected with the user's own API key, plus custom OpenAI-compatible endpoints at any address the user types.
// Keys are encrypted with Windows DPAPI (only this Windows account can read them), kept in board/connections.json, sent
// only to the provider's address (fixed below, or the custom endpoint's own), and never to the page.
import fs from 'node:fs';
import {capOf,capThinking} from './think.mjs';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {ABOUT} from './team.mjs';

export const PROVIDERS=[
  {id:'gemini',name:'Gemini',maker:'Google',base:'https://generativelanguage.googleapis.com/v1beta/openai',keys:'https://aistudio.google.com/apikey'},
  {id:'grok',name:'Grok',maker:'xAI',base:'https://api.grok.com/v1',keys:'https://console.x.ai/team/default/api-keys',responses:true},
  {id:'sonar',name:'Sonar',maker:'Perplexity',base:'https://api.perplexity.ai',keys:'https://www.perplexity.ai/account/api/keys',fixed:['sonar','sonar-pro','sonar-reasoning-pro','sonar-deep-research']},
  {id:'nova',name:'Nova',maker:'Amazon',base:'https://api.nova.amazon.com/v1',keys:'https://nova.amazon.com/dev/api'},
  {id:'deepseek',name:'DeepSeek',maker:'DeepSeek',base:'https://api.deepseek.com',credit:'/user/balance',keys:'https://platform.deepseek.com/api_keys'},
  {id:'qwen',name:'Qwen',maker:'Alibaba',keys:'https://modelstudio.console.alibabacloud.com/',regions:[
    ['intl','International (Singapore)','https://dashscope-intl.aliyuncs.com/compatible-mode/v1'],['us','US (Virginia)','https://dashscope-us.aliyuncs.com/compatible-mode/v1'],['cn','China (Beijing)','https://dashscope.aliyuncs.com/compatible-mode/v1']]},
  {id:'kimi',name:'Kimi',maker:'Moonshot AI',keys:'https://platform.moonshot.ai/console/api-keys',regions:[['intl','International','https://api.moonshot.ai/v1'],['cn','China','https://api.moonshot.cn/v1']]},
  {id:'glm',name:'GLM',maker:'Z.ai',keys:'https://z.ai/manage-apikey/apikey-list',regions:[['api','Pay as you go','https://api.z.ai/api/paas/v4'],['plan','Coding Plan','https://api.z.ai/api/coding/paas/v4']]},
  {id:'mistral',name:'Mistral',maker:'Mistral AI',base:'https://api.mistral.ai/v1',keys:'https://console.mistral.ai/api-keys'},
  {id:'openrouter',name:'OpenRouter',maker:'Llama, Gemma and hundreds more with one key',base:'https://openrouter.ai/api/v1',keys:'https://openrouter.ai/settings/keys',list:'/models/user'}
];
const NOT_CHAT=/embed|rerank|tts|whisper|speech|audio|transcri|image|imagen|veo|video|moderation|ocr|realtime|native-audio|-live\b|\baqa\b/i;
const LEVELS=['none','minimal','low','medium','high','xhigh','max','ultra'],MAX_CTX=10000000;
// DeepSeek takes every level and runs the nearest of its own three: https://api-docs.deepseek.com/guides/thinking_mode
const AS={deepseek:{minimal:'low',low:'low',medium:'high',high:'high',xhigh:'high',max:'max',ultra:'max'}};
const thinkBody=(p,effort)=>!effort?{}:!AS[p.id]?{reasoning_effort:effort}:effort==='none'?{thinking:{type:'disabled'}}:{thinking:{type:'enabled'},reasoning_effort:AS[p.id][effort]||'high'};
// What a server says about one model. Servers name the context size differently; thinking levels are rarer.
function describe(m){
  const ctx=[m.loaded_context_length,m.context_length,m.max_model_len,m.meta?.n_ctx,m.max_context_length].map(Number).find(n=>Number.isInteger(n)&&n>=512&&n<=MAX_CTX)||0;
  const said=m.reasoning?.supported_efforts,efforts=Array.isArray(said)?LEVELS.filter(x=>said.includes(x)):[];
  return {ctx,efforts,effort:efforts.includes(m.reasoning?.default_effort)?m.reasoning.default_effort:''};
}
const isCustom=id=>/^custom\d+$/.test(String(id||''));
const base=(p,region)=>p.custom?p.base:(p.base||(p.regions.find(r=>r[0]===region)||p.regions[0])[2]);

export function createConnect(file,dpapi){
  let saved={};try{const v=JSON.parse(fs.readFileSync(file,'utf8'));if(v&&typeof v==='object')saved=v}catch{}
  const cache=new Map();
  // Fixed providers, plus the custom OpenAI-compatible endpoints the user added (stored under custom<N>).
  const find=id=>PROVIDERS.find(p=>p.id===id)||(isCustom(id)&&saved[id]?.custom?{id,name:saved[id].name||'Custom endpoint',base:saved[id].base,custom:true}:null);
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
  const call=(p,region,key,path,opt={})=>fetch(base(p,region)+path,{redirect:'error',...opt,headers:{...(key?{authorization:'Bearer '+key}:{}),...(opt.body?{'content-type':'application/json'}:{})}});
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
      if(!r.ok)return {error:await problem(p,r,key,true),code:r.status};
      const d=await r.json(),rows=Array.isArray(d?.data)?d.data:Array.isArray(d)?d:[];
      const list=rows.filter(m=>typeof m?.id==='string'&&m.id.length<=200).map((m,i)=>({id:m.id.replace(/^models\//,''),at:+m.created||0,i})).filter(m=>!NOT_CHAT.test(m.id))
        .sort((a,b)=>b.at-a.at||(p.id==='gemini'?b.i-a.i:a.i-b.i)).map(m=>m.id);
      const ids=[...new Set(list)].slice(0,500);
      const info={};
      for(const m of p.custom?[]:rows){const id=String(m?.id||'').replace(/^models\//,''),x=describe(m||{});if((x.ctx||x.efforts.length)&&ids.includes(id))info[id]=x}
      if(p.custom){
        for(const m of rows)if(ids.includes(m?.id))info[m.id]=describe(m);
        // llama.cpp reports the context it really runs with on /props, next to /v1. It describes the one loaded model.
        if(ids.length===1&&info[ids[0]]&&!info[ids[0]].ctx)try{
          const q=await fetch(p.base.replace(/\/v1$/,'')+'/props',{redirect:'error',headers:key?{authorization:'Bearer '+key}:{},signal:AbortSignal.timeout(4000)});
          if(q.ok)info[ids[0]].ctx=describe({context_length:(await q.json())?.default_generation_settings?.n_ctx}).ctx;
        }catch{}
      }
      return ids.length?{models:ids,info}:{error:p.name+' accepted the key but listed no chat models for it.',noList:true};
    }catch(e){return {error:e instanceof SyntaxError?p.name+' sent an unexpected reply.':offline(p,e)}}
  }
  const view=()=>[...PROVIDERS.map(p=>({id:p.id,as:AS[p.id],name:p.name,maker:p.maker,keys:p.keys,regions:p.regions?.map(r=>r.slice(0,2)),connected:!!saved[p.id],region:saved[p.id]?.region||'',models:saved[p.id]?.models||[],info:saved[p.id]?.info||{},set:saved[p.id]?.set||{}})),
    ...Object.keys(saved).filter(isCustom).sort((a,b)=>+a.slice(6)-+b.slice(6)).map(id=>({id,name:saved[id].name||'Custom endpoint',maker:saved[id].base,custom:true,connected:true,hasKey:!!saved[id].enc,models:saved[id].models||[],info:saved[id].info||{},set:saved[id].set||{}}))];

  // What is left on the account, for services that tell: https://api-docs.deepseek.com/api/get-user-balance
  const credits=new Map();
  async function credit(id){
    const p=find(id),had=credits.get(id);if(!p?.credit||!saved[id])return {credit:null};
    if(had&&Date.now()-had.at<15000)return had.got;
    const got=(async()=>{
      const key=keyOf(id);if(!key)return {credit:null};
      try{
        const r=await call(p,saved[id].region,key,p.credit,{signal:AbortSignal.timeout(10000)});if(!r.ok){await r.body?.cancel();return {credit:null}}
        const d=await r.json(),rows=(Array.isArray(d?.balance_infos)?d.balance_infos:[]).map(x=>({currency:/^[A-Z]{3}$/.test(x?.currency)?x.currency:'USD',total:+x?.total_balance,granted:+x?.granted_balance||0})).filter(x=>Number.isFinite(x.total));
        return {credit:rows.length?{ok:d.is_available!==false,rows:rows.some(x=>x.total)?rows.filter(x=>x.total):rows.slice(0,1)}:null};
      }catch{return {credit:null}}
    })();
    credits.set(id,{at:Date.now(),got});return got;
  }
  async function manage(b){
    if(b.action==='list')return {providers:view()};
    if(b.action==='credit')return credit(String(b.id||''));
    // A custom OpenAI-compatible endpoint: any http(s) address, key optional. The address is tested by listing models;
    // when the server lists none, a model name typed here is used instead. Handled before the fixed-provider lookup,
    // because a new endpoint has no id yet.
    if(b.action==='saveCustom'){
      const id=isCustom(b.id||'')?b.id:'';
      const existing=id&&saved[id]?.custom?saved[id]:null;
      if(id&&!existing)return {error:'Unknown endpoint.'};
      const name=existing?.name||String(b.name||'').trim().slice(0,60)||'Custom endpoint';
      let addr=existing?.base||'';
      if(!existing){
        try{const u=new URL(String(b.base||'').trim());if(u.protocol!=='http:'&&u.protocol!=='https:')throw Error();addr=u.href.replace(/\/+$/,'')}
        catch{return {error:'Enter the full http(s) address of the server, like http://localhost:1234/v1'}}
        if(addr.length>300)return {error:'That address is too long.'};
      }
      const typed=typeof b.key==='string'?b.key.trim():'';
      if(typed.length>500||/[^\x21-\x7e]/.test(typed))return {error:'That does not look like an API key.'};
      const key=typed||(existing?.enc?keyOf(id):'');
      const got=await models({id,name,base:addr,custom:true},'',key);
      const manual=String(b.model||'').trim();
      if(manual.length>200||/[\x00-\x1f\x7f]/.test(manual))return {error:'That model name does not look right.'};
      const unlisted=got.noList||[404,405].includes(got.code); // The server answered; it just cannot list models.
      const had=existing?.models||[];
      const list=got.models?.length?got.models:unlisted&&(manual||had.length)?[...new Set([...had,...(manual?[manual]:[])])].slice(0,500):null;
      if(!list)return {error:got.error||'The server listed no chat models. Type a model name, or check the address.'};
      let enc=existing?.enc||'';
      if(typed){enc=dpapi('protect',typed);if(!enc)return {error:'Windows could not encrypt the key, so it was not saved.'}}
      let nid=id;
      if(!nid){nid='custom1';while(saved[nid])nid='custom'+(+nid.slice(6)+1)}
      const set=Object.fromEntries(Object.entries(existing?.set||{}).filter(([m])=>list.includes(m)));
      saved[nid]={enc,name,base:addr,models:list,custom:true,info:got.info||existing?.info||{},set};
      if(typed)cache.set(nid,{enc,key:typed});
      write();
      return {ok:true,id:nid,providers:view()};
    }
    const p=find(b.id);if(!p)return {error:'Unknown provider.'};
    // Context size and thinking for one model of a custom endpoint. 0 and '' mean automatic.
    if(b.action==='tune'){
      const s=saved[p.id];if(!s?.models?.includes(b.model))return {error:'Unknown model.'};
      const ctx=Number(b.ctx)||0,effort=String(b.effort||'');
      if(ctx&&(!Number.isInteger(ctx)||ctx<2048||ctx>(s.info?.[b.model]?.ctx||MAX_CTX)))return {error:'Choose a context size this model supports.'};
      if(effort&&!LEVELS.includes(effort))return {error:'Unknown thinking level.'};
      s.set={...s.set,[b.model]:{ctx,effort}};write();return {ok:true,providers:view()};
    }
    if(b.action==='remove'){delete saved[p.id];cache.delete(p.id);write();return {ok:true,providers:view()}}
    if(b.action==='save'){
      if(p.custom)return {error:'Unknown provider.'};
      const typed=typeof b.key==='string'?b.key.trim():'',key=typed||keyOf(p.id);
      if(!key)return {error:'Paste your '+p.name+' key first.'};
      if(key.length>500||/[^\x21-\x7e]/.test(key))return {error:'That does not look like an API key.'};
      const region=p.regions?(p.regions.find(r=>r[0]===b.region)||p.regions[0])[0]:'';
      const got=await models(p,region,key);if(got.error)return got;
      const enc=typed?dpapi('protect',key):saved[p.id].enc;if(!enc)return {error:'Windows could not encrypt the key, so it was not saved.'};
      saved[p.id]={enc,region,models:got.models,info:got.info||{},set:saved[p.id]?.set||{}};if(typed)cache.set(p.id,{enc,key});write();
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
        else if(/^response\.reasoning(_summary)?_text\.delta$/.test(e.type)&&typeof e.delta==='string')yield 'data: '+JSON.stringify({choices:[{delta:{reasoning_content:e.delta}}]})+'\n\n';
        else if(e.type==='response.completed'&&e.response?.usage){const u=e.response.usage;yield 'data: '+JSON.stringify({choices:[],usage:{prompt_tokens:u.input_tokens||0,completion_tokens:u.output_tokens||0,total_tokens:(u.input_tokens||0)+(u.output_tokens||0)}})+'\n\n'}
        else if(e.type==='response.failed'||e.type==='error'){yield 'data: '+JSON.stringify({error:{message:safe(e.response?.error?.message||e.message||'The model stopped with an error.')}})+'\n\n';return}
      }
    }
    yield 'data: [DONE]\n\n';
  }
  async function chat(b,res,json,nameHint=''){
    const muse={cap:capOf(b.think),spent:0,hit:false};
    const p=find(b.id);if(!p||!saved[p.id])return json({error:'Connect '+(p?.name||'this AI')+' first, in Connect an AI.'},409);
    if(typeof b.model!=='string'||!b.model||b.model.length>200)return json({error:'Choose a model.'},400);
    if(!Array.isArray(b.messages)||!b.messages.length||b.messages.length>1000||b.messages.some(m=>!['user','assistant'].includes(m?.role)||typeof m.content!=='string')||JSON.stringify(b.messages).length>12000000)return json({error:'Shorten the message or start a new chat.'},400);
    const key=keyOf(p.id);if(!key&&!p.custom)return json({error:'Windows could not read the saved '+p.name+' key. Add it again in Connect an AI.'},409);
    const pics=b.images===undefined?[]:b.images;if(!Array.isArray(pics)||pics.length>3||pics.some(x=>typeof x!=='string'||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/]+=*$/.test(x)))return json({error:'Those pictures cannot be sent.'},400);
    const effort=saved[p.id].set?.[b.model]?.effort;
    const stop=new AbortController();res.once('close',()=>stop.abort());
    const messages=[{role:'system',content:nameHint+'You are '+b.model+' by way of '+p.name+', in Orbitry. '+ABOUT+' Text only: you cannot open files, run commands or see the screen, so do not claim to.'},...b.messages.map(({role,content})=>({role,content}))];
    // Pictures go with the newest message, in the form each service expects.
    if(pics.length){const last=messages.at(-1);last.content=p.responses?[{type:'input_text',text:last.content},...pics.map(x=>({type:'input_image',image_url:x}))]:[{type:'text',text:last.content},...pics.map(url=>({type:'image_url',image_url:{url}}))]}
    try{
      const once=(messages,quiet)=>call(p,saved[p.id].region,key,p.responses?'/responses':'/chat/completions',{method:'POST',signal:AbortSignal.any([stop.signal,AbortSignal.timeout(600000)]),
        body:JSON.stringify(p.responses?{model:b.model,stream:true,store:false,input:messages}:{model:b.model,stream:true,messages,...(AS[p.id]?{stream_options:{include_usage:true}}:{}),...thinkBody(p,least(p,effort,quiet))})});
      let r=await once(messages,false);if(!p.responses&&r.ok)r=capThinking(r,muse,text=>once([...messages,{role:'user',content:text}],true));
      if(!r.ok)return json({error:await problem(p,r,key)+(pics.length&&[400,404,415,422].includes(r.status)?' This model may not be able to see pictures.':'')},502);
      res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store','x-content-type-options':'nosniff'});
      await pipeline(p.responses?Readable.from(fromResponses(r.body)):Readable.fromWeb(r.body),res);
    }catch(e){
      if(!res.headersSent&&!res.destroyed)return json({error:offline(p,e)},502);
      if(!res.destroyed)res.destroy();
    }
  }
  // How much a model can read at once, when its service says so. Keys saved by an older Orbitry are asked once.
  const asked=new Set();
  async function limits(id,model){
    const p=find(id),s=saved[p?.id];if(!p||!s)return {error:'Connect '+(p?.name||'this AI')+' first, in Connect an AI.'};
    if(!s.info&&!asked.has(id)){asked.add(id);const got=await models(p,s.region,keyOf(id));if(got.info){s.info=got.info;write()}}
    return {ctx:s.set?.[model]?.ctx||s.info?.[model]?.ctx||0,responses:!!p.responses};
  }
  // One request for a model that works with tools. The key is added here and never leaves this file.
  // After the thinking limit: off where a service can do that, else low when a level was chosen before.
  const least=(p,effort,quiet)=>!quiet?effort:AS[p.id]?'none':effort?'low':effort;
  async function forward(id,model,route,body,signal,quiet=false){
    const p=find(id);if(!p||!saved[p.id])return {error:'Connect '+(p?.name||'this AI')+' first, in Connect an AI.'};
    if(route!==(p.responses?'/responses':'/chat/completions'))return {error:p.name+' cannot be used this way.'};
    const key=keyOf(p.id);if(!key&&!p.custom)return {error:'Windows could not read the saved '+p.name+' key. Add it again in Connect an AI.'};
    const effort=!p.responses&&least(p,saved[p.id].set?.[model]?.effort,quiet);
    try{
      const r=await call(p,saved[p.id].region,key,route,{method:'POST',signal:AbortSignal.any([signal,AbortSignal.timeout(900000)]),body:JSON.stringify({...body,model,...(p.responses?{store:false}:thinkBody(p,effort)),...(AS[p.id]&&effort!=='none'&&body.max_tokens?{max_tokens:Math.max(body.max_tokens,32768)}:{})})}); // Thinking counts toward the answer's length there.
      return r.ok?{response:r}:{error:await problem(p,r,key)};
    }catch(e){return {error:offline(p,e)}}
  }
  // Asks every connected service for its models again, so new ones appear without connecting again. An unreachable one keeps its list.
  async function refresh(){
    let changed=false;
    await Promise.all(Object.keys(saved).map(async id=>{
      const p=find(id);if(!p||p.fixed)return;const key=keyOf(id);if(!key&&!p.custom)return;
      const got=await models(p,saved[id]?.region,key).catch(()=>({}));if(!got.models?.length||!saved[id])return;
      const info={...saved[id].info,...got.info};if(JSON.stringify([saved[id].models,saved[id].info||{}])===JSON.stringify([got.models,info]))return;
      saved[id].models=got.models;saved[id].info=info;changed=true;
    }));
    if(changed)write();return changed;
  }
  // ---- pictures. Only when the user presses the button: each one costs money at the service.
  const DRAWS=/image|imagen|flux|dall-?e|stable-diffusion|seedream|recraft|ideogram/i,drawn=new Map();
  async function pictureModels(ok=()=>true){
    const l=await Promise.all(Object.keys(saved).map(async id=>{const p=find(id);if(!p||p.fixed||!ok(id))return [];const had=drawn.get(id);if(had&&Date.now()-had.at<6e5)return had.l;const key=keyOf(id);if(!key&&!p.custom)return [];
      try{const r=await call(p,saved[id].region,key,id==='openrouter'?'/models?output_modalities=image':'/models',{signal:AbortSignal.timeout(12000)});if(!r.ok){await r.body?.cancel();return []}const d=await r.json(),l=(Array.isArray(d?.data)?d.data:[]).filter(m=>typeof m?.id==='string'&&(id==='openrouter'?m.architecture?.output_modalities?.includes('image'):DRAWS.test(m.id)&&!/vision|embed/i.test(m.id))).map(m=>({id,name:p.name,model:m.id.replace(/^models\//,'')})).slice(0,40);drawn.set(id,{at:Date.now(),l});return l}catch{return []}}));
    return {list:l.flat()};
  }
  async function picture(b){
    const p=find(b.id);if(!p||!saved[p.id])return {error:'Connect this AI first, in Connect an AI.'};const key=keyOf(p.id),prompt=String(b.prompt||'').trim().slice(0,4000),model=String(b.model||'').slice(0,200);if(!prompt||!model)return {error:'Say what should be in the picture.'};
    try{
      const chat=p.id==='openrouter',r=await call(p,saved[p.id].region,key,chat?'/chat/completions':'/images/generations',{method:'POST',signal:AbortSignal.timeout(180000),body:JSON.stringify(chat?{model,modalities:['image','text'],messages:[{role:'user',content:prompt}]}:{model,prompt,n:1})});if(!r.ok)return {error:await problem(p,r,key)};
      const d=await r.json(),x=chat?d.choices?.[0]?.message?.images?.[0]?.image_url?.url:d.data?.[0]?.b64_json||d.data?.[0]?.url;if(typeof x!=='string'||!x)return {error:p.name+' answered without a picture.'};let data;
      if(/^https:\/\//.test(x)){const q=await fetch(x,{signal:AbortSignal.timeout(60000)});if(!q.ok)return {error:'The picture could not be fetched.'};data=Buffer.from(await q.arrayBuffer())}else data=Buffer.from(x.slice(x.startsWith('data:')?x.indexOf(',')+1:0),'base64');
      const ext=data.subarray(1,4).toString()==='PNG'?'png':data[0]===0xff&&data[1]===0xd8?'jpg':data.subarray(8,12).toString()==='WEBP'?'webp':'';if(!ext||data.length>40e6)return {error:p.name+' sent something that is not a picture.'};return {data,ext};
    }catch(e){return {error:offline(p,e)}}
  }
  return {manage,chat,limits,forward,refresh,picture,pictureModels};
}
