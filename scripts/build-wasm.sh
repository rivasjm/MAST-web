#!/usr/bin/env bash
# Compila mast_analysis (Ada real de MAST) a wasm32-wasip1 con GNAT-LLVM.
#
# Variables de entorno:
#   GNAT_LLVM_PREFIX       raiz de GNAT-LLVM (se deduce de llvm-gcc si no se indica)
#   GNAT_LLVM_RESOURCE_DIR directorio de recursos clang (por defecto
#                          $GNAT_LLVM_PREFIX/lib/clang/21)
#   GPRBUILD               ruta a gprbuild (por defecto: el del PATH)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [ -z "${GNAT_LLVM_PREFIX:-}" ]; then
  if command -v llvm-gcc >/dev/null 2>&1; then
    GNAT_LLVM_PREFIX="$(cd "$(dirname "$(command -v llvm-gcc)")/.." && pwd)"
  else
    echo "ERROR: define GNAT_LLVM_PREFIX o añade el bin de GNAT-LLVM al PATH." >&2
    exit 1
  fi
fi
if [ ! -x "$GNAT_LLVM_PREFIX/bin/llvm-gcc" ]; then
  echo "ERROR: no se encuentra $GNAT_LLVM_PREFIX/bin/llvm-gcc" >&2
  exit 1
fi

RESOURCE_DIR="${GNAT_LLVM_RESOURCE_DIR:-$GNAT_LLVM_PREFIX/lib/clang/21}"
if [ ! -d "$RESOURCE_DIR" ]; then
  echo "ERROR: no existe el directorio de recursos de clang: $RESOURCE_DIR" >&2
  echo "Define GNAT_LLVM_RESOURCE_DIR apuntando a un directorio que contenga lib/wasm32-unknown-wasip1/libclang_rt.builtins.a" >&2
  exit 1
fi

GPRBUILD_BIN="${GPRBUILD:-gprbuild}"
if ! command -v "$GPRBUILD_BIN" >/dev/null 2>&1; then
  echo "ERROR: gprbuild no está en el PATH (define GPRBUILD o instálalo)." >&2
  exit 1
fi

"$ROOT/scripts/prepare-mast.sh"

export PATH="$GNAT_LLVM_PREFIX/bin:$(dirname "$(command -v "$GPRBUILD_BIN")"):$PATH"

RTS_DIR="$GNAT_LLVM_PREFIX/lib/gnat-llvm/wasm32/rts-wasm-wasi-eh"
echo "Compilando mast_analysis.wasm con GNAT-LLVM en $GNAT_LLVM_PREFIX ..."
"$GPRBUILD_BIN" -p -j0 \
  -P "$ROOT/build/mast-src/mast_analysis/mast_analysis_wasm.gpr" \
  -XGNAT_LLVM_PREFIX="$GNAT_LLVM_PREFIX" \
  -XGNAT_LLVM_RESOURCE_DIR="$RESOURCE_DIR" \
  --target=llvm \
  --RTS="$RTS_DIR"

OUT="$ROOT/build/mast-src/mast_analysis/bin_wasm/mast_analysis.wasm"
if [ ! -f "$OUT" ]; then
  echo "ERROR: no se generó $OUT" >&2
  exit 1
fi

mkdir -p "$ROOT/build/wasm" "$ROOT/web/public"
cp "$OUT" "$ROOT/build/wasm/mast_analysis.wasm"
cp "$OUT" "$ROOT/web/public/mast_analysis.wasm"
ls -lh "$ROOT/build/wasm/mast_analysis.wasm"
echo "WASM listo en build/wasm/mast_analysis.wasm y web/public/mast_analysis.wasm"
