import type { SimpleTaskProjection, SimpleTaskResource } from './simpleTasks';

export type TimelinePolicy = 'fixed_priority' | 'edf';
export type TimelineServerPolicy =
  | 'fixed_priority'
  | 'non_preemptive_fp'
  | 'edf';
export type TimelineEventKind = 'periodic' | 'sporadic';
export type TimelineResourceProtocol =
  | 'Immediate_Ceiling'
  | 'Priority_Inheritance'
  | 'SRP';
export type TimelineView = 'processor' | 'task';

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
  eventKind: TimelineEventKind;
  eventName: string;
  period: string;
  phase: number;
  deadline: string;
  wcet: string;
  priority: string;
  schedulingDeadline: string;
  resourceIds: string[];
  resourceNames: string[];
}

export interface TimelineSystemProjection {
  eligible: boolean;
  reasons: string[];
  processors: TimelineProcessorSpec[];
  tasks: TimelineTaskSpec[];
  resources: TimelineResourceSpec[];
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
  resourceIds: string[];
  resourceNames: string[];
  processorId: string;
  processorIndex: number;
  processorName: string;
  policy: TimelinePolicy;
  serverPolicy: TimelineServerPolicy;
  eventKind: TimelineEventKind;
  phase: number;
}

export interface TimelineProcessorMeta {
  id: string;
  index: number;
  name: string;
  schedulerName: string;
  policy: TimelinePolicy;
  speedFactor: number;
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
  slices: TimelineSlice[];
  resourceIds: string[];
  resourceNames: string[];
}

export interface TimelineResult {
  horizon: number;
  /** Policy of the first processor (kept for single-processor compatibility). */
  policy: TimelinePolicy;
  mixedPolicies: boolean;
  processors: TimelineProcessorMeta[];
  tasks: TimelineTaskMeta[];
  resources: TimelineResourceSpec[];
  jobs: TimelineJob[];
  slices: TimelineSlice[];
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

export const MAX_TIMELINE_HORIZON = 5000;
export const MAX_TIMELINE_SLICES = 20000;
export const MAX_TIMELINE_EVENTS = 50000;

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
  const tasks: TimelineTaskSpec[] = projection.tasks.map((task) => ({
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
    eventName: `${task.name}_event`,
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
  }));
  return {
    eligible: projection.eligible,
    reasons: projection.reasons,
    processors: [processor],
    tasks,
    resources,
  };
}

function taskMetaFromSystem(
  projection: TimelineSystemProjection,
): TimelineTaskMeta[] {
  return projection.tasks.map((task, index) => {
    const processorIndex = Math.max(
      0,
      projection.processors.findIndex((processor) => processor.id === task.processorId),
    );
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
      resourceIds: [...task.resourceIds],
      resourceNames: [...task.resourceNames],
      processorId: task.processorId,
      processorIndex,
      processorName: task.processorName,
      policy: task.policy,
      serverPolicy: task.serverPolicy,
      eventKind: task.eventKind,
      phase: task.phase,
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
}

/**
 * Deterministic simulator for the Timeline page. Each processor runs its own
 * scheduler independently (cross-processor shared resources are rejected by
 * the projection). Tasks are transactions with one Periodic or Sporadic event
 * and one Activity / System_Timed_Activity handler. Supports Fixed Priority,
 * EDF and Non_Preemptible_FP servers, phases, WCET execution and the Immediate
 * Ceiling, Priority Inheritance and SRP shared-resource protocols at operation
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
  const tasks = taskMetaFromSystem(projection);
  const resources = projection.resources;
  const resourceById = new Map(resources.map((resource) => [resource.id, resource]));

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
    processors.push({
      id: orphanTasks[0].processorId || `processor-${index}`,
      index,
      name: orphanTasks[0].processorName || 'Processor',
      schedulerName: '',
      policy: orphanTasks[0].policy,
      speedFactor: 1,
      taskIndexes: orphanTasks.map((task) => task.index),
    });
  }

  const policies = new Set(processors.map((processor) => processor.policy));
  const mixedPolicies = policies.size > 1;
  const primaryPolicy: TimelinePolicy =
    processors[0]?.policy ?? 'fixed_priority';

  const jobs: SimJob[] = [];
  const allSlices: TimelineSlice[] = [];
  let truncated = false;
  let events = 0;
  let finishCount = 0;
  let jobSeq = 0;

  for (const processor of processors) {
    const processorTasks = processor.taskIndexes
      .map((index) => tasks[index])
      .filter((task): task is TimelineTaskMeta => Boolean(task));
    if (processorTasks.length === 0) continue;
    const policy = processor.policy;

    const resourceCeiling = new Map<string, number>();
    const resourceRelativeDeadline = new Map<string, number>();
    for (const resource of resources) {
      if (resource.protocol === 'Priority_Inheritance') continue;
      const users = processorTasks.filter((task) =>
        task.resourceIds.includes(resource.id),
      );
      if (users.length === 0) continue;
      if (policy === 'fixed_priority') {
        const ceiling = users.reduce((max, task) => {
          const priority = toNumber(task.priority);
          return Number.isFinite(priority) ? Math.max(max, priority) : max;
        }, Number.NEGATIVE_INFINITY);
        if (Number.isFinite(ceiling)) resourceCeiling.set(resource.id, ceiling);
      } else {
        const ceiling = users.reduce((min, task) => {
          const scheduling = toNumber(task.schedulingDeadline);
          const taskDeadline = toNumber(task.deadline);
          const relative =
            Number.isFinite(scheduling) && scheduling > 0
              ? scheduling
              : taskDeadline;
          return Number.isFinite(relative) ? Math.min(min, relative) : min;
        }, Number.POSITIVE_INFINITY);
        if (Number.isFinite(ceiling)) {
          resourceRelativeDeadline.set(resource.id, ceiling);
        }
      }
    }

    const lockedBy = new Map<string, SimJob>();
    const nextRelease = new Map<number, number>();
    for (const task of processorTasks) {
      nextRelease.set(
        task.index,
        task.eventKind === 'periodic' && Number.isFinite(task.phase) && task.phase > 0
          ? task.phase
          : 0,
      );
    }
    let now = 0;
    let current: SimJob | null = null;

    const heldResourceIds = (job: SimJob): string[] =>
      job.resourceIds.filter((id) => lockedBy.get(id) === job);

    const heldCeilingPriority = (job: SimJob): number => {
      const held = heldResourceIds(job);
      if (held.length === 0) return Number.NEGATIVE_INFINITY;
      return held.reduce(
        (max, id) => Math.max(max, resourceCeiling.get(id) ?? Number.NEGATIVE_INFINITY),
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
            resourceRelativeDeadline.get(id) ?? Number.POSITIVE_INFINITY,
          ),
        Number.POSITIVE_INFINITY,
      );
    };

    const basePriority = (job: SimJob): number =>
      Number.isFinite(job.priorityValue)
        ? job.priorityValue
        : Number.NEGATIVE_INFINITY;

    const effectivePriorities = (): Map<string, number> => {
      const map = new Map<string, number>();
      for (const job of jobs) {
        if (job.processorIndex !== processor.index) continue;
        if (job.finish !== null || job.remaining <= 1e-9) continue;
        map.set(job.id, Math.max(basePriority(job), heldCeilingPriority(job)));
      }
      // Priority Inheritance: a holder inherits the highest effective
      // priority of jobs waiting for a PI resource it owns.
      for (let iteration = 0; iteration < processorTasks.length + 1; iteration += 1) {
        let changed = false;
        for (const holder of jobs) {
          if (holder.finish !== null || holder.remaining <= 1e-9) continue;
          if (holder.processorIndex !== processor.index) continue;
          for (const waiter of jobs) {
            if (waiter === holder || waiter.finish !== null || waiter.remaining <= 1e-9) {
              continue;
            }
            if (waiter.processorIndex !== processor.index || waiter.started) continue;
            const waitsForHolder = waiter.resourceIds.some(
              (id) =>
                resourceById.get(id)?.protocol === 'Priority_Inheritance' &&
                lockedBy.get(id) === holder,
            );
            if (!waitsForHolder) continue;
            const waiterPriority = map.get(waiter.id);
            if (
              waiterPriority !== undefined &&
              waiterPriority > (map.get(holder.id) ?? Number.NEGATIVE_INFINITY) + 1e-9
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
      const map = new Map<string, number>();
      for (const job of jobs) {
        if (job.processorIndex !== processor.index) continue;
        if (job.finish !== null || job.remaining <= 1e-9) continue;
        let value = job.schedulingDeadline;
        const ceiling = heldCeilingRelativeDeadline(job);
        if (Number.isFinite(ceiling)) {
          value = Math.min(value, job.release + ceiling);
        }
        map.set(job.id, value);
      }
      // Deadline inheritance for PI resources under EDF.
      for (let iteration = 0; iteration < processorTasks.length + 1; iteration += 1) {
        let changed = false;
        for (const holder of jobs) {
          if (holder.finish !== null || holder.remaining <= 1e-9) continue;
          if (holder.processorIndex !== processor.index) continue;
          for (const waiter of jobs) {
            if (waiter === holder || waiter.finish !== null || waiter.remaining <= 1e-9) {
              continue;
            }
            if (waiter.processorIndex !== processor.index || waiter.started) continue;
            const waitsForHolder = waiter.resourceIds.some(
              (id) =>
                resourceById.get(id)?.protocol === 'Priority_Inheritance' &&
                lockedBy.get(id) === holder,
            );
            if (!waitsForHolder) continue;
            const waiterDeadline = map.get(waiter.id);
            if (
              waiterDeadline !== undefined &&
              waiterDeadline < (map.get(holder.id) ?? Number.POSITIVE_INFINITY) - 1e-9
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

    const systemCeiling = (): number | null => {
      let max = Number.NEGATIVE_INFINITY;
      for (const [resourceId, owner] of lockedBy) {
        if (!owner || owner.finish !== null) continue;
        if (owner.processorIndex !== processor.index) continue;
        const ceiling = resourceCeiling.get(resourceId);
        if (ceiling !== undefined) max = Math.max(max, ceiling);
      }
      return Number.isFinite(max) ? max : null;
    };

    const systemCeilingDeadline = (): number | null => {
      let min = Number.POSITIVE_INFINITY;
      for (const [resourceId, owner] of lockedBy) {
        if (!owner || owner.finish !== null) continue;
        if (owner.processorIndex !== processor.index) continue;
        const ceiling = resourceRelativeDeadline.get(resourceId);
        if (ceiling !== undefined) min = Math.min(min, ceiling);
      }
      return Number.isFinite(min) ? min : null;
    };

    const canRun = (job: SimJob): boolean => {
      if (job.remaining <= 1e-9) return false;
      const alreadyHolds = heldResourceIds(job).length > 0;
      if (!job.started) {
        for (const id of job.resourceIds) {
          const owner = lockedBy.get(id);
          if (owner && owner !== job) return false;
        }
      }
      if (alreadyHolds) return true;
      if (policy === 'fixed_priority') {
        const ceiling = systemCeiling();
        if (ceiling === null) return true;
        const base = basePriority(job);
        return Number.isFinite(base) ? base > ceiling + 1e-9 : false;
      }
      const ceilingDeadline = systemCeilingDeadline();
      if (ceilingDeadline === null) return true;
      return job.deadline < now + ceilingDeadline - 1e-9;
    };

    const pickNext = (): SimJob | null => {
      if (
        current &&
        current.started &&
        current.remaining > 1e-9 &&
        current.finish === null &&
        current.taskMeta.serverPolicy === 'non_preemptive_fp'
      ) {
        return current;
      }
      const priorities = policy === 'fixed_priority' ? effectivePriorities() : null;
      const deadlines = policy === 'edf' ? effectiveDeadlines() : null;
      let best: SimJob | null = null;
      for (const job of jobs) {
        if (job.processorIndex !== processor.index) continue;
        if (job.finish !== null || job.remaining <= 1e-9) continue;
        const isCurrent = job === current;
        if (!isCurrent && !canRun(job)) continue;
        if (!best) {
          best = job;
          continue;
        }
        const bestIsCurrent = best === current;
        if (policy === 'fixed_priority') {
          const a = priorities?.get(job.id) ?? basePriority(job);
          const b = priorities?.get(best.id) ?? basePriority(best);
          if (a > b + 1e-9) best = job;
          else if (Math.abs(a - b) <= 1e-9) {
            if (isCurrent && !bestIsCurrent) best = job;
            else if (isCurrent === bestIsCurrent && job.order < best.order) best = job;
          }
        } else {
          const a = deadlines?.get(job.id) ?? job.schedulingDeadline;
          const b = deadlines?.get(best.id) ?? best.schedulingDeadline;
          if (a < b - 1e-9) best = job;
          else if (Math.abs(a - b) <= 1e-9) {
            if (isCurrent && !bestIsCurrent) best = job;
            else if (isCurrent === bestIsCurrent && job.order < best.order) best = job;
          }
        }
      }
      return best;
    };

    const closeSlice = (job: SimJob, endTime: number) => {
      if (job.sliceStart === null || endTime <= job.sliceStart + 1e-9) {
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

    const releaseUpTo = (time: number) => {
      if (truncated) return;
      for (const task of processorTasks) {
        const period = toNumber(task.period);
        const wcet = toNumber(task.wcet);
        const deadline = toNumber(task.deadline);
        const schedulingDeadline = toNumber(task.schedulingDeadline);
        const priority = toNumber(task.priority);
        if (!(period > 0) || !(wcet > 0) || !(deadline > 0)) continue;
        const execution = wcet / processor.speedFactor;
        let next = nextRelease.get(task.index) ?? 0;
        while (next <= time + 1e-9) {
          if (next >= horizon - 1e-9) break;
          if (jobs.length >= MAX_TIMELINE_EVENTS) {
            truncated = true;
            break;
          }
          const release = next;
          const effectiveSchedulingDeadline =
            Number.isFinite(schedulingDeadline) && schedulingDeadline > 0
              ? schedulingDeadline
              : deadline;
          const job: SimJob = {
            id: `job-${jobSeq}`,
            taskId: task.id,
            taskIndex: task.index,
            processorIndex: processor.index,
            taskName: task.name,
            release,
            deadline: release + deadline,
            schedulingDeadline: release + effectiveSchedulingDeadline,
            finish: null,
            missed: false,
            started: false,
            slices: [],
            resourceIds: [...task.resourceIds],
            resourceNames: [...task.resourceNames],
            remaining: execution,
            priorityValue: priority,
            taskMeta: task,
            order: jobSeq,
            sliceStart: null,
          };
          jobSeq += 1;
          jobs.push(job);
          next += period;
          if (next > horizon + period * 2) break;
        }
        nextRelease.set(task.index, next);
      }
    };

    releaseUpTo(0);
    while (now < horizon - 1e-9 && events < MAX_TIMELINE_EVENTS) {
      releaseUpTo(now);
      const next = pickNext();
      if (!next) {
        let nextReleaseTime = Number.POSITIVE_INFINITY;
        for (const task of processorTasks) {
          const time = nextRelease.get(task.index) ?? Number.POSITIVE_INFINITY;
          if (time > now + 1e-9 && time < horizon) {
            nextReleaseTime = Math.min(nextReleaseTime, time);
          }
        }
        if (!Number.isFinite(nextReleaseTime)) break;
        now = nextReleaseTime;
        events += 1;
        continue;
      }
      if (next !== current) {
        if (current) closeSlice(current, now);
        current = next;
        if (!next.started) {
          next.started = true;
          for (const id of next.resourceIds) {
            if (!lockedBy.has(id)) lockedBy.set(id, next);
          }
          next.sliceStart = now;
        } else if (next.sliceStart === null) {
          next.sliceStart = now;
        }
      } else if (current.sliceStart === null) {
        current.sliceStart = now;
      }

      let nextReleaseTime = Number.POSITIVE_INFINITY;
      for (const task of processorTasks) {
        const time = nextRelease.get(task.index) ?? Number.POSITIVE_INFINITY;
        if (time > now + 1e-9) nextReleaseTime = Math.min(nextReleaseTime, time);
      }
      const nextStop = Math.min(horizon, nextReleaseTime);
      const available = Math.max(0, nextStop - now);
      if (!Number.isFinite(available) || available <= 1e-9) {
        if (nextReleaseTime <= horizon + 1e-9) {
          now = Math.max(now, nextReleaseTime);
          events += 1;
          continue;
        }
        break;
      }
      if (current.remaining <= available + 1e-9) {
        now += current.remaining;
        current.remaining = 0;
        closeSlice(current, now);
        current.finish = now;
        current.missed = now > current.deadline + 1e-9;
        for (const id of [...lockedBy.keys()]) {
          if (lockedBy.get(id) === current) lockedBy.delete(id);
        }
        finishCount += 1;
        current = null;
        events += 1;
      } else {
        current.remaining -= available;
        now = nextStop;
        if (now >= horizon - 1e-9) {
          closeSlice(current, horizon);
          if (horizon > current.deadline + 1e-9) current.missed = true;
          current.sliceStart = null;
          current = null;
          break;
        }
        events += 1;
      }
      if (events >= MAX_TIMELINE_EVENTS || allSlices.length >= MAX_TIMELINE_SLICES) {
        truncated = true;
        if (current) closeSlice(current, now);
        break;
      }
    }
    if (current && current.sliceStart !== null) {
      closeSlice(current, Math.min(horizon, now));
    }
    if (truncated) break;
  }

  return {
    horizon,
    policy: primaryPolicy,
    mixedPolicies,
    processors,
    tasks,
    resources,
    jobs: jobs.map((job) => {
      const unfinishedAndLate =
        job.finish === null && job.deadline < horizon - 1e-9;
      return {
        id: job.id,
        taskId: job.taskId,
        taskIndex: job.taskIndex,
        processorIndex: job.processorIndex,
        taskName: job.taskName,
        release: job.release,
        deadline: job.deadline,
        finish: job.finish,
        missed: job.missed || unfinishedAndLate,
        started: job.started,
        slices: job.slices,
        resourceIds: job.resourceIds,
        resourceNames: job.resourceNames,
      };
    }),
    slices: allSlices,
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
