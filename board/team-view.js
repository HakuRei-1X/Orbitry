// What a team of models is doing: the Plan > Build > Audit strip, each model's live steps, and the group chat panel.
// Only draws; tabs.js runs the team and owns the data.
(()=>{
  const one=s=>String(s??'').replace(/\s+/g,' ').trim();
  const wrong=m=>m.error&&window.orbitryGuide?.plain(m)||m.error;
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
      const worker=str(x.worker)||str(x.builder);return title?{title:cap(title,200),details,files,...(after.length?{after}:{}),...(worker?{worker:worker.slice(0,80)}:{})}:null;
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
  // task.give: the member the user chose. held: stopped tasks waiting for the user; what depends on them waits too.
  function wave(tasks,open,crew,turn=0,max=4,held=[]){
    const pick=[],used=new Set(),left=[...open,...held];
    for(const i of open){
      if(pick.length>=max)break;
      const x=tasks[i],before=left.filter(j=>j<i);
      if((x.after||[]).some(n=>n-1<i&&left.includes(n-1))||before.some(j=>clash(tasks[j],x)))continue;
      if(x.give&&x.give.kind==='agent'&&used.has(x.give.id))continue;
      let who=x.give||null;for(let k=0;k<crew.length&&!who;k++){const c=crew[(turn+pick.length+k)%crew.length];if(c.kind!=='agent'||!used.has(c.id))who=c}
      if(!who)continue;used.add(who.id);pick.push({i,who});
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
      if(!list&&f.lang==='tasks'&&(f.closed||done)&&/^\s*(\[\s*\]\s*)?$/.test(f.body.join('\n'))){lines.splice(f.from,f.to-f.from+1);continue} // Nothing left to do: no empty box.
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
    if(p.stage==='build'&&p.hold)return ['ok','wait','todo','todo'];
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
    const skip=[p.skip?.plan,false,p.skip?.audit,false];ui.links.forEach((l,i)=>{l.hidden=i===0?!!skip[0]:i===2?!!skip[2]:false});
    ui.nodes.forEach((n,i)=>{
      n.hidden=!!skip[i];
      flag(n,'s',s[i]);
      const label=i===0&&s[0]==='wait'?'Waiting for your OK':i===1&&s[1]==='wait'?'Waiting for you':i===1&&tasks.length?'Build '+ok+'/'+tasks.length:s[i]==='bad'?STAGES[i][1]+' failed':s[i]==='off'?'Stopped':STAGES[i][1];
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
      const tip=one(x.title)+(x.who?' · '+x.who:'')+' · '+({now:'working',ok:'done',failed:'failed',held:'stopped, waiting for you',skip:'left out'}[x.state]||'waiting');if(c.title!==tip)c.title=tip;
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
  // The changed lines of one edit: old and new line numbers, what went and what came.
  const extOf=p=>(/\.(\w+)$/.exec(p)||[])[1]?.toLowerCase()||'';
  function codeBox(s,m){
    const box=make('div','tvCode'),bar=make('div','tvCodeBar'),side=make('button'),body=make('div','tvLines');side.type='button';side.title='Compare';side.setAttribute('aria-label','Compare');side.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="10" rx="1"/><path d="M8 3v10"/></svg>';
    side.onclick=e=>{e.stopPropagation();const p=one(s.text)||'file';window.reviewChanges({cwd:m.cwd||'',files:[{path:p,add:+s.add||0,del:+s.del||0}],patch:/^diff --git /.test(s.diff)?s.diff.replace(/^diff --git .*\n/gm,(x,i)=>i?'':x):'diff --git a/x b/x\n'+s.diff,note:''})};
    bar.append(make('span','','Diff'),side);let l=0,r=0;
    for(const text of s.diff.split('\n')){
      const h=/^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(text);if(h){l=+h[1]||1;r=+h[2]||1;if(body.firstChild)body.append(make('div','tvGap','⋯'));continue}
      if(text.startsWith('diff --git ')){body.append(make('div','tvGap',text.replace(/^diff --git a\/.* b\//,'')));continue}
      const k=text[0];if(!'+- '.includes(k||'x'))continue;const row=make('div',k==='+'?'add':k==='-'?'del':''),code=make('code');
      row.append(make('small','',k==='+'?'':String(l++)),make('small','',k==='-'?'':String(r++)),make('i','',k==='+'?'+':k==='-'?'−':''),code);window.hlCode(code,text.slice(1),extOf(s.text||''));body.append(row);
    }
    box.append(bar,body);return box;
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
  // brief: a card in the Work tab shows the steps only. The thinking is in the chat.
  function work(el,m,brief=false){
    const steps=(Array.isArray(m.steps)?m.steps:[]).filter(Boolean),files=m.streaming||!Array.isArray(m.files)?[]:m.files;
    el.hidden=!steps.length&&!files.length;
    if(el.hidden&&!el._work)return;
    if(!el._work||el._work.id!==m.id){
      el.classList.add('tvWork');
      const more=make('button','tvMore');more.type='button';
      const list=make('ol','tvSteps'),box=make('div','tvFiles');
      box.innerHTML='<div class="tvFilesHead"><b></b><span class="tvDelta"></span><span class="sp"></span><span class="tvUndone">Undone</span><button type="button" data-act="diff">View changes</button><button type="button" data-act="undo">Undo</button></div><ul></ul>';
      const w=el._work={id:m.id,open:opened.has('work|'+m.id),rows:new Map(),more,list,box};
      more.onclick=e=>{e.stopPropagation();w.open=!w.open;remember('work|'+w.id,w.open);work(el,w.m,brief)};
      el.replaceChildren(more,list,box);
    }
    const w=el._work;w.m=m;
    const hidden=Math.max(0,steps.length-6),shown=w.open?steps:steps.slice(-6),want=[];
    w.more.hidden=!hidden;put(w.more,w.open?'Show fewer steps':'Show all '+steps.length+' steps');w.more.setAttribute('aria-expanded',String(w.open));
    const keep=new Set();
    const later=(!brief&&Array.isArray(m.thinks)?m.thinks:[]).map((x,i)=>[x,i]).filter(([x])=>x.after&&x.text.trim()),has=new Set(steps.map(s=>s.id));
    const think=list=>{for(const [x,i] of list){const k='think|'+i;let r=w.rows.get(k);if(!r){r=make('li','tvThought');w.rows.set(k,r)}keep.add(k);want.push(r);window.orbitryThought?.(r,m,x,i)}};
    if(w.open||!hidden)think(later.filter(([x])=>!has.has(x.after)));
    for(const s of shown){
      let r=w.rows.get(s.id);if(!r){r=stepRow(s);w.rows.set(s.id,r)}
      keep.add(s.id);want.push(r);
      const live=!!m.streaming&&s.ok===undefined;
      flag(r,'s',live?'now':failed(s)?'failed':s.ok?'ok':'off');
      const own=!failed(s)&&window.orbitryAI?.tool(m,kind(s)[0],live||!s.ok);put($('.tvVerb',r),own||phrase(s,live));const what=$('.tvWhat',r);put(what,short(s));if(what.title!==one(s.text))what.title=one(s.text);
      delta($('.tvDelta',r),+s.add||0,+s.del||0);
      const key='code|'+m.id+'|'+s.id,open=!!s.diff&&opened.has(key);let see=$('.tvSee',r);
      if(s.diff&&!see){see=make('button','tvSee');see.type='button';$('.tvDelta',r).after(see);see.onclick=e=>{e.stopPropagation();const k='code|'+w.m.id+'|'+s.id;remember(k,!opened.has(k));work(el,w.m,brief)}}
      if(see){see.hidden=!s.diff;put(see,'Diff');see.setAttribute('aria-expanded',String(open))}
      if(open){const id='code|'+s.id;let c=w.rows.get(id);if(!c){c=make('li','tvCodeRow');w.rows.set(id,c)}when(c,s.diff,()=>c.replaceChildren(codeBox(s,m)));keep.add(id);want.push(c)}
      think(later.filter(([x])=>x.after===s.id));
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
  const roleOf=(t,m)=>m.step?.name||ROLE[m.role]&&(t.team?.names?.[m.role]||ROLE[m.role])||'';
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
    const m=r._m,t=r._t,mine=m.who==='you',note=!mine&&(m.who==='orbitry'||!m.provider);
    const names=new Map(people(t).map(x=>[x.id,x.label])),planner=t.mode==='team'&&names.get(t.team?.planner);
    const to=note?'':mine?((m.to||[]).map(id=>names.get(id)).filter(Boolean).join(', ')||planner||(t.type==='group'?'Everyone':names.values().next().value||'')):m.dir||(t.type==='group'?'Everyone':'You');
    const last=m.streaming&&Array.isArray(m.steps)?m.steps.at(-1):null,files=!m.streaming&&Array.isArray(m.files)?m.files:[];
    const sig=[me(),m.streaming,m.text,wrong(m),m.note,m.time,m.label,m.role,m.undone,to,last&&last.id+last.ok+last.text,m.steps?.length,files.length,m.task?.title,m.task?.details].join('\u0001');
    if(!force&&r._sig===sig)return;r._sig=sig;
    r.className='tvMsg'+(mine?' you':note?' note':'')+(m.streaming?' live':'');flag(r,'provider',mine||note?'':m.provider);{const a=mine||note?null:window.orbitryAI?.of(m);if(a){r.dataset.ai=a.id;r.style.setProperty('--ai',a.rgb)}else delete r.dataset.ai}
    paintTask(r,m);
    const h=r.querySelector(':scope>header');paintHead(h,mine?me():m.label||'Team',to==='You'?me():to,m.time,mine||note?'':r._badge(m));
    const role=$('.tvRole',h),said=roleOf(t,m);role.hidden=!said;put(role,said);
    const v=m.role==='auditor'?verdict(m.text):'',vb=$('.tvVerdict',h);vb.hidden=!v;flag(vb,'v',v);put(vb,v==='pass'?'✓ Passed':v==='fix'?'Needs fixes':'');
    const say=$('.tvBubble',r),body=$('.md',say),text=String(m.text||'');
    when(body,[text,wrong(m),!!m.streaming].join('\u0001'),()=>{
      if(text)patch(body,(window.orbitryTabs?.hue||((t,h)=>h))(t,mine?esc(text).replace(/\n/g,'<br>'):md(pretty(text,!m.streaming))));
      else body.replaceChildren();
      if(m.error)body.append(make('p','tvErr',wrong(m)));
    });
    body.hidden=!text&&!m.error;
    const live=$('.tvLive',say);live.hidden=!m.streaming;
    if(m.streaming)put($('span',live),last&&last.ok===undefined?cap((window.orbitryAI?.tool(m,kind(last)[0],true)||phrase(last,true))+' '+short(last),90)+'…':m.note||(text?'Writing…':window.orbitryAI?.verb(m)||'Thinking…'));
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
    const c=make('section','tvCard');c.innerHTML='<header><span class="tvIco"></span><b></b><span class="tvTools"></span><span class="tvRole" hidden></span><span class="sp"></span><time></time></header><div class="tvNow"><i class="tvMark"></i><span></span></div><div class="tvTask" hidden></div><div class="tvSay" hidden></div><div class="cxWork"></div>';
    $('.cxWork',c).addEventListener('click',e=>{const a=e.target.closest('[data-act]')?.dataset.act;if(a)c._act?.(a,c._m)});$('.tvTools',c).onclick=e=>{if(e.target.closest('.cxNick'))c._nick?.()};return c;
  }
  // ---------- the task board: Waiting > Building > Checking > Done ----------
  const COLS=[['todo','Waiting'],['now','Building'],['check','Checking'],['done','Done']];
  const column=(x,p)=>x.state==='now'?'now':x.state==='ok'?p.stage==='done'?'done':'check':x.state==='fix'||x.state==='skip'?'done':'todo';
  // Why a task is not running yet, in the reader's words.
  function why(x,p,tasks,i){
    if(p.stage==='wait')return 'Waiting for your OK on the plan';
    if(['stopped','failed'].includes(p.stage))return 'Not started';
    const open=j=>['todo','now','held'].includes(tasks[j]?.state),need=(x.after||[]).filter(n=>n-1<i&&open(n-1));
    if(need.length)return 'Starts after '+one(tasks[need[0]-1].title);
    const j=tasks.findIndex((y,k)=>k<i&&open(k)&&clash({files:y.files||[]},{files:x.files||[]}));
    if(j>=0)return (x.files||[]).length&&(tasks[j].files||[]).length?'Shares files with '+one(tasks[j].title):'Starts after '+one(tasks[j].title);
    return 'Waiting for a free worker';
  }
  function jobCard(ctx){
    const c=make('section','tvCard tvJob');
    c.innerHTML='<header><button type="button" class="tvOpen" aria-expanded="false"><b></b></button><span class="tvRole" hidden></span><time></time></header><div class="tvWho"><span class="tvIco"></span><span></span></div><div class="tvNow"><i class="tvMark"></i><span></span></div><div class="tvSay" hidden></div><p class="tvAbout" hidden></p><div class="cxWork" hidden></div><div class="tvActs"><span class="tvDelta"></span><span class="sp"></span></div>';
    const acts=$('.tvActs',c);c._btn={};
    for(const [k,l] of [['diff','Changes'],['retry','Try again'],['give','Give to…'],['skip','Leave out'],['drop','Remove'],['stop','Stop']]){const b=make('button','',l);b.type='button';b.dataset.act=k;c._btn[k]=b;acts.append(b)}
    c.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b)return c._act?.(b.dataset.act,c._m,c._i,b);if(e.target.closest('.tvOpen')){c._open=!c._open;c._paint()}});
    return c;
  }
  function paintJob(c,x,i,t,ctx,past){
    const p=t.pipe,tasks=p.tasks,m=(t.msgs||[]).findLast(m=>m.role==='builder'&&!m.step&&m.time>=(p.at||0)&&m.task?.n===x.n&&(m.task.round||0)===(x.round||0));
    const col=past?'done':column(x,p),live=col==='now'&&!!m?.streaming,steps=m?.steps||[],last=steps.at(-1),running=!!ctx.busy&&!past;
    c._m=m;c._i=i;c._act=ctx.act;c._paint=()=>paintJob(c,x,i,t,ctx,past);
    flag(c,'s',live?'now':x.state==='held'||x.state==='failed'?'failed':col==='done'&&x.state!=='skip'?'ok':'todo');flag(c,'col',col);
    put($('.tvOpen b',c),one(x.title));$('.tvOpen',c).setAttribute('aria-expanded',String(!!c._open));$('.tvOpen',c).title=c._open?'Show less':'Show the details';
    const tag=$('.tvRole',c);tag.hidden=!x.round;put(tag,x.round?'Fix '+x.round:'');
    const who=m&&!(x.state==='todo'&&x.by)?m:x.by?{...people(t).find(y=>y.id===x.by),who:x.by}:null,a=who&&window.orbitryAI?.of(who);
    if(a){c.dataset.ai=a.id;c.style.setProperty('--ai',a.rgb)}else{delete c.dataset.ai;c.style.removeProperty('--ai')}
    const ico=who?ctx.badge?.(who)||'':'',w=$('.tvWho',c);w.hidden=!who;when($('.tvIco',c),ico,()=>{$('.tvIco',c).innerHTML=ico});put(w.lastChild,who?.label||x.who||'');
    put($('time',c),live?mins(Date.now()-m.time):m&&x.state!=='todo'?m.stats||'':'');
    const checker=people(t).find(y=>y.id===t.team?.auditor)?.label||'The auditor';
    put($('.tvNow span',c),live?last&&last.ok===undefined?cap((window.orbitryAI?.tool(m,kind(last)[0],true)||phrase(last,true))+' '+short(last),110):m.note||(m.text?'Writing the report':window.orbitryAI?.verb(m)||'Thinking')
      :x.state==='now'?'Starting':x.state==='held'?'Stopped. What should happen to it?':x.state==='failed'?cap(m&&wrong(m)||'Failed',140):x.state==='skip'?'Left out':x.state==='fix'?p.stage==='done'?'Passed after fixes':'Checked. '+checker+' asked for fixes'
      :col==='done'?p.skip?.audit?'Done':'Passed the check':col==='check'?p.stage==='audit'?checker+' is checking it':['stopped','failed'].includes(p.stage)?'Built, not passed':p.skip?.audit?'Built':'Built. Waiting for the check':why(x,p,tasks,i));
    flag($('.tvNow',c),'s',live||x.state==='now'||col==='check'&&p.stage==='audit'?'now':x.state==='failed'||x.state==='held'?'failed':col==='done'&&x.state!=='skip'?'ok':'todo');
    const say=$('.tvSay',c),text=live&&!(last&&last.ok===undefined)?one(String(m.text||'').slice(-200)):'';say.hidden=!text||!!c._open;put(say,text);
    const about=$('.tvAbout',c);about.hidden=!c._open;put(about,String(x.details||m?.task?.details||'').trim()+((x.files||[]).length?'\n'+x.files.join('\n'):''));
    const wk=$('.cxWork',c);if(m&&c._open)work(wk,m,true);else wk.hidden=true;
    const files=!live&&Array.isArray(m?.files)?m.files:[],d=$('.tvActs .tvDelta',c);delta(d,sum(files,'add'),sum(files,'del'));
    const early=running&&x.state==='todo'&&['wait','build'].includes(p.stage),held=running&&x.state==='held',after=!ctx.busy&&!past&&!!ctx.act&&['failed','stopped'].includes(p.stage)&&['failed','held','todo','now'].includes(x.state),on=running&&live&&p.stage==='build',B=c._btn;
    B.diff.hidden=!files.length||!!c._open;put(B.diff,files.length===1?'1 file':files.length+' files');B.diff.title='View changes';B.retry.hidden=!held&&!after;B.drop.hidden=!after;B.give.hidden=!after&&(!(early||held||on)||!ctx.others?.(m&&!early?m.who:x.by).length);B.skip.hidden=!(early||held);B.stop.hidden=!on;
    for(const k of ['give','drop','skip','stop','retry','diff'])B[k].setAttribute('aria-label',B[k].textContent.replace('…',' another AI')+': '+one(x.title));
    $('.tvActs',c).hidden=Object.values(B).every(b=>b.hidden);
    return col;
  }
  function kanban(b,t,ctx){
    if(!b.kan){
      b.kan=make('div','tvKan');b.cols=new Map();b.jobs=new Map();
      for(const [k,l] of COLS){const s=make('section','tvCol');s.dataset.col=k;s.innerHTML='<h3><span></span><small></small></h3><div class="tvList"></div>';put($('span',s),l);b.kan.append(s);b.cols.set(k,s)}
    }
    const p=t.pipe,rows=[...(p.past||[]).map((x,i)=>({x,i,past:true})),...p.tasks.map((x,i)=>({x,i,past:false}))],lists=new Map(COLS.map(([k])=>[k,[]])),keep=new Set();
    for(const {x,i,past} of rows){
      const key=(p.at||0)+':'+(x.round||0)+':'+x.n;keep.add(key);let c=b.jobs.get(key);if(!c){c=jobCard(ctx);b.jobs.set(key,c)}
      lists.get(paintJob(c,x,i,t,ctx,past)).push(c);
    }
    for(const k of b.jobs.keys())if(!keep.has(k))b.jobs.delete(k);
    for(const [k,s] of b.cols){const l=lists.get(k);put($('small',s),String(l.length));flag(s,'n',l.length?'some':'none');arrange($('.tvList',s),l)}
    // The tree reads this to light up the workers' step.
    const S=[...b.jobs.values()].map(c=>c.dataset.s);flag(b.kan,'s',p.tasks.some(x=>x.state==='now')&&ctx.busy||(t.msgs||[]).some(m=>m.streaming&&!m.step&&!m.event&&!['planner','auditor'].includes(m.role)&&t.team?.builders?.includes(m.who))?'now':S.includes('failed')?'failed':S.length&&S.every(x=>x==='ok')?'ok':'todo');
    return b.kan;
  }
  // The summary of the last round grows out of the cards above it: one twig per model, then what they said together.
  function sumCard(b,m,t,ctx){
    let c=b.sum;if(!c){
      c=b.sum=make('section','tvSumCard');c.innerHTML='<div class="tvTwigs"></div><div class="tvSumBox"><header><button type="button" class="tvOpen"><span class="tvIco"></span><b></b><small></small></button><span class="sp"></span><time></time></header><div class="tvNow" data-s="now"><i class="tvMark"></i><span></span></div><div class="md tvText"></div></div>';
      $('.tvOpen',c).onclick=()=>{const k='sum|'+c._m.id;remember(k,!opened.has(k));sumCard(b,c._m,c._t,c._ctx)};
      $('.tvTwigs',c).onclick=e=>{const x=e.target.closest('[data-msg]');if(x)c._ctx.show?.(x.dataset.msg)};
    }
    c._m=m;c._t=t;c._ctx=ctx;flag(c,'s',m.streaming?'now':'ok');const shut=opened.has('sum|'+m.id),a=window.orbitryAI?.of(m);if(a)c.style.setProperty('--ai',a.rgb);
    const ico=ctx.badge?.(m)||'';when($('.tvIco',c),ico,()=>{$('.tvIco',c).innerHTML=ico});{const l=String(m.label||''),k=l.lastIndexOf(' · ');put($('.tvOpen b',c),k<0?'Summary':l.slice(0,k));put($('small',c),'by '+l.slice(k<0?0:k+3))}put($('time',c),hhmm(m.time));
    $('.tvOpen',c).setAttribute('aria-expanded',String(!shut));$('.tvOpen',c).title=shut?'Show the summary':'Hide the summary';
    const live=$('.tvNow',c);live.hidden=!m.streaming||!!m.text;put($('span',live),'Reading the answers…');
    const body=$('.md',c);body.hidden=shut||!m.text;when(body,m.text+'|'+!!m.streaming,()=>patch(body,md(pretty(m.text||'',!m.streaming))));
    const i=(t.msgs||[]).indexOf(m),from=(t.msgs||[]).slice(0,i).findLastIndex(x=>x.who==='you'),last=new Map();for(const x of (t.msgs||[]).slice(from+1,i))if(x.text&&!x.event&&x.who!=='orbitry')last.set(x.who,x);
    const tw=[...last.values()];when($('.tvTwigs',c),JSON.stringify([shut,tw.map(x=>[x.id,x.label,x.text.length])]),()=>{$('.tvTwigs',c).hidden=shut;$('.tvTwigs',c).replaceChildren(...tw.map(x=>{const r=make('button','tvTwig');r.type='button';r.dataset.msg=x.id;r.title='Go to this answer';r.innerHTML='<b></b><span></span>';put($('b',r),x.label);put($('span',r),one(x.text).replace(/[#*_`>]+/g,'').slice(0,120));const k=window.orbitryAI?.of(x);if(k)r.style.setProperty('--ai',k.rgb);return r}))});
    requestAnimationFrame(()=>{const box=$('.tvSumBox',c);if(c.isConnected)c.style.setProperty('--trunk',box.offsetTop+21+'px')});
    return c;
  }
  function board(el,t,ctx={}){
    if(!el._board||el._board.id!==t.id){el._board={id:t.id,cards:new Map(),pipe:make('div'),list:make('div','tvCards')};el.replaceChildren(el._board.pipe,el._board.list)}
    el.classList.add('tvBoard');const b=el._board,team=t.team||{},all=t.msgs||[];
    pipe(b.pipe,t);
    const rank=m=>t.mode!=='team'?1:m.id===team.planner?0:m.id===team.auditor?2:1;
    const plan=t.mode==='team'&&t.pipe?.tasks?.length&&t.pipe.tasks[0].n?t.pipe:null;el.classList.toggle('hasKan',!!plan);
    // With a plan, the workers are on the task cards; the orchestrator and auditor keep their own.
    const list=(t.mode==='team'&&team.flow?.on?[]:[...people(t)]).sort((x,y)=>rank(x)-rank(y)).filter(m=>!plan||m.id===team.planner||m.id===team.auditor),want=[],busy=!!ctx.busy;
    // A worker with several tasks at once gets a card for each.
    const jobs=list.flatMap(p=>{const mine=all.filter(m=>m.who===p.id&&!m.step&&!(plan&&(m.role==='builder'||m.time<(plan.at||0)))),on=mine.filter(m=>m.streaming);return (on.length?on:[mine.at(-1)]).map((m,i)=>({p,m,key:p.id+(i?'#'+i:'')}))});
    if(t.mode==='team')for(const s of team.flow?.on?team.flow.nodes:team.steps||[]){const p=people(t).find(x=>x.id===s.who),m=all.findLast(m=>m.step?.id===s.id&&m.time>=((team.flow?.on?t.flow:t.pipe)?.at||0));if(p&&m)jobs.push({p,m,key:'s:'+s.id,step:s})}
    const cards=new Map(),place=(k,c)=>cards.set(k,[...(cards.get(k)||[]),c]);
    for(const {p,m,key,step} of jobs){
      let c=b.cards.get(key);if(!c){c=workCard();b.cards.set(key,c)}want.push(c);
      const spot=step?key:t.mode!=='team'?'models':m?.role&&m.role!=='builder'?m.role:m?.role==='builder'?'builder':p.id===team.planner?'planner':team.builders?.includes(p.id)?'builder':p.id===team.auditor?'auditor':'';if(t.mode!=='team'||m||busy)place(spot,c);
      const live=!!m?.streaming,steps=Array.isArray(m?.steps)?m.steps:[],last=steps.at(-1);
      const a=window.orbitryAI?.of(m||p);if(a){c.dataset.ai=a.id;c.style.setProperty('--ai',a.rgb)}else delete c.dataset.ai;flag(c,'provider',p.provider||'');
      const ico=ctx.badge?.(m||{...p,who:p.id})||'';when($('.tvIco',c),ico,()=>{$('.tvIco',c).innerHTML=ico});
      put($('header b',c),p.label);
      {const x=$('.tvTools',c),h=t.mode!=='team'&&ctx.edit?(ctx.edit.ring(p)+'<button type="button" class="cxNick" title="'+(p.job?'Role: '+esc(p.job.slice(0,200)):'Give it a nickname and a role')+'" aria-label="Name and role"'+(p.job?' data-job':'')+'><svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M3 13l.700-3L10.500 3.200l2.300 2.300L6 12.300z"/></svg></button>'):'';when(x,h,()=>{x.innerHTML=h});c._nick=()=>ctx.edit?.nick(p.id)}
      const names=team.names||{},r=t.mode!=='team'?'':step?step.name:roleOf(t,m||{})||[names.planner||'Orchestrator',names.builder||'Worker',names.auditor||'Auditor'][rank(p)],role=$('.tvRole',c);role.hidden=!r;put(role,r);
      const state=live?'now':!m?'todo':m.error?'failed':'ok';flag(c,'s',state);flag($('.tvNow',c),'s',state);
      put($('.tvNow span',c),live?last&&last.ok===undefined?cap((window.orbitryAI?.tool(m,kind(last)[0],true)||phrase(last,true))+' '+short(last),110):m.note||(m.text?cap((window.orbitryTabs?.doing?.(m)||'is writing…').replace(/^is /,'')):window.orbitryAI?.verb(m)||'Thinking'):!m?busy?'Waiting for its turn':'Ready':m.error?cap(wrong(m),140):steps.length?'Finished · '+steps.length+(steps.length===1?' step':' steps'):'Answered');
      put($('time',c),live?mins(Date.now()-m.time):m?hhmm(m.time):'');
      const task=$('.tvTask',c);task.hidden=!m?.task;if(m?.task)put(task,'Task '+(m.task.n||1)+(m.task.of?' of '+m.task.of:'')+': '+one(m.task.title));
      // The end of what it is writing, so a model without tools still shows progress.
      const say=$('.tvSay',c),text=live&&!(last&&last.ok===undefined)?one(String(m.text||'').slice(-260)):'';say.hidden=!text;put(say,text);
      c._m=m;c._act=ctx.act;const w=$('.cxWork',c);if(m)work(w,m,true);else w.hidden=true;
    }
    for(const id of b.cards.keys())if(!jobs.some(j=>j.key===id))b.cards.delete(id);
    if(!want.length)want.push(b.empty||=make('p','tvEmpty','Add a model to this chat to see it work here.'));
    const kan=plan?kanban(b,t,ctx):null;
    const sum=all.findLast(m=>m.event==='recap'&&(m.streaming||m.text));const last=sum&&want[0]!==b.empty?sumCard(b,sum,t,ctx):null;
    arrange(b.list,ctx.edit&&people(t).length&&window.teamTree?window.teamTree.paint(b,t,ctx,{cards,kan,sum:last}):[...want,kan,last].filter(Boolean));
    const wide=b.wide||=(()=>{const w=make('button','tvWide');w.type='button';w.onclick=()=>window.orbitryDockFull?.();return w})();if(b.pipe.firstChild&&wide.parentNode!==b.pipe.firstChild)b.pipe.firstChild.append(wide);
    const isFull=!!el.closest('.dockFull');put(wide,isFull?'Back to chat':'Full board');wide.setAttribute('aria-pressed',String(isFull));
  }
  window.teamView={parseTasks,wave,verdict,pretty,pipe,work,dock,board,patch,phrase:s=>'is '+phrase(s,true).replace(/^./,c=>c.toLowerCase())+' '+short(s).slice(0,60)};
})();
