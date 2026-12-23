// What you always allow for local and connected models, per project folder, kept in one file.
// A rule covers one program (npm, git, cargo…) working inside the project. Anything unclear is only remembered word for word,
// and risky commands are never remembered: they ask every time, also when you let every command run (kept under '*').
import fs from 'node:fs';import path from 'node:path';

const RISKY_WORDS=/(^|[\s;&|("'\/\\`{])(rm|unlink|rimraf|shred|truncate|dd|mkfs(?:\.\w+)?|del-cli|trash|eval|ssh|scp|psexec|clear-recyclebin|register-scheduledtask|chmod|chown|del|erase|rmdir|rd|remove-item|ri|format|format-volume|diskpart|shutdown|restart-computer|stop-computer|reg|takeown|icacls|cacls|sudo|runas|clear-content|bcdedit|vssadmin|wbadmin|cipher|schtasks|sc|net|netsh|wmic|taskkill|stop-process|kill|iex|invoke-expression|set-executionpolicy|set-mppreference|add-mppreference|start-process|new-service|set-service|set-itemproperty|new-itemproperty|remove-itemproperty|disable-computerrestore|mshta|rundll32|regsvr32|certutil|bitsadmin)(\.exe)?(?=$|[\s;&|)"'`}])/i;
const RISKY_MORE=/\bgit\b(\s+-C\s+\S+)?(\s+-c\s+\S+)*\s+(push|reset|clean|rebase|checkout\s+--|restore|branch\s+-D|filter-branch|gc\s+--prune)|\b(npm|pnpm|yarn)\s+publish|\bgh\s+(release|repo\s+delete|pr\s+merge)|-(e|en|enc|encodedcommand)\s+[A-Za-z0-9+\/=]{20,}|\b(iwr|irm|curl|wget|invoke-webrequest|invoke-restmethod)\b[^|]*\|\s*(iex|sh|bash|powershell|pwsh|cmd)|\b(HKLM|HKCU|HKEY_)|Defender|MpPreference|firewall|\b(set-content|out-file|move-item|mv)\b/i;
// Other ways to delete or overwrite, code that deletes, and text that is decoded or piped into something that runs it.
const RISKY_CODE=/\bfind\b.*\s-(delete|exec|execdir|ok)\b|\brobocopy\b.*\/(mir|purge|move|mov)\b|\bxargs\b|\bgit\b.*\b(stash\s+(drop|clear)|checkout\s+(-f|--force|\.)|switch\s+(-f|--force)|push)|\b(docker|podman)\b.*\b(rm|rmi|prune|down)\b|\b(kubectl|terraform|aws|az|gcloud)\b.*\b(delete|destroy|rm)\b|\bdrop\s+(table|database|schema)\b|(rmsync|rmdirsync|unlinksync|writefilesync|rmtree|removedirs|child_process|subprocess|fromcharcode|frombase64string)|\b(os\.(remove|unlink|rmdir|system|popen)|shutil\.move|pathlib|fs\.(rm|unlink|rmdir|writefile))\b|::(delete|move|writealltext|writeallbytes)\b|\.delete\(|base64\s+(-d|-D|--decode)|\|\s*(sudo\s+)?(ba|z|da)?sh\b|\|\s*(cmd|powershell|pwsh|node|python\d?|py|perl|ruby)(\.exe)?\s*(-\s*)?($|[;&|])/i;
export const RISKY={test:c=>RISKY_WORDS.test(c)||RISKY_MORE.test(c)||RISKY_CODE.test(c)};
// These run whatever text they are given, or download and run it, so a rule for the name alone would allow anything.
const SHELLS=new Set(['bash','sh','zsh','cmd','powershell','pwsh','wsl','env','xargs','find','eval','exec','source','.','call','start','time','nohup','npx','bunx','dlx','uvx','curl','wget','iwr','irm','ssh','scp','docker','awk','sed','perl','tee','dd','cp','copy','xcopy','robocopy','move','ln','mklink','crontab','at','dd','truncate','chmod','chown','git-bash','osascript']);
const INLINE=/^(node|deno|bun|python\d?(\.\d+)?|py|ruby|php|pip\d?|npm|pnpm|yarn|git)$/;
// The programs a command runs, or null when that cannot be told for sure.
export function programs(cmd,cwd=''){
  let c=String(cmd||'').trim();if(!c||c.length>2000||RISKY.test(c)||/[`$%<>\r\n^\\(){}]/.test(cwd?c.split(cwd).join('.'):c)||/["'][^"']*$/.test(c.replace(/"[^"]*"|'[^']*'/g,'')))return null;
  if(cwd)c=c.split(cwd).join('.');
  if(/(^|[\s="'])(\.\.|~|\/|[a-z]:)/i.test(c)||/\.\.[\/]/.test(c))return null; // Outside the project.
  const out=new Set();
  for(const part of c.replace(/"[^"]*"|'[^']*'/g,'Q').split(/&&|\|\||[;|&]/)){
    const w=part.trim().split(/\s+/),p=w[0].toLowerCase().replace(/\.(exe|cmd|bat)$/,'');
    if(!p||!/^[a-z][\w.+-]*$/.test(p)||SHELLS.has(p))return null;
    if(INLINE.test(p)&&w.slice(1).some(x=>/^-(e|c|p|-?eval|-?print|-exec-path.*|-config-env.*|-?require|r|-?import|-?loader|-?prefix|C|-?git-dir.*)$/i.test(x)||/^(exec|dlx|x|config|alias|submodule|filter-branch)$/i.test(x)))return null;
    out.add(p);
  }
  return out.size?[...out]:null;
}
export function createAllow(file){
  let all={};try{const v=JSON.parse(fs.readFileSync(file,'utf8'));if(v&&typeof v==='object')all=v}catch{}
  const key=cwd=>path.resolve(cwd).toLowerCase(),word=(where,text)=>where+'\n'+text;
  const save=()=>{try{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(all,null,1));fs.renameSync(file+'.tmp',file)}catch{}};
  const of=cwd=>Object.hasOwn(all,key(cwd))?all[key(cwd)]:{programs:[],exact:[]};
  return {
    every(on){if(typeof on==='boolean'){if(on)all['*']={every:true};else delete all['*'];save()}return all['*']?.every===true},
    // What the "Always" button would remember: programs, the exact words, or nothing for a risky command.
    offer(cwd,text){if(RISKY.test(text))return null;const p=programs(text,cwd);return p?{programs:p}:{exact:true}},
    covers(cwd,where,text){if(RISKY.test(text))return false;if(this.every())return true;const r=of(cwd);if(r.exact.includes(word(where,text)))return true;const p=!where.startsWith('..')&&programs(text,cwd);return !!p&&p.every(x=>r.programs.includes(x))},
    add(cwd,where,text){const o=this.offer(cwd,text);if(!o)return false;const r=structuredClone(of(cwd));if(o.programs)r.programs=[...new Set([...r.programs,...o.programs])].slice(-60);else r.exact=[...new Set([...r.exact,word(where,text)])].slice(-60);all[key(cwd)]=r;save();return true},
    list(cwd,remove){
      if(!cwd)return [];const r=of(cwd);
      if(typeof remove==='string'&&Object.hasOwn(all,key(cwd))){r.programs=r.programs.filter(p=>'p:'+p!==remove);r.exact=r.exact.filter(e=>'e:'+e!==remove);if(!r.programs.length&&!r.exact.length)delete all[key(cwd)];save()}
      return [...r.programs.map(p=>({id:'p:'+p,text:p,where:'',program:true})),...r.exact.map(e=>{const [where,...t]=e.split('\n');return {id:'e:'+e,where,text:t.join('\n')}})];
    }
  };
}
