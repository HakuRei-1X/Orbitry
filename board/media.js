// Videos, sound and GIFs that play in the chat. Made to cost next to nothing until you look at them:
// a file is read only when its place comes near the screen, pauses when it leaves, and is let go of after a while.
(()=>{
  const EXT=/\.(?:mp4|webm|mov|m4v|mp3|wav|ogg|m4a|flac|gif)$/i,SOUND=/\.(?:mp3|wav|ogg|m4a|flac)$/i,WEB=/^https?:/i;
  const BIG=15e6,AWAY=15000,W=480,H=320,places=new Map(),bare=p=>p.split(/[?#]/)[0];
  // Every file a message names: attached ones, links, code words, plain paths and SHOW lines.
  function find(text,files=[]){
    const s=String(text||''),all=[...files];if(!all.length&&!/\.(?:mp4|webm|mov|m4v|mp3|wav|ogg|m4a|flac|gif)\b/i.test(s))return [];
    for(const r of [/`([^`\n]+)`/g,/\]\(([^)\n]+)\)/g,/(https?:\/\/[^\s<>"'`)]+|[A-Za-z]:[\\/][^\s<>"'`)]+)/g,/^[ \t>*`-]{0,4}SHOW:[ \t*`]*([^\n]+?)[ \t*`]*$/gm])for(const x of s.matchAll(r))all.push(x[1]);
    return [...new Set(all.map(p=>p.trim().replace(/[.,;:]+$/,'')).filter(p=>EXT.test(bare(p))).map(p=>WEB.test(p)?p:p.replace(/[\\/]+/g,'/').replace(/^\.\//,'')))].slice(0,6);
  }
  // A short name counts only when that file is really in the chat's folder.
  async function place(p,cwd,inside){
    if(WEB.test(p)||/^[a-z]:\//i.test(p))return p;if(!cwd)return '';const k=cwd+'|'+p;if(places.has(k))return places.get(k);
    const f=(await(await post('/resolve',{name:p,cwd})).json().catch(()=>({}))).path,at=f&&inside(cwd,f)?f.replace(/\\/g,'/'):'';if(at)places.set(k,at);return at;
  }
  const near=new IntersectionObserver(l=>{for(const e of l)e.isIntersecting?wake(e.target):rest(e.target)},{rootMargin:'300px 0px',scrollMargin:'300px 0px'});
  const seen=new IntersectionObserver(l=>{for(const e of l)if(!e.isIntersecting&&e.target.tagName==='VIDEO'&&e.target.isConnected)e.target.pause()});
  function wake(el){
    clearTimeout(el.gone);if(el.src||!el.at||el.ask)return;
    el.src=WEB.test(el.at)?el.at:fileSrc(el.at);
    if(el.was)el.addEventListener('loadedmetadata',()=>{el.currentTime=el.was},{once:true});
  }
  // Out of sight for a while: give the memory and the decoder back. The place in the video is kept.
  function rest(el){
    clearTimeout(el.gone);if(!el.src)return;
    el.gone=setTimeout(()=>{if(el.tagName!=='IMG'&&!el.paused)return;el.was=el.currentTime||0;el.removeAttribute('src');el.load?.()},AWAY);
  }
  // The space is taken from the start, so nothing jumps while you read.
  function fit(el,w,h){if(!w||!h)return;const r=Math.min(1,W/w,H/h);el.style.width=Math.round(w*r)+'px';el.style.aspectRatio=w+'/'+h}
  function bad(el,name){const b=document.createElement('button');b.type='button';b.className='cxMediaBad';b.dataset.open=el.at;b.textContent=name+' cannot play here. Open it';off(el);el.replaceWith(b)}
  const off=el=>{near.unobserve(el);seen.unobserve(el);clearTimeout(el.gone);if(el.src){el.onerror=null;el.removeAttribute('src');el.load?.()}};
  async function add(wrap,p,cwd,inside){
    const gif=/\.gif$/i.test(bare(p)),sound=SOUND.test(bare(p)),name=p.split(/[\\/]/).pop(),at=await place(p,cwd,inside).catch(()=>'');if(!at||wrap.dead)return;
    let size=0;if(!WEB.test(at)){const h=await fetch(fileSrc(at),{method:'HEAD'}).catch(()=>null);if(!h?.ok||wrap.dead)return;size=+h.headers.get('content-length')||0}
    const el=document.createElement(gif?'img':sound?'audio':'video');el.at=at;el.title=name;
    if(gif){el.alt=name;el.decoding='async';el.dataset.open=at;el.onload=()=>fit(el,el.naturalWidth,el.naturalHeight)}
    else{el.controls=true;el.playsInline=true;el.preload=WEB.test(at)?'none':'metadata';el.setAttribute('aria-label',name);if(!WEB.test(at))el.crossOrigin='anonymous';
      el.onloadedmetadata=()=>fit(el,el.videoWidth,el.videoHeight);
      el.onplay=()=>{for(const o of document.querySelectorAll('.cxMedia video,.cxMedia audio'))if(o!==el&&!o.paused)o.pause()}}
    el.onerror=()=>{if(el.src)bad(el,name)};
    // Slots keep the order in which the message names them.
    const slot=wrap.slots.get(p);slot.append(el);
    // A huge GIF is heavy to play, so that is your choice.
    if(gif&&size>BIG){el.ask=true;el.hidden=true;const b=document.createElement('button');b.type='button';b.className='cxMediaBad';b.textContent='Play '+name+' · '+Math.round(size/1e6)+' MB';b.onclick=()=>{b.remove();el.hidden=false;el.ask=false;wake(el)};slot.append(b)}
    near.observe(el);if(!gif&&!sound)seen.observe(el);
  }
  function box(list,cwd,inside){
    const wrap=document.createElement('div');wrap.className='cxMedia';wrap.key=list.join('|');wrap.slots=new Map();
    for(const p of list){const s=document.createElement('span');wrap.slots.set(p,s);wrap.append(s);add(wrap,p,cwd,inside)}
    return wrap;
  }
  // The player outlives a redraw of its message, so a video does not start over when something else in the chat changes.
  function paint(host,body,text,files,cwd,inside,playing=[]){
    const list=find(text,files).filter(p=>!/\.gif$/i.test(bare(p))||![...body.querySelectorAll('img.refimg')].some(i=>i.dataset.open.replace(/[\\/]+/g,'/')===p));
    if(host.media&&host.media.key!==list.join('|')){host.media.dead=true;for(const el of host.media.querySelectorAll('video,audio,img'))off(el);host.media=null}
    if(!list.length)return;host.media||=box(list,cwd,inside);body.after(host.media);
    for(const v of playing)if(v.isConnected)v.play().catch(()=>{});
  }
  window.orbitryMedia={find,paint,playing:host=>[...(host.media?.querySelectorAll('video,audio')||[])].filter(v=>!v.paused)};
})();
