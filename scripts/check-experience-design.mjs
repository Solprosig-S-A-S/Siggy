import {build} from "esbuild";
import assert from "node:assert/strict";

const bundle=await build({entryPoints:["src/services/experienceDesign.ts"],bundle:true,format:"esm",write:false});
const {buildStages,reviewCandidate,editorialReview,experienceBrief}=await import("data:text/javascript;base64,"+Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const step={name:"Inicio",minutes:15,goal:"Identificar",action:"Comparar señales",materials:"Fichas"};
const phases=buildStages([step,{...step,minutes:45,name:"Estación"}],60);
assert.deepEqual(phases.map(p=>[p.minuto_inicio,p.minuto_fin]),[[0,15],[15,60]]);
assert.throws(()=>buildStages([step],60));
assert.throws(()=>buildStages([{...step,minutes:0}],0));
const method="El grupo recorre la estación en parejas para contrastar las decisiones y comprobar los resultados.";
const row={linea:"LUDICA_VIVENCIAL",titulo:"Ejemplo",descripcion_metodologica:method,fases_cronograma:phases};
assert.match(experienceBrief(row),/Materiales · Fichas/);
const q={estado:"APROBADO_LIDER",linea_operativa:row.linea,empresa_nombre:"Prueba [A]",empresa_nit:"123456",
  propuesta_tecnica_payload:{titulo:"Actividad de PRUEBA [A]",objetivo:"Revisar 123456",metodologia:method,cronograma:phases},
  propuesta_economica_payload:{privado:"no copiar"}};
const copy=reviewCandidate(q);
assert.doesNotMatch(JSON.stringify(copy),/PRUEBA|123456|no copiar/);
assert.deepEqual(buildStages(copy.stages,60),phases);
assert.equal(reviewCandidate({...q,estado:"BORRADOR_IA"}),undefined);
assert.equal(reviewCandidate({...q,linea_operativa:"TECNICA_HIGIENE"}),undefined);
const draft={phases,methodology:method,objective:"Analizar",expectedImpact:"Verificar"};
assert.match(editorialReview(draft,[row],"LUDICA",60).join(" "),/similares/);
assert.doesNotMatch(editorialReview(draft,[row],"NO_LUDICA",60).join(" "),/similares/);
assert.match(editorialReview(draft,[row],"LUDICA",30).join(" "),/tiempos/);
console.log("OK · copia pedagógica, protección de campos, cronograma, materiales y revisión por línea.");
