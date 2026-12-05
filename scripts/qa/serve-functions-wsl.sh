#!/usr/bin/env bash
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
cd "$repo/tmp/siggy-qa"
export SUPABASE_TELEMETRY_DISABLED=1
exec /opt/siggy-qa/supabase functions serve --env-file supabase/functions/.env
