// Team setup for Chats: who plans, who builds, who checks. Any model that can use files can take any role.
// window.teamDialog({choices,team,folder}) resolves to {planner,builders,auditor,fixes,approve} or null when cancelled.
(()=>{
  const MAX_BUILDERS=4,MAX_TEXT=6000;
  const ROLES=[
    {id:'planner',name:'Orchestrator',does:'Plans the work and guides the workers. Does not edit files.'},
    {id:'builder',name:'Workers',does:'Write the code. Tasks with separate files run at the same time.'},
    {id:'auditor',name:'Auditor',does:'Checks the result and sends back fixes. Does not edit files.'}
  ];
  const dlg=document.createElement('dialog');dlg.id='teamDlg';dlg.setAttribute('aria-labelledby','teamTitle');
  dlg.innerHTML='<form method="dialog"><h2 id="teamTitle">Team</h2><p class="tdLead">Choose a profile or model for each role.</p><div class="tdFolder"><span>Project folder</span><code></code></div>'+
    '<div class="tdChain">'+ROLES.map(r=>`<section data-role="${r.id}"><div class="tdNode" aria-hidden="true"></div><div class="tdBody"><h3>${r.name}</h3><p>${r.does}</p><div class="tdSlots"></div>`+
      (r.id==='builder'?'<button type="button" class="tdAdd">+ Add worker</button><p class="tdNote" hidden>No local agents found. Turn on Tandem\'s engine in Local models to use them as workers.</p>':'')+
      `<details><summary>Instructions<i hidden>edited</i></summary><textarea maxlength="${MAX_TEXT}" rows="6" spellcheck="true" writingsuggestions="false" data-gramm="false" aria-label="${r.name} instructions" disabled placeholder="Loading…"></textarea><div class="tdText"><small>Used in every chat with a team.</small><button type="button" class="tdReset" disabled>Reset</button></div></details></div></section>`).join('')+'</div>'+
    '<div class="tdOpts"><label>Fix rounds<select class="tdFixes" aria-label="Fix rounds">'+[0,1,2,3,4,5].map(n=>`<option value="${n}">${n}</option>`).join('')+'</select></label>'+
    '<label class="tdCheck"><input type="checkbox" class="tdApprove">Show me the plan before building</label></div>'+
    '<p class="tdErr" role="alert" hidden></p><footer><button type="button" class="tdCancel">Cancel</button><button type="submit" class="primary">Use this team</button></footer></form>';
  document.body.append(dlg);
  const sec=r=>$(`section[data-role=${r}]`,dlg),slots=r=>$('.tdSlots',sec(r)),err=$('.tdErr',dlg),add=$('.tdAdd',dlg),go=$('footer .primary',dlg);
  const fail=text=>{err.textContent=text||'';err.hidden=!text};
  let list=[],loaded={},done=null,opening=0;

  function select(value,label){
    const el=document.createElement('select');el.setAttribute('aria-label',label);let group,last=null;
    for(const c of list){
      if(c.group!==last){group=document.createElement('optgroup');group.label=last=c.group;el.append(group)}
      // The themed picker lists options without their group headings, so each one names its group.
      const o=new Option(c.label+' · '+c.group,c.id);o.title=c.hint||c.group;group.append(o);
    }
    el.value=value;if(el.selectedIndex<0)el.selectedIndex=0;
    return el;
  }
  function slot(role,value){
    const row=document.createElement('div');row.className='tdSlot';row.append(select(value,ROLES.find(r=>r.id===role).name));
    if(role==='builder'){
      const x=document.createElement('button');x.type='button';x.className='tdX';x.innerHTML='<svg class="xIcon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';x.title='Remove this worker';x.setAttribute('aria-label','Remove this worker');
      x.onclick=()=>{row.remove();count();add.focus()};row.append(x);
    }
    slots(role).append(row);
  }
  function count(){
    const rows=$$('.tdSlot',slots('builder'));
    for(const r of rows)$('.tdX',r).hidden=rows.length<2;
    add.hidden=rows.length>=MAX_BUILDERS;
  }
  add.onclick=()=>{
    const used=new Set($$('select',slots('builder')).map(s=>s.value));
    const next=list.find(c=>c.group==='Local agents'&&!used.has(c.id))||list.find(c=>!used.has(c.id))||list[0];
    slot('builder',next.id);count();$('.tdSlot:last-child select',slots('builder')).focus();
  };

  function showText(role,x){
    const s=sec(role),ta=$('textarea',s);loaded[role]=x.text;ta.value=x.text;ta.disabled=false;ta.placeholder='';
    $('summary i',s).hidden=!x.custom;$('.tdReset',s).disabled=!x.custom;
  }
  async function call(body){
    const r=await post('/team',body),d=await r.json().catch(()=>({}));
    if(!r.ok||!d.roles)throw Error(d.error||'Tandem did not answer.');
    return d.roles;
  }
  async function load(turn){
    loaded={};
    for(const r of ROLES){const s=sec(r.id),ta=$('textarea',s);ta.value='';ta.disabled=true;ta.placeholder='Loading…';$('.tdReset',s).disabled=true;$('summary i',s).hidden=true;$('details',s).open=false}
    try{const roles=await call({action:'roles'});if(turn===opening)for(const r of ROLES)showText(r.id,roles[r.id])}
    catch(e){if(turn!==opening)return;for(const r of ROLES)$('textarea',sec(r.id)).placeholder='Could not load these instructions.';fail('Could not load the role instructions: '+e.message+' You can still choose the team.')}
  }
  for(const r of ROLES)$('.tdReset',sec(r.id)).onclick=async e=>{
    const b=e.currentTarget,turn=opening;b.disabled=true;fail('');
    try{const roles=await call({action:'save',role:r.id,text:''});if(turn===opening)showText(r.id,roles[r.id])}
    catch(x){if(turn===opening){b.disabled=false;fail('Could not reset the instructions: '+x.message)}}
  };

  function finish(value){const f=done;done=null;opening++;if(dlg.open)dlg.close();f?.(value)}
  $('.tdCancel',dlg).onclick=()=>finish(null);
  dlg.addEventListener('close',()=>finish(null));
  $('form',dlg).onsubmit=async e=>{
    e.preventDefault();if(go.disabled)return;
    const pick=s=>list.find(c=>c.id===s.value),seen=new Set();
    const result={planner:pick($('select',slots('planner'))),auditor:pick($('select',slots('auditor'))),
      builders:$$('select',slots('builder')).map(pick).filter(c=>c&&!seen.has(c.id)&&seen.add(c.id)),
      fixes:+$('.tdFixes',dlg).value,approve:$('.tdApprove',dlg).checked};
    if(!result.planner||!result.auditor||!result.builders.length)return fail('Choose a model for every role.');
    const turn=opening;go.disabled=true;fail('');
    try{
      for(const r of ROLES){
        const ta=$('textarea',sec(r.id));if(ta.disabled||ta.value.trim()===loaded[r.id].trim())continue;
        const roles=await call({action:'save',role:r.id,text:ta.value});if(turn!==opening)return;
        showText(r.id,roles[r.id]);
      }
      finish(result);
    }catch(x){if(turn===opening)fail('Could not save the instructions: '+x.message+' Your choices are still here.')}
    finally{go.disabled=false}
  };

  window.teamDialog=({choices=[],team=null,folder=''}={})=>{
    if(!choices.length){toast('No models that can use files are available.');return Promise.resolve(null)}
    if(done)finish(null);
    list=choices;fail('');go.disabled=false;
    const has=id=>list.some(c=>c.id===id),lead=(list.find(c=>c.group==='Agents')||list[0]).id;
    const local=list.find(c=>c.group==='Local agents'),maker=(local||list.find(c=>c.id!==lead)||list[0]).id;
    const builders=(team?.builders||[]).filter(has).slice(0,MAX_BUILDERS);
    for(const r of ROLES)slots(r.id).replaceChildren();
    slot('planner',has(team?.planner)?team.planner:lead);
    for(const id of builders.length?builders:[maker])slot('builder',id);
    slot('auditor',has(team?.auditor)?team.auditor:lead);
    count();$('.tdNote',dlg).hidden=!!local;
    $('.tdFixes',dlg).value=String(Math.min(5,Math.max(0,Number(team?.fixes??2)||0)));
    $('.tdApprove',dlg).checked=team?.approve!==false;
    const code=$('.tdFolder code',dlg);code.textContent=folder||'Not chosen yet';code.title=folder;
    return new Promise(res=>{done=res;load(++opening);dlg.showModal();$('select',dlg).focus()});
  };
})();
