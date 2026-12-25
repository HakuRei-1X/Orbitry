// Files of a project for the page: finding them, opening them in an editor, reading and saving them in Orbitry.
import fs from 'node:fs';import path from 'node:path';import {LEAVE,SECRET} from './site.mjs';
const slash=p=>p.replace(/\\/g,'/'),RUNS=/\.(exe|com|bat|cmd|ps1|psm1|vbs|vbe|jse?|wsf|wsh|msi|msix|appx\w*|scr|pif|cpl|hta|lnk|url|reg|jar|chm|application|gadget|inf|scf|settingcontent-ms)$/i,MOST=2e6,VIEW=/\.(txt|md|log|csv|json|pdf|docx?|xlsx?|pptx?|odt|ods|rtf|html?|png|jpe?g|gif|webp|bmp|ico|mp4|mov|mkv|webm|mp3|wav|ogg|flac|m4a|zip)$/i;
export function createDesk({spawn,run,folder}){
  const kept=new Map();
  async function files(cwd){
    const h=kept.get(cwd);if(h&&Date.now()-h.at<8000)return h.l;
    const g=await run('git',['-c','core.quotepath=false','ls-files','-co','--exclude-standard','-z','--','.'],cwd);let l=g.code===0?g.out.split('\0').filter(Boolean).map(slash):null;if(!l?.length)l=null;
    if(!l){l=[];const go=(d,rel,deep)=>{if(l.length>=8000||deep>12)return;let e=[];try{e=fs.readdirSync(d,{withFileTypes:true})}catch{return}for(const x of e){if(x.isSymbolicLink()||LEAVE.test(x.name)||x.name.startsWith('.'))continue;const r=rel?rel+'/'+x.name:x.name;if(x.isDirectory())go(path.join(d,x.name),r,deep+1);else l.push(r)}};go(cwd,'',0)}
    l=[...new Set(l)].filter(f=>!f.split('/').some(p=>LEAVE.test(p)||SECRET.test(p))).slice(0,8000);kept.set(cwd,{at:Date.now(),l});if(kept.size>6)kept.delete(kept.keys().next().value);return l;
  }
  // Editors that are really installed. Started directly, never through a shell.
  const env=process.env,at=(...l)=>l.filter(Boolean).find(f=>fs.statSync(f,{throwIfNoEntry:false})?.isFile())||'',local=(...p)=>env.LOCALAPPDATA&&path.join(env.LOCALAPPDATA,...p),prog=(...p)=>env.ProgramFiles&&path.join(env.ProgramFiles,...p);
  let found=null;const editors=()=>found||=[['vscode','VS Code',at(local('Programs','Microsoft VS Code','Code.exe'),prog('Microsoft VS Code','Code.exe'))],['cursor','Cursor',at(local('Programs','cursor','Cursor.exe'),prog('cursor','Cursor.exe'))],['zed','Zed',at(local('Programs','Zed','Zed.exe'))],['sublime','Sublime Text',at(prog('Sublime Text','sublime_text.exe'))],['npp','Notepad++',at(prog('Notepad++','notepad++.exe'))]].filter(x=>x[2]);
  const real=p=>{if(typeof p!=='string'||!path.isAbsolute(p)||p.startsWith('\\\\')||p.includes('\0'))throw Error('Choose a file on this PC.');const f=path.resolve(p);if(!fs.existsSync(f))throw Error('That file is not there any more.');return f};
  const start=(exe,args)=>{const c=spawn(exe,args,{detached:true,stdio:'ignore',windowsHide:false});c.on('error',()=>{});c.unref();return {ok:true}};
  // Text files only, with their own line ends and mark at the start kept.
  function text(f){const st=fs.statSync(f);if(!st.isFile())throw Error('This is a folder.');if(st.size>MOST)throw Error('This file is too large to edit here.');const b=fs.readFileSync(f);let s;try{s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b)}catch{throw Error('This is not a text file.')}if(s.includes('\0'))throw Error('This is not a text file.');return {s,at:st.mtimeMs}}
  const act={
    async files(b){return {files:await files(folder(b.cwd))}},
    editors:()=>({editors:editors().map(([id,name])=>({id,name}))}),
    openin(b){const e=editors().find(x=>x[0]===b.editor);if(!e)throw Error('That editor is not installed.');const f=real(b.path),n=Math.max(0,Math.floor(+b.line||0));return start(e[2],/vscode|cursor/.test(e[0])?n?['-g',f+':'+n]:[f]:e[0]==='npp'?[...(n?['-n'+n]:[]),f]:[n?f+':'+n:f])},
    // For a button in a reply: documents, pictures and media open, a folder opens, and everything else is only shown in its folder.
    show(b){const f=fs.realpathSync.native(real(b.path));if(f.startsWith('\\\\')||f.indexOf(':',2)>0)throw Error('Choose a file on this PC.');const dir=fs.statSync(f).isDirectory();return dir||VIEW.test(f)?start('explorer.exe',[f]):{...start('explorer.exe',['/select,'+f]),shown:true}},
    reveal(b){return start('explorer.exe',['/select,'+real(b.path)])},
    read(b){const f=real(b.path),{s,at}=text(f);return {path:f,text:s.replace(/^\ufeff/,'').replace(/\r\n/g,'\n'),at,crlf:/\r\n/.test(s),runs:RUNS.test(f)}},
    // Only inside this chat's project, and never over a newer version of the file.
    write(b){
      const cwd=fs.realpathSync(folder(b.cwd)),f=fs.realpathSync(real(b.path)),rel=path.relative(cwd,f);if(!rel||rel.startsWith('..')||path.isAbsolute(rel)||rel.split(path.sep)[0].toLowerCase()==='.git')throw Error('Orbitry only edits files in the project folder of this chat.');
      if(typeof b.text!=='string'||b.text.length>MOST)throw Error('This text is too long to save.');const now=text(f);if(b.at!==now.at&&!b.force)return {error:'This file changed on disk since you opened it.',changed:true};
      let s=b.text.replace(/\r\n/g,'\n');if(/\r\n/.test(now.s))s=s.replace(/\n/g,'\r\n');if(now.s.startsWith('\ufeff'))s='\ufeff'+s;const tmp=f+'.orbitry-'+process.pid+'.tmp';
      try{fs.writeFileSync(tmp,s,{flag:'wx'});fs.renameSync(tmp,f)}finally{fs.rmSync(tmp,{force:true})}return {ok:true,at:fs.statSync(f).mtimeMs};
    },
  };
  return {act,files,async handle(b){const f=Object.hasOwn(act,b?.action)&&act[b.action];if(!f)return {error:'Unknown action.'};try{return await f(b)}catch(e){return {error:String(e.message||e).slice(0,400)}}}};
}
