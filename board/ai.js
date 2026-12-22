// Who is answering: a colour, a mark, a working signal and wording for each AI family, found from the model's name.
// Marks are Tandem's own simple shapes. Claude and Codex keep the icons they already had.
// tools: words while working / when done, for reading, searching, editing and running.
(()=>{
  const A=(id,name,maker,open,rgb,anim,rx,mark,verbs,tools)=>({id,name,maker,open,rgb,anim,rx,mark,verbs,tools});
  const W=(r,f,e,x)=>({read:r.split('|'),find:f.split('|'),edit:e.split('|'),run:x.split('|')});
  const LIST=[
    // Coding apps: look and wording only, Tandem does not run them. Before the models, whose names they can carry.
    A('antigravity','Antigravity','Google',null,'196,150,255','678345012',/antigravity/i,'<path d="M10 3l5 8H5z" fill="currentColor"/><path d="M6 14.500h8M8 17.500h4"/>',['Lifting off','Hovering over it','Touching down'],W('Orbiting|Orbited','Scouting|Scouted','Lifting|Lifted','Launching|Launched')),
    A('cursor','Cursor','Anysphere',null,'232,226,205','0--12-345',/cursor|composer/i,'<path d="M4 3l12 6-5 2-2 5z" fill="currentColor"/>',['Pointing','Following along','Placing'],W('Selecting|Selected','Jumping through|Jumped through','Typing|Typed','Entering|Entered')),
    A('copilot','Copilot','GitHub',null,'126,231,165','024135246',/copilot/i,'<path d="M3 11c0-4 3-6.500 7-6.500s7 2.500 7 6.500v2c-2 2-4.500 3-7 3s-5-1-7-3z"/><path d="M7.500 10.500v2M12.500 10.500v2"/>',['Taxiing','Cruising','On approach'],W('Checking|Checked','Charting|Charted','Steering|Steered','Flying|Flew')),
    // Closed models
    A('gemini','Gemini','Google',false,'138,170,255','-0-0101-0',/gemini/i,'<path d="M10 1.500c.8 5 3.500 7.700 8.500 8.500-5 .8-7.700 3.500-8.500 8.500-.8-5-3.500-7.700-8.500-8.500 5-.8 7.700-3.500 8.500-8.500z" fill="currentColor"/>',['Connecting ideas','Weighing options','Composing'],W('Viewing|Viewed','Exploring|Explored','Refining|Refined','Executing|Executed')),
    A('grok','Grok','xAI',false,'214,217,224','--2-1-0--',/grok/i,'<circle cx="10" cy="10" r="7"/><path d="M4 17 17 3"/>',['Digging in','Questioning it','Cutting through'],W('Inspecting|Inspected','Hunting|Hunted','Patching|Patched','Launching|Launched')),
    A('nova','Nova','Amazon',false,'255,176,92','212101212',/\bnova\b/i,'<path d="M10 2v4M10 14v4M2 10h4M14 10h4M4.500 4.500l2.700 2.700M12.800 12.800l2.700 2.700M15.500 4.500l-2.700 2.700M7.200 12.800l-2.700 2.700"/>',['Gathering','Working through it','Assembling'],W('Reviewing|Reviewed','Locating|Located','Updating|Updated','Processing|Processed')),
    A('sonar','Sonar','Perplexity',false,'92,205,214','333303333',/sonar|perplexity/i,'<circle cx="10" cy="10" r="1.800" fill="currentColor"/><circle cx="10" cy="10" r="5"/><circle cx="10" cy="10" r="8.200"/>',['Looking into it','Checking sources','Summing up'],W('Consulting|Consulted','Searching|Searched','Revising|Revised','Querying|Queried')),
    // Open models. DeepSeek comes first because its distilled models also carry the name Qwen or Llama.
    A('deepseek','DeepSeek','DeepSeek',true,'110,150,255','012123234',/deep-?seek/i,'<g transform="scale(.8333)" fill="currentColor" stroke="none"><path d="M23.748 4.651c-.254-.124-.364.113-.512.233-.051.04-.094.09-.137.137-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.155-.708-.311-.955-.65-.172-.24-.219-.509-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.094.172.187.129.323-.082.28-.18.553-.266.833-.055.179-.137.218-.328.14a5.5 5.5 0 0 1-1.737-1.179c-.857-.828-1.631-1.743-2.597-2.46a12 12 0 0 0-.689-.47c-.985-.957.13-1.743.387-1.836.27-.098.094-.433-.778-.428-.872.003-1.67.295-2.687.685a3 3 0 0 1-.465.136 9.6 9.6 0 0 0-2.883-.101c-1.885.21-3.39 1.1-4.497 2.622C.082 8.776-.231 10.854.152 13.02c.403 2.284 1.568 4.175 3.36 5.653 1.857 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.132-.284 4.994-1.86.47.234.962.328 1.78.398.629.058 1.235-.031 1.705-.129.735-.155.684-.836.418-.961-2.155-1.004-1.682-.595-2.112-.926 1.095-1.295 2.768-3.598 3.284-6.733.05-.346.115-.834.108-1.114-.004-.171.035-.238.23-.257a4.2 4.2 0 0 0 1.545-.475c1.397-.763 1.96-2.016 2.093-3.517.02-.23-.004-.467-.247-.588M11.58 18.168c-2.088-1.642-3.101-2.183-3.52-2.16-.39.024-.32.472-.234.763.09.288.207.487.371.74.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.168-1.361-.801-2.5-1.86-3.301-3.306-.775-1.393-1.225-2.888-1.299-4.482-.02-.385.094-.522.477-.592a4.7 4.7 0 0 1 1.53-.038c2.131.311 3.946 1.264 5.467 2.774.868.86 1.525 1.887 2.202 2.89.72 1.066 1.494 2.082 2.48 2.915.348.291.626.513.892.677-.802.09-2.14.109-3.055-.615zm1.001-6.44a.306.306 0 0 1 .415-.287.3.3 0 0 1 .113.074.3.3 0 0 1 .086.214c0 .17-.136.307-.308.307a.303.303 0 0 1-.306-.307m3.11 1.596c-.2.081-.4.151-.591.16a1.25 1.25 0 0 1-.798-.254c-.274-.23-.47-.358-.551-.758a1.7 1.7 0 0 1 .015-.588c.07-.327-.007-.537-.238-.727-.188-.156-.426-.199-.689-.199a.6.6 0 0 1-.254-.078.253.253 0 0 1-.114-.358 1 1 0 0 1 .192-.21c.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.392.451.462.576.685.915.176.264.336.536.446.848.066.194-.02.353-.25.45"/></g>',['Diving deep','Reasoning','Surfacing'],W('Sounding|Sounded','Trawling|Trawled','Reworking|Reworked','Driving|Drove')),
    A('qwen','Qwen','Alibaba',true,'180,161,255','0127-3654',/qwen|qwq/i,'<path d="M10 2l7 4v8l-7 4-7-4V6z"/><circle cx="10" cy="10" r="2.200" fill="currentColor"/>',['Working it out','Planning','Putting it together'],W('Studying|Studied','Scanning|Scanned','Writing|Wrote','Operating|Operated')),
    A('kimi','Kimi','Moonshot AI',true,'158,196,232','01-2--34-',/kimi|moonshot/i,'<path d="M15.500 12.500A7 7 0 1 1 8 3.500a5.600 5.600 0 0 0 7.500 9z" fill="currentColor"/>',['Reflecting','Reading closely','Drafting'],W('Perusing|Perused','Surveying|Surveyed','Shaping|Shaped','Starting|Started')),
    A('glm','GLM','Z.ai',true,'120,220,190','012-3-456',/glm|z-ai|zhipu/i,'<path d="M4 4h12L4 16h12"/>',['Lining it up','Thinking it over','Finishing'],W('Examining|Examined','Mapping|Mapped','Modifying|Modified','Performing|Performed')),
    A('gemma','Gemma','Google',true,'122,190,255','101010101',/gemma/i,'<path d="M5.500 3.500h9L18 8l-8 9L2 8zM2 8h16M7.500 8 10 17l2.500-9"/>',['Turning it over','Polishing','Setting'],W('Looking at|Looked at','Sifting|Sifted','Polishing|Polished','Trying|Tried')),
    A('llama','Llama','Meta',true,'108,178,255','0-22-4-1-',/llama|maverick|scout/i,'<path d="M6 18V9l-1-5 3 2h4c2.500 0 3.500 1.500 3.500 4v8M6 12h9.500"/>',['Trotting along','Chewing on it','Getting there'],W('Grazing|Grazed','Roaming|Roamed','Trimming|Trimmed','Running|Ran')),
    A('mistral','Mistral','Mistral AI',true,'255,140,72','012345678',/mi(?:s|x)tral|magistral|codestral|devstral|ministral/i,'<path d="M2 6h10a2.500 2.500 0 1 0-2.500-2.500M2 10h14a2.500 2.500 0 1 1-2.500 2.500M2 14h7a2 2 0 1 1-2 2"/>',['Gathering speed','Sweeping through','Settling'],W('Skimming|Skimmed','Sweeping|Swept','Reshaping|Reshaped','Firing|Fired')),
    A('codex','Codex','OpenAI',false,'169,202,255','0246-1357',/codex|gpt|openai/i,'',['Starting','Working'],null),
    A('claude','Claude','Anthropic',false,'246,165,133','420531642',/claude|opus|sonnet|haiku|fable/i,'',['Thinking','Pondering','Crafting','Considering'],null)
  ];
  const byId=Object.fromEntries(LIST.map(x=>[x.id,x]));
  // A local or connected model is known by its name; Claude's and Codex's own models by their provider.
  function of(m){
    if(!m)return null;if(m.provider==='claude'||m.provider==='codex')if(!String(m.model).startsWith('local:'))return byId[m.provider];
    // Connected AIs are "<connection>:<model id>": the model's own name first, else the connection's.
    let n=String(m.model||'').replace(/^local:/,'');const via=m.provider==='cloud'?n.split(':')[0]:'';if(via)n=n.slice(via.length+1);
    return n&&LIST.find(x=>x.rx.test(n))||byId[via]||null;
  }
  const svg=x=>'<svg class="aiMark" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+x.mark+'</svg>';
  const mark=x=>x.mark?svg(x):icon(x.id);
  // anim: when each of the 9 cells lights up, row by row; "-" stays dark.
  const grid=x=>'<span class="aiGrid" aria-hidden="true">'+[...x.anim].map(n=>n==='-'?'<i class="off"></i>':'<i style="--n:'+n+'"></i>').join('')+'</span>';
  const verb=(x,since)=>x.verbs[Math.floor(Math.max(0,Date.now()-since)/6000)%x.verbs.length];
  window.tandemAI={list:LIST,of,
    badge(m){const x=of(m);return x?'<span class="aiBadge" style="--ai:'+x.rgb+'" title="'+x.name+' · '+x.maker+'">'+mark(x)+'</span>':''},
    thinking(m){const x=of(m);return x?'<span class="aiThink" data-ai="'+x.id+'" style="--ai:'+x.rgb+'">'+grid(x)+'<span class="aiVerb">'+verb(x,m.time)+'…</span></span>':''},
    verb(m){const x=of(m);return x?verb(x,m.time)+'…':'Thinking…'},
    tool(m,kind,live){const w=of(m)?.tools?.[kind];return w?w[live?0:1]:''}
  };
})();
