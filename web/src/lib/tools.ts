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

export const TOOL_IDS = TOOLS.map((tool) => tool.id);

export function getToolInfo(id: string): ToolInfo {
  return TOOLS.find((tool) => tool.id === id) ?? TOOLS[0];
}

export interface RunOptionsState {
  verbose: boolean;
  slacks: boolean;
  ceilings: boolean;
}

export function buildToolOptions(tool: string, options: RunOptionsState): string[] {
  if (tool === 'parse') return [];
  const args: string[] = [];
  if (options.verbose) args.push('-v');
  if (options.ceilings) args.push('-c');
  if (options.slacks) args.push('-s');
  return args;
}

export function optionsFromArgs(args: string[]): RunOptionsState {
  return {
    verbose: args.includes('-v') || args.includes('-verbose'),
    ceilings: args.includes('-c') || args.includes('-ceilings'),
    slacks: args.includes('-s') || args.includes('-slack'),
  };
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
  };
  return options.map((option) => map[option] ?? option).join(', ');
}
