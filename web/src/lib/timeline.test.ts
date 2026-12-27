import { describe, expect, it } from 'vitest';
import {
  createDefaultVisualModel,
  createEmptyVisualModel,
  createVisualEventHandler,
  createVisualExternalEvent,
  createVisualInternalEvent,
  createVisualOperation,
  createVisualProcessor,
  createVisualScheduler,
  createVisualServer,
  createVisualSharedResource,
  createVisualTransaction,
  type ExternalEventType,
  type ServerPolicy,
  type SharedResourceType,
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
  simulateTimeline,
  simulateTimelineSystem,
} from './timeline';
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

    const tooLarge = buildModel([
      { name: 'a', wcet: '1', period: '17', deadline: '17' },
      { name: 'b', wcet: '1', period: '19', deadline: '19' },
      { name: 'c', wcet: '1', period: '23', deadline: '23' },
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
  priority?: string;
  schedulingDeadline?: string;
  resources?: string[];
  eventType?: ExternalEventType;
  serverPolicy?: ServerPolicy;
  operationType?: 'Simple' | 'Composite' | 'Enclosing';
}

interface GeneralModelSpec {
  processors: Array<{
    name: string;
    policy?: 'fixed_priority' | 'edf';
    speedFactor?: string;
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
      }),
    ),
    schedulers: spec.processors.map((processor) =>
      createVisualScheduler(processor.name, {
        name: `sched_${processor.name}`,
        hostProcessor: processor.name,
        policy: processor.policy ?? 'fixed_priority',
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
      priority: task.priority ?? '1',
      deadline: task.schedulingDeadline ?? task.deadline,
      preassigned: true,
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

  it('reports unsupported constructs with failing reasons', () => {
    const bursty = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'task',
          processor: 'cpu',
          wcet: '1',
          period: '5',
          deadline: '5',
          eventType: 'Bursty',
        },
      ],
    });
    expect(projectTimelineModel(bursty).eligible).toBe(false);
    expect(projectTimelineModel(bursty).reasons.join(' ')).toContain(
      'Bursty',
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
    expect(projectTimelineModel(jitter).reasons.join(' ')).toContain(
      'jitter',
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

    const polling = buildGeneralModel({
      processors: [{ name: 'cpu' }],
      tasks: [
        {
          name: 'task',
          processor: 'cpu',
          wcet: '1',
          period: '5',
          deadline: '5',
          serverPolicy: 'polling',
        },
      ],
    });
    expect(projectTimelineModel(polling).reasons.join(' ')).toContain(
      'not simulated yet',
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
    expect(projectTimelineModel(sharedAcrossProcessors).reasons.join(' ')).toContain(
      'multiple processors',
    );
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
});
