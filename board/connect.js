// Connect an AI: add your own API key for a cloud AI. The key goes to Tandem on this PC, which encrypts it; it never comes back here.
(()=>{
  let list=[],changed=()=>{},open='',busy=false;
  const dlg=document.createElement('dialog');dlg.id='connectDlg';dlg.setAttribute('aria-labelledby','cnTitle');
  dlg.innerHTML='<header><h2 id="cnTitle">Connect an AI</h2><button type="button" class="cnClose" aria-label="Close"><svg class="xIcon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></header>'+
    '<p class="cnLead">Use your own API key. The provider bills your account, and messages you send to that AI go to its company. In a group chat it also reads the other replies.</p>'+
    '<div class="cnList"></div><p class="cnFoot">Keys are encrypted for your Windows account and stay on this PC.</p>';
  document.body.append(dlg);
  const box=$('.cnList',dlg);
  async function call(body){const r=await post('/connect',body),d=await r.json().catch(()=>({}));if(!d.providers)throw Error(d.error||'Tandem did not answer.');list=d.providers}
  const badge=p=>window.tandemAI?.badge({provider:'cloud',model:p.id+':'})||'<i class="xDot"></i>';
  function paint(error=''){
    box.replaceChildren(...list.map(p=>{
      const row=document.createElement('section');row.dataset.id=p.id;const on=open===p.id;
      row.innerHTML='<button type="button" class="cnRow" aria-expanded="'+on+'">'+badge(p)+'<span><b></b><small></small></span><em></em></button>';
      $('b',row).textContent=p.name;$('small',row).textContent=p.maker;
      const em=$('em',row);em.textContent=p.connected?'Connected · '+p.models.length+(p.models.length===1?' model':' models'):'Connect';em.dataset.on=p.connected;
      $('.cnRow',row).onclick=()=>{if(busy)return;open=on?'':p.id;paint();$('input',box)?.focus()};
      if(on){
        const f=document.createElement('form');f.autocomplete='off';
        f.innerHTML='<label>API key<input type="password" autocomplete="new-password" spellcheck="false" maxlength="500"></label>'+(p.regions?'<label>'+(p.id==='glm'?'Plan':'Region')+'<select></select></label>':'')+
          '<p class="cnErr" role="alert" hidden></p><div class="cnActs"><a target="_blank" rel="noreferrer">Get a key</a><span class="sp"></span>'+(p.connected?'<button type="button" class="cnOff">Disconnect</button>':'')+'<button type="submit" class="primary"></button></div>';
        const key=$('input',f),sel=$('select',f),go=$('.primary',f),err=$('.cnErr',f);
        key.placeholder=p.connected?'Saved. Paste a new key to replace it':'Paste your '+p.name+' key';$('a',f).href=p.keys;$('a',f).onclick=()=>dlg.close(); // The page opens inside Tandem, under this dialog.
        go.textContent=p.connected?'Test and update':'Test and connect';
        if(sel){for(const [v,l] of p.regions)sel.add(new Option(l,v));sel.value=p.region||p.regions[0][0]}
        if(p.id==='sonar'){const n=document.createElement('p');n.className='cnNote';n.textContent='Testing sends one very short message, which Perplexity may charge for.';err.before(n)}
        if(error){err.textContent=error;err.hidden=false}
        f.onsubmit=async e=>{
          e.preventDefault();if(busy)return;busy=true;go.disabled=true;go.textContent='Testing…';err.hidden=true;
          try{await call({action:'save',id:p.id,key:key.value,region:sel?.value});key.value='';open='';paint();changed();toast(p.name+' is connected. Find it under + Model.')}
          catch(x){err.textContent=x.message;err.hidden=false;go.disabled=false;go.textContent=p.connected?'Test and update':'Test and connect';key.focus()}
          finally{busy=false}
        };
        const off=$('.cnOff',f);if(off)off.onclick=async()=>{
          if(busy||!await askUser('Disconnect '+p.name+'? Its key is deleted from this PC. Chats stay, but '+p.name+' cannot answer in them.','Disconnect '+p.name+'?','Disconnect'))return;
          try{await call({action:'remove',id:p.id});open='';paint();changed()}catch(x){paint(x.message)}
        };
        row.append(f);
      }
      return row;
    }));
  }
  $('.cnClose',dlg).onclick=()=>dlg.close();
  dlg.onclose=()=>{open='';box.replaceChildren()}; // Leaves no typed key behind.
  window.tandemConnect={
    // Members for the picker: provider "cloud", model "<connection>:<model id>".
    get models(){return list.filter(p=>p.connected).flatMap(p=>p.models.map(id=>({id:'cloud|'+p.id+':'+id,kind:'model',provider:'cloud',model:p.id+':'+id,label:id.split('/').pop(),hint:p.name})))},
    name:model=>list.find(p=>p.id===String(model).split(':')[0])?.name||'Cloud',
    set onchange(f){changed=f},load:()=>call({action:'list'}).then(()=>changed(),()=>{}),
    async show(){try{await call({action:'list'})}catch(e){return toast(e.message)}open='';paint();dlg.showModal()}
  };
})();
