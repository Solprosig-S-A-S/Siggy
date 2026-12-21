import { useRef, useState } from "react";
import { appStorage, captureAccountGuard } from "../../lib/accountStorage";
import { technicalSimulation } from "../../lib/technicalSimulationMode";

export interface GridSettings {
  styles:Record<string,{tone?:string;align?:"left"|"center"|"right";under?:number;merge?:string[]}>;
  widths:Record<string,number>;
  heights:Record<string,number>;
  locks:string[];
  frozen:string;
  auto:boolean;
}
export const gridDefaults:GridSettings = {styles:{},widths:{}, heights:{}, locks:[], frozen:"", auto:true};
export type GridPreferences = ReturnType<typeof useSheetPreferences<GridSettings>>;
type Checks<T> = { [K in keyof T]?: (value:T[K])=>boolean };
export function validOptions(values:object) {
  return !!values && typeof values==="object" && !Array.isArray(values);
}
function dimensions(sizes:Record<string,number>, min:number, max:number) {
  return validOptions(sizes) && Object.values(sizes).every(n=>Number.isFinite(n) && n>=min && n<=max);
}
export const gridChecks:Checks<GridSettings>={
  styles:styles=>validOptions(styles)&&Object.values(styles).every(s=>validOptions(s)&&
    (!s.tone||typeof s.tone==="string"&&/^#[a-f0-9]{6}$/i.test(s.tone))&&
    (!s.align||["left","center","right"].includes(s.align))&&(!s.merge||Array.isArray(s.merge))&&
    (s.under===undefined||Number.isFinite(s.under))),
  widths: sizes=>dimensions(sizes,150,720),
  heights: sizes=>dimensions(sizes,34,340),
  locks: entries=>Array.isArray(entries) && entries.every(k=>typeof k==="string" && k.includes("/")),
};

// Personal visual options and voluntary locks are scoped like the board.
export function useSheetPreferences<T extends object>(name:string, initial:T, checks:Checks<T>={}) {
  const key = (technicalSimulation ? "practice:" : "")+"sheet-options:v1:"+name;
  const [guard] = useState(()=>captureAccountGuard());
  const saved = useRef<string|null>(null);
  const [loaded] = useState(()=>{
    const value={...initial};
    let damaged=false;
    try {
      const raw = appStorage.getItem(key);
      if (raw!==null) {
        const data = JSON.parse(raw);
        if (!validOptions(data)) throw new Error();
        for(const field of Object.keys(initial) as (keyof T)[]) {
          if(!Object.hasOwn(data,field)) continue;
          const item=data[field];
          if(item==null || typeof item!==typeof initial[field] || checks[field]?.(item)===false)
            damaged=true;
          else value[field]=item;
        }
        if(!damaged) saved.current = raw;
      }
    } catch { damaged=true; }
    return {value,damaged};
  });
  const [value,set]=useState<T>(loaded.value);
  const [warning,warn]=useState(loaded.damaged ?
    "No se pudieron recuperar todas las preferencias. Se conservaron las legibles. Revisa los ajustes de este navegador." : "");
  function update(patch:Partial<T>) {
    try {
      guard();
      if (appStorage.getItem(key) !== saved.current) throw new Error();
      const next = {...value,...patch};
      const json = JSON.stringify(next);
      appStorage.setItem(key,json);
      saved.current = json;
      set(next);
      warn("");
      return true;
    } catch {
      warn("No se guardó la preferencia. Revisa el espacio del navegador o recarga si editaste en otra pestaña.");
      return false;
    }
  }
  return {value,update,warning,damaged:loaded.damaged};
}
