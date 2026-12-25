// The Versions window of a project folder: save, go back, fork, and put it on GitHub. versions.mjs does the Git work.
(()=>{
  const call=async b=>{try{const r=await(await post('/versions',b)).json();if(r.error)toast(r.error);return r}catch{return {error:'Restart Orbitry to use versions.'}}};
  const base=p=>String(p||'').split(/[\\/]/).filter(Boolean).pop()||'';
  const dlg=document.createElement('dialog');dlg.id='verDlg';dlg.setAttribute('aria-labelledby','verTitle');document.body.append(dlg);
  const known=new Map();let at=0;
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
  const btn=(text,fn,cls)=>{const b=el('button',cls,text);b.type='button';b.onclick=async()=>{if(dlg.dataset.busy)return;dlg.dataset.busy='1';try{await fn()}finally{delete dlg.dataset.busy}};return b};
  const when=t=>{const m=Math.round((Date.now()-t)/60000);return m<1?'just now':m<60?m+' min ago':m<1440?Math.round(m/60)+' h ago':new Date(t).toLocaleDateString()};
  // The header button: "Versions", with how much is not saved yet.
  function label(b,cwd){
    const s=known.get(cwd);b.hidden=!cwd;b.textContent=!s?.repo?'Versions':'Versions · '+(s.dirty?s.dirty+' unsaved':'saved');
    b.title=!s?.repo?'Save versions of this project, go back to one, or fork it':s.dirty?s.dirty+(s.dirty===1?' file':' files')+' changed since the last version':'Everything is saved in versions';b.classList.toggle('open',!!s?.dirty);
  }
  async function refresh(b,cwd,force){
    if(!cwd)return label(b,cwd);const s=known.get(cwd);label(b,cwd);if(!force&&s&&Date.now()-s.at<15000)return;
    known.set(cwd,{...s,at:Date.now()});const r=await post('/versions',{action:'status',cwd}).then(r=>r.json()).catch(()=>({}));known.set(cwd,{...r,at:Date.now()});if(b.dataset.cwd===cwd)label(b,cwd);
  }
  async function open(o){
    const me=++at,{cwd}=o,s=await call({action:'status',cwd});if(me!==at||s.error)return;known.set(cwd,{...s,at:Date.now()});o.changed?.();
    const again=()=>open(o),go=async b=>{const r=await call({cwd,...b});await again();return r};
    const idle=()=>{if(!o.busy())return true;toast('Wait for the running reply, or stop it first.');return false};
    const head=el('header'),h=el('h2','',base(cwd));h.id='verTitle';head.append(h,el('span','verPath',cwd));const x=btn('',()=>dlg.close(),'verX');x.innerHTML='<svg class="xIcon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';x.setAttribute('aria-label','Close');head.append(x);
    const body=el('div','verBody');
    if(!s.git)body.append(el('p','','Versions need Git, which is not on this PC yet. Install it from git-scm.com, then open this again.'));
    else if(!s.repo)body.append(el('p','','Orbitry can save a version of this project after every reply, so you can always go back. Versions stay on this PC. Passwords and key files such as .env are left out.'),btn('Turn on versions',()=>go({action:'on'}),'go'));
    else{
      if(s.inside)body.append(el('p','verNote','This folder is part of '+s.inside+'. Only this folder is saved.'));
      if(s.forkOf)body.append(el('p','verNote','Fork of '+s.forkOf));
      const save=el('form','verSave'),i=el('input');i.maxLength=100;i.placeholder=s.dirty?s.dirty+(s.dirty===1?' file':' files')+' changed. Name this version':'Everything is saved';i.setAttribute('aria-label','Version name');i.disabled=!s.dirty;
      const b=el('button','go','Save version');b.disabled=!s.dirty;save.append(i,b);save.onsubmit=e=>{e.preventDefault();go({action:'save',text:i.value||'Saved version'})};
      const auto=el('label','verAuto'),c=el('input');c.type='checkbox';c.checked=s.auto;c.onchange=()=>call({cwd,action:'setauto',on:c.checked});auto.append(c,el('span','','Save a version after every reply'));
      const list=el('ol','verList');
      s.log.forEach((v,n)=>{const li=el('li'),t=el('span','verText',v.text);t.title=v.text;li.append(t,el('time','',when(v.time)));
        if(n||s.dirty)li.append(btn('Go back',async()=>{if(!idle()||!await askUser('Put every file in '+base(cwd)+' back to "'+v.text+'"? What you have now is saved as a version first, so you can return to it.','Go back?','Go back'))return;const r=await go({action:'back',id:v.id});if(r.ok)toast('Files are back to that version.')}));else li.append(el('span','verNow','Now'));list.append(li)});
      body.append(save,auto,el('h3','','Versions'),list,el('h3','','Forks'));
      const forks=el('ul','verList');for(const f of s.forks){const li=el('li'),t=el('span','verText',base(f));t.title=f;li.append(t,btn('Open chat',()=>{dlg.close();o.open(f)}),btn('Bring changes here',async()=>{if(!idle())return;const r=await go({action:'merge',from:f});if(r.ok)toast(r.nothing?'Nothing new in that fork.':'Changes from '+base(f)+' are in this project now.')}));forks.append(li)}
      const make=el('form','verSave'),n=el('input'),nb=el('button','','Fork');n.maxLength=40;n.placeholder='Try something in a separate copy. Name it';n.setAttribute('aria-label','Fork name');make.append(n,nb);
      make.onsubmit=async e=>{e.preventDefault();if(!n.value.trim())return n.focus();if(!idle())return;nb.disabled=true;const r=await call({cwd,action:'fork',name:n.value});if(r.ok){dlg.close();toast('Fork made in '+r.cwd);o.open(r.cwd)}else nb.disabled=false};
      body.append(forks,make,el('h3','','GitHub'));
      const g=el('div','verHub');g.append(el('span','verText',s.remote?s.remote+(s.ahead?' · '+s.ahead+' not uploaded':s.ahead===0?' · up to date':''):'Not on GitHub. It stays on this PC until you upload it.'),btn(s.remote?'Upload':'Put on GitHub',async()=>{
        if(!await askUser(s.remote?'Upload the saved versions of '+base(cwd)+' to '+s.remote+'?':'Create a private repository on your GitHub account and upload '+base(cwd)+' with all its versions? Only you can see it.','Upload to GitHub?','Upload'))return;const r=await go({action:'upload'});if(r.ok)toast('Uploaded to GitHub.')}));body.append(g);
    }
    dlg.replaceChildren(head,body);if(!dlg.open)dlg.showModal();
  }
  dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
  window.orbitryVersions={open,refresh,auto:(cwd,text)=>post('/versions',{action:'auto',cwd,text}).catch(()=>{})};
})();
