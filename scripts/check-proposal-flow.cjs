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
function find(node, predicate) {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) { for (const child of node) { const match = find(child, predicate); if (match) return match; } return null; }
  return predicate(node) ? node : find(node.props?.children, predicate);
}

(async () => {
  const seed = load("tests/fixtures/enterprise.ts");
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
  global.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    requests.push({ url, body });
    if (body.operation === "embed" || url.includes(":embedContent")) return { ok: true, json: async () => ({ model: "gemini-embedding-001", vector: Array(768).fill(.1), embedding: { values: Array(768).fill(.1) } }) };
    assert.ok(url.includes("gemini-gateway") || url.includes("/api/gemini") || url.includes(":generateContent"));
    if (responseMode === "quota") return { ok: false, status: 429, json: async () => ({ message: "Límite de cuota alcanzado en Gemini." }) };
    const payloadText = JSON.stringify(responseMode === "invalid" ? { titulo_intervencion: "Incompleta" } : generated);
    return { ok: true, json: async () => ({ model: "gemini-2.5-flash", text: payloadText, candidates: [{ content: { parts: [{ text: payloadText }] } }] }) };
  };
  try {
    const result = await runMultiAgentCognitivePipeline(params);
    const request = requests.find((item) => item.body?.parts || item.url.includes(":generateContent"));
    const promptText = request.body.parts?.[0]?.text || request.body.contents?.[0]?.parts?.[0]?.text || "";
    const schemaObj = request.body.schema || request.body.generationConfig?.responseJsonSchema;
    assert.ok(promptText.includes(params.generationOptions.instructions));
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
    const { generateBinaryPdfSalida1A } = load("src/services/pdfVectorCompiler.ts");
    const bytes = generateBinaryPdfSalida1A({
      consecutivo: "TEST-001", canal: "ARL_SURA", empresaNombre: "Empresa de prueba", empresaNit: "TEST", municipioDestino: "Cartagena", aforo: 17,
      duracionHoras: totalProposalMinutes(draft.phases) / 60, espacio: "ABIERTO",
      dinamica: { ...seed.BANCO_RAG_SEED[0], titulo: draft.title, objetivo_pedagogico: draft.objective },
      cronogramaEscalado: draft.phases, notasMetodologicas: draft.methodology, objetivosEspecificos: draft.specificObjectives,
      impactoEsperado: draft.expectedImpact, insumosIncluidos: [], zonaTransporte: seed.ZONAS_TRANSPORTE_SEED[0], facilitador: seed.FACILITADORES_PILA_SEED[0],
    });
    const pdf = new TextDecoder().decode(bytes);
    for (const text of ["Titulo editado", "Objetivo editado", "Metodo editado", "Impacto editado", "Actividad editada en campo"]) assert.ok(pdf.includes(text), text);
    console.log("OK: instructions reach Gemini; structured response validated; exact contiguous times; quota/invalid responses preserve draft; full editor updates content and minutes; PDF includes edits.");
  } finally {
    global.fetch = originalFetch;
  }
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
