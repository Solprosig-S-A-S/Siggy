import React,{useEffect,useRef,useState} from "react";
import type {Map as LeafletMap} from "leaflet";
import "leaflet/dist/leaflet.css";
import {hasCoordinates} from "../../supabase/functions/_shared/location";
import {drivingDirections} from "../services/routeEstimate";
import {roadLeg,type RoadLeg} from "../../supabase/functions/_shared/roadRoute";
import {getSupabaseClient} from "../lib/supabase";
import {captureAccountGuard} from "../lib/accountStorage";
import {bogotaTime} from "../services/ludicaCalendarService";
import {cartagenaSearchCenter} from "../services/placeSearchService";
import type {Item} from "../services/workCenter";

function TravelMargin({gap}:{gap:number}){
  const [minutes,setMinutes]=useState("");
  const time=Number(minutes);
  const valid=Number.isInteger(time)&&time>0&&time<=1440;
  return <div>
    <label>Minutos en Maps <input type="number" value={minutes} min={1} max={1440} step={1}
      style={{width:88}} onChange={e=>setMinutes(e.target.value)}/></label>
    <small aria-live="polite">{!minutes?"Comparación temporal":!valid?"Escribe de 1 a 1440 minutos":
      time>gap?"Faltan "+(time-gap)+" min para llegar":time===gap?"Llegada sin margen":"Sobran "+(gap-time)+" min"}</small>
  </div>;
}

function point(row:Item){
  const e=row.event;
  const p=hasCoordinates(e)?e:e?.activity_location;
  if(!hasCoordinates(p))return null;
  return {latitude:p.latitude,longitude:p.longitude};
}
export default function WorkRoutes({rows,finance,today,open}:{rows:Item[];finance:boolean;today:string;open:(row:Item)=>void}){
  const [day,change]=useState(today);
  const [person,choose]=useState("");
  const [alert,warn]=useState("");
  const [busy,wait]=useState(false);
  const [legs,save]=useState<Record<string,RoadLeg>>({});
  const [active,focus]=useState("");
  const root=useRef<HTMLDivElement>(null);
  const onVisit=useRef(open);onVisit.current=open;
  const team=rows.filter(r=>r.area==="person");
  const visits=rows.filter(r=>r.event&&r.day===day&&(!person||r.workers?.includes(person)))
    .sort((a,b)=>Date.parse(a.event!.start_time)-Date.parse(b.event!.start_time));
  const markers=visits.map((r,i)=>({row:r,p:point(r),i}));
  const group=markers.filter(r=>r.p);
  const key=JSON.stringify(markers.map(({row,p})=>[row.key,row.title,p]));
  function legKey(index:number){
    if(index===0)return "";
    const from=visits[index-1],to=visits[index];
    return JSON.stringify([day,person,from.id,to.id,point(from),point(to)]);
  }
  const path=active && visits.some((_,i)=>active===legKey(i)) ? legs[active]?.path : undefined;
  useEffect(()=>{
    let map:LeafletMap|undefined, disposed=false,observer:ResizeObserver|undefined;
    warn("");
    void import("leaflet").then(L=>{
      if(disposed||!root.current)return;
      const instance=L.map(root.current,{scrollWheelZoom:false});
      map=instance;
      const bounds=L.latLngBounds([]);
      L.tileLayer(import.meta.env.VITE_MAP_TILE_URL||"https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
        maxZoom:19,attribution:import.meta.env.VITE_MAP_ATTRIBUTION||'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
      }).on("tileerror",()=>{if(!disposed)warn("Mapa incompleto. Revisa tu conexión.");}).addTo(instance);
      for(const {row,p,i} of group){
        if(!p)continue;
        const coords=L.latLng(p.latitude,p.longitude);
        bounds.extend(coords);
        const icon=L.divIcon({className:"wc-pin",html:String(i+1),iconSize:[28,28],iconAnchor:[14,14]});
        const target=row.key;
        L.marker(coords,{title:row.title,alt:row.title,icon}).addTo(instance).on("click",()=>{
          document.getElementById("work-route-"+target)?.focus();
        });
      }
      if(path)bounds.extend(L.polyline(path,{color:"#1563a0",weight:4}).addTo(instance).getBounds());
      if(bounds.isValid())instance.fitBounds(bounds,{padding:[32,32],maxZoom:16});
      else instance.setView([cartagenaSearchCenter.latitude,cartagenaSearchCenter.longitude],11);
      observer=new ResizeObserver(()=>instance.invalidateSize({animate:false}));observer.observe(root.current);
    }).catch(()=>{if(!disposed)warn("No se pudo abrir el mapa.");});
    return ()=>{disposed=true;observer?.disconnect();map?.remove();};
  },[key,path]);
  async function measure(a:Item,b:Item,k:string){
    const guard=captureAccountGuard();
    wait(true);warn("");
    try{
      const client=getSupabaseClient();
      if(!client)throw new Error();
      const response=await client.functions.invoke("transport-route",{body:{origin:point(a),destination:point(b),roundTrip:false}});
      guard();
      const leg=roadLeg(response.data?.outbound);
      if(response.error||!leg)throw new Error();
      save(prev=>({...prev,[k]:leg}));focus(k);
    }catch{warn("No se pudo calcular el trayecto aquí. Usa «Ver en Google Maps» para consultar el tiempo por carretera.");}
    finally{wait(false);}
  }
  return <>
    <div className="wc-actions">
      <label>Día<input disabled={busy} type="date" value={day} onChange={e=>{if(e.target.value){change(e.target.value);focus("");}}}/></label>
      <label>Equipo<select disabled={busy} value={person} onChange={e=>{choose(e.target.value);focus("");}}>
        <option value="">Toda mi agenda visible</option>
        {team.map(p=><option key={p.key} value={p.id}>{p.title}</option>)}</select></label>
    </div>
    {alert&&<p role="alert">{alert}</p>}
    <div className="wc-dual">
      <div><div ref={root} style={{height:"min(52vh,480px)",borderRadius:12}} aria-label="Actividades en el mapa"/>
        <small>{group.length} de {visits.length} actividades con coordenadas · Hora de Cartagena</small>
        {finance&&<small>Elige una persona para comparar el tiempo entre sus actividades con la duración estimada por carretera. No incluye tráfico en vivo.</small>}
      </div>
      <div>{!visits.length&&<p>Sin actividades para esta selección.</p>}
        {visits.map((row,i)=>{
          const e=row.event!, prev=visits[i-1];
          const a=prev&&point(prev),b=point(row);
          const gap=prev?Math.floor((Date.parse(e.start_time)-Date.parse(prev.event!.end_time))/60000):0;
          const k=legKey(i);
          const leg=legs[k];
          return <React.Fragment key={row.key}>
            {person&&prev&&<div className="wc-actions">
              {gap<0?<span className="wc-tag">Cruce de horario</span>:<span>Margen · {gap} min</span>}
              {a&&b&&(a.latitude!==b.latitude||a.longitude!==b.longitude)&&
                <a target="_blank" rel="noopener noreferrer" href={drivingDirections(a,b)}>Ver en Google Maps ↗</a>}
              {finance&&a&&b&&(a.latitude!==b.latitude||a.longitude!==b.longitude)&&
                <button disabled={busy} onClick={()=>leg?focus(k):void measure(prev,row,k)}>{leg?"Ver recorrido":"Calcular trayecto"}</button>}
              {gap>=0 && a&&b&&!leg&&(a.latitude!==b.latitude||a.longitude!==b.longitude)&&<TravelMargin key={k} gap={gap}/>}
              {leg&&<span className={leg.durationSeconds>gap*60?"wc-tag":""}>{(leg.distanceMeters/1000).toFixed(1)} km · {Math.ceil(leg.durationSeconds/60)} min {leg.durationSeconds>gap*60?"· Tiempo insuficiente":""}</span>}
            </div>}
            <div className="wc-card">
              <button className="wc-link" id={"work-route-"+row.key} onClick={()=>onVisit.current(row)}>{i+1} · {bogotaTime(e.start_time)} – {bogotaTime(e.end_time)} · {row.title}</button>
              <small>{row.subtitle}</small>{!b&&<span className="wc-tag">Sin coordenadas</span>}
            </div>
          </React.Fragment>;
        })}
      </div>
    </div>
  </>;
}
