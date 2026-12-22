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
      [['setup','Set up Tandem'],['stats','Activity and usage'],['name','Your name'],['photo','Picture and banner'],['projects','Projects'],['fonts','Fonts and spacing'],['style','Wallpaper and cursor'],['colors','Colors'],['browser','Browser'],['github','GitHub picture'],['update','Check for updates']]
        .map(([k,l])=>'<button type="button" role="menuitem" data-me="'+k+'">'+l+(k==='name'?'<small></small>':'')+'</button>').join('')+'</div>';
    $('.meFace',pop).textContent=initials();$('strong',pop).textContent=preferredName||'Add your name';
    const h=handle();$('header small',pop).textContent=h?'@'+h:'Saved on this PC';$('[data-me=name] small',pop).textContent=preferredName||'Not set';
    const note=(k,v)=>{const s=document.createElement('small');s.textContent=v;$('[data-me='+k+']',pop).append(s)};
    note('github',window.photoFrom?.()?'In use':GH.login?'@'+GH.login:'Connect');note('update',window.tandemVersion?'v'+window.tandemVersion:'');
    $('.meMenu',pop).onclick=ev=>{const k=ev.target.closest('[data-me]')?.dataset.me;if(!k)return;closeCtx();
      if(k==='github')return GH.login?window.githubPhoto(false):$('#ghBtn').click();if(k==='update')return window.tandemUpdate(true);if(k==='setup')return window.showWelcome();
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
  const full=on=>{tabs.classList.toggle('dockFull',on);$('#dwide').setAttribute('aria-pressed',on);try{Display.position()}catch{}};
  $('#dwide')?.addEventListener('click',e=>{if(!tabs.contains(e.currentTarget))return;e.stopImmediatePropagation();full(!tabs.classList.contains('dockFull'))},true);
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
