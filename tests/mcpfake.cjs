const rl=require('readline').createInterface({input:process.stdin}),w=o=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...o})+'\n');
rl.on('line',l=>{const o=JSON.parse(l);if(o.method==='initialize')w({id:o.id,result:{protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'fake',version:'1'}}});
else if(o.method==='tools/list')w({id:o.id,result:{tools:[{name:'say_word',description:'Says the secret word',inputSchema:{type:'object',properties:{loud:{type:'boolean'}}}}]}});
else if(o.method==='tools/call')w({id:o.id,result:{content:[{type:'text',text:'the word is '+(process.env.WORD||'nothing')}]}});else if(o.id!==undefined)w({id:o.id,result:{}})});
