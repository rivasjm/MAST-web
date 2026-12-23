# Vendored GNAT runtime numerics units

These files are unmodified GNAT run-time sources from GCC 16.1.0 (`libgnat`),
used only when the prebuilt `rts-wasm-wasi-eh` runtime shipped with
GNAT-LLVM 16.1.5 does not include them (notably `Ada.Numerics.Discrete_Random`,
`a-nudira.ads/.adb`).

They are distributed under the GNU General Public License v3.0 or later with
the GCC Runtime Library Exception v3.1, like the rest of the GNAT runtime.
See the license headers in each file and `NOTICE`.

`scripts/prepare-rts.sh` copies the missing units into a private runtime tree
under `build/`, compiles them for `wasm32`, and appends them to `libgnat.a`;
the prebuilt toolchain directory is never modified.
