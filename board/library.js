(()=>{
  const grid=$('.grid'),nav=document.createElement('nav'),stream=document.createElement('section');
  nav.id='viewTabs';nav.setAttribute('aria-label','Workspace views');
  nav.innerHTML='<button data-view="unified">Unified</button><button data-view="split">Split</button><button data-view="plugins">Plugins</button>';
  $('.brand').after(nav);
  nav.setAttribute('aria-label','Agent layout and plugins');
  stream.id='timeline';stream.className='panel';
  stream.innerHTML='<header><span>Conversation</span><small></small></header><div class="chat" tabindex="0" aria-label="Unified conversation"></div>';
  const work=document.createElement('div');
  work.className='pairWork';work.hidden=true;
  work.innerHTML='<span class="pairIcons"></span><b role="status"></b><span class="pairDots" aria-hidden="true"><i></i><i></i><i></i></span><time></time><span class="pairRates"></span>';
  const start=document.createElement('div');
  start.className='agentIntro';
  start.innerHTML='<h2>Who do you want to work with?</h2><div></div>';
  for(const [key,label] of [['codex','Codex'],['claude','Claude'],['both','Both']]){
    const button=document.createElement('button');
    button.className='btn '+key;
    button.innerHTML=(key==='both'?icon('codex')+icon('claude'):icon(key))+'<span>'+label+'</span>';
    button.title='Message '+label;
    button.onclick=()=>{const choice=$('#targets [data-t='+key+']');if(choice.disabled)return toast('That agent is unavailable.');choice.click();input.focus()};
    $('div',start).append(button);
  }
  stream.append(start,work);
  grid.prepend(stream);
  const computer=document.createElement('button');
  computer.className='pcBtn';computer.type='button';
  computer.textContent='Permissions';
  computer.onclick=e=>{
    e.stopPropagation();
    if(popFor?.startsWith('permission'))return closeCtx();
    permissionMenu(target==='claude'&&!claudeOff()?'claude':'codex',computer);
  };
  $('header',stream).append(computer);
  function combinedWork(keys){
  const driving=keys.find(k=>S.agents[k]?.computerUse);
  computer.classList.toggle('pcRunning',!!driving);
  const label=driving?NAMES[driving]+' · Esc to stop':'Permissions';
  if(computer.textContent!==label)computer.textContent=label;
  const busy=keys.filter(k=>S.agents[k]?.busy);
  work.hidden=!busy.length;
  if(!busy.length)return;
  const sig=busy.join(',');
  if(work.dataset.agents!==sig){
    work.dataset.agents=sig;
    $('.pairIcons',work).innerHTML=busy.map(k=>'<span class="'+k+'" title="'+NAMES[k]+'">'+icon(k)+'</span>').join('');
    work.setAttribute('aria-label',busy.map(k=>NAMES[k]).join(' and '));
  }
  const agents=busy.map(k=>S.agents[k]);
  const verb=agents.some(a=>a.waiting)?'Waiting for approval':agents.some(a=>a.compacting)?'Compacting':agents.some(a=>a.activity)?'Working':busy.some(k=>S.hist[k].at(-1)?.streaming)?'Responding':'Thinking';
  const secs=Math.max(0,Math.floor((Date.now()-Math.min(...agents.map(a=>a.started||Date.now())))/1000));
  const time=secs<60?secs+'s':Math.floor(secs/60)+'m '+secs%60+'s';
  const rates=busy.map(k=>[NAMES[k],modelMeter(k).label()]).filter(([,v])=>v.includes('tok/s')).map(([name,v])=>name+' '+v);
  for(const [selector,value] of [['b',verb],['time',time],['.pairRates',rates.join('   /   ')]]){
    const el=$(selector,work);if(el.textContent!==value)el.textContent=value;
  }
}
  const feed=$('.chat',stream),nodes=new Map();
  window.restoreAgentScroll=(sent=false)=>{
    if(sent===true&&active)follow=true;
    if(active&&follow){feed.scrollTop=feed.scrollHeight;lastTop=feed.scrollTop;}
  };
  new ResizeObserver(()=>window.restoreAgentScroll()).observe(feed);
  feed.addEventListener('load',()=>window.restoreAgentScroll(),true);
  let active=false,frame=0,lastSessions='',follow=true;
  let lastTop=0;
  feed.onscroll=()=>{
    if(!active||!feed.clientHeight)return;
    if(nearBottom(feed))follow=true;
    else if(feed.scrollTop<lastTop)follow=false;
    lastTop=feed.scrollTop;
  };
function status(){
  const keys=claudeOff()?['codex']:['codex','claude'],until=k=>S.agents[k]?.blockedUntil||0;
  const free=keys.filter(k=>!active||until(k)<=Date.now());
  for(const b of document.querySelectorAll('#targets button')){
    if(b.dataset.t==='local')continue;
    b.disabled=b.dataset.t==='both'?free.length<2:!free.includes(b.dataset.t);
  }
  const selected=target==='both'?keys:[target];
  const mismatch=target!=='both'&&['cwd','permission','chatOnly'].some(k=>S.agents.codex?.[k]!==S.agents.claude?.[k]);
  if(active&&!window.localMain?.active&&free.length===1&&!mismatch&&!selected.some(k=>S.agents[k]?.busy)&&target!==free[0])setTarget(free[0]);
  $('#sendBtn').disabled=active&&(target==='both'?free.length===0:!free.includes(target));
  if(active){
    combinedWork(keys);
    const note=keys.filter(k=>!free.includes(k)).map(k=>NAMES[k]+' limited until '+new Date(until(k)).toLocaleString([],{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})).join(' / ');
    const label=$('small',stream);if(label.textContent!==note)label.textContent=note;
  }
}
  setInterval(()=>{if(active&&!document.hidden&&Object.values(S.agents).some(a=>a.blockedUntil))status()},2000);
  window.refreshSpeed=()=>{if(active&&(S.agents.codex?.busy||S.agents.claude?.busy))status()};
  function reconcile(){
    frame=0;dirty.clear();if(!active)return;
    status();
    const sessions=['codex','claude'].map(k=>S.agents[k]?.sessionId||S.agents[k]?.chatId||'').join('/');
    if(lastSessions!==sessions){lastSessions=sessions;follow=true}
    const list=[],groups=new Map(),keep=new Set();
    for(const k of (claudeOff()?['codex']:['codex','claude']))for(const m of S.hist[k]){
      const key=m.sharedId&&m.role==='user'?'pair'+m.sharedId:k+m.id;
      if(groups.has(key)){groups.get(key).other={m,k};continue}
      const row={key,k,m};groups.set(key,row);list.push(row);
    }
    list.sort((a,b)=>a.m.time-b.m.time);
    let prev=null;
    for(const {key,k,m,other,notes} of groupAllowed(list)){
      if(m.role==='agent'&&m.streaming&&!m.text)continue;
      keep.add(key);
      let row=nodes.get(key);
      if(!row){row=document.createElement('div');row.className=k;row.dataset.provider=k;nodes.set(key,row)}
      if(notes){
        if(row.noteCount!==notes.length||row.lastNote!==notes.at(-1)||row.prevMsg!==m){
          row.innerHTML=allowedGroup(k,notes,!!row.firstElementChild?.open);
          row.noteCount=notes.length;row.lastNote=notes.at(-1);row.prevMsg=m;
        }
      }else if(row.prevMsg!==m||row.prevText!==m.text||row.other!==other?.m||row.queued!==m.queued){
        row.prevMsg=m;row.prevText=m.text;row.other=other?.m;row.queued=m.queued;
        if(m.role==='user'){
          const recipients=other?[{m,k},other]:[{m,k}];
          row.innerHTML=userMessage(recipients,true);
        }else{
          row.innerHTML=msgHtml(k,m);
          if(m.role!=='agent')$('.m',row).prepend(NAMES[k]+' / ');
        }
        swatches(row);
      }
      const next=prev?prev.nextSibling:feed.firstChild;
      if(next!==row)feed.insertBefore(row,next);
      prev=row;
    }
    for(const [key,row] of nodes)if(!keep.has(key)){row.remove();nodes.delete(key)}
    if(follow){feed.scrollTop=feed.scrollHeight;lastTop=feed.scrollTop;}
  }
  const dirty=new Set();
  function drawChanges(){
    frame=0;
    if(!active){dirty.clear();return}
    for(const m of dirty){
      const row=nodes.get(m);
      if(!row){dirty.clear();reconcile();return}
      const body=$('.md',row);
      if(body&&row.prevText!==row.prevMsg.text){row.prevText=row.prevMsg.text;mdLive(body,row.prevText)}
    }
    dirty.clear();
    if(follow){feed.scrollTop=feed.scrollHeight;lastTop=feed.scrollTop;}
  }
  window.refreshTimeline=(type,event)=>{
    if(!active)return;
    if(type==='agent'){status();return}
    if(type==='delta'){
      dirty.add(event.agent+event.id);
      if(!frame)frame=requestAnimationFrame(drawChanges);
    }else if(['snapshot','msg','msgupd','reset','history'].includes(type)){
      if(frame)cancelAnimationFrame(frame);
      dirty.clear();frame=requestAnimationFrame(reconcile);
    }
  };
  function mode(view){
    if(active!==(view==='unified'))window.pcPermissions?.reset();
    const restore=window.splitSuspended && view==='split';
    active=view==='unified';localStorage.tandemView=view;grid.classList.toggle('unified',active);status();
    window.splitSuspended=active;
    for(const k of ['codex','claude']){
      const chat=$('#p-'+k+' .chat');
      if(active)chat.replaceChildren();
      else if(restore){renderChat(k);if(chat.dataset.follow==='no')chat.scrollTop=Number(chat.dataset.savedTop)||0;}
    }
    for(const b of nav.children)b.setAttribute('aria-pressed',String(b.dataset.view===view));
    if(active){follow=true;reconcile()}else{feed.replaceChildren();nodes.clear();for(const k of ['codex','claude']){const el=$('#chat-'+k);if(el&&el.dataset.follow==='yes')el.scrollTop=el.scrollHeight}}
  }
  const dlg=document.createElement('dialog');dlg.id='pluginLibrary';
  dlg.innerHTML='<header><h2>Plugins &amp; skills</h2><button data-close aria-label="Close">Close</button></header><div class="filters"><input type="search" placeholder="Search plugins and skills" aria-label="Search plugins and skills"><select aria-label="Provider"><option value="">All providers</option><option value="both">Both providers</option><option value="codex">Codex</option><option value="claude">Claude</option></select><select aria-label="Type"><option value="">All types</option><option>Plugin</option><option>Skill</option></select></div><p role="status"></p><section></section><footer>Provider labels show where packages were found. Adding a reference only edits your draft.</footer>';
  document.body.append(dlg);
  const search=$('input',dlg),[provider,kind]=$$('select',dlg),cards=$('section',dlg),count=$('p',dlg);
  let catalog=[];
  function filter(){
    const q=search.value.trim().toLowerCase();let n=0,groups=0;
    for(const g of cards.children){
      let shown=0;
      for(const card of $$('article',g)){
        const i=catalog[card.dataset.index];
        card.hidden=!!((kind.value&&i.kind!==kind.value)||(provider.value==='both'?i.agents.length!==2:provider.value&&!i.agents.includes(provider.value))||!card.dataset.search.includes(q));
        if(!card.hidden)shown++;
      }
      g.hidden=!shown;if(shown)groups++;n+=shown;
      $('summary b',g).textContent=shown;
      if(q)g.open=true; // a search opens every folder that has a match
    }
    count.textContent=n?n+' available locally in '+groups+' folder'+(groups===1?'':'s'):'No matching plugins or skills';
  }
  for(const el of [search,provider,kind])el.oninput=filter;
  $('[data-close]',dlg).onclick=()=>dlg.close();
  dlg.onclose=()=>{cards.replaceChildren();catalog=[]};
  async function library(){
    dlg.showModal();search.focus();count.textContent='Reading local package descriptions...';cards.replaceChildren();
    try{
      const r=await post('/library',{});if(!r.ok)throw Error();
      const data=await r.json();if(!dlg.open)return;catalog=data;
      // One collapsible folder per plugin (or publisher); loose skills go last. Open/closed state is remembered.
      const folderOf=i=>i.plugin||i.publisher||'Standalone skills';
      let closed={};try{closed=JSON.parse(localStorage.pkgClosed||'{}')}catch{}
      const folders=new Map();
      const order=[...catalog.entries()].sort(([,a],[,b])=>{const fa=folderOf(a),fb=folderOf(b);
        return (fa==='Standalone skills')-(fb==='Standalone skills')||fa.localeCompare(fb)||String(a.title).localeCompare(String(b.title));});
      for(const [index,i] of order){
        const name=folderOf(i);let g=folders.get(name);
        if(!g){
          g=document.createElement('details');g.className='pkgFolder';g.open=!closed[name];
          g.innerHTML='<summary><span></span><b></b></summary><div class="pkgGrid"></div>';
          $('summary span',g).textContent=name;
          g.ontoggle=()=>{if(search.value.trim())return;if(g.open)delete closed[name];else closed[name]=1;localStorage.pkgClosed=JSON.stringify(closed)};
          folders.set(name,g);cards.append(g);
        }
        const card=document.createElement('article');card.dataset.index=index;
        card.dataset.search=[i.name,i.title,i.description,i.plugin,i.publisher].join(' ').toLowerCase();
        card.innerHTML='<div class="pkgIcon"></div><div><strong></strong><small></small></div><p></p><div class="pkgFoot"><span></span><button>Add to draft</button></div>';
        const art=$('.pkgIcon',card);art.innerHTML=icon(i.agents[0]);
        if(i.image){const img=new Image();img.alt='';img.loading='lazy';img.onerror=()=>img.remove();img.src=i.image;art.append(img)}
        $('strong',card).textContent=i.title;
        $('small',card).textContent=[i.kind,i.publisher||i.plugin,i.version].filter(Boolean).join(' / ');
        $('p',card).textContent=i.description||i.name;$('p',card).title=i.description||'';
        $('span',card).textContent=i.agents.map(k=>NAMES[k]).join(' + ');
        $('button',card).onclick=()=>{
          dlg.close();if(document.documentElement.classList.contains('atHome'))$('#goHome').click();
          const ref='Use the '+i.name+' '+i.kind.toLowerCase()+' if available. ';
          input.setRangeText(ref,input.selectionStart,input.selectionStart,'end');input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();
        };
        $('.pkgGrid',g).append(card);
      }
      filter();
    }catch{count.textContent='Library unavailable. Reopen Tandem to load the updated server.'}
  }
  nav.onclick=e=>{
    const view=e.target.dataset.view;if(!view)return;
    if(view==='plugins')return library();
    if(document.documentElement.classList.contains('atHome'))$('#goHome').click();
    if(!active)for(const k of ['codex','claude']){const el=$('#chat-'+k);if(el){el.dataset.savedTop=el.scrollTop;el.dataset.follow=nearBottom(el)?'yes':'no'}}
    window.localMain?.leave();
    mode(view);
  };
  mode(localStorage.tandemView==='split'?'split':'unified');
})();
