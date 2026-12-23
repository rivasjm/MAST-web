#!/usr/bin/env node
// Regenera los golden tests a partir de un binario NATIVO de mast_analysis de
// MAST 1.7.0.1 (mismo código fuente que third_party/mast). Uso:
//   MAST_REF_BIN=/ruta/a/mast_analysis node tests/parity/update-goldens.mjs
//
// Los golden se guardan normalizados (solo Generation_Profile, Generation_Date
// y Generation_Tool) y se ejecutan con el fichero copiado como model.txt para
// que la línea "Parsing input file:" coincida con la ejecución WASM.
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeMastOutput } from './normalize.mjs';
import { ALL_CASES } from './cases.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const REF_BIN = process.env.MAST_REF_BIN;

if (!REF_BIN) {
  console.error('ERROR: define MAST_REF_BIN apuntando al binario nativo de mast_analysis.');
  process.exit(1);
}
if (!existsSync(REF_BIN)) {
  console.error(`ERROR: no existe ${REF_BIN}`);
  process.exit(1);
}

const goldenDir = path.join(HERE, 'golden');
mkdirSync(goldenDir, { recursive: true });

const manifest = [];
let failures = 0;
for (const testCase of ALL_CASES) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mast-golden-'));
  try {
    copyFileSync(
      path.join(ROOT, 'third_party', 'mast', 'examples', `${testCase.model}.txt`),
      path.join(dir, 'model.txt'),
    );
    const result = spawnSync(
      REF_BIN,
      [testCase.tool, ...testCase.args, 'model.txt'],
      { cwd: dir, encoding: 'utf8', timeout: 60_000 },
    );
    if (result.error) throw result.error;
    const normalized = normalizeMastOutput(result.stdout ?? '');
    const fileName = `${testCase.model}.${testCase.tool}.out`;
    writeFileSync(path.join(goldenDir, fileName), normalized);
    manifest.push({
      model: testCase.model,
      tool: testCase.tool,
      args: testCase.args,
      exitCode: result.status,
      golden: fileName,
      lines: normalized.split('\n').length - 1,
    });
    console.log(
      `golden ${fileName} (exit ${result.status}, ${normalized.split('\n').length - 1} líneas)`,
    );
  } catch (error) {
    failures += 1;
    console.error(`FALLO generando ${testCase.model}/${testCase.tool}:`, error);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

writeFileSync(
  path.join(HERE, 'cases.json'),
  JSON.stringify({ reference: 'MAST 1.7.0.1 (binario nativo)', cases: manifest }, null, 2) + '\n',
);
console.log(`${manifest.length} goldens generados, ${failures} fallos.`);
process.exit(failures === 0 ? 0 : 1);
