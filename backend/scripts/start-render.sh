#!/usr/bin/env bash
set -Eeuo pipefail
backend=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
environment="$backend/.runtime/linux-renderer/environment.sh"
[[ -f "$environment" ]] || { echo 'Renderer runtime missing: run scripts/provision-renderer.sh during build.' >&2; exit 1; }
source "$environment"
cd "$backend"
npm run renderer:check
exec npm start
