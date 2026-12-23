#!/usr/bin/env bash
# Copia third_party/mast (submódulo fijado) a build/mast-src y aplica los
# stubs de wasm/. Nunca modifica el submódulo.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/third_party/mast"
DST="$ROOT/build/mast-src"
PINNED_COMMIT="8267d1236136adce25557acfe4245dd5a70e697f"

if [ ! -f "$SRC/mast_analysis/mast_analysis.adb" ]; then
  echo "ERROR: falta el submódulo third_party/mast." >&2
  echo "Ejecuta: git submodule update --init --recursive" >&2
  exit 1
fi

if [ -e "$SRC/.git" ]; then
  ACTUAL="$(git -C "$SRC" rev-parse HEAD)"
  if [ "$ACTUAL" != "$PINNED_COMMIT" ] && [ "${ALLOW_MAST_REV:-0}" != "1" ]; then
    echo "ERROR: third_party/mast está en $ACTUAL y se esperaba $PINNED_COMMIT." >&2
    echo "Fija el submódulo al commit esperado (o exporta ALLOW_MAST_REV=1 para saltar la comprobación)." >&2
    exit 1
  fi
fi

rm -rf "$DST"
mkdir -p "$ROOT/build"
cp -R "$SRC" "$DST"
rm -rf "$DST/.git"

# Proyecto GPR específico de WebAssembly y stubs de herramientas no soportadas.
cp "$ROOT/wasm/mast_analysis_wasm.gpr" "$DST/mast_analysis/"
cp "$ROOT"/wasm/stubs/*.adb "$DST/mast_analysis/"

echo "Fuentes de MAST preparadas en $DST"
