#!/usr/bin/env bash
# Compiles mast_analysis (MAST's real Ada code) to wasm32-wasip1 with GNAT-LLVM.
#
# Environment variables:
#   GNAT_LLVM_PREFIX       GNAT-LLVM root (inferred from llvm-gcc if unset)
#   GNAT_LLVM_RESOURCE_DIR clang resource directory (defaults to
#                          $GNAT_LLVM_PREFIX/lib/clang/21)
#   GPRBUILD               path to gprbuild (defaults to the one in PATH)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [ -z "${GNAT_LLVM_PREFIX:-}" ]; then
  if command -v llvm-gcc >/dev/null 2>&1; then
    GNAT_LLVM_PREFIX="$(cd "$(dirname "$(command -v llvm-gcc)")/.." && pwd)"
  else
    echo "ERROR: set GNAT_LLVM_PREFIX or add the GNAT-LLVM bin directory to PATH." >&2
    exit 1
  fi
fi
if [ ! -x "$GNAT_LLVM_PREFIX/bin/llvm-gcc" ]; then
  echo "ERROR: $GNAT_LLVM_PREFIX/bin/llvm-gcc not found" >&2
  exit 1
fi

RESOURCE_DIR="${GNAT_LLVM_RESOURCE_DIR:-$GNAT_LLVM_PREFIX/lib/clang/21}"
if [ ! -d "$RESOURCE_DIR" ]; then
  echo "ERROR: clang resource directory does not exist: $RESOURCE_DIR" >&2
  echo "Set GNAT_LLVM_RESOURCE_DIR to a directory containing lib/wasm32-unknown-wasip1/libclang_rt.builtins.a" >&2
  exit 1
fi

GPRBUILD_BIN="${GPRBUILD:-gprbuild}"
if ! command -v "$GPRBUILD_BIN" >/dev/null 2>&1; then
  echo "ERROR: gprbuild is not on PATH (set GPRBUILD or install it)." >&2
  exit 1
fi

export GNAT_LLVM_PREFIX
export PATH="$GNAT_LLVM_PREFIX/bin:$(dirname "$(command -v "$GPRBUILD_BIN")"):$PATH"

"$ROOT/scripts/prepare-mast.sh"
"$ROOT/scripts/prepare-rts.sh"

RTS_DIR="$ROOT/build/rts-wasm-wasi-eh"
echo "Compiling mast_analysis.wasm with GNAT-LLVM at $GNAT_LLVM_PREFIX ..."
"$GPRBUILD_BIN" -p -j0 \
  -P "$ROOT/build/mast-src/mast_analysis/mast_analysis_wasm.gpr" \
  -XGNAT_LLVM_PREFIX="$GNAT_LLVM_PREFIX" \
  -XGNAT_LLVM_RESOURCE_DIR="$RESOURCE_DIR" \
  -XMAST_WASM_RTS="$RTS_DIR" \
  --target=llvm \
  --RTS="$RTS_DIR"

OUT="$ROOT/build/mast-src/mast_analysis/bin_wasm/mast_analysis.wasm"
if [ ! -f "$OUT" ]; then
  echo "ERROR: $OUT was not generated" >&2
  exit 1
fi

mkdir -p "$ROOT/build/wasm" "$ROOT/web/public"
cp "$OUT" "$ROOT/build/wasm/mast_analysis.wasm"
cp "$OUT" "$ROOT/web/public/mast_analysis.wasm"
ls -lh "$ROOT/build/wasm/mast_analysis.wasm"
echo "WASM ready at build/wasm/mast_analysis.wasm and web/public/mast_analysis.wasm"
