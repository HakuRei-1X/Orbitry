// Library: files the agents made or changed, and files the user sent. Data from POST /vault.
(()=>{
  const nav=$('#viewTabs');if(!nav)return;
  const tab=document.createElement('button');tab.type='button';tab.textContent='Library';tab.className='vaultTab';
  nav.append(tab);
  const dlg=document.createElement('dialog');dlg.id='fileVault';
  dlg.innerHTML='<header><h2>Library</h2><button data-close aria-label="Close">Close</button></header>'+
    '<div class="filters"><input type="search" placeholder="Search files" aria-label="Search files">'+
    '<select aria-label="Source"><option value="">Everything</option><option value="ai">Made by AI</option><option value="user">Sent by you</option></select>'+
    '<select aria-label="Type"><option value="">All types</option><option value="image">Images</option><option value="document">Documents</option><option value="code">Code</option><option value="video">Video</option><option value="audio">Audio</option><option value="archive">Archives</option><option value="app">Apps</option></select></div>'+
    '<p role="status"></p><section class="vaultList"></section><footer>Files are listed from your chats with Codex and Claude. Files that were deleted or moved are hidden.</footer>';
  document.body.append(dlg);
  const search=$('input',dlg),[source,type]=$$('select',dlg),list=$('section',dlg),count=$('p',dlg);
  let items=[];
  const ICON={image:'🖼',document:'📄',code:'</>',video:'🎬',audio:'🎵',archive:'🗜',app:'⚙'};
  const size=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(0)+' KB':(n/1048576).toFixed(1)+' MB';
  const when=t=>{const d=new Date(t);return d.toDateString()===new Date().toDateString()?d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):d.toLocaleDateString([],{month:'short',day:'numeric'})};
  const who=i=>i.origin==='user'?'Sent by you':(i.created?'Made by ':'Edited by ')+(i.agents.map(k=>NAMES[k]||k).join(' + ')||'AI');
  function filter(){
    const q=search.value.trim().toLowerCase();let n=0;
    for(const row of list.children){
      const i=items[row.dataset.i];
      row.hidden=!!((source.value&&i.origin!==source.value)||(type.value&&i.kind!==type.value)||!(i.name+' '+i.folder).toLowerCase().includes(q));
      if(!row.hidden)n++;
    }
    count.textContent=n?n+' file'+(n===1?'':'s'):'No matching files';
  }
  const act=(k,p)=>post('/vault',{[k]:p}).catch(()=>toast('Could not open the file.'));
  async function load(){
    count.textContent='Loading…';list.replaceChildren();
    try{
      const r=await(await post('/vault',{})).json();
      if(!r.items)throw 0;items=r.items;
      items.forEach((i,n)=>{
        const row=document.createElement('article');row.dataset.i=n;row.className='vaultRow '+i.origin;
        row.innerHTML=`<span class="vaultIcon" aria-hidden="true">${ICON[i.kind]||'📄'}</span>
          <div class="vaultMain"><b title="${esc(i.path)}">${esc(i.name)}</b><small>${esc(who(i))} · ${esc(when(i.time||i.modified))} · ${esc(size(i.size))}</small><small class="vaultPath">${esc(i.folder)}</small></div>
          <span class="vaultActs"><button data-a="open">Open</button><button data-a="reveal">Show in folder</button><button data-a="attach">Attach</button></span>`;
        row.onclick=e=>{
          const a=e.target.dataset.a;if(!a)return;
          if(a==='attach'){
            const k='shared';draftFiles[k]=[...new Set([...(draftFiles[k]||[]),i.path])].slice(0,10);showFiles(k);dlg.close();toast('Attached '+i.name);return;
          }
          act(a,i.path);
        };
        if(i.kind==='image')post('/vault',{preview:i.path}).then(r=>r.json()).then(r=>{if(r.image){const im=new Image();im.src=r.image;im.alt='';im.className='vaultThumb';$('.vaultIcon',row).replaceChildren(im)}}).catch(()=>{});
        list.append(row);
      });
      filter();
    }catch{count.textContent='Library unavailable. Reopen Tandem to load the updated server.'}
  }
  search.oninput=source.onchange=type.onchange=filter;
  dlg.addEventListener('click',e=>{if(e.target===dlg||e.target.closest('[data-close]'))dlg.close()});
  tab.onclick=()=>{dlg.showModal();load();search.focus()};
})();
