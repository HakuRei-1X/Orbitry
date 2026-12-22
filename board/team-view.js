// What a team of models is doing: the Plan > Build > Audit strip, each model's live steps, and the group chat panel.
// Only draws; tabs.js runs the team and owns the data.
(()=>{
  const one=s=>String(s??'').replace(/\s+/g,' ').trim();
  const cap=(s,n)=>{s=one(s);return s.length>n?s.slice(0,n-1).trimEnd()+'…':s};

  // ---------- reading model replies ----------
  function fences(text){
    const lines=String(text??'').split('\n'),out=[];let f=null;
    lines.forEach((line,i)=>{
      if(!f){const m=line.match(/^\s*```+\s*([\w-]*)\s*$/);if(m)f={lang:m[1].toLowerCase(),from:i,body:[],closed:false};return}
      if(/^\s*```+\s*$/.test(line)){f.to=i;f.closed=true}
      else if(/[\]}]\s*```+\s*$/.test(line)){f.body.push(line.replace(/```+\s*$/,''));f.to=i;f.closed=true}
      else f.body.push(line);
      if(f.closed){out.push(f);f=null}
    });
    if(f){f.to=lines.length-1;out.push(f)}
    return out;
  }
  // JSON as small models write it: trailing commas, raw line breaks in strings, or cut off part-way.
  function loose(src){
    let out='',text=false,skip=false,whole=0;const stack=[];
    for(const c of src){
      if(text){
        if(skip)skip=false;else if(c==='\\')skip=true;else if(c==='"')text=false;
        out+=c==='\n'?'\\n':c==='\r'?'':c==='\t'?'\\t':c;continue;
      }
      if(c==='"')text=true;
      else if(c==='['||c==='{')stack.push(c);
      else if(c===']'||c==='}'){out=out.replace(/,\s*$/,'');stack.pop()}
      out+=c;
      if(c==='}'&&stack.length===1&&stack[0]==='[')whole=out.length;
      if((c===']'||c==='}')&&!stack.length)break;
    }
    return stack.length||text?(whole?out.slice(0,whole)+']':''):out;
  }
  function read(body,strict){
    const src=body.join('\n').trim();if(!src)return null;
    let v;try{v=JSON.parse(src)}catch{if(strict)return null;try{v=JSON.parse(loose(src))}catch{return null}}
    if(v&&!Array.isArray(v))v=Array.isArray(v.tasks)?v.tasks:[v];
    if(!Array.isArray(v))return null;
    const str=x=>typeof x==='string'?x.trim():'';
    const list=v.map(x=>{
      if(typeof x==='string')return {title:cap(x,200),details:'',files:[]};
      if(!x||typeof x!=='object')return null;
      const details=Array.isArray(x.details)?x.details.map(str).filter(Boolean).join('\n'):str(x.details)||str(x.description)||str(x.instructions);
      const title=str(x.title)||str(x.name)||str(x.task)||cap(details,80);
      const files=(Array.isArray(x.files)?x.files:typeof x.files==='string'?x.files.split(','):[]).map(str).filter(Boolean).slice(0,30);
      const after=(Array.isArray(x.after)?x.after:x.after==null?[]:[x.after]).map(Number).filter(n=>Number.isInteger(n)&&n>0&&n<=8);
      return title?{title:cap(title,200),details,files,...(after.length?{after}:{})}:null;
    }).filter(Boolean).slice(0,8);
    return list.length?list:null;
  }
  // A tasks fence, or a plain JSON fence whose items look like tasks.
  const isTasks=f=>f.lang==='tasks'||(f.lang==='json'||!f.lang)&&/^\s*[\[{]/.test(f.body.join('\n'))&&/"(?:title|tasks)"\s*:/.test(f.body.join('\n'));
  function parseTasks(text){
    for(const f of fences(text).reverse())if(isTasks(f)){const list=read(f.body);if(list)return list}
    return [];
  }
  // Which tasks can run together: no shared files, nothing they depend on still open. A task without files runs alone.
  const norm=f=>f.toLowerCase().replace(/\\/g,'/').replace(/^\.\//,'').replace(/\/+$/,'');
  const clash=(a,b)=>!a.files.length||!b.files.length||a.files.some(x=>b.files.some(y=>{x=norm(x);y=norm(y);return x===y||x.startsWith(y+'/')||y.startsWith(x+'/')}));
  // crew: workers; one full agent takes one task at a time, chat models take several.
  function wave(tasks,open,crew,turn=0,max=4){
    const pick=[],used=new Set();
    for(const i of open){
      if(pick.length>=max)break;
      const x=tasks[i],before=open.filter(j=>j<i);
      if((x.after||[]).some(n=>n-1<i&&open.includes(n-1))||before.some(j=>clash(tasks[j],x)))continue;
      let who=null;for(let k=0;k<crew.length&&!who;k++){const c=crew[(turn+pick.length+k)%crew.length];if(c.kind!=='agent'||!used.has(c.id))who=c}
      if(!who)break;used.add(who.id);pick.push({i,who});
    }
    return pick;
  }
  const VERDICT=/^[\s>*_#-]*VERDICT[\s*_]*:[\s*_]*(PASS|FIX)(?:ED|ES)?\b[*_]*/i;
  function verdict(text){
    let v='';for(const line of String(text??'').split('\n')){const m=line.match(VERDICT);if(m)v=m[1].toLowerCase()}
    return v;
  }
  // done: the reply has ended, so a cut-off list is shown as far as it goes.
  function pretty(text,done){
    const lines=String(text??'').split('\n');
    for(const f of fences(text).reverse()){
      if(!isTasks(f))continue;
      const list=read(f.body,!f.closed&&!done);
      if(!list&&(f.closed||done))continue;
      const plain=s=>one(s).replace(/[*`]/g,'');
      const md=list?['',...list.map((t,i)=>(i+1)+'. **'+plain(t.title)+'**'+(t.details?' '+one(t.details):'')+(t.files.length?' '+t.files.map(x=>'`'+plain(x)+'`').join(' '):'')),'']:['','*Writing the task list…*',''];
      lines.splice(f.from,f.to-f.from+1,...md);
    }
    return lines.map(l=>{const m=l.match(VERDICT);if(!m)return l;
      const rest=l.slice(m[0].length).replace(/^[\s:.,–—-]+/,'').trim();
      return '**'+(m[1].toLowerCase()==='pass'?'Verdict: passed':'Verdict: needs fixes')+'**'+(rest?' '+rest:'')}).join('\n');
  }

  // ---------- small DOM helpers ----------
  const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
  const put=(n,text)=>{if(n.textContent!==text)n.textContent=text};
  const flag=(n,k,v)=>{if(n.dataset[k]!==v)n.dataset[k]=v};
  // Run fn only when key changed since the last time for this node.
  const when=(n,key,fn)=>{if(n._key!==key){n._key=key;fn()}};
  function arrange(parent,want){
    for(const c of [...parent.children])if(!want.includes(c))c.remove();
    want.forEach((c,i)=>{if(parent.children[i]!==c)parent.insertBefore(c,parent.children[i]||null)});
  }
  const svg=d=>'<svg viewBox="0 0 20 20" aria-hidden="true">'+d+'</svg>';
  const ICON={
    plan:svg('<path d="M4 5h1M4 10h1M4 15h1M8 5h8M8 10h8M8 15h5"/>'),
    build:svg('<path d="m7 6-4 4 4 4M13 6l4 4-4 4M11 4.500 9 15.500"/>'),
    audit:svg('<circle cx="9" cy="9" r="5"/><path d="m13 13 4 4M7 9l1.500 1.500L11.200 7.700"/>'),
    done:svg('<path d="m4 10.500 4 4 8-9"/>'),
    read:svg('<path d="M5 3h7l3 3v11H5zM8 9h4M8 12h4"/>'),
    edit:svg('<path d="m4 16 .800-3.600L13 4.200l2.800 2.800-8.200 8.200zM11.500 5.700l2.800 2.800"/>'),
    make:svg('<path d="M5 3h7l3 3v11H5zM10 8.500v5M7.500 11h5"/>'),
    find:svg('<circle cx="9" cy="9" r="5"/><path d="m13 13 4 4"/>'),
    run:svg('<path d="m4 6 4 4-4 4M10 14h6"/>'),
    web:svg('<circle cx="10" cy="10" r="7"/><path d="M3 10h14M10 3c-5 5-5 9 0 14M10 3c5 5 5 9 0 14"/>'),
    tool:svg('<circle cx="10" cy="10" r="2.500"/><path d="M10 3v3M10 14v3M3 10h3M14 10h3"/>')
  };

  // ---------- Plan > Build > Audit > Done ----------
  const STAGES=[['plan','Plan'],['build','Build'],['audit','Audit'],['done','Done']];
  function states(p,tasks){
    const s={plan:['now','todo','todo','todo'],wait:['wait','todo','todo','todo'],build:['ok','now','todo','todo'],audit:['ok','ok','now','todo'],done:['ok','ok','ok','ok']}[p.stage];
    if(s)return s;
    const at=!tasks.length?0:tasks.some(t=>t.state!=='ok')?1:2,end=p.stage==='failed'?'bad':'off';
    return STAGES.map((_,i)=>i<at?'ok':i===at?end:'todo');
  }
  function pipe(el,t){
    const p=t?.pipe;el.hidden=!p;if(!p)return;
    if(!el._pipe){
      el.classList.add('tvPipe');el.setAttribute('role','group');el.setAttribute('aria-label','Team progress');
      const track=make('div','tvTrack'),chips=make('ol','tvChips'),nodes=[],links=[];
      STAGES.forEach(([k],i)=>{
        if(i){const l=make('span','tvLink');l.append(make('i'));l.setAttribute('aria-hidden','true');track.append(l);links.push(l)}
        const n=make('span','tvStage');n.innerHTML='<span class="tvNode">'+ICON[k]+'</span><span class="tvName"></span>';track.append(n);nodes.push(n);
      });
      const round=make('span','tvRound');track.append(round);el.replaceChildren(track,chips);el._pipe={nodes,links,round,chips};
    }
    const ui=el._pipe,tasks=Array.isArray(p.tasks)?p.tasks:[],s=states(p,tasks),ok=tasks.filter(x=>x.state==='ok').length;
    ui.nodes.forEach((n,i)=>{
      flag(n,'s',s[i]);
      const label=i===0&&s[0]==='wait'?'Waiting for your OK':i===1&&tasks.length?'Build '+ok+'/'+tasks.length:s[i]==='bad'?STAGES[i][1]+' failed':s[i]==='off'?'Stopped':STAGES[i][1];
      put($('.tvName',n),label);
      if(s[i]==='now'||s[i]==='wait')n.setAttribute('aria-current','step');else n.removeAttribute('aria-current');
    });
    ui.links.forEach((l,i)=>flag(l,'s',s[i+1]==='now'?'live':s[i+1]==='todo'?'todo':'ok'));
    const r=+p.round||0,max=+p.fixes||0;ui.round.hidden=!r;put(ui.round,'Fix round '+r+(max?' of '+Math.max(max,r):''));
    ui.chips.hidden=!tasks.length;
    tasks.forEach((x,i)=>{
      let c=ui.chips.children[i];
      if(!c){c=make('li','tvChip');c.innerHTML='<i class="tvMark"></i><span></span><small></small>';ui.chips.append(c)}
      flag(c,'s',x.state||'todo');put($('span',c),one(x.title));put($('small',c),x.who||'');
      const tip=one(x.title)+(x.who?' · '+x.who:'')+' · '+({now:'working',ok:'done',failed:'failed'}[x.state]||'waiting');if(c.title!==tip)c.title=tip;
    });
    while(ui.chips.children.length>tasks.length)ui.chips.lastChild.remove();
  }

  // ---------- one model's live steps and changed files ----------
  const KINDS={read:['read','Reading','Read'],edit:['edit','Editing','Edited'],multiedit:['edit','Editing','Edited'],notebookedit:['edit','Editing','Edited'],write:['make','Creating','Created'],
    grep:['find','Searching','Searched'],glob:['find','Finding files','Found files'],run:['run','Running','Ran'],bash:['run','Running','Ran'],powershell:['run','Running','Ran'],shell:['run','Running','Ran'],
    websearch:['web','Searching the web','Searched the web'],webfetch:['web','Opening','Opened'],image:['make','Creating an image','Created an image'],agent:['tool','Asking a helper','Asked a helper'],task:['tool','Asking a helper','Asked a helper']};
  const kind=s=>KINDS[String(s.tool||'').toLowerCase()]||['tool','Using '+one(s.tool||'a tool'),'Used '+one(s.tool||'a tool')];
  const FILES=/^(?:read|edit|multiedit|notebookedit|write|webfetch)$/i;
  function short(s){
    const text=one(s.text).replace(/^\$ /,'');
    if(!FILES.test(s.tool||'')||/^https?:/.test(text))return text;
    return text.split(', ').map(x=>x.split(/[\\/]/).filter(Boolean).slice(-2).join('/')).join(', ');
  }
  const failed=s=>s.ok===false;
  const phrase=(s,live)=>{const k=kind(s);return live?k[1]:failed(s)?k[1]+' failed':s.ok?k[2]:k[1]};
  const bar=n=>Math.round(Math.min(30,4+Math.log2(n+1)*4));
  function delta(n,add,del){
    when(n,add+'|'+del,()=>{
      n.replaceChildren();
      for(const [v,cls,sign] of [[add,'add','+'],[del,'del','−']])if(v>0){const b=make('i',cls);b.style.width=bar(v)+'px';n.append(make('b',cls,sign+v),b)}
      n.hidden=!n.childNodes.length;
    });
  }
  function stepRow(s){
    const r=make('li','tvStep');r.innerHTML='<span class="tvDot"></span><span class="tvVerb"></span><span class="tvWhat"></span><span class="tvDelta"></span><i class="tvMark"></i>';
    $('.tvDot',r).innerHTML=ICON[kind(s)[0]];return r;
  }
  const sum=(list,k)=>list.reduce((n,f)=>n+(+f[k]||0),0);
  // Rows far from view are dropped and built again later, so what was opened is remembered by message.
  const opened=new Set(),remember=(key,on)=>on?opened.add(key):opened.delete(key);
  // Replaces only what differs, from the first changed block on: a long streaming reply keeps the part already written.
  function patch(el,html){
    const t=document.createElement('template');t.innerHTML=html;const want=[...t.content.childNodes];
    let i=0;while(i<want.length&&el.childNodes[i]?.isEqualNode(want[i]))i++;
    while(el.childNodes.length>i)el.lastChild.remove();
    el.append(...want.slice(i));
  }
  function work(el,m){
    const steps=(Array.isArray(m.steps)?m.steps:[]).filter(Boolean),files=m.streaming||!Array.isArray(m.files)?[]:m.files;
    el.hidden=!steps.length&&!files.length;
    if(el.hidden&&!el._work)return;
    if(!el._work||el._work.id!==m.id){
      el.classList.add('tvWork');
      const more=make('button','tvMore');more.type='button';
      const list=make('ol','tvSteps'),box=make('div','tvFiles');
      box.innerHTML='<div class="tvFilesHead"><b></b><span class="tvDelta"></span><span class="sp"></span><span class="tvUndone">Undone</span><button type="button" data-act="diff">View changes</button><button type="button" data-act="undo">Undo</button></div><ul></ul>';
      const w=el._work={id:m.id,open:opened.has('work|'+m.id),rows:new Map(),more,list,box};
      more.onclick=e=>{e.stopPropagation();w.open=!w.open;remember('work|'+w.id,w.open);work(el,w.m)};
      el.replaceChildren(more,list,box);
    }
    const w=el._work;w.m=m;
    const hidden=Math.max(0,steps.length-6),shown=w.open?steps:steps.slice(-6),want=[];
    w.more.hidden=!hidden;put(w.more,w.open?'Show fewer steps':'Show all '+steps.length+' steps');w.more.setAttribute('aria-expanded',String(w.open));
    const keep=new Set();
    for(const s of shown){
      let r=w.rows.get(s.id);if(!r){r=stepRow(s);w.rows.set(s.id,r)}
      keep.add(s.id);want.push(r);
      const live=!!m.streaming&&s.ok===undefined;
      flag(r,'s',live?'now':failed(s)?'failed':s.ok?'ok':'off');
      const own=!failed(s)&&window.tandemAI?.tool(m,kind(s)[0],live||!s.ok);put($('.tvVerb',r),own||phrase(s,live));const what=$('.tvWhat',r);put(what,short(s));if(what.title!==one(s.text))what.title=one(s.text);
      delta($('.tvDelta',r),+s.add||0,+s.del||0);
    }
    for(const id of w.rows.keys())if(!keep.has(id))w.rows.delete(id);
    arrange(w.list,want);w.list.hidden=!want.length;
    w.box.hidden=!files.length;
    if(files.length)when(w.box,JSON.stringify([files,!!m.undone]),()=>{
      put($('b',w.box),files.length+(files.length===1?' file changed':' files changed'));
      delta($('.tvFilesHead .tvDelta',w.box),sum(files,'add'),sum(files,'del'));
      $('.tvUndone',w.box).hidden=!m.undone;$('[data-act=undo]',w.box).hidden=!!m.undone;
      $('ul',w.box).replaceChildren(...files.slice(0,40).map(f=>{
        const li=make('li'),name=make('span','tvWhat',one(f.path)),d=make('span','tvDelta');name.title=one(f.path);delta(d,+f.add||0,+f.del||0);li.append(name,d);return li;
      }),...(files.length>40?[make('li','tvRest','and '+(files.length-40)+' more')]:[]));
    });
  }

  // ---------- the right panel as a group chat ----------
  const me=()=>window.meName?.()||'You';
  const ROLE={planner:'Orchestrator',builder:'Worker',auditor:'Auditor'};
  const people=t=>t.type==='group'?t.members||[]:[t.member].filter(Boolean);
  function headOf(from,to,time,ico){
    const h=make('header','tvHead');h.innerHTML='<span class="tvIco"></span><b class="tvFrom"></b><span class="tvArrow" aria-label="to">→</span><span class="tvTo"></span><span class="tvRole" hidden></span><span class="tvVerdict" hidden></span><time></time>';
    paintHead(h,from,to,time,ico);return h;
  }
  function paintHead(h,from,to,time,ico=''){
    put($('.tvFrom',h),from);put($('.tvTo',h),to);$('.tvArrow',h).hidden=!to;put($('time',h),time?hhmm(time):'');
    const i=$('.tvIco',h);when(i,ico,()=>{i.innerHTML=ico;i.hidden=!ico});
  }
  // Long text is clamped; the button stays put while the text above it changes.
  function clamp(row,key,body,long){
    const btn=row['_'+key],open=!!row[key+'Open'];
    body.classList.toggle('tvClamp',long&&!open);btn.hidden=!long;put(btn,open?'Show less':'Show more');btn.setAttribute('aria-expanded',String(open));
  }
  function moreBtn(row,key,repaint){
    const b=make('button','tvMore');b.type='button';b.hidden=true;b.onclick=()=>{row[key+'Open']=!row[key+'Open'];remember(key+'|'+row._m.id,row[key+'Open']);repaint()};row['_'+key]=b;return b;
  }
  const isLong=s=>s.length>620||s.split('\n').length>12;
  function dockRow(){
    const r=make('article','tvMsg'),say=make('div','tvBubble');
    say.innerHTML='<div class="md tvText"></div><div class="tvLive" hidden><i class="tvMark"></i><span></span></div><div class="tvSum" hidden></div>';
    r.append(headOf('','',0),say);say.append(moreBtn(r,'text',()=>paintRow(r,true)));return r;
  }
  function paintTask(r,m){
    if(!m.task){r._hand?.remove();r._hand=null;return}
    if(!r._hand){
      const b=r._hand=make('div','tvHand');
      b.append(headOf('','',0),make('strong'),make('p','tvText'));b.append(moreBtn(r,'task',()=>paintTask(r,r._m)));r.prepend(b);
    }
    const k=m.task,b=r._hand;
    paintHead($('header',b),k.from||'Orchestrator',m.label||'Worker',m.time);
    put($('strong',b),(k.n?'Task '+k.n+(k.of?' of '+k.of:'')+': ':'')+one(k.title));
    const text=String(k.details||'').trim(),p=$('p',b);put(p,text);p.hidden=!text;clamp(r,'task',p,isLong(text));
  }
  function paintRow(r,force){
    const m=r._m,t=r._t,mine=m.who==='you',note=!mine&&(m.who==='tandem'||!m.provider);
    const names=new Map(people(t).map(x=>[x.id,x.label])),planner=t.mode==='team'&&names.get(t.team?.planner);
    const to=note?'':mine?((m.to||[]).map(id=>names.get(id)).filter(Boolean).join(', ')||planner||(t.type==='group'?'Everyone':names.values().next().value||'')):m.dir||(t.type==='group'?'Everyone':'You');
    const last=m.streaming&&Array.isArray(m.steps)?m.steps.at(-1):null,files=!m.streaming&&Array.isArray(m.files)?m.files:[];
    const sig=[me(),m.streaming,m.text,m.error,m.note,m.time,m.label,m.role,m.undone,to,last&&last.id+last.ok+last.text,m.steps?.length,files.length,m.task?.title,m.task?.details].join('\u0001');
    if(!force&&r._sig===sig)return;r._sig=sig;
    r.className='tvMsg'+(mine?' you':note?' note':'')+(m.streaming?' live':'');flag(r,'provider',mine||note?'':m.provider);{const a=mine||note?null:window.tandemAI?.of(m);if(a){r.dataset.ai=a.id;r.style.setProperty('--ai',a.rgb)}else delete r.dataset.ai}
    paintTask(r,m);
    const h=r.querySelector(':scope>header');paintHead(h,mine?me():m.label||'Team',to==='You'?me():to,m.time,mine||note?'':r._badge(m));
    const role=$('.tvRole',h);role.hidden=!ROLE[m.role];put(role,ROLE[m.role]||'');
    const v=m.role==='auditor'?verdict(m.text):'',vb=$('.tvVerdict',h);vb.hidden=!v;flag(vb,'v',v);put(vb,v==='pass'?'✓ Passed':v==='fix'?'Needs fixes':'');
    const say=$('.tvBubble',r),body=$('.md',say),text=String(m.text||'');
    when(body,[text,m.error,!!m.streaming].join('\u0001'),()=>{
      if(text)patch(body,mine?esc(text).replace(/\n/g,'<br>'):md(pretty(text,!m.streaming)));
      else body.replaceChildren();
      if(m.error)body.append(make('p','tvErr',m.error));
    });
    body.hidden=!text&&!m.error;
    const live=$('.tvLive',say);live.hidden=!m.streaming;
    if(m.streaming)put($('span',live),last&&last.ok===undefined?cap((window.tandemAI?.tool(m,kind(last)[0],true)||phrase(last,true))+' '+short(last),90)+'…':m.note||(text?'Writing…':window.tandemAI?.verb(m)||'Thinking…'));
    const s=$('.tvSum',say);s.hidden=!files.length;
    if(files.length)put(s,files.length+(files.length===1?' file':' files')+' changed · +'+sum(files,'add')+' −'+sum(files,'del')+(m.undone?' · undone':''));
    clamp(r,'text',body,!m.streaming&&isLong(text));
  }
  function dock(el,t,ctx={}){
    if(!el._dock||el._dock.id!==t.id)el._dock={id:t.id,rows:new Map()};
    el.classList.add('tvDock');
    const rows=el._dock.rows,want=[],keep=new Set();
    for(const m of ctx.msgs||t.msgs||[]){
      let r=rows.get(m.id);if(!r){r=dockRow();for(const k of ['text','task'])r[k+'Open']=opened.has(k+'|'+m.id);rows.set(m.id,r)}
      r._m=m;r._t=t;r._badge=x=>ctx.badge?ctx.badge(x):'';
      paintRow(r);keep.add(m.id);want.push(r);
    }
    for(const id of rows.keys())if(!keep.has(id))rows.delete(id);
    if(!want.length)want.push(el._dock.empty||=make('p','tvEmpty','The group chat appears here: who said what, and to whom.'));
    arrange(el,want);
  }
  // ---------- the Work tab: every model in the chat as a card, with what it is doing right now ----------
  const mins=ms=>{const s=Math.max(0,Math.floor(ms/1000));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
  function workCard(){
    const c=make('section','tvCard');c.innerHTML='<header><span class="tvIco"></span><b></b><span class="tvRole" hidden></span><span class="sp"></span><time></time></header><div class="tvNow"><i class="tvMark"></i><span></span></div><div class="tvTask" hidden></div><div class="tvSay" hidden></div><div class="cxWork"></div>';
    $('.cxWork',c).addEventListener('click',e=>{const a=e.target.closest('[data-act]')?.dataset.act;if(a)c._act?.(a,c._m)});return c;
  }
  function board(el,t,ctx={}){
    if(!el._board||el._board.id!==t.id){el._board={id:t.id,cards:new Map(),pipe:make('div'),list:make('div','tvCards')};el.replaceChildren(el._board.pipe,el._board.list)}
    el.classList.add('tvBoard');const b=el._board,team=t.team||{},all=t.msgs||[];
    pipe(b.pipe,t);
    const rank=m=>t.mode!=='team'?1:m.id===team.planner?0:m.id===team.auditor?2:1;
    const list=[...people(t)].sort((x,y)=>rank(x)-rank(y)),want=[],busy=!!ctx.busy;
    // A worker with several tasks at once gets a card for each.
    const jobs=list.flatMap(p=>{const mine=all.filter(m=>m.who===p.id),on=mine.filter(m=>m.streaming);return (on.length?on:[mine.at(-1)]).map((m,i)=>({p,m,key:p.id+(i?'#'+i:'')}))});
    for(const {p,m,key} of jobs){
      let c=b.cards.get(key);if(!c){c=workCard();b.cards.set(key,c)}want.push(c);
      const live=!!m?.streaming,steps=Array.isArray(m?.steps)?m.steps:[],last=steps.at(-1);
      const a=window.tandemAI?.of(m||p);if(a){c.dataset.ai=a.id;c.style.setProperty('--ai',a.rgb)}else delete c.dataset.ai;flag(c,'provider',p.provider||'');
      const ico=ctx.badge?.(m||{...p,who:p.id})||'';when($('.tvIco',c),ico,()=>{$('.tvIco',c).innerHTML=ico});
      put($('header b',c),p.label);
      const r=t.mode!=='team'?'':ROLE[m?.role]||['Orchestrator','Worker','Auditor'][rank(p)],role=$('.tvRole',c);role.hidden=!r;put(role,r);
      const state=live?'now':!m?'todo':m.error?'failed':'ok';flag(c,'s',state);flag($('.tvNow',c),'s',state);
      put($('.tvNow span',c),live?last&&last.ok===undefined?cap((window.tandemAI?.tool(m,kind(last)[0],true)||phrase(last,true))+' '+short(last),110):m.note||(m.text?'Writing the answer':window.tandemAI?.verb(m)||'Thinking'):!m?busy?'Waiting for its turn':'Ready':m.error?cap(m.error,140):steps.length?'Finished · '+steps.length+(steps.length===1?' step':' steps'):'Answered');
      put($('time',c),live?mins(Date.now()-m.time):m?hhmm(m.time):'');
      const task=$('.tvTask',c);task.hidden=!m?.task;if(m?.task)put(task,'Task '+(m.task.n||1)+(m.task.of?' of '+m.task.of:'')+': '+one(m.task.title));
      // The end of what it is writing, so a model without tools still shows progress.
      const say=$('.tvSay',c),text=live&&!(last&&last.ok===undefined)?one(String(m.text||'').slice(-260)):'';say.hidden=!text;put(say,text);
      c._m=m;c._act=ctx.act;const w=$('.cxWork',c);if(m)work(w,m);else w.hidden=true;
    }
    for(const id of b.cards.keys())if(!jobs.some(j=>j.key===id))b.cards.delete(id);
    if(!want.length)want.push(b.empty||=make('p','tvEmpty','Add a model to this chat to see it work here.'));
    arrange(b.list,want);
  }
  window.teamView={parseTasks,wave,verdict,pretty,pipe,work,dock,board,patch};
})();
