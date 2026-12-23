// Parity matrix WASM vs native MAST pinned in the spike.
export const MODELS = [
  'e1',
  'e2',
  'caseva_example',
  'edf_example',
  'example_5_3_5_4',
  'np_example1_mast',
  'np_table_16',
  'aperiodic_example',
];

export const TOOLS = [
  'parse',
  'default',
  'classic_rm',
  'non_preemptive_rm',
  'edf_monoprocessor',
  'offset_based_approx',
  'holistic',
];

export const BASE_CASES = MODELS.flatMap((model) =>
  TOOLS.map((tool) => ({ model, tool, args: [] })),
);

export const ASSIGNMENT_CASES = [
  {
    model: 'example_5_2_4_1',
    tool: 'classic_rm',
    args: ['-p', '-s', '-t', 'annealing'],
  },
  {
    model: 'example_5_3_5_2',
    tool: 'holistic',
    args: ['-p', '-s', '-t', 'hospa'],
  },
];

export const ALL_CASES = [...BASE_CASES, ...ASSIGNMENT_CASES];
