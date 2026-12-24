'use strict';
// Flow: a team as boxes with lines between them. The lines say who gets whose work and when. tabs.js runs it (flowRun).
(()=>{
  const P=window.tandemPlus,{el,btn}=P,T=()=>window.tandemTabs,K=()=>T().kit,MAX=12;
  const W=196,H=86,GX=250,GY=116;
  // ---------- the graph ----------
  // A line that leads back to an earlier role is a loop: it only counts when a check asks for fixes.
  function graph(f){
    const nodes=f.nodes,has=new Set(nodes.map(n=>n.id)),links=f.links.filter(l=>has.has(l.a)&&has.has(l.b)&&l.a!==l.b).map(l=>({...l,back:false})),out=id=>links.filter(l=>l.a===id),state={};
    const walk=id=>{state[id]=1;for(const l of out(id)){if(state[l.b]===1)l.back=true;else if(!state[l.b])walk(l.b)}state[id]=2};
    for(const n of nodes)if(!links.some(l=>l.b===n.id))walk(n.id);for(const n of nodes)if(!state[n.id])walk(n.id);
    const ins=id=>links.filter(l=>l.b===id&&!l.back),next=id=>links.filter(l=>l.a===id&&!l.back);
    const after=id=>{const s=new Set(),go=i=>{for(const l of next(i))if(!s.has(l.b)){s.add(l.b);go(l.b)}};go(id);return s};
    const level={},deep=id=>level[id]??=(level[id]=0,Math.max(0,...ins(id).map(l=>deep(l.a)+1)));nodes.forEach(n=>deep(n.id));
    return {nodes,links,ins,next,out,after,level,body:id=>new Set([id,...after(id)])};
  }
  const wrong=(f,list)=>{
    if(!f?.nodes?.length)return 'Add a role first.';const g=graph(f),n=f.nodes.find(n=>!list.some(m=>m.id===n.who));if(n)return 'Choose a model for '+n.name+'.';
    for(const l of g.links){const a=f.nodes.find(x=>x.id===l.a);if((l.back||l.when!=='ok')&&!a.check)return a.name+' must be a check for its line'+(l.back?' back':'')+' to work.';if(l.back&&l.when!=='fix')return 'The line back from '+a.name+' must be "when it needs fixes".'}
    return '';
  };
  const uid=()=>'f'+Math.random().toString(36).slice(2,9);
  function tidy(f){const g=graph(f),cols=[];for(const n of f.nodes)(cols[g.level[n.id]]||=[]).push(n);const most=Math.max(...cols.map(c=>c?.length||0),1);cols.forEach((c,x)=>c?.forEach((n,y)=>{n.x=30+x*GX;n.y=30+Math.round((y+(most-c.length)/2)*GY)}));return f}
  // The roles of a normal team, as a flow.
  function from(team){
    const f={on:true,rounds:Math.min(5,team.fixes==='auto'?3:+team.fixes||2),nodes:[],links:[]},nm=team.names||{};let last=[];
    const kits={},add=(name,who,o,k)=>{const id=uid();f.nodes.push({id,name,who,text:'',x:0,y:0,...o});if(k)kits[id]=k;return id},row=ids=>{if(!ids.length)return;for(const a of last)for(const b of ids)f.links.push({a,b,when:'ok'});last=ids};
    const steps=w=>{for(const s of team.steps||[])if(s.when===w)row([add(s.name,s.who,{text:s.text||'',...(s.edit?{edit:true}:{})},'s:'+s.id)])};
    steps('plan');if(team.planner)row([add(nm.planner||'Orchestrator',team.planner,{text:'Make a short plan for the goal. Say exactly what each of the roles after you should do, with file names. Do not build anything yourself.',...(team.approve!==false?{ask:true}:{})},'planner')]);
    steps('build');const crew=team.builders.map((id,i)=>add((nm.builder||'Worker')+(team.builders.length>1?' '+(i+1):''),id,{text:'Build your part of the plan and report what you changed.',edit:true},'w:'+id));row(crew);steps('audit');
    if(team.auditor){const c=add(nm.auditor||'Auditor',team.auditor,{text:'Check the work against the goal. Read the changed files and test what you can.',check:true},'auditor');row([c]);for(const b of crew)f.links.push({a:c,b,when:'fix'});const n=f.links.length;steps('end');for(const l of f.links.slice(n))if(l.a===c)l.when='pass'}else steps('end');
    return {flow:tidy(f),kits};
  }
  const TEMPLATES=[['Planner',{text:'Make a short plan for the goal. Say exactly what each of the roles after you should do.'}],['Designer',{text:'Decide how it should look and feel. Give clear instructions to the ones who build it.'}],['Worker',{text:'Build your part and report what you changed.',edit:true}],['Researcher',{text:'Find the facts the others need. Say how sure you are.'}],['Check',{text:'Check the work against the goal and test what you can.',check:true}],['Writer',{text:'Explain to the user in plain words what was made and how to use it.'}],['Your own role',{text:''}]];

  // ---------- the page ----------
  let pg=null,t=null,sel='',view={x:0,y:0,z:1},drag=null,world,svg,side,timer=0,fitted=false;
  const flow=()=>t?.team?.flow,node=id=>flow()?.nodes.find(n=>n.id===id),busy=()=>K().runs.has(t.id),E=()=>K().edit(t);
  // fn changes a copy; the chat keeps it when every role still has a model.
  const change=(fn,mem)=>{if(busy())return toast('Wait for this turn, or press Stop.');E().team(v=>{if(v.flow)fn(v.flow,v)},mem);draw()};
  function open(chat){
    t=chat;if(!t)return;if(t.mode!=='team'){if(busy())return toast('Wait for this turn, or press Stop.');if(!K().members(t).length)return toast('Choose a model for this chat first.');E().mode('team');if(t.mode!=='team')return}
    if(!flow()){if(busy())return toast('Wait for this turn, or press Stop.');E().team(v=>{const x=from(v);v.flow=x.flow;for(const [id,k] of Object.entries(x.kits))for(const w of ['skills','memory','learns'])if(v[w]?.[k])v[w]['s:'+id]=structuredClone(v[w][k])})}
    else if(!flow().on)change(f=>{f.on=true});
    if(!flow())return;
    sel='';fitted=false;pg=window.tandemPage.open('flowPage','Flow',{sub:t.name,back:()=>{pg=null;clearInterval(timer);K().repaint()}});
    const add=btn('+ Role',()=>K().openMenu(add,{wide:true,items:TEMPLATES.map(([n])=>({id:n,label:n})),done:x=>addRole(x.id)})),r=el('label','fpPick','Fix rounds '),s=el('select','plPick');s.dataset.plain='1';for(const i of [1,2,3,4,5])s.append(new Option(i,i));s.value=flow().rounds||2;s.onchange=()=>change(f=>{f.rounds=+s.value});r.append(s);
    pg.acts.append(r,add,btn('Tidy up',()=>{change(f=>{tidy(f)});fit()}),btn('Use the simple order',()=>{if(busy())return toast('Wait for this turn, or press Stop.');E().team(v=>{v.flow.on=false});window.tandemPage.close();toast('The Work tab order counts again. Your flow is kept.')}));
    const b=pg.body;b.classList.add('flBody');const area=el('div','flArea');area.tabIndex=0;area.setAttribute('aria-label','Roles and the lines between them');world=el('div','flWorld');svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('flLines');world.append(svg);area.append(world);side=el('aside','flSide');
    const form=el('form','flGoal'),i=el('textarea');i.rows=1;i.placeholder='Give the flow a goal';i.setAttribute('aria-label','Goal');const go=el('button','btn go','Run');go.type='submit';const stop=btn('Stop',()=>K().runs.get(t.id)?.stop(true));stop.classList.add('flStop');form.append(i,stop,go);
    i.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit()}};
    form.onsubmit=e=>{e.preventDefault();const text=i.value.trim();if(!text)return i.focus();const w=wrong(flow(),K().members(t));if(w)return toast(w);if(!t.cwd){toast('Choose a project folder for this chat first.');return}i.value='';K().send(t,text);draw()};
    const main=el('div','flMain');main.append(area,form);b.append(main,side);wire(area);draw();fit();timer=setInterval(()=>{if(!document.hidden&&(busy()||drawn!==stateSig()))draw()},700);
  }
  function addRole(name){
    if(flow().nodes.length>=MAX)return toast(MAX+' roles at most.');const id=uid(),o=TEMPLATES.find(x=>x[0]===name)[1],from=node(sel),who=from?.who||flow().nodes.at(-1)?.who||K().members(t)[0].id;let x=30,y=30;if(from){x=from.x+GX;y=from.y}else if(flow().nodes.length){x=Math.max(...flow().nodes.map(n=>n.x))+GX;y=flow().nodes.at(-1).y}
    while(flow().nodes.some(n=>Math.abs(n.x-x)<W&&Math.abs(n.y-y)<H))y+=GY;
    change(f=>{f.nodes.push({id,name:name==='Your own role'?'New role':name,who,x,y,...o});if(from)f.links.push({a:from.id,b:id,when:'ok'})});sel=id;draw();reveal(id);
  }
  const put=()=>{world.style.transform='translate('+view.x+'px,'+view.y+'px) scale('+view.z+')'};
  function fit(){const l=flow()?.nodes||[],a=world.parentNode.getBoundingClientRect();if(!l.length||!a.width)return;const x0=Math.min(...l.map(n=>n.x)),y0=Math.min(...l.map(n=>n.y)),x1=Math.max(...l.map(n=>n.x))+W,y1=Math.max(...l.map(n=>n.y))+H;view.z=Math.max(.35,Math.min(1,(a.width-60)/(x1-x0),(a.height-60)/(y1-y0)));view.x=(a.width-(x1-x0)*view.z)/2-x0*view.z;view.y=(a.height-(y1-y0)*view.z)/2-y0*view.z;put()}
  function reveal(id){const n=node(id),a=world.parentNode.getBoundingClientRect();if(!n)return;const x=n.x*view.z+view.x,y=n.y*view.z+view.y;if(x<0||y<0||x+W*view.z>a.width||y+H*view.z>a.height)fit()}
  const at=e=>{const r=world.parentNode.getBoundingClientRect();return {x:(e.clientX-r.left-view.x)/view.z,y:(e.clientY-r.top-view.y)/view.z}};
  function wire(area){
    area.onpointerdown=e=>{
      if(e.button)return;const port=e.target.closest('.flPort'),n=e.target.closest('.flNode');if(e.target.closest('.flTag'))return;area.setPointerCapture(e.pointerId);const p=at(e);
      if(port)drag={link:n.dataset.id,p};else if(n){const m=node(n.dataset.id);drag={node:m.id,dx:p.x-m.x,dy:p.y-m.y,sx:e.clientX,sy:e.clientY}}else drag={pan:true,sx:e.clientX-view.x,sy:e.clientY-view.y,from:[e.clientX,e.clientY]};
    };
    area.onpointermove=e=>{
      if(!drag)return;const p=at(e);if(drag.pan){view.x=e.clientX-drag.sx;view.y=e.clientY-drag.sy;return put()}
      if(drag.link){drag.p=p;return lines()}
      if(!drag.moved&&Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)<5||busy())return;drag.moved=true;drag.x=Math.round(p.x-drag.dx);drag.y=Math.round(p.y-drag.dy);const c=world.querySelector('[data-id="'+drag.node+'"]');c.style.left=drag.x+'px';c.style.top=drag.y+'px';lines();
    };
    const end=e=>{
      const d=drag;drag=null;if(!d)return;if(d.pan){if(Math.hypot(e.clientX-d.from[0],e.clientY-d.from[1])<4){sel='';draw()}return}
      if(d.link){const p=at(e),n=flow().nodes.find(n=>p.x>=n.x-12&&p.x<=n.x+W+12&&p.y>=n.y-8&&p.y<=n.y+H+8);if(n&&n.id!==d.link)join(d.link,n.id);else lines();return}
      if(d.moved)change(f=>{const n=f.nodes.find(n=>n.id===d.node);n.x=d.x;n.y=d.y});else{sel=d.node;draw()}
    };area.onpointerup=end;area.onpointercancel=()=>{drag=null;draw()};
    area.onwheel=e=>{e.preventDefault();if(e.ctrlKey||!e.shiftKey&&!e.deltaX){const r=area.getBoundingClientRect(),z=Math.max(.35,Math.min(1.6,view.z*(e.deltaY<0?1.1:1/1.1))),x=e.clientX-r.left,y=e.clientY-r.top;view.x=x-(x-view.x)*z/view.z;view.y=y-(y-view.y)*z/view.z;view.z=z}else{view.x-=e.deltaX||e.deltaY}put()};
    area.onkeydown=e=>{const n=e.target.closest('.flNode')?.dataset.id||'',m={ArrowLeft:[-20,0],ArrowRight:[20,0],ArrowUp:[0,-20],ArrowDown:[0,20]}[e.key];if(!n)return;if(m){e.preventDefault();change(f=>{const x=f.nodes.find(x=>x.id===n);x.x+=m[0];x.y+=m[1]});world.querySelector('[data-id="'+n+'"]')?.focus()}else if(e.key==='Delete'){e.preventDefault();remove(n)}else if(e.key==='Enter'||e.key===' '){e.preventDefault();sel=n;draw();side.querySelector('input')?.focus()}};
  }
  function join(a,b,on=true){
    if(!on)return change(f=>{f.links=f.links.filter(l=>!(l.a===a&&l.b===b))});if(flow().links.some(l=>l.a===a&&l.b===b))return draw();
    const back=graph({...flow(),links:[...flow().links,{a,b,when:'ok'}]}).links.at(-1).back;if(back&&!node(a).check){toast('Only a check can send work back. Tick "Checks the work" for '+node(a).name+' first.');return draw()}
    change(f=>{f.links.push({a,b,when:back?'fix':'ok'})});
  }
  const remove=id=>{if(flow().nodes.length<2)return toast('A flow needs at least one role.');change(f=>{f.nodes=f.nodes.filter(n=>n.id!==id);f.links=f.links.filter(l=>l.a!==id&&l.b!==id)});if(sel===id)sel='';draw()};
  const SAY={ok:'',pass:'if it passes',fix:'if it needs fixes'};
  function lines(){
    const g=graph(flow()),st=t.flow?.state||{},on=busy(),spot=id=>{const n=node(id);return drag?.node===id&&drag.moved?{x:drag.x,y:drag.y}:n};svg.replaceChildren();world.querySelectorAll('.flTag').forEach(x=>x.remove());
    const path=(d,cls)=>{const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',d);p.setAttribute('class',cls);svg.append(p)};
    for(const l of g.links){
      const a=spot(l.a),b=spot(l.b),x1=a.x+W,y1=a.y+H/2,x2=b.x,y2=b.y+H/2;let d,mx,my;
      if(l.back){const low=Math.max(a.y,b.y)+H+34;d='M'+(a.x+W/2)+' '+(a.y+H)+' C'+(a.x+W/2)+' '+low+' '+(b.x+W/2)+' '+low+' '+(b.x+W/2)+' '+(b.y+H);mx=(a.x+b.x+W)/2;my=low-14}else{const k=Math.max(40,Math.abs(x2-x1)/2);d='M'+x1+' '+y1+' C'+(x1+k)+' '+y1+' '+(x2-k)+' '+y2+' '+x2+' '+y2;mx=(x1+x2)/2;my=(y1+y2)/2}
      path(d,(l.back?'back ':'')+(on&&st[l.b]==='now'&&(st[l.a]==='ok')?'go':''));
      const tag=btn(SAY[l.when]||'·',()=>K().openMenu(tag,{wide:true,items:[...(l.back?[]:[{id:'ok',label:'Always'},{id:'pass',label:'Only if the check passes'},{id:'fix',label:'Only if it needs fixes'}]),{id:'x',label:'Remove this line'}],done:x=>x.id==='x'?join(l.a,l.b,false):x.id!=='ok'&&!node(l.a).check?toast('Tick "Checks the work" for '+node(l.a).name+' first.'):change(f=>{f.links.find(y=>y.a===l.a&&y.b===l.b).when=x.id})}),'flTag'+(l.when==='ok'?' plain':''));tag.setAttribute('aria-label',node(l.a).name+' to '+node(l.b).name+(SAY[l.when]?', '+SAY[l.when]:''));tag.style.left=mx+'px';tag.style.top=my+'px';world.append(tag);
    }
    if(drag?.link){const a=spot(drag.link);path('M'+(a.x+W)+' '+(a.y+H/2)+' L'+drag.p.x+' '+drag.p.y,'new')}
  }
  let drawn='';const stateSig=()=>JSON.stringify([t?.flow?.state,t?.flow?.stage,busy(),flow()]);
  function draw(){
    if(!pg?.open||!flow()||drag?.moved)return;drawn=stateSig();const st=t.flow?.state||{},on=busy(),had=document.activeElement?.closest?.('.flNode')?.dataset.id;pg.box.classList.toggle('flBusy',on);
    world.querySelectorAll('.flNode').forEach(x=>x.remove());
    for(const n of flow().nodes){
      const m=K().members(t).find(x=>x.id===n.who),msg=t.msgs.findLast(x=>x.step?.id===n.id&&x.time>=(t.flow?.at||0)),s=t.flow?.stage?st[n.id]||'':'',c=el('div','flNode '+s+(sel===n.id?' sel':''));c.dataset.id=n.id;c.tabIndex=0;c.setAttribute('role','button');c.setAttribute('aria-label',n.name+', '+(m?.label||'no model'));c.style.left=n.x+'px';c.style.top=n.y+'px';
      const h=el('b','',n.name),w=el('span','flWho');w.innerHTML=m?window.tandemAI?.badge(m)||'':'';w.append(el('span','',m?.label||'Choose a model'));
      c.append(h,w,el('small','',msg?.streaming?(K().doing(msg)||'').replace(/^is /,''):s==='ok'?'Done'+(msg?.use?' · '+window.tandemPage.big(window.tandemPage.tokens([msg]))+' tokens':''):s==='failed'?'Stopped with a problem':s==='skip'?'Not needed':[n.edit&&'changes files',n.check&&'checks',n.ask&&'asks you'].filter(Boolean).join(' · ')||'reads and answers'));
      const port=el('i','flPort');port.title='Drag to the role that comes next';c.append(port);world.append(c);
    }
    if(had)world.querySelector('[data-id="'+had+'"]')?.focus({preventScroll:true});lines();
    if(!side.contains(document.activeElement)||!side.dataset.id||side.dataset.id!==sel||document.activeElement.type==='checkbox'||document.activeElement.tagName==='BUTTON')inspect();
  }
  function inspect(){
    const n=node(sel),keep=side.contains(document.activeElement)?document.activeElement.getAttribute('aria-label')||document.activeElement.dataset.k:'';side.dataset.id=sel;side.replaceChildren();
    if(!n){side.append(el('h3','','How it works'),el('p','plNote','Each box is a role. Drag from the dot on its right side to the role that comes next.'),el('p','plNote','Boxes under each other work at the same time. A check can send work back until it is good.'),el('p','plNote','Click a box to change it. Click the label on a line to say when it counts.'));const w=wrong(flow(),K().members(t));if(w)side.append(el('p','flWarn',w));return}
    const lock=busy(),set=(k,v)=>change(f=>{const x=f.nodes.find(x=>x.id===n.id);if(v===false||v==='')delete x[k];else x[k]=v;if(k==='text')x.text=v||'';if(k==='check'&&!v)for(const l of f.links)if(l.a===n.id)l.when='ok';if(k==='check'&&!v){const g=graph(f),bad=g.links.filter(l=>l.back&&l.a===n.id);f.links=f.links.filter(l=>!bad.some(b=>b.a===l.a&&b.b===l.b))}});
    const i=el('input','flIn');i.value=n.name;i.maxLength=40;i.disabled=lock;i.setAttribute('aria-label','Name of this role');i.onchange=()=>set('name',i.value.trim()||'Role');
    const m=K().members(t).find(x=>x.id===n.who),who=btn(m?.label||'Choose a model',()=>E().pick(who,[],c=>change(f=>{f.nodes.find(x=>x.id===n.id).who=c.id},c)),'btn flPickWho');who.disabled=lock;who.dataset.k='who';
    const a=el('textarea','flIn');a.rows=6;a.maxLength=6000;a.value=n.text||'';a.disabled=lock;a.placeholder='What should this role do?';a.setAttribute('aria-label','Instructions');a.onchange=()=>set('text',a.value.trim());
    const box=(k,label,tip)=>{const l=el('label','flCheck'),c=el('input');c.type='checkbox';c.checked=!!n[k];c.disabled=lock;c.dataset.k=k;c.onchange=()=>set(k,c.checked);const w=el('span');w.append(el('b','',label),el('small','',tip));l.append(c,w);return l};
    side.append(i,who,a,box('edit','May change files','Otherwise it only reads and answers.'),box('check','Checks the work','Ends with pass or fix, and can send work back.'),box('ask','Ask me before going on','You see the answer first and can ask for changes.'));
    const others=flow().nodes.filter(x=>x.id!==n.id);if(others.length){side.append(el('h3','','Goes on to'));for(const o of others){const l=el('label','flCheck'),c=el('input');c.type='checkbox';c.disabled=lock;c.checked=flow().links.some(x=>x.a===n.id&&x.b===o.id);c.dataset.k='to'+o.id;c.onchange=()=>join(n.id,o.id,c.checked);l.append(c,el('span','',o.name));side.append(l)}}
    const bar=el('div','plBar'),x=btn('Remove',()=>remove(n.id)),msg=t.msgs.findLast(x=>x.step?.id===n.id);x.disabled=lock;bar.append(x);if(msg)bar.append(btn('Show its answer',()=>{window.tandemPage.close();P.show(t,msg)}));side.append(bar);
    if(keep)[...side.querySelectorAll('[aria-label],[data-k]')].find(e=>(e.getAttribute('aria-label')||e.dataset.k)===keep)?.focus();
  }
  window.tandemFlow={graph,wrong,from,tidy,open};
  P.groups[0].items.splice(1,0,['flow','Flow','your team as connected boxes',x=>open(x)]);
})();
