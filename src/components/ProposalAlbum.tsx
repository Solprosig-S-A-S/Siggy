import React, {useEffect,useState} from "react";
import type { DocumentImage } from "../types/proposal";
import { captureAccountGuard } from "../lib/accountStorage";
import { readLocalRecord,writeLocalRecordIfRevision } from "../services/localPersistence";
import { prepareDocumentImage } from "../services/documentImageService";

type Album={revision:number;photos:DocumentImage[]};
const key="proposal-photo-album";
type Props={disabled:boolean;catalog?:string[];insert:(photo:DocumentImage)=>void;download:(url:string,name:string)=>void};

export function ProposalAlbum({disabled,catalog,insert,download}:Props){
  const [album,setAlbum]=useState<Album>();
  const [search,setSearch]=useState("");
  const [message,report]=useState("");
  const [busy,wait]=useState(false);
  useEffect(()=>{
    let live=true;
    const guard=captureAccountGuard();
    readLocalRecord<Album>(key).then(value=>{
      guard();
      if(live)setAlbum(value??{revision:0,photos:[]});
    }).catch(()=>{if(live)report("No se pudo leer el álbum de este perfil.");});
    return ()=>{live=false;};
  },[]);
  async function save(change:()=>Promise<DocumentImage[]>){
    if(!album||busy||disabled)return;
    wait(true);report("");
    const guard=captureAccountGuard();
    try{
      const photos=await change();
      guard();
      const next={revision:album.revision+1,photos};
      await writeLocalRecordIfRevision(key,next,album.revision);
      guard();setAlbum(next);setSearch("");report("Álbum actualizado en este navegador.");
    }catch(e){report(e instanceof Error?e.message:"No se pudo guardar la foto.");}
    finally{wait(false);}
  }
  const matches=album?.photos.filter(p=>p.name.toLowerCase().includes(search.trim().toLowerCase()))??[];
  return <section className="ps-album">
    <strong>Mis fotos</strong>
    <small>Solo para tu perfil en este navegador. Añade fotos autorizadas. Al insertarlas, se incluirán en la propuesta.</small>
    <label>Guardar fotos en el álbum<input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={disabled||busy||!album}
      onChange={e=>{
        const files=Array.from(e.currentTarget.files??[]);
        e.currentTarget.value="";
        if(files.length&&album)void save(async()=>{
          const photos=album.photos.slice();
          for(const file of files){
            const photo=await prepareDocumentImage(file);
            if(!photos.some(p=>p.src===photo.src))photos.unshift(photo);
          }
          return photos;
        });
      }}/></label>
    {!!album?.photos.length&&<input type="search" aria-label="Buscar en mis fotos" placeholder="Buscar por nombre" value={search} onChange={e=>setSearch(e.target.value)}/>}
    <div className="ps-album-grid">
      {matches.map(photo=><article key={photo.id}>
        <img src={photo.src} loading="lazy" alt={photo.name}/>
        <small>{photo.name}</small>
        <button type="button" disabled={disabled||busy} onClick={()=>insert({...photo,id:crypto.randomUUID()})}>Insertar</button>
        <button type="button" disabled={disabled||busy} onClick={()=>{
          if(album&&confirm("¿Quitar esta foto del álbum? Las copias insertadas se conservan."))
            void save(async()=>album.photos.filter(p=>p.id!==photo.id));
        }}>Quitar del álbum</button>
      </article>)}
    </div>
    {!!catalog?.length&&<details><summary>Fotos de la experiencia · {catalog.length}</summary>
      {catalog.map((url,i)=><button key={i} type="button" disabled={disabled||busy} onClick={()=>download(url,"Foto del catálogo "+(i+1))}>Insertar foto {i+1}</button>)}
    </details>}
    <small role="status">{busy?"Preparando fotos…":message}</small>
  </section>;
}
