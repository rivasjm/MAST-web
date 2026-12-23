#!/usr/bin/env bash
# Prepares a private copy of the WASI runtime under build/ and adds the
# GNAT Ada.Numerics runtime units needed by MAST's priority/scheduling
# parameter assignment tools. The prebuilt toolchain is never modified.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PREFIX="${GNAT_LLVM_PREFIX:?GNAT_LLVM_PREFIX must be set}"
SRC_RTS="$PREFIX/lib/gnat-llvm/wasm32/rts-wasm-wasi-eh"
DST_RTS="$ROOT/build/rts-wasm-wasi-eh"
RUNTIME_SRC="$ROOT/wasm/runtime"

if [ ! -d "$SRC_RTS" ]; then
  echo "ERROR: runtime directory not found: $SRC_RTS" >&2
  exit 1
fi
if [ ! -d "$RUNTIME_SRC" ]; then
  echo "ERROR: vendored runtime sources not found: $RUNTIME_SRC" >&2
  exit 1
fi

rm -rf "$DST_RTS"
mkdir -p "$ROOT/build"
cp -R "$SRC_RTS" "$DST_RTS"
chmod -R u+w "$DST_RTS"

# Install missing runtime numerics units into the private RTS copy.
for src in "$RUNTIME_SRC"/*.ad[bs]; do
  base="$(basename "$src")"
  if [ ! -f "$DST_RTS/adainclude/$base" ]; then
    cp "$src" "$DST_RTS/adainclude/$base"
  fi
done

LLVM_GCC="${LLVM_GCC:-$PREFIX/bin/llvm-gcc}"
if [ ! -x "$LLVM_GCC" ]; then
  LLVM_GCC="$(command -v llvm-gcc || true)"
fi
if [ -z "$LLVM_GCC" ] || [ ! -x "$LLVM_GCC" ]; then
  echo "ERROR: llvm-gcc not found (set LLVM_GCC or GNAT_LLVM_PREFIX)." >&2
  exit 1
fi

find_tool() {
  local name="$1"
  if [ -x "$PREFIX/bin/$name" ]; then
    printf '%s\n' "$PREFIX/bin/$name"
    return 0
  fi
  command -v "$name" || true
}

LLVM_AR="${LLVM_AR:-$(find_tool llvm-ar)}"
LLVM_RANLIB="${LLVM_RANLIB:-$(find_tool llvm-ranlib)}"
if [ -z "$LLVM_AR" ] || [ ! -x "$LLVM_AR" ]; then
  echo "ERROR: llvm-ar not found (set LLVM_AR or install it)." >&2
  exit 1
fi

new_objs=()
compile_unit() {
  local unit="$1"
  local src=""
  if [ -f "$DST_RTS/adainclude/$unit.adb" ]; then
    src="$unit.adb"
  elif [ -f "$DST_RTS/adainclude/$unit.ads" ]; then
    src="$unit.ads"
  else
    return 0
  fi
  echo "Compiling missing WASI runtime unit $unit ..."
  (
    cd "$DST_RTS/adalib"
    "$LLVM_GCC" -c -gnatpg -nostdinc -I"$DST_RTS/adainclude" \
      --target=wasm32 -gnateT="$DST_RTS/target.atp" \
      "$DST_RTS/adainclude/$src"
  )
  if [ -f "$DST_RTS/adalib/$unit.o" ]; then
    new_objs+=("$unit.o")
  fi
}

# Dependency order for the few units that may be absent from the stock RTS.
for unit in a-numeri a-nubinu a-nuelfu s-ransee s-rannum a-nuflra a-nudira; do
  if [ ! -f "$DST_RTS/adalib/$unit.ali" ]; then
    compile_unit "$unit"
  fi
done

if [ "${#new_objs[@]}" -gt 0 ]; then
  (
    cd "$DST_RTS/adalib"
    chmod u+w libgnat.a
    "$LLVM_AR" q libgnat.a "${new_objs[@]}"
    if [ -n "$LLVM_RANLIB" ] && [ -x "$LLVM_RANLIB" ]; then
      "$LLVM_RANLIB" libgnat.a
    else
      "$LLVM_AR" s libgnat.a
    fi
    rm -f "${new_objs[@]}"
  )
fi

if [ ! -f "$DST_RTS/adalib/a-nudira.ali" ]; then
  echo "ERROR: Ada.Numerics.Discrete_Random was not added to the WASI runtime." >&2
  exit 1
fi

echo "WASI runtime ready at $DST_RTS"
