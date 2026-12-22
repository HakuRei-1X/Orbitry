// The chat: one conversation with any mix of models, chosen in the message box. Unified shows one feed, Split one
// pane per model. Members answer together, in turn, or as a team: a planner plans, builders write the code and an
// auditor checks it, each role filled by any model that can use files. Codex and Claude join as full agents, and every
// chat keeps its own session with them. Saved on this PC by /chat-log.
(()=>{
  const MAXCHATS=300,MAXMEM=8,CACHE_CHATS=40,CACHE_MSGS=100,root=document.documentElement,spaces=$('#spaces');
  const CONT='Continue the discussion: respond to what the others just said.';
  const AT='Writing @Name makes that member reply automatically, so do it only when you need their answer.';
  const runs=new Map(),els=new Map(),paneEls=new Map();let seq=0;
  const uid=p=>p+Date.now().toString(36)+(seq++).toString(36);
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const T={tabs:[],active:''};
  const tab=id=>T.tabs.find(t=>t.id===id);
  const members=t=>t.type==='group'?t.members:[t.member];
  const plain=({id,kind,provider,model,label})=>({id,kind,provider,model,label});
  const agentMember=k=>({id:'agent:'+k,kind:'agent',provider:k,model:k,label:NAMES[k]});
  // Profiles are members too: their own id, so two on one model stay apart, and instructions sent with every turn.
  const P=window.tandemProfiles,profileMember=p=>({id:'p:'+p.id,kind:p.kind,provider:p.provider,model:p.model,label:p.name});
  const persona=(mem,text)=>{const p=P.get(mem.id);return p?.instructions?'[Your profile: '+p.name+']\n'+p.instructions+'\n[End of profile]\n\n'+text:text};
  const isLocalAgent=m=>m.kind!=='agent'&&String(m.model).startsWith('local:');

  // ---------- saving: a small cache in localStorage, every message on disk via /chat-log ----------
  function adopt(list){
    for(const t of Array.isArray(list)?list:[]){
      if(!t||!t.id||!(t.type==='model'?t.member:Array.isArray(t.members)&&t.members.length))continue;
      t.msgs=(Array.isArray(t.msgs)?t.msgs:[]).filter(m=>m&&(m.text||m.error));
      t.rounds=t.rounds||2;t.mode=['turns','team'].includes(t.mode)?t.mode:'together';t.sessions=t.sessions||{};
      if(t.pipe&&!runs.has(t.id)&&['plan','wait','build','audit'].includes(t.pipe.stage))t.pipe.stage='stopped';
      t.updated=t.updated||t.msgs.at(-1)?.time||Date.now();t.created=t.created||t.msgs[0]?.time||t.updated;
      const have=tab(t.id);
      if(!have)T.tabs.push(t);
      else if(t.updated>have.updated&&!runs.has(t.id)){Object.assign(have,t);els.clear();paneEls.clear()}
    }
  }
  const slimMsgs=(t,n)=>t.msgs.filter(m=>(m.text||m.error)&&!m.streaming).slice(-n).map(({id,time,who,label,provider,model,prompt,text,error,stats,to,role,dir,task,steps,files,before,after,cwd,undone})=>({id,time,who,label,provider,model,prompt:role?undefined:prompt,text,error,stats,to,role,dir,task,steps,files,before,after,cwd,undone}));
  const slim=(t,n=3000)=>({...t,msgs:slimMsgs(t,n)});
  const dirty=new Set();let saveTimer=0,serverOk=true;
  function persist(t){
    if(t){t.updated=Date.now();dirty.add(t.id)}
    const recent=[...T.tabs].sort((a,b)=>b.updated-a.updated).slice(0,CACHE_CHATS).map(t=>slim(t,CACHE_MSGS));
    try{localStorage.tandemTabs=JSON.stringify({tabs:recent,active:T.active,shown:root.classList.contains('inTab')})}catch{}
    clearTimeout(saveTimer);saveTimer=setTimeout(flush,600);
  }
  async function flush(){
    if(!serverOk)return;
    if(!TOKEN){saveTimer=setTimeout(flush,600);return}
    for(const id of [...dirty]){
      const t=tab(id);dirty.delete(id);if(!t)continue;
      try{const r=await post('/chat-log',{action:'save',chat:slim(t)});if(r.status===404||r.status===403){serverOk=false;return}}catch{dirty.add(id)}
    }
  }
  addEventListener('pagehide',()=>{clearTimeout(saveTimer);flush()});
  let saved={};try{saved=JSON.parse(localStorage.tandemTabs||'{}')||{}}catch{}
  adopt(saved.tabs);

  // ---------- models, organised ----------
  const GROUPS=['Recent','Profiles','Agents','Local agents','Claude','GPT','Connected','Local chat'];
  const SHOW={GPT:3,Connected:6};
  function choices(){
    const out=[],seen=new Set(),on=k=>k!=='claude'||!claudeOff();
    for(const p of P.list)if(on(p.provider))out.push({...profileMember(p),group:'Profiles',hint:p.kind==='agent'?NAMES[p.provider]+' agent':p.modelName||p.model});
    for(const k of ['codex','claude'])if(on(k))out.push({...agentMember(k),group:'Agents',hint:'tools, its own session'});
    for(const k of ['claude','codex'])for(const m of S.models?.[k]||[]){
      if(!m.id||seen.has(m.id))continue;seen.add(m.id);
      if(m.id.startsWith('local:')){const id=m.id.slice(6);out.push({id:'lagent|'+id,kind:'model',provider:'local',model:m.id,label:id+' agent',group:'Local agents',hint:'files, runs on this PC'});continue}
      if(on(k))out.push({id:k+'|'+m.id,kind:'model',provider:k,model:m.id,label:m.label||m.id,group:k==='claude'?'Claude':'GPT',hint:'chat'});
    }
    for(const m of window.tandemConnect?.models||[])out.push({...m,group:'Connected'});
    for(const id of window.localMain?.duo?.ids()||[])out.push({id:'local|'+id,kind:'model',provider:'local',model:id,label:id,group:'Local chat',hint:'chat'});
    return out;
  }
  const recent=()=>{try{return JSON.parse(localStorage.tandemRecent||'[]')}catch{return []}};
  const used=id=>{localStorage.tandemRecent=JSON.stringify([id,...recent().filter(x=>x!==id)].slice(0,4))};
  const badge=m=>window.tandemAI?.badge(m)||(isLocalAgent(m)?'<i class="xDot agent"></i>':m.provider==='local'?'<i class="xDot"></i>':icon(m.provider));
  const kindName=m=>m.kind==='agent'?NAMES[m.provider]+' agent · tools':isLocalAgent(m)?'Local agent · project files':m.provider==='local'?'Local model · chat':m.provider==='cloud'?window.tandemConnect.name(m.model)+' · chat only':NAMES[m.provider]+' · chat only';

  // One menu for models, sharing and new chats: search, sections, "More" for long families, arrow keys.
  const menu=document.createElement('div');menu.className='cxMenu';menu.hidden=true;
  menu.innerHTML='<input class="cxMenuQ" placeholder="Search models" spellcheck="false" aria-label="Search models"><div class="cxMenuList" role="listbox"></div>';
  document.body.append(menu);
  const mq=$('.cxMenuQ',menu),ml=$('.cxMenuList',menu);let M=null;
  function openMenu(anchor,opts){
    if(M&&M.anchor===anchor&&!menu.hidden)return closeMenu();
    M={anchor,...opts,more:new Set()};mq.value='';mq.hidden=!opts.models;menu.hidden=false;
    if(opts.models){const m=M;m.finding=findLocal(()=>{m.finding=false;if(M===m)paintMenu()})}
    paintMenu();
    const r=anchor.getBoundingClientRect(),w=opts.models||opts.wide?330:220;menu.style.width=w+'px';
    menu.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left))+'px';
    const below=innerHeight-r.bottom>360||r.top<innerHeight/2;
    menu.style.top=below?r.bottom+6+'px':'';menu.style.bottom=below?'':innerHeight-r.top+6+'px';
    menu.style.maxHeight=Math.max(200,(below?innerHeight-r.bottom:r.top)-24)+'px';
    (opts.models?mq:$('button',ml))?.focus();
  }
  function closeMenu(){menu.hidden=true;M=null}
  // Local models are listed once Local has looked them up; ask it to now if that never happened, then refresh.
  let finding=0;
  function findLocal(then){
    const duo=window.localMain?.duo;if(!duo||duo.ids().length)return false;
    if(!finding){duo.find();finding=Date.now()}
    const tick=()=>{if(duo.ids().length||Date.now()-finding>8000){finding=0;then();return}setTimeout(tick,300)};setTimeout(tick,300);
    return true;
  }
  function paintMenu(){
    const q=mq.value.trim().toLowerCase(),list=[];
    for(const x of M.items||[])list.push({...x,group:x.group||''});
    if(M.models){
      const all=choices().filter(c=>!M.exclude?.has(c.id)&&(M.agents!==false||c.kind!=='agent'));
      if(q)list.push(...all.filter(c=>(c.label+' '+c.model+' '+c.group).toLowerCase().includes(q)));
      else{
        const rec=recent().map(id=>all.find(c=>c.id===id)).filter(Boolean);
        list.push(...rec.map(c=>({...c,group:'Recent'})));
        for(const g of GROUPS.slice(1)){
          const items=all.filter(c=>c.group===g),n=SHOW[g]&&!M.more.has(g)?SHOW[g]:items.length;
          list.push(...items.slice(0,n));
          if(items.length>n)list.push({more:g,group:g,label:'More '+g+' models ('+(items.length-n)+')'});
          if(g==='Local chat'&&!items.length)list.push({wait:true,group:g,label:M.finding?'Finding local models…':'No local models found. Turn on the engine in Local models.'});
        }
      }
    }
    ml.replaceChildren();let last=null;
    for(const x of list){
      if(x.group&&x.group!==last){const h=document.createElement('h6');h.textContent=x.group==='GPT'?'GPT (Codex)':x.group;ml.append(h)}
      last=x.group;
      const b=document.createElement('button');b.type='button';b.className='cxOpt'+(x.more||x.wait?' more':'');if(x.wait)b.disabled=true;b.setAttribute('role','option');
      b.innerHTML=(x.more?'':x.icon||(x.provider?badge(x):''))+'<span class="cxOptL"></span><small></small>';
      $('.cxOptL',b).textContent=x.label;$('small',b).textContent=x.more?'':x.hint||'';
      b.onclick=()=>{if(x.more){M.more.add(x.more);paintMenu();return mq.focus()}const done=M.done;closeMenu();if(x.provider)used(x.id);done(x)};
      ml.append(b);
    }
    if(!list.length)ml.innerHTML='<p class="cxNone">No models match.</p>';
    if(M.models){const b=document.createElement('button');b.type='button';b.className='cxOpt more cxConnect';b.textContent='Connect an AI…';b.onclick=()=>{closeMenu();window.tandemConnect.show()};ml.append(b)}
    if(M.models){const c=document.createElement('button');c.type='button';c.className='cxOpt more cxConnect';c.textContent='Custom endpoint…';c.title='Add an OpenAI-compatible server by its address';c.onclick=()=>{closeMenu();window.tandemConnect.show('custom')};ml.append(c)}
  }
  mq.oninput=()=>M&&paintMenu();
  menu.addEventListener('keydown',e=>{
    const opts=$$('.cxOpt',ml),i=opts.indexOf(document.activeElement);
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();const a=M?.anchor;closeMenu();a?.focus()}
    else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const n=e.key==='ArrowDown'?(i+1)%opts.length:(i<=0?opts.length:i)-1;opts[n]?.focus()}
    else if(e.key==='Enter'&&document.activeElement===mq){e.preventDefault();opts.find(b=>!b.classList.contains('more'))?.click()}
  });
  document.addEventListener('mousedown',e=>{if(M&&!menu.contains(e.target)&&!M.anchor.contains(e.target))closeMenu()},true);
  addEventListener('resize',()=>M&&closeMenu());

  // ---------- page: sidebar + chat ----------
  const chatsBtn=document.createElement('button');chatsBtn.type='button';chatsBtn.dataset.space='chats';chatsBtn.setAttribute('aria-pressed','false');
  chatsBtn.title='Chats with any model, and group chats (Ctrl+5)';
  chatsBtn.innerHTML='<svg viewBox="0 0 24 24"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V16h0A1.5 1.5 0 0 1 4 14.5z"/><path d="M8 9h8M8 12h5"/></svg>Sandbox';
  spaces.append(chatsBtn);
  $('[data-space=agents]',spaces).draggable=true;
  const page=document.createElement('section');page.id='tabPage';page.className='panel';
  const sendIcon='<svg width="16" height="16" viewBox="0 0 16 16"><path d="M8 13V3M3.5 7.5L8 3l4.5 4.5" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  page.innerHTML='<aside class="cxSide"><button type="button" class="cxNew"><svg viewBox="0 0 20 20"><path d="M10 4v12M4 10h12"/></svg>New chat</button>'+
    '<input class="cxSearch" type="search" placeholder="Search chats" spellcheck="false" aria-label="Search chats"><div class="cxList" role="list"></div>'+
    '<nav class="cxMore" aria-label="More"><button type="button" data-more="connect">Connect an AI</button><button type="button" data-more="local">Local models</button><button type="button" data-more="agents">Older agent chats</button></nav><div class="cxSaved">Saved on this PC</div></aside>'+
    '<main class="cxMain"><header class="cxHead"><input class="cxName" maxlength="60" aria-label="Chat name" spellcheck="false">'+
    '<button type="button" class="cxPill cxFolder" title="Project folder for this chat"></button><button type="button" class="cxPill cxVer" aria-haspopup="dialog"></button>'+
    '<span class="cxTabs"><button type="button" class="cxGo" data-go="-1" aria-label="Previous model">‹</button><span class="cxTabList" role="tablist" aria-label="Models"></span><button type="button" class="cxGo" data-go="1" aria-label="Next model">›</button></span>'+
    '<span class="sp"></span><button type="button" class="cxShare">Share</button></header>'+
    '<div class="cxUseBar"></div><div class="cxPipe" hidden></div><div class="cxPanes"></div>'+
    '<div class="cxFeed" tabindex="0" aria-label="Chat"><div class="cxCol"></div></div>'+
    '<div class="cxStatus" role="status"></div>'+
    '<form class="cxComposer"><div class="cxReview review" hidden></div><textarea rows="1" spellcheck="true" writingsuggestions="false" data-gramm="false"></textarea>'+
    '<div class="cxBar"><span class="cxTo" aria-label="Models in this chat"></span><button type="button" class="cxPill cxAdd" title="Add a model to this chat">+ Model</button>'+
    '<button type="button" class="cxPill cxMode" title="How the models work together"></button><button type="button" class="cxPill cxTeam" title="Choose who plans, builds and audits"></button>'+
    '<span class="cxTalkWrap"><button type="button" class="cxPill cxTalk" title="Members keep replying to each other without you">Let them talk</button>'+
    '<select class="cxRounds" aria-label="Rounds">'+[1,2,3,4,5].map(n=>'<option value="'+n+'">×'+n+'</option>').join('')+'</select></span>'+
    '<span class="cxActs"><button type="button" class="cxSteer" title="Send this into the reply that is running now" hidden>Steer</button><button type="button" class="cxStop" title="Stop everything in this chat (Esc)">Stop</button>'+
    '<button type="submit" class="cxSend" title="Send (Enter) · Ctrl+Enter stops the current turn and sends now" aria-label="Send">'+sendIcon+'</button></span></div></form></main>';
  $('#app').append(page);
  const side=$('.cxList',page),search=$('.cxSearch',page),feed=$('.cxFeed',page),col=$('.cxCol',page),box=$('textarea',page);
  const nameIn=$('.cxName',page),status=$('.cxStatus',page),roundsSel=$('.cxRounds',page);
  const cur=()=>tab(T.active);

  function create(t){
    if(T.tabs.length>=MAXCHATS){toast('Delete some chats first ('+MAXCHATS+' at most).');return null}
    Object.assign(t,{id:uid('t'),msgs:[],rounds:2,mode:t.mode||'together',sessions:{},cwd:t.cwd||cur()?.cwd||agentFolder(),created:Date.now(),updated:Date.now()});
    T.tabs.push(t);persist(t);open(t.id);return t;
  }
  const agentFolder=()=>S.agents?.claude?.cwd||S.agents?.codex?.cwd||'';
  // A new chat starts with the models (and team) used last, ready to type.
  function lastSetup(){
    let v={};try{v=JSON.parse(localStorage.tandemLast||'{}')||{}}catch{}
    const list=uniq((Array.isArray(v.members)?v.members:[]).filter(m=>m&&m.id&&m.label&&m.provider&&!(claudeOff()&&m.provider==='claude')&&!(P.loaded&&m.id.startsWith('p:')&&!P.get(m.id)))).slice(0,MAXMEM);
    if(!list.length)list.push(agentMember(claudeOff()?'codex':'claude'));
    const team=v.mode==='team'&&teamOk(v.team,list)?v.team:null;
    return {members:list,team,mode:team?'team':v.mode==='turns'?'turns':'together'};
  }
  const remember=t=>{try{localStorage.tandemLast=JSON.stringify({members:members(t).map(plain),team:t.team||null,mode:t.mode})}catch{}};
  function newChat(space){
    if(space==='local')return newLocal();
    const l=lastSetup(),local=l.members.every(m=>m.provider==='local');
    if(space==='agents'&&local)Object.assign(l,{members:[agentMember(claudeOff()?'codex':'claude')],team:null,mode:'together'});
    return makeChat(l,l.members.every(m=>m.provider==='local')?'local':'agents');
  }
  function makeChat(l,space){
    const empty=T.tabs.find(t=>!t.msgs.length&&!t.closed&&t.name==='New chat'&&spaceOf(t)===space&&!runs.has(t.id));
    if(empty){open(empty.id);return empty}
    const t={name:'New chat',mode:l.mode,...(l.team?{team:structuredClone(l.team)}:{})};
    return create(l.members.length>1?Object.assign(t,{type:'group',members:l.members}):Object.assign(t,{type:'model',member:l.members[0]}));
  }
  // The local model used last if it is still here, else a local agent, else a chat-only local model.
  function newLocal(){
    const go=()=>{
      const all=choices().filter(c=>c.provider==='local'),prev=sorted().filter(t=>spaceOf(t)==='local').flatMap(members).map(m=>m.id);
      const c=all.find(c=>prev.includes(c.id))||all.find(isLocalAgent)||all[0];
      if(c)makeChat({members:[plain(c)],mode:'together'},'local');
      return !!c;
    };
    if(go())return;
    const none=()=>go()||toast('No local model is running. Turn one on in Local models.');
    if(findLocal(none))toast('Looking for local models…');else none();
  }
  $('.cxNew',page).onclick=()=>newChat();
  function uniq(list){const seen=new Set();return list.filter(m=>!seen.has(m.id)&&seen.add(m.id))}
  function combine(src,dst){
    const d=tab(dst),s=src==='agents'?null:tab(src);if(!d||(!s&&src!=='agents')||s===d)return;
    const add=s?members(s):[agentMember('codex'),...(claudeOff()?[]:[agentMember('claude')])];
    const all=uniq([...members(d),...add]).slice(0,MAXMEM);
    if(d.type==='group'){d.members=all;persist(d);open(d.id);return toast('Added to '+d.name+'.')}
    if(all.length<2)return;
    create({type:'group',name:'Group '+(T.tabs.filter(t=>t.type==='group').length+1),members:all});
  }
  async function remove(id){
    const t=tab(id);if(!t)return;
    if(t.msgs.length&&!await askUser('Delete "'+t.name+'"? Its messages are removed from this PC.'))return;
    drop(id);
  }
  function drop(id){
    const t=tab(id);if(!t)return;
    runs.get(id)?.stop(true);T.tabs.splice(T.tabs.indexOf(t),1);dirty.delete(id);
    post('/chat-log',{action:'delete',id}).catch(()=>{});
    if(T.active===id){T.active='';const next=sorted().find(x=>!x.closed);if(next)open(next.id);else newChat()}
    persist();paintSide();
  }

  // ---------- sidebar ----------
  const sorted=()=>[...T.tabs].sort((a,b)=>b.updated-a.updated);
  const strip=s=>String(s||'').replace(/```[\s\S]*?```/g,' code ').replace(/[#*_`>|~-]+/g,' ').replace(/\s+/g,' ').trim();
  function bucket(time){
    const d=new Date();d.setHours(0,0,0,0);const day=+d;
    return time>=day?'Today':time>=day-864e5?'Yesterday':time>=day-6*864e5?'Previous 7 days':'Older';
  }
  const spaceOf=t=>members(t).every(m=>m.provider==='local')?'local':'agents';
  const folded=new Set((()=>{try{return JSON.parse(localStorage.cxFolded||'["closed"]')}catch{return ['closed']}})());
  function closeChat(id){
    const t=tab(id);if(!t||busyChat(t))return;
    if(!t.msgs.length)return drop(id);
    t.closed=true;persist(t);
    if(T.active===id){const next=sorted().find(x=>!x.closed&&spaceOf(x)===spaceOf(t))||sorted().find(x=>!x.closed);T.active='';next?open(next.id):newChat()}else paintSide();
    toast('Closed. Find it under Closed.');
  }
  function paintSide(){
    const q=search.value.trim().toLowerCase();
    const list=sorted().filter(t=>!q||(t.name+' '+members(t).map(m=>m.label).join(' ')).toLowerCase().includes(q)||t.msgs.some(m=>m.text?.toLowerCase().includes(q)));
    side.replaceChildren();
    if(!q){
      const shut=folded.has('profiles'),h=document.createElement('div');h.className='cxGroupHead';
      h.innerHTML='<button type="button" class="cxFold" data-fold="profiles" aria-expanded="'+!shut+'">'+chev+'<span>Profiles</span><small>'+P.list.length+'</small></button><button type="button" class="cxPlus" data-newprofile aria-label="New profile" title="New profile">+</button>';side.append(h);
      if(!shut&&!P.list.length){const n=document.createElement('p');n.className='cxNone';n.textContent='Set up your own agents: a name, a model and instructions.';side.append(n)}
      if(!shut)for(const p of P.list){
        const el=document.createElement('div'),m=profileMember(p);el.className='cxProfile';el.dataset.profile=p.id;
        el.innerHTML='<button type="button" class="cxPUse"><span class="cxIcons">'+badge(m)+'</span><span class="cxTxt"><b></b><small></small></span></button><button type="button" class="cxPEdit">Edit</button>';
        $('b',el).textContent=p.name;$('small',el).textContent=(p.kind==='agent'?NAMES[p.provider]+' agent':(NAMES[p.provider]||(p.provider==='cloud'?window.tandemConnect.name(p.model):'Local'))+' · '+(p.modelName||(p.provider==='cloud'?p.model.slice(p.model.indexOf(':')+1):p.model)));
        $('.cxPUse',el).title='New chat with '+p.name;$('.cxPEdit',el).setAttribute('aria-label','Edit '+p.name);side.append(el);
      }
    }
    const lists={agents:[],local:[],closed:[]};for(const t of list)lists[t.closed?'closed':spaceOf(t)].push(t);
    for(const [k,title] of [['agents','Agents'],['local','Local'],['closed','Closed']]){
    const mine=lists[k];if((k==='closed'||q)&&!mine.length)continue;
    const shut=folded.has(k)&&!q,h=document.createElement('div');h.className='cxGroupHead';
    h.innerHTML='<button type="button" class="cxFold" data-fold="'+k+'" aria-expanded="'+!shut+'">'+chev+'<span>'+title+'</span><small>'+mine.length+'</small></button>'+(k==='closed'?'':'<button type="button" class="cxPlus" data-plus="'+k+'" aria-label="New '+title+' chat" title="New '+title+' chat">+</button>');
    side.append(h);if(shut)continue;
    if(!mine.length){const n=document.createElement('p');n.className='cxNone';n.textContent=k==='local'?'No local chats open.':'No agent chats open.';side.append(n)}
    for(const t of mine){
      const el=document.createElement('div');el.className='cxItem';el.dataset.id=t.id;el.draggable=true;el.tabIndex=0;el.setAttribute('role','listitem');
      if(t.id===T.active)el.setAttribute('aria-current','true');
      const lastMsg=[...t.msgs].reverse().find(m=>m.text);
      el.innerHTML='<span class="cxIcons">'+members(t).slice(0,3).map(badge).join('')+'</span><span class="cxTxt"><b></b><small></small></span>'+
        (runs.has(t.id)?'<i class="cxBusy" title="Answering"></i>':'<time></time>')+'<button type="button" class="cxDel" aria-label="'+(t.closed?'Delete':'Close')+' chat" title="'+(t.closed?'Delete for good':'Close chat')+'"><svg class="xIcon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>';
      $('b',el).textContent=t.name;
      $('small',el).textContent=lastMsg?(lastMsg.who==='you'?(window.meName?.()||'You')+': ':lastMsg.label+': ')+strip(lastMsg.text).slice(0,90):t.type==='group'?members(t).map(m=>m.label).join(', '):'No messages yet';
      const time=$('time',el);if(time)time.textContent=bucket(t.updated)==='Today'?hhmm(t.updated):new Date(t.updated).toLocaleDateString([], {month:'short',day:'numeric'});
      el.title=t.name+' · '+members(t).map(m=>m.label).join(', ')+(t.type==='group'?'\nDrag another chat here to add its models':'');
      side.append(el);
    }}
    if(q&&!list.length)side.innerHTML='<p class="cxNone">No chats match.</p>';
    chatsBtn.classList.toggle('busy',runs.size>0);
  }
  search.oninput=paintSide;
  function editProfileOf(p){P.edit(p,()=>choices().filter(c=>c.group!=='Profiles'));findLocal(()=>P.refresh())}
  // An edited profile applies to every chat that uses it.
  P.onchange=id=>{
    const p=id&&P.get('p:'+id);
    if(p)for(const t of T.tabs)for(const m of members(t))if(m.id==='p:'+id){if((m.provider!==p.provider||m.kind!==p.kind)&&t.sessions)delete t.sessions[m.id];Object.assign(m,profileMember(p));dirty.add(t.id)}
    if(id)persist();paintSide();paintPage();
  };
  side.addEventListener('click',e=>{
    const f=e.target.closest('[data-fold]')?.dataset.fold,p=e.target.closest('[data-plus]')?.dataset.plus;
    if(p)return newChat(p);
    if(e.target.closest('[data-newprofile]'))return editProfileOf(null);
    const pr=e.target.closest('[data-profile]');
    if(pr){const x=P.get('p:'+pr.dataset.profile);if(!x)return;if(e.target.closest('.cxPEdit'))return editProfileOf(x);const m=profileMember(x);
      const empty=T.tabs.find(t=>!t.msgs.length&&!t.closed&&t.type==='model'&&t.member.id===m.id);return empty?open(empty.id):create({type:'model',member:m,name:'New chat',mode:'together'})}
    if(f){folded.has(f)?folded.delete(f):folded.add(f);localStorage.cxFolded=JSON.stringify([...folded]);return paintSide()}
    const el=e.target.closest('.cxItem');if(!el)return;
    if(e.target.closest('.cxDel'))return tab(el.dataset.id)?.closed?remove(el.dataset.id):closeChat(el.dataset.id);
    open(el.dataset.id);
  });
  side.addEventListener('keydown',e=>{
    const el=e.target.closest('.cxItem');if(!el)return;
    if(e.key==='Enter'){e.preventDefault();open(el.dataset.id)}
    else if(e.key==='Delete'){e.preventDefault();tab(el.dataset.id)?.closed?remove(el.dataset.id):closeChat(el.dataset.id)}
  });
  side.addEventListener('dblclick',e=>{if(e.target.closest('.cxItem'))nameIn.select()});
  // Drag a chat onto another to merge their models into a group; drag the Agents button in to add Codex and Claude.
  let dragId='';
  document.addEventListener('dragstart',e=>{
    const b=e.target.closest?.('.cxItem,[data-space=agents]');if(!b)return;
    dragId=b.dataset.id||'agents';e.dataTransfer.effectAllowed='copy';e.dataTransfer.setData('text/plain',dragId);
  });
  const clearDrop=()=>{for(const el of $$('.dropOn',side))el.classList.remove('dropOn')};
  document.addEventListener('dragend',()=>{dragId='';clearDrop()});
  side.addEventListener('dragover',e=>{const b=e.target.closest('.cxItem');if(!b||!dragId||b.dataset.id===dragId)return;e.preventDefault();clearDrop();b.classList.add('dropOn')});
  side.addEventListener('drop',e=>{const b=e.target.closest('.cxItem');if(!b||!dragId||b.dataset.id===dragId)return;e.preventDefault();clearDrop();const s=dragId;dragId='';combine(s,b.dataset.id)});

  // ---------- header and composer ----------
  nameIn.onchange=()=>{const t=cur();if(t){t.name=nameIn.value.trim()||t.name;nameIn.value=t.name;persist(t);paintSide()}};
  nameIn.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();box.focus()}};
  roundsSel.onchange=()=>{const t=cur();if(t){t.rounds=+roundsSel.value;persist(t)}};
  const busyChat=t=>runs.has(t.id)&&(toast('Wait for this turn, or press Stop.'),true);
  $('.cxMode',page).onclick=e=>{
    const t=cur();if(!t||busyChat(t))return;
    const many=t.type==='group';
    openMenu(e.currentTarget,{wide:true,items:[
      {id:'together',label:many?'Together':'Chat',hint:many?'everyone answers at once':'one model'},
      ...(many?[{id:'turns',label:'In turn',hint:'each sees the last reply'}]:[]),
      {id:'team',label:'Team',hint:'plan, build, audit'}],done:x=>{
        if(x.id==='team'&&!teamOk(t.team,members(t)))return editTeam(t);
        t.mode=x.id;if(x.id!=='team')t.pipe=null;persist(t);remember(t);paintPage();
      }});
  };
  $('.cxTeam',page).onclick=()=>{const t=cur();if(t&&!busyChat(t))editTeam(t)};
  // ---------- team roles ----------
  const TEAM_MODELS=()=>choices().filter(c=>c.provider!=='cloud'&&(c.provider!=='local'||isLocalAgent(c))); // Chat-only local models cannot open files.
  function teamOk(team,list){const has=id=>list.some(m=>m.id===id);return !!team&&has(team.planner)&&has(team.auditor)&&Array.isArray(team.builders)&&team.builders.length>0&&team.builders.every(has)}
  async function editTeam(t){
    const pick=await window.teamDialog({choices:TEAM_MODELS(),team:t.team||null,folder:t.cwd||''});
    if(!pick||runs.has(t.id)||!tab(t.id))return;
    const list=uniq([pick.planner,...pick.builders,pick.auditor]).map(plain);
    setMembers(t,list);
    t.team={planner:pick.planner.id,builders:pick.builders.map(b=>b.id),auditor:pick.auditor.id,fixes:pick.fixes,approve:pick.approve};
    t.mode='team';t.pipe=null;persist(t);remember(t);paintSide();paintPage();box.focus();
  }
  // Change one role from the message box: 'planner', 'auditor', or a worker by position (-1 adds one, no choice removes it).
  function setRole(t,role,i,c){
    const b=[...t.team.builders],team={...t.team};
    if(role!=='builder')team[role]=c.id;else if(!c)b.splice(i,1);else if(i<0)b.push(c.id);else b[i]=c.id;
    team.builders=b;const all=c?[...members(t),plain(c)]:members(t);
    t.team=team;t.pipe=null;setMembers(t,uniq([team.planner,...b,team.auditor].map(id=>all.find(m=>m.id===id))));
    persist(t);remember(t);paintSide();paintPage();
  }
  function roleClick(t,e){
    const x=e.target.closest('[data-role]');if(!x||busyChat(t))return;
    const role=x.dataset.role,i=+x.dataset.i;
    if(e.target.closest('.cxChipX'))return setRole(t,role,i);
    const taken=new Set(role==='builder'?t.team.builders:[t.team[role]]),ok=new Set(TEAM_MODELS().map(c=>c.id));
    openMenu(x,{models:true,agents:true,exclude:{has:id=>taken.has(id)||!ok.has(id)},done:c=>setRole(t,role,i,c)});
  }
  const roleSlots=t=>{
    const chip=(role,id,i,x)=>{const m=members(t).find(m=>m.id===id);return '<span class="cxToChip" data-role="'+role+'" data-i="'+i+'"><button type="button" title="Click to choose who does this">'+badge(m)+'<span>'+esc(m.label)+'</span>'+chev+'</button>'+(x?'<button type="button" class="cxChipX" aria-label="Remove '+esc(m.label)+'"><svg class="xIcon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>':'')+'</span>'};
    const b=t.team.builders;
    return '<span class="cxRole"><small>Orchestrator</small>'+chip('planner',t.team.planner,0)+'</span><span class="cxRole"><small>'+(b.length>1?'Workers':'Worker')+'</small>'+b.map((id,i)=>chip('builder',id,i,b.length>1)).join('')+(b.length<4?'<button type="button" class="cxPill cxMoreWork" data-role="builder" data-i="-1" title="Add a worker" aria-label="Add a worker">+</button>':'')+'</span><span class="cxRole"><small>Auditor</small>'+chip('auditor',t.team.auditor,0)+'</span>';
  };
  function setMembers(t,list){
    if(list.length>1){t.type='group';t.members=list;delete t.member}
    else{t.type='model';t.member=list[0];delete t.members;t.off=[]}
    if(t.mode==='team'&&!teamOk(t.team,list)){t.mode='together';t.pipe=null;toast('A team role is empty, so this chat went back to Together.')}
  }
  // ---------- project folder ----------
  const folderName=p=>String(p||'').split(/[\\/]/).filter(Boolean).pop()||'Choose folder';
  const fdlg=document.createElement('dialog');fdlg.id='cxFolderDlg';
  fdlg.innerHTML='<form method="dialog"><h2>Project folder</h2><p>Codex, Claude and local agents read and edit files here.</p><input type="text" spellcheck="false" aria-label="Folder path" placeholder="D:\\Projects\\app"><footer><button value="cancel" formnovalidate>Cancel</button><button value="ok" class="primary">Use folder</button></footer></form>';
  document.body.append(fdlg);
  function setFolder(t,p){
    p=String(p||'').trim().replace(/^"|"$/g,'');if(!p||p===t.cwd)return;
    if(!/^(?:[a-z]:[\\/]|\\\\)/i.test(p))return toast('Enter a full folder path.');
    t.cwd=p;t.sessions={};persist(t);paintPage(); // Codex and Claude sessions belong to a folder, so they start fresh with the transcript.
  }
  $('.cxFolder',page).onclick=e=>{
    const t=cur();if(!t||busyChat(t))return;
    const known=[...new Set([t.cwd,S.agents?.claude?.cwd,S.agents?.codex?.cwd,...sorted().map(x=>x.cwd)].filter(Boolean))].slice(0,8);
    openMenu(e.currentTarget,{wide:true,items:[...known.map(p=>({id:p,label:folderName(p),hint:p.length>34?'…'+p.slice(-33):p})),{id:'',label:'Other folder…'}],done:x=>{
      if(x.id)return setFolder(t,x.id);
      const i=$('input',fdlg);i.value=t.cwd||'';fdlg.returnValue='';fdlg.onclose=()=>{if(fdlg.returnValue==='ok')setFolder(t,i.value)};fdlg.showModal();i.select();
    }});
  };
  // Versions of the chat's project: the button shows what is not saved yet.
  const verBtn=$('.cxVer',page),paintVer=(t,force)=>{verBtn.dataset.cwd=t?.cwd||'';window.tandemVersions?.refresh(verBtn,t?.cwd||'',force)};
  verBtn.onclick=()=>{const t=cur();if(t?.cwd)window.tandemVersions.open({cwd:t.cwd,busy:()=>[...runs.keys()].some(id=>tab(id)?.cwd===t.cwd),changed:()=>paintVer(cur()),open:dir=>{const n=newChat('agents');setFolder(n,dir);paintVer(n,true)}})};
  function addModel(t,c){
    if(members(t).some(m=>m.id===c.id))return;
    if(members(t).length>=MAXMEM)return toast(MAXMEM+' models at most.');
    setMembers(t,[...members(t),plain(c)]);
    persist(t);remember(t);paintSide();paintPage();
    if(cxView()==='split')requestAnimationFrame(()=>car?.show(c.id));
  }
  function swapMember(t,id,c){
    if(busyChat(t)||members(t).some(m=>m.id===c.id))return;
    if(t.team){const f=x=>x===id?c.id:x;t.team={...t.team,planner:f(t.team.planner),auditor:f(t.team.auditor),builders:t.team.builders.map(f)}}
    setMembers(t,members(t).map(m=>m.id===id?plain(c):m));
    t.off=(t.off||[]).filter(x=>x!==id);paneEls.delete(id);persist(t);remember(t);paintSide();paintPage();
  }
  const swapMenu=(anchor,t,id)=>openMenu(anchor,{models:true,agents:true,exclude:new Set(members(t).map(m=>m.id)),done:c=>swapMember(t,id,c)});
  $('.cxAdd',page).onclick=e=>{const t=cur();if(t&&!busyChat(t))openMenu(e.currentTarget,{models:true,agents:true,exclude:new Set(members(t).map(m=>m.id)),done:c=>addModel(t,c)})};
  // Agents' side panel (Shared log, Commands, Display, Diff, Checks, Memory) moves into Chats while it is open;
  // its Shared log tab shows this chat. The top bar's view tabs switch Chats between Split (a pane per model)
  // and Unified (one conversation), and its rail and dock buttons hide the chat list and the side panel.
  const dock=$('#logDock'),dockHome=dock?.parentElement,dockNext=dock?.nextElementSibling,viewNav=$('#viewTabs');
  const chatPane=document.createElement('div');chatPane.className='pane';chatPane.id='pane-chatlog';chatPane.setAttribute('aria-label','Chat log');
  chatPane.innerHTML='<div class="cxDockCol"></div>';const dockCol=chatPane.firstChild;
  const position=()=>{try{Display.position()}catch{}};
  const sharedTab=()=>!!dock?.querySelector('.tab.on[data-tab=shared]');
  function swapShared(){if(!dock)return;const on=sharedTab();chatPane.classList.toggle('on',on);if(on)$('#pane-shared')?.classList.remove('on');if(on){const f=dockCol.parentElement;f.win?jump(f,true):f.scrollTop=1e9}}
  function mountDock(on){
    if(!dock)return;
    const label=$('.tab[data-tab=shared]',dock);if(label)label.textContent=on?'Group chat':'Shared log';
    if(on){if(dock.parentElement!==page)page.append(dock);if(!chatPane.isConnected)($('#pane-shared',dock)||dock.lastElementChild).after(chatPane);swapShared()}
    else if(dock.parentElement===page){if($('.tab.on[data-tab=work]',dock))$('.tab[data-tab=shared]',dock).click();dockHome.insertBefore(dock,dockNext&&dockNext.parentElement===dockHome?dockNext:null);chatPane.classList.remove('on');$('#pane-shared')?.classList.toggle('on',sharedTab())}
    position();
  }
  dock?.addEventListener('click',e=>{
    if(!showing())return;
    if(e.target.closest('#foldLog')){e.stopImmediatePropagation();return setPanel('cxLog',false)}
    if(e.target.closest('.tab'))setTimeout(()=>{swapShared();paintWork(cur())});
  },true);
  const cxView=()=>localStorage.cxLayout==='split'?'split':'unified';
  function syncTop(){
    for(const b of viewNav?.children||[])if(b.dataset.view==='unified'||b.dataset.view==='split')b.setAttribute('aria-pressed',String(b.dataset.view===cxView()));
    page.classList.toggle('logOff',localStorage.cxLog==='off');page.classList.toggle('sideOff',localStorage.cxSide==='off');
    $('#dockBtn')?.setAttribute('aria-expanded',String(localStorage.cxLog!=='off'));
  }
  function setPanel(key,on){localStorage[key]=on?'on':'off';syncTop();paintPage();position()}
  viewNav?.addEventListener('click',e=>{
    const v=e.target.closest('[data-view]')?.dataset.view;if(!showing()||(v!=='unified'&&v!=='split'))return;
    e.stopImmediatePropagation();e.preventDefault();localStorage.cxLayout=v;syncTop();paintPage();position();
  },true);
  for(const [id,key] of [['#dockBtn','cxLog'],['#railBtn','cxSide']])$(id)?.addEventListener('click',e=>{
    if(!showing())return;e.stopImmediatePropagation();e.preventDefault();setPanel(key,localStorage[key]==='off');
  },true);
  // Who the bottom composer sends to: every member by default, toggled per chip (like Codex / Claude / Both in Agents).
  const targetsOf=t=>{const off=new Set(t.off||[]),on=members(t).filter(m=>!off.has(m.id));return on.length?on:members(t)};
  // One model: its chip switches model. Several: a chip turns that model on or off for the next message, × removes it.
  $('.cxTo',page).onclick=e=>{
    const t=cur();if(t?.mode==='team')return roleClick(t,e);
    const chip=e.target.closest('[data-id]');if(!t||!chip)return;
    if(e.target.closest('.cxChipX'))return removeMember(t,chip.dataset.id);
    if(t.type!=='group')return swapMenu(chip,t,chip.dataset.id);
    if(chip.dataset.id==='*')t.off=[];
    else{const off=new Set(t.off||[]);off.has(chip.dataset.id)?off.delete(chip.dataset.id):off.add(chip.dataset.id);
      t.off=members(t).every(m=>off.has(m.id))?[]:[...off]}
    persist(t);paintPage();
  };
  // Panes: one per member, each with its own feed, model switcher and composer.
  function paneFor(t,mem){
    let p=paneEls.get(mem.id);if(p)return p;
    p=document.createElement('section');p.className='cxPane';p.dataset.id=mem.id;
    p.innerHTML='<header><button type="button" class="cxPanePick" title="Switch this pane\'s model"></button><small></small><span class="sp"></span><i class="cxBusy" hidden></i>'+
      '<button type="button" class="cxPaneX" title="Remove this pane" aria-label="Remove pane"><svg class="xIcon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></header>'+
      '<div class="cxPaneFeed"><div class="cxPaneCol"></div></div>'+
      '<form class="cxPaneForm"><textarea rows="1" spellcheck="true" writingsuggestions="false" data-gramm="false"></textarea><button type="submit" class="cxSend" aria-label="Send"><svg width="14" height="14" viewBox="0 0 16 16"><path d="M8 13V3M3.5 7.5L8 3l4.5 4.5" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></button></form>';
    const feedEl=$('.cxPaneFeed',p),ta=$('textarea',p);watch(feedEl);
    ta.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.altKey&&!e.isComposing){e.preventDefault();p.force=e.ctrlKey;$('form',p).requestSubmit()}});
    ta.addEventListener('input',()=>{ta.style.height='auto';ta.style.height=Math.min(ta.scrollHeight,160)+'px'});
    $('form',p).onsubmit=e=>{e.preventDefault();const t=cur(),m=t&&members(t).find(x=>x.id===p.dataset.id),text=ta.value.trim();if(!m||!text)return ta.focus();
      const f=p.force;p.force=false;ta.value='';ta.style.height='auto';send(t,text,f,[m])};
    $('.cxPaneX',p).onclick=()=>removeMember(cur(),p.dataset.id);
    $('.cxPanePick',p).onclick=e=>{const t=cur();if(t)swapMenu(e.currentTarget,t,p.dataset.id)};
    paneEls.set(mem.id,p);return p;
  }
  function removeMember(t,id){
    if(!t||t.type!=='group'||busyChat(t))return;
    t.off=(t.off||[]).filter(x=>x!==id);
    if(t.team){const b=t.team.builders.filter(x=>x!==id);t.team={...t.team,builders:b,planner:t.team.planner===id?'':t.team.planner,auditor:t.team.auditor===id?'':t.team.auditor}}
    setMembers(t,t.members.filter(m=>m.id!==id));
    paneEls.delete(id);persist(t);remember(t);paintSide();paintPage();
  }
  // Split: panes loop endlessly in both directions; the tabs above jump to a model.
  const car=window.paneCarousel?.($('.cxPanes',page),{onChange:ids=>{for(const b of $$('.cxTab',page))b.setAttribute('aria-selected',String(ids.includes(b.dataset.id)))}});
  $('.cxTabs',page).onclick=e=>{const g=e.target.closest('.cxGo'),b=e.target.closest('.cxTab');if(g)car?.go(+g.dataset.go);else if(b)car?.show(b.dataset.id)};
  $('.cxTabList',page).addEventListener('wheel',e=>{const el=e.currentTarget;if(el.scrollWidth<=el.clientWidth)return;e.preventDefault();el.scrollLeft+=e.deltaY||e.deltaX},{passive:false});
  // Share: the whole chat as Markdown, copied or saved as a file.
  function markdown(t){
    const head='# '+t.name+'\n\n'+members(t).map(m=>'- '+m.label+(m.kind==='agent'?' (agent)':'')+(m.model&&m.model!==m.label&&m.kind!=='agent'?' · '+m.model:'')).join('\n');
    const body=t.msgs.filter(m=>m.text||m.error).map(m=>'**'+(m.who==='you'?window.meName?.()||'You':m.label)+'** · '+new Date(m.time).toLocaleString()+(m.stats?' · '+m.stats:'')+'\n\n'+(m.text||'_'+m.error+'_'));
    return head+'\n\n---\n\n'+body.join('\n\n---\n\n')+'\n';
  }
  $('.cxShare',page).onclick=e=>{
    const t=cur();if(!t)return;
    openMenu(e.currentTarget,{items:[{id:'copy',label:'Copy as Markdown'},{id:'file',label:'Save as .md file'},{id:'json',label:'Save as JSON'}],done:x=>{
      if(x.id==='copy')return navigator.clipboard.writeText(markdown(t)).then(()=>toast('Chat copied as Markdown.'));
      const json=x.id==='json',blob=new Blob([json?JSON.stringify(slim(t),null,2):markdown(t)],{type:json?'application/json':'text/markdown'});
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(t.name.replace(/[^\w .-]+/g,'').trim()||'chat')+(json?'.json':'.md');
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }});
  };
  $('.cxTalk',page).onclick=()=>{
    const t=cur();if(!t)return;
    if(runs.has(t.id))return toast('Wait for this turn, or press Stop.');
    if(t.type==='group'&&t.msgs.length)start(t,{text:'',targets:[],rounds:t.rounds});else toast('Send a message first.');
  };
  $('.cxStop',page).onclick=()=>{const t=cur();if(t)runs.get(t.id)?.stop(true)};
  $('.cxSteer',page).onclick=()=>{const t=cur(),text=box.value.trim();if(!t||!text)return box.focus();box.value='';box.style.height='auto';steer(t,text,mentioned(t,text)||undefined)};
  let force=false;
  box.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.altKey&&!e.isComposing){e.preventDefault();force=e.ctrlKey;$('.cxComposer',page).requestSubmit()}
  });
  let sizeFrame=0;
  box.addEventListener('input',()=>{const w=cur();if(w&&box.value.trim())for(const m of members(w))warm(m);if(sizeFrame)return;sizeFrame=requestAnimationFrame(()=>{sizeFrame=0;box.style.height='auto';box.style.height=Math.min(box.scrollHeight,240)+'px'})});
  $('.cxComposer',page).onsubmit=e=>{
    e.preventDefault();const t=cur(),text=box.value.trim();if(!t||!text)return box.focus();
    const f=force;force=false;box.value='';box.style.height='auto';
    send(t,text,f);
  };

  // ---------- sending ----------
  function mentioned(t,text){
    // Code is skipped, a full name wins over a shorter one, and the start of a name still works.
    const norm=s=>s.toLowerCase().replace(/\s+/g,''),list=members(t),hit=new Set();
    const src=text.replace(/```[\s\S]*?(?:```|$)/g,' ').replace(/`[^`\n]*`/g,' ').toLowerCase();
    for(const x of src.matchAll(/(?:^|[^\w@\/.])@(?=\w)/g)){
      const rest=src.slice(x.index+x[0].length),ends=n=>rest.startsWith(n)&&!/^(?:[\w\/]|[.:-]\w)/.test(rest.slice(n.length));
      const full=list.flatMap(m=>[m.label.toLowerCase(),norm(m.label),String(m.model||'').toLowerCase()].filter(n=>n&&ends(n)).map(n=>({m,n:n.length}))),top=Math.max(0,...full.map(f=>f.n));
      if(top){for(const f of full)if(f.n===top)hit.add(f.m);continue}
      const word=rest.match(/^[\w.:-]+/)[0],k=word.replace(/[.:-]+$/,'');
      if(rest[word.length]!=='/')for(const m of list)if(norm(m.label).startsWith(k))hit.add(m);
    }
    return hit.size?list.filter(m=>hit.has(m)):null;
  }
  // A reply that @mentions another member gets an answer from them, unless they already spoke after it.
  const MAX_AUTO=8;
  async function answerMentions(t,r,old){
    const seen=new Set(old);
    for(let n=0;;){
      const m=t.msgs.find(x=>!seen.has(x.id)&&!x.streaming);if(!m||r.stopped)return;
      seen.add(m.id);if(m.who==='you'||m.who==='tandem'||!m.text||m.error||m.stats==='redirected')continue;
      for(const mem of mentioned(t,m.text)||[]){
        if(mem.id===m.who||t.msgs.some(x=>x!==m&&x.who===mem.id&&x.time>=m.end))continue;
        if(n++>=MAX_AUTO)return toast('Stopped after '+MAX_AUTO+' automatic replies. Send a message to continue.');
        await turn(t,mem,m.label+' mentioned you. Reply to this message:\n'+m.text.slice(0,6000),r,null,{ask:m.id});
        if(r.stopped)return;
      }
    }
  }
  // targets: a pane's own composer passes its member; otherwise @mentions, else the chosen chips.
  function send(t,text,force,targets){
    const r=runs.get(t.id);
    if(r?.gate&&!force&&!targets){t.msgs.push({id:uid('m'),time:Date.now(),who:'you',label:'You',text,to:[t.team.planner]});persist(t);return r.gate.done({feedback:text})}
    if(r&&!force){r.queue.push({text,targets});setStatus();return toast('Queued. It sends after this turn.')}
    if(r)r.stop(true);
    const team=t.mode==='team'&&!targets&&!mentioned(t,text);
    targets=team?[members(t).find(m=>m.id===t.team.planner)]:targets||mentioned(t,text)||targetsOf(t);
    if(t.name==='New chat'){t.name=strip(text).slice(0,48).trim()||'Chat'}
    const to=targets.length<members(t).length?targets.map(m=>m.id):undefined;
    t.msgs.push({id:uid('m'),time:Date.now(),who:'you',label:'You',text,to});persist(t);
    start(t,{text,targets,rounds:0,team});
  }
  // Stop one reply. When it is the only one running, the whole turn ends.
  function stopOne(t,m){
    const r=runs.get(t.id);if(!r)return;const ctl=r.by.get(m.id);
    if(!ctl||r.by.size<2)return r.stop(true);ctl.one=true;ctl.abort();
  }
  // Steer: the message reaches the models that are answering right now instead of waiting for them.
  async function steer(t,text,targets){
    const r=runs.get(t.id),live=t.msgs.filter(m=>m.streaming&&r?.by.has(m.id)&&(!targets||targets.some(x=>x.id===m.who)));
    if(!r||r.gate||!live.length)return send(t,text,false,targets);
    const all=[...new Set(live.map(m=>m.who))];
    t.msgs.push({id:uid('m'),time:Date.now(),who:'you',label:'You',text,to:all.length<members(t).length?all:undefined});persist(t);
    for(const m of live){
      const mem=memberOf(t,m),k=mem.provider;
      if(mem.kind!=='agent'){const c=r.by.get(m.id);if(c&&!c.signal.aborted){c.steer=text;c.abort()}continue}
      const since=Date.now()-50,d=await(await post('/send',{text,target:k})).json().catch(()=>({}));
      if(!d.ok){toast(d.error||'Could not reach '+NAMES[k]+'.');continue}
      for(let i=0;i<20;i++){const q=(S.hist[k]||[]).findLast(x=>x.queued&&x.time>=since);if(q){const s=await(await post('/sendnow',{agent:k,id:q.id})).json().catch(()=>({}));if(s.note||s.error)toast(s.note||s.error);break}await sleep(100)}
    }
    if(T.active===t.id)paintPage();
  }
  // Local models load while you type, so they are ready when you send.
  const warmed=new Map();
  function warm(mem){
    if(mem?.provider!=='local'||mem.kind==='agent')return;const id=isLocalAgent(mem)?mem.model.slice(6):mem.model;
    if(Date.now()-(warmed.get(id)||0)<60000)return;warmed.set(id,Date.now());post('/local-warm',{model:id}).catch(()=>{});
  }
  function newRun(t){
    const r={queue:[],ctls:new Set(),by:new Map(),stopped:false,gate:null,stop(user){r.stopped=true;r.gate?.done({stop:true});for(const c of r.ctls)c.abort();if(user)r.queue.length=0}};
    runs.set(t.id,r);return r;
  }
  // job: {text, targets, rounds}. A message goes to its targets together (in parallel) or in turn; Let them talk
  // then runs `rounds` passes where every member, one after another, replies to what the others said.
  function start(t,job){
    runs.get(t.id)?.stop(true);
    const r=newRun(t),old=t.msgs.map(m=>m.id);paintSide();paintPage();
    (async()=>{
      try{
        if(job.team)await teamRun(t,job.text,r);
        else if(job.text){
          if(t.mode==='turns'||job.targets.length<2){for(const m of job.targets){if(r.stopped)return;await turn(t,m,job.text,r)}}
          else await Promise.all(job.targets.map(m=>turn(t,m,job.text,r)));
          if(t.type==='group'&&!r.stopped)await answerMentions(t,r,old);
        }
        for(let i=0;i<job.rounds;i++)for(const m of members(t)){if(r.stopped)return;await turn(t,m,CONT,r)}
      }catch(e){t.msgs.push({id:uid('m'),time:Date.now(),who:'tandem',label:'Team',provider:'local',model:'',text:'',error:e.message});if(t.pipe)t.pipe.stage='failed'}
      finally{
        if(r.stopped&&t.pipe&&!['done','failed'].includes(t.pipe.stage))t.pipe.stage='stopped';
        if(runs.get(t.id)===r)runs.delete(t.id);
        persist(t);paintSide();if(T.active===t.id)paintPage();
        if(t.cwd&&job.text)window.tandemVersions?.auto(t.cwd,strip(job.text)).then(()=>{if(cur()?.cwd===t.cwd)paintVer(cur(),true)});
        const next=r.queue.shift();
        if(next&&tab(t.id)&&!runs.has(t.id)){send(t,next.text,false,next.targets?.filter(m=>members(t).includes(m)).length?next.targets.filter(m=>members(t).includes(m)):undefined);runs.get(t.id)?.queue.push(...r.queue)}
      }
    })();
  }
  // ---------- team: plan, build, audit ----------
  const teamApi=b=>post('/team',b).then(r=>r.json());
  const TASKS='End with exactly one fenced block labelled tasks that holds a JSON array, like this:\n```tasks\n[{"title":"Short name","details":"Exactly what to change and how to tell it worked","files":["path/file.js"]}]\n```\nUse 1 to 8 tasks. Tasks with different files are built at the same time by different workers, so split the work that way: list every file a task creates or changes in "files", and never list a file in two tasks. Only when a task really needs another one finished first, add "after":[1] with that task\'s number. A builder sees only its own task and the goal, so make each one complete.';
  function note(t,text){t.msgs.push({id:uid('m'),time:Date.now(),who:'tandem',label:'Team',provider:'local',model:'',text})}
  // Whose change is this? The task that listed the file, or the worker that edited it.
  const flat=f=>String(f||'').toLowerCase().replace(/\\/g,'/').replace(/^\.\//,'');
  function touched(w,file){
    const f=flat(file);if(w.x.files.some(y=>{y=flat(y).replace(/\/+$/,'');return y===f||f.startsWith(y+'/')||y.endsWith('/'+f)}))return true;
    return (w.m.steps||[]).some(q=>/^(edit|multiedit|write|notebookedit)$/i.test(q.tool||'')&&flat(q.text).split(', ').some(p=>p===f||p.endsWith('/'+f)));
  }
  async function teamRun(t,goal,r){
    const V=window.teamView,by=id=>members(t).find(m=>m.id===id),team={...t.team},lead=by(team.planner),audit=by(team.auditor),crew=team.builders.map(by);
    if(!lead||!audit||!crew.length||crew.some(b=>!b))throw Error('Choose an orchestrator, a worker and an auditor first.');
    const names=[...new Set(crew.map(b=>b.label))].join(', '),stage=(s,x)=>{t.pipe={round:0,fixes:team.fixes,tasks:[],...t.pipe,...x,stage:s};if(T.active===t.id)paintPage()};
    t.pipe=null;stage('plan');
    const res=await teamApi({action:'roles'});if(!res.roles)throw Error(res.error||'Could not load the team roles.');
    for(const b of [lead,...crew,audit])warm(b);const skill=k=>res.roles[k].text;let tasks=[],feedback='',plan='';
    for(;;){
      const m=await turn(t,lead,skill('planner')+'\n\n[Team planning. Builders: '+names+'. Auditor: '+audit.label+'. Do not edit files.]\n'+(feedback?'The user wants the plan changed: '+feedback+'\n\nCurrent plan:\n'+plan+'\n\n':'')+'Goal from the user:\n'+goal+'\n\nIf nothing needs to be built, just answer the user. Otherwise write a short plan. '+TASKS,r,null,{role:'planner',dir:names});
      if(r.stopped)return;if(m.error)return stage('failed');
      tasks=V.parseTasks(m.text);plan=m.text.slice(0,8000);
      if(!tasks.length){m.dir='You';t.pipe=null;return}
      stage(team.approve?'wait':'build',{tasks:tasks.map(x=>({title:x.title,state:'todo'}))});
      if(!team.approve)break;
      const g=await new Promise(done=>{r.gate={id:m.id,done};paintPage()});r.gate=null;
      if(g.stop||r.stopped)return;
      if(g.ok)break;
      feedback=g.feedback;stage('plan');
    }
    for(let round=0,from=lead.label;;round++){
      stage('build',{round,tasks:tasks.map(x=>({title:x.title,state:'todo'}))});
      const reports=[];let patch='',changed=0;
      let open=tasks.map((_,i)=>i),turnNo=0;
      while(open.length){
        const now=V.wave(tasks,open,crew,turnNo);turnNo+=now.length;open=open.filter(i=>!now.some(w=>w.i===i));
        for(const w of now){const chip=t.pipe.tasks[w.i];chip.state='now';chip.who=w.who.label}stage('build');
        const snap=await teamApi({action:'snapshot',cwd:t.cwd});if(!snap.hash)throw Error(snap.error||'Could not checkpoint the project folder.');
        if(r.stopped)return;
        const ran=await Promise.all(now.map(async({i,who:b})=>{
          const x=tasks[i],near=now.filter(w=>w.i!==i).map(w=>tasks[w.i]);
          const m=await turn(t,b,skill('builder')+'\n\n[Goal]\n'+goal.slice(0,3000)+'\n\n[Your task, '+(i+1)+' of '+tasks.length+', from '+from+']\n'+x.title+'\n'+x.details+(x.files.length?'\nFiles: '+x.files.join(', '):'')
            +(near.length?'\n\n[Being built by others right now. Do not touch these files]\n'+near.map(y=>y.title+': '+y.files.join(', ')).join('\n'):'')
            +(reports.length?'\n\n[Already done]\n'+reports.map(y=>y.title+': '+(y.files||'no file changes')).join('\n'):''),r,null,
            {role:'builder',dir:audit.label,task:{n:i+1,of:tasks.length,title:x.title,details:x.details,from},before:snap.hash,cwd:t.cwd});
          // Small models sometimes report work they did not do. Send them back once.
          if(!m.error&&!r.stopped&&b.provider==='local'&&x.files.length&&!m.steps.some(q=>q.ok&&/^(edit|multiedit|write|notebookedit)$/i.test(q.tool||'')))await turn(t,b,m.prompt+'\n\n[Your last try changed no files]\nUse the Write or Edit tool now to make '+x.files.join(', ')+'. Then report.',r,m,{role:'builder'});
          t.pipe.tasks[i].state=m.error?'failed':'ok';stage('build');return {i,b,x,m};
        }));
        // Record what changed even when a turn failed or was stopped, so it can be reviewed and undone.
        const c=await teamApi({action:'changes',cwd:t.cwd,before:snap.hash}).catch(()=>({})),mineOf=ran.map(()=>[]);
        for(const f of c.files||[]){const k=ran.findIndex(w=>touched(w,f.path));mineOf[k<0?Math.max(0,ran.findIndex(w=>!w.x.files.length)):k].push(f)}
        if(c.files){changed+=c.files.length;patch+=c.patch||''}
        ran.forEach(({b,x,m},k)=>{
          if(c.files){m.files=mineOf[k];m.after=c.after}
          reports.push({title:x.title,who:b.label,files:mineOf[k].map(f=>f.path).join(', '),text:m.error?'FAILED: '+m.error:m.text.slice(0,2500)});
        });
        persist(t);stage('build');if(r.stopped)return;
      }
      if(!changed&&reports.every(x=>x.text.startsWith('FAILED'))){note(t,'Every task failed and no files changed, so there is nothing to audit.');return stage('failed')}
      stage('audit');
      const m=await turn(t,audit,skill('auditor')+'\n\n[Team audit. Do not edit files.]\nGoal from the user:\n'+goal.slice(0,4000)+'\n\n[Builder reports]\n'+reports.map((x,i)=>(i+1)+'. '+x.title+' ('+x.who+')\nFiles changed: '+(x.files||'none')+'\n'+x.text).join('\n\n').slice(0,9000)+'\n\n[Changes]\n'+(patch?patch.slice(0,10000)+(patch.length>10000?'\n[trimmed: read the files for the rest]':''):'none')+'\n\nReview the work, then write a line with VERDICT: PASS or VERDICT: FIX. For FIX, also list the fixes. '+TASKS,r,null,{role:'auditor',dir:'You'});
      if(r.stopped)return;if(m.error)return stage('failed');
      const v=V.verdict(m.text);tasks=V.parseTasks(m.text);
      if(v==='pass')return stage('done');
      if(!v){note(t,'The auditor gave no clear verdict, so the team stopped. Read its review above.');return stage('failed')}
      if(!tasks.length||round>=team.fixes){note(t,!tasks.length?'The auditor asked for fixes without listing them, so the team stopped.':'The auditor still wants fixes after '+round+' fix round'+(round===1?'':'s')+'. Send another message to continue.');return stage('failed')}
      m.dir=names;from=audit.label;
    }
  }
  const together=(t,m)=>t.msgs.filter(x=>x!==m&&x.before===m.before&&x.cwd===m.cwd);
  async function undoBuild(t,m){
    const near=together(t,m).length;
    if(!await askUser('Put the project folder back to how it was before "'+(m.task?.title||'this task')+'"? This also undoes '+(near?'the '+(near===1?'task':near+' tasks')+' built at the same time and ':'')+'every later change in '+m.cwd+', including your own.','Undo these changes?','Undo'))return;
    const d=await teamApi({action:'undo',cwd:m.cwd,before:m.before}).catch(()=>({}));
    if(!d.ok)return toast(d.error||'Could not undo.');
    for(const x of t.msgs)if(x.before&&x.cwd===m.cwd&&(x.time>=m.time||x.before===m.before))x.undone=true;
    persist(t);paintPage();toast('Files are back to how they were.');
  }
  const ddlg=document.createElement('dialog');ddlg.id='cxDiffDlg';ddlg.innerHTML='<header><b></b><span class="sp"></span><button type="button" aria-label="Close"><svg class="xIcon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></header><pre></pre>';document.body.append(ddlg);
  $('button',ddlg).onclick=()=>ddlg.close();
  async function showDiff(m){
    const d=await teamApi({action:'changes',cwd:m.cwd,before:m.before,after:m.after}).catch(()=>({}));
    if(d.error||typeof d.patch!=='string')return toast(d.error||'Could not load the changes.');
    // Tasks built together share one checkpoint, so show only this task's files.
    if(cur()&&together(cur(),m).length&&m.files){const own=new Set(m.files.map(f=>f.path));d.patch=d.patch.split(/^(?=diff --git )/m).filter(x=>{const n=x.match(/^diff --git a\/.* b\/(.*)$/m);return !n||own.has(n[1].trim())}).join('')}
    $('b',ddlg).textContent=m.task?.title||'Changes';
    $('pre',ddlg).innerHTML=d.patch.split('\n').map(l=>'<span class="'+(/^\+(?!\+\+)/.test(l)?'add':/^-(?!--)/.test(l)?'del':/^(diff|@@)/.test(l)?'hunk':'')+'">'+esc(l)+'\n</span>').join('');ddlg.showModal();
  }

  // Earlier messages, without the one being answered, replies still streaming, or a repeat of its prompt.
  function transcript(t,m,count=24,each=4000){
    const rows=t.msgs.filter(x=>x!==m&&x.text&&!x.streaming).slice(-count).map(x=>({who:x.label,text:x.text.slice(0,each)}));
    if(rows.at(-1)?.who==='You'&&rows.at(-1).text===m.prompt.slice(0,each))rows.pop();
    return rows;
  }
  async function turn(t,mem,text,r,m,extra){
    if(!m){m={id:uid('m'),who:mem.id,label:mem.label,provider:mem.provider,model:mem.model};t.msgs.push(m)}
    Object.assign(m,{time:Date.now(),prompt:text,text:'',error:'',stats:'',note:'',steps:[],streaming:true},extra||{});
    const ctl=new AbortController();r.ctls.add(ctl);r.by.set(m.id,ctl);const t0=performance.now();
    if(T.active===t.id)paintPage();
    try{
      if(mem.kind==='agent')await askAgent(t,mem,m,ctl);
      else if(mem.provider==='cloud'||(mem.provider==='local'&&!isLocalAgent(mem)))await askLocal(t,mem,m,ctl);
      else await askExtra(t,mem,m,ctl);
      if(!m.text)throw Error('No answer.');
      m.stats=((performance.now()-t0)/1000).toFixed(1)+'s';
    }catch(e){m.error=e.name==='AbortError'||ctl.signal.aborted?'Stopped':e.message;if(ctl.steer){m.error='';m.stats='redirected'}else if(m.error==='Stopped'&&!ctl.one)r.stopped=true}
    finally{r.ctls.delete(ctl);r.by.delete(m.id);m.streaming=false;m.end=Date.now();m.note='';persist(t);if(T.active===t.id){paintPage()}}
    if(ctl.steer&&!r.stopped){
      const part=m.text;if(!part&&!m.steps.length)t.msgs.splice(t.msgs.indexOf(m),1);
      return turn(t,mem,text+(part?'\n\n[You had started to answer]\n'+part.slice(-3000):'')+'\n\n[The user added this while you were working. Follow it]\n'+ctl.steer,r,null,extra);
    }
    return m;
  }
  const group=t=>t.type==='group'?{group:t.name,members:t.members.map(m=>m.label)}:{};
  async function askExtra(t,mem,m,ctl){
    const local=isLocalAgent(mem);
    if(local){m.note='Starting '+mem.model.slice(6)+'…';draw(m)}
    const res=await post('/extra',{provider:local?'claude':mem.provider,model:mem.model,text:persona(mem,m.prompt),transcript:m.role==='builder'?[]:transcript(t,m),name:mem.label,cwd:t.cwd||undefined,role:m.role,before:m.before,...group(t)},{signal:ctl.signal});
    if(!res.ok||!res.headers.get('content-type')?.includes('event-stream')){const d=await res.json().catch(()=>({}));throw Error(d.error||'Restart Tandem to load Chats.')}
    const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();let buf='';
    for(;;){const {value,done}=await reader.read();if(done)break;buf+=value;const parts=buf.split('\n\n');buf=parts.pop();
      for(const part of parts){if(!part.trim())continue;const d=JSON.parse(part.replace(/^data:\s*/,''));if(d.step){const i=m.steps.findIndex(x=>x.id===d.step.id);if(i<0)m.steps.push(d.step);else Object.assign(m.steps[i],d.step);if(m.steps.length>60)m.steps.shift();draw(m)}else if(d.stepDone){const x=m.steps.find(x=>x.id===d.stepDone.id);if(x)x.ok=d.stepDone.ok;draw(m)}else if(d.delta){m.text+=d.delta;draw(m)}else if(d.done)m.text=d.text;else if(d.error)throw Error(d.error)}}
  }
  async function askLocal(t,mem,m,ctl){
    const cloud=mem.provider==='cloud',duo=window.localMain?.duo;if(!cloud&&!duo)throw Error('Local is unavailable.');
    const cfg=cloud?null:duo.config(mem.model);let messages;
    // A custom endpoint has its own context size. Keep a quarter (up to 8K) for the answer and count about 3 characters a token.
    const ctx=cloud?window.tandemConnect.context(mem.model):0,room=ctx?Math.max(1500,Math.floor((ctx-Math.min(ctx/4,8192)-500)*3)-m.prompt.length):0;
    if(t.type==='group'){
      const context=(ctx?transcript(t,m,2000,room):transcript(t,m)).map(r=>r.who+': '+r.text).join('\n\n').slice(-(room||12000));
      messages=[{role:'user',content:'[You are '+mem.label+' in the group chat "'+t.name+'" with the user and '+t.members.filter(x=>x!==mem).map(x=>x.label).join(', ')+'. Speak only as yourself. Be brief. '+AT+']\n\n'+(context?'[Chat so far]\n'+context+'\n[End]\n\n':'')+'[Your turn]\n'+persona(mem,m.prompt)}];
    }else{
      messages=[];
      for(const x of t.msgs.filter(x=>x!==m&&x.text&&!x.streaming)){const role=x.who==='you'?'user':'assistant';if(messages.at(-1)?.role===role)messages.at(-1).content+='\n\n'+x.text;else messages.push({role,content:x.text})}
      if(ctx){let left=room+m.prompt.length,i=messages.length;while(i>0&&messages.length-i<999&&(left-=messages[i-1].content.length)>=0)i--;messages=messages.slice(Math.min(i,messages.length-1))}
      else messages=messages.slice(-19);
      while(messages.length&&messages[0].role!=='user')messages.shift();
      if(messages.length)messages[0].content=persona(mem,messages[0].content);
    }
    const at=mem.model.indexOf(':'),res=cloud?await post('/connect',{action:'chat',id:mem.model.slice(0,at),model:mem.model.slice(at+1),messages},{signal:ctl.signal})
      :await post('/local-chat',{...cfg,agent:true,max_tokens:1536,messages},{signal:ctl.signal});
    if(!res.ok&&!res.body)throw Error('Local model did not answer.');
    for await(const p of window.chatPackets(res)){
      if(p.error)throw Error(typeof p.error==='string'?p.error:p.error.message||'Local error');
      const x=p.choices?.[0]?.delta?.content??p.choices?.[0]?.message?.content;if(typeof x==='string'&&x){m.text+=x;draw(m)}
    }
    m.text=m.text.replace(/<think>[\s\S]*?<\/think>\s*/g,'').replace(/^[\s\S]*?<\/think>\s*/,'').trim();
  }
  // Codex and Claude run one turn at a time, so chats take turns with each of them.
  const locks={},held=new Set(),aborted=()=>new DOMException('Stopped','AbortError');
  async function withAgent(k,m,ctl,fn){
    const prev=locks[k]||Promise.resolve();let free;const mine=new Promise(r=>free=r);locks[k]=prev.then(()=>mine);
    try{
      if(held.has(k)){m.note='Waiting for '+NAMES[k]+' to finish in another chat…';draw(m)}
      await Promise.race([prev,new Promise((_,no)=>{if(ctl.signal.aborted)no(aborted());ctl.signal.addEventListener('abort',()=>no(aborted()),{once:true})})]);
      held.add(k);try{return await fn()}finally{held.delete(k)}
    }finally{free()}
  }
  // Open this chat's own session. Returns false when it starts fresh and needs the whole conversation.
  const sid=mem=>P.get(mem.id)||mem.id.startsWith('p:')?mem.id:mem.provider;
  async function bind(t,k,ctl,key){
    t.sessions=t.sessions||{};const want=t.sessions[key];
    if(want&&S.agents[k].sessionId===want)return true;
    for(let i=0;;i++){
      if(ctl.signal.aborted)throw aborted();
      const res=want?await post('/resume',{agent:k,id:want}):await post('/newin',{agents:[k],cwd:t.cwd||undefined,name:t.name}),d=await res.json().catch(()=>({}));
      if(d.ok)return !!want;
      if(res.status===409&&i<40){await sleep(500);continue}
      if(want){delete t.sessions[key];return bind(t,k,ctl,key)}
      throw Error(d.error||'Could not start '+NAMES[k]+' for this chat.');
    }
  }
  // Full agents keep a session per chat, so they only get what happened since their last turn in it.
  const askAgent=(t,mem,m,ctl)=>withAgent(mem.provider,m,ctl,async()=>{
    const k=mem.provider,a=()=>S.agents[k];
    if(!a())throw Error(NAMES[k]+' is unavailable.');
    while((a()?.busy||a()?.queued)&&!ctl.signal.aborted){m.note='Waiting for '+NAMES[k]+' to finish its current turn…';draw(m);await sleep(500)}
    if(ctl.signal.aborted)throw aborted();
    m.note='';const old=a().sessionId,key=sid(mem),kept=await bind(t,k,ctl,key);
    const prior=t.msgs.filter(x=>x!==m&&x.text&&!x.streaming),last=kept?prior.map(x=>x.who).lastIndexOf(mem.id):-1;
    // The message that asked can sit above this member's last reply when both answered at once.
    const fresh=prior.filter((x,i)=>i>last||x.id===m.ask).map(x=>x.label+': '+x.text.slice(0,6000)).join('\n\n').slice(-60000);
    const text=m.role==='builder'?m.prompt:m.role?(fresh?'[Conversation so far]\n'+fresh.slice(-16000)+'\n[End]\n\n':'')+m.prompt
      :t.type==='group'?'[Tandem group chat "'+t.name+'" with the user, '+t.members.filter(x=>x.id!==mem.id).map(x=>x.label).join(', ')+'. '+(last<0?'You are joining now. ':'')+'New messages since your last turn:]\n\n'+fresh+'\n\n[Reply to the group as '+mem.label+'. Speak only as yourself. Keep it brief unless the user asked for work. '+AT+']'
      :!kept&&prior.length>1?'[Conversation so far]\n'+fresh+'\n[End. Answer the latest message.]':m.prompt;
    const since=Date.now();
    const d=await(await post('/send',{text:persona(mem,text),about:!kept||undefined,target:k,guide:m.role==='planner'||m.role==='auditor'||undefined})).json().catch(()=>({}));
    if(!d.ok)throw Error(d.error||'Could not reach '+NAMES[k]+'.');
    const until=Date.now()+60*60000;let seen=false,idle=0;
    for(;;){
      if(ctl.signal.aborted){post('/stop',{target:k});throw aborted()}
      const id=a()?.sessionId;if(id&&id!==old&&t.sessions[key]!==id){t.sessions[key]=id;persist(t)}
      const live=(S.hist[k]||[]).filter(x=>x.time>=since),said=live.filter(x=>x.role==='agent'&&x.text),reply=said.at(-1),bad=live.filter(x=>x.role==='error').at(-1);
      const working=!!(a()?.busy||a()?.queued);if(working)seen=true;
      const steps=(S.hist.commands||[]).filter(c=>c.agent===k&&c.start>=since).slice(-60).map(c=>({id:'c'+c.id,tool:c.kind==='shell'?'Run':String(c.kind||'Tool'),text:String(c.text||'').replace(/^(?:\$ |[A-Za-z]+ {2})/,'').slice(0,160),ok:c.status==='running'?undefined:c.status==='ok'}));
      const sig=steps.map(x=>x.id+x.ok).join(),wait=a()?.waiting?'Waiting for your approval below…':'',full=m.role?said.map(x=>x.text).join('\n\n'):reply?.text||'';
      if(full!==m.text||sig!==m.sig||wait!==m.note){m.text=full;m.steps=steps;m.sig=sig;m.note=wait;draw(m)}
      if(reply&&!reply.streaming&&!working)return;
      if(!working&&!reply){
        if(bad)throw Error(bad.text.slice(0,300));
        if(seen&&(idle||=Date.now())&&Date.now()-idle>2500)throw Error(a()?.state==='limited'?NAMES[k]+' is out of usage for now.':NAMES[k]+' ended without a reply.');
      }else idle=0;
      if(Date.now()>until){post('/stop',{target:k});throw Error(NAMES[k]+' did not finish within an hour.')}
      await sleep(300);
    }
  });

  // ---------- rendering: rows are built once and patched; streaming text renders at most every 90 ms ----------
  const memberOf=(t,m)=>members(t).find(x=>x.id===m.who)||m;
  // One element per message per view: the shared log ('log') and each member's pane ('p:<id>').
  const PRE=m=>m.role?window.teamView.pretty(m.text,!m.streaming):m.text;
  function row(t,m,view='log'){
    const key=view+'|'+m.id;let el=els.get(key);
    if(!el){el=document.createElement('article');el.className='cxMsg';el.key=key;els.set(key,el)}
    el.msg=m;
    if(!el.work){el.work=document.createElement('div');el.work.className='cxWork';el.work.hidden=true;
      el.work.addEventListener('click',e=>{const a=e.target.closest('[data-act]')?.dataset.act;if(a==='diff')showDiff(el.msg);if(a==='undo')undoBuild(t,el.msg)})}
    if(m.who!=='you')window.teamView?.work(el.work,m);
    const gate=runs.get(t.id)?.gate?.id===m.id;
    const busy=runs.has(t.id),sig=[gate,m.role,m.streaming,m.error,m.stats,m.streaming?'':m.text,m.time,m.label,busy,(m.to||[]).join()].join('\u0001');
    if(el.sig===sig)return el;el.sig=sig;
    const mine=m.who==='you',mem=memberOf(t,m);
    el.classList.toggle('you',mine);el.classList.toggle('live',!!m.streaming);el.dataset.provider=mine?'':m.provider;
    const ai=mine?null:window.tandemAI?.of(m);if(ai){el.dataset.ai=ai.id;el.style.setProperty('--ai',ai.rgb)}else delete el.dataset.ai;
    el.classList.toggle('agentMsg',mem.kind==='agent'||isLocalAgent(mem));
    el.innerHTML=(mine?'':'<div class="cxWho">'+badge(m)+'<b></b><span class="cxModelId"></span></div>')+'<div class="md"></div><div class="xMeta"></div>';
    if(!mine)$('.md',el).before(el.work);
    if(!mine){$('b',el).textContent=m.label;$('.cxModelId',el).textContent=m.role?({planner:'Orchestrator',builder:'Worker',auditor:'Auditor'})[m.role]+(m.task?' · task '+m.task.n+' of '+m.task.of:''):m.who==='tandem'?'':mem.kind==='agent'?'agent':m.provider==='cloud'?window.tandemConnect.name(m.model):m.model&&m.model!==m.label?m.model:''}
    const body=$('.md',el),meta=$('.xMeta',el);
    if(m.streaming)paintBody(m,body);
    else if(m.error&&!m.text){body.innerHTML='<span class="xErr"></span>';$('.xErr',body).textContent=m.error}
    else{body.innerHTML=md(PRE(m));window.swatches?.(body)}
    if(gate){
      const g=document.createElement('div');g.className='cxGate';g.innerHTML='<b>Build this plan?</b><span>Or type what to change below.</span><button type="button">Cancel</button><button type="button" class="go">Build it</button>';
      const [no,yes]=$$('button',g);no.onclick=()=>runs.get(t.id)?.stop(true);yes.onclick=()=>runs.get(t.id)?.gate?.done({ok:true});meta.before(g);
    }
    const add=(cls,text)=>{const s=document.createElement('span');s.className=cls;s.textContent=text;meta.append(s)};
    const btn=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;meta.append(b)};
    add('cxTime',hhmm(m.time));
    if(mine&&m.to&&t.type==='group'&&view==='log')add('cxToNote','to '+m.to.map(id=>members(t).find(x=>x.id===id)?.label||'').filter(Boolean).join(', '));
    if(m.streaming){btn('Stop',()=>stopOne(t,m));meta.lastChild.className='cxStopOne';if(m.text)btn('Copy',()=>navigator.clipboard.writeText(m.text).then(()=>toast('Copied')))}
    else{
      if(!mine&&(m.stats||m.error))add(m.error?'xErr':'cxStat',m.error&&m.text?m.error:m.stats);
      if(m.text)btn('Copy',()=>navigator.clipboard.writeText(m.text).then(()=>toast('Copied')));
      if(!mine&&m.prompt&&!m.role&&!busy&&members(t).some(x=>x.id===m.who))btn('Retry',()=>{
        const r=newRun(t);paintSide();
        turn(t,members(t).find(x=>x.id===m.who),m.prompt,r,m).finally(()=>{if(runs.get(t.id)===r)runs.delete(t.id);paintSide();if(T.active===t.id)paintPage()});
      });
      if(!busy)btn('Remove',()=>{t.msgs.splice(t.msgs.indexOf(m),1);for(const [k,e] of els)if(e.msg===m)els.delete(k);persist(t);paintSide();paintPage()});
    }
    return el;
  }
  function paintBody(m,body){
    if(!m.text){const think=window.tandemAI?.thinking(m);
      if(think&&!m.note&&$('.aiThink',body)){const v=$('.aiVerb',body),now=window.tandemAI.verb(m);if(v.textContent!==now)v.textContent=now;return}
      body.innerHTML=(think||'<span class="cxDots"><i></i><i></i><i></i></span>')+(m.note?'<span class="cxNote"></span>':'');if(m.note)$('.cxNote',body).textContent=m.note;return}
    window.teamView.patch(body,md(PRE(m)));
  }
  const workPane=$('#pane-work');let workTick=0;
  const paintWork=t=>{if(!workPane)return;
    const live=(t?.msgs||[]).filter(m=>m.streaming).length,b=$('#workbadge');b.hidden=!live;if(b.textContent!==String(live))b.textContent=live;
    if(t&&workPane.classList.contains('on'))window.teamView.board(workPane,t,{badge,busy:runs.has(t.id),act:(a,m)=>a==='diff'?showDiff(m):undoBuild(t,m)});
    clearTimeout(workTick);if(live)workTick=setTimeout(()=>{if(showing()&&!document.hidden)paintWork(cur())},1000)};
  const paintDock=t=>{if(dock&&t&&!page.classList.contains('logOff')){if(t.msgs.length)show(dockFeed,dockCol,t.msgs,msgs=>window.teamView?.dock(dockCol,t,{badge,msgs}));else{dockFeed.win=null;window.teamView?.dock(dockCol,t,{badge})}paintWork(t)}};
  const pending=new Set();let drawTimer=0;
  function draw(m){
    pending.add(m);if(drawTimer)return;
    drawTimer=setTimeout(()=>{drawTimer=0;
      for(const el of els.values())if(pending.has(el.msg)&&el.isConnected&&el.msg.streaming){window.teamView?.work(el.work,el.msg);paintBody(el.msg,$('.md',el))}
      pending.clear();paintDock(cur());scrollAll();setStatus();
    },90);
  }
  // Only the messages near the visible part are on the page. Scrolling adds more at that end and drops the far end.
  const ROWS=20,STEP=10,MOST=160,NEAR=1500;
  const selecting=f=>{const s=getSelection();return !!s&&!s.isCollapsed&&f.contains(s.anchorNode)};
  const drawRows=(f,w)=>w.draw(w.list.slice(w.from,w.to));
  function show(f,colEl,list,draw){
    const n=list.length,w=f.win||={from:n,to:n,tail:true};
    Object.assign(w,{list,draw,colEl});
    w.to=w.tail?n:Math.min(w.to,n);w.tail=w.to===n;
    if(w.tail&&f.stick&&w.to-w.from>ROWS*3&&!selecting(f))w.from=n-ROWS;
    w.from=Math.max(0,Math.min(w.from,w.to-ROWS));
    drawRows(f,w);
  }
  // Adds messages at an end that is almost in view, keeping what is being read where it is.
  function grow(f){
    const w=f.win;if(!w||!f.clientHeight)return false;
    const up=w.from>0&&f.scrollTop<NEAR;
    if(!up&&!(w.to<w.list.length&&f.scrollHeight-f.scrollTop-f.clientHeight<NEAR))return false;
    if(up){w.from=Math.max(0,w.from-STEP);if(!selecting(f))w.to=Math.min(w.to,w.from+MOST)}
    else{w.to=Math.min(w.list.length,w.to+STEP);if(!selecting(f))w.from=Math.max(w.from,w.to-MOST)}
    w.tail=w.to===w.list.length;
    const top=f.getBoundingClientRect().top,mark=[...w.colEl.children].find(el=>el.getBoundingClientRect().bottom>top),was=mark?.getBoundingClientRect().top;
    drawRows(f,w);
    const by=mark?.isConnected?mark.getBoundingClientRect().top-was:0;if(Math.abs(by)>=1)f.scrollTop+=by;
    return true;
  }
  const toEnd=f=>{if(f.stick)f.scrollTop=f.scrollHeight};
  const fill=f=>{for(let i=0;i<4&&grow(f);i++)toEnd(f)};
  function jump(f,end){
    const w=f.win;if(!w)return;
    if(end){w.to=w.list.length;w.from=Math.max(0,w.to-ROWS)}else{w.from=0;w.to=Math.min(w.list.length,ROWS*2)}
    w.tail=w.to===w.list.length;f.stick=end;drawRows(f,w);f.scrollTop=end?f.scrollHeight:0;fill(f);
  }
  function watch(f,near=60){
    f.stick=true;
    f.addEventListener('scroll',()=>{if(!f.clientHeight)return;const at=()=>{f.stick=(!f.win||f.win.tail)&&f.scrollHeight-f.scrollTop-f.clientHeight<near};at();fill(f);at()},{passive:true});
    f.addEventListener('keydown',e=>{
      if((e.key!=='Home'&&e.key!=='End')||e.altKey||e.shiftKey||e.metaKey||e.target.closest('input,textarea,select,[contenteditable]'))return;
      e.preventDefault();jump(f,e.key==='End');
    });
    new ResizeObserver(()=>{if(!f.clientHeight)return;toEnd(f);fill(f)}).observe(f);
  }
  const dockFeed=dockCol.parentElement;watch(feed);watch(dockFeed,200);
  function scrollAll(){
    for(const f of [feed,dockFeed,...[...paneEls.values()].map(p=>$('.cxPaneFeed',p))])if(f.clientHeight){toEnd(f);fill(f)}
  }
  function setStatus(){
    const t=cur();if(!t)return status.textContent='';
    const r=runs.get(t.id),live=[...t.msgs.filter(m=>m.streaming).reduce((n,m)=>n.set(m.label,(n.get(m.label)||0)+1),new Map())].map(([l,n])=>l+(n>1?' ×'+n:''));
    status.textContent=r?.gate?'Waiting for your OK on the plan':r?(live.length?live.join(', ')+(live.length>1?' are':' is')+' answering…':'Working…')+(r.queue.length?' · '+r.queue.length+' queued':'')+' · Esc to stop':'';
  }
  function syncKids(parent,want){
    for(const el of [...parent.children])if(!want.includes(el)){el.remove();if(els.get(el.key)===el)els.delete(el.key)}
    want.forEach((el,i)=>{if(parent.children[i]!==el)parent.insertBefore(el,parent.children[i]||null)});
  }
  const chev='<svg viewBox="0 0 12 12" class="chev"><path d="M3 4.5 6 7.5 9 4.5"/></svg>';
  // One card per agent. The old agent panel still works everything out; this shows its result.
  const uses=new Set(),shield='<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10 2 3 5v5q0 5 7 8 7-3 7-8V5Z"/><path d="m7 10 2 2 4-4"/></svg>';
  function useCard(k,full){
    const c=document.createElement('section');c.className='cxUse '+k;c.k=k;c.full=full;c.setAttribute('aria-label',NAMES[k]+' status and limits');
    c.innerHTML=(full?'<div class="cxUseTop"><b class="cxUseName">'+icon(k)+'<span>'+NAMES[k]+'</span></b><span class="cxUseState" role="status"></span><span class="sp"></span>'+
      '<select class="pick model" title="'+NAMES[k]+' model" aria-label="'+NAMES[k]+' model"></select><select class="pick effort" title="Thinking effort" aria-label="'+NAMES[k]+' thinking effort"></select>'+
      '<button type="button" class="cxUsePermit">'+shield+'</button><button type="button" class="cxUseCtx"></button></div>':'')+'<div class="meters"></div>';
    c.onclick=e=>{
      if(e.target.closest('.mcheck')){$('.mcheck',$('#p-'+k)).click();return paintUse(c)}
      const b=e.target.closest('.cxUsePermit,.cxUseCtx');if(!b)return;e.stopPropagation();b.className==='cxUseCtx'?openCtx(k,b):permissionMenu(k,b);
    };
    for(const f of full?['model','effort']:[])$('.'+f,c).onchange=e=>saveChoice(k,f,e.target.value);
    uses.add(c);return c;
  }
  function paintUse(c){
    const p=$('#p-'+c.k),a=S.agents?.[c.k];if(!p||!a)return;
    const same=(el,html)=>{if(el.was!==html){el.was=html;el.innerHTML=html}};
    same($('.meters',c),$('.meters',p).innerHTML);if(!c.full)return;
    const st=$('.cxUseState',c),from=$('.state',p);if(st.textContent!==from.textContent.trim())st.textContent=from.textContent.trim();st.style.color=from.style.color;
    for(const f of ['model','effort']){const to=$('.'+f,c),s=$('.'+f,p);same(to,s.innerHTML);to.disabled=s.disabled;to.hidden=!s.options.length;if(to.value!==s.value)to.value=s.value}
    Picks.sync(c);
    const permit=$('.cxUsePermit',c),was=$('.permit',p);permit.dataset.mode=was.dataset.mode||'';permit.title=was.title;permit.setAttribute('aria-label',was.title);
    // The agent's context belongs to the chat it last worked in, so other chats do not show it.
    const ctx=$('.cxUseCtx',c),mine=a.sessionId&&Object.values(cur()?.sessions||{}).includes(a.sessionId);ctx.hidden=!mine;if(mine){same(ctx,$('.ctxchip',p).innerHTML);ctx.title=$('.ctxchip',p).title}
  }
  // The same bar for a custom endpoint: model, thinking and context, with no limits to show.
  const isEndpoint=m=>m.provider==='cloud'&&/^custom\d+:/.test(m.model);
  function endCard(mem){
    const c=document.createElement('section');c.className='cxUse endpoint';c.k='end|'+mem.id+'|'+mem.model;c.full=true;c.mem=mem;c.setAttribute('aria-label',mem.label+' settings');
    c.innerHTML='<div class="cxUseTop"><b class="cxUseName">'+badge(mem)+'<span></span></b><span class="cxUseState" role="status"></span><span class="sp"></span>'+
      '<select class="pick model" title="Model" aria-label="Model"></select><select class="pick effort" title="Thinking effort" aria-label="Thinking effort"></select><select class="pick context" title="Context: how much of the chat is sent" aria-label="Context size"></select>'+
      '<button type="button" class="cxUseCtx"></button></div>';
    $('.cxUseName',c).lastElementChild.textContent=mem.label;
    const eff=$('.effort',c),ctx=$('.context',c);
    eff.onchange=ctx.onchange=()=>window.tandemConnect.tune(mem.model,+ctx.value,eff.value);
    $('.model',c).onchange=e=>{const t=cur(),x=window.tandemConnect.models.find(x=>x.model===e.target.value);c.sig='';if(t&&x)swapMember(t,mem.id,x);paintUses()};
    $('.cxUseCtx',c).onclick=()=>window.tandemConnect.show(mem.model.split(':')[0]);
    uses.add(c);return c;
  }
  function paintEnd(c){
    const t=cur(),mem=c.mem,e=window.tandemConnect.endpoint(mem.model);c.hidden=!t||!e;if(c.hidden)return;
    const st=$('.cxUseState',c),say=t.msgs.some(m=>m.who===mem.id&&m.streaming)?'Answering…':'Idle';if(st.textContent!==say)st.textContent=say;
    const inUse=members(t).filter(m=>m.id!==mem.id).map(m=>m.model),sel=$('.model',c),sig=JSON.stringify([e,inUse]);
    // Rebuilt only when something changed, so an open menu stays open.
    if(c.sig!==sig){c.sig=sig;const pre=e.id+':',own=e.models.includes(e.model)?e.models:[e.model,...e.models];
      sel.replaceChildren(...own.filter(m=>!inUse.includes(pre+m)).map(m=>new Option(m.split('/').pop(),pre+m)));sel.value=mem.model;
      window.tandemConnect.options($('.context',c),$('.effort',c),e.info,e.set,true)}
    sel.disabled=runs.has(t.id)||!!P.get(mem.id);
    const max=window.tandemConnect.context(mem.model),used=Math.round(t.msgs.reduce((n,m)=>n+(m.streaming?0:(m.text||'').length),0)/3),pct=Math.min(100,Math.ceil(100*used/max)),b=$('.cxUseCtx',c);
    if(b.pct!==pct){b.pct=pct;b.innerHTML=ringSvg(pct,pct>=80?'#ff7d6e':null)+'<span>'+pct+'%</span>'}
    b.title='This chat is about '+used.toLocaleString()+' tokens; '+max.toLocaleString()+' are allowed. The oldest messages are left out when it is full. Click for endpoint settings.';b.setAttribute('aria-label',b.title);
    Picks.sync(c);
  }
  function paintUses(){
    const bar=$('.cxUseBar',page);if(!bar.firstChild)for(const k of ['codex','claude'])bar.append(useCard(k,true));
    const ends=cur()?members(cur()).filter(isEndpoint):[],keyOf=m=>'end|'+m.id+'|'+m.model;
    for(const c of [...bar.children])if(c.mem&&!ends.some(m=>keyOf(m)===c.k))c.remove();
    for(const m of ends)if(![...bar.children].some(c=>c.k===keyOf(m)))bar.append(endCard(m));
    for(const c of uses){if(!c.isConnected){uses.delete(c);continue}if(c.mem){paintEnd(c);continue}c.hidden=c.k==='claude'&&claudeOff();paintUse(c)}
  }
  function paintPane(t,mem){
    const p=paneFor(t,mem),pick=$('.cxPanePick',p);
    p.dataset.provider=mem.provider;
    // Limits are per account, so a chat-only model shows them too; the controls belong to the full agent.
    const end=isEndpoint(mem),k=end?'end|'+mem.id+'|'+mem.model:mem.provider==='claude'||mem.provider==='codex'?mem.provider:'',full=end||mem.kind==='agent',had=$('.cxUse',p);
    if(had&&(had.k!==k||had.full!==full))had.remove();if(k&&!$('.cxUse',p))$('header',p).after(end?endCard(mem):useCard(k,full));
    const label=mem.label+'\u0001'+mem.id;
    if(pick.dataset.label!==label){pick.dataset.label=label;pick.innerHTML=badge(mem)+'<span></span>'+chev;$('span',pick).textContent=mem.label;$('small',p).textContent=kindName(mem);$('textarea',p).placeholder='Message '+mem.label+' only'}
    $('.cxPaneX',p).hidden=t.type!=='group';
    $('.cxBusy',p).hidden=!t.msgs.some(m=>m.who===mem.id&&m.streaming);
    const list=t.msgs.filter(m=>m.who===mem.id||(m.who==='you'&&(!m.to||m.to.includes(mem.id)))),colEl=$('.cxPaneCol',p);
    const feedEl=colEl.parentElement;if(!list.length)feedEl.win=null,colEl.innerHTML='<p class="cxPaneEmpty"></p>',$('.cxPaneEmpty',colEl).textContent=mem.label+'\'s replies appear here.';
    else{if(colEl.firstElementChild?.classList.contains('cxPaneEmpty'))colEl.replaceChildren();show(feedEl,colEl,list,msgs=>syncKids(colEl,msgs.map(m=>row(t,m,'p:'+mem.id))))}
    return p;
  }
  const ROLE=(t,id)=>t.mode==='team'&&t.team?[t.team.planner===id&&'Orchestrator',t.team.builders.includes(id)&&'Worker',t.team.auditor===id&&'Auditor'].filter(Boolean).join(' + '):'';
  function paintPage(){
    const t=cur();page.classList.toggle('noChat',!t);if(!t)return;
    if(document.activeElement!==nameIn)nameIn.value=t.name;
    const isGroup=t.type==='group',split=cxView()==='split',list=members(t),team=t.mode==='team';
    page.classList.toggle('isGroup',isGroup);page.classList.toggle('split',split);page.classList.toggle('isTeam',team);
    const folder=$('.cxFolder',page);folder.textContent=folderName(t.cwd);folder.title='Project folder: '+(t.cwd||'not chosen');paintVer(t);
    $('.cxMode',page).textContent=team?'Team':!isGroup?'Chat':t.mode==='turns'?'In turn':'Together';
    const tp=$('.cxTeam',page);tp.hidden=!team;if(team)tp.textContent='Team options';
    roundsSel.value=String(t.rounds||2);
    const busy=runs.has(t.id);$('.cxStop',page).hidden=!busy;$('.cxSteer',page).hidden=!busy||!!runs.get(t.id)?.gate;$('.cxSend',page).title=busy?'Queue for after this turn (Enter) · Ctrl+Enter stops the current turn and sends now':'Send (Enter)';
    window.teamView?.pipe($('.cxPipe',page),t);
    const off=new Set(t.off||[]),lit=m=>team||!isGroup||!off.has(m.id);
    $('.cxTo',page).innerHTML=team?roleSlots(t):list.map(m=>'<span class="cxToChip" data-id="'+esc(m.id)+'" data-on="'+lit(m)+'"><button type="button"'+(isGroup&&!team?' aria-pressed="'+lit(m)+'"':'')+' title="'+esc(!isGroup?kindName(m)+' · click to switch model':team?ROLE(t,m.id)||'Not in the team':'Send to '+m.label)+'">'+badge(m)+'<span>'+esc(m.label)+'</span>'+(ROLE(t,m.id)?'<small>'+esc(ROLE(t,m.id))+'</small>':'')+(isGroup?'':chev)+'</button>'+(isGroup?'<button type="button" class="cxChipX" aria-label="Remove '+esc(m.label)+'" title="Remove from this chat"><svg class="xIcon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>':'')+'</span>').join('')+
      (isGroup&&!team&&off.size?'<button type="button" class="cxToAll" data-id="*">All</button>':'');
    const tg=isGroup?targetsOf(t):list;
    box.placeholder=team?(runs.get(t.id)?.gate?'What should change in the plan?':'Give the team a goal'):!isGroup?'Message '+list[0].label:'Message '+(tg.length===list.length?'everyone'+(t.mode==='turns'?' in turn':' together'):tg.map(m=>m.label).join(' and '))+' · @Name asks one';
    const panes=$('.cxPanes',page),tabs=$('.cxTabs',page);tabs.hidden=!split||list.length<2;
    if(split){
      syncKids(panes,list.map(m=>paintPane(t,m)));panes.style.setProperty('--n',list.length);
      const tl=$('.cxTabList',page),sig=list.map(m=>m.id+m.label+ROLE(t,m.id)).join('|');
      if(tl.dataset.sig!==sig){tl.dataset.sig=sig;tl.innerHTML=list.map(m=>'<button type="button" class="cxTab" role="tab" data-id="'+esc(m.id)+'">'+badge(m)+'<span>'+esc(m.label)+'</span></button>').join('')}
      car?.sync();
    }else{
      panes.replaceChildren();
      if(!t.msgs.length)feed.win=null,col.innerHTML='<div class="cxEmpty"><h2>'+(team?'What should the team build?':'What are we working on?')+'</h2><p>'+(team?esc(list.find(m=>m.id===t.team.planner)?.label||'The planner')+' plans it, '+esc(t.team.builders.map(id=>list.find(m=>m.id===id)?.label).join(', '))+' builds it, and '+esc(list.find(m=>m.id===t.team.auditor)?.label||'the auditor')+' checks it.':'Pick models in the message box. Add more to compare answers, or choose <b>Team</b> to have some plan and others build.')+'</p></div>';
      else{if(col.firstElementChild?.classList.contains('cxEmpty'))col.replaceChildren();show(feed,col,t.msgs,msgs=>syncKids(col,msgs.map(m=>row(t,m))))}
    }
    paintUses();paintDock(t);scrollAll();setStatus();
  }

  // ---------- switching spaces ----------
  function open(id){
    const t=id?tab(id):null;if(id&&!t)return;
    if(t?.closed){t.closed=false;persist(t)}
    if(window.localMain?.active)window.localMain.leave();
    if(T.active!==(id||'')){els.clear();paneEls.clear();col.replaceChildren();dockCol.replaceChildren();$('.cxPanes',page).replaceChildren();for(const f of [feed,dockFeed]){f.win=null;f.stick=true}}
    T.active=id||'';root.classList.add('inTab');sessionStorage.cxSeen='1';closeMenu();syncTop();mountDock(true);setTimeout(()=>window.redockAsks?.());
    for(const b of $$('button',spaces))b.setAttribute('aria-pressed',String(b===chatsBtn));
    persist();paintSide();paintPage();
    if(t)box.focus();
  }
  const showing=()=>root.classList.contains('inTab');
  $('.cxMore',page).onclick=e=>{const k=e.target.closest('[data-more]')?.dataset.more;if(k==='connect')return window.tandemConnect.show();if(k)$('[data-space='+k+']',spaces).click()};
  function leave(){
    if(!showing())return;
    root.classList.remove('inTab');closeMenu();mountDock(false);setTimeout(()=>window.redockAsks?.());
    for(const b of viewNav?.children||[])if(b.dataset.view==='unified'||b.dataset.view==='split')b.setAttribute('aria-pressed',String(b.dataset.view===(localStorage.tandemView==='split'?'split':'unified')));
    $('#dockBtn')?.setAttribute('aria-expanded',String(!localStorage.noDock));
    for(const b of $$('button',spaces))b.setAttribute('aria-pressed',String(b.dataset.space===(window.localMain?.active?'local':'agents')));
    persist();
  }
  function enter(){if(root.classList.contains('atHome'))$('#goHome').click();const id=tab(T.active)?T.active:sorted().find(t=>!t.closed)?.id;if(id)open(id);else newChat()}
  spaces.addEventListener('click',e=>{
    const b=e.target.closest('[data-space]');if(!b)return;
    if(b===chatsBtn){e.stopPropagation();enter()}else leave();
  },true);
  if(window.localMain){const o=window.localMain.open;window.localMain.open=function(...a){leave();return o.apply(this,a)}}
  addEventListener('keydown',e=>{
    if(e.ctrlKey&&!e.altKey&&!e.shiftKey&&e.key==='5'){e.preventDefault();return enter()}
    if(!showing()||document.querySelector('dialog[open]'))return;
    if(e.key==='Escape'&&!e.repeat&&M)return;
    if(e.key==='Escape'&&!e.repeat){const r=runs.get(T.active);if(r){e.preventDefault();e.stopImmediatePropagation();r.stop(true)}}
    else if(e.ctrlKey&&!e.altKey&&!e.shiftKey&&['1','2','3'].includes(e.key))leave();
  },true);
  new ResizeObserver(()=>window.redockAsks?.()).observe($('.cxComposer',page));
  window.tandemTabs={newChat,setMembers,persist,paint:paintPage,uses:paintUses,find:tab,open,leave,enter,get active(){return showing()?T.active:''},tabs:()=>T.tabs,create,combine,flush,markdown};

  const first=!sessionStorage.cxSeen;
  // Load everything saved on this PC (older browser-only chats are uploaded once).
  // The board's token arrives with the first snapshot; asking earlier is refused and used to switch saving off for good.
  const ready=async()=>{while(!TOKEN)await sleep(60)};
  window.tandemConnect.onchange=()=>{P.refresh();if(M)paintMenu();paintSide();if(showing())paintPage()};
  ready().then(()=>{P.load();window.tandemConnect.load()});
  ready().then(()=>post('/chat-log',{action:'list'})).then(r=>r.ok?r.json():null).then(d=>{
    if(!d?.chats){serverOk=false;if(first&&!showing()&&!left)enter();return}
    const known=new Set(d.chats.map(c=>c.id));adopt(d.chats);
    for(const t of T.tabs)if(!known.has(t.id))dirty.add(t.id);
    if(dirty.size)persist();
    paintSide();
    if(!showing()&&(first||saved.shown!==false)&&!left)tab(saved.active)?open(saved.active):enter();
    else{if(!T.active&&tab(saved.active))T.active=saved.active;if(showing()&&!runs.has(T.active))paintPage()}
  }).catch(()=>{serverOk=false});
  // Leaving Chats before the saved list arrives must not pull the user back into it.
  let left=false;spaces.addEventListener('click',()=>{left=true},{once:true,capture:true});
  paintSide();
  if((first||saved.shown!==false)&&tab(saved.active))open(saved.active);else T.active=tab(saved.active)?saved.active:'';
})();
