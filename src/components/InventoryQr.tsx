import React,{useRef,useState} from "react";
import {QRCodeCanvas} from "qrcode.react";
import {captureAccountGuard} from "../lib/accountStorage";

const validCode = (code:string) => code.length<=256 && !!code.trim() && !/[\x00-\x1f\x7f]/.test(code);
export function findInventoryCode<T>(rows:T[],code:string,keys:(row:T)=>Array<string|null|undefined>){
  if(!validCode(code))return;
  const target=code.trim().toUpperCase();
  const matches=rows.filter(row=>keys(row).some(key=>key?.trim().toUpperCase()===target));
  return matches.length===1?matches[0]:undefined;
}

export function InventoryLabel({value}:{value?:string}){
  const ref=useRef<HTMLCanvasElement>(null);
  const [show,toggle]=useState(false);
  if(!value || !validCode(value))return null;
  return <details onToggle={e=>toggle(e.currentTarget.open)}>
    <summary>Etiqueta QR</summary>
    {show&&<div style={{display:"grid",justifyItems:"start",gap:6}}>
      <QRCodeCanvas ref={ref} value={value} size={384} level="M" marginSize={4}
        title={"Código "+value} style={{width:132,height:132}}/>
      <button type="button" className="action-btn-outline" onClick={()=>{
        if(!ref.current)return;
        const link=document.createElement("a");
        link.download=value.replace(/[^a-z0-9_-]/ig,"_").slice(0,80)+".png";
        link.href=ref.current.toDataURL("image/png");link.click();
      }}>Descargar QR</button>
    </div>}
  </details>;
}

export function InventoryReader({find}:{find:(value:string)=>boolean}){
  const [status,report]=useState("");
  const [busy,wait]=useState(false);
  const file=useRef<HTMLInputElement>(null);
  async function read(photo:File){
    const guard=captureAccountGuard();
    wait(true);report("");
    let bitmap:ImageBitmap|undefined;
    try{
      if(photo.size>12*1024*1024||!/^image\/(jpeg|png|webp)$/.test(photo.type))throw new Error();
      const {default:scan}=await import("jsqr");
      bitmap=await createImageBitmap(photo);
      const factor=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement("canvas");
      canvas.width=Math.round(bitmap.width*factor);canvas.height=Math.round(bitmap.height*factor);
      const ctx=canvas.getContext("2d")!;
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const result=scan(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
      guard();
      if(!result?.data)throw new Error();
      report(find(result.data)?"Se filtró el catálogo por el código leído.":"El código no coincide con una única referencia del catálogo.");
    }catch{report("No se pudo leer el QR. Usa una foto nítida JPG, PNG o WebP de hasta 12 MB.");}
    finally{bitmap?.close();wait(false);}
  }
  return <div>
    <button type="button" className="action-btn-outline" disabled={busy} onClick={()=>file.current?.click()}>{busy?"Leyendo…":"Leer foto de QR"}</button>
    <input hidden ref={file} aria-label="Foto del código QR" type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>{
      const input=event.currentTarget,photo=input.files?.[0];input.value="";if(photo)void read(photo);
    }}/>
    {status&&<small role="status" style={{display:"block"}}>{status}</small>}
  </div>;
}
