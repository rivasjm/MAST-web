#!/usr/bin/env node
// Runs mast_analysis.wasm under Node/WASI (node:wasi) in a working directory
// that must contain model.txt. Usage:
//   node run-wasi.mjs <wasm> <tool> [options...] model.txt
import { readFileSync } from 'node:fs';
import { WASI } from 'node:wasi';

const [wasmPath, tool, ...rest] = process.argv.slice(2);
if (!wasmPath || !tool) {
  console.error('Usage: node run-wasi.mjs <mast_analysis.wasm> <tool> [options...] model.txt');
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
