#!/usr/bin/env bash
# Diagnostics are intentionally best-effort; the caller retains the failing status.
set -uo pipefail
runtime=${1:?Runtime directory required}
program="$runtime/root/usr/lib/libreoffice/program"
echo '--- Rootless LibreOffice initialization diagnostics ---'
for rc in fundamentalrc unorc bootstraprc redirectrc; do
  echo "BOOTSTRAP $program/$rc"
  if [[ -r "$program/$rc" ]]; then
    grep -E '^(BRAND_|CONFIGURATION_LAYERS|UNO_|URE_|UserInstallation)' "$program/$rc" || true
  else echo 'MISSING OR UNREADABLE'; fi
done
for file in types.rdb services.rdb types/offapi.rdb types/oovbaapi.rdb services/services.rdb; do
  if [[ -s "$program/$file" ]]; then echo "REGISTRY OK: $file"; else echo "REGISTRY MISSING: $program/$file"; fi
done
if [[ ! -s "$runtime/root/etc/libreoffice/registry/main.xcd" ]]; then echo 'REGISTRY MISSING: private etc/libreoffice/registry/main.xcd'; fi
for dir in "$program" "$runtime/root/etc/libreoffice" "$runtime/root/usr/lib/libreoffice/share" "$runtime/libs"; do
  [[ -d "$dir" ]] || continue
  while IFS= read -r -d '' link; do
    [[ -e "$link" ]] || echo "BROKEN LINK: $link -> $(readlink "$link")"
  done < <(find "$dir" -type l -print0)
done
if command -v ldd >/dev/null; then
  for binary in "$program/soffice.bin" "$program/libreglo.so" "$program/libuno_cppuhelpergcc3.so.3" "$program/libmergedlo.so" "$program/libbootstraplo.so" "$program/libswlo.so"; do
    [[ -f "$binary" ]] || continue
    echo "LIBRARIES $binary"
    LD_LIBRARY_PATH="$program:$runtime/libs" ldd "$binary" 2>&1 |
      awk '/not found|libuno|libreglo|libstdc\+\+|libgcc|libc\.so|libxml|libicu|ld-linux|not a dynamic|error while/' || true
  done
fi
