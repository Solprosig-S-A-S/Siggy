import {captureAccountGuard} from "../lib/accountStorage";
import {getSupabaseClient} from "../lib/supabase";
export const lineKey=(technical:boolean)=>technical?"TECNICA_HIGIENE":"LUDICA_VIVENCIAL";
export async function pilotData<T>(name:string,args:Record<string,unknown>):Promise<T>{
 const client=getSupabaseClient(),check=captureAccountGuard();
 if(!client)throw Error("Conecta SIGGY para consultar la base compartida.");
 const {data,error}=await client.rpc(name,args);
 check();
 if(error||data==null)throw Error(error?.code==="P0001"?error.message:"No se confirmó la operación. Actualiza e inténtalo de nuevo.");
 return data as T;
}
export const problem=(error:unknown)=>error instanceof Error?error.message:"Revisa la conexión.";
