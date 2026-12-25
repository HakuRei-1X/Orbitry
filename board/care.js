'use strict';
// Safety net, backups, check-up, problem report, what's new and other versions of Orbitry.
(()=>{
  const P=window.orbitryPlus,{el,btn,dialog}=P,call=async(b,to='/care')=>{try{return await(await post(to,b)).json()}catch{return {error:'Cannot reach Orbitry.'}}};
  const mb=n=>n>=1e9?(n/1e9).toFixed(1)+' GB':n>=1e6?Math.round(n/1e6)+' MB':Math.max(1,Math.round(n/1e3))+' KB',when=t=>new Date(t).toLocaleString([],{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
  const row=(s,title,text,...acts)=>{const r=el('div','plRow'),w=el('span','plText');w.append(el('b','',title),el('small','',text));r.append(w,...acts);s.append(r);return r};
  async function safety(){
    const s=dialog('Safety net');s.append(el('p','plNote','With "Never ask" on, Orbitry saves the project just before each risky command, such as deleting files. Undo puts the project folder back. Large files, node_modules and anything outside the project folder are not covered.'));
    const d=await call({action:'safety'});if(!d.list?.length)return s.append(el('p','plNote',d.error||'No risky command has run without asking yet.'));
    for(const x of d.list)row(s,x.command,(x.who?x.who+' · ':'')+when(x.time)+' · '+x.cwd,...(x.hash?[btn('Undo',async()=>{if(!await askUser('Every file in '+x.cwd+' goes back to how it was at '+when(x.time)+'. Later changes in that folder are taken back too. You can undo this.','Put the files back?','Put back'))return;const r=await call({action:'undo',id:x.id});if(r.error)return toast(r.error);toast('The files are back.');s.append(btn('Take that back',async e=>{const b=await call({action:'redo',cwd:r.cwd,hash:r.undo});toast(b.error||'Undone.');if(!b.error)e.target.remove()}))})]:[el('small','plNote','No copy')]));
  }
  const settings=()=>Object.fromEntries(Object.keys(localStorage).filter(k=>/^(orbitry|cx)/.test(k)).map(k=>[k,localStorage[k]]));
  async function backup(){
    const s=dialog('Backup'),draw=async()=>{
      const d=await call({action:'backups'});s.replaceChildren(el('p','plNote','Saves your chats, memory, skills and settings as one zip file in '+d.folder+'. API keys, sign-ins and project files are not in it. The file is not locked, so keep it private.'));
      const go=btn('Back up now',async()=>{go.disabled=true;go.textContent='Saving…';await window.orbitryTabs.flush?.();const r=await call({action:'backup',settings:settings()});toast(r.error||'Backup saved ('+mb(r.size)+').');draw()},'btn go');s.append(go);
      for(const x of d.list||[])row(s,x.name.replace(/\.zip$/,''),mb(x.size),btn('Bring back chats',async()=>{if(!await askUser('Chats that are missing here, or newer in this backup, come back. Nothing is removed.','Bring back chats?','Bring back'))return;const r=await call({action:'bring',name:x.name});if(r.error)return toast(r.error);
        const add=Object.entries(r.settings||{}).map(([k,v])=>[k.replace(/^tandem/,'orbitry'),v]).filter(([k])=>/^(orbitry|cx)/.test(k)&&localStorage[k]===undefined);for(const [k,v] of add)localStorage[k]=v;toast(r.chats+(r.chats===1?' chat':' chats')+' brought back.');if(r.chats||add.length)setTimeout(()=>location.reload(),900)}));
      if(d.list?.length)s.append(btn('Open the folder',()=>post('/openext',{target:d.folder})));
    };draw();
  }
  async function checkup(){
    const s=dialog('Check-up');s.append(el('p','plNote','Looking…'));
    const [st,h,sp]=await Promise.all([call({action:'status'},'/setup'),call({action:'health'}),call({action:'space'})]);s.replaceChildren();
    const line=(ok,title,text,...a)=>row(s,(ok?'✓ ':ok===null?'– ':'! ')+title,text,...a).classList.toggle('plBad',ok===false),setup=()=>btn('Set up',()=>{s.closest('dialog').close();window.showWelcome()}),x=st.tools||st;
    const tool=(k,name,need)=>{const v=x[k];if(!v)return;line(v.installed?v.signedIn===false?false:true:need?false:null,name,!v.installed?'Not installed'+(need?'':'. Only needed if you want it'):v.signedIn===false?'Signed out':'Ready'+(v.version?' · '+v.version:''),...(!v.installed||v.signedIn===false?[setup()]:[]))};
    tool('claude','Claude Code');tool('codex','Codex');tool('omp','Tools for other models');tool('git','Git');if(x.gh?.signedIn===false)line(null,'GitHub','Not connected. Only needed if you want it',setup());else tool('gh','GitHub');
    if(h.free!=null)line(h.free>5e9,'Free space',mb(h.free)+' free on this drive');
    const recent=h.error&&Date.now()-h.error.time<864e5;line(!recent,'Errors in Orbitry',recent?'Something went wrong at '+when(h.error.time):'None in the last day',...(recent?[btn('Report',()=>report())]:[]));
    if(sp.all!=null){const old=sp.old||[],n=old.reduce((a,b)=>a+b.size,0);line(old.length?null:true,'Saved copies of your projects',mb(sp.all)+(old.length?' · '+mb(n)+' from folders that are gone or not used for 60 days':''),...(old.length?[btn('Clear old ones',async()=>{if(!await askUser('Copies used to rewind these folders are deleted for good. Your projects are not touched.\n'+old.slice(0,12).map(o=>o.cwd+' · '+mb(o.size)).join('\n')+(old.length>12?'\n… and '+(old.length-12)+' more':''),'Delete old copies?','Delete'))return;const r=await call({action:'clear',ids:old.map(o=>o.id)});toast(r.error||mb(r.freed)+' freed.');s.closest('dialog').close()})]:[]));const bin=(what,name,text,ask,size)=>size>5e7&&line(null,name,mb(size)+' · '+text,btn('Clear',async()=>{if(!await askUser(ask,'Clear '+mb(size)+'?','Clear'))return;const r=await call({action:'clean',what});toast(r.error||mb(r.freed)+' freed.');s.closest('dialog').close();checkup()}));
      bin('wall','Wallpaper copies','lighter copies of wallpapers you do not use now','Orbitry makes a lighter copy again when you choose one of these wallpapers. That takes a few minutes. Your own videos are not touched.',sp.idleWall);
      bin('browser','Old browser data','from a version before the Display tab','Orbitry does not use this folder any more. It can hold sign-ins of the old browser. The Display tab keeps its own.',sp.oldBrowser);
      line(true,'Other space','Chats '+mb(sp.chats)+' · pictures '+mb(sp.pictures)+' · wallpapers '+mb(sp.wallpapers))}
  }
  async function report(){
    const s=dialog('Report a problem'),h=await call({action:'health'}),f=el('form','plAdd col'),a=el('textarea'),b=el('textarea');a.rows=4;a.placeholder='What did you do, and what went wrong?';b.rows=8;b.value='Orbitry '+h.version+'\nWindows '+h.windows+(h.error?'\n\nLast errors:\n'+h.error.text:'');b.setAttribute('aria-label','Details that go with it');
    s.append(el('p','plNote','Nothing is sent by itself. Names, emails and keys are taken out where Orbitry finds them. Read it before you share it: a report on GitHub is public.'),f);
    const text=()=>a.value.trim()+'\n\n---\n'+b.value.trim(),bar=el('div','plBar');bar.append(btn('Copy',()=>navigator.clipboard.writeText(text()).then(()=>toast('Copied.'))),btn('Open on GitHub',async()=>{if(!a.value.trim())return a.focus();const g=await call({action:'check'},'/orbitry-github'),repo=/^[\w.-]+\/[\w.-]+$/.test(g.repo||'')?g.repo:'';if(!repo)return toast(g.error||'Could not reach GitHub.');post('/openext',{target:'https://github.com/'+repo+'/issues/new?title='+encodeURIComponent(P.oneLine(a.value,80))+'&body='+encodeURIComponent(text().slice(0,5000))})},'btn go'));
    f.append(a,b,bar);f.onsubmit=e=>e.preventDefault();a.focus();
  }
  async function versions(){
    const s=dialog('Orbitry versions');s.append(el('p','plNote','Looking on GitHub…'));const d=await call({action:'releases'},'/orbitry-github');s.replaceChildren();if(d.error)return s.append(el('p','plNote',d.error));
    s.append(el('p','plNote','You have '+d.version+'. Going back keeps your chats and settings. Only versions published by the owner are listed, and nothing is installed unless you choose it here.'));
    for(const r of d.list)row(s,r.version+(r.test?' · test version':''),when(r.time)+(r.version===d.version?' · installed':''),...(r.version===d.version||d.source?[]:[btn(r.newer?'Install':'Go back to this',async()=>{if(!await askUser('Orbitry closes and version '+r.version+' is installed.'+(r.test?' Test versions can have problems.':''),r.newer?'Install '+r.version+'?':'Go back to '+r.version+'?',r.newer?'Install':'Go back'))return;toast('Downloading…');const x=await call({action:'installVersion',version:r.version},'/orbitry-github');toast(x.error||'Setup is starting.')})]));
    if(d.source)s.append(el('p','plNote','This is the folder Orbitry is built from, so it is not replaced from here.'));
  }
  async function news(always){
    const d=await call({action:'news'});if(d.error||!d.items?.length)return;const seen=localStorage.orbitryNews;
    if(!always){if(d.for!==d.version||seen===d.version)return;localStorage.orbitryNews=d.version;if(window.orbitryTabs.tabs().some(t=>t.msgs.length))toast('Orbitry '+d.version+' is here. Tools, Orbitry, What is new shows the changes.');return}
    const s=dialog('What is new in '+d.for),u=el('ul','plNews');for(const i of d.items)u.append(el('li','',i));s.append(u);
  }
  P.groups[1].items.push(['safety','Safety net','undo risky commands',safety],['backup','Backup','chats, memory and settings',backup],['checkup','Check-up','find and fix problems',checkup],['report','Report a problem','nothing is sent by itself',report],['versions','Orbitry versions','test versions, or go back',versions],['news','What is new','in this version',()=>news(true)]);
  Object.assign(P,{care:{safety,backup,checkup,report,versions,news}});
  const t=setInterval(()=>{if(TOKEN&&window.orbitryTabs){clearInterval(t);setTimeout(()=>news(),4000)}},500);
})();
