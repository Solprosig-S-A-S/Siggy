import {createClient} from "@supabase/supabase-js";
import {getRuntimeConfig, getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";
import type {AuthenticatedIdentity} from "./authService";

export interface ProfileFields {
  displayName:string;
  portrait:string;
  birthday:string;
  phone:string;
  city:string;
  address:string;
  position:string;
  specialty:string;
  about:string;
  emergencyName:string;
  emergencyPhone:string;
}
export interface ProfileSnapshot {
  version:unknown[];
  linked:boolean;
  fields:ProfileFields;
}

export const passwordComposition = (value:string) => /[a-z]/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value);

export async function profileRequest(id:string, change?:ProfileSnapshot):Promise<ProfileSnapshot>{
  const guard=captureAccountGuard();
  const client=getSupabaseClient();
  if(!client)throw new Error("No hay conexión con el servidor.");
  const {data,error}=await client.rpc("my_account_profile",{
    p_account:id,p_changes:change?.fields??null,p_version:change?.version??null,
  });
  guard();
  if(error?.code==="40001")throw new Error("Tu perfil cambió en otra sesión. Copia tus cambios y vuelve a cargar los datos antes de guardar.");
  if(error?.code==="P0001")throw new Error(error.message);
  if(error||!data?.fields)throw new Error("No se pudo confirmar la operación. Comprueba la conexión y vuelve a intentarlo.");
  return data;
}

export async function readPortrait(file:File) {
  if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>8*1024*1024)
    throw new Error("Elige una foto JPG, PNG o WebP de hasta 8 MB.");
  const picture=await createImageBitmap(file).catch(()=>null);
  if(!picture)throw new Error("No se pudo leer la foto.");
  try{
    const side=Math.min(picture.width,picture.height);
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=Math.min(240,side);
    const ctx=canvas.getContext("2d");
    if(!ctx||!side)throw new Error("No se pudo preparar la foto.");
    ctx.fillStyle="#fff";
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(picture,(picture.width-side)/2,(picture.height-side)/2,side,side,0,0,canvas.width,canvas.height);
    return canvas.toDataURL("image/jpeg",0.84);
  } finally {picture.close();}
}

export async function updateAccess(identity:AuthenticatedIdentity,current:string,change:{password:string}|{email:string}) {
  const guard=captureAccountGuard();
  const client=getSupabaseClient();
  if(!client)throw new Error("Sin conexión. Intenta de nuevo.");
  const {supabaseUrl,supabaseAnonKey}=getRuntimeConfig();
  // Keep password verification out of the working session and browser storage.
  const check=createClient(supabaseUrl,supabaseAnonKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:"siggy-recheck-"+crypto.randomUUID()}});
  try{
    const verified=await check.auth.signInWithPassword({email:identity.email,password:current});
    guard();
    if(verified.error?.status===429)throw new Error("Espera unos minutos antes de intentar de nuevo.");
    if(verified.error||verified.data.user?.id!==identity.id)throw new Error("No se pudo verificar la contraseña actual.");
    const {data}=await client.auth.getUser();
    guard();
    if(data.user?.id!==identity.id || data.user.email!==identity.email)throw new Error("Cambió tu sesión. Vuelve a abrir Mi cuenta.");
    const result=await client.auth.updateUser(
      "email" in change?change:{...change,current_password:current},
      "email" in change?{emailRedirectTo:location.origin+"/"}:undefined,
    );
    guard();
    if(result.error){
      if(result.error.status===429)throw new Error("Espera unos minutos antes de volver a solicitar el cambio.");
      if(result.error.code==="weak_password")throw new Error("Elige una contraseña más segura que cumpla todos los requisitos.");
      if(result.error.code==="same_password")throw new Error("Elige una contraseña diferente de la actual.");
      throw new Error("email" in change?"No se pudo iniciar el cambio. Revisa el correo y vuelve a intentarlo.":"No se pudo cambiar la contraseña. Vuelve a iniciar sesión e inténtalo de nuevo.");
    }
    return result.data.user;
  } finally {
    await check.auth.signOut({scope:"local"}).catch(()=>undefined);
  }
}
