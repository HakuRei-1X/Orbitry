// Keep normal word selection and the browser's spelling underlines. Ask Windows
// for alternatives only on double-click, never when typing or sending a draft.
(()=>{
  let field,menu,version=0,active=-1;
  function close(){
    version++;menu?.remove();menu=field=null;active=-1;
  }
  document.addEventListener('dblclick',async e=>{
    const el=e.target;
    if(e.button!==0||!el.matches('textarea,input.askOther')||el.readOnly||el.disabled||!el.spellcheck)return;
    close();
    const from=el.selectionStart,to=el.selectionEnd,value=el.value;
    const word=value.slice(from,to).trimEnd();
    if(!/^[a-zA-Z][a-zA-Z'’]{1,47}$/.test(word))return;
    field=el;
    const id=version,valid=()=>id===version&&el.isConnected&&document.activeElement===el&&
      !el.readOnly&&!el.disabled&&el.value===value&&el.selectionStart===from&&el.selectionEnd===to;
    let result;
    try{
      const response=await post('/spelling',{word});
      if(response.ok)result=await response.json();
    }catch{}
    if(id!==version)return;
    if(!valid()||!result?.misspelled||!result.suggestions.length)return close();
    menu=document.createElement('div');menu.className='pickMenu spellMenu';
    menu.setAttribute('role','group');menu.setAttribute('aria-label','Spelling suggestions');
    const label=document.createElement('div');label.className='pickLabel';label.textContent='Spelling';menu.append(label);
    menu.onmousedown=ev=>ev.preventDefault();
    for(const text of result.suggestions){
      const b=document.createElement('button');b.type='button';b.textContent=text;
      b.onclick=ev=>{
        ev.stopPropagation();
        if(!valid())return close();
        close();
        el.setSelectionRange(from,from+word.length);
        // Native editing keeps Ctrl+Z and all composer input listeners working.
        if(!document.execCommand('insertText',false,text)){
          el.setRangeText(text,from,from+word.length,'end');
          el.dispatchEvent(new Event('input',{bubbles:true}));
        }
      };
      menu.append(b);
    }
    OrbitryPicker.place(menu,el,{width:0,left:e.clientX-12,top:e.clientY-11,bottom:e.clientY+11});
  });
  document.addEventListener('keydown',e=>{
    if(!field)return;
    if(!menu||e.isComposing||!['ArrowDown','ArrowUp','Escape','Enter'].includes(e.key))return close();
    e.preventDefault();e.stopImmediatePropagation();
    if(e.key==='Escape')return close();
    const items=menu.querySelectorAll('button');
    if(e.key==='Enter')return active<0?close():items[active].click();
    active=(active<0&&e.key==='ArrowUp')?items.length-1:(active+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;
    items.forEach((b,i)=>b.classList.toggle('spellActive',i===active));
    items[active].scrollIntoView({block:'nearest'});
  },true);
  document.addEventListener('pointerdown',e=>{if(field&&!menu?.contains(e.target))close()},true);
  for(const name of ['input','focusout','scroll','close'])document.addEventListener(name,e=>{
    if(field&&(e.target===field||e.target.contains(field)))close();
  },true);
  addEventListener('blur',close);addEventListener('resize',close);
})();
