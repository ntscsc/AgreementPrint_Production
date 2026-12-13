#!/usr/bin/env bash
# Run against an extracted private Debian package tree, never against /usr or /etc.
set -Eeuo pipefail
runtime=$(realpath -e -- "${1:?Usage: initialize-rootless-office.sh runtime-directory}")
root="$runtime/root"
program="$root/usr/lib/libreoffice/program"
defaults="$root/usr/lib/libreoffice/share/.registry"
[[ -d "$program" && -d "$defaults" ]] || { echo 'Extracted LibreOffice program or registry defaults missing.' >&2; exit 1; }

# Debian postinst uses ucf to install these shipped defaults into /etc. Replicate
# only that file initialization privately; do not run ucf/dpkg/AppArmor/triggers.
mkdir -p "$root/etc/libreoffice/registry" "$root/var/lib/libreoffice/share/prereg/bundled" "$root/var/spool/libreoffice/uno_packages/cache"
cp -an -- "$defaults/." "$root/etc/libreoffice/registry/"

# Repair package links after creating their generated targets. This includes
# share/registry -> /etc/libreoffice/registry and the writable extension caches.
while IFS= read -r -d '' link; do
  target=$(readlink "$link")
  if [[ "$target" == /* && -e "$root$target" ]]; then
    ln -sfn -- "$root$target" "$link"
  fi
done < <(find "$root" -type l -print0)

# Preserve ORIGIN-relative UNO_TYPES/UNO_SERVICES and the packaged registries.
# Relocate absolute file URLs, including CONFIGURATION_LAYERS in fundamentalrc.
# Match URL roots so re-running initialization cannot double-prefix a path.
while IFS= read -r -d '' rc; do
  sed -i "s|file:///usr/lib/libreoffice|file://$root/usr/lib/libreoffice|g; s|file:///usr/lib/ure|file://$root/usr/lib/ure|g; s|file:///usr/share/libreoffice|file://$root/usr/share/libreoffice|g; s|file:///etc/libreoffice|file://$root/etc/libreoffice|g; s|file:///var/lib/libreoffice|file://$root/var/lib/libreoffice|g; s|file:///var/spool/libreoffice|file://$root/var/spool/libreoffice|g" "$rc"
done < <(find "$program" "$root/etc/libreoffice" -type f \( -name '*rc' -o -name '*.ini' \) -print0)

for file in fundamentalrc unorc bootstraprc types.rdb services.rdb types/offapi.rdb types/oovbaapi.rdb services/services.rdb; do
  [[ -s "$program/$file" && -r "$program/$file" ]] || { echo "Missing/unreadable UNO bootstrap or registry: $program/$file" >&2; exit 1; }
done
[[ -s "$root/etc/libreoffice/registry/main.xcd" ]] || { echo 'Debian main.xcd initialization failed.' >&2; exit 1; }
[[ $(realpath -e "$root/usr/lib/libreoffice/share/registry") == "$root/etc/libreoffice/registry" ]] || { echo 'LibreOffice share/registry does not resolve to its private configuration.' >&2; exit 1; }
echo 'Private Debian LibreOffice registry/bootstrap initialization complete.'
