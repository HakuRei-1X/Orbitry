// Answers that outlive the page. When the page reloads, the model keeps working and the new page picks its answer up where it was.
// open(id,res): a stand-in for res that the endpoint writes to. attach(id,res): send everything so far, then the rest.
// The work ends when the user stops it, or when no page has come back for it within `grace`.
import {Writable} from 'node:stream';
const ID=/^[a-z0-9-]{4,60}$/i,MOST=40e6;
export function createJobs({grace=120000,keep=600000}={}){
  const all=new Map();
  class Reply extends Writable{
    constructor(j){super();this.j=j;this.headersSent=false}
    writeHead(code,headers={}){if(this.headersSent)return this;this.headersSent=true;this.statusCode=code;this.j.head=[code,headers];for(const c of this.j.pages)c.writeHead(code,headers);return this}
    setHeader(){}
    _write(chunk,enc,done){
      const j=this.j;if(!this.headersSent)this.writeHead(200);
      if((j.size+=chunk.length)<=MOST)j.parts.push(chunk);
      for(const c of j.pages)c.write(chunk);done();
    }
    _final(done){if(!this.headersSent)this.writeHead(200);finish(this.j);done()}
    _destroy(e,done){finish(this.j,true);done()} // A broken answer breaks off for the page too.
  }
  function finish(j,cut){
    if(j.done)return;j.done=true;clearTimeout(j.timer);
    for(const c of j.pages)cut?c.destroy():c.end();j.pages.clear();
    if(cut)all.delete(j.id);else setTimeout(()=>all.delete(j.id),keep).unref();
  }
  function join(j,res){
    if(j.head)res.writeHead(...j.head);for(const c of j.parts)res.write(c);
    if(j.done)return res.end();
    clearTimeout(j.timer);j.pages.add(res);
    res.once('close',()=>{j.pages.delete(res);if(!j.done&&!j.pages.size)j.timer=setTimeout(()=>j.reply.destroy(),grace)});
  }
  return {
    open(id,res){if(!ID.test(String(id))||all.has(id))return res;const j={id,parts:[],pages:new Set(),size:0,head:null,done:false};j.reply=new Reply(j);j.reply.on('error',()=>{});all.set(id,j);join(j,res);return j.reply},
    attach(id,res){const j=all.get(String(id));if(!j||j.size>MOST)return false;join(j,res);return true},
    stop(id){all.get(String(id))?.reply.destroy()},
    busy:()=>[...all.values()].some(j=>!j.done)
  };
}
