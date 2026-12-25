/**
 * MAST model for the graphical visual editor.
 *
 * The data model follows the object categories of MAST's GTK editor
 * (GMastEditor): processing resources and schedulers, scheduling servers,
 * shared resources, operations, and transactions with external/internal
 * events and event handlers. It generates standard MAST `.txt` models.
 */

export type SchedulerPolicy = 'fixed_priority' | 'edf';
export type ServerPolicy = 'fixed_priority' | 'edf' | 'non_preemptible_fp';
export type SharedResourceType =
  | 'Immediate_Ceiling_Resource'
  | 'Priority_Inheritance_Resource'
  | 'SRP_Resource';
export type ExternalEventType = 'Periodic' | 'Sporadic' | 'Unbounded' | 'Bursty';
export type TimingRequirementType =
  | 'Hard_Global_Deadline'
  | 'Soft_Global_Deadline'
  | 'Hard_Local_Deadline'
  | 'Soft_Local_Deadline';

export interface VisualProcessor {
  id: string;
  name: string;
  type: 'Regular_Processor';
  speedFactor: string;
  maxInterruptPriority: string;
  minInterruptPriority: string;
  worstIsrSwitch: string;
  avgIsrSwitch: string;
  bestIsrSwitch: string;
}

export interface VisualScheduler {
  id: string;
  name: string;
  type: 'Primary_Scheduler';
  hostProcessor: string;
  policy: SchedulerPolicy;
  worstContextSwitch: string;
  avgContextSwitch: string;
  bestContextSwitch: string;
  maxPriority: string;
  minPriority: string;
}

export interface VisualServer {
  id: string;
  name: string;
  type: 'Regular';
  scheduler: string;
  policy: ServerPolicy;
  priority: string;
  deadline: string;
  preassigned: boolean;
}

export interface VisualSharedResource {
  id: string;
  name: string;
  type: SharedResourceType;
}

export interface VisualOperation {
  id: string;
  name: string;
  type: 'Simple' | 'Composite';
  worstExecution: string;
  avgExecution: string;
  bestExecution: string;
  sharedResources: string[];
  compositeOperations: string[];
}

export interface VisualExternalEvent {
  id: string;
  name: string;
  type: ExternalEventType;
  period: string;
  minInterarrival: string;
  avgInterarrival: string;
  maxJitter: string;
  phase: string;
  distribution: 'UNIFORM';
  boundInterval: string;
  maxArrivals: string;
}

export interface VisualInternalEvent {
  id: string;
  name: string;
  type: 'Regular';
  timingType: TimingRequirementType;
  deadline: string;
  referencedEvent: string;
}

export interface VisualEventHandler {
  id: string;
  type: 'Activity';
  inputEvent: string;
  outputEvent: string;
  operation: string;
  server: string;
}

export interface VisualTransaction {
  id: string;
  name: string;
  type: 'Regular';
  externalEvents: VisualExternalEvent[];
  internalEvents: VisualInternalEvent[];
  handlers: VisualEventHandler[];
}

export interface VisualLayoutPosition {
  x: number;
  y: number;
}

export interface VisualModel {
  processors: VisualProcessor[];
  schedulers: VisualScheduler[];
  servers: VisualServer[];
  sharedResources: VisualSharedResource[];
  operations: VisualOperation[];
  transactions: VisualTransaction[];
  /** Optional persisted canvas positions keyed by `${page}:${id}`. */
  layout?: Record<string, VisualLayoutPosition>;
}

export interface VisualValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
  /** Average periodic processor utilization as a percentage. */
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

export function createVisualProcessor(
  overrides: Partial<VisualProcessor> = {},
): VisualProcessor {
  return {
    id: makeId('proc'),
    name: 'cpu_1',
    type: 'Regular_Processor',
    speedFactor: '1.00',
    maxInterruptPriority: '32767',
    minInterruptPriority: '1',
    worstIsrSwitch: '0.00',
    avgIsrSwitch: '0.00',
    bestIsrSwitch: '0.00',
    ...overrides,
  };
}

export function createVisualScheduler(
  hostProcessor: string,
  overrides: Partial<VisualScheduler> = {},
): VisualScheduler {
  return {
    id: makeId('sched'),
    name: `sched_${hostProcessor || 'cpu_1'}`,
    type: 'Primary_Scheduler',
    hostProcessor,
    policy: 'fixed_priority',
    worstContextSwitch: '0.00',
    avgContextSwitch: '0.00',
    bestContextSwitch: '0.00',
    maxPriority: '1000',
    minPriority: '1',
    ...overrides,
  };
}

export function createVisualServer(
  scheduler: string,
  overrides: Partial<VisualServer> = {},
): VisualServer {
  return {
    id: makeId('srv'),
    name: 'task_server',
    type: 'Regular',
    scheduler,
    policy: 'fixed_priority',
    priority: '1',
    deadline: '10.00',
    preassigned: true,
    ...overrides,
  };
}

export function createVisualSharedResource(
  overrides: Partial<VisualSharedResource> = {},
): VisualSharedResource {
  return {
    id: makeId('res'),
    name: 'data_1',
    type: 'Immediate_Ceiling_Resource',
    ...overrides,
  };
}

export function createVisualOperation(
  overrides: Partial<VisualOperation> = {},
): VisualOperation {
  return {
    id: makeId('op'),
    name: 'operation_1',
    type: 'Simple',
    worstExecution: '1.00',
    avgExecution: '',
    bestExecution: '',
    sharedResources: [],
    compositeOperations: [],
    ...overrides,
  };
}

export function createVisualExternalEvent(
  name: string,
  overrides: Partial<VisualExternalEvent> = {},
): VisualExternalEvent {
  return {
    id: makeId('evt'),
    name,
    type: 'Periodic',
    period: '100.00',
    minInterarrival: '100.00',
    avgInterarrival: '100.00',
    maxJitter: '0.00',
    phase: '0.00',
    distribution: 'UNIFORM',
    boundInterval: '100.00',
    maxArrivals: '4',
    ...overrides,
  };
}

export function createVisualInternalEvent(
  name: string,
  overrides: Partial<VisualInternalEvent> = {},
): VisualInternalEvent {
  return {
    id: makeId('int'),
    name,
    type: 'Regular',
    timingType: 'Hard_Global_Deadline',
    deadline: '100.00',
    referencedEvent: '',
    ...overrides,
  };
}

export function createVisualEventHandler(
  overrides: Partial<VisualEventHandler> = {},
): VisualEventHandler {
  return {
    id: makeId('hdl'),
    type: 'Activity',
    inputEvent: '',
    outputEvent: '',
    operation: '',
    server: '',
    ...overrides,
  };
}

export function createVisualTransaction(
  name: string,
  overrides: Partial<VisualTransaction> = {},
): VisualTransaction {
  return {
    id: makeId('tx'),
    name,
    type: 'Regular',
    externalEvents: [],
    internalEvents: [],
    handlers: [],
    ...overrides,
  };
}

export function createDefaultVisualModel(): VisualModel {
  const processor = createVisualProcessor({ name: 'cpu_1' });
  const scheduler = createVisualScheduler(processor.name, {
    name: 'sched_cpu_1',
  });
  const tasks = [
    { name: 'sensor', period: '10', execution: '2', deadline: '10', priority: '3' },
    { name: 'control', period: '20', execution: '4', deadline: '20', priority: '2' },
    { name: 'logging', period: '50', execution: '5', deadline: '50', priority: '1' },
  ];
  const model: VisualModel = {
    processors: [processor],
    schedulers: [scheduler],
    servers: [],
    sharedResources: [],
    operations: [],
    transactions: [],
  };
  for (const task of tasks) {
    model.operations.push(
      createVisualOperation({
        name: `${task.name}_op`,
        worstExecution: task.execution,
      }),
    );
    model.servers.push(
      createVisualServer(scheduler.name, {
        name: `${task.name}_server`,
        priority: task.priority,
        deadline: task.deadline,
      }),
    );
    const external = createVisualExternalEvent(`e_${task.name}`, {
      period: task.period,
    });
    const internal = createVisualInternalEvent(`o_${task.name}`, {
      deadline: task.deadline,
      referencedEvent: external.name,
    });
    model.transactions.push(
      createVisualTransaction(task.name, {
        externalEvents: [external],
        internalEvents: [internal],
        handlers: [
          createVisualEventHandler({
            inputEvent: external.name,
            outputEvent: internal.name,
            operation: `${task.name}_op`,
            server: `${task.name}_server`,
          }),
        ],
      }),
    );
  }
  return model;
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

function fmtField(value: string, fallback = 0): string {
  const numeric = parseNumber(value);
  return fmt(Number.isFinite(numeric) ? numeric : fallback);
}

function fmtInt(value: string, fallback: number): string {
  const numeric = parseNumber(value);
  return Number.isFinite(numeric) ? String(Math.trunc(numeric)) : String(fallback);
}

/* ------------------------- legacy model migration ------------------------ */

interface LegacyTask {
  id?: string;
  name?: string;
  period?: string;
  execution?: string;
  deadline?: string;
  priority?: string;
  preassigned?: boolean;
}

interface LegacyVisualModel {
  processorName?: string;
  schedulerPolicy?: SchedulerPolicy;
  contextSwitch?: string;
  tasks?: LegacyTask[];
}

/**
 * Accepts the previous single-processor/task-list visual model and converts
 * it to the GMastEditor-style object model. Also returns a deep-enough copy
 * for the current schema so callers can safely mutate state.
 */
export function normalizeVisualModel(input: unknown): VisualModel {
  const raw = input as Partial<VisualModel> & LegacyVisualModel | null;
  if (
    raw &&
    Array.isArray(raw.processors) &&
    Array.isArray(raw.schedulers) &&
    Array.isArray(raw.servers) &&
    Array.isArray(raw.sharedResources) &&
    Array.isArray(raw.operations) &&
    Array.isArray(raw.transactions)
  ) {
    return {
      processors: raw.processors,
      schedulers: raw.schedulers,
      servers: raw.servers,
      sharedResources: raw.sharedResources,
      operations: raw.operations,
      transactions: raw.transactions,
      layout: raw.layout ?? {},
    };
  }
  if (raw && Array.isArray(raw.tasks)) {
    const processor = createVisualProcessor({
      name: raw.processorName?.trim() || 'cpu_1',
    });
    const scheduler = createVisualScheduler(processor.name, {
      name: `sched_${processor.name}`,
      policy: raw.schedulerPolicy === 'edf' ? 'edf' : 'fixed_priority',
      worstContextSwitch: raw.contextSwitch || '0.00',
      avgContextSwitch: raw.contextSwitch || '0.00',
      bestContextSwitch: raw.contextSwitch || '0.00',
    });
    const model: VisualModel = {
      processors: [processor],
      schedulers: [scheduler],
      servers: [],
      sharedResources: [],
      operations: [],
      transactions: [],
    };
    for (const task of raw.tasks) {
      const name = task.name?.trim() || 'task';
      const isEdf = scheduler.policy === 'edf';
      model.operations.push(
        createVisualOperation({
          name: `${name}_op`,
          worstExecution: task.execution || '1',
        }),
      );
      model.servers.push(
        createVisualServer(scheduler.name, {
          name: `${name}_server`,
          policy: isEdf ? 'edf' : 'fixed_priority',
          priority: task.priority || '1',
          deadline: task.deadline || '10',
          preassigned: isEdf ? false : task.preassigned !== false,
        }),
      );
      const external = createVisualExternalEvent(`e_${name}`, {
        period: task.period || '20',
      });
      const internal = createVisualInternalEvent(`o_${name}`, {
        deadline: task.deadline || task.period || '20',
        referencedEvent: external.name,
      });
      model.transactions.push(
        createVisualTransaction(name, {
          externalEvents: [external],
          internalEvents: [internal],
          handlers: [
            createVisualEventHandler({
              inputEvent: external.name,
              outputEvent: internal.name,
              operation: `${name}_op`,
              server: `${name}_server`,
            }),
          ],
        }),
      );
    }
    return model;
  }
  return createDefaultVisualModel();
}

/* ----------------------------- computations ------------------------------ */

function getOperationExecution(
  model: VisualModel,
  operationName: string,
  visited = new Set<string>(),
): number {
  if (!operationName || visited.has(operationName)) return Number.NaN;
  visited.add(operationName);
  const operation = model.operations.find((item) => item.name === operationName);
  if (!operation) return Number.NaN;
  if (operation.type === 'Simple') {
    return parseNumber(operation.worstExecution);
  }
  let sum = 0;
  for (const member of operation.compositeOperations) {
    const execution = getOperationExecution(model, member, new Set(visited));
    if (!Number.isFinite(execution)) return Number.NaN;
    sum += execution;
  }
  return sum;
}

export function getEffectiveExecution(
  model: VisualModel,
  operationName: string,
): number {
  return getOperationExecution(model, operationName);
}

export function computeUtilization(model: VisualModel): number {
  let sum = 0;
  for (const transaction of model.transactions) {
    for (const external of transaction.externalEvents) {
      if (external.type !== 'Periodic') continue;
      const period = parseNumber(external.period);
      if (!Number.isFinite(period) || period <= 0) continue;
      for (const handler of transaction.handlers) {
        if (handler.inputEvent !== external.name) continue;
        const execution = getOperationExecution(model, handler.operation);
        if (Number.isFinite(execution) && execution >= 0) {
          sum += execution / period;
        }
      }
    }
  }
  const processorCount = Math.max(1, model.processors.length);
  return (sum * 100) / processorCount;
}

/** Finds a sensible deadline for a server from the transactions using it. */
export function findServerDeadline(model: VisualModel, serverName: string): string | undefined {
  for (const transaction of model.transactions) {
    for (const handler of transaction.handlers) {
      if (handler.server !== serverName) continue;
      const internal = transaction.internalEvents.find(
        (event) => event.name === handler.outputEvent,
      );
      if (internal && parseNumber(internal.deadline) > 0) return internal.deadline;
    }
  }
  return undefined;
}

/** Finds the period/activation interval associated with a server. */
function findServerPeriod(model: VisualModel, serverName: string): number {
  for (const transaction of model.transactions) {
    const handler = transaction.handlers.find((item) => item.server === serverName);
    if (!handler) continue;
    const external =
      transaction.externalEvents.find((event) => event.name === handler.inputEvent) ??
      transaction.externalEvents[0];
    if (!external) return Number.POSITIVE_INFINITY;
    const value =
      external.type === 'Periodic'
        ? parseNumber(external.period)
        : external.type === 'Sporadic'
          ? parseNumber(external.minInterarrival)
          : parseNumber(external.avgInterarrival);
    return Number.isFinite(value) && value > 0 ? value : Number.POSITIVE_INFINITY;
  }
  return Number.POSITIVE_INFINITY;
}

/**
 * Assigns Rate Monotonic priorities to fixed-priority servers using the
 * activation period of the transaction that uses each server (shorter period
 * means higher priority number, as expected by MAST).
 */
export function assignRateMonotonicPriorities(model: VisualModel): VisualModel {
  const candidates = model.servers
    .filter((server) => server.policy !== 'edf')
    .map((server) => ({
      server,
      period: findServerPeriod(model, server.name),
    }));
  const sorted = [...candidates].sort((a, b) => {
    if (a.period !== b.period) return a.period - b.period;
    return a.server.name.localeCompare(b.server.name);
  });
  const count = sorted.length;
  const priorities = new Map<string, string>();
  sorted.forEach((item, index) => {
    priorities.set(item.server.id, String(count - index));
  });
  return {
    ...model,
    servers: model.servers.map((server) =>
      priorities.has(server.id)
        ? { ...server, priority: priorities.get(server.id) ?? server.priority }
        : server,
    ),
  };
}

/* ------------------------------- validation ------------------------------ */

export function validateVisualModel(input: VisualModel): VisualValidation {
  const model = normalizeVisualModel(input);
  const errors: string[] = [];
  const warnings: string[] = [];

  const checkIdentifier = (value: string, label: string) => {
    const trimmed = value.trim();
    if (!IDENTIFIER_RE.test(trimmed)) {
      errors.push(
        `${label}: "${trimmed || '(empty)'}" must start with a letter and contain only letters, digits, or underscores.`,
      );
    }
  };

  const checkUnique = (values: string[], label: string) => {
    const seen = new Map<string, string>();
    for (const value of values) {
      const key = value.trim().toLowerCase();
      if (!key) continue;
      if (seen.has(key)) {
        errors.push(`${label}: "${value.trim()}" is duplicated.`);
      } else {
        seen.set(key, value.trim());
      }
    }
  };

  if (model.processors.length === 0) {
    errors.push('Add at least one processing resource.');
  }
  if (model.schedulers.length === 0) {
    errors.push('Add at least one primary scheduler.');
  }
  if (model.servers.length === 0) {
    errors.push('Add at least one scheduling server.');
  }
  if (model.operations.length === 0) {
    errors.push('Add at least one operation.');
  }
  if (model.transactions.length === 0) {
    errors.push('Add at least one transaction.');
  }

  checkUnique(model.processors.map((item) => item.name), 'Processing resources');
  checkUnique(model.schedulers.map((item) => item.name), 'Schedulers');
  checkUnique(model.servers.map((item) => item.name), 'Scheduling servers');
  checkUnique(
    model.sharedResources.map((item) => item.name),
    'Shared resources',
  );
  checkUnique(model.operations.map((item) => item.name), 'Operations');
  checkUnique(model.transactions.map((item) => item.name), 'Transactions');

  const processorNames = new Set(model.processors.map((item) => item.name.trim()));
  const schedulerByName = new Map(
    model.schedulers.map((item) => [item.name.trim(), item]),
  );
  const sharedNames = new Set(
    model.sharedResources.map((item) => item.name.trim()),
  );
  const operationByName = new Map(
    model.operations.map((item) => [item.name.trim(), item]),
  );
  const serverNames = new Set(model.servers.map((item) => item.name.trim()));

  for (const processor of model.processors) {
    checkIdentifier(processor.name, 'Processor');
    const speed = parseNumber(processor.speedFactor);
    if (!Number.isFinite(speed) || speed <= 0) {
      errors.push(`Processor "${processor.name}": speed factor must be a positive number.`);
    }
    const maxInt = parseNumber(processor.maxInterruptPriority);
    const minInt = parseNumber(processor.minInterruptPriority);
    if (
      !Number.isFinite(maxInt) ||
      !Number.isFinite(minInt) ||
      !Number.isInteger(maxInt) ||
      !Number.isInteger(minInt) ||
      maxInt < minInt
    ) {
      errors.push(
        `Processor "${processor.name}": interrupt priorities must be integers with max >= min.`,
      );
    }
    for (const [field, value] of [
      ['worst ISR switch', processor.worstIsrSwitch],
      ['avg ISR switch', processor.avgIsrSwitch],
      ['best ISR switch', processor.bestIsrSwitch],
    ] as const) {
      const num = parseNumber(value);
      if (!Number.isFinite(num) || num < 0) {
        errors.push(`Processor "${processor.name}": ${field} must be >= 0.`);
      }
    }
  }

  for (const scheduler of model.schedulers) {
    checkIdentifier(scheduler.name, 'Scheduler');
    if (!processorNames.has(scheduler.hostProcessor)) {
      errors.push(
        `Scheduler "${scheduler.name}": host processor "${scheduler.hostProcessor || '(none)'}" does not exist.`,
      );
    }
    for (const [field, value] of [
      ['worst context switch', scheduler.worstContextSwitch],
      ['avg context switch', scheduler.avgContextSwitch],
      ['best context switch', scheduler.bestContextSwitch],
    ] as const) {
      const num = parseNumber(value);
      if (!Number.isFinite(num) || num < 0) {
        errors.push(`Scheduler "${scheduler.name}": ${field} must be >= 0.`);
      }
    }
    if (scheduler.policy === 'fixed_priority') {
      const maxP = parseNumber(scheduler.maxPriority);
      const minP = parseNumber(scheduler.minPriority);
      if (
        !Number.isFinite(maxP) ||
        !Number.isFinite(minP) ||
        !Number.isInteger(maxP) ||
        !Number.isInteger(minP) ||
        maxP < minP
      ) {
        errors.push(
          `Scheduler "${scheduler.name}": priority range must be integers with max >= min.`,
        );
      }
    }
  }

  for (const resource of model.sharedResources) {
    checkIdentifier(resource.name, 'Shared resource');
  }

  for (const operation of model.operations) {
    checkIdentifier(operation.name, 'Operation');
    if (operation.type === 'Simple') {
      const execution = parseNumber(operation.worstExecution);
      if (!Number.isFinite(execution) || execution <= 0) {
        errors.push(`Operation "${operation.name}": worst execution time must be positive.`);
      }
      for (const [label, value] of [
        ['avg execution time', operation.avgExecution],
        ['best execution time', operation.bestExecution],
      ] as const) {
        if (value.trim() !== '') {
          const num = parseNumber(value);
          if (!Number.isFinite(num) || num < 0) {
            errors.push(`Operation "${operation.name}": ${label} must be >= 0.`);
          }
        }
      }
      for (const resourceName of operation.sharedResources) {
        if (!sharedNames.has(resourceName)) {
          errors.push(
            `Operation "${operation.name}": shared resource "${resourceName}" does not exist.`,
          );
        }
      }
    } else {
      if (operation.compositeOperations.length === 0) {
        errors.push(
          `Composite operation "${operation.name}": add at least one member operation.`,
        );
      }
      for (const member of operation.compositeOperations) {
        if (member === operation.name) {
          errors.push(
            `Composite operation "${operation.name}" cannot contain itself.`,
          );
        } else if (!operationByName.has(member)) {
          errors.push(
            `Composite operation "${operation.name}": member "${member}" does not exist.`,
          );
        }
      }
    }
  }

  // Cycle detection for composite operations.
  const visiting = new Set<string>();
  const visitedOps = new Set<string>();
  const hasCycle = (name: string): boolean => {
    if (visiting.has(name)) return true;
    if (visitedOps.has(name)) return false;
    const operation = operationByName.get(name);
    if (!operation || operation.type !== 'Composite') {
      visitedOps.add(name);
      return false;
    }
    visiting.add(name);
    for (const member of operation.compositeOperations) {
      if (hasCycle(member)) return true;
    }
    visiting.delete(name);
    visitedOps.add(name);
    return false;
  };
  for (const operation of model.operations) {
    if (operation.type === 'Composite' && hasCycle(operation.name)) {
      errors.push(
        `Composite operation "${operation.name}": composite operations form a cycle.`,
      );
      break;
    }
  }

  for (const server of model.servers) {
    checkIdentifier(server.name, 'Scheduling server');
    const scheduler = schedulerByName.get(server.scheduler);
    if (!scheduler) {
      errors.push(
        `Server "${server.name}": scheduler "${server.scheduler || '(none)'}" does not exist.`,
      );
    }
    if (server.policy === 'edf') {
      const deadline = parseNumber(server.deadline);
      if (!Number.isFinite(deadline) || deadline <= 0) {
        errors.push(`Server "${server.name}": deadline must be positive.`);
      }
    } else {
      const priority = parseNumber(server.priority);
      if (!Number.isInteger(priority)) {
        errors.push(`Server "${server.name}": priority must be an integer.`);
      } else if (scheduler && scheduler.policy === 'fixed_priority') {
        const maxP = parseNumber(scheduler.maxPriority);
        const minP = parseNumber(scheduler.minPriority);
        if (
          Number.isFinite(maxP) &&
          Number.isFinite(minP) &&
          (priority < minP || priority > maxP)
        ) {
          errors.push(
            `Server "${server.name}": priority ${priority} is outside the scheduler range ${minP}..${maxP}.`,
          );
        }
      }
    }
  }

  for (const transaction of model.transactions) {
    checkIdentifier(transaction.name, 'Transaction');
    if (transaction.externalEvents.length === 0) {
      errors.push(`Transaction "${transaction.name}": add at least one external event.`);
    }
    if (transaction.internalEvents.length === 0) {
      errors.push(`Transaction "${transaction.name}": add at least one internal event.`);
    }
    if (transaction.handlers.length === 0) {
      errors.push(`Transaction "${transaction.name}": add at least one event handler.`);
    }
    const eventNames: string[] = [];
    checkUnique(
      transaction.externalEvents.map((event) => event.name),
      `Transaction "${transaction.name}" external events`,
    );
    checkUnique(
      transaction.internalEvents.map((event) => event.name),
      `Transaction "${transaction.name}" internal events`,
    );
    for (const event of transaction.externalEvents) {
      checkIdentifier(event.name, `Transaction "${transaction.name}" external event`);
      eventNames.push(event.name.trim());
      if (event.type === 'Periodic') {
        const period = parseNumber(event.period);
        if (!Number.isFinite(period) || period <= 0) {
          errors.push(
            `Event "${event.name}": period must be a positive number.`,
          );
        }
      } else if (event.type === 'Sporadic') {
        const minInter = parseNumber(event.minInterarrival);
        if (!Number.isFinite(minInter) || minInter <= 0) {
          errors.push(
            `Event "${event.name}": minimum interarrival must be positive.`,
          );
        }
      } else if (event.type === 'Unbounded') {
        const avg = parseNumber(event.avgInterarrival);
        if (!Number.isFinite(avg) || avg <= 0) {
          errors.push(
            `Event "${event.name}": average interarrival must be positive.`,
          );
        }
      } else if (event.type === 'Bursty') {
        const avg = parseNumber(event.avgInterarrival);
        const bound = parseNumber(event.boundInterval);
        const maxArrivals = parseNumber(event.maxArrivals);
        if (!Number.isFinite(avg) || avg <= 0) {
          errors.push(`Event "${event.name}": average interarrival must be positive.`);
        }
        if (!Number.isFinite(bound) || bound <= 0) {
          errors.push(`Event "${event.name}": bound interval must be positive.`);
        }
        if (!Number.isFinite(maxArrivals) || maxArrivals < 1) {
          errors.push(`Event "${event.name}": max arrivals must be at least 1.`);
        }
      }
      for (const [label, value] of [
        ['max jitter', event.maxJitter],
        ['phase', event.phase],
      ] as const) {
        const num = parseNumber(value);
        if (!Number.isFinite(num) || num < 0) {
          errors.push(`Event "${event.name}": ${label} must be >= 0.`);
        }
      }
    }
    for (const event of transaction.internalEvents) {
      checkIdentifier(event.name, `Transaction "${transaction.name}" internal event`);
      eventNames.push(event.name.trim());
      const deadline = parseNumber(event.deadline);
      if (!Number.isFinite(deadline) || deadline <= 0) {
        errors.push(`Internal event "${event.name}": deadline must be positive.`);
      }
      if (event.referencedEvent.trim() !== '') {
        const referenced = transaction.externalEvents.find(
          (item) => item.name === event.referencedEvent,
        ) ?? transaction.internalEvents.find((item) => item.name === event.referencedEvent);
        if (!referenced) {
          errors.push(
            `Internal event "${event.name}": referenced event "${event.referencedEvent}" was not found in this transaction.`,
          );
        } else if (referenced.type === 'Periodic' && Number.isFinite(deadline)) {
          const period = parseNumber(referenced.period);
          if (Number.isFinite(period) && deadline > period) {
            errors.push(
              `Transaction "${transaction.name}": deadline ${fmt(deadline)} cannot exceed period ${fmt(period)} in this editor.`,
            );
          }
        }
      } else if (
        (event.timingType === 'Hard_Global_Deadline' ||
          event.timingType === 'Soft_Global_Deadline') &&
        transaction.externalEvents.length > 0
      ) {
        errors.push(
          `Internal event "${event.name}": ${event.timingType} requires a referenced event.`,
        );
      }
    }
    checkUnique(eventNames, `Transaction "${transaction.name}" events`);
    for (const handler of transaction.handlers) {
      if (!eventNames.includes(handler.inputEvent)) {
        errors.push(
          `Transaction "${transaction.name}": handler input event "${handler.inputEvent || '(none)'}" does not exist.`,
        );
      }
      if (!transaction.internalEvents.some((event) => event.name === handler.outputEvent)) {
        errors.push(
          `Transaction "${transaction.name}": handler output event "${handler.outputEvent || '(none)'}" must be an internal event.`,
        );
      }
      if (!operationByName.has(handler.operation)) {
        errors.push(
          `Transaction "${transaction.name}": handler operation "${handler.operation || '(none)'}" does not exist.`,
        );
      }
      if (!serverNames.has(handler.server)) {
        errors.push(
          `Transaction "${transaction.name}": handler server "${handler.server || '(none)'}" does not exist.`,
        );
      }
      // Warn if execution exceeds the deadline of the referenced internal event.
      const outputEvent = transaction.internalEvents.find(
        (event) => event.name === handler.outputEvent,
      );
      const deadline = outputEvent ? parseNumber(outputEvent.deadline) : Number.NaN;
      const execution = getOperationExecution(model, handler.operation);
      if (
        Number.isFinite(deadline) &&
        deadline > 0 &&
        Number.isFinite(execution) &&
        execution > deadline
      ) {
        warnings.push(
          `Transaction "${transaction.name}": execution time C (${fmt(execution)}) exceeds deadline D (${fmt(deadline)}); it is probably not schedulable.`,
        );
      }
    }
  }

  const fixedServers = model.servers.filter((server) => server.policy !== 'edf');
  if (
    fixedServers.length > 0 &&
    fixedServers.every((server) => server.preassigned)
  ) {
    warnings.push(
      'All tasks are Fixed (Preassigned => YES). Priority assignment (-p) will not change their priorities; set at least one server to "Let MAST assign" if you want MAST to assign it.',
    );
  }

  const utilization = computeUtilization(model);
  if (utilization > 100) {
    warnings.push(
      `Average processor utilization is ${utilization.toFixed(2)} %, greater than 100 %; the system will not be schedulable.`,
    );
  }

  return { valid: errors.length === 0, errors, warnings, utilization };
}

/* -------------------------------- generator ------------------------------ */

function indentBlock(text: string, spaces: number): string {
  const pad = ' '.repeat(spaces);
  return text
    .split('\n')
    .map((line) => (line.trim() ? pad + line.trimStart() : line))
    .join('\n');
}

function generateExternalEvent(event: VisualExternalEvent): string {
  if (event.type === 'Periodic') {
    return `( Type => Periodic,
  Name => ${event.name.trim()},
  Period => ${fmtField(event.period, 1)},
  Max_Jitter => ${fmtField(event.maxJitter, 0)},
  Phase => ${fmtField(event.phase, 0)} )`;
  }
  if (event.type === 'Sporadic') {
    return `( Type => Sporadic,
  Name => ${event.name.trim()},
  Min_Interarrival => ${fmtField(event.minInterarrival, 1)} )`;
  }
  if (event.type === 'Unbounded') {
    return `( Type => Unbounded,
  Name => ${event.name.trim()},
  Avg_Interarrival => ${fmtField(event.avgInterarrival, 1)},
  Distribution => UNIFORM )`;
  }
  return `( Type => Bursty,
  Name => ${event.name.trim()},
  Avg_Interarrival => ${fmtField(event.avgInterarrival, 1)},
  Distribution => UNIFORM,
  Bound_Interval => ${fmtField(event.boundInterval, 1)},
  Max_Arrivals => ${fmtInt(event.maxArrivals, 1)} )`;
}

function generateInternalEvent(event: VisualInternalEvent): string {
  const lines = [
    '( Type => Regular,',
    `  Name => ${event.name.trim()},`,
    '  Timing_Requirements =>',
    `    ( Type => ${event.timingType},`,
    `      Deadline => ${fmtField(event.deadline, 1)}` + (event.referencedEvent.trim() !== '' ? ',' : ''),
  ];
  if (event.referencedEvent.trim() !== '') {
    lines.push(`      Referenced_Event => ${event.referencedEvent.trim()}`);
  }
  lines.push('    ) )');
  return lines.join('\n');
}

export function generateMastModel(
  input: VisualModel,
  modelName: string,
  modelDate = new Date().toISOString().slice(0, 10),
): GeneratedModel {
  const model = normalizeVisualModel(input);
  const validation = validateVisualModel(model);
  const safeModelName = modelName.trim() || 'visual_model';
  const blocks: string[] = [];

  blocks.push(`-- Model generated by the MAST-web graphical visual editor (GMastEditor-style)
Model (
   Model_Name => ${safeModelName},
   Model_Date => ${modelDate});`);

  for (const processor of model.processors) {
    blocks.push(`Processing_Resource (
   Type                   => Regular_Processor,
   Name                   => ${processor.name.trim() || 'cpu_1'},
   Max_Interrupt_Priority => ${fmtInt(processor.maxInterruptPriority, 32767)},
   Min_Interrupt_Priority => ${fmtInt(processor.minInterruptPriority, 1)},
   Worst_ISR_Switch       => ${fmtField(processor.worstIsrSwitch, 0)},
   Avg_ISR_Switch         => ${fmtField(processor.avgIsrSwitch, 0)},
   Best_ISR_Switch        => ${fmtField(processor.bestIsrSwitch, 0)},
   Speed_Factor           => ${fmtField(processor.speedFactor, 1)});`);
  }

  for (const scheduler of model.schedulers) {
    if (scheduler.policy === 'edf') {
      blocks.push(`Scheduler (
   Type            => Primary_Scheduler,
   Name            => ${scheduler.name.trim() || 'scheduler'},
   Host            => ${scheduler.hostProcessor},
   Policy =>
      ( Type                 => EDF,
        Worst_Context_Switch => ${fmtField(scheduler.worstContextSwitch, 0)},
        Avg_Context_Switch   => ${fmtField(scheduler.avgContextSwitch, 0)},
        Best_Context_Switch  => ${fmtField(scheduler.bestContextSwitch, 0)}));`);
    } else {
      blocks.push(`Scheduler (
   Type            => Primary_Scheduler,
   Name            => ${scheduler.name.trim() || 'scheduler'},
   Host            => ${scheduler.hostProcessor},
   Policy =>
      ( Type                 => Fixed_Priority,
        Worst_Context_Switch => ${fmtField(scheduler.worstContextSwitch, 0)},
        Avg_Context_Switch   => ${fmtField(scheduler.avgContextSwitch, 0)},
        Best_Context_Switch  => ${fmtField(scheduler.bestContextSwitch, 0)},
        Max_Priority         => ${fmtInt(scheduler.maxPriority, 1000)},
        Min_Priority         => ${fmtInt(scheduler.minPriority, 1)}));`);
    }
  }

  for (const resource of model.sharedResources) {
    blocks.push(`Shared_Resource (
   Type => ${resource.type},
   Name => ${resource.name.trim() || 'resource'});`);
  }

  for (const server of model.servers) {
    const name = server.name.trim() || 'server';
    if (server.policy === 'edf') {
      blocks.push(`Scheduling_Server (
   Type => Regular,
   Name => ${name},
   Server_Sched_Parameters =>
      ( Type => EDF_Policy,
        Deadline => ${fmtField(server.deadline, 1)},
        Preassigned => ${server.preassigned ? 'YES' : 'NO'}),
   Scheduler => ${server.scheduler});`);
    } else {
      const policyName =
        server.policy === 'non_preemptible_fp'
          ? 'Non_Preemptible_FP_Policy'
          : 'Fixed_Priority_Policy';
      blocks.push(`Scheduling_Server (
   Type => Regular,
   Name => ${name},
   Server_Sched_Parameters =>
      ( Type => ${policyName},
        The_Priority => ${fmtInt(server.priority, 1)},
        Preassigned => ${server.preassigned ? 'YES' : 'NO'}),
   Scheduler => ${server.scheduler});`);
    }
  }

  for (const operation of model.operations) {
    const name = operation.name.trim() || 'operation';
    if (operation.type === 'Simple') {
      const lines = [
        `Operation (`,
        `   Type => Simple,`,
        `   Name => ${name},`,
        `   Worst_Case_Execution_Time => ${fmtField(operation.worstExecution, 1)}`,
      ];
      if (operation.avgExecution.trim() !== '') {
        lines[lines.length - 1] += ',';
        lines.push(
          `   Avg_Case_Execution_Time => ${fmtField(operation.avgExecution, 1)}`,
        );
      }
      if (operation.bestExecution.trim() !== '') {
        lines[lines.length - 1] += ',';
        lines.push(
          `   Best_Case_Execution_Time => ${fmtField(operation.bestExecution, 0)}`,
        );
      }
      if (operation.sharedResources.length > 0) {
        lines[lines.length - 1] += ',';
        lines.push(
          `   Shared_Resources_List => (${operation.sharedResources.join(', ')})`,
        );
      }
      lines[lines.length - 1] += ');';
      blocks.push(lines.join('\n'));
    } else {
      blocks.push(`Operation (
   Type => Composite,
   Name => ${name},
   Composite_Operation_List => (${operation.compositeOperations.join(', ')}));`);
    }
  }

  for (const transaction of model.transactions) {
    const name = transaction.name.trim() || 'transaction';
    const external = transaction.externalEvents
      .map((event) => indentBlock(generateExternalEvent(event), 6))
      .join(',\n');
    const internal = transaction.internalEvents
      .map((event) => indentBlock(generateInternalEvent(event), 6))
      .join(',\n');
    const handlers = transaction.handlers
      .map(
        (handler) => `( Type => Activity,
  Input_Event => ${handler.inputEvent},
  Output_Event => ${handler.outputEvent},
  Activity_Operation => ${handler.operation},
  Activity_Server => ${handler.server} )`,
      )
      .map((text) => indentBlock(text, 6))
      .join(',\n');
    blocks.push(`Transaction (
   Type => regular,
   Name => ${name},
   External_Events =>
      (
${external}
      ),
   Internal_Events =>
      (
${internal}
      ),
   Event_Handlers =>
      (
${handlers}
      ));`);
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
