import React,{useRef,useState} from "react";
import type {DocumentGraphic,DocumentLayout} from "../types/documentLayout";
import {normalizeDocumentLayout,pageSequence,type DocumentScene} from "../../supabase/functions/_shared/documentLayout";
import type {Draft} from "../services/proposalStudio";
import {captureAccountGuard} from "../lib/accountStorage";

export function PageStrip({scene,current,disabled,jump,reorder}:{scene:DocumentScene;current:number;disabled:boolean;jump:(page:number)=>void;reorder:(pages:number[])=>void}){
  const list=pageSequence(scene.pageCount,scene.order),active=list.indexOf(current);
  function move(from:number,to:number){
    if(disabled||from===to||from<0||to<0||from>=list.length||to>=list.length)return;
    const pages=list.slice();
    pages.splice(to,0,...pages.splice(from,1));
    reorder(pages);
  }
  return <div className="ps-pages" aria-label="Orden de las páginas del PDF">
    <div><button type="button" disabled={disabled||active<=0} onClick={()=>move(active,active-1)}>← Anterior</button>
      <button type="button" disabled={disabled||active===list.length-1} onClick={()=>move(active,active+1)}>Siguiente →</button>
      <button type="button" disabled={disabled} onClick={()=>reorder([])}>Orden natural</button></div>
    {list.map((page,i)=><button type="button" key={page} aria-label={"Ir a hoja "+(i+1)} aria-pressed={page===current}
      onClick={()=>jump(page)} draggable={!disabled} onDragOver={e=>e.preventDefault()}
      onDragStart={e=>e.dataTransfer.setData("application/x-siggy-sheet",String(i))}
      onDrop={e=>{e.preventDefault();const n=e.dataTransfer.getData("application/x-siggy-sheet");if(/^\d+$/.test(n))move(Number(n),i);}}>
      <svg viewBox={`0 0 ${scene.width} ${scene.height}`} width="56" height="68">
        {scene.blocks.filter(b=>b.page===page).map(b=><rect key={b.id} x={b.x} y={b.y} width={b.width} height={b.height} fill={b.kind==="body"?"#c3d0df":b.color}/>)}
        {scene.images.filter(b=>b.page===page).map(b=><image key={b.id} href={b.image.src} x={b.x} y={b.y} width={b.width} height={b.height}/>)}
      </svg>{i+1}</button>)}
    <small>Arrastra para cambiar el orden del PDF. Revisa las continuaciones de texto.</small>
  </div>;
}

export function GraphicCells({text,update,kind}:{text:string;update:(text:string)=>void;kind?:DocumentGraphic}){
  if(kind!=="table"&&kind!=="flow")return <label>Contenido<textarea rows={4} value={text} onChange={e=>update(e.target.value)} maxLength={400}/></label>;
  const rows=text.split("\n").map(row=>row.split("\t")),cols=rows[0].length;
  const save=(data:string[][])=>update(data.map(row=>row.join("\t")).join("\n"));
  return <div className="ps-cell-editor">
    {rows.map((row,r)=><div className="ps-cell-row" key={r}>{row.map((cell,c)=><input key={c} aria-label={kind==="flow"?"Paso "+(r+1):`Fila ${r+1}, columna ${c+1}`}
      value={cell} maxLength={180} onChange={e=>{rows[r][c]=e.target.value.replace(/\t/g," ");save(rows);}}/>)}
      <button type="button" aria-label={"Eliminar fila "+(r+1)} disabled={rows.length<=1} onClick={()=>save(rows.filter((_,i)=>i!==r))}>×</button></div>)}
    <button type="button" disabled={rows.length>=(kind==="flow"?6:16)} onClick={()=>save([...rows,Array(cols).fill("")])}>{kind==="flow"?"+ Paso":"+ Fila"}</button>
    {kind==="table"&&<><button type="button" disabled={cols>=6} onClick={()=>save(rows.map(row=>[...row,""]))}>+ Columna</button>
      <button type="button" disabled={cols<=1} onClick={()=>save(rows.map(row=>row.slice(0,-1)))}>Quitar última columna</button></>}
  </div>;
}

function contrast(hex:string){
  const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  while(rgb[0]*.213+rgb[1]*.715+rgb[2]*.072>115)rgb.forEach((n,i)=>rgb[i]=Math.floor(n*.9));
  return "#"+rgb.map(n=>n.toString(16).padStart(2,"0")).join("");
}
async function palette(file:File){
  if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>10*1024*1024)throw Error("Selecciona un logotipo PNG, JPG o WebP de hasta 10 MB.");
  const bmp=await createImageBitmap(file,{resizeWidth:64,resizeHeight:64});
  const ctx=document.createElement("canvas").getContext("2d")!;
  ctx.drawImage(bmp,0,0);bmp.close();
  const pixels=ctx.getImageData(0,0,64,64).data;
  const counts=new Map<string,number>();
  for(let i=0;i<pixels.length;i+=4){
    const channels=[pixels[i],pixels[i+1],pixels[i+2]];
    if(pixels[i+3]<150||Math.min(...channels)>215)continue;
    const key="#"+channels.map(x=>(x>>4).toString(16).repeat(2)).join("");
    counts.set(key,(counts.get(key)??0)+1+Math.max(...channels)-Math.min(...channels));
  }
  const match=[...counts].sort((a,b)=>b[1]-a[1])[0];
  if(!match)throw Error("Elige el color manualmente para este logotipo.");
  return contrast(match[0]);
}

export function autoLayout(d:Draft,color:string,reset=false){
  const layout=normalizeDocumentLayout(d.layout),s=layout.technical;
  s.accent=contrast(color);
  if(reset){
    for(const [id,style] of Object.entries(s.blocks))if(!style.locked)s.blocks[id]={hidden:style.hidden,emphasis:style.emphasis,marks:style.marks};
    s.customTexts=s.customTexts.map(t=>t.style.locked?t:{...t,style:{graphic:t.style.graphic,hidden:t.style.hidden,emphasis:t.style.emphasis,marks:t.style.marks}});
    s.images=Object.fromEntries(Object.entries(s.images).filter(([,p])=>p.locked));
    s.pageOrder=[];
  }
  const compact=d.methodology.length>2500||d.phases.length>6;
  for(const id of ["title","objective","methodology","impact",...d.phases.map((_,i)=>"phase-"+i+"-title")]){
    if(s.blocks[id]?.locked)continue;
    const title=id==="title",highlight=title||id.endsWith("-title")||id==="impact";
    s.blocks[id]={...s.blocks[id],fontSize:title?(d.title.length>92?18:23):highlight?11.5:compact?10:11,
      lineHeight:compact?1.29:1.44,...(highlight?{color:s.accent,bold:true}:{})};
  }
  return layout;
}

const tools:Record<DocumentGraphic,string>={table:"Tabla",flow:"Diagrama de pasos",card:"Recuadro",arrow:"Flecha",metric:"Indicador"};
export function ProposalDesign({draft,apply}:{draft:Draft;apply:(layout:DocumentLayout)=>void}){
  const [accent,color]=useState(draft.layout?.technical.accent??"#193d66"),[reset,redistribute]=useState(false);
  const [kind,select]=useState<DocumentGraphic>("table"),[text,update]=useState("\t\n\t");
  const [message,show]=useState("");
  const request=useRef(0);
  return <>
    <h3>Diseño automático</h3>
    <label>Extraer color del logotipo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={async e=>{
      const file=e.target.files?.[0];if(!file)return;
      const seq=++request.current,guard=captureAccountGuard();
      try{const value=await palette(file);guard();if(seq===request.current){color(value);show("Color adaptado para mantener el contraste.");}}
      catch(err){show((err as Error).message);}
    }}/></label>
    <label>Color de marca<input type="color" value={accent} onChange={e=>{request.current++;color(e.target.value);}}/></label>
    <label><input type="checkbox" checked={reset} onChange={e=>redistribute(e.target.checked)}/> Redistribuir los bloques desbloqueados y restaurar el orden natural</label>
    <button type="button" className="ps-main" onClick={()=>apply(autoLayout(draft,accent,reset))}>Aplicar diseño automático</button>
    <h3>Insertar al final del contenido</h3>
    <label>Elemento visual<select aria-label="Elemento visual" value={kind} onChange={e=>{
      const k=e.target.value as DocumentGraphic;select(k);
      update(k==="table"?"\t\n\t":k==="flow"?draft.phases.slice(0,4).map(p=>p.fase.replace(/[\r\n\t]/g," ")).join("\n"):"");
    }}>{Object.entries(tools).map(([id,t])=><option key={id} value={id}>{t}</option>)}</select></label>
    {kind==="table"&&<button type="button" disabled={!draft.phases.length} onClick={()=>update(["Actividad\tMinutos",...draft.phases.slice(0,15).map(p=>p.fase.replace(/[\r\n\t]/g," ")+"\t"+(p.minuto_fin-p.minuto_inicio))].join("\n"))}>Copiar hasta 15 actividades</button>}
    <GraphicCells text={text} update={update} kind={kind}/>
    <button type="button" className="ps-main" disabled={!text.trim()||text.length>10000} onClick={()=>{
      const layout=normalizeDocumentLayout(draft.layout),s=layout.technical;
      if(s.customTexts.length>=40){show("Ya hay 40 cuadros adicionales.");return;}
      s.customTexts.push({id:crypto.randomUUID(),text,style:{graphic:kind,width:kind==="metric"?210:515,fontSize:kind==="metric"?17:11,color:contrast(accent)}});
      apply(layout);
    }}>Insertar elemento</button>
    <p>Arrastra el elemento para colocarlo. Haz doble clic para editar sus celdas o su contenido.</p>
    {message&&<p role="status">{message}</p>}
  </>;
}
