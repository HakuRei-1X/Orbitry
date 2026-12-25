// All desktop selectors use the original select as their source of truth.
(()=>{
  let menu,owner,anchor,watch,size;
  function close(focus=false){
    if(!menu)return;
    watch.disconnect();size.disconnect();
    menu.remove();menu=null;
    anchor.classList.remove('pickOpen','open');
    anchor.setAttribute('aria-expanded','false');
    const button=anchor;
    owner=anchor=null;
    if(focus)button.focus({preventScroll:true});
  }
  function place(list,field,r=field.getBoundingClientRect()){
    (field.closest('dialog[open]')||document.body).append(list);
    // Use viewport coordinates even inside a filtered glass dialog.
    if(list.showPopover){list.popover='manual';list.showPopover()}
    const below=innerHeight-r.bottom-10,above=r.top-10;
    list.style.minWidth=Math.min(r.width,innerWidth-12)+'px';
    const down=below>=Math.min(list.scrollHeight+2,360)||below>=above;
    list.style.maxHeight=Math.max(0,Math.min(360,down?below:above))+'px';
    list.style.left=Math.max(6,Math.min(r.left,innerWidth-list.offsetWidth-6))+'px';
    list.style.top=Math.max(6,down?r.bottom+4:r.top-4-list.offsetHeight)+'px';
  }
  function highlight(item){
    if(!item)return;
    item.focus({preventScroll:true});
    const top=item.offsetTop,bottom=top+item.offsetHeight;
    if(top<menu.scrollTop)menu.scrollTop=top;
    else if(bottom>menu.scrollTop+menu.clientHeight)menu.scrollTop=bottom-menu.clientHeight;
  }
  function toggle(sel,button=sel,heading=''){
    if(owner===sel)return close(true);
    close();
    if(sel.matches(':disabled')||!sel.options.length||!button.isConnected||!button.getClientRects().length)return;
    if(!Array.from(sel.options).some(o=>!o.closest('[hidden]')&&!o.matches(':disabled')))return;
    owner=sel;anchor=button;button.classList.add(button===sel?'pickOpen':'open');
    button.setAttribute('aria-expanded','true');
    menu=document.createElement('div');menu.className='pickMenu';menu.setAttribute('role','listbox');
    menu.setAttribute('aria-label',sel.getAttribute('aria-label')||heading||sel.title||'Options');
    heading||=sel.dataset.heading||'';
    const long=sel.options.length>12;
    if(heading){
      menu.classList.add('pmenu');
      const label=document.createElement('div');label.className='pickLabel';label.textContent=heading;menu.append(label);
    }
    if(long){
      const f=document.createElement('input');f.className='pickFind';f.placeholder='Search';f.spellcheck=false;f.setAttribute('aria-label','Search '+(heading||'options'));
      f.oninput=()=>{const q=f.value.trim().toLowerCase();for(const b of menu.querySelectorAll('[role=option]'))b.hidden=!b.textContent.toLowerCase().includes(q)};
      f.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();menu.querySelector('[role=option]:not([hidden]):enabled')?.click()}};
      menu.append(f);
    }
    for(const o of sel.options){
      if(o.closest('[hidden]'))continue;
      const b=document.createElement('button');b.type='button';b.setAttribute('role','option');
      b.innerHTML=(o.dataset.icon?'<i class="pickArt">'+o.dataset.icon+'</i>':'')+'<span></span>'+(o.dataset.hint?'<small></small>':'');
      b.querySelector(':scope>span').textContent=o.textContent.replace(/^Effort:\s*/,'');if(o.dataset.hint)b.querySelector(':scope>small').textContent=o.dataset.hint;
      b.title=o.title||o.value||o.textContent;b.disabled=o.matches(':disabled');
      if(o.selected)b.setAttribute('aria-selected','true');
      b.onclick=e=>{
        e.stopPropagation();close(true);
        if(!sel.isConnected||!button.getClientRects().length||sel.matches(':disabled')||!sel.contains(o)||o.matches(':disabled')||o.closest('[hidden]')||o.selected)return;
        sel.selectedIndex=o.index;
        sel.dispatchEvent(new Event('input',{bubbles:true}));
        sel.dispatchEvent(new Event('change',{bubbles:true}));
        if(heading)Picks.sync(sel.parentElement);
      };
      menu.append(b);
    }
    // Ignore changes to nearby controls. Rebuild only when this list changes.
    watch=new MutationObserver(records=>{
      if(!sel.isConnected||!button.isConnected)return close();
      if(records.every(r=>!sel.contains(r.target)))return;
      if(owner!==sel)return;
      close();
      if(sel.isConnected&&button.isConnected)toggle(sel,button,heading);
    });
    watch.observe(sel,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','hidden','label','value']});
    watch.observe(sel.parentElement,{childList:true});
    size=new ResizeObserver(()=>{
      if(owner===sel&&(!sel.isConnected||!button.getClientRects().length))close();
    });
    size.observe(button);
    place(menu,button);
    highlight(menu.querySelector('[aria-selected]:enabled')||menu.querySelector('button:enabled'));
    menu.querySelector('.pickFind')?.focus({preventScroll:true});
  }
  window.OrbitryPicker={toggle,close,place};
  document.addEventListener('mousedown',e=>{
    const sel=e.target.closest?.('select');
    if(menu&&!menu.contains(e.target)&&!anchor.contains(e.target))close();
    if(!sel||sel.multiple||sel.size>1||sel.matches(':disabled')||e.button!==0)return;
    e.preventDefault();sel.focus({preventScroll:true});toggle(sel);
  },true);
  document.addEventListener('keydown',e=>{
    if(menu){
      if(e.key==='Escape'||e.key==='Tab'){
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation()}
        close(true);return;
      }
      const items=[...menu.querySelectorAll('button:enabled:not([hidden])')],i=items.indexOf(document.activeElement);
      if(!items.length)return;
      if(e.key==='ArrowDown'||e.key==='ArrowUp'||e.key==='Home'||e.key==='End'){
        e.preventDefault();e.stopPropagation();
        highlight(items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]);
      }
      return;
    }
    const sel=e.target.closest?.('select');
    if(sel&&!sel.multiple&&sel.size<=1&&(e.key===' '||e.key==='Enter'||(e.altKey&&e.key==='ArrowDown')||e.key==='F4')){e.preventDefault();toggle(sel)}
  },true);
  for(const name of ['resize','blur'])addEventListener(name,()=>close());
  document.addEventListener('close',e=>{if(owner&&e.target.contains(owner))close()},true);
  document.addEventListener('scroll',e=>{if(anchor&&e.target.contains(anchor))close()},true);
})();
// ---------- a small window next to the button that opened it ----------
(()=>{
  let shut=null;
  function pop(anchor,cls,label,onClose){
    shut?.();const p=document.createElement('div'),dlg=anchor?.closest('dialog[open]')||[...document.querySelectorAll('dialog[open]')].at(-1);
    p.className='tdPop '+cls;p.setAttribute('role','dialog');p.setAttribute('aria-label',label);(dlg||document.body).append(p);
    const put=()=>{
      const r=anchor?.isConnected&&anchor.getClientRects().length?anchor.getBoundingClientRect():null,w=p.offsetWidth,h=p.offsetHeight;
      const x=r?r.left:(innerWidth-w)/2,y=!r?(innerHeight-h)/2:r.bottom+6+h<=innerHeight-8?r.bottom+6:r.top-6-h>=8?r.top-6-h:innerHeight-8-h;
      p.style.left=Math.max(8,Math.min(x,innerWidth-w-8))+'px';p.style.top=Math.max(8,y)+'px';
    };
    const down=e=>{if(!p.contains(e.target))close()};
    // Keys stay in here: Escape closes this window, not the dialog under it.
    const key=e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();return close(true)}
      if(e.key!=='Tab'||!p.contains(document.activeElement))return;
      const l=[...p.querySelectorAll('button:enabled,input,[tabindex="0"]')].filter(x=>x.getClientRects().length),i=l.indexOf(document.activeElement);
      if(e.shiftKey?i===0:i===l.length-1){e.preventDefault();l.at(e.shiftKey?-1:0).focus()}
    };
    let open=true;
    function close(back){if(!open)return;open=false;if(shut===close)shut=null;document.removeEventListener('mousedown',down,true);document.removeEventListener('keydown',key,true);removeEventListener('resize',put);dlg?.removeEventListener('close',close);p.remove();if(back&&anchor?.isConnected)anchor.focus({preventScroll:true});onClose?.()}
    document.addEventListener('mousedown',down,true);document.addEventListener('keydown',key,true);addEventListener('resize',put);dlg?.addEventListener('close',close);
    if(p.showPopover){p.popover='manual';p.showPopover()}shut=close;return {p,put,close};
  }
  const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(tag==='button')n.type='button';if(text!==undefined)n.textContent=text;return n};
  const SVG=d=>'<svg viewBox="0 0 16 16" aria-hidden="true">'+d+'</svg>',DIR=SVG('<path d="M1.800 4.500v7.700a.8.8 0 0 0 .8.8h10.800a.8.8 0 0 0 .8-.8V5.300a.8.8 0 0 0-.8-.8H8L6.500 3H2.600a.8.8 0 0 0-.8.8z"/>'),DRIVE=SVG('<rect x="1.800" y="5" width="12.400" height="6" rx="1"/><path d="M11 8h1"/>'),UP=SVG('<path d="M8 13V3.500M4 7.500l4-4 4 4"/>');

  // When Orbitry's server is just starting again, wait for it instead of giving up.
  async function askServer(b,p,say){
    for(let i=0;;i++){
      try{const r=await post('/setup',b);if(r.status!==403||i>9)return await r.json()}catch{}
      if(i>9||!p.isConnected)return {error:'Orbitry did not answer. Close Orbitry and open it again.'};
      say('Waiting for Orbitry…');await new Promise(r=>setTimeout(r,1000));
    }
  }
  // Resolves to a path, to '' for no folder, or to null when nothing was chosen.
  function pickFolder({anchor,title='Choose a folder',value='',known=[],none=''}={}){return new Promise(done=>{
    let result=null,here='',up='',turn=0,naming=false;const w=pop(anchor,'tdFolder',title,()=>done(result)),{p}=w;
    const finish=x=>{result=x;w.close(true)},ask=b=>askServer(b,p,x=>say(x));
    p.innerHTML='<h3></h3><div class="tdPath"><button type="button" class="tdUp" aria-label="Up one folder" title="Up one folder">'+UP+'</button><input spellcheck="false" autocomplete="off" aria-label="Folder path" placeholder="Path"></div><div class="tdList"></div><p class="tdErr" role="alert" hidden></p><form class="tdNew" hidden><input maxlength="100" spellcheck="false" autocomplete="off" aria-label="Name of the new folder" placeholder="Name of the new folder"><button>Create</button></form><footer><button type="button" class="tdAdd">New folder</button><span></span><button type="button" class="tdNone"></button><button type="button" class="tdUse">Select</button></footer>';
    const q=s=>p.querySelector(s),path=q('.tdPath input'),list=q('.tdList'),err=q('.tdErr'),use=q('.tdUse'),form=q('.tdNew'),upBtn=q('.tdUp'),add=q('.tdAdd');
    q('h3').textContent=title;q('.tdNone').textContent=none;q('.tdNone').hidden=!none;
    const say=x=>{err.textContent=x||'';err.hidden=!x;w.put()},typed=()=>path.value.trim();
    const buttons=()=>{upBtn.disabled=!here;add.disabled=!here;use.disabled=!typed()};
    function row(name,icon,hint,go){const b=make('button','tdRow');b.innerHTML=icon+'<span></span><small></small>';b.children[1].textContent=name;b.children[2].textContent=hint||'';b.title=hint||name;b.onclick=go;return b}
    async function show(to,focus){
      const n=++turn,d=await ask({action:'folders',path:to});if(n!==turn||!p.isConnected)return false;
      if(d.error){say(d.error);return false}
      here=d.path;up=d.parent;path.value=here;say('');name(false);
      const out=[];
      if(!here&&known.length)out.push(make('h4','','Recent'),...known.map(k=>row(k.name||k.path.split(/[\\/]/).filter(Boolean).pop()||k.path,DIR,k.path,()=>finish(k.path))),make('h4','','This PC'));
      out.push(...d.dirs.map(x=>row(x.name,x.kind==='drive'?DRIVE:DIR,'',()=>show(x.path,true))));
      if(!d.dirs.length)out.push(make('p','tdEmpty','No folders in here.'));if(d.more)out.push(make('p','tdEmpty','Only the first 1,000 are shown. Paste the path for others.'));
      list.replaceChildren(...out);list.scrollTop=0;buttons();w.put();if(focus)(list.querySelector('.tdRow')||use).focus({preventScroll:true});return true;
    }
    function name(on){naming=on;form.hidden=!on;if(on){form.firstChild.value='';w.put();form.firstChild.focus()}}
    path.oninput=buttons;path.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();show(typed())}};
    upBtn.onclick=()=>show(up);add.onclick=()=>name(!naming);q('.tdNone').onclick=()=>finish('');
    form.onsubmit=async e=>{e.preventDefault();const d=await ask({action:'newFolder',path:here,name:form.firstChild.value});if(d.error)return say(d.error);show(d.folder)};
    use.onclick=async()=>{use.disabled=true;if(typed()===here||await show(typed()))finish(here);else buttons()};
    list.onkeydown=e=>{const l=[...list.querySelectorAll('.tdRow')],i=l.indexOf(document.activeElement);
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();l[Math.max(0,Math.min(l.length-1,i+(e.key==='ArrowDown'?1:-1)))]?.focus()}
      else if(e.key==='Backspace'&&here){e.preventDefault();show(up,true)}};
    buttons();w.put();(async()=>{if(known.length)await show('');else if(!await show(value)&&value&&p.isConnected)await show('');if(p.isConnected)(list.querySelector('.tdRow')||path).focus({preventScroll:true})})();
  })}
  window.orbitryFolder={pick:pickFolder};

  // Files from this PC. Resolves to a list of {name,path,size}; empty when nothing was chosen.
  const FILE=SVG('<path d="M3.500 1.800h5.700l3.300 3.300v9.100h-9z"/><path d="M9 2v3.500h3.500"/>'),PIC=/^(?:png|jpe?g|gif|webp|bmp|avif|svg|ico)$/,TYPES={'image/jpeg':['jpg','jpeg','jfif'],'image/*':['png','jpg','jpeg','gif','webp','bmp','avif']};
  const extOf=n=>/\.([^.]+)$/.exec(n)?.[1].toLowerCase()||'',extsOf=a=>(a||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean).flatMap(x=>x[0]==='.'?x.slice(1):TYPES[x]||x.split('/').pop());
  const sizeOf=n=>n<1024?n+' B':n<1048576?Math.round(n/1024)+' KB':n<1073741824?(n/1048576).toFixed(n<1e7?1:0)+' MB':(n/1073741824).toFixed(1)+' GB';
  const dayOf=t=>{const d=new Date(t),now=new Date();return d.toDateString()===now.toDateString()?d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):d.toLocaleDateString([],{day:'numeric',month:'short',...(d.getFullYear()===now.getFullYear()?{}:{year:'numeric'})})};
  function pickFiles({anchor,title,accept='',multiple=false}={}){return new Promise(done=>{
    title||=multiple?'Choose files':'Choose a file';
    let result=[],here='',up='',turn=0,all=[],last=null;const got=new Map(),ext=extsOf(accept),w=pop(anchor,'tdFolder tdFiles',title,()=>done(result)),{p}=w;
    const ask=b=>askServer(b,p,x=>say(x)),pics=ext.length>0&&ext.every(x=>PIC.test(x)||x==='jfif');p.classList.toggle('tdPics',pics);
    p.innerHTML='<h3></h3><div class="tdPath"><button type="button" class="tdUp" aria-label="Up one folder" title="Up one folder">'+UP+'</button><input spellcheck="false" autocomplete="off" aria-label="Folder path" placeholder="Path"><input class="tdFind" spellcheck="false" autocomplete="off" aria-label="Search this folder" placeholder="Search"></div><div class="tdList"></div><p class="tdErr" role="alert" hidden></p><footer><small class="tdCount" role="status"></small><span></span><button type="button" class="tdNo">Cancel</button><button type="button" class="tdUse">Open</button></footer>';
    const q=s=>p.querySelector(s),path=q('.tdPath input'),find=q('.tdFind'),list=q('.tdList'),err=q('.tdErr'),use=q('.tdUse'),upBtn=q('.tdUp');q('h3').textContent=title;
    const say=x=>{err.textContent=x||'';err.hidden=!x;w.put()},finish=l=>{result=l;if(here)localStorage.lastFiles=here;w.close(true)};
    const count=()=>{const n=got.size;upBtn.disabled=!here;use.disabled=!n;q('.tdCount').textContent=n>1?n+' files':n?[...got.values()][0].name:'';for(const b of list.querySelectorAll('[data-file]'))b.setAttribute('aria-pressed',String(got.has(b.dataset.file)))};
    function row(name,icon,hint,go){const b=make('button','tdRow');b.innerHTML=icon+'<span></span><small></small>';b.children[1].textContent=name;b.children[2].textContent=hint||'';b.title=name;b.onclick=go;return b}
    function choose(f,e){
      const seen=all.filter(x=>x.path);
      if(!multiple)got.clear();
      if(multiple&&e.shiftKey&&last){const a=seen.indexOf(last),b=seen.indexOf(f);if(a>=0&&b>=0)for(const x of seen.slice(Math.min(a,b),Math.max(a,b)+1))got.set(x.path,x)}
      else if(got.has(f.path))got.delete(f.path);else got.set(f.path,f);
      last=f;count();
    }
    function file(f){
      const pic=PIC.test(extOf(f.name))&&f.size<12e6,b=row(f.name,pic?'<img alt="" loading="lazy" decoding="async">':FILE,sizeOf(f.size)+' · '+dayOf(f.time),e=>{if(e.detail<2)choose(f,e)});
      if(pic){const i=b.firstChild;i.onerror=()=>{const t=document.createElement('template');t.innerHTML=FILE;i.replaceWith(t.content)};i.src=fileSrc(f.path)}
      b.dataset.file=f.path;b.ondblclick=()=>finish([f]);return b;
    }
    let dirs=[],more='';
    function draw(){
      const s=find.value.trim().toLowerCase(),fit=x=>!s||x.name.toLowerCase().includes(s),d=dirs.filter(fit).map(x=>row(x.name,x.kind==='drive'?DRIVE:DIR,'',()=>show(x.path,true))),l=all.filter(fit),out=[...l.map(file)];
      // Choosing a picture: big previews, with the folders in one line above them.
      if(pics&&l.length&&d.length){const line=make('div','tdDirs');line.append(...d);out.unshift(line)}else out.unshift(...d);list.classList.toggle('tdGrid',pics&&l.length>0);
      if(here&&!l.length)out.push(make('p','tdEmpty',s?'Nothing with that name here.':ext.length?'No matching files in here.':'No files in here.'));if(more&&!s)out.push(make('p','tdEmpty',more));
      list.replaceChildren(...out);list.scrollTop=0;count();
    }
    async function show(to,focus){
      const n=++turn,d=await ask({action:'files',path:to,ext});if(n!==turn||!p.isConnected)return false;
      if(d.file){finish([d.file]);return true}
      if(d.error){say(d.error);return false}
      here=d.path;up=d.parent;path.value=here;find.value='';find.disabled=!here;say('');got.clear();last=null;all=d.files;dirs=d.dirs;more=d.moreFiles?'The newest 500 are shown. Paste the path for others.':'';
      draw();w.put();if(focus)(list.querySelector('.tdRow')||path).focus({preventScroll:true});return true;
    }
    path.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();show(path.value.trim(),true)}};find.oninput=draw;
    upBtn.onclick=()=>show(up,true);q('.tdNo').onclick=()=>w.close(true);use.onclick=()=>finish([...got.values()]);
    list.onkeydown=e=>{const l=[...list.querySelectorAll('.tdRow')],i=l.indexOf(document.activeElement);
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();l[Math.max(0,Math.min(l.length-1,i+(e.key==='ArrowDown'?1:-1)))]?.focus()}
      else if(e.key==='Enter'&&l[i]?.dataset.file){e.preventDefault();const f=all.find(x=>x.path===l[i].dataset.file);if(f&&!got.has(f.path))got.set(f.path,f);finish([...got.values()])}
      else if(e.key==='Backspace'&&here){e.preventDefault();show(up,true)}};
    count();w.put();(async()=>{if(!await show(localStorage.lastFiles||'')&&p.isConnected)await show('');if(p.isConnected)(list.querySelector('.tdRow')||path).focus({preventScroll:true})})();
  })}
  const MIMES={ttf:'font/ttf',otf:'font/otf',woff:'font/woff',woff2:'font/woff2',jfif:'image/jpeg',zip:'application/zip'};
  async function read(f){const r=await fetch(fileSrc(f.path));if(!r.ok)throw Error('Could not read '+f.name);const b=await r.blob();return new File([b],f.name,{type:MIMES[extOf(f.name)]||(b.type||'').split(';')[0]})}
  window.orbitryFiles={pick:pickFiles,read};
  // Every file button opens this window instead of the one from Windows.
  document.addEventListener('click',async e=>{
    const i=e.target;if(!i.matches?.('input[type=file]'))return;e.preventDefault();if(i.disabled)return;
    const near=[i.closest('label'),i.previousElementSibling,document.activeElement].find(x=>x&&x!==document.body&&x.getClientRects().length);
    const l=await pickFiles({anchor:near,accept:i.accept,multiple:i.multiple});if(!l.length)return;
    try{const d=new DataTransfer();for(const f of l)d.items.add(await read(f));i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}))}catch(x){toast(x.message||'Could not read that file.')}
  },true);

  // "Fill in this field": a line under the field instead of the browser's bubble.
  document.addEventListener('invalid',e=>{
    e.preventDefault();const i=e.target;if(document.querySelector('.tdNeed'))return;
    const n=make('div','tdNeed',i.validity.valueMissing?'Fill this in first.':i.validationMessage),r=i.getBoundingClientRect();n.setAttribute('role','alert');(i.closest('dialog[open]')||document.body).append(n);
    if(n.showPopover){n.popover='manual';n.showPopover()}n.style.left=Math.max(8,Math.min(r.left,innerWidth-n.offsetWidth-8))+'px';n.style.top=(r.bottom+6+n.offsetHeight>innerHeight?r.top-6-n.offsetHeight:r.bottom+6)+'px';
    i.focus({preventScroll:true});const off=()=>{n.remove();i.removeEventListener('input',off);i.removeEventListener('blur',off)};i.addEventListener('input',off);i.addEventListener('blur',off);setTimeout(off,4000);
  },true);

  // A color window. `on` gets every color while you choose.
  function pickColor({anchor,value='#7cc4ff',on,onClose}){
    if(anchor?._tdPop?.isConnected)return shut?.(true);
    const w=pop(anchor,'tdColor','Color',onClose),{p}=w;if(anchor)anchor._tdPop=p;
    const rgb=[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)/255),max=Math.max(...rgb),min=Math.min(...rgb),d=max-min,[r,g,b]=rgb;
    let h=!d?0:max===r?((g-b)/d+6)%6*60:max===g?((b-r)/d+2)*60:((r-g)/d+4)*60,s=max?d/max:0,v=max;
    p.innerHTML='<div class="tdSv" tabindex="0" role="slider" aria-label="Shade" aria-valuemin="0" aria-valuemax="100"><i></i></div><input type="range" class="tdHue" min="0" max="359" aria-label="Hue">';
    const box=p.firstChild,dot=box.firstChild,hue=p.lastChild,hex=()=>'#'+[5,3,1].map(n=>{const k=(n+h/60)%6;return Math.round((v-v*s*Math.max(0,Math.min(k,4-k,1)))*255).toString(16).padStart(2,'0')}).join('');
    const paint=()=>{box.style.setProperty('--h',h);dot.style.left=s*100+'%';dot.style.top=(1-v)*100+'%';dot.style.background=hex();hue.value=Math.round(h)%360;box.setAttribute('aria-valuenow',Math.round(v*100));box.setAttribute('aria-valuetext','Strength '+Math.round(s*100)+'%, brightness '+Math.round(v*100)+'%')},set=()=>{paint();on(hex())};
    const at=e=>{const r=box.getBoundingClientRect(),c=x=>Math.max(0,Math.min(1,x));s=c((e.clientX-r.left)/r.width);v=1-c((e.clientY-r.top)/r.height);set()};
    box.onpointerdown=e=>{box.setPointerCapture(e.pointerId);at(e)};box.onpointermove=e=>{if(box.hasPointerCapture(e.pointerId))at(e)};
    box.onkeydown=e=>{const m={ArrowLeft:[-.02,0],ArrowRight:[.02,0],ArrowUp:[0,.02],ArrowDown:[0,-.02]}[e.key];if(!m)return;e.preventDefault();s=Math.max(0,Math.min(1,s+m[0]));v=Math.max(0,Math.min(1,v+m[1]));set()};
    hue.oninput=()=>{h=+hue.value;set()};paint();w.put();box.focus({preventScroll:true});
  }
  // Every color field opens this window instead of the one from Windows.
  document.addEventListener('click',e=>{
    const i=e.target;if(!i.matches?.('input[type=color]')||i.disabled)return;e.preventDefault();const was=i.value,say=t=>i.dispatchEvent(new Event(t,{bubbles:true}));
    pickColor({anchor:i,value:was,on:v=>{i.value=v;say('input')},onClose:()=>{if(i.value!==was)say('change')}});
  },true);
})();
