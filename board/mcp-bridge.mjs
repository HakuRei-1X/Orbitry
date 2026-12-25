// Connectors for Codex and OpenCode. They start this small MCP server; it only passes calls on to Orbitry, which asks the user,
// makes the call itself and sends back the answer. So neither of them ever sees a key.
import http from 'node:http';
const URL0=process.env.ORBITRY_LINK_URL||'',KEY=process.env.ORBITRY_LINK_KEY||'';
const out=o=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...o})+'\n');
// No time limit here: the user may take a while to answer.
const ask=(path,body)=>new Promise((ok,no)=>{const s=JSON.stringify(body||{}),r=http.request(URL0+path,{method:'POST',headers:{'content-type':'application/json','content-length':Buffer.byteLength(s),authorization:'Bearer '+KEY}},res=>{let t='';res.setEncoding('utf8');res.on('data',d=>t+=d);res.on('end',()=>{try{ok(JSON.parse(t))}catch{no(Error('Orbitry did not answer.'))}})});r.on('error',()=>no(Error('Orbitry did not answer.')));r.end(s)});
async function handle(m){
  if(m.method==='initialize')return {protocolVersion:m.params?.protocolVersion||'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'orbitry-connectors',version:'1.0.0'},instructions:'Tools the user connected in Orbitry. The user may be asked before each call.'};
  if(m.method==='ping')return {};
  if(m.method==='tools/list')return {tools:(await ask('/link/list')).tools||[]};
  if(m.method==='tools/call'){const r=await ask('/link/call',{tool:String(m.params?.name||''),input:m.params?.arguments||{}});return {content:[{type:'text',text:String(r.text??r.error?.message??'No answer.')}],...(r.bad||r.error?{isError:true}:{})}}
  throw Object.assign(Error('Method not found'),{code:-32601});
}
let buf='';process.stdin.setEncoding('utf8');
process.stdin.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\n'))>=0){const l=buf.slice(0,i).trim();buf=buf.slice(i+1);let m;try{m=JSON.parse(l)}catch{continue}if(m?.id==null||!m.method)continue;handle(m).then(result=>out({id:m.id,result}),e=>out({id:m.id,error:{code:e.code||-32603,message:e.message}}))}});
process.stdin.on('end',()=>process.exit(0));
