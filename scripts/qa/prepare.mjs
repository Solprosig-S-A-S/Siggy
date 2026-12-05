import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const workdir = resolve("tmp/siggy-qa");
const schema = join(workdir, "supabase");
mkdirSync(join(schema, "migrations"), { recursive: true });
const read = file => readFileSync(file, "utf8");
const config = read("supabase/config.toml")
  .replace(/^project_id = .*$/m, 'project_id = "siggy-qa"')
  .replace(/https?:\/\/localhost:5173/g, "https://localhost:5188")
  .replace(/5432([0-9])/g, "5632$1");
writeFileSync(join(schema, "config.toml"), config);
cpSync("src", join(workdir, "src"), { recursive: true });
cpSync("supabase/functions", join(schema, "functions"), {
  recursive: true,
  filter: source => !/(?:^|[\\/])\.env(?:\.|$)/.test(source)
});

// Preserve the schema and policies from the historical migrations without
// loading operational people, equipment, or supplier records into QA.
const strippedSeeds = new Set([
  "20261106000001_inventario_tecnologico_custodia.sql",
  "20261106000002_seed_inventario_tecnologico.sql",
  "20261107000003_pedidos_bodega_y_catalogo_insumos.sql",
  "20261112000001_seed_insumos_catalogo_master.sql",
  "20261112000002_seed_inventario_y_facilitadores_master.sql"
]);
for (const file of readdirSync("supabase/migrations").filter(name => name.endsWith(".sql"))) {
  let sql = read(join("supabase/migrations", file));
  if (strippedSeeds.has(file)) {
    sql = sql.replace(/^INSERT INTO public\.(inventario_tecnologico|facilitadores|validaciones_seguridad_social|insumos_catalogo)\b[\s\S]*?;[ \t]*\r?$/gm, "");
    if (/^INSERT INTO public\.(inventario_tecnologico|facilitadores|validaciones_seguridad_social|insumos_catalogo)\b/m.test(sql)) {
      throw new Error(`No se pudieron excluir los datos operativos de ${file}`);
    }
  }
  writeFileSync(join(schema, "migrations", file), sql);
}

writeFileSync(join(schema, "functions", ".env"), [
  "APP_SITE_URL=https://localhost:5188",
  "RESEND_API_KEY=local-fixture",
  "RESEND_FROM=SIGGY PRUEBA <siggy@example.test>",
  "LOGISTICS_CONTACT_EMAIL=logistica@example.test"
].join("\n"));

const functions = join(schema, "functions");
cpSync("scripts/qa/mail-fixture.ts", join(functions, "_shared", "mailFixture.ts"));
for (const name of ["dispatch-quote", "quote-acceptance", "quotation-logistics-mail", "technical-workflow", "manage-users"]) {
  const file = join(functions, name, "index.ts");
  let source = read(file);
  if (name === "dispatch-quote") {
    source = source.replace('if (!/^https:\\/\\/[A-Za-z0-9.-]+\\/?$/.test(site) || !secret)', 'if (site !== "https://localhost:5188" || !secret)');
  }
  if (name === "quote-acceptance") {
    source = source.replace('quotationPdfPath(reference, projectUrl,', 'quotationPdfPath(reference, "https://localhost:5188",')
      .replace('url: signed.signedUrl', 'url: new URL(new URL(signed.signedUrl).pathname + new URL(signed.signedUrl).search, "https://localhost:5188").href');
  }
  writeFileSync(file, 'import "../_shared/mailFixture.ts";\n' + source);
}
const pdf = join(functions, "render-pdf", "index.ts");
const signedUrl = 'new URL(new URL(signed.signedUrl).pathname + new URL(signed.signedUrl).search, "https://localhost:5188").href';
writeFileSync(pdf, read(pdf)
  .replace('quotationPdfPath(reference, Deno.env.get("SUPABASE_URL") || "",', 'quotationPdfPath(reference, "https://localhost:5188",')
  .replace('url: signed.signedUrl', 'url: ' + signedUrl)
  .replace("return data.signedUrl;", "return " + signedUrl.replaceAll("signed.signedUrl", "data.signedUrl") + ";"));
console.log(workdir);
