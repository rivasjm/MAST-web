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
    summary: 'Análisis por defecto',
    description:
      'Selecciona automáticamente el análisis adecuado para el modelo (EDF, prioridades fijas, servidores, etc.). Es la opción más segura para empezar.',
  },
  {
    id: 'classic_rm',
    name: 'classic_rm',
    summary: 'Rate Monotonic clásico',
    description:
      'Análisis de tasa monotónica para tareas periódicas con prioridades fijas.',
    restrictionHint:
      'Requiere planificador Fixed_Priority y transacciones simples (sin servidores complejos ni eventos aperiódicos).',
  },
  {
    id: 'non_preemptive_rm',
    name: 'non_preemptive_rm',
    summary: 'RM no preemptivo',
    description:
      'Análisis de tasa monotónica no preemptiva para prioridades fijas.',
    restrictionHint:
      'Requiere planificador Fixed_Priority; consulta la restricción concreta si MAST la rechaza.',
  },
  {
    id: 'edf_monoprocessor',
    name: 'edf_monoprocessor',
    summary: 'EDF monoprocesador',
    description:
      'Análisis EDF para un único procesador con servidores EDF_Policy.',
    restrictionHint: 'Requiere planificador EDF (EDF_Only).',
  },
  {
    id: 'offset_based_approx',
    name: 'offset_based_approx',
    summary: 'Offset-based aproximado',
    description:
      'Análisis basado en offsets (aproximado) para sistemas monoprocesador o distribuidos.',
  },
  {
    id: 'holistic',
    name: 'holistic',
    summary: 'Holistic',
    description:
      'Análisis holístico para sistemas distribuidos y monoprocesador con prioridades fijas o EDF.',
  },
  {
    id: 'parse',
    name: 'parse',
    summary: 'Validar sintaxis (parse)',
    description:
      'Solo lee y valida el modelo MAST; no ejecuta ningún análisis de tiempos.',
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
