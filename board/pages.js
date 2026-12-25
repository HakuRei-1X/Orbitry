'use strict';
// Full pages over the chat (Flow, Arena, App builder, Project map, Bug Hunter, Video tools, Blender).
(()=>{
  const {el,btn}=window.orbitryPlus;
  let now=null;
  const place=()=>{if(now)now.box.style.top=Math.round($('#app .top').getBoundingClientRect().bottom+6)+'px'};
  // One page at a time. back() runs when it closes.
  function page(id,title,{back,sub}={}){
    close();const box=el('section','fullPage');box.id=id;box.setAttribute('aria-label',title);box.tabIndex=-1;
    const head=el('header'),h=el('h2','',title),note=el('small','',sub||''),acts=el('span','fpActs'),body=el('div','fpBody');head.append(h,note,el('span','sp'),acts,btn('Close',()=>close(),'btn fpClose'));box.append(head,body);
    const was=document.activeElement;document.body.append(box);now={box,back,was,id};place();box.focus({preventScroll:true});try{Display.position()}catch{}return {box,body,acts,note,close,get open(){return now?.box===box}};
  }
  function close(){if(!now)return;const x=now;now=null;x.box.remove();x.back?.();try{Display.position()}catch{}if(x.was?.isConnected)x.was.focus({preventScroll:true})}
  addEventListener('resize',place);
  document.addEventListener('keydown',e=>{if(e.key!=='Escape'||!now||e.defaultPrevented||document.querySelector('dialog[open],.cxMenu:not([hidden]),.pickMenu'))return;e.preventDefault();e.stopImmediatePropagation();close()},true);

  // Unified and Split show the chat again.
  $('#viewTabs').addEventListener('click',e=>{if(['unified','split'].includes(e.target.closest('[data-view]')?.dataset.view))close()},true);
  const span=ms=>{const s=Math.max(0,Math.round(ms/1000));return s<60?s+'s':s<3600?Math.floor(s/60)+'m '+s%60+'s':Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m'},big=n=>n>=1e6?(n/1e6).toFixed(1)+'M':n>=1000?Math.round(n/1000)+'K':String(n);
  const tokens=l=>l.reduce((n,m)=>n+(m.use?(+m.use.in||0)+(+m.use.out||0):0),0),base=p=>String(p||'').split(/[\\/]/).filter(Boolean).pop()||'No folder';
  window.orbitryPage={open:page,close,big,span,tokens,base};
})();
