#!/usr/bin/env bash
set -Eeuo pipefail
on_error() {
  local status=$? line=$1
  echo "Renderer provisioning failed at line $line (status $status)" >&2
  if [[ -n ${runtime:-} && -d "$runtime/root" ]]; then
    bash "$backend/scripts/diagnose-rootless-office.sh" "$runtime" >&2 || true
  fi
  exit "$status"
}
trap 'on_error "$LINENO"' ERR
backend=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
runtime="$backend/.runtime/linux-renderer"
[[ $(uname -s) == Linux ]] || { echo 'Provisioning requires Linux/Debian, not Windows.' >&2; exit 1; }
source /etc/os-release
[[ ${ID:-} == debian && ${VERSION_ID:-} == 12 ]] || { echo 'Only Debian 12 is validated by this provisioning layout.' >&2; exit 1; }
for tool in apt-get dpkg-deb dpkg realpath sha256sum; do command -v "$tool" >/dev/null || { echo "Missing build tool: $tool" >&2; exit 1; }; done
# A new private staging tree prevents cached package versions being mixed.
mkdir -p "$backend/.runtime"
stage=$(mktemp -d "$backend/.runtime/renderer-stage.XXXXXX")
mkdir -p "$stage/apt/lists/partial" "$stage/apt/archives/partial" "$stage/root"
touch "$stage/apt/status"
[[ -r /usr/share/keyrings/debian-archive-keyring.gpg ]] || { echo 'Debian archive signing keyring is missing.' >&2; exit 1; }
cat > "$stage/sources.list" <<'EOF'
deb [signed-by=/usr/share/keyrings/debian-archive-keyring.gpg] https://deb.debian.org/debian bookworm main
deb [signed-by=/usr/share/keyrings/debian-archive-keyring.gpg] https://deb.debian.org/debian bookworm-updates main
deb [signed-by=/usr/share/keyrings/debian-archive-keyring.gpg] https://security.debian.org/debian-security bookworm-security main
EOF
apt_options=(-o "Dir::Etc::sourcelist=$stage/sources.list" -o Dir::Etc::sourceparts=- -o "Dir::State::lists=$stage/apt/lists" -o "Dir::State::status=$stage/apt/status" -o "Dir::Cache::archives=$stage/apt/archives" -o "Dir::Log=$stage/apt" -o Debug::NoLocking=true -o "APT::Sandbox::User=$(id -un)" -o APT::Get::AllowUnauthenticated=false)
# Explicit Debian sources/keyring retain signature and package-hash verification.
# Empty private dpkg status asks APT for the complete dependency closure, not only
# packages absent on the build machine. No system package is installed or changed.
apt-get "${apt_options[@]}" update
requested=(libreoffice-writer-nogui fontconfig fonts-noto-core fonts-liberation2)
if [[ -n ${RENDERER_PACKAGES_LOCK:-} ]]; then
  [[ -r "$RENDERER_PACKAGES_LOCK" ]] || { echo 'RENDERER_PACKAGES_LOCK is not readable.' >&2; exit 1; }
  mapfile -t requested < "$RENDERER_PACKAGES_LOCK"
  ((${#requested[@]})) || { echo 'Empty package lock.' >&2; exit 1; }
  liberation_locked=false
  for spec in "${requested[@]}"; do
    [[ "$spec" =~ ^[a-z0-9][a-z0-9+.-]*=[a-zA-Z0-9.+:~_-]+$ ]] || { echo 'Invalid package=version entry in lock.' >&2; exit 1; }
    if [[ "$spec" == fonts-liberation2=* ]]; then liberation_locked=true; fi
  done
  "$liberation_locked" || { echo 'Package lock must include fonts-liberation2; regenerate the older lock for the approved font policy.' >&2; exit 1; }
fi
apt-get "${apt_options[@]}" --download-only --no-install-recommends -y install "${requested[@]}"
shopt -s nullglob
packages=("$stage"/apt/archives/*.deb)
((${#packages[@]})) || { echo 'APT returned no packages.' >&2; exit 1; }
for package in "${packages[@]}"; do
  dpkg-deb -f "$package" Package Version Architecture >> "$stage/packages.txt"
  printf '%s=%s\n' "$(dpkg-deb -f "$package" Package)" "$(dpkg-deb -f "$package" Version)" >> "$stage/packages.lock"
  sha256sum "$package" | sed "s|$stage/apt/archives/||" >> "$stage/packages.sha256"
  dpkg-deb -x "$package" "$stage/root"
done
LC_ALL=C sort -o "$stage/packages.lock" "$stage/packages.lock"
if [[ -n ${RENDERER_PACKAGES_LOCK:-} ]]; then
  diff -u <(LC_ALL=C sort "$RENDERER_PACKAGES_LOCK") "$stage/packages.lock" || { echo 'Resolved dependency closure differs from the approved package lock.' >&2; exit 1; }
fi
[[ "$runtime" == "$backend/.runtime/linux-renderer" && "$backend" != / ]] || exit 1
rm -rf -- "$runtime"
mv -- "$stage" "$runtime"
mkdir -p "$runtime/bin" "$runtime/libs" "$runtime/fonts" "$runtime/font-cache"
bash "$backend/scripts/initialize-rootless-office.sh" "$runtime"
# Keep the host's glibc/loader paired. Use the extracted dependency closure for
# other shared libraries, without changing Node's or Chromium's library lookup.
# Only collect the top-level system/multiarch libraries. Nested Perl/Python/Ruby
# extensions and application plugins must keep their original directory scopes.
library_dirs=("$runtime/root/lib" "$runtime/root/usr/lib" "$runtime/root/lib64" "$runtime/root/usr/lib64"
  "$runtime/root"/lib/*-linux-gnu* "$runtime/root"/usr/lib/*-linux-gnu*)
while IFS= read -r -d '' library; do
  [[ "$library" == "$runtime/root/usr/lib/libreoffice/program/"* ]] && continue
  name=$(basename "$library")
  case "$name" in ld-linux*|libc.so*|libm.so*|libmvec.so*|libanl.so*|libBrokenLocale.so*|libthread_db.so*|libdl.so*|libpthread.so*|librt.so*|libresolv.so*|libutil.so*|libnss_*.so*) continue;; esac
  target=$(realpath -e "$library" 2>/dev/null) || continue
  [[ "$target" == "$runtime/root/"* ]] || continue
  [[ "$target" == "$runtime/root/usr/lib/libreoffice/program/"* ]] && continue
  if [[ -e "$runtime/libs/$name" ]] && ! cmp -s -- "$target" "$runtime/libs/$name"; then
    echo "Conflicting private library $name: $(readlink "$runtime/libs/$name") versus $target" >&2
    exit 1
  fi
  ln -sf -- "$target" "$runtime/libs/$name"
done < <(
  for directory in "${library_dirs[@]}"; do
    [[ -d "$directory" ]] || continue
    find -H "$directory" -maxdepth 1 \( -type f -o -type l \) -name '*.so*' -print0
  done
)
# Optional licensed source fonts take precedence over the approved free fallback.
if [[ -n ${ENGLISH_FONT_DIR:-} ]]; then
  for name in times.ttf timesbd.ttf timesi.ttf timesbi.ttf; do
    [[ -f "$ENGLISH_FONT_DIR/$name" ]] || { echo "Missing approved English font: $ENGLISH_FONT_DIR/$name" >&2; exit 1; }
    cp -- "$ENGLISH_FONT_DIR/$name" "$runtime/fonts/$name"
  done
fi
cat > "$runtime/fonts.conf" <<EOF
<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig><dir>/usr/share/fonts</dir><dir>/usr/local/share/fonts</dir><dir>$runtime/root/usr/share/fonts</dir><dir>$runtime/fonts</dir><cachedir>$runtime/font-cache</cachedir></fontconfig>
EOF
for tool in fc-match fc-cache fc-scan; do
  cat > "$runtime/bin/$tool" <<EOF
#!/usr/bin/env bash
set -euo pipefail
export FONTCONFIG_FILE='$runtime/fonts.conf'
export LD_LIBRARY_PATH='$runtime/libs'
exec '$runtime/root/usr/bin/$tool' "\$@"
EOF
  chmod +x "$runtime/bin/$tool"
done
cat > "$runtime/bin/soffice" <<EOF
#!/usr/bin/env bash
set -euo pipefail
export FONTCONFIG_FILE='$runtime/fonts.conf'
export LD_LIBRARY_PATH='$runtime/root/usr/lib/libreoffice/program:$runtime/libs'
export URE_BOOTSTRAP='vnd.sun.star.pathname:$runtime/root/usr/lib/libreoffice/program/fundamentalrc'
exec '$runtime/root/usr/lib/libreoffice/program/soffice' "\$@"
EOF
chmod +x "$runtime/bin/soffice"
cat > "$runtime/environment.sh" <<EOF
export PATH='$runtime/bin':"\$PATH"
export FONTCONFIG_FILE='$runtime/fonts.conf'
export LIBREOFFICE_PATH='$runtime/bin/soffice'
EOF
source "$runtime/environment.sh"
fc-cache -f
[[ $(fc-match -f '%{family}' 'Noto Sans Tamil') == *'Noto Sans Tamil'* ]] || { echo 'Noto Sans Tamil was not found by private fontconfig.' >&2; exit 1; }
# Prefer Times New Roman only when its complete four-face family is available.
declare -A source_faces=()
for style in Regular Bold Italic 'Bold Italic'; do
  if [[ $(fc-match -f '%{family}' "Times New Roman:style=$style") == *'Times New Roman'* ]]; then
    source_faces["$(fc-match -f '%{file}' "Times New Roman:style=$style")"]=1
  fi
done
if ((${#source_faces[@]} != 4)); then
  sed -i 's|</fontconfig>|<alias binding="same"><family>Times New Roman</family><prefer><family>Liberation Serif</family></prefer></alias></fontconfig>|' "$runtime/fonts.conf"
fi
declare -A english_faces=()
for style in Regular Bold Italic 'Bold Italic'; do
  match=$(fc-match -f '%{family}' "Times New Roman:style=$style")
  [[ "$match" == *'Times New Roman'* || "$match" == *'Liberation Serif'* ]] || { echo "Approved English font ($style) unavailable: expected Times New Roman or Liberation Serif." >&2; exit 1; }
  english_faces["$(fc-match -f '%{file}' "Times New Roman:style=$style")"]=1
done
((${#english_faces[@]} == 4)) || { echo 'Four distinct approved English faces (regular/bold/italic/bold italic) are required.' >&2; exit 1; }
if [[ -n ${ENGLISH_FONT_DIR:-} ]]; then
  for name in times.ttf timesbd.ttf timesi.ttf timesbi.ttf; do
    [[ $(fc-scan -f '%{family}' "$runtime/fonts/$name") == *'Times New Roman'* ]] || { echo "Not an approved Times New Roman face: $name" >&2; exit 1; }
  done
fi
"$LIBREOFFICE_PATH" --headless --version
# Check actual Writer export as well as executable discovery. No customer data.
probe=$(mktemp -d)
printf 'Synthetic renderer provisioning check\n' > "$probe/probe.txt"
"$LIBREOFFICE_PATH" "-env:UserInstallation=file://$probe/profile" --headless --convert-to pdf:writer_pdf_Export --outdir "$probe" "$probe/probe.txt"
[[ -s "$probe/probe.pdf" ]] || { echo 'Writer PDF export failed.' >&2; exit 1; }
rm -rf -- "$probe"
echo "Rootless Writer/font provisioning complete; manifests: $runtime/packages.txt and packages.sha256"
