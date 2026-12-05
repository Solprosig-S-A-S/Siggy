#!/usr/bin/env bash
set -euo pipefail

repo=$(cd "$(dirname "$0")/../.." && pwd)
cd "$repo/tmp/siggy-qa"
cli=/opt/siggy-qa/supabase
export SUPABASE_TELEMETRY_DISABLED=1
systemctl start docker
docker network inspect siggy-qa-local >/dev/null 2>&1 ||
    docker network create -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 siggy-qa-local >/dev/null
"$cli" start --network-id siggy-qa-local -x studio,postgres-meta,logflare,vector,imgproxy,supavisor > start.log 2>&1
"$cli" status -o json > keys.json 2> status.log
if [[ ! -s localhost.key || ! -s localhost.crt ]]; then
    openssl req -x509 -newkey rsa:2048 -nodes -keyout localhost.key -out localhost.crt -days 30 -subj /CN=localhost -addext subjectAltName=DNS:localhost,IP:127.0.0.1 2> tls.log
fi
printf 'Supabase QA preparado.\n'
