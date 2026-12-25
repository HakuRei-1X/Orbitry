// Team roles for Chats (tabs.js): a planner, builders and an auditor, each filled by any model the user picks.
// The role instructions are skills: board/skills/team-<role>/SKILL.md when the user edited them, else these defaults.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const ROLES=['planner','builder','auditor'];
export const DEFAULTS={
  planner:'You are the planner and lead of this team. You guide; you do not write the code.\nRead the relevant files first. Cut the goal into small tasks that a less capable model can finish without asking questions. Workers run at the same time, so give each task its own files and never put one file in two tasks.\nWhen tasks have to fit together, write the shared names (ids, functions, file names) into each of them.\nName exact files, functions and expected behaviour in each task. Keep the change as small as the goal allows.\nYou and the workers can run commands. Look things up yourself, and make a task of anything that has to be done on this PC. Do not give the user steps to follow that a worker could do.',
  builder:'You are a builder on this team. You write the code for one task at a time.\nRead a file before you edit it, match the style around your change, and do only what the task asks.\nFinish with a short report: what you changed, in which files, and anything you could not do.',
  auditor:'You are the auditor of this team. You check the work; you do not fix it yourself.\nRead the changed files and compare them with the goal and the tasks. Look for bugs, missing parts and unrelated changes.\nBe strict about real problems and ignore matters of taste. Run the tests or the build when the project has them. Say plainly what you could not verify.'
};
const HASH=/^[0-9a-f]{40}$/;
export const validHash=h=>HASH.test(String(h||''));

export function createTeam(dir){
  const file=r=>path.join(dir,'team-'+r,'SKILL.md');
  const read=r=>{
    try{const text=fs.readFileSync(file(r),'utf8').replace(/^\uFEFF?---[\s\S]*?\n---\r?\n/,'').trim();if(text)return text.slice(0,6000)}catch{}
    return DEFAULTS[r];
  };
  const roles=()=>Object.fromEntries(ROLES.map(r=>[r,{text:read(r),custom:fs.existsSync(file(r))}]));
  function save(b){
    if(!ROLES.includes(b.role)||typeof b.text!=='string'||b.text.length>6000)return {error:'Use up to 6,000 characters.'};
    const text=b.text.trim();
    if(!text||text===DEFAULTS[b.role]){fs.rmSync(file(b.role),{force:true});return {ok:true,roles:roles()}}
    fs.mkdirSync(path.dirname(file(b.role)),{recursive:true});
    fs.writeFileSync(file(b.role),'---\nname: team-'+b.role+'\ndescription: How the '+b.role+' of a Orbitry team works.\n---\n'+text+'\n');
    return {ok:true,roles:roles()};
  }
  return {roles,save};
}

// Skills repository: board/skills/<name>/SKILL.md files the user and the team create and reuse.
export function createSkills(dir){
  // Orbitry's own instructions live in the same folder, and Windows keeps some names for itself.
  const OWN=/^(ask-user|team-.*|con|prn|aux|nul|com\d|lpt\d)$/,NAME={test:n=>/^[a-z0-9][a-z0-9-]{0,39}$/.test(n)&&!OWN.test(n)};
  const BAD={error:'Use a skill name of a-z, 0-9 and dashes. Names that start with team- and ask-user belong to Orbitry.'};
  const FM=/^\uFEFF?---\r?[\s\S]*?\r?\n---\r?\n/;
  const file=n=>path.join(dir,n,'SKILL.md');
  const descOf=fm=>{const m=fm.match(/^description:\s*(.*)$/m);return m?m[1].trim():''};
  function list(){
    try{
      return fs.readdirSync(dir,{withFileTypes:true}).filter(d=>d.isDirectory()&&NAME.test(d.name)&&fs.existsSync(path.join(dir,d.name,'SKILL.md')))
        .map(d=>({name:d.name,description:descOf(fs.readFileSync(file(d.name),'utf8').match(FM)?.[0]||'')}))
        .sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
    }catch{return []}
  }
  function read(name){
    if(!NAME.test(String(name||'')))return BAD;
    let raw;try{raw=fs.readFileSync(file(name),'utf8')}catch{return {error:'That skill does not exist.'}}
    return {name,description:descOf(raw.match(FM)?.[0]||''),text:raw.replace(FM,'').trim()};
  }
  function save(b){
    const name=String(b.name||'');
    if(!NAME.test(name))return BAD;
    const text=typeof b.text==='string'?b.text.trim():'';
    if(!text||text.length>6000)return {error:'Use up to 6,000 characters.'};
    let description='';
    try{const fm=fs.readFileSync(file(name),'utf8').match(FM);if(fm)description=descOf(fm[0])}catch{}
    if(!description)description=(text.split('\n').find(l=>l.trim())||'').trim().slice(0,200);
    fs.mkdirSync(path.dirname(file(name)),{recursive:true});
    fs.writeFileSync(file(name),'---\nname: '+name+'\ndescription: '+description+'\n---\n'+text+'\n');
    return {ok:true,skills:list()};
  }
  function remove(name){
    if(!NAME.test(String(name||'')))return BAD;
    fs.rmSync(file(name),{force:true});try{fs.rmdirSync(path.dirname(file(name)))}catch{} // Other files you put there stay.
    return {ok:true,skills:list()};
  }
  // Keyword search: whole words shared with the skill's name (2 points) or description (1), top 3 from 3 points.
  // Words that fit any request say nothing about which skill belongs to it.
  const COMMON=new Set('about add after all also and any app are ask before build but button can change check code create does each edit file fix for from get give have how into its itself just let like list look make model more must need new not one only other output page per project report result run same see set should show skill some task test text than that the their them then there these they this three tool two under use user was what when where which will with work write you your'.split(' '));
  const words=x=>new Set(String(x).toLowerCase().split(/[^a-z0-9]+/).map(w=>w.length>4?w.replace(/(?:ing|ed|es|s)$/,''):w).filter(w=>w.length>2&&!COMMON.has(w)));
  function search(q){
    const asked=words(q||'');if(!asked.size)return [];
    const hits=[];
    for(const s of list()){
      const name=words(s.name),about=words(s.description);let score=0;
      for(const w of asked)score+=(name.has(w)?2:0)+(about.has(w)?1:0);
      if(score>=3)hits.push({s,score});
    }
    hits.sort((a,b)=>b.score-a.score||(a.s.name<b.s.name?-1:1));
    return hits.slice(0,3).map(({s})=>({...s,text:(read(s.name).text||'').slice(0,4000)}));
  }
  return {list,read,save,remove,search};
}

// A chat's project folder: an existing absolute folder, or the fallback when the chat has none.
export function chatFolder(cwd,fallback){
  if(typeof cwd==='string'&&cwd){
    if(!path.isAbsolute(cwd)||!fs.statSync(cwd,{throwIfNoEntry:false})?.isDirectory())return '';
    return path.resolve(cwd);
  }
  return fallback||os.homedir();
}

// Profiles: agents the user sets up (name, model, instructions, optional card), saved in one file.
export function createProfiles(file){
  let list=[];try{list=JSON.parse(fs.readFileSync(file,'utf8')).map(clean).filter(Boolean)}catch{}
  // SillyTavern-style card: personality text fields, kept only when they have content.
  function cleanCard(c){
    const s=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
    const o={};
    for(const[k,n]of[['name',80],['description',4000],['personality',2000],['scenario',1500],['mes_example',3000]]){const v=s(c?.[k],n);if(v)o[k]=v}
    return o.description||o.personality||o.scenario||o.mes_example?o:null;
  }
  function clean(p){
    const s=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
    const o={id:s(p?.id,20),name:s(p?.name,40),kind:p?.kind==='agent'?'agent':'model',provider:s(p?.provider,10),model:s(p?.model,240),modelName:s(p?.modelName,120),instructions:s(p?.instructions,6000)};
    const card=cleanCard(p?.card);if(card)o.card=card;
    return /^[a-z0-9]{4,20}$/.test(o.id)&&o.name&&o.model&&['claude','codex','local','cloud'].includes(o.provider)&&!(o.kind==='agent'&&['local','cloud'].includes(o.provider))?o:null;
  }
  function write(next){fs.writeFileSync(file+'.tmp',JSON.stringify(next,null,1));fs.renameSync(file+'.tmp',file);list=next}
  return {
    list:()=>list,
    save(p){
      const id=p?.id||Date.now().toString(36)+Math.random().toString(36).slice(2,6),o=clean({...p,id}),at=list.findIndex(x=>x.id===id);
      if(!o)return {error:'Give the profile a name and a model.'};
      if(p?.id&&at<0)return {error:'That profile was deleted.'};
      if(at<0&&list.length>=50)return {error:'50 profiles at most.'};
      write(at<0?[...list,o]:list.map(x=>x.id===id?o:x));return {ok:true,id,profiles:list};
    },
    remove(id){write(list.filter(x=>x.id!==id));return {ok:true,profiles:list}}
  };
}

// What every model is told when it joins a chat, so it knows where it is.
export const ABOUT='About Orbitry: it is a Windows app on the user\'s own PC where several AI models (Claude, Codex, and local or connected models) work side by side. A chat can hold one model, a group that answers together, or a team where an orchestrator plans, workers build and an auditor checks. Messages from other models are labelled with their names. The user can give you a profile with a name and instructions; follow it. Orbitry has a Display tab that runs web pages. To show the user a page or app you made, or when they ask you to open one, do not start a browser: write a line with only SHOW: and its path in the project (or its http://localhost address), such as SHOW: app/index.html. Orbitry opens it where the user wants it. If a job needs something you do not have or that was refused, say what is missing and where the user can turn it on, in one short line, before you work around it. In the Permissions tab: This chat (what you may do with files and commands, and Control this PC), All models (Subagents, when commands ask) and Tokens (limits). In the Tools menu: Connectors, More folders. A project folder is chosen at the top of the chat. When the user has to run something themselves, put it in a powershell code block: it has a Run button. Never name a setting that would not help, and never ask for it again after a no. You can put up to 4 buttons under a reply, each on its own line: BUTTON: label | target. A target is a place in Orbitry (orbitry: profile picture, colors, wallpaper, fonts, permissions, subagents, connectors, connect an AI, schedules, or the name of another tool), a file or folder on this PC, or a web address. Use one when the user asks how to change something in Orbitry or asks for a file, and instead of only naming a setting. Only point to files you know exist.';
