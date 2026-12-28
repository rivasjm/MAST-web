/**
 * MAST model for the graphical visual editor.
 *
 * The data model follows the object categories of MAST's GTK editor
 * (GMastEditor): processing resources and schedulers, scheduling servers,
 * shared resources, operations, and transactions with external/internal
 * events and event handlers. It generates standard MAST `.txt` models.
 */

export type SchedulerPolicy = 'fixed_priority' | 'edf';
export type ServerPolicy =
  | 'fixed_priority'
  | 'edf'
  | 'non_preemptible_fp'
  | 'interrupt_fp'
  | 'polling'
  | 'sporadic_server';
export type SharedResourceType =
  | 'Immediate_Ceiling_Resource'
  | 'Priority_Inheritance_Resource'
  | 'SRP_Resource';
export type NewSchedParametersType =
  | 'Overridden_Fixed_Priority'
  | 'Overridden_Permanent_FP';
export const NEW_SCHED_PARAMETERS_TYPES: NewSchedParametersType[] = [
  'Overridden_Fixed_Priority',
  'Overridden_Permanent_FP',
];
export type ExternalEventType =
  | 'Periodic'
  | 'Sporadic'
  | 'Unbounded'
  | 'Bursty'
  | 'Singular';
export type SimpleTimingRequirementType =
  | 'Hard_Global_Deadline'
  | 'Soft_Global_Deadline'
  | 'Hard_Local_Deadline'
  | 'Soft_Local_Deadline'
  | 'Global_Max_Miss_Ratio'
  | 'Local_Max_Miss_Ratio'
  | 'Max_Output_Jitter_Req';

export type TimingRequirementType = SimpleTimingRequirementType | 'Composite';

export const SIMPLE_TIMING_REQUIREMENT_TYPES: SimpleTimingRequirementType[] = [
  'Hard_Global_Deadline',
  'Soft_Global_Deadline',
  'Hard_Local_Deadline',
  'Soft_Local_Deadline',
  'Global_Max_Miss_Ratio',
  'Local_Max_Miss_Ratio',
  'Max_Output_Jitter_Req',
];

export const TIMING_REQUIREMENT_TYPES: TimingRequirementType[] = [
  ...SIMPLE_TIMING_REQUIREMENT_TYPES,
  'Composite',
];

export interface VisualSystemTimer {
  type: string;
  worstOverhead: string;
  period: string;
}

export interface VisualProcessor {
  id: string;
  name: string;
  type: string;
  speedFactor: string;
  maxInterruptPriority: string;
  minInterruptPriority: string;
  maxPriority: string;
  minPriority: string;
  worstIsrSwitch: string;
  avgIsrSwitch: string;
  bestIsrSwitch: string;
  /** Optional MAST System_Timer block (for example a Ticker on Fixed_Priority_Processor). */
  systemTimer?: VisualSystemTimer;
}

export type NetworkType = 'Fixed_Priority_Network' | 'Packet_Based_Network';
export type NetworkDriverType =
  | 'Packet_Driver'
  | 'Character_Packet_Driver'
  | 'RTEP_Packet_Driver';

export interface VisualNetworkDriver {
  id: string;
  type: NetworkDriverType;
  messagePartitioning: boolean;
  rtaOverheadModel: 'COUPLED' | 'DECOUPLED';
  packetServer: string;
  packetSendOperation: string;
  packetReceiveOperation: string;
  characterServer?: string;
  characterSendOperation?: string;
  characterReceiveOperation?: string;
  characterTransmissionTime?: string;
  numberOfStations?: string;
  tokenDelay?: string;
  failureTimeout?: string;
  tokenTransmissionRetries?: string;
  packetTransmissionRetries?: string;
  packetInterruptServer?: string;
  packetIsrOperation?: string;
  tokenCheckOperation?: string;
  tokenManageOperation?: string;
  packetDiscardOperation?: string;
  tokenRetransmissionOperation?: string;
  packetRetransmissionOperation?: string;
}

export interface VisualNetwork {
  id: string;
  name: string;
  type: NetworkType;
  maxPriority: string;
  minPriority: string;
  /** Fixed_Priority_Network per-packet overhead in time units. */
  packetWorstOverhead: string;
  packetAvgOverhead: string;
  packetBestOverhead: string;
  /** Max/Min_Packet_Transmission_Time (empty for Packet_Based_Network when absent). */
  maxPacketTransmissionTime: string;
  minPacketTransmissionTime: string;
  /** Packet_Based_Network resource fields. */
  transmission: 'HALF_DUPLEX' | 'FULL_DUPLEX';
  throughput: string;
  maxBlocking: string;
  maxPacketSize: string;
  minPacketSize: string;
  speedFactor: string;
  /** Primary scheduler name for Packet_Based_Network (FP_Packet_Based). */
  schedulerName: string;
  /** Packet_Based_Network scheduler overhead in bit-count units. */
  packetOverheadMaxSize: string;
  packetOverheadAvgSize: string;
  packetOverheadMinSize: string;
  drivers: VisualNetworkDriver[];
}

export interface VisualScheduler {
  id: string;
  name: string;
  type: string;
  /** True for the implicit scheduler of legacy Fixed_Priority_Processor resources. */
  implicit?: boolean;
  hostProcessor: string;
  /** Parent scheduling server for Secondary_Scheduler objects (Server => ...). */
  server?: string;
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
  type: string;
  scheduler: string;
  policy: ServerPolicy;
  priority: string;
  deadline: string;
  preassigned: boolean;
  pollingPeriod?: string;
  pollingWorstOverhead?: string;
  pollingAvgOverhead?: string;
  pollingBestOverhead?: string;
  normalPriority?: string;
  backgroundPriority?: string;
  initialCapacity?: string;
  replenishmentPeriod?: string;
  maxPendingReplenishments?: string;
  synchronizationType?: string;
  synchronizationPreassigned?: boolean;
}

export interface VisualSharedResource {
  id: string;
  name: string;
  type: SharedResourceType;
}

export interface VisualOperation {
  id: string;
  name: string;
  type: 'Simple' | 'Composite' | 'Enclosing' | 'Message_Transmission';
  /** Operation-level New_Sched_Parameters override type ('' means none). */
  newSchedParametersType: '' | NewSchedParametersType;
  /** The_Priority emitted inside New_Sched_Parameters (MAST Priority 1..32767). */
  newSchedParametersPriority: string;
  worstExecution: string;
  avgExecution: string;
  bestExecution: string;
  /** Legacy Shared_Resources_List (locked before and unlocked after the operation). */
  sharedResources: string[];
  /** Explicit Shared_Resources_To_Lock list; when either explicit list is non-empty it supersedes sharedResources. */
  sharedResourcesToLock: string[];
  /** Explicit Shared_Resources_To_Unlock list. */
  sharedResourcesToUnlock: string[];
  compositeOperations: string[];
  /** Message_Transmission operation size fields (bits). */
  maxMessageSize: string;
  avgMessageSize: string;
  minMessageSize: string;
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

export interface VisualSimpleTimingRequirement {
  id: string;
  type: SimpleTimingRequirementType;
  deadline: string;
  referencedEvent: string;
  ratio: string;
  maxOutputJitter: string;
}

export interface VisualInternalEvent {
  id: string;
  name: string;
  type: 'Regular';
  timingType: TimingRequirementType | '';
  deadline: string;
  referencedEvent: string;
  /** Percentage (0..100) for Global/Local_Max_Miss_Ratio. */
  ratio: string;
  /** Maximum output jitter for Max_Output_Jitter_Req. */
  maxOutputJitter: string;
  /** Nested simple requirements when timingType is Composite. */
  compositeRequirements: VisualSimpleTimingRequirement[];
}

export type VisualEventHandlerType =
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

export type DeliveryPolicy = 'SCAN' | 'RANDOM';
export type RequestPolicy = 'PRIORITY' | 'FIFO' | 'LIFO' | 'SCAN';

export const VISUAL_EVENT_HANDLER_TYPES: VisualEventHandlerType[] = [
  'Activity',
  'System_Timed_Activity',
  'Concentrator',
  'Barrier',
  'Delivery_Server',
  'Query_Server',
  'Multicast',
  'Rate_Divisor',
  'Delay',
  'Offset',
];

export interface VisualEventHandler {
  id: string;
  type: VisualEventHandlerType;
  inputEvent: string;
  outputEvent: string;
  inputEvents: string[];
  outputEvents: string[];
  operation: string;
  server: string;
  deliveryPolicy: DeliveryPolicy;
  requestPolicy: RequestPolicy;
  rateFactor: string;
  delayMinInterval: string;
  delayMaxInterval: string;
  referencedEvent: string;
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
  networks: VisualNetwork[];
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

const IDENTIFIER_RE = /^[A-Za-z][A-Za-z0-9_.]*$/;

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
    maxPriority: '1000',
    minPriority: '1',
    worstIsrSwitch: '0.00',
    avgIsrSwitch: '0.00',
    bestIsrSwitch: '0.00',
    ...overrides,
  };
}

export function createVisualNetwork(
  overrides: Partial<VisualNetwork> = {},
): VisualNetwork {
  return {
    id: makeId('net'),
    name: 'network_1',
    type: 'Fixed_Priority_Network',
    maxPriority: '512',
    minPriority: '1',
    packetWorstOverhead: '0.00',
    packetAvgOverhead: '0.00',
    packetBestOverhead: '0.00',
    maxPacketTransmissionTime: '1.00',
    minPacketTransmissionTime: '1.00',
    transmission: 'HALF_DUPLEX',
    throughput: '100.00',
    maxBlocking: '0.00',
    maxPacketSize: '10000.00',
    minPacketSize: '8.00',
    speedFactor: '1.00',
    schedulerName: '',
    packetOverheadMaxSize: '0.00',
    packetOverheadAvgSize: '0.00',
    packetOverheadMinSize: '0.00',
    drivers: [],
    ...overrides,
  };
}

export function createVisualNetworkDriver(
  overrides: Partial<VisualNetworkDriver> = {},
): VisualNetworkDriver {
  return {
    id: makeId('drv'),
    type: 'Packet_Driver',
    messagePartitioning: false,
    rtaOverheadModel: 'COUPLED',
    packetServer: '',
    packetSendOperation: '',
    packetReceiveOperation: '',
    characterServer: '',
    characterSendOperation: '',
    characterReceiveOperation: '',
    characterTransmissionTime: '',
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
    server: '',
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
    pollingPeriod: '10.00',
    pollingWorstOverhead: '0.00',
    pollingAvgOverhead: '0.00',
    pollingBestOverhead: '0.00',
    normalPriority: '1',
    backgroundPriority: '1',
    initialCapacity: '1.00',
    replenishmentPeriod: '10.00',
    maxPendingReplenishments: '1',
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
    newSchedParametersType: '',
    newSchedParametersPriority: '',
    worstExecution: '1.00',
    avgExecution: '',
    bestExecution: '',
    sharedResources: [],
    sharedResourcesToLock: [],
    sharedResourcesToUnlock: [],
    compositeOperations: [],
    maxMessageSize: '',
    avgMessageSize: '',
    minMessageSize: '',
    ...overrides,
  };
}

export function operationUsesExplicitMutexLists(operation: VisualOperation): boolean {
  return (
    operation.sharedResourcesToLock.length > 0 ||
    operation.sharedResourcesToUnlock.length > 0
  );
}

/** Effective Shared_Resources_To_Lock list (legacy list applies to both ends). */
export function operationLockResources(operation: VisualOperation): string[] {
  return operationUsesExplicitMutexLists(operation)
    ? operation.sharedResourcesToLock
    : operation.sharedResources;
}

/** Effective Shared_Resources_To_Unlock list (legacy list applies to both ends). */
export function operationUnlockResources(operation: VisualOperation): string[] {
  return operationUsesExplicitMutexLists(operation)
    ? operation.sharedResourcesToUnlock
    : operation.sharedResources;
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

export function createVisualSimpleTimingRequirement(
  overrides: Partial<VisualSimpleTimingRequirement> = {},
): VisualSimpleTimingRequirement {
  return {
    id: makeId('treq'),
    type: 'Hard_Global_Deadline',
    deadline: '100.00',
    referencedEvent: '',
    ratio: '5.00',
    maxOutputJitter: '1.00',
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
    ratio: '5.00',
    maxOutputJitter: '1.00',
    compositeRequirements: [],
    ...overrides,
  };
}

function normalizeSimpleTimingRequirement(
  raw: Partial<VisualSimpleTimingRequirement>,
): VisualSimpleTimingRequirement {
  const type = SIMPLE_TIMING_REQUIREMENT_TYPES.includes(
    raw.type as SimpleTimingRequirementType,
  )
    ? (raw.type as SimpleTimingRequirementType)
    : 'Hard_Global_Deadline';
  return {
    id: raw.id ?? makeId('treq'),
    type,
    deadline: raw.deadline ?? '100.00',
    referencedEvent: raw.referencedEvent ?? '',
    ratio: raw.ratio ?? '5.00',
    maxOutputJitter: raw.maxOutputJitter ?? '1.00',
  };
}

function normalizeInternalEvent(
  raw: Partial<VisualInternalEvent>,
): VisualInternalEvent {
  const timingTypes: Array<TimingRequirementType | ''> = [
    '',
    ...TIMING_REQUIREMENT_TYPES,
  ];
  const timingType = timingTypes.includes(raw.timingType as TimingRequirementType | '')
    ? (raw.timingType as TimingRequirementType | '')
    : 'Hard_Global_Deadline';
  return {
    id: raw.id ?? makeId('int'),
    name: raw.name ?? 'event',
    type: 'Regular',
    timingType,
    deadline: raw.deadline ?? '100.00',
    referencedEvent: raw.referencedEvent ?? '',
    ratio: raw.ratio ?? '5.00',
    maxOutputJitter: raw.maxOutputJitter ?? '1.00',
    compositeRequirements: Array.isArray(raw.compositeRequirements)
      ? raw.compositeRequirements.map((requirement) =>
          normalizeSimpleTimingRequirement(
            requirement as Partial<VisualSimpleTimingRequirement>,
          ),
        )
      : [],
  };
}

function normalizeExternalEvent(
  raw: Partial<VisualExternalEvent>,
): VisualExternalEvent {
  const types: ExternalEventType[] = [
    'Periodic',
    'Sporadic',
    'Unbounded',
    'Bursty',
    'Singular',
  ];
  const type = types.includes(raw.type as ExternalEventType)
    ? (raw.type as ExternalEventType)
    : 'Periodic';
  return {
    id: raw.id ?? makeId('evt'),
    name: raw.name ?? 'event',
    type,
    period: raw.period ?? '100.00',
    minInterarrival: raw.minInterarrival ?? '100.00',
    avgInterarrival: raw.avgInterarrival ?? '100.00',
    maxJitter: raw.maxJitter ?? '0.00',
    phase: raw.phase ?? '0.00',
    distribution: 'UNIFORM',
    boundInterval: raw.boundInterval ?? '100.00',
    maxArrivals: raw.maxArrivals ?? '4',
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
    inputEvents: [],
    outputEvents: [],
    operation: '',
    server: '',
    deliveryPolicy: 'SCAN',
    requestPolicy: 'PRIORITY',
    rateFactor: '2',
    delayMinInterval: '0.00',
    delayMaxInterval: '0.00',
    referencedEvent: '',
    ...overrides,
  };
}

function normalizeEventHandler(raw: Partial<VisualEventHandler>): VisualEventHandler {
  const type = VISUAL_EVENT_HANDLER_TYPES.includes(
    raw.type as VisualEventHandlerType,
  )
    ? (raw.type as VisualEventHandlerType)
    : 'Activity';
  const deliveryPolicy: DeliveryPolicy =
    raw.deliveryPolicy === 'RANDOM' ? 'RANDOM' : 'SCAN';
  const requestPolicy: RequestPolicy = ['PRIORITY', 'FIFO', 'LIFO', 'SCAN'].includes(
    raw.requestPolicy ?? '',
  )
    ? (raw.requestPolicy as RequestPolicy)
    : 'PRIORITY';
  return {
    id: raw.id ?? makeId('hdl'),
    type,
    inputEvent: raw.inputEvent ?? '',
    outputEvent: raw.outputEvent ?? '',
    inputEvents: Array.isArray(raw.inputEvents) ? raw.inputEvents : [],
    outputEvents: Array.isArray(raw.outputEvents) ? raw.outputEvents : [],
    operation: raw.operation ?? '',
    server: raw.server ?? '',
    deliveryPolicy,
    requestPolicy,
    rateFactor: raw.rateFactor ?? '2',
    delayMinInterval: raw.delayMinInterval ?? '0.00',
    delayMaxInterval: raw.delayMaxInterval ?? '0.00',
    referencedEvent: raw.referencedEvent ?? '',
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

export function createEmptyVisualModel(): VisualModel {
  return {
    processors: [],
    networks: [],
    schedulers: [],
    servers: [],
    sharedResources: [],
    operations: [],
    transactions: [],
    layout: {},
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
    networks: [],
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
  if (!Number.isFinite(value)) return '1.000E+100';
  if (Math.abs(value) >= 1e21) return value.toExponential(3).toUpperCase();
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
      processors: raw.processors.map((processor) => ({
        ...processor,
        systemTimer: processor.systemTimer
          ? {
              type: processor.systemTimer.type || 'Ticker',
              worstOverhead: processor.systemTimer.worstOverhead ?? '0.00',
              period: processor.systemTimer.period ?? '0.00',
            }
          : undefined,
      })),
      networks: Array.isArray(raw.networks)
        ? raw.networks.map((network) => ({
            id: network.id ?? makeId('net'),
            name: network.name ?? 'network_1',
            type:
              network.type === 'Packet_Based_Network'
                ? 'Packet_Based_Network'
                : 'Fixed_Priority_Network',
            maxPriority: network.maxPriority ?? '512',
            minPriority: network.minPriority ?? '1',
            packetWorstOverhead: network.packetWorstOverhead ?? '0.00',
            packetAvgOverhead: network.packetAvgOverhead ?? '0.00',
            packetBestOverhead: network.packetBestOverhead ?? '0.00',
            maxPacketTransmissionTime:
              network.maxPacketTransmissionTime ?? '1.00',
            minPacketTransmissionTime:
              network.minPacketTransmissionTime ?? '1.00',
            transmission:
              network.transmission === 'FULL_DUPLEX'
                ? 'FULL_DUPLEX'
                : 'HALF_DUPLEX',
            throughput: network.throughput ?? '100.00',
            maxBlocking: network.maxBlocking ?? '0.00',
            maxPacketSize: network.maxPacketSize ?? '10000.00',
            minPacketSize: network.minPacketSize ?? '8.00',
            speedFactor: network.speedFactor ?? '1.00',
            schedulerName: network.schedulerName ?? '',
            packetOverheadMaxSize: network.packetOverheadMaxSize ?? '0.00',
            packetOverheadAvgSize: network.packetOverheadAvgSize ?? '0.00',
            packetOverheadMinSize: network.packetOverheadMinSize ?? '0.00',
            drivers: Array.isArray(network.drivers)
              ? network.drivers.map((driver) =>
                  createVisualNetworkDriver({
                    ...driver,
                    id: driver.id ?? makeId('drv'),
                    type:
                      typeof driver.type === 'string' &&
                      driver.type.trim() !== ''
                        ? (driver.type as NetworkDriverType)
                        : 'Packet_Driver',
                    rtaOverheadModel:
                      driver.rtaOverheadModel === 'DECOUPLED'
                        ? 'DECOUPLED'
                        : 'COUPLED',
                    messagePartitioning: driver.messagePartitioning === true,
                    packetServer: driver.packetServer ?? '',
                    packetSendOperation: driver.packetSendOperation ?? '',
                    packetReceiveOperation: driver.packetReceiveOperation ?? '',
                  }),
                )
              : [],
          }))
        : [],
      schedulers: raw.schedulers.map((scheduler) => ({
        ...scheduler,
        type: scheduler.type || 'Primary_Scheduler',
        hostProcessor: scheduler.hostProcessor ?? '',
        server: scheduler.server ?? '',
        policy: scheduler.policy === 'edf' ? 'edf' : 'fixed_priority',
        worstContextSwitch: scheduler.worstContextSwitch ?? '0.00',
        avgContextSwitch: scheduler.avgContextSwitch ?? '0.00',
        bestContextSwitch: scheduler.bestContextSwitch ?? '0.00',
        maxPriority: scheduler.maxPriority ?? '1000',
        minPriority: scheduler.minPriority ?? '1',
      })),
      servers: raw.servers,
      sharedResources: raw.sharedResources,
      operations: raw.operations.map((operation) => ({
        ...operation,
        newSchedParametersType:
          typeof operation.newSchedParametersType === 'string'
            ? (operation.newSchedParametersType as VisualOperation['newSchedParametersType'])
            : '',
        newSchedParametersPriority:
          typeof operation.newSchedParametersPriority === 'string'
            ? operation.newSchedParametersPriority
            : '',
        sharedResources: Array.isArray(operation.sharedResources)
          ? operation.sharedResources
          : [],
        sharedResourcesToLock: Array.isArray(operation.sharedResourcesToLock)
          ? operation.sharedResourcesToLock
          : [],
        sharedResourcesToUnlock: Array.isArray(operation.sharedResourcesToUnlock)
          ? operation.sharedResourcesToUnlock
          : [],
        compositeOperations: Array.isArray(operation.compositeOperations)
          ? operation.compositeOperations
          : [],
        maxMessageSize: operation.maxMessageSize ?? '',
        avgMessageSize: operation.avgMessageSize ?? '',
        minMessageSize: operation.minMessageSize ?? '',
      })),
      transactions: raw.transactions.map((transaction) => ({
        ...transaction,
        externalEvents: Array.isArray(transaction.externalEvents)
          ? transaction.externalEvents.map((event) =>
              normalizeExternalEvent(event as Partial<VisualExternalEvent>),
            )
          : [],
        internalEvents: Array.isArray(transaction.internalEvents)
          ? transaction.internalEvents.map((event) =>
              normalizeInternalEvent(event as Partial<VisualInternalEvent>),
            )
          : [],
        handlers: Array.isArray(transaction.handlers)
          ? transaction.handlers.map((handler) =>
              normalizeEventHandler(handler as Partial<VisualEventHandler>),
            )
          : [],
      })),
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
      networks: [],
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
  if (operation.type === 'Message_Transmission') {
    return Number.NaN;
  }
  if (operation.type === 'Enclosing') {
    const worst = parseNumber(operation.worstExecution);
    if (Number.isFinite(worst) && worst > 0) return worst;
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

export function handlerHasOperation(handler: VisualEventHandler): boolean {
  return (
    handler.type === 'Activity' ||
    handler.type === 'System_Timed_Activity' ||
    handler.type === 'Rate_Divisor' ||
    handler.type === 'Delay' ||
    handler.type === 'Offset'
  );
}

export function computeUtilization(model: VisualModel): number {
  let sum = 0;
  for (const transaction of model.transactions) {
    for (const external of transaction.externalEvents) {
      if (external.type !== 'Periodic') continue;
      const period = parseNumber(external.period);
      if (!Number.isFinite(period) || period <= 0) continue;
      for (const handler of transaction.handlers) {
        if (!handlerHasOperation(handler)) continue;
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
      if (!handlerHasOperation(handler)) continue;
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
    const handler = transaction.handlers.find(
      (item) => handlerHasOperation(item) && item.server === serverName,
    );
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
          : external.type === 'Singular'
            ? Number.POSITIVE_INFINITY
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
        `${label}: "${trimmed || '(empty)'}" must start with a letter and contain only letters, digits, underscores, or dots.`,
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
  checkUnique(model.networks.map((item) => item.name), 'Network resources');
  checkUnique(model.schedulers.map((item) => item.name), 'Schedulers');
  checkUnique(model.servers.map((item) => item.name), 'Scheduling servers');
  checkUnique(
    model.sharedResources.map((item) => item.name),
    'Shared resources',
  );
  checkUnique(model.operations.map((item) => item.name), 'Operations');
  checkUnique(model.transactions.map((item) => item.name), 'Transactions');

  const processorNames = new Set(
    model.processors.map((item) => item.name.trim().toLowerCase()),
  );
  const schedulerByName = new Map(
    model.schedulers.map((item) => [item.name.trim().toLowerCase(), item]),
  );
  const networkByName = new Map(
    model.networks.map((item) => [item.name.trim().toLowerCase(), item]),
  );
  const sharedNames = new Set(
    model.sharedResources.map((item) => item.name.trim().toLowerCase()),
  );
  const operationByName = new Map(
    model.operations.map((item) => [item.name.trim().toLowerCase(), item]),
  );
  const serverNames = new Set(
    model.servers.map((item) => item.name.trim().toLowerCase()),
  );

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
    if (processor.systemTimer) {
      const timer = processor.systemTimer;
      if (!timer.type.trim()) {
        errors.push(
          `Processor "${processor.name}": system timer type must not be empty.`,
        );
      }
      const overhead = parseNumber(timer.worstOverhead);
      if (!Number.isFinite(overhead) || overhead < 0) {
        errors.push(
          `Processor "${processor.name}": system timer worst overhead must be >= 0.`,
        );
      }
      const isTicker = timer.type.trim().toLowerCase() === 'ticker';
      const periodText = timer.period.trim();
      const period = parseNumber(timer.period);
      if (isTicker) {
        if (!Number.isFinite(period) || period <= 0) {
          errors.push(
            `Processor "${processor.name}": Ticker system timer period must be positive.`,
          );
        }
      } else if (periodText !== '' && periodText !== '0' && periodText !== '0.00') {
        if (!Number.isFinite(period) || period < 0) {
          errors.push(
            `Processor "${processor.name}": system timer period must be >= 0.`,
          );
        }
      }
    }
  }

  for (const network of model.networks) {
    checkIdentifier(network.name, 'Network resource');
    const maxP = parseNumber(network.maxPriority);
    const minP = parseNumber(network.minPriority);
    if (
      !Number.isFinite(maxP) ||
      !Number.isFinite(minP) ||
      !Number.isInteger(maxP) ||
      !Number.isInteger(minP) ||
      maxP < minP
    ) {
      errors.push(
        `Network "${network.name}": priority range must be integers with max >= min.`,
      );
    }
    const isPacketNetwork = network.type === 'Packet_Based_Network';
    const transmission = (network.transmission || 'HALF_DUPLEX').toUpperCase();
    if (transmission !== 'HALF_DUPLEX' && transmission !== 'FULL_DUPLEX') {
      errors.push(
        `Network "${network.name}": transmission must be HALF_DUPLEX or FULL_DUPLEX.`,
      );
    }
    const maxBlocking = parseNumber(network.maxBlocking);
    if (!Number.isFinite(maxBlocking) || maxBlocking < 0) {
      errors.push(`Network "${network.name}": max blocking must be >= 0.`);
    }
    const speedFactor = parseNumber(network.speedFactor);
    if (!Number.isFinite(speedFactor) || speedFactor <= 0) {
      errors.push(`Network "${network.name}": speed factor must be positive.`);
    }
    if (isPacketNetwork) {
      for (const [field, value, allowZero] of [
        ['throughput', network.throughput, false],
        ['max packet size', network.maxPacketSize, false],
        ['min packet size', network.minPacketSize, false],
        ['packet overhead max size', network.packetOverheadMaxSize, true],
        ['packet overhead avg size', network.packetOverheadAvgSize, true],
        ['packet overhead min size', network.packetOverheadMinSize, true],
      ] as const) {
        const num = parseNumber(value);
        if (!Number.isFinite(num) || (allowZero ? num < 0 : num <= 0)) {
          errors.push(
            `Network "${network.name}": ${field} must be ${
              allowZero ? '>= 0' : 'positive'
            }.`,
          );
        }
      }
      const maxSize = parseNumber(network.maxPacketSize);
      const minSize = parseNumber(network.minPacketSize);
      if (
        Number.isFinite(maxSize) &&
        Number.isFinite(minSize) &&
        maxSize < minSize
      ) {
        errors.push(
          `Network "${network.name}": max packet size must be >= min packet size.`,
        );
      }
    } else {
      for (const [field, value] of [
        ['packet worst overhead', network.packetWorstOverhead],
        ['packet avg overhead', network.packetAvgOverhead],
        ['packet best overhead', network.packetBestOverhead],
      ] as const) {
        const num = parseNumber(value);
        if (!Number.isFinite(num) || num < 0) {
          errors.push(`Network "${network.name}": ${field} must be >= 0.`);
        }
      }
    }
    const maxTxText = (network.maxPacketTransmissionTime ?? '').trim();
    const minTxText = (network.minPacketTransmissionTime ?? '').trim();
    const requireTx = !isPacketNetwork || maxTxText !== '' || minTxText !== '';
    if (maxTxText !== '' || requireTx) {
      const maxTx = parseNumber(maxTxText);
      if (!Number.isFinite(maxTx) || maxTx <= 0) {
        errors.push(
          `Network "${network.name}": max packet transmission time must be positive.`,
        );
      }
    }
    if (minTxText !== '' || requireTx) {
      const minTx = parseNumber(minTxText);
      if (!Number.isFinite(minTx) || minTx <= 0) {
        errors.push(
          `Network "${network.name}": min packet transmission time must be positive.`,
        );
      }
    }
    const maxTx = parseNumber(maxTxText);
    const minTx = parseNumber(minTxText);
    if (
      Number.isFinite(maxTx) &&
      Number.isFinite(minTx) &&
      maxTx < minTx
    ) {
      errors.push(
        `Network "${network.name}": max packet transmission time must be >= min packet transmission time.`,
      );
    }
    const seenDrivers = new Set<string>();
    const serverByName = new Map(
      model.servers.map((item) => [item.name.trim().toLowerCase(), item]),
    );
    const checkDriverServerAttached = (
      serverName: string,
      role: string,
      driverLabel: string,
    ) => {
      const server = serverByName.get(serverName.trim().toLowerCase());
      if (!server) return;
      const schedulerKey = server.scheduler.trim().toLowerCase();
      if (
        !schedulerByName.has(schedulerKey) &&
        !networkByName.has(schedulerKey)
      ) {
        errors.push(
          `${driverLabel}: ${role} "${serverName}" is not attached to a schedulable scheduler or network resource.`,
        );
      }
    };
    for (const [driverIndex, driver] of (network.drivers ?? []).entries()) {
      const driverLabel = `Network "${network.name}" driver ${driverIndex + 1}`;
      if (
        driver.type !== 'Packet_Driver' &&
        driver.type !== 'Character_Packet_Driver' &&
        driver.type !== 'RTEP_Packet_Driver'
      ) {
        errors.push(
          `${driverLabel}: unsupported type "${String(driver.type)}".`,
        );
      }
      if (seenDrivers.has(driver.id)) {
        errors.push(`${driverLabel}: duplicate driver id "${driver.id}".`);
      }
      seenDrivers.add(driver.id);
      if (
        driver.rtaOverheadModel !== 'COUPLED' &&
        driver.rtaOverheadModel !== 'DECOUPLED'
      ) {
        errors.push(
          `${driverLabel}: RTA overhead model must be COUPLED or DECOUPLED.`,
        );
      }
      if (!driver.packetServer.trim()) {
        errors.push(`${driverLabel}: packet server is required.`);
      } else if (!serverNames.has(driver.packetServer.trim().toLowerCase())) {
        errors.push(
          `${driverLabel}: packet server "${driver.packetServer}" does not exist.`,
        );
      } else {
        checkDriverServerAttached(
          driver.packetServer,
          'packet server',
          driverLabel,
        );
      }
      for (const [label, value] of [
        ['packet send operation', driver.packetSendOperation],
        ['packet receive operation', driver.packetReceiveOperation],
        ['character send operation', driver.characterSendOperation ?? ''],
        ['character receive operation', driver.characterReceiveOperation ?? ''],
        ['packet ISR operation', driver.packetIsrOperation ?? ''],
        ['token check operation', driver.tokenCheckOperation ?? ''],
        ['token manage operation', driver.tokenManageOperation ?? ''],
        ['packet discard operation', driver.packetDiscardOperation ?? ''],
        ['token retransmission operation', driver.tokenRetransmissionOperation ?? ''],
        ['packet retransmission operation', driver.packetRetransmissionOperation ?? ''],
      ] as const) {
        if (value.trim() && !operationByName.has(value.trim().toLowerCase())) {
          errors.push(
            `${driverLabel}: ${label} "${value}" does not exist.`,
          );
        }
      }
      if (!driver.packetSendOperation.trim()) {
        errors.push(`${driverLabel}: packet send operation is required.`);
      }
      if (!driver.packetReceiveOperation.trim()) {
        errors.push(`${driverLabel}: packet receive operation is required.`);
      }
      for (const [label, value] of [
        ['character server', driver.characterServer ?? ''],
        ['packet interrupt server', driver.packetInterruptServer ?? ''],
      ] as const) {
        if (value.trim()) {
          if (!serverNames.has(value.trim().toLowerCase())) {
            errors.push(
              `${driverLabel}: ${label} "${value}" does not exist.`,
            );
          } else {
            checkDriverServerAttached(value, label, driverLabel);
          }
        }
      }
      if (
        driver.type === 'Character_Packet_Driver' &&
        (driver.characterTransmissionTime ?? '').trim() !== ''
      ) {
        const tx = parseNumber(driver.characterTransmissionTime ?? '');
        if (!Number.isFinite(tx) || tx < 0) {
          errors.push(
            `${driverLabel}: character transmission time must be >= 0.`,
          );
        }
      }
    }
  }

  const secondarySchedulersByServer = new Map<string, string>();
  for (const scheduler of model.schedulers) {
    checkIdentifier(scheduler.name, 'Scheduler');
    const isSecondary =
      scheduler.type?.trim().toLowerCase() === 'secondary_scheduler';
    if (isSecondary) {
      const serverRef = (scheduler.server ?? '').trim();
      if (!serverRef) {
        errors.push(
          `Scheduler "${scheduler.name}": Secondary_Scheduler requires a Server reference.`,
        );
      } else if (!serverNames.has(serverRef.toLowerCase())) {
        errors.push(
          `Scheduler "${scheduler.name}": server "${serverRef}" does not exist.`,
        );
      } else {
        const key = serverRef.toLowerCase();
        const existing = secondarySchedulersByServer.get(key);
        if (existing) {
          errors.push(
            `Server "${serverRef}" has two secondary schedulers ("${existing}" and "${scheduler.name}").`,
          );
        } else {
          secondarySchedulersByServer.set(key, scheduler.name);
        }
      }
    } else if (!processorNames.has(scheduler.hostProcessor.trim().toLowerCase())) {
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
  // Detect cycles in the scheduler/server hierarchy (a secondary scheduler
  // whose parent server is scheduled by itself or a descendant).
  for (const scheduler of model.schedulers) {
    if (scheduler.type?.trim().toLowerCase() !== 'secondary_scheduler') continue;
    const seen = new Set<string>([scheduler.name.trim().toLowerCase()]);
    let current: VisualScheduler | undefined = scheduler;
    let cyclic = false;
    for (let depth = 0; depth < model.schedulers.length + model.servers.length + 2; depth += 1) {
      const parentServerName = (current?.server ?? '').trim().toLowerCase();
      if (!parentServerName) break;
      const parentServer = model.servers.find(
        (item) => item.name.trim().toLowerCase() === parentServerName,
      );
      if (!parentServer) break;
      const parentScheduler = schedulerByName.get(
        parentServer.scheduler.trim().toLowerCase(),
      );
      if (!parentScheduler) break;
      const parentSchedulerKey = parentScheduler.name.trim().toLowerCase();
      if (seen.has(parentSchedulerKey)) {
        cyclic = true;
        break;
      }
      seen.add(parentSchedulerKey);
      current = parentScheduler;
      if (parentScheduler.type?.trim().toLowerCase() !== 'secondary_scheduler') break;
    }
    if (cyclic) {
      errors.push(
        `Scheduler "${scheduler.name}": secondary scheduler/server hierarchy contains a cycle.`,
      );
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
      for (const [listLabel, resourceList] of [
        ['shared resource', operation.sharedResources],
        ['shared resource to lock', operation.sharedResourcesToLock],
        ['shared resource to unlock', operation.sharedResourcesToUnlock],
      ] as const) {
        for (const resourceName of resourceList) {
          if (!sharedNames.has(resourceName.trim().toLowerCase())) {
            errors.push(
              `Operation "${operation.name}": ${listLabel} "${resourceName}" does not exist.`,
            );
          }
        }
      }
      checkUnique(
        operation.sharedResourcesToLock,
        `Operation "${operation.name}" shared resources to lock`,
      );
      checkUnique(
        operation.sharedResourcesToUnlock,
        `Operation "${operation.name}" shared resources to unlock`,
      );
    } else if (operation.type === 'Message_Transmission') {
      const max = parseNumber(operation.maxMessageSize);
      if (!Number.isFinite(max) || max <= 0) {
        errors.push(
          `Operation "${operation.name}": max message size must be positive.`,
        );
      }
      for (const [label, value] of [
        ['avg message size', operation.avgMessageSize],
        ['min message size', operation.minMessageSize],
      ] as const) {
        if (value.trim() !== '') {
          const num = parseNumber(value);
          if (!Number.isFinite(num) || num < 0) {
            errors.push(
              `Operation "${operation.name}": ${label} must be >= 0.`,
            );
          } else if (Number.isFinite(max) && num > max) {
            errors.push(
              `Operation "${operation.name}": ${label} cannot exceed max message size.`,
            );
          }
        }
      }
    } else {
      if (operation.type === 'Enclosing') {
        const worst = parseNumber(operation.worstExecution);
        if (!Number.isFinite(worst) || worst <= 0) {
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
      }
      if (operation.type === 'Composite' && operation.compositeOperations.length === 0) {
        errors.push(
          `Composite operation "${operation.name}": add at least one member operation.`,
        );
      }
      for (const member of operation.compositeOperations) {
        if (member.trim().toLowerCase() === operation.name.trim().toLowerCase()) {
          errors.push(
            `${operation.type} operation "${operation.name}" cannot contain itself.`,
          );
        } else if (!operationByName.has(member.trim().toLowerCase())) {
          errors.push(
            `${operation.type} operation "${operation.name}": member "${member}" does not exist.`,
          );
        }
      }
    }
    if (operation.newSchedParametersType !== '') {
      const overrideType = operation.newSchedParametersType;
      if (
        !NEW_SCHED_PARAMETERS_TYPES.includes(
          overrideType as NewSchedParametersType,
        )
      ) {
        errors.push(
          `Operation "${operation.name}": unsupported New_Sched_Parameters type "${String(overrideType)}".`,
        );
      }
      const priorityText = (operation.newSchedParametersPriority ?? '').trim();
      if (priorityText === '') {
        errors.push(
          `Operation "${operation.name}": The_Priority is required when New_Sched_Parameters is set.`,
        );
      } else {
        const priority = parseNumber(priorityText);
        if (!Number.isFinite(priority) || !Number.isInteger(priority)) {
          errors.push(
            `Operation "${operation.name}": overridden priority (The_Priority) must be an integer.`,
          );
        } else if (priority < 1 || priority > 32767) {
          errors.push(
            `Operation "${operation.name}": overridden priority ${priority} must be within the MAST Priority range 1..32767.`,
          );
        }
      }
    }
  }

  // Cycle detection for composite operations.
  const visiting = new Set<string>();
  const visitedOps = new Set<string>();
  const hasCycle = (rawName: string): boolean => {
    const name = rawName.trim().toLowerCase();
    if (visiting.has(name)) return true;
    if (visitedOps.has(name)) return false;
    const operation = operationByName.get(name);
    if (
      !operation ||
      operation.type === 'Simple' ||
      operation.type === 'Message_Transmission'
    ) {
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
    if (
      operation.type !== 'Simple' &&
      operation.type !== 'Message_Transmission' &&
      hasCycle(operation.name)
    ) {
      errors.push(
        `${operation.type} operation "${operation.name}": operations form a cycle.`,
      );
      break;
    }
  }

  for (const server of model.servers) {
    checkIdentifier(server.name, 'Scheduling server');
    const scheduler = schedulerByName.get(server.scheduler.trim().toLowerCase());
    const network = networkByName.get(server.scheduler.trim().toLowerCase());
    if (!scheduler && !network) {
      errors.push(
        `Server "${server.name}": scheduler or processing resource "${server.scheduler || '(none)'}" does not exist.`,
      );
    }
    if (
      network &&
      server.policy !== 'fixed_priority' &&
      server.policy !== 'non_preemptible_fp' &&
      server.policy !== 'edf'
    ) {
      errors.push(
        `Server "${server.name}": network servers must use Non_Preemptible_FP, Fixed Priority or EDF policy.`,
      );
    }
    if (server.policy === 'edf') {
      if (server.deadline.trim() !== '') {
        const deadline = parseNumber(server.deadline);
        if (!Number.isFinite(deadline) || deadline <= 0) {
          errors.push(`Server "${server.name}": deadline must be positive.`);
        }
      }
    } else {
      const priority = parseNumber(server.priority);
      if (!Number.isInteger(priority)) {
        errors.push(`Server "${server.name}": priority must be an integer.`);
      } else if (scheduler && scheduler.policy === 'fixed_priority' && server.policy !== 'interrupt_fp') {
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
      } else if (network && server.policy !== 'interrupt_fp') {
        const maxP = parseNumber(network.maxPriority);
        const minP = parseNumber(network.minPriority);
        if (
          Number.isFinite(maxP) &&
          Number.isFinite(minP) &&
          (priority < minP || priority > maxP)
        ) {
          errors.push(
            `Server "${server.name}": priority ${priority} is outside the network range ${minP}..${maxP}.`,
          );
        }
      }
      if (server.policy === 'polling') {
        const pollingPeriod = parseNumber(server.pollingPeriod ?? '');
        if (!Number.isFinite(pollingPeriod) || pollingPeriod <= 0) {
          errors.push(`Server "${server.name}": polling period must be positive.`);
        }
      }
      if (server.policy === 'sporadic_server') {
        const capacity = parseNumber(server.initialCapacity ?? '');
        const replenishment = parseNumber(server.replenishmentPeriod ?? '');
        if (!Number.isFinite(capacity) || capacity <= 0) {
          errors.push(`Server "${server.name}": initial capacity must be positive.`);
        }
        if (!Number.isFinite(replenishment) || replenishment <= 0) {
          errors.push(`Server "${server.name}": replenishment period must be positive.`);
        }
      }
    }
  }

  const validateSimpleTimingRequirement = (
    type: SimpleTimingRequirementType,
    fields: Pick<
      VisualSimpleTimingRequirement,
      'deadline' | 'referencedEvent' | 'ratio' | 'maxOutputJitter'
    >,
    label: string,
    transaction: VisualTransaction,
  ) => {
    const deadlineTypes: SimpleTimingRequirementType[] = [
      'Hard_Global_Deadline',
      'Soft_Global_Deadline',
      'Hard_Local_Deadline',
      'Soft_Local_Deadline',
      'Global_Max_Miss_Ratio',
      'Local_Max_Miss_Ratio',
    ];
    if (deadlineTypes.includes(type)) {
      const deadline = parseNumber(fields.deadline);
      if (!Number.isFinite(deadline) || deadline <= 0) {
        errors.push(`${label}: deadline must be positive.`);
      }
    }
    if (
      type === 'Global_Max_Miss_Ratio' ||
      type === 'Local_Max_Miss_Ratio'
    ) {
      const ratio = parseNumber(fields.ratio);
      if (!Number.isFinite(ratio) || ratio < 0 || ratio > 100) {
        errors.push(`${label}: ratio must be a number between 0 and 100.`);
      }
    }
    if (type === 'Max_Output_Jitter_Req') {
      const jitter = parseNumber(fields.maxOutputJitter);
      if (!Number.isFinite(jitter) || jitter < 0) {
        errors.push(`${label}: max output jitter must be >= 0.`);
      }
    }
    const requiresReference =
      type === 'Hard_Global_Deadline' ||
      type === 'Soft_Global_Deadline' ||
      type === 'Global_Max_Miss_Ratio' ||
      type === 'Max_Output_Jitter_Req';
    if (fields.referencedEvent.trim() !== '') {
      const refLower = fields.referencedEvent.trim().toLowerCase();
      const referenced =
        transaction.externalEvents.find(
          (item) => item.name.trim().toLowerCase() === refLower,
        ) ??
        transaction.internalEvents.find(
          (item) => item.name.trim().toLowerCase() === refLower,
        );
      if (!referenced) {
        errors.push(
          `${label}: referenced event "${fields.referencedEvent}" was not found in this transaction.`,
        );
      }
    } else if (requiresReference && transaction.externalEvents.length > 0) {
      errors.push(`${label}: ${type} requires a referenced event.`);
    }
  };

  const overrideRangeErrors = new Set<string>();
  const checkOperationOverrideRange = (
    operationName: string,
    serverName: string,
    visited = new Set<string>(),
  ) => {
    const operation = operationByName.get(operationName.trim().toLowerCase());
    if (!operation) return;
    const key = operation.name.trim().toLowerCase();
    if (visited.has(key)) return;
    visited.add(key);
    const priorityText = (operation.newSchedParametersPriority ?? '').trim();
    const priority = parseNumber(priorityText);
    if (
      operation.newSchedParametersType !== '' &&
      Number.isFinite(priority) &&
      Number.isInteger(priority) &&
      priority >= 1 &&
      priority <= 32767
    ) {
      const server = model.servers.find(
        (item) => item.name.trim().toLowerCase() === serverName.trim().toLowerCase(),
      );
      if (server) {
        if (server.policy === 'edf') {
          overrideRangeErrors.add(
            `Operation "${operation.name}": overridden priority requires a fixed-priority server (server "${server.name}" uses EDF).`,
          );
        } else {
          const scheduler = schedulerByName.get(
            server.scheduler.trim().toLowerCase(),
          );
          const network = networkByName.get(
            server.scheduler.trim().toLowerCase(),
          );
          let minP = Number.NaN;
          let maxP = Number.NaN;
          let rangeLabel = '';
          if (scheduler && scheduler.policy === 'fixed_priority') {
            minP = parseNumber(scheduler.minPriority);
            maxP = parseNumber(scheduler.maxPriority);
            rangeLabel = `scheduler "${scheduler.name}"`;
          } else if (network) {
            minP = parseNumber(network.minPriority);
            maxP = parseNumber(network.maxPriority);
            rangeLabel = `network "${network.name}"`;
          }
          if (
            Number.isFinite(minP) &&
            Number.isFinite(maxP) &&
            maxP >= minP &&
            (priority < minP || priority > maxP)
          ) {
            overrideRangeErrors.add(
              `Operation "${operation.name}": overridden priority ${priority} is outside the priority range ${minP}..${maxP} of ${rangeLabel} (server "${server.name}").`,
            );
          }
        }
      }
    }
    if (
      operation.type === 'Composite' ||
      operation.type === 'Enclosing'
    ) {
      for (const member of operation.compositeOperations) {
        if (member.trim() !== '') {
          checkOperationOverrideRange(member, serverName, visited);
        }
      }
    }
  };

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
    const eventNamesLower = new Set<string>();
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
      eventNamesLower.add(event.name.trim().toLowerCase());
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
      const timingFields: Array<[string, string]> =
        event.type === 'Singular'
          ? [['phase', event.phase]]
          : [
              ['max jitter', event.maxJitter],
              ['phase', event.phase],
            ];
      for (const [label, value] of timingFields) {
        const num = parseNumber(value);
        if (!Number.isFinite(num) || num < 0) {
          errors.push(`Event "${event.name}": ${label} must be >= 0.`);
        }
      }
    }
    for (const event of transaction.internalEvents) {
      checkIdentifier(event.name, `Transaction "${transaction.name}" internal event`);
      eventNames.push(event.name.trim());
      eventNamesLower.add(event.name.trim().toLowerCase());
      if (event.timingType === '') continue;
      if (event.timingType === 'Composite') {
        if (event.compositeRequirements.length === 0) {
          errors.push(
            `Internal event "${event.name}": Composite timing requirement must contain at least one requirement.`,
          );
        }
        event.compositeRequirements.forEach((requirement, reqIndex) => {
          validateSimpleTimingRequirement(
            requirement.type,
            requirement,
            `Internal event "${event.name}" requirement ${reqIndex + 1} (${requirement.type})`,
            transaction,
          );
        });
      } else {
        validateSimpleTimingRequirement(
          event.timingType,
          event,
          `Internal event "${event.name}"`,
          transaction,
        );
      }
    }
    checkUnique(eventNames, `Transaction "${transaction.name}" events`);
    const hasEvent = (name: string) =>
      eventNamesLower.has(name.trim().toLowerCase()) && name.trim() !== '';
    const hasInternalEvent = (name: string) =>
      transaction.internalEvents.some(
        (event) =>
          name.trim() !== '' &&
          event.name.trim().toLowerCase() === name.trim().toLowerCase(),
      );
    for (const handler of transaction.handlers) {
      const type = handler.type || 'Activity';
      if (type === 'Activity' || type === 'System_Timed_Activity') {
        if (!hasEvent(handler.inputEvent)) {
          errors.push(
            `Transaction "${transaction.name}": ${type} input event "${handler.inputEvent || '(none)'}" does not exist.`,
          );
        }
        if (!hasInternalEvent(handler.outputEvent)) {
          errors.push(
            `Transaction "${transaction.name}": ${type} output event "${handler.outputEvent || '(none)'}" must be an internal event.`,
          );
        }
        if (!operationByName.has(handler.operation.trim().toLowerCase())) {
          errors.push(
            `Transaction "${transaction.name}": handler operation "${handler.operation || '(none)'}" does not exist.`,
          );
        }
        if (!serverNames.has(handler.server.trim().toLowerCase())) {
          errors.push(
            `Transaction "${transaction.name}": handler server "${handler.server || '(none)'}" does not exist.`,
          );
        }
        const outputEvent = transaction.internalEvents.find(
          (event) =>
            event.name.trim().toLowerCase() === handler.outputEvent.trim().toLowerCase(),
        );
        const deadline =
          outputEvent &&
          outputEvent.timingType !== '' &&
          outputEvent.timingType !== 'Max_Output_Jitter_Req' &&
          outputEvent.timingType !== 'Composite'
            ? parseNumber(outputEvent.deadline)
            : Number.NaN;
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
        checkOperationOverrideRange(handler.operation, handler.server);
      } else if (type === 'Concentrator' || type === 'Barrier') {
        if (handler.inputEvents.length === 0) {
          errors.push(
            `Transaction "${transaction.name}": ${type} requires at least one input event.`,
          );
        }
        for (const inputName of handler.inputEvents) {
          if (!hasEvent(inputName)) {
            errors.push(
              `Transaction "${transaction.name}": ${type} input event "${inputName || '(none)'}" does not exist.`,
            );
          }
        }
        if (!hasInternalEvent(handler.outputEvent)) {
          errors.push(
            `Transaction "${transaction.name}": ${type} output event "${handler.outputEvent || '(none)'}" must be an internal event.`,
          );
        }
      } else if (
        type === 'Delivery_Server' ||
        type === 'Query_Server' ||
        type === 'Multicast'
      ) {
        if (!hasEvent(handler.inputEvent)) {
          errors.push(
            `Transaction "${transaction.name}": ${type} input event "${handler.inputEvent || '(none)'}" does not exist.`,
          );
        }
        if (handler.outputEvents.length === 0) {
          errors.push(
            `Transaction "${transaction.name}": ${type} requires at least one output event.`,
          );
        }
        for (const outputName of handler.outputEvents) {
          if (!hasInternalEvent(outputName)) {
            errors.push(
              `Transaction "${transaction.name}": ${type} output event "${outputName || '(none)'}" must be an internal event.`,
            );
          }
        }
      } else if (type === 'Rate_Divisor') {
        if (!hasEvent(handler.inputEvent)) {
          errors.push(
            `Transaction "${transaction.name}": Rate_Divisor input event "${handler.inputEvent || '(none)'}" does not exist.`,
          );
        }
        if (!hasInternalEvent(handler.outputEvent)) {
          errors.push(
            `Transaction "${transaction.name}": Rate_Divisor output event "${handler.outputEvent || '(none)'}" must be an internal event.`,
          );
        }
        const factor = parseNumber(handler.rateFactor);
        if (!Number.isInteger(factor) || factor <= 0) {
          errors.push(
            `Transaction "${transaction.name}": Rate_Divisor rate factor must be a positive integer.`,
          );
        }
      } else if (type === 'Delay' || type === 'Offset') {
        if (!hasEvent(handler.inputEvent)) {
          errors.push(
            `Transaction "${transaction.name}": ${type} input event "${handler.inputEvent || '(none)'}" does not exist.`,
          );
        }
        if (!hasInternalEvent(handler.outputEvent)) {
          errors.push(
            `Transaction "${transaction.name}": ${type} output event "${handler.outputEvent || '(none)'}" must be an internal event.`,
          );
        }
        const min = handler.delayMinInterval.trim() === '' ? undefined : parseNumber(handler.delayMinInterval);
        const max = handler.delayMaxInterval.trim() === '' ? undefined : parseNumber(handler.delayMaxInterval);
        if (min !== undefined && (!Number.isFinite(min) || min < 0)) {
          errors.push(`Transaction "${transaction.name}": ${type} minimum delay must be >= 0.`);
        }
        if (max !== undefined && (!Number.isFinite(max) || max < 0)) {
          errors.push(`Transaction "${transaction.name}": ${type} maximum delay must be >= 0.`);
        }
        if (min !== undefined && max !== undefined && min > max) {
          errors.push(
            `Transaction "${transaction.name}": ${type} minimum delay cannot exceed maximum delay.`,
          );
        }
        if (type === 'Offset') {
          if (!hasEvent(handler.referencedEvent)) {
            errors.push(
              `Transaction "${transaction.name}": Offset referenced event "${handler.referencedEvent || '(none)'}" does not exist.`,
            );
          }
        }
      }
    }
  }

  errors.push(...overrideRangeErrors);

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
  if (event.type === 'Singular') {
    return `( Type => Singular,
  Name => ${event.name.trim()},
  Phase => ${fmtField(event.phase, 0)} )`;
  }
  return `( Type => Bursty,
  Name => ${event.name.trim()},
  Avg_Interarrival => ${fmtField(event.avgInterarrival, 1)},
  Distribution => UNIFORM,
  Bound_Interval => ${fmtField(event.boundInterval, 1)},
  Max_Arrivals => ${fmtInt(event.maxArrivals, 1)} )`;
}

function simpleTimingRequirementArgs(
  type: SimpleTimingRequirementType,
  fields: Pick<
    VisualSimpleTimingRequirement,
    'deadline' | 'referencedEvent' | 'ratio' | 'maxOutputJitter'
  >,
): string[] {
  const args = [`Type => ${type}`];
  const deadlineTypes: SimpleTimingRequirementType[] = [
    'Hard_Global_Deadline',
    'Soft_Global_Deadline',
    'Hard_Local_Deadline',
    'Soft_Local_Deadline',
    'Global_Max_Miss_Ratio',
    'Local_Max_Miss_Ratio',
  ];
  if (deadlineTypes.includes(type)) {
    args.push(`Deadline => ${fmtField(fields.deadline, 1)}`);
  }
  if (
    type === 'Hard_Global_Deadline' ||
    type === 'Soft_Global_Deadline' ||
    type === 'Global_Max_Miss_Ratio' ||
    type === 'Max_Output_Jitter_Req'
  ) {
    if (fields.referencedEvent.trim() !== '') {
      args.push(`Referenced_Event => ${fields.referencedEvent.trim()}`);
    }
  }
  if (
    type === 'Global_Max_Miss_Ratio' ||
    type === 'Local_Max_Miss_Ratio'
  ) {
    args.push(`Ratio => ${fmtField(fields.ratio, 5)}`);
  }
  if (type === 'Max_Output_Jitter_Req') {
    args.push(`Max_Output_Jitter => ${fmtField(fields.maxOutputJitter, 0)}`);
  }
  return args;
}

function formatSimpleTimingRequirement(
  type: SimpleTimingRequirementType,
  fields: Pick<
    VisualSimpleTimingRequirement,
    'deadline' | 'referencedEvent' | 'ratio' | 'maxOutputJitter'
  >,
  indent: number,
): string {
  const pad = ' '.repeat(indent);
  const argPad = ' '.repeat(indent + 2);
  const args = simpleTimingRequirementArgs(type, fields);
  if (args.length === 1) return `${pad}( ${args[0]} )`;
  const lines = [`${pad}( ${args[0]},`];
  for (let index = 1; index < args.length - 1; index += 1) {
    lines.push(`${argPad}${args[index]},`);
  }
  lines.push(`${argPad}${args[args.length - 1]} )`);
  return lines.join('\n');
}

function formatCompositeTimingRequirement(
  requirements: VisualSimpleTimingRequirement[],
  indent: number,
): string {
  const pad = ' '.repeat(indent);
  const argPad = ' '.repeat(indent + 2);
  const listPad = ' '.repeat(indent + 4);
  const lines = [
    `${pad}( Type => Composite,`,
    `${argPad}Requirements_List =>`,
    `${listPad}(`,
  ];
  requirements.forEach((requirement, index) => {
    const itemLines = formatSimpleTimingRequirement(
      requirement.type,
      requirement,
      indent + 6,
    ).split('\n');
    if (index < requirements.length - 1) {
      itemLines[itemLines.length - 1] += ',';
    }
    lines.push(...itemLines);
  });
  lines.push(`${listPad}) )`);
  return lines.join('\n');
}

function generateInternalEvent(event: VisualInternalEvent): string {
  if (event.timingType === '') {
    return `( Type => Regular,
  Name => ${event.name.trim()} )`;
  }
  const timingText =
    event.timingType === 'Composite'
      ? formatCompositeTimingRequirement(event.compositeRequirements, 4)
      : formatSimpleTimingRequirement(event.timingType, event, 4);
  const lines = [
    '( Type => Regular,',
    `  Name => ${event.name.trim()},`,
    '  Timing_Requirements =>',
    timingText,
  ];
  lines[lines.length - 1] += ' )';
  return lines.join('\n');
}

function eventListText(names: string[]): string {
  return `( ${names.map((name) => name.trim()).filter(Boolean).join(', ')} )`;
}

function generateEventHandler(handler: VisualEventHandler): string {
  const type = handler.type || 'Activity';
  const lines = [`( Type => ${type}`];
  const addField = (field: string, value: string) => {
    lines[lines.length - 1] += ',';
    lines.push(`  ${field} => ${value}`);
  };
  if (type === 'Activity' || type === 'System_Timed_Activity') {
    addField('Input_Event', handler.inputEvent);
    addField('Output_Event', handler.outputEvent);
    addField('Activity_Operation', handler.operation);
    addField('Activity_Server', handler.server);
  } else if (type === 'Concentrator' || type === 'Barrier') {
    addField('Output_Event', handler.outputEvent);
    addField('Input_Events_List', eventListText(handler.inputEvents));
  } else if (
    type === 'Delivery_Server' ||
    type === 'Query_Server' ||
    type === 'Multicast'
  ) {
    addField('Input_Event', handler.inputEvent);
    if (type === 'Delivery_Server' && handler.deliveryPolicy) {
      addField('Delivery_Policy', handler.deliveryPolicy);
    }
    if (type === 'Query_Server' && handler.requestPolicy) {
      addField('Request_Policy', handler.requestPolicy);
    }
    addField('Output_Events_List', eventListText(handler.outputEvents));
  } else if (type === 'Rate_Divisor') {
    addField('Input_Event', handler.inputEvent);
    addField('Output_Event', handler.outputEvent);
    addField('Rate_Factor', fmtInt(handler.rateFactor, 2));
  } else if (type === 'Delay' || type === 'Offset') {
    addField('Input_Event', handler.inputEvent);
    addField('Output_Event', handler.outputEvent);
    if (handler.delayMinInterval.trim() !== '') {
      addField('Delay_Min_Interval', fmtField(handler.delayMinInterval, 0));
    }
    if (handler.delayMaxInterval.trim() !== '') {
      addField('Delay_Max_Interval', fmtField(handler.delayMaxInterval, 0));
    }
    if (type === 'Offset' && handler.referencedEvent.trim() !== '') {
      addField('Referenced_Event', handler.referencedEvent);
    }
  }
  lines[lines.length - 1] += ' )';
  return lines.join('\n');
}

function generateNetworkDriver(driver: VisualNetworkDriver): string {
  const lines = [`( Type => ${driver.type}`];
  const addField = (field: string, value: string) => {
    lines[lines.length - 1] += ',';
    lines.push(`  ${field} => ${value}`);
  };
  addField(
    'Message_Partitioning',
    driver.messagePartitioning ? 'YES' : 'NO',
  );
  addField(
    'RTA_Overhead_Model',
    driver.rtaOverheadModel === 'DECOUPLED' ? 'DECOUPLED' : 'COUPLED',
  );
  if (driver.packetServer.trim()) addField('Packet_Server', driver.packetServer.trim());
  if (driver.packetSendOperation.trim()) {
    addField('Packet_Send_Operation', driver.packetSendOperation.trim());
  }
  if (driver.packetReceiveOperation.trim()) {
    addField('Packet_Receive_Operation', driver.packetReceiveOperation.trim());
  }
  if (driver.type === 'Character_Packet_Driver') {
    if (driver.characterServer?.trim()) {
      addField('Character_Server', driver.characterServer.trim());
    }
    if (driver.characterSendOperation?.trim()) {
      addField('Character_Send_Operation', driver.characterSendOperation.trim());
    }
    if (driver.characterReceiveOperation?.trim()) {
      addField(
        'Character_Receive_Operation',
        driver.characterReceiveOperation.trim(),
      );
    }
    if (driver.characterTransmissionTime?.trim()) {
      addField(
        'Character_Transmission_Time',
        fmtField(driver.characterTransmissionTime, 0),
      );
    }
  }
  if (driver.type === 'RTEP_Packet_Driver') {
    if (driver.numberOfStations?.trim()) {
      addField('Number_Of_Stations', fmtInt(driver.numberOfStations, 1));
    }
    if (driver.tokenDelay?.trim()) {
      addField('Token_Delay', fmtField(driver.tokenDelay, 0));
    }
    if (driver.failureTimeout?.trim()) {
      addField('Failure_Timeout', fmtField(driver.failureTimeout, 0));
    }
    if (driver.tokenTransmissionRetries?.trim()) {
      addField(
        'Token_Transmission_Retries',
        fmtInt(driver.tokenTransmissionRetries, 0),
      );
    }
    if (driver.packetTransmissionRetries?.trim()) {
      addField(
        'Packet_Transmission_Retries',
        fmtInt(driver.packetTransmissionRetries, 0),
      );
    }
    if (driver.packetInterruptServer?.trim()) {
      addField('Packet_Interrupt_Server', driver.packetInterruptServer.trim());
    }
    if (driver.packetIsrOperation?.trim()) {
      addField('Packet_ISR_Operation', driver.packetIsrOperation.trim());
    }
    if (driver.tokenCheckOperation?.trim()) {
      addField('Token_Check_Operation', driver.tokenCheckOperation.trim());
    }
    if (driver.tokenManageOperation?.trim()) {
      addField('Token_Manage_Operation', driver.tokenManageOperation.trim());
    }
    if (driver.packetDiscardOperation?.trim()) {
      addField('Packet_Discard_Operation', driver.packetDiscardOperation.trim());
    }
    if (driver.tokenRetransmissionOperation?.trim()) {
      addField(
        'Token_Retransmission_Operation',
        driver.tokenRetransmissionOperation.trim(),
      );
    }
    if (driver.packetRetransmissionOperation?.trim()) {
      addField(
        'Packet_Retransmission_Operation',
        driver.packetRetransmissionOperation.trim(),
      );
    }
  }
  lines[lines.length - 1] += ' )';
  return lines.join('\n');
}

export function generateMastModel(
  input: VisualModel,
  modelName: string,
  modelDate = new Date().toISOString().slice(0, 10),
): GeneratedModel {
  const model = normalizeVisualModel(input);
  const validation = validateVisualModel(model);
  const isEmpty =
    model.processors.length === 0 &&
    model.networks.length === 0 &&
    model.schedulers.length === 0 &&
    model.servers.length === 0 &&
    model.sharedResources.length === 0 &&
    model.operations.length === 0 &&
    model.transactions.length === 0;
  if (isEmpty) {
    return { text: '', validation };
  }
  const safeModelName = modelName.trim() || 'system';
  const blocks: string[] = [];

  blocks.push(`-- Model generated by the MAST-web graphical visual editor (GMastEditor-style)
Model (
   Model_Name => ${safeModelName},
   Model_Date => ${modelDate});`);

  for (const processor of model.processors) {
    const procType = processor.type || 'Regular_Processor';
    const lines: string[] = [
      'Processing_Resource (',
      `   Type                   => ${procType},`,
      `   Name                   => ${processor.name.trim() || 'cpu_1'},`,
    ];
    if (procType === 'Fixed_Priority_Processor') {
      lines.push(
        `   Max_Priority           => ${fmtInt(processor.maxPriority, 1000)},`,
        `   Min_Priority           => ${fmtInt(processor.minPriority, 1)},`,
      );
      const implicitScheduler = model.schedulers.find(
        (scheduler) =>
          scheduler.implicit &&
          scheduler.hostProcessor.trim().toLowerCase() ===
            processor.name.trim().toLowerCase(),
      );
      if (implicitScheduler) {
        lines.push(
          `   Worst_Context_Switch   => ${fmtField(
            implicitScheduler.worstContextSwitch,
            0,
          )},`,
          `   Avg_Context_Switch     => ${fmtField(
            implicitScheduler.avgContextSwitch,
            0,
          )},`,
          `   Best_Context_Switch    => ${fmtField(
            implicitScheduler.bestContextSwitch,
            0,
          )},`,
        );
      }
    }
    lines.push(
      `   Max_Interrupt_Priority => ${fmtInt(processor.maxInterruptPriority, 32767)},`,
      `   Min_Interrupt_Priority => ${fmtInt(processor.minInterruptPriority, 1)},`,
      `   Worst_ISR_Switch       => ${fmtField(processor.worstIsrSwitch, 0)},`,
      `   Avg_ISR_Switch         => ${fmtField(processor.avgIsrSwitch, 0)},`,
      `   Best_ISR_Switch        => ${fmtField(processor.bestIsrSwitch, 0)},`,
      `   Speed_Factor           => ${fmtField(processor.speedFactor, 1)}${
        processor.systemTimer ? ',' : ');'
      }`,
    );
    if (processor.systemTimer) {
      const timerType = processor.systemTimer.type.trim() || 'Ticker';
      const periodValue = parseNumber(processor.systemTimer.period);
      const emitPeriod =
        timerType.toLowerCase() === 'ticker' ||
        (Number.isFinite(periodValue) && periodValue > 0);
      if (emitPeriod) {
        lines.push(
          '   System_Timer           =>',
          `      ( Type               => ${timerType},`,
          `        Worst_Overhead     => ${fmtField(processor.systemTimer.worstOverhead, 0)},`,
          `        Period             => ${fmtField(processor.systemTimer.period, 1)} ));`,
        );
      } else {
        lines.push(
          '   System_Timer           =>',
          `      ( Type               => ${timerType},`,
          `        Worst_Overhead     => ${fmtField(processor.systemTimer.worstOverhead, 0)} ));`,
        );
      }
    }
    blocks.push(lines.join('\n'));
  }

  for (const network of model.networks) {
    const name = network.name.trim() || 'network_1';
    if (network.type === 'Packet_Based_Network') {
      const lines = [
        'Processing_Resource (',
        '   Type                          => Packet_Based_Network,',
        `   Name                          => ${name},`,
        `   Transmission                  => ${network.transmission === 'FULL_DUPLEX' ? 'FULL_DUPLEX' : 'HALF_DUPLEX'},`,
        `   Throughput                    => ${fmtField(network.throughput, 100)},`,
        `   Max_Blocking                  => ${fmtField(network.maxBlocking, 0)},`,
        `   Max_Packet_Size               => ${fmtField(network.maxPacketSize, 10000)},`,
        `   Min_Packet_Size               => ${fmtField(network.minPacketSize, 8)},`,
      ];
      if ((network.maxPacketTransmissionTime ?? '').trim() !== '') {
        lines.push(
          `   Max_Packet_Transmission_Time  => ${fmtField(network.maxPacketTransmissionTime, 1)},`,
        );
      }
      if ((network.minPacketTransmissionTime ?? '').trim() !== '') {
        lines.push(
          `   Min_Packet_Transmission_Time  => ${fmtField(network.minPacketTransmissionTime, 1)},`,
        );
      }
      if ((network.drivers ?? []).length > 0) {
        lines.push(
          '   List_of_Drivers               =>',
          '      (',
          network.drivers
            .map((driver) => indentBlock(generateNetworkDriver(driver), 8))
            .join(',\n'),
          '      ),',
        );
      }
      lines.push(`   Speed_Factor                  => ${fmtField(network.speedFactor, 1)});`);
      blocks.push(lines.join('\n'));
      const schedulerName =
        network.schedulerName.trim() || `${name}_scheduler`;
      blocks.push(`Scheduler (
   Type            => Primary_Scheduler,
   Name            => ${schedulerName},
   Host            => ${name},
   Policy =>
      ( Type                     => FP_Packet_Based,
        Packet_Overhead_Max_Size => ${fmtField(network.packetOverheadMaxSize, 0)},
        Packet_Overhead_Avg_Size => ${fmtField(network.packetOverheadAvgSize, 0)},
        Packet_Overhead_Min_Size => ${fmtField(network.packetOverheadMinSize, 0)},
        Max_Priority             => ${fmtInt(network.maxPriority, 512)},
        Min_Priority             => ${fmtInt(network.minPriority, 1)}));`);
    } else {
      blocks.push(`Processing_Resource (
   Type                          => Fixed_Priority_Network,
   Name                          => ${name},
   Max_Priority                  => ${fmtInt(network.maxPriority, 512)},
   Min_Priority                  => ${fmtInt(network.minPriority, 1)},
   Packet_Worst_Overhead         => ${fmtField(network.packetWorstOverhead, 0)},
   Packet_Avg_Overhead           => ${fmtField(network.packetAvgOverhead, 0)},
   Packet_Best_Overhead          => ${fmtField(network.packetBestOverhead, 0)},
   Transmission                  => ${network.transmission === 'FULL_DUPLEX' ? 'FULL_DUPLEX' : 'HALF_DUPLEX'},
   Max_Blocking                  => ${fmtField(network.maxBlocking, 0)},
   Max_Packet_Transmission_Time  => ${fmtField(network.maxPacketTransmissionTime, 1)},
   Min_Packet_Transmission_Time  => ${fmtField(network.minPacketTransmissionTime, 1)},${network.drivers.length > 0 ? `
   List_of_Drivers               =>
      (
${network.drivers
  .map((driver) => indentBlock(generateNetworkDriver(driver), 8))
  .join(',\n')}
      ),` : ''}
   Speed_Factor                  => ${fmtField(network.speedFactor, 1)});`);
    }
  }

  for (const scheduler of model.schedulers) {
    if (scheduler.implicit) continue;
    const isSecondary =
      scheduler.type?.trim().toLowerCase() === 'secondary_scheduler';
    const schedulerType = isSecondary ? 'Secondary_Scheduler' : 'Primary_Scheduler';
    const relationLine = isSecondary
      ? `   Server          => ${scheduler.server ?? ''},`
      : `   Host            => ${scheduler.hostProcessor},`;
    if (scheduler.policy === 'edf') {
      blocks.push(`Scheduler (
   Type            => ${schedulerType},
   Name            => ${scheduler.name.trim() || 'scheduler'},
${relationLine}
   Policy =>
      ( Type                 => EDF,
        Worst_Context_Switch => ${fmtField(scheduler.worstContextSwitch, 0)},
        Avg_Context_Switch   => ${fmtField(scheduler.avgContextSwitch, 0)},
        Best_Context_Switch  => ${fmtField(scheduler.bestContextSwitch, 0)}));`);
    } else {
      blocks.push(`Scheduler (
   Type            => ${schedulerType},
   Name            => ${scheduler.name.trim() || 'scheduler'},
${relationLine}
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
    const lines: string[] = [
      'Scheduling_Server (',
      `   Type => ${server.type || 'Regular'},`,
      `   Name => ${name},`,
      '   Server_Sched_Parameters =>',
    ];
    const policyLines: string[] = [];
    if (server.policy === 'edf') {
      policyLines.push('( Type => EDF_Policy');
      if (server.deadline.trim() !== '') {
        policyLines[policyLines.length - 1] += ',';
        policyLines.push(`  Deadline => ${fmtField(server.deadline, 1)}`);
      }
      policyLines[policyLines.length - 1] += ',';
      policyLines.push(`  Preassigned => ${server.preassigned ? 'YES' : 'NO'} )`);
    } else if (server.policy === 'non_preemptible_fp') {
      policyLines.push(
        '( Type => Non_Preemptible_FP_Policy,',
        `  The_Priority => ${fmtInt(server.priority, 1)},`,
        `  Preassigned => ${server.preassigned ? 'YES' : 'NO'} )`,
      );
    } else if (server.policy === 'interrupt_fp') {
      policyLines.push(
        '( Type => Interrupt_FP_Policy,',
        `  The_Priority => ${fmtInt(server.priority, 1)} )`,
      );
    } else if (server.policy === 'polling') {
      policyLines.push(
        '( Type => Polling_Policy,',
        `  The_Priority => ${fmtInt(server.priority, 1)},`,
        `  Preassigned => ${server.preassigned ? 'YES' : 'NO'},`,
        `  Polling_Period => ${fmtField(server.pollingPeriod ?? '', 10)},`,
        `  Polling_Worst_Overhead => ${fmtField(server.pollingWorstOverhead ?? '', 0)},`,
        `  Polling_Avg_Overhead => ${fmtField(server.pollingAvgOverhead ?? '', 0)},`,
        `  Polling_Best_Overhead => ${fmtField(server.pollingBestOverhead ?? '', 0)} )`,
      );
    } else if (server.policy === 'sporadic_server') {
      policyLines.push(
        '( Type => Sporadic_Server_Policy,',
        `  Normal_Priority => ${fmtInt(server.normalPriority ?? server.priority, 1)},`,
        `  Preassigned => ${server.preassigned ? 'YES' : 'NO'},`,
        `  Background_Priority => ${fmtInt(server.backgroundPriority ?? '', 1)},`,
        `  Initial_Capacity => ${fmtField(server.initialCapacity ?? '', 1)},`,
        `  Replenishment_Period => ${fmtField(server.replenishmentPeriod ?? '', 10)},`,
        `  Max_Pending_Replenishments => ${fmtInt(server.maxPendingReplenishments ?? '', 1)} )`,
      );
    } else {
      policyLines.push(
        '( Type => Fixed_Priority_Policy,',
        `  The_Priority => ${fmtInt(server.priority, 1)},`,
        `  Preassigned => ${server.preassigned ? 'YES' : 'NO'} )`,
      );
    }
    lines.push(...policyLines.map((line) => `      ${line}`));
    lines[lines.length - 1] += ',';
    if (server.synchronizationType === 'SRP_Parameters') {
      lines.push(
        '   Synchronization_Parameters =>',
        '      ( Type => SRP_Parameters,',
        `        Preassigned => ${server.synchronizationPreassigned === false ? 'NO' : 'YES'} ),`,
      );
    }
    const scheduler = model.schedulers.find(
      (item) => item.name.toLowerCase() === server.scheduler.trim().toLowerCase(),
    );
    const network = model.networks.find(
      (item) =>
        item.name.toLowerCase() === server.scheduler.trim().toLowerCase() ||
        item.schedulerName.trim().toLowerCase() ===
          server.scheduler.trim().toLowerCase(),
    );
    if (network && network.type === 'Packet_Based_Network') {
      const networkSchedulerName =
        network.schedulerName.trim() || `${network.name.trim()}_scheduler`;
      lines.push(`   Scheduler => ${networkSchedulerName});`);
    } else if (
      scheduler?.implicit ||
      network ||
      (server.type || 'Regular').toLowerCase() === 'fixed_priority'
    ) {
      lines.push(`   Server_Processing_Resource => ${server.scheduler});`);
    } else {
      lines.push(`   Scheduler => ${server.scheduler});`);
    }
    blocks.push(lines.join('\n'));
  }

  for (const operation of model.operations) {
    const name = operation.name.trim() || 'operation';
    const overrideLine =
      operation.newSchedParametersType !== ''
        ? `   New_Sched_Parameters => ( Type => ${operation.newSchedParametersType}, The_Priority => ${fmtInt(operation.newSchedParametersPriority, 1)} ),`
        : null;
    if (operation.type === 'Simple') {
      const lines = [
        `Operation (`,
        `   Type => Simple,`,
        `   Name => ${name},`,
      ];
      if (overrideLine) lines.push(overrideLine);
      lines.push(
        `   Worst_Case_Execution_Time => ${fmtField(operation.worstExecution, 1)}`,
      );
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
      if (operationUsesExplicitMutexLists(operation)) {
        if (operation.sharedResourcesToLock.length > 0) {
          lines[lines.length - 1] += ',';
          lines.push(
            `   Shared_Resources_To_Lock => (${operation.sharedResourcesToLock.join(', ')})`,
          );
        }
        if (operation.sharedResourcesToUnlock.length > 0) {
          lines[lines.length - 1] += ',';
          lines.push(
            `   Shared_Resources_To_Unlock => (${operation.sharedResourcesToUnlock.join(', ')})`,
          );
        }
      } else if (operation.sharedResources.length > 0) {
        lines[lines.length - 1] += ',';
        lines.push(
          `   Shared_Resources_List => (${operation.sharedResources.join(', ')})`,
        );
      }
      lines[lines.length - 1] += ');';
      blocks.push(lines.join('\n'));
    } else if (operation.type === 'Message_Transmission') {
      const maxSize = fmtField(operation.maxMessageSize, 1);
      const avgSize =
        operation.avgMessageSize.trim() !== ''
          ? fmtField(operation.avgMessageSize, 1)
          : maxSize;
      const minSize =
        operation.minMessageSize.trim() !== ''
          ? fmtField(operation.minMessageSize, 0)
          : maxSize;
      const lines = [
        'Operation (',
        '   Type => Message_Transmission,',
        `   Name => ${name},`,
      ];
      if (overrideLine) lines.push(overrideLine);
      lines.push(
        `   Max_Message_Size => ${maxSize},`,
        `   Avg_Message_Size => ${avgSize},`,
        `   Min_Message_Size => ${minSize});`,
      );
      blocks.push(lines.join('\n'));
    } else if (operation.type === 'Enclosing') {
      const lines = [
        'Operation (',
        '   Type => Enclosing,',
        `   Name => ${name},`,
      ];
      if (overrideLine) lines.push(overrideLine);
      lines.push(
        `   Worst_Case_Execution_Time => ${fmtField(operation.worstExecution, 1)}`,
      );
      if (operation.avgExecution.trim() !== '') {
        lines[lines.length - 1] += ',';
        lines.push(`   Avg_Case_Execution_Time => ${fmtField(operation.avgExecution, 1)}`);
      }
      if (operation.bestExecution.trim() !== '') {
        lines[lines.length - 1] += ',';
        lines.push(`   Best_Case_Execution_Time => ${fmtField(operation.bestExecution, 0)}`);
      }
      if (operation.compositeOperations.length > 0) {
        lines[lines.length - 1] += ',';
        lines.push(`   Composite_Operation_List => (${operation.compositeOperations.join(', ')})`);
      }
      lines[lines.length - 1] += ');';
      blocks.push(lines.join('\n'));
    } else {
      const lines = [
        'Operation (',
        '   Type => Composite,',
        `   Name => ${name},`,
      ];
      if (overrideLine) lines.push(overrideLine);
      lines.push(
        `   Composite_Operation_List => (${operation.compositeOperations.join(', ')}));`,
      );
      blocks.push(lines.join('\n'));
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
      .map((handler) => generateEventHandler(handler))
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
