import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  defaultTimelineHorizon,
  hyperperiodTimelineHorizon,
  MAX_TIMELINE_HORIZON,
  simulateTimelineSystem,
  timelineZoomBounds,
  timelineZoomLevels,
  type TimelineJob,
  type TimelineProcessorMeta,
  type TimelineResult,
  type TimelineSlice,
  type TimelineSystemProjection,
  type TimelineTaskMeta,
  type TimelineView,
} from '../lib/timeline';
import {
  canvasToPdfBlob,
  canvasToPngPromise,
  downloadTimelineBlob,
  formatTimelineTime as formatTimeFromExport,
  renderTimelineExport,
} from '../lib/timelineExport';
import {
  computeTimelineStats,
  lookupWcrtByName,
  type AnalysisWcrtEntry,
  type TimelineJobStat,
} from '../lib/timelineStats';
import { Icon } from './Icon';

export interface TimelineAnalysisInfo {
  hasResult: boolean;
  tool: string | null;
  stale: boolean;
  byTask: Record<string, AnalysisWcrtEntry>;
  running: boolean;
  canRun: boolean;
  disabledReason?: string;
  onRunAnalysis: () => void;
  onOpenAnalysis: () => void;
}

export interface TimelineSimulationSnapshot {
  result: TimelineResult;
  sourceSignature: string;
}

export interface TimelineStatsUiState {
  open: boolean;
  height: number | null;
}

interface TimelineEditorProps {
  projection: TimelineSystemProjection;
  systemName: string;
  dirty: boolean;
  simulation: TimelineSimulationSnapshot | null;
  outdated: boolean;
  statsUi?: TimelineStatsUiState;
  onStatsUiChange?: (state: TimelineStatsUiState) => void;
  onSimulate: (result: TimelineResult) => void;
  analysis: TimelineAnalysisInfo;
}

interface TooltipState {
  x: number;
  y: number;
  lines: string[];
}

const LABEL_WIDTH = 196;
const DEFAULT_TRACK_WIDTH = 900;
const ZOOM_SLIDER_RESOLUTION = 1000;

function tickStep(range: number, pixelWidth: number): number {
  const candidates = [
    0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000,
    2000, 5000, 10000,
  ];
  for (const candidate of candidates) {
    if ((candidate / range) * pixelWidth >= 64) return candidate;
  }
  return candidates[candidates.length - 1];
}

function formatTime(value: number): string {
  return formatTimeFromExport(value);
}

function eventPeriodLabel(kind: string): string {
  if (kind === 'sporadic') return 'Tmin';
  if (kind === 'bursty') return 'B';
  if (kind === 'unbounded') return 'Ta';
  if (kind === 'singular') return 'Ph';
  return 'T';
}

function eventKindNote(
  kind: string,
  burstCount?: number,
  phase?: number,
): string {
  if (kind === 'bursty') {
    return `Bursty · Bound interval with ${
      burstCount !== undefined ? burstCount : '—'
    } simultaneous arrivals (worst-case burst)`;
  }
  if (kind === 'unbounded') {
    return 'Unbounded · representative stream at Avg_Interarrival';
  }
  if (kind === 'singular') {
    return `Singular · single activation at t=${phase !== undefined ? formatTime(phase) : '—'} (deadline anchored to activation)`;
  }
  return '';
}

function eventScheduleLabel(task: TimelineTaskMeta): string {
  if (task.eventKind === 'singular') {
    return `Singular @ ${formatTime(task.phase)}`;
  }
  return `${eventPeriodLabel(task.eventKind)} ${task.period}${
    task.eventKind === 'periodic' && task.phase > 0
      ? ` · Phase ${task.phase}`
      : ''
  }`;
}

function serverPolicyNote(task: TimelineTaskMeta): string {
  if (task.serverPolicy === 'polling') {
    return `Server policy: Polling · period ${
      task.pollingPeriod !== undefined ? formatTime(task.pollingPeriod) : '—'
    } · worst overhead ${
      task.pollingWorstOverhead !== undefined
        ? formatTime(task.pollingWorstOverhead)
        : '0'
    } (releases at poll instants)`;
  }
  if (task.serverPolicy === 'sporadic_server') {
    return `Server policy: Sporadic Server · normal P ${
      task.sporadicNormalPriority ?? task.priority
    } · background P ${task.sporadicBackgroundPriority ?? '—'} · capacity ${
      task.sporadicInitialCapacity !== undefined
        ? formatTime(task.sporadicInitialCapacity)
        : '—'
    } / replenishment ${
      task.sporadicReplenishmentPeriod !== undefined
        ? formatTime(task.sporadicReplenishmentPeriod)
        : '—'
    } · max pending ${task.sporadicMaxPendingReplenishments ?? '—'}`;
  }
  if (task.serverPolicy === 'interrupt_fp') {
    return `Server policy: Interrupt FP · priority ${
      task.interruptPriority ?? task.priority
    } (ISR preempts application tasks)`;
  }
  if (task.serverPolicy === 'non_preemptive_fp') {
    return 'Server policy: Non-preemptive fixed priority';
  }
  return '';
}

function safeFilename(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'system'
  );
}

export function TimelineEditor({
  projection,
  systemName,
  dirty,
  simulation,
  outdated,
  statsUi,
  onStatsUiChange,
  onSimulate,
  analysis,
}: TimelineEditorProps) {
  const defaultHorizon = useMemo(
    () => defaultTimelineHorizon(projection),
    [projection],
  );
  const hyperperiod = useMemo(
    () => hyperperiodTimelineHorizon(projection),
    [projection],
  );
  const initialHorizon = simulation ? simulation.result.horizon : defaultHorizon;
  const [horizonInput, setHorizonInput] = useState(() => String(initialHorizon));
  const [simulatedResult, setSimulatedResult] = useState<TimelineResult | null>(
    () => simulation?.result ?? null,
  );
  const [horizonError, setHorizonError] = useState('');
  const [view, setView] = useState<TimelineView>('processor');
  const [expandedProcessorIds, setExpandedProcessorIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [statsOpen, setStatsOpen] = useState(() => statsUi?.open ?? false);
  const [statsHeight, setStatsHeight] = useState<number | null>(
    () => statsUi?.height ?? null,
  );
  const [statsResizing, setStatsResizing] = useState(false);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const statsPanelRef = useRef<HTMLElement | null>(null);
  const statsResizeRef = useRef<{
    startY: number;
    startHeight: number;
    maxHeight: number;
  } | null>(null);
  const [expandedStatsRows, setExpandedStatsRows] = useState<Set<string>>(
    () => new Set(),
  );
  const [zoom, setZoom] = useState(1);
  const [trackWidth, setTrackWidth] = useState(DEFAULT_TRACK_WIDTH);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportScope, setExportScope] = useState<'full' | 'range'>('full');
  const [exportFrom, setExportFrom] = useState('0');
  const [exportTo, setExportTo] = useState(() => String(initialHorizon));
  const [exportError, setExportError] = useState('');

  useEffect(() => {
    onStatsUiChange?.({ open: statsOpen, height: statsHeight });
    // Persist the panel UI state so switching tabs and returning restores it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statsOpen, statsHeight]);

  useEffect(() => {
    if (!simulation) {
      setSimulatedResult(null);
      return;
    }
    setSimulatedResult(simulation.result);
    setHorizonInput(String(simulation.result.horizon));
    setExportTo(String(simulation.result.horizon));
  }, [simulation]);

  useEffect(() => {
    if (!exportOpen) {
      setTooltip(null);
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExportOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exportOpen]);

  useEffect(() => {
    const element = editorRef.current;
    if (!element) return;
    const measure = () => {
      const available = Math.max(
        260,
        element.clientWidth - LABEL_WIDTH - 2,
      );
      setTrackWidth((previous) =>
        Math.abs(previous - available) > 1 ? available : previous,
      );
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const emptyResult = useMemo<TimelineResult>(
    () => ({
      horizon: defaultHorizon,
      policy: projection.processors[0]?.policy ?? 'fixed_priority',
      mixedPolicies: false,
      processors: [],
      tasks: [],
      resources: [],
      transactions: [],
      jobs: [],
      transactionJobs: [],
      slices: [],
      overheadSlices: [],
      truncated: false,
      events: 0,
      finishCount: 0,
    }),
    [defaultHorizon, projection.processors],
  );
  // The simulator only runs when the user presses Simulate (or Enter in Until).
  const result = simulatedResult ?? emptyResult;
  const hasSimulation = simulatedResult !== null;
  const horizon = result.horizon;
  const stats = useMemo(
    () => (simulatedResult ? computeTimelineStats(simulatedResult) : null),
    [simulatedResult],
  );

  const jobById = useMemo(
    () => new Map(result.jobs.map((job) => [job.id, job])),
    [result.jobs],
  );
  const jobsByTask = useMemo(() => {
    const map = new Map<number, TimelineJob[]>();
    for (const job of result.jobs) {
      const list = map.get(job.taskIndex) ?? [];
      list.push(job);
      map.set(job.taskIndex, list);
    }
    return map;
  }, [result.jobs]);

  const zoomBounds = useMemo(
    () => timelineZoomBounds(horizon, trackWidth),
    [horizon, trackWidth],
  );
  const maxZoom = zoomBounds.maxZoom;
  const zoomLevels = useMemo(
    () => timelineZoomLevels(maxZoom),
    [maxZoom],
  );
  const pixelsPerUnit = zoomBounds.fitPixelsPerUnit * zoom;
  const timeWidth = Math.max(260, horizon * pixelsPerUnit);
  const step = tickStep(horizon, timeWidth);
  const ticks: number[] = [];
  for (let t = 0; t <= horizon + 1e-9; t += step) {
    ticks.push(Number(t.toFixed(6)));
  }
  if (ticks.length === 0 || Math.abs(ticks[ticks.length - 1] - horizon) > 1e-6) {
    ticks.push(horizon);
  }

  const xFor = (time: number) => Math.max(0, Math.min(timeWidth, time * pixelsPerUnit));

  const showTooltip = (event: ReactMouseEvent, lines: string[]) => {
    const maxX = typeof window === 'undefined' ? event.clientX : window.innerWidth - 280;
    const maxY = typeof window === 'undefined' ? event.clientY : window.innerHeight - 180;
    setTooltip({
      x: Math.max(8, Math.min(event.clientX + 12, maxX)),
      y: Math.max(8, Math.min(event.clientY + 12, maxY)),
      lines,
    });
  };

  const sliceTooltip = (slice: TimelineSlice): string[] => {
    const task = result.tasks[slice.taskIndex];
    const job = jobById.get(slice.jobId);
    const processorMeta = task
      ? result.processors.find((processor) => processor.id === task.processorId)
      : undefined;
    const events =
      task &&
      ((task.inputEvents?.length ?? 0) > 0 ||
        (task.outputEvents?.length ?? 0) > 0)
        ? `Events: ${(task.inputEvents ?? []).join(', ') || '—'} → ${
            (task.outputEvents ?? []).join(', ') || '—'
          }`
        : '';
    const lines = [
      `Task: ${task?.name ?? slice.taskId}`,
      task?.transactionName ? `Transaction: ${task.transactionName}` : '',
      task
        ? `Handler: ${task.handlerType ?? 'Activity'}${
            task.operationName ? ` · operation ${task.operationName}` : ''
          }${task.serverName ? ` · server ${task.serverName}` : ''}`
        : '',
      task?.operationMembers && task.operationMembers.length > 0
        ? `Operation members: ${task.operationMembers
            .map(
              (member) =>
                `${member.name} (${member.type}, C=${formatTime(member.wcet)})`,
            )
            .join(', ')}`
        : '',
      events,
      processorMeta?.kind === 'network'
        ? `Resource: ${processorMeta.name} · ${
            processorMeta.network?.networkType ?? 'Fixed_Priority_Network'
          }${
            processorMeta.network?.throughput !== undefined
              ? ` · throughput ${processorMeta.network.throughput}`
              : ''
          }${
            (processorMeta.network?.drivers?.length ?? 0) > 0
              ? ` · ${processorMeta.network!.drivers!.length} driver(s)`
              : ''
          } · ${
            processorMeta.network?.networkType === 'Packet_Based_Network'
              ? 'non-preemptive packet servers'
              : 'non-preemptive FP packet servers'
          }`
        : '',
      `Execution: ${formatTime(slice.start)} → ${formatTime(slice.end)} (Δ ${formatTime(slice.end - slice.start)})`,
      job
        ? `Job release: ${formatTime(job.release)} · deadline: ${formatTime(job.deadline)}`
        : '',
      task
        ? task.policy === 'edf'
          ? `WCET ${task.wcet} · ${eventScheduleLabel(
              task,
            )} · Task deadline ${task.deadline.trim() || '—'} · Scheduling deadline ${task.schedulingDeadline}`
          : `WCET ${task.wcet} · ${eventScheduleLabel(
              task,
            )} · Task deadline ${task.deadline.trim() || '—'} · Priority ${task.priority}${
              task.serverPolicy === 'non_preemptive_fp' ? ' (non-preemptive)' : ''
            }`
        : '',
      task && task.serverPolicy !== 'fixed_priority' && task.serverPolicy !== 'edf'
        ? serverPolicyNote(task)
        : '',
      task?.secondaryScheduler
        ? `Secondary scheduler: ${task.secondaryScheduler} (${
            task.secondaryPolicy === 'edf' ? 'EDF' : 'Fixed Priority'
          }) · outer ${
            task.policy === 'edf'
              ? `deadline ${task.schedulingDeadline}`
              : `priority ${task.priority}`
          }${
            task.innerSchedulingDeadline !== undefined
              ? ` · inner deadline ${formatTime(task.innerSchedulingDeadline)}`
              : task.innerPriority !== undefined
                ? ` · inner priority ${task.innerPriority}`
                : ''
          }`
        : '',
      task && task.eventKind !== 'periodic' && task.eventKind !== 'sporadic'
        ? eventKindNote(task.eventKind, task.burstCount, task.phase)
        : '',
      task && task.maxJitter !== undefined && task.maxJitter > 0
        ? `Max release jitter: ${formatTime(task.maxJitter)} (worst-case late release)`
        : '',
      task && task.resourceNames.length > 0
        ? (() => {
            const lockNames = task.lockResourceNames ?? task.resourceNames;
            const unlockNames =
              task.unlockResourceNames ?? task.resourceNames;
            const same =
              lockNames.length === unlockNames.length &&
              lockNames.every((name, index) => name === unlockNames[index]);
            return same
              ? `Locks: ${lockNames.join(', ')}`
              : `Locks: ${lockNames.join(', ') || '—'} · Unlocks: ${
                  unlockNames.join(', ') || '—'
                }`;
          })()
        : 'No shared resources',
      job?.deadlocked
        ? 'Deadlock detected: transaction aborted deterministically and locks released'
        : job?.missed
          ? 'Deadline missed'
          : '',
    ];
    return lines.filter(Boolean);
  };

  const renderTrackGrid = () => (
    <div className="timeline-grid-lines" aria-hidden="true">
      {ticks.map((tick) => (
        <span
          key={tick}
          className="timeline-grid-line"
          style={{ left: xFor(tick) }}
        />
      ))}
    </div>
  );

  const renderSlice = (slice: TimelineSlice, index: number, heightStyle?: number) => {
    const task = result.tasks[slice.taskIndex];
    const left = xFor(slice.start);
    const width = Math.max(2, xFor(slice.end) - left);
    return (
      <button
        type="button"
        key={`${slice.jobId}:${index}:${slice.start}`}
        className="timeline-block"
        style={{
          left,
          width,
          backgroundColor: task?.color ?? '#2563eb',
          ...(heightStyle ? { height: heightStyle } : {}),
        }}
        data-testid={`timeline-block-${slice.jobId}-${index}`}
        data-task={task?.name}
        onMouseEnter={(event) => showTooltip(event, sliceTooltip(slice))}
        onMouseLeave={() => setTooltip(null)}
        aria-label={`${task?.name ?? 'Task'} executing from ${formatTime(slice.start)} to ${formatTime(slice.end)}`}
      >
        {width >= 54 ? task?.name : ''}
      </button>
    );
  };

  const renderOverheadSlice = (
    overhead: NonNullable<TimelineResult['overheadSlices']>[number],
    index: number,
    heightStyle?: number,
  ) => {
    const left = xFor(overhead.start);
    const width = Math.max(2, xFor(overhead.end) - left);
    return (
      <button
        type="button"
        key={`${overhead.id}:${index}`}
        className={`timeline-block timeline-overhead-block timeline-overhead-${overhead.kind}`}
        style={{
          left,
          width,
          ...(heightStyle ? { height: heightStyle } : {}),
        }}
        data-testid={`timeline-overhead-${overhead.id}`}
        data-overhead-kind={overhead.kind}
        onMouseEnter={(event) =>
          showTooltip(event, [
            `Overhead: ${overhead.label}`,
            `Kind: ${overhead.kind}`,
            `Execution: ${formatTime(overhead.start)} → ${formatTime(
              overhead.end,
            )} (Δ ${formatTime(overhead.amount)})`,
            overhead.serverName
              ? `Server: ${overhead.serverName}`
              : '',
            overhead.kind === 'polling'
              ? 'Worst-case Polling_Worst_Overhead per poll instant'
              : overhead.kind === 'context_switch'
                ? 'Worst-case Worst_Context_Switch charged on dispatch'
                : overhead.kind === 'isr_switch'
                  ? 'Worst-case Worst_ISR_Switch charged on interrupt dispatch'
                  : overhead.kind === 'system_timer'
                    ? 'System_Timer Ticker Worst_Overhead per timer activation'
                    : overhead.kind === 'network_driver'
                      ? `Network driver operation overhead on ${overhead.serverName ?? 'packet server'} (worst-case operation WCET / processor speed)`
                      : '',
          ].filter(Boolean))
        }
        onMouseLeave={() => setTooltip(null)}
        aria-label={`${overhead.label} overhead from ${formatTime(
          overhead.start,
        )} to ${formatTime(overhead.end)}`}
      >
        {width >= 54
          ? overhead.kind === 'polling'
            ? `poll ${overhead.serverName ?? overhead.label}`
            : overhead.label
          : ''}
      </button>
    );
  };

  const renderJobMarkers = (job: TimelineJob) => {
    const task = result.tasks[job.taskIndex];
    const color = task?.color ?? '#2563eb';
    const elements = [];
    if (job.release <= horizon + 1e-9) {
      elements.push(
        <span
          key={`r:${job.id}`}
          className="timeline-arrow timeline-arrow-down"
          style={{ left: xFor(job.release), borderTopColor: color }}
          data-testid={`timeline-release-${job.id}`}
          data-event-kind="release"
          aria-label={`${job.taskName} release at ${formatTime(job.release)}`}
          onMouseEnter={(event) => {
            const task = result.tasks[job.taskIndex];
            showTooltip(
              event,
              [
                `Task: ${job.taskName}`,
                task?.transactionName
                  ? `Transaction: ${task.transactionName}`
                  : '',
                `Handler: ${task?.handlerType ?? 'Activity'}`,
                `Release at t=${formatTime(job.release)}`,
                `Deadline at t=${formatTime(job.deadline)}`,
              ].filter(Boolean),
            );
          }}
          onMouseLeave={() => setTooltip(null)}
        />,
      );
    }
    if (job.deadline <= horizon + 1e-9) {
      elements.push(
        <span
          key={`d:${job.id}`}
          className="timeline-arrow timeline-arrow-up"
          style={{ left: xFor(job.deadline), borderBottomColor: color }}
          data-testid={`timeline-deadline-${job.id}`}
          data-event-kind="deadline"
          aria-label={`${job.taskName} deadline at ${formatTime(job.deadline)}`}
          onMouseEnter={(event) => {
            const task = result.tasks[job.taskIndex];
            showTooltip(
              event,
              [
                `Task: ${job.taskName}`,
                task?.transactionName
                  ? `Transaction: ${task.transactionName}`
                  : '',
                `Handler: ${task?.handlerType ?? 'Activity'}`,
                `Deadline at t=${formatTime(job.deadline)}`,
                `Release at t=${formatTime(job.release)}`,
              ].filter(Boolean),
            );
          }}
          onMouseLeave={() => setTooltip(null)}
        />,
      );
    }
    return elements;
  };

  const applyHorizon = () => {
    const parsed = Number(horizonInput.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setHorizonError('Enter a positive simulation horizon.');
      return;
    }
    let value = parsed;
    let capped = false;
    if (parsed > MAX_TIMELINE_HORIZON) {
      value = MAX_TIMELINE_HORIZON;
      capped = true;
      setHorizonInput(String(MAX_TIMELINE_HORIZON));
    }
    setHorizonError(
      capped ? `Horizon is capped at ${MAX_TIMELINE_HORIZON}.` : '',
    );
    setTooltip(null);
    const nextResult = simulateTimelineSystem(projection, value);
    setSimulatedResult(nextResult);
    setStatsHeight(null);
    setStatsOpen(true);
    onSimulate(nextResult);
  };

  const applyHyperperiod = () => {
    if (!hyperperiod) return;
    setHorizonInput(String(hyperperiod.value));
    setHorizonError(
      hyperperiod.capped
        ? `Hyperperiod exceeds the maximum horizon ${MAX_TIMELINE_HORIZON}; using ${MAX_TIMELINE_HORIZON}.`
        : '',
    );
  };

  const statsResizeBounds = () => {
    const panel = statsPanelRef.current;
    const editor = editorRef.current;
    const scroll = editor?.querySelector<HTMLElement>(
      '[data-testid="timeline-scroll"]',
    );
    if (!panel) return null;
    const panelRect = panel.getBoundingClientRect();
    const startHeight = panelRect.height;
    const scrollHeight = scroll?.getBoundingClientRect().height ?? 120;
    const editorBottom = editor?.getBoundingClientRect().bottom ?? panelRect.bottom;
    const freeBelow = Math.max(0, editorBottom - panelRect.bottom);
    const maxHeight = Math.max(
      120,
      startHeight + freeBelow + Math.max(0, scrollHeight - 120),
    );
    return { startHeight, maxHeight };
  };

  const startStatsResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const bounds = statsResizeBounds();
    if (!bounds) return;
    event.preventDefault();
    statsResizeRef.current = { startY: event.clientY, ...bounds };
    event.currentTarget.setPointerCapture(event.pointerId);
    setStatsResizing(true);
  };

  const moveStatsResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = statsResizeRef.current;
    if (!state) return;
    const proposed = state.startHeight + (state.startY - event.clientY);
    const lower = Math.min(120, state.maxHeight);
    setStatsHeight(Math.max(lower, Math.min(state.maxHeight, proposed)));
  };

  const endStatsResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!statsResizeRef.current) return;
    statsResizeRef.current = null;
    setStatsResizing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const nudgeStatsHeight = (
    event: ReactKeyboardEvent<HTMLDivElement>,
    delta: number,
  ) => {
    event.preventDefault();
    const bounds = statsResizeBounds();
    if (!bounds) return;
    const lower = Math.min(120, bounds.maxHeight);
    setStatsHeight(
      Math.max(lower, Math.min(bounds.maxHeight, bounds.startHeight + delta)),
    );
  };

  useEffect(() => {
    setZoom((previous) =>
      Math.min(maxZoom, Math.max(1, previous)),
    );
  }, [maxZoom]);

  const setZoomClamped = (next: number) => {
    if (!Number.isFinite(next)) return;
    setZoom(Math.min(maxZoom, Math.max(1, next)));
  };

  const zoomIn = () => {
    const next = zoomLevels.find((level) => level > zoom + 1e-6);
    setZoomClamped(next ?? maxZoom);
  };

  const zoomOut = () => {
    const previous = [...zoomLevels]
      .reverse()
      .find((level) => level < zoom - 1e-6);
    setZoomClamped(previous ?? 1);
  };

  const zoomSliderValue =
    maxZoom > 1
      ? Math.round(
          (Math.log(zoom) / Math.log(maxZoom)) * ZOOM_SLIDER_RESOLUTION,
        )
      : 0;

  const handleZoomSlider = (value: number) => {
    if (maxZoom <= 1) {
      setZoom(1);
      return;
    }
    const ratio = Math.max(
      0,
      Math.min(1, value / ZOOM_SLIDER_RESOLUTION),
    );
    setZoomClamped(Number(Math.exp(ratio * Math.log(maxZoom)).toFixed(4)));
  };

  const openExport = () => {
    if (!simulatedResult) return;
    setExportScope('full');
    setExportFrom('0');
    setExportTo(String(simulatedResult.horizon));
    setExportError('');
    setExportOpen(true);
  };

  const handleExport = async (format: 'png' | 'pdf') => {
    if (!simulatedResult) return;
    const exportHorizon = simulatedResult.horizon;
    const from = exportScope === 'full' ? 0 : Number(exportFrom.replace(',', '.'));
    const to =
      exportScope === 'full' ? exportHorizon : Number(exportTo.replace(',', '.'));
    if (
      !Number.isFinite(from) ||
      !Number.isFinite(to) ||
      from < 0 ||
      to <= from ||
      to > exportHorizon + 1e-9
    ) {
      setExportError(
        `Enter a valid range: 0 ≤ From < To ≤ ${formatTime(exportHorizon)}.`,
      );
      return;
    }
    setExportError('');
    const rendered = renderTimelineExport({
      result: simulatedResult,
      systemName,
      view,
      from,
      to,
      expandedProcessorIds: [...expandedProcessorIds],
    });
    const filename = `${safeFilename(systemName)}-timeline-${formatTime(from)}-${formatTime(to)}.${format}`;
    if (format === 'png') {
      const blob = await canvasToPngPromise(rendered.canvas);
      downloadTimelineBlob(filename, blob);
    } else {
      const blob = canvasToPdfBlob(
        rendered.canvas,
        rendered.logicalWidth,
        rendered.logicalHeight,
      );
      downloadTimelineBlob(filename, blob);
    }
    setExportOpen(false);
  };

  const toggleStatsRow = (key: string) => {
    setExpandedStatsRows((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const wcrtLabel = (name: string): string => {
    const entry = lookupWcrtByName(analysis.byTask, name);
    if (!entry) return '—';
    return entry.unbounded ? '∞' : entry.value;
  };

  const policySummary = (task: TimelineTaskMeta): string => {
    const scheduleLabel = eventScheduleLabel(task);
    const burstSuffix =
      task.eventKind === 'bursty'
        ? ` · ×${task.burstCount ?? 1}`
        : '';
    const processorMeta = result.processors.find(
      (processor) => processor.id === task.processorId,
    );
    const processorSuffix =
      result.processors.length > 1
        ? ` · ${task.processorName}${
            processorMeta?.kind === 'network' ? ' (network)' : ''
          }`
        : '';
    const jitterSuffix =
      task.maxJitter !== undefined && task.maxJitter > 0
        ? ` · J ${formatTime(task.maxJitter)}`
        : '';
    const deadlineText = task.deadline.trim() || '—';
    const handlerType = task.handlerType ?? 'Activity';
    const chainSuffix =
      (task.transactionHandlerCount ?? 1) > 1 || handlerType !== 'Activity'
        ? `${
            task.transactionName && task.transactionName !== task.name
              ? `${task.transactionName} · `
              : ''
          }${handlerType} · `
        : '';
    const prioritySuffix =
      task.serverPolicy === 'polling'
        ? `P ${task.priority} · Polling ${task.pollingPeriod ?? '—'}`
        : task.serverPolicy === 'sporadic_server'
          ? `P ${task.sporadicNormalPriority ?? task.priority}/bg ${
              task.sporadicBackgroundPriority ?? '—'
            } · SS ${task.sporadicInitialCapacity ?? '—'}/${
              task.sporadicReplenishmentPeriod ?? '—'
            }`
          : task.serverPolicy === 'interrupt_fp'
            ? `ISR ${task.interruptPriority ?? task.priority}`
            : `P ${task.priority}${
                task.serverPolicy === 'non_preemptive_fp' ? ' · NP' : ''
              }`;
    const base =
      task.policy === 'edf'
        ? `C ${task.wcet} · ${scheduleLabel} · D ${deadlineText} · SD ${task.schedulingDeadline}`
        : `C ${task.wcet} · ${scheduleLabel} · D ${deadlineText} · ${prioritySuffix}`;
    return `${chainSuffix}${base}${burstSuffix}${jitterSuffix}${processorSuffix}`;
  };

  const toggleProcessor = (processorId: string) => {
    setExpandedProcessorIds((previous) => {
      const next = new Set(previous);
      if (next.has(processorId)) next.delete(processorId);
      else next.add(processorId);
      return next;
    });
  };

  const processorTestId = (
    base: string,
    index: number,
    total: number,
  ): string => (total === 1 || index === 0 ? base : `${base}-${index}`);

  const renderTaskRow = (task: TimelineTaskMeta, treeChild = false) => (
    <div
      className={`timeline-row timeline-task-row${
        treeChild ? ' timeline-tree-child' : ''
      }`}
      key={task.id}
    >
      <div className="timeline-label-cell">
        <span
          className="timeline-color-dot"
          style={{ backgroundColor: task.color }}
        />
        <span className="timeline-label-text">
          <strong>{task.name}</strong>
          <small>{policySummary(task)}</small>
        </span>
      </div>
      <div className="timeline-track timeline-task-track" style={{ width: timeWidth }}>
        {renderTrackGrid()}
        {result.slices.map((slice, index) =>
          slice.taskIndex === task.index ? renderSlice(slice, index) : null,
        )}
        {(jobsByTask.get(task.index) ?? []).flatMap((job) =>
          renderJobMarkers(job),
        )}
      </div>
    </div>
  );

  const renderJobStatsTable = (
    jobStats: TimelineJobStat[],
    testIdPrefix: string,
  ) => {
    if (jobStats.length === 0) {
      return (
        <p className="field-hint">No jobs released within the simulated horizon.</p>
      );
    }
    return (
      <div className="timeline-stats-table-wrap">
        <table className="timeline-stats-table timeline-stats-jobs-table">
          <thead>
            <tr>
              <th>Job</th>
              <th>Release</th>
              <th>Abs. deadline</th>
              <th>Start</th>
              <th>Execution</th>
              <th>Completion</th>
              <th>Response</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {jobStats.map((job) => (
              <tr
                key={job.id}
                className={job.isWorstResponse ? 'timeline-worst-row' : undefined}
                data-testid={`${testIdPrefix}-${job.jobNumber}`}
              >
                <td>#{job.jobNumber}</td>
                <td>{formatTime(job.release)}</td>
                <td>{formatTime(job.deadline)}</td>
                <td>{job.start !== null ? formatTime(job.start) : '—'}</td>
                <td>{formatTime(job.execution)}</td>
                <td>{job.finish !== null ? formatTime(job.finish) : '—'}</td>
                <td
                  className={
                    job.isWorstResponse ? 'timeline-worst-response' : undefined
                  }
                  data-worst={job.isWorstResponse ? 'true' : undefined}
                >
                  {job.response !== null ? (
                    <>
                      {formatTime(job.response)}
                      {job.isWorstResponse && (
                        <span className="timeline-worst-badge">
                          ★ worst observed
                        </span>
                      )}
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td>
                  <span
                    className={`timeline-job-status ${
                      job.missed
                        ? 'missed'
                        : job.unfinished
                          ? 'unfinished'
                          : 'completed'
                    }`}
                  >
                    {job.unfinished
                      ? job.missed
                        ? 'Unfinished (late)'
                        : 'Unfinished'
                      : job.missed
                        ? 'Missed'
                        : 'Completed'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const taskLanes = result.tasks;
  const transactionMetas = result.transactions ?? [];
  const hasHandlerChains = transactionMetas.some(
    (transaction) =>
      transaction.handlers.length > 1 ||
      transaction.handlers.some(
        (handler) =>
          handler.type !== 'Activity' &&
          handler.type !== 'System_Timed_Activity',
      ),
  );
  const resourcesById = new Map(result.resources.map((resource) => [resource.id, resource.name]));
  const policyLabel = result.mixedPolicies
    ? 'Per-processor'
    : result.policy === 'edf'
      ? 'EDF'
      : 'Fixed Priority';
  const tasksForProcessor = (processor: TimelineProcessorMeta) =>
    processor.taskIndexes
      .map((index) => result.tasks[index])
      .filter((task): task is TimelineTaskMeta => Boolean(task));

  return (
    <div
      className={`timeline-editor${
        statsOpen
          ? statsHeight === null
            ? ' timeline-stats-open timeline-stats-auto'
            : ' timeline-stats-open timeline-stats-fixed'
          : ''
      }`}
      data-testid="timeline-editor"
      ref={editorRef}
    >
      <div className="visual-page-toolbar timeline-toolbar">
        <div className="visual-toolbar-actions timeline-toolbar-actions">
          <button
            type="button"
            className="btn btn-orange btn-small timeline-simulate-button"
            onClick={applyHorizon}
            data-testid="timeline-simulate-button"
          >
            <Icon name="play" size={13} />
            Simulate
          </button>
          <span className="simple-toolbar-separator" role="separator" aria-orientation="vertical" />
          <div className="timeline-horizon-control">
            <label htmlFor="timeline-horizon-input">Until</label>
            <input
              id="timeline-horizon-input"
              type="number"
              step="any"
              min="0.01"
              value={horizonInput}
              onChange={(event) => setHorizonInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') applyHorizon();
              }}
              aria-label="Simulation horizon (Until)"
              data-testid="timeline-horizon-input"
            />
            <button
              type="button"
              className="btn btn-secondary btn-small timeline-wand-button"
              onClick={applyHyperperiod}
              disabled={!hyperperiod}
              title={
                hyperperiod
                  ? 'Set Until to the hyperperiod (least common multiple of all task periods)'
                  : 'No periodic tasks to compute a hyperperiod'
              }
              aria-label="Set Until to the task hyperperiod"
              data-testid="timeline-hyperperiod-button"
            >
              <Icon name="wand" size={14} />
            </button>
          </div>
          <span className="simple-toolbar-separator" role="separator" aria-orientation="vertical" />
          <div className="timeline-zoom-control">
            <span>Zoom</span>
            <button
              type="button"
              className="btn btn-secondary btn-small timeline-zoom-button"
              onClick={zoomOut}
              disabled={zoom <= 1 + 1e-6}
              aria-label="Zoom out timeline"
              data-testid="timeline-zoom-out"
            >
              −
            </button>
            <input
              type="range"
              min={0}
              max={ZOOM_SLIDER_RESOLUTION}
              step={1}
              value={zoomSliderValue}
              onChange={(event) =>
                handleZoomSlider(Number(event.target.value))
              }
              aria-label="Timeline zoom"
              title={`Logarithmic zoom from 100% (fit full horizon ${formatTime(horizon)}) to ${Math.round(maxZoom * 100)}% (about ${formatTime(zoomBounds.maxVisibleSpan)} time units visible)`}
              data-testid="timeline-zoom-range"
            />
            <button
              type="button"
              className="btn btn-secondary btn-small timeline-zoom-button"
              onClick={zoomIn}
              disabled={zoom >= maxZoom - 1e-6}
              aria-label="Zoom in timeline"
              data-testid="timeline-zoom-in"
            >
              +
            </button>
            <span
              className="timeline-zoom-label"
              title="100% fits the complete simulated horizon in the visible track; higher percentages zoom in up to about 20 visible time units"
              data-testid="timeline-zoom-label"
            >
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-small timeline-zoom-fit-button"
              onClick={() => setZoom(1)}
              disabled={zoom <= 1 + 1e-6}
              title="Fit the complete horizon to the visible timeline width (100%)"
              data-testid="timeline-zoom-fit"
            >
              Fit
            </button>
          </div>
          <span className="simple-toolbar-separator" role="separator" aria-orientation="vertical" />
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={openExport}
            disabled={!hasSimulation}
            title={
              hasSimulation
                ? 'Save the current timeline as PNG or PDF'
                : 'Press Simulate before exporting the timeline'
            }
            data-testid="timeline-save-button"
          >
            <Icon name="download" size={13} />
            Save timeline
          </button>
        </div>
      </div>

      <div className="timeline-view-toolbar">
        <div className="result-bar-left">
          <div
            className="result-mode-switch timeline-view-toggle"
            role="group"
            aria-label="Timeline view"
          >
            <button
              type="button"
              className={`result-mode-button${
                view === 'processor' ? ' active timeline-view-active' : ''
              }`}
              aria-pressed={view === 'processor'}
              onClick={() => setView('processor')}
              data-testid="timeline-view-processor"
            >
              <Icon name="cpu" size={13} />
              Processor view
            </button>
            <button
              type="button"
              className={`result-mode-button${
                view === 'task' ? ' active timeline-view-active' : ''
              }`}
              aria-pressed={view === 'task'}
              onClick={() => setView('task')}
              data-testid="timeline-view-task"
            >
              <Icon name="timeline" size={13} />
              Task view
            </button>
          </div>
          <span
            className="results-mode-note timeline-toolbar-hint"
            data-testid="timeline-toolbar-hint"
          >
            {hasSimulation
              ? `${policyLabel} · ${result.jobs.length} jobs · ${result.slices.length} execution slices${
                  outdated ? ' · Outdated' : ''
                }`
              : 'Not simulated yet · set Until and press Simulate'}
          </span>
        </div>
      </div>

      {horizonError && (
        <div className="timeline-error" role="alert" data-testid="timeline-horizon-error">
          {horizonError}
        </div>
      )}

      <div className="timeline-info-line">
        <span>
          {hasSimulation
            ? outdated
              ? `Showing a simulation of an earlier saved model (${formatTime(0)}–${formatTime(result.horizon)}).`
              : dirty
                ? `Showing a simulation from an earlier version (${formatTime(0)}–${formatTime(result.horizon)}).`
                : `Simulating the last saved model (${formatTime(0)}–${formatTime(result.horizon)}).`
            : 'Not simulated yet. Press Simulate to calculate the timeline of the last saved model.'}
        </span>
        {dirty && !hasSimulation && (
          <span data-testid="timeline-saved-note">
            Unsaved changes in other editors are not included until you save.
          </span>
        )}
        {hasSimulation && result.truncated && (
          <span className="timeline-truncated" data-testid="timeline-truncated">
            Simulation stopped at the safety limit; reduce the horizon for a complete timeline.
          </span>
        )}
      </div>

      {hasSimulation && dirty && (
        <div
          className="timeline-outdated"
          role="alert"
          data-testid="timeline-stale-banner"
        >
          <Icon name="alertTriangle" size={14} />
          <span>
            <strong>Simulation from an earlier version.</strong> Unsaved changes
            in other editors are not included. Save the system, then press{' '}
            <strong>Simulate</strong> to recalculate and update it.
          </span>
        </div>
      )}

      {hasSimulation && outdated && (
        <div className="timeline-outdated" role="alert" data-testid="timeline-outdated">
          <Icon name="alertTriangle" size={14} />
          <span>
            The saved system has changed since this timeline was computed. Press{' '}
            <strong>Simulate</strong> to recalculate and update it.
          </span>
        </div>
      )}

      {hasSimulation && (result.deadlocks?.length ?? 0) > 0 && (
        <div
          className="timeline-outdated"
          role="alert"
          data-testid="timeline-deadlock-banner"
        >
          <Icon name="alertTriangle" size={14} />
          <span>
            Deadlock detected and broken deterministically ({result.deadlocks!.length}{' '}
            cycle{result.deadlocks!.length === 1 ? '' : 's'}):{' '}
            {result.deadlocks!.map((deadlock) => deadlock.message).join(' · ')}
          </span>
        </div>
      )}

      {!hasSimulation ? (
        <div className="timeline-empty" data-testid="timeline-not-simulated">
          <Icon name="timeline" size={26} />
          <p>
            Set the <strong>Until</strong> horizon and press <strong>Simulate</strong> to
            calculate the timeline and simulation statistics of the last saved model.
          </p>
        </div>
      ) : taskLanes.length === 0 ? (
        <div className="timeline-empty" data-testid="timeline-empty">
          <Icon name="timeline" size={26} />
          <p>
            The saved model has no simulatable tasks or handlers. Add periodic or sporadic
            transactions with activity handlers and save the model to simulate it.
          </p>
        </div>
      ) : (
        <div className="timeline-scroll" data-testid="timeline-scroll">
          <div
            className="timeline-inner"
            style={{ width: LABEL_WIDTH + timeWidth + 2 }}
          >
            <div className="timeline-axis-row">
              <div className="timeline-label-cell timeline-axis-label">Time</div>
              <div className="timeline-axis-track" style={{ width: timeWidth }}>
                {ticks.map((tick) => (
                  <span
                    key={tick}
                    className="timeline-tick"
                    style={{
                      left: xFor(tick),
                      transform:
                        tick <= 1e-9
                          ? 'translateX(0)'
                          : Math.abs(tick - horizon) <= 1e-6
                            ? 'translateX(-100%)'
                            : 'translateX(-50%)',
                    }}
                  >
                    {formatTime(tick)}
                  </span>
                ))}
              </div>
            </div>

            {view === 'processor' ? (
              <>
                {result.processors.map((processor) => {
                  const expanded = expandedProcessorIds.has(processor.id);
                  const procTasks = tasksForProcessor(processor);
                  const total = result.processors.length;
                  const toggleId = processorTestId(
                    'timeline-processor-toggle',
                    processor.index,
                    total,
                  );
                  const childrenId =
                    total === 1
                      ? 'timeline-processor-children'
                      : `timeline-processor-children-${processor.index}`;
                  const processorSubtitle =
                    processor.name === 'Processor'
                      ? systemName
                      : processor.kind === 'network'
                        ? `${processor.schedulerName} · non-preemptive FP`
                        : `${processor.schedulerName} · ${
                            processor.policy === 'edf'
                              ? 'EDF'
                              : 'Fixed Priority'
                          }${
                            processor.systemTimer
                              ? ` · System timer ${processor.systemTimer.type}`
                              : ''
                          }${
                            processor.contextSwitch &&
                            processor.contextSwitch.worst > 0
                              ? ` · CS ${formatTime(processor.contextSwitch.worst)}`
                              : ''
                          }${
                            processor.isrSwitch && processor.isrSwitch.worst > 0
                              ? ` · ISR ${formatTime(processor.isrSwitch.worst)}`
                              : ''
                          }`;
                  const tickerSimulated =
                    processor.systemTimer !== undefined &&
                    processor.systemTimer.type.trim().toLowerCase() ===
                      'ticker' &&
                    processor.systemTimer.worstOverhead > 0 &&
                    processor.systemTimer.period > 0;
                  const processorTitle = [
                    processor.systemTimer
                      ? `${processor.name} · System_Timer ${processor.systemTimer.type}: Worst_Overhead ${formatTime(processor.systemTimer.worstOverhead)}, Period ${formatTime(processor.systemTimer.period)} ${
                          tickerSimulated
                            ? '(ticker overhead simulated as worst-case overhead slices)'
                            : '(metadata only)'
                        }`
                      : processor.kind === 'network'
                        ? `${processor.name} · ${
                            processor.network?.networkType ??
                            'Fixed_Priority_Network'
                          }${
                            processor.network?.throughput !== undefined
                              ? ` · throughput ${processor.network.throughput}`
                              : ''
                          }${
                            (processor.network?.drivers?.length ?? 0) > 0
                              ? ` · ${processor.network!.drivers!.length} driver(s)`
                              : ''
                          } · ${
                            processor.network?.networkType ===
                            'Packet_Based_Network'
                              ? 'non-preemptive packet servers'
                              : 'non-preemptive FP packet servers'
                          }`
                        : processor.name,
                    processor.contextSwitch
                      ? `Scheduler context switch worst ${formatTime(
                          processor.contextSwitch.worst,
                        )} / avg ${formatTime(
                          processor.contextSwitch.avg,
                        )} / best ${formatTime(
                          processor.contextSwitch.best,
                        )} (worst-case charged)`
                      : '',
                    processor.isrSwitch
                      ? `Processor ISR switch worst ${formatTime(
                          processor.isrSwitch.worst,
                        )} / avg ${formatTime(
                          processor.isrSwitch.avg,
                        )} / best ${formatTime(
                          processor.isrSwitch.best,
                        )} (worst-case charged)`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <div
                      className="timeline-processor-group"
                      key={processor.id}
                      data-processor-kind={processor.kind ?? 'processor'}
                    >
                      <div
                        className="timeline-row timeline-processor-row"
                        title={processorTitle}
                      >
                        <div className="timeline-label-cell timeline-processor-label">
                          <button
                            type="button"
                            className="timeline-tree-toggle"
                            onClick={() => toggleProcessor(processor.id)}
                            aria-expanded={expanded}
                            aria-controls={childrenId}
                            aria-label={
                              expanded
                                ? 'Collapse task timelines'
                                : 'Expand task timelines'
                            }
                            title={
                              expanded
                                ? 'Hide individual task timelines'
                                : 'Show individual task timelines'
                            }
                            data-testid={toggleId}
                          >
                            <Icon
                              name={expanded ? 'chevronDown' : 'chevronRight'}
                              size={13}
                            />
                          </button>
                          <span className="timeline-label-icon">
                            <Icon
                              name={processor.kind === 'network' ? 'diagram' : 'cpu'}
                              size={13}
                            />
                          </span>
                          <span className="timeline-label-text">
                            <strong>{processor.name}</strong>
                            <small>{processorSubtitle}</small>
                          </span>
                        </div>
                        <div className="timeline-track" style={{ width: timeWidth }}>
                          {renderTrackGrid()}
                          {result.slices.map((slice, index) =>
                            slice.processorIndex === processor.index
                              ? renderSlice(slice, index)
                              : null,
                          )}
                          {(result.overheadSlices ?? []).map((overhead, index) =>
                            overhead.processorIndex === processor.index
                              ? renderOverheadSlice(overhead, index)
                              : null,
                          )}
                        </div>
                      </div>
                      <div
                        id={childrenId}
                        className="timeline-processor-children"
                        data-testid={
                          total === 1
                            ? 'timeline-processor-children'
                            : `timeline-processor-children-${processor.index}`
                        }
                      >
                        {expanded &&
                          procTasks.map((task) => renderTaskRow(task, true))}
                      </div>
                    </div>
                  );
                })}
              </>
            ) : (
              taskLanes.map((task) => renderTaskRow(task))
            )}
          </div>
        </div>
      )}

      {hasSimulation && stats && taskLanes.length > 0 && (
        <>
          <div className="timeline-legend" aria-label="Timeline legend">
            {taskLanes.map((task) => (
              <span className="timeline-legend-item" key={task.id}>
                <span
                  className="timeline-color-dot"
                  style={{ backgroundColor: task.color }}
                />
                {task.name}
                {(task.transactionHandlerCount ?? 1) > 1 && (
                  <small>{task.handlerType ?? 'Activity'}</small>
                )}
                {task.resourceNames.length > 0 && (
                  <small>
                    [{task.resourceNames.map((name) => resourcesById.get(name) ?? name).join(', ')}]
                  </small>
                )}
              </span>
            ))}
            {hasHandlerChains &&
              transactionMetas.map((transaction) => (
                <span
                  className="timeline-legend-item timeline-legend-chain"
                  key={`chain:${transaction.id}`}
                  data-testid={`timeline-legend-chain-${transaction.index}`}
                  title={`Handlers: ${transaction.handlers
                    .map((handler) => handler.type)
                    .join(' → ')}${
                    transaction.maxJitter !== undefined &&
                    transaction.maxJitter > 0
                      ? ` · Max_Jitter ${formatTime(transaction.maxJitter)}`
                      : ''
                  }${
                    transaction.eventKind === 'bursty'
                      ? ` · Bursty ×${transaction.burstCount ?? 1} per ${formatTime(Number(transaction.period))}`
                      : transaction.eventKind === 'unbounded'
                        ? ` · Unbounded representative stream Ta ${formatTime(Number(transaction.period))}`
                        : transaction.eventKind === 'singular'
                          ? ` · Singular single activation at Phase ${formatTime(transaction.phase)}`
                          : ''
                  }`}
                >
                  <span
                    className="timeline-color-dot"
                    style={{ backgroundColor: transaction.color }}
                  />
                  <strong>{transaction.name}</strong>
                  <small>
                    {transaction.handlers
                      .map((handler) => handler.type)
                      .join(' → ')}
                    {transaction.maxJitter !== undefined &&
                    transaction.maxJitter > 0
                      ? ` · J ${formatTime(transaction.maxJitter)}`
                      : ''}
                  </small>
                </span>
              ))}
            <span className="timeline-legend-event">
              <span className="timeline-arrow-sample timeline-arrow-down" /> release
              <span className="timeline-arrow-sample timeline-arrow-up" /> deadline
            </span>
          </div>

          <section
            className="timeline-stats-panel"
            data-testid="timeline-stats-panel"
            ref={statsPanelRef}
            style={
              statsOpen && statsHeight !== null
                ? { height: statsHeight }
                : undefined
            }
          >
            {statsOpen && (
              <div
                className={`timeline-stats-resizer${
                  statsResizing ? ' resizing' : ''
                }`}
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize simulation statistics panel"
                aria-valuemin={120}
                aria-valuenow={
                  statsHeight !== null ? Math.round(statsHeight) : undefined
                }
                tabIndex={0}
                title="Drag to resize the simulation statistics panel"
                data-testid="timeline-stats-resizer"
                onPointerDown={startStatsResize}
                onPointerMove={moveStatsResize}
                onPointerUp={endStatsResize}
                onPointerCancel={endStatsResize}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowUp') nudgeStatsHeight(event, 16);
                  else if (event.key === 'ArrowDown') nudgeStatsHeight(event, -16);
                }}
              />
            )}
            <div className="timeline-stats-head">
              <button
                type="button"
                className="timeline-stats-toggle"
                onClick={() => {
                  if (statsOpen) {
                    setStatsOpen(false);
                  } else {
                    setStatsHeight(null);
                    setStatsOpen(true);
                  }
                }}
                aria-expanded={statsOpen}
                aria-controls="timeline-stats-body"
                data-testid="timeline-stats-toggle"
              >
                <Icon
                  name={statsOpen ? 'chevronDown' : 'chevronRight'}
                  size={13}
                />
                <span className="timeline-stats-title">Simulation statistics</span>
                <span className="timeline-stats-summary">
                  <span>{stats.processor.busyPercent.toFixed(1)}% busy</span>
                  <span>{stats.processor.jobs} jobs</span>
                  <span>{stats.processor.missed} missed</span>
                  <span>
                    Worst obs.{' '}
                    {stats.processor.worstResponse !== null
                      ? `★ ${formatTime(stats.processor.worstResponse)}`
                      : '—'}
                  </span>
                </span>
              </button>
            </div>
            {statsOpen && (
              <div
                id="timeline-stats-body"
                className="timeline-stats-body"
                data-testid="timeline-stats-body"
              >
                <div
                  className="timeline-stats-analysis"
                  data-testid="timeline-stats-analysis"
                >
                  {analysis.running ? (
                    <span className="timeline-stats-analysis-status">
                      <Icon name="loader" size={13} />
                      Analysis is running…
                    </span>
                  ) : analysis.hasResult ? (
                    <>
                      <span className="timeline-stats-analysis-status">
                        <Icon name="checkCircle" size={13} />
                        MAST WCRT from <strong>{analysis.tool ?? 'analysis'}</strong>{' '}
                        analysis
                        {analysis.stale
                          ? ' (results from an earlier saved model version)'
                          : ''}
                        .
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-small"
                        onClick={analysis.onOpenAnalysis}
                        data-testid="timeline-open-analysis-button"
                      >
                        Open Analysis
                      </button>
                      {analysis.stale && (
                        <button
                          type="button"
                          className="btn btn-success btn-small"
                          onClick={analysis.onRunAnalysis}
                          disabled={!analysis.canRun}
                          title={analysis.disabledReason}
                          data-testid="timeline-run-analysis-button"
                        >
                          <Icon name="play" size={12} />
                          Run analysis again
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <span className="timeline-stats-analysis-status">
                        <Icon name="info" size={13} />
                        No MAST analysis result yet. Run an analysis to show WCRT for
                        each task.
                      </span>
                      <button
                        type="button"
                        className="btn btn-success btn-small"
                        onClick={analysis.onRunAnalysis}
                        disabled={!analysis.canRun}
                        title={analysis.disabledReason}
                        data-testid="timeline-run-analysis-button"
                      >
                        <Icon name="play" size={12} />
                        Run analysis
                      </button>
                    </>
                  )}
                </div>

                <div className="timeline-stats-sections">
                  <section
                    className="timeline-stats-card"
                    data-testid="timeline-stats-processor"
                  >
                    <h3>Processors</h3>
                    <div className="timeline-stats-scroll">
                      <div className="timeline-stats-list timeline-stats-processor-grid">
                        <div className="timeline-stats-row timeline-stats-row-head">
                          <span className="timeline-stats-col-name">Processor</span>
                          <span>Utilization</span>
                          <span>Busy</span>
                          <span>Idle</span>
                          <span>Overhead</span>
                          <span>Slices</span>
                          <span>Jobs</span>
                          <span>Completed</span>
                          <span>Missed</span>
                          <span>Unfinished</span>
                          <span>Worst obs.</span>
                        </div>
                        {stats.processors.map((processorStats, index, list) => (
                          <div
                            className="timeline-stats-row"
                            key={processorStats.id}
                            data-testid={processorTestId(
                              'timeline-processor-stats-row',
                              index,
                              list.length,
                            )}
                            data-processor-kind={processorStats.kind ?? 'processor'}
                          >
                            <span className="timeline-stats-col-name timeline-stats-name-cell">
                              <span className="timeline-label-icon">
                                <Icon
                                  name={
                                    processorStats.kind === 'network'
                                      ? 'diagram'
                                      : 'cpu'
                                  }
                                  size={13}
                                />
                              </span>
                              <span className="timeline-stats-task-name">
                                <strong>{processorStats.name}</strong>
                                <small>
                                  {processorStats.name === 'Processor'
                                    ? systemName
                                    : processorStats.kind === 'network'
                                      ? `${processorStats.networkType ?? 'Fixed_Priority_Network'} · non-preemptive packet servers`
                                      : processorStats.policy === 'edf'
                                        ? 'EDF'
                                        : 'Fixed Priority'}
                                </small>
                              </span>
                            </span>
                            <span
                              data-testid={processorTestId(
                                'timeline-proc-utilization',
                                index,
                                list.length,
                              )}
                            >
                              {processorStats.busyPercent.toFixed(1)}%
                            </span>
                            <span>{formatTime(processorStats.busy)}</span>
                            <span>{formatTime(processorStats.idle)}</span>
                            <span
                              data-testid={processorTestId(
                                'timeline-proc-overhead',
                                index,
                                list.length,
                              )}
                              title={`${processorStats.overheadSlices} overhead slice(s)`}
                            >
                              {formatTime(processorStats.overhead)}
                            </span>
                            <span>{processorStats.slices}</span>
                            <span
                              data-testid={processorTestId(
                                'timeline-proc-jobs',
                                index,
                                list.length,
                              )}
                            >
                              {processorStats.jobs}
                            </span>
                            <span>{processorStats.completed}</span>
                            <span
                              className={
                                processorStats.missed > 0
                                  ? 'timeline-stats-missed'
                                  : undefined
                              }
                            >
                              {processorStats.missed}
                            </span>
                            <span>{processorStats.unfinished}</span>
                            <span
                              className="timeline-worst-value"
                              title={
                                processorStats.worstTaskName
                                  ? `${processorStats.worstTaskName} #${processorStats.worstJobNumber}`
                                  : 'No completed jobs'
                              }
                              data-testid={processorTestId(
                                'timeline-proc-worst',
                                index,
                                list.length,
                              )}
                            >
                              {processorStats.worstResponse !== null
                                ? `★ ${formatTime(processorStats.worstResponse)}`
                                : '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </section>

                  <section
                    className="timeline-stats-card"
                    data-testid="timeline-stats-transactions"
                  >
                    <h3>Transactions</h3>
                    <div className="timeline-stats-scroll">
                      <div className="timeline-stats-list timeline-stats-transaction-grid">
                        <div className="timeline-stats-row timeline-stats-row-head">
                          <span className="timeline-stats-col-name">Transaction</span>
                          <span>Busy</span>
                          <span>Jobs</span>
                          <span>Completed</span>
                          <span>Missed</span>
                          <span>Unfinished</span>
                          <span>Worst obs.</span>
                          <span>WCRT (MAST)</span>
                        </div>
                        {stats.transactions.map((transaction, index) => {
                          const key = `tx:${transaction.id}`;
                          const open = expandedStatsRows.has(key);
                          const wcrt = lookupWcrtByName(
                            analysis.byTask,
                            transaction.name,
                          );
                          const simpleSingle =
                            transaction.taskNames.length === 1 &&
                            transaction.handlerCount === 1 &&
                            transaction.handlerTypes[0] === 'Activity';
                          const taskCountLabel = `${transaction.taskNames.length} task${
                            transaction.taskNames.length === 1 ? '' : 's'
                          }`;
                          const handlerCountLabel = `${transaction.handlerCount} handler${
                            transaction.handlerCount === 1 ? '' : 's'
                          }`;
                          const jitterLabel =
                            transaction.maxJitter !== undefined &&
                            transaction.maxJitter > 0
                              ? ` · J ${formatTime(transaction.maxJitter)}`
                              : '';
                          const chainLabel = `${taskCountLabel} · ${handlerCountLabel} · end-to-end${jitterLabel}`;
                          return (
                            <div className="timeline-stats-tree-item" key={transaction.id}>
                              <button
                                type="button"
                                className="timeline-stats-row timeline-stats-row-button"
                                onClick={() => toggleStatsRow(key)}
                                aria-expanded={open}
                                data-testid={`timeline-transaction-stats-toggle-${index}`}
                              >
                                <span className="timeline-stats-col-name timeline-stats-name-cell">
                                  <Icon
                                    name={open ? 'chevronDown' : 'chevronRight'}
                                    size={13}
                                  />
                                  <span
                                    className="timeline-color-dot"
                                    style={{ backgroundColor: transaction.color }}
                                  />
                                  <span className="timeline-stats-task-name">
                                    <strong>{transaction.name}</strong>
                                    <small>
                                      {simpleSingle
                                        ? '1 task · end-to-end'
                                        : chainLabel}
                                    </small>
                                  </span>
                                </span>
                                <span>{transaction.busyPercent.toFixed(1)}%</span>
                                <span>{transaction.jobs}</span>
                                <span>{transaction.completed}</span>
                                <span
                                  className={
                                    transaction.missed > 0
                                      ? 'timeline-stats-missed'
                                      : undefined
                                  }
                                >
                                  {transaction.missed}
                                </span>
                                <span>{transaction.unfinished}</span>
                                <span
                                  className={
                                    transaction.worstResponse !== null
                                      ? 'timeline-worst-value'
                                      : undefined
                                  }
                                >
                                  {transaction.worstResponse !== null
                                    ? `★ ${formatTime(transaction.worstResponse)}`
                                    : '—'}
                                </span>
                                <span
                                  className={`timeline-stats-wcrt ${
                                    analysis.hasResult ? '' : 'missing'
                                  }`}
                                  title={
                                    analysis.hasResult
                                      ? 'MAST worst-case response time for this transaction'
                                      : 'Run analysis to compute WCRT'
                                  }
                                  data-testid={`timeline-transaction-wcrt-${index}`}
                                >
                                  {analysis.hasResult
                                    ? wcrt
                                      ? wcrt.unbounded
                                        ? '∞'
                                        : wcrt.value
                                      : '—'
                                    : '—'}
                                </span>
                              </button>
                              {open && (
                                <div
                                  className="timeline-stats-jobs"
                                  data-testid={`timeline-transaction-stats-jobs-${index}`}
                                >
                                  {!simpleSingle && (
                                    <p
                                      className="field-hint timeline-chain-summary"
                                      data-testid={`timeline-transaction-chain-${index}`}
                                    >
                                      Handlers:{' '}
                                      {transaction.handlerTypes.join(' → ')} ·
                                      Tasks: {transaction.taskNames.join(', ')}
                                      {transaction.maxJitter !== undefined &&
                                      transaction.maxJitter > 0
                                        ? ` · Max_Jitter ${formatTime(
                                            transaction.maxJitter,
                                          )} (worst-case late release)`
                                        : ''}
                                    </p>
                                  )}
                                  {renderJobStatsTable(
                                    transaction.jobStats,
                                    `timeline-transaction-job-row-${index}`,
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </section>

                  <section
                    className="timeline-stats-card"
                    data-testid="timeline-stats-tasks"
                  >
                    <h3>Tasks</h3>
                    <div className="timeline-stats-scroll">
                      <div className="timeline-stats-list timeline-stats-task-grid">
                        <div className="timeline-stats-row timeline-stats-row-head">
                          <span className="timeline-stats-col-name">Task</span>
                          <span>Busy</span>
                          <span>Jobs</span>
                          <span>Completed</span>
                          <span>Missed</span>
                          <span>Unfinished</span>
                          <span>Worst obs.</span>
                          <span>WCRT (MAST)</span>
                        </div>
                        {stats.tasks.map((taskStats) => {
                          const task = taskStats.task;
                          const key = `task:${task.id}`;
                          const open = expandedStatsRows.has(key);
                          return (
                            <div className="timeline-stats-tree-item" key={task.id}>
                              <button
                                type="button"
                                className="timeline-stats-row timeline-stats-row-button"
                                onClick={() => toggleStatsRow(key)}
                                aria-expanded={open}
                                data-testid={`timeline-task-stats-toggle-${task.index}`}
                              >
                                <span className="timeline-stats-col-name timeline-stats-name-cell">
                                  <Icon
                                    name={open ? 'chevronDown' : 'chevronRight'}
                                    size={13}
                                  />
                                  <span
                                    className="timeline-color-dot"
                                    style={{ backgroundColor: task.color }}
                                  />
                                  <span className="timeline-stats-task-name">
                                    <strong>{task.name}</strong>
                                    <small>{policySummary(task)}</small>
                                  </span>
                                </span>
                                <span>{taskStats.busyPercent.toFixed(1)}%</span>
                                <span>{taskStats.jobs}</span>
                                <span>{taskStats.completed}</span>
                                <span
                                  className={
                                    taskStats.missed > 0
                                      ? 'timeline-stats-missed'
                                      : undefined
                                  }
                                >
                                  {taskStats.missed}
                                </span>
                                <span>{taskStats.unfinished}</span>
                                <span
                                  className={
                                    taskStats.worstResponse !== null
                                      ? 'timeline-worst-value'
                                      : undefined
                                  }
                                >
                                  {taskStats.worstResponse !== null
                                    ? `★ ${formatTime(taskStats.worstResponse)}`
                                    : '—'}
                                </span>
                                <span
                                  className={`timeline-stats-wcrt ${
                                    analysis.hasResult ? '' : 'missing'
                                  }`}
                                  title={
                                    analysis.hasResult
                                      ? 'MAST worst-case response time'
                                      : 'Run analysis to compute WCRT'
                                  }
                                  data-testid={`timeline-task-wcrt-${task.index}`}
                                >
                                  {analysis.hasResult ? wcrtLabel(task.name) : '—'}
                                </span>
                              </button>
                              {open && (
                                <div
                                  className="timeline-stats-jobs"
                                  data-testid={`timeline-task-stats-jobs-${task.index}`}
                                >
                                  {renderJobStatsTable(
                                    taskStats.jobStats,
                                    `timeline-job-row-${task.index}`,
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </section>
                </div>
              </div>
            )}
          </section>
        </>
      )}

      {tooltip && (
        <div
          className="timeline-tooltip"
          role="tooltip"
          data-testid="timeline-tooltip"
          style={{ left: tooltip.x, top: tooltip.y }}
        >
          {tooltip.lines.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </div>
      )}

      {exportOpen && hasSimulation && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setExportOpen(false);
          }}
        >
          <div
            className="modal timeline-export-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Save timeline"
            data-testid="timeline-export-dialog"
          >
            <div className="modal-head">
              <div>
                <p className="eyebrow">Timeline</p>
                <h2>Save timeline</h2>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-small"
                onClick={() => setExportOpen(false)}
                aria-label="Close save timeline dialog"
                data-testid="timeline-export-close"
              >
                <Icon name="x" size={15} />
              </button>
            </div>
            <div className="modal-body timeline-export-body">
              <div className="timeline-export-scope">
                <span className="visual-group-label">Time range</span>
                <label className="option-row">
                  <input
                    type="radio"
                    name="timeline-export-scope"
                    checked={exportScope === 'full'}
                    onChange={() => setExportScope('full')}
                    data-testid="timeline-export-scope-full"
                  />
                  <span>
                    <strong>Full timeline</strong>
                    <small>
                      0–{formatTime(horizon)} ({view === 'processor' ? 'Processor view' : 'Task view'})
                    </small>
                  </span>
                </label>
                <label className="option-row">
                  <input
                    type="radio"
                    name="timeline-export-scope"
                    checked={exportScope === 'range'}
                    onChange={() => setExportScope('range')}
                    data-testid="timeline-export-scope-range"
                  />
                  <span>
                    <strong>Time range</strong>
                    <small>Only the selected interval of the simulated timeline</small>
                  </span>
                </label>
              </div>
              {exportScope === 'range' && (
                <div className="visual-field-grid">
                  <label className="field visual-field">
                    <span>From</span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={exportFrom}
                      onChange={(event) => setExportFrom(event.target.value)}
                      data-testid="timeline-export-from"
                    />
                  </label>
                  <label className="field visual-field">
                    <span>To</span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={exportTo}
                      onChange={(event) => setExportTo(event.target.value)}
                      data-testid="timeline-export-to"
                    />
                  </label>
                </div>
              )}
              {exportError && (
                <p className="timeline-export-error" role="alert" data-testid="timeline-export-error">
                  {exportError}
                </p>
              )}
              <p className="field-hint">
                Exports the complete selected timeline range at high resolution, independent of
                the current zoom and scroll position.
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => setExportOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={() => void handleExport('png')}
                data-testid="timeline-export-png"
              >
                <Icon name="download" size={14} />
                Save PNG
              </button>
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={() => void handleExport('pdf')}
                data-testid="timeline-export-pdf"
              >
                <Icon name="download" size={14} />
                Save PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
