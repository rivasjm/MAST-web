import type { SimpleTaskProjection, SimpleTaskResource } from './simpleTasks';

export type TimelinePolicy = 'fixed_priority' | 'edf';
export type TimelineServerPolicy =
  | 'fixed_priority'
  | 'non_preemptive_fp'
  | 'edf'
  | 'polling'
  | 'sporadic_server'
  | 'interrupt_fp';
export type TimelineEventKind =
  | 'periodic'
  | 'sporadic'
  | 'bursty'
  | 'unbounded'
  | 'singular';
export type TimelineHandlerType =
  | 'Activity'
  | 'System_Timed_Activity'
  | 'Concentrator'
  | 'Barrier'
  | 'Delivery_Server'
  | 'Query_Server'
  | 'Multicast'
  | 'Rate_Divisor'
  | 'Delay'
  | 'Offset';
export type TimelineResourceProtocol =
  | 'Immediate_Ceiling'
  | 'Priority_Inheritance'
  | 'SRP';
export type TimelineView = 'processor' | 'task';

export interface TimelineSchedulingLevel {
  schedulerName: string;
  serverName: string;
  policy: TimelinePolicy;
  /** Fixed-priority value at this level (undefined for EDF levels). */
  priority?: number;
  /** Relative EDF deadline at this level (undefined for FP levels). */
  schedulingDeadline?: number;
  /** True when this level is a Secondary_Scheduler (hierarchical). */
  secondary?: boolean;
}

export interface TimelineHandlerSpec {
  id: string;
  type: TimelineHandlerType;
  transactionId: string;
  inputEvents: string[];
  outputEvents: string[];
  taskId?: string;
  operationName?: string;
  serverName?: string;
  rateFactor?: number;
  delayMin?: number;
  delayMax?: number;
  referencedEvent?: string;
  deliveryPolicy?: string;
  requestPolicy?: string;
}

export interface TimelineSystemTimerSpec {
  type: string;
  worstOverhead: number;
  period: number;
}

export interface TimelineNetworkDriverSpec {
  id?: string;
  type: string;
  messagePartitioning?: boolean;
  rtaOverheadModel?: string;
  packetServer?: string;
  packetServerProcessorId?: string;
  packetServerPolicy?: string;
  packetServerPriority?: number;
  packetServerInterruptPriority?: number;
  packetSendOperation?: string;
  packetSendCost?: number;
  packetReceiveOperation?: string;
  packetReceiveCost?: number;
  characterServer?: string;
  characterServerProcessorId?: string;
  characterServerPolicy?: string;
  characterServerPriority?: number;
  characterServerInterruptPriority?: number;
  characterSendOperation?: string;
  characterSendCost?: number;
  characterReceiveOperation?: string;
  characterReceiveCost?: number;
  characterTransmissionTime?: number;
}

export interface TimelineNetworkSpec {
  networkType?: 'Fixed_Priority_Network' | 'Packet_Based_Network';
  maxPriority: number;
  minPriority: number;
  packetWorstOverhead: number;
  packetAvgOverhead: number;
  packetBestOverhead: number;
  maxPacketTransmissionTime: number;
  minPacketTransmissionTime: number;
  throughput?: number;
  maxBlocking?: number;
  maxPacketSize?: number;
  minPacketSize?: number;
  transmission?: 'HALF_DUPLEX' | 'FULL_DUPLEX';
  schedulerName?: string;
  drivers?: TimelineNetworkDriverSpec[];
}

export interface TimelineTransactionSpec {
  id: string;
  name: string;
  eventKind: TimelineEventKind;
  eventName: string;
  period: string;
  phase: number;
  /** Maximum release jitter (Max_Jitter); 0 when absent. */
  maxJitter?: number;
  /** Maximum arrivals in a burst (Bursty Max_Arrivals); undefined otherwise. */
  burstCount?: number;
  /** Final (end-to-end) deadline relative to the external event, or '' if none. */
  deadline: string;
  deadlineEvent?: string;
  handlers: TimelineHandlerSpec[];
  taskIds: string[];
}

export interface TimelineHandlerMeta extends TimelineHandlerSpec {
  taskIndex?: number;
}

export interface TimelineTransactionMeta {
  id: string;
  index: number;
  name: string;
  color: string;
  eventKind: TimelineEventKind;
  eventName: string;
  period: string;
  phase: number;
  maxJitter?: number;
  burstCount?: number;
  deadline: string;
  deadlineEvent?: string;
  taskIndexes: number[];
  taskIds: string[];
  taskNames: string[];
  handlers: TimelineHandlerMeta[];
}

export interface TimelineResourceSpec {
  id: string;
  name: string;
  protocol: TimelineResourceProtocol;
}

export interface TimelineProcessorSpec {
  id: string;
  name: string;
  schedulerId: string;
  schedulerName: string;
  policy: TimelinePolicy;
  speedFactor: number;
  /** 'network' marks a Fixed_Priority_Network scheduled as a resource lane. */
  kind?: 'processor' | 'network';
  /** Processor System_Timer (Ticker Worst_Overhead/Period simulated as overhead). */
  systemTimer?: TimelineSystemTimerSpec;
  contextSwitch?: { worst: number; avg: number; best: number };
  isrSwitch?: { worst: number; avg: number; best: number };
  network?: TimelineNetworkSpec;
}

export interface TimelineOperationMemberInfo {
  name: string;
  type: string;
  wcet: number;
}

export interface TimelineTaskSpec {
  id: string;
  name: string;
  processorId: string;
  processorName: string;
  schedulerName: string;
  policy: TimelinePolicy;
  serverPolicy: TimelineServerPolicy;
  serverId: string;
  serverName: string;
  operationId: string;
  operationName: string;
  /** Flattened Composite/Enclosing member operations with their effective WCET. */
  operationMembers?: TimelineOperationMemberInfo[];
  eventKind: TimelineEventKind;
  eventName: string;
  period: string;
  phase: number;
  maxJitter?: number;
  burstCount?: number;
  deadline: string;
  wcet: string;
  priority: string;
  schedulingDeadline: string;
  /** Hierarchical scheduler chain from root processor/network to leaf server. */
  schedulingChain?: TimelineSchedulingLevel[];
  secondaryScheduler?: string;
  secondaryPolicy?: TimelinePolicy;
  innerPriority?: number;
  innerSchedulingDeadline?: number;
  networkNonPreemptive?: boolean;
  resourceIds: string[];
  resourceNames: string[];
  lockResourceIds?: string[];
  unlockResourceIds?: string[];
  lockResourceNames?: string[];
  unlockResourceNames?: string[];
  pollingPeriod?: number;
  pollingWorstOverhead?: number;
  sporadicNormalPriority?: number;
  sporadicBackgroundPriority?: number;
  sporadicInitialCapacity?: number;
  sporadicReplenishmentPeriod?: number;
  sporadicMaxPendingReplenishments?: number;
  interruptPriority?: number;
}

export interface TimelineSystemProjection {
  eligible: boolean;
  reasons: string[];
  processors: TimelineProcessorSpec[];
  tasks: TimelineTaskSpec[];
  resources: TimelineResourceSpec[];
  transactions?: TimelineTransactionSpec[];
}

export interface TimelineTaskMeta {
  id: string;
  index: number;
  name: string;
  color: string;
  wcet: string;
  period: string;
  deadline: string;
  priority: string;
  schedulingDeadline: string;
  /** Hierarchical scheduler chain from root processor/network to leaf server. */
  schedulingChain?: TimelineSchedulingLevel[];
  secondaryScheduler?: string;
  secondaryPolicy?: TimelinePolicy;
  innerPriority?: number;
  innerSchedulingDeadline?: number;
  networkNonPreemptive?: boolean;
  resourceIds: string[];
  resourceNames: string[];
  lockResourceIds?: string[];
  unlockResourceIds?: string[];
  lockResourceNames?: string[];
  unlockResourceNames?: string[];
  pollingPeriod?: number;
  pollingWorstOverhead?: number;
  sporadicNormalPriority?: number;
  sporadicBackgroundPriority?: number;
  sporadicInitialCapacity?: number;
  sporadicReplenishmentPeriod?: number;
  sporadicMaxPendingReplenishments?: number;
  interruptPriority?: number;
  processorId: string;
  processorIndex: number;
  processorName: string;
  policy: TimelinePolicy;
  serverPolicy: TimelineServerPolicy;
  eventKind: TimelineEventKind;
  phase: number;
  maxJitter?: number;
  burstCount?: number;
  transactionId?: string;
  transactionName?: string;
  handlerId?: string;
  handlerType?: TimelineHandlerType;
  inputEvents?: string[];
  outputEvents?: string[];
  transactionHandlerCount?: number;
  operationName?: string;
  operationMembers?: TimelineOperationMemberInfo[];
  serverName?: string;
}

export interface TimelineProcessorMeta {
  id: string;
  index: number;
  name: string;
  schedulerName: string;
  policy: TimelinePolicy;
  speedFactor: number;
  kind?: 'processor' | 'network';
  systemTimer?: TimelineSystemTimerSpec;
  contextSwitch?: { worst: number; avg: number; best: number };
  isrSwitch?: { worst: number; avg: number; best: number };
  network?: TimelineNetworkSpec;
  taskIndexes: number[];
}

export interface TimelineSlice {
  jobId: string;
  taskId: string;
  taskIndex: number;
  processorIndex: number;
  start: number;
  end: number;
  resources: string[];
}

export type TimelineOverheadKind =
  | 'polling'
  | 'context_switch'
  | 'isr_switch'
  | 'system_timer'
  | 'network_driver';

export interface TimelineOverheadSlice {
  id: string;
  processorIndex: number;
  kind: TimelineOverheadKind;
  start: number;
  end: number;
  amount: number;
  label: string;
  serverName?: string;
  taskId?: string;
}

export interface TimelineJob {
  id: string;
  taskId: string;
  taskIndex: number;
  processorIndex: number;
  taskName: string;
  release: number;
  deadline: number;
  finish: number | null;
  missed: boolean;
  started: boolean;
  /** True when the job was aborted because its transaction was part of a deadlock cycle. */
  deadlocked?: boolean;
  slices: TimelineSlice[];
  resourceIds: string[];
  resourceNames: string[];
  transactionId?: string;
  transactionJobId?: string;
  handlerId?: string;
  handlerType?: TimelineHandlerType;
}

export interface TimelineTransactionJob {
  id: string;
  transactionId: string;
  transactionIndex: number;
  transactionName: string;
  release: number;
  deadline: number;
  finish: number | null;
  missed: boolean;
  started: boolean;
  deadlocked?: boolean;
  handlerJobIds: string[];
}

export interface TimelineDeadlock {
  time: number;
  transactionJobIds: string[];
  transactionNames: string[];
  taskNames: string[];
  resourceIds: string[];
  resourceNames: string[];
  message: string;
}

export interface TimelineResult {
  horizon: number;
  /** Policy of the first processor (kept for single-processor compatibility). */
  policy: TimelinePolicy;
  mixedPolicies: boolean;
  processors: TimelineProcessorMeta[];
  tasks: TimelineTaskMeta[];
  resources: TimelineResourceSpec[];
  transactions?: TimelineTransactionMeta[];
  jobs: TimelineJob[];
  transactionJobs?: TimelineTransactionJob[];
  deadlocks?: TimelineDeadlock[];
  slices: TimelineSlice[];
  overheadSlices?: TimelineOverheadSlice[];
  truncated: boolean;
  events: number;
  finishCount: number;
}

export const TIMELINE_COLORS = [
  '#2563eb',
  '#16a34a',
  '#d97706',
  '#7c3aed',
  '#dc2626',
  '#0891b2',
  '#be185d',
  '#4d7c0f',
  '#4338ca',
  '#b45309',
  '#0f766e',
  '#9333ea',
];

export const MAX_TIMELINE_HORIZON = 20000;
export const MAX_TIMELINE_SLICES = 20000;
export const MAX_TIMELINE_EVENTS = 50000;
export const TIMELINE_MIN_VISIBLE_SPAN = 20;
export const TIMELINE_MIN_ZOOM_RANGE_RATIO = 4;
export const MAX_TIMELINE_SCROLL_WIDTH = 320000;

export interface TimelineZoomBounds {
  /** Pixels per time unit at 100% zoom (whole horizon fits the viewport). */
  fitPixelsPerUnit: number;
  /** Pixels per time unit at maximum zoom-in. */
  maxPixelsPerUnit: number;
  /** Always 1: 100% fits the full horizon. */
  minZoom: number;
  /** Multiplier relative to fit zoom at maximum zoom-in. */
  maxZoom: number;
  /** Time span visible across the track at maximum zoom-in. */
  maxVisibleSpan: number;
}

/**
 * Dynamic Timeline zoom bounds based on the simulated horizon and available
 * track width: 100% fits the whole horizon; maximum zoom-in shows about
 * TIMELINE_MIN_VISIBLE_SPAN time units across the viewport (but always allows
 * at least TIMELINE_MIN_ZOOM_RANGE_RATIO for short horizons), with an absolute
 * cap on total scroll width for browser/layout safety.
 */
export function timelineZoomBounds(
  horizonInput: number,
  viewportWidthInput: number,
): TimelineZoomBounds {
  const horizon =
    Number.isFinite(horizonInput) && horizonInput > 0 ? horizonInput : 100;
  const viewportWidth =
    Number.isFinite(viewportWidthInput) && viewportWidthInput > 0
      ? viewportWidthInput
      : 900;
  const maxVisibleSpan = Math.max(
    Math.min(
      TIMELINE_MIN_VISIBLE_SPAN,
      horizon / TIMELINE_MIN_ZOOM_RANGE_RATIO,
    ),
    1e-6,
  );
  const fitPixelsPerUnit = viewportWidth / horizon;
  const maxBySpan = viewportWidth / maxVisibleSpan;
  const maxByWidth = MAX_TIMELINE_SCROLL_WIDTH / horizon;
  const maxPixelsPerUnit = Math.max(
    fitPixelsPerUnit,
    Math.min(maxBySpan, maxByWidth),
  );
  return {
    fitPixelsPerUnit,
    maxPixelsPerUnit,
    minZoom: 1,
    maxZoom: maxPixelsPerUnit / fitPixelsPerUnit,
    maxVisibleSpan,
  };
}

/** Discrete zoom multipliers (relative to 100% = fit horizon). */
export function timelineZoomLevels(maxZoomInput: number): number[] {
  const maxZoom =
    Number.isFinite(maxZoomInput) && maxZoomInput > 1 ? maxZoomInput : 1;
  if (maxZoom <= 1) return [1];
  const levels = [1];
  for (const fixed of [1.25, 1.5, 1.75, 2]) {
    if (fixed < maxZoom - 1e-9) levels.push(fixed);
  }
  let current = 2;
  while (current < maxZoom - 1e-9) {
    current *= 1.25;
    if (current < maxZoom - 1e-9) {
      levels.push(Number(current.toFixed(4)));
    } else {
      break;
    }
  }
  const last = levels[levels.length - 1];
  if (Math.abs(last - maxZoom) > 1e-9) {
    levels.push(Number(maxZoom.toFixed(4)));
  } else {
    levels[levels.length - 1] = Number(maxZoom.toFixed(4));
  }
  return levels;
}

function toNumber(value: string): number {
  const trimmed = value.trim().replace(',', '.');
  if (!trimmed) return Number.NaN;
  return Number(trimmed);
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

interface TimelinePeriodSource {
  tasks: ReadonlyArray<{ period: string }>;
}

/** Default horizon: one hyperperiod when reasonable, otherwise 2x longest period. */
export function defaultTimelineHorizon(projection: TimelinePeriodSource): number {
  const periods = projection.tasks
    .map((task) => toNumber(task.period))
    .filter((value) => Number.isFinite(value) && value > 0);
  if (periods.length === 0) return 100;
  const scale = 1000;
  const ints = periods.map((value) => Math.max(1, Math.round(value * scale)));
  let lcm = ints[0];
  for (let i = 1; i < ints.length; i += 1) {
    const g = gcd(lcm, ints[i]);
    lcm = (lcm / g) * ints[i];
    if (!Number.isFinite(lcm) || lcm / scale > 500) {
      return Math.min(MAX_TIMELINE_HORIZON, Math.max(...periods) * 2);
    }
  }
  const hyper = lcm / scale;
  if (hyper > 0 && hyper <= 500) return hyper;
  return Math.min(MAX_TIMELINE_HORIZON, Math.max(...periods) * 2);
}

export interface HyperperiodResult {
  value: number;
  capped: boolean;
}

/**
 * Exact hyperperiod (least common multiple of task periods / sporadic minimum
 * interarrival times) used by the magic wand button. Capped at
 * MAX_TIMELINE_HORIZON when the LCM is larger.
 */
export function hyperperiodTimelineHorizon(
  projection: TimelinePeriodSource,
): HyperperiodResult | null {
  const periods = projection.tasks
    .map((task) => toNumber(task.period))
    .filter((value) => Number.isFinite(value) && value > 0);
  if (periods.length === 0) return null;
  const scale = 1000;
  const ints = periods.map((value) => Math.max(1, Math.round(value * scale)));
  let lcm = ints[0];
  for (let i = 1; i < ints.length; i += 1) {
    const g = gcd(lcm, ints[i]);
    const next = (lcm / g) * ints[i];
    if (!Number.isFinite(next) || next / scale > MAX_TIMELINE_HORIZON) {
      return { value: MAX_TIMELINE_HORIZON, capped: true };
    }
    lcm = next;
  }
  const value = Number((lcm / scale).toFixed(6));
  if (!Number.isFinite(value) || value <= 0) return null;
  if (value > MAX_TIMELINE_HORIZON) {
    return { value: MAX_TIMELINE_HORIZON, capped: true };
  }
  return { value, capped: false };
}

export function taskMetaFromProjection(
  projection: SimpleTaskProjection,
  policy: TimelinePolicy = 'fixed_priority',
): TimelineTaskMeta[] {
  const resourceNames = new Map(
    projection.resources.map((resource) => [resource.id, resource.name]),
  );
  return projection.tasks.map((task, index) => ({
    id: task.id,
    index,
    name: task.name,
    color: TIMELINE_COLORS[index % TIMELINE_COLORS.length],
    wcet: task.wcet,
    period: task.period,
    deadline: task.deadline,
    priority: task.priority,
    schedulingDeadline: task.schedulingDeadline,
    resourceIds: task.sharedResources.filter((id) => resourceNames.has(id)),
    resourceNames: task.sharedResources
      .map((id) => resourceNames.get(id))
      .filter((name): name is string => Boolean(name)),
    processorId: 'processor-0',
    processorIndex: 0,
    processorName: 'Processor',
    policy,
    serverPolicy: policy === 'edf' ? 'edf' : 'fixed_priority',
    eventKind: 'periodic',
    phase: 0,
  }));
}

function simpleProjectionToSystem(
  projection: SimpleTaskProjection,
  policy: TimelinePolicy,
): TimelineSystemProjection {
  const resources: TimelineResourceSpec[] = projection.resources.map(
    (resource: SimpleTaskResource) => ({
      id: resource.id,
      name: resource.name,
      protocol: 'Immediate_Ceiling',
    }),
  );
  const processor: TimelineProcessorSpec = {
    id: 'processor-0',
    name: 'Processor',
    schedulerId: 'scheduler-0',
    schedulerName: 'Scheduler',
    policy,
    speedFactor: 1,
  };
  const resourceNames = new Map(
    resources.map((resource) => [resource.id, resource.name]),
  );
  const tasks: TimelineTaskSpec[] = projection.tasks.map((task) => {
    const inputEvent = `${task.name}_event`;
    return {
      id: task.id,
      name: task.name,
      processorId: processor.id,
      processorName: processor.name,
      schedulerName: processor.schedulerName,
      policy,
      serverPolicy: policy === 'edf' ? 'edf' : 'fixed_priority',
      serverId: `${task.id}:server`,
      serverName: `${task.name}_server`,
      operationId: `${task.id}:operation`,
      operationName: `${task.name}_op`,
      eventKind: 'periodic',
      eventName: inputEvent,
      period: task.period,
      phase: 0,
      deadline: task.deadline,
      wcet: task.wcet,
      priority: task.priority,
      schedulingDeadline: task.schedulingDeadline || task.deadline,
      resourceIds: task.sharedResources.filter((id) => resourceNames.has(id)),
      resourceNames: task.sharedResources
        .map((id) => resourceNames.get(id))
        .filter((name): name is string => Boolean(name)),
    };
  });
  const transactions: TimelineTransactionSpec[] = tasks.map((task) => ({
    id: task.id,
    name: task.name,
    eventKind: task.eventKind,
    eventName: task.eventName,
    period: task.period,
    phase: task.phase,
    deadline: task.deadline,
    handlers: [
      {
        id: `${task.id}:handler`,
        type: 'Activity',
        transactionId: task.id,
        inputEvents: [task.eventName],
        outputEvents: [`${task.id}:output`],
        taskId: task.id,
        operationName: task.operationName,
        serverName: task.serverName,
      },
    ],
    taskIds: [task.id],
  }));
  return {
    eligible: projection.eligible,
    reasons: projection.reasons,
    processors: [processor],
    tasks,
    resources,
    transactions,
  };
}

function syntheticTransactionForTask(
  task: TimelineTaskSpec,
): TimelineTransactionSpec {
  const eventName = task.eventName || `${task.name}_event`;
  return {
    id: task.id,
    name: task.name,
    eventKind: task.eventKind,
    eventName,
    period: task.period,
    phase: task.phase,
    deadline: task.deadline,
    handlers: [
      {
        id: `${task.id}:handler`,
        type: 'Activity',
        transactionId: task.id,
        inputEvents: [eventName],
        outputEvents: [`${task.id}:output`],
        taskId: task.id,
        operationName: task.operationName,
        serverName: task.serverName,
      },
    ],
    taskIds: [task.id],
  };
}

function resolveTransactionSpecs(
  projection: TimelineSystemProjection,
): TimelineTransactionSpec[] {
  const specs: TimelineTransactionSpec[] = (projection.transactions ?? []).map(
    (tx) => ({
      ...tx,
      handlers: tx.handlers.map((handler) => ({
        ...handler,
        inputEvents: [...handler.inputEvents],
        outputEvents: [...handler.outputEvents],
      })),
      taskIds: [...tx.taskIds],
    }),
  );
  const linkedTasks = new Set<string>();
  for (const tx of specs) {
    for (const id of tx.taskIds) linkedTasks.add(id);
    for (const handler of tx.handlers) {
      if (handler.taskId) linkedTasks.add(handler.taskId);
    }
  }
  for (const task of projection.tasks) {
    if (linkedTasks.has(task.id)) continue;
    const existing = specs.find((tx) => tx.id === task.id);
    if (existing) {
      existing.taskIds.push(task.id);
      existing.handlers.push({
        id: `${task.id}:handler`,
        type: 'Activity',
        transactionId: task.id,
        inputEvents: [task.eventName || `${task.name}_event`],
        outputEvents: [`${task.id}:output`],
        taskId: task.id,
        operationName: task.operationName,
        serverName: task.serverName,
      });
      linkedTasks.add(task.id);
    } else {
      specs.push(syntheticTransactionForTask(task));
      linkedTasks.add(task.id);
    }
  }
  return specs;
}

function taskMetaFromSystem(
  projection: TimelineSystemProjection,
  txSpecs: TimelineTransactionSpec[],
): TimelineTaskMeta[] {
  const infoByTaskId = new Map<
    string,
    {
      tx: TimelineTransactionSpec;
      handler: TimelineHandlerSpec;
      count: number;
    }
  >();
  for (const tx of txSpecs) {
    for (const handler of tx.handlers) {
      if (!handler.taskId) continue;
      infoByTaskId.set(handler.taskId, {
        tx,
        handler,
        count: tx.handlers.length,
      });
    }
  }
  return projection.tasks.map((task, index) => {
    const processorIndex = Math.max(
      0,
      projection.processors.findIndex(
        (processor) => processor.id === task.processorId,
      ),
    );
    const info = infoByTaskId.get(task.id);
    return {
      id: task.id,
      index,
      name: task.name,
      color: TIMELINE_COLORS[index % TIMELINE_COLORS.length],
      wcet: task.wcet,
      period: task.period,
      deadline: task.deadline,
      priority: task.priority,
      schedulingDeadline: task.schedulingDeadline || task.deadline,
      ...(task.schedulingChain
        ? { schedulingChain: task.schedulingChain.map((level) => ({ ...level })) }
        : {}),
      ...(task.secondaryScheduler
        ? { secondaryScheduler: task.secondaryScheduler }
        : {}),
      ...(task.secondaryPolicy ? { secondaryPolicy: task.secondaryPolicy } : {}),
      ...(task.innerPriority !== undefined
        ? { innerPriority: task.innerPriority }
        : {}),
      ...(task.innerSchedulingDeadline !== undefined
        ? { innerSchedulingDeadline: task.innerSchedulingDeadline }
        : {}),
      ...(task.networkNonPreemptive ? { networkNonPreemptive: true } : {}),
      resourceIds: [...task.resourceIds],
      resourceNames: [...task.resourceNames],
      ...(task.lockResourceIds
        ? { lockResourceIds: [...task.lockResourceIds] }
        : {}),
      ...(task.unlockResourceIds
        ? { unlockResourceIds: [...task.unlockResourceIds] }
        : {}),
      ...(task.lockResourceNames
        ? { lockResourceNames: [...task.lockResourceNames] }
        : {}),
      ...(task.unlockResourceNames
        ? { unlockResourceNames: [...task.unlockResourceNames] }
        : {}),
      ...(task.pollingPeriod !== undefined ? { pollingPeriod: task.pollingPeriod } : {}),
      ...(task.pollingWorstOverhead !== undefined
        ? { pollingWorstOverhead: task.pollingWorstOverhead }
        : {}),
      ...(task.sporadicNormalPriority !== undefined
        ? { sporadicNormalPriority: task.sporadicNormalPriority }
        : {}),
      ...(task.sporadicBackgroundPriority !== undefined
        ? { sporadicBackgroundPriority: task.sporadicBackgroundPriority }
        : {}),
      ...(task.sporadicInitialCapacity !== undefined
        ? { sporadicInitialCapacity: task.sporadicInitialCapacity }
        : {}),
      ...(task.sporadicReplenishmentPeriod !== undefined
        ? { sporadicReplenishmentPeriod: task.sporadicReplenishmentPeriod }
        : {}),
      ...(task.sporadicMaxPendingReplenishments !== undefined
        ? {
            sporadicMaxPendingReplenishments:
              task.sporadicMaxPendingReplenishments,
          }
        : {}),
      ...(task.interruptPriority !== undefined
        ? { interruptPriority: task.interruptPriority }
        : {}),
      processorId: task.processorId,
      processorIndex,
      processorName: task.processorName,
      policy: task.policy,
      serverPolicy: task.serverPolicy,
      eventKind: task.eventKind,
      phase: task.phase,
      maxJitter: task.maxJitter ?? info?.tx.maxJitter,
      burstCount: task.burstCount ?? info?.tx.burstCount,
      transactionId: info?.tx.id ?? task.id,
      transactionName: info?.tx.name ?? task.name,
      handlerId: info?.handler.id ?? `${task.id}:handler`,
      handlerType: info?.handler.type ?? 'Activity',
      inputEvents: info
        ? [...info.handler.inputEvents]
        : task.eventName
          ? [task.eventName]
          : [],
      outputEvents: info ? [...info.handler.outputEvents] : [],
      transactionHandlerCount: info?.count ?? 1,
      operationName: task.operationName,
      ...(task.operationMembers
        ? { operationMembers: task.operationMembers.map((member) => ({ ...member })) }
        : {}),
      serverName: task.serverName,
    };
  });
}

interface SimJob extends TimelineJob {
  remaining: number;
  /** Absolute EDF scheduling deadline (server scheduling deadline + release). */
  schedulingDeadline: number;
  /** Numeric task priority used by Fixed Priority. */
  priorityValue: number;
  taskMeta: TimelineTaskMeta;
  order: number;
  sliceStart: number | null;
  transactionJobId: string;
  handlerId: string;
  handlerType: TimelineHandlerType;
  /** Earliest time this job may run (polling server poll instant). */
  eligibleAt: number;
  isInterrupt: boolean;
  interruptPriorityValue: number;
  serverKey: string;
  lockResourceIds: string[];
  unlockResourceIds: string[];
  pendingOverhead: number;
  pendingOverheadKind?: TimelineOverheadKind;
  pendingOverheadLabel?: string;
  isOverhead?: boolean;
  overheadKind?: TimelineOverheadKind;
  overheadLabel?: string;
  overheadServerName?: string;
  overheadTaskId?: string;
  aborted?: boolean;
}

interface SimTransactionJob extends TimelineTransactionJob {
  pendingActivity: number;
  pendingEvents: number;
  eventTimes: Map<string, number>;
  barrierCounts: Map<string, Map<string, number>>;
  completed: boolean;
  /** Nominal activation time (before Max_Jitter release delay). */
  nominalRelease: number;
}

interface EventQueueEntry {
  kind:
    | 'external'
    | 'internal'
    | 'polling'
    | 'sporadic_replenishment'
    | 'system_timer';
  time: number;
  order: number;
  txIndex?: number;
  txJobId?: string;
  eventName?: string;
  nominalTime?: number;
  serverKey?: string;
  entryId?: number;
  processorIndex?: number;
}

class EventQueue {
  private items: EventQueueEntry[] = [];

  get size(): number {
    return this.items.length;
  }

  peek(): EventQueueEntry | undefined {
    return this.items[0];
  }

  push(entry: EventQueueEntry): void {
    this.items.push(entry);
    let index = this.items.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (this.compare(this.items[index], this.items[parent]) >= 0) break;
      const tmp = this.items[index];
      this.items[index] = this.items[parent];
      this.items[parent] = tmp;
      index = parent;
    }
  }

  pop(): EventQueueEntry | undefined {
    if (this.items.length === 0) return undefined;
    const root = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (
          left < this.items.length &&
          this.compare(this.items[left], this.items[smallest]) < 0
        ) {
          smallest = left;
        }
        if (
          right < this.items.length &&
          this.compare(this.items[right], this.items[smallest]) < 0
        ) {
          smallest = right;
        }
        if (smallest === index) break;
        const tmp = this.items[index];
        this.items[index] = this.items[smallest];
        this.items[smallest] = tmp;
        index = smallest;
      }
    }
    return root;
  }

  private compare(a: EventQueueEntry, b: EventQueueEntry): number {
    if (a.time !== b.time) return a.time - b.time;
    return a.order - b.order;
  }
}

interface ProcessorState {
  meta: TimelineProcessorMeta;
  policy: TimelinePolicy;
  jobs: SimJob[];
  /** Resource ids used by at least one task on this processor. */
  resourceIdsUsed: Set<string>;
  current: SimJob | null;
  preemptedNonPreemptive: SimJob | null;
  lastNormalJob: SimJob | null;
}

interface PollingServerState {
  key: string;
  serverName: string;
  processorIndex: number;
  period: number;
  worstOverhead: number;
  priorityValue: number;
}

interface SporadicPendingReplenishment {
  id: number;
  time: number;
  amount: number;
}

interface SporadicServerState {
  key: string;
  serverName: string;
  processorIndex: number;
  normalPriority: number;
  backgroundPriority: number;
  initialCapacity: number;
  capacity: number;
  replenishmentPeriod: number;
  maxPending: number;
  pending: SporadicPendingReplenishment[];
  activeEntry: SporadicPendingReplenishment | null;
}

/**
 * Deterministic event-driven simulator for the Timeline page. Transactions
 * are released by their Periodic or Sporadic external event and propagate
 * through their event-handler graph (activity chains, timing handlers,
 * forks/joins and servers). Activity handlers are jobs scheduled on their
 * server's processor; cross-processor chains share one global event queue.
 * Supports Fixed Priority, EDF and Non_Preemptible_FP servers, phases, WCET
 * execution and Immediate Ceiling, Priority Inheritance and SRP at operation
 * level.
 */
export function simulateTimelineSystem(
  projection: TimelineSystemProjection,
  horizonInput: number,
): TimelineResult {
  const horizon = Math.max(
    0.01,
    Math.min(
      MAX_TIMELINE_HORIZON,
      Number.isFinite(horizonInput) && horizonInput > 0 ? horizonInput : 100,
    ),
  );
  const txSpecs = resolveTransactionSpecs(projection);
  const tasks = taskMetaFromSystem(projection, txSpecs);
  const resources = projection.resources;
  const resourceById = new Map(
    resources.map((resource) => [resource.id, resource]),
  );

  const processors: TimelineProcessorMeta[] = projection.processors.map(
    (processor, index) => ({
      id: processor.id,
      index,
      name: processor.name,
      schedulerName: processor.schedulerName,
      policy: processor.policy,
      speedFactor:
        Number.isFinite(processor.speedFactor) && processor.speedFactor > 0
          ? processor.speedFactor
          : 1,
      ...(processor.kind ? { kind: processor.kind } : {}),
      ...(processor.systemTimer
        ? { systemTimer: { ...processor.systemTimer } }
        : {}),
      ...(processor.contextSwitch
        ? { contextSwitch: { ...processor.contextSwitch } }
        : {}),
      ...(processor.isrSwitch
        ? { isrSwitch: { ...processor.isrSwitch } }
        : {}),
      ...(processor.network ? { network: { ...processor.network } } : {}),
      taskIndexes: tasks
        .filter((task) => task.processorId === processor.id)
        .map((task) => task.index),
    }),
  );
  // Include any inferred processor if a projection omitted it.
  const covered = new Set(processors.flatMap((processor) => processor.taskIndexes));
  const orphanTasks = tasks.filter((task) => !covered.has(task.index));
  if (orphanTasks.length > 0) {
    const index = processors.length;
    const orphan: TimelineProcessorMeta = {
      id: orphanTasks[0].processorId || `processor-${index}`,
      index,
      name: orphanTasks[0].processorName || 'Processor',
      schedulerName: '',
      policy: orphanTasks[0].policy,
      speedFactor: 1,
      taskIndexes: orphanTasks.map((task) => task.index),
    };
    processors.push(orphan);
    for (const task of orphanTasks) {
      task.processorId = orphan.id;
      task.processorName = orphan.name;
    }
  }
  for (const processor of processors) {
    for (const taskIndex of processor.taskIndexes) {
      const task = tasks[taskIndex];
      if (task) task.processorIndex = processor.index;
    }
  }

  const policies = new Set(processors.map((processor) => processor.policy));
  const mixedPolicies = policies.size > 1;
  const primaryPolicy: TimelinePolicy =
    processors[0]?.policy ?? 'fixed_priority';

  const transactions: TimelineTransactionMeta[] = txSpecs.map((tx, index) => {
    const taskIndexes: number[] = [];
    for (const id of tx.taskIds) {
      const found = tasks.find((task) => task.id === id);
      if (found && !taskIndexes.includes(found.index)) {
        taskIndexes.push(found.index);
      }
    }
    for (const task of tasks) {
      if (task.transactionId === tx.id && !taskIndexes.includes(task.index)) {
        taskIndexes.push(task.index);
      }
    }
    const handlers: TimelineHandlerMeta[] = tx.handlers.map((handler) => {
      const taskIndex = handler.taskId
        ? tasks.findIndex((task) => task.id === handler.taskId)
        : -1;
      return {
        ...handler,
        inputEvents: [...handler.inputEvents],
        outputEvents: [...handler.outputEvents],
        taskIndex: taskIndex >= 0 ? taskIndex : undefined,
      };
    });
    const color =
      taskIndexes.length > 0
        ? tasks[taskIndexes[0]].color
        : TIMELINE_COLORS[index % TIMELINE_COLORS.length];
    return {
      id: tx.id,
      index,
      name: tx.name,
      color,
      eventKind: tx.eventKind,
      eventName: tx.eventName,
      period: tx.period,
      phase: tx.phase,
      maxJitter: tx.maxJitter,
      burstCount: tx.burstCount,
      deadline: tx.deadline,
      deadlineEvent: tx.deadlineEvent,
      taskIndexes,
      taskIds: taskIndexes.map((taskIndex) => tasks[taskIndex].id),
      taskNames: taskIndexes.map((taskIndex) => tasks[taskIndex].name),
      handlers,
    };
  });
  const handlerEntries = txSpecs.flatMap((tx) =>
    tx.handlers.map((handler) => ({ tx, handler })),
  );
  const handlerEntryById = new Map(
    handlerEntries.map((entry) => [entry.handler.id, entry]),
  );
  const taskByHandlerId = new Map<string, TimelineTaskMeta>();
  for (const entry of handlerEntries) {
    if (!entry.handler.taskId) continue;
    const task = tasks.find((item) => item.id === entry.handler.taskId);
    if (task) taskByHandlerId.set(entry.handler.id, task);
  }
  const consumersByEvent = new Map<string, typeof handlerEntries>();
  for (const entry of handlerEntries) {
    for (const input of entry.handler.inputEvents) {
      const key = input.toLowerCase();
      const list = consumersByEvent.get(key) ?? [];
      list.push(entry);
      consumersByEvent.set(key, list);
    }
  }

  // Resource ceilings are computed globally across all processors. For
  // Immediate Ceiling / SRP on fixed-priority processors the ceiling is the
  // maximum fixed priority among all tasks using the resource; on EDF
  // processors it is the minimum relative scheduling/task deadline among all
  // users. Cross-processor contention and inheritance use these global maps.
  const globalResourceCeiling = new Map<string, number>();
  const globalResourceRelativeDeadline = new Map<string, number>();
  for (const resource of resources) {
    if (resource.protocol === 'Priority_Inheritance') continue;
    const users = tasks.filter((task) => task.resourceIds.includes(resource.id));
    if (users.length === 0) continue;
    const priorityUsers = users.filter(
      (task) => task.policy === 'fixed_priority',
    );
    const priorityCeiling = priorityUsers.reduce((max, task) => {
      const priority = toNumber(task.priority);
      return Number.isFinite(priority) ? Math.max(max, priority) : max;
    }, Number.NEGATIVE_INFINITY);
    if (Number.isFinite(priorityCeiling)) {
      globalResourceCeiling.set(resource.id, priorityCeiling);
    }
    const edfUsers = users.filter((task) => task.policy === 'edf');
    const relativeDeadlineCeiling = edfUsers.reduce((min, task) => {
      const scheduling = toNumber(task.schedulingDeadline);
      const taskDeadline = toNumber(task.deadline);
      const relative =
        Number.isFinite(scheduling) && scheduling > 0
          ? scheduling
          : taskDeadline;
      return Number.isFinite(relative) ? Math.min(min, relative) : min;
    }, Number.POSITIVE_INFINITY);
    if (Number.isFinite(relativeDeadlineCeiling)) {
      globalResourceRelativeDeadline.set(
        resource.id,
        relativeDeadlineCeiling,
      );
    }
  }

  const procStates: ProcessorState[] = processors.map((meta) => {
    const processorTasks = meta.taskIndexes
      .map((index) => tasks[index])
      .filter((task): task is TimelineTaskMeta => Boolean(task));
    const resourceIdsUsed = new Set<string>();
    for (const task of processorTasks) {
      for (const id of task.resourceIds) resourceIdsUsed.add(id);
    }
    return {
      meta,
      policy: meta.policy,
      jobs: [],
      resourceIdsUsed,
      current: null,
      preemptedNonPreemptive: null,
      lastNormalJob: null,
    };
  });
  const stateByProcessorId = new Map<string, ProcessorState>(
    procStates.map((state) => [state.meta.id, state]),
  );
  const stateByTaskIndex = new Map<number, ProcessorState>();
  for (const state of procStates) {
    for (const taskIndex of state.meta.taskIndexes) {
      stateByTaskIndex.set(taskIndex, state);
    }
  }

  const serverKeyFor = (
    processorIndex: number,
    serverName: string,
  ): string => `${processorIndex}:${serverName.trim().toLowerCase()}`;
  const serverKeyForTask = (task: TimelineTaskMeta): string =>
    serverKeyFor(task.processorIndex, task.serverName || task.name);
  const pollingStates = new Map<string, PollingServerState>();
  const sporadicStates = new Map<string, SporadicServerState>();
  for (const task of tasks) {
    if (task.serverPolicy === 'polling') {
      const period = task.pollingPeriod ?? 0;
      const key = serverKeyForTask(task);
      if (period > 0 && !pollingStates.has(key)) {
        pollingStates.set(key, {
          key,
          serverName: task.serverName || task.name,
          processorIndex: task.processorIndex,
          period,
          worstOverhead: task.pollingWorstOverhead ?? 0,
          priorityValue: toNumber(task.priority),
        });
      }
    } else if (task.serverPolicy === 'sporadic_server') {
      const key = serverKeyForTask(task);
      if (!sporadicStates.has(key)) {
        const normalPriority = Number.isFinite(task.sporadicNormalPriority)
          ? task.sporadicNormalPriority!
          : toNumber(task.priority);
        const backgroundPriority = Number.isFinite(
          task.sporadicBackgroundPriority,
        )
          ? task.sporadicBackgroundPriority!
          : Number.NEGATIVE_INFINITY;
        const initialCapacity =
          task.sporadicInitialCapacity !== undefined &&
          task.sporadicInitialCapacity > 0
            ? task.sporadicInitialCapacity
            : 0;
        sporadicStates.set(key, {
          key,
          serverName: task.serverName || task.name,
          processorIndex: task.processorIndex,
          normalPriority,
          backgroundPriority,
          initialCapacity,
          capacity: initialCapacity,
          replenishmentPeriod: task.sporadicReplenishmentPeriod ?? 0,
          maxPending: Math.max(
            1,
            Math.trunc(task.sporadicMaxPendingReplenishments ?? 1),
          ),
          pending: [],
          activeEntry: null,
        });
      }
    }
  }

  const allJobs: SimJob[] = [];
  const globalLockedBy = new Map<string, SimJob>();
  const allDeadlocks: TimelineDeadlock[] = [];
  const allSlices: TimelineSlice[] = [];
  const allOverheadSlices: TimelineOverheadSlice[] = [];
  let overheadSeq = 0;
  let overheadSliceSeq = 0;
  let replenishmentEntrySeq = 0;
  const txJobs: SimTransactionJob[] = [];
  const txJobById = new Map<string, SimTransactionJob>();
  const rateCounters = new Map<string, number>();
  let truncated = false;
  let events = 0;
  let finishCount = 0;
  let jobSeq = 0;
  let txJobSeq = 0;
  let queueOrder = 0;
  const queue = new EventQueue();

  const scheduleExternal = (txIndex: number, nominalTime: number) => {
    const spec = txSpecs[txIndex];
    const jitterValue = spec?.maxJitter ?? 0;
    const jitter =
      Number.isFinite(jitterValue) && jitterValue > 0 ? jitterValue : 0;
    // Deterministic worst-case late release convention: each activation is
    // released at nominalTime + Max_Jitter while its deadline stays anchored
    // to nominalTime (so jitter consumes deadline slack).
    const releaseTime = nominalTime + jitter;
    if (releaseTime >= horizon - 1e-9) return;
    queue.push({
      kind: 'external',
      time: releaseTime,
      order: queueOrder++,
      txIndex,
      nominalTime,
    });
  };
  const scheduleInternal = (
    txJobId: string,
    eventName: string,
    time: number,
  ) => {
    queue.push({
      kind: 'internal',
      time,
      order: queueOrder++,
      txJobId,
      eventName,
    });
  };

  const appendOverheadInterval = (
    processorIndex: number,
    kind: TimelineOverheadKind,
    label: string,
    start: number,
    end: number,
    serverName?: string,
    taskId?: string,
  ) => {
    if (end <= start + 1e-9) return;
    const slice: TimelineOverheadSlice = {
      id: `overhead-slice-${overheadSliceSeq}`,
      processorIndex,
      kind,
      start,
      end,
      amount: end - start,
      label,
      ...(serverName ? { serverName } : {}),
      ...(taskId ? { taskId } : {}),
    };
    overheadSliceSeq += 1;
    allOverheadSlices.push(slice);
  };

  const closeSlice = (job: SimJob, endTime: number) => {
    if (job.sliceStart === null || endTime <= job.sliceStart + 1e-9) {
      job.sliceStart = null;
      return;
    }
    if (job.isOverhead) {
      appendOverheadInterval(
        job.processorIndex,
        job.overheadKind ?? 'polling',
        job.overheadLabel ?? job.taskName,
        job.sliceStart,
        endTime,
        job.overheadServerName,
        job.overheadTaskId,
      );
      job.sliceStart = null;
      return;
    }
    const slice: TimelineSlice = {
      jobId: job.id,
      taskId: job.taskId,
      taskIndex: job.taskIndex,
      processorIndex: job.processorIndex,
      start: job.sliceStart,
      end: endTime,
      resources: [...job.resourceNames],
    };
    job.slices.push(slice);
    allSlices.push(slice);
    job.sliceStart = null;
  };

  const sameResourceOwner = (
    owner: SimJob | undefined,
    job: SimJob,
  ): boolean =>
    Boolean(
      owner &&
        (owner === job ||
          (owner.transactionJobId !== '' &&
            owner.transactionJobId === job.transactionJobId)),
    );

  const heldResourceIds = (job: SimJob): string[] =>
    [...globalLockedBy.entries()]
      .filter(([, owner]) => sameResourceOwner(owner, job))
      .map(([id]) => id);

  const activeScheduleJobs = (): SimJob[] => {
    const result: SimJob[] = [];
    for (const state of procStates) {
      for (const job of state.jobs) {
        if (
          job.finish === null &&
          !job.aborted &&
          job.remaining > 1e-9
        ) {
          result.push(job);
        }
      }
    }
    return result;
  };

  const basePriority = (job: SimJob): number =>
    Number.isFinite(job.priorityValue)
      ? job.priorityValue
      : Number.NEGATIVE_INFINITY;

  const sporadicPriority = (job: SimJob): number => {
    if (job.isOverhead) return Number.NEGATIVE_INFINITY;
    if (job.taskMeta.serverPolicy !== 'sporadic_server') {
      return Number.NEGATIVE_INFINITY;
    }
    const state = sporadicStates.get(job.serverKey);
    if (!state) return Number.NEGATIVE_INFINITY;
    return state.capacity > 1e-9
      ? state.normalPriority
      : state.backgroundPriority;
  };

  const staticPriority = (job: SimJob): number => {
    if (job.isInterrupt) {
      return Number.isFinite(job.interruptPriorityValue)
        ? job.interruptPriorityValue
        : Number.NEGATIVE_INFINITY;
    }
    if (job.taskMeta.serverPolicy === 'sporadic_server') {
      const priority = sporadicPriority(job);
      if (Number.isFinite(priority)) return priority;
    }
    return basePriority(job);
  };

  const heldCeilingPriority = (job: SimJob): number => {
    const held = heldResourceIds(job);
    if (held.length === 0) return Number.NEGATIVE_INFINITY;
    return held.reduce(
      (max, id) =>
        Math.max(
          max,
          globalResourceCeiling.get(id) ?? Number.NEGATIVE_INFINITY,
        ),
      Number.NEGATIVE_INFINITY,
    );
  };

  const heldCeilingRelativeDeadline = (job: SimJob): number => {
    const held = heldResourceIds(job);
    if (held.length === 0) return Number.POSITIVE_INFINITY;
    return held.reduce(
      (min, id) =>
        Math.min(
          min,
          globalResourceRelativeDeadline.get(id) ?? Number.POSITIVE_INFINITY,
        ),
      Number.POSITIVE_INFINITY,
    );
  };

  const effectivePriorities = (): Map<string, number> => {
    const jobs = activeScheduleJobs();
    const map = new Map<string, number>();
    for (const job of jobs) {
      map.set(
        job.id,
        Math.max(staticPriority(job), heldCeilingPriority(job)),
      );
    }
    for (let iteration = 0; iteration < jobs.length + 1; iteration += 1) {
      let changed = false;
      for (const holder of jobs) {
        for (const waiter of jobs) {
          if (waiter === holder) continue;
          if (waiter.started) continue;
          const waitsForHolder = waiter.lockResourceIds.some(
            (id) =>
              resourceById.get(id)?.protocol === 'Priority_Inheritance' &&
              globalLockedBy.get(id) === holder,
          );
          if (!waitsForHolder) continue;
          const waiterPriority = map.get(waiter.id);
          if (
            waiterPriority !== undefined &&
            waiterPriority >
              (map.get(holder.id) ?? Number.NEGATIVE_INFINITY) + 1e-9
          ) {
            map.set(holder.id, waiterPriority);
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
    return map;
  };

  const effectiveDeadlines = (): Map<string, number> => {
    const jobs = activeScheduleJobs();
    const map = new Map<string, number>();
    for (const job of jobs) {
      let value = job.schedulingDeadline;
      const ceiling = heldCeilingRelativeDeadline(job);
      if (Number.isFinite(ceiling)) {
        value = Math.min(value, job.release + ceiling);
      }
      map.set(job.id, value);
    }
    for (let iteration = 0; iteration < jobs.length + 1; iteration += 1) {
      let changed = false;
      for (const holder of jobs) {
        for (const waiter of jobs) {
          if (waiter === holder) continue;
          if (waiter.started) continue;
          const waitsForHolder = waiter.lockResourceIds.some(
            (id) =>
              resourceById.get(id)?.protocol === 'Priority_Inheritance' &&
              globalLockedBy.get(id) === holder,
          );
          if (!waitsForHolder) continue;
          const waiterDeadline = map.get(waiter.id);
          if (
            waiterDeadline !== undefined &&
            waiterDeadline <
              (map.get(holder.id) ?? Number.POSITIVE_INFINITY) - 1e-9
          ) {
            map.set(holder.id, waiterDeadline);
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
    return map;
  };

  const systemCeiling = (state: ProcessorState): number | null => {
    let max = Number.NEGATIVE_INFINITY;
    for (const [resourceId, owner] of globalLockedBy) {
      if (!owner || !state.resourceIdsUsed.has(resourceId)) continue;
      const ceiling = globalResourceCeiling.get(resourceId);
      if (ceiling !== undefined) max = Math.max(max, ceiling);
    }
    return Number.isFinite(max) ? max : null;
  };

  const systemCeilingDeadline = (state: ProcessorState): number | null => {
    let min = Number.POSITIVE_INFINITY;
    for (const [resourceId, owner] of globalLockedBy) {
      if (!owner || !state.resourceIdsUsed.has(resourceId)) continue;
      const ceiling = globalResourceRelativeDeadline.get(resourceId);
      if (ceiling !== undefined) min = Math.min(min, ceiling);
    }
    return Number.isFinite(min) ? min : null;
  };

  const isNonPreemptiveJob = (job: SimJob): boolean =>
    job.taskMeta.serverPolicy === 'non_preemptive_fp' ||
    job.taskMeta.networkNonPreemptive === true;

  const canRun = (state: ProcessorState, job: SimJob, now: number): boolean => {
    if (job.remaining <= 1e-9 || job.aborted) return false;
    if (job.eligibleAt > now + 1e-9) return false;
    if (job.isInterrupt) return true;
    const alreadyHolds = heldResourceIds(job).length > 0;
    if (!job.started) {
      for (const id of job.lockResourceIds) {
        const owner = globalLockedBy.get(id);
        if (owner && !sameResourceOwner(owner, job)) return false;
      }
    }
    if (alreadyHolds) return true;
    if (isNonPreemptiveJob(job) && job.started) {
      return true;
    }
    if (state.policy === 'fixed_priority') {
      const ceiling = systemCeiling(state);
      if (ceiling === null) return true;
      const base = staticPriority(job);
      return Number.isFinite(base) ? base > ceiling + 1e-9 : false;
    }
    const ceilingDeadline = systemCeilingDeadline(state);
    if (ceilingDeadline === null) return true;
    return job.deadline < now + ceilingDeadline - 1e-9;
  };

  /** Compares inner hierarchical scheduler levels (index >= 1) of two jobs. */
  const compareInnerScheduling = (
    a: SimJob,
    b: SimJob,
    startIndex: number,
  ): number => {
    const aChain = a.taskMeta.schedulingChain;
    const bChain = b.taskMeta.schedulingChain;
    if (!aChain || !bChain || aChain.length <= startIndex || bChain.length <= startIndex) {
      return 0;
    }
    const count = Math.min(aChain.length, bChain.length);
    for (let index = startIndex; index < count; index += 1) {
      const aLevel = aChain[index];
      const bLevel = bChain[index];
      if (aLevel.policy !== bLevel.policy) return 0;
      if (aLevel.policy === 'fixed_priority') {
        const aPriority = aLevel.priority ?? Number.NEGATIVE_INFINITY;
        const bPriority = bLevel.priority ?? Number.NEGATIVE_INFINITY;
        if (aPriority > bPriority + 1e-9) return -1;
        if (aPriority < bPriority - 1e-9) return 1;
      } else {
        const aDeadline =
          a.release +
          (aLevel.schedulingDeadline ?? Number.POSITIVE_INFINITY);
        const bDeadline =
          b.release +
          (bLevel.schedulingDeadline ?? Number.POSITIVE_INFINITY);
        if (aDeadline < bDeadline - 1e-9) return -1;
        if (aDeadline > bDeadline + 1e-9) return 1;
      }
    }
    return 0;
  };

  const pickNext = (state: ProcessorState, now: number): SimJob | null => {
    const ready = (job: SimJob): boolean =>
      job.finish === null &&
      !job.aborted &&
      job.remaining > 1e-9 &&
      job.eligibleAt <= now + 1e-9 &&
      (job === state.current || canRun(state, job, now));

    // Interrupt_FP jobs are scheduled directly by the processor: they cannot be
    // preempted by application activities but can preempt them (including a
    // running Non_Preemptible_FP job), and higher-priority interrupts can
    // preempt lower-priority interrupts.
    let bestInterrupt: SimJob | null = null;
    for (const job of state.jobs) {
      if (!job.isInterrupt || !ready(job)) continue;
      if (!bestInterrupt) {
        bestInterrupt = job;
        continue;
      }
      const a = job.interruptPriorityValue;
      const b = bestInterrupt.interruptPriorityValue;
      if (a > b + 1e-9) bestInterrupt = job;
      else if (Math.abs(a - b) <= 1e-9) {
        if (job === state.current && bestInterrupt !== state.current) {
          bestInterrupt = job;
        } else if (
          job !== state.current &&
          bestInterrupt !== state.current &&
          job.order < bestInterrupt.order
        ) {
          bestInterrupt = job;
        }
      }
    }
    if (bestInterrupt) {
      if (
        state.current &&
        state.current !== bestInterrupt &&
        !state.current.isInterrupt &&
        !state.current.isOverhead &&
        state.current.started &&
        state.current.remaining > 1e-9 &&
        state.current.finish === null &&
        isNonPreemptiveJob(state.current)
      ) {
        state.preemptedNonPreemptive = state.current;
      }
      return bestInterrupt;
    }

    // Resume a Non_Preemptible_FP job that was interrupted by an ISR.
    if (
      state.preemptedNonPreemptive &&
      state.preemptedNonPreemptive.finish === null &&
      state.preemptedNonPreemptive.remaining > 1e-9
    ) {
      const resumed = state.preemptedNonPreemptive;
      if (resumed.remaining <= 1e-9 || resumed.finish !== null) {
        state.preemptedNonPreemptive = null;
      } else {
        return resumed;
      }
    } else if (state.preemptedNonPreemptive) {
      state.preemptedNonPreemptive = null;
    }

    const currentIsNormalNonPreemptive =
      state.current &&
      !state.current.isInterrupt &&
      state.current.started &&
      state.current.remaining > 1e-9 &&
      state.current.finish === null &&
      isNonPreemptiveJob(state.current);
    if (currentIsNormalNonPreemptive && ready(state.current!)) {
      return state.current;
    }

    const priorities =
      state.policy === 'fixed_priority' ? effectivePriorities() : null;
    const deadlines = state.policy === 'edf' ? effectiveDeadlines() : null;
    let best: SimJob | null = null;
    for (const job of state.jobs) {
      if (job.isInterrupt) continue;
      if (!ready(job)) continue;
      const isCurrent = job === state.current;
      if (!best) {
        best = job;
        continue;
      }
      const bestIsCurrent = best === state.current;
      if (state.policy === 'fixed_priority') {
        const a = priorities?.get(job.id) ?? staticPriority(job);
        const b = priorities?.get(best.id) ?? staticPriority(best);
        if (a > b + 1e-9) best = job;
        else if (Math.abs(a - b) <= 1e-9) {
          const inner = compareInnerScheduling(job, best, 1);
          if (inner < 0) best = job;
          else if (inner > 0) {
            // keep best
          } else if (Boolean(job.isOverhead) !== Boolean(best.isOverhead)) {
            if (job.isOverhead) best = job;
          } else if (isCurrent && !bestIsCurrent) best = job;
          else if (isCurrent === bestIsCurrent && job.order < best.order) {
            best = job;
          }
        }
      } else {
        const a = deadlines?.get(job.id) ?? job.schedulingDeadline;
        const b = deadlines?.get(best.id) ?? best.schedulingDeadline;
        if (a < b - 1e-9) best = job;
        else if (Math.abs(a - b) <= 1e-9) {
          const inner = compareInnerScheduling(job, best, 1);
          if (inner < 0) best = job;
          else if (inner > 0) {
            // keep best
          } else if (Boolean(job.isOverhead) !== Boolean(best.isOverhead)) {
            if (job.isOverhead) best = job;
          } else if (isCurrent && !bestIsCurrent) best = job;
          else if (isCurrent === bestIsCurrent && job.order < best.order) {
            best = job;
          }
        }
      }
    }
    return best;
  };

  function checkTransactionComplete(
    txJob: SimTransactionJob,
    time: number,
  ): void {
    if (
      !txJob.completed &&
      txJob.pendingActivity <= 0 &&
      txJob.pendingEvents <= 0
    ) {
      txJob.completed = true;
      txJob.finish = time;
      txJob.missed =
        Number.isFinite(txJob.deadline) && time > txJob.deadline + 1e-9;
      for (const [id, owner] of [...globalLockedBy]) {
        if (owner.transactionJobId === txJob.id) globalLockedBy.delete(id);
      }
    }
  }

  function createActivityJob(
    txJob: SimTransactionJob,
    handler: TimelineHandlerSpec,
    time: number,
  ): void {
    const task = taskByHandlerId.get(handler.id);
    if (!task) return;
    const state =
      stateByTaskIndex.get(task.index) ??
      stateByProcessorId.get(task.processorId) ??
      procStates[task.processorIndex];
    if (!state) return;
    if (allJobs.length + txJobs.length >= MAX_TIMELINE_EVENTS) {
      truncated = true;
      return;
    }
    const wcet = toNumber(task.wcet);
    const execution = wcet / state.meta.speedFactor;
    if (!(execution > 0)) return;
    const relativeDeadline = toNumber(task.deadline);
    const deadline =
      Number.isFinite(relativeDeadline) && relativeDeadline > 0
        ? txJob.nominalRelease + relativeDeadline
        : txJob.deadline;
    const relativeScheduling = toNumber(task.schedulingDeadline);
    const period = toNumber(task.period);
    const schedulingRelative =
      Number.isFinite(relativeScheduling) && relativeScheduling > 0
        ? relativeScheduling
        : Number.isFinite(relativeDeadline) && relativeDeadline > 0
          ? relativeDeadline
          : Number.isFinite(period) && period > 0
            ? period
            : 1;
    const serverKey = serverKeyForTask(task);
    const isInterrupt = task.serverPolicy === 'interrupt_fp';
    const interruptPriorityValue = isInterrupt
      ? Number.isFinite(task.interruptPriority)
        ? task.interruptPriority!
        : toNumber(task.priority)
      : Number.NEGATIVE_INFINITY;
    const polling = pollingStates.get(serverKey);
    const eligibleAt =
      task.serverPolicy === 'polling' && polling && polling.period > 0
        ? Math.max(
            0,
            Math.ceil((time - 1e-9) / polling.period) * polling.period,
          )
        : 0;
    const job: SimJob = {
      id: `job-${jobSeq}`,
      taskId: task.id,
      taskIndex: task.index,
      processorIndex: state.meta.index,
      taskName: task.name,
      release: time,
      deadline,
      schedulingDeadline: time + schedulingRelative,
      finish: null,
      missed: false,
      started: false,
      slices: [],
      resourceIds: [...task.resourceIds],
      resourceNames: [...task.resourceNames],
      lockResourceIds: [...(task.lockResourceIds ?? task.resourceIds)],
      unlockResourceIds: [...(task.unlockResourceIds ?? task.resourceIds)],
      pendingOverhead: 0,
      transactionId: txJob.transactionId,
      transactionJobId: txJob.id,
      handlerId: handler.id,
      handlerType: handler.type,
      remaining: execution,
      priorityValue: isInterrupt ? interruptPriorityValue : toNumber(task.priority),
      taskMeta: task,
      order: jobSeq,
      sliceStart: null,
      eligibleAt,
      isInterrupt,
      interruptPriorityValue,
      serverKey,
    };
    jobSeq += 1;
    allJobs.push(job);
    state.jobs.push(job);
    txJob.pendingActivity += 1;
    txJob.handlerJobIds.push(job.id);
  }

  function createOverheadJob(
    state: ProcessorState,
    kind: TimelineOverheadKind,
    label: string,
    wallAmount: number,
    priorityValue: number,
    schedulingDeadline: number,
    serverName?: string,
    taskId?: string,
    options?: { isInterrupt?: boolean; interruptPriority?: number },
  ): void {
    if (!(wallAmount > 1e-12)) return;
    const isInterrupt =
      options?.isInterrupt === true &&
      Number.isFinite(options.interruptPriority);
    const interruptPriority = isInterrupt
      ? options!.interruptPriority!
      : Number.NEGATIVE_INFINITY;
    const effectivePriority = isInterrupt ? interruptPriority : priorityValue;
    const meta: TimelineTaskMeta = {
      id: `overhead:${kind}:${overheadSeq}`,
      index: -1,
      name: label,
      color: '#64748b',
      wcet: String(wallAmount),
      period: '',
      deadline: '',
      priority: String(effectivePriority),
      schedulingDeadline: '',
      resourceIds: [],
      resourceNames: [],
      processorId: state.meta.id,
      processorIndex: state.meta.index,
      processorName: state.meta.name,
      policy: state.policy,
      serverPolicy: isInterrupt ? 'interrupt_fp' : 'fixed_priority',
      eventKind: 'periodic',
      phase: 0,
    };
    const job: SimJob = {
      id: `overhead-job-${overheadSeq}`,
      taskId: '',
      taskIndex: -1,
      processorIndex: state.meta.index,
      taskName: label,
      release: 0,
      deadline: Number.POSITIVE_INFINITY,
      schedulingDeadline,
      finish: null,
      missed: false,
      started: false,
      slices: [],
      resourceIds: [],
      resourceNames: [],
      lockResourceIds: [],
      unlockResourceIds: [],
      pendingOverhead: 0,
      remaining: wallAmount,
      priorityValue: effectivePriority,
      taskMeta: meta,
      order: -overheadSeq - 1,
      sliceStart: null,
      transactionJobId: '',
      handlerId: '',
      handlerType: 'Activity',
      eligibleAt: 0,
      isInterrupt,
      interruptPriorityValue: interruptPriority,
      serverKey: '',
      isOverhead: true,
      overheadKind: kind,
      overheadLabel: label,
      overheadServerName: serverName,
      overheadTaskId: taskId,
    };
    overheadSeq += 1;
    state.jobs.push(job);
  }

  /**
   * Deterministic network-driver convention: when an activity job executes on
   * a network resource that has drivers, the first driver in List_of_Drivers is
   * used; its packet (and character, for Character_Packet_Driver) send/receive
   * operations run as overhead jobs on their packet/character server's
   * processor at message start and completion.
   */
  function triggerNetworkDriverOverhead(
    job: SimJob,
    phase: 'send' | 'receive',
  ): boolean {
    if (job.isOverhead) return false;
    const processorMeta = processors[job.processorIndex];
    if (!processorMeta || processorMeta.kind !== 'network') return false;
    const driver = processorMeta.network?.drivers?.[0];
    if (!driver) return false;
    let created = false;
    const schedule = (
      opName: string | undefined,
      cost: number | undefined,
      processorId: string | undefined,
      serverName: string | undefined,
      serverPolicy: string | undefined,
      serverPriority: number | undefined,
      serverInterruptPriority: number | undefined,
    ) => {
      if (!opName || !(cost && cost > 0) || !processorId) return;
      const targetState = stateByProcessorId.get(processorId);
      if (!targetState) return;
      const speed =
        Number.isFinite(targetState.meta.speedFactor) &&
        targetState.meta.speedFactor > 0
          ? targetState.meta.speedFactor
          : 1;
      const isInterrupt = serverPolicy === 'interrupt_fp';
      const priority =
        (isInterrupt
          ? serverInterruptPriority ?? serverPriority
          : serverPriority) ?? 1;
      createOverheadJob(
        targetState,
        'network_driver',
        `Driver ${opName} ${phase} @ ${job.taskName}`,
        cost / speed,
        priority,
        -1e300,
        serverName,
        job.taskId,
        isInterrupt && Number.isFinite(priority)
          ? { isInterrupt: true, interruptPriority: priority }
          : undefined,
      );
      created = true;
    };
    if (phase === 'send') {
      schedule(
        driver.packetSendOperation,
        driver.packetSendCost,
        driver.packetServerProcessorId,
        driver.packetServer,
        driver.packetServerPolicy,
        driver.packetServerPriority,
        driver.packetServerInterruptPriority,
      );
      schedule(
        driver.characterSendOperation,
        driver.characterSendCost,
        driver.characterServerProcessorId,
        driver.characterServer,
        driver.characterServerPolicy,
        driver.characterServerPriority,
        driver.characterServerInterruptPriority,
      );
    } else {
      schedule(
        driver.packetReceiveOperation,
        driver.packetReceiveCost,
        driver.packetServerProcessorId,
        driver.packetServer,
        driver.packetServerPolicy,
        driver.packetServerPriority,
        driver.packetServerInterruptPriority,
      );
      schedule(
        driver.characterReceiveOperation,
        driver.characterReceiveCost,
        driver.characterServerProcessorId,
        driver.characterServer,
        driver.characterServerPolicy,
        driver.characterServerPriority,
        driver.characterServerInterruptPriority,
      );
    }
    return created;
  }

  function emitEvent(
    txJob: SimTransactionJob,
    eventName: string,
    time: number,
  ): void {
    txJob.eventTimes.set(eventName.toLowerCase(), time);
    const consumers = consumersByEvent.get(eventName.toLowerCase()) ?? [];
    for (const entry of consumers) {
      handleHandlerInput(txJob, entry.handler, eventName, time);
    }
  }

  function handleHandlerInput(
    txJob: SimTransactionJob,
    handler: TimelineHandlerSpec,
    _inputEvent: string,
    time: number,
  ): void {
    switch (handler.type) {
      case 'Activity':
      case 'System_Timed_Activity':
        createActivityJob(txJob, handler, time);
        return;
      case 'Multicast':
      case 'Delivery_Server':
      case 'Query_Server':
        for (const output of handler.outputEvents) {
          emitEvent(txJob, output, time);
        }
        return;
      case 'Concentrator':
        if (handler.outputEvents[0]) {
          emitEvent(txJob, handler.outputEvents[0], time);
        }
        return;
      case 'Barrier': {
        let counts = txJob.barrierCounts.get(handler.id);
        if (!counts) {
          counts = new Map();
          txJob.barrierCounts.set(handler.id, counts);
        }
        const key = _inputEvent.toLowerCase();
        counts.set(key, (counts.get(key) ?? 0) + 1);
        const inputs = handler.inputEvents.map((name) => name.toLowerCase());
        if (
          inputs.length > 0 &&
          inputs.every((name) => (counts!.get(name) ?? 0) >= 1)
        ) {
          for (const name of inputs) {
            counts!.set(name, (counts!.get(name) ?? 0) - 1);
          }
          if (handler.outputEvents[0]) {
            emitEvent(txJob, handler.outputEvents[0], time);
          }
        }
        return;
      }
      case 'Rate_Divisor': {
        const factor =
          handler.rateFactor && handler.rateFactor >= 1
            ? Math.trunc(handler.rateFactor)
            : 1;
        const count = (rateCounters.get(handler.id) ?? 0) + 1;
        rateCounters.set(handler.id, count);
        if (count % factor === 0 && handler.outputEvents[0]) {
          emitEvent(txJob, handler.outputEvents[0], time);
        }
        return;
      }
      case 'Delay': {
        const delay = Math.max(
          handler.delayMax ?? 0,
          handler.delayMin ?? 0,
        );
        if (!(delay > 1e-9)) {
          if (handler.outputEvents[0]) {
            emitEvent(txJob, handler.outputEvents[0], time);
          }
          return;
        }
        if (handler.outputEvents[0]) {
          txJob.pendingEvents += 1;
          scheduleInternal(txJob.id, handler.outputEvents[0], time + delay);
        }
        return;
      }
      case 'Offset': {
        const delay = Math.max(
          handler.delayMax ?? 0,
          handler.delayMin ?? 0,
        );
        const referenced = (handler.referencedEvent ?? '').toLowerCase();
        const referenceTime =
          referenced && txJob.eventTimes.has(referenced)
            ? txJob.eventTimes.get(referenced)!
            : txJob.release;
        const target = Math.max(time, referenceTime + delay);
        if (handler.outputEvents[0]) {
          if (target <= time + 1e-9) {
            emitEvent(txJob, handler.outputEvents[0], time);
          } else {
            txJob.pendingEvents += 1;
            scheduleInternal(txJob.id, handler.outputEvents[0], target);
          }
        }
        return;
      }
    }
  }

  function completeActivityJob(
    state: ProcessorState,
    job: SimJob,
    time: number,
  ): void {
    closeSlice(job, time);
    job.finish = time;
    job.missed =
      Number.isFinite(job.deadline) && time > job.deadline + 1e-9;
    if (job.isOverhead) {
      job.remaining = 0;
      job.missed = false;
      if (state.preemptedNonPreemptive === job) {
        state.preemptedNonPreemptive = null;
      }
      return;
    }
    if (state.preemptedNonPreemptive === job) {
      state.preemptedNonPreemptive = null;
    }
    for (const id of job.unlockResourceIds) {
      const owner = globalLockedBy.get(id);
      if (sameResourceOwner(owner, job)) globalLockedBy.delete(id);
    }
    triggerNetworkDriverOverhead(job, 'receive');
    finishCount += 1;
    const txJob = txJobById.get(job.transactionJobId);
    if (!txJob) return;
    txJob.pendingActivity = Math.max(0, txJob.pendingActivity - 1);
    const handler = handlerEntryById.get(job.handlerId)?.handler;
    if (handler) {
      for (const output of handler.outputEvents) {
        emitEvent(txJob, output, time);
      }
    }
    checkTransactionComplete(txJob, time);
  }

  /**
   * Sporadic server budget accounting. Execution at Normal_Priority consumes
   * capacity in normalized processor time; consumed portions are replenished
   * one Replenishment_Period later. At most Max_Pending_Replenishments
   * replenishment entries are tracked; additional consumption is coalesced
   * into the latest pending entry, and replenished capacity is capped at
   * Initial_Capacity. When capacity reaches zero the job drops to
   * Background_Priority until a replenishment restores budget.
   */
  function consumeSporadicBudget(
    state: ProcessorState,
    job: SimJob,
    now: number,
    delta: number,
  ): void {
    const server = sporadicStates.get(job.serverKey);
    if (!server || server.capacity <= 1e-9) return;
    const normalized = delta * state.meta.speedFactor;
    const used = Math.min(normalized, server.capacity);
    if (used <= 1e-12) return;
    if (!server.activeEntry) {
      if (server.pending.length < server.maxPending) {
        const entry: SporadicPendingReplenishment = {
          id: replenishmentEntrySeq++,
          time: now + server.replenishmentPeriod,
          amount: 0,
        };
        server.pending.push(entry);
        server.activeEntry = entry;
        queue.push({
          kind: 'sporadic_replenishment',
          time: entry.time,
          order: queueOrder++,
          serverKey: server.key,
          entryId: entry.id,
        });
      } else {
        server.activeEntry = server.pending[server.pending.length - 1] ?? null;
      }
    }
    if (server.activeEntry) server.activeEntry.amount += used;
    server.capacity = Math.max(0, server.capacity - used);
    if (server.capacity <= 1e-9) {
      server.capacity = 0;
      server.activeEntry = null;
    }
  }

  function createTransactionJob(
    spec: TimelineTransactionSpec,
    txIndex: number,
    time: number,
    nominalTime: number,
  ): void {
    if (allJobs.length + txJobs.length >= MAX_TIMELINE_EVENTS) {
      truncated = true;
      return;
    }
    const relativeDeadline = toNumber(spec.deadline);
    const deadline =
      Number.isFinite(relativeDeadline) && relativeDeadline > 0
        ? nominalTime + relativeDeadline
        : Number.POSITIVE_INFINITY;
    const txJob: SimTransactionJob = {
      id: `txjob-${txJobSeq}`,
      transactionId: spec.id,
      transactionIndex: txIndex,
      transactionName: spec.name,
      release: time,
      deadline,
      finish: null,
      missed: false,
      started: true,
      handlerJobIds: [],
      pendingActivity: 0,
      pendingEvents: 0,
      eventTimes: new Map(),
      barrierCounts: new Map(),
      completed: false,
      nominalRelease: nominalTime,
    };
    txJobSeq += 1;
    txJobs.push(txJob);
    txJobById.set(txJob.id, txJob);
    emitEvent(txJob, spec.eventName, time);
    checkTransactionComplete(txJob, time);
  }

  function handleExternalRelease(
    txIndex: number,
    time: number,
    nominalTime = time,
  ): void {
    const spec = txSpecs[txIndex];
    if (!spec) return;
    // Deterministic burst convention: all Max_Arrivals of a Bursty activation
    // are released together at the start of each Bound_Interval (worst-case
    // clustered arrival), each with its deadline anchored to the burst start.
    const arrivals =
      spec.eventKind === 'bursty' && spec.burstCount && spec.burstCount > 0
        ? Math.trunc(spec.burstCount)
        : 1;
    for (let index = 0; index < arrivals; index += 1) {
      createTransactionJob(spec, txIndex, time, nominalTime);
      if (truncated) break;
    }
    const period = toNumber(spec.period);
    if (period > 0) {
      scheduleExternal(txIndex, nominalTime + period);
    }
  }

  function processDueEvents(now: number): void {
    while (queue.size > 0) {
      const top = queue.peek()!;
      if (top.time > now + 1e-9) break;
      const item = queue.pop()!;
      if (item.kind === 'system_timer') {
        const state =
          item.processorIndex !== undefined
            ? procStates[item.processorIndex]
            : undefined;
        const timer = state?.meta.systemTimer;
        if (state && timer) {
          const speed =
            Number.isFinite(state.meta.speedFactor) && state.meta.speedFactor > 0
              ? state.meta.speedFactor
              : 1;
          createOverheadJob(
            state,
            'system_timer',
            `Ticker ${state.meta.name}`,
            timer.worstOverhead / speed,
            1e9,
            -1e300,
          );
          const nextTick = item.time + timer.period;
          if (timer.period > 0 && nextTick < horizon - 1e-9) {
            queue.push({
              kind: 'system_timer',
              time: nextTick,
              order: queueOrder++,
              processorIndex: state.meta.index,
            });
          }
        }
      } else if (item.kind === 'polling') {
        const polling = item.serverKey
          ? pollingStates.get(item.serverKey)
          : undefined;
        if (polling) {
          const state = procStates[polling.processorIndex];
          if (state) {
            const speed =
              Number.isFinite(state.meta.speedFactor) &&
              state.meta.speedFactor > 0
                ? state.meta.speedFactor
                : 1;
            createOverheadJob(
              state,
              'polling',
              `Polling ${polling.serverName}`,
              polling.worstOverhead / speed,
              polling.priorityValue,
              -1e300,
              polling.serverName,
            );
          }
          const nextPoll = item.time + polling.period;
          if (polling.period > 0 && nextPoll < horizon - 1e-9) {
            queue.push({
              kind: 'polling',
              time: nextPoll,
              order: queueOrder++,
              serverKey: polling.key,
            });
          }
        }
      } else if (item.kind === 'sporadic_replenishment') {
        const server = item.serverKey
          ? sporadicStates.get(item.serverKey)
          : undefined;
        if (server) {
          const index = server.pending.findIndex(
            (entry) => entry.id === item.entryId,
          );
          if (index >= 0) {
            const [entry] = server.pending.splice(index, 1);
            server.capacity = Math.min(
              server.initialCapacity,
              server.capacity + entry.amount,
            );
            if (server.activeEntry?.id === entry.id) {
              server.activeEntry = null;
            }
          }
        }
      } else if (item.kind === 'external') {
        if (item.time >= horizon - 1e-9) continue;
        if (truncated) break;
        handleExternalRelease(
          item.txIndex!,
          item.time,
          item.nominalTime ?? item.time,
        );
      } else {
        const txJob = item.txJobId ? txJobById.get(item.txJobId) : undefined;
        if (!txJob || txJob.completed) continue;
        if (txJob.pendingEvents > 0) txJob.pendingEvents -= 1;
        if (!truncated) {
          emitEvent(txJob, item.eventName!, item.time);
          checkTransactionComplete(txJob, item.time);
        }
      }
      events += 1;
      if (events >= MAX_TIMELINE_EVENTS) {
        truncated = true;
        break;
      }
      if (allSlices.length >= MAX_TIMELINE_SLICES) {
        truncated = true;
        break;
      }
    }
  }

  /**
   * Deterministic deadlock detection over the global resource lock table.
   * A cycle in the transaction wait-for graph is reported and broken by
   * aborting the transactions in the cycle and releasing all their locks, so
   * the remaining simulation continues deterministically.
   */
  function detectDeadlocks(time: number): boolean {
    let foundAny = false;
    for (let guard = 0; guard < MAX_TIMELINE_EVENTS; guard += 1) {
      const edges = new Map<string, Set<string>>();
      const edgeResource = new Map<string, string>();
      const waitingTaskNames = new Map<string, string[]>();
      for (const state of procStates) {
        for (const job of state.jobs) {
          if (
            job.isOverhead ||
            job.started ||
            job.finish !== null ||
            job.aborted ||
            job.remaining <= 1e-9
          ) {
            continue;
          }
          const txId = job.transactionJobId;
          if (!txId || !txJobById.has(txId)) continue;
          for (const resourceId of job.lockResourceIds) {
            const owner = globalLockedBy.get(resourceId);
            if (
              !owner ||
              sameResourceOwner(owner, job) ||
              !owner.transactionJobId ||
              owner.transactionJobId === txId ||
              !txJobById.has(owner.transactionJobId)
            ) {
              continue;
            }
            const list = edges.get(txId) ?? new Set<string>();
            list.add(owner.transactionJobId);
            edges.set(txId, list);
            edgeResource.set(`${txId}->${owner.transactionJobId}`, resourceId);
            const tasks = waitingTaskNames.get(txId) ?? [];
            if (!tasks.includes(job.taskName)) tasks.push(job.taskName);
            waitingTaskNames.set(txId, tasks);
          }
        }
      }
      const colors = new Map<string, number>();
      const stack: string[] = [];
      let cycle: string[] | null = null;
      const visit = (node: string): string[] | null => {
        colors.set(node, 1);
        stack.push(node);
        const neighbors = [...(edges.get(node) ?? [])].sort();
        for (const next of neighbors) {
          if (colors.get(next) === 1) {
            const start = stack.indexOf(next);
            return stack.slice(start);
          }
          if (!colors.get(next)) {
            const found = visit(next);
            if (found) return found;
          }
        }
        stack.pop();
        colors.set(node, 2);
        return null;
      };
      for (const node of [...edges.keys()].sort()) {
        if (!colors.get(node)) {
          cycle = visit(node);
          if (cycle) break;
        }
      }
      if (!cycle || cycle.length === 0) break;
      const cycleSet = new Set(cycle);
      const resourceIds: string[] = [];
      for (const from of cycle) {
        for (const to of edges.get(from) ?? []) {
          if (!cycleSet.has(to)) continue;
          const resourceId = edgeResource.get(`${from}->${to}`);
          if (resourceId && !resourceIds.includes(resourceId)) {
            resourceIds.push(resourceId);
          }
        }
      }
      const transactionNames = cycle.map(
        (id) => txJobById.get(id)?.transactionName ?? id,
      );
      const taskNames: string[] = [];
      for (const id of cycle) {
        for (const taskName of waitingTaskNames.get(id) ?? []) {
          if (!taskNames.includes(taskName)) taskNames.push(taskName);
        }
      }
      const resourceNames = resourceIds.map(
        (id) => resourceById.get(id)?.name ?? id,
      );
      allDeadlocks.push({
        time,
        transactionJobIds: [...cycle],
        transactionNames,
        taskNames,
        resourceIds,
        resourceNames,
        message: `Deadlock at t=${time}: transactions ${transactionNames.join(
          ', ',
        )} wait on resources ${resourceNames.join(', ')}`,
      });
      for (const txId of cycle) {
        const txJob = txJobById.get(txId);
        if (txJob) {
          txJob.completed = true;
          txJob.deadlocked = true;
          txJob.missed = true;
          txJob.pendingActivity = 0;
          txJob.pendingEvents = 0;
        }
        for (const [id, owner] of [...globalLockedBy]) {
          if (owner.transactionJobId === txId) globalLockedBy.delete(id);
        }
        for (const state of procStates) {
          if (state.current?.transactionJobId === txId) {
            state.current = null;
          }
          if (state.preemptedNonPreemptive?.transactionJobId === txId) {
            state.preemptedNonPreemptive = null;
          }
          for (const job of state.jobs) {
            if (job.transactionJobId !== txId || job.finish !== null) continue;
            job.aborted = true;
            job.deadlocked = true;
            job.missed = true;
            job.remaining = 0;
          }
        }
      }
      foundAny = true;
    }
    return foundAny;
  }

  for (const transaction of transactions) {
    const first =
      (transaction.eventKind === 'periodic' ||
        transaction.eventKind === 'singular') &&
      transaction.phase > 0
        ? transaction.phase
        : 0;
    scheduleExternal(transaction.index, first);
  }
  for (const polling of pollingStates.values()) {
    if (polling.worstOverhead > 1e-12) {
      queue.push({
        kind: 'polling',
        time: 0,
        order: queueOrder++,
        serverKey: polling.key,
      });
    }
  }
  for (const state of procStates) {
    const timer = state.meta.systemTimer;
    if (
      timer &&
      timer.type.trim().toLowerCase() === 'ticker' &&
      timer.worstOverhead > 1e-12 &&
      timer.period > 0
    ) {
      queue.push({
        kind: 'system_timer',
        time: 0,
        order: queueOrder++,
        processorIndex: state.meta.index,
      });
    }
  }

  let now = 0;
  let loopGuard = 0;
  while (now < horizon - 1e-9 && !truncated) {
    processDueEvents(now);
    if (truncated) break;
    let dispatchAgain = true;
    while (dispatchAgain) {
      dispatchAgain = false;
      for (const state of procStates) {
        const next = pickNext(state, now);
        const speed =
          Number.isFinite(state.meta.speedFactor) && state.meta.speedFactor > 0
            ? state.meta.speedFactor
            : 1;
        if (next !== state.current) {
          if (state.current) closeSlice(state.current, now);
          state.current = next;
          if (next && !next.isOverhead) {
            if (next.isInterrupt) {
              const isrWorst = state.meta.isrSwitch?.worst ?? 0;
              if (isrWorst > 1e-12 && next.pendingOverhead <= 1e-12) {
                next.pendingOverhead = isrWorst / speed;
                next.pendingOverheadKind = 'isr_switch';
                next.pendingOverheadLabel = `ISR switch ${next.taskName}`;
              }
            } else {
              if (state.lastNormalJob !== next) {
                const ctxWorst = state.meta.contextSwitch?.worst ?? 0;
                if (ctxWorst > 1e-12 && next.pendingOverhead <= 1e-12) {
                  next.pendingOverhead = ctxWorst / speed;
                  next.pendingOverheadKind = 'context_switch';
                  next.pendingOverheadLabel = `Context switch ${next.taskName}`;
                }
              }
              state.lastNormalJob = next;
            }
          }
          if (next && !next.started) {
            next.started = true;
            for (const id of next.lockResourceIds) {
              const owner = globalLockedBy.get(id);
              if (!owner || sameResourceOwner(owner, next)) {
                globalLockedBy.set(id, next);
              }
            }
            if (triggerNetworkDriverOverhead(next, 'send')) {
              dispatchAgain = true;
            }
            if (next.pendingOverhead <= 1e-12) next.sliceStart = now;
          } else if (
            next &&
            next.sliceStart === null &&
            next.pendingOverhead <= 1e-12
          ) {
            next.sliceStart = now;
          }
        } else if (
          state.current &&
          state.current.sliceStart === null &&
          state.current.pendingOverhead <= 1e-12
        ) {
          state.current.sliceStart = now;
        }
      }
    }
    for (const [key, server] of sporadicStates) {
      if (!server.activeEntry) continue;
      const consuming = procStates.some(
        (state) =>
          state.current &&
          !state.current.isOverhead &&
          state.current.taskMeta.serverPolicy === 'sporadic_server' &&
          state.current.serverKey === key &&
          server.capacity > 1e-9,
      );
      if (!consuming) server.activeEntry = null;
    }

    let nextStop = horizon;
    if (queue.size > 0) {
      const nextEvent = queue.peek()!.time;
      if (nextEvent > now + 1e-9 && nextEvent < nextStop) {
        nextStop = nextEvent;
      }
    }
    let hasRunning = false;
    for (const state of procStates) {
      if (!state.current) continue;
      hasRunning = true;
      if (state.current.pendingOverhead > 1e-9) {
        const overheadEnd = now + state.current.pendingOverhead;
        if (overheadEnd < nextStop) nextStop = overheadEnd;
        continue;
      }
      const finishAt = now + state.current.remaining;
      if (finishAt < nextStop) nextStop = finishAt;
      if (
        !state.current.isOverhead &&
        state.current.taskMeta.serverPolicy === 'sporadic_server'
      ) {
        const server = sporadicStates.get(state.current.serverKey);
        if (server && server.capacity > 1e-9) {
          const speed =
            Number.isFinite(state.meta.speedFactor) &&
            state.meta.speedFactor > 0
              ? state.meta.speedFactor
              : 1;
          const exhaustAt = now + server.capacity / speed;
          if (exhaustAt > now + 1e-12 && exhaustAt < nextStop) {
            nextStop = exhaustAt;
          }
        }
      }
    }
    let hasFutureEligible = false;
    for (const state of procStates) {
      for (const job of state.jobs) {
        if (job.finish !== null || job.aborted || job.remaining <= 1e-9) continue;
        if (job.eligibleAt > now + 1e-9) {
          hasFutureEligible = true;
          if (job.eligibleAt < nextStop) nextStop = job.eligibleAt;
        }
      }
    }
    if (!hasRunning && detectDeadlocks(now)) {
      continue;
    }
    if (!hasRunning && queue.size === 0 && !hasFutureEligible) break;
    const delta = nextStop - now;
    if (!(delta > 1e-9)) {
      let progressed = false;
      for (const state of procStates) {
        if (state.current && state.current.remaining <= 1e-9) {
          const job = state.current;
          state.current = null;
          completeActivityJob(state, job, now);
          progressed = true;
        }
      }
      loopGuard += 1;
      if (!progressed || loopGuard > MAX_TIMELINE_EVENTS * 4) {
        truncated = true;
        break;
      }
      continue;
    }
    for (const state of procStates) {
      if (!state.current) continue;
      const job = state.current;
      let executionDelta = delta;
      if (job.pendingOverhead > 1e-9) {
        const overheadDelta = Math.min(delta, job.pendingOverhead);
        appendOverheadInterval(
          state.meta.index,
          job.pendingOverheadKind ?? 'context_switch',
          job.pendingOverheadLabel ?? `Overhead ${job.taskName}`,
          now,
          now + overheadDelta,
          undefined,
          job.taskId,
        );
        job.pendingOverhead -= overheadDelta;
        if (job.pendingOverhead <= 1e-9) job.pendingOverhead = 0;
        executionDelta = Math.max(0, delta - overheadDelta);
      }
      if (executionDelta > 1e-9) {
        if (
          !job.isOverhead &&
          job.taskMeta.serverPolicy === 'sporadic_server'
        ) {
          consumeSporadicBudget(state, job, now + (delta - executionDelta), executionDelta);
        }
        job.remaining -= executionDelta;
        if (Math.abs(job.remaining) <= 1e-9) {
          job.remaining = 0;
        }
      }
    }
    now = nextStop;
    for (const state of procStates) {
      if (
        state.current &&
        state.current.pendingOverhead <= 1e-12 &&
        state.current.sliceStart === null &&
        state.current.remaining > 1e-9
      ) {
        state.current.sliceStart = now;
      }
      if (state.current && state.current.remaining <= 1e-9) {
        const job = state.current;
        state.current = null;
        completeActivityJob(state, job, now);
      }
    }
    events += 1;
    loopGuard += 1;
    if (
      allSlices.length >= MAX_TIMELINE_SLICES ||
      events >= MAX_TIMELINE_EVENTS ||
      loopGuard >= MAX_TIMELINE_EVENTS * 4
    ) {
      truncated = true;
      break;
    }
  }
  for (const state of procStates) {
    if (state.current && state.current.sliceStart !== null) {
      closeSlice(state.current, Math.min(horizon, now));
    }
    state.current = null;
  }

  const outJobs: TimelineJob[] = allJobs.map((job) => {
    const unfinishedAndLate =
      job.finish === null &&
      Number.isFinite(job.deadline) &&
      job.deadline < horizon - 1e-9;
    return {
      id: job.id,
      taskId: job.taskId,
      taskIndex: job.taskIndex,
      processorIndex: job.processorIndex,
      taskName: job.taskName,
      release: job.release,
      deadline: job.deadline,
      finish: job.finish,
      missed: job.missed || job.deadlocked === true || unfinishedAndLate,
      started: job.started,
      ...(job.deadlocked ? { deadlocked: true } : {}),
      slices: job.slices,
      resourceIds: job.resourceIds,
      resourceNames: job.resourceNames,
      transactionId: job.transactionId,
      transactionJobId: job.transactionJobId,
      handlerId: job.handlerId,
      handlerType: job.handlerType,
    };
  });
  const outTransactionJobs: TimelineTransactionJob[] = txJobs.map((txJob) => {
    const unfinishedAndLate =
      txJob.finish === null &&
      Number.isFinite(txJob.deadline) &&
      txJob.deadline < horizon - 1e-9;
    return {
      id: txJob.id,
      transactionId: txJob.transactionId,
      transactionIndex: txJob.transactionIndex,
      transactionName: txJob.transactionName,
      release: txJob.release,
      deadline: txJob.deadline,
      finish: txJob.finish,
      missed: txJob.missed || txJob.deadlocked === true || unfinishedAndLate,
      started: txJob.started,
      ...(txJob.deadlocked ? { deadlocked: true } : {}),
      handlerJobIds: txJob.handlerJobIds,
    };
  });

  return {
    horizon,
    policy: primaryPolicy,
    mixedPolicies,
    processors,
    tasks,
    resources,
    transactions,
    jobs: outJobs,
    transactionJobs: outTransactionJobs,
    ...(allDeadlocks.length > 0 ? { deadlocks: allDeadlocks } : {}),
    slices: allSlices,
    overheadSlices: allOverheadSlices,
    truncated,
    events,
    finishCount,
  };
}

/**
 * Backwards-compatible entry point for the Simple periodic-task projection.
 * General saved models should use projectTimelineModel() + simulateTimelineSystem().
 */
export function simulateTimeline(
  projection: SimpleTaskProjection,
  policy: TimelinePolicy,
  horizonInput: number,
): TimelineResult {
  return simulateTimelineSystem(
    simpleProjectionToSystem(projection, policy),
    horizonInput,
  );
}
