export interface ToolInfo {
  id: string;
  name: string;
  summary: string;
  description: string;
  restrictionHint?: string;
}

export const TOOLS: ToolInfo[] = [
  {
    id: 'default',
    name: 'default',
    summary: 'Default analysis',
    description:
      'Automatically selects the appropriate analysis for the model (EDF, fixed priorities, servers, etc.). It is the safest option to start with.',
  },
  {
    id: 'classic_rm',
    name: 'classic_rm',
    summary: 'Classic Rate Monotonic',
    description:
      'Rate Monotonic analysis for periodic tasks with fixed priorities.',
    restrictionHint:
      'Requires a Fixed_Priority scheduler and simple transactions (no complex servers or aperiodic events).',
  },
  {
    id: 'non_preemptive_rm',
    name: 'non_preemptive_rm',
    summary: 'Non-preemptive RM',
    description:
      'Non-preemptive Rate Monotonic analysis for fixed priorities.',
    restrictionHint:
      'Requires a Fixed_Priority scheduler; check the specific restriction if MAST rejects the model.',
  },
  {
    id: 'edf_monoprocessor',
    name: 'edf_monoprocessor',
    summary: 'Single-processor EDF',
    description:
      'EDF analysis for a single processor with EDF_Policy servers.',
    restrictionHint: 'Requires an EDF scheduler (EDF_Only).',
  },
  {
    id: 'offset_based_approx',
    name: 'offset_based_approx',
    summary: 'Approximate offset-based',
    description:
      'Approximate offset-based analysis for single-processor or distributed systems.',
  },
  {
    id: 'holistic',
    name: 'holistic',
    summary: 'Holistic',
    description:
      'Holistic analysis for distributed and single-processor systems with fixed priorities or EDF.',
  },
  {
    id: 'parse',
    name: 'parse',
    summary: 'Validate syntax (parse)',
    description:
      'Only reads and validates the MAST model; it does not run any timing analysis.',
  },
];

export const ASSIGN_TECHNIQUES = [
  { id: 'default', label: 'Automatic (model-dependent)' },
  { id: 'monoprocessor', label: 'Monoprocessor' },
  { id: 'hospa', label: 'HOSPA' },
  { id: 'pd', label: 'Proportional distribution (pd)' },
  { id: 'npd', label: 'Normalized distribution (npd)' },
  { id: 'ud', label: 'Uniform distribution (ud)' },
  { id: 'ed', label: 'Equal distribution (ed)' },
  { id: 'eqs', label: 'EQS' },
  { id: 'eqf', label: 'EQF' },
  { id: 'annealing', label: 'Simulated annealing' },
];

export const TOOL_IDS = TOOLS.map((tool) => tool.id);

export function getToolInfo(id: string): ToolInfo {
  return TOOLS.find((tool) => tool.id === id) ?? TOOLS[0];
}

export interface RunOptionsState {
  verbose: boolean;
  slacks: boolean;
  ceilings: boolean;
  assign: boolean;
  technique: string;
}

export function buildToolOptions(tool: string, options: RunOptionsState): string[] {
  if (tool === 'parse') return [];
  const args: string[] = [];
  if (options.verbose) args.push('-v');
  if (options.ceilings) args.push('-c');
  if (options.slacks) args.push('-s');
  if (options.assign) {
    args.push('-p');
    if (options.technique && options.technique !== 'default') {
      args.push('-t', options.technique);
    }
    // Dump the system after assignment so the UI can show/download it.
    args.push('-d', 'assigned_model.txt');
  }
  return args;
}

export function optionsFromArgs(args: string[]): RunOptionsState {
  const options: RunOptionsState = {
    verbose: false,
    slacks: false,
    ceilings: false,
    assign: false,
    technique: 'default',
  };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '-v' || arg === '-verbose') options.verbose = true;
    else if (arg === '-c' || arg === '-ceilings') options.ceilings = true;
    else if (arg === '-s' || arg === '-slack') options.slacks = true;
    else if (arg === '-p' || arg === '-sched_parameters') options.assign = true;
    else if ((arg === '-t' || arg === '-technique') && i + 1 < args.length) {
      options.technique = args[i + 1];
      i += 1;
    }
  }
  if (!options.assign) options.technique = 'default';
  return options;
}

export const TIMEOUT_OPTIONS = [
  { value: 10000, label: '10 s' },
  { value: 30000, label: '30 s' },
  { value: 60000, label: '60 s' },
  { value: 120000, label: '2 min' },
];

export function formatOptions(options: string[]): string {
  const map: Record<string, string> = {
    '-v': 'verbose',
    '-c': 'ceilings',
    '-s': 'slack',
    '-p': 'assign',
  };
  const labels: string[] = [];
  for (let i = 0; i < options.length; i += 1) {
    const option = options[i];
    if ((option === '-t' || option === '-technique') && i + 1 < options.length) {
      labels.push(`technique=${options[i + 1]}`);
      i += 1;
    } else if ((option === '-d' || option === '-description') && i + 1 < options.length) {
      i += 1;
    } else {
      labels.push(map[option] ?? option);
    }
  }
  return labels.join(', ');
}
