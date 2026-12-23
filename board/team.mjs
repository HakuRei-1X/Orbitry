// Team roles for Chats (tabs.js): a planner, builders and an auditor, each filled by any model the user picks.
// The role instructions are skills: board/skills/team-<role>/SKILL.md when the user edited them, else these defaults.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const ROLES=['planner','builder','auditor'];
export const DEFAULTS={
  planner:'You are the planner and lead of this team. You guide; you do not write the code.\nRead the relevant files first. Cut the goal into small tasks that a less capable model can finish without asking questions. Workers run at the same time, so give each task its own files and never put one file in two tasks.\nWhen tasks have to fit together, write the shared names (ids, functions, file names) into each of them.\nName exact files, functions and expected behaviour in each task. Keep the change as small as the goal allows.',
  builder:'You are a builder on this team. You write the code for one task at a time.\nRead a file before you edit it, match the style around your change, and do only what the task asks.\nFinish with a short report: what you changed, in which files, and anything you could not do.',
  auditor:'You are the auditor of this team. You check the work; you do not fix it yourself.\nRead the changed files and compare them with the goal and the tasks. Look for bugs, missing parts and unrelated changes.\nBe strict about real problems and ignore matters of taste. Say plainly what you could not verify.'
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
    fs.writeFileSync(file(b.role),'---\nname: team-'+b.role+'\ndescription: How the '+b.role+' of a Tandem team works.\n---\n'+text+'\n');
    return {ok:true,roles:roles()};
  }
  return {roles,save};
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
export const ABOUT='About Tandem: it is a Windows app on the user\'s own PC where several AI models (Claude, Codex, and local or connected models) work side by side. A chat can hold one model, a group that answers together, or a team where an orchestrator plans, workers build and an auditor checks. Messages from other models are labelled with their names. The user can give you a profile with a name and instructions; follow it.';
