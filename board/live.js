'use strict';
// Full pages over the chat (Live, Flow, Arena, App builder, Project map, Bug Hunter), and Live itself: everything that works right now, in every chat.
(()=>{
  const P=window.tandemPlus,{el,btn,oneLine}=P,T=()=>window.tandemTabs,K=()=>T().kit;
  let now=null;
  const place=()=>{if(now)now.box.style.top=Math.round($('#app .top').getBoundingClientRect().bottom+6)+'px'};
  // One page at a time. back() runs when it closes.
  function page(id,title,{back,sub}={}){
    close();const box=el('section','fullPage');box.id=id;box.setAttribute('aria-label',title);box.tabIndex=-1;
    const head=el('header'),h=el('h2','',title),note=el('small','',sub||''),acts=el('span','fpActs'),body=el('div','fpBody');head.append(h,note,el('span','sp'),acts,btn('Close',()=>close(),'btn fpClose'));box.append(head,body);
    const was=document.activeElement;document.body.append(box);now={box,back,was,id};place();box.focus({preventScroll:true});try{Display.position()}catch{}mark();return {box,body,acts,note,close,get open(){return now?.box===box}};
  }
  function close(){if(!now)return;const x=now;now=null;x.box.remove();x.back?.();try{Display.position()}catch{}mark();if(x.was?.isConnected)x.was.focus({preventScroll:true})}
  addEventListener('resize',place);
  document.addEventListener('keydown',e=>{if(e.key!=='Escape'||!now||e.defaultPrevented||document.querySelector('dialog[open],.cxMenu:not([hidden]),.pickMenu'))return;e.preventDefault();e.stopImmediatePropagation();close()},true);

  // ---------- Live ----------
  const nav=$('#viewTabs'),tab=el('button');tab.dataset.view='live';tab.innerHTML='Live<i hidden></i>';nav.insertBefore(tab,nav.querySelector('[data-view=plugins]'));
  const mark=()=>tab.setAttribute('aria-pressed',String(now?.id==='livePage'));
  nav.addEventListener('click',e=>{const v=e.target.closest('[data-view]')?.dataset.view;if(v==='live')now?.id==='livePage'?close():live();else if(v==='unified'||v==='split')close()},true);
  const span=ms=>{const s=Math.max(0,Math.round(ms/1000));return s<60?s+'s':s<3600?Math.floor(s/60)+'m '+s%60+'s':Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m'},big=n=>n>=1e6?(n/1e6).toFixed(1)+'M':n>=1000?Math.round(n/1000)+'K':String(n);
  const tokens=l=>l.reduce((n,m)=>n+(m.use?(+m.use.in||0)+(+m.use.out||0):0),0),base=p=>String(p||'').split(/[\\/]/).filter(Boolean).pop()||'No folder';
  const quietFor=m=>Date.now()-(m.heard||m.time),limit=()=>+localStorage.tandemStuck||300000,stuck=m=>m.streaming&&!m.asks?.length&&quietFor(m)>limit();
  const turnOf=t=>t.msgs.slice(t.msgs.findLastIndex(m=>m.who==='you')+1);
  function rows(){
    const out={ask:[],stuck:[],work:[],done:[]},day=new Date().setHours(0,0,0,0);
    for(const t of T().tabs()){
      const r=K().runs.get(t.id);
      if(r){const on=t.msgs.filter(m=>m.streaming),ask=!!r.gate||on.some(m=>m.asks?.length);out[ask?'ask':on.some(stuck)?'stuck':'work'].push({t,r,on})}
      else if(!t.closed){const l=t.msgs.findLast(m=>m.who!=='you'&&m.who!=='tandem'&&!m.event);if(l&&(l.end||l.time)>=day)out.done.push({t,l})}
    }
    out.done.sort((a,b)=>(b.l.end||b.l.time)-(a.l.end||a.l.time));out.done.length=Math.min(12,out.done.length);return out;
  }
  const go=(t,m)=>{close();P.show(t,m)};
  // Stop it and send the same thing again. A team goes on with what is left.
  function again(t){
    const text=t.msgs.findLast(m=>m.who==='you')?.text;K().runs.get(t.id)?.stop();let n=0;
    const wait=setInterval(()=>{if(++n>50)return clearInterval(wait);if(K().runs.has(t.id))return;clearInterval(wait);if(T().find(t.id)&&text)K().send(t,t.mode==='team'?'continue':text)},150);
  }
  function card(x,kind){
    const {t,r,on}=x,c=el('article','lvCard '+kind),h=el('header'),turn=turnOf(t),n=tokens(turn),first=Math.min(...on.map(m=>m.time),Date.now());
    const name=btn(t.name,()=>go(t,on[0]),'lvName');h.append(name,el('small','',base(t.cwd)),el('span','sp'));if(n)h.append(el('small','',big(n)+' tokens'));if(on.length)h.append(el('time','',span(Date.now()-first)));c.append(h);
    if(t.pipe?.tasks?.length){const d=t.pipe.tasks.filter(y=>y.state==='ok').length;c.append(el('p','lvStage',({plan:'Planning',wait:'The plan is ready',build:'Building',audit:'Checking'}[t.pipe.stage]||'Working')+' · '+d+' of '+t.pipe.tasks.length+' tasks done'))}
    else if(t.team?.flow?.on&&t.mode==='team'&&t.flow?.state){const l=Object.values(t.flow.state);c.append(el('p','lvStage',l.filter(s=>s==='ok').length+' of '+l.length+' roles done'))}
    for(const m of on){
      const row=el('div','lvRow'),i=el('span','lvIco'),w=el('span','lvText'),q=quietFor(m);i.innerHTML=window.tandemAI?.badge(m)||'';const s=stuck(m);
      w.append(el('b','',m.label+(m.step?.name?' · '+m.step.name:m.task?.title?' · '+oneLine(m.task.title,60):'')),el('small',s?'bad':'',m.asks?.length?'Needs your OK':(K().doing(m)||'').replace(/^is /,'').replace(/^./,a=>a.toUpperCase())+(q>20000?' · nothing new for '+span(q):'')));
      row.append(i,w,el('time','',span(Date.now()-m.time)),btn('Stop',()=>{K().stopOne(t,m);draw()},'btn'));c.append(row);
      for(const h of m.subs||[])if(!['done','stopped','failed'].includes(h.state)){const y=el('div','lvRow sub'),z=el('span','lvText');z.append(el('b','',h.name||'Subagent'),el('small','',oneLine(h.prompt,90)));y.append(z,el('time','',span(Date.now()-h.start)));c.append(y)}
    }
    if(!on.length&&!r.gate)c.append(el('p','lvStage','Getting ready…'));
    const f=el('footer');
    if(r.gate){f.append(el('span','',r.gate.flow?r.gate.flow+' is done. Go on?':'The plan is ready. Build it?'),btn(r.gate.flow?'Go on':'Build it',()=>{r.gate?.done({ok:true});setTimeout(draw,200)},'btn go'))}
    else if(kind==='ask')f.append(el('span','','A model is waiting for your answer.'),btn('Answer',()=>go(t,on.find(m=>m.asks?.length)),'btn go'));
    if(kind==='stuck')f.append(el('span','','It may be stuck.'),btn('Stop and try again',()=>{again(t);setTimeout(draw,600)},'btn go'));
    f.append(el('span','sp'),btn('Open',()=>go(t,on[0])),btn(on.length>1?'Stop all':'Stop',()=>{r.stop(true);setTimeout(draw,300)}));c.append(f);return c;
  }
  let pg=null,timer=0,sig='';
  const choice=(label,key,list,d)=>{const l=el('label','fpPick',label+' '),s=el('select','plPick');s.dataset.plain='1';for(const [v,x] of list)s.append(new Option(x,v));s.value=localStorage[key]||d;s.onchange=()=>{if(s.value===d)delete localStorage[key];else localStorage[key]=s.value;draw(true)};l.append(s);return l};
  function live(){
    pg=page('livePage','Live',{sub:'Everything that is working now, in every chat',back:()=>{clearInterval(timer);pg=null}});
    pg.acts.append(choice('Warn when silent for','tandemStuck',[['120000','2 minutes'],['300000','5 minutes'],['600000','10 minutes'],['1200000','20 minutes']],'300000'),choice('Pause a request after','tandemBudget',[['0','no limit'],['250000','250K tokens'],['500000','500K tokens'],['1000000','1M tokens'],['2000000','2M tokens'],['5000000','5M tokens']],'0'));
    draw(true);timer=setInterval(()=>{if(!document.hidden)draw()},1000);
  }
  function draw(force){
    if(!pg?.open)return;const b=pg.body,f=document.activeElement,at=b.scrollTop;
    // Not redrawn under the mouse button or while a button has the keyboard.
    if(!force&&(b.matches(':active')||f?.matches?.('#livePage .fpBody button:focus-visible')))return;
    const x=rows(),out=[];for(const [k,title] of [['ask','Needs you'],['stuck','May be stuck'],['work','Working']])if(x[k].length)out.push(el('h3','',title),...x[k].map(y=>card(y,k)));
    if(!x.ask.length&&!x.stuck.length&&!x.work.length){const e=el('div','fpEmpty');e.append(el('b','','Nothing is working right now.'),el('span','','Send a message in any chat and it shows up here.'));out.push(e)}
    if(x.done.length){out.push(el('h3','','Finished today'));const l=el('div','lvDone');for(const {t,l:m} of x.done){const r=btn('',()=>go(t,m),'lvOld');r.append(el('b','',t.name),el('span',m.error?'bad':'',m.error?m.error:oneLine(m.text,110)),el('time','',new Date(m.end||m.time).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})));l.append(r)}out.push(l)}
    b.replaceChildren(...out);b.scrollTop=at;
  }
  setInterval(()=>{if(!window.tandemTabs?.kit||document.hidden)return;const n=K().runs.size,x=[...K().runs.keys()].some(id=>{const t=T().find(id);return t&&(K().runs.get(id).gate||t.msgs.some(m=>m.streaming&&(m.asks?.length||stuck(m))))}),s=n+''+x;if(s===sig)return;sig=s;const i=$('i',tab);i.hidden=!n;i.textContent=n;i.classList.toggle('need',x)},1500);
  // Tokens one request may use, over all its replies, before the chat waits for you.
  const over=t=>{const b=+localStorage.tandemBudget||0,n=b?tokens(turnOf(t)):0;return b&&n>=b?n:0};
  window.tandemPage={open:page,close,live,over,big,span,tokens,base};
  P.groups[0].items.unshift(['live','Live','everything working now',()=>live()]);
})();
