import * as X from "xlsx";
import { bindFormula, columnName, displayFormula, linkedModules } from "./moduleCellFormula";
import { calculateModule,validateModules, type TechnicalModule, type ModuleField } from "../../supabase/functions/_shared/technicalModules";
import type { TechnicalWorkspace } from "../../supabase/functions/_shared/technicalWorkflow";

type Entry={v:string;f?:string;kind:ModuleField["kind"];error?:boolean};
export type SourceSheet={name:string; rows:(Entry|null)[][]; header:number; first:number; truncated:boolean};
export const fold=(s:string)=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," ").trim();
export function readBook(bytes:ArrayBuffer) {
  if(!bytes.byteLength || bytes.byteLength>12*1024*1024)throw new Error("El libro debe pesar hasta 12 MB.");
  const signature=new Uint8Array(bytes);
  if(!((signature[0]===80 && signature[1]===75) || (signature[0]===208 && signature[1]===207)))throw new Error("Selecciona un Excel sin contraseña.");
  const book=X.read(bytes,{type:"array",sheetRows:650,cellFormula:true,cellNF:true,cellHTML:false,cellDates:false});
  const result:SourceSheet[]=[];
  let total=0;
  book.SheetNames.forEach((name,k)=>{
    const sheet=book.Sheets[name];
    if(!sheet?.["!ref"] || book.Workbook?.Sheets?.[k]?.Hidden)return;
    const range=X.utils.decode_range(sheet["!ref"]);
    const last=X.utils.decode_range(sheet["!fullref"] || sheet["!ref"]).e;
    const rows:SourceSheet["rows"]=[];
    let header=0,score=-1;
    for(let r=0;r<=Math.min(range.e.r,649);r++){
      const values:SourceSheet["rows"][number]=[];
      for(let c=0;c<=Math.min(range.e.c,63);c++){
        const cell=sheet[X.utils.encode_cell({r,c})] as X.CellObject|undefined;
        if(!cell || (cell.v==null && !cell.f)){values.push(null);continue;}
        if(++total>120000)throw new Error("Selecciona un libro con menos de 120.000 celdas.");
        let v=String(cell.v??"");
        let kind:Entry["kind"]=cell.t==="n"?"number":cell.t==="b"?"check":"text";
        if(cell.t==="n" && X.SSF.is_date(String(cell.z??""))) {
          const d=X.SSF.parse_date_code(Number(cell.v),{date1904:!!book.Workbook?.WBProps?.date1904});
          if(d && d.y>1900 && d.H===0 && d.M===0 && d.S===0) {
            v=[d.y,String(d.m).padStart(2,"0"),String(d.d).padStart(2,"0")].join("-");kind="date";
          } else {kind="text";v=cell.w||v;}
        } else if(kind==="number" && /\$|COP/i.test(String(cell.z)))kind="money";
        if(kind==="check")v=cell.v?"1":"0";
        if(cell.t==="e")v=cell.w||"#ERROR";
        values.push({v,kind,f:cell.f,error:cell.t==="e"});
      }
      rows.push(values);
      const captions=values.filter(x=>x && x.kind==="text" && !x.f && x.v.trim() && x.v.length<80);
      const points=captions.length+captions.filter(x=>/actividad|fecha|horas|hallazgo|accion|pago|tarifa|mes|proceso|empresa|entregable|resultado|requisito|avance|asesor|estado|consultor|observacion/.test(fold(x!.v))).length*3;
      if(r<50 && points>score){score=points;header=r;}
    }
    if(rows.length)result.push({name,rows,header,first:range.s.c,truncated:last.r>649 || last.c>63});
  });
  if(!result.length)throw new Error("El libro no contiene hojas visibles con datos.");
  return result;
}
export type ExcelPick={sheet:SourceSheet; header:number; start:number; end:number; first:number; last:number; title:string; restricted:boolean};
export function pickSheet(sheet:SourceSheet,restricted:boolean):ExcelPick{
  const header=sheet.header;
  let last=sheet.first,end=header;
  sheet.rows.forEach((r,i)=>r.forEach((v,j)=>{if(i>=header && (v?.v||v?.f)){last=Math.max(last,j);end=i;}}));
  return {sheet,header,first:sheet.first,last,start:header+1,end,title:sheet.name.trim(),restricted};
}
const intl:Record<string,string>={SUM:"SUMA",AVERAGE:"PROMEDIO",IF:"SI",ROUND:"REDONDEAR",SUMIF:"SUMAR.SI",COUNTIF:"CONTAR.SI",XLOOKUP:"BUSCARX"};
export function convertSheets(picks:ExcelPick[]) {
  const warnings:string[]=[];
  const models:TechnicalModule[]=picks.map(p=>{
    const {sheet,header,start,end,first,last}=p;
    if(![header,start,end,first,last].every(Number.isInteger) || header<0 || start<=header || end<start || end>=sheet.rows.length || first<0 || last>=sheet.rows[header].length || last<first || last-first>=32 || end-start>=500)
      throw new Error("Elige encabezado y datos válidos, hasta 500 filas y 32 columnas por cuadro.");
    const source=sheet.rows.slice(start,end+1);
    const used=new Set<string>();
    const fields=sheet.rows[header].slice(first,last+1).map((cell,j):ModuleField=>{
      const base=(cell?.v.replace(/[\[\]\r\n]/g," ").trim()||"Columna "+columnName(first+j)).slice(0,64);
      let name=base,n=1;
      while(used.has(fold(name)))name=base+" "+(++n);
      used.add(fold(name));
      const entries=source.map(row=>row[first+j]).filter((v):v is Entry=>!!v && !!(v.v||v.f));
      const kind=entries.length && entries.every(v=>v.kind==="number"||v.kind==="money"||v.f&&!v.v) ?
        (entries.some(v=>v.kind==="money")?"money":"number") : entries.length && entries.every(v=>v.kind===entries[0].kind)?entries[0].kind:"text";
      return {id:crypto.randomUUID(),name,kind,summary:kind==="money"||kind==="number"&&/hora|importe|cantidad|total|costo|pago/i.test(name)?"sum":"none"};
    });
    const rows=source.map((r,i)=>{
      const cells:Record<string,string>={};
      fields.forEach((f,j)=>{
        const item=r[first+j];
        if(item?.error)warnings.push(sheet.name+" · "+X.utils.encode_cell({r:start+i,c:first+j})+" contiene un error de Excel.");
        if(item?.v)cells[f.id]=item.v;
      });
      return {id:crypto.randomUUID(),cells};
    });
    return {title:p.title.trim(),description:"Importado de Excel · "+sheet.name,id:crypto.randomUUID(),version:1,restricted:p.restricted,fields,rows};
  });
  const fallbacks:{m:TechnicalModule; i:number; key:string; text:string; coord:string}[]=[];
  models.forEach((m,k)=>{
    const p=picks[k], tables=linkedModules(m,models);
    m.rows.forEach((row,i)=>m.fields.forEach((field,j)=>{
      const item=p.sheet.rows[p.start+i][p.first+j];
      if(!item?.f)return;
      const coord=p.sheet.name+" · "+X.utils.encode_cell({r:p.start+i,c:p.first+j});
      try {
        if(!["number","money"].includes(field.kind) || /[\[\]#]/.test(item.f))throw new Error();
        const expr=item.f.replace(/_xlfn\./ig,"").replace(/\b([A-Z]+)(?=\()/gi,(s)=>intl[s.toUpperCase()]||s)
          .replace(/((?:'(?:[^']|'')+'|[\w.]+)!)(\$?[A-Z]{1,3}\$?\d+):(\$?[A-Z]{1,3}\$?\d+)\b(?!\!)/gi,"$1$2:$1$3")
          .replace(/,/g,";").replace(/(?:(?:'((?:[^']|'')+)'|([\w.]+))!)?(\$?)([A-Z]{1,3})(\$?)(\d+)\b/gi,
            (_,quoted,simple,col,a,fixed,b)=>{
              const name=quoted?.replace(/''/g,"'")||simple;
              const idx=name?picks.findIndex(x=>x.sheet.name.toLowerCase()===name.toLowerCase()):k;
              const pick=picks[idx], index=tables.indexOf(models[idx]);
              if(!pick || index<0)throw new Error();
              const c=X.utils.decode_col(a.toUpperCase())-pick.first,r=Number(b)-pick.start;
              if(!models[idx].fields[c]||!models[idx].rows[r-1])throw new Error();
              return (index?"M"+index+"!":"")+col+columnName(c)+fixed+r;
            });
        if(/\b[A-Z_][A-Z0-9_.]*\s*\(/i.test(expr.replace(/\b(SI|SUMA|PROMEDIO|SUMAR\.SI|CONTAR\.SI|BUSCARX|MAX|MIN|ABS|REDONDEAR)\s*\(/gi,"(")))throw new Error();
        const formula=bindFormula(expr,tables);
        (row.formulas??={})[field.id]=formula;
        fallbacks.push({m,i,key:field.id,text:item.v,coord});
        delete row.cells[field.id];
      }catch{warnings.push(coord+(item.v?" se importará como valor fijo.":" no tiene resultado guardado y quedará vacía."));}
    }));
  });
  try{validateModules(models);}
  catch(e){
    if(!fallbacks.length)throw e;
    for(const {m,i,key,text,coord} of fallbacks) {
      delete m.rows[i].formulas![key];m.rows[i].cells[key]=text;
      warnings.push(coord+(text?" se importará como valor fijo.":" quedará vacía.")+" "+(e as Error).message);
    }
    validateModules(models);
  }
  return {models,warnings};
}

export function exportBook(data:TechnicalWorkspace){
  const book=X.utils.book_new();
  const used=new Set<string>();
  function unique(title:string){
    let name=title.replace(/[:\\/?*\[\]']/g," ").trim().slice(0,31)||"Hoja";
    const base=name.slice(0,25);
    let n=1;
    while(used.has(name.toLowerCase()))name=base+" "+(++n);
    used.add(name.toLowerCase());return name;
  }
  function append(name:string,rows:(string|number|undefined|null|boolean)[][]){
    const sheet=X.utils.aoa_to_sheet(rows);
    sheet["!cols"]=rows[0].map((_,i)=>({wch:Math.max(15,Math.min(48,...rows.slice(0,80).map(r=>String(r[i]??"").length+3)))}));
    if(rows.length>1)sheet["!autofilter"]={ref:sheet["!ref"]!};
    X.utils.book_append_sheet(book,sheet,name);
    return sheet;
  }
  const orders=new Map(data.orders.map(o=>[o.id,o.reference]));
  const tasks=new Map(data.activities.map(a=>[a.id,a]));
  const people=new Map(data.assignments.map(a=>[a.id,a]));
  append(unique("003 Cronograma"),[["Actividad","PROCESO","Requisito","Hallazgo","Acción","Entregables","Horas plan","Fecha programada","Fecha de entrega","Orden","Estado"],
    ...data.activities.map(a=>[a.title,a.processes,a.requirement,a.finding,a.action,a.deliverables,a.plannedHours,a.scheduledDate,a.dueDate,orders.get(a.orderId||""),a.status==="cancelled"?"Cancelada":"Planeada"])]);
  append(unique("011 Gestión"),[["Actividad","Consultor","Horas","Tarifa COP","Inicio","Fin","Observaciones"],...data.assignments.map(a=>
    [tasks.get(a.activityId)?.title,a.personName,a.hours,a.hourlyPay,a.start,a.end,a.notes])]);
  append(unique("004 Semanal"),[["Fecha","Consultor","Actividad","Horas ejecutadas","Horas reconocidas","Resultados","Revisión"],
    ...data.executions.map(e=>[e.date,people.get(e.assignmentId)?.personName,tasks.get(people.get(e.assignmentId)?.activityId||"")?.title,e.actualHours,e.recognizedHours,e.result,e.review])]);
  append(unique("005 Avance"),[["Mes","Actividad","Horas plan","Horas aprobadas","Avance verificado","Recomendaciones"],
    ...data.activities.map(a=>[a.month,a.title,a.plannedHours,data.executions.filter(e=>people.get(e.assignmentId)?.activityId===a.id && e.review==="approved" && e.outcome!=="cancelled").reduce((s,e)=>s+(e.recognizedHours??0),0),a.verifiedProgress,a.recommendations])]);
  const control=append(unique("009 Control"),[["Mes","Recurso autorizado","Imprevistos","Gastos fijos","Adicional pagado","Salidas pagadas","Saldo de caja","Estado"],
    ...data.periods.map(p=>{
      const paid=data.finance.filter(f=>f.month===p.month && f.status==="paid");
      return [p.month,p.approved?p.authorizedAmount:null,p.reserveAmount,p.fixedCosts,
        paid.reduce((s,f)=>s+(f.type==="additional_resource"?f.amount:0),0),
        paid.reduce((s,f)=>s+(["consultant_payment","expense"].includes(f.type)?f.amount:0),0),null,p.approved?"Aprobado":"Proyección"];
    })]);
  data.periods.forEach((p,i)=>{
    const n=i+2;
    control["G"+n]={t:"n",v:(control["B"+n]?.v??0)+control["E"+n].v-control["F"+n].v,f:"B"+n+"+E"+n+"-F"+n};
  });
  const models=data.projectData?.modules??[];
  const titles=new Map(models.map(m=>[m.id,unique(m.title)]));
  const language=Object.fromEntries(Object.entries(intl).map(([a,b])=>[b,a]));
  models.forEach(m=>{
    const tables=linkedModules(m,models);
    const {values}=calculateModule(m.fields,m.rows,m,models);
    const sheet=append(titles.get(m.id)!,[m.fields.map(f=>f.name),...m.rows.map((row,i)=>m.fields.map(f=>
      f.kind==="check"?row.cells[f.id]==="1":values[i].get(f.id)??row.cells[f.id]??""))]);
    m.rows.forEach((row,i)=>m.fields.forEach((f,j)=>{
      const formula=row.formulas?.[f.id];
      let text=formula?displayFormula(formula,tables):f.formula;
      const addr=columnName(j)+(i+2);
      if(f.kind==="money"||f.currency)sheet[addr].z='"COP" #,##0.00';
      if(!text)return;
      if(formula)text=text.replace(/(M\d+!)(\$?[A-Z]+\$?\d+):\1/g,"$1$2:").replace(/(?:M(\d+)!)?(\$?[A-Z]{1,2}\$?)(\d+)/g,(_,n,a,b)=>
        (n?"'"+titles.get(tables[Number(n)].id)+"'!":"")+a+(Number(b)+1));
      else text=text.replace(/\[([^\]]+)\]/g,(_,name)=>columnName(m.fields.findIndex(field=>field.name.trim().toLowerCase()===name.trim().toLowerCase()))+(i+2));
      text=text.replace(/^=/,"").replace(/\b([A-Z.]+)(?=\()/gi,s=>language[s.toUpperCase()]||s)
        .replace(/(\d),(\d)/g,"$1.$2").replace(/;/g,",").replace(/\bXLOOKUP\(/gi,"_xlfn.XLOOKUP(");
      const result=values[i].get(f.id);
      if(!/RANGO\(|#REF/.test(text))sheet[addr]={t:"n",v:result??undefined,f:text,z:sheet[addr].z};
    }));
  });
  return X.write(book,{bookType:"xlsx",type:"array",compression:true}) as ArrayBuffer;
}
