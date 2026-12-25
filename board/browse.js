'use strict';
// Stars and how often you use something, shared by the Library, Plugins and the model picker. Saved on this PC.
(()=>{
  const read=k=>{try{return JSON.parse(localStorage[k]||'{}')||{}}catch{return {}}};
  const stars=read('orbitryStars'),uses=read('orbitryUses');
  const list=k=>Array.isArray(stars[k])?stars[k]:stars[k]=[];
  window.orbitryStars={
    has:(kind,id)=>list(kind).includes(id),
    toggle(kind,id){const l=list(kind),i=l.indexOf(id);i<0?l.unshift(id):l.splice(i,1);l.length=Math.min(l.length,500);localStorage.orbitryStars=JSON.stringify(stars);return i<0},
    used(kind,id){const u=uses[kind]||={};const x=u[id]||=[0,0];x[0]++;x[1]=Date.now();const keys=Object.keys(u);if(keys.length>400)for(const k of keys.sort((a,b)=>u[a][1]-u[b][1]).slice(0,50))delete u[k];localStorage.orbitryUses=JSON.stringify(uses)},
    count:(kind,id)=>uses[kind]?.[id]?.[0]||0,
    last:(kind,id)=>uses[kind]?.[id]?.[1]||0,
    icon:'<svg viewBox="0 0 16 16" width="15" height="15" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" aria-hidden="true"><path d="m8 1.9 1.9 3.9 4.2.6-3 3 .7 4.2L8 11.6l-3.8 2 .7-4.2-3-3 4.2-.6z"/></svg>'
  };
})();

// One window style for looking through things: search, tabs, filters, sorting, a list or a grid.
(()=>{
  const nav=$('#viewTabs');if(!nav)return;
  const svg=d=>'<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>';
  const I={image:svg('<path d="M2 3h12v10H2zM2 11l3.5-3.5L8 10l2-2 4 4"/><circle cx="10.6" cy="5.8" r=".9"/>'),document:svg('<path d="M4 1.8h5.5L13 5.3v8.9H4zM9.5 1.8v3.5H13M6 8.5h5M6 11h3.5"/>'),code:svg('<path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5M9 3 7 13"/>'),
    video:svg('<path d="M2 3h12v10H2zM6.7 5.8v4.4L10.3 8z"/>'),audio:svg('<path d="M6 12V3.5l7-1.3v8.3"/><circle cx="4.3" cy="12" r="1.7"/><circle cx="11.3" cy="10.5" r="1.7"/>'),archive:svg('<path d="M2 3h12v3H2zM3 6v7.5h10V6M6.5 8.7h3"/>'),app:svg('<path d="M2 3h12v10H2zM2 6h12"/>'),
    list:svg('<path d="M5.5 4H14M5.5 8H14M5.5 12H14M2 4h.1M2 8h.1M2 12h.1"/>'),grid:svg('<path d="M2.5 2.5h4.3v4.3H2.5zM9.2 2.5h4.3v4.3H9.2zM2.5 9.2h4.3v4.3H2.5zM9.2 9.2h4.3v4.3H9.2z"/>'),more:svg('<path d="M3.5 8h.1M8 8h.1M12.5 8h.1" stroke-width="2"/>'),x:svg('<path d="m4 4 8 8M12 4l-8 8"/>'),find:svg('<circle cx="7" cy="7" r="4.4"/><path d="m10.3 10.3 3.2 3.2"/>')};
  const mark=m=>window.orbitryAI?.badge(m)||(NAMES[m.provider]?icon(m.provider):'<i class="xDot"></i>');
  const ago=t=>{if(!t)return '';const d=new Date(t),n=new Date();return d.toDateString()===n.toDateString()?d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):d.toLocaleDateString([],{day:'numeric',month:'short',year:d.getFullYear()===n.getFullYear()?undefined:'numeric'})};
  const day=t=>{const n=new Date();n.setHours(0,0,0,0);const d=Math.ceil((n-t)/864e5);return !t?'No date':d<=0?'Today':d===1?'Yesterday':d<7?'This week':d<31?'This month':'Older'};

  /* o: id, title, star (kind), search, tabs [[key,label,test]], filters [{key,label,options(items),test}], sorts [[key,label,compare,group?]],
     key(i), words(i), card(i) -> {icon,title,lines,actions}, open(i), menu(i), load(), empty, note */
  function makeBrowser(o){
    const dlg=document.createElement('dialog');dlg.id=o.id;dlg.className='brDlg';dlg.setAttribute('aria-label',o.title);
    dlg.innerHTML='<header><h2></h2><span class="brCount" role="status"></span><button type="button" class="brIcon brGridBtn"></button><button type="button" class="brIcon" data-close aria-label="Close" title="Close">'+I.x+'</button></header>'+
      '<label class="brFind">'+I.find+'<input type="search" spellcheck="false" autocomplete="off"></label><div class="brBar"><div class="brTabs" role="tablist"></div><span class="sp"></span></div><section class="brList" tabindex="-1"></section>'+(o.note?'<footer></footer>':'');
    $('h2',dlg).textContent=o.title;if(o.note)$('footer',dlg).textContent=o.note;document.body.append(dlg);
    const q=$('input',dlg),bar=$('.brBar',dlg),tabs=$('.brTabs',dlg),list=$('.brList',dlg),count=$('.brCount',dlg),mem='browse:'+o.id,S0=(()=>{try{return JSON.parse(localStorage[mem]||'{}')}catch{return {}}})();
    q.placeholder=o.search;q.setAttribute('aria-label',o.search);
    let items=[],shown=[],drawn=0,was='',tab=o.tabs[0][0],sort=o.sorts.some(s=>s[0]===S0.sort)?S0.sort:o.sorts[0][0],grid=S0.grid??!!o.grid,lastHead='',ticket=0;const picked={},shut=new Set(S0.shut||[]);
    const remember=()=>localStorage[mem]=JSON.stringify({sort,grid,shut:[...shut].slice(-200)});
    const selects=o.filters.map(f=>{const s=document.createElement('select');s.setAttribute('aria-label',f.label);s.dataset.heading=f.label;s.onchange=()=>{picked[f.key]=s.value;s.classList.toggle('on',!!s.value);paint()};bar.append(s);return s});
    const sorter=document.createElement('select');sorter.className='brSort';sorter.setAttribute('aria-label','Sort by');sorter.dataset.heading='Sort by';for(const [k,l] of o.sorts)sorter.add(new Option(l,k,false,k===sort));sorter.onchange=()=>{sort=sorter.value;remember();paint()};bar.append(sorter);
    const gridBtn=$('.brGridBtn',dlg),paintGrid=()=>{gridBtn.innerHTML=grid?I.list:I.grid;gridBtn.title=grid?'Show as a list':'Show as a grid';gridBtn.setAttribute('aria-label',gridBtn.title);list.classList.toggle('cards',grid)};gridBtn.onclick=()=>{grid=!grid;remember();paintGrid();more()};paintGrid();
    const starred=i=>window.orbitryStars.has(o.star,o.key(i));
    const passes=(i,skip)=>o.filters.every(f=>f===skip||!picked[f.key]||f.test(i,picked[f.key]));
    const inTab=(i,k)=>k==='star'?starred(i):o.tabs.find(t=>t[0]===k)[2]?.(i)??true;
    function paint(){
      const words=q.value.trim().toLowerCase().split(/\s+/).filter(Boolean),hit=i=>words.every(w=>(i._w||=o.words(i).toLowerCase()).includes(w));
      const found=items.filter(hit);
      tabs.innerHTML=o.tabs.map(([k,l])=>`<button type="button" role="tab" data-k="${k}" aria-selected="${k===tab}">${k==='star'?window.orbitryStars.icon:''}${esc(l)}<small>${found.filter(i=>passes(i)&&inTab(i,k)).length}</small></button>`).join('');
      // A filter only offers what is there, with how many.
      o.filters.forEach((f,n)=>{
        const s=selects[n],from=found.filter(i=>inTab(i,tab)&&passes(i,f)),opts=f.options(items).map(([v,l,m])=>[v,l,m,from.filter(i=>f.test(i,v)).length]);
        s.replaceChildren(new Option(f.all,''));for(const [v,l,m,c] of opts){const e=new Option(l,v);e.dataset.hint=c;if(m)e.dataset.icon=m;s.append(e)}
        s.value=opts.some(x=>x[0]===picked[f.key])?picked[f.key]:'';picked[f.key]=s.value;s.classList.toggle('on',!!s.value);s.hidden=opts.length<2&&!s.value;
      });
      const by=o.sorts.find(s=>s[0]===sort);shown=found.filter(i=>passes(i)&&inTab(i,tab)).sort((a,b)=>by[2](a,b)||String(o.card(a).title).localeCompare(String(o.card(b).title),undefined,{numeric:true}));
      const n=shown.length;count.textContent=n+' '+(n===1?o.one:o.many);list.replaceChildren();drawn=0;lastHead='';list.scrollTop=0;
      if(!n){const e=document.createElement('div');e.className='brNone';e.innerHTML='<p></p>';const some=q.value||Object.values(picked).some(Boolean);$('p',e).textContent=!items.length?o.empty:tab==='star'&&!some?'Nothing starred yet. Select the star on something to keep it here.':'Nothing matches.';
        if(items.length&&(some||tab!==o.tabs[0][0])){const b=document.createElement('button');b.type='button';b.className='brBtn';b.textContent='Show everything';b.onclick=()=>{q.value='';for(const k in picked)picked[k]='';tab=o.tabs[0][0];selects.forEach(s=>s.value='');paint();q.focus()};e.append(b)}list.append(e)}
      more();
    }
    // Rows are added as you scroll, so thousands of files open as fast as ten.
    function more(){
      const by=o.sorts.find(s=>s[0]===sort),searching=!!q.value.trim();
      while(drawn<shown.length&&(list.scrollHeight<list.scrollTop+list.clientHeight+600||drawn<20)){
        const i=shown[drawn++],head=by[3]?.(i,tab)||'';
        if(head&&head!==lastHead){lastHead=head;const h=document.createElement('button');h.type='button';h.className='brHead';h.dataset.h=head;h.setAttribute('aria-expanded',!(shut.has(head)&&!searching));h.innerHTML='<span></span><small></small>';$('span',h).textContent=head;$('small',h).textContent=shown.filter(x=>by[3](x)===head).length;list.append(h)}
        if(!head||searching||!shut.has(head))list.append(row(i));
      }
    }
    list.addEventListener('scroll',more,{passive:true});new ResizeObserver(()=>dlg.open&&more()).observe(list);
    function row(i){
      const c=o.card(i),e=document.createElement('article');e.className='brRow';e.tabIndex=0;e.item=i;const on=starred(i);
      e.innerHTML='<span class="brArt"></span><div class="brMain"><b></b><p></p></div><span class="brWho"></span><span class="brActs"><button type="button" class="brIcon brStar" aria-pressed="'+on+'">'+window.orbitryStars.icon+'</button>'+(o.menu?'<button type="button" class="brIcon brMore" aria-haspopup="menu" aria-label="More" title="More">'+I.more+'</button>':'')+'<button type="button" class="brBtn brUse"></button></span>';
      $('.brArt',e).innerHTML=c.icon;if(c.image){const im=new Image();im.loading='lazy';im.decoding='async';im.alt='';im.onload=()=>e.classList.add('hasPic');im.onerror=()=>im.remove();im.src=c.image;if(c.logo)im.className='logo';$('.brArt',e).append(im)}
      $('b',e).textContent=c.title;$('b',e).title=c.tip||c.title;$('p',e).textContent=c.text;$('p',e).title=c.text;if(c.foot){const f=document.createElement('small');f.textContent=c.foot;$('.brMain',e).append(f)}$('.brWho',e).innerHTML=(c.by||[]).slice(0,4).map(m=>'<span title="'+esc(m.label)+'">'+mark(m)+'</span>').join('');$('.brWho',e).setAttribute('aria-label',(c.by||[]).map(m=>m.label).join(', '));
      const st=$('.brStar',e);st.title=on?'Remove star':'Star';st.setAttribute('aria-label',st.title);const u=$('.brUse',e);u.textContent=o.use;return e;
    }
    const act=async(e,row)=>{
      const i=row.item;
      if(e.target.closest('.brStar')){const on=window.orbitryStars.toggle(o.star,o.key(i)),b=$('.brStar',row);b.setAttribute('aria-pressed',on);b.title=on?'Remove star':'Star';b.setAttribute('aria-label',b.title);const n=$('[data-k=star] small',tabs);if(n)n.textContent=+n.textContent+(on?1:-1);if(!on&&tab==='star')paint();return}
      const m=e.target.closest('.brMore');if(m){const r=m.getBoundingClientRect();return menu(r.right-210,r.bottom+4,o.menu(i),m)}
      if(e.target.closest('.brUse')){window.orbitryStars.used(o.star,o.key(i));const b=$('.brUse',row);if(await o.pick(i,dlg)!==false){b.textContent='Added';setTimeout(()=>b.textContent=o.use,1600)}return}
      if(o.details){for(const r of $$('.brRow.on',list))r.classList.remove('on');row.classList.add('on');return side(i)}
      if(o.open){window.orbitryStars.used(o.star,o.key(i));dlg.close();o.open(i)}
    };
    // The details of one thing, beside the list.
    const aside=document.createElement('aside');aside.className='brSide';aside.hidden=true;aside.setAttribute('aria-label','Details');dlg.append(aside);
    function side(i){
      aside.hidden=!i;dlg.classList.toggle('hasSide',!!i);aside.replaceChildren();if(!i)return;
      const x=document.createElement('button');x.type='button';x.className='brIcon brSideX';x.title='Close details';x.setAttribute('aria-label',x.title);x.innerHTML=I.x;x.onclick=()=>{side(null);for(const r of $$('.brRow.on',list)){r.classList.remove('on');r.focus()}};
      aside.append(x,o.details(i,items,dlg,side));aside.scrollTop=0;
    }
    dlg.addEventListener('cancel',e=>{if(!aside.hidden){e.preventDefault();$('.brSideX',aside).click()}});
    list.onclick=e=>{const h=e.target.closest('.brHead');if(h){const k=h.dataset.h;shut.has(k)?shut.delete(k):shut.add(k);remember();const top=list.scrollTop;paint();while(drawn<shown.length&&list.scrollHeight<top+list.clientHeight){const was=drawn;list.scrollTop=1e9;more();if(was===drawn)break}list.scrollTop=top;return $('[data-h="'+CSS.escape(k)+'"]',list)?.focus({preventScroll:true})}
      const r=e.target.closest('.brRow');if(r)act(e,r)};
    list.oncontextmenu=e=>{const r=e.target.closest('.brRow');if(!r||!o.menu)return;e.preventDefault();menu(e.clientX,e.clientY,o.menu(r.item),r)};
    list.onkeydown=e=>{const r=document.activeElement;if(!r?.classList.contains('brRow'))return;const all=$$('.brRow',list),k=all.indexOf(r);
      if(e.key==='Enter'){e.preventDefault();o.open||o.details?act({target:r},r):$('.brUse',r).click()}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const to=all[k+(e.key==='ArrowDown'?1:-1)];to?to.focus():e.key==='ArrowUp'&&q.focus();more()}};
    q.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();$('.brRow',list)?.focus()}};
    let wait;q.oninput=()=>{clearTimeout(wait);wait=setTimeout(paint,90)};
    tabs.onclick=e=>{const k=e.target.closest('[data-k]')?.dataset.k;if(k){tab=k;paint();$('[data-k="'+k+'"]',tabs).focus()}};
    tabs.onkeydown=e=>{const d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(!d)return;e.preventDefault();const k=o.tabs.findIndex(t=>t[0]===tab);$$('button',tabs)[(k+d+o.tabs.length)%o.tabs.length].click()};
    dlg.addEventListener('click',e=>{if(e.target===dlg||e.target.closest('[data-close]'))dlg.close()});
    dlg.addEventListener('close',()=>{shutMenu();ticket++;side(null)});
    return async()=>{
      if(dlg.open)return;q.value='';dlg.showModal();q.focus();const mine=++ticket;
      // What was there last time shows at once. It is only drawn again when something changed.
      if(items.length)paint();else{count.textContent='Loading…';list.innerHTML='<div class="brRow brWait"><span class="brArt"></span><div class="brMain"><b></b><p></p></div></div>'.repeat(8)}
      try{const got=await o.load(),sig=JSON.stringify(got.map(i=>[o.key(i),i.uses,i.modified,i.version,i.time]));if(mine!==ticket)return;if(sig!==was||!items.length){was=sig;const top=list.scrollTop;items=got;paint();list.scrollTop=top;more()}}catch{if(mine===ticket&&!items.length){count.textContent='';list.innerHTML='<div class="brNone"><p>This could not be loaded. Close it and try again.</p></div>'}}
    };
  }

  // A small menu inside the window it belongs to.
  let open=null;function shutMenu(back){if(!open)return;const f=open.from;open.remove();open=null;if(back)f?.focus()}
  function menu(x,y,list,from){
    shutMenu();const m=document.createElement('div');m.className='brMenu';m.setAttribute('role','menu');m.from=from;open=m;
    for(const it of list.filter(Boolean)){const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.textContent=it[0];b.onclick=e=>{e.stopPropagation();shutMenu();it[1]()};m.append(b)}
    m.onkeydown=e=>{const all=$$('button',m),i=all.indexOf(document.activeElement);if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();all[(i+(e.key==='ArrowDown'?1:all.length-1))%all.length].focus()}if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();e.stopPropagation();shutMenu(true)}};
    from.closest('dialog').append(m);if(m.showPopover){m.popover='manual';m.showPopover()}m.style.left=Math.max(8,Math.min(x,innerWidth-m.offsetWidth-8))+'px';m.style.top=Math.max(8,Math.min(y,innerHeight-m.offsetHeight-8))+'px';$('button',m).focus();
  }
  document.addEventListener('pointerdown',e=>{if(open&&!open.contains(e.target))shutMenu()},true);
  document.addEventListener('scroll',()=>shutMenu(),true);
  const copy=async s=>{try{await navigator.clipboard.writeText(s);toast('Copied')}catch{toast('Could not copy.')}};

  // ---------- Library ----------
  const size=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(0)+' KB':(n/1048576).toFixed(1)+' MB';
  const KIND={image:'Pictures',document:'Documents',code:'Code',video:'Video',audio:'Audio',archive:'Archives',app:'Apps'};
  const hashed=i=>/^[0-9a-f-]{24,}\.\w+$/i.test(i.name);
  const nameOf=i=>hashed(i)?i.caption?'“'+i.caption+'”':(i.kind==='image'?'Picture':'File')+' from '+ago(i.time||i.modified):i.name;
  const run=(k,p)=>post('/vault',{[k]:p}).then(r=>r.json()).then(r=>r.ok||toast('It is not there any more.')).catch(()=>toast('Could not open the file.'));
  const tally=(items,get)=>{const m=new Map();for(const i of items)for(const x of get(i)){const h=m.get(x[0]);h?h.n++:m.set(x[0],{x,n:1})}return [...m.values()].sort((a,b)=>b.n-a.n).map(v=>v.x)};
  const showLibrary=makeBrowser({id:'fileVault',title:'Library',star:'files',search:'Search files, folders and chats',one:'file',many:'files',use:'Add to chat',grid:true,
    empty:'Files your models make and files you send show up here.',note:'From your chats. Files that were deleted or moved are left out.',
    tabs:[['all','All'],['star','Starred'],['ai','Made by AI',i=>i.origin==='ai'],['user','Sent by you',i=>i.origin==='user']],
    filters:[{key:'by',label:'Model',all:'Any model',options:l=>tally(l,i=>i.by.map(m=>[m.label,m.label,mark(m)])),test:(i,v)=>i.by.some(m=>m.label===v)},
      {key:'kind',label:'Type',all:'Any type',options:l=>tally(l,i=>[[i.kind,KIND[i.kind]||i.kind,I[i.kind]]]),test:(i,v)=>i.kind===v},
      {key:'chat',label:'Chat',all:'Any chat',options:l=>tally(l,i=>i.chats.map(c=>[c,c])).slice(0,60),test:(i,v)=>i.chats.includes(v)}],
    sorts:[['new','Newest',(a,b)=>(b.time||b.modified)-(a.time||a.modified),i=>day(i.time||i.modified)],['used','Most used',(a,b)=>b.uses+window.orbitryStars.count('files',b.path)*3-a.uses-window.orbitryStars.count('files',a.path)*3],['name','Name',()=>0],['big','Largest',(a,b)=>b.size-a.size]],
    key:i=>i.path,words:i=>[i.name,i.caption,i.folder,...i.chats,...i.by.map(m=>m.label)].join(' '),
    card:i=>({icon:I[i.kind]||I.document,image:i.kind==='image'?fileSrc(i.path):'',title:nameOf(i),tip:i.path,by:i.by,text:[i.origin==='user'?'Sent by you':(i.created?'Made':'Edited')+(i.by.length?' by '+i.by.map(m=>m.label).join(', '):' by AI'),ago(i.time||i.modified),size(i.size),i.chats[0]].filter(Boolean).join(' · ')}),
    load:async()=>{const r=await(await post('/vault',{})).json();if(!r.items)throw 0;return r.items},
    open:i=>Display.open(i.path,{focus:true}),pick:async i=>{
      if(i.kind!=='image'||/\.svg$/i.test(i.name))return window.orbitryTabs.attach({files:[i.path]});
      const im=new Image();im.crossOrigin='anonymous';im.src=fileSrc(i.path);try{await im.decode()}catch{return window.orbitryTabs.attach({files:[i.path]})}
      const k=Math.min(1,2000/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=im.naturalWidth*k;c.height=im.naturalHeight*k;c.getContext('2d').drawImage(im,0,0,c.width,c.height);return window.orbitryTabs.attach({pics:[c.toDataURL('image/jpeg',.92)]})},
    menu:i=>[['Open with its own app',()=>run('open',i.path)],['Show in its folder',()=>run('reveal',i.path)],['Add the file path to chat',()=>window.orbitryTabs.attach({files:[i.path]}).then(()=>toast('Added to your message'))],['Copy path',()=>copy(i.path)]]
  });

  // ---------- Plugins and skills ----------
  const who=k=>({provider:k,label:NAMES[k],model:k}),keyOf=i=>i.kind+':'+i.name;
  const popular=i=>i.uses+window.orbitryStars.count('plugins',keyOf(i))*3,lastUse=i=>Math.max(i.last,window.orbitryStars.last('plugins',keyOf(i)));
  let plugs=[],plugAt=0,titles=new Map();
  async function loadPlugs(fresh){
    const r=await post('/library',fresh?{fresh:true}:{});if(!r.ok)throw 0;
    plugs=(await r.json()).filter(i=>!claudeOff()||i.agents.includes('codex')).map(i=>({uses:0,last:0,commands:[],tools:[],...i}));
    titles=new Map(plugs.filter(i=>i.kind==='Plugin').map(i=>[i.name,i.title]));plugAt=Date.now();return plugs;
  }
  const OWN='Your own skills',folderOf=i=>i.kind==='Plugin'?i.title:titles.get(i.plugin)||i.plugin||OWN;
  const inside=(i,all=plugs)=>all.filter(s=>s.kind==='Skill'&&s.plugin===i.name);
  const count=(n,a,b=a+'s')=>n+' '+(n===1?a:b);
  const sums=i=>[inside(i).length&&count(inside(i).length,'skill'),i.commands.length&&count(i.commands.length,'command'),i.tools.length&&count(i.tools.length,'tool server')].filter(Boolean).join(' · ');
  // Starts your message with it, where you are typing.
  function putInChat(text){
    if(document.documentElement.classList.contains('atHome'))$('#goHome').click();const box=window.orbitryTabs.box;
    box.setRangeText(text,box.selectionStart,box.selectionStart,'end');box.dispatchEvent(new Event('input',{bubbles:true}));box.focus();
    box.animate?.([{background:'rgba(var(--acc),.16)'},{background:'transparent'}],700);
  }
  const showFolder=i=>post('/library',{reveal:keyOf(i)}).then(r=>r.json()).then(r=>r.ok||toast('It is not there any more.')).catch(()=>toast('Could not open the folder.'));
  const usePlug=i=>{window.orbitryStars.used('plugins',keyOf(i));putInChat('Use the '+i.name+' '+i.kind.toLowerCase()+' if available. ')};
  const useCommand=(i,c)=>{window.orbitryStars.used('plugins',keyOf(i));putInChat('Use the '+c.name+' command from the '+i.name+' plugin if available. ')};
  const art=i=>'<span class="pgArt'+(i.image?' pic':'')+'">'+(i.kind==='Plugin'?I.archive:I.document)+(i.image?'<img alt="" loading="lazy" decoding="async" src="'+esc(i.image)+'">':'')+'</span>';
  const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
  const press=(cls,text,fn)=>{const b=node('button',cls,text);b.type='button';b.onclick=fn;return b};
  // Everything about one plugin or skill, with each part ready to use.
  function plugDetails(i,items,dlg,go){
    const out=node('div','pgInfo'),head=node('header');head.innerHTML=art(i)+'<div><h3></h3><small></small></div>';
    $('h3',head).textContent=i.title;$('small',head).textContent=[i.kind,i.publisher&&'by '+i.publisher,i.version&&'v'+i.version].filter(Boolean).join(' · ');
    const acts=node('div','pgActs'),star=press('brBtn pgStar','',()=>{const on=window.orbitryStars.toggle('plugins',keyOf(i));paintStar(on)}),paintStar=on=>{star.innerHTML=window.orbitryStars.icon+(on?'Starred':'Star');star.setAttribute('aria-pressed',on)};paintStar(window.orbitryStars.has('plugins',keyOf(i)));
    acts.append(press('brBtn pgGo','Use in chat',()=>{dlg.close();usePlug(i)}),star);out.append(head,acts,node('p','pgText',i.description||'No description.'));
    const facts=node('dl');const fact=(k,html)=>{const d=node('dt','',k),v=node('dd');typeof html==='string'?v.textContent=html:v.append(html);facts.append(d,v)};
    const by=node('span','pgBy');by.innerHTML=i.agents.map(a=>'<span>'+mark(who(a))+esc(NAMES[a])+'</span>').join('');fact('Works with',by);
    fact('Used',popular(i)?count(i.uses+window.orbitryStars.count('plugins',keyOf(i)),'time')+(lastUse(i)?', last '+ago(lastUse(i)):''):'Not yet');
    if(i.kind==='Skill'&&i.plugin){const p=items.find(x=>x.kind==='Plugin'&&x.name===i.plugin);fact('Part of',p?press('pgLink',p.title,()=>go(p)):i.plugin)}
    out.append(facts);
    const part=(title,list,make)=>{if(!list.length)return;const s=node('section');s.append(node('h4','',title+' '+list.length));for(const x of list)s.append(make(x));out.append(s)};
    const line=(title,text,fn,more)=>{const r=node('div','pgPart'),t=node('div');t.append(node('b','',title));if(text){const p=node('p','',text);p.title=text;t.append(p)}if(more){t.classList.add('go');t.tabIndex=0;t.setAttribute('role','button');t.onclick=more;t.onkeydown=e=>{if(e.key==='Enter'){e.stopPropagation();more()}}}r.append(t);if(fn)r.append(press('brBtn','Use',fn));return r};
    if(i.kind==='Plugin'){
      part('Skills',inside(i,items),s=>line(s.title,s.description,()=>{dlg.close();usePlug(s)},()=>go(s)));
      part('Commands',i.commands,c=>line('/'+c.name,c.text,()=>{dlg.close();useCommand(i,c)}));
      part('Tool servers',i.tools,t=>line(t,''));
    }
    const foot=node('div','pgFoot');foot.append(press('pgLink','Copy name',()=>copy(i.name)));if(i.folder)foot.append(press('pgLink','Show in its folder',()=>showFolder(i)));out.append(foot);return out;
  }
  const showPlugins=makeBrowser({id:'pluginLibrary',title:'Plugins and skills',star:'plugins',search:'Search plugins and skills',one:'result',many:'results',use:'Use in chat',grid:true,
    empty:'No plugins or skills yet. Add them in Codex or Claude Code and they show up here.',note:'Installed on this PC. Select one to see what is inside. “Use in chat” starts your message with it.',
    tabs:[['plugin','Plugins',i=>i.kind==='Plugin'],['skill','Skills',i=>i.kind==='Skill'],['star','Starred'],['all','All']],
    filters:[{key:'agent',label:'Works with',all:'Any model',options:()=>[['codex','Codex',icon('codex')],['claude','Claude',icon('claude')],['both','Both']].slice(claudeOff()?3:0),test:(i,v)=>v==='both'?i.agents.length>1:i.agents.includes(v)},
      {key:'from',label:'From',all:'Any plugin',options:l=>tally(l,i=>[[folderOf(i),folderOf(i)]]),test:(i,v)=>folderOf(i)===v}],
    sorts:[['folder','By plugin',(a,b)=>(folderOf(a)===OWN)-(folderOf(b)===OWN)||folderOf(a).localeCompare(folderOf(b),undefined,{numeric:true})||(a.kind==='Skill')-(b.kind==='Skill'),(i,tab)=>tab==='plugin'?'':folderOf(i)],['used','Most used',(a,b)=>popular(b)-popular(a)],['recent','Used last',(a,b)=>lastUse(b)-lastUse(a)],['name','Name',()=>0]],
    key:keyOf,words:i=>[i.name,i.title,i.description,folderOf(i),i.publisher,...i.commands.map(c=>c.name)].join(' '),
    card:i=>({icon:i.kind==='Plugin'?I.archive:I.document,image:i.image,logo:true,title:i.title,tip:i.name,by:i.agents.map(who),text:i.description||[i.kind,i.publisher||i.plugin].filter(Boolean).join(' from '),foot:i.kind==='Plugin'?sums(i):''}),
    load:loadPlugs,details:plugDetails,pick:(i,dlg)=>{dlg.close();usePlug(i);return false},
    menu:i=>[['Copy name',()=>copy(i.name)],i.folder&&['Show in its folder',()=>showFolder(i)]]
  });
  // ---------- the quick menu under Plugins ----------
  let pg=null;
  function shutPlugs(back){if(!pg)return;const p=pg;pg=null;p.from.setAttribute('aria-expanded','false');p.el.remove();if(back)p.from.focus()}
  window.pluginMenu=async from=>{
    if(pg)return shutPlugs(true);
    const m=node('div','pgMenu');m.setAttribute('role','dialog');m.setAttribute('aria-label','Plugins and skills');
    m.innerHTML='<label class="brFind">'+I.find+'<input type="search" placeholder="Search plugins and skills" aria-label="Search plugins and skills" spellcheck="false" autocomplete="off"><button type="button" class="pgFresh" title="Look for new plugins" aria-label="Look for new plugins"><svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.3v2.8h-2.8"/></svg></button></label><div class="pgList" role="list"></div><footer><span></span><button type="button" class="pgLink">Browse all</button></footer>';
    document.body.append(m);pg={el:m,from};from.setAttribute('aria-expanded','true');
    const r=from.getBoundingClientRect();m.style.left=Math.max(8,Math.min(r.left,innerWidth-m.offsetWidth-8))+'px';m.style.top=r.bottom+8+'px';m.style.maxHeight=Math.max(260,innerHeight-r.bottom-24)+'px';
    const q=$('input',m),list=$('.pgList',m),info=$('footer span',m),opened=new Set();q.focus();
    const row=(i,sub)=>{
      const e=node('div','pgRow'+(sub?' sub':''));e.setAttribute('role','listitem');e.tabIndex=-1;const kids=i.kind==='Plugin'&&!sub?inside(i).length+i.commands.length:0,on=opened.has(keyOf(i));
      e.innerHTML=(sub?'':art(i))+'<div><b></b><p></p></div>'+(sub?'':'<span class="pgBy">'+i.agents.map(a=>mark(who(a))).join('')+'</span>')+'<button type="button" class="pgUse" tabindex="-1">Use</button>'+(kids?'<button type="button" class="pgOpen" tabindex="-1" aria-expanded="'+on+'" aria-label="What is inside '+esc(i.title)+'"><svg viewBox="0 0 12 12" class="chev"><path d="M3 4.5 6 7.5 9 4.5"/></svg></button>':'');
      $('b',e).textContent=i.title;$('p',e).textContent=i.description||i.kind;e.title=i.description||i.title;
      const use=()=>{shutPlugs();usePlug(i)};$('.pgUse',e).onclick=ev=>{ev.stopPropagation();use()};e.use=use;
      if(kids){e.flip=want=>{const now=opened.has(keyOf(i));if(want===now)return;now?opened.delete(keyOf(i)):opened.add(keyOf(i));$('.pgOpen',e).setAttribute('aria-expanded',!now);if(now){while(e.nextSibling?.classList?.contains('sub'))e.nextSibling.remove()}else e.after(...parts(i))};e.onclick=()=>e.flip()}else e.onclick=use;
      return e;
    };
    const parts=i=>[...inside(i).map(s=>row(s,true)),...i.commands.map(c=>row({kind:'Command',name:c.name,title:'/'+c.name,description:c.text||'Command',agents:[]},true))].map((e,n)=>{const c=i.commands[n-inside(i).length];if(c){const use=()=>{shutPlugs();useCommand(i,c)};e.use=e.onclick=use;$('.pgUse',e).onclick=ev=>{ev.stopPropagation();use()}}return e});
    function paint(){
      const words=q.value.trim().toLowerCase().split(/\s+/).filter(Boolean),out=[];
      const group=(title,l)=>{if(!l.length)return;const h=node('h4','',title);h.append(node('small','',l.length));out.push(h);for(const i of l){const e=row(i);out.push(e);if(opened.has(keyOf(i)))out.push(...parts(i))}};
      if(words.length){
        const score=i=>(i.title+' '+i.name).toLowerCase().includes(words[0])?0:1;
        const hit=plugs.filter(i=>{const t=[i.name,i.title,i.description,folderOf(i),i.publisher].join(' ').toLowerCase();return words.every(w=>t.includes(w))}).sort((a,b)=>score(a)-score(b)||popular(b)-popular(a));
        group('Plugins',hit.filter(i=>i.kind==='Plugin').slice(0,30));group('Skills',hit.filter(i=>i.kind==='Skill').slice(0,40));
      }else{
        const star=plugs.filter(i=>window.orbitryStars.has('plugins',keyOf(i))),recent=plugs.filter(i=>lastUse(i)&&!star.includes(i)).sort((a,b)=>lastUse(b)-lastUse(a)).slice(0,4);
        group('Starred',star);group('Used lately',recent);group('Plugins',plugs.filter(i=>i.kind==='Plugin'));group(OWN,plugs.filter(i=>i.kind==='Skill'&&!i.plugin));
      }
      if(!out.length){const n=node('div','pgNone');n.append(node('b','',words.length?'Nothing matches “'+q.value.trim()+'”':'No plugins yet'),node('p','',words.length?'Try another word.':'Add plugins or skills in Codex or Claude Code, then press the arrow above to look again.'));out.push(n)}
      list.replaceChildren(...out);const n=plugs.filter(i=>i.kind==='Plugin').length;info.textContent=plugAt?count(n,'plugin')+' · '+count(plugs.length-n,'skill'):'';
    }
    async function look(fresh){
      const b=$('.pgFresh',m);b.classList.add('spin');if(!plugAt)list.innerHTML='<div class="pgRow pgWait"><span class="pgArt"></span><div><b></b><p></p></div></div>'.repeat(6);
      const sig=()=>JSON.stringify(plugs.map(i=>[i.kind,i.name,i.version,i.uses,i.last])),before=sig(),had=plugAt;
      try{await loadPlugs(fresh);if(pg?.el===m&&(!had||before!==sig()||fresh)){const top=list.scrollTop;paint();list.scrollTop=top}if(fresh)toast('Plugins are up to date.')}
      catch{if(pg?.el===m&&!had)list.innerHTML='<div class="pgNone"><b>This could not be loaded</b><p>Close it and try again.</p></div>'}
      b.classList.remove('spin');
    }
    if(plugAt)paint();look();
    let wait;q.oninput=()=>{clearTimeout(wait);wait=setTimeout(paint,60)};
    $('.pgFresh',m).onclick=e=>{e.preventDefault();look(true)};$('footer button',m).onclick=()=>{shutPlugs();showPlugins()};
    m.onkeydown=e=>{
      const all=$$('.pgRow',list),i=all.indexOf(document.activeElement),to=n=>{e.preventDefault();n<0?q.focus():all[Math.min(n,all.length-1)]?.focus()};
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(q.value){q.value='';paint();q.focus()}else shutPlugs(true)}
      else if(e.key==='ArrowDown')to(i+1);else if(e.key==='ArrowUp')to(i-1);
      else if(e.key==='Enter'&&(i>=0||e.target===q)){e.preventDefault();(all[Math.max(0,i)])?.use?.()}
      else if((e.key==='ArrowRight'||e.key==='ArrowLeft')&&i>=0)all[i].flip?.(e.key==='ArrowRight');
    };
  };
  document.addEventListener('pointerdown',e=>{if(pg&&!pg.el.contains(e.target)&&!pg.from.contains(e.target))shutPlugs()},true);
  addEventListener('resize',()=>shutPlugs());addEventListener('blur',()=>shutPlugs());
  window.openPlugins=showPlugins;window.openLibrary=showLibrary;
  const tab=document.createElement('button');tab.type='button';tab.textContent='Library';tab.className='vaultTab';tab.onclick=e=>{e.stopPropagation();showLibrary()};nav.append(tab);
})();
