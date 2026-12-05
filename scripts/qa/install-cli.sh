#!/usr/bin/env bash
set -euo pipefail

directory=/opt/siggy-qa
mkdir -p "$directory"
if [[ ! -x "$directory/supabase" ]]; then
    archive_url=https://github.com/supabase/cli/releases/download/v3.5.0/supabase_linux_amd64.tar.gz
    curl --fail --silent --show-error --location "$archive_url" |
        tar -xz --directory "$directory" supabase
fi
"$directory/supabase" --version
