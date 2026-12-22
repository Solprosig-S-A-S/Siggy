import {prepareDocumentImage} from "./documentImageService";
import type {DocumentImage} from "../types/proposal";

export type OfficePart={title:string;text:string;selected:boolean;table?:boolean;image?:DocumentImage};
const slidePath=/^ppt\/slides\/slide\d+\.xml$/;
const mediaPath=/^(word|ppt)\/media\/[^/]+\.(png|jpe?g|webp)$/i;
const nodes=(root:Document|Element,name:string)=>Array.from(root.getElementsByTagNameNS("*",name));
const textOf=(root:Element)=>nodes(root,"t").map(t=>t.textContent??"").join("").trim();
const attr=(node:Element,name:string)=>Array.from(node.attributes).find(a=>a.localName===name&&a.prefix)?.value;

async function readEntries(file:File,word:boolean){
  const {Unzip,UnzipInflate}=await import("fflate");
  const files=new Map<string,Uint8Array>();
  let xmlBytes=0,imageBytes=0,count=0;
  const zip=new Unzip(entry=>{
    if(++count>3000)throw Error("El documento contiene demasiadas entradas.");
    const path=entry.name;
    if(!path.startsWith(word?"word/":"ppt/"))return;
    const image=mediaPath.test(path);
    if(!image&&!slidePath.test(path)&&!/^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/.test(path)
      &&!["word/document.xml","word/_rels/document.xml.rels","ppt/presentation.xml","ppt/_rels/presentation.xml.rels"].includes(path))return;
    const chunks:Uint8Array[]=[];
    let length=0;
    entry.ondata=(err,chunk,final)=>{
      if(err)throw err;
      length+=chunk.length;
      if(image)imageBytes+=chunk.length;else xmlBytes+=chunk.length;
      if(xmlBytes>6*1024*1024||imageBytes>24*1024*1024||files.size>=500)throw Error("Divide el documento antes de importar su contenido.");
      chunks.push(chunk);
      if(final){
        if(files.has(path))throw Error("El archivo contiene entradas duplicadas.");
        const data=new Uint8Array(length);
        let at=0;
        for(const part of chunks){data.set(part,at);at+=part.length;}
        files.set(path,data);
      }
    };
    entry.start();
  });
  zip.register(UnzipInflate);
  const data=new Uint8Array(await file.arrayBuffer());
  for(let offset=0;offset<data.length;offset+=4096)zip.push(data.subarray(offset,offset+4096),offset+4096>=data.length);
  return files;
}

export async function readOffice(file:File){
  if(!/\.(docx|pptx)$/i.test(file.name)||file.size>20*1024*1024)throw Error("Elige un DOCX o PPTX de hasta 20 MB.");
  const word=/\.docx$/i.test(file.name);
  const files=await readEntries(file,word);
  const parse=(key:string)=>{
    const xml=new TextDecoder().decode(files.get(key));
    if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error("El XML contiene declaraciones no admitidas.");
    const doc=new DOMParser().parseFromString(xml,"application/xml");
    if(doc.querySelector("parsererror"))throw Error("No se pudo leer el documento.");
    return doc;
  };
  function links(path:string){
    const key=path.replace(/([^/]+)$/,"_rels/$1.rels");
    const refs=new Map<string,string>();
    if(!files.has(key))return refs;
    for(const rel of nodes(parse(key),"Relationship")){
      const id=rel.getAttribute("Id"),target=rel.getAttribute("Target");
      if(!id||!target||rel.getAttribute("TargetMode")==="External"||/[:\\?#]|^\/\//.test(target))continue;
      const local=new URL(target,"https://office.invalid/"+path).pathname.slice(1);
      if(files.has(local))refs.set(id,local);
    }
    return refs;
  }
  let pages=word?["word/document.xml"]:[...files.keys()].filter(k=>slidePath.test(k)).sort((a,b)=>a.localeCompare(b,"en",{numeric:true}));
  if(!word&&files.has("ppt/presentation.xml")){
    const rel=links("ppt/presentation.xml");
    const ordered=nodes(parse("ppt/presentation.xml"),"sldId").map(n=>rel.get(attr(n,"id")??"")??"");
    if(ordered.length){
      if(ordered.some(k=>!slidePath.test(k)))throw Error("No se pudo reconstruir el orden de las diapositivas.");
      pages=ordered;
    }
  }
  if(pages.length>150)throw Error("Divide la presentación antes de importarla.");
  const parts:OfficePart[]=[],seen=new Set<string>();
  const warnings=new Set<string>();
  let imageSize=0;
  function part(item:OfficePart){
    if(parts.length>=150)throw Error("Divide el documento antes de importarlo.");
    parts.push(item);
  }
  for(const [index,path] of pages.entries()){
    const doc=parse(path),refs=links(path);
    if(!word&&doc.documentElement.getAttribute("show")==="0"){warnings.add("Se omitieron diapositivas ocultas.");continue;}
    const title=word?"Documento":"Diapositiva "+(index+1);
    let buffer="";
    function flush(){
      while(buffer){
        let n=Math.min(9000,buffer.length);
        if(n<buffer.length&&buffer.lastIndexOf("\n",n)>0)n=buffer.lastIndexOf("\n",n);
        part({title:title+" · texto "+(parts.length+1),text:buffer.slice(0,n),selected:true});
        buffer=buffer.slice(n).trimStart();
      }
    }
    for(const element of Array.from(doc.getElementsByTagName("*"))){
      if(element.localName==="tbl"){
        flush();
        const rows=nodes(element,"tr").map(row=>nodes(row,"tc").map(cell=>nodes(cell,"p").map(textOf).join(" ").replace(/\s+/g," ").trim()));
        const cols=Math.max(0,...rows.map(row=>row.length));
        if(!cols)continue;
        if(cols>6||rows.some(row=>row.length!==cols||row.some(t=>t.length>180))){
          warnings.add("Las tablas extensas o irregulares se convirtieron en texto.");
          buffer=rows.map(row=>row.join(" | ")).join("\n");flush();continue;
        }
        let group:string[][]=[],height=0;
        const emit=()=>{
          if(group.length)part({title:title+" · tabla "+(parts.length+1),text:group.map(row=>row.join("\t")).join("\n"),selected:true,table:true});
          group=[];height=0;
        };
        for(const row of rows){
          const h=16+15*Math.ceil(Math.max(1,...row.map(cell=>cell.length))/Math.max(5,Math.floor(76/cols)-3));
          if(height+h>400||group.length>=16)emit();
          if(h>400){
            warnings.add("Las filas que no caben en la hoja se convirtieron en texto.");
            buffer=row.join(" | ");flush();
          }else{group.push(row);height+=h;}
        }
        emit();
      }
      if(element.localName==="p"){
        let parent=element.parentElement;
        while(parent&&parent.localName!=="tbl"&&parent.localName!=="del")parent=parent.parentElement;
        const text=parent?"":textOf(element);
        if(text)buffer+=(buffer?"\n":"")+text;
      }
    }
    flush();
    for(const blip of nodes(doc,"blip")){
      const key=refs.get(attr(blip,"embed")??"");
      if(!key||!mediaPath.test(key)){warnings.add("Se omitieron referencias externas o imágenes incompatibles.");continue;}
      if(seen.has(key))continue;
      seen.add(key);
      if(seen.size>40||imageSize>8000000){warnings.add("Se alcanzó el límite de imágenes.");break;}
      const bytes=files.get(key)!;
      const type=/png$/i.test(key)?"image/png":/webp$/i.test(key)?"image/webp":"image/jpeg";
      const name=title+" · imagen "+seen.size;
      try{
        const image=await prepareDocumentImage(new File([new Uint8Array(bytes)],name,{type}));
        imageSize+=image.src.length;
        part({title:name,image,text:name,selected:false});
      }catch{warnings.add("Una imagen no pudo leerse o excede el límite.");}
    }
  }
  if(!parts.length)throw Error("No se encontraron textos, tablas o imágenes compatibles.");
  return {parts,notice:[...warnings].join(" ")};
}
