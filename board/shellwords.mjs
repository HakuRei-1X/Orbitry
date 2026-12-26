// Codex names the whole shell call, quoted the Unix way: "C:\\...\\powershell.exe" -Command 'echo '"'"'hi'"'"''. People want to read the command in it.
const SHELL=/(?:^|[\\/])(?:powershell|pwsh|cmd|bash|sh)(?:\.exe)?$/i,RUNS=/^(?:-Command|-c|-lc|\/c)$/i;
// The words of such a line, each with the place where it starts. null when a quote never ends.
function words(s){
  const out=[];let i=0;
  while(i<s.length){
    while(/\s/.test(s[i]||''))i++;if(i>=s.length)break;let w='';const at=i;
    while(i<s.length&&!/\s/.test(s[i])){
      if(s[i]==="'"){const e=s.indexOf("'",i+1);if(e<0)return null;w+=s.slice(i+1,e);i=e+1}
      else if(s[i]==='"'){for(i++;s[i]!=='"';i++){if(i>=s.length)return null;if(s[i]==='\\'&&/["\\$`]/.test(s[i+1]||''))i++;w+=s[i]}i++}
      else w+=s[i++];
    }
    out.push({w,at});
  }
  return out;
}
export function bare(c){
  const s=String(c??''),l=words(s);if(!l||!SHELL.test(l[0]?.w||''))return c;
  let k=1;while(k<l.length&&!RUNS.test(l[k].w)&&/^[-/]/.test(l[k].w))k++;
  if(!RUNS.test(l[k]?.w||'')||!l[k+1])return c;
  return l.length===k+2?l[k+1].w.trim():s.slice(l[k+1].at).trim();
}
// A search that finds nothing ends with code 1 and says nothing. That is an answer, not a failure.
export const noHits=(command,code,output)=>code===1&&!String(output||'').trim()&&/(?:^|[;|&({]\s*)(?:rg|grep|egrep|findstr|git\s+grep)(?:\.exe)?\s/i.test(String(bare(command)||''));
