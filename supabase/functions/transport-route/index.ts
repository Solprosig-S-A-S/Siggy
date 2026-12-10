import { AccessError, requireAccess } from "../_shared/authorization.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { readRequestText } from "../_shared/requestBody.ts";
import { fetchRoadLeg, readRoadRouteRequest } from "../_shared/roadRoute.ts";

Deno.serve(async req => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== "POST") return jsonResponse({ message: "Método no permitido." }, 405);
  try {
    await requireAccess(req, ["admin_operaciones", "gerencia_general"]);
    const raw = await readRequestText(req, 2_048).then(text => JSON.parse(text)).catch(() => null);
    const route = readRoadRouteRequest(raw);
    if (!route) return jsonResponse({ message: "Selecciona dos puntos distintos en el mapa." }, 400);
    const provider = Deno.env.get("OSRM_ROUTING_URL")?.trim();
    if (!provider) return jsonResponse({ message: "El servicio de rutas de SIGGY todavía no está configurado." }, 503);
    const { origin, destination, roundTrip } = route;
    const [outbound, inbound] = await Promise.all([
      fetchRoadLeg(provider, origin, destination).catch(() => undefined),
      roundTrip ? fetchRoadLeg(provider, destination, origin).catch(() => undefined) : undefined,
    ]);
    if (!outbound && !inbound) throw new Error("No se encontró una ruta por carretera.");
    return jsonResponse({ outbound, inbound });
  } catch (error) {
    if (error instanceof AccessError) return jsonResponse({ message: error.message }, error.status);
    return jsonResponse({ message: "No se pudo obtener la ruta por carretera. Revisa los puntos o introduce la distancia verificada." }, 502);
  }
});
