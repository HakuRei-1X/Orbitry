// The Windows program and its server must use the same names, or the app cannot start. The other tests start the server without the program.
import fs from 'node:fs';import path from 'node:path';const R=path.dirname(import.meta.dirname),read=f=>fs.readFileSync(path.join(R,f),'utf8');let n=0,bad=0;const ok=(v,l,x='')=>{v?n++:bad++;console.log((v?'PASS ':'FAIL ')+l+(v?'':' '+x))};
const cs=fs.readdirSync(R).filter(f=>f.endsWith('.cs')).map(read).join('\n'),server=read('board/server.mjs');
const heads=[...new Set([...cs.matchAll(/"(X-[\w-]+)"/gi)].map(m=>m[1].toLowerCase()))];ok(heads.some(h=>/session/.test(h)),'the program sends its session');for(const h of heads)ok(server.includes("'"+h+"'"),'the server knows '+h);
for(const v of new Set([...cs.matchAll(/EnvironmentVariables\["(ORBITRY_\w+)"\]=Api/g)].map(m=>m[1])))ok(server.includes('process.env.'+v),'the server reads '+v);
const port=/127\.0\.0\.1:(\d+)/.exec(cs)[1];ok(server.includes(port),'both use port '+port);ok(/\/out:[^\n]*\\Orbitry\.exe/.test(read('MakePrivate.ps1'))&&/"Orbitry\.exe"/.test(read('OrbitrySetup.cs')),'setup opens the program that is built');
const w=read('SceneWindow.cs'),pre=/StartsWith\("(\w+-)"/.exec(w)?.[1]||'';ok(pre.length&&w.includes('expected.Length!='+(pre.length+32))&&w.includes('expected.Substring('+pre.length+')')&&read('Wallpaper.cs').includes('title="'+pre+'"'),'wallpaper windows are recognised by their name',pre);
console.log(n+' passed, '+bad+' failed');
