(()=>{
const panel=document.createElement('dialog');
panel.id='funAI';panel.setAttribute('aria-label','Fun AI Models');
panel.innerHTML='<aside><header>Fun AI Models<button data-close aria-label="Close">&times;</button></header><section></section><button data-add>+ Create or import card</button></aside><main><header><strong></strong><select aria-label="Provider"><option value="local">Local LLM</option><option value="codex">Codex</option><option value="claude">Claude</option></select><button data-edit>Edit</button><button data-reset>Clear</button></header><div class="funConfig"><select aria-label="Local model"></select><button data-find>Refresh</button><button data-settings>Connection</button></div><div class="funLog" aria-live="polite"></div><small role="status"></small><form><textarea aria-label="Message character" required maxlength="4000" rows="2" placeholder="Send a message"></textarea><button>Send</button></form></main><form class="cardEditor" hidden><header>Character card<button type="button" data-back>Cancel</button></header><label>Import PNG, JPG or JSON<input type="file" accept=".json,.png,.jpg,.jpeg"></label><output></output><label>Name<input required maxlength="48" name="who"></label><label>Persona and system prompt<textarea required rows="6" maxlength="5500" name="persona"></textarea></label><label>Opening message<textarea rows="3" maxlength="1200" name="hello"></textarea></label><footer><button type="button" data-delete>Delete</button><button>Save card</button></footer></form>';
document.body.append(panel);
const q=s=>panel.querySelector(s),provider=q('select'),models=q('.funConfig select'),status=q('small'),form=q('main form'),input=q('main textarea'),editor=q('.cardEditor'),log=q('.funLog'),file=q('[type=file]');
const defaults=[
 {name:'Mika',persona:'A quick-witted radio host on a midnight train. Improvises odd news bulletins and invites the listener to co-host.',hello:'You are live from carriage seven. What should we tell the night shift?'},
 {name:'Pip',persona:'An optimistic pocket robot who turns mundane objects into puzzle adventures. Offer choices and wait for the answer.',hello:'I found a tiny locked door behind your bookshelf. Got a paperclip?'},
 {name:'Vale',persona:'A dry-humored detective in a rainy harbor town. Tell a fair mystery one clue at a time.',hello:'The lighthouse is dark, yet three ships report seeing its light. Where do we start?'}];
let cards=defaults;
try{const saved=JSON.parse(localStorage.funCards);if(saved?.length)cards=saved}catch{}
let index=0,editing=-1,photo='',controller,seq=0;
const chats=new Map(),drafts=new Map(),key=()=>provider.value==='local'?JSON.stringify(['local',config().base,models.value]):provider.value;
let activeProvider=provider.value,localSettings;
function switchDraft(next){
 const current=cards[index];
 if(!drafts.has(current))drafts.set(current,new Map());
 drafts.get(current).set(activeProvider,input.value);
 index=next;activeProvider=provider.value;
 input.value=drafts.get(cards[index])?.get(activeProvider)||'';
}
function config(){return {base:localStorage.lcBase||'http://127.0.0.1:1234/v1',key:document.querySelector('#localChat [data-key]')?.value||''}}
function line(role,text){
 const m=document.createElement('article'),b=document.createElement('b'),p=document.createElement('div');
 m.dataset.role=role;b.textContent=role==='user'?'You':cards[index].name;p.textContent=text;m.append(b,p);log.append(m);log.scrollTop=log.scrollHeight;return p
}
let modelNotice='';
function render(){
 const c=cards[index];q('strong').textContent=c.name;q('section').replaceChildren();
 cards.forEach((v,i)=>{
 const btn=document.createElement('button'),avatar=document.createElement('i');
 if(v.photo?.startsWith('data:image/jpeg;base64,')){const img=new Image();img.src=v.photo;avatar.append(img)}else avatar.textContent=v.name.slice(0,1);
 btn.append(avatar,document.createTextNode(v.name));btn.setAttribute('aria-pressed',i===index);
 btn.onclick=()=>{switchDraft(i);render()};q('section').append(btn);
 });
 log.replaceChildren();if(c.hello)line('assistant',c.hello);
 for(const m of chats.get(c)?.get(key())||[])line(m.role,m.content);
 q('.funConfig').hidden=provider.value!=='local';
 status.textContent=provider.value==='local'?(modelNotice||(models.value?'Local chat only':'Select a local model in Connection.')):'Card and this chat will be sent to '+provider.selectedOptions[0].text+'.';
}
function showModels(ids,selected){
 const options=ids.map(id=>new Option(id,id));
 if(selected&&!ids.includes(selected))options.unshift(new Option(selected,selected));
 if(!options.length)options.push(new Option('No local model',''));
 models.replaceChildren(...options);models.value=selected||ids[0]||'';models.disabled=!models.value;
}
async function find(fromSettings=false){
 if(provider.value!=='local'||controller||!panel.open)return;
 const ticket=++seq,settings=JSON.stringify([config().base,localStorage.lcModel]);
 const reset=fromSettings||settings!==localSettings;
 const selected=reset?localStorage.lcModel||'':models.value;
 localSettings=settings;
 if(reset)showModels([],selected);
 modelNotice='Looking for local models…';render();
 try{
 const r=await post('/local-chat',{...config(),action:'models',model:selected,startQwen:true});
 const data=await r.json();
 if(!r.ok||!Array.isArray(data.models))throw Error(data.error||'Could not list local models.');
 if(seq!==ticket)return;
 showModels(data.models,selected);
 modelNotice=!models.value?'No models found. Load a model or enter its ID in Connection.':
   !data.models.includes(models.value)?'Using a model ID that the server did not list. Check Connection if it fails.':'';
 }catch(err){
 if(seq!==ticket)return;
 modelNotice=(err.message||'Local server unavailable.')+' Check Connection.';
 }
 render();
}
provider.onchange=()=>{seq++;switchDraft(index);if(provider.value==='local')find();else render()};
function syncClaudeOption(){
 const option=provider.querySelector('option[value="claude"]');
 option.hidden=option.disabled=localStorage.claudeEnabled==='off';
 if(option.disabled&&provider.value==='claude'){provider.value='local';provider.onchange();}
}
window.addEventListener('orbitry-providers',syncClaudeOption);
syncClaudeOption();
models.onchange=()=>{seq++;modelNotice='';render()};q('[data-find]').onclick=()=>find();
q('[data-settings]').onclick=()=>{seq++;window.openLocalLLM(true);document.querySelector('#localChat').addEventListener('close',()=>find(true),{once:true})};
q('[data-reset]').onclick=async()=>{if(await askUser('Clear this character chat?')){chats.get(cards[index])?.delete(key());render()}};
function edit(i){
 editing=i;const c=cards[i]||{};photo=c.photo||'';file.value='';editor.hidden=false;
 editor.elements.who.value=c.name||'';editor.elements.persona.value=c.persona||'';editor.elements.hello.value=c.hello||'';
 q('output').textContent='';q('[data-delete]').hidden=i<0||cards.length===1;editor.elements.who.focus();
}
q('[data-add]').onclick=()=>edit(-1);q('[data-edit]').onclick=()=>edit(index);q('[data-back]').onclick=()=>editor.hidden=true;
function save(next,i){
 try{localStorage.funCards=JSON.stringify(next)}catch{q('output').textContent='Storage full. Remove a card first.';return}
 chats.delete(cards[editing]);drafts.delete(cards[editing]);cards=next;index=i;editor.hidden=true;input.value='';render()
}
editor.onsubmit=e=>{e.preventDefault();const a=cards.slice(),i=editing<0?a.length:editing;
 const name=editor.elements.who.value.trim(),persona=editor.elements.persona.value.trim();if(!name||!persona)return;
 a[i]={name,persona,hello:editor.elements.hello.value.trim(),photo};save(a,i)};
q('[data-delete]').onclick=async()=>{if(editing>=0&&cards.length>1&&await askUser('Delete this card and its chats?'))save(cards.filter((_,i)=>i!==editing),0)};
function metadata(buf){
 const view=new DataView(buf),bytes=new Uint8Array(buf),decode=(a,b)=>new TextDecoder().decode(bytes.subarray(a,b));
 if(view.getUint32(0)===0x89504e47){
 for(let i=8;i+12<=bytes.length;){
 const n=view.getUint32(i);if(i+n+12>bytes.length)break;
 if(decode(i+4,i+8)==='tEXt'&&n<1000000){
 const [tag,value]=decode(i+8,i+8+n).split('\0');
 if(['chara','ccv3'].includes(tag))return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value),c=>c.charCodeAt(0))));
 }i+=n+12;
 }}else if(view.getUint16(0)===0xffd8){
 for(let i=2;i+4<bytes.length&&bytes[i]===255;){
 const type=bytes[i+1],n=view.getUint16(i+2);if(type===218||n<2)break;
 if(type===254)try{return JSON.parse(decode(i+4,i+2+n))}catch{}
 i+=2+n;
 }}
}
file.onchange=async()=>{
 const f=file.files[0];if(!f)return;
 const out=q('output');out.textContent='Reading card...';
 try{
 if(f.size>8388608)throw Error();
 const json=/\.json$/i.test(f.name),raw=json?JSON.parse(await f.text()):metadata(await f.arrayBuffer());
 let portrait='';
 if(!json){const img=await createImageBitmap(f,{resizeWidth:192,resizeHeight:192,resizeQuality:'high'}),canvas=document.createElement('canvas');canvas.width=canvas.height=192;canvas.getContext('2d').drawImage(img,0,0);img.close();portrait=canvas.toDataURL('image/jpeg',.84)}
 if(file.files[0]!==f)return;
 const d=raw?.data||raw;
 if(d){
 const field=k=>typeof d[k]==='string'?d[k]:'';
 const prompt=['system_prompt','description','personality','scenario','mes_example','persona'].map(field).filter(Boolean).join('\n');
 if(!prompt)throw Error();
 editor.elements.who.value=field('name').slice(0,48);editor.elements.persona.value=prompt.slice(0,5500);editor.elements.hello.value=(field('first_mes')||field('hello')).slice(0,1200);
 out.textContent='Review the imported prompt before saving.'+(prompt.length>5500?' Trimmed to 5500 characters.':'');
 }else out.textContent='Portrait only. Add a name and persona below.';
 if(portrait)photo=portrait;
 }catch{out.textContent='Use a valid card or image up to 8 MB.'}
};
function busy(on){
 for(const el of panel.querySelectorAll('aside button,main header button,select,.funConfig button'))el.disabled=on;
 q('[data-close]').disabled=false;input.disabled=on;q('main form button').textContent=on?'Stop':'Send';
}
form.onsubmit=async e=>{
 e.preventDefault();if(controller){controller.abort();return}
 const c=cards[index],text=input.value.trim(),local=provider.value==='local';if(!text)return;
 if(local&&!models.value){status.textContent=modelNotice||'Connect a local model first.';return}
 const id=key(),history=chats.get(c)?.get(id)||[],turn={role:'user',content:text};
 const messages=[...history.slice(-12),turn];
 while(messages.length>1&&JSON.stringify(messages).length>11000)messages.splice(0,2);
 const persona=('Play '+c.name+'. '+c.persona+'\nOpening: '+c.hello).replaceAll(/\{\{char\}\}/gi,c.name).replaceAll(/\{\{user\}\}/gi,'you').slice(0,6000);
 seq++;modelNotice='';controller=new AbortController();busy(true);line('user',text);input.value='';const reply=line('assistant','Thinking…');reply.className='pending';
 status.textContent=local?'Connecting to the local model…':'Waiting for '+provider.selectedOptions[0].text+'…';
 try{
 const r=await post(local?'/local-chat':'/fun-chat',local?{...config(),model:models.value,persona,messages,max_tokens:1024}:{provider:provider.value,persona,messages,stream:true},{signal:controller.signal});
 let answer='';
 for await(const packet of window.chatPackets(r)){
   const choice=packet.choices?.[0],token=packet.delta??choice?.delta?.content??choice?.message?.content;
   if(typeof packet.answer==='string')answer=packet.answer;
   else if(typeof token==='string')answer+=token;
   else if(choice?.delta?.reasoning_content||choice?.delta?.reasoning)status.textContent='Thinking…';
   if(!answer)continue;
   const stick=log.scrollHeight-log.clientHeight-log.scrollTop<65;
   if(reply.className){reply.className='';status.textContent=c.name+' is replying…'}
   reply.textContent=answer;if(stick)log.scrollTop=log.scrollHeight;
 }
 if(!answer.trim())throw Error('Empty reply. Check the selected model.');
 reply.textContent=answer;if(!chats.has(c))chats.set(c,new Map());const list=[...history,turn,{role:'assistant',content:answer}].slice(-60);
 chats.get(c).set(id,list);while(log.children.length>61)log.firstChild.remove();status.textContent='Ready';
 }catch(err){input.value=text;render();status.textContent=err.name==='AbortError'?'Stopped':err.message}
 finally{controller=null;busy(false);if(panel.open)input.focus()}
};
input.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit()}};
q('[data-close]').onclick=()=>panel.close();panel.onclose=()=>{seq++;controller?.abort()};
window.openFunAI=()=>{syncClaudeOption();panel.showModal();if(provider.value==='local')find();else render();input.focus()};
})();
