#!/usr/bin/env node
// Copies a curated selection of examples from third_party/mast/examples to
// web/public/examples/ and generates the index consumed by the application.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'third_party', 'mast', 'examples');
const DST = path.join(ROOT, 'web', 'public', 'examples');

const CATEGORY_LABELS = {
  'fixed-priority': 'Fixed priority',
  edf: 'EDF scheduling',
  'scheduling-servers': 'Scheduling servers',
  'shared-resources': 'Shared resources',
  'non-preemptive': 'Non-preemptive',
  multiprocessor: 'Multiprocessor',
  distributed: 'Distributed & networks',
  'timing-handlers': 'Timing & event handlers',
  'large-models': 'Large models',
};

const EXAMPLES = [
  /* ------------------------------ fixed priority ---------------------------- */
  {
    id: 'aperiodic_example',
    category: 'fixed-priority',
    title: 'aperiodic_example · Aperiodic tasks',
    description: 'Model with aperiodic events and fixed priorities for comparing analysis tools.',
    tools: ['classic_rm', 'non_preemptive_rm', 'default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'example_5_1_2_2',
    category: 'fixed-priority',
    title: 'example_5_1_2_2 · Handbook 5.1.2.2 with an ISR',
    description:
      'Linear single-processor system with an interrupt service routine, from Klein et al., A Practitioner\'s Handbook for Real-Time Analysis.',
    tools: ['classic_rm', 'non_preemptive_rm', 'default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'lehoczky_example_3',
    category: 'fixed-priority',
    title: 'lehoczky_example_3 · Lehoczky task set',
    description: 'Small fixed-priority task set used to illustrate rate-monotonic analysis.',
    tools: ['classic_rm', 'non_preemptive_rm', 'default', 'offset_based_approx', 'holistic'],
  },

  /* ----------------------------------- EDF ---------------------------------- */
  {
    id: 'e1',
    category: 'edf',
    title: 'e1 · Caseva with EDF scheduler',
    description: 'Caseva system with 5 tasks, EDF servers, and shared resources. Useful for default, edf_monoprocessor, offset_based_approx, and holistic.',
    tools: ['default', 'edf_monoprocessor', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'e2',
    category: 'edf',
    title: 'e2 · Caseva EDF (variant)',
    description: 'Variant of the Caseva model with EDF servers and SRP resources.',
    tools: ['default', 'edf_monoprocessor', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'edf_example',
    category: 'edf',
    title: 'edf_example · Single-processor EDF example',
    description: 'Five periodic tasks with an EDF scheduler and Regular servers.',
    tools: ['edf_monoprocessor', 'default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'edf_uni_processor_3_tasks',
    category: 'edf',
    title: 'edf_uni_processor_3_tasks · Three-task uniprocessor EDF',
    description: 'Three periodic tasks scheduled by a single-processor EDF scheduler.',
    tools: ['edf_monoprocessor', 'default', 'offset_based_approx', 'holistic'],
  },

  /* ------------------------------ scheduling servers ------------------------ */
  {
    id: 'example_5_3_5_1',
    category: 'scheduling-servers',
    title: 'example_5_3_5_1 · Sporadic tasks with interrupt servers',
    description:
      'Two sporadic tasks handled through interrupt service routines (Klein et al. §5.3.5.1).',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'example_5_3_5_2',
    category: 'scheduling-servers',
    title: 'example_5_3_5_2 · Assignment with sporadic loads',
    description:
      'Fixed-priority processors with periodic and sporadic transactions and interrupt servers; suitable for holistic assignment (HOSPA).',
    tools: ['holistic', 'default'],
  },
  {
    id: 'example_5_3_5_3',
    category: 'scheduling-servers',
    title: 'example_5_3_5_3 · Sporadic tasks with polling servers',
    description:
      'Two sporadic tasks each handled through a polling server (Klein et al. §5.3.5.3).',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'example_5_3_5_4',
    category: 'scheduling-servers',
    title: 'example_5_3_5_4 · Sporadic servers and resources',
    description: 'Book example with periodic and sporadic tasks and sporadic servers; illustrates classic_rm restrictions.',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'example_5_3_6_4',
    category: 'scheduling-servers',
    title: 'example_5_3_6_4 · Bursty task with a sporadic server',
    description:
      'One bursty task handled through a sporadic server (Klein et al. §5.3.6.4).',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'example_5_3_7_1',
    category: 'scheduling-servers',
    title: 'example_5_3_7_1 · Unbounded task with a sporadic server',
    description:
      'One unbounded task handled through a sporadic server (Klein et al. §5.3.7.1).',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'polling_server_example',
    category: 'scheduling-servers',
    title: 'polling_server_example · Polling servers',
    description: 'Periodic and polling servers with shared resources; illustrates polling-server scheduling.',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'sporadic_server_example',
    category: 'scheduling-servers',
    title: 'sporadic_server_example · Sporadic servers',
    description: 'Periodic and sporadic servers with shared resources; illustrates sporadic-server replenishment.',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },

  /* ----------------------------- shared resources --------------------------- */
  {
    id: 'caseva_example',
    category: 'shared-resources',
    title: 'caseva_example · Caseva with fixed priorities',
    description: 'Caseva model with a Fixed_Priority scheduler. Works with classic_rm, non_preemptive_rm, default, and holistic.',
    tools: ['classic_rm', 'non_preemptive_rm', 'default', 'holistic'],
  },
  {
    id: 'example_5_2_4_1',
    category: 'shared-resources',
    title: 'example_5_2_4_1 · Assignment with shared resources',
    description:
      'Six periodic fixed-priority transactions sharing resources; a good model for priority assignment with classic_rm (annealing) or holistic.',
    tools: ['classic_rm', 'default', 'holistic'],
  },
  {
    id: 'example_5_2_4_2',
    category: 'shared-resources',
    title: 'example_5_2_4_2 · Blocking time with shared resources',
    description:
      'Blocking-time example with shared resources from Klein et al. §5.2.4.2; useful for ceiling calculation and monoprocessor analysis.',
    tools: ['classic_rm', 'default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'controller',
    category: 'shared-resources',
    title: 'controller · Controller with periodic and sporadic tasks',
    description:
      'Three periodic tasks and one sporadic task sharing resources; suitable for monoprocessor, holistic and offset-based analysis.',
    tools: ['classic_rm', 'default', 'offset_based_approx', 'holistic'],
  },

  /* ------------------------------- non-preemptive --------------------------- */
  {
    id: 'np_example1_mast',
    category: 'non-preemptive',
    title: 'np_example1_mast · Non-preemptive example',
    description: 'Small model with 3 transactions and fixed priorities. Good for testing classic_rm and non_preemptive_rm.',
    tools: ['classic_rm', 'non_preemptive_rm', 'default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'np_table_16',
    category: 'non-preemptive',
    title: 'np_table_16 · Non-preemptive table 16',
    description: 'Model with 3 transactions, fixed priorities, and non-preemptive tasks.',
    tools: ['classic_rm', 'non_preemptive_rm', 'default', 'offset_based_approx', 'holistic'],
  },

  /* ------------------------------- multiprocessor --------------------------- */
  {
    id: 'caseva_multi',
    category: 'multiprocessor',
    title: 'caseva_multi · Caseva on three processors',
    description:
      'Multiprocessor version of the CASEVA robot controller with three processors and shared resources.',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'example_EDF_3Proc_6Tran',
    category: 'multiprocessor',
    title: 'example_EDF_3Proc_6Tran · Three processors, six EDF transactions',
    description: 'Three EDF processors and six transactions; multiprocessor EDF analysis.',
    tools: ['default', 'holistic'],
  },
  {
    id: 'example_EDF_5Proc_8Tran',
    category: 'multiprocessor',
    title: 'example_EDF_5Proc_8Tran · Five processors, eight EDF transactions',
    description: 'Five EDF processors and eight transactions; larger multiprocessor EDF model.',
    tools: ['default', 'holistic'],
  },
  {
    id: 'di_natale_preemptible',
    category: 'multiprocessor',
    title: 'di_natale_preemptible · Four-processor preemptible',
    description: 'Four-processor preemptible fixed-priority model based on Di Natale\'s distributed example.',
    tools: ['default', 'holistic'],
  },
  {
    id: 'di_natale_non_preemptible',
    category: 'multiprocessor',
    title: 'di_natale_non_preemptible · Four-processor non-preemptive',
    description: 'Non-preemptive variant of Di Natale\'s four-processor distributed example.',
    tools: ['default', 'holistic'],
  },
  {
    id: 'di_natale_w_shared_resource',
    category: 'multiprocessor',
    title: 'di_natale_w_shared_resource · Four processors with a shared resource',
    description: 'Four-processor preemptible example with one shared resource.',
    tools: ['default', 'holistic'],
  },
  {
    id: 'simple_fork_join_3proc',
    category: 'multiprocessor',
    title: 'simple_fork_join_3proc · Fork/join across three processors',
    description: 'Multicast (fork) and barrier (join) handlers executing across three processors.',
    tools: ['default', 'holistic'],
  },
  {
    id: 'simple_fork_merge_3proc',
    category: 'multiprocessor',
    title: 'simple_fork_merge_3proc · Fork/merge across three processors',
    description: 'Multicast (fork) and concentrator (merge) handlers executing across three processors.',
    tools: ['default', 'holistic'],
  },

  /* ------------------------------ distributed ------------------------------- */
  {
    id: 'simple_message',
    category: 'distributed',
    title: 'simple_message · Three nodes with a network message',
    description:
      'Three processing resources connected by a packet-based network with a simple message transaction. Network and message constructs are read-only in the Visual editor.',
    tools: ['default', 'holistic'],
  },
  {
    id: 'linear_transactions_only',
    category: 'distributed',
    title: 'linear_transactions_only · Two processors and a network',
    description:
      'Two processors, a fixed-priority network and two linear transactions. Editable in the Visual editor and simulable in the Timeline.',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'scada_dist',
    category: 'distributed',
    title: 'scada_dist · Distributed SCADA with CAN bus',
    description:
      'Distributed SCADA model with a CAN bus, network messages, system timers and shared resources. Network and message constructs are read-only in the Visual editor.',
    tools: ['default', 'holistic'],
  },

  /* --------------------------- timing & handlers ---------------------------- */
  {
    id: 'example_with_offsets',
    category: 'timing-handlers',
    title: 'example_with_offsets · Offset event handlers',
    description: 'Three transactions using Offset event handlers to model release offsets.',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'example_with_delays',
    category: 'timing-handlers',
    title: 'example_with_delays · Delay event handlers',
    description: 'Transactions using Delay event handlers to model non-deterministic delays.',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'example_rate_divisor_1',
    category: 'timing-handlers',
    title: 'example_rate_divisor_1 · Rate divisor handler',
    description: 'Per-job release ratio modeled with a Rate_Divisor handler.',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'simple_fork',
    category: 'timing-handlers',
    title: 'simple_fork · Multicast fork handler',
    description: 'Single transaction using a Multicast handler to fork an event to two activities.',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'simple_fork_join',
    category: 'timing-handlers',
    title: 'simple_fork_join · Fork/join transaction',
    description: 'Fork/join transaction using Multicast and Barrier event handlers.',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },

  /* ------------------------------- large models ----------------------------- */
  {
    id: 'example_8_3_1',
    category: 'large-models',
    title: 'example_8_3_1 · Large 22-transaction system',
    description:
      'Large single-processor fixed-priority model with 22 transactions from Klein et al. §8.3.1.',
    tools: ['classic_rm', 'default', 'offset_based_approx', 'holistic'],
  },
  {
    id: 'example_9_3_4',
    category: 'large-models',
    title: 'example_9_3_4 · Nine transactions with shared resources',
    description:
      'Nine-transaction teaching example with shared resources from Klein et al. §9.3.4.',
    tools: ['default', 'offset_based_approx', 'holistic'],
  },
];

function deriveMetadata(content) {
  const countMatches = (re) => (content.match(re) || []).length;
  const fixedPolicies = countMatches(/(?:Fixed_Priority|Non_Preemptible_FP)_policy/gi);
  const edfPolicies = countMatches(/EDF_Policy/gi);
  const scheduler = edfPolicies > 0 && fixedPolicies > 0
    ? 'mixed'
    : edfPolicies > 0
      ? 'edf'
      : fixedPolicies > 0
        ? 'fixed_priority'
        : 'unknown';
  const processors = Math.max(1, countMatches(/\bProcessing_Resource\s*\(/gi));
  const transactions = countMatches(/\bTransaction\s*\(/gi);
  const assignableServers = countMatches(/Preassigned\s*=>\s*(?:NO|No|no|FALSE|false)/g);
  const tags = [];
  if (scheduler === 'edf') tags.push('EDF');
  else if (scheduler === 'fixed_priority') tags.push('fixed-priority');
  else if (scheduler === 'mixed') tags.push('mixed-policy');
  tags.push(processors > 1 ? 'multi-processor' : 'single-processor');
  if (assignableServers > 0) tags.push('assignment-friendly');
  return {
    scheduler,
    processors,
    transactions,
    assignableServers,
    assignmentRecommended: assignableServers > 0,
    tags,
  };
}

if (!existsSync(SRC)) {
  console.error(`ERROR: ${SRC} does not exist. Run: git submodule update --init --recursive`);
  process.exit(1);
}

const seen = new Set();
for (const example of EXAMPLES) {
  if (seen.has(example.id)) {
    console.error(`ERROR: duplicate example id ${example.id}`);
    process.exit(1);
  }
  seen.add(example.id);
  if (!CATEGORY_LABELS[example.category]) {
    console.error(`ERROR: unknown category ${example.category} for ${example.id}`);
    process.exit(1);
  }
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
    category: example.category,
    categoryLabel: CATEGORY_LABELS[example.category],
    ...deriveMetadata(content),
    lines: content.split('\n').length,
    bytes: statSync(source).size,
  });
}

writeFileSync(path.join(DST, 'index.json'), JSON.stringify(index, null, 2) + '\n');
console.log(`Examples prepared in ${path.relative(ROOT, DST)} (${index.length} models).`);
