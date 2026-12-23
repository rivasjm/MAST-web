/**
 * MAST model generator for the visual editor (single-processor MVP).
 *
 * Scope: a single Regular_Processor resource, a Fixed_Priority or EDF
 * scheduler, and N simple periodic tasks (one operation, one Regular server,
 * and one transaction per task, without shared resources). For arbitrary
 * models always use the free-text editor.
 */

export type SchedulerPolicy = 'fixed_priority' | 'edf';

export interface VisualTask {
  id: string;
  name: string;
  period: string;
  execution: string;
  deadline: string;
  priority: string;
  /**
   * Fixed-priority models only: true keeps the given priority
   * (Preassigned => YES); false lets MAST assign it (Preassigned => NO).
   * Missing values are treated as true for backward compatibility with old drafts.
   */
  preassigned?: boolean;
}

export interface VisualModel {
  processorName: string;
  schedulerPolicy: SchedulerPolicy;
  contextSwitch: string;
  tasks: VisualTask[];
}

export interface VisualValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
  /** Total utilization as a percentage (sum of C/T). */
  utilization: number;
}

export interface GeneratedModel {
  text: string;
  validation: VisualValidation;
}

const IDENTIFIER_RE = /^[A-Za-z][A-Za-z0-9_]*$/;

let idCounter = 0;
export function makeId(prefix = 'id'): string {
  idCounter += 1;
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${idCounter}-${random}`;
}

export function createVisualTask(overrides: Partial<VisualTask> = {}): VisualTask {
  return {
    id: makeId('task'),
    name: 'task',
    period: '20',
    execution: '2',
    deadline: '20',
    priority: '1',
    preassigned: true,
    ...overrides,
  };
}

export function createDefaultVisualModel(): VisualModel {
  return {
    processorName: 'cpu_1',
    schedulerPolicy: 'fixed_priority',
    contextSwitch: '0.00',
    tasks: [
      createVisualTask({
        name: 'sensor',
        period: '10',
        execution: '2',
        deadline: '10',
        priority: '3',
      }),
      createVisualTask({
        name: 'control',
        period: '20',
        execution: '4',
        deadline: '20',
        priority: '2',
      }),
      createVisualTask({
        name: 'logging',
        period: '50',
        execution: '5',
        deadline: '50',
        priority: '1',
      }),
    ],
  };
}

function parseNumber(value: string): number {
  const trimmed = value.trim().replace(',', '.');
  if (trimmed === '') return Number.NaN;
  return Number(trimmed);
}

function fmt(value: number): string {
  if (Number.isInteger(value)) return value.toFixed(2);
  return String(Number(value.toFixed(6)));
}

export function derivedIdentifiers(task: VisualTask): {
  server: string;
  operation: string;
  event: string;
  output: string;
} {
  const name = task.name.trim();
  return {
    server: `${name}_server`,
    operation: `${name}_op`,
    event: `e_${name}`,
    output: `o_${name}`,
  };
}

export function computeUtilization(model: VisualModel): number {
  let sum = 0;
  for (const task of model.tasks) {
    const c = parseNumber(task.execution);
    const t = parseNumber(task.period);
    if (Number.isFinite(c) && Number.isFinite(t) && c >= 0 && t > 0) {
      sum += c / t;
    }
  }
  return sum * 100;
}

export function validateVisualModel(model: VisualModel): VisualValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  const processorName = model.processorName.trim();
  if (!IDENTIFIER_RE.test(processorName)) {
    errors.push(
      'The processor name must start with a letter and contain only letters, digits, or underscores (no spaces or accents).',
    );
  }

  const contextSwitch = parseNumber(model.contextSwitch);
  if (!Number.isFinite(contextSwitch) || contextSwitch < 0) {
    errors.push('The context switch cost must be a number greater than or equal to 0.');
  }

  if (model.tasks.length === 0) {
    errors.push('Add at least one periodic task.');
  }

  const identifiers = new Map<string, string>();
  const registerIdentifier = (identifier: string, owner: string) => {
    const key = identifier.toLowerCase();
    const existing = identifiers.get(key);
    if (existing) {
      errors.push(
        `The identifier "${identifier}" (${owner}) collides with another generated identifier (${existing}). Rename one of the tasks.`,
      );
    } else {
      identifiers.set(key, owner);
    }
  };

  registerIdentifier(processorName, 'processor');
  registerIdentifier(`sched_${processorName}`, 'scheduler');

  const taskNames = new Map<string, string>();
  for (const [index, task] of model.tasks.entries()) {
    const label = task.name.trim() || `task ${index + 1}`;
    const name = task.name.trim();
    if (!IDENTIFIER_RE.test(name)) {
      errors.push(
        `Task ${index + 1}: the name "${name || '(empty)'}" must start with a letter and contain only letters, digits, or underscores.`,
      );
    } else {
      const key = name.toLowerCase();
      if (taskNames.has(key)) {
        errors.push(`Task ${index + 1}: the name "${name}" is duplicated.`);
      } else {
        taskNames.set(key, label);
      }
      registerIdentifier(name, `transaction ${label}`);
      const derived = derivedIdentifiers(task);
      registerIdentifier(derived.server, `server of ${label}`);
      registerIdentifier(derived.operation, `operation of ${label}`);
      registerIdentifier(derived.event, `event of ${label}`);
      registerIdentifier(derived.output, `output of ${label}`);
    }

    const period = parseNumber(task.period);
    const execution = parseNumber(task.execution);
    const deadline = parseNumber(task.deadline);

    if (!Number.isFinite(period) || period <= 0) {
      errors.push(`Task "${label}": period T must be a positive number.`);
    }
    if (!Number.isFinite(execution) || execution <= 0) {
      errors.push(`Task "${label}": execution time C must be a positive number.`);
    }
    if (!Number.isFinite(deadline) || deadline <= 0) {
      errors.push(`Task "${label}": deadline D must be a positive number.`);
    }
    if (
      Number.isFinite(period) &&
      Number.isFinite(deadline) &&
      deadline > period
    ) {
      errors.push(
        `Task "${label}": deadline D (${fmt(deadline)}) cannot exceed period T (${fmt(period)}) in this editor.`,
      );
    }
    if (
      Number.isFinite(execution) &&
      Number.isFinite(deadline) &&
      execution > deadline
    ) {
      warnings.push(
        `Task "${label}": execution time C (${fmt(execution)}) exceeds its deadline D (${fmt(deadline)}); it is probably not schedulable.`,
      );
    }

    if (model.schedulerPolicy === 'fixed_priority') {
      const priority = parseNumber(task.priority);
      if (!Number.isInteger(priority) || priority < 1 || priority > 1000) {
        errors.push(
          `Task "${label}": priority must be an integer between 1 and 1000 (a larger number means higher priority).`,
        );
      }
    }
  }

  if (
    model.schedulerPolicy === 'fixed_priority' &&
    model.tasks.length > 0 &&
    model.tasks.every((task) => task.preassigned !== false)
  ) {
    warnings.push(
      'All tasks are Fixed (Preassigned => YES). Priority assignment (-p) will not change their priorities; set at least one task to "Let MAST assign" if you want MAST to assign it.',
    );
  }

  const utilization = computeUtilization(model);
  if (utilization > 100) {
    warnings.push(
      `Total utilization is ${utilization.toFixed(2)} %, greater than 100 %; the system will not be schedulable.`,
    );
  }

  return { valid: errors.length === 0, errors, warnings, utilization };
}

/**
 * Assigns Rate Monotonic priorities: shorter period means higher priority
 * (higher priority numbers run first in MAST).
 */
export function assignRateMonotonicPriorities(tasks: VisualTask[]): VisualTask[] {
  const sorted = [...tasks].sort((a, b) => {
    const pa = parseNumber(a.period);
    const pb = parseNumber(b.period);
    if (Number.isFinite(pa) && Number.isFinite(pb) && pa !== pb) return pa - pb;
    return a.name.localeCompare(b.name);
  });
  const count = sorted.length;
  const priorityById = new Map<string, string>();
  sorted.forEach((task, index) => {
    priorityById.set(task.id, String(count - index));
  });
  return tasks.map((task) => ({
    ...task,
    priority: priorityById.get(task.id) ?? task.priority,
  }));
}

export function generateMastModel(
  model: VisualModel,
  modelName: string,
  modelDate = new Date().toISOString().slice(0, 10),
): GeneratedModel {
  const validation = validateVisualModel(model);
  const processor = model.processorName.trim() || 'cpu_1';
  const scheduler = `sched_${processor}`;
  const isEdf = model.schedulerPolicy === 'edf';
  const contextSwitch = parseNumber(model.contextSwitch);
  const cs = Number.isFinite(contextSwitch) && contextSwitch >= 0 ? contextSwitch : 0;
  const safeModelName = modelName.trim() || 'visual_model';

  const blocks: string[] = [];
  blocks.push(`-- Model generated by the MAST-web visual editor
-- Scheduler: ${isEdf ? 'EDF' : 'Fixed_Priority'} · Processor: ${processor}
Model (
   Model_Name => ${safeModelName},
   Model_Date => ${modelDate});`);

  blocks.push(`Processing_Resource (
   Type => Regular_Processor,
   Name => ${processor},
   Speed_Factor => 1.00);`);

  if (isEdf) {
    blocks.push(`Scheduler (
   Type => Primary_Scheduler,
   Name => ${scheduler},
   Host => ${processor},
   Policy =>
      ( Type => EDF,
        Worst_Context_Switch => ${fmt(cs)},
        Avg_Context_Switch => ${fmt(cs)},
        Best_Context_Switch => ${fmt(cs)}));`);
  } else {
    blocks.push(`Scheduler (
   Type => Primary_Scheduler,
   Name => ${scheduler},
   Host => ${processor},
   Policy =>
      ( Type => Fixed_Priority,
        Worst_Context_Switch => ${fmt(cs)},
        Avg_Context_Switch => ${fmt(cs)},
        Best_Context_Switch => ${fmt(cs)},
        Max_Priority => 1000,
        Min_Priority => 1));`);
  }

  for (const task of model.tasks) {
    const name = task.name.trim() || 'task';
    const deadline = parseNumber(task.deadline);
    const d = Number.isFinite(deadline) && deadline > 0 ? deadline : 1;
    if (isEdf) {
      blocks.push(`Scheduling_Server (
   Type => Regular,
   Name => ${name}_server,
   Server_Sched_Parameters =>
      ( Type => EDF_Policy,
        Deadline => ${fmt(d)},
        Preassigned => NO),
   Scheduler => ${scheduler});`);
    } else {
      const priority = parseNumber(task.priority);
      const p = Number.isInteger(priority) ? priority : 1;
      const preassigned = task.preassigned === false ? 'NO' : 'YES';
      blocks.push(`Scheduling_Server (
   Type => Regular,
   Name => ${name}_server,
   Server_Sched_Parameters =>
      ( Type => Fixed_Priority_Policy,
        The_Priority => ${p},
        Preassigned => ${preassigned}),
   Scheduler => ${scheduler});`);
    }
  }

  for (const task of model.tasks) {
    const name = task.name.trim() || 'task';
    const execution = parseNumber(task.execution);
    const c = Number.isFinite(execution) && execution > 0 ? execution : 1;
    blocks.push(`Operation (
   Type => Simple,
   Name => ${name}_op,
   Worst_Case_Execution_Time => ${fmt(c)});`);
  }

  for (const task of model.tasks) {
    const name = task.name.trim() || 'task';
    const period = parseNumber(task.period);
    const deadline = parseNumber(task.deadline);
    const t = Number.isFinite(period) && period > 0 ? period : 1;
    const d = Number.isFinite(deadline) && deadline > 0 ? deadline : t;
    blocks.push(`Transaction (
   Type => regular,
   Name => ${name},
   External_Events =>
      ( ( Type => Periodic,
          Name => e_${name},
          Period => ${fmt(t)},
          Max_Jitter => 0.00,
          Phase => 0.00)),
   Internal_Events =>
      ( ( Type => Regular,
          Name => o_${name},
          Timing_Requirements =>
            ( Type => Hard_Global_Deadline,
              Deadline => ${fmt(d)},
              Referenced_Event => e_${name}))),
   Event_Handlers =>
      ( ( Type => Activity,
          Input_Event => e_${name},
          Output_Event => o_${name},
          Activity_Operation => ${name}_op,
          Activity_Server => ${name}_server)));`);
  }

  return {
    text: blocks.join('\n\n') + '\n',
    validation,
  };
}

export function slugifyModelName(name: string, fallback = 'model'): string {
  const slug = name
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || fallback;
}
