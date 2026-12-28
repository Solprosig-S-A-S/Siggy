const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const esbuild = require("esbuild");
const React = require("react");

// Exercise application code without using real credentials, network requests, or browser state.
let testKey = "gemini-test-key-only";
const cache = new Map();
function load(relative) {
  const filename = path.resolve(relative);
  if (cache.has(filename)) return cache.get(filename).exports;
  const compiled = new Module(filename);
  compiled.paths = Module._nodeModulePaths(process.cwd());
  cache.set(filename, compiled);
  const nativeRequire = compiled.require.bind(compiled);
  compiled.require = (name) => {
    if (name.endsWith("/lib/supabase")) return {
      getRuntimeConfig: () => ({ geminiApiKey: testKey, supabaseUrl: "https://example.supabase.co", supabaseAnonKey: "anon-key" }),
      getSupabaseClient: () => testKey ? ({ auth: { getSession: async () => ({ data: { session: { access_token: "test-jwt" } } }) } }) : null,
      formatCOPCurrency: (value) => String(value),
    };
    if (name.endsWith("/knowledgeIngestService")) return { getLocalKnowledgeBase: () => [] };
    if (name.startsWith(".")) {
      const resolved = path.resolve(path.dirname(filename), name);
      if (fs.existsSync(resolved) && /\.tsx?$/.test(resolved)) return load(resolved);
      for (const extension of [".ts", ".tsx"]) if (fs.existsSync(resolved + extension)) return load(resolved + extension);
    }
    return nativeRequire(name);
  };
  compiled._compile(esbuild.transformSync(fs.readFileSync(filename, "utf8"), { loader: filename.endsWith("tsx") ? "tsx" : "ts", format: "cjs" }).code, filename);
  return compiled.exports;
}
const { durationFromText, adjustQuoteHours, experienceMinutes } = load("src/lib/activityDuration.ts");
assert.equal(durationFromText("45 minutos"), .75);
assert.equal(durationFromText("Taller de 1 hora y 15 minutos"), 1.25);
assert.equal(durationFromText("1h30min"), 1.5);
assert.equal(durationFromText("2,5 horas"), 2.5);
assert.equal(durationFromText("1 hora y media"), 1.5);
assert.equal(durationFromText("2500 minutos"), null);
assert.equal(durationFromText("Actividad a las 14:30"), null);
assert.equal(adjustQuoteHours(.75, 30), 1.25);
assert.equal(adjustQuoteHours(1.25, -30), .75);
assert.equal(adjustQuoteHours(.5, -30), .5);
assert.equal(adjustQuoteHours(40, 30), 40);
assert.equal(experienceMinutes({ duracion_sugerida_min:45, duracion_minutos:60 }),45);
assert.equal(experienceMinutes({}),null);
const { knownClient, previousDeparture } = load("src/lib/knownClient.ts");
{
  const site = {latitude:10.4,longitude:-75.52,source:"map",municipality:"Cartagena",label:"A"};
  const other = {...site,latitude:10.41,label:"B"};
  const row = { empresa_nombre:"Empresa de prueba", empresa_nit:"123.456-7",contacto_email:"contacto@example.test",activity_location:site };
  assert.equal(knownClient([row],"","1234567").name,row.empresa_nombre);
  assert.equal(knownClient([row,{...row,empresa_nit:"987"}],row.empresa_nombre,""),null);
  assert.equal(knownClient([row,{...row,activity_location:other}],row.empresa_nombre,"").location,undefined);
  assert.equal(knownClient([row,{...row,contacto_email:"otro@example.test"}],"",row.empresa_nit).email,undefined);
  const route = {...row,propuesta_economica_payload:{matriz_presupuesto:{clientAmount:null,reviewed:true,rows:[{
    id:"r",description:"Trayecto",kind:"transporte",unitCost:15000,quantity:1,estimate:false,group:"",shift:"",level:"",category:"",
    transportOrigin:other,transportDestination:"10.4000000,-75.5200000"
  }]}}};
  assert.deepEqual(previousDeparture([route],"1234567",site),other);
  assert.equal(previousDeparture([route],"1234567",other),undefined);
  assert.equal(previousDeparture([route],"987",site),undefined);
}
function find(node, predicate) {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) { for (const child of node) { const match = find(child, predicate); if (match) return match; } return null; }
  return predicate(node) ? node : find(node.props?.children, predicate);
}

function checkTransportBudget() {
  const { estimateUrbanCarFare, budgetTransportCost, canUseOfficialTaxiRoute, isCartagenaMunicipality, isMamonalRoute, cartagenaTransportRates, transportBudgetTotals, officialTaxiFare } = load("src/services/transportEstimate.ts");
  const { calculateCartagenaRoundTripTransport, matchAltoBosqueDestination } = load("src/services/cartagenaTransportCalculator.ts");
  const { transportDestinationKey } = load("supabase/functions/_shared/location.ts");
  const { hasConfirmedQuotationBudget, personnelUnitCost, quotationDurationHours } = load("supabase/functions/_shared/quotationBudgetGate.ts");
  const { readRoadRouteRequest, readOsrmLeg, roadLeg, roadRouteUrl } = load("supabase/functions/_shared/roadRoute.ts");
  const { invalidateMovedTransport, readQuoteBudget, newBudgetRow, newBudgetStaff, repriceBudgetStaff, budgetCosts } = load("src/services/quoteBudget.ts");
  const departure = { latitude: 10.4, longitude: -75.49 };
  const destination = { latitude: 10.42, longitude: -75.55 };
  assert.equal(estimateUrbanCarFare(0, 12), null);
  assert.equal(estimateUrbanCarFare(2, 8), 15_000);
  assert.equal(estimateUrbanCarFare(8, 20), 25_000);
  assert.equal(estimateUrbanCarFare(8, 45), 35_000);
  assert.equal(estimateUrbanCarFare(5, 20), 15_000);
  assert.equal(estimateUrbanCarFare(5.001, 20), 25_000);
  assert.equal(estimateUrbanCarFare(5, 20.001), 25_000);
  assert.equal(estimateUrbanCarFare(10.001, 35), 35_000);
  assert.equal(estimateUrbanCarFare(20, 60.001), null);
  assert.equal(estimateUrbanCarFare(21, 60), null);
  assert.equal(cartagenaTransportRates.urbano.perRide * 2, 50_000);
  assert.equal(cartagenaTransportRates.mamonal.perRide * 2, 100_000);
  assert.equal(budgetTransportCost(18_200, 24_100, 3_050), 45_350);
  assert.equal(budgetTransportCost(18_200, 0, 0), 18_200);
  const perDay = cartagenaTransportRates.urbano.perRide * 2 + 2500;
  const transportTotals = transportBudgetTotals(perDay, 3, 2);
  assert.deepEqual(transportTotals, { unitCost: 157500, total: 315000 });
  assert.equal(transportBudgetTotals(perDay, 0, 2), null);
  assert.equal(transportBudgetTotals(perDay, 1.5, 2), null);
  assert.equal(transportBudgetTotals(perDay, 100000, 100000), null);
  assert.equal(matchAltoBosqueDestination("Mamonal")?.tarifaIda, 35000);
  assert.equal(matchAltoBosqueDestination("Portería Mamonal km 3")?.tarifaVuelta, 35000);
  assert.equal(matchAltoBosqueDestination("Centro Comercial Mamonal Plaza, Cartagena"), null);
  assert.equal(matchAltoBosqueDestination("Aeropuerto Rafael Núñez, Crespo, Cartagena"), null);
  assert.equal(matchAltoBosqueDestination("Manzanillo, Cartagena"), null);
  assert.equal(matchAltoBosqueDestination("Manzanillo del Mar, Cartagena")?.tarifaIda, 40000);
  assert.equal(matchAltoBosqueDestination("Manzanillo El Bosque, Cartagena")?.tarifaIda, 18000);
  assert.equal(officialTaxiFare("centroMamonal", false), 47300);
  assert.equal(officialTaxiFare("terminalMamonal", true), 52700);
  assert.equal(officialTaxiFare("aeropuertoCentro", false), 20200);
  assert.equal(officialTaxiFare("aeropuertoCentroHotelero", true), 25400);
  const place = label => ({ label, municipality: "Cartagena" });
  assert.equal(canUseOfficialTaxiRoute("centroMamonal", place("Parque Alto Bosque"), place("Portería 3, Mamonal")), false);
  assert.equal(canUseOfficialTaxiRoute("centroMamonal", place("Getsemaní"), place("Mamonal Plaza")), false);
  assert.equal(canUseOfficialTaxiRoute("terminalMamonal", place("Terminal de Transporte Norte"), place("Mamonal")), false);
  assert.equal(canUseOfficialTaxiRoute("centroMamonal", place("Portería 3, Mamonal"), place("Getsemaní")), true);
  assert.equal(canUseOfficialTaxiRoute("aeropuertoManga", place("Aeropuerto Rafael Núñez, Crespo"), place("Barrio Manga")), true);
  assert.equal(canUseOfficialTaxiRoute("centroBocagrande", place("Aeropuerto Rafael Núñez, Crespo"), place("Bocagrande")), false);
  assert.equal(canUseOfficialTaxiRoute("centroManga", place("Cartagena"), place("Manga")), true);
  assert.equal(canUseOfficialTaxiRoute("centroManga", { ...place("Centro"), municipality: "Bogotá" }, place("Manga")), false);
  assert.equal(isCartagenaMunicipality("Cartagena de Indias"), true);
  assert.equal(isCartagenaMunicipality("Cartagena del Chairá"), false);
  assert.deepEqual(transportBudgetTotals(budgetTransportCost(officialTaxiFare("centroMamonal", false), officialTaxiFare("centroMamonal", true), 0), 1, 1), { unitCost: 95700, total: 95700 });
  const playa = calculateCartagenaRoundTripTransport({ latitude: 10.23, longitude: -75.60, label: "Playa Blanca" }, { nightSurcharge: true });
  assert.equal(playa.totalRoundTrip, 142200);
  assert.match(playa.referenceNote, /Confirma los peajes/);
  const seasonalTaxi = calculateCartagenaRoundTripTransport(null, { destinoNombre: "Trece de Junio" });
  assert.equal(seasonalTaxi.oneWayFare, 18500);
  assert.equal(seasonalTaxi.returnFare, 23500);
  assert.equal(isMamonalRoute(null, { label: "Portería Mamonal km 3", municipality: "Cartagena" }), true);
  assert.equal(isMamonalRoute({ label: "Zona Franca La Candelaria", municipality: "Cartagena" }, null), true);
  assert.equal(isMamonalRoute({ label: "Mamonal Plaza", municipality: "Cartagena" }, { label: "Barrio La Candelaria", municipality: "Cartagena" }), false);
  assert.equal(readRoadRouteRequest({ origin: departure, destination: departure, roundTrip: false }), null);
  assert.equal(readRoadRouteRequest({ origin: departure, destination, roundTrip: true })?.roundTrip, true);
  const roadUrl = roadRouteUrl("https://routes.example/osrm", destination, departure);
  assert.equal(roadUrl.pathname, "/osrm/route/v1/driving/-75.5500000,10.4200000;-75.4900000,10.4000000");
  assert.equal(roadUrl.searchParams.get("radiuses"), "300;300");
  assert.equal(roadUrl.searchParams.get("geometries"), "geojson");
  assert.throws(() => roadRouteUrl("http://routes.example", departure, destination));
  assert.equal(roadLeg({ distanceMeters: 8_000, durationSeconds: Infinity }), null);
  const routePath = [[10.4, -75.49], [10.42, -75.55]];
  const legMetrics = { distanceMeters: 8_000, durationSeconds: 900 };
  assert.deepEqual(roadLeg({ ...legMetrics, path: routePath }), { ...legMetrics, path: routePath });
  assert.deepEqual(roadLeg({ ...legMetrics, path: [[10.4, -75.49], [91, -75.55]] }), legMetrics);
  const providerReply = coordinates => ({ code: "Ok", routes: [{ distance: 8000, duration: 900, geometry: { type: "LineString", coordinates } }] });
  assert.deepEqual(readOsrmLeg(providerReply([[-75.49, 10.4], [-75.55, 10.42]]), departure, destination), { ...legMetrics, path: routePath });
  assert.equal(readOsrmLeg(providerReply([[-75.55, 10.42], [-75.49, 10.4]]), departure, destination), null);
  const impossible = providerReply([[-75.49, 10.4], [-75.55, 10.42]]);
  impossible.routes[0].distance = 150;
  assert.equal(readOsrmLeg(impossible, departure, destination), null);
  const transportOrigin = { ...departure, label: "Salida", municipality: "Cartagena", source: "map" };
  const transport = { ...newBudgetRow("transporte"), description: "Transporte en carro", quantity: 2, unitCost: transportTotals.unitCost,
    transportOrigin, transportDestination: transportDestinationKey(destination) };
  const travelBudget = readQuoteBudget({ clientAmount: null, rows: [transport], reviewed: true });
  assert.deepEqual(travelBudget.rows[0].transportOrigin, transportOrigin);
  const {quoteScope,scaleQuotePhases,experiencePhases}=load("src/services/quoteScope.ts");
  const {initialPlan,assignPerson}=load("src/services/linePlanning.ts");
  const {travelEstimate}=load("src/services/quoteBudget.ts");
  const {resource,planSummary}=load("src/services/linePlanning.ts");
  const lodging={...newBudgetRow("otro"),description:"Noche",category:"Hospedaje",quantity:2,unitCost:100000};
  const travelWithLodging=readQuoteBudget({...travelBudget,rows:[transport,lodging],coverage:{provider:"A",transport:transportTotals.total+1,lodging:60000}});
  assert.equal(travelEstimate(travelWithLodging,"A").projectedRecovery,transportTotals.total+60000);
  assert.equal(travelEstimate(travelWithLodging,"A").excess,true);
  assert.equal(travelEstimate(travelWithLodging,"B").projectedRecovery,0);
  assert.equal(budgetCosts(travelWithLodging,"ARL_SURA").financial.subtotalOperativo,transportTotals.total+200000);
  const closing=planSummary([{...resource("personal"),quantity:1.5,cost:40000},{...resource("transporte"),cost:100000,paid:120000,recognized:80000,returned:50000},{...resource("hospedaje"),quantity:2,cost:100000,paid:200000,settled:true}]);
  assert.equal(closing.minutes,90);
  assert.equal(closing.planned,360000);
  assert.equal(closing.net,270000);
  assert.equal(closing.exposure,330000);
  assert.equal(closing.pending,30000);
  assert.equal(closing.unreported,120000);
  const planned=[{...resource("personal"),quantity:1.5,cost:40000},
    {...resource("transporte"),cost:100,paid:90,recognized:50,returned:10},{...resource("material"),cost:50}];
  const linked=planSummary(planned,{minutes:95,fees:61000,travel:90});
  assert.equal(linked.exposure,61140);
  assert.equal(linked.minutes,95);
  assert.equal(linked.minutesPlanned,90);
  assert.equal(planSummary(planned,{minutes:60,fees:40000,travel:150}).exposure,60190);
  assert.equal(planSummary(planned,{minutes:60,fees:40000}).minutes,90);
  const flat=initialPlan({fees:1000,supplies:200});
  assert.equal(planSummary(flat,{minutes:90,fees:1000,approvedFixed:300,reserve:50}).exposure,1350);
  assert.equal(planSummary(flat,{minutes:90,fees:1100,approvedFixed:100,reserve:50}).exposure,1350);
  const staffResource={kind:"personal",label:"Dirigir taller",quantity:2,minutes:91,rate:40000,cost:60667};
  const unsplit=initialPlan({resources:[staffResource]});
  const separated=assignPerson(assignPerson(unsplit,0,"first",25000),1,"second",35000);
  assert.equal(planSummary(unsplit).planned,121334);
  assert.equal(planSummary(separated).planned,91000);
  assert.deepEqual(separated.map(r=>r.cost),[25000,35000]);
  assert.equal(assignPerson(separated,0,"third",31000)[0].cost,31000);
  assert.equal(assignPerson(separated,0,"third")[0].cost,0);
  assert.equal(planSummary(separated).minutes,182);
  assert.deepEqual(separated.map(r=>r.person),["first","second"]);
  assert.throws(()=>assignPerson([{...unsplit[0],paid:1}],0,"first"),/pagos/);
  const preliminary=quoteScope(null,[{kind:"personal",description:"Facilitación",quantity:2}],90);
  assert.equal(preliminary.teamMinutes,180);
  assert.equal(preliminary.resources[0].minutesPerPerson,90);
  const context=quoteScope({rows:[{...newBudgetRow("personal"),description:"Facilitar",quantity:2,unitCost:50000,staff:{minutes:75,hourlyRate:40000}},
    {...newBudgetRow(),description:"Papel",quantity:12},{...newBudgetRow(),description:"COP 35.000"},transport,lodging]},[],90);
  assert.equal(context.teamMinutes,150);assert.equal(context.resources.length,2);
  assert.equal(context.omitted,1);
  assert.doesNotMatch(JSON.stringify(context),/unitCost|hourlyRate|50000|40000|COP|transportOrigin|Noche/);
  const phasesForTest=experiencePhases(["inicio","centro","cierre"],91);
  assert.equal(phasesForTest.at(-1).minuto_fin,91);
  const resized=scaleQuotePhases([{minuto_inicio:0,minuto_fin:1},{minuto_inicio:1,minuto_fin:120}],30);
  assert.equal(resized[0].minuto_fin,1);assert.equal(resized[1].minuto_inicio,1);assert.equal(resized[1].minuto_fin,30);
  assert.deepEqual(invalidateMovedTransport(travelBudget, departure).rows[0].transportOrigin, transportOrigin);
  const { financial } = budgetCosts(travelBudget, "ARL_SURA");
  assert.equal(financial.costoTransporte, transportTotals.total);
  const saved = { activity_location: destination, canal: "ARL_SURA", requires_financial_review: false,
    propuesta_tecnica_payload: { flujo_presupuesto: true }, propuesta_economica_payload: { matriz_presupuesto: travelBudget, matriz_generada: "generada" },
    subtotal_insumos: 0, subtotal_honorarios: 0, costo_transporte: transportTotals.total, subtotal_operativo: transportTotals.total,
    margen_comercial_porcentaje: financial.margenPorcentaje, valor_margen_comercial: financial.valorMargen,
    base_gravable: financial.baseGravable, iva_porcentaje: financial.ivaPorcentaje, valor_iva: financial.valorIva,
    total_propuesta: financial.totalPropuesta };
  assert.equal(hasConfirmedQuotationBudget(saved), true);
  assert.equal(personnelUnitCost(45, 50001), 37501);
  assert.equal(personnelUnitCost(90, null), null);
  const exactDuration = { flujo_presupuesto: true, empresa_usuaria: { duracion_total_horas: 91 / 60 } };
  assert.equal(quotationDurationHours(1.5, exactDuration), 91 / 60);
  assert.equal(quotationDurationHours(2, exactDuration), 2);
  const personnelRows = [
    { ...newBudgetRow("personal"), description: "Facilitación", level: "Profesional", quantity: 3, staff: newBudgetStaff() },
    { ...newBudgetRow("personal"), description: "Apoyo", level: "Auxiliar", quantity: 1,
      staff: { minutes: 45, hourlyRate: 50000, useQuoteDuration: false, useStandardRate: false } },
  ];
  const computedStaff = repriceBudgetStaff(readQuoteBudget({ clientAmount: null, personnelHourlyRate: 40000, rows: personnelRows, reviewed: false }), 1.5);
  assert.deepEqual(computedStaff.rows.map(row => row.unitCost), [60000, 37500]);
  const confirmedStaff = { ...computedStaff, reviewed: true, rows: computedStaff.rows.map(row => ({ ...row, estimate: false })) };
  const personnelFinancial = budgetCosts(confirmedStaff, "ARL_SURA");
  assert.equal(personnelFinancial.valid, true);
  assert.equal(personnelFinancial.financial.subtotalHonorarios, 217500);
  const changedDuration = repriceBudgetStaff(confirmedStaff, 2);
  assert.deepEqual(changedDuration.rows.map(row => row.unitCost), [80000, 37500]);
  assert.deepEqual(changedDuration.rows.map(row => row.estimate), [true, false]);
  assert.equal(changedDuration.reviewed, false);
  const staffQuote = { ...saved, duracion_horas: 1.5, costo_transporte: 0,
    subtotal_honorarios: 217500, subtotal_operativo: 217500, valor_margen_comercial: 39150, base_gravable: 256650, total_propuesta: 256650,
    propuesta_economica_payload: { ...saved.propuesta_economica_payload, matriz_presupuesto: confirmedStaff } };
  assert.equal(hasConfirmedQuotationBudget(staffQuote), true);
  assert.equal(hasConfirmedQuotationBudget({ ...staffQuote, duracion_horas: "1.50" }), true);
  assert.equal(hasConfirmedQuotationBudget({ ...staffQuote, duracion_horas: 2 }), false);
  assert.equal(budgetCosts({ ...confirmedStaff, rows: [{ ...confirmedStaff.rows[0], unitCost: 10000 }] }, "ARL_SURA").valid, false);
  assert.equal(hasConfirmedQuotationBudget({ ...saved, costo_transporte: transportTotals.unitCost }), false);
  assert.equal(hasConfirmedQuotationBudget({ ...saved, activity_location: departure }), false);
  const provisional = readQuoteBudget({ ...travelBudget, rows: [{ ...transport, transportDestination: undefined, transportProvisional: true }] });
  assert.equal(invalidateMovedTransport(provisional, null), provisional);
  assert.equal(budgetCosts({ ...provisional, rows: provisional.rows.map(row => ({ ...row, estimate: false })) }, "ARL_SURA").valid, false);
  assert.equal(invalidateMovedTransport(provisional, destination).rows[0].unitCost, null);
  assert.equal(hasConfirmedQuotationBudget({ ...saved, propuesta_economica_payload: { ...saved.propuesta_economica_payload, matriz_presupuesto: provisional } }), false);
  const oldManual = readQuoteBudget({ ...travelBudget, rows: [{ ...transport, transportDestination: undefined }] });
  assert.equal(invalidateMovedTransport(oldManual, destination), oldManual);
  assert.equal(invalidateMovedTransport(travelBudget, destination), travelBudget);
  const staleTravel = invalidateMovedTransport(travelBudget, departure);
  assert.equal(staleTravel.reviewed, false);
  assert.equal(staleTravel.rows[0].unitCost, null);
  assert.equal(staleTravel.rows[0].quantity, 2);
  assert.equal(budgetCosts(staleTravel, "ARL_SURA").valid, false);
  const repriced = { ...staleTravel, rows: [{ ...staleTravel.rows[0], unitCost: 47000, estimate: false }] };
  assert.equal(invalidateMovedTransport(repriced, destination).rows[0].unitCost, null);
}

(async () => {
  checkTransportBudget();
  const seed = load("tests/fixtures/enterprise.ts");
  const { setAccountScope } = load("src/lib/accountStorage.ts");
  const { saveQuoteLocally, mergeSavedQuotes } = load("src/services/quoteDraftService.ts");
  const localStore = new Map();
  const originalStorage = Object.getOwnPropertyDescriptor(global, "localStorage");
  Object.defineProperty(global, "localStorage", { configurable: true, value: {
    getItem: key => localStore.get(key) ?? null, setItem: (key, value) => localStore.set(key, value),
  } });
  try {
    setAccountScope("regression-user", "admin_operaciones");
    const stale = { codigo_consecutivo: "RECOVERY", estado: "BORRADOR_IA", propuesta_tecnica_payload: { flujo_presupuesto: true } };
    saveQuoteLocally(stale);
    const sameDraft = { ...stale, tematica: "Copia remota sin el cambio local" };
    assert.equal(mergeSavedQuotes([stale], [sameDraft])[0], stale);
    const sent = { ...sameDraft, estado: "DESPACHADO" };
    assert.equal(mergeSavedQuotes([stale], [sent])[0], sent);
    const staleHandoff = { ...stale, actualizado_en: "2026-12-04T13:00:00Z",
      propuesta_tecnica_payload: { flujo_presupuesto: true, cantidades_ludica: [] } };
    const currentHandoff = { ...staleHandoff, actualizado_en: "2026-12-04T14:00:00Z" };
    saveQuoteLocally(staleHandoff);
    assert.equal(mergeSavedQuotes([staleHandoff], [currentHandoff])[0], currentHandoff);
  } finally {
    setAccountScope(null);
    if (originalStorage) Object.defineProperty(global, "localStorage", originalStorage);
    else delete global.localStorage;
  }
  const { quotationAcceptanceToken, quotationAcceptanceHash, quotationDocumentHash, quotationPdfPath } = load("supabase/functions/_shared/quotationAcceptanceToken.ts");
  const pdfProject = "https://siggy.example";
  const pdfPath = "quote-id/" + "a".repeat(64) + "/PROPUESTA_METODOLOGICA.pdf";
  const pdfReference = pdfProject + "/storage/v1/object/sign/propuestas-pdf/" + pdfPath + "?token=expired";
  assert.equal(quotationPdfPath(pdfReference, pdfProject, "quote-id", "technical"), pdfPath);
  assert.throws(() => quotationPdfPath(pdfReference, pdfProject, "other-quote", "technical"), /no pertenece/);
  assert.throws(() => quotationPdfPath(pdfReference, pdfProject, "quote-id", "economic"), /no pertenece/);
  assert.throws(() => quotationPdfPath(pdfReference.replace(pdfProject, "https://other.example"), pdfProject, "quote-id", "technical"), /almacenamiento/);
  const companyToken = await quotationAcceptanceToken("test-only-secret", "quote-id", "version-one", "empresa");
  assert.match(companyToken, /^[a-f0-9]{64}$/);
  assert.equal(companyToken, await quotationAcceptanceToken("test-only-secret", "quote-id", "version-one", "empresa"));
  assert.notEqual(companyToken, await quotationAcceptanceToken("test-only-secret", "quote-id", "version-one", "arl"));
  assert.notEqual(companyToken, await quotationAcceptanceToken("test-only-secret", "quote-id", "version-two", "empresa"));
  assert.notEqual(companyToken, await quotationAcceptanceHash(companyToken));
  assert.notEqual(await quotationDocumentHash({ total_propuesta: 100 }, {}), await quotationDocumentHash({ total_propuesta: 101 }, {}));
  const { searchPlaces, cartagenaSearchArea, cartagenaSearchCenter } = load("src/services/placeSearchService.ts");
  const previousFetch = global.fetch;
  const feature = (name, longitude, latitude) => ({ geometry: { type: "Point", coordinates: [longitude, latitude] }, properties: { name } });
  try {
    global.fetch = async url => {
      const params = new URL(url).searchParams;
      const bounds = params.get("bbox");
      assert.ok([cartagenaSearchArea.join(","), "-76,3,-75,5"].includes(bounds));
      if (bounds === cartagenaSearchArea.join(",")) {
        assert.equal(Number(params.get("lat")), cartagenaSearchCenter.latitude);
        assert.equal(Number(params.get("lon")), cartagenaSearchCenter.longitude);
      }
      return { ok: true, json: async () => ({ features: [
        feature("Mamonal, Venezuela", -70.074019, 11.837457),
        feature("Turbaco", -75.415, 10.332),
        feature("Puerto de Mamonal", -75.5070647, 10.3388278),
        feature("Región consultada", -75.5, 4),
      ] }) };
    };
    const signal = new AbortController().signal;
    assert.deepEqual((await searchPlaces("Mamonal", signal, cartagenaSearchArea)).map(row => row.label), ["Turbaco", "Puerto de Mamonal"]);
    assert.deepEqual((await searchPlaces("Lugar", signal, [-76, 3, -75, 5])).map(row => row.label), ["Región consultada"]);
  } finally { global.fetch = previousFetch; }
  const { budgetCosts, budgetNumber, readQuoteBudget, budgetSuggestions, budgetHistory, readBudgetOptions, evaluateBudgetOption, maximumDirectCost } = load("src/services/quoteBudget.ts");
  const baseResource = { description: "Manzanas", category: "Alimentación", quantity: 30, unitCost: 2000, group: "Grupo A", level: "", shift: "", estimate: false };
  const supplies = { ...baseResource, id: "materials", kind: "material" };
  const staff = { ...baseResource, id: "staff", kind: "personal", description: "Facilitación", quantity: 2, unitCost: 100000, level: "Profesional", shift: "Mañana" };
  const transport = { ...baseResource, id: "transport", kind: "transporte", description: "Traslado", quantity: 1, unitCost: 0 };
  const budget = { clientAmount: null, reviewed: true, rows: [supplies, staff, transport] };
  assert.deepEqual(readQuoteBudget(budget), budget);
  const historical = {
    codigo_consecutivo: "ANTERIOR", canal: "ARL_SURA", linea_operativa: "LUDICA_VIVENCIAL", tematica: "Alimentación saludable",
    estado: "DESPACHADO", aforo: 35, duracion_horas: 2, creado_en: "2026-01-01",
    empresa_nombre: "Compañía Privada", contacto_email: "contacto@example.test",
    propuesta_economica_payload: { matriz_presupuesto: { ...budget, rows: [supplies, { ...staff, description: "Nombre reservado" },
      { ...transport, description: "Compañía Privada" }] } },
  };
  const budgetScope = { topic: "Alimentacion saludable", channel: "ARL_SURA", line: "LUDICA_VIVENCIAL", participants: 35, activeCode: "ACTIVA" };
  const comparable = budgetHistory([historical, { ...historical, codigo_consecutivo: "DUPLICADO" },
    { ...historical, codigo_consecutivo: "ACTIVA", aforo: 40 },
    { ...historical, codigo_consecutivo: "BORRADOR", aforo: 45, estado: "BORRADOR_IA" },
    { ...historical, codigo_consecutivo: "OTRO-CANAL", aforo: 50, canal: "PARTICULAR" }], budgetScope);
  assert.equal(comparable.length, 1);
  assert.equal(comparable[0].rows.length, 2);
  assert.equal(comparable[0].rows[0].category, "Alimentación");
  assert.equal(comparable[0].rows[0].unitCost, 2000);
  assert.equal(comparable[0].rows[1].description, "Personal");
  assert.doesNotMatch(JSON.stringify(comparable), /ANTERIOR|contacto@example|Privada|reservado/);
  const details = { steps: ["Presentar el reto", "Resolver en equipos y compartir conclusiones"],
    tradeoff: "Usar tarjetas reutilizables", assumptions: "Confirmar disponibilidad de las tarjetas" };
  const aiOptions = { options: [
    { ...details, title: "Básica", description: "Sesión por grupos", rows: [
      { ...supplies, quantity: 10 }, { ...staff, unitCost: 20000 },
    ] },
    { ...details, title: "Ampliada", description: "Dos estaciones", rows: [{ ...supplies, quantity: 40 }, { ...staff, unitCost: null }] },
  ] };
  const candidates = readBudgetOptions(aiOptions);
  assert.notEqual(candidates[0].rows[0].id, supplies.id);
  assert.ok(candidates.every(option => option.rows.every(row => row.estimate)));
  assert.equal(candidates[1].rows[1].unitCost, null);
  assert.equal(candidates[0].steps.length, 2);
  assert.equal(evaluateBudgetOption(candidates[0], "ARL_SURA", 70800).balance, 0);
  assert.equal(evaluateBudgetOption(candidates[1], "ARL_SURA", 70800).balance, null);
  assert.equal(evaluateBudgetOption(candidates[1], "ARL_SURA", 70800).knownOverage, 23600);
  assert.equal(evaluateBudgetOption(candidates[0], "ARL_SURA", null).financial.totalPropuesta, 70800);
  assert.equal(evaluateBudgetOption(candidates[0], "ARL_SURA", null).financial.subtotalHonorarios, 40000);
  const unstaffed = readBudgetOptions({ options: [
    { ...aiOptions.options[0], rows: [supplies, { ...transport, unitCost: 30000 }] }, aiOptions.options[1],
  ] })[0];
  assert.equal(unstaffed.rows.some(row => row.kind === "transporte"), false);
  assert.equal(unstaffed.rows.find(row => row.kind === "personal").quantity, null);
  assert.equal(evaluateBudgetOption(unstaffed, "ARL_SURA", 70800).balance, null);
  const withTravel = { ...candidates[0], rows: [...candidates[0].rows, { ...transport, unitCost: 30000 }] };
  assert.equal(evaluateBudgetOption(withTravel, "ARL_SURA", null).financial.totalPropuesta, 106200);
  for (const channel of ["ARL_SURA", "PARTICULAR"]) {
    assert.equal(maximumDirectCost(0, channel), 0);
    for (const limit of [100, 350000]) {
      const direct = maximumDirectCost(limit, channel);
      const costOf = unitCost => budgetCosts({ ...budget, rows: [{ ...supplies, quantity: 1, unitCost }] }, channel).financial.totalPropuesta;
      assert.ok(costOf(direct) <= limit);
      assert.ok(costOf(direct + 1) > limit);
    }
  }
  assert.deepEqual(readQuoteBudget({ ...budget, experience: candidates[0] }).experience.steps, details.steps);
  assert.throws(() => readBudgetOptions({ options: [aiOptions.options[0], aiOptions.options[0]] }), /repetidos/);
  assert.equal(readQuoteBudget({ ...budget, rows: [staff, staff] }), null);
  assert.equal(budgetNumber("0"), 0);
  assert.equal(budgetNumber("", true), null);
  assert.equal(budgetNumber("1.5"), null);
  const arlBudget = budgetCosts(budget, "ARL_SURA");
  assert.equal(arlBudget.valid, true);
  assert.equal(arlBudget.financial.totalPropuesta, 306800);
  assert.equal(budgetCosts({ ...budget, rows: [{ ...supplies, quantity: 1, unitCost: 9_000_000_000 }] }, "ARL_SURA").valid, false);
  const particularBudget = budgetCosts(budget, "PARTICULAR");
  assert.equal(particularBudget.financial.totalPropuesta, 396032);
  assert.equal(budgetCosts({ ...budget, rows: [supplies, { ...staff, level: "" }] }, "PARTICULAR").valid, false);
  assert.equal(budgetCosts({ ...budget, rows: [{ ...supplies, estimate: true }] }, "ARL_SURA").pending, 1);
  assert.equal(budgetCosts({ ...budget, rows: [{ ...supplies, unitCost: null }] }, "ARL_SURA").valid, false);
  const suggestions = budgetSuggestions([null, { nombre_insumo: "" }, { nombre_insumo: "Papel", cantidad_sugerida: -2, costo_unitario_estimado: 2300 }]);
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].quantity, null);
  assert.equal(suggestions[0].estimate, true);
  const { normalizeProposalTimeline, totalProposalMinutes, generatedProposalSchema } = load("src/services/proposalStructure.ts");
  const { runMultiAgentCognitivePipeline } = load("src/services/geminiMultiAgentEngine.ts");
  const generated = {
    titulo_intervencion: "Liderazgo preventivo en equipo",
    objetivo_general: "Practicar decisiones de liderazgo preventivo.",
    objetivos_especificos: ["Reconocer riesgos del turno.", "Acordar medidas preventivas."],
    metodologia_vivencial: "Trabajo por equipos con práctica guiada y reflexión.",
    impacto_esperado: "Compromisos observables de prevención.",
    fases_cronograma: [
      { minuto_inicio: 0, minuto_fin: 15, fase: "Apertura", objetivo_momento: "Reconocer el contexto", descripcion_vivencial: "Conversar sobre el turno." },
      { minuto_inicio: 20, minuto_fin: 70, fase: "Reto por equipos", objetivo_momento: "Practicar decisiones", descripcion_vivencial: "Resolver una situación del turno." },
      { minuto_inicio: 65, minuto_fin: 100, fase: "Cierre", objetivo_momento: "Acordar compromisos", descripcion_vivencial: "Compartir aprendizajes verificables." },
    ],
  };
  const params = {
    canal: "ARL_SURA", empresaNombre: "Empresa de prueba", empresaNit: "TEST", tipoActividad: "LUDICA", tematicaSst: "Liderazgo preventivo", aforoPersonas: 17,
    espacio: "ABIERTO", municipioZona: "Cartagena", duracionHoras: 2, requiereInsumos: false,
    bancoRag: seed.BANCO_RAG_SEED, zonasTransporte: seed.ZONAS_TRANSPORTE_SEED, catalogoInsumos: seed.INSUMOS_CATALOGO_SEED, trainingDiffs: [],
    generationOptions: { approach: "personalizado", instructions: "Turno nocturno, sin diapositivas y con cierre de compromisos." }, requireLiveAi: true,
  };
  const originalFetch = global.fetch;
  const requests = [];
  let responseMode = "valid";
  const { fases_cronograma, ...proposalWithoutTimeline } = generated;
  const marketReferences = [{ item: "Cartulina x 10", price: 3703, unit: "Paquete", date: "2026-11-26" }];
  const { hasConfirmedQuotationBudget } = load("supabase/functions/_shared/quotationBudgetGate.ts");
  const confirmedQuote = {
    canal: "ARL_SURA",
    requires_financial_review: false,
    propuesta_tecnica_payload: { flujo_presupuesto: true },
    propuesta_economica_payload: { matriz_presupuesto: budget, matriz_generada: "version" },
    subtotal_insumos: 60000, subtotal_honorarios: 200000, costo_transporte: 0, subtotal_operativo: 260000,
    margen_comercial_porcentaje: 18, valor_margen_comercial: 46800, base_gravable: 306800, iva_porcentaje: 0, valor_iva: 0,
    total_propuesta: 306800,
  };
  assert.equal(hasConfirmedQuotationBudget(confirmedQuote), true);
  assert.equal(hasConfirmedQuotationBudget({ ...confirmedQuote, requires_financial_review: true }), false);
  assert.equal(hasConfirmedQuotationBudget({ ...confirmedQuote, propuesta_economica_payload: {} }), false);
  assert.equal(hasConfirmedQuotationBudget({ ...confirmedQuote, propuesta_tecnica_payload: {} }), false);
  assert.equal(hasConfirmedQuotationBudget({ ...confirmedQuote, total_propuesta: 306799 }), false);
  assert.equal(hasConfirmedQuotationBudget({ ...confirmedQuote, costo_transporte: null }), false);
  assert.equal(hasConfirmedQuotationBudget({ ...confirmedQuote, costo_transporte: "" }), false);
  assert.equal(hasConfirmedQuotationBudget({ ...confirmedQuote, costo_transporte: "0.00", valor_iva: "0.00" }), true);
  assert.equal(hasConfirmedQuotationBudget({ ...confirmedQuote, base_gravable: 306799.99 }), false);
  assert.equal(hasConfirmedQuotationBudget({ ...confirmedQuote, valor_iva: 1 }), false);
  assert.equal(hasConfirmedQuotationBudget({ ...confirmedQuote, propuesta_economica_payload: {
    ...confirmedQuote.propuesta_economica_payload, matriz_presupuesto: { ...budget, rows: [{ ...supplies, estimate: true }] },
  } }), false);
  const fractionalTax = budgetCosts({ ...budget, rows: [{ ...supplies, quantity: 1, unitCost: 99 }] }, "PARTICULAR").financial;
  assert.equal(fractionalTax.valorIva, 24.08);
  assert.equal(fractionalTax.totalPropuesta, 150.8);
  global.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    requests.push({ url, body });
    if (body.operation === "budget-market") return { ok: true, json: async () => ({ model: "datos-abiertos-colombia", text: JSON.stringify(marketReferences) }) };
    if (body.operation === "embed" || url.includes(":embedContent")) return { ok: true, json: async () => ({ model: "gemini-embedding-001", vector: Array(768).fill(.1), embedding: { values: Array(768).fill(.1) } }) };
    assert.ok(url.includes("gemini-gateway") || url.includes("/api/gemini") || url.includes(":generateContent"));
    if (responseMode === "transient") {
      responseMode = "ideas";
      return {ok:false,status:503,json:async()=>({message:"Temporarily unavailable"})};
    }
    if (responseMode === "schemaLimit" && body.schema)
      return {ok:false,status:400,json:async()=>({message:"HTTP 400. The specified schema produces a constraint that has too many states for serving."})};
    if (responseMode === "quota") return { ok: false, status: 429, json: async () => ({ message: "Límite de cuota alcanzado en Gemini." }) };
    if (responseMode === "truncated" && !JSON.parse(body.parts[0].text).camposPendientes) {
      return { ok: false, status: 422, json: async () => ({ code: "incomplete_response" }) };
    }
    if (responseMode === "repair" || responseMode === "repairFails") {
      const fields = JSON.parse(body.parts[0].text).camposPendientes;
      const text = JSON.stringify(!fields ? proposalWithoutTimeline : responseMode === "repair"
        ? { fases_cronograma, titulo_intervencion: "El título de control debe ignorarse" } : {});
      return { ok: true, json: async () => ({ model: "gemini-test", text }) };
    }
    const payloadText = JSON.stringify(responseMode === "logistics"?{
      itemsComprar:[{nombre:"Pliegos de papel bond",categoria:"PAPELERIA",unidad:"pliegos",cantidad:3,costoUnitarioEstimado:1200}],
      itemsLlevar:[],checklistOperativo:[{fase:"PREVIO_SALIDA",responsable:"FACILITADOR",tarea:"Revisar materiales"}]
    }:responseMode === "ideas" ? { ideas:[{ title:"Ensayo", description:"Una pista" }] } :
      ["budget","schemaLimit"].includes(responseMode) ? aiOptions : responseMode === "invalid" ? { titulo_intervencion: "Incompleta" } : generated);
    return { ok: true, json: async () => ({ model: "gemini-2.5-flash", text: payloadText, candidates: [{ content: { parts: [{ text: payloadText }] } }] }) };
  };
  try {
    responseMode = "budget";
    const { generateMethodologicalDraft, getBudgetMarketReferences, suggestBudgetOptions, suggestQuoteIdeas } = load("src/services/geminiProposalService.ts");
    responseMode="logistics";
    const {LogisticaInsumosAiService:logistics,hasLogisticsProgress}=load("src/services/logisticaInsumosAiService.ts");
    setAccountScope("pilot","admin_operaciones");
    const logisticsInput={consecutivoCotizacion:"TEST-CODE",empresaNombre:"PrivateCo",tematicaSst:"Trabajo en equipo",
      aforoPersonas:18,duracionHoras:0.5,facilitadorNombre:"PrivateWorker",lugarDireccion:"PrivateHouse",
      insumosPropuesta:[{nombre_insumo:"Papel",cantidad:3,costo_unitario:9876}]};
    const logisticsPlan=await logistics.generarPlanLogisticoParaCotizacion(logisticsInput);
    const logisticsCall=requests.shift().body;
    assert.doesNotMatch(JSON.stringify(logisticsCall),/Private|9876|TEST-CODE/);
    assert.equal(JSON.parse(logisticsCall.parts[0].text).minutos,30);
    assert.equal(logisticsPlan.presupuestoTotalCompras,3600);
    assert.equal(logisticsPlan.estadoPlan,"BORRADOR");
    assert.equal(hasLogisticsProgress(logisticsPlan),false);
    logisticsPlan.itemsComprar[0].comprado=true;
    assert.equal(hasLogisticsProgress(logisticsPlan),true);
    await assert.rejects(logistics.generarPlanLogisticoParaCotizacion({...logisticsInput,duracionHoras:0}),/duración/);
    setAccountScope(null);
    responseMode = "ideas";
    await suggestQuoteIdeas({topic:"Extintores",participants:20,hours:1,space:"ABIERTO",line:"LUDICA",clientAmount:null});
    const ideaPrompt = requests.shift().body.system;
    const {activityRules, requestedSpace} = load("src/services/activityConstraints.ts");
    const brief = "12 personas en un salón, sin compras";
    assert.equal(requestedSpace(brief),"CERRADO");
    assert.equal(requestedSpace("Salarios y trabajo de campo"),undefined);
    const guard = activityRules("CERRADO",brief);
    assert.ok(guard.noShopping && guard.accepts("Debate en parejas sin compras."));
    for(const idea of ["Circuito al aire libre","Recorrido con ojos vendados","Comprar papel"])assert.equal(guard.accepts(idea),false);
    responseMode = "transient";
    await suggestQuoteIdeas({topic:"Comunicación",participants:12,hours:1,space:"CERRADO",instructions:brief,line:"LUDICA",clientAmount:null});
    assert.equal(requests.length,2);
    assert.deepEqual(requests.shift().body,requests.shift().body);
    assert.match(ideaPrompt,/rompecabezas/);
    assert.doesNotMatch(ideaPrompt,/\.pdf|SOL-LUD|Rompecocos/);
    responseMode = "budget";
    const references = await getBudgetMarketReferences("LUDICA", "Comunicación");
    assert.deepEqual(references, marketReferences);
    assert.deepEqual(requests.shift().body, { operation: "budget-market", marketLine: "LUDICA", marketTopic: "Comunicación" });
    const generatedBudgets = await suggestBudgetOptions({
      topic: budgetScope.topic, participants: 35, hours: 2, space: "ABIERTO", line: budgetScope.line,
      channel: budgetScope.channel, clientAmount: 350000, examples: comparable, marketReferences: references, transportCost: 30000,
    });
    assert.equal(generatedBudgets.length, 2);
    const budgetRequest = requests.shift().body;
    assert.match(budgetRequest.system, /Laboratorio creativo/);
    assert.doesNotMatch(JSON.stringify(budgetRequest.schema),/maxItems|minItems/);
    responseMode = "schemaLimit";
    const budgetInput = {topic:budgetScope.topic,participants:35,hours:2,space:"ABIERTO",line:budgetScope.line,
      channel:budgetScope.channel,clientAmount:350000,examples:comparable,marketReferences:references,transportCost:30000,
      personnelHourlyRate:35000,experience:{title:"Idea elegida",description:"Prueba",steps:["Paso inicial"]}};
    const recovered = await suggestBudgetOptions(budgetInput);
    const primary = requests.shift().body, retry = requests.shift().body;
    assert.ok(primary.schema);
    assert.equal(retry.schema,undefined);
    assert.deepEqual(retry.parts, primary.parts);
    assert.deepEqual(JSON.parse(retry.parts[0].text).experience,budgetInput.experience);
    assert.equal(recovered.length,2);
    assert.ok(recovered.every(option=>option.rows.some(r=>r.kind==="personal"&&r.unitCost===70000)));
    responseMode = "quota";
    await assert.rejects(suggestBudgetOptions(budgetInput), /cuota/);
    assert.equal(requests.length,1);
    requests.shift();
    responseMode = "budget";
    const budgetPrompt = JSON.parse(budgetRequest.parts[0].text);
    assert.equal(budgetPrompt.clientAmount, 350000);
    assert.deepEqual(budgetPrompt.marketReferences, marketReferences);
    assert.ok(generatedBudgets.every(option => option.rows.every(row => row.estimate)));
    assert.equal(budgetPrompt.markupPercent, 18);
    assert.equal(budgetPrompt.directCostLimit, maximumDirectCost(350000, "ARL_SURA"));
    assert.equal(budgetPrompt.optionCostLimit, budgetPrompt.directCostLimit - 30000);
    assert.equal(budgetPrompt.examples[0].rows[0].unitCost, 2000);
    const withoutClientAmount = await suggestBudgetOptions({
      topic: budgetScope.topic, participants: 35, hours: 2, space: "ABIERTO", line: budgetScope.line,
      channel: budgetScope.channel, clientAmount: null, examples: [], instructions: "Aprovechar las mesas del lugar",
    });
    assert.equal(withoutClientAmount.length, 2);
    const withoutClientPrompt = JSON.parse(requests.shift().body.parts[0].text);
    assert.equal(withoutClientPrompt.directCostLimit, null);
    assert.equal(withoutClientPrompt.instructions, "Aprovechar las mesas del lugar");
    responseMode = "valid";
    const experience = { title: candidates[0].title, description: candidates[0].description, steps: candidates[0].steps };
    const methodologyInput = {
      company: "Empresa de prueba", nit: "123", location: "Cartagena", topic: budgetScope.topic, participants: 35,
      minutes: 120, space: "ABIERTO", line: "LUDICA", options: { strictness: "strict_params", experienceIds:["rompecocos","torre"] }, experience,
    };
    await generateMethodologicalDraft({...methodologyInput,options:{},topic:"Cuidado de manos"});
    const auto = JSON.parse(requests.shift().body.parts[0].text);
    assert.match(auto.referencias,/herramientas/);
    await generateMethodologicalDraft({...methodologyInput,resourcesConfirmed:false,teamMinutes:180,
      resources:[{kind:"personal",description:"Facilitación",quantity:2,minutesPerPerson:90,cost:86413,person:"privado"},
        {kind:"transporte",description:"casa privada"}],
      options:{...methodologyInput.options,instructions:"Empresa de prueba contacto@example.test 3011234567",currentDraft:{title:"desactualizado"}}});
    const methodologyRequest = requests.shift().body;
    const projected=JSON.parse(methodologyRequest.parts[0].text);
    assert.deepEqual(projected.experience, experience);
    assert.equal(projected.minutes,120);
    assert.equal(projected.teamMinutes,180);
    assert.equal(projected.resourcesConfirmed,false);
    assert.equal(projected.resources[0].minutesPerPerson,90);
    assert.doesNotMatch(JSON.stringify(methodologyRequest.parts),/Empresa de prueba|contacto@|3011234567|desactualizado|86413|privad|Cartagena/);
    for(const key of ["nit","company","location"])assert.ok(!(key in projected));
    const libraryText = JSON.parse(methodologyRequest.parts[0].text).referencias;
    assert.match(libraryText, /Rompecocos.*La Torre de Datos/);
    assert.doesNotMatch(libraryText, /\$|\bCOP\b|SOL-LUD|\.pdf/i);
    assert.match(methodologyRequest.system, /resultado observable de cada fase/);
    assert.equal(requests.length, 0);
    responseMode = "repair";
    const progress = [];
    const repaired = await generateMethodologicalDraft(methodologyInput, message => progress.push(message));
    assert.equal(requests.length, 2);
    const repairRequest = requests[1].body;
    const repairPayload = JSON.parse(repairRequest.parts[0].text);
    assert.equal(repairPayload.solicitud.referencias, libraryText);
    assert.deepEqual(repairRequest.schema.required, ["fases_cronograma"]);
    assert.deepEqual(Object.keys(repairRequest.schema.properties), ["fases_cronograma"]);
    assert.equal(repairPayload.seccionesValidas.titulo_intervencion, generated.titulo_intervencion);
    assert.equal(repaired.titulo_intervencion, generated.titulo_intervencion);
    assert.equal(repaired.fases_cronograma.at(-1).minuto_fin, 120);
    assert.ok(progress.some(message => message.includes("Completando el cronograma")));
    requests.length = 0;
    responseMode = "truncated";
    assert.equal((await generateMethodologicalDraft(methodologyInput)).titulo_intervencion, generated.titulo_intervencion);
    assert.equal(requests.length, 2);
    requests.length = 0;
    responseMode = "repairFails";
    await assert.rejects(generateMethodologicalDraft(methodologyInput), error =>
      error.editorTarget === "draft-timeline" && /fases del cronograma/.test(error.message));
    assert.equal(requests.length, 2);
    requests.length = 0;
    responseMode = "quota";
    await assert.rejects(generateMethodologicalDraft(methodologyInput), error => error.reason === "quota");
    assert.equal(requests.length, 1);
    requests.length = 0;
    responseMode = "valid";
    const result = await runMultiAgentCognitivePipeline({...params, generationOptions:{...params.generationOptions,experienceIds:["rompecocos","torre"]}});
    const request = requests.find((item) => item.body?.parts || item.url.includes(":generateContent"));
    const promptText = request.body.parts?.[0]?.text || request.body.contents?.[0]?.parts?.[0]?.text || "";
    const schemaObj = request.body.schema || request.body.generationConfig?.responseJsonSchema;
    assert.ok(promptText.includes(params.generationOptions.instructions));
    assert.ok(promptText.includes(libraryText));
    assert.ok(promptText.includes("personalizado"));
    assert.ok(schemaObj.required.includes("fases_cronograma"));
    assert.equal(result.aiGeneratedTitle, generated.titulo_intervencion);
    assert.equal(result.cronogramaMinutos[0].minuto_inicio, 0);
    assert.equal(result.cronogramaMinutos.at(-1).minuto_fin, 120);
    result.cronogramaMinutos.forEach((phase, i, phases) => {
      assert.ok(phase.minuto_fin > phase.minuto_inicio);
      if (i) assert.equal(phase.minuto_inicio, phases[i - 1].minuto_fin);
    });
    assert.ok(result.agentTraceLogs.some((log) => log.agentId === "AGENT_03_GEMINI_SYNTHESIS" && log.status === "SUCCESS"));
    const candidateWithoutTimeline = { ...seed.BANCO_RAG_SEED[0], fases_cronograma: undefined };
    const generatedWithoutBaseTimeline = await runMultiAgentCognitivePipeline({ ...params, bancoRag: [candidateWithoutTimeline] });
    assert.equal(generatedWithoutBaseTimeline.cronogramaMinutos.at(-1).minuto_fin, 120);
    assert.ok(!generatedProposalSchema.safeParse({ titulo_intervencion: "Incompleta" }).success);
    for (const minutes of [3, 17, 60, 120, 241]) {
      const timeline = normalizeProposalTimeline(generated.fases_cronograma, minutes);
      assert.equal(totalProposalMinutes(timeline), minutes);
      assert.equal(timeline.at(-1).minuto_fin, minutes);
    }
    responseMode = "quota";
    await assert.rejects(runMultiAgentCognitivePipeline(params), /cuota/);
    responseMode = "invalid";
    await assert.rejects(runMultiAgentCognitivePipeline(params), /no fue reemplazada/);
    testKey = "";
    await assert.rejects(runMultiAgentCognitivePipeline(params), /Configura la conexi|Configura la clave/);

    const { ProposalEditor } = load("src/components/ProposalEditor.tsx");
    let draft = {
      title: result.aiGeneratedTitle, objective: result.aiGeneratedObjective, specificObjectives: result.aiSpecificObjectives,
      methodology: result.aiMethodologyNarrative, expectedImpact: result.aiExpectedImpact, legalReference: "Marco de referencia",
      requirements: ["Espacio abierto"], phases: result.cronogramaMinutos,
    };
    const tree = () => ProposalEditor({ draft, onChange: (patch) => { draft = { ...draft, ...patch }; } });
    for (const [id, value, field] of [["draft-title", "Titulo editado", "title"], ["draft-objective", "Objetivo editado", "objective"], ["draft-methodology", "Metodo editado", "methodology"], ["draft-impact", "Impacto editado", "expectedImpact"]]) {
      find(tree(), (node) => node.props?.id === id).props.onChange({ target: { value } });
      assert.equal(draft[field], value);
    }
    find(tree(), (node) => node.props?.id === "phase-description-0").props.onChange({ target: { value: "Actividad editada en campo" } });
    find(tree(), (node) => node.props?.id === "phase-duration-0").props.onChange({ target: { value: "20" } });
    assert.equal(draft.phases[0].minuto_fin, 20);
    assert.equal(draft.phases[1].minuto_inicio, 20);
    assert.equal(draft.phases[0].descripcion_vivencial, "Actividad editada en campo");
    find(tree(), (node) => node.type === "button" && node.props.children === "+ Añadir actividad").props.onClick();
    assert.equal(draft.phases.length, 4);
    const { generateBinaryPdfSalida1A, generateBinaryPdfSalida1B } = load("src/services/pdfVectorCompiler.ts");
    const documentInput = {
      consecutivo: "TEST-001", canal: "ARL_SURA", empresaNombre: "Empresa de prueba", empresaNit: "TEST", municipioDestino: "Cartagena", aforo: 17,
      duracionHoras: totalProposalMinutes(draft.phases) / 60, espacio: "ABIERTO",
      dinamica: { ...seed.BANCO_RAG_SEED[0], titulo: draft.title, objetivo_pedagogico: draft.objective },
      cronogramaEscalado: draft.phases, notasMetodologicas: draft.methodology, objetivosEspecificos: draft.specificObjectives,
      impactoEsperado: draft.expectedImpact, insumosIncluidos: [], zonaTransporte: seed.ZONAS_TRANSPORTE_SEED[0], facilitador: seed.FACILITADORES_PILA_SEED[0],
      liquidacion: arlBudget.financial,
    };
    const { buildDocumentScene } = load("supabase/functions/_shared/documentLayout.ts");
    const fractionalDocument = { ...documentInput, canal: "PARTICULAR", quoteFromBudget: true, liquidacion: fractionalTax };
    const fractionalScene = buildDocumentScene(fractionalDocument, "commercial");
    const fractionalText = fractionalScene.blocks.map(block => block.text).join("\n");
    assert.match(fractionalText, /24,08/);
    assert.match(fractionalText, /150,80/);
    assert.doesNotMatch(fractionalText, /Flota Interna/);
    const onePhase = { ...fractionalDocument, cronogramaEscalado: [draft.phases[0]] };
    assert.match(new TextDecoder().decode(generateBinaryPdfSalida1A(onePhase)), /Actividad editada en campo/);
    if (process.argv.includes("--write-pdfs")) {
      fs.mkdirSync("tmp/pdfs", { recursive: true });
      fs.writeFileSync("tmp/pdfs/audit-quotation-cents.pdf", generateBinaryPdfSalida1B(fractionalDocument));
    }
    const pdf = new TextDecoder().decode(generateBinaryPdfSalida1A(documentInput));
    for (const text of ["Titulo editado", "Objetivo editado", "Metodo editado", "Impacto editado", "Actividad editada en campo"]) assert.ok(pdf.includes(text), text);
    const { budgetGenerationKey, composeLudicaDraft, composeManualTechnicalQuote, composeBudgetedDraft, composeQuotationSnapshot } = load("src/services/quotationSnapshotService.ts");
    const { budgetFromRequestedRows } = load("src/services/quoteBudget.ts");
    const quoteFromMatrix = { ...documentInput, quoteFromBudget: true, equipoPrevisto: ["2 × Facilitación · Profesional · Mañana"] };
    const quoteTopic = "Alimentación saludable";
    const line = "LUDICA_VIVENCIAL";
    const inputSupplies = [{ sku: "", nombre_insumo: "Manzanas", cantidad: 30, costo_unitario: 2000, subtotal: 60000, proveedor_principal: "" }];
    const before = {
      estado: "BORRADOR_IA", propuesta_tecnica_payload: { flujo_presupuesto: true },
      propuesta_economica_payload: { matriz_generada: budgetGenerationKey(budget, quoteFromMatrix, quoteTopic, line) },
    };
    const context = { input: { ...quoteFromMatrix, insumosIncluidos: inputSupplies }, budget, role: "admin_operaciones", line, topic: quoteTopic, supplies: inputSupplies };
    const saved = composeQuotationSnapshot(before, draft, context);
    const linked = composeBudgetedDraft(undefined,{...draft,title:"Título editado después de generar"},context);
    assert.equal(linked.estado,"BORRADOR_IA");
    assert.equal(linked.requires_financial_review,false);
    assert.match(JSON.stringify(linked.propuesta_tecnica_payload),/Título editado después de generar/);
    assert.throws(()=>composeBudgetedDraft(undefined,draft,{...context,budget:null}),/Confirma el presupuesto/);
    assert.throws(()=>composeBudgetedDraft(undefined,draft,{...context,budget:{...budget,reviewed:false}}),/Confirma el presupuesto/);
    assert.throws(()=>composeBudgetedDraft(undefined,draft,{...context,role:"ludica_vivencial"}),/Confirma el presupuesto/);
    const transportPlan = { ...budget, rows: [{ ...transport, quantity: 2, unitCost: 157500 }] };
    const planForOrigin = latitude => ({
      ...transportPlan,
      rows: [{ ...transportPlan.rows[0], transportOrigin: { latitude, longitude: -75.52, label: "Salida", municipality: "", source: "map" } }],
    });
    assert.notEqual(budgetGenerationKey(planForOrigin(10.39), quoteFromMatrix, quoteTopic, line),
      budgetGenerationKey(planForOrigin(10.4), quoteFromMatrix, quoteTopic, line));
    const acceptedTransport = composeManualTechnicalQuote(undefined, draft, {
      ...context, line: "TECNICA_HIGIENE", budget: transportPlan,
      input: { ...context.input, empresaNit: "900000001", liquidacion: { ...context.input.liquidacion, costoTransporte: 0 } },
    });
    assert.equal(acceptedTransport.costo_transporte, 315000);
    assert.equal(acceptedTransport.propuesta_economica_payload.desglose_transporte_parametrico.costo_total_transporte, 315000);
    const provisionalTransport = { ...transportPlan, rows: [{ ...transportPlan.rows[0], transportProvisional: true }] };
    assert.throws(() => composeManualTechnicalQuote(undefined, draft, {
      ...context, line: "TECNICA_HIGIENE", budget: provisionalTransport,
      input: { ...context.input, activityLocation: { latitude: 10.4, longitude: -75.5, label: "Cartagena", municipality: "Cartagena", source: "map" } },
    }), /Confirma el presupuesto/);
    // The server omits the economic payload from the line profile's projection.
    const { propuesta_economica_payload: omitted, ...lineDraft } = before;
    const lineSnapshot = composeQuotationSnapshot(lineDraft, draft, { ...context, role: "ludica_vivencial" });
    assert.equal(lineSnapshot.requires_financial_review, true);
    assert.equal(lineSnapshot.propuesta_economica_payload.matriz_presupuesto, undefined);
    assert.equal(lineSnapshot.propuesta_tecnica_payload.titulo, draft.title);
    const requested = [{ id: "alcance-1a5f777c-4183-48fd-881d-13c1d690dcad", kind: "material", description: "Tarjetas", quantity: 12 }];
    const handoffContext = { ...context, role: "ludica_vivencial", input: { ...context.input, consecutivo: "", empresaNit: "900000001" } };
    const handoff = composeLudicaDraft(undefined, draft, handoffContext, requested);
    assert.deepEqual(handoff.propuesta_tecnica_payload.cantidades_ludica, requested);
    assert.equal(handoff.requires_financial_review, true);
    assert.equal(handoff.total_propuesta, 0);
    assert.equal(handoff.propuesta_economica_payload.matriz_presupuesto, undefined);
    assert.throws(() => composeLudicaDraft(handoff, draft, handoffContext, [{ ...requested[0], quantity: null }]), /cantidad/);
    const planning = budgetFromRequestedRows(handoff.propuesta_tecnica_payload.cantidades_ludica, null);
    assert.equal(planning.rows[0].quantity, 12);
    assert.equal(planning.rows[0].unitCost, null);
    const reviewed = { ...planning, reviewed: true, rows: [{ ...planning.rows[0], unitCost: 7500 }] };
    assert.deepEqual(budgetFromRequestedRows(requested, reviewed), reviewed);
    const changed = budgetFromRequestedRows([{ ...requested[0], quantity: 14 }], reviewed);
    assert.equal(changed.rows[0].quantity, 14);
    assert.equal(changed.rows[0].unitCost, 7500);
    assert.equal(changed.reviewed, false);
    assert.equal(budgetFromRequestedRows([{ ...requested[0], description: "Marcadores" }], reviewed).rows[0].unitCost, null);
    assert.deepEqual(budgetFromRequestedRows([], reviewed).rows, []);
    const manualContext = { ...context, line: "TECNICA_HIGIENE", input: { ...context.input, consecutivo: "", empresaNit: "900000001" } };
    const manual = composeManualTechnicalQuote(undefined, draft, manualContext);
    assert.match(manual.codigo_consecutivo, /^COT-ARL-[A-F0-9]{8}$/);
    assert.equal(manual.propuesta_tecnica_payload.ficha_metodologica.metodologia_vivencial_detalle, draft.methodology);
    assert.equal(manual.requires_financial_review, false);
    assert.equal(manual.facilitador_id, "");
    const corrected = composeManualTechnicalQuote(manual, { ...draft, title: "PRUEBA corrección" }, manualContext);
    assert.equal(corrected.codigo_consecutivo, manual.codigo_consecutivo);
    assert.equal(corrected.id, manual.id);
    assert.equal(corrected.propuesta_tecnica_payload.titulo, "PRUEBA corrección");
    assert.throws(() => composeManualTechnicalQuote(undefined, { ...draft, phases: [] }, manualContext), /cronograma/);
    assert.throws(() => composeManualTechnicalQuote(undefined, draft, { ...manualContext, budget: { ...budget, reviewed: false } }), /presupuesto/);
    assert.throws(() => composeManualTechnicalQuote({ ...manual, estado: "DESPACHADO" }, draft, manualContext), /borrador/);
    assert.equal(saved.requires_financial_review, false);
    assert.equal(saved.facilitador_id, "");
    assert.deepEqual(saved.propuesta_economica_payload.matriz_presupuesto, budget);
    assert.equal(saved.propuesta_tecnica_payload.matriz_presupuesto, undefined);
    assert.equal(saved.total_propuesta, 306800);
    assert.equal(composeQuotationSnapshot(before, draft, { ...context, topic: "Otra actividad" }).requires_financial_review, true);
    const movedDraft = composeQuotationSnapshot(handoff, draft, { ...context, line: "TECNICA_HIGIENE" });
    assert.equal(movedDraft.linea_operativa, "TECNICA_HIGIENE");
    assert.equal(movedDraft.propuesta_tecnica_payload.linea_misional, "TECNICA_HIGIENE");
    assert.deepEqual(movedDraft.propuesta_tecnica_payload.cantidades_ludica, requested);
    assert.equal(movedDraft.requires_financial_review, true);
    assert.equal(composeQuotationSnapshot(before, draft, { ...context, budget: { ...budget, rows: [staff] } }).requires_financial_review, true);
    const dispatched = { ...saved, estado: "DESPACHADO" };
    assert.equal(composeQuotationSnapshot(dispatched, { ...draft, title: "Otra propuesta" }, context), dispatched);
    const detailedBytes = generateBinaryPdfSalida1A(context.input);
    const matrixPdf = new TextDecoder().decode(detailedBytes);
    const summaryLayout = {
      technical: { detail: "summary", publicScope: "Actividad participativa para el equipo" },
      commercial: { detail: "summary", publicScope: "Actividad participativa para el equipo" },
    };
    const summaryInput = { ...context.input, layout: summaryLayout };
    const summaryBytes = generateBinaryPdfSalida1A(summaryInput);
    const summaryText = new TextDecoder().decode(summaryBytes);
    assert.match(summaryText, /Actividad participativa para el equipo/);
    for (const secret of ["Actividad editada en campo", "Manzanas", "Profesional", "Subtotal operativo"]) assert.ok(!summaryText.includes(secret));
    const commercialBytes = generateBinaryPdfSalida1B(summaryInput);
    const commercialText = new TextDecoder().decode(commercialBytes);
    assert.match(commercialText, /Base gravable/);
    assert.ok(!commercialText.includes("Subtotal operativo"));
    assert.ok(!commercialText.includes("Manzanas"));
    assert.throws(() => generateBinaryPdfSalida1A({ ...summaryInput, layout: { technical: { detail: "summary", publicScope: "Precio $100.000" } } }), /importes/);
    if (process.env.SIGGY_PDF_PREVIEW_DIR) {
      fs.mkdirSync(process.env.SIGGY_PDF_PREVIEW_DIR, { recursive: true });
      for (const [name, bytes] of [["completo", detailedBytes], ["resumido", summaryBytes], ["economico-resumido", commercialBytes]]) {
        fs.writeFileSync(path.join(process.env.SIGGY_PDF_PREVIEW_DIR, name + ".pdf"), bytes);
      }
    }
    assert.ok(matrixPdf.includes("Manzanas"));
    assert.ok(matrixPdf.includes("Profesional"));
    assert.ok(!matrixPdf.includes("PILA"));
    assert.throws(() => generateBinaryPdfSalida1A({ ...context.input, equipoPrevisto: ["Honorarios: 100000 COP"] }), /importes o precios/);
    console.log("OK: matrices validated, recalculation matched, private prices excluded from the technical output, dispatched snapshot retained.");
    console.log("OK: instructions reach Gemini; structured response validated; exact contiguous times; quota/invalid responses preserve draft; full editor updates content and minutes; PDF includes edits.");
  } finally {
    global.fetch = originalFetch;
  }
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
