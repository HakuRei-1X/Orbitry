// Who you are in Orbitry: the profile button, its menu, and your name wherever a chat would say "You".
(()=>{
  const btn=$('#usageBtn');
  window.meName=()=>preferredName||'You';
  const initials=()=>(preferredName||'').trim().split(/\s+/).filter(Boolean).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase()||'?';
  window.paintMe=()=>{
    btn.innerHTML='<span class="meFace" aria-hidden="true"></span><span class="meName"></span>';
    $('.meFace',btn).textContent=initials();$('.meName',btn).textContent=preferredName||'Profile';
    btn.title=preferredName?preferredName+' · profile and settings':'Profile and settings';btn.setAttribute('aria-label',btn.title);
    window.orbitryTabs?.paint();
  };
  const handle=()=>{try{return JSON.parse(localStorage.personalStyle||'{}').handle||''}catch{return ''}};
  const ICON={
    name:'<circle cx="10" cy="7" r="3"/><path d="M4 16.500c.6-3 3-4.500 6-4.500s5.400 1.500 6 4.500"/>',photo:'<rect x="3" y="4" width="14" height="12" rx="1"/><circle cx="7.500" cy="8" r="1.200"/><path d="m3.500 14.500 4-3.500 2.500 2 3-3 3.500 3.500"/>',
    github:'<circle cx="6" cy="5" r="1.800"/><circle cx="6" cy="15" r="1.800"/><circle cx="14" cy="7" r="1.800"/><path d="M6 6.800v6.400M14 8.800c0 3-5 2-7.500 4.500"/>',
    colors:'<path d="M10 3s5 5 5 8.500a5 5 0 0 1-10 0C5 8 10 3 10 3z"/><path d="M10 14a2.500 2.500 0 0 1-2.500-2.500"/>',fonts:'<path d="M4 16 8.500 4.500h1L14 16M5.600 12h6.800M15 16h2"/>',style:'<rect x="3" y="4" width="14" height="10" rx="1"/><path d="M7 17h6M10 14v3"/>',
    stats:'<path d="M3.500 16.500h13M6 13.500v-3M10 13.500v-8M14 13.500V8"/>',projects:'<path d="M3 6v9.500h14V7.500h-7L8.500 5H3z"/>',memory:'<path d="M5 3.500h10v13l-5-3-5 3z"/>',
    browser:'<circle cx="10" cy="10" r="6.500"/><path d="M3.500 10h13M10 3.500c4 4 4 9 0 13M10 3.500c-4 4-4 9 0 13"/>',mini:'<rect x="3" y="4" width="14" height="12" rx="1"/><path d="M10.500 10.500H17V16h-6.500z"/>',
    setup:'<path d="M3.500 6.500h7M14.500 6.500h2M3.500 13.500h2M9.500 13.500h7"/><circle cx="12.500" cy="6.500" r="1.800"/><circle cx="7.500" cy="13.500" r="1.800"/>',update:'<path d="M10 3.500V12M6.500 9l3.500 3.500L13.500 9M4 16.500h12"/>'};
  btn.setAttribute('aria-haspopup','menu');
  btn.onclick=e=>{
    e.stopPropagation();if(popFor==='me')return closeCtx();
    closeCtx();popFor='me';const pop=$('#pop');anchorPop(btn);
    const item=([k,l])=>'<button type="button" role="menuitem" data-me="'+k+'"><svg viewBox="0 0 20 20" aria-hidden="true">'+ICON[k]+'</svg><span>'+l+'</span></button>';
    const part=(cls,name,list)=>'<div class="'+cls+'" role="group" aria-label="'+name+'">'+list.map(item).join('')+'</div>';
    pop.innerHTML='<div class="meMenu" role="menu" tabindex="-1" aria-label="Profile and settings"><section class="meCard"><header><span class="meFace" aria-hidden="true"></span><span><strong></strong><small></small></span></header>'+
      part('meTiles','Profile',[['name','Name'],['photo','Picture'],['github','GitHub']])+'</section><h4>Appearance</h4>'+
      part('meTiles','Appearance',[['colors','Colors'],['fonts','Fonts'],['style','Wallpaper']])+'<h4>Orbitry</h4>'+
      part('meRows','Orbitry',[['stats','Activity'],['projects','Projects'],['memory','Memory'],['browser','Browser'],['mini','Corner window']])+
      part('meFoot','Setup',[['setup','Set up'],['update','Updates']])+'</div>';
    $('.meFace',pop).textContent=initials();$('strong',pop).textContent=preferredName||'Add your name';
    const h=handle();$('header small',pop).textContent=h?'@'+h:'Saved on this PC';
    const note=(k,v)=>{const s=document.createElement('small');s.textContent=v;$('[data-me='+k+']',pop).append(s)},tip=(k,v)=>{$('[data-me='+k+']',pop).title=v};
    tip('github',window.photoFrom?.()?'GitHub picture in use':GH.login?'Use the picture of @'+GH.login:'Connect GitHub');tip('photo','Picture and banner');tip('style','Wallpaper and cursor');tip('stats','Activity and usage');note('update',window.orbitryVersion?'v'+window.orbitryVersion:'');
    $('.meMenu',pop).onclick=ev=>{const k=ev.target.closest('[data-me]')?.dataset.me;if(!k)return;closeCtx();
      if(k==='github')return GH.login?window.githubPhoto(false):$('#ghBtn').click();if(k==='update')return window.orbitryUpdate(true);if(k==='setup')return window.showWelcome();if(k==='memory')return window.orbitryLearned.open();
      k==='name'?editProfile():window.showProfile(k)};
    $('.meMenu',pop).onkeydown=ev=>{
      const step={ArrowDown:1,ArrowRight:1,ArrowUp:-1,ArrowLeft:-1}[ev.key];if(!step)return;ev.preventDefault();
      const all=$$('[data-me]',pop),i=all.indexOf(document.activeElement);all[i<0?step>0?0:all.length-1:(i+step+all.length)%all.length].focus();
    };
    $('.meMenu',pop).focus({preventScroll:true});
  };
  window.paintMe();
})();

// The Display tab's size button inside the chat page: the panel takes the whole width, and leaving the tab brings the chat back.
(()=>{
  const tabs=$('#tabPage');if(!tabs)return;
  window.orbitryDockFull=()=>{full(!tabs.classList.contains('dockFull'));window.orbitryTabs?.paint()};
  const full=on=>{tabs.classList.toggle('dockFull',on);$('#dwide').setAttribute('aria-pressed',on);try{Display.position()}catch{}};
  $('#logDock')?.addEventListener('click',e=>{const t=e.target.closest('.tab');if(t&&t.dataset.tab!=='display'||e.target.closest('#foldLog'))full(false)});
})();

// New versions of Orbitry itself, published as GitHub releases.
(()=>{
  const call=async b=>{try{return await(await post('/orbitry-github',b)).json()}catch{return {error:'Could not reach GitHub.'}}};
  let found=null;
  async function offer(){
    const v=found.latest;
    if(!await askUser('Update Orbitry to version '+v+'? It downloads from GitHub, then Orbitry closes and setup opens. Your chats and settings are kept.'))return;
    toast('Downloading Orbitry '+v+'…');const r=await call({action:'install',version:v});toast(r.error||'Setup is opening. Orbitry will close.');
  }
  function note(){const n=$('#updNote');if(!found?.newer||found.source||!n.hidden)return;n.hidden=false;n.textContent='Orbitry '+found.latest+' is out · click to update';n.style.cursor='pointer';n.onclick=offer}
  window.orbitryUpdate=async ask=>{
    const r=await call({action:'check',force:!!ask});if(r.version)window.orbitryVersion=r.version;
    if(r.error){if(ask)toast(r.error);return}
    found=r;note();if(!ask)return;
    if(!r.newer)return toast(r.latest?'Orbitry '+r.version+' is the latest version.':'No version has been published on GitHub yet.');
    r.source?toast('Orbitry '+r.latest+' is on GitHub. This is the folder it is built from, so update it there.'):offer();
  };
  setTimeout(()=>window.orbitryUpdate(),8000);setInterval(()=>window.orbitryUpdate(),36e5);
})();

// What your AIs remember: the small memory every model reads. They add to it while you chat; you can add to it or remove things.
(()=>{
  const box=$('#learned');if(!box)return;
  box.innerHTML='<header><b>What your AIs remember</b><small>Every model reads the notes that fit and adds to them as you chat. Say "like last time" and Orbitry also looks in your older chats. Click a note to change it.</small></header><ul></ul><form><input maxlength="200" placeholder="Add something to remember" aria-label="Add something to remember"><button class="btn" type="submit">Add</button></form><p role="alert" hidden></p>';
  const ul=$('ul',box),input=$('input',box),err=$('p',box);let last='';
  const cwd=()=>window.orbitryTabs?.find(window.orbitryTabs.active)?.cwd||S.agents?.codex?.cwd||'';
  async function call(b){
    err.hidden=true;
    try{const d=await(await post('/learn',{cwd:cwd(),...b})).json();if(d.error)throw Error(d.error);paint(d.items);return true}
    catch(e){err.textContent=e.message;err.hidden=false;return false}
  }
  function paint(items){
    const sig=JSON.stringify(items);if(sig===last)return;last=sig;
    ul.replaceChildren(...items.map(x=>{
      const li=document.createElement('li');li.innerHTML='<span></span><small></small><button type="button" title="Forget this">×</button>';
      $('span',li).textContent=x.text;$('small',li).textContent=x.kind==='lesson'?'Lesson':x.project?'This project':'You';
      const p=document.createElement('button');p.type='button';p.className='pin';p.textContent=x.pin?'Unpin':'Pin';p.title=x.pin?'Stop sending this every time':'Always send this one';p.onclick=()=>call({action:'pin',id:x.id,on:!x.pin});$('small',li).after(p);li.classList.toggle('pinned',!!x.pin);
      const span=$('span',li);span.tabIndex=0;span.setAttribute('role','button');span.title='Click to change';
      const edit=()=>{const i=document.createElement('input');i.maxLength=200;i.value=x.text;i.setAttribute('aria-label','Change this note');let off=false;const end=async keep=>{if(off)return;off=true;if(!keep||i.value.trim()===x.text||!await call({action:'edit',id:x.id,text:i.value})){last='';call({action:'list'})}};i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();end(true)}else if(e.key==='Escape'){e.stopPropagation();end(false)}};i.onblur=()=>end(true);span.replaceWith(i);i.focus()};
      span.onclick=edit;span.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();edit()}};const del=$('button:last-child',li);del.setAttribute('aria-label','Forget: '+x.text);
      del.onclick=()=>call({action:'remove',id:x.id});return li}));
    if(!items.length){const li=document.createElement('li');li.className='none';li.textContent='Nothing yet. It fills in as you chat.';ul.append(li)}
  }
  $('form',box).onsubmit=async e=>{e.preventDefault();if(input.value.trim()&&await call({action:'add',text:input.value}))input.value=''};
  window.orbitryLearned={open(){window.orbitryTabs.showPanel();$('.tab[data-tab=memory]').click()},load:()=>call({action:'list'}),changed(){if(tab==='memory')call({action:'list'});else $('#membadge').hidden=false}};
})();

// Permissions: what each model in this chat may do, and everything you said "always" to, with a way to take it back.
(()=>{
  const box=$('#pane-perms');if(!box)return;
  let rules={},commands=[],every=false,trim=true,inChat=false,last='',chat='',view='chat';const more=new Set();
  const AG={chat:'Chat only',ask:'Asks first',auto:'Can work',full:'Full access, one message'},
    WHAT={ask:'Edits the project. Asks before commands and web search.',auto:'Edits the project and uses the web. Asks when it needs more.',full:'Files, programs and the internet, also outside the project. Goes back after one message.',chat:'Only talks. No files and no commands.'};
  const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
  const say=id=>id==='all-commands'?['Every command','Risky ones, such as deleting or pushing, still ask']:id.startsWith('tool:')?['The '+id.slice(5)+' tool','']:id.startsWith('dir:edit|')?['Edit files in '+id.slice(9),'Outside the project']:id.startsWith('exact:')?[id.slice(6),'Only exactly this']:[id,''];
  async function load(){
    chat=window.orbitryTabs?.permits.chat||'';
    try{const [a,b]=await Promise.all([post('/allowrules',{}),post('/harness',{action:'allowed',cwd:window.orbitryTabs?.cwd||''})].map(async r=>(await r).json()));rules=a.rules||{};trim=a.trim!==false;every=a.every||false;inChat=a.session===true;commands=b.commands||[]}catch{}
    paint(true);
  }
  function pickMode(modes,now,label,set){
    const s=el('select','pick');s.dataset.plain='1';s.setAttribute('aria-label',label);
    for(const [v,l] of Object.entries(modes)){const o=el('option','',l);o.value=v;o.selected=v===now;s.append(o)}
    s.onchange=()=>set(s.value);return s;
  }
  // One line in a model's box: what it is about on the left, the control on the right.
  function part(name,control,note){const r=el('div','pmPart'),h=el('div','pmLine');h.append(el('span','',name),control);r.append(h);if(note)r.append(el('p','',note));return r}
  const pcPart=go=>{const c=el('button','btn pmPc','Allow once…');c.type='button';c.setAttribute('aria-label','Control this PC: allow once');c.title='Its screen, mouse and keyboard, for your next message only';c.onclick=e=>{e.stopPropagation();go(c)};return part('Control this PC',c)};
  function row(x){
    const {m}=x,r=el('div','pmRow'),h=el('div','pmHead'),b=el('span','pmWho');b.innerHTML=x.badge;b.append(el('b','',m.label));if(x.role)b.append(el('small','',x.role));h.append(b);r.append(h);r.dataset.id=m.id;
    let note='';
    if(m.kind==='agent'&&S.agents[m.provider]){
      const a=S.agents[m.provider],now=a.chatOnly?'chat':a.permission||'auto';
      const s=pickMode(AG,now,'What '+m.label+' may do',async v=>{if(!await setPermission(m.provider,v))last='';paint(true)});
      note=WHAT[now]+(a.busy?' A change counts from the next message.':'')+' Same in every chat.';if(!window.orbitryTabs.cwd&&now!=='chat')note='Works in an empty folder, because this chat has none. Same in every chat.';
      r.append(part('Files and commands',s,note),pcPart(c=>permissionMenu(m.provider,c,true)));return r;
    }
    let c=el('span','pmOff','Chat only');
    if(x.can&&x.ready&&!window.orbitryTabs.cwd)note='Needs a project folder first.';
    else if(window.orbitryTabs.permits.team&&x.role){note=x.looks?'Only reads files in the project folder, whatever its role is.':'Its role decides: workers and roles that may change files edit the project, the others read and run commands with your OK.';c=(pickMode({role:'By its role',read:'Look only'},x.looks?'read':'role','What '+m.label+' may do in this team',v=>window.orbitryTabs.permits.set(m.id,v==='read'?'read':'')))}
    else if(!x.can)note='Only talks here. In a team it can work on files.';
    else if(!x.ready){note='Needs the tools add-on before it can use files or commands.';c=el('button','btn','Set it up');c.type='button';c.onclick=()=>window.showWelcome()}
    else{
      const modes=Object.fromEntries(Object.entries(window.orbitryTabs.permits.modes).filter(([k])=>(k!=='off'||!x.local)&&(k!=='ask'||!x.sandbox)).map(([k,v])=>[k,v[0]]));
      c=(pickMode(modes,x.mode,'What '+m.label+' may do',v=>window.orbitryTabs.permits.set(m.id,v)));note=(x.sandbox&&x.mode==='edit'?'Edits files and runs commands inside a sandbox for the project folder':x.peeks&&x.mode==='edit'?'Edits files in the project folder. Asks before every command that can change something':window.orbitryTabs.permits.modes[x.mode][1])+'.';
    }
    r.append(part('Files and commands',c,note));if(x.can)r.append(pcPart(()=>window.orbitryTabs.permits.pc(m)));return r;
  }
  // One setting: its name and a short line on the left, the control on the right. "More" opens the rest.
  function setting(name,short,full,control){
    const r=el('div','pmRow'),h=el('div','pmHead'),w=el('span','pmWho');w.append(el('b','',name));h.append(w,control);const p=el('p','',more.has(name)?full:short+' ');
    if(full&&full!==short){const b=el('button','pmMore',more.has(name)?'Less':'More');b.type='button';b.setAttribute('aria-expanded',more.has(name));b.setAttribute('aria-label',(more.has(name)?'Less':'More')+' about '+name);b.onclick=()=>{more.has(name)?more.delete(name):more.add(name);last='';paint(true);[...box.querySelectorAll('.pmMore')].find(x=>x.getAttribute('aria-label').endsWith(' about '+name))?.focus()};p.append(' ',b)}
    r.append(h,p);return r;
  }
  function onOff(on,label,set){const b=el('button','pmSwitch');b.type='button';b.setAttribute('role','switch');b.setAttribute('aria-checked',!!on);b.setAttribute('aria-label',label);b.append(el('i','cxSwitch'));b.onclick=()=>set(!on);return b}
  const card=(title,...rows)=>{const c=el('section','pmCard');c.append(...rows);return title?[el('h4','',title),c]:[c]};
  function kept(text,hint,off){
    const li=el('li'),b=el('button','','Remove');b.type='button';b.setAttribute('aria-label','Stop always allowing: '+text);b.onclick=async()=>{b.disabled=true;try{const d=await(await off()).json();if(d.error)toast(d.error)}catch{toast('Cannot reach Orbitry.')}load()};
    const s=el('span','',text);if(hint)s.append(el('small','',hint));li.append(s,b);return li;
  }
  function paint(force){
    if(tab!=='perms'||!window.orbitryTabs)return;const P=window.orbitryTabs.permits;
    if(P.chat!==chat){load();return}
    const list=P.list(),sig=JSON.stringify([view,window.orbitryTabs.cwd||'',localStorage.orbitryFresh,localStorage.orbitryLimit,localStorage.orbitryThink,trim,localStorage.orbitrySubagents,list.map(x=>[x.m.id,x.m.label,x.role,x.mode]),P.team,P.ready,rules,commands,every,inChat,['codex','claude'].map(k=>[S.agents[k]?.permission,S.agents[k]?.chatOnly,S.agents[k]?.busy,S.agents[k]?.sessionEvery])]);
    if(sig===last&&box.firstChild)return;if(!force&&box.contains(document.activeElement)&&document.activeElement.matches('select[aria-expanded=true]'))return;last=sig;
    const same=box.dataset.view===view,top=box.scrollTop,total=commands.length+Object.values(rules).reduce((n,l)=>n+(l?.length||0),0),out=[];
    const nav=el('div','pmNav');nav.setAttribute('role','tablist');nav.setAttribute('aria-label','Permissions');
    for(const [k,l] of [['chat','This chat'],['all','All models'],['tokens','Tokens'],['kept','Allowed'+(total?' '+total:'')]]){const b=el('button','',l);b.type='button';b.dataset.view=k;b.setAttribute('role','tab');b.setAttribute('aria-selected',k===view);b.tabIndex=k===view?0:-1;b.onclick=()=>show(k,true);out.length||nav.append(b)}
    nav.onkeydown=e=>{const l=['chat','all','tokens','kept'],d={ArrowRight:1,ArrowLeft:-1}[e.key];if(d){e.preventDefault();show(l[(l.indexOf(view)+d+4)%4],true)}};out.push(nav);
    if(view==='chat'){
      if(list.length&&!window.orbitryTabs.cwd){const c=el('section','pmCard pmRow pmNeed'),b=el('button','btn go','Choose a folder');b.type='button';b.onclick=e=>{e.stopPropagation();P.folder(b)};c.append(el('b','','This chat has no project folder'),el('p','','Most models can only talk without one: no files and no commands.'),b);out.push(c)}
      out.push(...(list.length?card('',...list.map(row)):[el('p','pmNone','Open a chat to see what its models may do.')]));
      const now=el('p','pmNone',every==='all'?'Commands never ask, in every project. ':every?'Only risky commands ask, in every project. ':inChat?'In some chats, commands run without asking. ':'Models ask before commands. '),go=el('button','pmMore','Change');go.type='button';go.setAttribute('aria-label','Change when commands ask');go.onclick=()=>show('all',true);if(every==='all')now.classList.add('warn');now.append(go);out.push(now);
      if(list.length)out.push(el('p','pmNone','Models stay inside the project folder. Only full access, more folders or a command you allow reaches further.'));
    }else if(view==='all'||view==='tokens'){
      const cmd=[setting('Every command',every==='all'?'Never asks, also for deleting and pushing.':every?'Runs by itself. Risky ones still ask.':'Models ask, except for what you always allowed.',every==='all'?'Every model runs every command in every project without asking, also deleting, pushing and changing Windows. Private files stay closed.':every?'Every model runs commands in every project without asking. Risky ones, such as deleting, pushing or changing Windows, still ask. Private files stay closed.':'',pickMode({ask:'Ask first',run:'Ask only for risky ones',all:'Never ask'},every==='all'?'all':every?'run':'ask','Every command',async v=>{if(!await setEvery(v==='run'||v==='all'&&v)){last='';paint(true)}}))];
      if(inChat){const b=el('button','btn','Ask again');b.type='button';b.onclick=async()=>{b.disabled=true;try{const d=await(await post('/allowrules',{sessionOff:true})).json();if(d.error)toast(d.error)}catch{toast('Cannot reach Orbitry.')};b.disabled=false;load()};cmd.push(setting('Allowed in a chat','Some chats run commands without asking.','In the chats where you chose "Allow all in this chat", commands run without asking until Orbitry restarts. Risky ones still ask.',b))}
      const subs=localStorage.orbitrySubagents==='on',lim=+(localStorage.orbitryLimit??0),at=+(localStorage.orbitryFresh??100000),cap=+localStorage.orbitryThink||0;
      if(view==='all')out.push(...card('',...cmd,setting('Subagents',subs?'Models may start helpers for big jobs. Uses more tokens.':'Models do everything themselves.',subs?'Any model may start helpers for parts of a big job, when it works in a project folder. Each one reads things for itself, so this uses more tokens. They run on the same model, follow the same rules and ask you the same questions. A local model runs them one after another. The full Claude and Codex agents can always start subagents.':'Models do everything themselves. The full Claude and Codex agents can always start subagents.',onOff(subs,'Subagents for every model',v=>{localStorage.orbitrySubagents=v?'on':'off';last='';paint(true)}))),el('p','pmNone','For every model, in every chat.'));
      else out.push(...card('',
          setting('Fresh start',at?'Long chats go on with a short note.':'Models re-read the whole chat at every step.',at?'When a model has this much to re-read, it writes itself a short note and carries on with that. You still see the whole chat. Lower saves more tokens, higher remembers more details.':'Models re-read the whole chat at every step until it no longer fits. That uses the most tokens.',pickMode({' 0':'Off',' 70000':'At 70K',' 100000':'At 100K',' 150000':'At 150K',' 200000':'At 200K'},' '+at,'Fresh start for long chats',v=>window.orbitryPermits.setFresh(v.trim()))),
          setting('Trim long results',trim?'Models read the start, errors and end.':'Models read every result in full.',trim?'Long output from commands and older files becomes the start, the errors and the end, so models do not read all of it again at every step.':'Models read every result in full again at every step.',onOff(trim,'Trim long results',v=>window.orbitryPermits.setTrim(v))),
          setting('Limit for one reply',lim?'Past this, the model asks whether to go on.':'Models never stop to ask about tokens.',lim?'Past this, the model waits and asks whether to go on. For Claude models you pick and connected models. Codex models cannot be paused, and local ones are free.':'',pickMode({' 0':'No limit',' 50000':'50K',' 150000':'150K',' 300000':'300K',' 500000':'500K',' 1000000':'1M'},' '+lim,'Token limit for one reply',v=>window.orbitryPermits.setLimit(v.trim()))),
          setting('Limit for thinking',cap?'Past this, the model stops thinking and answers.':'Models think as long as they want.',cap?'When a model has thought this much in one reply, it stops thinking and goes on or answers right away. The work itself is not cut off. For Claude models you pick, connected and local ones. Codex, OpenCode and the full Claude agent cannot be stopped this way.':'',pickMode({' 0':'No limit',' 1000':'1K',' 2000':'2K',' 4000':'4K',' 8000':'8K',' 16000':'16K'},' '+cap,'Limit for thinking in one reply',v=>{localStorage.orbitryThink=v.trim();last='';paint(true)}))),el('p','pmNone','For every model, in every chat.'));
    }else{
      const group=(name,items)=>{const ul=el('ul');ul.append(...items);const c=el('section','pmCard');c.append(ul);out.push(el('h4','',name),c)};
      if(commands.length)group('Local and connected models in this project',commands.map(c=>kept(c.program?'Any '+c.text+' command':c.text,c.where?'In '+c.where:'',()=>post('/harness',{action:'allowed',cwd:window.orbitryTabs?.cwd||'',remove:c.id}))));
      for(const [key,ids] of Object.entries(rules)){if(!ids?.length)continue;const i=key.indexOf('|');group((NAMES[key.slice(0,i)]||key.slice(0,i))+' in '+key.slice(i+1),ids.map(id=>kept(...say(id),()=>post('/allowrules',{remove:{key,id}}))))}
      if(total&&Object.keys(rules).length){const c=el('button','btn pmClear','Remove all for Codex and Claude');c.type='button';c.onclick=async()=>{if(await askUser('Forget everything you always allowed? Codex and Claude will ask again.','Remove all','Remove')){await post('/allowrules',{clear:true}).catch(()=>{});load()}};out.push(c)}
      if(!total)out.push(el('p','pmNone','Nothing. When a model asks and you choose “Always”, it shows here.'));
    }
    box.dataset.view=view;
    box.replaceChildren(...out);Picks.sync(box);box.scrollTop=same?top:0;
  }
  // chat: what each model here may do. all: settings for every model. tokens: what they may use. kept: what you always allowed.
  function show(v,focus){view=v;last='';paint(true);if(focus)box.querySelector('.pmNav [aria-selected=true]')?.focus()}
  addEventListener('orbitry',e=>{if(e.detail.t==='agent')paint();if(e.detail.t==='dismiss'&&tab==='perms')load()});
  async function setEvery(on){
    if(on==='all'&&!await askUser('Every model can then run any command in every project without asking you. That includes deleting files, pushing code and changing Windows, and a mistake may not be undoable. Private files stay closed, and requests from the Discord bot still ask. You can switch this back in Permissions.','Allow every command?','Never ask'))return false;
    if(on===true&&!await askUser('Every model can then run commands in every project without asking. Commands flagged as risky, such as deleting files, pushing code or changing Windows, still ask. Private files stay closed, and requests from the Discord bot still ask.','Ask only for risky commands?','Ask only for risky ones'))return false;
    try{const d=await(await post('/allowrules',{every:on,confirmed:!!on})).json();if(d.error){toast(d.error);return false}toast(on==='all'?'Every command runs without asking now.':on?'Commands run without asking now. Risky ones still ask.':'Models ask before commands again.');last='';load();return true}catch{toast('Cannot reach Orbitry.');return false}
  }
  // Also for replies that are running now.
  async function setLimit(v){
    localStorage.orbitryLimit=v;last='';paint(true);
    try{const d=await(await post('/harness',{action:'limit',limit:+v})).json();if(d.error)toast(d.error)}catch{toast('Cannot reach Orbitry.')}
  }
  // Codex and Claude Code keep their own number, so it is sent to both. A size set for one model in its context circle still goes first.
  async function setFresh(v){
    localStorage.orbitryFresh=v;last='';paint(true);
    try{for(const agent of ['codex','claude'])await post('/autocompact',{agent,tokens:+v})}catch{toast('Cannot reach Orbitry.')}
  }
  async function setTrim(on){
    try{const d=await(await post('/allowrules',{trim:on})).json();if(d.error)toast(d.error)}catch{toast('Cannot reach Orbitry.')}last='';load();
  }
  window.orbitryPermits={load,paint,show,setEvery,setLimit,setFresh,setTrim};
})();
