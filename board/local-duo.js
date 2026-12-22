// Local Split and Unified views: two local models side by side, or both in one shared feed.
// Each model has its own port, so both answer at the same time. Uses the Single view's connection, budget and tools.
(()=>{
  const api=window.localMain?.duo;if(!api)return;
  const {page,form,input,state}=api;
  const SIDES=['a','b'],LIMIT=120;
  let saved={};try{saved=JSON.parse(localStorage.lcDuo||'{}')||{}}catch{}
  const S={view:['split','unified'].includes(saved.view)?saved.view:'single',
    model:{a:saved.model?.a||'',b:saved.model?.b||''},think:{a:!!saved.think?.a,b:!!saved.think?.b},
    split:{a:Array.isArray(saved.split?.a)?saved.split.a:[],b:Array.isArray(saved.split?.b)?saved.split.b:[]},
    unified:Array.isArray(saved.unified)?saved.unified:[],target:['a','b','both'].includes(saved.target)?saved.target:'both'};
  const run={a:null,b:null},queue={a:[],b:[]},follow={a:true,b:true,u:true};
  let force=false;
  function persist(){
    const clean=list=>list.filter(m=>!m.pending&&m.content).slice(-LIMIT).map(({role,content,time,model,side,stats})=>({role,content,time,model,side,stats}));
    try{localStorage.lcDuo=JSON.stringify({view:S.view,model:S.model,think:S.think,target:S.target,split:{a:clean(S.split.a),b:clean(S.split.b)},unified:clean(S.unified)})}catch{}
  }
  const name=side=>S.model[side]||'Model '+side.toUpperCase();
  const other=side=>side==='a'?'b':'a';
  const family=id=>/qwen/i.test(id)?'qwen':/deepseek/i.test(id)?'deepseek':'other';

  // ---------- layout ----------
  const views=document.createElement('div');views.className='lduoViews';views.setAttribute('role','group');views.setAttribute('aria-label','Local view');
  views.innerHTML='<button type="button" data-view="single" title="One model">Single</button><button type="button" data-view="split" title="Two models side by side">Split</button><button type="button" data-view="unified" title="Two models in one shared chat">Unified</button>';
  $('header span',page).after(views);
  const root=document.createElement('section');root.className='lduo';root.setAttribute('aria-label','Two local models');
  root.innerHTML='<div class="lduoBar"><div class="lduoTargets" role="group" aria-label="Send to"></div><span class="lduoSp"></span><button type="button" class="btn" data-duo-new>New chat</button></div><div class="lduoCols"></div>';
  state.before(root);
  const cols=$('.lduoCols',root),targets=$('.lduoTargets',root),side={};
  for(const k of SIDES){
    const col=document.createElement('div');col.className='lduoCol';col.dataset.side=k;
    col.innerHTML='<div class="lduoHead"><select class="pick" title="Local model" aria-label="Model '+k.toUpperCase()+'"></select><select class="pick" title="Thinking effort" aria-label="Thinking for model '+k.toUpperCase()+'"></select><button type="button" class="lduoCtx" title="Estimated context in use"></button><button type="button" class="btn lduoStop" hidden>Stop</button></div><div class="lcLog lduoLog" tabindex="0"></div><small class="lduoState" role="status"></small>';
    cols.append(col);
    const [pick,effort]=col.querySelectorAll('select');
    side[k]={col,pick,effort,log:$('.lduoLog',col),ctx:$('.lduoCtx',col),stop:$('.lduoStop',col),status:$('.lduoState',col)};
    pick.onchange=()=>{S.model[k]=pick.value;persist();sync()};
    effort.onchange=()=>{S.think[k]=effort.value==='think';persist()};
    side[k].stop.onclick=()=>stop(k);
    side[k].ctx.onclick=api.settings;
    const log=side[k].log;let lastTop=0;
    log.onscroll=()=>{const key=S.view==='unified'?'u':k;if(log.scrollHeight-log.scrollTop-log.clientHeight<20)follow[key]=true;else if(log.scrollTop<lastTop)follow[key]=false;lastTop=log.scrollTop};
  }
  // Unified shows one feed: column A's log holds every message, column B only keeps its header.
  const feed=()=>S.view==='unified'?S.unified:null;
  const logOf=k=>S.view==='unified'?side.a.log:side[k].log;
  $('[data-duo-new]',root).onclick=()=>{stop();if(S.view==='unified')S.unified=[];else S.split={a:[],b:[]};persist();paint()};
  targets.onclick=e=>{const t=e.target.closest('button')?.dataset.t;if(t){S.target=t;persist();sync();input.focus()}};
  views.onclick=e=>{const v=e.target.closest('button')?.dataset.view;if(v&&v!==S.view)setView(v)};
  form.addEventListener('keydown',e=>{if(e.key==='Enter')force=e.ctrlKey},true);
  form.addEventListener('submit',e=>{
    if(S.view==='single')return;
    e.preventDefault();e.stopImmediatePropagation();
    const text=input.value.trim(),now=force;force=false;
    if(!text){if(busyAny())stop();return}
    send(text,now);
  },true);

  function setView(v){
    if(v!=='single'&&api.busy)return toast('Wait for the current reply to finish.');
    if(busyAny())stop();
    S.view=v;persist();
    if(v!=='single'){
      const ids=api.ids();if(!ids.length)api.find();
      if(!S.model.a)S.model.a=api.current()||ids[0]||'';
      if(!S.model.b)S.model.b=ids.find(id=>id!==S.model.a)||S.model.a;
    }
    paint();
  }
  function busyAny(){return SIDES.some(k=>run[k]||queue[k].length)}

  // ---------- rendering ----------
  function row(m,k){
    const art=document.createElement('article'),label=document.createElement('b'),body=document.createElement('div');
    if(m.role==='assistant'){
      art.dataset.family=family(m.model);art.dataset.side=k;
      const mark=document.createElement('span');mark.setAttribute('aria-hidden','true');mark.textContent=k.toUpperCase();label.append(mark,m.model||name(k));
    }else label.textContent=window.meName?.()||'You';
    art.append(label,body);
    if(m.role==='assistant'&&m.content&&!m.pending)api.format(body,m.content);else body.textContent=m.content;
    const meta=document.createElement('div');meta.className='lcMeta';
    if(m.time){const t=document.createElement('time');t.dateTime=new Date(m.time).toISOString();t.textContent=hhmm(m.time);t.title=new Date(m.time).toLocaleString();meta.append(t)}
    if(m.stats){const s=document.createElement('span');s.textContent=m.stats;meta.append(s)}
    if(m.queued){const s=document.createElement('span');s.textContent='Queued';s.className='lduoQueued';meta.append(s)}
    const act=(label,fn,title)=>{const b=document.createElement('button');b.type='button';b.textContent=label;if(title)b.title=title;b.onclick=fn;meta.append(b)};
    act('Copy',()=>navigator.clipboard.writeText(m.content).then(()=>toast('Copied')));
    if(m.role==='user')act('Edit',()=>{input.value=m.content;input.oninput?.();input.focus()});
    else if(!m.pending){
      act('Retry',()=>retry(m,k),'Ask '+(m.model||name(k))+' again');
      const o=other(k);act('Ask '+name(o),()=>handoff(m,k),'Send this reply to '+name(o)+' for a second opinion');
    }
    art.append(meta);m.el=art;m.body=body;
    if(m.pending)art.classList.add('working'),body.className='lcStream';
    return art;
  }
  function paint(){
    const on=S.view!=='single';
    page.classList.toggle('duo',on);page.classList.toggle('duoSplit',S.view==='split');page.classList.toggle('duoUnified',S.view==='unified');
    for(const b of views.children)b.setAttribute('aria-pressed',String(b.dataset.view===S.view));
    if(!on){sync();return}
    if(S.view==='unified'){side.a.log.replaceChildren(...S.unified.map(m=>row(m,m.side)));side.b.log.replaceChildren()}
    else for(const k of SIDES)side[k].log.replaceChildren(...S.split[k].map(m=>row(m,k)));
    for(const k of SIDES){const l=logOf(k);l.scrollTop=l.scrollHeight}
    follow.a=follow.b=follow.u=true;sync();
  }
  function sync(){
    if(S.view==='single')return;
    const ids=api.ids();
    for(const k of SIDES){
      const {pick,effort,stop:st,ctx,status}=side[k],id=S.model[k];
      const list=id&&!ids.includes(id)?[id,...ids]:ids;
      pick.replaceChildren(...(list.length?list.map(v=>new Option(v,v)):[new Option('Find models','')]));pick.value=id;pick.disabled=!!run[k];
      const cfg=api.config(id),think=id&&api.thinkable(cfg);
      effort.replaceChildren(...(think?[new Option('Fast','fast'),new Option('Thinking','think')]:[new Option(id==='Hermes-3-8B'?'Fast only':'Server default','')]));
      if(think)effort.value=S.think[k]?'think':'fast';effort.disabled=!think||!!run[k];
      st.hidden=!run[k]&&!queue[k].length;st.textContent=queue[k].length?'Stop ('+(queue[k].length+(run[k]?1:0))+')':'Stop';
      const used=history(k,null).reduce((n,m)=>n+api.cost(m),0),pct=id?Math.ceil(100*used/api.cap(cfg)):0;
      ctx.textContent='~'+pct+'%';ctx.style.setProperty('--fill',Math.min(100,pct)+'%');
      ctx.title='Estimated context for '+(id||'this model')+': ~'+used.toLocaleString()+' / '+api.cap(cfg).toLocaleString()+' tokens. Older exchanges are dropped first. Click to adjust.';
      if(!status.textContent&&!id)status.textContent='Choose a model';
    }
    targets.innerHTML=['a','b','both'].map(t=>'<button type="button" data-t="'+t+'" aria-pressed="'+(S.target===t)+'">'+esc(t==='both'?'Both':name(t))+'</button>').join('');
    input.placeholder=S.target==='both'?'Message '+name('a')+' and '+name('b')+' · Ctrl+Enter sends now':'Message '+name(S.target)+' · Ctrl+Enter sends now';
    page.classList.toggle('duoBusy',busyAny());
    Picks.sync(root);
  }

  // ---------- conversation ----------
  // The history one model sees. In Unified, the other model's replies reach it as part of the next user message.
  function history(k,until){
    if(S.view!=='unified'){const list=S.split[k],end=until?list.indexOf(until):list.length;return pairs(list.slice(0,end<0?list.length:end).filter(m=>!m.pending&&!m.failed).map(m=>({role:m.role,content:m.content})))}
    const end=until?S.unified.indexOf(until):S.unified.length,out=[];let carry=[];
    for(const m of S.unified.slice(0,end<0?S.unified.length:end)){
      if(m.pending||m.failed)continue;
      if(m.role==='user'){
        const text=[...carry,m.content].join('\n\n');carry=[];
        if(out.at(-1)?.role==='user')out.at(-1).content+='\n\n'+text;else out.push({role:'user',content:text});
      }else if(m.side===k&&out.at(-1)?.role==='user')out.push({role:'assistant',content:m.content});
      else if(m.side===k&&out.length)out.at(-1).content+='\n\n'+m.content;
      else carry.push('['+m.model+' replied]\n'+m.content);
    }
    out.carry=carry;return out;
  }
  // Strict user/assistant pairs, as the budget and the server expect.
  function pairs(list){
    const out=[];
    for(const m of list){
      if(m.role==='user'&&out.at(-1)?.role==='user')out.at(-1).content+='\n\n'+m.content;
      else if(m.role==='assistant'&&out.at(-1)?.role!=='user')continue;
      else out.push({...m});
    }
    return out;
  }
  function send(text,now){
    const to=S.target==='both'?SIDES:[S.target];
    const missing=to.find(k=>!S.model[k]);if(missing){api.find();return toast('Choose a model for '+name(missing)+' first.')}
    input.value='';input.oninput?.();
    const msg={role:'user',content:text,time:Date.now()};
    if(S.view==='unified'){S.unified.push(msg);side.a.log.append(row(msg));follow.u=true}
    else for(const k of to){const m={...msg};S.split[k].push(m);side[k].log.append(row(m));follow[k]=true}
    for(const k of to){
      const job=S.view==='unified'?msg:S.split[k].at(-1);
      if(now&&run[k]){queue[k].length=0;run[k].abort()}
      if(run[k]){queue[k].push(job);job.queued=true;job.el?.querySelector('.lcMeta')?.append(Object.assign(document.createElement('span'),{className:'lduoQueued',textContent:'Queued'}))}
      else ask(k,job);
    }
    for(const k of SIDES)scroll(k);
    persist();sync();
  }
  function scroll(k){const key=S.view==='unified'?'u':k,l=logOf(k);if(follow[key])l.scrollTop=l.scrollHeight}
  async function ask(k,userMsg,extra){
    const view=S.view,id=S.model[k],cfg=api.config(id),list=view==='unified'?S.unified:S.split[k];
    userMsg.queued=false;userMsg.el?.querySelector('.lduoQueued')?.remove();
    const past=history(k,userMsg),carry=view==='unified'?past.carry:[];
    let lead=[...carry];if(past.at(-1)?.role==='user')lead.unshift(past.pop().content);
    const content=[...lead,extra||userMsg.content].join('\n\n');
    const plan=api.plan(past.slice(-18),{role:'user',content},api.cap(cfg));
    const reply={role:'assistant',content:'',time:Date.now(),model:id,side:k,pending:true};
    const status=side[k].status;
    if(!plan){status.textContent='Message exceeds the context budget for '+id+'. Start a new chat or raise the budget.';return next(k)}
    reply.replyTo=userMsg;list.push(reply);logOf(k).append(row(reply,k));scroll(k);
    const controller=new AbortController();run[k]=controller;sync();
    const started=performance.now();let first=0,answer='',raf=0,stats={};
    const draw=()=>{raf=0;reply.body.textContent=answer;scroll(k)};
    status.textContent='Waiting for '+id+' · ~'+plan.used+' input tokens';
    try{
      const r=await post('/local-chat',{...cfg,agent:true,messages:plan.messages,max_tokens:plan.reply,tools:api.tools,thinking:S.think[k]&&api.thinkable(cfg)},{signal:controller.signal});
      for await(const packet of window.chatPackets(r)){
        if(controller.signal.aborted)break;
        if(packet.tandemRuntime){answer=packet.choices[0].message.content;break}
        if(packet.tandemTool){const t=document.createElement('small');t.className='lcTool';t.textContent='Tool · '+packet.tandemTool;reply.el.insertBefore(t,reply.body);continue}
        if(packet.usage)stats.usage=packet.usage;if(packet.timings)stats.timing=packet.timings;
        const c=packet.choices?.[0],token=c?.delta?.content??c?.message?.content;
        if(!answer&&(c?.delta?.reasoning_content||c?.delta?.reasoning))status.textContent='Thinking';
        if(typeof token==='string'&&token){if(!answer){first=performance.now();status.textContent='Responding'}answer+=token;if(!raf)raf=requestAnimationFrame(draw)}
      }
      if(controller.signal.aborted)throw new DOMException('Stopped','AbortError');
      if(!answer)throw Error('No answer received. Check the model chat template.');
      const t=stats.timing,u=stats.usage,secs=(performance.now()-(first||started))/1000;
      const out=Number(t?.predicted_n)||u?.completion_tokens||Math.ceil(answer.length/4);
      const rate=t?.predicted_ms?out*1000/t.predicted_ms:out/Math.max(secs,.1);
      reply.stats=rate.toFixed(1)+' tok/s · '+out+' out';
      status.textContent='Ready · '+reply.stats+(plan.skipped?' · '+plan.skipped+' older exchanges left out':'');
    }catch(err){
      const stopped=err.name==='AbortError';
      status.textContent=stopped?'Stopped':err.message;
      if(!answer){reply.failed=true;list.splice(list.indexOf(reply),1);reply.el.remove()}
      else reply.stats=stopped?'Stopped':'Incomplete';
    }finally{
      if(raf)cancelAnimationFrame(raf);
      if(run[k]===controller)run[k]=null;
      if(answer){reply.content=answer;reply.pending=false;const el=reply.el,fresh=row(reply,k);el.replaceWith(fresh);scroll(k)}
      persist();next(k);
    }
  }
  function next(k){const job=queue[k].shift();if(job&&(S.view==='unified'?S.unified:S.split[k]).includes(job))ask(k,job);else if(job)next(k);sync()}
  function stop(k){for(const s of k?[k]:SIDES){for(const m of queue[s]){m.queued=false;m.el?.querySelector('.lduoQueued')?.remove()}queue[s].length=0;run[s]?.abort()}sync()}
  function retry(m,k){
    if(run[k])return toast(name(k)+' is still answering.');
    const list=S.view==='unified'?S.unified:S.split[k],user=m.replyTo&&list.includes(m.replyTo)?m.replyTo:list.slice(0,list.indexOf(m)).findLast(x=>x.role==='user');
    if(!user)return;
    list.splice(list.indexOf(m),1);m.el?.remove();ask(k,user);
  }
  function handoff(m,k){
    const o=other(k);if(!S.model[o])return toast('Choose a model for '+name(o)+' first.');
    const text=(m.model||name(k))+' answered:\n\n'+m.content+'\n\nReview this answer. Point out mistakes and add anything it missed.';
    const prev=S.target;S.target=o;send(text,false);S.target=prev;sync();
  }
  window.localDuo={stop:()=>stop(),get view(){return S.view},setView,
    get state(){return {running:SIDES.filter(k=>run[k]),queued:SIDES.map(k=>queue[k].length)}}};
  // The model list arrives after the connection check; keep the pickers current.
  new MutationObserver(()=>sync()).observe(api.bar.querySelector('select'),{childList:true});
  paint();
})();
