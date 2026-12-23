/**
 * Generador de modelos MAST para el editor visual (MVP monoprocesador).
 *
 * Alcance: un único recurso de procesamiento Regular_Processor, un planificador
 * Fixed_Priority o EDF, y N tareas periódicas simples (una operación, un
 * servidor Regular y una transacción por tarea, sin recursos compartidos).
 * Para modelos arbitrarios se usa siempre el editor de texto libre.
 */

export type SchedulerPolicy = 'fixed_priority' | 'edf';

export interface VisualTask {
  id: string;
  name: string;
  period: string;
  execution: string;
  deadline: string;
  priority: string;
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
  /** Utilización total en porcentaje (suma de C/T). */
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
    name: 'tarea',
    period: '20',
    execution: '2',
    deadline: '20',
    priority: '1',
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
        name: 'registro',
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
      'El nombre del procesador debe empezar por una letra y contener solo letras, dígitos o guion bajo (sin espacios ni tildes).',
    );
  }

  const contextSwitch = parseNumber(model.contextSwitch);
  if (!Number.isFinite(contextSwitch) || contextSwitch < 0) {
    errors.push('El coste de cambio de contexto debe ser un número mayor o igual que 0.');
  }

  if (model.tasks.length === 0) {
    errors.push('Añade al menos una tarea periódica.');
  }

  const identifiers = new Map<string, string>();
  const registerIdentifier = (identifier: string, owner: string) => {
    const key = identifier.toLowerCase();
    const existing = identifiers.get(key);
    if (existing) {
      errors.push(
        `El identificador "${identifier}" (${owner}) coincide con otro identificador generado (${existing}). Cambia el nombre de alguna tarea.`,
      );
    } else {
      identifiers.set(key, owner);
    }
  };

  registerIdentifier(processorName, 'procesador');
  registerIdentifier(`sched_${processorName}`, 'planificador');

  const taskNames = new Map<string, string>();
  for (const [index, task] of model.tasks.entries()) {
    const label = task.name.trim() || `tarea ${index + 1}`;
    const name = task.name.trim();
    if (!IDENTIFIER_RE.test(name)) {
      errors.push(
        `Tarea ${index + 1}: el nombre "${name || '(vacío)'}" debe empezar por una letra y contener solo letras, dígitos o guion bajo.`,
      );
    } else {
      const key = name.toLowerCase();
      if (taskNames.has(key)) {
        errors.push(`Tarea ${index + 1}: el nombre "${name}" está repetido.`);
      } else {
        taskNames.set(key, label);
      }
      registerIdentifier(name, `transacción ${label}`);
      const derived = derivedIdentifiers(task);
      registerIdentifier(derived.server, `servidor de ${label}`);
      registerIdentifier(derived.operation, `operación de ${label}`);
      registerIdentifier(derived.event, `evento de ${label}`);
      registerIdentifier(derived.output, `salida de ${label}`);
    }

    const period = parseNumber(task.period);
    const execution = parseNumber(task.execution);
    const deadline = parseNumber(task.deadline);

    if (!Number.isFinite(period) || period <= 0) {
      errors.push(`Tarea "${label}": el periodo T debe ser un número positivo.`);
    }
    if (!Number.isFinite(execution) || execution <= 0) {
      errors.push(`Tarea "${label}": la ejecución C debe ser un número positivo.`);
    }
    if (!Number.isFinite(deadline) || deadline <= 0) {
      errors.push(`Tarea "${label}": el plazo D debe ser un número positivo.`);
    }
    if (
      Number.isFinite(period) &&
      Number.isFinite(deadline) &&
      deadline > period
    ) {
      errors.push(
        `Tarea "${label}": el plazo D (${fmt(deadline)}) no puede superar el periodo T (${fmt(period)}) en este editor.`,
      );
    }
    if (
      Number.isFinite(execution) &&
      Number.isFinite(deadline) &&
      execution > deadline
    ) {
      warnings.push(
        `Tarea "${label}": la ejecución C (${fmt(execution)}) supera su plazo D (${fmt(deadline)}); probablemente no sea schedulable.`,
      );
    }

    if (model.schedulerPolicy === 'fixed_priority') {
      const priority = parseNumber(task.priority);
      if (!Number.isInteger(priority) || priority < 1 || priority > 1000) {
        errors.push(
          `Tarea "${label}": la prioridad debe ser un entero entre 1 y 1000 (un número mayor indica mayor prioridad).`,
        );
      }
    }
  }

  const utilization = computeUtilization(model);
  if (utilization > 100) {
    warnings.push(
      `La utilización total es ${utilization.toFixed(2)} %, mayor que el 100 %; el sistema no será schedulable.`,
    );
  }

  return { valid: errors.length === 0, errors, warnings, utilization };
}

/**
 * Asigna prioridades por Rate Monotonic: a menor periodo, mayor prioridad
 * (los números de prioridad más altos se ejecutan antes en MAST).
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
  const safeModelName = modelName.trim() || 'modelo_visual';

  const blocks: string[] = [];
  blocks.push(`-- Modelo generado por el editor visual de MAST-web
-- Planificador: ${isEdf ? 'EDF' : 'Fixed_Priority'} · Procesador: ${processor}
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
    const name = task.name.trim() || 'tarea';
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
      blocks.push(`Scheduling_Server (
   Type => Regular,
   Name => ${name}_server,
   Server_Sched_Parameters =>
      ( Type => Fixed_Priority_Policy,
        The_Priority => ${p},
        Preassigned => YES),
   Scheduler => ${scheduler});`);
    }
  }

  for (const task of model.tasks) {
    const name = task.name.trim() || 'tarea';
    const execution = parseNumber(task.execution);
    const c = Number.isFinite(execution) && execution > 0 ? execution : 1;
    blocks.push(`Operation (
   Type => Simple,
   Name => ${name}_op,
   Worst_Case_Execution_Time => ${fmt(c)});`);
  }

  for (const task of model.tasks) {
    const name = task.name.trim() || 'tarea';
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

export function slugifyModelName(name: string, fallback = 'modelo'): string {
  const slug = name
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || fallback;
}
