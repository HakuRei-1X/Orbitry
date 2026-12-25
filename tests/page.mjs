// Headless Edge over CDP, no packages.
import fs from 'node:fs';import path from 'node:path';import {spawn,spawnSync} from 'node:child_process';
const EDGE=['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync),sleep=ms=>new Promise(r=>setTimeout(r,ms));
export async function open(t,{width=1600,height=900,url='/',init=''}={}){
  const dir=path.join(t.run,'edge-'+Date.now().toString(36));fs.mkdirSync(dir,{recursive:true});
  const edge=spawn(EDGE,['--headless=new','--remote-debugging-port=0','--user-data-dir='+dir,'--no-first-run','--no-default-browser-check','--disable-extensions','--disable-sync','--disable-background-networking','--force-device-scale-factor=1','--window-size='+width+','+height,'about:blank'],{stdio:'ignore',windowsHide:true});
  let info='';for(let i=0;i<150&&!info.includes('\n');i++){try{info=fs.readFileSync(path.join(dir,'DevToolsActivePort'),'utf8')}catch{}await sleep(100)}
  const kill=()=>spawnSync('taskkill',['/PID',String(edge.pid),'/T','/F'],{windowsHide:true});
  if(!info){kill();throw Error('Edge did not start.')}
  const list=await(await fetch('http://127.0.0.1:'+info.split('\n')[0]+'/json')).json(),ws=new WebSocket(list.find(x=>x.type==='page').webSocketDebuggerUrl);
  await new Promise((ok,no)=>{ws.onopen=ok;ws.onerror=()=>no(Error('CDP failed'))});
  let id=0;const pend=new Map(),errors=[],loads=[];
  const send=(method,params={})=>new Promise((ok,no)=>{pend.set(++id,{ok,no,method});ws.send(JSON.stringify({id,method,params}))});
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pend.get(m.id);pend.delete(m.id);return m.error?p.no(Error(p.method+': '+m.error.message)):p.ok(m.result)}
    if(m.method==='Page.loadEventFired')loads.splice(0).forEach(f=>f());
    if(m.method==='Runtime.exceptionThrown'){const x=m.params.exceptionDetails;errors.push((x.exception?.description||x.text)+' @'+(x.url||'').split('/').pop()+':'+(x.lineNumber+1))}
    if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push('console: '+m.params.args.map(a=>a.value??a.description).join(' '));
    if(m.method==='Log.entryAdded'&&m.params.entry.level==='error'&&!/ERR_BLOCKED_BY_CLIENT/.test(m.params.entry.text))errors.push('log: '+m.params.entry.text+' '+(m.params.entry.url||''))};
  for(const d of ['Page','Runtime','Network','Log'])await send(d+'.enable');
  await send('Network.setExtraHTTPHeaders',{headers:{'x-orbitry-session':t.session}});
  await send('Network.setBlockedURLs',{urls:['https://*']}); // Nothing leaves this PC, session header included.
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  if(!process.env.LEARN)await send('Page.addScriptToEvaluateOnNewDocument',{source:'window.orbitryLearnWait=1e9'});
  if(!process.env.RECAP)await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.orbitryRecap='off'"});
  if(init)await send('Page.addScriptToEvaluateOnNewDocument',{source:init});
  const evaluate=async x=>{const r=await send('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true,userGesture:true});if(r.exceptionDetails)throw Error((r.exceptionDetails.exception?.description||r.exceptionDetails.text)+' in: '+x.slice(0,120));return r.result.value};
  const waitFor=async(x,ms=10000)=>{const end=Date.now()+ms;for(;;){const v=await evaluate(x).catch(()=>false);if(v)return v;if(Date.now()>end)throw Error('waitFor timed out: '+x.slice(0,200));await sleep(60)}};
  // text: pick the first visible match containing it.
  const box=(sel,text='')=>evaluate(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.getClientRects().length&&x.textContent.includes(${JSON.stringify(text)}));if(!e)return null;e.scrollIntoView({block:'nearest',inline:'nearest'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  const mouse=(type,p,o={})=>send('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:'left',clickCount:1,...o});
  async function click(sel,text){await waitFor(`!![...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.getClientRects().length&&x.textContent.includes(${JSON.stringify(text||'')}))`,5000);const p=await box(sel,text);await mouse('mouseMoved',p,{button:'none'});await mouse('mousePressed',p);await mouse('mouseReleased',p)}
  async function wheel(sel,dx,dy,text){const p=await box(sel,text);if(!p)throw Error('Nothing to scroll: '+sel);await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:p.x,y:p.y,deltaX:dx,deltaY:dy})}
  const VK={Enter:13,Escape:27,Tab:9,Backspace:8,Delete:46,ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40};
  async function key(k,{ctrl,shift,alt}={}){const o={key:k,code:VK[k]?k:/\d/.test(k)?'Digit'+k:'Key'+k.toUpperCase(),windowsVirtualKeyCode:VK[k]||k.toUpperCase().charCodeAt(0),modifiers:(alt?1:0)|(ctrl?2:0)|(shift?8:0)};
    await send('Input.dispatchKeyEvent',{type:k==='Enter'&&!ctrl?'keyDown':'rawKeyDown',...o,...(k==='Enter'?{text:'\r'}:{})});await send('Input.dispatchKeyEvent',{type:'keyUp',...o})}
  const type=async(sel,text)=>{if(sel)await click(sel);await send('Input.insertText',{text})};
  const screenshot=async file=>{const r=await send('Page.captureScreenshot',{format:'png'});fs.mkdirSync(path.dirname(path.resolve(file)),{recursive:true});fs.writeFileSync(file,Buffer.from(r.data,'base64'));return file};
  const resize=(w,h)=>send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
  const goto=async u=>{const p=new Promise(r=>loads.push(r));await send('Page.navigate',{url:t.base+u});await Promise.race([p,sleep(15000)])};
  const reload=async()=>{const p=new Promise(r=>loads.push(r));await send('Page.reload');await Promise.race([p,sleep(15000)])};
  const close=async()=>{try{await Promise.race([send('Browser.close'),sleep(800)])}catch{}try{ws.close()}catch{}if(edge.exitCode===null)kill()};
  try{await goto(url)}catch(e){await close();throw e}
  return {eval:evaluate,waitFor,click,wheel,key,type,screenshot,resize,reload,goto,send,errors,close};
}
