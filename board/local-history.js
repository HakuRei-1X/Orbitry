// Saved Local chats: list, new, resume, rename, delete. Separate from Agents history.
// Contract with surface.js (Local workspace):
//   window.LocalHistory.mount(el)            render the chat list into el (or put <div id="localHistory"> in the markup)
//   window.LocalHistory.record({model,messages})  after each finished turn, full transcript of {role,content}
//   window.LocalHistory.startNew()           user pressed New chat; next record() creates a new saved chat
//   window.LocalHistory.current()            id of the open chat or null
// surface.js provides window.localChatView = {load({model,messages}), reset()}.
(()=>{
  let revision=0;
  let host=null,chats=[],cur=null,chain=Promise.resolve(),busy=false,query='',restoreFn=null;
  const api=b=>post('/local-history',b).then(r=>r.json());
  // restore(messages,model) from initLocalHistory wins; window.localChatView is the fallback.
  const view=()=>restoreFn?{load:c=>restoreFn(c.messages,c.model),reset:()=>restoreFn([],'')}:window.localChatView||{};
  const ago=t=>{const s=(Date.now()-t)/1000;return s<60?'now':s<3600?Math.floor(s/60)+'m':s<86400?Math.floor(s/3600)+'h':s<604800?Math.floor(s/86400)+'d':new Date(t).toLocaleDateString()};


  let project='',filter='';
  const folded=new Set(),expanded=new Set();
  const group=c=>window.chatProject?.('local',c.id)||'No project';
  function draw(){
    if(!host)return;
    host.classList.add('lhList');
    const search=host.querySelector('.lhSearch'),focused=document.activeElement===search,caret=search?.selectionStart;
    const groups=[...new Set([...JSON.parse(localStorage.lcFolders||'[]'),...chats.map(group)])],models=[...new Set(chats.map(c=>c.model).filter(Boolean))];
    if(!groups.includes(project))project='';
    if(!models.includes(filter))filter='';
    const shown=chats.filter(c=>(!project||group(c)===project)&&(!filter||filter===c.model)&&[c.title,c.model,group(c)].join(' ').toLowerCase().includes(query.toLowerCase()));
    host.innerHTML='<header><button class="lhNew"><svg viewBox="0 0 20 20"><path d="M10 3v14M3 10h14"/></svg>New chat</button><button class="lhImport" title="Import a JSON transcript or text file">Import</button><button class="lhBranch" title="Continue a copy of this saved conversation"><svg viewBox="0 0 20 20"><path d="M5 5v10m0-5Q15 10 15 5"/><circle cx="5" cy="3" r="2"/><circle cx="5" cy="17" r="2"/><circle cx="15" cy="3" r="2"/></svg>New subchat</button><small></small></header><button class="lhFolder" type="button"><svg viewBox="0 0 20 20"><path d="M2 5h6l2 2h8v10H2Z"/></svg>Open folder</button>'+
      '<select aria-label="Filter by project"><option value="">All projects</option></select>'+
      '<input class="lhSearch" type="search" placeholder="Search history" aria-label="Search local chats">'+
      '<div class="lhModels"></div><ul></ul>';
    const select=host.querySelector('select'),list=host.querySelector('ul'),current=chats.find(c=>c.id===cur);
    host.querySelector('.lhBranch').disabled=busy||!current;
    if(current?.count>=100)host.querySelector('small').textContent='Long chat';
    for(const g of groups)select.add(new Option(g,g));select.value=project;select.onchange=()=>{project=select.value;draw()};
    function control(parent,label,cls,fn){
      const btn=document.createElement('button');btn.className=cls;btn.textContent=label;btn.onclick=fn;parent.append(btn);return btn;
    }
    for(const m of ['',...models]){
      const btn=control(host.querySelector('.lhModels'),m||'All','',()=>{filter=m;draw()});
      btn.title=m||'All models';btn.setAttribute('aria-pressed',String(filter===m));
    }
    for(const g of groups){
      const rows=shown.filter(c=>group(c)===g);if(!rows.length)continue;
      const section=document.createElement('li');list.append(section);
      const closed=folded.has(g)&&!query;
      control(section,(closed?'▸  ':'▾  ')+g,'lhGroup',()=>{if(closed)folded.delete(g);else folded.add(g);draw()}).setAttribute('aria-expanded',String(!closed));
      if(closed)continue;
      const visible=expanded.has(g)||query?rows:rows.slice(0,5);
      for(const c of visible){
        const item=document.createElement('li');item.className='lhItem'+(c.id===cur?' on':'');item.dataset.id=c.id;item.tabIndex=0;item.title=c.title;
        item.innerHTML='<span class="lhTitle"></span><small></small><button class="lhRen" aria-label="Rename chat">✎</button><button class="lhDel" aria-label="Delete chat"><svg class="xIcon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>';
        item.firstChild.textContent=c.title;item.children[1].textContent=[c.model,ago(c.updated)].filter(Boolean).join(' · ');list.append(item);
      }
      if(rows.length>5&&!query){const li=document.createElement('li');list.append(li);control(li,expanded.has(g)?'Show less':'Show '+(rows.length-5)+' more','lhMore',()=>{if(expanded.has(g))expanded.delete(g);else expanded.add(g);draw()})}
    }
    if(!shown.length)list.textContent=chats.length?'No matching chats.':'No saved chats yet.';
    const box=host.querySelector('.lhSearch');box.value=query;if(focused){box.focus();box.setSelectionRange(caret,caret)}
    for(const b of host.querySelectorAll('.lhNew,.lhImport,.lhRen,.lhDel'))b.disabled=busy;
  }
  async function copyChat(file){
    const ticket=++revision,original=cur;
    try{
      let data;
      if(file){
        if(file.size>2000000)throw Error('Choose a file under 2 MB.');
        const raw=await file.text();
        data=/[.]txt$/i.test(file.name)?[{role:'user',content:raw}]:JSON.parse(raw);
      }else data=(await api({action:'get',id:original})).chat;
      if(ticket!==revision||busy)return;
      const messages=Array.isArray(data)?data:data?.messages;
      if(!Array.isArray(messages)||!messages.length||!messages.every(m=>['user','assistant'].includes(m?.role)&&typeof m.content==='string'&&m.content.trim()))throw Error('Use a text file or JSON with user and assistant messages.');
      const model=file?document.querySelector('#cm-local').value:data.model;
      const result=await api({action:'save',messages,model});
      if(!result.chat)throw Error(result.error||'Could not save this chat.');
      const id=result.chat.id;
      if(!file)await api({action:'rename',id,title:'Subchat · '+data.title});
      const name=file?project:window.chatProject?.('local',original);
      if(name&&name!=='No project')window.assignLocalProject(id,name);
      if(ticket===revision&&!busy){query=filter=project='';folded.delete(name||'No project');await open(id)}
      await refresh();
    }catch(err){toast(err instanceof SyntaxError?'Invalid JSON transcript.':err.message)}
  }
  async function refresh(){try{const r=await api({action:'list'});if(Array.isArray(r.chats)){chats=r.chats;draw()}}catch{}}

  async function open(id){
    if(busy||id===cur)return;
    const ticket=++revision;
    try{
      const r=await api({action:'get',id});
      if(busy||ticket!==revision)return;
      if(!r.chat)return toast(r.error||'Could not open the chat.');
      try{const times=JSON.parse(localStorage['lcTimes:'+id]||'[]');r.chat.messages.forEach((m,i)=>{if(times[i])m.time=times[i]})}catch{}
      const photos=await window.localChatImages?.(id).catch(()=>null);
      if(ticket!==revision||busy)return;
      if(photos)r.chat.messages.forEach((m,i)=>{if(photos[i])m.photos=photos[i]});
      if(view().load?.({model:r.chat.model,messages:r.chat.messages})===false)return;
      cur=id;draw();
    }catch{toast('Could not open the chat.')}
  }
  function startNew(){revision++;cur=null;draw()}
  async function remove(id){
    const c=chats.find(x=>x.id===id);if(!c||!await askUser('Delete "'+c.title+'"?','Delete chat','Delete'))return;
    const r=await api({action:'delete',id}).catch(()=>({error:'Could not delete the chat.'}));
    if(r.error)return toast(r.error);
    window.localChatImages?.(id,null).catch(()=>{});localStorage.removeItem('lcTimes:'+id);chats=chats.filter(x=>x.id!==id);
    if(cur===id){cur=null;view().reset?.()}
    draw();
  }
  async function rename(id){
    const c=chats.find(x=>x.id===id);if(!c)return;
    const title=await new Promise(resolve=>{
      const d=document.createElement('dialog');d.className='lcFolderDialog';
      d.innerHTML='<form method="dialog"><h3>Rename chat</h3><input aria-label="Chat name" required maxlength="160"><footer><button type="button">Cancel</button><button value="save">Save</button></footer></form>';
      const field=d.querySelector('input');field.value=c.title;
      d.querySelector('button').onclick=()=>d.close();
      d.onclose=()=>{resolve(d.returnValue==='save'?field.value:null);d.remove()};
      document.body.append(d);d.showModal();field.select();
    });if(title==null||!title.trim())return;
    const r=await api({action:'rename',id,title}).catch(()=>({error:'Could not rename the chat.'}));
    if(r.error)return toast(r.error);
    Object.assign(c,r.chat);draw();
  }
  // Saves run one at a time so the first turn of a new chat creates exactly one file.
  function record({model,messages}={}){
    if(!Array.isArray(messages)||!messages.length)return chain;
    const snap=messages.map(m=>({role:m.role,content:String(m.content??'')}));
    return chain=chain.then(async()=>{
      const r=await api({action:'save',id:cur||undefined,model,messages:snap});
      if(!r.chat)throw Error('Save failed');
      if(!cur){
        const name=window.localMain?.pendingProject||project;
        if(name&&name!=='No project'){window.assignLocalProject(r.chat.id,name);project=name}
      }
      try{localStorage['lcTimes:'+r.chat.id]=JSON.stringify(messages.map(m=>m.time||null))}catch{}
      cur=r.chat.id;
      const photos=messages.map(m=>m.photos?.length?m.photos:null);
      if(photos.some(Boolean))await window.localChatImages?.(cur,photos).catch(()=>toast('Chat saved without image previews.'));
      chats=[r.chat,...chats.filter(x=>x.id!==r.chat.id)];draw();
    }).catch(()=>toast('Could not save the local chat.'));
  }
  function mount(el){
    if(!el||el===host)return;host=el;
    host.addEventListener('click',e=>{
      if(busy)return;
      if(e.target.closest('.lhFolder'))return window.localMain.folder();
      if(e.target.closest('.lhImport')){
        const input=document.createElement('input');input.type='file';input.accept='.json,.txt';input.onchange=()=>{if(input.files[0])copyChat(input.files[0])};input.click();return;
      }
      if(e.target.closest('.lhBranch'))return copyChat();
      if(e.target.closest('.lhNew')){query=filter='';startNew();view().reset?.();return}
      const li=e.target.closest('.lhItem');if(!li)return;
      if(e.target.closest('.lhDel'))return remove(li.dataset.id);
      if(e.target.closest('.lhRen'))return rename(li.dataset.id);
      open(li.dataset.id);
    });
    host.addEventListener('input',e=>{if(e.target.classList.contains('lhSearch')){query=e.target.value;draw()}});
    host.addEventListener('keydown',e=>{if(busy)return;const li=e.target.closest?.('.lhItem');if(li&&e.target===li&&(e.key==='Enter'||e.key===' ')){e.preventDefault();open(li.dataset.id)}else if(li&&e.key==='Delete'){remove(li.dataset.id)}});
    draw();refresh();
  }
  // Lock the list while a local reply is streaming so the transcript can't switch mid-turn.
  function setBusy(on){if(on)revision++;busy=!!on;draw()}
  function selectFolder(name){
    if(name)localStorage.lcFolders=JSON.stringify([...new Set([...JSON.parse(localStorage.lcFolders||'[]'),name])]);
    project=name;query=filter='';folded.delete(name||'No project');draw();
  }
  const api2={selectFolder,mount,record,startNew,current:()=>cur,refresh,setBusy};
  window.LocalHistory=api2;
  // Codex's Local workspace: initLocalHistory({rail,restore}) owns the whole left rail.
  // record(messages,model) and record({messages,model}) both work.
  window.initLocalHistory=({rail,restore}={})=>{
    if(typeof restore==='function')restoreFn=restore;
    mount(rail);
    return {...api2,record:(a,model)=>Array.isArray(a)?record({messages:a,model}):record(a)};
  };
  const auto=()=>{const el=document.getElementById('localHistory');if(el)mount(el)};
  document.readyState==='loading'?addEventListener('DOMContentLoaded',auto):auto();
})();
