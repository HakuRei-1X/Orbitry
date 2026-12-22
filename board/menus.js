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
  btn.setAttribute('aria-haspopup','menu');
  btn.onclick=e=>{
    e.stopPropagation();if(popFor==='me')return closeCtx();
    closeCtx();popFor='me';const pop=$('#pop');anchorPop(btn);
    pop.innerHTML='<div class="meMenu" role="menu"><header><span class="meFace" aria-hidden="true"></span><span><strong></strong><small></small></span></header>'+
      [['setup','Set up Tandem'],['stats','Activity and usage'],['name','Your name'],['photo','Picture and banner'],['projects','Projects'],['memory','What your AIs remember'],['fonts','Fonts and spacing'],['style','Wallpaper and cursor'],['colors','Colors'],['browser','Browser'],['github','GitHub picture'],['update','Check for updates']]
        .map(([k,l])=>'<button type="button" role="menuitem" data-me="'+k+'">'+l+(k==='name'?'<small></small>':'')+'</button>').join('')+'</div>';
    $('.meFace',pop).textContent=initials();$('strong',pop).textContent=preferredName||'Add your name';
    const h=handle();$('header small',pop).textContent=h?'@'+h:'Saved on this PC';$('[data-me=name] small',pop).textContent=preferredName||'Not set';
    const note=(k,v)=>{const s=document.createElement('small');s.textContent=v;$('[data-me='+k+']',pop).append(s)};
    note('github',window.photoFrom?.()?'In use':GH.login?'@'+GH.login:'Connect');note('update',window.tandemVersion?'v'+window.tandemVersion:'');
    $('.meMenu',pop).onclick=ev=>{const k=ev.target.closest('[data-me]')?.dataset.me;if(!k)return;closeCtx();
      if(k==='github')return GH.login?window.githubPhoto(false):$('#ghBtn').click();if(k==='update')return window.tandemUpdate(true);if(k==='setup')return window.showWelcome();if(k==='memory')return window.tandemLearned.open();
      k==='name'?editProfile():window.showProfile(k)};
    $('.meMenu',pop).onkeydown=ev=>{
      if(ev.key!=='ArrowDown'&&ev.key!=='ArrowUp')return;ev.preventDefault();
      const all=$$('[data-me]',pop),i=all.indexOf(document.activeElement);all[(i+(ev.key==='ArrowDown'?1:all.length-1))%all.length].focus();
    };
    $('[data-me]',pop).focus({preventScroll:true});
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
  let rules={},commands=[],last='',chat='';
  const AG={ask:'Asks first',auto:'Works by itself',full:'Full access, one message',chat:'Chat only'},
    WHAT={ask:'Edits the project. Asks before commands and web search.',auto:'Edits the project and uses the web. Asks when it needs more.',full:'Files, programs and the internet, also outside the project. Goes back after one message.',chat:'Only talks. No files and no commands.'};
  const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
  const say=id=>id==='all-commands'?['Every command','Risky ones, such as deleting or pushing, still ask']:id.startsWith('tool:')?['The '+id.slice(5)+' tool','']:id.startsWith('dir:edit|')?['Edit files in '+id.slice(9),'Outside the project']:id.startsWith('exact:')?[id.slice(6),'Only exactly this']:[id,''];
  async function load(){
    chat=window.tandemTabs?.permits.chat||'';
    try{const [a,b]=await Promise.all([post('/allowrules',{}),post('/harness',{action:'allowed',chat})].map(async r=>(await r).json()));rules=a.rules||{};commands=b.commands||[]}catch{}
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
    if(window.tandemTabs.permits.team&&x.role)note='In a team its role decides: workers and roles that may change files edit the project, the others only read.';
    else if(!x.can)note='Only talks here. In a team it can work on files.';
    else if(!x.ready){note='Needs the tools add-on before it can use files or commands.';const c=el('button','btn','Set it up');c.type='button';c.onclick=()=>window.showWelcome();h.append(c)}
    else{
      const modes=Object.fromEntries(Object.entries(window.tandemTabs.permits.modes).filter(([k])=>k!=='off'||!x.local).map(([k,v])=>[k,v[0]]));
      h.append(pickMode(modes,x.mode,'What '+m.label+' may do',v=>window.tandemTabs.permits.set(m.id,v)));note=window.tandemTabs.permits.modes[x.mode][1]+'. Never leaves the project folder on its own.';
    }
    r.append(el('p','',note));return r;
  }
  function kept(text,hint,off){
    const li=el('li'),b=el('button','','Remove');b.type='button';b.setAttribute('aria-label','Stop always allowing: '+text);b.onclick=async()=>{b.disabled=true;try{const d=await(await off()).json();if(d.error)toast(d.error)}catch{toast('Cannot reach Tandem.')}load()};
    const s=el('span','',text);if(hint)s.append(el('small','',hint));li.append(s,b);return li;
  }
  function paint(force){
    if(tab!=='perms'||!window.tandemTabs)return;const P=window.tandemTabs.permits;
    if(P.chat!==chat){load();return}
    const list=P.list(),sig=JSON.stringify([list.map(x=>[x.m.id,x.m.label,x.role,x.mode]),P.team,P.ready,rules,commands,['codex','claude'].map(k=>[S.agents[k]?.permission,S.agents[k]?.chatOnly,S.agents[k]?.busy])]);
    if(sig===last&&box.firstChild)return;if(!force&&box.contains(document.activeElement)&&document.activeElement.matches('select[aria-expanded=true]'))return;last=sig;
    const top=box.scrollTop,out=[el('h4','','In this chat')];
    out.push(...(list.length?list.map(row):[el('p','pmNone','Open a chat to see what its models may do.')]));
    out.push(el('h4','','Always allowed'));let any=false;
    if(commands.length){any=true;out.push(el('h5','','Local and connected models, until Tandem restarts'));const ul=el('ul');ul.append(...commands.map(c=>kept(c.text,c.where?'In '+c.where:'',()=>post('/harness',{action:'allowed',chat,remove:c.id}))));out.push(ul)}
    for(const [key,ids] of Object.entries(rules)){if(!ids?.length)continue;any=true;const i=key.indexOf('|');out.push(el('h5','',(NAMES[key.slice(0,i)]||key.slice(0,i))+' in '+key.slice(i+1)));const ul=el('ul');ul.append(...ids.map(id=>kept(...say(id),()=>post('/allowrules',{remove:{key,id}}))));out.push(ul)}
    if(any&&Object.keys(rules).length){const c=el('button','btn pmClear','Remove all for Codex and Claude');c.type='button';c.onclick=async()=>{if(await askUser('Forget everything you always allowed? Codex and Claude will ask again.','Remove all','Remove')){await post('/allowrules',{clear:true}).catch(()=>{});load()}};out.push(c)}
    if(!any)out.push(el('p','pmNone','Nothing. When a model asks and you choose “Always”, it shows here.'));
    box.replaceChildren(...out);Picks.sync(box);box.scrollTop=top;
  }
  addEventListener('tandem',e=>{if(e.detail.t==='agent')paint();if(e.detail.t==='dismiss'&&tab==='perms')load()});
  window.tandemPermits={load,paint};
})();
