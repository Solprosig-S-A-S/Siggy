import {captureAccountGuard} from "../lib/accountStorage";

// Use a stable order ending in the unique key. Never publish half a collection.
export async function readPages<T>(query:()=>{range:(from:number,to:number)=>PromiseLike<{data:T[]|null;error:unknown}>}){
 const guard=captureAccountGuard();
 const rows:T[]=[];
 for(;;){
   const {data,error}=await query().range(rows.length,rows.length+249);
   guard();
   if(error||!data)return {data:null,error:error||new Error("No se recibió la página completa.")};
   rows.push(...data);
   if(data.length<250)return {data:rows,error:null};
 }
}
