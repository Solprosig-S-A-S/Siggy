import React, { useEffect, useId, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import "../styles/location-picker.css";
import { hasCoordinates, MapLocation, openStreetMapUrl } from "../../supabase/functions/_shared/location.ts";
import { describePoint, searchPlaces } from "../services/placeSearchService";

interface Props { value: MapLocation | null; onChange: (place: MapLocation | null) => void; disabled?: boolean; }

export function CoordinateLocationPicker({ value, onChange, disabled = false }: Props) {
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const marker = useRef<Leaflet.Marker | null>(null);
  const library = useRef<typeof Leaflet | null>(null);
  const current = useRef({ value, onChange, disabled }); current.current = { value, onChange, disabled };
  const request = useRef<AbortController | null>(null);
  const revision = useRef(0);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MapLocation[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mapError, setMapError] = useState("");
  const [ready, setReady] = useState(false);
  const [coordinates, setCoordinates] = useState("");
  const [activeResult, setActiveResult] = useState(-1);
  const choosePoint = (latitude: number, longitude: number, source: MapLocation["source"] = "map") => {
    if (current.current.disabled) return;
    request.current?.abort(); revision.current++; setBusy(false); setError(""); setResults([]); setQuery(""); setActiveResult(-1);
    const place: MapLocation = { latitude: Number(latitude.toFixed(7)), longitude: Number(longitude.toFixed(7)), label: "", municipality: "", source };
    if (hasCoordinates(place)) {
      if (map.current) map.current.setView([place.latitude, place.longitude], Math.max(map.current.getZoom(), 16), { animate: false });
      current.current.onChange(place);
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
      instance.fitBounds([[-4.3, -79.2], [13.5, -66.8]]);
      L.tileLayer(import.meta.env.VITE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, updateWhenIdle: true,
        attribution: import.meta.env.VITE_MAP_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
      }).on("tileerror", () => { if (!disposed) setMapError("No se pudieron cargar algunas zonas del mapa. Comprueba la conexión."); }).addTo(instance);
      instance.on("click", event => choosePoint(event.latlng.lat, event.latlng.wrap().lng));
      observer = new ResizeObserver(() => instance.invalidateSize({ animate: false })); observer.observe(container.current);
      setReady(true);
    }).catch(() => { if (!disposed) setMapError("No se pudo cargar el mapa. Recarga la página e inténtalo nuevamente."); });
    return () => { disposed = true; revision.current++; request.current?.abort(); observer?.disconnect(); map.current?.remove(); map.current = null; marker.current = null; library.current = null; };
  }, []);
  useEffect(() => {
    const L = library.current, instance = map.current;
    if (!L || !instance || !ready) return;
    if (!value || !hasCoordinates(value)) { marker.current?.remove(); marker.current = null; setCoordinates(""); return; }
    const point: Leaflet.LatLngExpression = [value.latitude, value.longitude];
    setCoordinates(`${value.latitude}, ${value.longitude}`);
    if (!marker.current) {
      const pin = L.divIcon({ className: "siggy-location-pin", html: '<span aria-hidden="true"></span>', iconSize: [30, 38], iconAnchor: [15, 37] });
      marker.current = L.marker(point, { icon: pin, draggable: !disabled, title: "Ubicación de la actividad", keyboard: true }).addTo(instance);
      marker.current.on("dragend", () => { const pos = marker.current!.getLatLng(); choosePoint(pos.lat, pos.wrap().lng); });
    } else marker.current.setLatLng(point);
    if (disabled) marker.current.dragging?.disable(); else marker.current.dragging?.enable();
    instance.setView(point, Math.max(instance.getZoom(), 16), { animate: false });
  }, [ready, value?.latitude, value?.longitude, disabled]);
  const search = async (reverse = false) => {
    if (debounce.current) clearTimeout(debounce.current);
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    const version = ++revision.current;
    setBusy(true); setError(""); setResults([]);
    try {
      const places = reverse && value ? await describePoint(value, controller.signal) : await searchPlaces(query, controller.signal);
      if (controller.signal.aborted || version !== revision.current || current.current.disabled) return;
      if (!places.length) { setError("No se encontraron resultados. Acerca el mapa y selecciona el punto exacto."); return; }
      if (reverse && value) {
        // Reverse lookup describes nearby map data; it must never move the selected point.
        onChange({ ...value, label: places[0].label, municipality: places[0].municipality });
      } else setResults(places);
    } catch (error) { if (!controller.signal.aborted && version === revision.current) setError(error instanceof Error ? error.message : "No se pudo buscar el lugar."); }
    finally { if (version === revision.current) setBusy(false); }
  };
  useEffect(() => {
    request.current?.abort(); revision.current++;
    setBusy(false); setResults([]); setError(""); setActiveResult(-1);
    if (disabled || query.trim().length < 3) return;
    debounce.current = setTimeout(() => { void search(); }, 700);
    return () => { if (debounce.current) clearTimeout(debounce.current); };
  }, [query, disabled]);
  const selectResult = (place: MapLocation) => {
    if (current.current.disabled) return;
    request.current?.abort(); revision.current++;
    if (debounce.current) clearTimeout(debounce.current);
    map.current?.setView([place.latitude, place.longitude], 16, { animate: false });
    setBusy(false); setResults([]); setError(""); setActiveResult(-1); onChange(place);
  };
  useEffect(() => {
    if (activeResult >= 0) document.getElementById(`${id}-option-${activeResult}`)?.scrollIntoView({ block: "nearest" });
  }, [activeResult]);
  const applyCoordinates = () => {
    const parts = coordinates.trim().split(/[,;\s]+/).filter(Boolean).map(Number);
    if (parts.length !== 2 || !hasCoordinates({ latitude: parts[0], longitude: parts[1] })) { setError("Indica latitud entre −90 y 90 y longitud entre −180 y 180, separadas por coma."); return; }
    choosePoint(parts[0], parts[1]);
  };
  return <section className="coordinate-picker" aria-label="Seleccionar ubicación real en el mapa">
    <div className="coordinate-picker-heading"><strong>Ubicación de la actividad</strong><span>Selecciona el punto exacto</span></div>
    <div className="coordinate-place-search"><label htmlFor={`${id}-search`}>Buscar una dirección o lugar</label><div><input id={`${id}-search`} type="search" role="combobox" aria-autocomplete="list" aria-expanded={results.length > 0} aria-controls={`${id}-results`} aria-activedescendant={activeResult >= 0 ? `${id}-option-${activeResult}` : undefined} autoComplete="off" maxLength={200} value={query} disabled={disabled} placeholder="Escribe un lugar, dirección o municipio…" onChange={event => setQuery(event.target.value)} onKeyDown={event => {
      if (event.key === "ArrowDown" && results.length) { event.preventDefault(); setActiveResult(previous => Math.min(results.length - 1, previous + 1)); }
      else if (event.key === "ArrowUp" && results.length) { event.preventDefault(); setActiveResult(previous => Math.max(0, previous - 1)); }
      else if (event.key === "Escape") { event.preventDefault(); request.current?.abort(); revision.current++; if (debounce.current) clearTimeout(debounce.current); setResults([]); setActiveResult(-1); setBusy(false); }
      else if (event.key === "Enter") { event.preventDefault(); if (activeResult >= 0 && results[activeResult]) selectResult(results[activeResult]); else if (!busy && !disabled) void search(); }
    }} /><button className="action-btn-outline" type="button" disabled={disabled || busy || query.trim().length < 3} onClick={() => { void search(); }}>{busy ? "Buscando…" : "Buscar"}</button></div></div>
    <ul id={`${id}-results`} className="coordinate-search-results" role="listbox" aria-label="Lugares encontrados" hidden={!results.length}>{results.map((place, index) => <li role="option" id={`${id}-option-${index}`} aria-selected={activeResult === index} key={`${place.latitude}:${place.longitude}:${index}`}><button type="button" disabled={disabled} onClick={() => selectResult(place)}><strong>{place.label}</strong><span>{place.latitude.toFixed(6)}, {place.longitude.toFixed(6)}</span></button></li>)}</ul>
    <div ref={container} className="coordinate-map" aria-label="Mapa interactivo OpenStreetMap. Haz clic para colocar el marcador." />
    {(mapError || error) && <p className="coordinate-error" role="alert">{error || mapError}</p>}
    <p className="coordinate-help">Haz clic en el mapa o arrastra el marcador hasta el acceso del lugar. El punto seleccionado se conservará en el calendario.</p>
    <div className="coordinate-actions"><button className="action-btn-outline" type="button" disabled={disabled || busy} onClick={() => {
      if (!navigator.geolocation) { setError("El navegador no permite consultar la ubicación actual."); return; }
      const version = ++revision.current; request.current?.abort(); setBusy(true); setError("");
      navigator.geolocation.getCurrentPosition(position => { if (version === revision.current) choosePoint(position.coords.latitude, position.coords.longitude, "device"); }, () => { if (version === revision.current) { setBusy(false); setError("No se pudo obtener la ubicación del dispositivo. Selecciona el punto en el mapa."); } }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
    }}>Usar mi ubicación</button>{value && <><button className="action-btn-outline" type="button" disabled={disabled || busy} onClick={() => { void search(true); }}>Consultar dirección del punto</button><a href={openStreetMapUrl(value)} target="_blank" rel="noopener noreferrer">Abrir en OpenStreetMap ↗</a></>}</div>
    <label className="coordinate-input" htmlFor={`${id}-coordinates`}>Coordenadas · latitud, longitud<div><input id={`${id}-coordinates`} inputMode="decimal" value={coordinates} disabled={disabled} placeholder="Pega las coordenadas de un punto" onChange={event => setCoordinates(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); applyCoordinates(); } }} /><button className="action-btn-outline" type="button" disabled={disabled} onClick={applyCoordinates}>Ver punto</button></div></label>
    {value ? <div className="coordinate-selection"><p><strong>Punto seleccionado:</strong> {value.latitude.toFixed(7)}, {value.longitude.toFixed(7)}</p><label htmlFor={`${id}-label`}>Nombre del lugar o dirección de acceso<input id={`${id}-label`} disabled={disabled || busy} maxLength={255} value={value.label} placeholder="Confirma el nombre o la entrada del lugar" onChange={event => onChange({ ...value, label: event.target.value })} /></label><label htmlFor={`${id}-municipality`}>Municipio para coordinar el transporte<input id={`${id}-municipality`} disabled={disabled || busy} maxLength={100} value={value.municipality} placeholder="Municipio de la actividad" onChange={event => onChange({ ...value, municipality: event.target.value })} /></label><button className="coordinate-clear" type="button" disabled={disabled} onClick={() => { revision.current++; request.current?.abort(); setBusy(false); onChange(null); }}>Quitar ubicación</button></div> : <p className="coordinate-empty">Todavía no hay un lugar seleccionado.</p>}
    <small className="coordinate-attribution">Mapa © OpenStreetMap · Búsqueda Photon. La dirección consultada es una referencia cercana; las coordenadas conservan el punto que elegiste.</small>
  </section>;
}
