import type { ParsedRun } from './mastOutput';
import { buildTaskRows } from './modelStructure';
import type {
  TimelineJob,
  TimelineResult,
  TimelineTaskMeta,
} from './timeline';

export interface TimelineJobStat {
  id: string;
  jobNumber: number;
  release: number;
  deadline: number;
  start: number | null;
  finish: number | null;
  response: number | null;
  execution: number;
  sliceCount: number;
  missed: boolean;
  unfinished: boolean;
  isWorstResponse: boolean;
}

export interface TimelineAggregateStats {
  jobs: number;
  completed: number;
  missed: number;
  unfinished: number;
  execution: number;
  busyPercent: number;
  worstResponse: number | null;
  worstJobNumber: number | null;
  worstJobId: string | null;
}

export interface TimelineTransactionStats extends TimelineAggregateStats {
  id: string;
  name: string;
  color: string;
  /** Tasks currently grouped in this transaction (one in the Simple subset). */
  taskIds: string[];
  taskNames: string[];
  /**
   * Jobs for the transaction. In the current uniprocessor Simple subset each
   * transaction has one task, so these match that task's jobs; future
   * multi-task/end-to-end transactions can aggregate their flow here.
   */
  jobStats: TimelineJobStat[];
}

export interface TimelineTaskStats extends TimelineAggregateStats {
  task: TimelineTaskMeta;
  jobStats: TimelineJobStat[];
}

export interface TimelineGlobalWorst {
  taskId: string;
  taskName: string;
  jobId: string;
  jobNumber: number;
  response: number;
}

export interface TimelineProcessorStats {
  busy: number;
  idle: number;
  busyPercent: number;
  slices: number;
  jobs: number;
  completed: number;
  missed: number;
  unfinished: number;
  worstResponse: number | null;
  worstTaskName: string | null;
  worstJobNumber: number | null;
  worstJobId: string | null;
}

export interface TimelineStats {
  processor: TimelineProcessorStats;
  transactions: TimelineTransactionStats[];
  tasks: TimelineTaskStats[];
  globalWorst: TimelineGlobalWorst | null;
}

export interface AnalysisWcrtEntry {
  value: string;
  unbounded: boolean;
}

function safeNumber(value: string): number | null {
  const numeric = Number(value.replace(',', '.').trim());
  return Number.isFinite(numeric) ? numeric : null;
}

function isUnboundedValue(value: string): boolean {
  return /E\+?100\b/i.test(value) || /\binf/i.test(value);
}

function aggregateTaskJobs(
  task: TimelineTaskMeta,
  rawJobs: TimelineJob[],
  horizon: number,
): { stats: TimelineTaskStats; worst: TimelineGlobalWorst | null } {
  const ordered = [...rawJobs].sort(
    (a, b) => a.release - b.release || a.id.localeCompare(b.id),
  );
  let worstResponse: number | null = null;
  let worstJobId: string | null = null;
  let worstJobNumber: number | null = null;
  let worstGlobal: TimelineGlobalWorst | null = null;

  const jobStats: TimelineJobStat[] = ordered.map((job, index) => {
    const jobNumber = index + 1;
    const start = job.slices.length
      ? Math.min(...job.slices.map((slice) => slice.start))
      : null;
    const execution = job.slices.reduce(
      (sum, slice) => sum + Math.max(0, slice.end - slice.start),
      0,
    );
    const response =
      job.finish !== null ? Math.max(0, job.finish - job.release) : null;
    if (response !== null && (worstResponse === null || response > worstResponse)) {
      worstResponse = response;
      worstJobId = job.id;
      worstJobNumber = jobNumber;
      worstGlobal = {
        taskId: task.id,
        taskName: task.name,
        jobId: job.id,
        jobNumber,
        response,
      };
    }
    return {
      id: job.id,
      jobNumber,
      release: job.release,
      deadline: job.deadline,
      start,
      finish: job.finish,
      response,
      execution,
      sliceCount: job.slices.length,
      missed: job.missed,
      unfinished: job.finish === null,
      isWorstResponse: false,
    };
  });

  let executionTotal = 0;
  let completed = 0;
  let missed = 0;
  let unfinished = 0;
  for (const job of jobStats) {
    executionTotal += job.execution;
    if (job.unfinished) unfinished += 1;
    else completed += 1;
    if (job.missed) missed += 1;
    if (job.id === worstJobId) job.isWorstResponse = true;
  }
  return {
    stats: {
      task,
      jobs: jobStats.length,
      completed,
      missed,
      unfinished,
      execution: executionTotal,
      busyPercent: horizon > 0 ? (executionTotal / horizon) * 100 : 0,
      worstResponse,
      worstJobNumber,
      worstJobId,
      jobStats,
    },
    worst: worstGlobal,
  };
}

export function computeTimelineStats(result: TimelineResult): TimelineStats {
  const horizon = result.horizon > 0 ? result.horizon : 1;
  const jobsByTask = new Map<number, TimelineJob[]>();
  for (const job of result.jobs) {
    const list = jobsByTask.get(job.taskIndex) ?? [];
    list.push(job);
    jobsByTask.set(job.taskIndex, list);
  }

  const tasks: TimelineTaskStats[] = [];
  const transactions: TimelineTransactionStats[] = [];
  let globalWorst: TimelineGlobalWorst | null = null;
  for (const task of result.tasks) {
    const { stats, worst } = aggregateTaskJobs(
      task,
      jobsByTask.get(task.index) ?? [],
      horizon,
    );
    tasks.push(stats);
    transactions.push({
      id: task.id,
      name: task.name,
      color: task.color,
      taskIds: [task.id],
      taskNames: [task.name],
      jobStats: stats.jobStats,
      jobs: stats.jobs,
      completed: stats.completed,
      missed: stats.missed,
      unfinished: stats.unfinished,
      execution: stats.execution,
      busyPercent: stats.busyPercent,
      worstResponse: stats.worstResponse,
      worstJobNumber: stats.worstJobNumber,
      worstJobId: stats.worstJobId,
    });
    if (
      worst &&
      (globalWorst === null || worst.response > globalWorst.response)
    ) {
      globalWorst = worst;
    }
  }

  const busy = result.slices.reduce(
    (sum, slice) => sum + Math.max(0, slice.end - slice.start),
    0,
  );
  const completed = result.jobs.filter((job) => job.finish !== null).length;
  const unfinished = result.jobs.length - completed;
  const missed = result.jobs.filter((job) => job.missed).length;

  return {
    processor: {
      busy,
      idle: Math.max(0, result.horizon - busy),
      busyPercent: (busy / horizon) * 100,
      slices: result.slices.length,
      jobs: result.jobs.length,
      completed,
      missed,
      unfinished,
      worstResponse: globalWorst?.response ?? null,
      worstTaskName: globalWorst?.taskName ?? null,
      worstJobNumber: globalWorst?.jobNumber ?? null,
      worstJobId: globalWorst?.jobId ?? null,
    },
    transactions,
    tasks,
    globalWorst,
  };
}

function normalizeKey(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

/**
 * Extracts MAST worst-case response times from an analysis run, keyed by
 * transaction/flow, task/operation and server names (normalized lowercase).
 */
export function analysisWcrtByTask(
  parsed: ParsedRun,
  modelContent: string,
  assignedModelText?: string,
): Record<string, AnalysisWcrtEntry> {
  const rows = buildTaskRows(parsed, modelContent, assignedModelText);
  const byKey: Record<string, AnalysisWcrtEntry> = {};
  for (const row of rows) {
    if (!row.worstResponse) continue;
    const entry: AnalysisWcrtEntry = {
      value: row.worstResponse,
      unbounded: row.worstUnbounded || isUnboundedValue(row.worstResponse),
    };
    const keys = new Set(
      [row.flow, row.transactionName, row.taskName, row.operation, row.server]
        .map(normalizeKey)
        .filter(Boolean),
    );
    for (const key of keys) {
      const existing = byKey[key];
      if (!existing) {
        byKey[key] = entry;
        continue;
      }
      if (!existing.unbounded && entry.unbounded) {
        byKey[key] = entry;
        continue;
      }
      if (!entry.unbounded) {
        const previous = existing.unbounded
          ? null
          : safeNumber(existing.value);
        const next = safeNumber(entry.value);
        if (next !== null && (previous === null || next > previous)) {
          byKey[key] = entry;
        }
      }
    }
  }
  return byKey;
}

export function lookupWcrtByName(
  byTask: Record<string, AnalysisWcrtEntry> | undefined,
  name: string,
): AnalysisWcrtEntry | null {
  if (!byTask) return null;
  return byTask[normalizeKey(name)] ?? null;
}

export function lookupTaskWcrt(
  byTask: Record<string, AnalysisWcrtEntry> | undefined,
  task: TimelineTaskMeta,
): AnalysisWcrtEntry | null {
  return lookupWcrtByName(byTask, task.name);
}
