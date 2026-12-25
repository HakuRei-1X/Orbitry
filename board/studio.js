'use strict';
// Tools > Video tools, Blender and Safe copies. The work is done on this PC by studio.mjs, without a model and without tokens.
(()=>{
  const P=window.orbitryPlus,{el,btn,dialog,oneLine}=P,T=()=>window.orbitryTabs,K=()=>T().kit,cur=()=>T().find(T().active),Pg=window.orbitryPage;
  const call=async b=>{try{return await(await post('/studio',b)).json()}catch{return {error:'Orbitry did not answer.'}}},sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const size=n=>n>=1e9?(n/1e9).toFixed(1)+' GB':n>=1e6?(n/1e6).toFixed(n<1e7?1:0)+' MB':Math.max(1,Math.round(n/1e3))+' KB',clock=s=>{const m=Math.floor(s/60);return (m>=60?Math.floor(m/60)+':'+String(m%60).padStart(2,'0'):m)+':'+(s%60).toFixed(1).padStart(4,'0')},base=p=>String(p).split(/[\\/]/).pop();
  const needs=t=>{if(t?.cwd)return true;toast('Choose a project folder for this chat first.');return false};
  let st={};const status=async()=>{const r=await call({action:'status'});if(!r.error)st=r;return st};(function early(){if(!TOKEN)return setTimeout(early,300);setTimeout(status,1500)})();
  // ---------- what a model hears about these tools, only when the talk is about video or 3D ----------
  const VID=/\b(videos?|footage|subtitles?|captions?|clips?|trim|transcri\w+|silence|reels?|tiktok|youtube|shorts|vlog)\b|\.(mp4|mov|mkv|webm|avi|m4v|wav|mp3|srt)\b/i,TRI=/\b(blender|3d|bpy|meshe?s?|glb|gltf|fbx|topology|low.?poly|uv.?map)\b|\.(blend|obj|stl)\b/i;
  P.studio=(t,m)=>{
    if(!t.cwd||!st.cmd||t.type==='model'&&t.tools==='read')return '';const near=t.msgs.slice(-7).filter(x=>x!==m).map(x=>(x.text||'').slice(0,3000)+' '+(x.docs||[]).map(f=>f.path||f.name||f).join(' ')),s=[m.prompt||'',...near].join(' '),v=st.ffmpeg&&VID.test(s),d=st.blender&&TRI.test(s);if(!v&&!d)return '';
    return '[Tools on this PC for '+(v&&d?'video and 3D':v?'video':'3D')+'. Run them as a command in the project folder (in PowerShell with & in front). They make a new file and keep the original:\n'+st.cmd+(v?' video watch FILE':' blender look FILE')+'\n'+(v?'video: info, watch (pictures with times, plus the words), words, cut, silence, join, shrink, subtitles, burn. ':'')+(d?'blender: look (facts, problems, a picture), run FILE.blend SCRIPT.py (your own bpy script, makes or changes the scene and shows the result), render, export. After each change open the picture and fix what is wrong. ':'')+'Without arguments it lists every option. Make text files (.srt, .py) with your file tool, not inside the command.]\n\n';
  };
  // ---------- parts both pages share ----------
  function frame(id,title,t,kinds,sub){
    let alive=true,job='',pick='';const pg=Pg.open(id,title,{sub:t.cwd+(sub?' · '+sub:''),back:()=>{alive=false}});pg.body.classList.add('stBody');
    const side=el('div','stList'),q=el('input'),list=el('div','stFiles'),main=el('div','stMain'),need=el('div'),view=el('div','stWork'),bar=el('div','stJob');q.type='search';q.placeholder='Search files';q.setAttribute('aria-label','Search files');bar.hidden=true;bar.setAttribute('role','status');view.style.cssText='display:flex;flex-direction:column;gap:12px';side.append(q,list);main.append(need,view,bar);pg.body.append(side,main);
    const F={pg,main,need,view,t,files:[],get alive(){return alive},get pick(){return pick},get busy(){return !!job}};
    const paint=()=>{const s=q.value.trim().toLowerCase(),l=F.files.filter(f=>kinds.includes(f.kind)&&f.p.toLowerCase().includes(s));list.replaceChildren(...l.slice(0,200).map(f=>{const b=el('button','stFile'+(f.p===pick?' on':''));b.append(el('span','',f.p),el('small','',size(f.size)));b.title=f.p;b.onclick=()=>F.open(f.p);return b}));if(!l.length)list.append(el('p','plNote',s?'Nothing found.':'No such files in this project folder yet.'))};q.oninput=paint;
    F.load=async()=>{const r=await call({action:'files',cwd:t.cwd});if(!alive)return;if(r.error)return list.replaceChildren(el('p','plNote',r.error));F.files=r.files;paint()};
    F.open=p=>{pick=p;paint();F.show(p)};
    // One job with its progress. Resolves to the result, or null.
    F.run=async(b,said)=>{
      if(job){toast('Wait for the current job, or stop it.');return null}job='…';const r=await call({cwd:t.cwd,...b});if(!r.job){job='';bad(r.error||'It did not start.');return null}job=r.job;
      const s=el('span'),pr=el('progress'),x=btn('Stop',()=>call({action:'stop',job:r.job}));bar.className='stJob';bar.hidden=false;bar.replaceChildren(s,pr,x);let j;
      for(;;){j=await call({action:'job',job:r.job});if(!alive&&!j.done&&!j.error){await sleep(900);continue}s.textContent=(j.title||'Working')+(j.wait?' · waiting for the job before it':j.p>0?' · '+Math.round(j.p*100)+'%':'…');if(j.p>0)pr.value=j.p;if(j.done||j.error)break;await sleep(350)}
      job='';if(j.error){if(alive)bad(j.error);else toast(j.error);return null}const text=said?.(j.result);if(!alive){if(text)toast(text);return j.result}
      if(text){const o=btn('Close',()=>{bar.hidden=true}),f=j.result?.file;s.textContent=text;bar.replaceChildren(s,...(f&&!/\.(srt|vtt)$/.test(f)?[btn('Show it',()=>{bar.hidden=true;F.open(rel(f))})]:[]),o)}else bar.hidden=true;await F.load();return j.result;
    };
    const rel=f=>f.replace(/\\/g,'/').slice(t.cwd.replace(/[\\/]+$/,'').length+1),bad=m=>{bar.hidden=false;bar.className='stJob bad';bar.replaceChildren(el('span','',m),btn('Close',()=>{bar.hidden=true}))};
    F.want=(text,...b)=>{const d=el('div','stNeed');d.append(el('span','',text),...b);need.append(d)};
    F.install=(id,name)=>btn('Install '+name,async()=>{const r=await(await post('/setup',{action:'install',id})).json().catch(()=>({}));if(r.page){toast('Get it from its own website, then open this again.');return window.open(r.page)}if(r.job)await window.orbitrySteps({...r,kind:'install',id});await status();F.setup()},'btn go');
    return F;
  }
  const made=r=>'Made '+base(r.file)+(r.seconds?' · '+clock(r.seconds):'')+(r.saved?' · '+r.saved.toFixed(1)+' s of silence taken out':'')+(r.lines?' · '+r.lines+' lines':'')+(r.size?' · '+size(r.size):'');
  const row=(name,...n)=>{const r=el('div','stRow');r.append(el('b','',name),...n);return r},num=(v,label,min,max)=>{const i=el('input');i.type='number';i.value=v;i.min=min;i.max=max;i.setAttribute('aria-label',label);return i},pickOf=(label,l,v)=>{const s=el('select');s.dataset.plain='1';s.setAttribute('aria-label',label);for(const [a,b] of l)s.append(new Option(b,a));s.value=v;return s};
  const load=async f=>{const r=await fetch(fileSrc(f));if(!r.ok)throw Error('Could not read the picture.');const u=URL.createObjectURL(await r.blob());try{const i=new Image();i.src=u;await i.decode();const c=document.createElement('canvas'),k=Math.min(1,1600/i.naturalWidth);c.width=i.naturalWidth*k;c.height=i.naturalHeight*k;c.getContext('2d').drawImage(i,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.88)}finally{URL.revokeObjectURL(u)}};
  // Pictures and text go into the message box. You add your question and send it.
  async function toChat(t,pics,text){Pg.close();T().open(t.id);const l=[];for(const p of pics.slice(0,3))l.push(await load(p));await T().attach({pics:l},T().find(t.id));const b=T().box;b.value=(b.value.trim()?b.value.trim()+'\n\n':'')+text;b.dispatchEvent(new Event('input',{bubbles:true}));b.focus();b.setSelectionRange(b.value.length,b.value.length);toast('Added to your message. Write what you want and send it.')}

  // ---------- video ----------
  async function video(t=cur()){
    if(!needs(t))return;const F=frame('videoPage','Video tools',t,['video','sound'],'runs on this PC, uses no tokens');await status();if(!F.alive)return;
    F.setup=()=>{F.need.replaceChildren();if(!st.ffmpeg)F.want('These tools need FFmpeg, a free program.',F.install('ffmpeg','FFmpeg'));
      if(!st.speech){const s=pickOf('Speech model',st.models?.map(m=>[m.id,m.name+' · '+size(m.size)])||[],'small-q5_1');F.want('To read spoken words, get a speech model once. After that it works without internet.',s,btn('Download',async()=>{await F.run({action:'speech',id:s.value},()=>'Ready. Spoken words can be read now.');await status();if(F.alive)F.setup()}))}};F.setup();
    F.view.append(el('p','plNote','Choose a video or sound on the left. Every tool makes a new file and leaves yours as it is.'));
    F.show=async p=>{
      const i=await call({action:'info',cwd:t.cwd,file:p});if(!F.alive||F.pick!==p)return;if(i.error)return F.view.replaceChildren(el('p','plNote',i.error));
      const box=el('div','stView'),v=el(i.video?'video':'audio');v.controls=true;v.preload='metadata';v.crossOrigin='anonymous';v.src=fileSrc(i.file);box.append(v);v.onerror=()=>{if(!box.querySelector('p'))box.append(el('p','plNote','This kind cannot be played here. The tools still work.'))};
      const facts=el('p','stFacts',[base(p),clock(i.seconds),i.video?i.video.w+' × '+i.video.h+' · '+i.video.fps+' fps':'sound only',size(i.size),i.audio?'':'no sound'].filter(Boolean).join(' · ')),parts=[],chips=el('div','stParts'),how=pickOf('What to do with the parts',[['keep','Keep these parts'],['drop','Take these parts out']],'keep');let from=null;
      const mark=btn('Start here',()=>{const at=v.currentTime;if(from===null){from=at;mark.textContent='End here (from '+clock(at)+')';return}if(at-from<.1)return toast('Move further, then press End here.');parts.push([from,at]);from=null;mark.textContent='Start here';draw()}),go=btn('Cut',()=>{if(!parts.length)return toast('Play to a place and press Start here, then End here.');F.run({action:'cut',file:p,parts,drop:how.value==='drop'},made)},'btn go');
      const draw=()=>chips.replaceChildren(...parts.map((x,k)=>{const c=el('span','stPart',clock(x[0])+' – '+clock(x[1])),b=btn('×',e=>{e.stopPropagation();parts.splice(k,1);draw()},'');b.setAttribute('aria-label','Remove this part');c.title='Go there';c.onclick=()=>{v.currentTime=x[0]};c.append(b);return c}));
      const rows=[box,facts,row('Ask a model',btn('Watch and ask',async()=>{const r=await F.run({action:'watch',file:p});if(r?.note)toast('The spoken words are left out: get the speech model above first.');if(r)toChat(t,r.sheets,'[What is in '+p+']\n'+r.text+'\n[End]\n\n')},'btn go'),el('small','plNote',(i.video?'Pictures with times':'')+(i.audio?(i.video?' and the ':'The ')+'spoken words':'')+' go into your message, for any model.'))];
      rows.push(row('Cut',mark,how,go),chips);
      if(i.audio){const n=num(.6,'Shortest silence in seconds',.2,10);n.step=.1;rows.push(row('Silence',btn('Take out silence',()=>F.run({action:'silence',file:p,least:+n.value},made)),el('small','plNote','longer than'),n,el('small','plNote','seconds')))}
      if(i.video&&i.video.w>i.video.h){const side=el('input');side.type='range';side.min=0;side.max=1;side.step=.05;side.value=.5;side.title='Which side stays in view';side.setAttribute('aria-label','Which side stays in view');rows.push(row('Tall 9:16',btn('Crop',()=>F.run({action:'cut',file:p,frame:'vertical',at:+side.value,parts:how.value==='keep'?parts:[]},made)),el('small','plNote','left'),side,el('small','plNote','right'),btn('Blurred edges',()=>F.run({action:'cut',file:p,frame:'blur',parts:how.value==='keep'?parts:[]},made))))}
      const stem=p.replace(/\.\w+$/,'').toLowerCase(),subs=F.files.filter(f=>f.kind==='subs').sort((a,b)=>b.p.toLowerCase().startsWith(stem)-a.p.toLowerCase().startsWith(stem));
      if(i.audio){const lang=pickOf('Language',[['auto','Find the language'],['en','English'],['de','German'],['es','Spanish'],['fr','French'],['it','Italian'],['pt','Portuguese'],['tl','Tagalog'],['ja','Japanese'],['ko','Korean'],['zh','Chinese']],'auto'),r=row('Subtitles',btn('Write subtitles',async()=>{const x=await F.run({action:'subtitles',file:p,language:lang.value},made);if(x&&F.pick===p)F.show(p)}),lang);if(!st.speech)r.append(el('small','plNote','needs the speech model above'));rows.push(r)}
      if(i.video&&subs.length){const s=pickOf('Subtitle file',subs.map(f=>[f.p,f.p]),subs[0].p),z=pickOf('Text size',[[16,'Small'],[20,'Medium'],[26,'Large']],20),w=pickOf('Place',[['','Bottom'],['top','Top']],'');rows.push(row('',s,z,w,btn('Put into the picture',()=>F.run({action:'burn',file:p,subs:s.value,size:+z.value,top:w.value==='top'},made)),btn('Edit text',()=>(Pg.close(),Display.open(t.cwd.replace(/[\\/]+$/,'')+'/'+s.value,{focus:true})))))}
      if(i.video){const mb=num(10,'Largest size in MB',1,4000);rows.push(row('Smaller file',btn('Shrink',()=>F.run({action:'shrink',file:p,mb:+mb.value},made)),el('small','plNote','to at most'),mb,el('small','plNote','MB')),row('Join',btn('Join with others…',()=>joinWith(F,p))))}
      F.view.replaceChildren(...rows);
    };await F.load();
  }
  function joinWith(F,first){
    const s=dialog('Join videos'),order=[first],list=el('div','plScroll');s.append(el('p','plNote','They play one after another, in the order you click them. The first one sets the size of the picture.'),list);
    const draw=()=>list.replaceChildren(...F.files.filter(f=>f.kind==='video').slice(0,100).map(f=>{const n=order.indexOf(f.p),b=el('button','stFile'+(n>=0?' on':''));b.append(el('span','',f.p),el('small','',n>=0?String(n+1):size(f.size)));b.onclick=()=>{n>=0?order.splice(n,1):order.push(f.p);draw()};return b}));draw();
    s.append(btn('Join',()=>{if(order.length<2)return toast('Click at least two videos.');s.closest('dialog').close();F.run({action:'join',files:order},made)},'btn go'));
  }

  // ---------- Blender ----------
  async function blend(t=cur()){
    if(!needs(t))return;const F=frame('blenderPage','Blender',t,['3d'],'looks and exports use no tokens');await status();if(!F.alive)return;
    F.setup=()=>{F.need.replaceChildren();if(!st.blender)F.want('Blender is free. Orbitry uses it in the background; its window stays closed.',F.install('blender','Blender'))};F.setup();
    const ask=(text)=>{Pg.close();T().open(t.id);const b=T().box;b.value=text;b.dispatchEvent(new Event('input',{bubbles:true}));b.focus();const k=b.value.indexOf('…');b.setSelectionRange(k<0?b.value.length:k,k<0?b.value.length:k+1)};
    const fresh=btn('New scene with a model',()=>ask('Make a new Blender scene, scene.blend: …\nLook at the picture after each step and fix what is wrong.'));F.pg.acts.append(fresh);
    F.view.append(el('p','plNote','Choose a 3D file on the left, or let a model make a new scene.'));
    F.show=async p=>{
      F.view.replaceChildren(el('p','plNote',F.busy?'Waiting…':'Blender is looking at '+base(p)+'…'));const j=await F.run({action:'look',file:p});if(!F.alive||F.pick!==p)return;if(!j)return F.view.replaceChildren(el('p','plNote','Could not look at '+base(p)+'.'));
      const isB=/\.blend$/i.test(p),box=el('div','stView'),i=el('img');i.src=fileSrc(j.picture)+'?'+Date.now();i.alt='Four views of '+base(p);box.append(i);const s=j.scene;
      const kind=pickOf('Kind of file',[['glb','GLB'],['fbx','FBX'],['obj','OBJ'],['stl','STL'],['ply','PLY']],'glb'),w=num(1920,'Width',16,8192),h=num(1080,'Height',16,8192),en=pickOf('Engine',[['','As set in the file'],['eevee','Eevee, fast'],['cycles','Cycles, best']],''),fr=num(s.frames[0],'Frame',-100000,1000000);
      const rows=[box,el('p','stFacts',[s.objects+' objects',s.triangles.toLocaleString()+' triangles',s.materials+' materials',s.unit,s.camera?'camera '+s.camera:'no camera'].join(' · ')),
        row('Open',btn('Turn it in 3D',()=>{Pg.close();Display.open(t.cwd.replace(/[\\/]+$/,'')+'/'+p,{focus:true})}),...(isB?[btn('Open in Blender',async()=>{const r=await call({action:'open',cwd:t.cwd,file:p});toast(r.error||'Blender is starting.')})]:[]),btn('Look again',()=>F.show(p))),
        row('Render',w,el('small','plNote','×'),h,en,el('small','plNote','frame'),fr,btn('Render',async()=>{const r=await F.run({action:'render',file:p,width:+w.value,height:+h.value,engine:en.value,frame:+fr.value},made);if(r&&F.alive&&F.pick===p){i.src=fileSrc(r.file)+'?'+Date.now();i.alt='The render'}},'btn go')),
        row('Export',kind,btn('Export',()=>F.run({action:'export',file:p,kind:kind.value},made))),
        row('Ask a model',btn('Change it…',()=>ask('In '+p+' (Blender): …\nLook at the picture after each step and fix what is wrong.')),btn('Show it to a model',()=>toChat(t,[j.picture],'[Four views of '+p+': corner, front, side, top]\n\n')))];
      if(j.problems.length){const l=el('ul','stProb');l.append(...j.problems.map(x=>el('li','',x)));rows.push(row('Found',el('span','',j.problems.length+(j.problems.length===1?' thing to look at':' things to look at')),btn('Let a model fix these',()=>ask('Fix these problems in '+p+' (Blender) and check it again:\n'+j.problems.map(x=>'- '+x).join('\n')))),l)}else rows.push(row('Found',el('span','','No problems.')));
      const tb=el('table','stObj'),line=(tag,l)=>{const r=el('tr');r.append(...l.map(x=>el(tag,'',x)));return r};tb.append(line('th',['Object','Kind','Triangles','Materials']),...j.list.map(o=>line('td',[o.name,o.type,o.tris?o.tris.toLocaleString():'',o.mats.join(', ')])));if(j.more)tb.append(line('td',['and '+j.more+' more','','','']));rows.push(tb);
      if(isB)rows.push(el('p','plNote','If this file is also open in Blender and a model changes it, choose File, Revert there to see the change.'));F.view.replaceChildren(...rows);
    };await F.load();
  }

  // ---------- safe copies ----------
  async function copies(t=cur()){
    if(!needs(t))return;const s=dialog('Safe copies','wide'),draw=async()=>{
      const r=await call({action:'copies',cwd:t.cwd});if(!s.isConnected)return;if(r.error)return s.replaceChildren(el('p','plNote',r.error));
      const room=pickOf('Space for copies',[[0,'Off'],[5,'5 GB'],[10,'10 GB'],[25,'25 GB'],[50,'50 GB'],[100,'100 GB']],r.gb),wait=el('p','plNote'),work=async(b,done)=>{const j=await call({cwd:t.cwd,...b});if(!j.job)return toast(j.error||'It did not start.');for(;;){const x=await call({action:'job',job:j.job});if(!s.isConnected)return;if(x.done||x.error){toast(x.error||done(x.result));return draw()}wait.textContent=x.title+'…';await sleep(400)}};
      room.onchange=async()=>{const x=await call({action:'room',cwd:t.cwd,gb:+room.value});toast(x.error||'Saved.');draw()};
      const top=el('div','stRow');top.append(btn('Copy now',()=>work({action:'copyNow'},x=>x.missed?.length?x.missed.length+' files do not fit.':'Your big files are safe.'),'btn go'),el('small','plNote','Space for all projects'),room,el('small','plNote',size(r.used||1)+' used'));
      const out=[el('p','plNote','Blender, Photoshop, video and sound files are copied before a model starts to work, when they changed. Undo brings them back too. The oldest copies make room for new ones.'),top,wait];
      if(r.missed.length)out.push(el('div','stNeed','Not copied, because there is no room or the file is too large: '+r.missed.slice(0,6).map(f=>f.p+' ('+size(f.size)+')').join(', ')+(r.missed.length>6?' and '+(r.missed.length-6)+' more':'')+'. Undo cannot bring these back.'));
      const by=new Map();for(const c of r.copies)by.set(c.p,[...by.get(c.p)||[],c]);for(const [p,l] of by){out.push(el('h4','',p));for(const c of l){const w=el('div','plRow'),x=el('span','plText');x.append(el('b','',new Date(c.at).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})),el('small','',size(c.size)));w.append(x,btn('Put back',async()=>{if(await askUser('Put '+p+' back to this copy? The file as it is now is copied first.','Put this copy back?','Put back'))work({action:'putBack',id:c.id},x=>x.same?'It is this one already.':base(p)+' is back.')}));out.push(w)}}
      if(!by.size)out.push(el('p','plNote','No copies yet. They are made when a model starts to work here, or with Copy now.'));s.replaceChildren(...out);
    };draw();
  }
  P.items0.push(['video','Video tools','watch, cut, subtitles, on this PC',video,'This project'],['blender','Blender','look, render, export, let a model build',blend,'This project'],['safecopies','Safe copies','of Blender, Photoshop and video files',copies,'This project']);
})();
