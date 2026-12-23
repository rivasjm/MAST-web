#!/usr/bin/env bash
# Copies third_party/mast (pinned submodule) to build/mast-src, applies the
# WebAssembly compatibility patch, and installs the custom GPR project.
# Never modifies the submodule.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/third_party/mast"
DST="$ROOT/build/mast-src"
PINNED_COMMIT="8267d1236136adce25557acfe4245dd5a70e697f"
PATCH="$ROOT/wasm/patches/mast-wasm.patch"

if [ ! -f "$SRC/mast_analysis/mast_analysis.adb" ]; then
  echo "ERROR: missing third_party/mast submodule." >&2
  echo "Run: git submodule update --init --recursive" >&2
  exit 1
fi

if [ -e "$SRC/.git" ]; then
  ACTUAL="$(git -C "$SRC" rev-parse HEAD)"
  if [ "$ACTUAL" != "$PINNED_COMMIT" ] && [ "${ALLOW_MAST_REV:-0}" != "1" ]; then
    echo "ERROR: third_party/mast is at $ACTUAL and expected $PINNED_COMMIT." >&2
    echo "Pin the submodule to the expected commit (or export ALLOW_MAST_REV=1 to skip the check)." >&2
    exit 1
  fi
fi

rm -rf "$DST"
mkdir -p "$ROOT/build"
cp -R "$SRC" "$DST"
rm -rf "$DST/.git"

# Remove the timed async-abort selects that are unsupported by the WASI
# runtime; the Web Worker enforces execution timeouts by terminating the WASM.
if [ ! -f "$PATCH" ]; then
  echo "ERROR: missing patch $PATCH" >&2
  exit 1
fi
patch -p1 -d "$DST" --batch --forward < "$PATCH"

# WebAssembly-specific GPR project.
cp "$ROOT/wasm/mast_analysis_wasm.gpr" "$DST/mast_analysis/"

echo "MAST sources prepared in $DST"
