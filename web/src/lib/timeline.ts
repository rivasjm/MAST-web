import type { SimpleTaskProjection, SimpleTaskResource } from './simpleTasks';

export type TimelinePolicy = 'fixed_priority' | 'edf';
export type TimelineView = 'processor' | 'task';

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
}

export interface TimelineSlice {
  jobId: string;
  taskId: string;
  taskIndex: number;
  start: number;
  end: number;
  resources: string[];
}

export interface TimelineJob {
  id: string;
  taskId: string;
  taskIndex: number;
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
  policy: TimelinePolicy;
  tasks: TimelineTaskMeta[];
  resources: SimpleTaskResource[];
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

/** Default horizon: one hyperperiod when reasonable, otherwise 2x longest period. */
export function defaultTimelineHorizon(projection: SimpleTaskProjection): number {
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
 * Exact hyperperiod (least common multiple of task periods) used by the magic
 * wand button. Capped at MAX_TIMELINE_HORIZON when the LCM is larger.
 */
export function hyperperiodTimelineHorizon(
  projection: SimpleTaskProjection,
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
  }));
}

interface SimJob extends TimelineJob {
  remaining: number;
  /** Absolute EDF scheduling deadline (server scheduling deadline + release). */
  schedulingDeadline: number;
  taskMeta: TimelineTaskMeta;
  order: number;
  sliceStart: number | null;
}

/**
 * Deterministic uniprocessor simulator for the Simple editor subset:
 * independent periodic tasks, synchronous release at t=0, WCET execution,
 * Fixed Priority or EDF, no overheads. Immediate_Ceiling_Resource locks are
 * acquired for the whole task execution and raise the holder priority/urgency
 * to the resource ceiling.
 */
export function simulateTimeline(
  projection: SimpleTaskProjection,
  policy: TimelinePolicy,
  horizonInput: number,
): TimelineResult {
  const horizon = Math.max(
    0.01,
    Math.min(
      MAX_TIMELINE_HORIZON,
      Number.isFinite(horizonInput) && horizonInput > 0 ? horizonInput : 100,
    ),
  );
  const tasks = taskMetaFromProjection(projection);
  const resources = projection.resources;
  const resourceCeiling = new Map<string, number>();
  const resourceRelativeDeadline = new Map<string, number>();

  for (const resource of resources) {
    const users = tasks.filter((task) => task.resourceIds.includes(resource.id));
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

  const jobs: SimJob[] = [];
  const allSlices: TimelineSlice[] = [];
  const lockedBy = new Map<string, SimJob>();
  const nextRelease = tasks.map(() => 0);
  let now = 0;
  let current: SimJob | null = null;
  let truncated = false;
  let events = 0;
  let finishCount = 0;
  let jobSeq = 0;

  const heldResourceIds = (job: SimJob): string[] =>
    job.resourceIds.filter((id) => lockedBy.get(id) === job);

  const releaseUpTo = (time: number) => {
    if (truncated) return;
    for (const task of tasks) {
      const period = toNumber(task.period);
      const wcet = toNumber(task.wcet);
      const deadline = toNumber(task.deadline);
      const schedulingDeadline = toNumber(task.schedulingDeadline);
      if (!(period > 0) || !(wcet > 0) || !(deadline > 0)) continue;
      while (nextRelease[task.index] < time - 1e-9 || Math.abs(nextRelease[task.index] - time) <= 1e-9) {
        if (nextRelease[task.index] >= horizon - 1e-9) break;
        if (jobs.length >= MAX_TIMELINE_EVENTS) {
          truncated = true;
          break;
        }
        const release = nextRelease[task.index];
        const effectiveSchedulingDeadline =
          Number.isFinite(schedulingDeadline) && schedulingDeadline > 0
            ? schedulingDeadline
            : deadline;
        const job: SimJob = {
          id: `job-${jobSeq}`,
          taskId: task.id,
          taskIndex: task.index,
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
          remaining: wcet,
          taskMeta: task,
          order: jobSeq,
          sliceStart: null,
        };
        jobSeq += 1;
        jobs.push(job);
        nextRelease[task.index] += period;
        if (nextRelease[task.index] > horizon + period * 2) break;
      }
    }
  };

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
        Math.min(min, resourceRelativeDeadline.get(id) ?? Number.POSITIVE_INFINITY),
      Number.POSITIVE_INFINITY,
    );
  };

  const effectivePriority = (job: SimJob): number => {
    const base = toNumber(job.taskMeta.priority);
    const safeBase = Number.isFinite(base) ? base : Number.NEGATIVE_INFINITY;
    return Math.max(safeBase, heldCeilingPriority(job));
  };

  const effectiveDeadline = (job: SimJob): number => {
    const base = job.schedulingDeadline;
    const ceiling = heldCeilingRelativeDeadline(job);
    if (!Number.isFinite(ceiling)) return base;
    return Math.min(base, job.release + ceiling);
  };

  const systemCeiling = (): number | null => {
    let max = Number.NEGATIVE_INFINITY;
    for (const [resourceId, owner] of lockedBy) {
      if (!owner || owner.finish !== null) continue;
      const ceiling = resourceCeiling.get(resourceId);
      if (ceiling !== undefined) max = Math.max(max, ceiling);
    }
    return Number.isFinite(max) ? max : null;
  };

  const systemCeilingDeadline = (): number | null => {
    let min = Number.POSITIVE_INFINITY;
    for (const [resourceId, owner] of lockedBy) {
      if (!owner || owner.finish !== null) continue;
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
      const base = toNumber(job.taskMeta.priority);
      return Number.isFinite(base) ? base > ceiling + 1e-9 : false;
    }
    const ceilingDeadline = systemCeilingDeadline();
    if (ceilingDeadline === null) return true;
    return job.deadline < now + ceilingDeadline - 1e-9;
  };

  const pickNext = (): SimJob | null => {
    let best: SimJob | null = null;
    for (const job of jobs) {
      if (job.finish !== null || job.remaining <= 1e-9) continue;
      const isCurrent = job === current;
      if (!isCurrent && !canRun(job)) continue;
      if (isCurrent) {
        // A running job is always a candidate unless it completed.
      }
      if (!best) {
        best = job;
        continue;
      }
      const bestIsCurrent = best === current;
      if (policy === 'fixed_priority') {
        const a = effectivePriority(job);
        const b = effectivePriority(best);
        if (a > b + 1e-9) best = job;
        else if (Math.abs(a - b) <= 1e-9) {
          if (isCurrent && !bestIsCurrent) best = job;
          else if (isCurrent === bestIsCurrent && job.order < best.order) best = job;
        }
      } else {
        const a = effectiveDeadline(job);
        const b = effectiveDeadline(best);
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
      start: job.sliceStart,
      end: endTime,
      resources: [...job.resourceNames],
    };
    job.slices.push(slice);
    allSlices.push(slice);
    job.sliceStart = null;
  };

  if (tasks.length > 0 && horizon > 0) {
    releaseUpTo(0);
    while (now < horizon - 1e-9 && events < MAX_TIMELINE_EVENTS) {
      releaseUpTo(now);
      const next = pickNext();
      if (!next) {
        let nextReleaseTime = Number.POSITIVE_INFINITY;
        for (const time of nextRelease) {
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
      for (const time of nextRelease) {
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
  }

  return {
    horizon,
    policy,
    tasks,
    resources,
    jobs: jobs.map((job) => {
      const unfinishedAndLate =
        job.finish === null && job.deadline < horizon - 1e-9;
      return {
        id: job.id,
        taskId: job.taskId,
        taskIndex: job.taskIndex,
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
