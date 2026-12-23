#!/usr/bin/env node
// Ejecuta mast_analysis.wasm bajo Node/WASI (node:wasi) sobre un directorio
// de trabajo que debe contener model.txt. Uso:
//   node run-wasi.mjs <wasm> <tool> [opciones...] model.txt
import { readFileSync } from 'node:fs';
import { WASI } from 'node:wasi';

const [wasmPath, tool, ...rest] = process.argv.slice(2);
if (!wasmPath || !tool) {
  console.error('Uso: node run-wasi.mjs <mast_analysis.wasm> <tool> [opciones...] model.txt');
  process.exit(2);
}

const wasi = new WASI({
  version: 'preview1',
  args: ['mast_analysis.wasm', tool, ...rest],
  env: { TZ: 'CET' },
  preopens: { '.': process.cwd() },
  returnOnExit: true,
});

const bytes = readFileSync(wasmPath);
const { instance } = await WebAssembly.instantiate(bytes, wasi.getImportObject());
process.exitCode = wasi.start(instance);
