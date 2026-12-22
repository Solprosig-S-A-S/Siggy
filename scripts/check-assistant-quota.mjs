import assert from "node:assert/strict";
import {build} from "esbuild";

const bundle=await build({entryPoints:["supabase/functions/_shared/assistantQuota.ts"],bundle:true,format:"esm",write:false});
const {assistantQuota}=await import("data:text/javascript;base64,"+Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const rows=new Map();
const admin={from(name){
  assert.equal(name,"security_request_limits");
  const filters={};
  let update;
  return {
    select(){return this;},eq(key,value){filters[key]=value;return this;},
    update(next){update=next;return this;},
    async insert(row){
      if(rows.has(row.user_id))return {error:{code:"23505"}};
      rows.set(row.user_id,row);
      return {};
    },
    async maybeSingle(){
      const row=rows.get(filters.user_id);
      if(!row || Object.keys(filters).some(k=>row[k]!==filters[k]))return {data:null};
      if(update)Object.assign(row,update);
      return {data:{...row}};
    }
  };
}};
const day=new Date("2026-12-23T04:59:59Z");
const claim=async(user="one")=>assistantQuota(admin,user,true,day);
assert.equal((await assistantQuota(admin,"one",false,day)).remaining,5);
assert.equal(rows.size,0);
const attempts=await Promise.all(Array.from({length:12},()=>claim()));
assert.equal(attempts.filter(x=>x.granted).length,5);
assert.equal((await claim()).granted,false);
assert.equal((await claim("two")).remaining,4);
assert.equal((await assistantQuota(admin,"one",true,new Date("2026-12-23T05:00:00Z"))).remaining,4);
assert.equal(rows.size,2);
await assert.rejects(claim());
console.log("OK: cinco consultas concurrentes, aislamiento de cuenta y reinicio en Cartagena.");
