import os from 'node:os';
import {pathToFileURL} from 'node:url';
const units=[{mm:.001,cm:.01,m:1,km:1000,in:.0254,ft:.3048,mi:1609.344},{g:1,kg:1000,lb:453.59237},{B:1,KB:1000,MB:1e6,GB:1e9,KiB:1024,MiB:1048576,GiB:1073741824},{s:1,min:60,h:3600,day:86400}];
const spec={
 calculate:['Arithmetic on two numbers',{op:['add','subtract','multiply','divide','power','percent_of'],a:'number',b:'number'}],
 convert_units:['Convert within a group: '+units.map(g=>Object.keys(g).join(' ')).join(' / '),{value:'number',from:'string',to:'string'}],
 current_time:['Current date and time in an IANA time zone like Asia/Manila',{zone:'string'}],
 text_stats:['Count words, Unicode characters, lines and UTF-8 bytes',{text:'string'}],
 system_status:['Read this PC’s operating system, CPU model, logical core count, uptime and available RAM',{}],
 memory_status:['Host system RAM in MiB, excludes GPU memory',{}]
};
export const tools=Object.entries(spec).map(([name,[description,args]])=>({type:'function',function:{name,description,parameters:{type:'object',properties:Object.fromEntries(Object.entries(args).map(([k,v])=>[k,Array.isArray(v)?{type:'string',enum:v}:{type:v}])),required:Object.keys(args),additionalProperties:false}}}));
export function run(name,args){
 if(!Object.hasOwn(spec,name)||!args||typeof args!=='object'||Array.isArray(args)||JSON.stringify(args).length>16384)throw Error('Invalid tool or arguments');
 const fields=spec[name][1];
 if(Object.keys(args).length!==Object.keys(fields).length)throw Error('Unexpected arguments');
 for(const [k,type] of Object.entries(fields))if(Array.isArray(type)?!type.includes(args[k]):typeof args[k]!==type)throw Error('Invalid '+k);
 const {op,a,b,value,from,to,zone,text}=args;
 let result;
 switch(name){
 case 'calculate':result={add:a+b,subtract:a-b,multiply:a*b,divide:a/b,power:a**b,percent_of:a*b/100}[op];break;
 case 'convert_units':{
 const g=units.find(u=>Object.hasOwn(u,from)&&Object.hasOwn(u,to));
 if(!g)throw Error('Incompatible units');
 result=value*g[from]/g[to];break;
 }
 case 'current_time':return {zone,time:new Intl.DateTimeFormat('en-GB',{timeZone:zone,dateStyle:'full',timeStyle:'long'}).format(new Date())};
 case 'text_stats':return {words:(text.match(/\S+/gu)||[]).length,characters:[...text].length,lines:text?text.split(/\r\n?|\n/).length:0,bytes:Buffer.byteLength(text)};
 case 'system_status':return {platform:os.platform(),cpu:os.cpus()[0]?.model,cores:os.cpus().length,uptimeMinutes:Math.floor(os.uptime()/60),...run('memory_status',{})};
 case 'memory_status':return {totalMiB:Math.round(os.totalmem()/1048576),freeMiB:Math.round(os.freemem()/1048576)};
 }
 if(!Number.isFinite(result))throw Error('No finite result');
 return {result};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
 const [name,...values]=process.argv.slice(2);
 if(!name||name==='help')console.log(Object.entries(spec).map(([k,[d,a]])=>k+' '+Object.keys(a).join(' ')+' - '+d+(a.op?' '+a.op.join('|'):'')).join('\n'));
 else{
 if(!Object.hasOwn(spec,name)||values.length!==Object.keys(spec[name][1]).length)throw Error('Run help for syntax');
 console.log(JSON.stringify(run(name,Object.fromEntries(Object.entries(spec[name][1]).map(([k,t],i)=>[k,t==='number'?Number(values[i]):values[i]])))));
 }
 }catch(e){console.error(e.message);process.exitCode=1}
}
