#!/usr/bin/env node
// Runs all parity cases with the .wasm under Node/WASI and compares the
// normalized output and exit code against the native MAST golden tests.
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeMastOutput } from './normalize.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const RUN_WASI = path.join(HERE, 'run-wasi.mjs');

const wasmCandidates = [
  process.env.MAST_WASM,
  path.join(ROOT, 'build', 'wasm', 'mast_analysis.wasm'),
  path.join(ROOT, 'web', 'public', 'mast_analysis.wasm'),
].filter(Boolean);
const WASM = wasmCandidates.find((candidate) => existsSync(candidate));
if (!WASM) {
  console.error(
    'ERROR: mast_analysis.wasm not found. Run scripts/build-wasm.sh first.',
  );
  process.exit(1);
}

const manifest = JSON.parse(
  readFileSync(path.join(HERE, 'cases.json'), 'utf8'),
);
const cases = manifest.cases ?? manifest;

let failures = 0;
let passed = 0;
for (const testCase of cases) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mast-parity-'));
  try {
    copyFileSync(
      path.join(ROOT, 'third_party', 'mast', 'examples', `${testCase.model}.txt`),
      path.join(dir, 'model.txt'),
    );
    const result = spawnSync(
      process.execPath,
      [
        '--no-warnings',
        RUN_WASI,
        WASM,
        testCase.tool,
        ...(testCase.args ?? []),
        'model.txt',
      ],
      { cwd: dir, encoding: 'utf8', timeout: 60_000, maxBuffer: 32 * 1024 * 1024 },
    );
    if (result.error) throw result.error;
    const expected = readFileSync(path.join(HERE, 'golden', testCase.golden), 'utf8');
    const actual = normalizeMastOutput(result.stdout ?? '');
    const exitOk = result.status === testCase.exitCode;
    const outputOk = actual === expected;
    if (exitOk && outputOk) {
      passed += 1;
      console.log(`PASS ${testCase.model} / ${testCase.tool}`);
    } else {
      failures += 1;
      console.error(
        `FAIL ${testCase.model} / ${testCase.tool} (exit ${result.status}, expected ${testCase.exitCode})`,
      );
      if (!outputOk) {
        const expectedLines = expected.split('\n');
        const actualLines = actual.split('\n');
        const max = Math.max(expectedLines.length, actualLines.length);
        let shown = 0;
        for (let i = 0; i < max && shown < 8; i += 1) {
          if (expectedLines[i] !== actualLines[i]) {
            console.error(`  line ${i + 1}:`);
            console.error(`    expected: ${expectedLines[i] ?? '<EOF>'}`);
            console.error(`    actual:   ${actualLines[i] ?? '<EOF>'}`);
            shown += 1;
          }
        }
      }
      if (result.stderr) console.error(`  stderr: ${result.stderr.trim().slice(0, 500)}`);
    }
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${testCase.model} / ${testCase.tool}:`, error);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log(`\nParity: ${passed}/${cases.length} cases passed, ${failures} failures.`);
process.exit(failures === 0 ? 0 : 1);
