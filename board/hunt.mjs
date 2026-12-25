// Bug Hunter: opens a page in a hidden Edge or Chrome of its own, tries everything on it and writes down what breaks, with pictures of the moments before.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomBytes} from 'node:crypto';
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),cut=(s,n)=>String(s??'').replace(/\s+/g,' ').trim().slice(0,n);
const NONSENSE={email:['not an email','a@b'],number:['-99999999999','1e309','abc'],date:['0001-01-01'],tel:['++--'],url:['http://'],default:['','   ','<b>"\'&;%00\\','😀'.repeat(40),'x'.repeat(3000)]};
const FIND=`(()=>{const seen=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>2&&r.height>2&&s.visibility!=='hidden'&&s.display!=='none'&&!e.disabled&&!e.closest('[inert],[aria-hidden=true]')};
const way=e=>{const p=[];for(let x=e;x&&x!==document.documentElement&&p.length<12;x=x.parentElement){if(x.id&&document.querySelectorAll('#'+CSS.escape(x.id)).length===1){p.unshift('#'+CSS.escape(x.id));break}const k=[...x.parentElement.children].filter(y=>y.tagName===x.tagName);p.unshift(x.tagName.toLowerCase()+(k.length>1?':nth-of-type('+(k.indexOf(x)+1)+')':''))}return p.join('>')};
const say=e=>(e.innerText||e.value||e.getAttribute('aria-label')||e.title||e.alt||e.placeholder||e.name||e.id||e.tagName.toLowerCase()).replace(/\\s+/g,' ').trim().slice(0,50);
const click=[...document.querySelectorAll('button,a[href],input[type=button],input[type=submit],input[type=checkbox],input[type=radio],select,summary,[role=button],[role=tab],[role=menuitem],[onclick],[tabindex="0"]')].filter(seen).filter(e=>e.tagName!=='A'||!/^(mailto|tel):/i.test(e.getAttribute('href'))).map(e=>({way:way(e),say:say(e),tag:e.tagName.toLowerCase()}));
const type=[...document.querySelectorAll('input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden]):not([type=image]):not([type=reset]),textarea,[contenteditable=true]')].filter(seen).map(e=>({way:way(e),say:say(e),type:e.type||'text'}));return {click,type}})()`;
const LOOK=`(()=>{const w=document.documentElement.clientWidth,wide=document.documentElement.scrollWidth-w,out=[];if(wide>4)for(const e of document.body.querySelectorAll('*')){const r=e.getBoundingClientRect();if(r.right>w+4&&r.width>8&&getComputedStyle(e).position!=='fixed'){out.push(e.tagName.toLowerCase()+(e.id?'#'+e.id:e.classList[0]?'.'+e.classList[0]:''));if(out.length>3)break}}
return {w,wide,who:out,img:[...document.images].filter(i=>i.complete&&!i.naturalWidth&&(i.getAttribute('src')||'')).map(i=>i.getAttribute('src').slice(0,120)),blank:!document.body||!document.body.innerText.trim()&&!document.querySelector('canvas,svg,img,video,input,button')}})()`;
export function createHunt({spawn,browser}){
  const runs=new Map();let proving=null;
  async function drive(run,url,limit){
    const exe=browser();if(!exe)throw Error('Edge or Chrome is needed for this.');const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'orbitry-hunt-')),env={...process.env};for(const k of Object.keys(env))if(/_API_KEY$|_TOKEN$|^ORBITRY_/i.test(k))delete env[k];
    const p=spawn(exe,['--headless=new','--remote-debugging-port=0','--user-data-dir='+path.join(tmp,'p'),'--no-first-run','--no-default-browser-check','--disable-extensions','--disable-sync','--disable-background-networking','--mute-audio','--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true,env});let ws;
    const end=()=>{try{ws?.close()}catch{}try{spawn('taskkill',['/PID',String(p.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'})}catch{}setTimeout(()=>fs.rm(tmp,{recursive:true,force:true,maxRetries:8,retryDelay:400},()=>{}),700)};run.end=end;
    try{
      let info='';for(let i=0;i<150&&!info.includes('\n');i++){try{info=fs.readFileSync(path.join(tmp,'p','DevToolsActivePort'),'utf8')}catch{}await sleep(100)}if(!info)throw Error('The hidden browser did not start.');
      const list=await(await fetch('http://127.0.0.1:'+info.split('\n')[0]+'/json')).json();ws=new WebSocket(list.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((ok,no)=>{ws.onopen=ok;ws.onerror=()=>no(Error('The hidden browser did not answer.'))});
      let id=0,loaded=null,offline=false,frames=[],steps=[],phase='';const wait=new Map(),home=new URL(url),bugs=run.bugs,by=new Map(),names=new Map(),asked=new Map();
      const cdp=(method,params={},ms=8000)=>new Promise((ok,no)=>{const n=++id,t=setTimeout(()=>{wait.delete(n);no(Error('late'))},ms);wait.set(n,{ok:v=>{clearTimeout(t);ok(v)},no:e=>{clearTimeout(t);no(e)}});try{ws.send(JSON.stringify({id:n,method,params}))}catch(e){no(e)}});
      const bug=(kind,title,detail='',key=title)=>{key=kind+key;const had=by.get(key);if(had){had.times++;return}if(bugs.length>=40)return;const b={id:randomBytes(6).toString('hex'),kind,title:cut(title,200),detail:cut(detail,900),steps:steps.slice(-6),times:1,frames:frames.slice(-8),size:phase};by.set(key,b);bugs.push(b)};
      const pathOf=u=>{try{const x=new URL(u);return x.host===home.host?x.pathname.replace(/^\/[0-9a-f]{36}\//,''):x.host+x.pathname}catch{return cut(u,120)}},own=u=>{try{return new URL(u).host===home.host}catch{return false}};
      ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const w=wait.get(m.id);wait.delete(m.id);return m.error?w?.no(Error(m.error.message)):w?.ok(m.result)}const x=m.params;
        if(m.method==='Page.loadEventFired')loaded?.();
        else if(m.method==='Page.javascriptDialogOpening')cdp('Page.handleJavaScriptDialog',{accept:x.type==='alert'}).catch(()=>{});
        else if(m.method==='Runtime.exceptionThrown'){const d=x.exceptionDetails,t=(d.exception?.description||d.text||'').split('\n'),f=d.stackTrace?.callFrames?.[0],u=f?.url||d.url||'';bug('error',t[0],(u?'In '+pathOf(u)+':'+((f?.lineNumber??d.lineNumber)+1)+'. ':'')+(offline?'The internet was off. ':'')+t.slice(1,4).join(' '),t[0]+pathOf(u)+(f?.lineNumber??d.lineNumber))}
        else if(m.method==='Runtime.consoleAPICalled'&&x.type==='error'&&!offline)bug('console','Error in the console',x.args.map(a=>a.value??a.description??'').join(' '),cut(x.args.map(a=>a.value??a.description??'').join(' '),80));
        else if(m.method==='Network.requestWillBeSent')names.set(x.requestId,x.request.url);
        else if(m.method==='Network.responseReceived'&&x.response.status>=400&&!/favicon\.ico$/.test(x.response.url)&&own(x.response.url))bug('missing',(x.response.status===404?'A file is missing: ':'The server answered '+x.response.status+': ')+pathOf(x.response.url));
        else if(m.method==='Network.loadingFailed'&&!offline&&!x.canceled&&own(names.get(x.requestId)||'')&&!/BLOCKED_BY|ERR_ABORTED/.test(x.errorText+x.blockedReason))bug('missing','Could not load '+pathOf(names.get(x.requestId)),x.errorText);
        // Nothing is sent to anyone else: only reading is allowed outside the page's own address, and never this PC's other programs.
        else if(m.method==='Fetch.requestPaused'){let ok=false;try{const u=new URL(x.request.url);ok=u.host===home.host||/^(data|blob):$/.test(u.protocol)||x.request.method==='GET'&&/^https?:$/.test(u.protocol)&&!/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[|0\.)/i.test(u.host)}catch{}cdp(ok?'Fetch.continueRequest':'Fetch.failRequest',{requestId:x.requestId,...(ok?{}:{errorReason:'BlockedByClient'})}).catch(()=>{})}
      };
      for(const d of ['Page','Runtime','Network','DOM'])await cdp(d+'.enable');await cdp('Fetch.enable',{patterns:[{urlPattern:'*'}]});await cdp('Browser.setDownloadBehavior',{behavior:'deny'}).catch(()=>{});
      const js=async x=>{const r=await cdp('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true},5000);if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value};
      const snap=async say=>{try{const r=await cdp('Page.captureScreenshot',{format:'jpeg',quality:45,clip:{x:0,y:0,width:run.w,height:run.h,scale:Math.min(1,720/run.w)}},4000);frames.push({say:cut(say,120),src:r.data});if(frames.length>10)frames.shift();run.view={say:cut(say,120),src:r.data}}catch{}};
      const size=(w,h,name)=>{run.w=w;run.h=h;phase=name;return cdp('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<500})};
      const load=async()=>{const l=new Promise(r=>{loaded=r});await cdp('Page.navigate',{url});await Promise.race([l,sleep(12000)]);loaded=null;await sleep(350)};
      const late=()=>run.stop||Date.now()>limit;
      const step=async(say,fn)=>{steps.push(say);if(steps.length>30)steps.shift();run.say=say;run.n++;try{await fn()}catch(e){if(e.message==='late')throw e}await sleep(130);await js('1');await snap(say)};
      const press=async(x,say)=>{const r=await js(`(()=>{const e=document.querySelector(${JSON.stringify(x.way)});if(!e)return null;e.scrollIntoView({block:'center',inline:'center',behavior:'instant'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);if(!r)return;const o={x:r.x,y:r.y,button:'left',clickCount:1};await cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x:r.x,y:r.y},5000);await cdp('Input.dispatchMouseEvent',{type:'mousePressed',...o},5000);await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',...o},5000);await js('1')};
      const check=async say=>{const l=await js(LOOK).catch(e=>{if(e.message==='late')throw e;return null});if(!l)return;for(const i of l.img)bug('missing','A picture does not show: '+i);if(run.w<500&&l.w>700)bug('layout','The page is not set up for phones','On a phone it shows as a tiny desktop page. It needs <meta name="viewport" content="width=device-width, initial-scale=1">.');if(l.wide>4)bug('layout','The page is wider than the screen at '+phase,l.wide+' pixels stick out'+(l.who.length?', from '+l.who.join(', '):'')+'.');if(l.blank)bug('layout','The page is empty '+say,'Nothing to see and nothing to press.','blank')};
      const here=async()=>{const u=await js('location.href').catch(e=>{if(e.message==='late')throw e;return ''});if(u.split('#')[0]!==url.split('#')[0]){await load();steps=['Open the page']}};
      const safe=async fn=>{try{await fn()}catch(e){if(e.message!=='late')throw e;if(run.stop)return;bug('freeze','The page froze','It stopped answering for 5 seconds after: '+(steps.at(-1)||'opening the page'),steps.at(-1));await cdp('Runtime.terminateExecution',{},1500).catch(()=>{});await load().catch(()=>{});steps=['Open the page']}};
      await size(1280,800,'desktop size');await safe(()=>step('Open the page',load));if(!(await js('document.body?1:0').catch(()=>0)))throw Error('The page did not open.');await safe(()=>check('after it opened'));
      const tried=new Set(),clicks=async(max,tag='')=>{for(let i=0;i<max&&!late();i++){const f=await js(FIND).catch(()=>null),x=f?.click.find(x=>!tried.has(tag+x.way+x.say));if(!x)return;tried.add(tag+x.way+x.say);await safe(async()=>{await step((x.tag==='a'?'Follow ':'Click ')+'"'+x.say+'"',()=>press(x));await check('after clicking "'+x.say+'"');await here()})}};
      if(run.quick){ // A short look when something was just built: one picture, a few clicks, then the phone size.
        const shot=async w=>(await cdp('Page.captureScreenshot',{format:'jpeg',quality:55,clip:{x:0,y:0,width:run.w,height:run.h,scale:w/run.w}},4000).catch(()=>null))?.data;
        run.desk=await shot(480);await clicks(run.quick);if(!late())await safe(async()=>{await size(375,740,'phone size');await load();await check('at phone size');run.phone=await shot(200)});return;
      }
      const fields=(await js(FIND).catch(()=>null))?.type||[];
      for(const f of fields.slice(0,12)){if(late())break;for(const v of (NONSENSE[f.type]||[]).concat(NONSENSE.default).slice(0,5)){if(late())break;await safe(()=>step('Type '+(v.trim()?'"'+cut(v,24)+(v.length>24?'…':'')+'"':'nothing')+' into "'+f.say+'" and press Enter',async()=>{
        await js(`(()=>{const e=document.querySelector(${JSON.stringify(f.way)});if(!e)return;e.focus();if('value'in e){const d=Object.getOwnPropertyDescriptor(e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value');d.set.call(e,'')}else e.textContent='';e.dispatchEvent(new Event('input',{bubbles:true}))})()`);if(v)await cdp('Input.insertText',{text:v},5000);await js(`document.activeElement?.dispatchEvent(new Event('change',{bubbles:true}))`);
        for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13,...(type==='keyDown'?{text:'\r'}:{})},5000);await js('1')}));await here()}}
      await clicks(45);
      for(const [w,h,name] of [[768,1024,'tablet size'],[375,740,'phone size']]){if(late())break;await safe(async()=>{await size(w,h,name);await step('Change the window to '+name,load);await check('at '+name)});if(w===375)await clicks(15,'phone')}
      if(!late())await safe(async()=>{await size(1280,800,'desktop size');await load();offline=true;await cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});await step('Turn the internet off',()=>js('1'));await clicks(12,'off')});
      if(!run.stop)run.full=Date.now()<limit;
    }finally{end();run.end=null}
  }
  return {
    start(url,{seconds=90}={}){
      if([...runs.values()].some(r=>r.state==='run'))throw Error('Bug Hunter is already busy. Stop it first.');for(const k of [...runs.keys()].slice(0,-2))runs.delete(k);
      const id=randomBytes(9).toString('hex'),run={id,url,state:'run',say:'Starting…',n:0,bugs:[],w:1280,h:800,at:Date.now()};runs.set(id,run);
      drive(run,url,Date.now()+seconds*1000).then(()=>{run.state=run.stop?'stopped':'done'},e=>{run.state=run.stop?'stopped':'failed';run.error=cut(e.message,200)});return {id};
    },
    // Opens a finished page once. Bugs that stop it from working and things that are only worth a look are kept apart.
    async proof(url){
      if(proving)await proving.catch(()=>{});const run={url,quick:6,state:'run',say:'',n:0,bugs:[],w:1280,h:800,at:Date.now()};
      proving=drive(run,url,Date.now()+15000);try{await proving}finally{proving=null}
      const jpg=x=>x?'data:image/jpeg;base64,'+x:'',say=b=>({title:b.title,detail:cut(b.detail,300),after:b.steps.at(-1)||''}),hard=b=>b.kind!=='layout'||/is empty/.test(b.title);
      return {ok:!run.bugs.some(hard),clicks:Math.max(0,run.n-1),bugs:run.bugs.filter(hard).slice(0,6).map(say),minor:run.bugs.filter(b=>!hard(b)).slice(0,3).map(say),desk:jpg(run.desk),phone:jpg(run.phone),ms:Date.now()-run.at};
    },
    look(id){const r=runs.get(id);if(!r)throw Error('That hunt is gone.');return {state:r.state,say:r.say,n:r.n,error:r.error,full:r.full,view:r.view,secs:Math.round((Date.now()-r.at)/1000),bugs:r.bugs.map(({frames,...b})=>({...b,film:frames.length}))}},
    film(id,bug){const b=runs.get(id)?.bugs.find(b=>b.id===bug);if(!b)throw Error('That recording is gone.');return {frames:b.frames}},
    stop(id){const r=runs.get(id);if(r?.state==='run'){r.stop=true;r.end?.()}return {ok:true}},
    get busy(){return [...runs.values()].some(r=>r.state==='run')}
  };
}
