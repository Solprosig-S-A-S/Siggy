import React, { useEffect, useId, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import "../styles/location-picker.css";
import { hasCoordinates, MapLocation } from "../../supabase/functions/_shared/location.ts";
import { cartagenaSearchArea, describePoint, searchPlaces, type SearchArea } from "../services/placeSearchService";

type RouteEndpoint = "origin" | "destination";
interface RouteMap {
  endpoint: RouteEndpoint;
  otherPoint: MapLocation | null;
  outbound?: [number, number][];
  inbound?: [number, number][];
}
interface Props { value: MapLocation | null; onChange: (place: MapLocation | null) => void; disabled?: boolean; focusCartagena?: boolean; routeMap?: RouteMap; }

export function CoordinateLocationPicker({ value, onChange, disabled = false, focusCartagena = false, routeMap }: Props) {
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const marker = useRef<Leaflet.Marker | null>(null);
  const library = useRef<typeof Leaflet | null>(null);
  const endpoint = routeMap?.endpoint;
  const current = useRef({ value, onChange, disabled, endpoint }); current.current = { value, onChange, disabled, endpoint };
  const request = useRef<AbortController | null>(null);
  const lookup = useRef<AbortController | null>(null);
  const [searchArea, setSearchArea] = useState<SearchArea | undefined>(() => focusCartagena ? cartagenaSearchArea : undefined);
  const revision = useRef(0);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [query, setQuery] = useState("");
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
    lookup.current?.abort();
    const place: MapLocation = { latitude: Number(latitude.toFixed(7)), longitude: Number(longitude.toFixed(7)), label: "", municipality: focusCartagena ? "" : "Cartagena", source };
    if (hasCoordinates(place)) {
      if (map.current && !selection.endpoint) map.current.setView([place.latitude, place.longitude], Math.max(map.current.getZoom(), 16), { animate: false });
      selection.onChange(place);
      const controller = new AbortController();
      lookup.current = controller;
      void describePoint(place, controller.signal).then(places => {
        if (places.length > 0 && !controller.signal.aborted && !current.current.disabled && current.current.endpoint === selection.endpoint &&
          current.current.value?.latitude === place.latitude && current.current.value?.longitude === place.longitude) {
          const resolved = places[0];
          current.current.onChange({
            ...place,
            label: resolved.label || place.label,
            municipality: resolved.municipality || place.municipality
          });
        }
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
        const [west, south, east, north] = cartagenaSearchArea;
        instance.fitBounds([[south, west], [north, east]], { padding: [14, 14] });
      } else instance.fitBounds([[-4.3, -79.2], [13.5, -66.8]]);
      L.tileLayer(import.meta.env.VITE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, updateWhenIdle: true,
        attribution: import.meta.env.VITE_MAP_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
      }).on("tileerror", () => { if (!disposed) setMapError("No se pudieron cargar algunas zonas del mapa. Comprueba la conexión."); }).addTo(instance);
      if (focusCartagena) instance.on("moveend", () => {
        const bounds = instance.getBounds();
        const area: SearchArea = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
        const valid = area[0] >= -180 && area[1] >= -90 && area[2] <= 180 && area[3] <= 90;
        const center = instance.getCenter();
        const [west, south, east, north] = cartagenaSearchArea;
        const inCartagenaArea = center.lng >= west && center.lng <= east && center.lat >= south && center.lat <= north;
        // Searching for B must still cover Cartagena after the map zooms in to A.
        setSearchArea(valid && instance.getZoom() >= 7 && !(current.current.endpoint && inCartagenaArea) ? area : cartagenaSearchArea);
      });
      instance.on("click", event => choosePoint(event.latlng.lat, event.latlng.wrap().lng));
      observer = new ResizeObserver(() => instance.invalidateSize({ animate: false })); observer.observe(container.current);
      setReady(true);
    }).catch(() => { if (!disposed) setMapError("No se pudo cargar el mapa. Recarga la página e inténtalo nuevamente."); });
    return () => { disposed = true; revision.current++; request.current?.abort(); lookup.current?.abort(); observer?.disconnect(); map.current?.remove(); map.current = null; marker.current = null; library.current = null; };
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
      if (point) instance.setView([point.latitude, point.longitude], 16, { animate: false });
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
  useEffect(() => {
    lookup.current?.abort();
    request.current?.abort();
    revision.current++;
    setQuery(""); setResults([]); setActiveResult(-1); setBusy(false); setError("");
  }, [endpoint]);
  const search = async () => {
    if (debounce.current) clearTimeout(debounce.current);
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    const version = ++revision.current;
    setBusy(true); setError(""); setResults([]);
    try {
      const places = await searchPlaces(query, controller.signal, searchArea);
      if (controller.signal.aborted || version !== revision.current || current.current.disabled) return;
      if (!places.length) setError(searchArea ? "No encontramos resultados en esta zona. Mueve el mapa a la región que quieres buscar o selecciona el punto directamente." : "No se encontraron resultados.");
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
  }, [query, disabled, searchArea]);
  const selectResult = (place: MapLocation) => {
    if (current.current.disabled) return;
    lookup.current?.abort();
    request.current?.abort(); revision.current++;
    if (debounce.current) clearTimeout(debounce.current);
    if (!endpoint) map.current?.setView([place.latitude, place.longitude], 16, { animate: false });
    setBusy(false); setResults([]); setError(""); setQuery(""); setActiveResult(-1); onChange(place);
  };
  useEffect(() => {
    if (activeResult >= 0) document.getElementById(`${id}-option-${activeResult}`)?.scrollIntoView({ block: "nearest" });
  }, [activeResult]);
  return <section className="coordinate-picker" aria-label="Seleccionar ubicación real en el mapa">
    <div className="coordinate-picker-heading"><strong>{endpoint === "origin" ? "Punto de salida (A)" : endpoint === "destination" ? "Punto de llegada (B)" : "Ubicación de la actividad"}</strong><span>Selecciona el punto exacto</span></div>
    <div className="coordinate-place-search"><label htmlFor={`${id}-search`}>Buscar una dirección o lugar</label><div><input id={`${id}-search`} type="search" role="combobox" aria-autocomplete="list" aria-expanded={results.length > 0} aria-controls={`${id}-results`} aria-activedescendant={activeResult >= 0 ? `${id}-option-${activeResult}` : undefined} autoComplete="off" maxLength={200} value={query} disabled={disabled} placeholder={focusCartagena ? "Dirección o lugar en esta zona…" : "Escribe un lugar, dirección o municipio…"} onChange={event => setQuery(event.target.value)} onKeyDown={event => {
      if (event.key === "ArrowDown" && results.length) { event.preventDefault(); setActiveResult(previous => Math.min(results.length - 1, previous + 1)); }
      else if (event.key === "ArrowUp" && results.length) { event.preventDefault(); setActiveResult(previous => Math.max(0, previous - 1)); }
      else if (event.key === "Escape") { event.preventDefault(); request.current?.abort(); revision.current++; if (debounce.current) clearTimeout(debounce.current); setResults([]); setActiveResult(-1); setBusy(false); }
      else if (event.key === "Enter") { event.preventDefault(); if (activeResult >= 0 && results[activeResult]) selectResult(results[activeResult]); else if (!busy && !disabled) void search(); }
    }} /><button className="action-btn-outline" type="button" disabled={disabled || busy || query.trim().length < 3} onClick={() => { void search(); }}>{busy ? "Buscando…" : "Buscar"}</button></div></div>
    <ul id={`${id}-results`} className="coordinate-search-results" role="listbox" aria-label="Lugares encontrados" hidden={!results.length}>{results.map((place, index) => <li role="option" id={`${id}-option-${index}`} aria-selected={activeResult === index} key={`${place.latitude}:${place.longitude}:${index}`}><button type="button" disabled={disabled} onClick={() => selectResult(place)}><strong>{place.label}</strong><span>{place.latitude.toFixed(6)}, {place.longitude.toFixed(6)}</span></button></li>)}</ul>
    <div ref={container} className="coordinate-map" aria-label="Mapa interactivo OpenStreetMap. Haz clic para colocar el marcador." />
    {(mapError || error) && <p className="coordinate-error" role="alert">{error || mapError}</p>}
    <p className="coordinate-help">{endpoint === "origin" ? "Marca el lugar donde recogerá el carro." : "Selecciona el acceso exacto de la actividad. El punto de llegada se usa también para la agenda."}{focusCartagena && " Para buscar en otra región, acércate a ella en el mapa."}</p>
    {focusCartagena && value && endpoint !== "origin" && <label htmlFor={id + "-municipality"}>Municipio o localidad
      <input id={id + "-municipality"} className="input-clean" maxLength={100} disabled={disabled} value={value.municipality}
        onChange={event => { lookup.current?.abort(); onChange({ ...value, municipality: event.target.value }); }} />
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
            lookup.current?.abort();
            setBusy(false);
            onChange(null);
          }}
        >
          Quitar ubicación
        </button>
      )}
    </div>
  </section>;
}
