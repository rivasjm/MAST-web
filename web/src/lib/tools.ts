export interface ToolInfo {
  id: string;
  /** Human-friendly label shown in selectors and summaries. */
  name: string;
  summary: string;
  description: string;
  restrictionHint?: string;
}

export const TOOLS: ToolInfo[] = [
  {
    id: 'default',
    name: 'Automatic analysis',
    summary: 'Default analysis',
    description:
      'Automatically selects the best analysis available for the model (for example offset_based_slanted for fixed-priority linear transactions, offset_based_approx for EDF, or edf_monoprocessor / non_preemptive_rm for simple transactions).',
  },
  {
    id: 'classic_rm',
    name: 'Classic Rate Monotonic',
    summary: 'Classic Rate Monotonic',
    description:
      'Rate Monotonic analysis for periodic tasks with fixed priorities.',
    restrictionHint:
      'Requires a Fixed_Priority scheduler and simple transactions (no complex servers or aperiodic events).',
  },
  {
    id: 'non_preemptive_rm',
    name: 'Non-preemptive RM',
    summary: 'Non-preemptive RM',
    description:
      'Non-preemptive Rate Monotonic analysis for fixed priorities.',
    restrictionHint:
      'Requires a Fixed_Priority scheduler; check the specific restriction if MAST rejects the model.',
  },
  {
    id: 'edf_monoprocessor',
    name: 'Single-processor EDF',
    summary: 'Single-processor EDF',
    description:
      'EDF analysis for a single processor with EDF_Policy servers.',
    restrictionHint: 'Requires an EDF scheduler (EDF_Only).',
  },
  {
    id: 'non_preemptive_regions',
    name: 'Non-preemptive regions',
    summary: 'Non-preemptive regions',
    description:
      'Non-preemptive response-time analysis for single-processor fixed-priority systems composed of transactions with sequences of non-preemptible regions.',
    restrictionHint:
      'Requires a Fixed_Priority processor and transactions containing non-preemptible regions.',
  },
  {
    id: 'varying_priorities',
    name: 'Varying priorities',
    summary: 'Varying priorities',
    description:
      'Varying-priorities response-time analysis for linear monoprocessor systems.',
    restrictionHint:
      'Requires a linear monoprocessor system with varying priorities.',
  },
  {
    id: 'edf_within_priorities',
    name: 'EDF within fixed priorities',
    summary: 'EDF within fixed priorities',
    description:
      'Response-time analysis for single-processor systems with hierarchical scheduling: EDF on top of fixed priorities (Secondary_Scheduler).',
    restrictionHint:
      'Requires hierarchical scheduling: EDF on top of fixed priorities (Secondary_Scheduler).',
  },
  {
    id: 'offset_based',
    name: 'Offset-based (automatic)',
    summary: 'Offset-based (automatic)',
    description:
      'Offset-based analysis that defaults to offset_based_slanted on fixed-priority processors and offset_based_approx on EDF processors.',
  },
  {
    id: 'offset_based_slanted',
    name: 'Offset-based slanted',
    summary: 'Offset-based slanted',
    description:
      'Offset-based linear analysis optimized for the slanted consumption of execution time; on EDF processors it uses offset_based_approx.',
  },
  {
    id: 'offset_based_approx_w_pr',
    name: 'Offset-based approx. with precedence',
    summary: 'Offset-based approx. with precedence',
    description:
      'Offset-based linear analysis with precedence-relation optimization; on EDF processors it uses offset_based_approx.',
  },
  {
    id: 'offset_based_approx',
    name: 'Approximate offset-based',
    summary: 'Approximate offset-based',
    description:
      'Offset-based linear analysis without optimizations; on fixed-priority processors it is less precise than offset_based_slanted.',
  },
  {
    id: 'offset_based_brute_force',
    name: 'Offset-based brute force (exact)',
    summary: 'Offset-based brute force (exact)',
    description:
      'Exact offset-based linear analysis trying all combinations for the critical instant; it does not take precedence relations into account and on EDF processors it uses offset_based_approx.',
    restrictionHint:
      'Exponential analysis time; use only for very small models.',
  },
  {
    id: 'holistic',
    name: 'Holistic',
    summary: 'Holistic',
    description:
      'Holistic analysis for distributed and single-processor systems with fixed priorities or EDF.',
  },
  {
    id: 'parse',
    name: 'Validate syntax only',
    summary: 'Validate syntax (parse)',
    description:
      'Only reads and validates the MAST model; it does not run any timing analysis.',
  },
];

export interface AssignTechniqueInfo {
  id: string;
  label: string;
  description: string;
}

export const ASSIGN_TECHNIQUES: AssignTechniqueInfo[] = [
  {
    id: 'default',
    label: 'Automatic assignment',
    description:
      'Let MAST choose the assignment technique based on the model and scheduler.',
  },
  {
    id: 'monoprocessor',
    label: 'Monoprocessor',
    description:
      'Priority assignment for a single processor (rate-monotonic style ordering).',
  },
  {
    id: 'hospa',
    label: 'HOSPA',
    description:
      'Heuristic Optimized Scheduling Parameters Assignment (HOSPA) for distributed fixed-priority systems.',
  },
  {
    id: 'pd',
    label: 'Proportional Deadline (PD)',
    description:
      'Assigns priorities proportional to deadlines.',
  },
  {
    id: 'npd',
    label: 'Normalized Proportional Deadline (NPD)',
    description:
      'Assigns normalized priorities proportional to deadlines.',
  },
  {
    id: 'ud',
    label: 'Ultimate Deadline (UD)',
    description:
      'Assigns priorities using the ultimate deadline.',
  },
  {
    id: 'ed',
    label: 'Effective Deadline (ED)',
    description:
      'Assigns priorities using the effective deadline.',
  },
  {
    id: 'eqs',
    label: 'EQS',
    description:
      'Equal-slack scheduling parameter assignment.',
  },
  {
    id: 'eqf',
    label: 'EQF',
    description:
      'Equal-flexibility scheduling parameter assignment.',
  },
  {
    id: 'annealing',
    label: 'Simulated annealing',
    description:
      'Search-based scheduling parameter assignment (may take longer).',
  },
];

export const TOOL_IDS = TOOLS.map((tool) => tool.id);

export function getToolInfo(id: string): ToolInfo {
  return TOOLS.find((tool) => tool.id === id) ?? TOOLS[0];
}

export function getTechniqueInfo(id: string): AssignTechniqueInfo {
  return (
    ASSIGN_TECHNIQUES.find((item) => item.id === id) ?? ASSIGN_TECHNIQUES[0]
  );
}

export function getTechniqueLabel(id: string): string {
  return getTechniqueInfo(id).label;
}

export interface RunOptionsState {
  verbose: boolean;
  slacks: boolean;
  /** Operation name for mast_analysis -os, or empty when disabled. */
  operationSlack?: string;
  ceilings: boolean;
  assign: boolean;
  technique: string;
  /** Local analysis mode (-l / -local). */
  local: boolean;
  /** Force global deadline assignment for local analysis (-gsd / -force_global). */
  forceGlobal: boolean;
  /** Virtual deadline scaling factor (-ds / -scale_vd), positive integer or empty. */
  scaleVd: string;
  /** Stop factor for non-schedulable assignment (-f / -stop_factor), positive integer or empty. */
  stopFactor: string;
}

function positiveIntegerOption(value: string | undefined): string | null {
  const trimmed = (value ?? '').trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return String(parsed);
}

/**
 * Builds the CLI options passed to mast_analysis (before the input file).
 * Assignment implies ceilings: when -p is enabled, -c is always included.
 */
export function buildToolOptions(tool: string, options: RunOptionsState): string[] {
  if (tool === 'parse') return [];
  const args: string[] = [];
  if (options.verbose) args.push('-v');
  // Assignment implies ceilings; keep the output valid even if a stale state
  // has ceilings unchecked.
  if (options.ceilings || options.assign) args.push('-c');
  if (options.slacks) args.push('-s');
  // MAST lowercases identifiers internally and -os does a case-sensitive
  // lookup against the analysis model, so pass the operation name lowercased.
  const operationSlack = options.operationSlack?.trim().toLowerCase();
  if (operationSlack) args.push('-os', operationSlack);
  if (options.local) args.push('-l');
  if (options.forceGlobal) args.push('-gsd');
  const scaleVd = positiveIntegerOption(options.scaleVd);
  if (scaleVd) args.push('-ds', scaleVd);
  const stopFactor = positiveIntegerOption(options.stopFactor);
  if (stopFactor) args.push('-f', stopFactor);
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
    operationSlack: '',
    ceilings: false,
    assign: false,
    technique: 'default',
    local: false,
    forceGlobal: false,
    scaleVd: '',
    stopFactor: '',
  };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '-v' || arg === '-verbose') options.verbose = true;
    else if (arg === '-c' || arg === '-ceilings') options.ceilings = true;
    else if (arg === '-s' || arg === '-slack') options.slacks = true;
    else if (arg === '-l' || arg === '-local') options.local = true;
    else if (
      arg === '-gsd' ||
      arg === '-force_global' ||
      arg === '-Force_Global'
    ) {
      options.forceGlobal = true;
    } else if (arg === '-os' || arg === '-operation_slack') {
      if (i + 1 < args.length) {
        options.operationSlack = args[i + 1].trim();
        i += 1;
      }
    } else if (
      (arg === '-ds' || arg === '-scale_vd') &&
      i + 1 < args.length
    ) {
      options.scaleVd = args[i + 1].trim();
      i += 1;
    } else if (
      (arg === '-f' || arg === '-stop_factor') &&
      i + 1 < args.length
    ) {
      options.stopFactor = args[i + 1].trim();
      i += 1;
    } else if (arg === '-p' || arg === '-sched_parameters') options.assign = true;
    else if ((arg === '-t' || arg === '-technique') && i + 1 < args.length) {
      options.technique = args[i + 1];
      i += 1;
    } else if (
      (arg === '-d' ||
        arg === '-description' ||
        arg === '-a' ||
        arg === '-assign_parameters' ||
        arg === '-assignment_parameters') &&
      i + 1 < args.length
    ) {
      // These options take a file argument; skip its value.
      i += 1;
    }
  }
  if (!options.assign) {
    options.technique = 'default';
  } else if (!ASSIGN_TECHNIQUES.some((item) => item.id === options.technique)) {
    options.technique = 'default';
  }
  return options;
}

export const TIMEOUT_OPTIONS = [
  { value: 10000, label: '10 s' },
  { value: 30000, label: '30 s' },
  { value: 60000, label: '60 s' },
  { value: 120000, label: '2 min' },
  { value: 0, label: 'No timeout' },
];

export function formatOptions(options: string[]): string {
  const labels: string[] = [];
  for (let i = 0; i < options.length; i += 1) {
    const option = options[i];
    if ((option === '-t' || option === '-technique') && i + 1 < options.length) {
      labels.push(getTechniqueLabel(options[i + 1]));
      i += 1;
    } else if (
      (option === '-os' || option === '-operation_slack') &&
      i + 1 < options.length
    ) {
      labels.push(`operation slack: ${options[i + 1]}`);
      i += 1;
    } else if (
      (option === '-d' ||
        option === '-description' ||
        option === '-a' ||
        option === '-assign_parameters' ||
        option === '-assignment_parameters') &&
      i + 1 < options.length
    ) {
      i += 1;
    } else if (
      (option === '-ds' || option === '-scale_vd') &&
      i + 1 < options.length
    ) {
      labels.push(`virtual deadline scale: ${options[i + 1]}`);
      i += 1;
    } else if (
      (option === '-f' || option === '-stop_factor') &&
      i + 1 < options.length
    ) {
      labels.push(`stop factor: ${options[i + 1]}`);
      i += 1;
    } else if (option === '-v' || option === '-verbose') {
      labels.push('verbose');
    } else if (option === '-c' || option === '-ceilings') {
      labels.push('ceilings');
    } else if (option === '-s' || option === '-slack') {
      labels.push('slack');
    } else if (option === '-l' || option === '-local') {
      labels.push('local');
    } else if (
      option === '-gsd' ||
      option === '-force_global' ||
      option === '-Force_Global'
    ) {
      labels.push('force global');
    } else if (option === '-p' || option === '-sched_parameters') {
      labels.push('assign');
    } else {
      labels.push(option);
    }
  }
  return labels.join(', ');
}

/** Human-readable one-line summary of the run configuration. */
export function summarizeRunConfig(options: RunOptionsState): string {
  const parts = [
    options.assign
      ? `Assignment: ${getTechniqueLabel(options.technique)}`
      : 'Assignment: Off',
    options.slacks ? 'Slack: On' : 'Slack: Off',
  ];
  if (options.operationSlack?.trim()) {
    parts.push(`Operation slack: ${options.operationSlack.trim()}`);
  }
  if (options.ceilings || options.assign) parts.push('Ceilings: On');
  if (options.verbose) parts.push('Verbose');
  if (options.local) parts.push('Local analysis');
  if (options.forceGlobal) parts.push('Force global');
  const scaleVd = positiveIntegerOption(options.scaleVd);
  if (scaleVd) parts.push(`Scale VD: ${scaleVd}`);
  const stopFactor = positiveIntegerOption(options.stopFactor);
  if (stopFactor) parts.push(`Stop factor: ${stopFactor}`);
  return parts.join(' · ');
}
