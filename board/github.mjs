// GitHub for Orbitry itself: the profile picture, and new versions published as releases.
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import crypto from 'node:crypto';
// Versions before 1.5.0 were published under the old file name.
const setupFile=l=>(l||[]).find(x=>x.name==='OrbitrySetup.exe')||(l||[]).find(x=>x.name==='TandemSetup.exe');
const NAME=/^[a-z\d](?:[a-z\d-]{0,38})$/i,VERSION=/^v?(\d+)\.(\d+)\.(\d+)$/,MAX=400e6;
export const newer=(a,b)=>{const x=VERSION.exec(a),y=VERSION.exec(b);if(!x||!y)return false;for(let i=1;i<4;i++)if(+x[i]!==+y[i])return +x[i]>+y[i];return false};
export function makeGitHub({root,board,run,get=fetch,tmp=os.tmpdir()}){
  const {version,repo}=JSON.parse(fs.readFileSync(path.join(board,'version.json'),'utf8'));
  // The folder Orbitry is built from is updated by hand; setup would overwrite unpublished work there.
  const source=fs.existsSync(path.join(root,'AgentBoard.cs'));
  const ask=(url,ms=15000)=>get(url,{headers:{'user-agent':'Orbitry',accept:url.includes('api.github.com')?'application/vnd.github+json':'*/*'},signal:AbortSignal.timeout(ms)});
  async function photo(login){
    if(!NAME.test(login||''))throw Error('Connect GitHub first.');
    const r=await ask('https://github.com/'+login+'.png?size=460');
    if(!r.ok)throw Error(r.status===404?'GitHub has no user @'+login+'.':'GitHub did not send the picture ('+r.status+').');
    const type=(r.headers.get('content-type')||'').split(';')[0],data=Buffer.from(await r.arrayBuffer());
    if(!/^image\/(png|jpeg|gif|webp)$/.test(type)||!data.length||data.length>8e6)throw Error('GitHub sent something that is not a picture.');
    return {login,type,data:data.toString('base64'),hash:crypto.createHash('sha256').update(data).digest('hex')};
  }
  let last=null,at=0,busy=false;
  async function check(force){
    if(!force&&last&&Date.now()-at<6*3600e3)return last;
    const r=await ask('https://api.github.com/repos/'+repo+'/releases/latest'),info={version,source,repo,latest:'',newer:false};
    if(r.status!==404){
      if(!r.ok)throw Error(r.status===403||r.status===429?'GitHub is busy. Try again later.':'GitHub answered '+r.status+'.');
      const j=await r.json(),a=setupFile(j.assets);
      info.latest=String(j.tag_name||'').replace(/^v/,'');// Only the owner of the repository can publish an update. A release or file from anyone else is ignored.
      const owner=repo.split('/')[0].toLowerCase(),mine=x=>String(x?.login||'').toLowerCase()===owner;
      info.newer=!!a&&mine(j.author)&&mine(a.uploader)&&newer(info.latest,version);info.notes=String(j.body||'').slice(0,4000);
      info.asset=a?{url:a.browser_download_url,digest:a.digest||'',size:a.size}:null;
    }
    last=info;at=Date.now();return info;
  }
  // Every version the owner published, also test versions, to choose from by hand.
  async function all(){
    const r=await ask('https://api.github.com/repos/'+repo+'/releases?per_page=20');if(!r.ok)throw Error(r.status===403||r.status===429?'GitHub is busy. Try again later.':'GitHub answered '+r.status+'.');
    const owner=repo.split('/')[0].toLowerCase(),mine=x=>String(x?.login||'').toLowerCase()===owner;
    return (await r.json()).map(j=>{const a=setupFile(j.assets),latest=String(j.tag_name||'').replace(/^v/,'');return !j.draft&&a&&VERSION.test(latest)&&mine(j.author)&&mine(a.uploader)?{latest,test:!!j.prerelease,time:Date.parse(j.published_at),newer:newer(latest,version),asset:{url:a.browser_download_url,digest:a.digest||'',size:a.size}}:null}).filter(Boolean);
  }
  const releases=async()=>({version,source,list:(await all()).map(x=>({version:x.latest,test:x.test,time:x.time,newer:x.newer}))});
  const about=i=>({version:i.version,latest:i.latest,newer:i.newer,source:i.source,notes:i.notes,repo:i.repo});
  // Runs only when the user agrees to this exact version. Nothing calls it on a timer.
  async function install(agreed,any=false){
    if(source)throw Error('This is the folder Orbitry is built from, so it does not update itself.');
    if(busy)throw Error('The update is already downloading.');
    busy=true;let file='';
    try{
      const i=any?(await all()).find(x=>x.latest===agreed):await check(true);if(!i)throw Error('That version is not on GitHub.');if(!any&&!i.newer)throw Error('Orbitry is up to date.');
      if(agreed!==i.latest)throw Error('A different version is on GitHub now. Check for updates again.');
      const want=/^sha256:([\da-f]{64})$/i.exec(i.asset.digest)?.[1].toLowerCase();
      if(!want||!i.asset.url.startsWith('https://github.com/'+repo+'/releases/download/')||i.asset.size>MAX)throw Error('This release cannot be verified, so it was not installed.');
      const r=await ask(i.asset.url,15*60e3);if(!r.ok)throw Error('The download failed ('+r.status+').');
      const dir=fs.mkdtempSync(path.join(tmp,'orbitry-update-'));file=path.join(dir,'OrbitrySetup.exe');
      const hash=crypto.createHash('sha256'),out=fs.createWriteStream(file);let size=0;
      try{for await(const c of r.body){size+=c.length;if(size>MAX)throw Error('The download is too large.');hash.update(c);if(!out.write(c))await new Promise(ok=>out.once('drain',ok))}}
      finally{await new Promise(ok=>out.end(ok))}
      if(hash.digest('hex')!==want)throw Error('The download did not match the published file, so it was not installed.');
      // Everything Orbitry starts closes with it, and setup has to outlive Orbitry, so Windows starts it instead.
      const q=s=>"'"+s.replaceAll("'","''")+"'",cmd='"'+file+'" --dir "'+root+'"';
      const p=await run('powershell.exe',['-NoProfile','-NonInteractive','-Command','exit (Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='+q(cmd)+'}).ReturnValue']);
      if(p.code)throw Error('Windows could not start the update.');
      return {ok:true,version:i.latest};
    }catch(e){if(file)fs.rmSync(path.dirname(file),{recursive:true,force:true});throw e}finally{busy=false}
  }
  return {photo,releases,check:async f=>about(await check(f)),install};
}
