// Profiles: agents the user sets up. Each has a name, a model from any provider, and its own instructions.
// Saved on this PC in board/profiles.json; tabs.js lists them and uses them as chat members.
(()=>{
  let list=[],loaded=false,changed=()=>{};
  const dlg=document.createElement('dialog');dlg.id='profileDlg';dlg.setAttribute('aria-labelledby','prTitle');
  dlg.innerHTML='<form method="dialog"><h2 id="prTitle"></h2><label>Name<input class="prName" maxlength="40" required spellcheck="false" autocomplete="off" placeholder="e.g. Code reviewer"></label>'+
    '<fieldset><legend>Provider</legend><div class="prSeg"><button type="button" data-p="claude">Claude</button><button type="button" data-p="codex">Codex</button><button type="button" data-p="local">Local</button><button type="button" data-p="cloud">Connected</button></div></fieldset>'+
    '<label>Model<select class="prModel" aria-label="Model"></select></label><p class="prNote"></p>'+
    '<label>Instructions<textarea class="prText" rows="6" maxlength="6000" spellcheck="true" writingsuggestions="false" data-gramm="false" placeholder="How it should work, what it is good at, what to avoid. Optional."></textarea></label>'+
    '<fieldset><legend>Character card</legend><div class="prCardRow"><button type="button" class="prCardPick">Import from file…</button><input type="file" class="prCardFile" accept=".json,.png" hidden></div>'+
    '<p class="prCardInfo" hidden><b></b><button type="button" class="prCardClear">Remove</button></p></fieldset>'+
    '<p class="prErr" role="alert" hidden></p><footer><button type="button" class="prDel">Delete</button><span class="sp"></span><button type="button" class="prCancel">Cancel</button><button type="submit" class="primary">Save</button></footer></form>';
  document.body.append(dlg);
  const q=s=>$(s,dlg),sel=q('.prModel');let now=null,provider='claude',getChoices=()=>[],cardNow=null;
  const err=t=>{q('.prErr').textContent=t||'';q('.prErr').hidden=!t};
  // Card fields kept from a SillyTavern card; caps match the server.
  const cardCap={name:80,description:4000,personality:2000,scenario:1500,mes_example:3000};
  function normCard(d){
    if(!d||typeof d!=='object')return null;
    const s=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
    const o={};for(const k in cardCap){const v=s(d[k],cardCap[k]);if(v)o[k]=v}
    return o.description||o.personality||o.scenario||o.mes_example?o:null;
  }
  function cardFromJson(txt){
    let j;try{j=JSON.parse(txt)}catch{return null}
    return normCard(j&&j.data&&typeof j.data==='object'?j.data:j); // v2 cards wrap the card in data
  }
  // PNG cards carry the JSON in a tEXt chunk named chara.
  async function cardFromPng(buf){
    const u=new Uint8Array(buf),td=new TextDecoder();let i=8;
    while(i+8<=u.length){
      const len=((u[i]<<24|u[i+1]<<16|u[i+2]<<8|u[i+3])>>>0),type=td.decode(u.slice(i+4,i+8));i+=8;
      if(len+4>u.length-i)break;
      if(type==='tEXt'){
        let z=i;while(z<i+len&&u[z])z++;
        if(len>=6&&td.decode(u.slice(i,i+5))==='chara'&&u[i+5]===0){
          // The chunk holds the card as base64 JSON.
          let json='';try{const bin=atob(td.decode(u.slice(z+1,i+len)));json=new TextDecoder().decode(Uint8Array.from(bin,c=>c.charCodeAt(0)))}catch{}
          const c=cardFromJson(json);if(c)return c
        }
      }
      else if(type==='IEND')break;
      i+=len+4;
    }
    return null;
  }
  function setCard(c){
    cardNow=c;const info=q('.prCardInfo');info.hidden=!c;
    if(c)$('b',info).textContent=(c.name||'Character')+' · '+Object.keys(c).filter(k=>k!=='name').join(', ');
  }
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
  q('.prCardPick').onclick=()=>q('.prCardFile').click();
  q('.prCardClear').onclick=()=>setCard(null);
  q('.prCardFile').onchange=async e=>{
    const f=e.target.files?.[0];e.target.value='';if(!f)return;
    if(f.size>8e6)return err('That card file is too large.');
    let card=null;
    try{card=/\.png$/i.test(f.name)?await cardFromPng(await f.arrayBuffer()):cardFromJson(await f.text())}catch{}
    if(!card)return err('No character card found in that file.');
    setCard(card);
    if(!q('.prName').value.trim()&&card.name)q('.prName').value=card.name.slice(0,40);
  };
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
    try{const d=await call({action:'profile-save',profile:{id:now?.id,name,kind:c.kind,provider,model:c.model,modelName:c.label,instructions:q('.prText').value.trim(),...(cardNow?{card:cardNow}:{})}});dlg.close();changed(d.id)}
    catch(x){err('Could not save: '+x.message)}finally{go.disabled=false}
  };
  window.tandemProfiles={
    get list(){return list},get loaded(){return loaded},get:id=>list.find(p=>'p:'+p.id===id),
    set onchange(f){changed=f},
    load:()=>call({action:'profiles'}).then(()=>changed(''),()=>{}),
    edit(p,choices){now=p||null;getChoices=choices;provider=p?.provider||(claudeOff()?'codex':'claude');err('');
      q('h2').textContent=p?'Edit profile':'New profile';q('.prName').value=p?.name||'';q('.prText').value=p?.instructions||'';setCard(p?.card||null);q('.prDel').hidden=!p;sel.replaceChildren();paint();dlg.showModal();q('.prName').focus()},
    refresh:()=>dlg.open&&paint()
  };
})();
