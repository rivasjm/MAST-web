#!/usr/bin/env node
// Copia una selección de ejemplos de third_party/mast/examples a
// web/public/examples/ y genera el índice que consume la aplicación.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'third_party', 'mast', 'examples');
const DST = path.join(ROOT, 'web', 'public', 'examples');

const EXAMPLES = [
  {
    id: 'e1',
    title: 'e1 · Caseva con planificador EDF',
    description: 'Sistema Caseva de 5 tareas con servidores EDF y recursos compartidos. Útil para default, edf_monoprocessor, offset_based_approx y holistic.',
    tools: ['default', 'edf_monoprocessor', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'e2',
    title: 'e2 · Caseva EDF (variante)',
    description: 'Variante del modelo Caseva con servidores EDF y recursos SRP.',
    tools: ['default', 'edf_monoprocessor', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'caseva_example',
    title: 'caseva_example · Caseva con prioridades fijas',
    description: 'Modelo Caseva con planificador Fixed_Priority. Funciona con classic_rm, non_preemptive_rm, default y holistic.',
    tools: ['classic_rm', 'non_preemptive_rm', 'default', 'holistic'],
  },
  {
    id: 'edf_example',
    title: 'edf_example · Ejemplo EDF monoprocesador',
    description: 'Cinco tareas periódicas con planificador EDF y servidores Regular.',
    tools: ['edf_monoprocessor', 'default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'example_5_3_5_4',
    title: 'example_5_3_5_4 · Servidores esporádicos y recursos',
    description: 'Ejemplo del libro con tareas periódicas, esporádicas y servidores esporádicos; ilustra restricciones de classic_rm.',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'np_example1_mast',
    title: 'np_example1_mast · Ejemplo no preemptivo',
    description: 'Modelo pequeño de 3 transacciones con prioridades fijas. Ideal para probar classic_rm y non_preemptive_rm.',
    tools: ['classic_rm', 'non_preemptive_rm', 'default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'np_table_16',
    title: 'np_table_16 · Tabla no preemptiva 16',
    description: 'Modelo de 3 transacciones con prioridades fijas y tareas no preemptivas.',
    tools: ['classic_rm', 'non_preemptive_rm', 'default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'aperiodic_example',
    title: 'aperiodic_example · Tareas aperiódicas',
    description: 'Modelo con eventos aperiódicos y prioridades fijas para comparar herramientas de análisis.',
    tools: ['classic_rm', 'non_preemptive_rm', 'default', 'offset_based_approx', 'holistic'],
  },
];

if (!existsSync(SRC)) {
  console.error(`ERROR: no existe ${SRC}. Ejecuta: git submodule update --init --recursive`);
  process.exit(1);
}

rmSync(DST, { recursive: true, force: true });
mkdirSync(DST, { recursive: true });

const index = [];
for (const example of EXAMPLES) {
  const source = path.join(SRC, `${example.id}.txt`);
  if (!existsSync(source)) {
    console.error(`ERROR: falta el ejemplo ${source}`);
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
console.log(`Ejemplos preparados en ${path.relative(ROOT, DST)} (${index.length} modelos).`);
