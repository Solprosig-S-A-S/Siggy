$ErrorActionPreference = "Stop"
$repo = Resolve-Path (Join-Path $PSScriptRoot "../..")
$qa = Join-Path $repo "tmp/siggy-qa"
$keys = Get-Content -Raw -LiteralPath (Join-Path $qa "keys.json") | ConvertFrom-Json
if ($keys.API_URL -ne "http://127.0.0.1:56321" -or -not $keys.ANON_KEY) {
    throw "Se requiere la configuración de Supabase QA local."
}
$flutterProject = Join-Path (Split-Path $repo) "02_CalendarioSolprosig"
$arguments = @(
    "build", "web", "--no-pub", "--no-wasm-dry-run", "--pwa-strategy=none",
    "--base-href=/flutter/", "--output", (Join-Path $qa "flutter"),
    "--dart-define=SUPABASE_URL=https://localhost:5188",
    "--dart-define=SUPABASE_ANON_KEY=$($keys.ANON_KEY)"
)
Push-Location $flutterProject
try {
    flutter @arguments
    if ($LASTEXITCODE -ne 0) { throw "Flutter Web no se pudo compilar." }
} finally {
    Pop-Location
}
