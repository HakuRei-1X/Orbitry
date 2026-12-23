// The welcome screen: what this PC already has, and one button for each thing that is missing. setup.mjs does the checking.
(()=>{
  // ---------- an installer or a sign-in, line by line. Resolves when its window closes ----------
  const post2=b=>post('/setup',b).then(r=>r.json()).catch(()=>({error:'Tandem did not answer.'}));
  window.tandemSteps=({job,title,kind,id})=>new Promise(done=>{
    const d=document.createElement('dialog');d.className='stepDlg';d.setAttribute('aria-label',title);
    d.innerHTML='<header><i aria-hidden="true"></i><b></b><span role="status"></span></header><div class="stCode" hidden><code></code><button type="button">Copy</button></div><div class="stLink" hidden><button type="button" class="primary">Open the sign-in page</button></div><pre tabindex="0" aria-label="Output"></pre><form><input spellcheck="false" autocomplete="off" aria-label="Answer" placeholder="Type an answer"><button>Send</button></form><footer><button type="button" class="stWin">Use a separate window</button><span></span><button type="button" class="stEnd">Stop</button></footer>';
    document.body.append(d);const q=s=>d.querySelector(s),say=q('header span'),out=q('pre'),end=q('.stEnd'),login=kind==='login';
    let last=null,how='',timer=0,closed=false,since=Date.now();q('header b').textContent=title;say.textContent=login?'Starting…':'Installing…';
    const shut=()=>{if(closed)return;closed=true;clearTimeout(timer);if(!last?.done)post2({action:'stop',job});if(d.open)d.close();d.remove();done(how||(last?.ok?'ok':'no'))};
    async function look(){
      const r=await post2({action:'job',job});if(closed)return;
      if(r.error&&!last?.done){say.textContent=r.error;d.classList.add('bad');end.textContent='Close';last={done:true,ok:false};return}
      const low=out.scrollHeight-out.scrollTop-out.clientHeight<30;if(r.text!==last?.text){since=Date.now();out.textContent=r.text;if(low)out.scrollTop=out.scrollHeight}
      q('.stCode').hidden=!login||!r.code||r.done;q('.stCode code').textContent=r.code;
      const url=login&&!r.done&&r.links.find(x=>/oauth|login|device|auth/i.test(x));q('.stLink').hidden=!url;q('.stLink').dataset.url=url||'';
      // Some programs wait for an answer without showing a question, so a quiet installer gets the line too.
      q('form').hidden=r.done||!(/[:?>\])]\s*$/.test(r.text||'')||!login&&Date.now()-since>8000);last=r;
      if(!r.done){say.textContent=login?r.code?'Enter this code on the sign-in page':url?'Finish in your browser':'Starting…':'Installing…';timer=setTimeout(look,600);return}
      d.classList.add(r.ok?'ok':'bad');say.textContent=r.ok?login?'Signed in':'Installed':r.stopped?'Stopped':'Did not finish';end.textContent='Close';q('.stWin').hidden=r.ok;
      if(r.ok&&login)timer=setTimeout(shut,1200);
    }
    q('.stCode button').onclick=async()=>{try{await navigator.clipboard.writeText(last.code);toast('Copied')}catch{}};
    q('.stLink button').onclick=async()=>{const r=await post2({action:'link',job,url:q('.stLink').dataset.url});if(r.error)say.textContent=r.error};
    q('form').onsubmit=e=>{e.preventDefault();const i=q('form input');post2({action:'answer',job,text:i.value});i.value=''};
    q('.stWin').onclick=async()=>{await post2({action:'stop',job});const r=await post2({action:kind,id,window:true});if(r.error){say.textContent=r.error;return}how='window';shut()};
    end.onclick=shut;d.oncancel=e=>{e.preventDefault();if(last?.done)shut()};d.showModal();end.focus();look();
  });
  const ROWS=[
    {id:'claude',name:'Claude Code',about:'Uses your Claude account',from:'claude.ai',ai:1},
    {id:'codex',name:'Codex',about:'Uses your ChatGPT account',from:'chatgpt.com',ai:1},
    {id:'local',name:'Local models',about:'Run on this PC. No account needed',ai:1},
    {id:'cloud',name:'Other AIs',about:'Gemini, Grok, DeepSeek and more, with your own API key',ai:1},
    {id:'omp',name:'Tools for every model',about:'Local and connected models can edit files and run commands, with your OK (omp, free)',from:'omp.sh',hands:1},
    {id:'git',name:'Git',about:'Saves versions of your projects, so you can go back',from:'winget'},
    {id:'gh',name:'GitHub',about:'Puts projects online and brings in your picture',from:'winget'},
  ];
  const dlg=document.createElement('dialog');dlg.id='welcomeDlg';dlg.setAttribute('aria-labelledby','wlTitle');document.body.append(dlg);
  let state={},first=false,folder='',timer=0,busy=false,waiting='';
  const call=async b=>{const r=await post('/setup',b),d=await r.json().catch(()=>({error:'Tandem did not answer.'}));if(d.error)throw Error(d.error);return d};
  const ready=id=>{const s=state[id];return !!s&&!s.failed&&(id==='cloud'?s.names?.length>0:id==='local'?s.ready:s.installed&&(id==='git'||id==='omp'||s.signedIn!==false))};
  function view(r){
    const s=state[r.id];
    if(!s)return {text:'Checking…'};
    if(s.failed)return {text:'Could not check',act:'Check again'};
    if(r.id==='cloud')return s.names?.length?{ok:1,text:s.names.join(', '),act:'Change'}:{text:'None connected',act:'Connect'};
    if(r.id==='local')return s.ready?{ok:1,text:s.models+(s.models===1?' model':' models'),act:'Change'}:{text:s.engine?'No model yet':'Not set up',act:'Set up'};
    if(waiting===r.id)return {text:s.installed?'Signing in…':'Installing…',wait:1,act:'Check again'};
    if(!s.installed)return {text:'Not installed',act:'Install',tip:r.from==='winget'?'Installs it with Windows Package Manager':'Runs the official installer from '+r.from};
    if(s.signedIn===false)return {text:'Not signed in',act:'Sign in',tip:'You sign in on '+r.name+"'s own page"};
    return {ok:1,text:(r.id==='gh'&&s.login?'@'+s.login:s.signedIn===null?'Installed':'Ready')};
  }
  function paint(){
    if(!dlg.open)return;
    for(const r of ROWS){
      const row=$('[data-row='+r.id+']',dlg),v=view(r),b=$('button',row),st=$('.wlState',row);
      row.classList.toggle('ok',!!v.ok);row.classList.toggle('wait',!!v.wait);st.textContent=v.text;b.hidden=!v.act;b.textContent=v.act||'';b.title=v.tip||'';b.setAttribute('aria-label',(v.act||'')+' '+r.name);
    }
    const n=ROWS.filter(r=>r.ai&&ready(r.id)).length,known=ROWS.every(r=>state[r.id]);
    $('.wlCount',dlg).textContent=!known?'':n?n+(n===1?' AI is ready':' AIs are ready'):'You can look around first and connect an AI later';
    const go=$('.wlGo',dlg);go.textContent=!first?'Done':known&&!n?'Skip for now':'Start';go.classList.add('primary');
    $('.wlFolder',dlg).textContent=folder||(S.agents?.codex?.cwd||'').replace(/^.*[\\/]Tandem[\\/]no-folder$/i,'')||'None';
  }
  async function check(only){const mine=state;try{Object.assign(mine,await call({action:'status',only}))}catch(e){if(!mine[only]||mine[only].failed)mine[only]={failed:true};if(mine===state)fail(e)}if(mine===state)paint()}
  const checkAll=()=>{for(const r of ROWS)check(r.id)}; // One request each, so a slow tool never holds up the others.
  const fail=e=>{const p=$('.wlErr',dlg);if(p){p.textContent=e.message;p.hidden=false}};
  // While the other window is open, look every few seconds until something changes.
  function watch(id){
    clearTimeout(timer);waiting=id;paint();const was=JSON.stringify(state[id]),end=Date.now()+15*60000;
    const look=async()=>{await check(id);if(waiting!==id)return;if(JSON.stringify(state[id])!==was){waiting='';paint();if(id==='gh')GH.load(true);return}if(dlg.open&&Date.now()<end)timer=setTimeout(look,3000);else{waiting='';paint()}};
    timer=setTimeout(look,3000);
  }
  async function act(id){
    $('.wlErr',dlg).hidden=true;
    if(state[id]?.failed){delete state[id];paint();return check(id)}
    if(!state[id])return;
    if(id==='cloud'||id==='local'){
      const d=id==='cloud'?$('#connectDlg'):$('#localChat');d.addEventListener('close',()=>check(id),{once:true});
      return id==='cloud'?window.tandemConnect.show():window.openLocalLLM(true);
    }
    if(waiting===id){clearTimeout(timer);waiting='';return check(id)}
    const s=state[id],r=await call({action:s.installed?'login':'install',id});
    if(r.page){post('/openext',{target:r.page});return fail(Error('Windows Package Manager is not on this PC, so the download page is opening instead.'))}
    if(!r.job)return watch(id);
    waiting=id;paint();const how=await window.tandemSteps({...r,kind:s.installed?'login':'install',id});
    if(how==='window')return watch(id);
    waiting='';delete state[id];paint();await check(id);if(id==='gh')GH.load(true);
  }
  async function choose(){
    const known=[...new Set([S.agents?.codex?.cwd,S.agents?.claude?.cwd].filter(p=>p&&!/[\\/]no-folder$/i.test(p)))].map(p=>({path:p}));
    const to=await window.tandemFolder.pick({anchor:$('.wlDir button',dlg),title:'Project folder',value:folder,known,none:'No folder'});if(to===null)return;
    if(!to){folder='';const t=tandemTabs.find(tandemTabs.active);if(t&&!t.msgs.length){t.cwd='';t.sessions={};tandemTabs.persist(t);tandemTabs.paint()}return paint()}
    const d=await(await post('/newin',{agents:['codex','claude'],cwd:to})).json();if(!d.ok)throw Error(d.error||'Could not use that folder.');
    folder=to;const t=tandemTabs.find(tandemTabs.active);
    if(t&&!t.msgs.length){t.cwd=folder;t.sessions={};tandemTabs.persist(t);tandemTabs.paint()}
    paint();
  }
  // The first chat starts with something that can answer.
  function pickFirst(){
    if(ready('claude')&&!claudeOff())return;
    const t=tandemTabs.find(tandemTabs.active);if(!t||t.msgs.length)return;
    const m=ready('codex')?{id:'agent:codex',kind:'agent',provider:'codex',model:'codex',label:NAMES.codex}:ready('cloud')?window.tandemConnect.models[0]:null;
    if(m){const {id,kind,provider,model,label}=m,x={id,kind,provider,model,label};localStorage.tandemLast=JSON.stringify({members:[x],team:null,mode:'together'});tandemTabs.setMembers(t,[x]);tandemTabs.persist(t);tandemTabs.paint()}
    else if(ready('local'))tandemTabs.newChat('local');
  }
  async function finish(){
    const name=$('.wlName',dlg).value.trim();
    if(first||name!==preferredName){
      const d=await(await post('/profile',{name})).json();if(!d.ok)throw Error(d.error||'Could not save your name.');
      preferredName=d.displayName;window.refreshHomeIdentity?.();window.paintMe?.();
    }
    if(first)pickFirst();dlg.close();
  }
  const guard=fn=>async()=>{if(busy)return;busy=true;try{await fn()}catch(e){fail(e)}finally{busy=false}};
  window.showWelcome=(isFirst=false)=>{
    if(dlg.open)return;first=isFirst;state={};waiting='';folder='';
    const row=r=>'<li data-row="'+r.id+'"><i aria-hidden="true"></i><span class="wlText"><b>'+r.name+'</b><small>'+r.about+'</small></span><span class="wlState" role="status"></span><button type="button"></button></li>';
    dlg.innerHTML='<header><h2 id="wlTitle">'+(first?'Welcome to Tandem':'Set up Tandem')+'</h2><p>Chat with your AIs one at a time, or let them work as a team. Everything here is optional.</p></header><div class="wlBody">'+
      '<label class="wlField">What should we call you?<input class="wlName" maxlength="48" placeholder="Your name" autocomplete="nickname"></label>'+
      '<h3>Your AIs <small>Pick any, or none</small></h3><ul>'+ROWS.filter(r=>r.ai).map(row).join('')+'</ul><h3>Let them work <small>Optional</small></h3><ul>'+ROWS.filter(r=>r.hands).map(row).join('')+'</ul><h3>Keep your work safe <small>Optional</small></h3><ul>'+ROWS.filter(r=>!r.ai&&!r.hands).map(row).join('')+'</ul>'+
      '<h3>Project folder (optional)</h3><div class="wlDir"><span class="wlText"><b class="wlFolder"></b><small>For reading and changing files</small></span><button type="button">Choose</button></div><p class="wlErr" role="alert" hidden></p></div>'+
      '<footer><span class="wlCount" role="status"></span><button type="button" class="wlGo"></button></footer>';
    $('.wlName',dlg).value=preferredName;
    for(const r of ROWS)$('[data-row='+r.id+'] button',dlg).onclick=guard(()=>act(r.id));
    $('.wlDir button',dlg).onclick=guard(choose);$('.wlGo',dlg).onclick=guard(finish);
    $('.wlName',dlg).onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('.wlGo',dlg).click()}};
    dlg.showModal();$('.wlName',dlg).focus();paint();checkAll();
  };
  dlg.oncancel=e=>{if(e.target!==dlg)return;e.preventDefault();$('.wlGo',dlg).click()};
  dlg.addEventListener('close',e=>{if(e.target===dlg){clearTimeout(timer);waiting=''}});
})();
