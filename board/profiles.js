// Profiles: agents the user sets up. Each has a name, a model from any provider, and its own instructions.
// Saved on this PC in board/profiles.json; tabs.js lists them and uses them as chat members.
(()=>{
  let list=[],loaded=false,changed=()=>{};
  const dlg=document.createElement('dialog');dlg.id='profileDlg';dlg.setAttribute('aria-labelledby','prTitle');
  dlg.innerHTML='<form method="dialog"><h2 id="prTitle"></h2><label>Name<input class="prName" maxlength="40" required spellcheck="false" autocomplete="off" placeholder="e.g. Code reviewer"></label>'+
    '<fieldset><legend>Provider</legend><div class="prSeg"><button type="button" data-p="claude">Claude</button><button type="button" data-p="codex">Codex</button><button type="button" data-p="local">Local</button><button type="button" data-p="cloud">Connected</button></div></fieldset>'+
    '<label>Model<select class="prModel" aria-label="Model"></select></label><p class="prNote"></p>'+
    '<label>Instructions<textarea class="prText" rows="6" maxlength="6000" spellcheck="true" writingsuggestions="false" data-gramm="false" placeholder="How it should work, what it is good at, what to avoid. Optional."></textarea></label>'+
    '<p class="prErr" role="alert" hidden></p><footer><button type="button" class="prDel">Delete</button><span class="sp"></span><button type="button" class="prCancel">Cancel</button><button type="submit" class="primary">Save</button></footer></form>';
  document.body.append(dlg);
  const q=s=>$(s,dlg),sel=q('.prModel');let now=null,provider='claude',getChoices=()=>[];
  const err=t=>{q('.prErr').textContent=t||'';q('.prErr').hidden=!t};
  async function call(body){const r=await post('/team',body),d=await r.json().catch(()=>({}));if(!r.ok||!d.profiles)throw Error(d.error||'Tandem did not answer.');list=d.profiles;loaded=true;return d}
  const options=()=>{
    const out=getChoices().filter(c=>c.provider===provider);
    // Keep a model that is not running right now selectable.
    if(now?.provider===provider&&!out.some(c=>c.kind===now.kind&&c.model===now.model))out.unshift({kind:now.kind,provider,model:now.model,label:now.modelName||now.model,hint:'not available now'});
    return out;
  };
  function paint(){
    for(const b of $$('.prSeg button',dlg)){b.setAttribute('aria-pressed',String(b.dataset.p===provider));b.hidden=b.dataset.p==='claude'&&claudeOff()&&provider!=='claude'}
    const all=options(),keep=sel.value;sel.replaceChildren(...all.map(c=>new Option(c.kind==='agent'?c.label+' agent · tools, files':c.label+(c.hint?' · '+c.hint:''),c.kind+'|'+c.model)));
    const want=now?.provider===provider?now.kind+'|'+now.model:keep;sel.value=want;if(sel.selectedIndex<0)sel.selectedIndex=0;
    sel.disabled=!all.length;
    q('.prNote').textContent=!all.length&&provider==='cloud'?'Nothing is connected yet. Use Connect an AI at the bottom left.':provider==='cloud'?'Connected AIs can chat but cannot open files, so they cannot take a team role.':!all.length?'No local model is running. Turn one on in Local models, then come back.':provider==='local'&&all.length&&!all.some(c=>c.model.startsWith('local:'))?'These models can chat but cannot open files, so they cannot take a team role.':'';
  }
  q('.prSeg').onclick=e=>{const p=e.target.closest('[data-p]')?.dataset.p;if(p){provider=p;paint()}};
  q('.prCancel').onclick=()=>dlg.close();
  q('.prDel').onclick=async()=>{
    const p=now;if(!p||!await askUser('Delete the profile "'+p.name+'"? Chats that use it keep its model, without the instructions.','Delete this profile?','Delete'))return;
    try{await call({action:'profile-delete',id:p.id});dlg.close();changed(p.id)}catch(e){err('Could not delete: '+e.message)}
  };
  q('form').onsubmit=async e=>{
    e.preventDefault();const c=options()[sel.selectedIndex],name=q('.prName').value.trim(),go=q('.primary');
    if(!name)return err('Give the profile a name.');if(!c)return err('Choose a model first.');
    if(list.some(p=>p.id!==now?.id&&p.name.toLowerCase()===name.toLowerCase()))return err('Another profile already has that name.');
    go.disabled=true;err('');
    try{const d=await call({action:'profile-save',profile:{id:now?.id,name,kind:c.kind,provider,model:c.model,modelName:c.label,instructions:q('.prText').value.trim()}});dlg.close();changed(d.id)}
    catch(x){err('Could not save: '+x.message)}finally{go.disabled=false}
  };
  window.tandemProfiles={
    get list(){return list},get loaded(){return loaded},get:id=>list.find(p=>'p:'+p.id===id),
    set onchange(f){changed=f},
    load:()=>call({action:'profiles'}).then(()=>changed(''),()=>{}),
    edit(p,choices){now=p||null;getChoices=choices;provider=p?.provider||(claudeOff()?'codex':'claude');err('');
      q('h2').textContent=p?'Edit profile':'New profile';q('.prName').value=p?.name||'';q('.prText').value=p?.instructions||'';q('.prDel').hidden=!p;sel.replaceChildren();paint();dlg.showModal();q('.prName').focus()},
    refresh:()=>dlg.open&&paint()
  };
})();
