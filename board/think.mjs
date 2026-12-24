// A limit for thinking only. Past it, the model is stopped in the middle of its thoughts and answers at once with what it has.
export const capOf=n=>+n>=200?Math.min(Math.round(+n),1e6):0;
// notes: what it had thought so far. Without them it would start thinking all over again.
export const answerNow=(notes='')=>'[The thinking limit the user set is reached. Do not think any further. Take the next step you need right away, or answer the user now with what you have, and say plainly what is not certain.'+(String(notes).trim()?' Your thoughts so far, as notes:\n'+String(notes).trim().slice(-6000):'')+']';
const roughly=s=>Math.ceil(s.length/4);
// For services that answer in chat-completions form. run: {cap, spent, hit} for one whole reply, also over several steps.
// again(text) asks the same thing once more with that text added and with as little thinking as the service allows.
export function capThinking(r,run,again,cut=()=>{}){
  if(!run?.cap||run.hit||!r?.body||!/event-stream/i.test(r.headers.get('content-type')||''))return r;
  async function* flow(){
    const reader=r.body.getReader(),dec=new TextDecoder();let buf='',thought='',busy=false;
    try{for(;;){
      const {value,done}=await reader.read();if(done)break;buf+=dec.decode(value,{stream:true});const at=buf.lastIndexOf('\n');if(at<0)continue;const part=buf.slice(0,at+1);buf=buf.slice(at+1);
      for(const l of part.split('\n')){if(!l.startsWith('data:'))continue;let d;try{d=JSON.parse(l.slice(5)).choices?.[0]?.delta}catch{continue}if(!d)continue;
        const t=d.reasoning_content||d.reasoning;if(typeof t==='string')thought+=t;if(d.content&&String(d.content).trim()||d.tool_calls?.length)busy=true}
      // Once it writes or picks a tool, the thinking is over by itself.
      if(!busy&&run.spent+roughly(thought)>=run.cap){
        run.hit=true;run.spent+=roughly(thought);await reader.cancel().catch(()=>{});yield Buffer.from(part);cut(run.spent,thought);
        const n=await again(answerNow(thought));if(!n?.ok||!n.body)throw Error('No answer after the thinking limit.');
        for await(const c of n.body)yield Buffer.from(c);return;
      }
      yield Buffer.from(part);
    }
    if(buf)yield Buffer.from(buf);if(!run.hit)run.spent+=roughly(thought)}finally{reader.cancel().catch(()=>{})}
  }
  const it=flow();
  return new Response(new ReadableStream({async pull(c){try{const {value,done}=await it.next();if(done)c.close();else c.enqueue(new Uint8Array(value))}catch(e){c.error(e)}},cancel(){return it.return?.()}}),{status:r.status,headers:{'content-type':r.headers.get('content-type')}});
}
