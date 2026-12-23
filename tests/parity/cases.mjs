// Matriz de paridad WASM vs MAST nativo fijada en el spike.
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

export const ALL_CASES = MODELS.flatMap((model) =>
  TOOLS.map((tool) => ({ model, tool, args: [] })),
);
