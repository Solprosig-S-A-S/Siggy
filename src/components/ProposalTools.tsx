import React,{useEffect,useRef,useState} from "react";
import {captureAccountGuard} from "../lib/accountStorage";
import {proposalFingerprint} from "../services/proposalDocumentService";
import {ProposalAlbum} from "./ProposalAlbum";
import {prepareCatalogDocumentImage} from "../services/documentImageService";
import {technicalAngles,angles,applySuggestions,checkDraft,contents,current,lengths,proposeSection,targets,words,
  type Draft,type StudioContext,type Suggestion,type Target} from "../services/proposalStudio";
import {prepareDocumentImage} from "../services/documentImageService";
import {prepareReference,searchReferences,type Reference} from "../services/proposalReferences";
import {presentationSlides,type Slide} from "../services/proposalSlides";
import {referenceTopic} from "../services/proposalReferences";
import {ProposalDesign,autoLayout} from "./ProposalDesign";
import {ProposalImport} from "./ProposalImport";
import {ProposalReview} from "./ProposalReview";
import {normalizeDocumentLayout} from "../../supabase/functions/_shared/documentLayout";
import {activityBatchSize,proposalRequests} from "../services/proposalStudio";
import {scanPayloadForMonetaryLeakage} from "../../supabase/functions/_shared/proposalGuard";
import "./ProposalTools.css";

export type ProposalTool="ideas"|"photos"|"proof"|"design"|"team"|"import";
function SlideContent({slide}:{slide:Slide}){
  const {steps,table,timing,body,shape}=slide;
  if(table)return <table className="ps-slide-table"><tbody>{table.map((row,i)=><tr key={i}>
    {row.map((cell,c)=>i?<td key={c}>{cell}</td>:<th key={c}>{cell}</th>)}</tr>)}</tbody></table>;
  if(steps)return <ol className="ps-steps">{steps.map((label,i)=><li key={i}><strong>{String(i+1).padStart(2,"0")}</strong>{label}</li>)}</ol>;
  return <><p data-shape={shape}>{body}</p>{timing&&<div className="ps-timing">
    <div><span style={{marginLeft:(100*timing.from/timing.total)+"%",width:(100*(timing.to-timing.from)/timing.total)+"%"}}/></div>
    {timing.to-timing.from} min de {timing.total}
  </div>}</>;
}
export type ProposalSettings={context:StudioContext;blocked:boolean;exportBlocked?:boolean;readOnly:boolean};
type Props=ProposalSettings&{draft:Draft;onChange:(patch:Partial<Draft>)=>boolean;tool:ProposalTool|null;editKey?:string;close:()=>void};
const selectOptions=(dict:Record<string,string>)=>Object.keys(dict).map(key=><option key={key}>{key}</option>);

export function ProposalTools({draft,context,onChange,blocked,exportBlocked,readOnly,tool,editKey,close}:Props){
  const [mode,setMode]=useState<"write"|"alternatives"|"proofread">("write");
  const [design,setDesign]=useState(false);
  const [autoImage,setAutoImage]=useState(false);
  const [illustration,previewImage]=useState<NonNullable<Draft["images"]>[number]>();
  const [useIllustration,chooseImage]=useState(true);
  const [panels,setPanels]=useState<string[]>([]),[includePanels,include]=useState(false);
  const autoQuery=referenceTopic([context.topic,draft.title,draft.objective].join(" "));
  const panel=useRef<HTMLDivElement>(null);
  const [slide,setSlide]=useState(0);
  const showRef=useRef<HTMLDialogElement>(null);
  const technical=context.line==="NO_LUDICA";
  const approaches=technical?technicalAngles:angles;
  const [angle,setAngle]=useState<keyof typeof angles|keyof typeof technicalAngles>(technical?"Plan de trabajo":"Misterio por resolver");
  const [length,setLength]=useState<keyof typeof lengths>("Guía completa");
  const [target,setTarget]=useState<Target|"all">("methodology"), [index,setIndex]=useState(0);
  const [instructions,ask]=useState("");
  const [busy,wait]=useState(""), [message,warn]=useState("");
  const [suggestion,offer]=useState<{items:(Suggestion&{selected:boolean})[];base:string;alternatives:boolean}>();
  const comparison=useRef<HTMLElement>(null);
  function revise(i:number,patch:{selected?:boolean;text?:string}){
    offer(prev=>prev&&({...prev,items:prev.items.map((item,j)=>i===j?{...item,...patch}:item)}));
  }
  const selected=suggestion?.items.filter(item=>item.selected)??[];
  const [query,search]=useState(""),[photos,show]=useState<Reference[]>([]);
  useEffect(()=>{
    warn("");
    if(!tool)return;
    panel.current?.parentElement?.scrollTo(0,0);
    if(tool!=="ideas"||!editKey)return;
    const phase=editKey.match(/^phase-(\d+)-/);
    if(phase){setIndex(Number(phase[1]));setTarget("phase");return;}
    if(editKey.startsWith("specific-"))setTarget("specificObjectives");
    else if(editKey.startsWith("requirement-"))setTarget("requirements");
    else if(editKey==="impact")setTarget("expectedImpact");
    else if(editKey==="title"||editKey==="objective"||editKey==="methodology")setTarget(editKey);
  },[tool,editKey]);
  const version=proposalFingerprint(draft)+JSON.stringify([context,blocked,readOnly]), latest=useRef(version);
  latest.current=version;
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);
  const issues=tool==="proof"?checkDraft(draft,context):[];
  const canExport=tool==="proof"&&!blocked&&!exportBlocked&&!issues.length;
  const slides=canExport?presentationSlides(draft,context):[];
  const pos=Math.min(slide,slides.length-1),preview=slides[pos];
  function insertPhoto(photo:NonNullable<Draft["images"]>[number]){
    const images=draft.images??[];
    if(images.some(i=>i.src===photo.src))return warn("Esa foto ya está en el documento.");
    if(images.length>=40||images.reduce((s,i)=>s+i.src.length,photo.src.length)>8000000)
      return warn("No hay espacio en la propuesta. Retira otra imagen o reduce su tamaño.");
    if(change({images:[...images,photo]}))warn("Foto insertada en el documento.");
  }
  const change=(patch:Partial<Draft>)=>!readOnly&&onChange(patch);
  async function run(label:string,action:(verify:()=>void)=>Promise<void>){
    if(busy)return;
    const guard=captureAccountGuard();
    wait(label);warn("");
    const verify=()=>{
      guard();
      if(!alive.current||version!==latest.current)throw new Error("El documento cambió. Se conservaron tus cambios. Repite la acción con esta versión.");
    };
    try{await action(verify);}
    catch(e){if(alive.current)warn(e instanceof Error?e.message:"La operación no se pudo completar.");}
    finally{if(alive.current)wait("");}
  }
  function download(format:"docx"|"pptx"){
    void run(format==="docx" ? "Preparando documento…" : "Preparando presentación…",async verify=>{
      const file=format==="docx"
        ? await (await import("../services/proposalWord")).buildProposalWord(draft,context)
        : await (await import("../services/proposalPowerPoint")).buildPowerPoint(draft,context);
      verify();
      const link=document.createElement("a");link.href=URL.createObjectURL(file);
      link.download="Propuesta-"+(context.code||draft.title).replace(/[^\p{L}\d_-]+/gu,"-").slice(0,80)+"."+format;
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    });
  }
  function includeImage(file:File|Reference){
    void run("Preparando imagen…",async verify=>{
      const images=draft.images??[];
      if(images.length>=40)throw new Error("El documento admite hasta 40 imágenes.");
      const image=file instanceof File?await prepareDocumentImage(file):await prepareReference(file);
      verify();
      if(images.some(i=>i.src===image.src))throw new Error("Esta imagen ya está en la propuesta.");
      if(images.reduce((sum,i)=>sum+i.src.length,image.src.length)>8000000)throw new Error("Reduce las imágenes antes de agregar otra.");
      if(file instanceof File)image.name="Referencia propia · Ilustración "+(images.length+1);
      if(change({images:[...images,image]}))warn("Imagen incorporada. Revisa la página de referencias antes de enviar.");
    });
  }
  const active=target==="phase"?Math.max(0,Math.min(index,draft.phases.length-1)):0;
  const loading=!!busy;
  const stop=useRef(false);
  useEffect(()=>{if(tool!=="ideas")stop.current=true;},[tool]);
  const calls=proposalRequests(draft.phases.length);
  const [remaining,setRemaining]=useState(false);
  function generate(experience:boolean){
    if(suggestion&&!window.confirm("¿Reemplazar la sugerencia pendiente?"))return;
    const action=experience?"experience":mode;
    const section=experience?"all":target;
    const total=section==="all"?calls:1;
    stop.current=false;
    void run("Preparando la propuesta…",async verify=>{
      const items:Suggestion[]=[];
      let contextDraft=draft;
      try{
        for(let i=0;i<total;i++){
          verify();
          if(stop.current)break;
          setRemaining(i<total-1);
          wait("Gemini · consulta "+(i+1)+" de "+total+"…");
          const result=await proposeSection(contextDraft,context,{target:section,index:active,angle,length,instructions,
            mode:action,fromActivity:i*activityBatchSize});
          verify();
          if(i===0){setPanels(result.panels);include(experience);setDesign(experience);previewImage(undefined);}
          items.push(...result.items);
          offer({items:items.map(item=>({...item,selected:experience||items.length===1})),base:version,alternatives:action==="alternatives"});
          if(i<total-1){
            const find=(key:Target)=>result.items.find(t=>t.target===key)?.text;
            contextDraft={...contextDraft,title:find("title")??contextDraft.title,methodology:find("methodology")??contextDraft.methodology,
              objective:find("objective")??contextDraft.objective,phases:contextDraft.phases.map((p,n)=>{
                const text=result.items.find(t=>t.target==="phase"&&t.index===n)?.text;
                return text?{...p,descripcion_vivencial:text}:p;
              })};
          }
        }
        if(experience&&autoImage&&!stop.current){
          wait("Buscando una referencia visual…");
          try{
            const options=await searchReferences(autoQuery);verify();
            const best=options.find(p=>!draft.images?.some(i=>i.name.includes(p.page)));
            if(!best)throw Error("No se encontraron referencias nuevas.");
            const image=await prepareReference(best);verify();
            if(draft.images?.some(i=>i.src===image.src))throw Error("La referencia ya estaba incluida.");
            previewImage(image);chooseImage(true);
          }catch(err){
            verify();
            warn("Se conservó el guion sin añadir imagen. "+(err as Error).message);
          }
        }
        if(stop.current)warn("Se detuvieron las consultas siguientes. Revisa lo recibido antes de aplicarlo.");
      }finally{
        if(alive.current)setRemaining(false);
        requestAnimationFrame(()=>comparison.current?.scrollIntoView({block:"start"}));
      }
    });
  }
  const count=words(contents(draft));
  return <div className="proposal-tools" ref={panel} hidden={!tool}>
    {tool&&<div className="ps-head"><span>{count} palabras · {context.minutes} min</span>
      <button type="button" onClick={close}>Volver a formato</button></div>}
    {(busy||message)&&<p role="status">{busy||message}</p>}
    {tool==="design"&&!readOnly&&<ProposalDesign draft={draft} apply={layout=>{if(change({layout}))close();}}/>}
    {tool==="import"&&!readOnly&&<ProposalImport draft={draft} apply={patch=>{if(change(patch))close();}}/>}
    {tool==="team"&&<ProposalReview code={context.code} section={editKey} draft={draft} readOnly={readOnly} apply={patch=>{if(change(patch))close();}}/>}
    {tool==="ideas"&&<>
      <h3>Desarrollar la propuesta</h3>
      <fieldset className="ps-fields" disabled={readOnly||blocked||loading}>
        <label>Sección<select aria-label="Sección" value={target} onChange={e=>{if(e.target.value==="all"&&mode==="alternatives")setMode("write");setTarget(e.target.value as Target|"all");}}>
          <option value="all">Varias secciones en conjunto</option>
          {Object.entries(targets).map(([k,v])=><option key={k} value={k}>{v}</option>)}
        </select></label>
        {target==="all"&&<small>Incluye título, objetivos, metodología, impacto, logística y actividades. Se harán {calls} consultas como máximo, en grupos de hasta 12 actividades. Elige después qué incorporar.</small>}
        {target==="phase"&&<label>Actividad<select value={active} onChange={e=>setIndex(Number(e.target.value))}>
          {draft.phases.map((p,i)=><option key={i} value={i}>{i+1}. {p.fase}</option>)}</select></label>}
        <label>Acción<select aria-label="Acción de IA" value={mode} onChange={e=>setMode(e.target.value as typeof mode)}>
          <option value="write">Desarrollar y enriquecer</option>
          <option value="alternatives" disabled={target==="all"}>Tres alternativas para una sección</option>
          <option value="proofread">Corregir ortografía y redacción</option>
        </select></label>
        {mode!=="proofread"&&<>
        <label>Enfoque<select value={angle} onChange={e=>setAngle(e.target.value as typeof angle)}>{selectOptions(approaches)}</select></label>
        <small>{Object.entries(approaches).find(([key])=>key===angle)?.[1]}</small>
        {["all","methodology","expectedImpact","phase"].includes(target)&&<label>Extensión{target==="all"?" de la metodología":""}<select value={length} onChange={e=>setLength(e.target.value as keyof typeof lengths)}>{selectOptions(lengths)}</select><small>{lengths[length]}</small></label>}
        <label>Indicaciones opcionales<textarea rows={3} value={instructions} maxLength={1800} placeholder={technical?"Ej. Detalla cómo comprobar cada entregable.":"Ej. Que cada grupo reciba una pista distinta y deba explicar su decisión al siguiente turno."} onChange={e=>ask(e.target.value)}/></label>
        </>}
        {mode==="write"&&<div className="ps-experience">
          <strong>{technical?"Propuesta técnica completa":"Experiencia completa"}</strong>
          <small>{technical?"Organiza el alcance, los insumos, el procedimiento y las evidencias.":"Desarrolla el guion y un diagrama con pistas, decisiones y evidencias."} Conserva los tiempos. {calls===1?"Una consulta a Gemini.":calls+" consultas a Gemini para cubrir las "+draft.phases.length+" actividades."}</small>
          <label><input type="checkbox" checked={autoImage} onChange={e=>setAutoImage(e.target.checked)}/> Sugerir imagen de Wikimedia Commons</label>
          {autoImage&&<small>La búsqueda externa usará solo «{autoQuery}».</small>}
          <button type="button" onClick={()=>generate(true)}>{technical?"Desarrollar propuesta técnica":"Diseñar experiencia completa"}</button>
        </div>}
        <button type="button" className="ps-main" disabled={(target==="phase"&&!draft.phases.length)||(target==="all"&&mode==="alternatives")} onClick={()=>generate(false)}>Proponer con Gemini</button>
      </fieldset>
      {remaining&&<button type="button" onClick={()=>{stop.current=true;setRemaining(false);}}>Detener después de esta consulta</button>}
      {blocked&&<small>Revisa los avisos del editor antes de usar Gemini.</small>}
      {suggestion&&!loading&&<section className="ps-diff" ref={comparison}>
        <h3>Comparar y elegir</h3>
        {illustration&&<article>
          <label><input type="checkbox" checked={useIllustration} onChange={e=>chooseImage(e.target.checked)}/> Incluir referencia visual</label>
          <img src={illustration.src} alt="Referencia propuesta para la experiencia"/>
          <small>{illustration.name}</small>
          <p>Revisa la procedencia y la licencia antes de compartir.</p>
        </article>}
        {panels.length>0&&<div className="ps-experience">
          <label><input type="checkbox" checked={includePanels} onChange={e=>include(e.target.checked)}/> Incluir la guía visual en la propuesta</label>
          {includePanels&&panels.map((text,i)=><label key={i}>{(technical?["Alcance","Insumos","Procedimiento","Evidencia","Siguiente paso"]:["Apertura","Pista","Decisión","Evidencia","Cierre"])[i]}
            <textarea value={text} rows={2} maxLength={180} onChange={e=>setPanels(panels.map((s,j)=>i===j?e.target.value.replace(/[\r\n\t]/g," "):s))}/>
          </label>)}
        </div>}
        {!suggestion.alternatives&&suggestion.items.length>1&&<button type="button" onClick={()=>offer({...suggestion,items:suggestion.items.map(item=>({...item,selected:selected.length!==suggestion.items.length}))})}>
          {selected.length===suggestion.items.length?"Desmarcar todo":"Seleccionar todo"}</button>}
        {suggestion.items.map((item,i)=>{
          const label=item.target==="phase"?(item.index+1)+". "+(draft.phases[item.index]?.fase??"Actividad"):targets[item.target];
          return <div className="ps-option" key={i} data-selected={item.selected||undefined}>
            {suggestion.alternatives?<label><input type="radio" name="proposal-option" checked={item.selected}
              onChange={()=>offer({...suggestion,items:suggestion.items.map((v,j)=>({...v,selected:i===j}))})}/>Opción {i+1} · {label}</label>:suggestion.items.length===1?<strong>{label}</strong>:<label><input type="checkbox" checked={item.selected}
              onChange={e=>revise(i,{selected:e.target.checked})}/>{label}</label>}
            <details open={suggestion.items.length===1}><summary>Texto actual</summary><p>{current(draft,item.target,item.index)}</p></details>
            <label>Propuesta editable · {words(item.text)} palabras<textarea rows={suggestion.items.length===1?13:5} value={item.text} onChange={e=>revise(i,{text:e.target.value})}/></label>
          </div>;
        })}
        {suggestion.alternatives&&!selected.length&&<small>Elige una de las alternativas de arriba para aplicarla.</small>}
        <label><input type="checkbox" checked={design} onChange={e=>setDesign(e.target.checked)}/> Ajustar diseño a la extensión del texto</label>
        {suggestion.base!==version&&<p>El original cambió. Genera una nueva sugerencia.</p>}
        <div className="ps-row ps-apply">
          <button type="button" onClick={()=>offer(undefined)}>Descartar</button>
          <button type="button" className="ps-main" disabled={!selected.length||readOnly||blocked||loading||suggestion.base!==version} onClick={()=>{
            try{
              const patch=applySuggestions(draft,selected);
              if(illustration&&useIllustration){
                const images=[...draft.images??[],illustration];
                if(images.length>40||images.reduce((sum,img)=>sum+img.src.length,0)>8000000)
                  throw Error("Desmarca la imagen para continuar. Se alcanzó el límite de imágenes de esta propuesta.");
                patch.images=images;
              }
              if(design)patch.layout=autoLayout({...draft,...patch},draft.layout?.technical.accent??"#193d66");
              if(includePanels&&panels.length){
                if(panels.some(t=>!t.trim()||t.length>180)||!scanPayloadForMonetaryLeakage({guia:panels.join(" ")}).passed)
                  throw Error("Revisa los cinco textos de la guía. Cada uno admite hasta 180 caracteres y debe estar libre de precios.");
                const layout=patch.layout??normalizeDocumentLayout(draft.layout);
                if(layout.technical.customTexts.length>37)throw Error("La guía necesita tres cuadros disponibles. Puedes desmarcarla y aplicar solo el texto.");
                layout.technical.customTexts.push(
                  {id:crypto.randomUUID(),text:panels[0],style:{graphic:"card",bold:true}},
                  {id:crypto.randomUUID(),text:panels.slice(1,4).join("\n"),style:{graphic:"flow"}},
                  {id:crypto.randomUUID(),text:panels[4],style:{graphic:"card",bold:true}});
                patch.layout=layout;
              }
              if(change(patch)){offer(undefined);warn("Propuesta actualizada. Puedes deshacer el cambio.");}
            }
            catch(e){warn((e as Error).message);}
          }}>{suggestion.items.length===1?"Aplicar a esta sección":"Aplicar selección ("+selected.length+")"}</button>
        </div>
      </section>}
    </>}
    {tool==="photos"&&<>
      <h3>Referencias visuales</h3>
      <ProposalAlbum disabled={readOnly||loading} catalog={context.catalogPhotos} insert={insertPhoto}
        download={(url,name)=>void run("Preparando foto…",async verify=>{
          const photo=await prepareCatalogDocumentImage(url,name);verify();insertPhoto(photo);
        })}/>
      <p>Tema sugerido para Commons · {autoQuery}</p>
      <button type="button" disabled={loading||readOnly} onClick={()=>void run("Seleccionando referencia…",async verify=>{
        const items=await searchReferences(autoQuery);verify();show(items);search(autoQuery);
        if(!items.length)throw Error("No se encontraron referencias compatibles.");
        const best=items.find(p=>!draft.images?.some(i=>i.name.includes(p.page)));
        if(!best)throw Error("Las imágenes sugeridas ya están incluidas.");
        const image=await prepareReference(best);verify();
        const images=draft.images??[];
        if(images.some(i=>i.src===image.src)||images.length>=40||images.reduce((s,i)=>s+i.src.length,image.src.length)>8000000)
          throw Error("La foto ya está incluida o supera el espacio disponible.");
        if(change({images:[...images,image]}))warn("Referencia elegida. Revisa la licencia y su pertinencia antes de compartir.");
      })}>Elegir e insertar por tema</button>
      <label>Imagen propia<input type="file" disabled={readOnly||loading} accept="image/jpeg,image/png,image/webp" onChange={e=>{
        const file=e.target.files?.[0];e.target.value="";if(file)includeImage(file);
      }}/></label>
      <label>Buscar en Wikimedia Commons<input type="search" value={query} maxLength={110} onChange={e=>search(e.target.value)} placeholder="Ej. señalización industrial"/></label>
      <small>Solo se envía tu búsqueda. Evita datos del cliente. Revisa la licencia y el contexto antes de incorporar la foto.</small>
      <button type="button" disabled={loading||query.trim().length<3} onClick={()=>void run("Buscando imágenes…",async verify=>{
        const items=await searchReferences(query);verify();show(items);warn(items.length?"":"Sin imágenes compatibles. Prueba otro término.");
      })}>Buscar imágenes</button>
      {photos.map(photo=><article key={photo.id}>
        <img alt={photo.title} src={photo.photo} referrerPolicy="no-referrer" loading="lazy"/>
        <a href={photo.page} target="_blank" rel="noopener noreferrer">{photo.title} · {photo.license}</a>
        <small>{photo.author}</small><button disabled={readOnly||loading} type="button" onClick={()=>includeImage(photo)}>Incluir con crédito</button>
      </article>)}
      <p>Selecciona la imagen en la hoja para moverla, ajustarla o eliminarla. El crédito acompaña a la referencia.</p>
    </>}
    {tool==="proof"&&<>
      <h3>Revisar y exportar</h3>
      {!!context.reviewHints?.length&&<div className="ps-experience"><strong>Sugerencias de revisión</strong>{context.reviewHints.map(h=><p key={h}>{h}</p>)}</div>}
      {issues.map(t=><p key={t}>{t}</p>)}
      {(blocked||exportBlocked)&&<p>Confirma el presupuesto y revisa los avisos del documento antes de exportar.</p>}
      <div className="ps-row">
        <button type="button" disabled={!canExport||loading} onClick={()=>download("docx")}>Descargar documento (.docx)</button>
        <button type="button" className="ps-main" disabled={!canExport||loading} onClick={()=>download("pptx")}>Descargar presentación (.pptx)</button>
      </div>
      <p>El documento incluye la propuesta completa. La presentación la resume en diapositivas editables y guarda el texto completo en las notas. El PDF conserva el diseño de la página.</p>
      {preview&&<>
        <h3>Diapositiva {pos+1} de {slides.length}</h3>
        <div className="ps-preview" style={{"--ps-brand":draft.layout?.technical.accent??"#143a60"} as React.CSSProperties}>
          <small>{preview.section}</small>
          <strong>{preview.title}</strong>
          {preview.image&&<img src={preview.image.src} alt={preview.title}/>}
          <SlideContent slide={preview}/>
        </div>
        <div className="ps-row">
          <button type="button" disabled={!pos} onClick={()=>setSlide(pos-1)}>Anterior</button>
          <button type="button" disabled={pos===slides.length-1} onClick={()=>setSlide(pos+1)}>Siguiente</button>
          <button type="button" onClick={()=>showRef.current?.showModal()}>Presentar</button>
        </div>
        <details><summary>Notas del presentador</summary><p>{preview.notes}</p></details>
        <dialog ref={showRef} aria-label="Presentación de la propuesta" className="ps-show" onKeyDown={event=>{
          event.stopPropagation();
          if(["ArrowRight","PageDown","ArrowLeft","PageUp","Home","End"].includes(event.key)){
            event.preventDefault();
            const next=event.key==="Home"?0:event.key==="End"?slides.length-1:pos+(["ArrowRight","PageDown"].includes(event.key)?1:-1);
            setSlide(Math.min(slides.length-1,Math.max(0,next)));
          }
        }}>
          <div className="ps-stage" data-cover={pos===0} style={{"--ps-brand":draft.layout?.technical.accent??"#143a60"} as React.CSSProperties}>
            <div className="ps-kicker">{preview.section}</div>
            <div className={preview.image?"ps-illustration":"ps-copy"} aria-live="polite">
              {preview.image&&<img src={preview.image.src} alt={preview.title}/>}
              <div><h2>{preview.title}</h2><SlideContent slide={preview}/></div>
            </div>
            <footer><strong>SOLPROSIG</strong><span>{pos+1} / {slides.length}</span></footer>
          </div>
          <div className="ps-row">
            <button type="button" disabled={!pos} onClick={()=>setSlide(pos-1)}>Anterior</button>
            <button type="button" disabled={pos===slides.length-1} onClick={()=>setSlide(pos+1)}>Siguiente</button>
            <button type="button" onClick={()=>showRef.current?.close()}>Finalizar presentación</button>
          </div>
        </dialog>
      </>}
    </>}
  </div>;
}
