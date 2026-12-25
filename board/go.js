'use strict';
// Buttons a model puts under its reply: BUTTON: label | target. The target is a place in Orbitry, a file or folder on this PC, or a
// web address. Nothing opens before you click, and each button says where it leads, whatever its label is.
(()=>{
  const LINE=/^[ \t>*`-]{0,4}BUTTON:[ \t*`]*([^|\n]{1,80})\|[ \t*`]*([^\n]+?)[ \t*`]*$/gm,ANY=/^[ \t>*`-]{0,4}BUTTON:[^\n]*$/gm;
  const svg=d=>'<svg viewBox="0 0 16 16" aria-hidden="true">'+d+'</svg>',ICON={orbitry:svg('<path d="M2 5h6M12 5h2M2 11h2M8 11h6"/><circle cx="10" cy="5" r="1.8"/><circle cx="6" cy="11" r="1.8"/>'),file:svg('<path d="M4 1.800h5l3 3v9.400H4zM9 1.800v3h3"/>'),web:svg('<circle cx="8" cy="8" r="5.800"/><path d="M2.200 8h11.600M8 2.200c3 3.200 3 8.400 0 11.600M8 2.200c-3 3.200-3 8.400 0 11.600"/>')},ARROW=svg('<path d="M6 3.500 10.500 8 6 12.500"/>');
  const prof=v=>()=>window.showProfile(v),perm=v=>()=>{window.orbitryTabs.showPanel();document.querySelector('#logDock [data-tab=perms]').click();window.orbitryPermits.show(v)};
  const PLACES=[
    [/^(profile ?(picture|photo|pic)|picture|photo|avatar|pfp|banner)$/,'Profile picture',prof('photo')],[/^(profile|name|activity|stats|token use)$/,'Profile',prof('stats')],
    [/^(colou?rs?|theme|appearance)$/,'Colors',prof('colors')],[/^(wallpaper|background|cursor|wallpaper and cursor)$/,'Wallpaper and cursor',prof('style')],[/^(corner|mini) window$/,'Corner window',prof('mini')],[/^fonts?$/,'Fonts',prof('fonts')],[/^(browser|search|browser settings)$/,'Browser settings',prof('browser')],[/^projects$/,'Projects',prof('projects')],
    [/^(permissions?|this chat|files?)$/,'Permissions, This chat',perm('chat')],[/^(all models|subagents?|commands?)$/,'Permissions, All models',perm('all')],[/^(tokens?|(token )?limits?|fresh start|trim long results)$/,'Permissions, Tokens',perm('tokens')],[/^(always )?allowed$/,'Permissions, Allowed',perm('kept')],
    [/^library$/,'Library',()=>window.openLibrary()],[/^plugins?$/,'Plugins',()=>window.openPlugins()],[/^(set ?up|set ?up (orbitry|tandem))$/,'Set up Orbitry',()=>window.showWelcome()],[/^updates?$/,'Updates',()=>window.orbitryUpdate(true)]];
  function place(s){
    s=s.replace(/^(permissions?|tools?|settings?)\s*(,|>|\/|:)\s*/i,(m,a)=>/^perm/i.test(a)?'':'').trim().toLowerCase();const x=PLACES.find(p=>p[0].test(s));if(x)return {say:x[1],go:x[2]};
    const l=window.orbitryDaily?.places?.()||[],y=l.find(a=>a.n.toLowerCase()===s)||l.find(a=>a.n.toLowerCase().replace(/ tab$/,'')===s)||l.find(a=>s.length>3&&a.n.toLowerCase().includes(s));
    return y?{say:y.n,go:y.f}:{say:'Search for “'+s.slice(0,40)+'”',go:()=>window.orbitryDaily.palette(s)};
  }
  async function file(p,cwd){
    let f=p;if(!/^[a-z]:[\\/]/i.test(p)){f=(await post('/resolve',{name:p,cwd}).then(r=>r.json()).catch(()=>({}))).path;if(!f)return toast('Could not find '+p+'.')}
    const d=await post('/desk',{action:'show',path:f}).then(r=>r.json()).catch(()=>({error:'Orbitry did not answer.'}));if(d.error)toast(d.error);else if(d.shown)toast('Orbitry does not start this kind of file, so here is its folder.');
  }
  function target(s,cwd){
    let m=/^(?:orbitry|tandem)\s*[:/]+\s*(.+)$/i.exec(s);if(m)return place(m[1]);
    if(/^https?:\/\//i.test(s)){let u;try{u=new URL(s)}catch{return null}if(u.username||u.password)return null;return {kind:'web',say:u.host,tip:u.href,go:async()=>{const d=await post('/openext',{target:u.href,browser:window.externalBrowser()}).then(r=>r.json()).catch(()=>({}));if(!d.ok)toast(d.error||'Could not open it.')}}}
    if(/^[a-z]:[\\/]/i.test(s)||!/^[a-z][\w+.-]*:|^[\\/]{2}/i.test(s)&&(/[\\/]|\.\w{1,8}$/.test(s)))return {kind:'file',say:s.replaceAll('/','\\').split('\\').filter(Boolean).slice(-2).join('\\'),tip:s,go:()=>file(s,cwd)};
    return null;
  }
  function paint(text,cwd){
    const l=[];for(const m of String(text||'').matchAll(LINE)){const x=target(m[2].trim(),cwd);if(x&&!l.some(y=>y.say===x.say&&y.label===m[1].trim()))l.push({...x,label:m[1].replace(/[*`]/g,'').trim()});if(l.length===4)break}
    if(!l.length)return null;const d=document.createElement('div');d.className='goBar';
    for(const x of l){const b=document.createElement('button'),a=document.createElement('b'),s=document.createElement('small'),k=x.kind||'orbitry';b.innerHTML=ICON[k]+ARROW;b.type='button';a.textContent=x.label;s.textContent=x.say;b.title=(k==='orbitry'?'Opens in Orbitry: ':k==='web'?'Opens in your browser: ':'Opens on this PC: ')+(x.tip||x.say);b.lastChild.before(a,s);b.onclick=()=>x.go();d.append(b)}return d;
  }
  window.orbitryGo={paint,strip:s=>s.replace(ANY,'').replace(/\n{3,}/g,'\n\n')};
})();
