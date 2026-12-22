(()=>{
const panel=document.createElement('aside');
panel.id='codeCanvas';panel.hidden=true;panel.setAttribute('aria-label','Canvas');
panel.innerHTML=`<header><strong>Canvas</strong><select aria-label="Code language"></select><button data-do="run" class="run"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.800v8.400L10 6z"/></svg><span>Run</span></button><button data-do="diff">Changes</button><button data-do="expand" title="Toggle full width">Expand</button><button data-do="min" title="Minimize Canvas" aria-label="Minimize Canvas">−</button><button data-do="close" aria-label="Close Canvas">×</button></header><div class="canvasBody"><div class="canvasEditor"></div><div class="runGrip" data-grip="code" role="separator" aria-orientation="horizontal" aria-label="Resize result" title="Drag to resize · Double-click to reset" tabindex="0" hidden></div><section class="canvasRun" aria-label="Result" hidden><header><b>Result</b><span class="runState" role="status"></span><span class="runZoom" hidden><button data-do="zoomout" aria-label="Smaller" title="Smaller">−</button><button data-do="zoom" title="Back to 100%">100%</button><button data-do="zoomin" aria-label="Larger" title="Larger">+</button></span><button data-do="runfull" title="Give the result all the space">Full</button><button data-do="runhide" aria-label="Close result">×</button></header><div class="runPage" hidden></div><div class="runGrip" data-grip="page" role="separator" aria-orientation="horizontal" aria-label="Resize text output" title="Drag to resize · Double-click to reset" tabindex="0"></div><pre class="runOut" tabindex="0"></pre><form class="runIn" hidden><input aria-label="Type for the program" placeholder="Type for the program, then Enter" autocomplete="off" spellcheck="false"><button>Send</button></form></section></div><footer><button data-do="copy">Copy</button><button data-do="save">Save copy</button><button data-do="code">VS Code ↗</button><button data-do="idle">IDLE ↗</button><button data-do="show">Explorer ↗</button></footer><output aria-live="polite"></output>`;
const resume=document.createElement('button');
resume.id='resumeCanvas';resume.className='btn';resume.textContent='Canvas';resume.hidden=true;
document.querySelector('#usageBtn').before(resume);document.body.append(panel);
function visible(on){
 panel.hidden=!on;document.documentElement.classList.toggle('canvasOpen',on);
 resume.hidden=on||!modified;window.dispatchEvent(new Event('resize'));
}
window.minimizeCanvas=()=>{if(!panel.hidden&&!loading)visible(false)};
resume.onclick=()=>{visible(true);editor?.focus()};
document.addEventListener('click',e=>{if(e.target.closest('[data-space],#dockBtn,#goHome'))window.minimizeCanvas()},true);
const pick=panel.querySelector('select'),host=panel.querySelector('.canvasEditor'),status=panel.querySelector('output'),button=k=>panel.querySelector('[data-do='+k+']');
const langs={plaintext:'txt',javascript:'js',typescript:'ts',python:'py',rust:'rs',html:'html',css:'css',json:'json',markdown:'md',shell:'sh',powershell:'ps1',cpp:'cpp',c:'c',csharp:'cs',java:'java',go:'go',lua:'lua',sql:'sql',xml:'xml',yaml:'yaml',ruby:'rb',php:'php',swift:'swift',kotlin:'kt',bat:'bat',toml:'toml'};
for(const l in langs)pick.add(new Option(l,l));
let origin,ready,editor,source,modified,ref,loading=false,diff=false;
function load(){
 return ready??=new Promise((ok,no)=>{
  const s=document.createElement('script');s.src='/canvas/vs/loader.js';s.onerror=no;
  s.onload=()=>{window.require.config({paths:{vs:'/canvas/vs'}});window.require(['vs/editor/editor.main'],ok,no)};
  document.head.append(s);
 });
}
function display(){
 editor?.dispose();host.replaceChildren();
 const options={theme:'vs-dark',automaticLayout:true,minimap:{enabled:false},fontSize:14,padding:{top:14},scrollBeyondLastLine:false,wordWrap:'on',renderSideBySide:panel.clientWidth>830,links:false};
 if(diff){editor=monaco.editor.createDiffEditor(host,options);editor.setModel({original:source,modified})}
 else editor=monaco.editor.create(host,{...options,model:modified});
 button('diff').setAttribute('aria-pressed',String(diff));
 editor.focus();
}
const runBox=panel.querySelector('.canvasRun'),runOut=panel.querySelector('.runOut'),runPage=panel.querySelector('.runPage'),runIn=panel.querySelector('.runIn'),runState=panel.querySelector('.runState');
// Sizes the user drags: how much of Canvas the result gets, and how much of the result the page gets. Remembered.
const body=panel.querySelector('.canvasBody'),SIZES={code:55,page:78,zoom:100},sizes={...SIZES};try{const v=JSON.parse(localStorage.runSizes||'{}');for(const k in SIZES)if(Number.isFinite(v[k]))sizes[k]=v[k]}catch{}
function fit(save){
 sizes.code=Math.max(15,Math.min(90,sizes.code));sizes.page=Math.max(15,Math.min(95,sizes.page));sizes.zoom=Math.max(25,Math.min(200,sizes.zoom));
 body.style.setProperty('--run',sizes.code+'%');runBox.style.setProperty('--page',sizes.page);runBox.style.setProperty('--log',100-sizes.page);runPage.style.setProperty('--zoom',sizes.zoom/100);button('zoom').textContent=sizes.zoom+'%';
 for(const g of body.querySelectorAll('.runGrip'))g.setAttribute('aria-valuenow',Math.round(sizes[g.dataset.grip]));if(save)localStorage.runSizes=JSON.stringify(sizes)}
for(const g of panel.querySelectorAll('.runGrip')){
 const k=g.dataset.grip,box=()=>(k==='code'?body:runBox).getBoundingClientRect(),end=()=>{document.documentElement.classList.remove('dragPane','dragRow');g.classList.remove('dragging');fit(true)};
 g.onpointerdown=e=>{if(e.button)return;e.preventDefault();g.setPointerCapture(e.pointerId);g.classList.add('dragging');document.documentElement.classList.add('dragPane','dragRow')};
 g.onpointermove=e=>{if(!g.hasPointerCapture(e.pointerId))return;const r=box(),top=k==='code'?r.top:runPage.getBoundingClientRect().top;sizes[k]=k==='code'?(r.bottom-e.clientY)/r.height*100:(e.clientY-top)/(r.bottom-top)*100;fit()};
 g.onlostpointercapture=end;g.ondblclick=()=>{sizes[k]=SIZES[k];fit(true)};
 g.onkeydown=e=>{const d={ArrowUp:-4,ArrowDown:4}[e.key];if(!d)return;e.preventDefault();sizes[k]+=k==='code'?-d:d;fit(true)};
}
function full(on){body.classList.toggle('runFull',on);const b=button('runfull');b.textContent=on?'Show code':'Full';b.setAttribute('aria-pressed',String(on))}
const zoomBar=panel.querySelector('.runZoom');new MutationObserver(()=>{zoomBar.hidden=runPage.hidden;panel.querySelector('[data-grip=page]').hidden=runPage.hidden}).observe(runPage,{attributes:true,attributeFilter:['hidden']});panel.querySelector('[data-grip=page]').hidden=true;fit();
const CAN={python:1,html:1,javascript:1};let job=null;
function runLabel(){const b=button('run');b.hidden=!CAN[pick.value]&&!job;b.querySelector('span').textContent=job?'Stop':'Run';b.classList.toggle('on',!!job);b.title=job?'Stop the program':'Run this code'}
function say(text,cls){if(!text)return;const at=runOut.scrollHeight-runOut.scrollTop-runOut.clientHeight<40,s=document.createElement('span');if(cls)s.className=cls;s.textContent=text;runOut.append(s);while(runOut.childNodes.length>3000)runOut.firstChild.remove();if(at)runOut.scrollTop=runOut.scrollHeight}
function frame(){const f=document.createElement('iframe');f.title='Your program';f.referrerPolicy='no-referrer';runPage.replaceChildren(f);runPage.hidden=false;return f}
function stopRun(){const j=job;job=null;j?.end?.();runIn.hidden=true;runLabel()}
function hideRun(){stopRun();runPage.replaceChildren();runBox.hidden=true;panel.querySelector('[data-grip=code]').hidden=true;full(false)}
// HTML and JavaScript run in a sandboxed frame: no access to Tandem, its data or the user's files.
const SHIM='<script>(()=>{const say=(k,a)=>parent.postMessage({tandemRun:KEY,k,text:a.map(x=>{try{return typeof x==="string"?x:x instanceof Error?String(x):JSON.stringify(x)}catch{return String(x)}}).join(" ")},"*");for(const k of ["log","info","warn","error"]){const o=console[k];console[k]=(...a)=>{o.apply(console,a);say(k,a)}}addEventListener("error",e=>say("error",[e.message+(e.lineno?" (line "+e.lineno+")":"")]));addEventListener("unhandledrejection",e=>say("error",[String(e.reason)]))})()<\/script>';
function runWeb(text,lang){
 const key=crypto.randomUUID(),shim=SHIM.replace('KEY',()=>JSON.stringify(key)),f=frame();f.setAttribute('sandbox','allow-scripts allow-forms allow-modals');
 const hear=e=>{if(e.source!==f.contentWindow||e.data?.tandemRun!==key)return;say(String(e.data.text).slice(0,20000)+'\n',e.data.k==='error'||e.data.k==='warn'?'bad':'')};
 window.addEventListener('message',hear);
 job={end(){window.removeEventListener('message',hear);f.remove();runPage.hidden=true;runState.textContent='Stopped'}};
 if(lang==='html')f.srcdoc=/<head[^>]*>/i.test(text)?text.replace(/<head[^>]*>/i,m=>m+shim):/<!doctype[^>]*>/i.test(text)?text.replace(/<!doctype[^>]*>/i,m=>m+shim):shim+text;
 else{f.srcdoc='<!doctype html><meta charset="utf-8">'+shim+'<body><script>'+text.replace(/<\/script/gi,'<\\/script')+'<\/script>';if(!/\bdocument\b/.test(text))runPage.hidden=true}
 runState.textContent='Running';
}
async function runPython(text){
 const ctl=new AbortController(),me=job={end(){ctl.abort();runPage.replaceChildren();runPage.hidden=true;runState.textContent='Stopped'}};let id='',ended=false;runState.textContent='Starting Python';
 const lost=()=>{runPage.replaceChildren();runPage.hidden=true;runState.textContent='Tandem restarted and the program ended. Run again to continue.'};
 try{
  const res=await post('/run',{action:'start',text},{signal:ctl.signal});
  if(!res.headers.get('content-type')?.includes('event-stream'))throw Error((await res.json().catch(()=>({}))).error||'Restart Tandem to run code.');
  runState.textContent='Running';if(/\binput\s*\(/.test(text)){runIn.hidden=false;runIn.firstChild.focus()}
  runIn.onsubmit=e=>{e.preventDefault();const i=runIn.firstChild,v=i.value;i.value='';if(id){say(v+'\n','typed');post('/run',{action:'input',id,text:v})}};
  const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();let buf='';
  for(;;){const {value,done}=await reader.read();if(done)break;buf+=value;const parts=buf.split('\n\n');buf=parts.pop();
   for(const part of parts){const d=JSON.parse(part.replace(/^data:\s*/,''));if(job!==me)return;
    if(d.id)id=d.id;else if(d.out)say(d.out);else if(d.err)say(d.err,/^\S+ - - \[/.test(d.err)?'typed':'bad');
    else if(d.url){const f=frame();f.setAttribute('sandbox','allow-scripts allow-forms allow-modals allow-same-origin');f.src=d.url;runState.textContent='Running at '+d.url}
    else if('exit' in d){ended=true;runPage.replaceChildren();runPage.hidden=true;runState.textContent=d.stopped?'Stopped':d.exit?'Ended with an error':'Finished';if(!d.exit&&!runOut.childNodes.length)say('The program finished without printing anything.','typed')}}}
   if(!ended&&job===me)lost();
 }catch(e){if(job===me&&id&&!ended)lost();else if(job===me){runState.textContent='Could not run';say(e.message+'\n','bad')}}
 finally{if(job===me){job=null;runIn.hidden=true;runLabel()}}
}
function run(){
 if(job)return stopRun();const text=modified.getValue();if(!text.trim())return status.textContent='Nothing to run.';
 runOut.replaceChildren();runPage.replaceChildren();runPage.hidden=true;runBox.hidden=false;panel.querySelector('[data-grip=code]').hidden=false;runState.textContent='';
 pick.value==='python'?runPython(text):runWeb(text,pick.value);runLabel();
}
async function close(){
 if(modified&&modified.getValue()!==(ref?.text??source.getValue())&&!await askUser('Discard unsaved Canvas changes?','Close Canvas','Discard'))return false;
 hideRun();editor?.dispose();modified?.dispose();source?.dispose();editor=source=modified=ref=null;
 visible(false);return true;
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('.openCanvas');if(!b||loading||!await close())return;
 origin=b.closest("article,.m.agent");
 const text=b.parentElement.nextElementSibling.querySelector('code').textContent;
 const lang=b.dataset.lang.toLowerCase();
 pick.value=Object.keys(langs).find(l=>l===lang||langs[l]===lang)||({bash:'shell',tsx:'typescript',jsx:'javascript','c++':'cpp','c#':'csharp',py3:'python',yml:'yaml'})[lang]||'plaintext';
 panel.classList.remove('wide');button('expand').textContent='Expand';visible(true);status.textContent='Opening editor…';loading=true;
 try{
  await load();if(panel.hidden)return;
  source=monaco.editor.createModel(text,pick.value);modified=monaco.editor.createModel(text,pick.value);
  diff=false;display();pick.onchange();status.textContent='Edits stay here until you save a copy.';
 }catch(err){status.textContent='Editor unavailable. Close Canvas and retry.';ready=null}
 finally{loading=false}
});
pick.onchange=()=>{panel.querySelector('strong').textContent='Canvas  /  snippet.'+langs[pick.value];button('idle').hidden=pick.value!=='python';stopRun();if(modified)for(const m of [source,modified])monaco.editor.setModelLanguage(m,pick.value)};
panel.onclick=async e=>{
 const action=e.target.closest('[data-do]')?.dataset.do;if(!action||panel.inert)return;
 if(action==='min')return window.minimizeCanvas();if(action==='close')return close();
 if(action==='runhide')return hideRun();if(action==='runfull')return full(!body.classList.contains('runFull'));if(action.startsWith('zoom')){sizes.zoom=action==='zoom'?100:Math.round(sizes.zoom/10+(action==='zoomin'?1:-1))*10;return fit(true)}
if(!modified)return;if(action==='run')return run();
 if(action==='expand'){button(action).textContent=panel.classList.toggle('wide')?'Shrink':'Expand';return}
 if(action==='diff'){diff=!diff;display();return}
 const text=modified.getValue(),ext=langs[pick.value];
 try{
  if(action==='copy'){await navigator.clipboard.writeText(text);status.textContent='Copied';return}
  panel.inert=true;
  if(action==='save'||ref?.text!==text||ref.ext!==ext){
   const data=await(await post('/canvas',{action:'save',text,ext})).json();
   if(!data.file)throw Error(data.error||'Save failed');
   ref={...data,text,ext};
   if(origin?.isConnected){
     const lines=text?text.replace(/\r?\n$/,'').split(/\r?\n/):[];
     const c={files:1,add:lines.length,del:0};
     origin.insertAdjacentHTML('beforeend',changeButton(c));
     const badge=origin.lastElementChild;badge.savedChange=true;badge.title='Saved copy · '+data.file;
     badge.querySelector('span').textContent='Saved copy';
     badge.onclick=()=>reviewChanges({cwd:data.path,note:'New file saved from Canvas',files:[{path:data.file,add:c.add,del:0}],patch:'diff --git copy\n@@ -0,0 +1,'+c.add+' @@\n'+lines.map(l=>'+'+l).join('\n')});
   }
  }
  status.textContent=ref.path;
  if(action!=='save'){
   const result=await(await post('/canvas',{action,file:ref.file})).json();
   if(!result.ok)throw Error(result.error||'Unable to open file');
  }
 }catch(err){status.textContent=err.message+(ref?' · '+ref.path:'')}
 finally{panel.inert=false}
};
panel.addEventListener('keydown',e=>{e.stopPropagation();if(e.ctrlKey&&e.key.toLowerCase()==='s'){e.preventDefault();button('save').click()}});
})();

;(()=>{
 const root=document.documentElement,by=id=>document.getElementById(id);
 const app=by('app'),agents=by('agentsArea'),local=by('localFeed'),tabs=by('tabPage');
 const inTab=()=>root.classList.contains('inTab'),chatList=()=>tabs?.querySelector(':scope>.cxSide');
 const widths=JSON.parse(localStorage.paneWidths||'{}');
 const clamp=(x,min,max)=>Math.max(min,Math.min(x,max));
 let dragging,frame;
 const grips=[];
 function grip(key,label,get,left=false){
   const el=document.createElement('div');el.className='paneGrip';el.tabIndex=0;el.role='separator';el.setAttribute('aria-orientation','vertical');el.setAttribute('aria-label',label);el.title=label+' · Double-click to reset';
   document.body.append(el);grips.push({key,el,get,left});
   function change(dx,initial){
     const val=initial+dx*(left?1:-1);
     widths[key]=key==='rail'?clamp(val,inTab()?180:160,inTab()?tabRoom('rail'):innerWidth*.42):key==='dock'&&inTab()?clamp(val,280,tabRoom('dock')):key==='split'?clamp(val,170,agents.clientWidth-by('logDock').offsetWidth-200):clamp(val,260,innerWidth*.75);schedule();
   }
   el.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();el.setPointerCapture(e.pointerId);dragging={x:e.clientX,w:get().offsetWidth};root.classList.add('dragPane');el.classList.add('dragging')};
   el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId)&&dragging)change(e.clientX-dragging.x,dragging.w)};
   el.onlostpointercapture=()=>{dragging=null;el.classList.remove('dragging');root.classList.remove('dragPane');save()};
   el.ondblclick=()=>{delete widths[key];save()};
   el.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();change(e.key==='ArrowLeft'?-20:20,get().offsetWidth);save()}else if(e.key==='Home')el.ondblclick()};
 }
 // Chat page: a panel can grow until the conversation is down to 360px.
 function tabRoom(key){const other=key==='rail'?by('logDock'):chatList();return Math.max(key==='rail'?180:280,tabs.clientWidth-((other?.offsetWidth||0)+16)-360)}
 function tabColumns(canvas){
   if(!tabs)return;
   const set=(name,value)=>{const v=value?Math.round(value)+'px':'';if(tabs.style.getPropertyValue(name)!==v)v?tabs.style.setProperty(name,v):tabs.style.removeProperty(name)};
   const w=tabs.clientWidth;if(!w)return;
   const list=widths.rail?clamp(widths.rail,180,Math.max(180,w*.4)):0;set('--side-w',list);
   set('--dock-w',widths.dock&&!canvas?clamp(widths.dock,280,Math.max(280,w-(list||chatList()?.offsetWidth||0)-376)):0);
 }
 function save(){localStorage.paneWidths=JSON.stringify(widths);schedule()}
 function schedule(){if(!frame)frame=requestAnimationFrame(layout)}
 function columns(el,value){if(el.style.gridTemplateColumns!==value)el.style.gridTemplateColumns=value}
 function layout(){
   frame=0;
   const canvas=root.classList.contains('canvasOpen'),wide=by('codeCanvas').classList.contains('wide')&&canvas;
   const rail=widths.rail&& !app.classList.contains('norail')&&(!canvas||innerWidth>1450);
   columns(app,rail?Math.min(widths.rail,innerWidth*(canvas?.25:.4))+'px minmax(0,1fr)':'');
   tabColumns(canvas);
   root.style.setProperty('--canvasWidth',clamp(widths.canvas||innerWidth*.5,410,innerWidth-(rail?Math.min(widths.rail,innerWidth*.25):(inTab()&&chatList()?.offsetWidth)||by('localRail').offsetWidth||by('rail').offsetWidth)-425)+'px');
   const huge=agents.classList.contains('huge'),dock=!agents.classList.contains('noDock')&&!huge&&!canvas;
   const split=!agents.classList.contains('unified')&&!root.classList.contains('codexOnly')&&!huge;
   const side=widths.dock&&dock?clamp(widths.dock,260,agents.clientWidth-(split?430:360)):by('logDock').offsetWidth;
   const first=split&&widths.split?clamp(widths.split,170,agents.clientWidth-side-220)+'px':'minmax(0,1fr)';
   columns(agents,!huge&&!canvas&&agents.clientWidth>680&&((dock&&widths.dock)||(split&&widths.split))?first+' minmax(0,1fr)'+(dock?' '+side+'px':''):'');
   columns(local,!canvas&&innerWidth>1100&&local.classList.contains('withActivity')&&widths.activity?'minmax(0,1fr) '+clamp(widths.activity,255,local.clientWidth-350)+'px':'');
   for(const {el,get,left,key} of grips){
     const node=get(),rect=node.getBoundingClientRect();
     el.hidden=wide||!rect.width||!rect.height||key==='canvas'&&innerWidth<=920||key==='split'&&(!split||canvas)||key==='activity'&&(node.classList.contains('fullDisplay')||innerWidth<=1100)||key==='dock'&&(inTab()?canvas||tabs.classList.contains('dockFull'):!dock);
     if(el.hidden)continue;
     el.setAttribute('aria-valuenow',Math.round(rect.width));
     Object.assign(el.style,{top:rect.top+'px',height:rect.height+'px',left:(left?rect.right:rect.left-(key==='activity'?5:10))+'px'});
   }
   if(typeof Display!=='undefined')Display.position();
 }
 grip('rail','Resize history',()=>inTab()&&chatList()||by(root.classList.contains('inLocal')?'localRail':'rail'),true);
 grip('activity','Resize Local activity',()=>by('localActivity'));
 grip('dock','Resize agent activity',()=>by('logDock'));
 grip('split','Resize split chats',()=>by('p-codex'),true);
 grip('canvas','Resize Canvas',()=>by('codeCanvas'));
 const observer=new ResizeObserver(schedule),changes=new MutationObserver(schedule);
 for(const el of [app,root,agents,local,by('localActivity'),by('rail'),by('localRail'),by('logDock'),by('codeCanvas'),by('p-codex'),tabs,chatList()].filter(Boolean)){
   observer.observe(el);changes.observe(el,{attributes:true,attributeFilter:['class','hidden']});
 }
 addEventListener('resize',schedule);schedule();
})();
