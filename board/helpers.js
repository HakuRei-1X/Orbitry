// Helpers panel: every helper agent one AI asked from another, live, with Stop. Works for any model that gets ask_agent.
(()=>{
  const box=document.createElement('aside');box.id='helperBox';box.hidden=true;box.setAttribute('aria-live','polite');document.body.append(box);
  const list=new Map(),hidden=new Set();
  const nm=k=>(window.NAMES&&NAMES[k])||k;
  const ago=ms=>{const s=Math.max(0,Math.round(ms/1000));return s<60?s+'s':Math.floor(s/60)+'m '+(s%60)+'s'};
  function draw(){
    const rows=[...list.values()].filter(h=>!hidden.has(h.id)).sort((a,b)=>b.start-a.start);
    box.hidden=!rows.length;if(!rows.length){box.innerHTML='';return}
    const live=rows.filter(h=>h.state==='running').length;
    box.innerHTML=`<header><b>Subagents</b><small>${live?live+' running':'all finished'}</small><button class="hlpClear" title="Hide finished subagents">Clear</button></header>`+rows.map(h=>
      `<details class="hlp ${h.state}" data-id="${esc(h.id)}"><summary><span class="askWho">${esc(nm(h.from))}</span>${h.from===h.target?'<span class="hlpArrow">subagent</span>':`<span class="hlpArrow">→</span><span class="askWho">${esc(nm(h.target))}</span>`}`+
      `<span class="hlpQ">${esc(h.prompt)}</span><span class="hlpState">${h.state==='running'?'running '+ago(Date.now()-h.start):h.state+' · '+ago((h.end||Date.now())-h.start)}</span>`+
      (h.state==='running'&&!h.native?`<button class="hlpStop">Stop</button>`:'')+`</summary>`+
      `<div class="hlpBody"><p><i>Asked:</i> ${esc(h.prompt)}</p>${h.result?`<div class="hlpRes">${esc(h.result)}</div>`:''}</div></details>`).join('');
  }
  box.onclick=async e=>{
    if(e.target.closest('.hlpClear')){for(const h of list.values())if(h.state!=='running')hidden.add(h.id);return draw()}
    const stop=e.target.closest('.hlpStop');if(!stop)return;
    e.preventDefault();stop.disabled=true;
    try{await post('/helpers',{stop:stop.closest('.hlp').dataset.id})}catch{toast('Could not stop the subagent.')}
  };
  // Keep "running 1m 20s" ticking without redrawing open rows away.
  setInterval(()=>{for(const el of box.querySelectorAll('.hlp.running')){const h=list.get(el.dataset.id);const s=el.querySelector('.hlpState');if(h&&s)s.textContent='running '+ago(Date.now()-h.start)}},1000);
  addEventListener('tandem',e=>{const d=e.detail;
    if(d.t==='helper'){list.set(d.helper.id,d.helper);const open=[...box.querySelectorAll('.hlp[open]')].map(x=>x.dataset.id);draw();for(const id of open)box.querySelector(`.hlp[data-id="${CSS.escape(id)}"]`)?.setAttribute('open','')}
    else if(d.t==='snapshot')load();
  });
  function load(){post('/helpers',{}).then(r=>r.json()).then(r=>{if(!Array.isArray(r.helpers))return;for(const h of r.helpers)list.set(h.id,h);draw()}).catch(()=>{})}
})();
