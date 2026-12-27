import type { ParsedRun } from './mastOutput';
import { buildTaskRows } from './modelStructure';
import type {
  TimelineJob,
  TimelineResult,
  TimelineTaskMeta,
  TimelineTransactionJob,
  TimelineTransactionMeta,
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
  /** Activity tasks (handlers) grouped in this transaction. */
  taskIds: string[];
  taskNames: string[];
  handlerCount: number;
  handlerTypes: string[];
  maxJitter?: number;
  /**
   * End-to-end transaction jobs released by the external event. Their
   * execution/start/slice totals aggregate every handler job in the chain.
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
  id: string;
  name: string;
  policy: 'fixed_priority' | 'edf';
  kind?: 'processor' | 'network';
  networkType?: string;
  busy: number;
  idle: number;
  busyPercent: number;
  overhead: number;
  overheadSlices: number;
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
  /** Aggregate across all processors (equals the only processor for uniprocessor systems). */
  processor: TimelineProcessorStats;
  processors: TimelineProcessorStats[];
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

function aggregateTransactionJobs(
  txMeta: TimelineTransactionMeta,
  txJobs: TimelineTransactionJob[],
  handlerJobsById: Map<string, TimelineJob>,
  allHandlerJobs: TimelineJob[],
  horizon: number,
): TimelineTransactionStats {
  const ordered = [...txJobs].sort(
    (a, b) => a.release - b.release || a.id.localeCompare(b.id),
  );
  let worstResponse: number | null = null;
  let worstJobId: string | null = null;
  let worstJobNumber: number | null = null;
  const jobStats: TimelineJobStat[] = ordered.map((txJob, index) => {
    const jobNumber = index + 1;
    const linked = txJob.handlerJobIds
      .map((id) => handlerJobsById.get(id))
      .filter((job): job is TimelineJob => Boolean(job));
    const handlerJobs =
      linked.length > 0
        ? linked
        : allHandlerJobs.filter((job) => job.transactionJobId === txJob.id);
    const slices = handlerJobs.flatMap((job) => job.slices);
    const start = slices.length
      ? Math.min(...slices.map((slice) => slice.start))
      : null;
    const execution = slices.reduce(
      (sum, slice) => sum + Math.max(0, slice.end - slice.start),
      0,
    );
    const response =
      txJob.finish !== null ? Math.max(0, txJob.finish - txJob.release) : null;
    if (response !== null && (worstResponse === null || response > worstResponse)) {
      worstResponse = response;
      worstJobId = txJob.id;
      worstJobNumber = jobNumber;
    }
    return {
      id: txJob.id,
      jobNumber,
      release: txJob.release,
      deadline: txJob.deadline,
      start,
      finish: txJob.finish,
      response,
      execution,
      sliceCount: slices.length,
      missed: txJob.missed,
      unfinished: txJob.finish === null,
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
    id: txMeta.id,
    name: txMeta.name,
    color: txMeta.color,
    taskIds: [...txMeta.taskIds],
    taskNames: [...txMeta.taskNames],
    handlerCount: txMeta.handlers.length,
    handlerTypes: txMeta.handlers.map((handler) => handler.type),
    maxJitter: txMeta.maxJitter,
    jobStats,
    jobs: jobStats.length,
    completed,
    missed,
    unfinished,
    execution: executionTotal,
    busyPercent: horizon > 0 ? (executionTotal / horizon) * 100 : 0,
    worstResponse,
    worstJobNumber,
    worstJobId,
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
  const handlerJobsById = new Map(result.jobs.map((job) => [job.id, job]));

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
    if (
      worst &&
      (globalWorst === null || worst.response > globalWorst.response)
    ) {
      globalWorst = worst;
    }
  }
  const transactionMetas = result.transactions ?? [];
  if (transactionMetas.length > 0) {
    const transactionJobs = result.transactionJobs ?? [];
    for (const txMeta of transactionMetas) {
      const txJobs = transactionJobs.filter(
        (job) => job.transactionId === txMeta.id,
      );
      transactions.push(
        aggregateTransactionJobs(
          txMeta,
          txJobs,
          handlerJobsById,
          result.jobs,
          horizon,
        ),
      );
    }
  } else {
    for (const taskStats of tasks) {
      const transaction = transactions.find(
        (item) => item.id === taskStats.task.id,
      );
      if (transaction) continue;
      transactions.push({
        id: taskStats.task.id,
        name: taskStats.task.name,
        color: taskStats.task.color,
        taskIds: [taskStats.task.id],
        taskNames: [taskStats.task.name],
        handlerCount: 1,
        handlerTypes: ['Activity'],
        jobStats: taskStats.jobStats,
        jobs: taskStats.jobs,
        completed: taskStats.completed,
        missed: taskStats.missed,
        unfinished: taskStats.unfinished,
        execution: taskStats.execution,
        busyPercent: taskStats.busyPercent,
        worstResponse: taskStats.worstResponse,
        worstJobNumber: taskStats.worstJobNumber,
        worstJobId: taskStats.worstJobId,
      });
    }
  }

  const taskStatsByIndex = new Map(
    tasks.map((taskStats) => [taskStats.task.index, taskStats]),
  );
  const processors: TimelineProcessorStats[] = result.processors.map((processor) => {
    const procTasks = processor.taskIndexes
      .map((index) => taskStatsByIndex.get(index))
      .filter((entry): entry is TimelineTaskStats => Boolean(entry));
    const procSlices = result.slices.filter(
      (slice) => slice.processorIndex === processor.index,
    );
    const procOverheadSlices = (result.overheadSlices ?? []).filter(
      (slice) => slice.processorIndex === processor.index,
    );
    const procJobs = result.jobs.filter(
      (job) => job.processorIndex === processor.index,
    );
    const taskBusy = procSlices.reduce(
      (sum, slice) => sum + Math.max(0, slice.end - slice.start),
      0,
    );
    const overhead = procOverheadSlices.reduce(
      (sum, slice) => sum + Math.max(0, slice.end - slice.start),
      0,
    );
    const busy = taskBusy + overhead;
    const completed = procJobs.filter((job) => job.finish !== null).length;
    const procWorst = procTasks.reduce<{
      response: number | null;
      taskName: string | null;
      jobNumber: number | null;
      jobId: string | null;
    }>(
      (worst, item) => {
        if (
          item.worstResponse !== null &&
          (worst.response === null || item.worstResponse > worst.response)
        ) {
          return {
            response: item.worstResponse,
            taskName: item.task.name,
            jobNumber: item.worstJobNumber,
            jobId: item.worstJobId,
          };
        }
        return worst;
      },
      { response: null, taskName: null, jobNumber: null, jobId: null },
    );
    return {
      id: processor.id,
      name: processor.name,
      policy: processor.policy,
      ...(processor.kind ? { kind: processor.kind } : {}),
      ...(processor.network?.networkType
        ? { networkType: processor.network.networkType }
        : {}),
      busy,
      idle: Math.max(0, result.horizon - busy),
      busyPercent: (busy / horizon) * 100,
      overhead,
      overheadSlices: procOverheadSlices.length,
      slices: procSlices.length,
      jobs: procJobs.length,
      completed,
      missed: procJobs.filter((job) => job.missed).length,
      unfinished: procJobs.length - completed,
      worstResponse: procWorst.response,
      worstTaskName: procWorst.taskName,
      worstJobNumber: procWorst.jobNumber,
      worstJobId: procWorst.jobId,
    };
  });

  const taskBusy = result.slices.reduce(
    (sum, slice) => sum + Math.max(0, slice.end - slice.start),
    0,
  );
  const overhead = (result.overheadSlices ?? []).reduce(
    (sum, slice) => sum + Math.max(0, slice.end - slice.start),
    0,
  );
  const busy = taskBusy + overhead;
  const completed = result.jobs.filter((job) => job.finish !== null).length;
  const unfinished = result.jobs.length - completed;
  const missed = result.jobs.filter((job) => job.missed).length;
  const processorCount = Math.max(1, result.processors.length);
  const policy = result.processors[0]?.policy ?? result.policy;

  return {
    processor: {
      id: 'all',
      name: 'Processor',
      policy,
      busy,
      idle: Math.max(0, result.horizon * processorCount - busy),
      busyPercent: (busy / (horizon * processorCount)) * 100,
      overhead,
      overheadSlices: (result.overheadSlices ?? []).length,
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
    processors,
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
