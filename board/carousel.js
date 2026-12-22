// Endless Split panes. Panes keep their place in the page (so focus, drafts and scroll survive); only their CSS order
// rotates, and scrollLeft shifts by one pane at the same moment, so nothing visibly jumps.
window.paneCarousel=(el,{onChange}={})=>{
  let rot=0,first=null,x=0,todo=0,frame=0,last=0,notice=0,seen='';
  const kids=()=>[...el.children].filter(c=>c.classList.contains('cxPane'));
  const still=()=>matchMedia('(prefers-reduced-motion:reduce)').matches||/(^| )still( |$)/.test(document.documentElement.className);
  function size(){
    const list=kids(),n=list.length,view=el.clientWidth;
    const w=n?list[0].getBoundingClientRect().width:0,gap=parseFloat(getComputedStyle(el).columnGap)||0,step=w+gap;
    const max=n?n*step-gap-view:0;
    // One whole pane must be out of view, or moving it to the other end would show.
    return {list,n,view,w,step,max:Math.max(0,max),loops:n>1&&view>0&&max>=step-2};
  }
  function order(list){
    const n=list.length;
    list.forEach((c,i)=>{c.style.order=rot?String((i-rot+n)%n):''});
    first=list[rot]||null;
  }
  function turn(z,by){rot=(rot+by+z.n)%z.n;order(z.list)}
  // Move to position s, wrapping past either end.
  function to(s,z=size()){
    if(!z.view||!z.n)return;
    if(z.loops){
      while(s>z.max+.5){turn(z,1);s-=z.step}
      while(s<-.5){turn(z,-1);s+=z.step}
    }
    x=Math.max(0,Math.min(z.max,s));el.scrollLeft=x;
  }
  function halt(){cancelAnimationFrame(frame);frame=0;todo=0}
  function animate(d){
    if(!d)return;
    if(!frame)x=el.scrollLeft;
    const z=size(),far=z.n*z.step;
    todo=Math.max(-far,Math.min(far,todo+d));
    if(still()){const all=todo;halt();to(x+all,z);return changed()}
    if(frame)return;
    last=performance.now();
    const tick=now=>{
      const part=Math.abs(todo)<.8?todo:todo*(1-Math.exp(-Math.min(50,Math.max(1,now-last))/75));
      last=now;todo-=part;const before=x;to(x+part);
      if(!todo||!el.isConnected||(x===before&&!size().loops)){halt();return changed()}
      frame=requestAnimationFrame(tick);
    };
    frame=requestAnimationFrame(tick);
  }
  function visible(){
    const z=size(),s=el.scrollLeft;
    return z.list.map((c,i)=>({id:c.dataset.id,left:((i-rot+z.n)%z.n)*z.step-s}))
      .filter(p=>Math.min(p.left+z.w,z.view)-Math.max(p.left,0)>=z.w/2).sort((a,b)=>a.left-b.left).map(p=>p.id);
  }
  function changed(force){
    if(force)seen='';
    if(notice)return;
    notice=requestAnimationFrame(()=>{notice=0;if(!el.clientWidth)return;const ids=visible(),key=ids.join('\n');if(key!==seen){seen=key;onChange?.(ids)}});
  }
  // Call after panes are added, removed or resized. The pane at the front stays at the front.
  function sync(){
    const z=size();if(!z.view)return;
    const at=z.list.indexOf(first);
    rot=z.loops&&at>0?at:0;order(z.list);
    if(!z.loops)halt();
    changed(true);
  }
  function go(dir){
    const z=size();dir=Math.sign(dir);if(!dir||!z.view||z.max<1)return;
    if(frame)return animate(dir*z.step);
    const off=el.scrollLeft%z.step,part=off>2&&z.step-off>2?off:0; // finish a half-scrolled pane first
    animate(dir>0?z.step-part:-(part||z.step));
  }
  function show(id){
    const z=size(),i=z.list.findIndex(c=>c.dataset.id===id);if(i<0||!z.view)return;
    halt();
    const s=el.scrollLeft,left=((i-rot+z.n)%z.n)*z.step;
    if(left>=s-2&&left+z.w<=s+z.view+2)return;
    if(!z.loops)return animate(left<s?left-s:left+z.w-z.view-s);
    const round=z.n*z.step,wrap=v=>((v%round)+round)%round;
    const ahead=wrap(left+z.w-z.view-s),back=wrap(s-left);
    animate(ahead<=back?ahead:-back);
  }
  // A code block or table under the pointer scrolls first, while it still can.
  function inner(node,d){
    for(;node&&node!==el;node=node.parentElement){
      if(node.scrollWidth<=node.clientWidth+1||!/auto|scroll/.test(getComputedStyle(node).overflowX))continue;
      if(d>0?node.scrollLeft+node.clientWidth<node.scrollWidth-1:node.scrollLeft>1)return true;
    }
    return false;
  }
  el.addEventListener('wheel',e=>{
    if(e.ctrlKey)return;
    const side=Math.abs(e.deltaX)>Math.abs(e.deltaY),target=e.target instanceof Element?e.target:null;
    if(!side&&!e.shiftKey&&!target?.closest('.cxPane>header'))return;
    const z=size();if(z.max<1)return;
    const d=(side?e.deltaX:e.deltaY)*(e.deltaMode===1?33:e.deltaMode===2?z.view:1);
    if(!d||side&&inner(target,d))return;
    e.preventDefault();
    if(Math.abs(d)>=50)animate(d);else{halt();to(el.scrollLeft+d,z);changed()}
  },{passive:false});
  el.addEventListener('scroll',()=>changed(),{passive:true});
  let width=0;
  new ResizeObserver(()=>{const w=el.clientWidth;if(w!==width){width=w;if(w)sync()}}).observe(el);
  return {sync,go,show,get loops(){return size().loops}};
};
