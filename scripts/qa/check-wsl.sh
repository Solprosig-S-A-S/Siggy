#!/usr/bin/env bash
set -euo pipefail

printf 'Puertos QA en Ubuntu:\n'
ss -lnt | awk 'NR==1 || $4 ~ /:(5632[0-9]|54324)$/'
printf '\nContenedores QA:\n'
docker ps --filter 'name=siggy-qa' --format '{{.Names}} {{.Status}}'
curl --fail --silent --show-error --output /dev/null --max-time 5 http://127.0.0.1:56321/auth/v1/health
