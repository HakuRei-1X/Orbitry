// What no model may open, whatever permission it was given: your pictures, videos and music, chat apps, browsers, keys and
// saved chats, plus media and documents outside the project folder. Every way a model gets tools asks this file.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {nda} from './nda.mjs';
const HERE=path.dirname(fileURLToPath(import.meta.url)),HOME=os.homedir(),env=process.env;
const LOCAL=path.join(HOME,'AppData','Local'),ROAM=path.join(HOME,'AppData','Roaming');
const at=(base,...names)=>names.map(n=>path.join(base,n));
const personal=[...at(HOME,'Pictures','Videos','Music','OneDrive','Contacts','Saved Games','.ssh','.gnupg','.aws','.azure','.kube'),
  ...at(ROAM,'discord','discordcanary','discordptb','discorddevelopment','Vencord','Telegram Desktop','Signal','WhatsApp','Slack','Skype','Mozilla','Thunderbird','Opera Software','Bitwarden','KeePass','KeePassXC','Microsoft/Credentials','Microsoft/Protect'),
  ...at(LOCAL,'Discord','DiscordCanary','DiscordPTB','BraveSoftware','Google/Chrome','Microsoft/Edge/User Data','Mozilla','Messenger','WhatsApp','Microsoft/Credentials','Packages/5319275A.WhatsAppDesktop_cv1g1gvanyjgm','Packages/Microsoft.OutlookForWindows_8wekyb3d8bbwe'),
  ...at(HOME,'.codex/sessions','.codex/archived_sessions','.gemini/tmp')].map(p=>path.normalize(p));
// Orbitry's folder can be reached under two names when it is a link.
const homes=[...new Set([HERE,real(HERE)])];
const ours=homes.flatMap(h=>at(h,'chats','local-chats','rooms','webview-data','display-profile','edge-profile')).map(p=>path.normalize(p));
const files=homes.flatMap(h=>at(h,'history.json','history-meta.json','connections.json','connectors.json','opencode-keys.json','discord.json','devices.json','learned.json','state.json','activity.json','safety.json','nda.json','claude-usage.json','codex-usage.json')).map(p=>path.normalize(p));
const PERSONAL_KIND=/\.(jpe?g|png|gif|webp|heic|heif|bmp|tiff?|raw|cr2|nef|arw|psd|mp4|mov|mkv|avi|webm|wmv|m4v|mp3|wav|flac|m4a|ogg|opus|aac|pdf|docx?|xlsx?|pptx?|odt|rtf|eml|msg|pst|ost|vcf|kdbx|pem|pfx|p12|ppk)$/i;
const WHY='This is private. The user does not let any model open personal files, media or chats. Do not try another way.';
const low=p=>path.resolve(p).toLowerCase(),within=(root,p)=>{const a=low(root),b=low(p);return a===b||b.startsWith(a.endsWith(path.sep)?a:a+path.sep)};
// Where a path really leads, so a link or a short name cannot hide it.
function real(p){let q=path.resolve(p);const rest=[];for(;;){try{return path.join(fs.realpathSync.native(q),...rest)}catch{const up=path.dirname(q);if(up===q)return path.resolve(p);rest.unshift(path.basename(q));q=up}}}
export const places=()=>[...personal,...ours].filter(p=>fs.existsSync(p));
// shared: files the person attached to this message. search: the tool looks through the whole folder.
export function closed(p,{cwd='',shared=[],search=false,strict=false}={}){
  if(typeof p!=='string'||!p.trim())return '';
  p=p.trim().replace(/^file:\/+/i,'').replace(/^\/([a-z])\//i,'$1:/').replace(/^~(?=[\\/]|$)/,HOME);
  for(const q of new Set([path.resolve(cwd||HERE,p),real(path.resolve(cwd||HERE,p))])){
    if([...personal,...ours].some(d=>within(d,q))||files.some(f=>low(f)===low(q)))return WHY;
    if(within(path.join(HOME,'.claude','projects'),q)&&/\.jsonl$/i.test(q))return WHY;
    if(search&&(strict?[...personal,...ours]:personal).some(d=>within(q,d)))return 'That folder also holds private files. Search the project folder or a smaller one.';
    // A project under NDA is closed to models that work anywhere else.
    const n=nda.find(q);if(n&&!(cwd&&(within(n.cwd,cwd)||within(real(n.cwd),real(cwd)))))return 'That project is under NDA. Only a chat in that project may open it.';
    if(PERSONAL_KIND.test(q)&&!(cwd&&(within(cwd,q)||within(real(cwd),q)))&&!shared.some(s=>low(s)===low(q))&&!within(path.join(HERE,'attachment-cache'),q)&&!within(os.tmpdir(),q))return WHY;
  }
  return '';
}
const flat=s=>s.replace(/["'`^]/g,'').replace(/\\+/g,'/').replace(/\/{2,}/g,'/').toLowerCase();
const spelled=[...personal,...ours,...files].map(flat);
// A command is free text, so this finds what it names. It cannot see what a program does by itself once it runs.
export function closedCommand(cmd,o={}){
  if(typeof cmd!=='string'||!cmd)return '';const home=HOME.replace(/\\/g,'/');
  let c=flat(cmd.replace(/\$\{?env:(\w+)\}?|%(\w+)%|\$\{?(\w+)\}?/gi,(m,a,b,d)=>{const k=(a||b||d).toUpperCase();return k==='HOME'?HOME:k==='HOMEPATH'?HOME.slice(2):/^(USERPROFILE|APPDATA|LOCALAPPDATA|ONEDRIVE\w*|PUBLIC)$/.test(k)?env[k]||(k==='APPDATA'?ROAM:k==='LOCALAPPDATA'?LOCAL:HOME):m}).replace(/(^|[\s"'=(])~(?=[\\/\s"')]|$)/g,(m,a)=>a+HOME).replace(/(^|[\s"'=(])\/(?:mnt\/|cygdrive\/)?([a-z])\//gi,'$1$2:/'));
  if(spelled.some(p=>{const i=c.indexOf(p);return i>=0&&/^($|[\/\s;|&),*])/.test(c.slice(i+p.length))}))return WHY;
  if(/getfolderpath|specialfolder|shell:|mypictures|myvideos|mymusic|knownfolder/.test(c))return WHY;
  const h=home.toLowerCase(),outside=c.includes(h)||/(^|[\s\/=])\.\.(\/|\s|$)/.test(c)||/\bappdata\b/.test(c);
  if(outside&&/(^|[\s\/])(pictures|videos|music|onedrive|\.ssh|discord(canary|ptb)?|bravesoftware|telegram desktop|whatsapp)(\/|\s|$|\*)/.test(c))return WHY;
  for(const m of c.matchAll(/[a-z]:\/[^\s;|&<>(),]*/g)){
    const bare=m[0].replace(/\*.*$/,'');if(m[0].includes('*')&&closed(bare||m[0],{...o,search:true}))return WHY;
    const why=closed(m[0],o);if(why)return why;
    if(/(-r\b|-recurse|\/s\b|\bfind\b|\btree\b|\brg\b|\bgrep\b|\brobocopy\b|\bxcopy\b|\btar\b|compress-archive|\bcp\b)/.test(c)&&closed(m[0],{...o,search:true}))return 'That folder also holds private files. Use the project folder or a smaller one.';
  }
  return '';
}
// One tool call of Claude Code, in its own words.
export function closedCall(name,input,o={}){
  const i=input&&typeof input==='object'?input:{};
  if(typeof i.command==='string'){const w=closedCommand(i.command,o);if(w)return w}
  for(const k of ['file_path','path','notebook_path','cwd','directory'])if(typeof i[k]==='string'){const w=closed(i[k],{...o,search:/^(grep|glob)$/i.test(name)});if(w)return w}
  if(/^glob$/i.test(name)&&typeof i.pattern==='string'&&/^([a-z]:|[\\/~]|\.\.)/i.test(i.pattern)){const w=closed(i.pattern.replace(/[*?{[].*$/,'')||'.',{...o,search:true});if(w)return w}
  if(/^(grep|glob)$/i.test(name)&&!i.path){const w=closed('.',{...o,search:true});if(w)return w}
  if(/^mcp__/.test(name)&&!/^mcp__orbitry/.test(name))for(const v of Object.values(i))if(typeof v==='string'&&/^([a-z]:[\\/]|~|\/[a-z]\/)/i.test(v)){const w=closed(v,o);if(w)return w}
  return '';
}
// The files a person named in their own message may be opened for that message.
export const named=text=>[...String(text||'').matchAll(/[a-z]:[\\/][^"<>|*?\r\n]+?\.\w{1,8}(?=$|[\s"',;)\]])/gi)].map(m=>m[0]).slice(0,30);
const rule=p=>'//'+p[0].toLowerCase()+p.slice(2).replace(/\\/g,'/');
export function claudeLock(shared=[]){
  const deny=[...personal,...ours].map(p=>rule(p)+'/**').concat(files.map(rule),[rule(path.join(HOME,'.claude','projects'))+'/**/*.jsonl']).flatMap(p=>['Read('+p+')','Edit('+p+')']);
  const hook='"'+process.execPath.replace(/\\/g,'/')+'" "'+path.join(HERE,'private-hook.mjs').replace(/\\/g,'/')+'"'+(shared.length?' '+Buffer.from(JSON.stringify(shared)).toString('base64url'):'');
  return ['--settings',JSON.stringify({permissions:{deny},hooks:{PreToolUse:[{matcher:'*',hooks:[{type:'command',command:hook,timeout:20}]}]}})];
}
// Codex runs commands under Windows accounts of its own. Its sandbox writes a "no reading" entry for just those accounts on
// each folder, and Windows then refuses, whatever the command is. Your own access does not change.
export function codexLock(spawn,exe,stamp,list=places()){
  const want=JSON.stringify(list);try{if(fs.readFileSync(stamp,'utf8')===want)return Promise.resolve('kept')}catch{}
  return new Promise(done=>{
    const table='permissions.orbitry.filesystem={":root"="read",'+list.map(p=>JSON.stringify(p.replace(/\\/g,'/'))+'="deny"').join(',')+'}';
    let p;try{p=spawn(exe,['sandbox','-P','orbitry','-c',table,'--','cmd.exe','/d','/c','exit 0'],{cwd:os.tmpdir(),windowsHide:true,stdio:'ignore'})}catch{return done('failed')}
    p.on('error',()=>done('failed'));p.on('close',code=>{if(code===0)try{fs.mkdirSync(path.dirname(stamp),{recursive:true});fs.writeFileSync(stamp,want)}catch{}done(code===0?'locked':'failed')});
  });
}
