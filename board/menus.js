// Who you are in Tandem: the profile button, its menu, and your name wherever a chat would say "You".
(()=>{
  const btn=$('#usageBtn');
  window.meName=()=>preferredName||'You';
  const initials=()=>(preferredName||'').trim().split(/\s+/).filter(Boolean).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase()||'?';
  window.paintMe=()=>{
    btn.innerHTML='<span class="meFace" aria-hidden="true"></span><span class="meName"></span>';
    $('.meFace',btn).textContent=initials();$('.meName',btn).textContent=preferredName||'Profile';
    btn.title=preferredName?preferredName+' · profile and settings':'Profile and settings';btn.setAttribute('aria-label',btn.title);
    window.tandemTabs?.paint();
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
      part('meTiles','Appearance',[['colors','Colors'],['fonts','Fonts'],['style','Wallpaper']])+'<h4>Tandem</h4>'+
      part('meRows','Tandem',[['stats','Activity'],['projects','Projects'],['memory','Memory'],['browser','Browser'],['mini','Corner window']])+
      part('meFoot','Setup',[['setup','Set up'],['update','Updates']])+'</div>';
    $('.meFace',pop).textContent=initials();$('strong',pop).textContent=preferredName||'Add your name';
    const h=handle();$('header small',pop).textContent=h?'@'+h:'Saved on this PC';
    const note=(k,v)=>{const s=document.createElement('small');s.textContent=v;$('[data-me='+k+']',pop).append(s)},tip=(k,v)=>{$('[data-me='+k+']',pop).title=v};
    tip('github',window.photoFrom?.()?'GitHub picture in use':GH.login?'Use the picture of @'+GH.login:'Connect GitHub');tip('photo','Picture and banner');tip('style','Wallpaper and cursor');tip('stats','Activity and usage');note('update',window.tandemVersion?'v'+window.tandemVersion:'');
    $('.meMenu',pop).onclick=ev=>{const k=ev.target.closest('[data-me]')?.dataset.me;if(!k)return;closeCtx();
      if(k==='github')return GH.login?window.githubPhoto(false):$('#ghBtn').click();if(k==='update')return window.tandemUpdate(true);if(k==='setup')return window.showWelcome();if(k==='memory')return window.tandemLearned.open();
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
  window.tandemDockFull=()=>{full(!tabs.classList.contains('dockFull'));window.tandemTabs?.paint()};
  const full=on=>{tabs.classList.toggle('dockFull',on);$('#dwide').setAttribute('aria-pressed',on);try{Display.position()}catch{}};
  $('#logDock')?.addEventListener('click',e=>{const t=e.target.closest('.tab');if(t&&t.dataset.tab!=='display'||e.target.closest('#foldLog'))full(false)});
})();

// New versions of Tandem itself, published as GitHub releases.
(()=>{
  const call=async b=>{try{return await(await post('/tandem-github',b)).json()}catch{return {error:'Could not reach GitHub.'}}};
  let found=null;
  async function offer(){
    const v=found.latest;
    if(!await askUser('Update Tandem to version '+v+'? It downloads from GitHub, then Tandem closes and setup opens. Your chats and settings are kept.'))return;
    toast('Downloading Tandem '+v+'…');const r=await call({action:'install',version:v});toast(r.error||'Setup is opening. Tandem will close.');
  }
  function note(){const n=$('#updNote');if(!found?.newer||found.source||!n.hidden)return;n.hidden=false;n.textContent='Tandem '+found.latest+' is out · click to update';n.style.cursor='pointer';n.onclick=offer}
  window.tandemUpdate=async ask=>{
    const r=await call({action:'check',force:!!ask});if(r.version)window.tandemVersion=r.version;
    if(r.error){if(ask)toast(r.error);return}
    found=r;note();if(!ask)return;
    if(!r.newer)return toast(r.latest?'Tandem '+r.version+' is the latest version.':'No version has been published on GitHub yet.');
    r.source?toast('Tandem '+r.latest+' is on GitHub. This is the folder it is built from, so update it there.'):offer();
  };
  setTimeout(()=>window.tandemUpdate(),8000);setInterval(()=>window.tandemUpdate(),36e5);
})();

// What your AIs remember: the small memory every model reads. They add to it while you chat; you can add to it or remove things.
(()=>{
  const box=$('#learned');if(!box)return;
  box.innerHTML='<header><b>What your AIs remember</b><small>Every model reads this and adds to it as you chat, including connected ones. Remove anything you do not want kept.</small></header><ul></ul><form><input maxlength="200" placeholder="Add something to remember" aria-label="Add something to remember"><button class="btn" type="submit">Add</button></form><p role="alert" hidden></p>';
  const ul=$('ul',box),input=$('input',box),err=$('p',box);let last='';
  const cwd=()=>window.tandemTabs?.find(window.tandemTabs.active)?.cwd||S.agents?.codex?.cwd||'';
  async function call(b){
    err.hidden=true;
    try{const d=await(await post('/learn',{cwd:cwd(),...b})).json();if(d.error)throw Error(d.error);paint(d.items);return true}
    catch(e){err.textContent=e.message;err.hidden=false;return false}
  }
  function paint(items){
    const sig=JSON.stringify(items);if(sig===last)return;last=sig;
    ul.replaceChildren(...items.map(x=>{
      const li=document.createElement('li');li.innerHTML='<span></span><small></small><button type="button" title="Forget this">×</button>';
      $('span',li).textContent=x.text;$('small',li).textContent=x.project?'This project':'You';$('button',li).setAttribute('aria-label','Forget: '+x.text);
      $('button',li).onclick=()=>call({action:'remove',id:x.id});return li}));
    if(!items.length){const li=document.createElement('li');li.className='none';li.textContent='Nothing yet. It fills in as you chat.';ul.append(li)}
  }
  $('form',box).onsubmit=async e=>{e.preventDefault();if(input.value.trim()&&await call({action:'add',text:input.value}))input.value=''};
  window.tandemLearned={open(){window.tandemTabs.showPanel();$('.tab[data-tab=memory]').click()},load:()=>call({action:'list'}),changed(){if(tab==='memory')call({action:'list'});else $('#membadge').hidden=false}};
})();

// Permissions: what each model in this chat may do, and everything you said "always" to, with a way to take it back.
(()=>{
  const box=$('#pane-perms');if(!box)return;
  let rules={},commands=[],every=false,trim=true,inChat=false,last='',chat='';
  const AG={ask:'Asks first',auto:'Works by itself',full:'Full access, one message',chat:'Chat only'},
    WHAT={ask:'Edits the project. Asks before commands and web search.',auto:'Edits the project and uses the web. Asks when it needs more.',full:'Files, programs and the internet, also outside the project. Goes back after one message.',chat:'Only talks. No files and no commands.'};
  const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
  const say=id=>id==='all-commands'?['Every command','Risky ones, such as deleting or pushing, still ask']:id.startsWith('tool:')?['The '+id.slice(5)+' tool','']:id.startsWith('dir:edit|')?['Edit files in '+id.slice(9),'Outside the project']:id.startsWith('exact:')?[id.slice(6),'Only exactly this']:[id,''];
  async function load(){
    chat=window.tandemTabs?.permits.chat||'';
    try{const [a,b]=await Promise.all([post('/allowrules',{}),post('/harness',{action:'allowed',cwd:window.tandemTabs?.cwd||''})].map(async r=>(await r).json()));rules=a.rules||{};trim=a.trim!==false;every=a.every||false;inChat=a.session===true;commands=b.commands||[]}catch{}
    paint(true);
  }
  function pickMode(modes,now,label,set){
    const s=el('select','pick');s.dataset.plain='1';s.setAttribute('aria-label',label);
    for(const [v,l] of Object.entries(modes)){const o=el('option','',l);o.value=v;o.selected=v===now;s.append(o)}
    s.onchange=()=>set(s.value);return s;
  }
  function row(x){
    const {m}=x,r=el('div','pmRow'),h=el('div','pmHead'),b=el('span','pmWho');b.innerHTML=x.badge;b.append(el('b','',m.label));if(x.role)b.append(el('small','',x.role));h.append(b);r.append(h);r.dataset.id=m.id;
    let note='';
    if(m.kind==='agent'&&S.agents[m.provider]){
      const a=S.agents[m.provider],now=a.chatOnly?'chat':a.permission||'auto';
      h.append(pickMode(AG,now,'What '+m.label+' may do',async v=>{if(!await setPermission(m.provider,v))last='';paint(true)}));
      note=WHAT[now]+(a.busy?' A change counts from the next message.':'')+' Same in every chat.';
      const c=el('button','btn pmPc','Computer use…');c.type='button';c.onclick=e=>{e.stopPropagation();permissionMenu(m.provider,c,true)};
      r.append(el('p','',note),c);return r;
    }
    if(window.tandemTabs.permits.team&&x.role){note=x.looks?'Only reads files in the project folder, whatever its role is.':'Its role decides: workers and roles that may change files edit the project, the others read and run commands with your OK.';h.append(pickMode({role:'By its role',read:'Look only'},x.looks?'read':'role','What '+m.label+' may do in this team',v=>window.tandemTabs.permits.set(m.id,v==='read'?'read':'')))}
    else if(!x.can)note='Only talks here. In a team it can work on files.';
    else if(!x.ready){note='Needs the tools add-on before it can use files or commands.';const c=el('button','btn','Set it up');c.type='button';c.onclick=()=>window.showWelcome();h.append(c)}
    else{
      const modes=Object.fromEntries(Object.entries(window.tandemTabs.permits.modes).filter(([k])=>(k!=='off'||!x.local)&&(k!=='ask'||!x.sandbox)).map(([k,v])=>[k,v[0]]));
      h.append(pickMode(modes,x.mode,'What '+m.label+' may do',v=>window.tandemTabs.permits.set(m.id,v)));note=(x.sandbox&&x.mode==='edit'?'Edits files and runs commands inside a sandbox for the project folder':x.peeks&&x.mode==='edit'?'Edits files in the project folder. Asks before every command that can change something':window.tandemTabs.permits.modes[x.mode][1])+'. Never leaves the project folder on its own.';
    }
    r.append(el('p','',note));if(x.can){const c=el('button','btn pmPc','Control this PC…');c.type='button';c.onclick=()=>window.tandemTabs.permits.pc(m);r.append(c)}return r;
  }
  function kept(text,hint,off){
    const li=el('li'),b=el('button','','Remove');b.type='button';b.setAttribute('aria-label','Stop always allowing: '+text);b.onclick=async()=>{b.disabled=true;try{const d=await(await off()).json();if(d.error)toast(d.error)}catch{toast('Cannot reach Tandem.')}load()};
    const s=el('span','',text);if(hint)s.append(el('small','',hint));li.append(s,b);return li;
  }
  function paint(force){
    if(tab!=='perms'||!window.tandemTabs)return;const P=window.tandemTabs.permits;
    if(P.chat!==chat){load();return}
    const list=P.list(),sig=JSON.stringify([trim,list.map(x=>[x.m.id,x.m.label,x.role,x.mode]),P.team,P.ready,rules,commands,every,inChat,['codex','claude'].map(k=>[S.agents[k]?.permission,S.agents[k]?.chatOnly,S.agents[k]?.busy,S.agents[k]?.sessionEvery])]);
    if(sig===last&&box.firstChild)return;if(!force&&box.contains(document.activeElement)&&document.activeElement.matches('select[aria-expanded=true]'))return;last=sig;
    const top=box.scrollTop,out=[el('h4','','In this chat')];
    out.push(...(list.length?list.map(row):[el('p','pmNone','Open a chat to see what its models may do.')]));
    out.push(el('h4','','Commands'));const all=el('div','pmRow'),line=el('div','pmHead'),who=el('span','pmWho');who.append(el('b','','Every command'));line.append(who,pickMode({ask:'Ask first',run:'Ask only for risky ones',all:'Never ask'},every==='all'?'all':every?'run':'ask','Every command',async v=>{if(!await setEvery(v==='run'||v==='all'&&v)){last='';paint(true)}}));
    all.append(line,el('p','',every==='all'?'Every model runs every command in every project without asking, also deleting, pushing and changing Windows. Private files stay closed.':every?'Every model runs commands in every project without asking. Risky ones, such as deleting, pushing or changing Windows, still ask. Private files stay closed.':'Models ask, except for what you always allowed below.'));out.push(all);
    if(inChat){const r=el('div','pmRow'),b=el('button','btn','Ask again');b.type='button';b.onclick=async()=>{b.disabled=true;try{const d=await(await post('/allowrules',{sessionOff:true})).json();if(d.error)toast(d.error)}catch{toast('Cannot reach Tandem.')};b.disabled=false;load()};r.append(el('p','','In the chats where you chose "Allow all in this chat", commands run without asking until Tandem restarts. Risky ones still ask.'),b);out.push(r)}
    out.push(el('h4','','Tokens'));const lim=el('div','pmRow'),lh=el('div','pmHead'),lw=el('span','pmWho'),now=localStorage.tandemLimit??'0';lw.append(el('b','','Limit for one reply'));lh.append(lw,pickMode({' 0':'No limit',' 50000':'50K',' 150000':'150K',' 300000':'300K',' 500000':'500K',' 1000000':'1M'},' '+now,'Token limit for one reply',v=>window.tandemPermits.setLimit(v.trim())));const fr=el('div','pmRow'),fh=el('div','pmHead'),fw=el('span','pmWho'),at=localStorage.tandemFresh??'100000';fw.append(el('b','','Fresh start'));fh.append(fw,pickMode({' 0':'Off',' 70000':'At 70K',' 100000':'At 100K',' 150000':'At 150K',' 200000':'At 200K'},' '+at,'Fresh start for long chats',v=>window.tandemPermits.setFresh(v.trim())));const tr=el('div','pmRow'),th=el('div','pmHead'),tw=el('span','pmWho');tw.append(el('b','','Trim long results'));th.append(tw,pickMode({on:'On',off:'Off'},trim?'on':'off','Trim long results',v=>window.tandemPermits.setTrim(v==='on')));tr.append(th,el('p','',trim?'Long output from commands and older files becomes the start, the errors and the end, so models do not read all of it again at every step.':'Models read every result in full again at every step.'));
    fr.append(fh,el('p','',+at?'When a model has this much to re-read, it writes itself a short note and carries on with that. You still see the whole chat. Lower saves more tokens, higher remembers more details.':'Models re-read the whole chat at every step until it no longer fits. That uses the most tokens.'));out.push(fr,tr);
    lim.append(lh,el('p','',+now?'Past this, the model waits and asks whether to go on. For Claude models you pick and connected models. Codex models cannot be paused, and local ones are free.':'Models never stop to ask about tokens.'));out.push(lim);
    const tk=el('div','pmRow'),tl=el('div','pmHead'),tn=el('span','pmWho'),cap=+localStorage.tandemThink||0;tn.append(el('b','','Limit for thinking'));tl.append(tn,pickMode({' 0':'No limit',' 1000':'1K',' 2000':'2K',' 4000':'4K',' 8000':'8K',' 16000':'16K'},' '+cap,'Limit for thinking in one reply',v=>{localStorage.tandemThink=v.trim();last='';paint(true)}));
    tk.append(tl,el('p','',cap?'When a model has thought this much in one reply, it stops thinking and goes on or answers right away. The work itself is not cut off. For Claude models you pick, connected and local ones. Codex, OpenCode and the full Claude agent cannot be stopped this way.':'Models think as long as they want before they answer.'));out.push(tk);
    const sb=el('div','pmRow'),sl=el('div','pmHead'),sn=el('span','pmWho'),subs=localStorage.tandemSubagents==='on';sn.append(el('b','','Subagents for Claude models'));sl.append(sn,pickMode({off:'Off',on:'On'},subs?'on':'off','Subagents for the Claude models you pick',v=>{localStorage.tandemSubagents=v;last='';paint(true)}));
    sb.append(sl,el('p','',subs?'Claude models you pick may start helpers for parts of a big job, when they work in a folder. Each one reads things for itself, so this uses more tokens. They run on the same model and ask you the same questions.':'Claude models you pick do everything themselves. The full Claude and Codex agents can always start subagents.'));out.push(sb);
    out.push(el('h4','','Always allowed'));let any=false;
    if(commands.length){any=true;out.push(el('h5','','Local and connected models in this project'));const ul=el('ul');ul.append(...commands.map(c=>kept(c.program?'Any '+c.text+' command':c.text,c.where?'In '+c.where:'',()=>post('/harness',{action:'allowed',cwd:window.tandemTabs?.cwd||'',remove:c.id}))));out.push(ul)}
    for(const [key,ids] of Object.entries(rules)){if(!ids?.length)continue;any=true;const i=key.indexOf('|');out.push(el('h5','',(NAMES[key.slice(0,i)]||key.slice(0,i))+' in '+key.slice(i+1)));const ul=el('ul');ul.append(...ids.map(id=>kept(...say(id),()=>post('/allowrules',{remove:{key,id}}))));out.push(ul)}
    if(any&&Object.keys(rules).length){const c=el('button','btn pmClear','Remove all for Codex and Claude');c.type='button';c.onclick=async()=>{if(await askUser('Forget everything you always allowed? Codex and Claude will ask again.','Remove all','Remove')){await post('/allowrules',{clear:true}).catch(()=>{});load()}};out.push(c)}
    if(!any)out.push(el('p','pmNone','Nothing. When a model asks and you choose “Always”, it shows here.'));
    box.replaceChildren(...out);Picks.sync(box);box.scrollTop=top;
  }
  addEventListener('tandem',e=>{if(e.detail.t==='agent')paint();if(e.detail.t==='dismiss'&&tab==='perms')load()});
  async function setEvery(on){
    if(on==='all'&&!await askUser('Every model can then run any command in every project without asking you. That includes deleting files, pushing code and changing Windows, and a mistake may not be undoable. Private files stay closed, and requests from the Discord bot still ask. You can switch this back in Permissions.','Allow every command?','Never ask'))return false;
    if(on===true&&!await askUser('Every model can then run commands in every project without asking. Commands flagged as risky, such as deleting files, pushing code or changing Windows, still ask. Private files stay closed, and requests from the Discord bot still ask.','Ask only for risky commands?','Ask only for risky ones'))return false;
    try{const d=await(await post('/allowrules',{every:on,confirmed:!!on})).json();if(d.error){toast(d.error);return false}toast(on==='all'?'Every command runs without asking now.':on?'Commands run without asking now. Risky ones still ask.':'Models ask before commands again.');last='';load();return true}catch{toast('Cannot reach Tandem.');return false}
  }
  // Also for replies that are running now.
  async function setLimit(v){
    localStorage.tandemLimit=v;last='';paint(true);
    try{const d=await(await post('/harness',{action:'limit',limit:+v})).json();if(d.error)toast(d.error)}catch{toast('Cannot reach Tandem.')}
  }
  // Codex and Claude Code keep their own number, so it is sent to both. A size set for one model in its context circle still goes first.
  async function setFresh(v){
    localStorage.tandemFresh=v;last='';paint(true);
    try{for(const agent of ['codex','claude'])await post('/autocompact',{agent,tokens:+v})}catch{toast('Cannot reach Tandem.')}
  }
  async function setTrim(on){
    try{const d=await(await post('/allowrules',{trim:on})).json();if(d.error)toast(d.error)}catch{toast('Cannot reach Tandem.')}last='';load();
  }
  window.tandemPermits={load,paint,setEvery,setLimit,setFresh,setTrim};
})();
