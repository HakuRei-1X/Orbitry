// The user's own work around a project: a terminal, separate copies (Git worktrees), pull requests and the instruction files.
// Everything here starts from a click in the desktop app. Models have no way to call it.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomBytes} from 'node:crypto';import {nda} from './nda.mjs';import {RISKY} from './allow.mjs';
const line=(s,n=300)=>String(s||'').replace(/[\r\n\t]+/g,' ').trim().slice(0,n),same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase(),slug=s=>line(s,50).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40);
const HASH=/^[0-9a-f]{7,40}$/,SECRETS=/(^|\/)(\.env(\..*)?|[^/]*\.(pem|key|pfx|p12)|id_(rsa|ed25519|ecdsa))$/i;

// ---------- terminal ----------
// One PowerShell per terminal that stays open, so variables and the folder stay as you left them.
export function createShells({spawn,kill,env,emit,folder}){
  const live=new Map(),KEEP=200000;
  function start(x){
    const key=randomBytes(8).toString('hex'),p=spawn('powershell.exe',['-NoLogo','-NoProfile','-ExecutionPolicy','Bypass','-OutputFormat','Text','-Command','-'],{cwd:x.cwd,env:{...env(),TERM:'dumb',PYTHONUNBUFFERED:'1',PYTHONIOENCODING:'utf-8',FORCE_COLOR:'1',CLICOLOR_FORCE:'1'},windowsHide:true});
    Object.assign(x,{p,key,busy:false});let wait='';
    const put=(s,bad)=>{if(!s)return;x.log=(x.log+s).slice(-KEEP);x.out.push([s,bad]);x.timer||=setTimeout(()=>{x.timer=null;const l=x.out;x.out=[];let left=60000;const say=[];for(const [s,bad] of l.reverse()){if(left<=0)break;const c=s.slice(-left);left-=c.length;say.unshift([c,bad?1:0])}emit({t:'shell',id:x.id,out:say})},60)};
    const hear=s=>{
      wait+=s;const mark='\x01'+key+'|';
      for(;;){
        const i=wait.indexOf(mark);if(i<0)break;const e=wait.indexOf('\n',i);if(e<0){put(wait.slice(0,i));wait=wait.slice(i);return}
        put(wait.slice(0,i));const [code,...dir]=wait.slice(i+mark.length,e).trim().split('|');wait=wait.slice(e+1);x.busy=false;const d=dir.join('|');if(d&&path.isAbsolute(d))x.cwd=d;x.code=+code||0;
        setTimeout(()=>emit({t:'shell',id:x.id,done:true,code:x.code,cwd:x.cwd,ms:Date.now()-x.since}),70);
      }
      const cut=wait.lastIndexOf('\x01');if(cut<0||wait.length-cut>key.length+2000){put(wait);wait=''}else{put(wait.slice(0,cut));wait=wait.slice(cut)}
    };
    p.stdout.setEncoding('utf8');p.stderr.setEncoding('utf8');p.stdout.on('data',hear);p.stderr.on('data',s=>put(s,true));p.stdin.on('error',()=>{});
    p.on('error',e=>{put('PowerShell could not start: '+e.message+'\n',true)});p.on('close',()=>{if(x.p!==p)return;x.p=null;x.busy=false;emit({t:'shell',id:x.id,done:true,ended:true,code:0,cwd:x.cwd})});
    p.stdin.write('[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);$OutputEncoding=[Console]::OutputEncoding;$ProgressPreference="SilentlyContinue";try{Import-Module Microsoft.PowerShell.Management,Microsoft.PowerShell.Utility}catch{}\n');
  }
  const get=id=>{const x=live.get(String(id));if(!x)throw Error('This terminal is closed.');return x},view=x=>({id:x.id,cwd:x.cwd,busy:x.busy,log:x.log});
  const act={
    open(b){if(b.id&&live.has(b.id))return view(live.get(b.id));if(live.size>=6)throw Error('6 terminals at most. Close one first.');const x={id:randomBytes(6).toString('hex'),cwd:b.cwd?folder(b.cwd):os.homedir(),log:'',out:[],p:null,busy:false};live.set(x.id,x);start(x);return view(x)},
    list:()=>({list:[...live.values()].map(x=>({id:x.id,cwd:x.cwd,busy:x.busy}))}),
    run(b){
      const x=get(b.id),text=String(b.text||'').slice(0,20000);if(x.busy){x.p?.stdin.write(text+'\n');return {ok:true,typed:true}} // A running program gets it as typed input.
      if(!text.trim())return {ok:true};if(!x.p)start(x);x.busy=true;x.since=Date.now();x.log=(x.log+'\n> '+text+'\n').slice(-KEEP);const code=Buffer.from(text+'\n$global:tdOk=$?','utf8').toString('base64');
      x.p.stdin.write("$global:LASTEXITCODE=0;$global:tdOk=$true;try{. ([scriptblock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('"+code+"'))))}catch{$global:tdOk=$false;[Console]::Error.WriteLine($_.Exception.Message)};[Console]::Out.WriteLine([string][char]1+'"+x.key+"|'+$(if($LASTEXITCODE){$LASTEXITCODE}elseif($tdOk){0}else{1})+'|'+(Get-Location).ProviderPath)\n");return {ok:true};
    },
    // Asked before a block from a reply runs, so the user confirms the ones that can do harm.
    check:b=>({risky:String(b.text||'').split('\n').some(l=>RISKY.test(l))}),
    stop(b){const x=get(b.id);if(!x.busy)return {ok:true};const p=x.p;x.p=null;if(p)kill(p);x.busy=false;emit({t:'shell',id:x.id,done:true,stopped:true,code:1,cwd:x.cwd});return {ok:true}},
    close(b){const x=get(b.id),p=x.p;x.p=null;if(p)kill(p);live.delete(x.id);return {ok:true}}
  };
  return {async handle(b){const f=Object.hasOwn(act,b?.action)&&act[b.action];if(!f)return {error:'Unknown action.'};try{return await f(b)}catch(e){return {error:line(e.message)}}},stop(){for(const x of live.values()){const p=x.p;x.p=null;if(p)kill(p)}live.clear()},busy:()=>[...live.values()].some(x=>x.busy)};
}

export function createWork({run,gh,folder,save,home=os.homedir()}){
  const queue=new Map(),lined=(k,fn)=>{k=path.resolve(k).toLowerCase();const next=(queue.get(k)||Promise.resolve()).then(fn,fn);queue.set(k,next.catch(()=>{}));return next};
  const git=(cwd,...a)=>run('git',['-c','core.quotepath=false','-c','core.longpaths=true',...a],cwd);
  const need=async(cwd,...a)=>{const r=await git(cwd,...a);if(r.code!==0)throw Error(r.code===-1?'Git is not installed. Get it from git-scm.com, then try again.':line(r.err||r.out)||'Git could not do that.');return r.out};
  const who=async cwd=>{const [n,e]=await Promise.all([git(cwd,'config','user.name'),git(cwd,'config','user.email')]);return n.out&&e.out?[]:['-c','user.name=Orbitry','-c','user.email=orbitry@localhost']};
  const top=async cwd=>{const r=await git(cwd,'rev-parse','--show-toplevel');if(r.code)throw Error('This project has no versions yet. Press Versions at the top of the chat and turn them on.');return path.resolve(r.out)};
  const dirty=async cwd=>(await need(cwd,'status','--porcelain','--untracked-files=all')).split('\n').filter(Boolean).length;
  // Saves everything except files that look like secrets.
  async function commit(cwd,msg){
    if(!await dirty(cwd))return false;await need(cwd,'add','-A');const staged=(await need(cwd,'diff','--cached','--name-only','--diff-filter=ACMR')).split('\n').filter(f=>f&&SECRETS.test(f)&&!/\.env\.example$/i.test(f));
    if(staged.length)await need(cwd,'reset','-q','--',...staged);if((await git(cwd,'diff','--cached','--quiet')).code===0)return false;
    const r=await git(cwd,...await who(cwd),'commit','-q','-m',msg);if(r.code)throw Error(line(r.err||r.out));return staged.length?staged:true;
  }

  // ---------- separate copies ----------
  async function copies(cwd){
    await top(cwd);    const out=await need(cwd,'worktree','list','--porcelain'),l=out.split(/\n\s*\n/).map(b=>({dir:path.resolve(/^worktree (.+)$/m.exec(b)?.[1]||'.'),branch:/^branch refs\/heads\/(.+)$/m.exec(b)?.[1]||'',gone:/^prunable/m.test(b)}));
    return {main:l[0],list:l.slice(1).filter(x=>/^(orbitry|tandem)\//.test(x.branch)&&!x.gone&&fs.existsSync(x.dir))};
  }
  const mine=async(cwd,dir)=>{const c=await copies(cwd),x=c.list.find(x=>typeof dir==='string'&&same(x.dir,dir));if(!x)throw Error('That copy is gone.');return {...x,main:c.main}};
  const trees={
    // What is not saved yet, or everything since another branch, for a review.
    async diff(cwd,b){
      await top(cwd);const from=/^origin\/[\w./-]{1,100}$/.test(b.from||'')?b.from:'HEAD',MOST=40000;const [d,u]=await Promise.all([need(cwd,'diff',from,'--','.'),need(cwd,'ls-files','-o','--exclude-standard')]),fresh=u.split('\n').filter(f=>f&&!SECRETS.test(f));let patch=d.split(/^(?=diff --git )/m).filter(x=>!SECRETS.test(/^diff --git a\/.* b\/(.*)$/m.exec(x)?.[1]?.trim()||'')).join('');
      for(const f of fresh.slice(0,40)){if(patch.length>MOST)break;try{const p=path.join(cwd,f);if(fs.statSync(p).size>60000)continue;const s=fs.readFileSync(p,'utf8');if(!s.includes('\0'))patch+='\ndiff --git a/'+f+' b/'+f+'\nnew file\n+++ b/'+f+'\n'+s.split('\n').map(l=>'+'+l).join('\n')}catch{}}
      return {patch:patch.slice(0,MOST),cut:patch.length>MOST,fresh};
    },
    async check(cwd,b){const p=folder(b.path);if(nda.find(p)&&!nda.find(cwd))throw Error('That folder is under NDA, so it only fits in a chat about that project.');if(same(p,cwd))throw Error('That is the project folder.');return {ok:true}},
    async list(cwd){
      const c=await copies(cwd),here=await top(cwd),base=c.main.branch||'HEAD';
      const list=await Promise.all(c.list.map(async x=>{const [d,a]=await Promise.all([dirty(x.dir).catch(()=>0),git(cwd,'rev-list','--count',base+'..'+x.branch)]);return {dir:x.dir,name:x.branch.replace(/^(orbitry|tandem)\//,''),dirty:d,ahead:+a.out||0,here:same(x.dir,here)}}));
      return {main:c.main.dir,branch:c.main.branch,list,inCopy:list.some(x=>x.here)};
    },
    async add(cwd,b){
      const c=await copies(cwd),root=c.main.dir,name=slug(b.name);if(!name)throw Error('Give the copy a name.');
      if((await git(root,'rev-parse','--verify','-q','HEAD')).code)throw Error('Save a first version of this project, then make a copy.');
      if((await git(root,'show-ref','--verify','-q','refs/heads/orbitry/'+name)).code===0)throw Error('There is a copy with that name already.');
      const dir=path.join(path.dirname(root),path.basename(root)+' copies',name);if(fs.existsSync(dir))throw Error('That folder exists already: '+dir);
      const [stash,loose]=await Promise.all([git(root,...await who(root),'stash','create'),need(root,'ls-files','-o','--exclude-standard','-z')]);
      fs.mkdirSync(path.dirname(dir),{recursive:true});await need(root,'worktree','add','-q','-b','orbitry/'+name,dir,'HEAD');
      // Work that was not saved as a version yet comes along. The first folder stays exactly as it is.
      let note='';if(HASH.test(stash.out)&&(await git(dir,'stash','apply','-q',stash.out)).code){await git(dir,'reset','-q','--hard');note='Changes that were not saved yet could not be copied.'}
      let n=0,size=0;for(const f of loose.split('\0').filter(Boolean)){const from=path.join(root,f),to=path.join(dir,f);try{const st=fs.lstatSync(from);if(!st.isFile()||n>=2000||size+st.size>2e8)continue;n++;size+=st.size;fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL)}catch{}}
      const rules=nda.find(root);if(rules&&!nda.find(dir))nda.set(dir,true,rules.ok);return {ok:true,cwd:dir,name,note};
    },
    async back(cwd,b){
      const x=await mine(cwd,b.dir),root=x.main.dir;const left=await commit(x.dir,'Work from the copy '+x.branch.replace(/^(orbitry|tandem)\//,''));
      if((await git(root,'merge-base','--is-ancestor',x.branch,'HEAD')).code===0)return {ok:true,nothing:true};
      const r=await git(root,...await who(root),'merge','--no-ff','-q','-m','Bring back '+x.branch.replace(/^(orbitry|tandem)\//,''),x.branch);
      if(r.code){const f=(await git(root,'diff','--name-only','--diff-filter=U')).out.split('\n').filter(Boolean);await git(root,'merge','--abort');throw Error(f.length?'Both changed the same lines in '+f.slice(0,5).join(', ')+'. Nothing was changed. Ask a model to combine them.':line(r.err||r.out))}
      return {ok:true,left:Array.isArray(left)?left:undefined};
    },
    async remove(cwd,b){
      const x=await mine(cwd,b.dir),root=x.main.dir,[d,a]=await Promise.all([dirty(x.dir),git(root,'rev-list','--count','HEAD..'+x.branch)]);
      if((d||+a.out)&&b.sure!==true)return {ask:true,dirty:d,ahead:+a.out||0};
      await need(root,'worktree','remove',...(b.sure===true?['--force']:[]),x.dir);await git(root,'branch',b.sure===true?'-D':'-d',x.branch);try{fs.rmdirSync(path.dirname(x.dir))}catch{}return {ok:true};
    }
  };

  // ---------- pull requests ----------
  const hub=async(cwd,...a)=>{const r=await gh(a,cwd);if(r.code)throw Error(r.code===-1?'GitHub is not set up. Press GitHub at the top and connect it.':line(r.err||r.out)||'GitHub did not answer.');return r.out};
  const strip=s=>String(s||'').replace(/\x1b\[[0-9;]*[A-Za-z]/g,'');
  const online=cwd=>{if(nda.find(cwd))throw Error('This project is under NDA, so nothing is sent to GitHub from here.')};
  const checksOf=l=>(Array.isArray(l)?l:[]).map(c=>{const s=String(c.conclusion||c.state||c.status||'').toUpperCase();return {name:line(c.name||c.context||'Check',100),url:/^https:\/\//.test(c.detailsUrl||c.targetUrl||'')?c.detailsUrl||c.targetUrl:'',state:/^(SUCCESS|NEUTRAL|SKIPPED)$/.test(s)?'ok':/^(FAILURE|ERROR|TIMED_OUT|CANCELLED|ACTION_REQUIRED|STARTUP_FAILURE)$/.test(s)?'bad':'run'}});
  const FIELDS='number,title,state,url,isDraft,mergeable,reviewDecision,headRefName,baseRefName,statusCheckRollup';
  const prs={
    async status(cwd){
      online(cwd);await top(cwd);const [br,remote,d]=await Promise.all([git(cwd,'branch','--show-current'),git(cwd,'remote','get-url','origin'),dirty(cwd)]);
      if(remote.code||!/github\.com/i.test(remote.out))return {remote:false,branch:br.out,dirty:d};
      const [info,view]=await Promise.all([gh(['repo','view','--json','nameWithOwner,visibility,defaultBranchRef'],cwd),br.out?gh(['pr','view','--json',FIELDS],cwd):{code:1,out:''}]);
      if(info.code)throw Error(info.code===-1?'GitHub is not set up. Press GitHub at the top and connect it.':line(info.err||info.out)||'GitHub did not answer.');
      const i=JSON.parse(info.out),base=i.defaultBranchRef?.name||'main',log=await git(cwd,'log','-20','--format=%s','origin/'+base+'..HEAD');let pr=null;if(!view.code)try{const v=JSON.parse(view.out);pr={number:v.number,title:line(v.title,200),state:v.state,url:v.url,draft:!!v.isDraft,mergeable:v.mergeable,review:v.reviewDecision||'',head:v.headRefName,base:v.baseRefName,checks:checksOf(v.statusCheckRollup)}}catch{}
      return {remote:true,repo:i.nameWithOwner,open:i.visibility==='PUBLIC',base,branch:br.out,dirty:d,commits:log.code?[]:log.out.split('\n').filter(Boolean),pr:pr?.state==='OPEN'?pr:null,last:pr&&pr.state!=='OPEN'?pr:null};
    },
    // Only after the user pressed the button that says what goes where.
    async create(cwd,b){
      const s=await prs.status(cwd);if(!s.remote)throw Error('This project is not on GitHub yet. Put it there first with Versions.');if(s.pr)throw Error('There is a pull request for this branch already.');if(s.repo!==b.repo)throw Error('The repository changed. Look again.');
      const title=line(b.title,200);if(!title)throw Error('Give it a title.');if(!s.dirty&&!s.commits.length)throw Error('There is nothing new to put in a pull request.');let branch=s.branch;
      if(!branch||branch===s.base){const name='orbitry/'+(slug(title)||'change');branch=name;for(let n=2;(await git(cwd,'show-ref','--verify','-q','refs/heads/'+branch)).code===0;n++)branch=name+'-'+n;await need(cwd,'switch','-q','-c',branch)}
      const left=await commit(cwd,title);if(!(+(await need(cwd,'rev-list','--count','origin/'+s.base+'..HEAD'))))throw Error('There is nothing new to put in a pull request.');
      await need(cwd,'push','-q','-u','origin','HEAD');const url=await hub(cwd,'pr','create','--title',title,'--body',String(b.body||'').slice(0,20000),'--base',s.base,'--head',branch,...(b.draft?['--draft']:[]));return {ok:true,url:line(url.split('\n').pop()),branch,left:Array.isArray(left)?left:undefined};
    },
    async push(cwd){const s=await prs.status(cwd);if(!s.pr)throw Error('There is no open pull request for this branch.');const left=await commit(cwd,'Update '+line(s.pr.title,80));await need(cwd,'push','-q');return {ok:true,left:Array.isArray(left)?left:undefined}},
    // Why checks failed, shortened. This text comes from GitHub, so it goes to a model only as something to read.
    async failed(cwd){
      const s=await prs.status(cwd),bad=(s.pr?.checks||[]).filter(c=>c.state==='bad').slice(0,4);if(!bad.length)return {list:[]};
      return {list:await Promise.all(bad.map(async c=>{const job=/\/actions\/runs\/\d+\/job\/(\d+)/.exec(c.url)?.[1];if(!job)return {name:c.name,log:'(No log here. See '+c.url+')'};const r=await gh(['run','view','--job',job,'--log-failed'],cwd);
        return {name:c.name,log:strip(r.code?'(The log could not be read.)':r.out).split('\n').map(l=>l.split('\t').slice(2).join('\t').replace(/^\ufeff?\d{4}-\d\d-\d\dT[\d:.]+Z /,'')||l).join('\n').slice(-6000)}}))};
    },
    async comments(cwd){
      online(cwd);const v=JSON.parse(await hub(cwd,'pr','view','--json','comments,reviews,number')),repo=JSON.parse(await hub(cwd,'repo','view','--json','nameWithOwner')).nameWithOwner,r=await gh(['api','repos/'+repo+'/pulls/'+(+v.number)+'/comments?per_page=50'],cwd);let on=[];try{on=JSON.parse(r.out)}catch{}
      return {list:[...(v.reviews||[]).filter(x=>x.body).map(x=>({by:x.author?.login,text:x.body})),...(v.comments||[]).map(x=>({by:x.author?.login,text:x.body})),...(Array.isArray(on)?on:[]).map(x=>({by:x.user?.login,text:x.body,at:x.path+(x.line?':'+x.line:'')}))].slice(-40).map(x=>({by:line(x.by,60)||'someone',at:x.at?line(x.at,300):undefined,text:String(x.text||'').slice(0,3000)}))};
    }
  };

  // ---------- instruction files ----------
  const FILES={project:[['agents','AGENTS.md','Codex and other models read this in this project'],['claude','CLAUDE.md','Claude reads this in this project']],all:[['allclaude',path.join(home,'.claude','CLAUDE.md'),'Claude reads this in every project'],['allcodex',path.join(home,'.codex','AGENTS.md'),'Codex reads this in every project']]};
  const rulesOf=cwd=>[...(cwd?FILES.project.map(([id,f,hint])=>({id,hint,name:f,where:'This project',file:path.join(cwd,f)})):[]),...FILES.all.map(([id,f,hint])=>({id,hint,name:path.basename(f),where:'Every project',file:f}))];
  const readRule=x=>{try{const st=fs.statSync(x.file);if(st.size>1e6)throw Error('big');return {...x,at:st.mtimeMs,text:fs.readFileSync(x.file,'utf8').replace(/^\ufeff/,'').replace(/\r\n/g,'\n')}}catch(e){return {...x,at:0,text:'',...(e.message==='big'?{big:true}:{})}}};
  const rules={
    list:async cwd=>({list:rulesOf(cwd).map(readRule)}),
    async save(cwd,b){
      const x=rulesOf(cwd).find(x=>x.id===b.id);if(!x||typeof b.text!=='string'||b.text.length>1e6)throw Error('Could not save this.');const now=readRule(x);if(now.big)throw Error('This file is too large to edit here.');if(now.at!==(+b.at||0)&&b.force!==true)return {changed:true,error:'This file changed since you opened it.'};
      let real=x.file;try{real=fs.realpathSync(x.file)}catch{}let s=b.text;try{const old=fs.readFileSync(real,'utf8');if(/\r\n/.test(old))s=s.replace(/\r?\n/g,'\r\n')}catch{}
      fs.mkdirSync(path.dirname(real),{recursive:true});const tmp=real+'.orbitry.tmp';fs.writeFileSync(tmp,s);fs.renameSync(tmp,real);return {ok:true,at:fs.statSync(real).mtimeMs};
    }
  };
  const all={trees,prs,rules};
  return async b=>{
    const f=Object.hasOwn(all,b?.kind)&&Object.hasOwn(all[b.kind],b?.action)&&all[b.kind][b.action];if(!f)return {error:'Unknown action.'};
    try{const cwd=b.kind==='rules'&&!b.cwd?'':folder(b.cwd);return await lined(cwd||home,()=>f(cwd,b))}catch(e){return {error:line(e.message,500)}}
  };
}
