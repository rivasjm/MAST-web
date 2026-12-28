import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createDefaultVisualModel,
  createEmptyVisualModel,
  createVisualEventHandler,
  createVisualExternalEvent,
  createVisualInternalEvent,
  createVisualNetwork,
  createVisualNetworkDriver,
  createVisualOperation,
  createVisualProcessor,
  createVisualScheduler,
  createVisualServer,
  createVisualSharedResource,
  createVisualSimpleTimingRequirement,
  createVisualTransaction,
  type ExternalEventType,
  type ServerPolicy,
  type SharedResourceType,
  type VisualEventHandler,
  type VisualModel,
} from './mastModel';
import {
  addSimpleResource,
  addSimpleTask,
  projectSimpleTasks,
  renameSimpleResource,
  setSimpleSchedulerPolicy,
  updateSimpleTask,
} from './simpleTasks';
import {
  defaultTimelineHorizon,
  hyperperiodTimelineHorizon,
  MAX_TIMELINE_HORIZON,
  MAX_TIMELINE_SCROLL_WIDTH,
  simulateTimeline,
  simulateTimelineSystem,
  timelineZoomBounds,
  timelineZoomLevels,
} from './timeline';
import { parseMastToVisual } from './mastToVisual';
import { projectTimelineModel } from './timelineModel';
import { computeTimelineStats } from './timelineStats';

interface TaskSpec {
  name: string;
  wcet: string;
  period: string;
  deadline: string;
  priority?: string;
  schedulingDeadline?: string;
  sharedResources?: string[];
}

function buildModel(specs: TaskSpec[]): VisualModel {
  let model = createEmptyVisualModel();
  for (const spec of specs) {
    const added = addSimpleTask(model);
    model = updateSimpleTask(added.model, added.taskId, {
      name: spec.name,
      wcet: spec.wcet,
      period: spec.period,
      deadline: spec.deadline,
      priority: spec.priority ?? '1',
      schedulingDeadline: spec.schedulingDeadline ?? spec.deadline,
      sharedResources: spec.sharedResources ?? [],
    });
  }
  return model;
}

function flatSlices(
  result: ReturnType<typeof simulateTimeline>,
): Array<[string, number, number]> {
  return result.slices.map((slice) => [
    result.tasks[slice.taskIndex]?.name ?? '',
    Number(slice.start.toFixed(6)),
    Number(slice.end.toFixed(6)),
  ]);
}

describe('timeline simulator', () => {
  it('derives dynamic zoom bounds from horizon and viewport width', () => {
    const linear = timelineZoomBounds(5000, 900);
    expect(linear.minZoom).toBe(1);
    expect(linear.fitPixelsPerUnit * 5000).toBeCloseTo(900, 6);
    expect(linear.maxVisibleSpan).toBe(20);
    expect(linear.maxPixelsPerUnit * 20).toBeCloseTo(900, 6);
    expect(linear.maxZoom).toBeCloseTo(250, 6);

    const short = timelineZoomBounds(20, 900);
    expect(short.maxVisibleSpan).toBe(5);
    expect(short.maxZoom).toBeCloseTo(4, 6);
    expect(short.maxPixelsPerUnit * 5).toBeCloseTo(900, 6);

    const low = timelineZoomBounds(100, 900);
    expect(low.maxVisibleSpan).toBe(20);
    expect(low.maxZoom).toBeCloseTo(5, 6);

    const wide = timelineZoomBounds(5000, 2000);
    expect(wide.maxPixelsPerUnit * 5000).toBeLessThanOrEqual(
      MAX_TIMELINE_SCROLL_WIDTH + 1e-6,
    );

    expect(timelineZoomLevels(1)).toEqual([1]);
    expect(timelineZoomLevels(5).slice(0, 3)).toEqual([1, 1.25, 1.5]);
    expect(timelineZoomLevels(5).at(-1)).toBe(5);
  });

  it('computes a hyperperiod default horizon and falls back for huge LCMs', () => {
    const defaultProjection = projectSimpleTasks(createDefaultVisualModel());
    expect(defaultTimelineHorizon(defaultProjection)).toBe(100);

    const huge = buildModel([
      { name: 'a', wcet: '1', period: '7', deadline: '7' },
      { name: 'b', wcet: '1', period: '11', deadline: '11' },
      { name: 'c', wcet: '1', period: '13', deadline: '13' },
    ]);
    expect(defaultTimelineHorizon(projectSimpleTasks(huge))).toBe(26);
    expect(hyperperiodTimelineHorizon(projectSimpleTasks(huge))).toEqual({
      value: 1001,
      capped: false,
    });
    expect(
      hyperperiodTimelineHorizon(projectSimpleTasks(createEmptyVisualModel())),
    ).toBeNull();

    expect(MAX_TIMELINE_HORIZON).toBe(20000);
    const tooLarge = buildModel([
      { name: 'a', wcet: '1', period: '101', deadline: '101' },
      { name: 'b', wcet: '1', period: '103', deadline: '103' },
      { name: 'c', wcet: '1', period: '107', deadline: '107' },
    ]);
    expect(
      hyperperiodTimelineHorizon(projectSimpleTasks(tooLarge)),
    ).toEqual({ value: MAX_TIMELINE_HORIZON, capped: true });
  });

  it('simulates fixed-priority preemption deterministically', () => {
    const model = buildModel([
      { name: 'high', wcet: '2', period: '4', deadline: '4', priority: '2' },
      { name: 'low', wcet: '3', period: '8', deadline: '8', priority: '1' },
    ]);
    const projection = projectSimpleTasks(model);
    expect(projection.eligible).toBe(true);
    const result = simulateTimeline(projection, 'fixed_priority', 8);
    expect(result.jobs).toHaveLength(3);
    expect(flatSlices(result)).toEqual([
      ['high', 0, 2],
      ['low', 2, 4],
      ['high', 4, 6],
      ['low', 6, 7],
    ]);
    expect(result.finishCount).toBe(3);
    expect(result.jobs.every((job) => !job.missed)).toBe(true);
    expect(result.truncated).toBe(false);
  });

  it('uses the EDF scheduling deadline to order jobs', () => {
    let model = buildModel([
      { name: 'first', wcet: '2', period: '10', deadline: '10' },
      { name: 'second', wcet: '2', period: '10', deadline: '10' },
    ]);
    model = setSimpleSchedulerPolicy(model, 'edf');
    const tasks = projectSimpleTasks(model).tasks;
    model = updateSimpleTask(model, tasks[0].id, {
      schedulingDeadline: '50',
    });
    model = updateSimpleTask(model, tasks[1].id, {
      schedulingDeadline: '5',
    });
    const projection = projectSimpleTasks(model);
    expect(projection.eligible).toBe(true);
    const result = simulateTimeline(projection, 'edf', 10);
    expect(result.jobs).toHaveLength(2);
    // "second" releases after "first" in model order but has an earlier
    // EDF scheduling deadline, so it must execute first.
    expect(flatSlices(result)).toEqual([
      ['second', 0, 2],
      ['first', 2, 4],
    ]);
  });

  it('implements immediate-ceiling resource locking and blocking', () => {
    let model = buildModel([
      { name: 'high', wcet: '1', period: '4', deadline: '4', priority: '2' },
      { name: 'low', wcet: '5', period: '6', deadline: '6', priority: '1' },
    ]);
    const resource = addSimpleResource(model);
    model = renameSimpleResource(resource.model, resource.resourceId, 'bus');
    const tasks = projectSimpleTasks(model).tasks;
    model = updateSimpleTask(model, tasks[0].id, {
      sharedResources: [resource.resourceId],
    });
    model = updateSimpleTask(model, tasks[1].id, {
      sharedResources: [resource.resourceId],
    });
    const projection = projectSimpleTasks(model);
    expect(projection.eligible).toBe(true);
    const result = simulateTimeline(projection, 'fixed_priority', 8);
    // high(0) locks and releases the bus at t=1. low also needs the bus, so it
    // locks it from t=1. When high releases again at t=4 it is blocked by the
    // immediate ceiling / held resource until low finishes at t=6.
    expect(flatSlices(result)).toEqual([
      ['high', 0, 1],
      ['low', 1, 6],
      ['high', 6, 7],
      ['low', 7, 8],
    ]);
    expect(result.slices[1].resources).toEqual(['bus']);
    expect(result.jobs[0].missed).toBe(false);
    expect(result.jobs[1].missed).toBe(false);
  });

  it('marks jobs that overrun their deadline', () => {
    const model = buildModel([
      { name: 'overloaded', wcet: '5', period: '4', deadline: '4', priority: '1' },
    ]);
    const projection = projectSimpleTasks(model);
    const result = simulateTimeline(projection, 'fixed_priority', 6);
    expect(result.jobs).toHaveLength(2);
    expect(result.jobs[0]).toMatchObject({
      release: 0,
      deadline: 4,
      finish: 5,
      missed: true,
    });
    expect(flatSlices(result)[0]).toEqual(['overloaded', 0, 5]);
  });

  it('returns an empty timeline when the saved model has no tasks', () => {
    const projection = projectSimpleTasks(createEmptyVisualModel());
    const result = simulateTimeline(projection, 'fixed_priority', 100);
    expect(result.jobs).toEqual([]);
    expect(result.slices).toEqual([]);
    expect(result.tasks).toEqual([]);
    expect(result.horizon).toBe(100);
  });
});

interface GeneralTaskSpec {
  name: string;
  processor: string;
  wcet: string;
  period?: string;
  minInterarrival?: string;
  deadline: string;
  phase?: string;
  jitter?: string;
  boundInterval?: string;
  maxArrivals?: string;
  avgInterarrival?: string;
  priority?: string;
  schedulingDeadline?: string;
  resources?: string[];
  eventType?: ExternalEventType;
  serverPolicy?: ServerPolicy;
  pollingPeriod?: string;
  pollingWorstOverhead?: string;
  normalPriority?: string;
  backgroundPriority?: string;
  initialCapacity?: string;
  replenishmentPeriod?: string;
  maxPendingReplenishments?: string;
  interruptPriority?: string;
  operationType?: 'Simple' | 'Composite' | 'Enclosing';
}

interface GeneralModelSpec {
  processors: Array<{
    name: string;
    policy?: 'fixed_priority' | 'edf';
    speedFactor?: string;
    worstContextSwitch?: string;
    avgContextSwitch?: string;
    bestContextSwitch?: string;
    worstIsrSwitch?: string;
    avgIsrSwitch?: string;
    bestIsrSwitch?: string;
    systemTimer?: { type: string; worstOverhead: string; period: string };
  }>;
  resources?: Array<{ name: string; type: SharedResourceType }>;
  tasks: GeneralTaskSpec[];
}

function buildGeneralModel(spec: GeneralModelSpec): VisualModel {
  let model: VisualModel = {
    ...createEmptyVisualModel(),
    processors: spec.processors.map((processor) =>
      createVisualProcessor({
        name: processor.name,
        speedFactor: processor.speedFactor ?? '1.00',
        ...(processor.worstIsrSwitch !== undefined
          ? { worstIsrSwitch: processor.worstIsrSwitch }
          : {}),
        ...(processor.avgIsrSwitch !== undefined
          ? { avgIsrSwitch: processor.avgIsrSwitch }
          : {}),
        ...(processor.bestIsrSwitch !== undefined
          ? { bestIsrSwitch: processor.bestIsrSwitch }
          : {}),
        ...(processor.systemTimer
          ? { systemTimer: processor.systemTimer }
          : {}),
      }),
    ),
    schedulers: spec.processors.map((processor) =>
      createVisualScheduler(processor.name, {
        name: `sched_${processor.name}`,
        hostProcessor: processor.name,
        policy: processor.policy ?? 'fixed_priority',
        ...(processor.worstContextSwitch !== undefined
          ? { worstContextSwitch: processor.worstContextSwitch }
          : {}),
        ...(processor.avgContextSwitch !== undefined
          ? { avgContextSwitch: processor.avgContextSwitch }
          : {}),
        ...(processor.bestContextSwitch !== undefined
          ? { bestContextSwitch: processor.bestContextSwitch }
          : {}),
      }),
    ),
    sharedResources: (spec.resources ?? []).map((resource) =>
      createVisualSharedResource({ name: resource.name, type: resource.type }),
    ),
  };
  for (const task of spec.tasks) {
    const scheduler = model.schedulers.find(
      (item) => item.hostProcessor === task.processor,
    );
    if (!scheduler) throw new Error(`Missing processor ${task.processor}`);
    const schedulerPolicy = scheduler.policy;
    const serverName = `${task.name}_server`;
    const operationName = `${task.name}_op`;
    const externalName = `e_${task.name}`;
    const internalName = `o_${task.name}`;
    const serverPolicy =
      task.serverPolicy ??
      (schedulerPolicy === 'edf' ? 'edf' : 'fixed_priority');
    const external = createVisualExternalEvent(externalName, {
      type: task.eventType ?? 'Periodic',
      period: task.period ?? task.minInterarrival ?? '10.00',
      minInterarrival: task.minInterarrival ?? task.period ?? '10.00',
      avgInterarrival: task.avgInterarrival ?? task.period ?? '10.00',
      boundInterval: task.boundInterval ?? task.period ?? '10.00',
      maxArrivals: task.maxArrivals ?? '1',
      maxJitter: task.jitter ?? '0.00',
      phase: task.phase ?? '0.00',
    });
    const internal = createVisualInternalEvent(internalName, {
      deadline: task.deadline,
      timingType: 'Hard_Global_Deadline',
      referencedEvent: externalName,
    });
    const operation = createVisualOperation({
      name: operationName,
      type: task.operationType ?? 'Simple',
      worstExecution: task.wcet,
      sharedResources: task.resources ?? [],
    });
    const server = createVisualServer(scheduler.name, {
      name: serverName,
      policy: serverPolicy,
      priority:
        serverPolicy === 'interrupt_fp'
          ? task.interruptPriority ?? task.priority ?? '101'
          : task.priority ?? '1',
      deadline: task.schedulingDeadline ?? task.deadline,
      preassigned: true,
      ...(task.pollingPeriod !== undefined
        ? { pollingPeriod: task.pollingPeriod }
        : {}),
      ...(task.pollingWorstOverhead !== undefined
        ? { pollingWorstOverhead: task.pollingWorstOverhead }
        : {}),
      ...(task.normalPriority !== undefined
        ? { normalPriority: task.normalPriority }
        : {}),
      ...(task.backgroundPriority !== undefined
        ? { backgroundPriority: task.backgroundPriority }
        : {}),
      ...(task.initialCapacity !== undefined
        ? { initialCapacity: task.initialCapacity }
        : {}),
      ...(task.replenishmentPeriod !== undefined
        ? { replenishmentPeriod: task.replenishmentPeriod }
        : {}),
      ...(task.maxPendingReplenishments !== undefined
        ? { maxPendingReplenishments: task.maxPendingReplenishments }
        : {}),
    });
    const handler = createVisualEventHandler({
      type: 'Activity',
      inputEvent: externalName,
      outputEvent: internalName,
      operation: operationName,
      server: serverName,
    });
    const transaction = createVisualTransaction(task.name, {
      externalEvents: [external],
      internalEvents: [internal],
      handlers: [handler],
    });
    model = {
      ...model,
      servers: [...model.servers, server],
      operations: [...model.operations, operation],
      transactions: [...model.transactions, transaction],
    };
  }
  return model;
}


interface HandlerModelSpec {
  period?: string;
  deadline?: string;
  internalEvents: Array<{
    name: string;
    deadline?: string;
    referencedEvent?: string;
  }>;
  operations: Record<string, string>;
  servers: Array<{ name: string; priority?: string; deadline?: string }>;
  handlers: Array<Partial<VisualEventHandler>>;
}

function buildHandlerModel(spec: HandlerModelSpec): VisualModel {
  const period = spec.period ?? '20';
  const base = buildGeneralModel({
    processors: [{ name: 'cpu', policy: 'fixed_priority' }],
    tasks: [],
  });
  const scheduler = base.schedulers[0];
  const external = createVisualExternalEvent('e', {
    type: 'Periodic',
    period,
    phase: '0',
    maxJitter: '0',
  });
  const internalEvents = spec.internalEvents.map((event) =>
    createVisualInternalEvent(event.name, {
      timingType: event.deadline ? 'Hard_Global_Deadline' : '',
      deadline: event.deadline ?? '',
      referencedEvent: event.referencedEvent ?? (event.deadline ? 'e' : ''),
    }),
  );
  const operations = Object.entries(spec.operations).map(([name, wcet]) =>
    createVisualOperation({ name, worstExecution: wcet }),
  );
  const servers = spec.servers.map((server) =>
    createVisualServer(scheduler.name, {
      name: server.name,
      priority: server.priority ?? '1',
      deadline: server.deadline ?? period,
    }),
  );
  const handlers = spec.handlers.map((handler) =>
    createVisualEventHandler({
      ...handler,
      inputEvent: handler.inputEvent ?? 'e',
      outputEvent: handler.outputEvent ?? '',
    }),
  );
  return {
    ...base,
    servers,
    operations,
    transactions: [
      createVisualTransaction('tr', {
        externalEvents: [external],
        internalEvents,
        handlers,
      }),
    ],
  };
}

describe('general timeline model and simulator', () => {
  it('simulates multiple processors independently with mixed policies', () => {
    const model = buildGeneralModel({
      processors: [
        { name: 'cpu_1', policy: 'fixed_priority' },
        { name: 'cpu_2', policy: 'edf' },
      ],
      tasks: [
        {
          name: 'fp_high',
          processor: 'cpu_1',
          wcet: '1',
          period: '2',
          deadline: '2',
          priority: '2',
        },
        {
          name: 'fp_low',
          processor: 'cpu_1',
          wcet: '1',
          period: '4',
          deadline: '4',
          priority: '1',
        },
        {
          name: 'edf_task',
          processor: 'cpu_2',
          wcet: '1.5',
          period: '3',
          deadline: '3',
          schedulingDeadline: '3',
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    expect(projection.reasons).toEqual([]);
    expect(projection.processors).toHaveLength(2);
    const result = simulateTimelineSystem(projection, 6);
    expect(result.mixedPolicies).toBe(true);
    expect(result.processors.map((processor) => processor.name)).toEqual([
      'cpu_1',
      'cpu_2',
    ]);
    expect(result.slices.map((slice) => slice.processorIndex)).toContain(1);
    expect(
      result.slices
        .filter(
          (slice) => result.tasks[slice.taskIndex].name === 'fp_high',
        )
        .map((slice) => [slice.start, slice.end]),
    ).toEqual([
      [0, 1],
      [2, 3],
      [4, 5],
    ]);
    expect(
      result.slices
        .filter(
          (slice) => result.tasks[slice.taskIndex].name === 'fp_low',
        )
        .map((slice) => [slice.start, slice.end]),
    ).toEqual([
      [1, 2],
      [5, 6],
    ]);
    expect(
      result.slices
        .filter((slice) => result.tasks[slice.taskIndex].name === 'edf_task')
        .map((slice) => [slice.start, slice.end]),
    ).toEqual([
      [0, 1.5],
      [3, 4.5],
    ]);
    const stats = computeTimelineStats(result);
    expect(stats.processors).toHaveLength(2);
    expect(stats.processors[0]).toMatchObject({
      name: 'cpu_1',
      busy: 5,
      jobs: 5,
    });
    expect(stats.processors[1]).toMatchObject({
      name: 'cpu_2',
      busy: 3,
      jobs: 2,
    });
    expect(stats.processor.busy).toBe(8);
    expect(stats.processor.busyPercent).toBeCloseTo(66.6667, 3);
  });

  it('simulates sporadic minimum interarrival and periodic phase', () => {
    const model = buildGeneralModel({
      processors: [{ name: 'cpu', policy: 'fixed_priority' }],
      tasks: [
        {
          name: 'sporadic',
          processor: 'cpu',
          eventType: 'Sporadic',
          minInterarrival: '5',
          wcet: '1',
          deadline: '5',
          priority: '2',
        },
        {
          name: 'phased',
          processor: 'cpu',
          period: '10',
          phase: '3',
          wcet: '1',
          deadline: '10',
          priority: '1',
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    expect(projection.tasks[0].eventKind).toBe('sporadic');
    expect(projection.tasks[1].phase).toBe(3);
    const result = simulateTimelineSystem(projection, 12);
    const releases = Object.fromEntries(
      result.tasks.map((task) => [
        task.name,
        result.jobs
          .filter((job) => job.taskName === task.name)
          .map((job) => job.release),
      ]),
    );
    expect(releases.sporadic).toEqual([0, 5, 10]);
    expect(releases.phased).toEqual([3]);
    expect(flatSlices(result)).toEqual([
      ['sporadic', 0, 1],
      ['phased', 3, 4],
      ['sporadic', 5, 6],
      ['sporadic', 10, 11],
    ]);
  });

  it('does not preempt a running Non_Preemptible_FP server', () => {
    const model = buildGeneralModel({
      processors: [{ name: 'cpu', policy: 'fixed_priority' }],
      tasks: [
        {
          name: 'low_np',
          processor: 'cpu',
          wcet: '6',
          period: '20',
          deadline: '20',
          priority: '1',
          serverPolicy: 'non_preemptible_fp',
        },
        {
          name: 'high',
          processor: 'cpu',
          wcet: '1',
          period: '3',
          phase: '1',
          deadline: '2',
          priority: '2',
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    const result = simulateTimelineSystem(projection, 10);
    expect(flatSlices(result)).toEqual([
      ['low_np', 0, 6],
      ['high', 6, 7],
      ['high', 7, 8],
      ['high', 8, 9],
    ]);
    expect(result.jobs[1]).toMatchObject({ taskName: 'high', release: 1 });
  });

  it('keeps a Simple operation lock held across handlers until a later unlock operation', () => {
    const base = buildGeneralModel({
      processors: [{ name: 'cpu', policy: 'fixed_priority' }],
      resources: [{ name: 'bus', type: 'Immediate_Ceiling_Resource' }],
      tasks: [],
    });
    const scheduler = base.schedulers[0];
    const external = createVisualExternalEvent('e', {
      type: 'Periodic',
      period: '20',
      phase: '0',
      maxJitter: '0',
    });
    const internal = createVisualInternalEvent('i1', {
      timingType: '',
      deadline: '',
    });
    const output = createVisualInternalEvent('o', {
      timingType: 'Hard_Global_Deadline',
      deadline: '20',
      referencedEvent: 'e',
    });
    const lockOp = createVisualOperation({
      name: 'lock_op',
      worstExecution: '3',
      sharedResources: [],
      sharedResourcesToLock: ['bus'],
      sharedResourcesToUnlock: [],
    });
    const unlockOp = createVisualOperation({
      name: 'unlock_op',
      worstExecution: '3',
      sharedResources: [],
      sharedResourcesToLock: [],
      sharedResourcesToUnlock: ['bus'],
    });
    const highOp = createVisualOperation({
      name: 'high_op',
      worstExecution: '1',
      sharedResources: ['bus'],
    });
    const lowServer = createVisualServer(scheduler.name, {
      name: 'low_server',
      priority: '1',
      deadline: '20',
    });
    const highServer = createVisualServer(scheduler.name, {
      name: 'high_server',
      priority: '2',
      deadline: '20',
    });
    const highExternal = createVisualExternalEvent('eh', {
      type: 'Periodic',
      period: '20',
      phase: '4',
      maxJitter: '0',
    });
    const highInternal = createVisualInternalEvent('oh', {
      timingType: 'Hard_Global_Deadline',
      deadline: '20',
      referencedEvent: 'eh',
    });
    const model: VisualModel = {
      ...base,
      servers: [lowServer, highServer],
      operations: [lockOp, unlockOp, highOp],
      transactions: [
        createVisualTransaction('low', {
          externalEvents: [external],
          internalEvents: [internal, output],
          handlers: [
            createVisualEventHandler({
              type: 'Activity',
              inputEvent: 'e',
              outputEvent: 'i1',
              operation: 'lock_op',
              server: 'low_server',
            }),
            createVisualEventHandler({
              type: 'Activity',
              inputEvent: 'i1',
              outputEvent: 'o',
              operation: 'unlock_op',
              server: 'low_server',
            }),
          ],
        }),
        createVisualTransaction('high', {
          externalEvents: [highExternal],
          internalEvents: [highInternal],
          handlers: [
            createVisualEventHandler({
              type: 'Activity',
              inputEvent: 'eh',
              outputEvent: 'oh',
              operation: 'high_op',
              server: 'high_server',
            }),
          ],
        }),
      ],
    };
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    expect(projection.reasons).toEqual([]);
    const result = simulateTimelineSystem(projection, 10);
    expect(flatSlices(result)).toEqual([
      ['low.lock_op', 0, 3],
      ['low.unlock_op', 3, 6],
      ['high', 6, 7],
    ]);
  });

  it('implements priority inheritance blocking without medium-priority preemption', () => {
    const model = buildGeneralModel({
      processors: [{ name: 'cpu', policy: 'fixed_priority' }],
      resources: [{ name: 'R', type: 'Priority_Inheritance_Resource' }],
      tasks: [
        {
          name: 'low',
          processor: 'cpu',
          wcet: '6',
          period: '20',
          deadline: '20',
          priority: '1',
          resources: ['R'],
        },
        {
          name: 'medium',
          processor: 'cpu',
          wcet: '2',
          period: '20',
          phase: '2',
          deadline: '20',
          priority: '2',
        },
        {
          name: 'high',
          processor: 'cpu',
          wcet: '1',
          period: '20',
          phase: '1',
          deadline: '20',
          priority: '3',
          resources: ['R'],
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    const result = simulateTimelineSystem(projection, 10);
    expect(flatSlices(result)).toEqual([
      ['low', 0, 6],
      ['high', 6, 7],
      ['medium', 7, 9],
    ]);
    expect(result.jobs.every((job) => !job.missed)).toBe(true);
  });

  it('simulates Bursty events as Max_Arrivals simultaneous releases per Bound_Interval', () => {
    const model = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'bursty',
          processor: 'cpu',
          wcet: '1',
          period: '10',
          boundInterval: '10',
          maxArrivals: '3',
          avgInterarrival: '10',
          deadline: '10',
          priority: '1',
          eventType: 'Bursty',
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    expect(projection.reasons).toEqual([]);
    expect(projection.tasks[0]).toMatchObject({
      eventKind: 'bursty',
      period: '10',
      burstCount: 3,
    });
    expect(projection.transactions?.[0]).toMatchObject({
      eventKind: 'bursty',
      burstCount: 3,
    });
    expect(hyperperiodTimelineHorizon(projection)).toMatchObject({ value: 10 });
    const result = simulateTimelineSystem(projection, 20);
    const releases = result.jobs.map((job) => [job.release, job.deadline]);
    expect(releases).toEqual([
      [0, 10],
      [0, 10],
      [0, 10],
      [10, 20],
      [10, 20],
      [10, 20],
    ]);
    expect(result.tasks[0].burstCount).toBe(3);
    expect(result.transactions?.[0].burstCount).toBe(3);
    // Clustered burst executions occupy [0,3] and [10,13].
    expect(flatSlices(result)).toEqual([
      ['bursty', 0, 1],
      ['bursty', 1, 2],
      ['bursty', 2, 3],
      ['bursty', 10, 11],
      ['bursty', 11, 12],
      ['bursty', 12, 13],
    ]);
    expect(result.transactionJobs).toHaveLength(6);
  });

  it('simulates Unbounded events with the deterministic Avg_Interarrival stream convention', () => {
    const model = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'aperiodic',
          processor: 'cpu',
          wcet: '2',
          period: '5',
          avgInterarrival: '5',
          deadline: '5',
          priority: '1',
          eventType: 'Unbounded',
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    expect(projection.reasons).toEqual([]);
    expect(projection.tasks[0]).toMatchObject({
      eventKind: 'unbounded',
      period: '5',
    });
    const result = simulateTimelineSystem(projection, 14);
    expect(
      result.jobs.map((job) => [job.release, job.deadline]),
    ).toEqual([
      [0, 5],
      [5, 10],
      [10, 15],
    ]);
    expect(flatSlices(result)).toEqual([
      ['aperiodic', 0, 2],
      ['aperiodic', 5, 7],
      ['aperiodic', 10, 12],
    ]);
  });

  it('simulates Polling servers with poll-instant releases', () => {
    const model = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'polled',
          processor: 'cpu',
          wcet: '1',
          period: '10',
          deadline: '10',
          priority: '2',
          serverPolicy: 'polling',
          pollingPeriod: '6',
          pollingWorstOverhead: '0',
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    expect(projection.reasons).toEqual([]);
    expect(projection.tasks[0]).toMatchObject({
      serverPolicy: 'polling',
      pollingPeriod: 6,
      pollingWorstOverhead: 0,
    });
    const result = simulateTimelineSystem(projection, 13);
    // Release at t=0 runs immediately; release at t=10 waits for the poll at t=12.
    expect(flatSlices(result)).toEqual([
      ['polled', 0, 1],
      ['polled', 12, 13],
    ]);
    expect(result.jobs.map((job) => [job.release, job.finish])).toEqual([
      [0, 1],
      [10, 13],
    ]);
  });

  it('only dispatches polling jobs at poll instants and charges worst polling overhead even when idle', () => {
    const model = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'polled',
          processor: 'cpu',
          wcet: '2',
          period: '10',
          deadline: '20',
          priority: '2',
          serverPolicy: 'polling',
          pollingPeriod: '4',
          pollingWorstOverhead: '1',
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    const result = simulateTimelineSystem(projection, 13);
    // Poll instants at t=0,4,8,12 each charge 1 unit of worst overhead, even
    // though the only polling-server job finishes at t=3.
    expect(result.overheadSlices?.map((slice) => [slice.kind, slice.start, slice.end])).toEqual([
      ['polling', 0, 1],
      ['polling', 4, 5],
      ['polling', 8, 9],
      ['polling', 12, 13],
    ]);
    expect(result.overheadSlices?.[0]).toMatchObject({
      label: 'Polling polled_server',
      serverName: 'polled_server',
    });
    expect(flatSlices(result)).toEqual([['polled', 1, 3]]);
    expect(result.jobs[0]).toMatchObject({
      release: 0,
      finish: 3,
      missed: false,
    });

    const delayedModel = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'polled',
          processor: 'cpu',
          wcet: '1',
          period: '10',
          deadline: '20',
          priority: '2',
          serverPolicy: 'polling',
          pollingPeriod: '6',
          pollingWorstOverhead: '0',
        },
      ],
    });
    const delayed = simulateTimelineSystem(
      projectTimelineModel(delayedModel),
      13,
    );
    // Release at 10 waits until the next poll instant at 12.
    expect(
      delayed.jobs.map((job) => [job.release, job.finish]),
    ).toEqual([
      [0, 1],
      [10, 13],
    ]);
  });

  it('implements Sporadic Server capacity, background priority and replenishment', () => {
    const model = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'ss',
          processor: 'cpu',
          wcet: '4',
          period: '20',
          deadline: '20',
          priority: '3',
          serverPolicy: 'sporadic_server',
          normalPriority: '3',
          backgroundPriority: '1',
          initialCapacity: '2',
          replenishmentPeriod: '6',
          maxPendingReplenishments: '1',
        },
        {
          name: 'peer',
          processor: 'cpu',
          wcet: '3',
          period: '20',
          phase: '2',
          deadline: '20',
          priority: '2',
        },
        {
          name: 'guard',
          processor: 'cpu',
          wcet: '1',
          period: '20',
          phase: '5',
          deadline: '20',
          priority: '2',
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    expect(projection.reasons).toEqual([]);
    expect(projection.tasks[0]).toMatchObject({
      serverPolicy: 'sporadic_server',
      sporadicNormalPriority: 3,
      sporadicBackgroundPriority: 1,
      sporadicInitialCapacity: 2,
      sporadicReplenishmentPeriod: 6,
      sporadicMaxPendingReplenishments: 1,
    });
    const result = simulateTimelineSystem(projection, 20);
    // ss consumes its 2-unit budget at 0..2, drops to background priority 1.
    // peer (priority 2) runs 2..5, replenishment at t=6 restores budget and
    // ss resumes at normal priority 3 for its remaining 2 units.
    expect(flatSlices(result)).toEqual([
      ['ss', 0, 2],
      ['peer', 2, 5],
      ['guard', 5, 6],
      ['ss', 6, 8],
    ]);
    expect(result.jobs.find((job) => job.taskName === 'ss')).toMatchObject({
      release: 0,
      finish: 8,
      missed: false,
    });
  });

  it('schedules Interrupt_FP servers above application tasks and preempts non-preemptive jobs', () => {
    const model = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'low_np',
          processor: 'cpu',
          wcet: '6',
          period: '20',
          deadline: '20',
          priority: '1',
          serverPolicy: 'non_preemptible_fp',
        },
        {
          name: 'high_app',
          processor: 'cpu',
          wcet: '1',
          period: '20',
          phase: '3',
          deadline: '20',
          priority: '2',
        },
        {
          name: 'isr_low',
          processor: 'cpu',
          wcet: '2',
          period: '20',
          phase: '1',
          deadline: '20',
          priority: '101',
          serverPolicy: 'interrupt_fp',
          interruptPriority: '101',
        },
        {
          name: 'isr_high',
          processor: 'cpu',
          wcet: '2',
          period: '20',
          phase: '2',
          deadline: '20',
          priority: '105',
          serverPolicy: 'interrupt_fp',
          interruptPriority: '105',
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    expect(projection.reasons).toEqual([]);
    expect(projection.tasks[2]).toMatchObject({
      serverPolicy: 'interrupt_fp',
      interruptPriority: 101,
    });
    const result = simulateTimelineSystem(projection, 20);
    expect(flatSlices(result)).toEqual([
      ['low_np', 0, 1],
      ['isr_low', 1, 2],
      ['isr_high', 2, 4],
      ['isr_low', 4, 5],
      ['low_np', 5, 10],
      ['high_app', 10, 11],
    ]);
  });

  it('simulates explicit Shared_Resources_To_Lock/Unlock critical sections', () => {
    const base = buildGeneralModel({
      processors: [{ name: 'cpu', policy: 'fixed_priority' }],
      resources: [{ name: 'bus', type: 'Immediate_Ceiling_Resource' }],
      tasks: [
        {
          name: 'high',
          processor: 'cpu',
          wcet: '1',
          period: '4',
          deadline: '4',
          priority: '2',
          resources: ['bus'],
        },
        {
          name: 'low',
          processor: 'cpu',
          wcet: '5',
          period: '6',
          deadline: '6',
          priority: '1',
          resources: ['bus'],
        },
      ],
    });
    const explicitModel: VisualModel = {
      ...base,
      operations: base.operations.map((operation) => ({
        ...operation,
        sharedResources: [],
        sharedResourcesToLock: operation.name === 'high_op' ? ['bus'] : [],
        sharedResourcesToUnlock: operation.name === 'high_op' ? ['bus'] : [],
      })),
    };
    // low also locks/unlocks the bus explicitly.
    explicitModel.operations = explicitModel.operations.map((operation) =>
      operation.name === 'low_op'
        ? {
            ...operation,
            sharedResourcesToLock: ['bus'],
            sharedResourcesToUnlock: ['bus'],
          }
        : operation,
    );
    const projection = projectTimelineModel(explicitModel);
    expect(projection.eligible).toBe(true);
    expect(projection.reasons).toEqual([]);
    expect(projection.tasks[0]).toMatchObject({
      resourceIds: expect.any(Array),
      lockResourceIds: expect.any(Array),
      unlockResourceIds: expect.any(Array),
      lockResourceNames: ['bus'],
      unlockResourceNames: ['bus'],
    });
    expect(projection.tasks[0].lockResourceIds).toHaveLength(1);
    expect(projection.tasks[0].resourceNames).toEqual(['bus']);
    const result = simulateTimelineSystem(projection, 8);
    expect(flatSlices(result)).toEqual([
      ['high', 0, 1],
      ['low', 1, 6],
      ['high', 6, 7],
      ['low', 7, 8],
    ]);
  });

  it('charges worst-case scheduler context switch, ISR switch and ticker overheads', () => {
    const contextModel = buildGeneralModel({
      processors: [
        {
          name: 'cpu',
          worstContextSwitch: '1',
          avgContextSwitch: '0.5',
          bestContextSwitch: '0.2',
        },
      ],
      tasks: [
        {
          name: 'task',
          processor: 'cpu',
          wcet: '2',
          period: '20',
          deadline: '20',
          priority: '1',
        },
      ],
    });
    const contextProjection = projectTimelineModel(contextModel);
    expect(contextProjection.eligible).toBe(true);
    expect(contextProjection.processors[0].contextSwitch).toEqual({
      worst: 1,
      avg: 0.5,
      best: 0.2,
    });
    const contextResult = simulateTimelineSystem(contextProjection, 6);
    expect(flatSlices(contextResult)).toEqual([['task', 1, 3]]);
    expect(
      contextResult.overheadSlices?.map((slice) => [
        slice.kind,
        slice.start,
        slice.end,
        slice.amount,
        slice.taskId,
      ]),
    ).toEqual([['context_switch', 0, 1, 1, contextProjection.tasks[0].id]]);
    expect(contextResult.overheadSlices?.[0].label).toBe('Context switch task');
    expect(contextResult.jobs[0]).toMatchObject({ release: 0, finish: 3 });

    const isrModel = buildGeneralModel({
      processors: [
        {
          name: 'cpu',
          worstIsrSwitch: '2',
          avgIsrSwitch: '1',
          bestIsrSwitch: '0.5',
        },
      ],
      tasks: [
        {
          name: 'task',
          processor: 'cpu',
          wcet: '6',
          period: '20',
          deadline: '20',
          priority: '1',
        },
        {
          name: 'isr',
          processor: 'cpu',
          wcet: '1',
          period: '20',
          phase: '4',
          deadline: '20',
          priority: '101',
          serverPolicy: 'interrupt_fp',
          interruptPriority: '101',
        },
      ],
    });
    const isrProjection = projectTimelineModel(isrModel);
    expect(isrProjection.eligible).toBe(true);
    expect(isrProjection.processors[0].isrSwitch).toEqual({
      worst: 2,
      avg: 1,
      best: 0.5,
    });
    const isrResult = simulateTimelineSystem(isrProjection, 12);
    expect(flatSlices(isrResult)).toEqual([
      ['task', 0, 4],
      ['isr', 6, 7],
      ['task', 7, 9],
    ]);
    expect(
      isrResult.overheadSlices?.map((slice) => [
        slice.kind,
        slice.start,
        slice.end,
      ]),
    ).toEqual([['isr_switch', 4, 6]]);
    expect(isrResult.overheadSlices?.[0].label).toBe('ISR switch isr');

    const tickerModel = buildGeneralModel({
      processors: [
        {
          name: 'cpu',
          speedFactor: '2',
          systemTimer: { type: 'Ticker', worstOverhead: '4', period: '5' },
        },
      ],
      tasks: [
        {
          name: 'task',
          processor: 'cpu',
          wcet: '2',
          period: '20',
          phase: '1',
          deadline: '20',
          priority: '1',
        },
      ],
    });
    const tickerProjection = projectTimelineModel(tickerModel);
    expect(tickerProjection.eligible).toBe(true);
    expect(tickerProjection.processors[0].systemTimer).toEqual({
      type: 'Ticker',
      worstOverhead: 4,
      period: 5,
    });
    const tickerResult = simulateTimelineSystem(tickerProjection, 12);
    // Speed factor 2 turns Worst_Overhead 4 into 2 wall-clock units (same
    // scale as WCET/speed). The task releases at t=1 and waits for the t=0..2
    // ticker; its 2-unit normalized WCET takes 1 wall-clock unit.
    expect(
      tickerResult.overheadSlices?.map((slice) => [
        slice.kind,
        slice.start,
        slice.end,
      ]),
    ).toEqual([
      ['system_timer', 0, 2],
      ['system_timer', 5, 7],
      ['system_timer', 10, 12],
    ]);
    expect(tickerResult.overheadSlices?.[0].label).toBe('Ticker cpu');
    expect(flatSlices(tickerResult)).toEqual([['task', 2, 3]]);
    expect(tickerResult.jobs[0]).toMatchObject({
      release: 1,
      finish: 3,
    });
  });

  it('expands Composite and Enclosing operations recursively and merges member resources', () => {
    const base = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      resources: [{ name: 'bus', type: 'Immediate_Ceiling_Resource' }],
      tasks: [
        {
          name: 'task',
          processor: 'cpu',
          wcet: '99',
          period: '10',
          deadline: '10',
        },
      ],
    });
    const taskOp = base.operations[0];
    const compositeModel: VisualModel = {
      ...base,
      operations: [
        { ...taskOp, type: 'Composite', compositeOperations: ['a', 'nested'] },
        createVisualOperation({
          name: 'a',
          worstExecution: '1.5',
          sharedResources: ['bus'],
        }),
        createVisualOperation({
          name: 'nested',
          type: 'Composite',
          compositeOperations: ['b', 'c'],
        }),
        createVisualOperation({ name: 'b', worstExecution: '2' }),
        createVisualOperation({ name: 'c', worstExecution: '0.5' }),
      ],
    };
    const projection = projectTimelineModel(compositeModel);
    expect(projection.reasons).toEqual([]);
    expect(projection.eligible).toBe(true);
    expect(projection.tasks[0].wcet).toBe('4');
    expect(projection.tasks[0].lockResourceIds).toEqual([
      projection.resources[0].id,
    ]);
    expect(projection.tasks[0].operationMembers?.map((m) => m.name)).toEqual([
      'a',
      'nested',
      'b',
      'c',
    ]);
    const result = simulateTimelineSystem(projection, 10);
    expect(flatSlices(result)).toEqual([['task', 0, 4]]);
    expect(result.tasks[0].operationMembers?.map((m) => m.name)).toEqual([
      'a',
      'nested',
      'b',
      'c',
    ]);
    expect(result.jobs[0].resourceNames).toEqual(['bus']);

    const enclosingModel: VisualModel = {
      ...base,
      operations: [
        {
          ...taskOp,
          type: 'Enclosing',
          worstExecution: '3',
          compositeOperations: ['a'],
        },
        createVisualOperation({
          name: 'a',
          worstExecution: '1.5',
          sharedResources: ['bus'],
        }),
      ],
    };
    const enclosingProjection = projectTimelineModel(enclosingModel);
    expect(enclosingProjection.eligible).toBe(true);
    // Enclosing uses its own execution time (MAST semantics), while member
    // resources still contribute to ceilings/locking metadata.
    expect(enclosingProjection.tasks[0].wcet).toBe('3');
    expect(enclosingProjection.tasks[0].operationMembers?.map((m) => m.name)).toEqual([
      'a',
    ]);
    const enclosingResult = simulateTimelineSystem(enclosingProjection, 10);
    expect(flatSlices(enclosingResult)).toEqual([['task', 0, 3]]);

    const missingMember: VisualModel = {
      ...base,
      operations: [
        {
          ...taskOp,
          type: 'Composite',
          compositeOperations: ['does_not_exist'],
        },
      ],
    };
    expect(projectTimelineModel(missingMember).reasons.join(' ')).toContain(
      'missing member operation',
    );

    const cyclic: VisualModel = {
      ...base,
      operations: [
        { ...taskOp, type: 'Composite', compositeOperations: ['b'] },
        { ...taskOp, id: 'op-b', name: 'b', type: 'Composite', compositeOperations: ['task_op'] },
      ],
    };
    expect(projectTimelineModel(cyclic).reasons.join(' ')).toContain('cycle');
  });

  it('schedules a Secondary_Scheduler EDF hierarchy inside its parent fixed-priority server', () => {
    const base = buildGeneralModel({
      processors: [{ name: 'cpu', policy: 'fixed_priority' }],
      tasks: [],
    });
    const primary = base.schedulers[0];
    const parentServer = createVisualServer(primary.name, {
      name: 'edf_parent',
      policy: 'fixed_priority',
      priority: '3',
      deadline: '100',
    });
    const secondary = createVisualScheduler('', {
      name: 'edf_secondary',
      type: 'Secondary_Scheduler',
      server: 'edf_parent',
      policy: 'edf',
    });
    const fpHighServer = createVisualServer(primary.name, {
      name: 'fp_high_server',
      policy: 'fixed_priority',
      priority: '5',
      deadline: '100',
    });
    const fpLowServer = createVisualServer(primary.name, {
      name: 'fp_low_server',
      policy: 'fixed_priority',
      priority: '1',
      deadline: '100',
    });
    const edfLateServer = createVisualServer(secondary.name, {
      name: 'edf_late_server',
      policy: 'edf',
      priority: '1',
      deadline: '20',
    });
    const edfEarlyServer = createVisualServer(secondary.name, {
      name: 'edf_early_server',
      policy: 'edf',
      priority: '1',
      deadline: '5',
    });
    const taskSpecs = [
      { name: 'fp_high', server: fpHighServer.name },
      { name: 'fp_low', server: fpLowServer.name },
      { name: 'edf_late', server: edfLateServer.name },
      { name: 'edf_early', server: edfEarlyServer.name },
    ];
    const operations = taskSpecs.map((item) =>
      createVisualOperation({
        name: `${item.name}_op`,
        worstExecution: '1',
      }),
    );
    const transactions = taskSpecs.map((item, index) => {
      const external = createVisualExternalEvent(`e_${item.name}`, {
        type: 'Periodic',
        period: '100',
        phase: '0',
        maxJitter: '0',
      });
      const internal = createVisualInternalEvent(`o_${item.name}`, {
        deadline: '100',
        timingType: 'Hard_Global_Deadline',
        referencedEvent: external.name,
      });
      return createVisualTransaction(item.name, {
        externalEvents: [external],
        internalEvents: [internal],
        handlers: [
          createVisualEventHandler({
            type: 'Activity',
            inputEvent: external.name,
            outputEvent: internal.name,
            operation: operations[index].name,
            server: item.server,
          }),
        ],
      });
    });
    const model: VisualModel = {
      ...base,
      schedulers: [...base.schedulers, secondary],
      servers: [
        parentServer,
        fpHighServer,
        fpLowServer,
        edfLateServer,
        edfEarlyServer,
      ],
      operations,
      transactions,
    };
    const projection = projectTimelineModel(model);
    expect(projection.reasons).toEqual([]);
    expect(projection.eligible).toBe(true);
    const earlyTask = projection.tasks.find((task) => task.name === 'edf_early');
    expect(earlyTask?.secondaryScheduler).toBe('edf_secondary');
    expect(earlyTask?.secondaryPolicy).toBe('edf');
    expect(earlyTask?.schedulingChain?.map((level) => level.policy)).toEqual([
      'fixed_priority',
      'edf',
    ]);
    expect(earlyTask?.innerSchedulingDeadline).toBe(5);
    expect(earlyTask?.priority).toBe('3');
    const result = simulateTimelineSystem(projection, 100);
    expect(flatSlices(result)).toEqual([
      ['fp_high', 0, 1],
      ['edf_early', 1, 2],
      ['edf_late', 2, 3],
      ['fp_low', 3, 4],
    ]);

    const invalidSecondary = {
      ...model,
      schedulers: [
        ...base.schedulers,
        { ...secondary, server: 'missing_parent' },
      ],
    };
    expect(projectTimelineModel(invalidSecondary).reasons.join(' ')).toContain(
      'missing parent server',
    );
  });

  it('rejects overridden operation scheduling parameters explicitly', () => {
    const model = createDefaultVisualModel();
    model.operations[0].newSchedParametersType = 'Overridden_Permanent_FP';
    model.operations[0].newSchedParametersPriority = '50';
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(false);
    expect(projection.reasons.join(' ')).toContain(
      'overridden scheduling parameters (New_Sched_Parameters, Overridden_Permanent_FP) are not simulated by the Timeline',
    );
  });

  it('reports unsupported constructs with failing reasons', () => {
    const invalidBursty = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'task',
          processor: 'cpu',
          wcet: '1',
          period: '5',
          deadline: '5',
          eventType: 'Bursty',
          boundInterval: '0',
          maxArrivals: '0',
        },
      ],
    });
    expect(projectTimelineModel(invalidBursty).eligible).toBe(false);
    expect(projectTimelineModel(invalidBursty).reasons.join(' ')).toContain(
      'Bound_Interval',
    );
    expect(projectTimelineModel(invalidBursty).reasons.join(' ')).toContain(
      'Max_Arrivals',
    );

    const invalidUnbounded = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'task',
          processor: 'cpu',
          wcet: '1',
          period: '5',
          deadline: '5',
          eventType: 'Unbounded',
          avgInterarrival: '0',
        },
      ],
    });
    expect(projectTimelineModel(invalidUnbounded).eligible).toBe(false);
    expect(projectTimelineModel(invalidUnbounded).reasons.join(' ')).toContain(
      'Avg_Interarrival',
    );

    const jitter = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'task',
          processor: 'cpu',
          wcet: '1',
          period: '5',
          deadline: '5',
          jitter: '1',
        },
      ],
    });
    const jitterProjection = projectTimelineModel(jitter);
    expect(jitterProjection.eligible).toBe(true);
    expect(jitterProjection.reasons).toEqual([]);
    expect(jitterProjection.transactions?.[0].maxJitter).toBe(1);
    expect(jitterProjection.tasks[0].maxJitter).toBe(1);

    const negativeJitter = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'negative_jitter',
          processor: 'cpu',
          wcet: '1',
          period: '5',
          deadline: '5',
          jitter: '-1',
        },
      ],
    });
    expect(projectTimelineModel(negativeJitter).reasons.join(' ')).toContain(
      'Max_Jitter',
    );

    const composite = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'task',
          processor: 'cpu',
          wcet: '1',
          period: '5',
          deadline: '5',
          operationType: 'Composite',
        },
      ],
    });
    expect(projectTimelineModel(composite).reasons.join(' ')).toContain(
      'Composite',
    );

    const invalidPolling = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'task',
          processor: 'cpu',
          wcet: '1',
          period: '5',
          deadline: '5',
          serverPolicy: 'polling',
          pollingPeriod: '0',
        },
      ],
    });
    expect(projectTimelineModel(invalidPolling).reasons.join(' ')).toContain(
      'Polling_Period',
    );

    const invalidSporadic = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'task',
          processor: 'cpu',
          wcet: '1',
          period: '5',
          deadline: '5',
          serverPolicy: 'sporadic_server',
          initialCapacity: '6',
          replenishmentPeriod: '5',
        },
      ],
    });
    expect(projectTimelineModel(invalidSporadic).reasons.join(' ')).toContain(
      'Initial_Capacity',
    );

    const invalidInterrupt = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'task',
          processor: 'cpu',
          wcet: '1',
          period: '5',
          deadline: '5',
          serverPolicy: 'interrupt_fp',
          interruptPriority: '99999',
        },
      ],
    });
    expect(projectTimelineModel(invalidInterrupt).reasons.join(' ')).toContain(
      'interrupt priority',
    );

    const sharedAcrossProcessors = buildGeneralModel({
      processors: [{ name: 'cpu_1' }, { name: 'cpu_2' }],
      resources: [{ name: 'bus', type: 'Immediate_Ceiling_Resource' }],
      tasks: [
        {
          name: 'a',
          processor: 'cpu_1',
          wcet: '1',
          period: '5',
          deadline: '5',
          resources: ['bus'],
        },
        {
          name: 'b',
          processor: 'cpu_2',
          wcet: '1',
          period: '5',
          deadline: '5',
          resources: ['bus'],
        },
      ],
    });
    const sharedProjection = projectTimelineModel(sharedAcrossProcessors);
    expect(sharedProjection.reasons).toEqual([]);
    expect(sharedProjection.eligible).toBe(true);
  });

  it('simulates Singular events once at Phase and rejects extra timing requirements explicitly', () => {
    const singular = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'one_shot',
          processor: 'cpu',
          wcet: '2',
          deadline: '4',
          eventType: 'Singular',
          phase: '5',
        },
      ],
    });
    const projection = projectTimelineModel(singular);
    expect(projection.reasons).toEqual([]);
    expect(projection.eligible).toBe(true);
    expect(projection.transactions?.[0]).toMatchObject({
      eventKind: 'singular',
      period: '',
      phase: 5,
    });
    expect(projection.tasks[0]).toMatchObject({
      eventKind: 'singular',
      period: '',
      phase: 5,
    });
    const result = simulateTimelineSystem(projection, 20);
    expect(flatSlices(result)).toEqual([['one_shot', 5, 7]]);
    expect(result.transactionJobs).toHaveLength(1);
    expect(result.transactionJobs?.[0]).toMatchObject({
      release: 5,
      deadline: 9,
    });

    const negativePhase = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'bad_singular',
          processor: 'cpu',
          wcet: '1',
          deadline: '4',
          eventType: 'Singular',
          phase: '-2',
        },
      ],
    });
    const invalidProjection = projectTimelineModel(negativePhase);
    expect(invalidProjection.eligible).toBe(false);
    expect(invalidProjection.reasons.join(' ')).toContain('Singular Phase');

    for (const timingType of [
      'Global_Max_Miss_Ratio',
      'Local_Max_Miss_Ratio',
      'Max_Output_Jitter_Req',
    ] as const) {
      const model = buildGeneralModel({
        processors: [{ name: 'cpu' }],
        tasks: [
          {
            name: 'task',
            processor: 'cpu',
            wcet: '1',
            period: '5',
            deadline: '5',
          },
        ],
      });
      model.transactions[0].internalEvents[0] = createVisualInternalEvent(
        'o_task',
        {
          timingType,
          deadline: '5',
          referencedEvent: 'e_task',
          ratio: '5',
          maxOutputJitter: '2',
        },
      );
      const timingProjection = projectTimelineModel(model);
      expect(timingProjection.eligible).toBe(false);
      expect(timingProjection.reasons.join(' ')).toContain(timingType);
    }

    const compositeModel = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'task',
          processor: 'cpu',
          wcet: '1',
          period: '5',
          deadline: '5',
        },
      ],
    });
    compositeModel.transactions[0].internalEvents[0] = createVisualInternalEvent(
      'o_task',
      {
        timingType: 'Composite',
        compositeRequirements: [
          createVisualSimpleTimingRequirement({
            type: 'Hard_Global_Deadline',
            deadline: '5',
            referencedEvent: 'e_task',
          }),
          createVisualSimpleTimingRequirement({
            type: 'Max_Output_Jitter_Req',
            referencedEvent: 'e_task',
            maxOutputJitter: '2',
          }),
        ],
      },
    );
    const compositeProjection = projectTimelineModel(compositeModel);
    expect(compositeProjection.eligible).toBe(false);
    expect(compositeProjection.reasons.join(' ')).toContain('Composite');
  });

  it('propagates Priority Inheritance for shared resources across processors', () => {
    const model = buildGeneralModel({
      processors: [{ name: 'cpu_1' }, { name: 'cpu_2' }],
      resources: [{ name: 'bus', type: 'Priority_Inheritance_Resource' }],
      tasks: [
        {
          name: 'low',
          processor: 'cpu_1',
          wcet: '5',
          period: '20',
          deadline: '20',
          priority: '1',
          phase: '0',
          resources: ['bus'],
        },
        {
          name: 'medium',
          processor: 'cpu_1',
          wcet: '3',
          period: '20',
          deadline: '20',
          priority: '2',
          phase: '1',
        },
        {
          name: 'high',
          processor: 'cpu_2',
          wcet: '1',
          period: '20',
          deadline: '20',
          priority: '5',
          phase: '1',
          resources: ['bus'],
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.reasons).toEqual([]);
    const result = simulateTimelineSystem(projection, 20);
    const low = result.jobs.find((job) => job.taskName === 'low')!;
    const medium = result.jobs.find((job) => job.taskName === 'medium')!;
    const high = result.jobs.find((job) => job.taskName === 'high')!;
    expect(low.finish).toBeCloseTo(5, 6);
    expect(high.slices[0]?.start).toBeCloseTo(5, 6);
    expect(high.finish).toBeCloseTo(6, 6);
    // Priority inheritance keeps medium from preempting low while high waits
    // for the cross-processor resource held by low.
    expect(medium.slices[0]?.start).toBeGreaterThanOrEqual(5 - 1e-6);
    expect(medium.finish).toBeCloseTo(8, 6);
  });

  it('applies global Immediate Ceiling ceilings to cross-processor contention', () => {
    const model = buildGeneralModel({
      processors: [{ name: 'cpu_1' }, { name: 'cpu_2' }],
      resources: [{ name: 'bus', type: 'Immediate_Ceiling_Resource' }],
      tasks: [
        {
          name: 'low',
          processor: 'cpu_1',
          wcet: '3',
          period: '20',
          deadline: '20',
          priority: '1',
          phase: '0',
          resources: ['bus'],
        },
        {
          name: 'medium',
          processor: 'cpu_1',
          wcet: '1',
          period: '20',
          deadline: '20',
          priority: '3',
          phase: '1',
        },
        {
          name: 'high',
          processor: 'cpu_2',
          wcet: '1',
          period: '20',
          deadline: '20',
          priority: '5',
          phase: '0',
          resources: ['bus'],
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.reasons).toEqual([]);
    const result = simulateTimelineSystem(projection, 20);
    const low = result.jobs.find((job) => job.taskName === 'low')!;
    const medium = result.jobs.find((job) => job.taskName === 'medium')!;
    const high = result.jobs.find((job) => job.taskName === 'high')!;
    expect(low.finish).toBeCloseTo(3, 6);
    expect(high.slices[0]?.start).toBeCloseTo(3, 6);
    // The global ceiling (max priority 5) blocks medium while low holds the
    // resource, and high waits for the cross-processor lock.
    expect(medium.slices[0]?.start).toBeGreaterThanOrEqual(3 - 1e-6);
  });

  it('detects and reports deterministic cross-processor lock deadlocks', () => {
    const base = buildGeneralModel({
      processors: [{ name: 'cpu_1' }, { name: 'cpu_2' }],
      resources: [
        { name: 'r1', type: 'Priority_Inheritance_Resource' },
        { name: 'r2', type: 'Priority_Inheritance_Resource' },
      ],
      tasks: [],
    });
    const sched1 = base.schedulers.find((s) => s.hostProcessor === 'cpu_1')!;
    const sched2 = base.schedulers.find((s) => s.hostProcessor === 'cpu_2')!;
    const op = (
      name: string,
      lock: string[],
      unlock: string[] = [],
    ) =>
      createVisualOperation({
        name,
        worstExecution: '1',
        sharedResourcesToLock: lock,
        sharedResourcesToUnlock: unlock,
      });
    const operations = [
      op('a1', ['r1']),
      op('a2', ['r2']),
      op('b1', ['r2']),
      op('b2', ['r1']),
    ];
    const sa = createVisualServer(sched1.name, {
      name: 'sa',
      priority: '2',
    });
    const sb = createVisualServer(sched2.name, {
      name: 'sb',
      priority: '2',
    });
    const tx = (
      name: string,
      server: string,
      first: string,
      second: string,
    ) => {
      const external = createVisualExternalEvent(`e_${name}`, {
        period: '100',
        phase: '0',
      });
      return createVisualTransaction(name, {
        externalEvents: [external],
        internalEvents: [
          createVisualInternalEvent(`i_${name}`, {
            timingType: '',
          }),
          createVisualInternalEvent(`o_${name}`, {
            deadline: '100',
            timingType: 'Hard_Global_Deadline',
            referencedEvent: external.name,
          }),
        ],
        handlers: [
          createVisualEventHandler({
            type: 'Activity',
            inputEvent: external.name,
            outputEvent: `i_${name}`,
            operation: first,
            server,
          }),
          createVisualEventHandler({
            type: 'Activity',
            inputEvent: `i_${name}`,
            outputEvent: `o_${name}`,
            operation: second,
            server,
          }),
        ],
      });
    };
    const model: VisualModel = {
      ...base,
      servers: [sa, sb],
      operations,
      transactions: [
        tx('A', sa.name, 'a1', 'a2'),
        tx('B', sb.name, 'b1', 'b2'),
      ],
    };
    const projection = projectTimelineModel(model);
    expect(projection.reasons).toEqual([]);
    const result = simulateTimelineSystem(projection, 10);
    expect(result.deadlocks).toHaveLength(1);
    expect(result.deadlocks?.[0].transactionNames.slice().sort()).toEqual([
      'A',
      'B',
    ]);
    expect(result.deadlocks?.[0].resourceNames.slice().sort()).toEqual([
      'r1',
      'r2',
    ]);
    expect(result.jobs.filter((job) => job.deadlocked)).toHaveLength(2);
    expect(
      result.transactionJobs?.filter((job) => job.deadlocked),
    ).toHaveLength(2);
  });

  it('simulates Activity -> Activity handler chains with precedence and end-to-end transaction jobs', () => {
    const base = buildGeneralModel({
      processors: [{ name: 'cpu', policy: 'fixed_priority' }],
      tasks: [],
    });
    const scheduler = base.schedulers[0];
    const external = createVisualExternalEvent('e', {
      type: 'Periodic',
      period: '20',
      phase: '0',
      maxJitter: '0',
    });
    const intermediate = createVisualInternalEvent('i1', {
      timingType: '',
      deadline: '',
    });
    const output = createVisualInternalEvent('o', {
      timingType: 'Hard_Global_Deadline',
      deadline: '10',
      referencedEvent: 'e',
    });
    const op1 = createVisualOperation({ name: 'op1', worstExecution: '4' });
    const op2 = createVisualOperation({ name: 'op2', worstExecution: '2' });
    const server1 = createVisualServer(scheduler.name, {
      name: 's1',
      priority: '1',
      deadline: '20',
    });
    const server2 = createVisualServer(scheduler.name, {
      name: 's2',
      priority: '2',
      deadline: '20',
    });
    const transaction = createVisualTransaction('tr1', {
      externalEvents: [external],
      internalEvents: [intermediate, output],
      handlers: [
        createVisualEventHandler({
          type: 'Activity',
          inputEvent: 'e',
          outputEvent: 'i1',
          operation: 'op1',
          server: 's1',
        }),
        createVisualEventHandler({
          type: 'System_Timed_Activity',
          inputEvent: 'i1',
          outputEvent: 'o',
          operation: 'op2',
          server: 's2',
        }),
      ],
    });
    const model: VisualModel = {
      ...base,
      servers: [server1, server2],
      operations: [op1, op2],
      transactions: [transaction],
    };
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    expect(projection.reasons).toEqual([]);
    expect(projection.tasks.map((task) => task.name)).toEqual([
      'tr1.op1',
      'tr1.op2',
    ]);
    expect(projection.transactions).toHaveLength(1);
    expect(projection.transactions?.[0].handlers.map((h) => h.type)).toEqual([
      'Activity',
      'System_Timed_Activity',
    ]);
    expect(projection.transactions?.[0].deadline).toBe('10');

    const result = simulateTimelineSystem(projection, 20);
    expect(flatSlices(result)).toEqual([
      ['tr1.op1', 0, 4],
      ['tr1.op2', 4, 6],
    ]);
    expect(result.tasks.map((task) => task.transactionName)).toEqual([
      'tr1',
      'tr1',
    ]);
    expect(result.transactions?.[0]).toMatchObject({
      name: 'tr1',
      taskNames: ['tr1.op1', 'tr1.op2'],
      deadline: '10',
    });
    expect(result.transactionJobs).toHaveLength(1);
    expect(result.transactionJobs?.[0]).toMatchObject({
      transactionName: 'tr1',
      release: 0,
      deadline: 10,
      finish: 6,
      missed: false,
    });
    const secondJob = result.jobs.find(
      (job) => job.taskName === 'tr1.op2',
    );
    expect(secondJob).toMatchObject({ release: 4, finish: 6, missed: false });

    const stats = computeTimelineStats(result);
    expect(stats.transactions).toHaveLength(1);
    expect(stats.transactions[0]).toMatchObject({
      name: 'tr1',
      taskNames: ['tr1.op1', 'tr1.op2'],
      handlerCount: 2,
      handlerTypes: ['Activity', 'System_Timed_Activity'],
      jobs: 1,
      completed: 1,
      missed: 0,
      worstResponse: 6,
    });
    expect(stats.transactions[0].jobStats[0]).toMatchObject({
      release: 0,
      deadline: 10,
      start: 0,
      finish: 6,
      response: 6,
      execution: 6,
      sliceCount: 2,
      missed: false,
      unfinished: false,
      isWorstResponse: true,
    });
    expect(stats.tasks.map((task) => [task.task.name, task.jobs])).toEqual([
      ['tr1.op1', 1],
      ['tr1.op2', 1],
    ]);
  });

  it('forks with Multicast and waits for all branches with Barrier', () => {
    const model = buildHandlerModel({
      internalEvents: [
        { name: 'f1' },
        { name: 'f2' },
        { name: 'g1' },
        { name: 'g2' },
        { name: 'joined' },
        { name: 'o', deadline: '20' },
      ],
      operations: { a1: '2', a2: '4', join: '1' },
      servers: [
        { name: 's1', priority: '1' },
        { name: 's2', priority: '2' },
        { name: 's3', priority: '3' },
      ],
      handlers: [
        { type: 'Multicast', inputEvent: 'e', outputEvents: ['f1', 'f2'] },
        {
          type: 'Activity',
          inputEvent: 'f1',
          outputEvent: 'g1',
          operation: 'a1',
          server: 's1',
        },
        {
          type: 'Activity',
          inputEvent: 'f2',
          outputEvent: 'g2',
          operation: 'a2',
          server: 's2',
        },
        {
          type: 'Barrier',
          inputEvents: ['g1', 'g2'],
          outputEvent: 'joined',
        },
        {
          type: 'Activity',
          inputEvent: 'joined',
          outputEvent: 'o',
          operation: 'join',
          server: 's3',
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    expect(projection.reasons).toEqual([]);
    expect(projection.transactions?.[0].handlers.map((h) => h.type)).toEqual([
      'Multicast',
      'Activity',
      'Activity',
      'Barrier',
      'Activity',
    ]);
    const result = simulateTimelineSystem(projection, 20);
    expect(flatSlices(result)).toEqual([
      ['tr.a2', 0, 4],
      ['tr.a1', 4, 6],
      ['tr.join', 6, 7],
    ]);
    const joinJob = result.jobs.find((job) => job.taskName === 'tr.join');
    expect(joinJob).toMatchObject({ release: 6, finish: 7 });
    expect(result.transactionJobs?.[0]).toMatchObject({
      release: 0,
      deadline: 20,
      finish: 7,
      missed: false,
    });
  });

  it('merges with Concentrator on every input event arrival', () => {
    const model = buildHandlerModel({
      internalEvents: [
        { name: 'f1' },
        { name: 'f2' },
        { name: 'g1' },
        { name: 'g2' },
        { name: 'next_in' },
        { name: 'o', deadline: '20' },
      ],
      operations: { a1: '2', a2: '5', next: '1' },
      servers: [
        { name: 's1', priority: '2' },
        { name: 's2', priority: '1' },
        { name: 's3', priority: '3' },
      ],
      handlers: [
        { type: 'Multicast', inputEvent: 'e', outputEvents: ['f1', 'f2'] },
        {
          type: 'Activity',
          inputEvent: 'f1',
          outputEvent: 'g1',
          operation: 'a1',
          server: 's1',
        },
        {
          type: 'Activity',
          inputEvent: 'f2',
          outputEvent: 'g2',
          operation: 'a2',
          server: 's2',
        },
        {
          type: 'Concentrator',
          inputEvents: ['g1', 'g2'],
          outputEvent: 'next_in',
        },
        {
          type: 'Activity',
          inputEvent: 'next_in',
          outputEvent: 'o',
          operation: 'next',
          server: 's3',
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    const result = simulateTimelineSystem(projection, 20);
    expect(flatSlices(result)).toEqual([
      ['tr.a1', 0, 2],
      ['tr.next', 2, 3],
      ['tr.a2', 3, 8],
      ['tr.next', 8, 9],
    ]);
    const nextTask = result.tasks.find((task) => task.name === 'tr.next');
    expect(
      result.jobs
        .filter((job) => job.taskIndex === nextTask?.index)
        .map((job) => [job.release, job.finish]),
    ).toEqual([
      [2, 3],
      [8, 9],
    ]);
  });

  it.each([
    {
      type: 'Delivery_Server' as const,
      policyField: { deliveryPolicy: 'RANDOM' as const },
      label: 'Delivery_Server',
    },
    {
      type: 'Query_Server' as const,
      policyField: { requestPolicy: 'FIFO' as const },
      label: 'Query_Server',
    },
  ])(
    'forks an input to all outputs with $label',
    ({ type, policyField }) => {
      const model = buildHandlerModel({
        internalEvents: [
          { name: 'f1' },
          { name: 'f2' },
          { name: 'o1' },
          { name: 'o2', deadline: '20' },
        ],
        operations: { a1: '2', a2: '2' },
        servers: [
          { name: 's1', priority: '1' },
          { name: 's2', priority: '1' },
        ],
        handlers: [
          {
            type,
            inputEvent: 'e',
            outputEvents: ['f1', 'f2'],
            ...policyField,
          },
          {
            type: 'Activity',
            inputEvent: 'f1',
            outputEvent: 'o1',
            operation: 'a1',
            server: 's1',
          },
          {
            type: 'Activity',
            inputEvent: 'f2',
            outputEvent: 'o2',
            operation: 'a2',
            server: 's2',
          },
        ],
      });
      const projection = projectTimelineModel(model);
      expect(projection.eligible).toBe(true);
      expect(projection.transactions?.[0].handlers[0].type).toBe(type);
      const result = simulateTimelineSystem(projection, 20);
      expect(flatSlices(result)).toEqual([
        ['tr.a1', 0, 2],
        ['tr.a2', 2, 4],
      ]);
      expect(result.jobs.map((job) => job.release)).toEqual([0, 0]);
      expect(result.transactionJobs?.[0]).toMatchObject({
        finish: 4,
        missed: false,
      });
    },
  );

  it('delays an event using the Delay handler interval', () => {
    const model = buildHandlerModel({
      period: '20',
      internalEvents: [
        { name: 'before_delay' },
        { name: 'after_delay' },
        { name: 'o', deadline: '10' },
      ],
      operations: { first: '1', second: '2' },
      servers: [
        { name: 's1', priority: '1' },
        { name: 's2', priority: '1' },
      ],
      handlers: [
        {
          type: 'Activity',
          inputEvent: 'e',
          outputEvent: 'before_delay',
          operation: 'first',
          server: 's1',
        },
        {
          type: 'Delay',
          inputEvent: 'before_delay',
          outputEvent: 'after_delay',
          delayMinInterval: '3',
          delayMaxInterval: '5',
        },
        {
          type: 'Activity',
          inputEvent: 'after_delay',
          outputEvent: 'o',
          operation: 'second',
          server: 's2',
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    const result = simulateTimelineSystem(projection, 20);
    expect(flatSlices(result)).toEqual([
      ['tr.first', 0, 1],
      ['tr.second', 6, 8],
    ]);
    const secondJob = result.jobs.find(
      (job) => job.taskName === 'tr.second',
    );
    expect(secondJob).toMatchObject({ release: 6, finish: 8 });
    expect(result.transactionJobs?.[0]).toMatchObject({
      release: 0,
      finish: 8,
      deadline: 10,
      missed: false,
    });
  });

  it('applies an Offset relative to its referenced event', () => {
    const model = buildHandlerModel({
      period: '20',
      internalEvents: [
        { name: 'after_first' },
        { name: 'after_offset' },
        { name: 'o', deadline: '10' },
      ],
      operations: { first: '2', second: '1' },
      servers: [
        { name: 's1', priority: '1' },
        { name: 's2', priority: '1' },
      ],
      handlers: [
        {
          type: 'Activity',
          inputEvent: 'e',
          outputEvent: 'after_first',
          operation: 'first',
          server: 's1',
        },
        {
          type: 'Offset',
          inputEvent: 'after_first',
          outputEvent: 'after_offset',
          delayMinInterval: '5',
          delayMaxInterval: '5',
          referencedEvent: 'e',
        },
        {
          type: 'Activity',
          inputEvent: 'after_offset',
          outputEvent: 'o',
          operation: 'second',
          server: 's2',
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    const result = simulateTimelineSystem(projection, 20);
    expect(flatSlices(result)).toEqual([
      ['tr.first', 0, 2],
      ['tr.second', 5, 6],
    ]);
  });

  it('divides the activation rate with Rate_Divisor across periodic releases', () => {
    const model = buildHandlerModel({
      period: '10',
      internalEvents: [
        { name: 'after_first' },
        { name: 'after_divisor' },
        { name: 'o', deadline: '30' },
      ],
      operations: { first: '1', second: '2' },
      servers: [
        { name: 's1', priority: '1' },
        { name: 's2', priority: '2' },
      ],
      handlers: [
        {
          type: 'Activity',
          inputEvent: 'e',
          outputEvent: 'after_first',
          operation: 'first',
          server: 's1',
        },
        {
          type: 'Rate_Divisor',
          inputEvent: 'after_first',
          outputEvent: 'after_divisor',
          rateFactor: '2',
        },
        {
          type: 'Activity',
          inputEvent: 'after_divisor',
          outputEvent: 'o',
          operation: 'second',
          server: 's2',
        },
      ],
    });
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    expect(projection.transactions?.[0].handlers[1]).toMatchObject({
      type: 'Rate_Divisor',
      rateFactor: 2,
    });
    const result = simulateTimelineSystem(projection, 35);
    expect(flatSlices(result)).toEqual([
      ['tr.first', 0, 1],
      ['tr.first', 10, 11],
      ['tr.second', 11, 13],
      ['tr.first', 20, 21],
      ['tr.first', 30, 31],
      ['tr.second', 31, 33],
    ]);
    const firstTask = result.tasks.find((task) => task.name === 'tr.first');
    const secondTask = result.tasks.find((task) => task.name === 'tr.second');
    expect(
      result.jobs.filter((job) => job.taskIndex === firstTask?.index),
    ).toHaveLength(4);
    expect(
      result.jobs
        .filter((job) => job.taskIndex === secondTask?.index)
        .map((job) => [job.release, job.finish]),
    ).toEqual([
      [11, 13],
      [31, 33],
    ]);
    expect(result.transactionJobs?.map((job) => job.finish)).toEqual([
      1, 13, 21, 33,
    ]);
  });

  it('projects and simulates bundled handler, delay/offset and fork/join examples', () => {
    const examples = [
      'simple_fork',
      'simple_fork_join',
      'example_with_delays',
      'example_with_offsets',
      'example_rate_divisor_1',
    ];
    for (const name of examples) {
      const text = readFileSync(
        path.resolve(
          process.cwd(),
          '..',
          'third_party',
          'mast',
          'examples',
          `${name}.txt`,
        ),
        'utf8',
      );
      const parsed = parseMastToVisual(text);
      expect(parsed.parsed, name).toBe(true);
      const projection = projectTimelineModel(parsed.model);
      expect(
        projection.eligible,
        `${name}: ${projection.reasons.join('; ')}`,
      ).toBe(true);
      const result = simulateTimelineSystem(projection, 200);
      expect(result.transactions?.length, name).toBeGreaterThan(0);
      expect(result.transactionJobs?.length, name).toBeGreaterThan(0);
    }
  });

  it('simulates cross-processor fork/join chains in one global event queue', () => {
    const base = buildGeneralModel({
      processors: [
        { name: 'cpu_1', policy: 'fixed_priority' },
        { name: 'cpu_2', policy: 'fixed_priority' },
      ],
      tasks: [],
    });
    const external = createVisualExternalEvent('e', {
      type: 'Periodic',
      period: '20',
      phase: '0',
      maxJitter: '0',
    });
    const internalEvents = [
      createVisualInternalEvent('f1', { timingType: '', deadline: '' }),
      createVisualInternalEvent('f2', { timingType: '', deadline: '' }),
      createVisualInternalEvent('g1', { timingType: '', deadline: '' }),
      createVisualInternalEvent('g2', { timingType: '', deadline: '' }),
      createVisualInternalEvent('joined', { timingType: '', deadline: '' }),
      createVisualInternalEvent('o', {
        timingType: 'Hard_Global_Deadline',
        deadline: '20',
        referencedEvent: 'e',
      }),
    ];
    const operations = [
      createVisualOperation({ name: 'a', worstExecution: '2' }),
      createVisualOperation({ name: 'b', worstExecution: '4' }),
      createVisualOperation({ name: 'j', worstExecution: '1' }),
    ];
    const sched1 = base.schedulers.find(
      (scheduler) => scheduler.hostProcessor === 'cpu_1',
    )!;
    const sched2 = base.schedulers.find(
      (scheduler) => scheduler.hostProcessor === 'cpu_2',
    )!;
    const servers = [
      createVisualServer(sched1.name, { name: 's1', priority: '1' }),
      createVisualServer(sched2.name, { name: 's2', priority: '1' }),
      createVisualServer(sched1.name, { name: 's3', priority: '1' }),
    ];
    const transaction = createVisualTransaction('tr', {
      externalEvents: [external],
      internalEvents,
      handlers: [
        createVisualEventHandler({
          type: 'Multicast',
          inputEvent: 'e',
          outputEvents: ['f1', 'f2'],
        }),
        createVisualEventHandler({
          type: 'Activity',
          inputEvent: 'f1',
          outputEvent: 'g1',
          operation: 'a',
          server: 's1',
        }),
        createVisualEventHandler({
          type: 'Activity',
          inputEvent: 'f2',
          outputEvent: 'g2',
          operation: 'b',
          server: 's2',
        }),
        createVisualEventHandler({
          type: 'Barrier',
          inputEvents: ['g1', 'g2'],
          outputEvent: 'joined',
        }),
        createVisualEventHandler({
          type: 'Activity',
          inputEvent: 'joined',
          outputEvent: 'o',
          operation: 'j',
          server: 's3',
        }),
      ],
    });
    const model: VisualModel = {
      ...base,
      servers,
      operations,
      transactions: [transaction],
    };
    const projection = projectTimelineModel(model);
    expect(projection.eligible).toBe(true);
    expect(projection.reasons).toEqual([]);
    const result = simulateTimelineSystem(projection, 20);
    expect(result.slices.map((slice) => slice.processorIndex)).toEqual([0, 1, 0]);
    expect(flatSlices(result)).toEqual([
      ['tr.a', 0, 2],
      ['tr.b', 0, 4],
      ['tr.j', 4, 5],
    ]);
    const jobsByHandler = Object.fromEntries(
      result.tasks.map((task) => [
        task.name,
        result.jobs.find((job) => job.taskIndex === task.index),
      ]),
    );
    expect(jobsByHandler['tr.a']).toMatchObject({
      processorIndex: 0,
      release: 0,
      finish: 2,
    });
    expect(jobsByHandler['tr.b']).toMatchObject({
      processorIndex: 1,
      release: 0,
      finish: 4,
    });
    expect(jobsByHandler['tr.j']).toMatchObject({
      processorIndex: 0,
      release: 4,
      finish: 5,
    });
    expect(result.transactionJobs?.[0]).toMatchObject({
      release: 0,
      deadline: 20,
      finish: 5,
      missed: false,
    });
    const stats = computeTimelineStats(result);
    expect(stats.processors.map((processor) => [processor.name, processor.busy])).toEqual([
      ['cpu_1', 3],
      ['cpu_2', 4],
    ]);
    expect(stats.processor.busy).toBe(7);
    expect(stats.transactions[0]).toMatchObject({
      name: 'tr',
      taskNames: ['tr.a', 'tr.b', 'tr.j'],
      handlerCount: 5,
      handlerTypes: ['Multicast', 'Activity', 'Activity', 'Barrier', 'Activity'],
      jobs: 1,
      completed: 1,
      worstResponse: 5,
    });
    expect(stats.transactions[0].jobStats[0]).toMatchObject({
      release: 0,
      deadline: 20,
      start: 0,
      finish: 5,
      response: 5,
      execution: 7,
      sliceCount: 3,
      missed: false,
    });
  });

  it('projects the bundled linear_transactions_only network example with RED_1 and system-timer metadata', () => {
    const text = readFileSync(
      path.resolve(
        process.cwd(),
        '..',
        'third_party',
        'mast',
        'examples',
        'linear_transactions_only.txt',
      ),
      'utf8',
    );
    const parsed = parseMastToVisual(text);
    expect(parsed.parsed).toBe(true);
    expect(parsed.unsupported).toEqual([]);
    const projection = projectTimelineModel(parsed.model);
    expect(projection.eligible).toBe(true);
    expect(projection.reasons).toEqual([]);
    expect(projection.processors.map((processor) => processor.name)).toEqual([
      'CPU_1',
      'CPU_2',
      'RED_1',
    ]);
    expect(projection.processors[0]).toMatchObject({
      kind: 'processor',
      systemTimer: { type: 'Ticker', worstOverhead: 200, period: 2000 },
    });
    expect(projection.processors[2]).toMatchObject({
      kind: 'network',
      schedulerName: 'Fixed_Priority_Network',
      policy: 'fixed_priority',
      network: {
        maxPriority: 512,
        minPriority: 1,
        packetWorstOverhead: 20,
        packetAvgOverhead: 15,
        packetBestOverhead: 10,
        maxPacketTransmissionTime: 200,
        minPacketTransmissionTime: 200,
      },
    });
    expect(projection.tasks.map((task) => task.name)).toEqual([
      'Trans_1.Proc_11',
      'Trans_1.Comunic_11',
      'Trans_1.Proc_12',
      'Trans_2.Proc_21',
      'Trans_2.Comunic_21',
      'Trans_2.Proc_22',
      'Trans_2.Comunic_22',
      'Trans_2.Proc_22#2',
    ]);
    expect(projection.tasks.map((task) => task.processorName)).toEqual([
      'CPU_1',
      'RED_1',
      'CPU_2',
      'CPU_1',
      'RED_1',
      'CPU_2',
      'RED_1',
      'CPU_2',
    ]);
    expect(
      projection.tasks
        .filter((task) => task.processorName === 'RED_1')
        .map((task) => task.serverPolicy),
    ).toEqual([
      'non_preemptive_fp',
      'non_preemptive_fp',
      'non_preemptive_fp',
    ]);
    expect(projection.tasks.slice(0, 3).map((task) => task.maxJitter)).toEqual([
      50, 50, 50,
    ]);
    expect(projection.transactions?.[0]).toMatchObject({
      name: 'Trans_1',
      maxJitter: 50,
      deadline: '10000',
    });
    expect(projection.transactions?.[1]).toMatchObject({
      name: 'Trans_2',
      maxJitter: 0,
      deadline: '40000',
    });
  });

  it('simulates linear_transactions_only deterministically across CPUs and the non-preemptive network with jitter', () => {
    const text = readFileSync(
      path.resolve(
        process.cwd(),
        '..',
        'third_party',
        'mast',
        'examples',
        'linear_transactions_only.txt',
      ),
      'utf8',
    );
    const projection = projectTimelineModel(parseMastToVisual(text).model);
    expect(projection.processors[0].contextSwitch).toEqual({
      worst: 150,
      avg: 100,
      best: 50,
    });
    const result = simulateTimelineSystem(projection, 5000);
    // CPU ticker overhead (200 at t=0 and t=2000, plus 150 worst-case
    // context switch per dispatch) shifts task execution; RED_1 has no
    // overheads and executes non-preemptive network jobs.
    expect(flatSlices(result)).toEqual([
      ['Trans_2.Proc_21', 350, 600],
      ['Trans_1.Proc_11', 750, 1000],
      ['Trans_2.Comunic_21', 600, 1350],
      ['Trans_2.Proc_22', 1500, 2000],
      ['Trans_1.Comunic_11', 1350, 2050],
      ['Trans_2.Comunic_22', 2050, 2300],
      ['Trans_2.Proc_22#2', 2450, 2950],
      ['Trans_1.Proc_12', 3000, 3500],
    ]);

    const taskByName = new Map(
      result.tasks.map((task) => [task.name, task]),
    );
    const jobFor = (name: string) => {
      const task = taskByName.get(name);
      expect(task, name).toBeTruthy();
      return result.jobs.find((job) => job.taskIndex === task!.index)!;
    };
    // Jitter convention: worst-case late release (50) with deadline anchored
    // to the nominal activation (0 + 10000).
    expect(jobFor('Trans_1.Proc_11')).toMatchObject({
      release: 50,
      deadline: 10000,
      finish: 1000,
      missed: false,
      handlerType: 'Activity',
    });
    expect(taskByName.get('Trans_1.Proc_11')?.maxJitter).toBe(50);
    expect(jobFor('Trans_1.Comunic_11')).toMatchObject({
      release: 1000,
      finish: 2050,
      processorIndex: 2,
      handlerType: 'Activity',
    });
    expect(jobFor('Trans_2.Comunic_21')).toMatchObject({
      release: 600,
      finish: 1350,
      processorIndex: 2,
    });
    expect(jobFor('Trans_2.Proc_22#2')).toMatchObject({
      release: 2300,
      finish: 2950,
      processorIndex: 1,
    });

    // Non-preemptive network jobs are never split across slices.
    const networkTaskIndexes = new Set(
      result.tasks
        .filter((task) => task.processorName === 'RED_1')
        .map((task) => task.index),
    );
    const networkJobs = result.jobs.filter((job) =>
      networkTaskIndexes.has(job.taskIndex),
    );
    expect(networkJobs).toHaveLength(3);
    for (const job of networkJobs) {
      expect(job.slices).toHaveLength(1);
      expect(job.slices[0].end - job.slices[0].start).toBe(
        job.taskName.includes('Comunic_11')
          ? 700
          : job.taskName.includes('Comunic_21')
            ? 750
            : 250,
      );
    }

    // Ticker and context-switch overheads are recorded as overhead slices.
    const overheadKinds = result.overheadSlices?.map((slice) => slice.kind);
    expect(overheadKinds).toContain('system_timer');
    expect(overheadKinds).toContain('context_switch');
    expect(
      result.overheadSlices?.filter(
        (slice) => slice.kind === 'system_timer' && slice.start === 0,
      ),
    ).toHaveLength(2);

    // End-to-end transaction jobs aggregate both chains across CPUs and RED_1.
    expect(result.transactions?.map((tx) => tx.name)).toEqual([
      'Trans_1',
      'Trans_2',
    ]);
    const trans1Jobs = result.transactionJobs?.filter(
      (job) => job.transactionName === 'Trans_1',
    );
    const trans2Jobs = result.transactionJobs?.filter(
      (job) => job.transactionName === 'Trans_2',
    );
    expect(trans1Jobs).toHaveLength(1);
    expect(trans2Jobs).toHaveLength(1);
    expect(trans1Jobs?.[0]).toMatchObject({
      release: 50,
      deadline: 10000,
      finish: 3500,
      missed: false,
    });
    expect(trans2Jobs?.[0]).toMatchObject({
      release: 0,
      deadline: 40000,
      finish: 2950,
      missed: false,
    });
    expect(trans1Jobs?.[0].handlerJobIds).toHaveLength(3);
    expect(trans2Jobs?.[0].handlerJobIds).toHaveLength(5);

    const stats = computeTimelineStats(result);
    expect(stats.processors.map((processor) => [processor.name, processor.kind])).toEqual([
      ['CPU_1', 'processor'],
      ['CPU_2', 'processor'],
      ['RED_1', 'network'],
    ]);
    const networkStats = stats.processors.find(
      (processor) => processor.name === 'RED_1',
    )!;
    expect(networkStats).toMatchObject({
      kind: 'network',
      busy: 1700,
      idle: 3300,
      slices: 3,
      jobs: 3,
      completed: 3,
      missed: 0,
      unfinished: 0,
      worstResponse: 1050,
    });
    expect(networkStats.busyPercent).toBeCloseTo((1700 / 5000) * 100, 5);
    const cpu1Stats = stats.processors.find(
      (processor) => processor.name === 'CPU_1',
    )!;
    expect(cpu1Stats).toMatchObject({
      busy: 1400,
      overhead: 900,
      slices: 2,
      jobs: 2,
    });
    expect(cpu1Stats.overheadSlices).toBe(5);
    expect(stats.transactions.map((tx) => tx.name)).toEqual([
      'Trans_1',
      'Trans_2',
    ]);
    expect(stats.transactions[0]).toMatchObject({
      name: 'Trans_1',
      handlerCount: 3,
      handlerTypes: ['Activity', 'Activity', 'Activity'],
      maxJitter: 50,
      jobs: 1,
      completed: 1,
      missed: 0,
      worstResponse: 3450,
    });
    expect(stats.transactions[0].taskNames).toEqual([
      'Trans_1.Proc_11',
      'Trans_1.Comunic_11',
      'Trans_1.Proc_12',
    ]);
    expect(stats.transactions[1]).toMatchObject({
      name: 'Trans_2',
      handlerCount: 5,
      maxJitter: 0,
      jobs: 1,
      completed: 1,
      missed: 0,
      worstResponse: 2950,
    });
    expect(stats.transactions[1].jobStats[0]).toMatchObject({
      release: 0,
      deadline: 40000,
      start: 350,
      finish: 2950,
      response: 2950,
      execution: 2250,
      sliceCount: 5,
      missed: false,
    });
    expect(stats.transactions[0].jobStats[0]).toMatchObject({
      release: 50,
      deadline: 10000,
      start: 750,
      finish: 3500,
      response: 3450,
      execution: 1450,
      sliceCount: 3,
      missed: false,
    });
    expect(stats.tasks).toHaveLength(8);
  });

  it('projects and simulates Packet_Based_Network, drivers and Message_Transmission examples', () => {
    const simpleText = readFileSync(
      path.resolve(
        process.cwd(),
        '..',
        'third_party',
        'mast',
        'examples',
        'simple_message.txt',
      ),
      'utf8',
    );
    const simpleParsed = parseMastToVisual(simpleText);
    expect(simpleParsed.unsupported).toEqual([]);
    const simpleProjection = projectTimelineModel(simpleParsed.model);
    expect(simpleProjection.reasons).toEqual([]);
    expect(simpleProjection.eligible).toBe(true);
    const net1 = simpleProjection.processors.find(
      (processor) => processor.name === 'net1',
    );
    expect(net1).toMatchObject({
      kind: 'network',
      policy: 'fixed_priority',
      schedulerName: 'net1',
      network: {
        networkType: 'Packet_Based_Network',
        throughput: 1000,
        maxPacketTransmissionTime: 10,
      },
    });
    const msgTask = simpleProjection.tasks.find((task) =>
      task.name.includes('msg'),
    );
    expect(msgTask).toMatchObject({
      wcet: '10.00',
      networkNonPreemptive: true,
    });
    const simpleResult = simulateTimelineSystem(simpleProjection, 100);
    expect(simpleResult.deadlocks).toBeUndefined();
    const msgJob = simpleResult.jobs.find(
      (job) => job.taskName === msgTask?.name,
    );
    expect(msgJob?.slices[0]?.start).toBeCloseTo(4, 6);
    expect(msgJob?.finish).toBeCloseTo(14, 6);

    const scadaText = readFileSync(
      path.resolve(
        process.cwd(),
        '..',
        'third_party',
        'mast',
        'examples',
        'scada_dist.txt',
      ),
      'utf8',
    );
    const scadaParsed = parseMastToVisual(scadaText);
    expect(scadaParsed.unsupported).toEqual([]);
    const scadaProjection = projectTimelineModel(scadaParsed.model);
    expect(scadaProjection.reasons).toEqual([]);
    expect(scadaProjection.eligible).toBe(true);
    const canBus = scadaProjection.processors.find(
      (processor) => processor.name === 'can_bus',
    );
    expect(canBus?.network?.networkType).toBe('Packet_Based_Network');
    expect(canBus?.network?.throughput).toBe(100);
    expect(canBus?.network?.packetWorstOverhead).toBeCloseTo(0.03, 8);
    expect(canBus?.network?.maxPacketTransmissionTime).toBeCloseTo(0.64, 8);
    expect(canBus?.network?.drivers).toHaveLength(2);
    expect(canBus?.network?.drivers?.[0]).toMatchObject({
      packetServer: 'can_bus_isr',
      packetSendOperation: 'can_send',
      packetReceiveOperation: 'can_receive',
    });
    const tempMsg = scadaProjection.tasks.find((task) =>
      task.name.includes('temp_msg'),
    );
    expect(tempMsg?.wcet).toBe('0.11');
    const scadaResult = simulateTimelineSystem(scadaProjection, 200);
    expect(scadaResult.deadlocks).toBeUndefined();
    expect(
      scadaResult.jobs.some((job) => job.taskName.includes('temp_msg')),
    ).toBe(true);
    expect(
      scadaResult.overheadSlices?.some(
        (slice) => slice.kind === 'network_driver',
      ),
    ).toBe(true);
  });

  it('simulates Fixed_Priority_Network speed factor and driver send/receive overheads', () => {
    const processor = createVisualProcessor({ name: 'cpu' });
    const scheduler = createVisualScheduler(processor.name, {
      name: 'sched',
      maxPriority: '100',
      minPriority: '1',
    });
    const driverServer = createVisualServer(scheduler.name, {
      name: 'pkt_srv',
      priority: '5',
      preassigned: true,
    });
    const network = createVisualNetwork({
      name: 'fpn',
      type: 'Fixed_Priority_Network',
      maxPriority: '100',
      minPriority: '1',
      packetWorstOverhead: '2',
      packetAvgOverhead: '1',
      packetBestOverhead: '0.5',
      maxPacketTransmissionTime: '4',
      minPacketTransmissionTime: '2',
      speedFactor: '2',
    });
    network.drivers = [
      createVisualNetworkDriver({
        type: 'Packet_Driver',
        packetServer: driverServer.name,
        packetSendOperation: 'pkt_send',
        packetReceiveOperation: 'pkt_recv',
      }),
    ];
    const networkServer = createVisualServer(network.name, {
      name: 'net_srv',
      policy: 'non_preemptible_fp',
      priority: '2',
      preassigned: true,
    });
    const operation = createVisualOperation({
      name: 'tx_op',
      worstExecution: '4',
    });
    const external = createVisualExternalEvent('e', {
      period: '20',
      phase: '0',
    });
    const transaction = createVisualTransaction('tx', {
      externalEvents: [external],
      internalEvents: [
        createVisualInternalEvent('out', {
          deadline: '20',
          timingType: 'Hard_Global_Deadline',
          referencedEvent: external.name,
        }),
      ],
      handlers: [
        createVisualEventHandler({
          type: 'Activity',
          inputEvent: external.name,
          outputEvent: 'out',
          operation: operation.name,
          server: networkServer.name,
        }),
      ],
    });
    const model: VisualModel = {
      processors: [processor],
      networks: [network],
      schedulers: [scheduler],
      servers: [driverServer, networkServer],
      sharedResources: [],
      operations: [
        createVisualOperation({ name: 'pkt_send', worstExecution: '1' }),
        createVisualOperation({ name: 'pkt_recv', worstExecution: '1.5' }),
        operation,
      ],
      transactions: [transaction],
      layout: {},
    };
    const projection = projectTimelineModel(model);
    expect(projection.reasons).toEqual([]);
    expect(projection.eligible).toBe(true);
    const networkSpec = projection.processors.find(
      (item) => item.name === 'fpn',
    );
    expect(networkSpec).toMatchObject({
      kind: 'network',
      speedFactor: 2,
      network: {
        networkType: 'Fixed_Priority_Network',
        maxBlocking: 0,
        transmission: 'HALF_DUPLEX',
      },
    });
    expect(networkSpec?.network?.drivers).toHaveLength(1);
    expect(networkSpec?.network?.drivers?.[0]).toMatchObject({
      packetServer: 'pkt_srv',
      packetSendOperation: 'pkt_send',
      packetReceiveOperation: 'pkt_recv',
    });

    const result = simulateTimelineSystem(projection, 10);
    expect(result.deadlocks).toBeUndefined();
    const networkIndex = projection.processors.findIndex(
      (item) => item.name === 'fpn',
    );
    const cpuIndex = projection.processors.findIndex(
      (item) => item.name === 'cpu',
    );
    const networkSlice = result.slices.find(
      (slice) => slice.processorIndex === networkIndex,
    );
    expect(networkSlice).toMatchObject({
      processorIndex: networkIndex,
      start: 0,
      end: 2,
    });
    const driverOverheads = (result.overheadSlices ?? []).filter(
      (slice) => slice.kind === 'network_driver',
    );
    expect(driverOverheads).toHaveLength(2);
    expect(driverOverheads[0]).toMatchObject({
      processorIndex: cpuIndex,
      serverName: 'pkt_srv',
      start: 0,
      end: 1,
    });
    expect(driverOverheads[0].label).toContain('Driver pkt_send send');
    expect(driverOverheads[1]).toMatchObject({
      processorIndex: cpuIndex,
      serverName: 'pkt_srv',
      start: 2,
      end: 3.5,
    });
    expect(driverOverheads[1].label).toContain('Driver pkt_recv receive');
  });

  it('simulates EDF network servers on Fixed_Priority_Network non-preemptively', () => {
    const base = buildGeneralModel({
      processors: [{ name: 'cpu', policy: 'fixed_priority' }],
      tasks: [],
    });
    const network = createVisualNetwork({
      name: 'red',
      type: 'Fixed_Priority_Network',
      maxPriority: '100',
      minPriority: '1',
      packetWorstOverhead: '0',
    });
    const server = createVisualServer(network.name, {
      name: 'net_edf',
      policy: 'edf',
      deadline: '5',
      preassigned: false,
    });
    const operation = createVisualOperation({
      name: 'tx_op',
      worstExecution: '2',
    });
    const external = createVisualExternalEvent('e_tx', {
      period: '10',
      phase: '0',
    });
    const tx = createVisualTransaction('tx', {
      externalEvents: [external],
      internalEvents: [
        createVisualInternalEvent('o_tx', {
          deadline: '10',
          timingType: 'Hard_Global_Deadline',
          referencedEvent: external.name,
        }),
      ],
      handlers: [
        createVisualEventHandler({
          type: 'Activity',
          inputEvent: external.name,
          outputEvent: 'o_tx',
          operation: operation.name,
          server: server.name,
        }),
      ],
    });
    const model: VisualModel = {
      ...base,
      networks: [network],
      servers: [server],
      operations: [operation],
      transactions: [tx],
    };
    const projection = projectTimelineModel(model);
    expect(projection.reasons).toEqual([]);
    expect(projection.eligible).toBe(true);
    expect(projection.processors.find((p) => p.id === network.id)?.policy).toBe(
      'edf',
    );
    expect(projection.tasks[0].serverPolicy).toBe('edf');
    const result = simulateTimelineSystem(projection, 10);
    expect(flatSlices(result)).toEqual([['tx', 0, 2]]);
  });

  it('projects every bundled example without unsupported-construct rejections', () => {
    const bundledExamples = [
      'aperiodic_example',
      'e1',
      'e2',
      'caseva_example',
      'edf_example',
      'example_5_3_5_4',
      'example_5_2_4_1',
      'example_5_3_5_2',
      'np_example1_mast',
      'np_table_16',
      'example_5_1_2_2',
      'lehoczky_example_3',
      'edf_uni_processor_3_tasks',
      'example_5_3_5_1',
      'example_5_3_5_3',
      'example_5_3_6_4',
      'example_5_3_7_1',
      'polling_server_example',
      'sporadic_server_example',
      'example_5_2_4_2',
      'controller',
      'caseva_multi',
      'example_EDF_3Proc_6Tran',
      'example_EDF_5Proc_8Tran',
      'di_natale_preemptible',
      'di_natale_non_preemptible',
      'di_natale_w_shared_resource',
      'simple_fork_join_3proc',
      'simple_fork_merge_3proc',
      'example_with_offsets',
      'example_with_delays',
      'example_rate_divisor_1',
      'simple_fork',
      'simple_fork_join',
      'example_8_3_1',
      'example_9_3_4',
      'linear_transactions_only',
      'simple_message',
      'scada_dist',
    ];
    expect(bundledExamples).toHaveLength(39);
    const dir = path.resolve(
      process.cwd(),
      '..',
      'third_party',
      'mast',
      'examples',
    );
    const failures: string[] = [];
    for (const example of bundledExamples) {
      const parsed = parseMastToVisual(
        readFileSync(path.join(dir, `${example}.txt`), 'utf8'),
      );
      const projection = projectTimelineModel(parsed.model);
      if (!projection.eligible) {
        failures.push(`${example}: ${projection.reasons.join(' | ')}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('projects and simulates bundled Polling, Sporadic Server, Interrupt_FP and Bursty examples', () => {
    const examples = [
      'polling_server_example',
      'sporadic_server_example',
      'example_5_1_2_2',
      'example_5_3_5_1',
      'example_5_3_5_2',
      'example_5_3_5_3',
      'example_5_3_5_4',
      'bursty-polling-simple',
      'example_5_3_6_1',
    ];
    for (const name of examples) {
      const text = readFileSync(
        path.resolve(
          process.cwd(),
          '..',
          'third_party',
          'mast',
          'examples',
          `${name}.txt`,
        ),
        'utf8',
      );
      const parsed = parseMastToVisual(text);
      expect(parsed.parsed, name).toBe(true);
      const projection = projectTimelineModel(parsed.model);
      expect(
        projection.eligible,
        `${name}: ${projection.reasons.join('; ')}`,
      ).toBe(true);
      const horizon = Math.min(
        MAX_TIMELINE_HORIZON,
        Math.max(200, defaultTimelineHorizon(projection)),
      );
      const result = simulateTimelineSystem(projection, horizon);
      expect(result.jobs.length, name).toBeGreaterThan(0);
      expect(result.truncated, name).toBe(false);
    }
    const polling = parseMastToVisual(
      readFileSync(
        path.resolve(
          process.cwd(),
          '..',
          'third_party',
          'mast',
          'examples',
          'polling_server_example.txt',
        ),
        'utf8',
      ),
    );
    const pollingProjection = projectTimelineModel(polling.model);
    expect(
      pollingProjection.tasks.find((task) => task.serverName === 's4'),
    ).toMatchObject({
      serverPolicy: 'polling',
      pollingPeriod: 6,
      pollingWorstOverhead: 0,
    });
    const sporadic = parseMastToVisual(
      readFileSync(
        path.resolve(
          process.cwd(),
          '..',
          'third_party',
          'mast',
          'examples',
          'sporadic_server_example.txt',
        ),
        'utf8',
      ),
    );
    expect(
      projectTimelineModel(sporadic.model).tasks.find(
        (task) => task.serverName === 't4',
      ),
    ).toMatchObject({
      serverPolicy: 'sporadic_server',
      sporadicNormalPriority: 5,
      sporadicBackgroundPriority: 1,
      sporadicInitialCapacity: 2,
      sporadicReplenishmentPeriod: 10,
      sporadicMaxPendingReplenishments: 1,
    });
    const interrupts = parseMastToVisual(
      readFileSync(
        path.resolve(
          process.cwd(),
          '..',
          'third_party',
          'mast',
          'examples',
          'example_5_1_2_2.txt',
        ),
        'utf8',
      ),
    );
    expect(
      projectTimelineModel(interrupts.model).tasks.find(
        (task) => task.serverName === 'Int_2',
      ),
    ).toMatchObject({
      serverPolicy: 'interrupt_fp',
      interruptPriority: 101,
    });
  });

  it('simulates the bundled three-processor fork/join and fork/merge examples', () => {
    for (const name of ['simple_fork_join_3proc', 'simple_fork_merge_3proc']) {
      const text = readFileSync(
        path.resolve(
          process.cwd(),
          '..',
          'third_party',
          'mast',
          'examples',
          `${name}.txt`,
        ),
        'utf8',
      );
      const parsed = parseMastToVisual(text);
      expect(parsed.parsed, name).toBe(true);
      const projection = projectTimelineModel(parsed.model);
      expect(
        projection.eligible,
        `${name}: ${projection.reasons.join('; ')}`,
      ).toBe(true);
      expect(projection.processors, name).toHaveLength(3);
      const result = simulateTimelineSystem(projection, 200);
      expect(result.transactions?.[0].taskNames, name).toHaveLength(4);
      expect(result.transactions?.[0].handlers.length, name).toBeGreaterThan(4);
      expect(result.transactionJobs?.length, name).toBeGreaterThan(0);
      const completed = result.transactionJobs?.find((job) => job.finish !== null);
      expect(completed, name).toBeTruthy();
    }
  });
});
