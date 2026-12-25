// Subagents of any model: a card inside the reply that started them, and a panel on the right with each one's own chat. (subs.mjs)
(()=>{
  const box=document.createElement('aside');box.id='helperBox';box.hidden=true;box.setAttribute('aria-label','Subagents');document.body.append(box);
  const list=new Map(),hidden=new Set(),wait=new Set();let open='',folded=false;
  const nm=k=>(window.NAMES&&NAMES[k])||k,md2=s=>typeof md==='function'?md(s):esc(s);
  const plain=(s,n)=>s.replace(/[*`#]+/g,'').replace(/\s+/g,' ').trim().slice(0,n);
  const ago=ms=>{const s=Math.max(0,Math.round(ms/1000));return s<60?s+'s':Math.floor(s/60)+'m '+(s%60)+'s'};
  const title=h=>h.name||(h.target!==h.from?nm(h.target):String(h.prompt||'').split('\n')[0].slice(0,80))||'Subagent';
  const SAY={running:'Working',done:'Done',stopped:'Cancelled',failed:'Failed'};
  const took=h=>ago((h.end||Date.now())-h.start),state=h=>SAY[h.state]+' · '+took(h);
  const canStop=h=>h.state==='running'&&(h.can||!h.native);
  const cancel=h=>canStop(h)?`<button type="button" class="hlpStop" data-id="${esc(h.id)}"${wait.has(h.id)?' disabled':''}>${wait.has(h.id)?'Cancelling…':'Cancel'}</button>`:'';
  const line=x=>x.tool?`<div class="hlpStep ${x.ok===undefined?'live':x.ok?'':'bad'}"><b>${esc(x.tool)}</b><span title="${esc(x.text||'')}">${esc(x.text||'')}</span></div>`:'';
  // The card in the chat: who, how long, and the last few things it did.
  function card(h){
    const last=(h.log||[]).slice(-3).map(x=>x.tool?line(x):`<p class="hlpSay">${esc(plain(x.say,200))}</p>`).join('');
    const body=h.state==='running'?last||'<p class="hlpSay">Starting…</p>':h.result?`<p class="hlpSay">${esc(plain(h.result,280))}</p>`:last;
    return `<section class="hlpCard ${h.state}" data-id="${esc(h.id)}"><header><span class="hlpTag">Subagent</span><b title="${esc(title(h))}">${esc(title(h))}</b><small class="hlpState">${state(h)}</small>${cancel(h)}<button type="button" class="hlpOpen" data-id="${esc(h.id)}">Open chat</button></header><div class="hlpNow">${body}</div></section>`;
  }
  // The chats keep their own copy, so old ones can still be opened later.
  const known=new Map(),find=id=>list.get(id)||known.get(id);
  function paint(el,subs=[]){
    for(const h of subs)known.set(h.id,h);
    const html=subs.map(h=>card(list.get(h.id)||h)).join('');el.hidden=!html;if(el.html===html)return;el.html=html;el.innerHTML=html;
  }
  function chat(h){
    const say=h.log||[],end=h.result&&!say.some(x=>x.say?.trim()===h.result.trim());
    return `<header><button type="button" class="hlpBack">← All</button><b title="${esc(title(h))}">${esc(title(h))}</b>${cancel(h)}<button type="button" class="hlpClose" aria-label="Close">×</button></header>`+
      `<small class="hlpState ${h.state}">${esc(nm(h.from))} · ${state(h)}</small><div class="hlpChat">`+
      (h.prompt?`<div class="hlpAsk">${esc(h.prompt)}</div>`:'')+say.map(x=>x.tool?line(x):`<div class="md">${md2(x.say)}</div>`).join('')+
      (end?`<div class="md">${md2(h.result)}</div>`:'')+(h.state==='running'?'<p class="hlpSay hlpLive">Working…</p>':!say.length&&!h.result?'<p class="hlpSay">This one shared nothing about its work.</p>':'')+'</div>';
  }
  function draw(){
    const h=open&&find(open),rows=[...list.values()].filter(h=>!hidden.has(h.id)).sort((a,b)=>b.start-a.start);
    box.classList.toggle('chatting',!!h);box.hidden=!h&&!rows.length;if(box.hidden)return box.replaceChildren();
    if(h){const old=box.querySelector('.hlpChat'),at=old&&box.shown===h.id?old.scrollHeight-old.scrollTop-old.clientHeight<40?-1:old.scrollTop:-1;
      box.innerHTML=chat(h);box.shown=h.id;const c=box.querySelector('.hlpChat');c.scrollTop=at<0?c.scrollHeight:at;return}
    box.shown='';const live=rows.filter(h=>h.state==='running').length;
    box.innerHTML=`<header><button type="button" class="hlpFold" aria-expanded="${!folded}"><b>Subagents</b> <small>${live?live+' working':'all finished'}</small></button>${live<rows.length?'<button type="button" class="hlpClear">Clear</button>':''}</header>`+
      (folded?'':rows.map(h=>`<div class="hlp ${h.state}"><button type="button" class="hlpOpen" data-id="${esc(h.id)}"><b>${esc(title(h))}</b><small class="hlpState">${esc(nm(h.from))} · ${state(h)}</small></button>${cancel(h)}</div>`).join(''));
  }
  async function stop(id){
    wait.add(id);redraw();
    try{const d=await(await post('/helpers',{stop:id})).json();if(!d.ok)toast(d.error||'It could not be cancelled. Stop the whole reply instead.')}catch{toast('Could not cancel the subagent.')}
    setTimeout(()=>{wait.delete(id);redraw()},4000);
  }
  const redraw=()=>{draw();for(const el of document.querySelectorAll('.hlpList'))if(el.subs)paint(el,el.subs)};
  document.addEventListener('click',e=>{
    const b=e.target.closest?.('.hlpStop,.hlpOpen,.hlpBack,.hlpClose,.hlpClear,.hlpFold');if(!b)return;
    if(b.matches('.hlpStop'))return stop(b.dataset.id);
    if(b.matches('.hlpOpen'))open=b.dataset.id;
    else if(b.matches('.hlpBack'))open='';
    else if(b.matches('.hlpClose')){open='';folded=true}
    else if(b.matches('.hlpFold'))folded=!folded;
    else for(const h of list.values())if(h.state!=='running')hidden.add(h.id);
    draw();
  });
  // Only the clocks move every second, so nothing you read or select is redrawn away.
  setInterval(()=>{for(const el of document.querySelectorAll('.hlpCard.running,#helperBox .hlp.running,#helperBox.chatting')){
    const h=find(el===box?open:el.dataset.id||el.querySelector('.hlpOpen')?.dataset.id),s=el.querySelector('.hlpState');if(h?.state==='running'&&s)s.textContent=(el.matches('.hlpCard')?'':nm(h.from)+' · ')+state(h)}},1000);
  addEventListener('orbitry',e=>{const d=e.detail;
    if(d.t==='helper'){list.set(d.helper.id,d.helper);if(d.helper.state!=='running')wait.delete(d.helper.id);draw()}
    else if(d.t==='snapshot')load();
  });
  function load(){post('/helpers',{}).then(r=>r.json()).then(r=>{if(!Array.isArray(r.helpers))return;for(const h of r.helpers)list.set(h.id,h);draw()}).catch(()=>{})}
  window.orbitrySubs={since:(who,from,to=Infinity)=>[...list.values()].filter(h=>h.from===who&&h.start>=from&&h.start<to).sort((a,b)=>a.start-b.start),paint(el,subs){el.subs=subs;paint(el,subs)}};
})();
