// Loaded by omp inside each run. Every tool call asks Tandem first; without a clear yes nothing happens.
export default async function(pi){
  const url=process.env.HARNESS_URL,key=process.env.HARNESS_KEY;
  const say=async(path,body)=>{const r=await fetch(url+path,{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error(String(r.status));return r.json()};
  pi.on('tool_call',async e=>{
    let r=null;
    // A question to the user can stay open for a long time, so the answer is asked for in short turns.
    try{do r=await say('/gate',{id:e.toolCallId,tool:e.toolName,input:e.input});while(r.wait)}catch{r=null}
    if(r?.allow!==true)return {block:true,reason:r?.reason||'Tandem did not allow this.'};
  });
  await say('/hello',{});
}
