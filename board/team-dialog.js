// The setup part of the Work tab: a tree of who does what, in the order it happens. (It replaced the Team pop-up, hence the file name.)
// window.teamTree.paint(b,t,ctx,parts): b keeps the nodes between paints, ctx.edit (tabs.js) changes the chat,
// parts are the live cards from team-view.js: {cards:Map(member or step -> cards), kan, sum}. Returns the nodes in order.
(()=>{
  const WHEN=[['plan','Before the plan'],['build','Before the work'],['audit','After the work'],['end','At the end']];
  const CORE={planner:['Orchestrator','Plans the work and guides the workers. Does not edit files.'],builder:['Workers','Do the tasks. Tasks with separate files run at the same time.'],auditor:['Auditor','Checks the result and sends back fixes. Does not edit files.']};
  const X='<svg class="xIcon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>',DOWN='<svg class="tnChev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
  const btn=(cls,text,fn,tip)=>{const b=el('button',cls,text);b.type='button';b.onclick=()=>fn(b);if(tip){b.title=tip;b.setAttribute('aria-label',tip)}return b};
  const pickBox=(value,list,fn,label)=>{const s=el('select','pick');s.dataset.plain='1';s.setAttribute('aria-label',label);for(const [v,l] of list)s.append(new Option(l,v));s.value=value;s.onchange=()=>fn(s.value);return s};
  const row=(...k)=>{const r=el('div','tnRow');r.append(...k.filter(Boolean));return r};
  const check=(on,text,fn)=>{const l=el('label','tnCheck'),i=el('input');i.type='checkbox';i.checked=on;i.onchange=()=>fn(i.checked);l.append(i,text);return l};
  const name=(value,fallback,fn,lock)=>{const i=el('input','tnName');i.value=value||fallback;i.maxLength=40;i.spellcheck=false;i.autocomplete='off';i.disabled=lock;i.title='Click to rename';i.setAttribute('aria-label','Name of '+(value||fallback));
    i.onkeydown=e=>{if(e.key==='Enter')i.blur()};i.onchange=()=>{const v=i.value.trim();fn(v===fallback?'':v)};return i};
  let texts=null,asking=false,skillList=null,askingSkills=false;
  function area(value,holder,fn,label){const a=el('textarea');a.rows=5;a.maxLength=6000;a.spellcheck=true;a.setAttribute('writingsuggestions','false');a.dataset.gramm='false';a.value=value;a.placeholder=holder;a.setAttribute('aria-label',label);a.onchange=()=>fn(a.value.trim());return a}
  function fold(n,key,title,make){
    const d=el('details'),s=el('summary','',title);d.append(s);d.open=!!n.open?.[key];const fill=()=>{if(d.open&&d.children.length<2)d.append(make())};
    d.ontoggle=()=>{(n.open||={})[key]=d.open;fill()};fill();return d;
  }
  function node(b,key){
    const all=b.tree||=new Map();let n=all.get(key);
    if(!n){n=el('section','tnNode');n.dataset.node=key;n.set=el('div','tnSet');n.kids=el('div','tnKids');n.append(el('i','tnDot'),n.set,n.kids);all.set(key,n)}
    return n;
  }
  // Rebuilds a node's settings when something changed, but never while you type in it or are in the middle of a click.
  let down=false,later=null;
  addEventListener('pointerdown',()=>{down=true},true);for(const k of ['pointerup','pointercancel'])addEventListener(k,()=>{down=false;if(later)setTimeout(()=>{const f=later;later=null;f?.()})},true);
  function settle(n,sig,fill){
    sig=JSON.stringify(sig);if(n.sig===sig)return;if(down&&n.set.firstChild){later=n.again;return}const f=document.activeElement;if(n.set.contains(f)&&f.matches('input:not([type=checkbox]),textarea,select')&&f.type!=='button'&&!n.done){n.late=true;f.addEventListener('blur',()=>setTimeout(()=>{n.sig='';n.again?.()}),{once:true});return}
    n.sig=sig;n.set.replaceChildren(...fill().filter(Boolean));if(typeof Picks!=='undefined')Picks.sync(n.set);
  }
  // Drag a role by its handle, or move it with the arrow keys. The place decides when it works. Planning stays before the
  // workers and checking after them, so those can only move past the roles in between.
  const RANK={planner:0,builder:1,auditor:2};
  function fits(keys){const c=keys.filter(k=>k in RANK);return c.every((k,i)=>!i||RANK[c[i-1]]<RANK[k])}
  const GRIP='<svg viewBox="0 0 10 16" aria-hidden="true"><path d="M2 3h2v2H2zM6 3h2v2H6zM2 7h2v2H2zM6 7h2v2H6zM2 11h2v2H2zM6 11h2v2H6z" fill="currentColor"/></svg>';
  const moved=(keys,from,to)=>{const l=[...keys],[k]=l.splice(from,1);l.splice(to,0,k);return l};
  function grip(b,key,label,E){
    const g=btn('tnGrip','',()=>{},'Drag to move '+label+', or use the up and down arrow keys');g.innerHTML=GRIP;
    g.onkeydown=e=>{const d=e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0;if(!d)return;e.preventDefault();const keys=b.roles,i=keys.indexOf(key),to=i+d;if(to<0||to>=keys.length)return;const l=moved(keys,i,to);if(!fits(l))return toast(CORE_STAY);E.order(l);setTimeout(()=>b.tree.get(key)?.querySelector('.tnGrip')?.focus())};
    g.onpointerdown=e=>{if(e.button)return;e.preventDefault();drag(b,key,E,g,e)};
    return g;
  }
  const CORE_STAY='Planning comes before the workers, and checking after them.';
  function drag(b,key,E,g,e){
    const keys=[...b.roles],from=keys.indexOf(key),nodes=keys.map(k=>b.tree.get(k)),me=nodes[from],list=me?.parentElement;if(from<0||nodes.some(n=>!n?.isConnected))return;
    let box=list;while(box&&!(box.scrollHeight>box.clientHeight+1&&/auto|scroll/.test(getComputedStyle(box).overflowY)))box=box.parentElement;
    const y0=e.clientY;let y=y0,last=y0,way=0,to=from,raf=0,on=false,gone=false,no=false,s0=0,rects,h,mids,base;
    const tag=()=>{const w=no?CORE_STAY:key.startsWith('s:')?WHEN.find(([k])=>k===E.whens(moved(keys,from,to)).find(s=>'s:'+s.id===key)?.when)?.[1]||'':'';if(w)me.dataset.drop=w;else delete me.dataset.drop};
    const mid=()=>{const r=g.getBoundingClientRect();return r.top+r.height/2};
    // Every role folds to its name, so that all fit in view, also in a long chat. The one you hold stays under the mouse.
    const begin=()=>{
      on=true;list.classList.add('tnSorting');me.classList.add('tnDrag');const pad=y0-mid();if(pad>0)list.style.marginTop=pad+'px';
      s0=box?.scrollTop||0;rects=nodes.map(n=>n.getBoundingClientRect());h=rects[from].height;mids=rects.map(r=>r.top+r.height/2);base=y0-mid();
    };
    g.setPointerCapture(e.pointerId);
    const step=()=>{
      raf=0;if(gone)return;if(!on){if(Math.abs(y-y0)<4)return;begin()}
      if(y!==last){way=Math.sign(y-last);last=y}
      let more=false;if(box){const r=box.getBoundingClientRect(),v=way<0&&y<r.top+40?-10:way>0&&y>r.bottom-40?10:0,was=box.scrollTop;if(v){box.scrollTop+=v;more=box.scrollTop!==was}}
      const by=base+y-y0+(box?box.scrollTop-s0:0),top=rects[from].top+by,low=top+h;me.style.transform='translateY('+by+'px)';
      // Another role makes room once the card covers half of it.
      let n=from;while(n<mids.length-1&&low>mids[n+1])n++;while(n>0&&top<mids[n-1])n--;const want=n;
      // The nearest place that is allowed.
      while(n!==from&&!fits(moved(keys,from,n)))n+=n>from?-1:1;
      const fresh=n!==to||no!==(want!==n)||!me.dataset.drop;no=want!==n;
      if(n!==to){to=n;nodes.forEach((x,i)=>{if(i!==from)x.style.transform=i>from&&i<=to?'translateY('+-h+'px)':i<from&&i>=to?'translateY('+h+'px)':''})}
      if(fresh)tag();
      if(more)raf=requestAnimationFrame(step);
    };
    const end=save=>{if(gone)return;gone=true;cancelAnimationFrame(raf);g.onpointermove=g.onpointerup=g.onpointercancel=g.onlostpointercapture=null;removeEventListener('keydown',esc,true);if(!on)return;
      list.classList.remove('tnSorting');list.style.marginTop='';me.classList.remove('tnDrag');delete me.dataset.drop;for(const x of nodes)x.style.transform='';
      if(save&&to!==from)E.order(moved(keys,from,to));else if(save&&no)toast(CORE_STAY);
      setTimeout(()=>b.tree.get(key)?.querySelector('.tnGrip')?.scrollIntoView({block:'center'}),30)};
    const esc=ev=>{if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();end(false)}};addEventListener('keydown',esc,true);
    g.onpointermove=ev=>{y=ev.clientY;raf||=requestAnimationFrame(step)};g.onpointerup=ev=>{y=ev.clientY;cancelAnimationFrame(raf);step();end(true)};g.onpointercancel=g.onlostpointercapture=()=>end(false);
  }
  const kids=(n,list)=>{list=list.filter(Boolean);for(const c of [...n.kids.children])if(!list.includes(c))c.remove();list.forEach((c,i)=>{if(n.kids.children[i]!==c)n.kids.insertBefore(c,n.kids.children[i]||null)})};
  function who(E,m,lock,pick,drop,k){
    const w=el('span','tnWho'),p=btn('tnPick','',pick,'Choose who does this');p.disabled=lock;p.innerHTML=(m?E.badge(m):'')+'<span></span>'+DOWN;p.querySelector('span:not(.aiBadge)').textContent=m?.label||'Choose a model';w.append(p);
    if(m)w.insertAdjacentHTML('beforeend',E.ring(m));
    const hard=m&&E.effort?.(m,k);if(hard){const f=btn('tnPick',hard,a=>E.openEffort(m,a,k));f.setAttribute('aria-label','Effort for '+m.label);if(k)f.title='Only for this role';f.setAttribute('aria-haspopup','menu');f.disabled=lock;w.append(f)}
    if(drop){const x=btn('tnX','',drop,'Remove '+(m?.label||'this one'));x.innerHTML=X;x.disabled=lock;w.append(x)}
    return w;
  }
  function instructions(n,E,k,label,lock){
    return fold(n,'text','Instructions',()=>{
      const box=el('div','tnText');if(!texts){box.append(el('small','','Loading…'));if(!asking){asking=true;E.texts().then(r=>{texts=r}).catch(()=>{}).finally(()=>{asking=false;n.sig='';n.again()})}return box}
      const x=texts[k]||{text:''},a=area(x.text,'',async v=>{try{texts=await E.saveText(k,v);toast('Saved.')}catch(e){toast('Could not save: '+e.message)}n.sig='';n.again()},label+' instructions');a.disabled=lock;
      const r=btn('tnSmall','Reset',async()=>{texts=await E.saveText(k,'').catch(()=>texts);n.sig='';n.again()});r.disabled=lock||!x.custom;
      box.append(a,row(el('small','','Used in every chat with a team.'),r));return box;
    });
  }
  function skillsFold(n,E,phase,picked,lock,whose=''){
    return fold(n,'skills'+(whose&&phase),'Skills'+(whose&&' of '+whose)+(picked.length?' ('+picked.length+')':''),()=>{
      const box=el('div','tnText');
      if(!skillList){box.append(el('small','','Loading…'));if(!askingSkills){askingSkills=true;E.skillsList().then(r=>{skillList=r}).catch(()=>{}).finally(()=>{askingSkills=false;n.sig='';n.again()})}return box}
      const have=new Set(picked||[]);
      for(const s of skillList){const c=check(have.has(s.name),s.name+(s.description?' — '+s.description:''),v=>E.setSkills(phase,v?[...have,s.name]:[...have].filter(x=>x!==s.name)));c.firstChild.disabled=lock;box.append(c)}
      if(!skillList.length)box.append(el('small','','No skills yet.'));
      const add=btn('tnSmall','+ New skill',()=>E.skillWork(name=>{skillList=null;E.setSkills(phase,[...new Set([...have,name])])}),'Write a skill and give it to this agent');add.disabled=lock;
      box.append(row(el('small','','Only this agent gets the checked skills.'),add));
      return box;
    });
  }
  function memoryFold(n,E,t,k,label,lock,whose=''){
    const text=t.team.memory?.[k]||'';
    return fold(n,'memory'+(whose&&k),'Memory'+(whose&&' of '+whose)+(text?' (on)':''),()=>{
      const box=el('div','tnText'),a=area(text,'What should '+label+' always remember?',v=>E.setMemory(k,v),'Memory of '+label);a.maxLength=4000;a.disabled=lock;
      const c=check(!!t.team.learns?.[k],'It can add to this itself',v=>E.setLearns(k,v));c.firstChild.disabled=lock;box.append(a,c,el('small','','Only this agent gets it, in every run of this team.'));return box;
    });
  }
  const folds=(...k)=>{const d=el('div','tnFolds');d.append(...k);return d};
  function tasks(n,E,t,crew,lock,busy,more){
    const list=t.team.tasks||[],box=el('div','tnTasks');
    if(list.length)box.append(el('small','tnLead','Your tasks. Each goes to the model you choose.'));
    list.forEach((x,i)=>{
      const one=el('div','tnTask'),a=el('input');a.value=x.title;a.maxLength=600;a.placeholder='What should be done?';a.disabled=lock;a.setAttribute('aria-label','Task '+(i+1));a.onchange=()=>E.task(i,{title:a.value.trim()});
      const s=pickBox(crew.some(m=>m.id===x.who)?x.who:'',[['','Any worker'],...crew.map(m=>[m.id,m.label])],v=>E.task(i,{who:v}),'Who does task '+(i+1));s.disabled=lock;
      const f=el('input');f.value=(x.files||[]).join(', ');f.maxLength=600;f.placeholder='Files, so tasks can run at the same time (optional)';f.disabled=lock;f.setAttribute('aria-label','Files of task '+(i+1));f.onchange=()=>E.task(i,{files:f.value.split(',').map(v=>v.trim()).filter(Boolean).slice(0,20)});
      const d=btn('tnX','',()=>E.task(i,null),'Remove task '+(i+1));d.innerHTML=X;d.disabled=lock;one.append(a,d,s,f);box.append(one);
    });
    const add=btn('tnAdd','+ Add a task',()=>{E.task(list.length,{title:'',who:'',files:[]});setTimeout(()=>[...n.querySelectorAll('.tnTask>input:first-child')].at(-1)?.focus())},'Write a task yourself and choose who does it');add.disabled=lock||list.length>=8;
    const go=btn('tnGo','Run these tasks',()=>E.runTasks());go.disabled=busy;
    box.append(row(more,add,list.length?go:null));return box;
  }
  function paint(b,t,ctx,parts){
    const E=ctx.edit,busy=!!ctx.busy,lock=false,team=t.mode==='team'&&t.team,list=t.type==='group'?t.members:[t.member],by=id=>list.find(m=>m.id===id),out=[],names=team?.names||{},P=m=>m&&[m.id,m.label,m.effort,E.ring(m)];
    const again=()=>E.paint(),use=(key,sig,fill,cards=[])=>{const n=node(b,key);n.again=again;n.classList.toggle('live',cards.some(c=>c?.dataset.s==='now'));n.classList.toggle('ok',cards.some(c=>c?.dataset.s==='ok')&&cards.every(c=>!c||!['now','failed'].includes(c.dataset.s)));n.classList.toggle('bad',cards.some(c=>c?.dataset.s==='failed'));settle(n,[busy,...sig],()=>fill(n));kids(n,cards);out.push(n);return n};
    use('how',[t.mode,list.length,E.folder,busy?'':window.orbitryPlus?.coachKey?.(t)],()=>{
      const seg=el('div','tnSeg');seg.setAttribute('role','group');seg.setAttribute('aria-label','How they work');
      for(const [k,l,tip] of [['together',list.length>1?'Together':'Chat','Everyone answers at once'],...(list.length>1?[['turns','In turn','Each sees the last reply']]:[]),['team','Team','One plans, others build, one checks']]){const x=btn('',l,()=>E.mode(k),tip);x.disabled=lock;x.setAttribute('aria-pressed',String(t.mode===k));seg.append(x)}
      const f=btn('tnFolder',E.folder||'Add a folder',b=>E.pickFolder(b),'Project folder');f.disabled=lock;
      return [row(el('b','','How they work'),seg),row(el('small','','Project folder'),f),...(busy?[]:[window.orbitryPlus?.coach?.(t,E)].filter(Boolean))];
    });
    const kit=(k,...more)=>[!!skillList,team.skills?.[k],team.memory?.[k],team.learns?.[k],team.effort?.[k],...more];
    const step=s=>use('s:'+s.id,[s,P(by(s.who)),kit('s:'+s.id)],n=>{
      const at=pickBox(s.when,WHEN,v=>E.step(s.id,{when:v}),'When '+s.name+' works');at.disabled=lock;
      const x=btn('tnX','',()=>E.step(s.id,null),'Remove '+s.name);x.innerHTML=X;x.disabled=lock;const files=check(!!s.edit,'May change files',v=>E.step(s.id,{edit:v}));files.firstChild.disabled=lock;
      return [row(grip(b,'s:'+s.id,s.name,E),name(s.name,'Helper',v=>E.step(s.id,{name:v||'Helper'}),lock),x),row(who(E,by(s.who),lock,a=>E.pick(a,[s.who],c=>E.step(s.id,{who:c.id},c)),null,'s:'+s.id),at),
        folds(fold(n,'text','Instructions',()=>{const box=el('div','tnText'),a=area(s.text||'','What should '+s.name+' do?',v=>E.step(s.id,{text:v}),s.name+' instructions');a.disabled=lock;box.append(a,files);return box}),skillsFold(n,E,'s:'+s.id,team.skills?.['s:'+s.id]||[],lock),memoryFold(n,E,t,'s:'+s.id,s.name,lock))];
    },parts.cards.get('s:'+s.id)||[]);
    const steps=k=>{for(const s of team.steps||[])if(s.when===k)step(s)};
    if(team?.flow?.on){
      use('flow',[team.flow.nodes.length],()=>{const o=btn('tnGo','Open the flow',()=>window.orbitryFlow.open(t)),x=btn('tnAdd','Use the simple order',()=>E.team(v=>{v.flow.on=false}));x.disabled=busy;return [el('b','','Flow'),el('p','','This team works in the order of the lines in its flow.'),row(o,x)]});
      for(const s of [...team.flow.nodes].sort((a,b)=>a.x-b.x||a.y-b.y))use('s:'+s.id,[s,P(by(s.who)),kit('s:'+s.id)],n=>[row(el('b','',s.name)),row(who(E,by(s.who),busy,a=>E.pick(a,[],c=>E.team(v=>{v.flow.nodes.find(x=>x.id===s.id).who=c.id},c)),null,'s:'+s.id)),folds(skillsFold(n,E,'s:'+s.id,team.skills?.['s:'+s.id]||[],busy),memoryFold(n,E,t,'s:'+s.id,s.name,busy))],parts.cards.get('s:'+s.id)||[]);
    }else if(team){
      const no=team.no||{},core=(k,extra)=>{const [label,does]=CORE[k],m=by(team[k]);use(k,[names[k],P(m),team.fixes,team.approve,!!texts,kit(k)],n=>{
        const x=btn('tnX','',()=>E.team(v=>{(v.no||={})[k]=true;v[k]=''}),'Remove '+(names[k]||label));x.innerHTML=X;x.disabled=lock;
        return [row(grip(b,k,names[k]||label,E),name(names[k],label,v=>E.team(o=>{(o.names||={})[k]=v}),lock),x),el('p','',does),row(who(E,m,lock,a=>E.pick(a,[team[k]],c=>E.team(v=>{v[k]=c.id},c)),null,k)),extra(),folds(instructions(n,E,k,names[k]||label,lock),skillsFold(n,E,k,team.skills?.[k]||[],lock),memoryFold(n,E,t,k,names[k]||label,lock))];
      },parts.cards.get(k)||[])};
      steps('plan');
      if(!no.planner)core('planner',()=>{const c=check(team.approve!==false,'Show me the plan before building',v=>E.team(o=>{o.approve=v}));c.firstChild.disabled=lock;return c});
      steps('build');
      const crew=team.builders.map(by);
      use('builder',[names.builder,crew.map(P),team.tasks,!!texts,crew.map(m=>m&&kit('w:'+m.id))],n=>[row(grip(b,'builder',names.builder||'Workers',E),name(names.builder,crew.length>1?'Workers':'Worker',v=>E.team(o=>{(o.names||={}).builder=v}),lock)),el('p','',CORE.builder[1]),
        ...crew.map((m,i)=>row(who(E,m,lock,a=>E.pick(a,team.builders,c=>E.team(v=>{E.moveKit(v,'w:'+v.builders[i],'w:'+c.id);v.builders[i]=c.id},c)),crew.length>1&&(()=>E.team(v=>{v.builders.splice(i,1)})),m&&'w:'+m.id))),
        tasks(n,E,t,crew.filter(Boolean),lock,busy,crew.length<4&&(()=>{const a=btn('tnAdd','+ Add worker',a=>E.addWorker(a));a.disabled=lock;return a})()),folds(instructions(n,E,'builder',names.builder||'Workers',lock),...crew.filter(Boolean).flatMap(m=>{const one=crew.length>1?m.label:'',k='w:'+m.id;return [skillsFold(n,E,k,team.skills?.[k]||[],lock,one),memoryFold(n,E,t,k,m.label,lock,one)]}))],[parts.kan,...(parts.cards.get('builder')||[])]);
      steps('audit');
      if(!no.auditor)core('auditor',()=>{const s=pickBox(String(team.fixes??0),[['auto','Auto'],...[0,1,2,3,4,5].map(i=>[String(i),String(i)])],v=>E.team(o=>{o.fixes=v==='auto'?v:+v}),'Fix rounds');s.title='Auto: until the auditor is happy, 8 rounds at most';s.disabled=lock;return row(el('small','','Fix rounds'),s)});
      steps('end');
      use('add',[no.planner,no.auditor,(team.steps||[]).length],()=>{const a=btn('tnAdd','+ Add a role',a=>E.addRole(a)),f=btn('tnAdd','Open as a flow',()=>window.orbitryFlow.open(t),'Boxes and lines: work side by side, branches and loops');a.disabled=lock;return [row(a,f)]}).classList.add('tnPlus');
    }else use('models',[list.length],()=>{const a=btn('tnAdd','+ Add a model',a=>E.addModel(a));a.disabled=lock;return [row(el('b','',list.length>1?'Models':'Model'),a)]},parts.cards.get('models')||[]);
    if(list.length>1&&!team)use('talk',[!!t.talk,t.rounds],()=>{
      const c=check(!!t.talk,'After every message',v=>E.talk({talk:v})),r=pickBox(String(t.rounds||2),[1,2,3,4,5].map(i=>[String(i),i===1?'1 round':i+' rounds']),v=>E.talk({rounds:+v}),'Rounds'),g=btn('tnSmall','Talk now',()=>E.talkNow());g.disabled=busy;
      return [el('b','','Let them talk'),el('p','','They keep replying to each other without you.'),row(c,r,g)];
    });
    if(list.length>1||parts.sum)use('sum',[E.sum,E.sum.by&&E.ring(E.sum.by)],n=>{
      const s=E.sum,c=check(s.on,'On',v=>{if(v&&!s.by)return E.pickSum(n);E.setSum({on:v})});c.classList.add('tnSwitch');
      return [row(name(s.name,'Summary',v=>E.setSum({name:v})),c),el('p','',s.by?'When everyone has answered, this model sums it up.':'Off. Choose a model to sum up what everyone said.'),row(who(E,s.by,false,a=>E.pickSum(a))),
        fold(n,'text','Instructions',()=>{const box=el('div','tnText'),a=area(s.text,'',v=>E.setSum({text:v}),'Summary instructions'),r=btn('tnSmall','Reset',()=>E.setSum({text:''}));r.disabled=!s.custom;box.append(a,row(el('small','','Used in every chat.'),r));return box}),
        row(btn('tnSmall','Skill from this work',()=>E.skillWork(),'Write a SKILL.md from what this chat just did'))];
    },[parts.sum]);
    b.roles=out.map(n=>n.dataset.node).filter(k=>k in RANK||k.startsWith('s:'));
    for(const k of b.tree.keys())if(!out.some(n=>n.dataset.node===k))b.tree.delete(k);
    return out;
  }
  window.teamTree={paint};
})();
