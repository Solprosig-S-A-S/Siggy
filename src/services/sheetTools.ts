import {
  calculateModule, calculateModuleChange, validateModules, moduleLimits, formatModuleDecimal,
  type TechnicalModule, type ModuleRow, type ModuleField, type CellFormula,
} from "../../supabase/functions/_shared/technicalModules";
import { changeFormula, writable, address } from "./moduleCellFormula";

export type Point = { i:number; j:number };
export type Block = { start:Point; end:Point };
export function bounds({start, end}:Block) {
  return { top:Math.min(start.i,end.i), bottom:Math.max(start.i,end.i),
    left:Math.min(start.j,end.j), right:Math.max(start.j,end.j) };
}
export function coordinates(block:Block) {
  const {top,bottom,left,right} = bounds(block);
  const points:Point[] = [];
  for (let i=top;i<=bottom;i++) for (let j=left;j<=right;j++) points.push({i,j});
  return points;
}
export function splitQuantity(total:number, count:number, decimals:number) {
  const scale = 10 ** decimals;
  const rounded=Number(formatModuleDecimal(total,decimals));
  if (rounded!==total) throw new Error("Usa como máximo "+decimals+" decimales para repartir este valor.");
  const units = Math.round(rounded*scale);
  if (!Number.isSafeInteger(units) || !Number.isInteger(count) || count < 1 || count > moduleLimits.rows * moduleLimits.fields)
    throw new Error("Revisa el importe y el número de celdas.");
  const base = Math.trunc(units/count);
  const remainder = units % count;
  return Array.from({length:count},(_,i) => (base + (i < Math.abs(remainder) ? Math.sign(remainder) : 0))/scale);
}

export function affectedResults(model:TechnicalModule,rows:ModuleRow[],modules:TechnicalModule[]) {
  const all=[model,...modules.filter(m=>m.id!==model.id && m.restricted===model.restricted)];
  const next=[{...model,rows},...all.slice(1)];
  const affected=new Set([model.id]);
  const downstream=new Map<string,Set<string>>();
  for(const table of all)for(const row of table.rows)for(const formula of Object.values(row.formulas??{}))
    for(const ref of formula.refs)if(ref.module) {
      if(!downstream.has(ref.module))downstream.set(ref.module,new Set());
      downstream.get(ref.module)!.add(table.id);
    }
  for(const id of affected)for(const linked of downstream.get(id)??[])affected.add(linked);
  const changes:string[]=[];
  for(const table of all) {
    if(!affected.has(table.id)) continue;
    const before=calculateModule(table.fields,table.rows,table,all);
    const after=calculateModule(table.fields,table===model?rows:table.rows,table,next);
    table.rows.forEach((row,i)=>table.fields.forEach((field,j)=>{
      if(field.kind!=="formula" && !row.formulas?.[field.id])return;
      const a=before.values[i].get(field.id),b=after.values[i].get(field.id);
      if(a!==b)changes.push(table.title+" · "+address(i,j)+" · "+(a??"—")+" → "+(b??"—"));
    }));
  }
  return changes;
}

export function fillBlock(model:TechnicalModule, modules:TechnicalModule[], block:Block, mode:"clear"|"fill"|"split"|"series", total?:number) {
  const points = coordinates(block);
  const {i:origin,j} = block.start;
  const field = model.fields[j];
  const source = model.rows[origin];
  const formula = source.formulas?.[field.id];
  if ((mode === "fill"||mode==="series") && (field.kind === "formula" || j !== block.end.j || origin === block.end.i))
    throw new Error("Extiende el valor o la fórmula por la misma columna.");
  const sequence=(offset:number)=>{
    const v=source.cells[field.id]?.trim()??"";
    if(formula || !v) throw new Error("Empieza con una fecha, un número o un texto con consecutivo.");
    if(field.kind==="date" && Number.isFinite(Date.parse(v)))return new Date(Date.parse(v)+offset*86400000).toISOString().slice(0,10);
    if(writable(model,j))return formatModuleDecimal(Number(v.replace(",","."))+offset,8);
    const match=/^(.*?)(\d+)$/.exec(v);
    if(!match||field.kind!=="text")throw new Error("Usa texto con consecutivo, por ejemplo Fila 01.");
    const next=Number(match[2])+offset;
    if(!Number.isSafeInteger(next)||next<0)throw new Error("Revisa el consecutivo.");
    return match[1]+String(next).padStart(match[2].length,"0");
  };
  const parts = mode === "split" ? splitQuantity(total!,points.length,
    points.some(p=>model.fields[p.j].kind === "money") ? 2 : 8) : [];
  const rows = model.rows.slice();
  for (const [index,p] of points.entries()) {
    const f = model.fields[p.j];
    if (f.kind === "formula" || (mode === "split" && !writable(model,p.j)))
      throw new Error("Selecciona destinos editables compatibles con la operación.");
    if ((mode === "fill"||mode==="series") && p.i === origin) continue;
    const original = rows[p.i];
    const row = rows[p.i] === model.rows[p.i]
      ? { ...original, cells:{...original.cells}, formulas:{...original.formulas} }
      : original;
    if (mode === "fill" && formula) {
      const refs = formula.refs.map(ref => {
        if (ref.module || ref.fixedRow) return ref;
        const i = model.rows.findIndex(r=>r.id === ref.row);
        const next = model.rows[i+p.i-origin];
        if (i<0 || !next) throw new Error("La fórmula quedaría fuera de la tabla en "+address(p.i,p.j)+".");
        return {...ref,row:next.id};
      });
      row.formulas![f.id] = {...formula,refs};
      delete row.cells[f.id];
    } else {
      if (mode === "split" && row.formulas?.[f.id]) throw new Error("El reparto sobrescribiría una fórmula.");
      if (row.formulas) delete row.formulas[f.id];
      row.cells[f.id] = mode === "series" ? sequence(p.i-origin) : mode === "clear" ? "" : mode === "split" ? formatModuleDecimal(parts[index],8) : source.cells[field.id] ?? "";
    }
    rows[p.i] = row;
  }
  const result = calculateModuleChange({...model,rows},modules);
  return {rows,values:result.values};
}

export function cellKey(row:ModuleRow, field:ModuleField) { return row.id+"/"+field.id; }
export function checkLocks(before:TechnicalModule, after:TechnicalModule, locks:string[]) {
  if (!locks.length) return;
  const index = (m:TechnicalModule) => ({
    rows:new Map(m.rows.map(r=>[r.id,r])), fields:new Map(m.fields.map(f=>[f.id,f])),
  });
  const a = index(before), b = index(after);
  for (const key of locks) {
    const [row, field] = key.split("/");
    const previous = a.rows.get(row), next = b.rows.get(row);
    const f = a.fields.get(field), g = b.fields.get(field);
    if (!previous || !f) continue;
    if (!next || !g || f.kind !== g.kind || f.formula !== g.formula ||
      (previous.cells[field] ?? "") !== (next.cells[field] ?? "") ||
      JSON.stringify(previous.formulas?.[field]) !== JSON.stringify(next.formulas?.[field]))
      throw new Error("Desbloquea la celda protegida de «"+f.name+"» antes de modificarla.");
  }
}

export function restoreCell(model:TechnicalModule, modules:TechnicalModule[], i:number, j:number,
  snapshot:{value:string;formula?:CellFormula}) {
  const rows = changeFormula(model,i,j,snapshot.formula,snapshot.value);
  calculateModuleChange({...model,rows},modules);
  return rows;
}

// Templates store schema and formulas only. Remap every ID both when capturing
// and when inserting. Links to a table outside the selection must be explicit.
export function emptyTables(models:TechnicalModule[],finance:boolean,restore=false) {
  if (!models.length || models.length>40) throw new Error("Selecciona entre 1 y 40 módulos.");
  if (!finance && models.some(m=>m.restricted)) throw new Error("Esta plantilla requiere acceso financiero.");
  validateModules(models);
  const keys = new Map(models.map(m=>[m.id,{
    id:crypto.randomUUID(),fields:new Map(m.fields.map(f=>[f.id,crypto.randomUUID()])),
    rows:new Map(m.rows.map(r=>[r.id,crypto.randomUUID()])),
  }]));
  const tables:TechnicalModule[] = models.map(m=>{
    const ids=keys.get(m.id)!;
    const fields=m.fields.map(f=>({...f,id:ids.fields.get(f.id)!}));
    const rows=m.rows.map(row=>{
      const formulas:Record<string,CellFormula>={};
      for(const [field,formula] of Object.entries(row.formulas ?? {})) {
        formulas[ids.fields.get(field)!]={expression:formula.expression,refs:formula.refs.map(ref=>{
          const link=ref.module ? keys.get(ref.module)! : ids;
          return {...ref,row:link.rows.get(ref.row)!,field:link.fields.get(ref.field)!,...(ref.module ? {module:link.id} : {})};
        })};
      }
      const cells=restore?Object.fromEntries(Object.entries(row.cells).map(([id,v])=>[ids.fields.get(id)!,v])):{};
      return {id:ids.rows.get(row.id)!,cells,...(Object.keys(formulas).length ? {formulas} : {})};
    });
    const annotations=restore && m.annotations && Object.fromEntries(Object.entries(m.annotations).map(([key,meta])=>{
      const [r,f]=key.split("/");
      return [ids.rows.get(r)+"/"+ids.fields.get(f),meta];
    }));
    return {id:ids.id,title:restore?m.title.slice(0,85)+" · recuperado":m.title,description:restore?m.description:"",restricted:m.restricted,version:1,fields,rows,
      ...(annotations?{annotations}:{})};
  });
  validateModules(tables);
  return tables;
}
export function insertionOrder(tables:TechnicalModule[]) {
  const remaining = new Set(tables.map(m=>m.id)), out:TechnicalModule[]=[];
  while (remaining.size) {
    const next=tables.find(m=>remaining.has(m.id) && !m.rows.some(r=>Object.values(r.formulas ?? {}).some(f=>
      f.refs.some(ref=>ref.module && remaining.has(ref.module)))));
    if (!next) throw new Error("Las tablas se necesitan entre sí. Separa sus referencias antes de usarlas como plantilla.");
    remaining.delete(next.id);
    out.push(next);
  }
  return out;
}
export function starterTable(type:"project"|"single"|"weekly") {
  const field=(name:string,kind:ModuleField["kind"],formula?:string):ModuleField=>({
    id:crypto.randomUUID(),name,kind,summary:["money","number","formula"].includes(kind)?"sum":"none",
    ...(formula ? {formula,currency:true} : {}),
  });
  const fields = [field(type==="single"?"Orden":"Actividad","text"),field("Responsable","text"),
    field(type==="weekly"?"Semana":"Fecha","date"),field("Horas","number"),field("Tarifa","money"),
    field("Costo","formula","[Horas] * [Tarifa]"),field("Completado","check")];
  return { id:crypto.randomUUID(), version:1, title:type==="project"?"Plan de proyecto":type==="single"?"Órdenes de servicio":"Seguimiento semanal",
    description:"",restricted:false,fields,rows:Array.from({length:5},()=>({id:crypto.randomUUID(),cells:{}})) } satisfies TechnicalModule;
}

// The assistant may only propose a blank schema. No model-supplied IDs, records,
// access changes or executable code enter the workbook.
export function suggestedTable(raw:unknown):TechnicalModule {
  const proposal=raw as {titulo?:string;columnas?:{nombre:string;tipo:ModuleField["kind"];formula?:string}[]};
  if(!proposal || typeof proposal.titulo!=="string" || !Array.isArray(proposal.columnas) ||
     !proposal.columnas.length || proposal.columnas.length>moduleLimits.fields)
    throw new Error("La propuesta requiere un título y columnas válidas.");
  const fields:ModuleField[]=proposal.columnas.map(c=>{
    if(!c || typeof c.nombre!=="string" || !["text","money","number","formula","date","check"].includes(c.tipo))
      throw new Error("La IA propuso una columna no admitida.");
    return {id:crypto.randomUUID(),name:c.nombre.trim(),kind:c.tipo,
      summary:["money","number"].includes(c.tipo)?"sum":"none",...(c.tipo==="formula"?{formula:c.formula} : {})};
  });
  const result={...starterTable("weekly"),title:proposal.titulo.trim(),fields};
  validateModules([result]);
  return result;
}
