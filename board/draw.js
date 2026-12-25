'use strict';
// Diagrams and math in replies, drawn here. No library and nothing from the internet. What it does not know stays code.
(()=>{
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
  // ---------- math: LaTeX to MathML ----------
  const G='alpha α beta β gamma γ delta δ epsilon ε varepsilon ε zeta ζ eta η theta θ iota ι kappa κ lambda λ mu μ nu ν xi ξ pi π rho ρ sigma σ tau τ upsilon υ phi φ varphi φ chi χ psi ψ omega ω Gamma Γ Delta Δ Theta Θ Lambda Λ Xi Ξ Pi Π Sigma Σ Phi Φ Psi Ψ Omega Ω infty ∞ partial ∂ nabla ∇ ell ℓ hbar ℏ emptyset ∅ varnothing ∅ Re ℜ Im ℑ aleph ℵ'.split(' ');
  const O='times × cdot ⋅ div ÷ pm ± mp ∓ leq ≤ le ≤ geq ≥ ge ≥ neq ≠ ne ≠ approx ≈ equiv ≡ sim ∼ propto ∝ to → rightarrow → leftarrow ← Rightarrow ⇒ Leftarrow ⇐ iff ⇔ implies ⇒ leftrightarrow ↔ mapsto ↦ in ∈ notin ∉ subset ⊂ subseteq ⊆ supset ⊃ cup ∪ cap ∩ forall ∀ exists ∃ neg ¬ land ∧ lor ∨ oplus ⊕ otimes ⊗ circ ∘ ast ∗ star ⋆ mid ∣ parallel ∥ perp ⟂ angle ∠ ldots … dots … cdots ⋯ vdots ⋮ ddots ⋱ ll ≪ gg ≫ langle ⟨ rangle ⟩ lfloor ⌊ rfloor ⌋ lceil ⌈ rceil ⌉ setminus ∖ prime ′ therefore ∴ because ∵ vert | Vert ‖'.split(' ');
  const BIG='sum ∑ prod ∏ int ∫ iint ∬ iiint ∭ oint ∮ bigcup ⋃ bigcap ⋂'.split(' ');
  const map=l=>{const o=Object.create(null);for(let i=0;i<l.length;i+=2)o[l[i]]=l[i+1];return o},LET=map(G),OP=map(O),LARGE=map(BIG);
  const FN=new Set('sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh log ln lg exp lim max min sup inf det dim ker deg gcd arg Pr mod'.split(' ')),ACC={hat:'^',bar:'¯',overline:'¯',vec:'→',dot:'˙',ddot:'¨',tilde:'~',widehat:'^',underline:'_'},UNDER=new Set(['lim','max','min','sup','inf']);
  const FONT={mathbf:[0x1D400,0x1D41A],mathbb:[0x1D538,0x1D552],mathcal:[0x1D4D0,0x1D4EA],mathfrak:[0x1D56C,0x1D586],boldsymbol:[0x1D468,0x1D482]},BB={C:'ℂ',H:'ℍ',N:'ℕ',P:'ℙ',Q:'ℚ',R:'ℝ',Z:'ℤ'};
  const face=(c,s)=>s.replace(/<mi>([A-Za-z])<\/mi>/g,(m,l)=>'<mi mathvariant="normal">'+(c==='mathbb'&&BB[l]||String.fromCodePoint(l<'a'?FONT[c][0]+l.charCodeAt(0)-65:FONT[c][1]+l.charCodeAt(0)-97))+'</mi>');
  function tex(src,block){
    const T=[...src.matchAll(/\\([a-zA-Z]+)|\\(.)|\s+|\d+(?:\.\d+)?|[\s\S]/g)].map(m=>m[1]?{c:m[1]}:m[2]!==undefined?{c:m[2]}:{t:m[0]}).filter(x=>x.c||x.t.trim());let i=0,deep=0;
    const mo=(s,a='')=>'<mo'+a+'>'+esc(s)+'</mo>',row=l=>l.length===1?l[0]:'<mrow>'+l.join('')+'</mrow>';
    const group=()=>{const x=T[i];if(!x)throw 0;if(x.t==='{'){i++;const l=until(y=>y.t==='}');i++;return row(l)}return atom()};
    const words=()=>{if(T[i]?.t!=='{')throw 0;let s='',d=0,p=0;const from=T.slice(0,i).length;i++;for(;;i++){const x=T[i];if(!x)throw 0;if(x.t==='{')d++;if(x.t==='}'){if(!d--)break}s+=x.c?(/^[a-z]/i.test(x.c)?'':x.c):x.t;p=from}i++;return s};
    function until(end){const l=[];if(++deep>60)throw 0;while(T[i]&&!end(T[i]))l.push(scripts(atom()));if(!T[i]&&end!==none)throw 0;deep--;return l}
    const none=()=>false;
    function scripts(b){
      let lo,hi;for(;;){const x=T[i];if(x?.t==='_'&&!lo){i++;lo=group()}else if(x?.t==='^'&&!hi){i++;hi=group()}else if(x?.t==="'"&&!hi){let s='';while(T[i]?.t==="'"){s+='′';i++}hi=mo(s)}else break}
      if(!lo&&!hi)return b;const wide=block&&b.includes('data-u'),n=wide?['munder','mover','munderover']:['msub','msup','msubsup'];
      return lo&&hi?`<${n[2]}>${b}${lo}${hi}</${n[2]}>`:lo?`<${n[0]}>${b}${lo}</${n[0]}>`:`<${n[1]}>${b}${hi}</${n[1]}>`;
    }
    const fence=()=>{const x=T[i++];if(!x)throw 0;const s=x.c?x.c==='{'||x.c==='}'?x.c:x.c==='|'?'‖':OP[x.c]:x.t;if(!s)throw 0;return s==='.'?'':mo(s,' stretchy="true"')};
    function atom(){
      const x=T[i++];if(!x)throw 0;
      if(x.t){
        if(x.t==='{'){i--;return group()}if(x.t==='}'||x.t==='^'||x.t==='_'||x.t==='&'||x.t==='#')throw 0;
        if(/^\d/.test(x.t))return '<mn>'+x.t+'</mn>';if(/^\p{L}$/u.test(x.t))return '<mi>'+x.t+'</mi>';return mo(x.t==='-'?'−':x.t,/[()[\]|]/.test(x.t)?' stretchy="false"':'');
      }
      const c=x.c;
      if(LET[c])return '<mi>'+LET[c]+'</mi>';if(OP[c])return mo(OP[c]);if(LARGE[c])return mo(LARGE[c],/int/.test(c)?' largeop="true"':' largeop="true" data-u="1"');
      if(FN.has(c))return '<mi'+(UNDER.has(c)?' data-u="1"':'')+' mathvariant="normal">'+c+'</mi><mspace width=".16em"/>'.replace(UNDER.has(c)?/<mspace.*/:/$^/,'');
      if(/^[dt]?frac$/.test(c)){const a=group(),b=group();return `<mfrac>${a}${b}</mfrac>`}
      if(c==='binom'){const a=group(),b=group();return `<mrow><mo>(</mo><mfrac linethickness="0">${a}${b}</mfrac><mo>)</mo></mrow>`}
      if(c==='sqrt'){if(T[i]?.t==='['){i++;const n=row(until(y=>y.t===']'));i++;return `<mroot>${group()}${n}</mroot>`}return `<msqrt>${group()}</msqrt>`}
      if(ACC[c])return c==='underline'?`<munder>${group()}<mo>_</mo></munder>`:`<mover accent="true">${group()}<mo>${ACC[c]}</mo></mover>`;
      if(/^(text|mathrm|operatorname|textbf|textit|mbox)$/.test(c)){let s='';const at=i;if(T[at]?.t!=='{')throw 0;s=words();const raw=[...src.matchAll(new RegExp('\\\\'+c+'\\s*\\{([^{}]*)\\}','g'))].find(r=>r[1].replace(/\s+/g,'')===s);return '<mtext>'+esc(raw?raw[1]:s)+'</mtext>'}
      if(FONT[c])return face(c,group());
      if(c==='left'){const a=fence(),l=until(y=>y.c==='right');i++;return '<mrow>'+a+l.join('')+fence()+'</mrow>'}
      if(c==='begin'){
        const env=words().replace('*','');if(!/^([pbvBV]?matrix|cases|aligned|align|gathered|array)$/.test(env))throw 0;if(env==='array'&&T[i]?.t==='{')words();
        const rows=[[[]]];while(T[i]&&T[i].c!=='end'){if(T[i].t==='&'){i++;rows.at(-1).push([])}else if(T[i].c==='\\'){i++;rows.push([[]])}else rows.at(-1).at(-1).push(scripts(atom()))}
        if(!T[i])throw 0;i++;words();if(rows.length>1&&rows.at(-1).length===1&&!rows.at(-1)[0].length)rows.pop();
        const m=`<mtable${/align|cases/.test(env)?' columnalign="'+(env==='cases'?'left':'right left')+'"':''}>${rows.map(r=>'<mtr>'+r.map(d=>'<mtd>'+d.join('')+'</mtd>').join('')+'</mtr>').join('')}</mtable>`,f={pmatrix:'()',bmatrix:'[]',vmatrix:'||',Vmatrix:'‖‖',Bmatrix:'{}',cases:'{ '}[env];
        return f?`<mrow><mo stretchy="true">${f[0]}</mo>${m}${f[1].trim()?`<mo stretchy="true">${f[1]}</mo>`:''}</mrow>`:m;
      }
      if(/^(quad|qquad|,|;|:| |!)$/.test(c))return '<mspace width="'+({quad:'1em',qquad:'2em',',':'.17em',';':'.28em',':':'.22em',' ':'.3em','!':'0'})[c]+'"/>';
      if(/^(displaystyle|textstyle|limits|nolimits|big|Big|bigg|Bigg|bigl|bigr|Bigl|Bigr)$/.test(c))return '';
      if(/^[{}%$#&_|]$/.test(c))return mo(c==='|'?'‖':c);throw 0;
    }
    const out=until(none).join('');return `<math${block?' display="block"':''}>${out}</math>`;
  }
  const math=(s,block)=>{try{return s.length>4000?null:tex(s,block)}catch{return null}};
  // ---------- diagrams: the common Mermaid kinds ----------
  const say=s=>String(s||'').replace(/^["'`]|["'`]$/g,'').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,'').replace(/#quot;/g,'"');
  const wrap=(s,n=26)=>{const out=[];for(const l of say(s).split('\n')){let r='';for(const w of l.split(/\s+/)){if(r&&(r+' '+w).length>n){out.push(r);r=w}else r=r?r+' '+w:w}out.push(r)}return out.slice(0,8)};
  const text=(x,y,l,c='')=>`<text x="${x}" y="${y-(l.length-1)*8}" text-anchor="middle" dominant-baseline="middle"${c}>${l.map((s,i)=>`<tspan x="${x}" dy="${i?16:0}">${esc(s)}</tspan>`).join('')}</text>`;
  const HEAD='<defs><marker id="tdA" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0 8 4 0 8Z"/></marker></defs>';
  const svg=(w,h,s,label)=>`<svg class="tdSvg" role="img" aria-label="${esc(label)}" viewBox="0 0 ${Math.ceil(w)} ${Math.ceil(h)}" width="${Math.ceil(w)}">${HEAD}${s}</svg>`;
  function flow(lines,dir){
    const N=new Map(),E=[];const node=raw=>{
      const m=/^\s*([\w.\-\u00c0-\uffff]+?)\s*(?:(\(\(|\(\[|\[\[|\[\(|\[|\(|\{\{|\{|>)([\s\S]*?)(\)\)|\]\)|\]\]|\)\]|\]|\)|\}\}|\}))?\s*(?::::\w+)?\s*$/.exec(raw);if(!m)throw 0;
      const n=N.get(m[1])||{id:m[1],l:[m[1]],k:'['};if(m[2]){n.l=wrap(m[3]);n.k=m[2]}N.set(m[1],n);return n};
    const ARROW=/\s*(<?(?:--+|==+|-\.+-?)(?:>|o|x)?)\s*(?:\|([^|]*)\|)?\s*/;
    for(let l of lines){
      if(/^(subgraph|end\b|style |classDef|class |linkStyle|click |direction )/.test(l))continue;l=l.replace(/;$/,'');
      l=l.replace(/(--|==|-\.)\s+("?[^->=|][^|]*?"?)\s+(-->|---|==>|\.->)/g,(m,a,b,c)=>(c==='.->'?'-.->':c)+'|'+b+'|');
      // Arrows inside labels are not arrows.
      const keep=[];l=l.replace(/"[^"]*"/g,m=>'\u0001'+(keep.push(m)-1)+'\u0002');const back=s=>s.replace(/\u0001(\d+)\u0002/g,(m,i)=>keep[i]);
      const p=l.split(ARROW);let was=back(p[0]).split(/\s+&\s+/).map(node);
      for(let i=1;i<p.length;i+=3){const next=back(p[i+2]).split(/\s+&\s+/).map(node);for(const a of was)for(const b of next)E.push({a,b,t:p[i+1]?wrap(back(p[i+1]),20):null,dot:p[i].includes('.'),end:/[>ox]$/.test(p[i]),fat:p[i].includes('=')});was=next}
      if(N.size>120||E.length>240)throw 0;
    }
    if(!N.size)throw 0;const nodes=[...N.values()],side=/^(LR|RL)$/.test(dir),flip=/^(RL|BT)$/.test(dir);
    for(const n of nodes){n.w=Math.max(54,Math.max(...n.l.map(s=>s.length))*7.6+28);n.h=n.l.length*16+20;if(n.k==='{'){n.w+=34;n.h+=26}if(n.k==='(('){n.w=n.h=Math.max(n.w,n.h)}n.r=0}
    // Layers: the longest way from a start. Loops are cut where they come back.
    const seen=new Map(),out=new Map(nodes.map(n=>[n,[]]));for(const e of E)if(e.a!==e.b)out.get(e.a).push(e);
    const visit=n=>{seen.set(n,1);for(const e of out.get(n)){if(seen.get(e.b)===1)e.back=true;else if(!seen.has(e.b))visit(e.b)}seen.set(n,2)};nodes.forEach(n=>seen.has(n)||visit(n));
    for(let k=0;k<nodes.length;k++){let ch=false;for(const e of E)if(!e.back&&e.a!==e.b&&e.b.r<e.a.r+1){e.b.r=e.a.r+1;ch=true}if(!ch)break}
    const L=[];for(const n of nodes)(L[n.r]||=[]).push(n);
    for(let k=0;k<4;k++)for(const l of L){const at=new Map();for(const n of l){const p=E.filter(e=>e.b===n&&!e.back).map(e=>L[e.a.r].indexOf(e.a)/(L[e.a.r].length||1));at.set(n,p.length?p.reduce((a,b)=>a+b)/p.length:l.indexOf(n)/l.length)}l.sort((a,b)=>at.get(a)-at.get(b))}
    const across=n=>side?n.h:n.w,along=n=>side?n.w:n.h,GAP=30,labels=E.some(e=>e.t),STEP=labels?64:46;let pos=16,most=0;
    for(const l of L)most=Math.max(most,l.reduce((s,n)=>s+across(n)+GAP,-GAP));
    for(const l of L){let x=16+(most-l.reduce((s,n)=>s+across(n)+GAP,-GAP))/2;const deep=Math.max(...l.map(along));for(const n of l){const c=x+across(n)/2,d=pos+deep/2;n.x=side?d:c;n.y=side?c:d;x+=across(n)+GAP}pos+=deep+STEP}
    let W=side?pos-STEP+16:most+32,H=side?most+32:pos-STEP+16;if(flip)for(const n of nodes)side?n.x=W-n.x:n.y=H-n.y;
    if(E.some(e=>e.back||e.a===e.b))side?H+=34:W+=44;
    let s='';
    for(const e of E){
      const a=e.a,b=e.b,sg=flip?-1:1;let d,mx,my;
      if(a===b||e.back){const far=side?H-10:W-10;d=side?`M${a.x} ${a.y+a.h/2}C${a.x} ${far+10} ${b.x+(a===b?30:0)} ${far+10} ${b.x+(a===b?14:0)} ${b.y+b.h/2+2}`:`M${a.x+a.w/2} ${a.y}C${far+20} ${a.y} ${far+20} ${b.y+(a===b?26:0)} ${b.x+b.w/2+2} ${b.y+(a===b?10:0)}`;mx=side?(a.x+b.x)/2:far-14;my=side?far-6:(a.y+b.y)/2}
      else{const x1=side?a.x+sg*a.w/2:a.x,y1=side?a.y:a.y+sg*a.h/2,x2=side?b.x-sg*(b.w/2+2):b.x,y2=side?b.y:b.y-sg*(b.h/2+2),k=side?(x2-x1)/2:(y2-y1)/2;d=side?`M${x1} ${y1}C${x1+k} ${y1} ${x2-k} ${y2} ${x2} ${y2}`:`M${x1} ${y1}C${x1} ${y1+k} ${x2} ${y2-k} ${x2} ${y2}`;mx=(x1+x2)/2;my=(y1+y2)/2}
      s+=`<path class="tdLine${e.fat?' fat':''}" d="${d}"${e.dot?' stroke-dasharray="4 4"':''}${e.end?' marker-end="url(#tdA)"':''}/>`;
      if(e.t)s+=text(mx,my,e.t,' class="tdNote"');
    }
    for(const n of nodes){const x=n.x-n.w/2,y=n.y-n.h/2;
      s+=n.k==='{'?`<path class="tdBox" d="M${n.x} ${y}L${x+n.w} ${n.y}L${n.x} ${y+n.h}L${x} ${n.y}Z"/>`:n.k==='(('?`<circle class="tdBox" cx="${n.x}" cy="${n.y}" r="${n.w/2}"/>`:`<rect class="tdBox" x="${x}" y="${y}" width="${n.w}" height="${n.h}" rx="${n.k==='(['?n.h/2:n.k==='('?10:3}"/>`;s+=text(n.x,n.y,n.l)}
    return svg(W,H,s,'Diagram: '+nodes.map(n=>n.l.join(' ')).join(', ').slice(0,300));
  }
  function sequence(lines){
    const P=new Map(),A=[];const who=(id,name)=>{id=id.trim();if(!P.has(id))P.set(id,{l:wrap(name||id,18)});else if(name)P.get(id).l=wrap(name,18);return P.get(id)};
    for(const l of lines){let m;
      if((m=/^(?:participant|actor)\s+(.+?)(?:\s+as\s+(.+))?$/.exec(l)))who(m[1],m[2]);
      else if((m=/^note\s+(?:over|left of|right of)\s+([^:]+):\s*(.+)$/i.exec(l)))A.push({note:wrap(m[2],34),at:m[1].split(',').map(x=>who(x))});
      else if((m=/^(.+?)\s*(--?>>?|--?x|--?\))\s*[+-]?\s*([^:]+?)\s*:\s*(.*)$/.exec(l)))A.push({a:who(m[1]),b:who(m[3]),t:wrap(m[4],34),dot:m[2].startsWith('--')});
      else if((m=/^(loop|alt|opt|par|else|and|critical|break)\b\s*(.*)$/.exec(l)))A.push({mark:m[1]+(m[2]?': '+say(m[2]):'')});
      else if(/^(end|autonumber|activate|deactivate|rect|title)\b/.test(l))continue;else throw 0;
      if(P.size>14||A.length>150)throw 0}
    if(!P.size)throw 0;const ps=[...P.values()];let x=16;for(const p of ps){p.w=Math.max(90,Math.max(...p.l.map(s=>s.length))*7.6+26);}
    const need=Math.max(150,...A.filter(e=>e.t).map(e=>Math.max(...e.t.map(s=>s.length))*7+30));for(const [i,p] of ps.entries()){p.x=x+p.w/2;x+=Math.max(p.w+24,ps[i+1]?Math.min(need,270):0)}
    const W=Math.max(x,ps.at(-1).x+ps.at(-1).w/2+16);let y=66,s='';
    for(const e of A){
      if(e.mark){s+=`<path class="tdLine" stroke-dasharray="2 5" d="M10 ${y}H${W-10}"/><text class="tdNote" x="14" y="${y+14}">${esc(e.mark)}</text>`;y+=30;continue}
      if(e.note){const l=Math.min(...e.at.map(p=>p.x)),r=Math.max(...e.at.map(p=>p.x)),w=Math.max(r-l+60,Math.max(...e.note.map(q=>q.length))*7+24),h=e.note.length*16+12,c=Math.max(w/2+4,Math.min(W-w/2-4,(l+r)/2));s+=`<rect class="tdBox soft" x="${c-w/2}" y="${y}" width="${w}" height="${h}" rx="3"/>`+text(c,y+h/2,e.note);y+=h+16;continue}
      y+=e.t.length*16;if(e.a===e.b){s+=text(e.a.x+60,y-10,e.t,' class="tdNote"')+`<path class="tdLine"${e.dot?' stroke-dasharray="4 4"':''} marker-end="url(#tdA)" d="M${e.a.x} ${y}h34v18h-32"/>`;y+=34;continue}
      const d=e.b.x>e.a.x?-2:2;s+=text((e.a.x+e.b.x)/2,y-6-(e.t.length-1)*8,e.t,' class="tdNote"')+`<path class="tdLine"${e.dot?' stroke-dasharray="4 4"':''} marker-end="url(#tdA)" d="M${e.a.x} ${y+4}H${e.b.x+d}"/>`;y+=22}
    const H=y+16,top=ps.map(p=>`<path class="tdLine" stroke-dasharray="3 5" d="M${p.x} 48V${H-8}"/><rect class="tdBox" x="${p.x-p.w/2}" y="10" width="${p.w}" height="38" rx="3"/>`+text(p.x,29,p.l.slice(0,2))).join('');
    return svg(W,H,top+s,'Sequence: '+ps.map(p=>p.l.join(' ')).join(', '));
  }
  function pie(lines){
    let title='';const d=[];for(const l of lines){const m=/^"?([^":]+)"?\s*:\s*([\d.]+)$/.exec(l);if(m)d.push([m[1].trim(),+m[2]]);else if(/^title\s/.test(l))title=l.slice(6)}
    const sum=d.reduce((s,x)=>s+x[1],0);if(!d.length||d.length>12||!(sum>0))throw 0;let a=-Math.PI/2,s=title?`<text x="16" y="20">${esc(title)}</text>`:'';
    d.forEach(([n,v],i)=>{const b=a+v/sum*Math.PI*2-1e-4,q=t=>(110+90*Math.cos(t)).toFixed(1)+' '+(130+90*Math.sin(t)).toFixed(1),o=(1-i/d.length*.8).toFixed(2);s+=`<path class="tdSlice" fill-opacity="${o}" d="M110 130L${q(a)}A90 90 0 ${b-a>Math.PI?1:0} 1 ${q(b)}Z"/><rect class="tdSlice" fill-opacity="${o}" x="226" y="${46+i*22}" width="12" height="12"/><text x="246" y="${56+i*22}">${esc(n)} · ${Math.round(v/sum*100)}%</text>`;a=b+1e-4});
    return svg(460,Math.max(236,60+d.length*22),s,'Pie: '+d.map(x=>x.join(' ')).join(', '));
  }
  const kept=new Map();
  function diagram(code){
    if(kept.has(code))return kept.get(code);let out=null;
    try{if(code.length<12000){const l=code.replace(/^---[\s\S]*?---\s*/,'').split('\n').flatMap(x=>/^\s*(graph|flowchart)|-->|---/.test(x)?x.split(/;\s*(?=\S)/):[x]).map(x=>x.replace(/%%.*$/,'').trim()).filter(Boolean),h=l.shift()||'';let m;
      if((m=/^(?:graph|flowchart)(?:\s+(TB|TD|BT|LR|RL))?$/.exec(h)))out=flow(l,m[1]||'TB');else if(/^stateDiagram/.test(h))out=flow(l.filter(x=>!/^(note|state)\b/.test(x)).map(x=>{const q=/^(\[\*\]|\w+)\s*-->\s*(\[\*\]|\w+)(?:\s*:\s*(.+))?$/.exec(x);if(!q)throw 0;const f=(s,e)=>s==='[*]'?(e?'fin((End))':'ini((Start))'):s;return f(q[1])+' -->'+(q[3]?'|'+q[3]+'|':'')+' '+f(q[2],1)}),'TB');
      else if(/^sequenceDiagram/.test(h))out=sequence(l);else if(/^pie/.test(h))out=pie(h.length>3?[h.replace(/^pie\s*(showData)?\s*/,''),...l]:l)}}catch{}
    if(kept.size>80)kept.delete(kept.keys().next().value);kept.set(code,out);return out;
  }
  window.orbitryDraw={math,diagram};
})();
