#!/usr/bin/env node
// Copies a selection of examples from third_party/mast/examples to
// web/public/examples/ and generates the index consumed by the application.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'third_party', 'mast', 'examples');
const DST = path.join(ROOT, 'web', 'public', 'examples');

const EXAMPLES = [
  {
    id: 'e1',
    title: 'e1 · Caseva with EDF scheduler',
    description: 'Caseva system with 5 tasks, EDF servers, and shared resources. Useful for default, edf_monoprocessor, offset_based_approx, and holistic.',
    tools: ['default', 'edf_monoprocessor', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'e2',
    title: 'e2 · Caseva EDF (variant)',
    description: 'Variant of the Caseva model with EDF servers and SRP resources.',
    tools: ['default', 'edf_monoprocessor', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'caseva_example',
    title: 'caseva_example · Caseva with fixed priorities',
    description: 'Caseva model with a Fixed_Priority scheduler. Works with classic_rm, non_preemptive_rm, default, and holistic.',
    tools: ['classic_rm', 'non_preemptive_rm', 'default', 'holistic'],
  },
  {
    id: 'edf_example',
    title: 'edf_example · Single-processor EDF example',
    description: 'Five periodic tasks with an EDF scheduler and Regular servers.',
    tools: ['edf_monoprocessor', 'default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'example_5_3_5_4',
    title: 'example_5_3_5_4 · Sporadic servers and resources',
    description: 'Book example with periodic and sporadic tasks and sporadic servers; illustrates classic_rm restrictions.',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'np_example1_mast',
    title: 'np_example1_mast · Non-preemptive example',
    description: 'Small model with 3 transactions and fixed priorities. Good for testing classic_rm and non_preemptive_rm.',
    tools: ['classic_rm', 'non_preemptive_rm', 'default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'np_table_16',
    title: 'np_table_16 · Non-preemptive table 16',
    description: 'Model with 3 transactions, fixed priorities, and non-preemptive tasks.',
    tools: ['classic_rm', 'non_preemptive_rm', 'default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'aperiodic_example',
    title: 'aperiodic_example · Aperiodic tasks',
    description: 'Model with aperiodic events and fixed priorities for comparing analysis tools.',
    tools: ['classic_rm', 'non_preemptive_rm', 'default', 'offset_based_approx', 'holistic'],
  },
];

if (!existsSync(SRC)) {
  console.error(`ERROR: ${SRC} does not exist. Run: git submodule update --init --recursive`);
  process.exit(1);
}

rmSync(DST, { recursive: true, force: true });
mkdirSync(DST, { recursive: true });

const index = [];
for (const example of EXAMPLES) {
  const source = path.join(SRC, `${example.id}.txt`);
  if (!existsSync(source)) {
    console.error(`ERROR: missing example ${source}`);
    process.exit(1);
  }
  const content = readFileSync(source, 'utf8');
  cpSync(source, path.join(DST, `${example.id}.txt`));
  index.push({
    id: example.id,
    file: `${example.id}.txt`,
    title: example.title,
    description: example.description,
    tools: example.tools,
    lines: content.split('\n').length,
    bytes: statSync(source).size,
  });
}

writeFileSync(path.join(DST, 'index.json'), JSON.stringify(index, null, 2) + '\n');
console.log(`Examples prepared in ${path.relative(ROOT, DST)} (${index.length} models).`);
