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
  window.TandemPicker={toggle,close,place};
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
