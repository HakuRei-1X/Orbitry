// Cards for agent questions (buttons), plan approval, and the live to-do checklist. Works for Codex and Claude.
(()=>{
  const stack=document.createElement('div');stack.id='askStack';stack.setAttribute('aria-live','polite');document.body.append(stack);
  const todoBox=document.createElement('aside');todoBox.id='todoBox';todoBox.hidden=true;document.body.append(todoBox);
  const cards=new Map(),lists={};
  // Keep one card per visible message bar. Switching layouts preserves every draft.
  const shared=$('.composer'),bars={codex:$('#p-codex .pcomp'),claude:$('#p-claude .pcomp')};
  // Chats has its own message bar; its cards belong there while it is open.
  const chatBar=()=>document.documentElement.classList.contains('inTab')?$('#tabPage .cxComposer'):null;
  function dock(){
    const groups=new Map(),chat=chatBar();
    for(const c of cards.values()){
      const panel=bars[c.dataset.agent],bar=c.localInput?(c.localInput.form||c.localInput):chat?chat:!window.splitSuspended&&panel?.offsetWidth?panel:shared;
      if(!groups.has(bar))groups.set(bar,[]);
      groups.get(bar).push(c);
    }
    for(const [bar,group] of groups){
      const r=bar.getBoundingClientRect();
      const [c,...rest]=group;
      for(const other of rest)other.hidden=true;
      c.hidden=!r.width||!r.height;
      Object.assign(c.style,{left:r.left+'px',width:r.width+'px',bottom:innerHeight-r.top+6+'px',maxHeight:Math.max(0,Math.min(520,innerHeight*.64,r.top-12))+'px'});
      const cycle=$('.askCycle',c);cycle.hidden=!rest.length;
      cycle.textContent='Next card ('+group.length+')';
      cycle.onclick=()=>{cards.delete(c.dataset.key);cards.set(c.dataset.key,c);dock()};
    }
  }
  const size=new ResizeObserver(dock);
  for(const el of [shared,...Object.values(bars),$('.grid')])size.observe(el);
  addEventListener('resize',dock);
  window.redockAsks=dock;
  async function answer(key,body){
    const card=cards.get(key);
    if(!card||card.inert)return;
    if(card.localInput){
      if(body.skip){remove(key);return}
      const input=card.localInput;
      if(!input.isConnected||!input.offsetWidth||!input.form)return;
      if(card.replyRow&&!card.replyRow.isConnected){remove(key);return}
      if(card.side&&document.querySelector('.lduoCol[data-side="'+card.side+'"] select')?.value!==card.replyRow.querySelector('b').lastChild.textContent){remove(key);return}
      if(input.form.querySelector('.lcTray:not(:empty)')||input.value.trim()||input.disabled||input.readOnly){toast('Finish your draft first.');return}
      input.value='My answer: '+body.answers[0];
      input.dispatchEvent(new Event('input',{bubbles:true}));
      const targets=$('.lduoTargets'),previous=targets?.querySelector('[aria-pressed=true]')?.dataset.t;
      if(card.side)targets.querySelector('[data-t="'+card.side+'"]').click();
      remove(key);input.form.requestSubmit();
      if(card.side&&previous)targets.querySelector('[data-t="'+previous+'"]')?.click();
      return;
    }
    card.inert=true;
    try{
      const reply=await post('/asks',{key,...body});
      const r=await reply.json();
      if(!reply.ok)throw Error();
      if(!r.ok)toast('That question already ended.');
      else if(r.outcome==='skipped')toast('Skipped questions from '+NAMES[card.dataset.agent]+'.');
      remove(key);
    }catch{card.inert=false;toast('Could not send your response.')}
  }
  function remove(key){cards.get(key)?.remove();cards.delete(key);dock()}
  function addAsk(v){
    if(cards.has(v.key))return;
    const c=document.createElement('section');c.className='askCard '+v.kind;c.dataset.agent=v.agent;c.dataset.key=v.key;cards.set(v.key,c);
    c.localInput=v.input;c.side=v.side;c.replyRow=v.row;
    const who=`<span class="askWho">${esc(v.model||NAMES[v.agent]||v.agent)}</span>`;
    if(v.kind==='plan'){
      c.innerHTML=`<header>${who}<b>${esc(v.title)}</b><small>wants approval before changing anything</small></header>
        <div class="askPlan">${md(v.plan)}</div>
        <textarea placeholder="What should change? (optional)" rows="2"></textarea>
        <footer><button class="askNo">Change plan</button><button class="askGo">Approve</button></footer>`;
      $('.askGo',c).onclick=()=>answer(v.key,{approve:true});
      $('.askNo',c).onclick=()=>{const t=$('textarea',c);if(!t.value.trim()){t.focus();t.placeholder='Type what to change, then press Change plan.';return}answer(v.key,{approve:false,feedback:t.value})};
    }else{
      c.innerHTML=`<header>${who}<b></b><small></small></header><div class="askPrompt"></div><div class="askBody">`+
        v.questions.map((q,i)=>`<fieldset data-q="${i}" data-multi="${q.multi?1:''}"><legend hidden>${esc(q.question)}</legend>`+
          q.options.map(o=>`<button type="button" class="askOpt" aria-pressed="false"><span>${esc(o.label)}</span>${o.description?`<small>${esc(o.description)}</small>`:''}</button>`).join('')+
          `<input class="askOther" placeholder="Other: type your own answer"></fieldset>`).join('')+
        `</div><footer><button class="askNo">Skip</button><button class="askBack">Back</button><button class="askGo" disabled>Send</button></footer>`;
      const go=$('.askGo',c),sets=$$('fieldset',c);
      const value=f=>{const other=$('.askOther',f).value.trim();const picked=$$('.askOpt[aria-pressed=true] span',f).map(s=>s.textContent);return [...picked,other].filter(Boolean).join(', ')};
      let page=0;
      const check=()=>{go.disabled=!value(sets[page])};
      function show(i){
        page=i;$('.askPrompt',c).textContent=v.questions[i].question;
        sets.forEach((f,j)=>f.hidden=j!==i);
        $('header b',c).textContent=sets.length===1?'Question':`Question ${i+1} of ${sets.length}`;
        $('header small',c).textContent=sets[i].dataset.multi?'Select all that apply':'';
        $('.askBack',c).hidden=!i;
        go.textContent=i===sets.length-1?'Send':'Next';
        $('.askBody',c).scrollTop=0;check();
      }
      for(const f of sets){
        const other=$('.askOther',f);
        const clearOptions=()=>{for(const x of $$('.askOpt',f))x.setAttribute('aria-pressed','false')};
        f.onclick=e=>{const b=e.target.closest('.askOpt');if(!b)return;
          const pick=b.getAttribute('aria-pressed')!=='true';
          if(!f.dataset.multi){clearOptions();other.value=''}
          b.setAttribute('aria-pressed',String(pick));check();
        };
        other.oninput=()=>{if(!f.dataset.multi&&other.value.trim())clearOptions();check()};
        other.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!e.repeat&&!go.disabled)go.click()};
      }
      $('.askBack',c).onclick=()=>show(page-1);
      go.onclick=()=>page<sets.length-1?show(page+1):answer(v.key,{answers:sets.map(value)});
      const skip=$('.askNo',c);
      if(sets.length>1)skip.textContent='Skip all';
      skip.onclick=()=>answer(v.key,{skip:true});
      show(0);
    }
    const cycle=document.createElement('button');cycle.className='askCycle';$('header',c).append(cycle);
    stack.append(c);dock();
    if(document.hidden)toast((NAMES[v.agent]||v.agent)+' is waiting for your answer.');
  }
  window.askLocalQuestion=({text,model,input,side,row})=>{
    if(!input||!model)return;
    for(const [key,c] of cards)if(c.localInput===input&&c.side===side)remove(key);
    const match=String(text).trim().match(/^Question: *([^\r\n]{1,400})\s+(Choices|Select many): *([^\r\n]{1,600})$/i);
    if(!match)return;
    const labels=match[3].split('|').map(x=>x.trim());
    if(labels.length<2||labels.length>6||labels.some(x=>!x||x.length>100))return;
    const key='local-'+crypto.randomUUID();
    addAsk({key,agent:'local',model,input,side,row,kind:'ask',questions:[{question:match[1],multi:/many/i.test(match[2]),options:labels.map(label=>({label}))}]});
  };
  // Only process the live reply as it finishes, never an imported or restored transcript.
  const log=$('#localFeed > .lcLog'),localInput=$('#localInput');
  if(log&&localInput){
    size.observe(localInput.form);
    const clear=()=>{for(const [key,c] of cards)if(c.localInput===localInput)remove(key)};
    $('#cm-local').addEventListener('change',clear);
    new MutationObserver(records=>{
      const row=log.lastElementChild;
      if(records.some(r=>r.target===log))clear();
      if(!row||!records.some(r=>r.target===row&&r.oldValue?.split(' ').includes('working')&&!row.classList.contains('working')))return;
      const reply=row.querySelector('.md');
      if(!reply||reply.querySelector('pre,code'))return;
      const text=reply.innerText.trim().replace(/\n+/g,'\n');
      if(/^Question:/i.test(text))window.askLocalQuestion({text,row,model:row.querySelector('b')?.lastChild?.textContent,input:localInput});
    }).observe(log,{childList:true,subtree:true,attributes:true,attributeFilter:['class'],attributeOldValue:true});
  }
  // A completed split/unified reply replaces its streaming row in place.
  const duo=$('.lduoCols');
  if(duo&&localInput){
    new MutationObserver(records=>{
      for(const [key,c] of cards)if(c.side&&!c.replyRow.isConnected)remove(key);
      for(const r of records){
        const row=r.addedNodes[0],side=row?.dataset?.side;
        if(!side||r.removedNodes[0]?.dataset?.side!==side||!row.isConnected)continue;
        const reply=row.querySelector('.md');
        if(!reply||reply.querySelector('pre,code'))continue;
        window.askLocalQuestion({text:reply.innerText,model:row.querySelector('b').lastChild.textContent,input:localInput,side,row});
      }
    }).observe(duo,{childList:true,subtree:true});
    new MutationObserver(()=>{
      const paired=$('#localFeed').classList.contains('duo');
      for(const [k,c] of cards)if(c.localInput&&!!c.side!==paired)remove(k);
    }).observe($('#localFeed'),{attributes:true,attributeFilter:['class']});
  }
  function drawTodos(){
    const keys=Object.keys(lists).filter(k=>lists[k]?.length);
    todoBox.hidden=!keys.length;
    todoBox.innerHTML=keys.map(k=>{const l=lists[k],n=l.filter(t=>t.status==='done').length;
      return `<details open data-k="${k}"><summary><span class="askWho">${esc(NAMES[k]||k)}</span> ${n}/${l.length} done<button class="todoX" aria-label="Hide checklist"><svg class="xIcon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></summary><ol>`+
        l.map(t=>`<li class="${t.status}">${esc(t.text)}</li>`).join('')+'</ol></details>'}).join('');
  }
  todoBox.onclick=e=>{const x=e.target.closest('.todoX');if(!x)return;e.preventDefault();delete lists[x.closest('details').dataset.k];drawTodos()};
  let revision=0,latestLoad=0;
  addEventListener('tandem',e=>{const d=e.detail;
    if(d.t==='ask'||d.t==='askDone')revision++;
    if(d.t==='ask')addAsk(d.view);
    else if(d.t==='askDone')remove(d.key);
    else if(d.t==='todos'){lists[d.agent]=d.todos;drawTodos()}
    else if(d.t==='snapshot')load();
  });
  function load(){const before={...lists},stamp=revision,request=++latestLoad;post('/asks',{}).then(r=>r.json()).then(r=>{
    if(request!==latestLoad)return;
    if(stamp!==revision)return load();
    if(!Array.isArray(r.asks))return;
    const live=new Set(r.asks.map(v=>v.key));for(const k of [...cards.keys()])if(!live.has(k)&&!cards.get(k).localInput)remove(k);
    r.asks.forEach(addAsk);
    // A live update or chat switch can arrive while the snapshot is in flight.
    for(const agent of ['codex','claude'])if(lists[agent]===before[agent])lists[agent]=r.todos?.[agent]||[];
    drawTodos();
  }).catch(()=>{})}
})();
