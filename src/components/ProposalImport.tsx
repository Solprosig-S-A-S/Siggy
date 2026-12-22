import React,{useRef,useState} from "react";
import {normalizeDocumentLayout} from "../../supabase/functions/_shared/documentLayout";
import {captureAccountGuard} from "../lib/accountStorage";
import {applySuggestion,targets,type Draft,type Target} from "../services/proposalStudio";
import {scanPayloadForMonetaryLeakage} from "../../supabase/functions/_shared/proposalGuard";
import {readOffice,type OfficePart} from "../services/proposalOfficeImport";
import {GraphicCells} from "./ProposalDesign";

export function ProposalImport({draft,apply}:{draft:Draft;apply:(p:Partial<Draft>)=>void}){
  const [parts,set]=useState<OfficePart[]>([]),[message,warn]=useState(""),[field,target]=useState<"append"|Exclude<Target,"phase">>("append");
  const seq=useRef(0);
  const selected=parts.filter(p=>!p.image&&p.selected&&p.text.trim());
  const chosenImages=parts.filter(p=>p.image&&p.selected);
  const blocks=parts.filter(p=>!p.image);
  const edits=(i:number,text:string)=>set(parts.map((v,j)=>i===j?{...v,text}:v));
  return <><h3>Importar documento o presentación</h3>
    <p>Elige un archivo DOCX o PPTX de hasta 20 MB para importar textos, tablas e imágenes. Las fotos se eligen una a una. Revisa sus créditos y permisos. Se omiten notas, macros y estilos originales.</p>
    <input type="file" aria-label="Archivo DOCX o PPTX" accept=".docx,.pptx" onChange={async e=>{
      const file=e.target.files?.[0];if(!file)return;e.target.value="";
      const guard=captureAccountGuard(),id=++seq.current;set([]);warn("Leyendo…");
      try{const result=await readOffice(file);guard();if(seq.current===id){set(result.parts);warn(result.notice);}}
      catch(err){if(seq.current===id)warn((err as Error).message);}
    }}/>
    {message&&<p role="status">{message}</p>}
    {parts.length>0&&<>
      <small>{selected.length} bloques y {chosenImages.length} imágenes seleccionados</small>
      <label>Destino<select aria-label="Destino de importación" value={field} onChange={e=>target(e.target.value as typeof field)}>
        <option value="append">Añadir como cuadros de texto</option>
        {Object.entries(targets).filter(([key])=>key!=="phase").map(([key,label])=><option key={key} value={key}>Reemplazar · {label}</option>)}
      </select></label>
      <button type="button" onClick={()=>set(parts.map(p=>p.image?p:{...p,selected:selected.length!==blocks.length}))}>{selected.length===blocks.length?"Desmarcar textos y tablas":"Seleccionar textos y tablas"}</button>
      {parts.map((part,i)=><div key={i}>
        <label><input type="checkbox" checked={part.selected} onChange={()=>set(parts.map((v,j)=>i===j?{...v,selected:!v.selected}:v))}/>{part.title}</label>
        {part.image?<><img src={part.image.src} alt={part.title}/>
          <label>Crédito o procedencia<input value={part.text} maxLength={450} onChange={e=>edits(i,e.target.value)}/></label></>:
          part.table&&field==="append"?<GraphicCells kind="table" text={part.text} update={t=>edits(i,t)}/>:
          <textarea aria-label={part.title} rows={6} maxLength={10000} value={part.text} onChange={e=>edits(i,e.target.value)}/>}
        {part.table&&<button type="button" onClick={()=>set(parts.map((p,j)=>i===j?{...p,table:false,text:p.text.replace(/\t/g," | ")}:p))}>Convertir tabla en texto</button>}
      </div>)}
      <button type="button" disabled={!selected.length&&!chosenImages.length} onClick={()=>{
        try{
          const text=selected.map(p=>p.text).join("\n\n");
          if(!scanPayloadForMonetaryLeakage({text}).passed)throw Error("Retira datos económicos antes de importar.");
          if(selected.some(p=>p.text.length>10000))throw Error("Reduce los bloques de más de 10.000 caracteres.");
          const patch:Partial<Draft>={};
          if(chosenImages.length){
            const images=[...draft.images??[]];
            for(const part of chosenImages){
              if(images.some(img=>img.src===part.image!.src))throw Error("Ya existe una imagen seleccionada. Desmárcala para continuar.");
              if(!part.text.trim()||!scanPayloadForMonetaryLeakage({credito:part.text}).passed)throw Error("Revisa los créditos de las imágenes seleccionadas.");
              images.push({...part.image!,name:"Referencia externa · "+part.text.trim()});
            }
            if(images.length>40||images.reduce((n,img)=>n+img.src.length,0)>8000000)throw Error("Reduce el número de imágenes antes de importar.");
            patch.images=images;
          }
          if(selected.length&&field==="append"){
            const layout=normalizeDocumentLayout(draft.layout);
            if(layout.technical.customTexts.length+selected.length>40)throw Error("Selecciona menos bloques. El máximo son 40 cuadros por documento.");
            layout.technical.customTexts.push(...selected.map(p=>({id:crypto.randomUUID(),style:p.table?{graphic:"table" as const}: {},text:p.text})));
            patch.layout=layout;
          }else if(selected.length&&field!=="append"){
            Object.assign(patch,applySuggestion(draft,{target:field,index:0,text}));
            if(!window.confirm("¿Reemplazar el apartado seleccionado por el texto revisado?"))return;
          }
          apply(patch);
        }catch(err){warn((err as Error).message);}
      }}>Importar selección</button>
    </>}
  </>;
}
