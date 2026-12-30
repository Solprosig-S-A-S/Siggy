import {bolivarSource,sourceLabels} from "./arlSourceFields";
export type OrderValues = Record<string,string>;
export const formats = ["SURA","Colmena","Seguros Bolívar","Otra ARL"] as const;
export type Format = typeof formats[number];
export const extras: Record<Format,OrderValues> = {
  SURA:{...sourceLabels("SURA"),sites:"Sedes y horas",responsible:"Responsable de la empresa",riskNotes:"Anexo de riesgos",created:"Elaboración",companyCode:"Identificación en la orden",city:"Municipio",provider:"Prestador indicado",classification:"Clasificación",payment:"Plazo de pago",risk:"Clase de riesgo",rate:"Valor por hora",travel:"Viáticos",additional:"Transporte adicional"},
  Colmena:{...sourceLabels("Colmena"),requested:"Cantidad solicitada",sites:"Sedes y horas",created:"Publicación",companyCode:"Código de empresa",line:"Línea de Colmena",program:"Programa",component:"Componente",owner:"Responsable de Colmena",city:"Ciudad",email:"Correo",rate:"Tarifa",done:"Cantidad ejecutada",remaining:"Cantidad pendiente",note:"Nota"},
  "Seguros Bolívar":{...sourceLabels("Seguros Bolívar"),sites:"Sedes y horas",position:"Cargo del contacto",workCenterCode:"Código del centro de trabajo",staffCount:"Número de trabajadores",pact:"Pacto de la empresa",schedule:"Número de cronograma",companyCode:"IT empresa",policy:"Póliza",from:"Pacto desde",until:"Pacto hasta",city:"Ciudad",advisor:"Asesor",program:"Programa",code:"Código de actividad",kind:"Tipo de servicio",quantity:"Cantidad programada",rate:"Costo unitario",hotel:"Alojamiento",food:"Alimentación",idle:"Tiempo muerto",materials:"Material complementario",status:"Estado"},
  "Otra ARL":{}
};
function date(s:string){
  const m=s.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/);
  if(!m)return "";
  const iso=[m[3],m[2].padStart(2,"0"),m[1].padStart(2,"0")].join("-");
  const d=new Date(iso);
  return Number.isFinite(d.valueOf()) && d.toISOString().startsWith(iso)?iso:"";
}
function money(s:string){
  const v=s.replace(/COP|\$|\s/gi,"").replace(/[.,]00$/,"");
  return /^(?:\d{1,3}(?:[.,]\d{3})+|\d+)$/.test(v)?v.replace(/[.,]/g,""):"";
}
const fold=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
function clock(v:string){
  const m=v.match(/\b(\d{1,2})\s*:\s*(\d\d)(?!\d)(?:\s*([ap])\.?\s*m\.?)?/i)
    ?? v.replace(/\b(\d{1,2})\s*([ap])\.?\s*m\b/i,"$1:00 $2m").match(/\b(\d{1,2}):(00) ([ap])m/i);
  if(!m||(m[3] && +m[1]===0)||+m[2]>59||+m[1]>(m[3]?12:23))return "";
  return String(m[3]?+m[1]%12+(/^p/i.test(m[3])?12:0):+m[1]).padStart(2,"0")+":"+m[2];
}
// Los totales de Colmena describen la orden completa. El calendario usa minutos.
export function colmenaQuantityIssue(values: Partial<OrderValues>): string {
  const raw=[values.requested,values.done,values.remaining].map(v=>v?.trim().replace(",",".")||"");
  if(raw.some(v=>v && !/^\d{1,9}(?:\.\d{1,6})?$/.test(v)))
    return "Usa cantidades no negativas en solicitado, ejecutado y pendiente.";
  const [requested,done,remaining]=raw.map(v=>v ? Math.round(Number(v)*1e6) : null);
  if(requested!==null){
    if(done!==null && done>requested)return "La cantidad ejecutada supera la solicitada.";
    if(remaining!==null && remaining>requested)return "La cantidad pendiente supera la solicitada.";
    if(done!==null && remaining!==null && done+remaining!==requested)
      return "La cantidad ejecutada más la pendiente debe coincidir con la solicitada.";
  }
  const available=remaining??(requested!==null?requested-(done??0):null);
  if(available!==null && values.hours && Math.round(Number(values.hours)*60)>Math.round(available*60/1e6))
    return "Las horas a programar superan el saldo de Colmena. Revisa las cantidades.";
  return "";
}

export function parseOrder(format:Format,source:string):OrderValues{
  const prepared=format==="Colmena"?source.replace(/(^|[\t\r\n|]) *(fecha de publicaci[oó]n|l[ií]nea|programa|componente|actividad|cantidad solicitada|ejecutada|pendiente|tarifa|valor total|fecha inicio|fecha fin|responsable por colmena|ciudad desarrollo|correo electr[oó]nico|lugar realizaci[oó]n|duraci[oó]n|horario|contacto para esta actividad|entregables|cantidad de entregables|nota|observaciones) *(?=[\t\r\n|])/gi,"$1$2:"):source;
  const s=prepared.normalize("NFC").replace(/[\u00ad\u200b\u200e\u200f\ufeff]/g,"")
    .replace(/&nbsp;|[|│\\]/gi," ").replace(/：/g,":").replace(/[–—]/g,"-").replace(/…/g,"...")
    .replace(/\s+/g," ").trim();
  const flat=fold(s);
  // Match labels without accents, but preserve spelling and case in the values.
  const get=(re:RegExp)=>{
    const range=new RegExp(re.source,"id").exec(flat)?.indices?.[1];
    return range?s.slice(...range).trim():"";
  };
  function identifier(re:RegExp){
    const matches=[...s.matchAll(re)].map(m=>m[1]);
    if(new Set(matches.map(v=>v.toUpperCase())).size>1)throw Error("Hay varias órdenes. Pega una a la vez.");
    return matches[0]||"";
  }
  if(format==="Colmena"){
    const reference=identifier(/\borden de servicio\s*:*\s*(?:n(?:ro|o|°|º)(?:\.\s*|\s+))?#?\s*((?=[a-z0-9_./-]*\d)[a-z0-9]+(?:[-_./][a-z0-9]+)*)/gi);
    if(!reference && !(/\borden de servicio\b/.test(flat) && /\bresponsable por colmena\b/.test(flat)))throw Error("Busca «No. Orden de Servicio» y pega la orden completa de Colmena.");

    const labels=["fecha de publicacion","linea","programa","componente","actividad","cantidad solicitada","ejecutada","pendiente","tarifa","valor total","fecha inicio","fecha fin","responsable por colmena","ciudad desarrollo","correo electronico","lugar realizacion","duracion","horario","contacto para esta actividad","entregables","cantidad de entregables","nota","observaciones"];
    const matches=[...flat.matchAll(new RegExp("\\b("+labels.join("|")+")\\s*:+\\s*","g"))];
    const fields:OrderValues={};
    for(let i=0;i<matches.length;i++){
      const m=matches[i];
      const key=m[1];
      if(key in fields)continue;
      const end=key==="observaciones"?undefined:key==="cantidad de entregables"?
        matches.slice(i+1).find(x=>["nota","observaciones"].includes(x[1]))?.index:matches[i+1]?.index;
      fields[key]=s.slice(m.index!+m[0].length,end).trim().replace(/^"|"$/g,"");
      if(key==="observaciones")break;
    }
    if (!fields.actividad && !fields["cantidad solicitada"] && !fields["valor total"]) throw Error("No se distinguieron los campos de Colmena. Copia la tabla con sus títulos y separadores o completa el formulario manualmente.");
    const company=get(new RegExp("\\bempresa\\s*:*\\s*(\\d+\\s*-\\s*.+?)(?=\\s+(?:"+labels.join("|")+")\\s*:+|$)","i"));
    const amount=(k:string)=>fields[k]?.match(/^\d+(?:[.,]\d+)?/)?.[0].replace(",",".")||"";
    const requested=amount("cantidad solicitada"),done=amount("ejecutada"),remaining=amount("pendiente");
    const available=remaining!=="" ? Number(remaining) : Number(requested)-Number(done);
    return {reference,created:date(fields["fecha de publicacion"]||""),companyCode:company.split("-")[0].trim(),company:company.replace(/^\d+\s*-\s*/,""),
      line:fields.linea,program:fields.programa,component:fields.componente,service:fields.actividad,
      requested,done,remaining,durationText:fields.duracion,scheduleText:fields.horario,
      unit:fields["cantidad solicitada"]?.match(/\(([^)]+)\)/)?.[1]||"",
      doneUnit:fields.ejecutada?.match(/\(([^)]+)\)/)?.[1]||"",
      remainingUnit:fields.pendiente?.match(/\(([^)]+)\)/)?.[1]||"",
      hours:/\bhoras?\b/i.test(fields["cantidad solicitada"]) && available>0 ? String(+available.toFixed(6)):"",
      rate:money(fields.tarifa||""),budget:money(fields["valor total"]||""),
      starts:date(fields["fecha inicio"]||""),ends:date(fields["fecha fin"]||""),
      owner:fields["responsable por colmena"],city:fields["ciudad desarrollo"],email:fields["correo electronico"],
      address:fields["lugar realizacion"],visitDate:date(fields.horario||""),time:clock(fields.horario||""),contact:fields["contacto para esta actividad"],
      note:fields.nota,instructions:fields.observaciones};
  }
  if(format==="Seguros Bolívar"){
    const ref=get(/numero[ _]cronograma\s*:*\s*(\d+)/i);
    // En el portal hay etiquetas consecutivas sin contenido. No tomar la siguiente como valor.
    const field=(label:string,next:string)=>get(new RegExp(
      "(?:^|\\s)(?:"+label+")\\b\\s*:*\\s*(.*?)(?=\\b(?:"+next+")\\b|$)","i"
    )).replace(/^\.+\s*/,"").trim();
    const stop="numero cronograma|direccion|telefono|fax|mail|correo electronico|departamento|nombre departamento|ciudad|nombre ciudad|numero poliza|riesgo principal|programacion|nro pacto|pacto|numero trabajadores|grupo empresarial|codigo actividad|programa|actividad economica|secuencia";
    const center=field("nombre centro (?:de )?trabajo",stop);
    const phone=field("telefono|celular",stop);
    const mailbox=field("mail|correo electronico",stop);

    const suggested=field("profesional asignado","requiere desplazamiento|vlr transporte|observacion actividad|estado actividad")
      .replace(/^\d+\s*(?:\.{3}\s*)?/,"").trim();
    const val=(key:string)=>get(new RegExp("\\b"+key+"\\s*:*\\s*(\\d+(?:[.,/:]\\d+)*)","i"));
    const cost=(key:string)=>money(get(new RegExp("\\bvlr "+key+"\\s*:*\\s*(?:cop\\s*)?\\$?\\s*([\\d.,]+)","i")));
    const sequence=identifier(/\bsecuencia(?:\s+de\s+(?:la\s+)?orden)?\s*:*\s*#?\s*((?=[a-z0-9_./-]*\d)[a-z0-9]+(?:[-_./][a-z0-9]+)*)/gi);
    const pact=get(/(?<!fecha )\bpacto\s*:*\s*(\d+)\b(?![/-])/i);
    if(!pact&&!sequence&&!ref)throw Error("Pega los datos de la orden de Seguros Bolívar.");
    for(const re of [/(?<!fecha )\bpacto\s*:*\s*(\d+)\b(?![/-])/g,/numero[ _]cronograma\s*:*\s*(\d+)/g]){
      if(new Set([...flat.matchAll(re)].map(m=>m[1])).size>1)throw Error("Hay varios identificadores. Pega una orden a la vez.");
    }
    const scheduled=date(val("fecha programacion"));
    return {...bolivarSource(s),reference:sequence,schedule:ref,pact,visitDate:scheduled,
      address:field("direccion",stop),phone:/^\+?[\d ().-]{7,25}$/.test(phone)?phone:"",
      email:mailbox.match(/[\w.+%-]+@[\w.-]+\.[a-z]{2,}/)?.[0]||"",
      position:field("cargo",stop),suggested:/[a-záéíóúñ]/i.test(suggested)?suggested:"",
      workCenterCode:val("num centro trabajo")||val("cod centro trabajo"),staffCount:val("numero trabajadores"),
      sites:center,companyCode:val("it[ _]empresa"),company:get(/razon social\s*:*\s*(.*?)(?=(?<!\S)(?:grupo empresarial|nombre grupo empresarial|cod centro trabajo|numero[ _]cronograma|direccion|nombre ciudad|nro pacto|numero poliza|programacion|codigo actividad)\b|$)/i),
      policy:val("numero poliza"),from:val("pacto desde"),until:val("pacto hasta"),nit:val("codigo\\s*\\/\\s*nit"),
      city:get(/nombre ciudad\s*:*\s*(.*?)(?=(?<!\S)(?:numero poliza|programacion|riesgo principal|nro pacto|pacto|programa|codigo actividad|vlr |fecha programacion|estado actividad)\b|$)/i),advisor:get(/asesor\s*:*\s*\d+ asesor\s*:*\s*(.*?)\bresponsable salud/i),
      contact:get(/responsable salud ocupacional\s*:*\s*(.*?)\bcargo/i),program:get(/\bprograma\b\s*:*\s*(.*?)\bcodigo actividad/i),
      code:val("codigo actividad"),service:get(/codigo actividad\s*:*\s*[\d.]+ (?:\.{3} )?(.*?)(?=(?<!\S)(?:tipo servicio|clase servicio|vlr |cantidad programada|fecha programacion|estado actividad)\b|$)/i),
      kind:get(/tipo servicio\s*:*\s*\S+ (?:\.{3} )?(.*?)\bclase servicio/i),quantity:val("cantidad programada"),
      rate:cost("costo unitario"),starts:scheduled,time:clock(get(/\bhora\s*:*\s*(\d{1,2}(?:\s*:\s*\d\d)?(?:\s*[ap]\.?\s*m\.?)?)/i)),
      transport:cost("transporte"),budget:cost("total costo actividad"),hotel:cost("alojamiento"),
      food:cost("alimentacion"),idle:cost("tiempo muerto"),materials:cost("material complementario"),
      instructions:get(/observacion actividad\s*:*\s*(.*?)\b(?:observacion material|estado actividad)/i),status:get(/estado actividad\s*:*\s*(.*?)(?=\s+(?:secuencia|entregables|horas autorizadas|documentos requeridos|observaciones|contacto|telefono|correo|sede)\b|$)/i)};
  }
  return {};
}

export async function readSuraPages(file:File,renderScans=true){
  if(file.size>15000000) throw Error("El PDF supera 15 MB.");
  const pdf=await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc=(await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const task=pdf.getDocument({data:await file.arrayBuffer()});
  try {
    const doc=await task.promise;
    const pages:string[][]=[];
    const annexes:{reference:string;notes:string;activity:string}[]=[];
    for(let n=1;n<=doc.numPages;n++){
      const page=await doc.getPage(n);
      const items=(await page.getTextContent()).items.flatMap(i=>"str" in i && i.str.trim() ?
        [{text:i.str.trim().replace(/\s+/g," "),y:i.transform[5],x:i.transform[4]}]:[]);
      pages.push(items.map(i=>i.text));
      // En el anexo de SURA el título se extrae después de las filas. Leer por posición.
      const heading=items.find(i=>/^FACTORES DE RIESGO\s*:/i.test(i.text));
      const ref=items.map(i=>i.text).join(" ").match(/orden de compra\s+n[o°º]\.?\s*:?\s*(\d+)/i)?.[1];
      if(ref&&heading&&items.some(i=>/^INFORME DE FACTORES DE RIESGO/i.test(i.text))){
        const footer=items.find(i=>/^página\s+\d+/i.test(i.text));
        const notes=items.filter(i=>i.y<heading.y-2 && i.y>(footer?.y??0)+2 && !/^\d+\s/.test(i.text))
          .sort((a,b)=>b.y-a.y||a.x-b.x).map(i=>i.text).join("\n");
        const activityLabel=items.find(i=>/^ACTIVIDAD:$/i.test(i.text));
        const activity=activityLabel?items.filter(i=>Math.abs(i.y-activityLabel.y)<2&&i.x>activityLabel.x)
          .sort((a,b)=>a.x-b.x).map(i=>i.text).join(" "):"";
        if(notes)annexes.push({reference:ref,notes,activity});
      }
      page.cleanup();
    }
    const texts=pages.map(p=>p.join(" "));
    const scan=texts.some(t=>t.length<120);
    const images:string[]=[];
    if(scan && renderScans){
      let size=0;
      for(let n=1;n<=doc.numPages;n++){
        const page=await doc.getPage(n);
        const bounds=page.getViewport({scale:1});
        const viewport=page.getViewport({scale:1800/Math.max(bounds.width,bounds.height)});
        const canvas=document.createElement("canvas");
        canvas.width=Math.ceil(viewport.width);
        canvas.height=Math.ceil(viewport.height);
        await page.render({canvas,canvasContext:canvas.getContext("2d")!,viewport}).promise;
        const data=canvas.toDataURL("image/jpeg",0.92).split(",")[1];
        canvas.width=0;
        page.cleanup();
        size+=data.length;
        if(size>13_500_000){images.length=0;break;}
        images.push(data);
      }
    }
    const refs=new Set<string>();
    let local:OrderValues={};
    for(const [i,text] of texts.entries()){
      for(const m of text.matchAll(/orden de compra\s+n[o°º]\.?\s*:?\s*(\d+)/ig)) refs.add(m[1]);
      if(/SURAMERICANA/i.test(text) && /Elaboración:/i.test(text)){
        let parsed:OrderValues;
        try{parsed=parseSura(pages[i]);}catch{continue;}
        refs.add(parsed.reference);
        if(!local.reference)local=parsed;
      }
    }
    if(refs.size>1)throw Error("Hay varias órdenes. Sube una a la vez.");
    const risks=annexes.filter(a=>a.reference===local.reference).map(a=>a.notes);
    local.riskActivity=annexes.find(a=>a.reference===local.reference)?.activity||"";
    if(risks.length)local.riskNotes=[...new Set(risks)].join("\n");
    return {local,text:texts.join("\n\n"),scan,images,pages:doc.numPages};
  } finally {await task.destroy();}
}
export function parseSura(parts:string[]):OrderValues{
  const s=parts.join(" ");
  const get=(re:RegExp)=>s.match(re)?.[1]||"";
  const ref=get(/Elaboración:.{0,45}?\d{2}\/\d{2}\/\d{4} (\d+)/i);
  if(!ref||!s.includes("SURAMERICANA"))throw Error("No se reconoció la orden SURA. Usa un PDF con texto o completa los campos manualmente.");
  const ix=parts.indexOf("HORAS"), tel=parts.indexOf("TELEFONO:"),emp=parts.indexOf("EMPRESA:");
  const centerIndex=parts.findIndex(v=>/^CENTRO DE TRABAJO:$/i.test(v));
  const center=centerIndex>ix+5 && ix>=0 ? parts[centerIndex-1] : "";
  const hours=ix>=0 && emp>0 && /^\d+(?:[.,]\d{1,2})?$/.test(parts[emp-1])?parts[emp-1].replace(",","."):"";
  const description=parts.indexOf("VALOR TOTAL");
  const plan=description>=0&&emp-description>=8?parts.slice(description+1,emp-3):[];
  const yesNo=(v:string)=>/^s[ií]$/i.test(v)?"Sí":/^no$/i.test(v)?"No":"";
  return {author:get(/Elaborado por:\s*(.*?)\s+DESCRIPCI[OÓ]N/i),
    distributor:get(/Distribuidor:\s*(.*?)\s+\d+\s+Elaborado por:/i),
    distributorNit:get(/Distribuidor:.*?\s+(\d+)\s+Elaborado por:/i),
    providerId:get(/CENTRO DE TRABAJO: .*? ([A-Z]?\d+) PRESTADOR:/i),
    affiliates:get(/CLASE RIESGO:\s*(\d+)\s+\d+/i),
    planCode:plan[0]||"",planDescription:plan.slice(1,-1).join(" "),serviceCode:plan.at(-1)||"",
    unit:ix>=0?"HORAS":"",lineTotal:ix>=0?money(parts[ix+2]||""):"",
    publicResource:yesNo(get(/RECURSO P[ÚU]BLICO:\s*(SI|NO)\b/i)),
    priority:yesNo(get(/PRIORIDAD:\s*(SI|NO)\b/i)),targetPlace:get(/LUGAR DESTINO:\s*(.*?)\s+Especificaciones:/i),
    reference:ref,created:date(s),companyCode:tel>=0?parts[tel+1]:"",company:tel>=0?parts[tel+2]:"",
    classification:emp>=2?parts[emp-2]:"",payment:get(/Elaboración: (\d+)/)+" días",risk:get(/CLASE RIESGO: \d+ (\d+)/),
    service:emp>=3?parts[emp-3]:"",hours,
    sites:center && !center.endsWith(":") ? (hours?center+": "+hours+" h":center) : "",
    responsible:ix>=0&&centerIndex===ix+8?parts[ix+6]:"",
    rate:ix>=0?money(parts[ix+1]||""):"",
    budget:money(get(/ ([\d,]+) Página 1 de/)),address:ix>=0?parts[ix+3]:"",contact:ix>=0?parts[ix+4]||"":"",
    phone:ix>=0 && /^[+()\d .-]{7,25}$/.test(parts[ix+5]||"")?parts[ix+5]:"",
    email:ix>=0?parts.slice(ix+4,ix+7).join(" ").match(/[\w.+%-]+@[\w.-]+\.[a-z]{2,}/)?.[0]||"":"",
    provider:get(/CENTRO DE TRABAJO: (.*?) [A-Z]?\d+ PRESTADOR:/),city:get(/OBSERVACIONES: (.*?) MUNICIPIO/),
    visitDate:date(get(/FECHA (?:DE )?(?:LA )?(?:VISITA|ACTIVIDAD|PROGRAMACIÓN)\s*:?\s*([\d/.-]+)/i)),
    time:clock(get(/\bHORA (?:DE )?(?:LA )?(?:VISITA|ACTIVIDAD|INICIO)\s*:?\s*(\d{1,2}(?:\s*:\s*\d\d)?(?:\s*[ap]\.?\s*m\.?)?)/i)),
    starts:date(get(/FECHA DE ENTREGA ([\d/]+)/)),ends:date(get(/ENTREGA FINAL: ([\d/]+)/)),
    transport:money(get(/VALOR TRANSPORTE: ([\d,.]+)/)),additional:money(get(/VALOR TRANSPORTE: [\d,.]+ ([\d,.]+)/)),
    travel:money(get(/VIÁTICOS: ([\d,.]+)/))};
}


// Complementa lectores específicos sin reemplazar un valor ya reconocido.
export function labeledOrder(text:string,format:Format,custom:OrderValues={}):OrderValues{
  const aliases:Record<string,string[]>={
    company:["empresa usuaria","razon social","beneficiario"],client:["empresa cliente","cliente pagador"],
    issuer:["arl","aseguradora"],nit:["nit","nit usuaria","nit empresa usuaria"],
    service:["servicio","actividad","descripcion de la actividad","tipo de servicio"],
    address:["direccion","lugar de realizacion","lugar","direccion de la actividad"],
    contact:["contacto","persona de contacto","contacto para esta actividad","nombre del contacto"],
    phone:["telefono","telefono del contacto","celular"],email:["correo","correo electronico","correo del contacto","email"],
    suggested:["profesional solicitado","facilitador solicitado","consultor asignado"],
    instructions:["observaciones","indicaciones","instrucciones"],delivery:["documentos requeridos","entregables","soportes requeridos"],
    report:["requiere informe","informe requerido"],hours:["horas autorizadas","total horas","horas","duracion"],
    budget:["valor de la orden","valor total","total cop","presupuesto"],transport:["valor transporte","transporte","valor de transporte"],
    starts:["fecha de inicio","fecha inicio","vigencia desde"],ends:["fecha de fin","fecha fin","fecha de vencimiento","vigencia hasta"],
    visitDate:["fecha de visita","fecha de la actividad","fecha programada"],time:["hora de inicio","hora inicio","horario"]
  };
  if(format!=="Seguros Bolívar")aliases.reference=["numero de orden","orden de servicio","no. orden","nro orden","numero de orden de servicio"];
  for(const [key,label] of Object.entries(custom))aliases[key]=[fold(label.replace(/\s*\*$/,""))];
  const keys=new Map(Object.entries(aliases).flatMap(([key,labels])=>labels.map(l=>[l,key] as const)));
  const labels=[...keys.keys()].filter(Boolean).sort((a,b)=>b.length-a.length).map(l=>l.replace(/[.*+?^$()|[\]\\]/g,"\\$&")).join("|");
  const source=text.normalize("NFC").replace(/[\u200b\ufeff]/g,"").replace(/：/g,":").replace(/[ \u00a0]+/g," ").trim();
  const tokens=[...fold(source).matchAll(new RegExp("(?:^|[\\s|;])("+labels+") *(?:[:=]+|\\t+) *","g"))];
  const found:OrderValues={};
  for(const [i,t] of tokens.entries()){
    const key=keys.get(t[1])!;
    if(key==="delivery"||key==="report")continue;
    const section=source.slice(t.index!+t[0].length,tokens[i+1]?.index).trim();
    let val=section.split(/[\r\n\t|]/)[0].trim();
    if(!val||/^(?:pendiente|sin informar|n\/a)$/i.test(val))continue;
    if(key==="reference"&&!/^(?=.*\d)[A-Za-z0-9_./-]+$/.test(val))continue;
    if(key==="nit"&&!/^\d[\d. -]*$/.test(val))continue;
    if(["budget","transport"].includes(key))val=money(val);
    if(["starts","ends","visitDate"].includes(key))val=date(val)||(/^\d{4}-\d\d-\d\d$/.test(val)?date(val.split("-").reverse().join("/")):"");
    if(key==="time")val=clock(val);
    if(key==="hours")val=val.match(/^(\d+(?:[.,]\d{1,2})?)\s*(?:h|horas?)?$/i)?.[1].replace(",",".")||"";
    if(key==="hours"&&+val<=0)continue;
    if(!val)continue;
    if(found[key]&&fold(found[key])!==fold(val)&&["reference","nit","company"].includes(key))throw Error("Hay varios identificadores. Importa una orden a la vez.");
    if(!found[key])found[key]=val;
  }
  return found;
}

