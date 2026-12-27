import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  diffServerParameters,
  extractRestrictionId,
  formatDateTime,
  formatDuration,
  formatTimeValue,
  isUnboundedValue,
  parseAssignedModel,
  parseModelServers,
  parsePercent,
  type AssignedParameter,
  type ParameterChange,
  type ParameterDiffRow,
  type ParameterField,
  type ParsedRun,
  type ResponseTime,
  type ResultItem,
  type StatusTone,
} from '../lib/mastOutput';
import {
  buildTaskRows,
  isTransactionSchedulable,
  parseModelStructure,
  resolveTransactionOutputResult,
  type TaskRow,
} from '../lib/modelStructure';
import { getTechniqueInfo, getTechniqueLabel, getToolInfo } from '../lib/tools';
import { slugifyModelName } from '../lib/mastModel';
import { copyToClipboard, downloadTextFile } from '../lib/download';
import type { RunView } from '../lib/run';
import { Icon, type IconName } from './Icon';
import type { VisualFocusTarget, VisualFocusKind } from '../lib/workbench';

type NotifyTone = 'info' | 'error';
type ResultMode = 'visual' | 'text';

export interface ResultVerdict {
  label: string;
  tone: StatusTone;
  icon: IconName;
  subtitle: string;
}

export function resultVerdict(run: RunView, parsed: ParsedRun): ResultVerdict {
  if (parsed.status === 'DONE') {
    if (run.tool === 'parse' || run.kind === 'validate') {
      return {
        label: 'Valid syntax',
        tone: 'success',
        icon: 'checkCircle',
        subtitle: 'MAST parsed the model without syntax errors.',
      };
    }
    return {
      label: 'Schedulable',
      tone: 'success',
      icon: 'checkCircle',
      subtitle: 'The timing requirements are met with the selected tool and options.',
    };
  }
  if (parsed.status === 'NOT_SCHEDULABLE') {
    return {
      label: 'Not schedulable',
      tone: 'warning',
      icon: 'alertTriangle',
      subtitle:
        'MAST completed the analysis but timing requirements are not met. Review the tables below for response times, utilization, and slack.',
    };
  }
  if (parsed.status === 'PARSE_ERROR') {
    return {
      label: 'Parse error',
      tone: 'danger',
      icon: 'alertOctagon',
      subtitle: 'The model could not be parsed as MAST text.',
    };
  }
  if (parsed.status === 'TIMEOUT') {
    return {
      label: 'Timed out',
      tone: 'danger',
      icon: 'clock',
      subtitle: 'The engine was stopped after reaching the maximum execution time.',
    };
  }
  if (parsed.status === 'CANCELLED') {
    return {
      label: 'Cancelled',
      tone: 'neutral',
      icon: 'ban',
      subtitle: 'The run was cancelled before it finished.',
    };
  }
  if (parsed.status === 'CRASH') {
    return {
      label: 'Engine error',
      tone: 'danger',
      icon: 'alertOctagon',
      subtitle: 'The WebAssembly engine stopped unexpectedly.',
    };
  }
  const restriction =
    /restriction/i.test(parsed.errorTitle ?? '') ||
    /Restrictions not met/i.test(parsed.errorMessage ?? '');
  if (restriction) {
    return {
      label: 'Restriction not met',
      tone: 'danger',
      icon: 'shieldAlert',
      subtitle:
        'MAST rejected the model because the selected tool requirements are not met. The exact restriction message is shown below.',
    };
  }
  return {
    label: 'Error',
    tone: 'danger',
    icon: 'alertOctagon',
    subtitle: 'The run finished with an error. Details are shown below.',
  };
}

function ValueList({ values }: { values: ResponseTime[] }) {
  if (values.length === 0) return <span className="muted">—</span>;
  return (
    <>
      {values.map((item, index) => (
        <span
          key={`${item.event}-${index}`}
          className="value-item"
          title={`${item.event}: ${item.value}`}
        >
          {index > 0 && <span className="value-sep">, </span>}
          {isUnboundedValue(item.value) ? (
            <span className="unbounded" title={`Unbounded (${item.value})`}>
              ∞
            </span>
          ) : (
            <span>{formatTimeValue(item.value)}</span>
          )}
        </span>
      ))}
    </>
  );
}

function extraItems(items: ResultItem[]): string {
  return items
    .map((item) =>
      item.label && item.value !== undefined
        ? `${item.type} · ${item.label}: ${item.value}`
        : item.type,
    )
    .join(' · ');
}

function maxWorstResponse(parsed: ParsedRun): string {
  let found = false;
  let unbounded = false;
  let max = 0;
  for (const tx of parsed.transactions) {
    for (const timing of tx.timingResults) {
      for (const rt of timing.worstResponseTimes) {
        found = true;
        if (isUnboundedValue(rt.value)) {
          unbounded = true;
          continue;
        }
        const numeric = Number(rt.value);
        if (Number.isFinite(numeric) && numeric > max) max = numeric;
      }
    }
  }
  if (!found) return '—';
  if (unbounded) return '∞';
  return String(Number(max.toFixed(3)));
}

function utilTone(value: string | undefined): 'ok' | 'warning' | 'danger' {
  const numeric = parsePercent(value);
  if (numeric === null) return 'ok';
  if (numeric > 100) return 'danger';
  if (numeric > 80) return 'warning';
  return 'ok';
}

function formatUtilizationValue(value: number): string {
  return `${Number(value.toFixed(2))}%`;
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}

function UtilizationRange({
  min,
  average,
  max,
  large = false,
}: {
  min: number;
  average: number;
  max: number;
  large?: boolean;
}) {
  const minPos = clampPercent(min);
  const maxPos = clampPercent(max);
  const avgPos = clampPercent(average);
  const tone = utilTone(formatUtilizationValue(max));
  return (
    <span className={`util-range ${large ? 'util-range-large' : ''}`} aria-hidden="true">
      <span className="util-range-track">
        <span
          className={`util-range-fill bar-${tone}`}
          style={{
            left: `${minPos}%`,
            width: `${Math.max(0, maxPos - minPos)}%`,
          }}
        />
        <span className="util-range-marker" style={{ left: `${avgPos}%` }} />
      </span>
    </span>
  );
}

function SlackChip({ value }: { value?: string }) {
  if (!value) return <span className="muted">—</span>;
  const tone = (parsePercent(value) ?? 0) < 0 ? 'chip-danger' : 'chip-success';
  return <span className={`chip ${tone}`}>{value}</span>;
}

function rawOutputText(run: RunView): string {
  const parts: string[] = [];
  if (run.outcome.stdout) parts.push(run.outcome.stdout.replace(/\s+$/, ''));
  if (run.outcome.stderr.trim()) {
    parts.push(`--- stderr ---\n${run.outcome.stderr.replace(/\s+$/, '')}`);
  }
  if (parts.length === 0 && run.outcome.error) parts.push(run.outcome.error);
  return parts.join('\n') || '(no output)';
}

function ParameterCell({
  param,
  changes,
}: {
  param: AssignedParameter | undefined;
  changes: ParameterChange[];
}) {
  if (!param) return <span className="muted">—</span>;
  const changed = (field: string) => changes.some((item) => item.field === field);
  const hasPriority = param.priority !== undefined;
  const hasDeadline = param.deadline !== undefined;
  if (!hasPriority && !hasDeadline) {
    return <span className="muted">—</span>;
  }
  return (
    <span className="param-cell">
      {hasPriority && (
        <span className={changed('priority') ? 'diff-changed' : undefined}>
          Priority {param.priority}
        </span>
      )}
      {hasDeadline && (
        <span className={changed('deadline') ? 'diff-changed' : undefined}>
          Deadline {param.deadline}
        </span>
      )}
    </span>
  );
}

function ResponseDeadlineBar({
  responseNumeric,
  deadlineNumeric,
  unbounded,
}: {
  responseNumeric?: number;
  deadlineNumeric?: number;
  unbounded: boolean;
}) {
  if (unbounded) {
    return <span className="unbounded" title="Unbounded response time">∞</span>;
  }
  if (
    responseNumeric === undefined ||
    deadlineNumeric === undefined ||
    deadlineNumeric <= 0
  ) {
    return <span className="muted">—</span>;
  }
  const ratio = responseNumeric / deadlineNumeric;
  const percent = Math.min(100, Math.max(0, ratio * 100));
  const tone = ratio > 1 ? 'danger' : ratio > 0.8 ? 'warning' : 'ok';
  return (
    <span className="ratio-cell">
      <span className="bar bar-thin" title={`Response ${responseNumeric} / deadline ${deadlineNumeric}`}>
        <span className={`bar-fill bar-${tone}`} style={{ width: `${percent}%` }} />
      </span>
      <span className={`num tone-${tone === 'ok' ? 'ok' : tone}`}>
        {Math.round(ratio * 100)}%
      </span>
    </span>
  );
}

function displayValue(value: string | undefined): string {
  if (value === undefined) return '—';
  if (isUnboundedValue(value)) return '∞';
  return value;
}

const PARAMETER_FIELD_LABELS: Record<ParameterField, string> = {
  policy: 'Policy',
  priority: 'Priority',
  deadline: 'Deadline',
  preassigned: 'Preassigned',
};

type SortKey =
  | 'flow'
  | 'event'
  | 'task'
  | 'operation'
  | 'server'
  | 'execution'
  | 'period'
  | 'deadline'
  | 'response'
  | 'slack'
  | 'utilization';

function sortValue(row: TaskRow, key: SortKey): string | number {
  switch (key) {
    case 'flow':
      return row.flow;
    case 'event':
      return row.event;
    case 'task':
      return row.taskName ?? (row.resolved ? '' : 'not resolved');
    case 'operation':
      return row.operation ?? '';
    case 'server':
      return row.server ?? '';
    case 'execution':
      return Number(row.execution ?? Number.POSITIVE_INFINITY);
    case 'period':
      return Number(row.period ?? Number.POSITIVE_INFINITY);
    case 'deadline':
      return Number(row.deadline ?? Number.POSITIVE_INFINITY);
    case 'response':
      return row.worstUnbounded
        ? Number.POSITIVE_INFINITY
        : (row.responseNumeric ?? Number.NaN);
    case 'slack':
      return parsePercent(row.slack) ?? Number.NaN;
    case 'utilization':
      return row.utilizationPercent ?? Number.NaN;
  }
}

function runFlagLabels(options: string[]): string[] {
  const labels: string[] = [];
  const add = (label: string) => {
    if (!labels.includes(label)) labels.push(label);
  };
  for (let index = 0; index < options.length; index += 1) {
    const option = options[index];
    if (option === '-v' || option === '-verbose') add('Verbose');
    else if (option === '-c' || option === '-ceilings') add('Ceilings');
    else if (option === '-s' || option === '-slack') add('Slack');
    else if (
      option === '-t' ||
      option === '-technique' ||
      option === '-d' ||
      option === '-description' ||
      option === '-a' ||
      option === '-assign_parameters'
    ) {
      index += 1;
    }
  }
  return labels;
}

function EntityLink({
  name,
  kind,
  onOpenVisual,
  transactionName,
  className,
}: {
  name?: string;
  kind: VisualFocusKind;
  onOpenVisual?: (target: VisualFocusTarget) => void;
  transactionName?: string;
  className?: string;
}) {
  if (!name || name === '—') return <span className="muted">—</span>;
  if (!onOpenVisual) {
    return <span className={className}>{name}</span>;
  }
  return (
    <button
      type="button"
      className={`entity-link ${className ?? ''}`}
      onClick={(event) => {
        event.stopPropagation();
        onOpenVisual({ kind, name, transactionName });
      }}
      title={`Open ${kind} "${name}" in the Visual editor`}
      data-testid={`entity-link-${kind}-${name}`}
    >
      {name}
    </button>
  );
}

interface AssignmentContext {
  requested: boolean;
  hasAssignedModel: boolean;
  beforeByName: Map<string, AssignedParameter>;
  assignedByName: Map<string, AssignedParameter>;
  diffByServer: Map<string, ParameterDiffRow>;
}

function TaskTable({
  rows,
  showFlow,
  testId,
  sortable = false,
  assignment,
  onOpenVisual,
}: {
  rows: TaskRow[];
  showFlow: boolean;
  testId?: string;
  sortable?: boolean;
  assignment?: AssignmentContext;
  onOpenVisual?: (target: VisualFocusTarget) => void;
}) {
  const [sortKey, setSortKey] = useState<SortKey>('flow');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const sorted = useMemo(() => {
    if (!sortable) return rows;
    const copy = [...rows];
    copy.sort((a, b) => {
      const va = sortValue(a, sortKey);
      const vb = sortValue(b, sortKey);
      let comparison = 0;
      if (typeof va === 'number' && typeof vb === 'number') {
        const na = Number.isNaN(va) ? Number.POSITIVE_INFINITY : va;
        const nb = Number.isNaN(vb) ? Number.POSITIVE_INFINITY : vb;
        comparison = na - nb;
      } else {
        comparison = String(va).localeCompare(String(vb));
      }
      if (comparison === 0) comparison = a.event.localeCompare(b.event);
      return sortDir === 'asc' ? comparison : -comparison;
    });
    return copy;
  }, [rows, sortable, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const sortHeader = (key: SortKey, label: string, visible = true) => {
    if (!visible) return null;
    return (
      <th key={key}>
        {sortable ? (
          <button
            type="button"
            className="sort-button"
            onClick={() => toggleSort(key)}
            data-testid={`sort-${key}`}
          >
            {label}
            {sortKey === key && (
              <span aria-hidden="true">{sortDir === 'asc' ? ' ▲' : ' ▼'}</span>
            )}
          </button>
        ) : (
          label
        )}
      </th>
    );
  };

  if (rows.length === 0) {
    return <div className="inline-empty">No tasks to show.</div>;
  }

  return (
    <div className="table-scroll analysis-table-scroll">
      <table className="data-table task-table analysis-table stacked-mobile" data-testid={testId}>
        <thead>
          <tr>
            {sortHeader('task', 'Task')}
            {sortHeader('flow', 'Flow', showFlow)}
            {sortHeader('event', 'Event')}
            {sortHeader('operation', 'Operation')}
            {sortHeader('server', 'Server')}
            <th>Policy</th>
            {sortHeader('execution', 'C')}
            {sortHeader('period', 'T')}
            {sortHeader('deadline', 'D')}
            <th>Priority / deadline</th>
            {assignment && <th>Before</th>}
            {assignment && <th>After</th>}
            {sortHeader('response', 'Response')}
            {sortHeader('slack', 'Slack')}
            {sortHeader('utilization', 'Util.')}
            <th>Response / deadline</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, index) => {
            const missingLabel = row.unresolvedReason ?? 'Not resolved in the model structure';
            const serverName = row.server;
            const diffRow = serverName
              ? assignment?.diffByServer.get(serverName)
              : undefined;
            const changes = diffRow?.changes ?? [];
            return (
              <tr
                key={`${row.flow}-${row.event}-${index}`}
                className={row.resolved ? undefined : 'unresolved-row'}
                data-testid={
                  row.resolved ? `task-row-${row.flow}-${row.event}` : 'task-unresolved-row'
                }
                data-server={row.server}
                title={row.resolved ? undefined : missingLabel}
              >
                <td data-label="Task">
                  {row.resolved ? (
                    <span className="result-name-label">
                      {row.taskName ?? row.transactionName ?? '—'}
                    </span>
                  ) : (
                    <span className="badge badge-small tone-warning" title={missingLabel}>
                      Not resolved
                    </span>
                  )}
                </td>
                {showFlow && (
                  <td data-label="Flow" className="mono">
                    <EntityLink
                      name={row.flow}
                      kind="transaction"
                      onOpenVisual={onOpenVisual}
                    />
                  </td>
                )}
                <td data-label="Event" className="mono">
                  <EntityLink
                    name={row.event}
                    kind="event"
                    onOpenVisual={onOpenVisual}
                    transactionName={row.flow}
                  />
                </td>
                <td data-label="Operation" className="mono">
                  <EntityLink
                    name={row.operation}
                    kind="operation"
                    onOpenVisual={onOpenVisual}
                  />
                </td>
                <td data-label="Server" className="mono">
                  <EntityLink
                    name={row.server}
                    kind="server"
                    onOpenVisual={onOpenVisual}
                  />
                </td>
                <td data-label="Policy" className="small">
                  {row.policy ?? <span className="muted">—</span>}
                  {row.preassigned && (
                    <span className="chip chip-soft">Preassigned {row.preassigned}</span>
                  )}
                </td>
                <td data-label="C" className="num">
                  {displayValue(row.execution)}
                </td>
                <td data-label="T" className="num">
                  {displayValue(row.period)}
                </td>
                <td data-label="D" className="num">
                  {displayValue(row.deadline)}
                </td>
                <td data-label="Priority / deadline" className="num">
                  {row.priority !== undefined
                    ? `Priority ${row.priority}`
                    : row.deadline !== undefined
                      ? `Deadline ${row.deadline}`
                      : '—'}
                </td>
                {assignment && (
                  <td data-label="Before" className="small assignment-cell">
                    <ParameterCell
                      param={serverName ? assignment.beforeByName.get(serverName) : undefined}
                      changes={changes}
                    />
                  </td>
                )}
                {assignment && (
                  <td data-label="After" className="small assignment-cell">
                    <ParameterCell
                      param={
                        serverName && assignment.hasAssignedModel
                          ? assignment.assignedByName.get(serverName)
                          : undefined
                      }
                      changes={changes}
                    />
                  </td>
                )}
                <td data-label="Response" className="num">
                  {row.worstUnbounded ? (
                    <span className="unbounded" title="Unbounded response time">∞</span>
                  ) : (
                    displayValue(row.worstResponse)
                  )}
                </td>
                <td data-label="Slack" className="num">
                  <SlackChip value={row.slack} />
                </td>
                <td data-label="Utilization" className="num">
                  {row.utilizationPercent !== undefined
                    ? `${row.utilizationPercent.toFixed(2)}%`
                    : '—'}
                </td>
                <td data-label="Response / deadline">
                  <ResponseDeadlineBar
                    responseNumeric={row.responseNumeric}
                    deadlineNumeric={row.deadlineNumeric}
                    unbounded={row.worstUnbounded}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface ResultsTabsProps {
  run: RunView;
  parsed: ParsedRun;
  onNotify: (message: string, tone?: NotifyTone) => void;
  onSaveAssigned?: (content: string, name: string) => void;
  onJumpToLine?: (line: number) => void;
  onOpenVisual?: (target: VisualFocusTarget) => void;
}

export function ResultsTabs({
  run,
  parsed,
  onNotify,
  onSaveAssigned,
  onJumpToLine,
  onOpenVisual,
}: ResultsTabsProps) {
  const [mode, setMode] = useState<ResultMode>('visual');
  const [expandedTransactions, setExpandedTransactions] = useState<Set<number>>(
    () => new Set(),
  );
  const [assignmentDetailsOpen, setAssignmentDetailsOpen] = useState(false);
  const [utilizationDetailsOpen, setUtilizationDetailsOpen] = useState(false);
  useEffect(() => {
    setMode('visual');
    setExpandedTransactions(new Set());
    setAssignmentDetailsOpen(false);
    setUtilizationDetailsOpen(false);
  }, [run.id]);
  useEffect(() => {
    if (!assignmentDetailsOpen && !utilizationDetailsOpen) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAssignmentDetailsOpen(false);
        setUtilizationDetailsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [assignmentDetailsOpen, utilizationDetailsOpen]);

  const rawText = useMemo(() => rawOutputText(run), [run]);
  const assignedModel = run.outcome.files?.['assigned_model.txt'];
  const parserLis = run.outcome.files?.['mast_parser.lis'];
  const assignedParams = useMemo(
    () => (assignedModel ? parseAssignedModel(assignedModel) : []),
    [assignedModel],
  );
  const beforeParams = useMemo(
    () => parseModelServers(run.modelContent),
    [run.modelContent],
  );
  const diff = useMemo(
    () => diffServerParameters(beforeParams, assignedParams),
    [beforeParams, assignedParams],
  );
  const taskRows = useMemo(
    () => buildTaskRows(parsed, run.modelContent, assignedModel),
    [parsed, run.modelContent, assignedModel],
  );
  const modelStructure = useMemo(
    () => parseModelStructure(run.modelContent),
    [run.modelContent],
  );
  const verdict = resultVerdict(run, parsed);
  const toolInfo = getToolInfo(run.tool);
  const assignmentRequested =
    run.runConfig?.options.assign === true ||
    run.options.some((arg) => arg === '-p' || arg === '-sched_parameters');
  const techniqueOptionIndex = run.options.findIndex(
    (option) => option === '-t' || option === '-technique',
  );
  const technique =
    run.runConfig?.options.technique ??
    (techniqueOptionIndex >= 0
      ? run.options[techniqueOptionIndex + 1]
      : 'default');
  const noParametersChanged = diff.compared && !diff.hasChanges;
  const showAssignment = assignmentRequested || Boolean(assignedModel);
  const techniqueId = technique ?? 'default';
  const techniqueInfo = getTechniqueInfo(techniqueId);
  const changedRows = diff.rows.filter((row) => row.changed);
  const assignedModelStatus = !assignedModel
    ? 'No assigned model'
    : !diff.compared
      ? 'Not comparable'
      : noParametersChanged
        ? 'No parameters changed'
        : 'Parameters changed';
  const assignmentStatus = !assignedModel
    ? {
        title: 'No assigned model was produced',
        tone: 'warning' as const,
        icon: 'alertTriangle' as IconName,
        text: 'Assignment was requested, but MAST did not write an assigned model file. Check the MAST text view for errors or restrictions.',
      }
    : !diff.compared
      ? {
          title: 'Parameters could not be compared',
          tone: 'info' as const,
          icon: 'info' as IconName,
          text: 'The original model or the assigned model did not contain recognizable Scheduling_Server parameters.',
        }
      : noParametersChanged
        ? {
            title: 'No parameters changed',
            tone: 'info' as const,
            icon: 'info' as IconName,
            text: 'Assignment ran, but the scheduling parameters in the original model are identical. Check whether tasks are marked Fixed (Preassigned => YES) or try another technique.',
          }
        : {
            title: 'Scheduling parameters changed',
            tone: 'success' as const,
            icon: 'checkCircle' as IconName,
            text: 'The assigned model differs from the original parameters. Changed values are highlighted in the Before/After columns of the transaction and task tables below.',
          };
  const assignmentContext = useMemo<AssignmentContext>(
    () => ({
      requested: assignmentRequested,
      hasAssignedModel: Boolean(assignedModel),
      beforeByName: new Map(beforeParams.map((item) => [item.name, item])),
      assignedByName: new Map(assignedParams.map((item) => [item.name, item])),
      diffByServer: new Map(diff.rows.map((row) => [row.server, row])),
    }),
    [
      assignmentRequested,
      assignedModel,
      beforeParams,
      assignedParams,
      diff.rows,
    ],
  );

  const extraMessages = useMemo(() => {
    const errorMsg = parsed.errorMessage;
    return parsed.messages.filter(
      (message) =>
        message !== errorMsg &&
        !(errorMsg && errorMsg.includes(message)) &&
        !/^Input file not found$/i.test(message),
    );
  }, [parsed]);

  const structured =
    parsed.transactions.length > 0 || parsed.resources.length > 0;
  const showMetrics =
    run.tool !== 'parse' &&
    run.kind !== 'validate' &&
    (parsed.status === 'DONE' ||
      parsed.status === 'NOT_SCHEDULABLE' ||
      structured);
  const utilizationEntries = parsed.resources.flatMap((resource) => {
    const numeric = parsePercent(resource.utilization);
    return numeric === null ? [] : [{ resource, numeric }];
  });
  const utilizationStats =
    utilizationEntries.length === 0
      ? null
      : {
          count: utilizationEntries.length,
          average:
            utilizationEntries.reduce((sum, item) => sum + item.numeric, 0) /
            utilizationEntries.length,
          min: Math.min(...utilizationEntries.map((item) => item.numeric)),
          max: Math.max(...utilizationEntries.map((item) => item.numeric)),
        };
  const totalTimingResults = parsed.transactions.reduce(
    (count, tx) => count + tx.timingResults.length,
    0,
  );
  const flagLabels = runFlagLabels(run.options);

  const handleCopy = async () => {
    const ok = await copyToClipboard(rawText);
    onNotify(ok ? 'Output copied to clipboard' : 'Could not copy to clipboard', ok ? 'info' : 'error');
  };

  const handleDownloadRaw = () => {
    downloadTextFile(
      `${slugifyModelName(run.modelName)}-${run.tool}.txt`,
      rawText + '\n',
    );
  };

  const handleDownloadAssigned = () => {
    if (!assignedModel) return;
    downloadTextFile(
      `${slugifyModelName(run.modelName)}-assigned.txt`,
      assignedModel,
    );
  };

  const handleDownloadJson = () => {
    const payload = {
      app: 'MAST-web',
      exportedAt: new Date().toISOString(),
      modelName: run.modelName,
      tool: run.tool,
      options: run.options,
      timeoutMs: run.timeoutMs,
      createdAt: new Date(run.createdAt).toISOString(),
      runConfig: run.runConfig,
      systemId: run.systemId,
      outcome: run.outcome,
      summary: parsed,
    };
    downloadTextFile(
      `${slugifyModelName(run.modelName)}-${run.tool}.json`,
      JSON.stringify(payload, null, 2) + '\n',
      'application/json;charset=utf-8',
    );
  };

  const toggleTransaction = (index: number) => {
    setExpandedTransactions((previous) => {
      const next = new Set(previous);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  return (
    <div className="result-tabs-root">
      <div className="result-tabs-bar results-action-bar">
        <div className="result-bar-left">
          <div className="result-mode-switch" role="group" aria-label="Result presentation">
            <button
              type="button"
              className={`result-mode-button ${mode === 'visual' ? 'active' : ''}`}
              aria-pressed={mode === 'visual'}
              onClick={() => setMode('visual')}
              data-testid="result-mode-visual"
            >
              <Icon name="list" size={13} />
              Visual
            </button>
            <button
              type="button"
              className={`result-mode-button ${mode === 'text' ? 'active' : ''}`}
              aria-pressed={mode === 'text'}
              onClick={() => setMode('text')}
              data-testid="result-mode-text"
            >
              <Icon name="code" size={13} />
              MAST text
            </button>
          </div>
          <span className="results-mode-note">
            {mode === 'visual'
              ? 'Global, processor, transaction and task results'
              : 'Raw mast_analysis output'}
          </span>
        </div>
        <div className="result-actions">
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => void handleCopy()}
            title="Copy the raw output"
            data-testid="copy-raw-button"
          >
            <Icon name="copy" size={13} />
            Copy raw
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={handleDownloadRaw}
            title="Download raw MAST output (.txt)"
            data-testid="export-raw-button"
          >
            <Icon name="download" size={13} />
            Raw .txt
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={handleDownloadJson}
            title="Export results and summary (.json)"
            data-testid="export-json-button"
          >
            <Icon name="download" size={13} />
            Results .json
          </button>
          {assignedModel && (
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={handleDownloadAssigned}
              title="Download assigned model (.txt)"
              data-testid="export-assigned-button"
            >
              <Icon name="download" size={13} />
              Assigned .txt
            </button>
          )}
          {assignedModel && onSaveAssigned && (
            <button
              type="button"
              className="btn btn-primary btn-small"
              onClick={() => onSaveAssigned(assignedModel, run.modelName)}
              title="Create a new system from the assigned model"
              data-testid="save-assigned-system-button"
            >
              <Icon name="save" size={13} />
              Create from assigned
            </button>
          )}
        </div>
      </div>

      {mode === 'visual' && (
        <div className="results-body analysis-visual-results" data-testid="result-visual-view">
          <section className="analysis-results-section" data-testid="analysis-global">
            <h3 className="analysis-section-title">Global</h3>

            <div className={`verdict-card verdict-${verdict.tone}`} data-testid="result-verdict">
              <span className="verdict-icon">
                <Icon name={verdict.icon} size={26} />
              </span>
              <div className="verdict-content">
                <p className="eyebrow">Result</p>
                <h3 className="verdict-title">{verdict.label}</h3>
                <p className="verdict-subtitle">{verdict.subtitle}</p>
                <div className="result-meta verdict-meta">
                  <span className="verdict-meta-item">
                    <Icon name="clock" size={12} />
                    Date: {formatDateTime(run.createdAt)}
                  </span>
                  <span className="verdict-meta-item">
                    <Icon name="clock" size={12} />
                    Duration: {formatDuration(parsed.durationMs)}
                  </span>
                  <span className="verdict-meta-item">
                    <Icon name="cpu" size={12} />
                    Analysis: {run.tool} — {toolInfo.name}
                  </span>
                  <span className="verdict-meta-item">
                    <Icon name="sliders" size={12} />
                    Flags: {flagLabels.length > 0 ? flagLabels.join(', ') : 'None'}
                  </span>
                  <span
                    className="verdict-meta-item"
                    data-testid="result-technique-chip"
                  >
                    <Icon name="sliders" size={12} />
                    Assignment:{' '}
                    {assignmentRequested
                      ? getTechniqueLabel(technique ?? 'default')
                      : 'No assignment'}
                  </span>
                  <span className="verdict-meta-item">
                    <Icon name="fileText" size={12} />
                    Model: {run.modelName}
                  </span>
                </div>
              </div>
            </div>

            {(parsed.errorTitle || parsed.errorMessage) && (
              <div
                className={`alert ${
                  parsed.status === 'NOT_SCHEDULABLE' ? 'alert-warning' : 'alert-danger'
                }`}
                role="alert"
                data-testid="result-error"
              >
                <Icon
                  name={parsed.status === 'NOT_SCHEDULABLE' ? 'alertTriangle' : 'alertOctagon'}
                  size={20}
                />
                <div>
                  <p className="alert-title">{parsed.errorTitle}</p>
                  <p className="alert-text" data-testid="result-error-message">
                    {parsed.errorMessage}
                  </p>
                  {parsed.parseError?.line !== undefined && (
                    <p className="alert-detail">
                      Syntax error at line {parsed.parseError.line}, column{' '}
                      {parsed.parseError.col}. Check parentheses, commas, semicolons,
                      and required fields in that part of the model.
                    </p>
                  )}
                  {parsed.parseError?.line !== undefined && onJumpToLine && (
                    <div className="alert-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-small"
                        onClick={() => onJumpToLine(parsed.parseError!.line!)}
                        data-testid="jump-to-line-button"
                      >
                        <Icon name="arrowRight" size={14} />
                        Go to line {parsed.parseError.line}
                      </button>
                    </div>
                  )}
                  {parsed.status === 'ERROR' && extractRestrictionId(parsed.errorMessage) && (
                    <p className="alert-detail">
                      Restriction not met: <code>{extractRestrictionId(parsed.errorMessage)}</code>.
                      Try another tool or adapt the model (for example,{' '}
                      <code>default</code> usually accepts more models than specific
                      tools).
                    </p>
                  )}
                  {parsed.status === 'TIMEOUT' && (
                    <p className="alert-detail">
                      Increase the maximum time in the toolbar or try a lighter
                      tool.
                    </p>
                  )}
                </div>
              </div>
            )}

            {parsed.status === 'DONE' && (run.tool === 'parse' || run.kind === 'validate') && (
              <div className="alert alert-success" role="status">
                <Icon name="checkCircle" size={20} />
                <div>
                  <p className="alert-title">The model is valid</p>
                  <p className="alert-text">
                    MAST {parsed.version ? `(${parsed.version})` : ''} read the model without
                    errors. You can now run any analysis.
                  </p>
                </div>
              </div>
            )}

            {parsed.status === 'NOT_SCHEDULABLE' && !parsed.errorMessage && (
              <div className="alert alert-warning" role="status">
                <Icon name="alertTriangle" size={20} />
                <div>
                  <p className="alert-title">Timing requirements not met</p>
                  <p className="alert-text">
                    MAST analyzed the model, but the system is not schedulable with the
                    selected tool and options. Check response times, utilization, and
                    warnings below.
                  </p>
                </div>
              </div>
            )}

            {parsed.status !== 'DONE' &&
              parsed.status !== 'NOT_SCHEDULABLE' &&
              parsed.status !== 'ERROR' &&
              parsed.status !== 'PARSE_ERROR' && (
                <div className="alert alert-warning" role="status">
                  <Icon name="info" size={20} />
                  <div>
                    <p className="alert-title">The run did not finish</p>
                    <p className="alert-text">
                      There are no structured results to display. See the MAST text view
                      if you need more detail.
                    </p>
                  </div>
                </div>
              )}

            {parsed.resultsParseFailed && (
              <div className="alert alert-info" role="status">
                <Icon name="info" size={20} />
                <div>
                  <p className="alert-title">Could not parse structured output</p>
                  <p className="alert-text">
                    The run finished, but the results format could not be read. The
                    complete output is available in the MAST text view.
                  </p>
                </div>
              </div>
            )}

            {showMetrics && (
              <>
                <div className="metrics-grid">
                  <div className="metric-card" data-testid="result-metric-slack">
                    <span className="metric-label">System slack</span>
                    <span className="metric-value">{parsed.system.slack ?? '—'}</span>
                    <span className="metric-sub">
                      {parsed.system.slack
                        ? 'Global slack (option -s)'
                        : 'Enable Slacks (-s) to calculate it'}
                    </span>
                  </div>
                  {!utilizationStats ? (
                    <div className="metric-card" data-testid="result-metric-utilization">
                      <span className="metric-label">Utilization</span>
                      <span className="metric-value">—</span>
                      <span className="metric-sub">No utilization data</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="metric-card metric-card-button utilization-metric-card"
                      onClick={() => setUtilizationDetailsOpen(true)}
                      title="View utilization by processor"
                      aria-haspopup="dialog"
                      data-testid="result-metric-utilization"
                    >
                      <span className="metric-label">Utilization</span>
                      <span className="metric-value">
                        {formatUtilizationValue(utilizationStats.average)}
                      </span>
                      <UtilizationRange
                        min={utilizationStats.min}
                        average={utilizationStats.average}
                        max={utilizationStats.max}
                      />
                      <span className="util-range-legend">
                        <span>
                          Min <strong>{formatUtilizationValue(utilizationStats.min)}</strong>
                        </span>
                        <span>
                          Avg{' '}
                          <strong>
                            {formatUtilizationValue(utilizationStats.average)}
                          </strong>
                        </span>
                        <span>
                          Max <strong>{formatUtilizationValue(utilizationStats.max)}</strong>
                        </span>
                      </span>
                      <span className="metric-sub">
                        Average across {utilizationStats.count} processor
                        {utilizationStats.count === 1 ? '' : 's'}
                      </span>
                      <span className="metric-card-link">
                        View details
                        <Icon name="chevronRight" size={11} />
                      </span>
                    </button>
                  )}
                  <div className="metric-card">
                    <span className="metric-label">Transactions</span>
                    <span className="metric-value">{parsed.transactions.length}</span>
                    <span className="metric-sub">{totalTimingResults} timing results</span>
                  </div>
                  <div className="metric-card">
                    <span className="metric-label">Worst response time</span>
                    <span className="metric-value">{maxWorstResponse(parsed)}</span>
                    <span className="metric-sub">Maximum over all events</span>
                  </div>
                  {assignmentRequested && (
                    <button
                      type="button"
                      className="metric-card metric-card-button"
                      onClick={() => setAssignmentDetailsOpen(true)}
                      title="View assignment details"
                      aria-haspopup="dialog"
                      data-testid="result-metric-assignment"
                    >
                      <span className="metric-label">Assignment</span>
                      <span className="metric-value metric-value-small">
                        {assignedModelStatus}
                      </span>
                      <span className="metric-sub">
                        {technique ? getTechniqueLabel(technique) : 'Assignment (-p)'}
                      </span>
                      <span className="metric-card-link">
                        View details
                        <Icon name="chevronRight" size={11} />
                      </span>
                    </button>
                  )}
                </div>

                {parsed.system.extra.length > 0 && (
                  <div className="extra-results">
                    <strong>Other system results:</strong>{' '}
                    {extraItems(parsed.system.extra)}
                  </div>
                )}
              </>
            )}

            {!assignedModel && !assignmentRequested && (
              <div className="analysis-assignment-empty" data-testid="assignment-empty">
                <Icon name="sliders" size={14} />
                <span>
                  No assignment ran. Choose an assignment technique in the toolbar to
                  compute scheduling parameters; before/after values will appear inside
                  the transaction and task tables.
                </span>
              </div>
            )}

            {!assignedModel && assignmentRequested && (
              <div
                className="alert alert-warning"
                role="status"
                data-testid="assignment-missing-model"
              >
                <Icon name="alertTriangle" size={20} />
                <div>
                  <p className="alert-title">No assigned model was produced</p>
                  <p className="alert-text">
                    Assignment was requested, but MAST did not write an assigned model
                    file. Check the MAST text view for errors or restrictions.
                  </p>
                </div>
              </div>
            )}

            {extraMessages.length > 0 && !showAssignment && (
              <details className="details-box">
                <summary>
                  <Icon name="list" size={15} />
                  MAST log ({extraMessages.length} lines)
                </summary>
                <pre className="log-output">{extraMessages.join('\n')}</pre>
              </details>
            )}
          </section>

          <section className="analysis-results-section" data-testid="analysis-processors">
            <h3 className="analysis-section-title">
              Processors
              <span className="count-pill">{parsed.resources.length}</span>
            </h3>
            {parsed.resources.length === 0 ? (
              <div className="inline-empty">No processor results in this run.</div>
            ) : (
              <div className="table-scroll analysis-table-scroll">
                <table className="data-table analysis-table" data-testid="resources-table">
                  <thead>
                    <tr>
                      <th>Processor</th>
                      <th>Utilization</th>
                      <th>Slack</th>
                      <th>Other</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.resources.map((resource) => {
                      const tone = utilTone(resource.utilization);
                      const numeric = parsePercent(resource.utilization);
                      return (
                        <tr key={resource.name}>
                          <td data-label="Processor" className="mono">
                            <EntityLink
                              name={resource.name}
                              kind="processor"
                              onOpenVisual={onOpenVisual}
                              className="result-name-label"
                            />
                          </td>
                          <td data-label="Utilization">
                            <div className="util-cell">
                              <div className="bar bar-thin">
                                <div
                                  className={`bar-fill bar-${tone}`}
                                  style={{
                                    width: `${Math.min(
                                      100,
                                      Math.max(0, numeric ?? 0),
                                    )}%`,
                                  }}
                                />
                              </div>
                              <span className="num">{resource.utilization ?? '—'}</span>
                            </div>
                          </td>
                          <td data-label="Slack" className="num">
                            <SlackChip value={resource.slack} />
                          </td>
                          <td data-label="Other" className="small">
                            {resource.extra.length > 0
                              ? extraItems(resource.extra)
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="analysis-results-section" data-testid="analysis-transactions">
            <h3 className="analysis-section-title">
              Transactions
              <span className="count-pill">{parsed.transactions.length}</span>
            </h3>
            {parsed.transactions.length === 0 ? (
              <div className="inline-empty">No transaction results in this run.</div>
            ) : (
              <div className="analysis-tree-list">
                <div className="analysis-tree-row analysis-tree-head analysis-transaction-grid">
                  <span>Transaction</span>
                  <span title="Worst-case response time">WCRT</span>
                  <span title="End-to-end deadline">D</span>
                  <span>Slack</span>
                  <span>Response / deadline</span>
                  <span title="Schedulable when all transaction deadlines are met">
                    Status
                  </span>
                </div>
                {parsed.transactions.map((tx, index) => {
                  const txRows = taskRows.filter((row) => row.flow === tx.name);
                  const structureTx = modelStructure.transactions.find(
                    (item) => item.name.toLowerCase() === tx.name.toLowerCase(),
                  );
                  const outputResult = resolveTransactionOutputResult(
                    tx,
                    structureTx,
                  );
                  const schedulable = isTransactionSchedulable(tx, structureTx);
                  const expanded = expandedTransactions.has(index);
                  return (
                    <div
                      className="analysis-tree-item"
                      key={`${tx.name}-${index}`}
                      data-testid={`analysis-transaction-row-${index}`}
                    >
                      <div className="analysis-tree-row analysis-transaction-grid">
                        <div className="analysis-tree-name-cell">
                          <button
                            type="button"
                            className="analysis-tree-toggle"
                            onClick={() => toggleTransaction(index)}
                            aria-expanded={expanded}
                            aria-controls={`analysis-transaction-tasks-${index}`}
                            aria-label={
                              expanded
                                ? `Collapse tasks for ${tx.name}`
                                : `Expand tasks for ${tx.name}`
                            }
                            data-testid={`analysis-transaction-toggle-${index}`}
                          >
                            <Icon
                              name={expanded ? 'chevronDown' : 'chevronRight'}
                              size={13}
                            />
                          </button>
                          <span className="analysis-tree-name-text">
                            <EntityLink
                              name={tx.name}
                              kind="transaction"
                              onOpenVisual={onOpenVisual}
                              className="result-name-label"
                            />
                          </span>
                        </div>
                        <span
                          className="num"
                          title="Worst-case response time"
                          data-testid={`transaction-wcrt-${index}`}
                        >
                          {outputResult ? (
                            outputResult.worstUnbounded ? (
                              '∞'
                            ) : (
                              displayValue(outputResult.worstResponse)
                            )
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </span>
                        <span
                          className="num"
                          title="End-to-end deadline"
                          data-testid={`transaction-deadline-${index}`}
                        >
                          {outputResult ? (
                            displayValue(outputResult.deadline)
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </span>
                        <span
                          className="analysis-slack-cell"
                          data-testid={`transaction-slack-${index}`}
                        >
                          {outputResult ? (
                            <SlackChip value={tx.slack} />
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </span>
                        <div
                          className="analysis-tree-ratio"
                          data-testid={`transaction-ratio-${index}`}
                        >
                          {outputResult ? (
                            <ResponseDeadlineBar
                              responseNumeric={outputResult.responseNumeric}
                              deadlineNumeric={outputResult.deadlineNumeric}
                              unbounded={outputResult.worstUnbounded}
                            />
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </div>
                        <span className="analysis-status-cell">
                          <span
                            className={`chip ${
                              schedulable ? 'chip-success' : 'chip-danger'
                            }`}
                            title={
                              schedulable
                                ? 'All transaction deadlines are met'
                                : 'At least one transaction deadline is not met'
                            }
                            data-testid={`transaction-status-${index}`}
                          >
                            {schedulable ? 'Schedulable' : 'Not schedulable'}
                          </span>
                        </span>
                      </div>
                      {expanded && (
                        <div
                          className="analysis-tree-expanded"
                          id={`analysis-transaction-tasks-${index}`}
                          data-testid={`analysis-transaction-tasks-${index}`}
                        >
                          <TaskTable
                            rows={txRows}
                            showFlow={false}
                            testId={`transaction-tasks-table-${index}`}
                            assignment={showAssignment ? assignmentContext : undefined}
                            onOpenVisual={onOpenVisual}
                          />
                          {tx.timingResults.length > 0 && (
                            <details className="details-box analysis-timing-details">
                              <summary>
                                <Icon name="list" size={14} />
                                Transaction timing details ({tx.timingResults.length})
                              </summary>
                              <div className="table-scroll">
                                <table
                                  className="data-table analysis-table"
                                  data-testid={`flow-timing-table-${index}`}
                                >
                                  <thead>
                                    <tr>
                                      <th>Event</th>
                                      <th>Deadline</th>
                                      <th>Worst response</th>
                                      <th>Best response</th>
                                      <th>Jitter</th>
                                      <th>Blocking</th>
                                      <th>Susp.</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {tx.timingResults.map((timing, timingIndex) => {
                                      const timingDeadline =
                                        structureTx?.deadlines.find(
                                          (item) =>
                                            item.internalEventName?.trim().toLowerCase() ===
                                            timing.eventName.trim().toLowerCase(),
                                        )?.deadline;
                                      return (
                                      <tr
                                        key={`${tx.name}-${timing.eventName}-${timingIndex}`}
                                      >
                                        <td className="mono">
                                          <EntityLink
                                            name={timing.eventName}
                                            kind="event"
                                            onOpenVisual={onOpenVisual}
                                            transactionName={tx.name}
                                          />
                                        </td>
                                        <td className="num">
                                          {displayValue(timingDeadline)}
                                        </td>
                                        <td className="num">
                                          <ValueList
                                            values={timing.worstResponseTimes}
                                          />
                                        </td>
                                        <td className="num">
                                          <ValueList
                                            values={timing.bestResponseTimes}
                                          />
                                        </td>
                                        <td className="num">
                                          <ValueList values={timing.jitters} />
                                        </td>
                                        <td className="num">
                                          {timing.worstBlockingTime !== undefined
                                            ? formatTimeValue(timing.worstBlockingTime)
                                            : '—'}
                                        </td>
                                        <td className="num">
                                          {timing.numSuspensions ?? '—'}
                                        </td>
                                      </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </details>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="analysis-results-section" data-testid="analysis-tasks-section">
            <h3 className="analysis-section-title">
              Tasks
              <span className="count-pill">{taskRows.length}</span>
            </h3>
            <TaskTable
              rows={taskRows}
              showFlow
              testId="tasks-flat-table"
              sortable
              assignment={showAssignment ? assignmentContext : undefined}
              onOpenVisual={onOpenVisual}
            />
          </section>
        </div>
      )}

      {mode === 'text' && (
        <div className="results-body" data-testid="result-text-view">
          <div className="raw-meta">
            <span>
              <strong>{run.tool}</strong>{' '}
              {run.options.length > 0 && `· ${run.options.join(' ')}`} · model{' '}
              <code>{run.modelName}</code> · {toolInfo.name}
            </span>
            <span>
              {formatDateTime(run.createdAt)} · {formatDuration(parsed.durationMs)} · exit
              code {parsed.exitCode ?? '—'}
            </span>
          </div>
          <div className="raw-actions">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => void handleCopy()}
              data-testid="copy-raw-output-button"
            >
              <Icon name="copy" size={15} />
              Copy raw output
            </button>
          </div>
          <pre className="raw-output" data-testid="raw-output">
            {run.outcome.stdout || '(no stdout output)'}
          </pre>
          {run.outcome.stderr.trim() && (
            <>
              <h3 className="subsection-title">stderr</h3>
              <pre className="raw-output raw-stderr" data-testid="raw-stderr">
                {run.outcome.stderr}
              </pre>
            </>
          )}
          {!run.outcome.stdout && run.outcome.error && (
            <>
              <h3 className="subsection-title">Engine error</h3>
              <pre className="raw-output raw-stderr">{run.outcome.error}</pre>
            </>
          )}
          <details className="details-box" data-testid="parser-diagnostics">
            <summary>
              <Icon name="list" size={15} />
              Parser diagnostics and messages ({parsed.messages.length})
            </summary>
            {parsed.resultsParseError && (
              <p className="alert-text">
                Structured parser error: {parsed.resultsParseError}
              </p>
            )}
            <pre className="log-output">
              {[
                ...parsed.messages,
                ...(parsed.warnings.length > 0
                  ? ['', 'Warnings:', ...parsed.warnings]
                  : []),
              ].join('\n') || '(no parser diagnostics)'}
            </pre>
          </details>
          {parserLis && (
            <details className="details-box" data-testid="parser-lis-details">
              <summary>
                <Icon name="fileText" size={15} />
                mast_parser.lis ({parserLis.split('\n').length} lines)
              </summary>
              <pre className="raw-output">{parserLis}</pre>
            </details>
          )}
        </div>
      )}

      {utilizationDetailsOpen && utilizationStats && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setUtilizationDetailsOpen(false);
          }}
        >
          <div
            className="modal utilization-details-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Utilization by processor"
            data-testid="utilization-details-modal"
          >
            <div className="modal-head">
              <div>
                <p className="eyebrow">Utilization by processor</p>
                <h2>
                  {formatUtilizationValue(utilizationStats.average)}
                  <span className="badge tone-info">
                    {utilizationStats.count} processor
                    {utilizationStats.count === 1 ? '' : 's'}
                  </span>
                </h2>
                <p className="modal-subtitle">
                  Model: {run.modelName} · Tool: {run.tool}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-small"
                onClick={() => setUtilizationDetailsOpen(false)}
                aria-label="Close utilization details"
                data-testid="utilization-details-close"
              >
                <Icon name="x" size={15} />
              </button>
            </div>
            <div className="modal-body utilization-details-body">
              <div className="utilization-summary-grid" data-testid="utilization-summary">
                <div className="utilization-summary-item">
                  <span className="utilization-summary-label">Average</span>
                  <strong>{formatUtilizationValue(utilizationStats.average)}</strong>
                </div>
                <div className="utilization-summary-item">
                  <span className="utilization-summary-label">Minimum</span>
                  <strong data-testid="utilization-min">
                    {formatUtilizationValue(utilizationStats.min)}
                  </strong>
                </div>
                <div className="utilization-summary-item">
                  <span className="utilization-summary-label">Maximum</span>
                  <strong data-testid="utilization-max">
                    {formatUtilizationValue(utilizationStats.max)}
                  </strong>
                </div>
              </div>
              <div className="utilization-range-panel">
                <UtilizationRange
                  min={utilizationStats.min}
                  average={utilizationStats.average}
                  max={utilizationStats.max}
                  large
                />
                <div className="util-range-legend">
                  <span>
                    Min <strong>{formatUtilizationValue(utilizationStats.min)}</strong>
                  </span>
                  <span>
                    Avg <strong>{formatUtilizationValue(utilizationStats.average)}</strong>
                  </span>
                  <span>
                    Max <strong>{formatUtilizationValue(utilizationStats.max)}</strong>
                  </span>
                </div>
              </div>
              <section
                className="assignment-modal-section"
                data-testid="utilization-processors-section"
              >
                <h3 className="assignment-modal-title">
                  Processors ({parsed.resources.length})
                </h3>
                <div className="table-scroll">
                  <table
                    className="data-table utilization-details-table"
                    data-testid="utilization-processor-table"
                  >
                    <thead>
                      <tr>
                        <th>Processor</th>
                        <th>Utilization</th>
                        <th>Slack</th>
                        <th>Other</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parsed.resources.map((resource, index) => {
                        const tone = utilTone(resource.utilization);
                        const numeric = parsePercent(resource.utilization);
                        return (
                          <tr
                            key={resource.name}
                            data-testid={`utilization-processor-row-${index}`}
                          >
                            <td className="result-name-label">{resource.name}</td>
                            <td data-label="Utilization">
                              <div className="util-cell">
                                <div className="bar bar-thin">
                                  <div
                                    className={`bar-fill bar-${tone}`}
                                    style={{
                                      width: `${clampPercent(numeric ?? 0)}%`,
                                    }}
                                  />
                                </div>
                                <span className="num">
                                  {resource.utilization ?? '—'}
                                </span>
                              </div>
                            </td>
                            <td data-label="Slack" className="num">
                              <SlackChip value={resource.slack} />
                            </td>
                            <td data-label="Other" className="small">
                              {resource.extra.length > 0
                                ? extraItems(resource.extra)
                                : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => setUtilizationDetailsOpen(false)}
                data-testid="utilization-details-footer-close"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {assignmentDetailsOpen && assignmentRequested && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAssignmentDetailsOpen(false);
          }}
        >
          <div
            className="modal assignment-details-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Assignment details"
            data-testid="assignment-details-modal"
          >
            <div className="modal-head">
              <div>
                <p className="eyebrow">Assignment details</p>
                <h2>
                  {techniqueInfo.label}
                  <span className={`badge tone-${assignmentStatus.tone}`}>
                    {assignedModelStatus}
                  </span>
                </h2>
                <p className="modal-subtitle">
                  Model: {run.modelName} · Tool: {run.tool}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-small"
                onClick={() => setAssignmentDetailsOpen(false)}
                aria-label="Close assignment details"
                data-testid="assignment-details-close"
              >
                <Icon name="x" size={15} />
              </button>
            </div>
            <div className="modal-body assignment-details-body">
              <div
                className={`alert alert-${assignmentStatus.tone}`}
                role="status"
                data-testid="assignment-details-status"
              >
                <Icon name={assignmentStatus.icon} size={20} />
                <div>
                  <p className="alert-title">{assignmentStatus.title}</p>
                  <p className="alert-text">{assignmentStatus.text}</p>
                </div>
              </div>

              <div className="assignment-summary-grid" data-testid="assignment-summary">
                <div className="assignment-summary-item">
                  <span className="assignment-summary-label">Technique</span>
                  <strong>{techniqueInfo.label}</strong>
                  <span className="assignment-summary-hint">
                    {techniqueInfo.description}
                  </span>
                </div>
                <div className="assignment-summary-item">
                  <span className="assignment-summary-label">Servers changed</span>
                  <strong data-testid="assignment-changed-count">
                    {changedRows.length}
                  </strong>
                  <span className="assignment-summary-hint">
                    server{changedRows.length === 1 ? '' : 's'} changed of{' '}
                    {assignedParams.length} assigned
                  </span>
                </div>
                <div className="assignment-summary-item">
                  <span className="assignment-summary-label">Model</span>
                  <strong>{run.modelName}</strong>
                  <span className="assignment-summary-hint">Tool: {run.tool}</span>
                </div>
              </div>

              {changedRows.length > 0 && (
                <section
                  className="assignment-modal-section"
                  data-testid="assignment-changes-section"
                >
                  <h3 className="assignment-modal-title">Changed parameters</h3>
                  <div className="table-scroll">
                    <table
                      className="data-table assignment-diff-table"
                      data-testid="assignment-diff-table"
                    >
                      <thead>
                        <tr>
                          <th>Server</th>
                          <th>Parameter</th>
                          <th>Before</th>
                          <th>After</th>
                        </tr>
                      </thead>
                      <tbody>
                        {changedRows.flatMap((row) =>
                          row.changes.map((change) => (
                            <tr
                              key={`${row.server}-${change.field}`}
                              data-testid={`assignment-change-row-${row.server}-${change.field}`}
                            >
                              <td className="mono">{row.server}</td>
                              <td>{PARAMETER_FIELD_LABELS[change.field]}</td>
                              <td className="mono">{change.before}</td>
                              <td className="mono diff-changed">{change.after}</td>
                            </tr>
                          )),
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {assignedModel && (
                <section
                  className="assignment-modal-section"
                  data-testid="assigned-model-section"
                >
                  <h3 className="assignment-modal-title">
                    <Icon name="fileText" size={14} />
                    Assigned model (.txt)
                  </h3>
                  <pre
                    className="raw-output assignment-model-output"
                    data-testid="assigned-model-output"
                  >
                    {assignedModel}
                  </pre>
                </section>
              )}

              {extraMessages.length > 0 && (
                <section
                  className="assignment-modal-section"
                  data-testid="assignment-log-section"
                >
                  <h3 className="assignment-modal-title">
                    <Icon name="list" size={14} />
                    MAST log ({extraMessages.length}{' '}
                    {extraMessages.length === 1 ? 'line' : 'lines'})
                  </h3>
                  <pre
                    className="log-output assignment-log-output"
                    data-testid="assignment-log-output"
                  >
                    {extraMessages.join('\n')}
                  </pre>
                </section>
              )}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => setAssignmentDetailsOpen(false)}
                data-testid="assignment-details-footer-close"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface ResultsPanelProps {
  run: RunView | null;
  parsed: ParsedRun | null;
  running: boolean;
  elapsedMs: number;
  runningTool: string;
  timeoutMs: number;
  stale: boolean;
  onCancel: () => void;
  onNotify: (message: string, tone?: NotifyTone) => void;
  onSaveAssigned?: (content: string, name: string) => void;
  onJumpToLine?: (line: number) => void;
  onOpenVisual?: (target: VisualFocusTarget) => void;
}

const MIN_RESULTS_HEIGHT = 160;

export function ResultsPanel({
  run,
  parsed,
  running,
  elapsedMs,
  runningTool,
  timeoutMs,
  stale,
  onCancel,
  onNotify,
  onSaveAssigned,
  onJumpToLine,
  onOpenVisual,
}: ResultsPanelProps) {
  const [open, setOpen] = useState(true);
  const [height, setHeight] = useState<number | null>(null);
  const [resizing, setResizing] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const resizeRef = useRef<{
    startY: number;
    startHeight: number;
    maxHeight: number;
  } | null>(null);

  const toolInfo = getToolInfo(running ? runningTool : run?.tool ?? runningTool);
  const verdict = run && parsed ? resultVerdict(run, parsed) : null;

  const resizeBounds = () => {
    const panel = panelRef.current;
    const parent = panel?.parentElement;
    if (!panel || !parent) return null;
    const startHeight = panel.getBoundingClientRect().height;
    const maxHeight = Math.max(MIN_RESULTS_HEIGHT, parent.clientHeight);
    return { startHeight, maxHeight };
  };

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const bounds = resizeBounds();
    if (!bounds) return;
    event.preventDefault();
    resizeRef.current = { startY: event.clientY, ...bounds };
    event.currentTarget.setPointerCapture(event.pointerId);
    setResizing(true);
  };

  const moveResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = resizeRef.current;
    if (!state) return;
    const proposed = state.startHeight + (event.clientY - state.startY);
    setHeight(
      Math.max(MIN_RESULTS_HEIGHT, Math.min(state.maxHeight, proposed)),
    );
  };

  const endResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizeRef.current) return;
    resizeRef.current = null;
    setResizing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const nudgeResize = (
    event: ReactKeyboardEvent<HTMLDivElement>,
    delta: number,
  ) => {
    event.preventDefault();
    const bounds = resizeBounds();
    if (!bounds) return;
    setHeight(
      Math.max(
        MIN_RESULTS_HEIGHT,
        Math.min(bounds.maxHeight, bounds.startHeight + delta),
      ),
    );
  };

  return (
    <section
      className={`panel results-panel${open ? ' open' : ' collapsed'}${
        resizing ? ' resizing' : ''
      }`}
      aria-label="Analysis results"
      data-testid="results-panel"
      ref={panelRef}
      style={
        open && height !== null
          ? { height, flex: '0 1 auto', maxHeight: '100%' }
          : undefined
      }
    >
      <div className="results-panel-head">
        <button
          type="button"
          className="results-panel-toggle"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="results-panel-body"
          data-testid="results-panel-toggle"
        >
          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={14} />
          <span className="results-panel-title">Analysis results</span>
          {running && (
            <span className="badge tone-info" data-testid="result-status-badge">
              <Icon name="loader" size={14} className="spin" />
              Running
            </span>
          )}
          {!running && run && verdict && (
            <span
              className={`badge tone-${verdict.tone}`}
              data-testid="result-status-badge"
            >
              <Icon name={verdict.icon} size={14} />
              {verdict.label}
            </span>
          )}
          {!running && !run && (
            <span className="badge tone-neutral" data-testid="result-status-badge">
              Not run
            </span>
          )}
          {!running && run && stale && (
            <span
              className="badge tone-warning results-stale-badge"
              role="status"
              data-testid="results-stale-banner"
              title="The system content or analysis configuration changed after this run"
            >
              <Icon name="clock" size={12} />
              Results from an earlier version
            </span>
          )}
        </button>
      </div>

      {open && (
        <div
          id="results-panel-body"
          className="results-panel-body"
          data-testid="results-panel-body"
        >
          {running && (
            <div className="results-body">
              <div className="running-card" role="status" aria-live="polite">
                <div className="running-spinner" aria-hidden="true" />
                <div>
                  <h3>Running {toolInfo.name} in WebAssembly…</h3>
                  <p>
                    MAST engine compiled to WASM running locally. Elapsed time:{' '}
                    <strong>{formatDuration(elapsedMs)}</strong>
                    {timeoutMs > 0
                      ? ` of ${formatDuration(timeoutMs)}.`
                      : ' (no timeout).'}
                  </p>
                  <p className="muted">
                    The interface remains available; you can cancel the run at any time.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={onCancel}
                  data-testid="cancel-run-button"
                >
                  <Icon name="ban" size={16} />
                  Cancel
                </button>
              </div>
            </div>
          )}

          {!running && !run && (
            <div className="results-body">
              <div className="empty-state">
                <div className="empty-icon">
                  <Icon name="sparkles" size={26} />
                </div>
                <h3>No results yet</h3>
                <p>
                  Configure the analysis in the toolbar above and press{' '}
                  <strong>Run analysis</strong>. Everything is computed locally in your
                  browser.
                </p>
                <ul className="empty-hints">
                  <li>The engine is MAST's real Ada code compiled to WebAssembly.</li>
                  <li>
                    Results stay attached to this system and are saved as a snapshot in
                    History.
                  </li>
                  <li>Warnings and errors appear together in the Problems view below.</li>
                </ul>
              </div>
            </div>
          )}

          {!running && run && parsed && (
            <ResultsTabs
              run={run}
              parsed={parsed}
              onNotify={onNotify}
              onSaveAssigned={onSaveAssigned}
              onJumpToLine={onJumpToLine}
              onOpenVisual={onOpenVisual}
            />
          )}
        </div>
      )}

      {open && (
        <div
          className={`analysis-results-resizer${resizing ? ' resizing' : ''}`}
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize analysis results panel"
          aria-valuemin={MIN_RESULTS_HEIGHT}
          tabIndex={0}
          title="Drag to resize the analysis results panel"
          data-testid="results-panel-resizer"
          onPointerDown={startResize}
          onPointerMove={moveResize}
          onPointerUp={endResize}
          onPointerCancel={endResize}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') nudgeResize(event, 16);
            else if (event.key === 'ArrowUp') nudgeResize(event, -16);
          }}
        />
      )}
    </section>
  );
}
