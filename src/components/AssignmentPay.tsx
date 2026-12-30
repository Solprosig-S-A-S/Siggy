import {calculateCartagenaRoundTripTransport} from "../services/cartagenaTransportCalculator";
import type {MapLocation} from "../../supabase/functions/_shared/location";
import React from "react";
import "./AssignmentPay.css";

export type PayDraft={rate?:string;travel?:string};
export const moneyCOP=(n:number)=>"$ "+Math.round(n).toLocaleString("es-CO");
export function assignmentPay(draft:PayDraft={},base?:number|null){
  const rate=draft.rate===undefined?base??null:draft.rate===""?null:Number(draft.rate);
  const travel=draft.travel?Number(draft.travel):null;
  const invalid=[rate,travel].some(n=>n!=null&&(!Number.isFinite(n)||n<0||n>1e12))||
    (travel!=null&&!Number.isInteger(travel));
  return {rate,travel,invalid};
}

export function AssignmentPay({minutes,base,value={},onChange,name,disabled,place,address}:{
  place?:MapLocation|null;address?:string;
  minutes:number;base?:number|null;value?:PayDraft;onChange:(v:PayDraft)=>void;name:string;disabled?:boolean;
}){
  const {rate,travel,invalid}=assignmentPay(value,base);
  const fare=place||address?calculateCartagenaRoundTripTransport(place,{destinoNombre:place?undefined:address}):null;
  const fees=rate==null?null:Math.round(minutes*rate/60);
  return <div className="assignment-pay" role="group" aria-label={"Pago de "+name}>
    <label>Hora (COP)
      <input type="number" min={0} max={1e12} step="any" placeholder="Por definir" disabled={disabled}
        value={value.rate??base??""} onChange={e=>onChange({...value,rate:e.target.value})}/>
    </label>
    <label>Transporte (COP)
      <input type="number" min={0} max={1e12} step={1} placeholder="Por definir" disabled={disabled}
        value={value.travel??""} onChange={e=>onChange({...value,travel:e.target.value})}/>
    </label>
    {fare&&fare.distanceOneWayKm<=80&&travel==null&&<button type="button" className="fare-hint" disabled={disabled}
      title={fare.referenceNote} onClick={()=>onChange({...value,travel:String(fare.totalRoundTrip)})}>
      Usar estimado desde Alto Bosque · Ida y vuelta {moneyCOP(fare.totalRoundTrip)}
    </button>}
    <output aria-live="polite">{invalid?"Revisa los valores":fees==null?"Tarifa pendiente":travel==null?"Honorarios "+moneyCOP(fees):"Total previsto "+moneyCOP(fees+travel)}</output>
  </div>
}
