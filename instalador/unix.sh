#!/bin/bash
# Busca Node 24 o posterior; si falta, ofrece descargar el oficial dentro de .runtime/.
# No usa sudo ni cambia nada fuera de esta carpeta.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 1
MIRROR="${MONITOS_NODE_MIRROR:-https://nodejs.org/dist/latest-v24.x}"
LOCAL="$ROOT/.runtime/node/bin/node"

fail() {
  printf '\n  %s\n\n' "$1"
  [ -t 0 ] && read -r -p "  Presiona Enter para cerrar. " _
  exit 1
}
good() { [ -x "$1" ] && [ "$("$1" -p 'Number(process.versions.node.split(".")[0]) >= 24' 2>/dev/null)" = "true" ]; }

find_node() {
  [ -n "$MONITOS_IGNORE_SYSTEM_NODE" ] || for candidate in "$(command -v node)" /opt/homebrew/bin/node /usr/local/bin/node "$HOME"/.nvm/versions/node/*/bin/node; do
    if good "$candidate"; then NODE="$candidate"; return 0; fi
  done
  if good "$LOCAL"; then NODE="$LOCAL"; return 0; fi
  return 1
}

download_node() {
  case "$(uname -s)" in Darwin) os=darwin ;; Linux) os=linux ;; *) fail "Este sistema no es compatible con el instalador." ;; esac
  case "$(uname -m)" in arm64|aarch64) arch=arm64 ;; x86_64) arch=x64 ;; *) fail "Este procesador no es compatible. Instala Node 24 desde https://nodejs.org" ;; esac
  # Una terminal bajo Rosetta dice x86_64 en un Mac con chip de Apple.
  [ "$os" = darwin ] && [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ] && arch=arm64
  printf '\n  A tu equipo le falta Node.js, el motor que usa Monoficina.\n'
  printf '  Podemos descargar la versión oficial de nodejs.org (unos 50 MB) y guardarla\n  dentro de la carpeta de Monoficina, sin tocar el resto de tu equipo.\n\n'
  read -r -p "  ¿Descargarla ahora? [S/n] " answer || fail "No se descargó nada."
  case "$answer" in [nN]*) fail "No se descargó nada. También puedes instalar Node 24 desde https://nodejs.org y volver a abrir Monoficina." ;; esac

  tmp="$(mktemp -d)" || fail "No hay espacio temporal disponible."
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL "$MIRROR/SHASUMS256.txt" -o "$tmp/sums" || fail "No pudimos conectar con nodejs.org. Revisa tu internet y vuelve a intentarlo."
  line="$(grep -E "  node-v[0-9.]+-$os-$arch\.tar\.gz$" "$tmp/sums" | head -1)"
  file="${line##* }"
  [ -n "$file" ] || fail "No encontramos una versión de Node para este equipo."
  printf '\n  Descargando %s\n' "$file"
  curl -fL --progress-bar "$MIRROR/$file" -o "$tmp/$file" || fail "La descarga se interrumpió. Vuelve a intentarlo."
  if command -v shasum >/dev/null; then actual="$(shasum -a 256 "$tmp/$file")"; else actual="$(sha256sum "$tmp/$file")"; fi
  [ "${actual%% *}" = "${line%% *}" ] || fail "El archivo descargado no coincide con el oficial. No se instaló nada."
  mkdir "$tmp/node" && tar -xzf "$tmp/$file" -C "$tmp/node" --strip-components 1 || fail "No pudimos abrir el archivo descargado."
  mkdir -p "$ROOT/.runtime" && rm -rf "$ROOT/.runtime/node" && mv "$tmp/node" "$ROOT/.runtime/node" || fail "No pudimos guardar Node en la carpeta de Monoficina."
  rm -rf "$tmp"
  good "$LOCAL" || fail "Node se descargó, pero no funciona en este equipo. Instala Node 24 desde https://nodejs.org"
  NODE="$LOCAL"
}

find_node || download_node
exec "$NODE" bin/monoficina.mjs
