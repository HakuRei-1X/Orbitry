// Desktop only. An explicit split shares the assignment, never previous messages or attachments.
export function parallelPlan(b,agents,cwd,limited){
  const keys=['codex','claude'];
  if(!keys.includes(b.target)&&b.target!=='both')return {error:'Choose Codex or Claude.'};
  const assignment=String(b.text||'').trim();
  if(!assignment||b.images?.length)return {error:'Use a text assignment to split work.'};
  if(keys.some(k=>agents[k].chatOnly||agents[k].permission==='full'||agents[k].computerUse))
    return {error:'Parallel work needs both agents in normal project mode. Draft kept.'};
  if(cwd(agents.codex)!==cwd(agents.claude))return {error:'Select the same project for Codex and Claude first.'};
  const unavailable=keys.find(k=>limited(agents[k])||agents[k].paused||agents[k].queue||agents[k].stopping);
  if(unavailable)return {error:agents[unavailable].name+' is unavailable. Draft kept.'};
  const running=keys.filter(k=>agents[k].proc);
  if(running.length===2)return {error:'Both agents are already working.'};
  if(!running.length)return {targets:keys};
  const lead=running[0],other=keys.find(k=>k!==lead);
  if(agents[lead].kind!=='chat'||agents[lead].lastJob?.source!=='desktop'||agents[lead].lastJob?.paired)
    return {error:'This turn cannot be split. Draft kept.'};
  return {targets:[other],lead};
}
