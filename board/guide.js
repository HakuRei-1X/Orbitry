'use strict';
// Nothing connected yet: an empty chat teaches the three steps with a short animation, and errors say what to do next.
(()=>{
  const APP={claude:'Claude Code',codex:'Codex'},AIS=['claude','codex','local','cloud'],state={};let need=false,busy=null,at=0,timer=0,held=false;
  const ready=id=>{const s=state[id];return !!s&&(id==='cloud'?s.names?.length>0:id==='local'?!!s.ready:s.installed&&s.signedIn!==false)};
  const localRunning=()=>window.localMain?.duo?.ids?.().length>0;
  const repaint=()=>window.orbitryTabs?.paint();
  function settle(){
    const ok=AIS.some(ready)||localRunning(),known=AIS.every(id=>state[id]),was=need;
    if(ok){need=false;localStorage.orbitryReady='1'}else if(known){need=true;delete localStorage.orbitryReady}
    if(was!==need)repaint();
  }
  // One question per AI, so the guide goes away as soon as the first one is found.
  function check(){
    return busy||=Promise.all(AIS.map(async only=>{try{const d=await(await post('/setup',{action:'status',only})).json();if(d[only])state[only]=d[only];settle()}catch{}})).finally(()=>{busy=null;repaint()});
  }
  const setup=()=>window.showWelcome(true);

  const el=document.createElement('section');el.className='cxEmpty gd';el.setAttribute('aria-label','How to set up Orbitry');
  const chip=(p,name)=>'<span class="gdChip">'+(p==='local'?'<i class="xDot"></i>':icon(p))+name+'</span>',ptr='<svg class="gdPtr" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5v11l3-2.7 1.9 4.2 2-.9L8 9l4-.3z" fill="#fff" stroke="#000" stroke-width=".8" stroke-linejoin="round"/></svg>';
  const STEPS=[
    ['Connect an AI','Use your Claude or ChatGPT account, a free model that runs on this PC, or an API key.','<div class="gdRows"><p>'+icon('claude')+'<b>Claude Code</b><em class="gdBtn hit"><s>Install</s><u>Ready</u></em></p><p>'+icon('codex')+'<b>Codex</b><em class="gdBtn">Install</em></p><p><i class="xDot"></i><b>Local models</b><em class="gdBtn">Set up</em></p></div>'+ptr],
    ['Choose who answers','Pick a model under the message box. Add more to compare them, or make them a team.','<div class="gdBox"><div class="gdPop"><span class="hit">'+icon('claude')+'Claude</span><span class="hit two">'+icon('codex')+'Codex</span><span><i class="xDot"></i>Qwen on this PC</span></div><div class="gdFoot">'+chip('claude','Claude')+chip('codex','Codex')+'<span class="gdAdd">+ Model</span></div></div>'+ptr],
    ['Send a message','Ask in plain words. They can read and change the files in your project folder.','<div class="gdTalk"><span class="you">Make me a calculator</span><span class="ai">'+icon('claude')+'<i></i><i></i><i></i></span><div class="gdBox"><div class="gdFoot"><span class="gdType">Make me a calculator</span><span class="gdSend"><svg viewBox="0 0 16 16" width="13" height="13"><path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></span></div></div></div>']
  ];
  el.innerHTML='<h2>Set up Orbitry in three steps</h2><p class="gdLead">No AI is connected yet, so nobody can answer.</p><div class="gdMain"><div class="gdStage" aria-hidden="true"></div><ol>'+STEPS.map(([t,d],i)=>'<li><button type="button" data-i="'+i+'"><b>'+t+'</b><span>'+d+'</span><i></i></button></li>').join('')+'</ol></div>'+
    '<div class="gdGo"><button type="button" class="gdStart">Set up Orbitry</button><button type="button" data-go="key">Use an API key</button><button type="button" data-go="local">Use a model on this PC</button></div><p class="gdSaid" role="status"></p>';
  const stage=$('.gdStage',el),still=()=>boardMotion.matches||document.documentElement.classList.contains('still');
  function show(i,byHand){
    at=(i+STEPS.length)%STEPS.length;const quiet=still();
    el.classList.toggle('still',quiet);stage.className='gdStage s'+at;stage.innerHTML='<div class="gdScene">'+STEPS[at][2]+'</div>';
    $$('li button',el).forEach((b,n)=>{b.setAttribute('aria-current',n===at?'step':'false');b.classList.remove('run');if(n===at&&!quiet&&!byHand&&!held){b.offsetWidth;b.classList.add('run')}});
    clearTimeout(timer);if(!quiet&&!byHand&&!held)timer=setTimeout(()=>{if(!el.isConnected||document.hidden)return timer=0;show(at+1)},4600);
  }
  $('ol',el).onclick=e=>{const b=e.target.closest('[data-i]');if(b){held=true;show(+b.dataset.i,true)}};
  el.addEventListener('mouseleave',()=>{if(held){held=false;show(at)}});
  $('.gdStart',el).onclick=setup;
  $('.gdGo',el).addEventListener('click',e=>{const k=e.target.dataset.go;if(k==='key')window.orbitryConnect.show();if(k==='local')window.openLocalLLM(true)});
  // Setup or a connection window closed, or the user came back from an installer: look again.
  document.addEventListener('close',e=>{if(need&&e.target.matches?.('#welcomeDlg,#connectDlg,#localChat'))check()},true);
  addEventListener('focus',()=>{if(need)check()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&el.isConnected&&!timer&&!held)show(at)});

  // What went wrong, in words, with the button that fixes it.
  function explain(m){
    const k=APP[m.provider]?m.provider:'',s=String(m.error||'');if(!k)return null;const name=APP[k];
    if(/\bENOENT\b|code -4058|is not recognized/i.test(s)){
      if(!state[k]&&!busy)check();const st=state[k];
      return st&&!st.installed?{text:name+' is not installed on this PC, so '+(m.label||name)+' cannot answer yet.',act:'Set up '+name,go:setup}:{text:name+' could not start. It may have been removed, or the project folder of this chat is gone.',act:'Check the setup',go:setup};
    }
    if(/not logged in|please run \/login|run `?codex login|invalid api key|401 unauthorized|authentication_error|oauth token (has )?expired/i.test(s))return {text:name+' is not signed in, so '+(m.label||name)+' cannot answer yet.',act:'Sign in',go:setup};
    return null;
  }
  window.orbitryGuide={
    get needed(){return need},el,explain,check,plain:m=>explain(m)?.text||m.error,
    missing:k=>!!APP[k]&&!!state[k]&&!ready(k),
    mount(col){if(col.firstChild!==el||col.childNodes.length>1){col.replaceChildren(el);show(at)}},
    // Sending with nothing connected keeps the message and points at the first step.
    block(){if(!need)return false;held=false;show(0);$('.gdSaid',el).textContent='Your message is still in the box. Connect an AI first, then send it.';$('.gdStart',el).classList.remove('nudge');$('.gdStart',el).offsetWidth;$('.gdStart',el).classList.add('nudge');check();return true}
  };
  if(!localStorage.orbitryReady){const go=()=>TOKEN?check():setTimeout(go,200);go()}
})();
