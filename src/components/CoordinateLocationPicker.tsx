import React, { useEffect, useId, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import "../styles/location-picker.css";
import { hasCoordinates, MapLocation } from "../../supabase/functions/_shared/location.ts";
import { cartagenaSearchArea, cartagenaSearchCenter, describePoint, orderPlaceHints, searchPlaces } from "../services/placeSearchService";

type RouteEndpoint = "origin" | "destination";
interface RouteMap {
  endpoint: RouteEndpoint;
  otherPoint: MapLocation | null;
  onOtherChange: (place: MapLocation) => void;
  selectEndpoint: (endpoint: RouteEndpoint) => void;
  destinationLocked: boolean;
  summary: React.ReactNode;
  outbound?: [number, number][];
  inbound?: [number, number][];
}
interface Props { suggestedAddress?: string; value: MapLocation | null; onChange: (place: MapLocation | null) => void; disabled?: boolean; focusCartagena?: boolean; routeMap?: RouteMap; }

export function CoordinateLocationPicker({ suggestedAddress="", value, onChange, disabled = false, focusCartagena = false, routeMap }: Props) {
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const marker = useRef<Leaflet.Marker | null>(null);
  const library = useRef<typeof Leaflet | null>(null);
  const endpoint = routeMap?.endpoint;
  const current = useRef({ value, onChange, disabled, endpoint, routeMap }); current.current = { value, onChange, disabled, endpoint, routeMap };
  const request = useRef<AbortController | null>(null);
  const lookups = useRef<Partial<Record<RouteEndpoint, AbortController>>>({});
  const cancelLookup = () => lookups.current[current.current.endpoint ?? "destination"]?.abort();
  const searchArea = focusCartagena ? cartagenaSearchArea : undefined;
  const revision = useRef(0);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [initial,fallback]=orderPlaceHints(suggestedAddress);
  const [zoneOnly,setZoneOnly]=useState(false);
  const [query, setQueryText] = useState("");
  const [typing, setTyping] = useState(false);
  const setQuery = (text: string) => { setQueryText(text); setTyping(false); };
  const [results, setResults] = useState<MapLocation[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mapError, setMapError] = useState("");
  const [ready, setReady] = useState(false);
  const [activeResult, setActiveResult] = useState(-1);
  const choosePoint = (latitude: number, longitude: number, source: MapLocation["source"] = "map") => {
    const selection = current.current;
    if (selection.disabled) return;
    request.current?.abort(); revision.current++; setBusy(false); setError(""); setResults([]); setQuery(""); setActiveResult(-1);
    cancelLookup();
    const place: MapLocation = { latitude: Number(latitude.toFixed(7)), longitude: Number(longitude.toFixed(7)), label: "", municipality: focusCartagena ? "" : "Cartagena", source };
    if (hasCoordinates(place)) {
      if (map.current && !selection.endpoint) map.current.setView([place.latitude, place.longitude], Math.max(map.current.getZoom(), 16), { animate: false });
      selection.onChange(place);
      const controller = new AbortController();
      const key = selection.endpoint ?? "destination";
      lookups.current[key] = controller;
      // Cada marcador resuelve su dirección aunque ya se esté editando el otro.
      if (selection.routeMap && !selection.routeMap.otherPoint && !selection.routeMap.destinationLocked) {
        selection.routeMap.selectEndpoint(key === "origin" ? "destination" : "origin");
      }
      void describePoint(place, controller.signal).then(places => {
        const latest = current.current;
        const active = latest.endpoint === selection.endpoint;
        const point = active ? latest.value : latest.routeMap?.otherPoint;
        if (!places.length || controller.signal.aborted || latest.disabled ||
            (key === "destination" && latest.routeMap?.destinationLocked) ||
            point?.latitude !== place.latitude || point.longitude !== place.longitude) return;
        const resolved = places[0];
        const update = active ? latest.onChange : latest.routeMap?.onOtherChange;
        update?.({ ...place, label: resolved.label || place.label, municipality: resolved.municipality || place.municipality });
      }).catch(() => {
        // Fallback retain
      });
    }
  };
  useEffect(() => {
    let disposed = false;
    let observer: ResizeObserver | null = null;
    void import("leaflet").then(L => {
      if (disposed || !container.current) return;
      library.current = L;
      const instance = L.map(container.current, { scrollWheelZoom: false, zoomControl: true });
      map.current = instance;
      // A general Colombia viewport is not a selected venue and is never persisted.
      if (focusCartagena) {
        instance.setView([cartagenaSearchCenter.latitude, cartagenaSearchCenter.longitude], 11);
      } else instance.fitBounds([[-4.3, -79.2], [13.5, -66.8]]);
      L.tileLayer(import.meta.env.VITE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, updateWhenIdle: true,
        attribution: import.meta.env.VITE_MAP_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
      }).on("tileerror", () => { if (!disposed) setMapError("No se pudieron cargar algunas zonas del mapa. Comprueba la conexión."); }).addTo(instance);
      instance.on("click", event => choosePoint(event.latlng.lat, event.latlng.wrap().lng));
      observer = new ResizeObserver(() => instance.invalidateSize({ animate: false })); observer.observe(container.current);
      setReady(true);
    }).catch(() => { if (!disposed) setMapError("No se pudo cargar el mapa. Recarga la página e inténtalo nuevamente."); });
    return () => { disposed = true; revision.current++; request.current?.abort(); Object.values(lookups.current).forEach(controller => controller.abort()); observer?.disconnect(); map.current?.remove(); map.current = null; marker.current = null; library.current = null; };
  }, [focusCartagena]);
  useEffect(() => {
    const L = library.current, instance = map.current;
    if (!L || !instance || !ready || endpoint) return;
    if (!value || !hasCoordinates(value)) { marker.current?.remove(); marker.current = null; return; }
    const point: Leaflet.LatLngExpression = [value.latitude, value.longitude];
    if (!marker.current) {
      const pin = L.divIcon({ className: "siggy-location-pin", html: '<span aria-hidden="true"></span>', iconSize: [30, 38], iconAnchor: [15, 37] });
      marker.current = L.marker(point, { icon: pin, draggable: !disabled, title: "Ubicación de la actividad", keyboard: true }).addTo(instance);
      marker.current.on("dragend", () => { const pos = marker.current!.getLatLng(); choosePoint(pos.lat, pos.wrap().lng); });
    } else marker.current.setLatLng(point);
    if (disabled) marker.current.dragging?.disable(); else marker.current.dragging?.enable();
    instance.setView(point, Math.max(instance.getZoom(), 16), { animate: false });
  }, [ready, value?.latitude, value?.longitude, disabled, endpoint]);
  const otherPoint = routeMap?.otherPoint;
  const origin = endpoint === "origin" ? value : otherPoint;
  const destination = endpoint === "destination" ? value : otherPoint;
  useEffect(() => {
    const L = library.current, instance = map.current;
    if (!L || !instance || !ready || !endpoint) return;
    const pins = L.layerGroup().addTo(instance);
    for (const [key, point, title, letter] of [
      ["origin", origin, "Salida", "A"],
      ["destination", destination, "Llegada", "B"],
    ] as const) {
      if (!point || !hasCoordinates(point)) continue;
      const draggable = key === endpoint && !disabled;
      const icon = L.divIcon({ className: `siggy-route-pin siggy-route-pin--${key}`, html: letter, iconSize: [28, 28], iconAnchor: [14, 14] });
      const pin = L.marker([point.latitude, point.longitude], { icon, title, alt: title, draggable, keyboard: false }).addTo(pins);
      pin.on("dragend", () => { const pos = pin.getLatLng(); choosePoint(pos.lat, pos.wrap().lng); });
    }
    return () => { pins.remove(); };
  }, [ready, endpoint, disabled, origin?.latitude, origin?.longitude, destination?.latitude, destination?.longitude]);
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready || !current.current.endpoint) return;
    if (origin && destination) instance.fitBounds([[origin.latitude, origin.longitude], [destination.latitude, destination.longitude]], { padding: [34, 34], maxZoom: 16, animate: false });
    else {
      const point = origin ?? destination;
      if (point) instance.setView([point.latitude, point.longitude], 12, { animate: false });
    }
  }, [ready, origin?.latitude, origin?.longitude, destination?.latitude, destination?.longitude]);
  const outbound = routeMap?.outbound, inbound = routeMap?.inbound;
  useEffect(() => {
    const L = library.current, instance = map.current;
    if (!L || !instance || !ready || (!outbound && !inbound)) return;
    const lines = L.featureGroup().addTo(instance);
    if (outbound) L.polyline(outbound, { color: "#245790", weight: 5, interactive: false }).addTo(lines);
    if (inbound) L.polyline(inbound, { color: "#983869", weight: 4, dashArray: "7 8", interactive: false }).addTo(lines);
    instance.fitBounds(lines.getBounds(), { padding: [34, 34], maxZoom: 16, animate: false });
    return () => { lines.remove(); };
  }, [ready, outbound, inbound]);
  React.useLayoutEffect(() => {
    request.current?.abort();
    revision.current++;
    setQuery(!endpoint&&!current.current.value?(initial??""):""); setResults([]); setActiveResult(-1); setBusy(false); setError("");
  }, [endpoint,initial]);
  const automatic=!!initial&&!typing&&query===initial&&!endpoint&&!value;
  const preview=automatic?results[0]:undefined;
  useEffect(()=>{
    const L=library.current,instance=map.current;
    if(!ready||!L||!instance||!preview||disabled)return;
    const point:Leaflet.LatLngTuple=[preview.latitude,preview.longitude];
    instance.setView(point,zoneOnly?13:16,{animate:false});
    const hint=L.circleMarker(point,{radius:11,color:"#075e75",weight:3,fillColor:"#34d5cd",fillOpacity:0.5,interactive:false}).addTo(instance);
    return ()=>{hint.remove()};
  },[ready,preview,zoneOnly,disabled]);
  const search = async () => {
    if (debounce.current) clearTimeout(debounce.current);
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    const version = ++revision.current;
    setBusy(true); setError(""); setResults([]);
    try {
      let places = await searchPlaces(query, controller.signal, searchArea);
      const useZone=automatic&&!places.length&&!!fallback;
      if(useZone&&!controller.signal.aborted)places=await searchPlaces(fallback!,controller.signal,searchArea);
      if (controller.signal.aborted || version !== revision.current || current.current.disabled) return;
      setZoneOnly(useZone||/^(?:Turbaco|Arjona|Turbana|Cartagena|Mamonal|Centro)$/i.test(query.trim()));
      if (!places.length) setError(searchArea ? "No encontramos resultados en Cartagena y alrededores. Prueba con otra dirección o marca el punto en el mapa." : "No se encontraron resultados.");
      else setResults(places);
    } catch (error) { if (!controller.signal.aborted && version === revision.current) setError(error instanceof Error ? error.message : "No se pudo buscar el lugar."); }
    finally { if (version === revision.current) setBusy(false); }
  };
  useEffect(() => {
    request.current?.abort(); revision.current++;
    setBusy(false); setResults([]); setError(""); setActiveResult(-1);
    if (disabled || query.trim().length < 3) return;
    debounce.current = setTimeout(() => { void search(); }, 700);
    return () => { if (debounce.current) clearTimeout(debounce.current); };
  }, [query, disabled, searchArea, automatic, fallback]);
  const selectResult = (place: MapLocation) => {
    if (current.current.disabled) return;
    cancelLookup();
    request.current?.abort(); revision.current++;
    if (debounce.current) clearTimeout(debounce.current);
    if (!endpoint) map.current?.setView([place.latitude, place.longitude], 16, { animate: false });
    setBusy(false); setResults([]); setError(""); setQuery(""); setActiveResult(-1); onChange(place);
    if (routeMap && !otherPoint && !routeMap.destinationLocked) routeMap.selectEndpoint(endpoint === "origin" ? "destination" : "origin");
  };
  useEffect(() => {
    if (activeResult >= 0) document.getElementById(`${id}-option-${activeResult}`)?.scrollIntoView({ block: "nearest" });
  }, [activeResult]);
  function searchField(key?: RouteEndpoint) {
    const active = key === endpoint;
    const point = key === "origin" ? origin : destination;
    const label = key === "origin" ? "Salida" : key === "destination" ? "Llegada · lugar de la actividad" : "Buscar una dirección o lugar";
    const selected = point ? point.label || [point.latitude.toFixed(5), point.longitude.toFixed(5)].join(", ") : "";
    const inputId = id + "-" + (key ?? "search");
    return <div className="coordinate-place-search" data-point={key} data-active={active}>
      <label htmlFor={inputId}>{label}</label>
      <div>
        <input id={inputId} type="search" role="combobox" autoComplete="off" maxLength={200}
          aria-autocomplete="list" aria-expanded={active && results.length > 0 && (!preview||activeResult>=0)} aria-controls={id + "-results"}
          aria-activedescendant={active && activeResult >= 0 ? id + "-option-" + activeResult : undefined}
          value={key && (!active || !typing) ? selected : query}
          disabled={disabled || (key === "destination" && routeMap?.destinationLocked)}
          placeholder={key ? "Busca o marca en el mapa" : focusCartagena ? "Dirección o lugar en esta zona…" : "Escribe un lugar, dirección o municipio…"}
          onFocus={event => {
            if (key) { routeMap?.selectEndpoint(key); event.currentTarget.select(); }
          }}
          onChange={event => { setQueryText(event.target.value); setTyping(true); }}
          onKeyDown={event => {
            if (event.key === "ArrowDown" && results.length) { event.preventDefault(); setActiveResult(previous => Math.min(results.length - 1, previous + 1)); }
            else if (event.key === "ArrowUp" && results.length) { event.preventDefault(); setActiveResult(previous => Math.max(0, previous - 1)); }
            else if (event.key === "Escape") { if (routeMap) setQuery(""); event.preventDefault(); request.current?.abort(); revision.current++; if (debounce.current) clearTimeout(debounce.current); setResults([]); setActiveResult(-1); setBusy(false); }
            else if (event.key === "Enter") { event.preventDefault(); if (routeMap && results.length === 1) selectResult(results[0]); else if (activeResult >= 0 && results[activeResult]) selectResult(results[activeResult]); else if (!busy && !disabled) void search(); }
          }} />
        {!key && <button className="action-btn-outline" type="button" disabled={disabled || busy || query.trim().length < 3}
          onClick={() => { void search(); }}>{busy ? "Buscando…" : "Buscar"}</button>}
      </div>
    </div>;
  }
  return <section className="coordinate-picker" aria-label="Seleccionar ubicación real en el mapa">
    {routeMap ? <div className="transport-route-endpoints">
      {searchField("origin")}{searchField("destination")}
    </div> : <>
      <div className="coordinate-picker-heading"><strong>Ubicación de la actividad</strong>{!initial&&<span>Selecciona el punto exacto</span>}</div>
      {searchField()}
    </>}
    {preview&&<div className="order-map-hint" role="status">
      <strong>{zoneOnly?"Zona aproximada":"Ubicación sugerida"}</strong>
      <span>{preview.label}</span>
      <button className="action-btn-outline" type="button" disabled={disabled} onClick={()=>selectResult(preview)}>Usar este punto</button>
      {results.length>1&&<button type="button" disabled={disabled} onClick={()=>setActiveResult(activeResult<0?0:-1)}>{activeResult<0?"Ver alternativas":"Ocultar alternativas"}</button>}
      <small>También puedes marcar la entrada en el mapa.</small>
    </div>}
    <ul id={`${id}-results`} className="coordinate-search-results" role="listbox" aria-label="Lugares encontrados" hidden={!results.length||!!preview&&activeResult<0}>{results.map((place, index) => <li role="option" id={`${id}-option-${index}`} aria-selected={activeResult === index} key={`${place.latitude}:${place.longitude}:${index}`}><button type="button" disabled={disabled} onClick={() => selectResult(place)}><strong>{place.label}</strong><span>{place.latitude.toFixed(6)}, {place.longitude.toFixed(6)}</span></button></li>)}</ul>
    {routeMap && (typing ? <small role="status">
      {busy ? "Buscando…" : "Elige un resultado, marca el punto en el mapa o pulsa Esc para cancelar."}
    </small> : routeMap.summary)}
    <div ref={container} className="coordinate-map" aria-label="Mapa interactivo OpenStreetMap. Haz clic para colocar el marcador." />
    {(mapError || error) && <p className="coordinate-error" role="alert">{error || mapError}</p>}
    {focusCartagena && value && hasCoordinates(value) &&
      (value.longitude<cartagenaSearchArea[0] || value.longitude>cartagenaSearchArea[2] ||
       value.latitude<cartagenaSearchArea[1] || value.latitude>cartagenaSearchArea[3]) &&
      <p role="alert" className="coordinate-error">Punto fuera de Cartagena y alrededores. Verifica la dirección antes de asignar.</p>}
    {!preview&&<p className="coordinate-help">{endpoint
      ? "Haz clic en el mapa para cambiar " + (endpoint === "origin" ? "la salida (A)." : "la llegada (B).")
      : "Selecciona el acceso exacto de la actividad. El punto de llegada se usa también para la agenda."}
      {focusCartagena && " Búsqueda en Cartagena y alrededores."}</p>}
    {focusCartagena && value && endpoint !== "origin" && <label htmlFor={id + "-municipality"}>Municipio o localidad
      <input id={id + "-municipality"} className="input-clean" maxLength={100} disabled={disabled} value={value.municipality}
        onChange={event => { cancelLookup(); onChange({ ...value, municipality: event.target.value }); }} />
    </label>}
    <div className="coordinate-actions">
      <button className="action-btn-outline" type="button" disabled={disabled || busy} onClick={() => {
        if (!navigator.geolocation) { setError("El navegador no permite consultar la ubicación actual."); return; }
        const version = ++revision.current; request.current?.abort(); setBusy(true); setError("");
        navigator.geolocation.getCurrentPosition(position => { if (version === revision.current) choosePoint(position.coords.latitude, position.coords.longitude, "device"); }, () => { if (version === revision.current) { setBusy(false); setError("No se pudo obtener la ubicación del dispositivo. Selecciona el punto en el mapa."); } }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
      }}>
        Usar mi ubicación
      </button>
      {value && (
        <button
          className="action-btn-outline"
          type="button"
          style={{ color: "#b91c1c", borderColor: "#fca5a5" }}
          disabled={disabled || busy}
          onClick={() => {
            revision.current++;
            request.current?.abort();
            cancelLookup();
            setBusy(false); setQuery(""); setResults([]);
            onChange(null);
          }}
        >
          {endpoint === "origin" ? "Quitar salida" : endpoint === "destination" ? "Quitar llegada" : "Quitar ubicación"}
        </button>
      )}
    </div>
  </section>;
}
