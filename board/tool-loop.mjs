import {tools,run} from './model-tools.mjs';

const event=data=>'data: '+JSON.stringify(data)+'\n\n';
const pure=new Set(['calculate','convert_units','text_stats']);
async function* packets(response){
  if(response.headers.get('content-type')?.includes('application/json')){
    yield await response.json();
    return;
  }
  let pending='';
  for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
    const lines=(pending+chunk).split('\n');
    pending=lines.pop();
    for(const line of lines){
      if(!line.startsWith('data:'))continue;
      const raw=line.slice(5).trim();
      if(raw==='[DONE]')return;
      if(raw)yield JSON.parse(raw);
    }
  }
  const raw=pending.replace(/^data:\s*/,'').trim();
  if(raw&&raw!=='[DONE]')yield JSON.parse(raw);
}

// Cache only pure operations for this turn. Live readings always run afresh.
export async function* toolStream(response,request,body,rounds=1){
  const cache=new Map();
  let messages=body.messages;
  try{
    for(let round=0;;round++){
      const calls=new Map();
      let content='',size=0;
      for await(const packet of packets(response)){
        if(packet.error){yield event(packet);return}
        const choice=packet.choices?.[0],delta=choice?.delta??choice?.message;
        if(delta?.content)content+=delta.content;
        for(const [n,part] of (delta?.tool_calls||[]).entries()){
          const i=part.index??n;
          if(round>=rounds||!Number.isInteger(i)||i<0||i>=4||(size+=JSON.stringify(part).length)>131072)throw Error();
          const call=calls.get(i)||{id:'',type:'function',function:{name:'',arguments:''}};
          if(part.id)call.id=part.id;
          call.function.name+=part.function?.name||'';
          const args=part.function?.arguments??'';
          call.function.arguments+=typeof args==='string'?args:JSON.stringify(args);
          calls.set(i,call);
        }
        if(!delta?.tool_calls||delta.content||packet.timings||packet.usage)yield event({...packet,orbitryRound:round});
      }
      if(!calls.size){yield 'data: [DONE]\n\n';return}
      const batch=[...calls.values()];
      messages=[...messages,{role:'assistant',content,tool_calls:batch}];
      let fresh=false;
      for(const [i,call] of batch.entries()){
        call.id||='orbitry_'+round+'_'+i;
        const name=call.function.name;
        if(!tools.some(t=>t.function.name===name))throw Error();
        let result,cached=false;
        try{
          const args=JSON.parse(call.function.arguments||'{}');
          const key=pure.has(name)&&!Array.isArray(args)&&typeof args==='object'&&JSON.stringify([name,Object.entries(args).sort(([a],[b])=>a<b?-1:a>b?1:0)]);
          cached=!!key&&cache.has(key);
          result=cached?cache.get(key):run(name,args);
          if(key&&!cached)cache.set(key,result);
          if(!cached)fresh=true;
        }catch{result={error:'Invalid arguments or undefined result'}}
        yield event({orbitryTool:name,cached});
        messages.push({role:'tool',tool_call_id:call.id,content:JSON.stringify(result)});
      }
      if(!fresh)rounds=round+1;
      response=await request({...body,messages,...(round+1<rounds?{tools}:{})});
      if(!response.ok)throw Error();
    }
  }catch{yield event({error:{message:'Local tool request failed. Check model tool support or turn off tools.'}})}
}
export {tools};
