import { useEffect, useMemo, useState } from 'react';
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
  type ParsedRun,
  type ParameterChange,
  type ResponseTime,
  type ResultItem,
  type StatusTone,
} from '../lib/mastOutput';
import {
  buildTaskRows,
  parseModelStructure,
  type TaskRow,
} from '../lib/modelStructure';
import { formatOptions, getTechniqueLabel, getToolInfo } from '../lib/tools';
import { slugifyModelName } from '../lib/mastModel';
import { copyToClipboard, downloadTextFile } from '../lib/download';
import type { RunView } from '../lib/run';
import { Icon, type IconName } from './Icon';
import { TabPanel, Tabs } from './Tabs';
import type { VisualFocusTarget, VisualFocusKind } from '../lib/workbench';

type NotifyTone = 'info' | 'error';
type ResultTab = 'overview' | 'flows' | 'assignment';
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

function rawOutputText(run: RunView): string {
  const parts: string[] = [];
  if (run.outcome.stdout) parts.push(run.outcome.stdout.replace(/\s+$/, ''));
  if (run.outcome.stderr.trim()) {
    parts.push(`--- stderr ---\n${run.outcome.stderr.replace(/\s+$/, '')}`);
  }
  if (parts.length === 0 && run.outcome.error) parts.push(run.outcome.error);
  return parts.join('\n') || '(no output)';
}

function formatParameterSummary(param: AssignedParameter | undefined): string {
  if (!param) return '—';
  const parts = [param.policy];
  if (param.priority !== undefined) parts.push(`priority ${param.priority}`);
  if (param.deadline !== undefined) parts.push(`deadline ${param.deadline}`);
  if (param.preassigned !== undefined) parts.push(`preassigned ${param.preassigned}`);
  return parts.join(' · ');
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
  return (
    <span className="param-cell">
      <span className={changed('policy') ? 'diff-changed' : undefined}>{param.policy}</span>
      {param.priority !== undefined && (
        <span className={changed('priority') ? 'diff-changed' : undefined}>
          Priority {param.priority}
        </span>
      )}
      {param.deadline !== undefined && (
        <span className={changed('deadline') ? 'diff-changed' : undefined}>
          Deadline {param.deadline}
        </span>
      )}
      {param.preassigned !== undefined && (
        <span className={changed('preassigned') ? 'diff-changed' : undefined}>
          Preassigned {param.preassigned}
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
    <div className="ratio-cell">
      <div className="bar bar-thin" title={`Response ${responseNumeric} / deadline ${deadlineNumeric}`}>
        <div className={`bar-fill bar-${tone}`} style={{ width: `${percent}%` }} />
      </div>
      <span className={`num tone-${tone === 'ok' ? 'ok' : tone}`}>
        {Math.round(ratio * 100)}%
      </span>
    </div>
  );
}

function displayValue(value: string | undefined): string {
  if (value === undefined) return '—';
  if (isUnboundedValue(value)) return '∞';
  return value;
}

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

function TaskTable({
  rows,
  showFlow,
  testId,
  sortable = false,
  onOpenVisual,
}: {
  rows: TaskRow[];
  showFlow: boolean;
  testId?: string;
  sortable?: boolean;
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
    <div className="table-scroll">
      <table className="data-table task-table stacked-mobile" data-testid={testId}>
        <thead>
          <tr>
            {sortHeader('flow', 'Flow', showFlow)}
            {sortHeader('event', 'Event')}
            {sortHeader('task', 'Task')}
            {sortHeader('operation', 'Operation')}
            {sortHeader('server', 'Server')}
            <th>Policy</th>
            {sortHeader('execution', 'C')}
            {sortHeader('period', 'T')}
            {sortHeader('deadline', 'D')}
            <th>Priority / deadline</th>
            {sortHeader('response', 'Response')}
            {sortHeader('slack', 'Slack')}
            {sortHeader('utilization', 'Util.')}
            <th>Response / deadline</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, index) => {
            const missingLabel = row.unresolvedReason ?? 'Not resolved in the model structure';
            return (
              <tr
                key={`${row.flow}-${row.event}-${index}`}
                className={row.resolved ? undefined : 'unresolved-row'}
                data-testid={row.resolved ? undefined : 'task-unresolved-row'}
                title={row.resolved ? undefined : missingLabel}
              >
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
                <td data-label="Task">
                  {row.resolved ? (
                    <span>{row.taskName ?? row.transactionName ?? '—'}</span>
                  ) : (
                    <span className="badge badge-small tone-warning" title={missingLabel}>
                      Not resolved
                    </span>
                  )}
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
                <td data-label="Response" className="num">
                  {row.worstUnbounded ? (
                    <span className="unbounded" title="Unbounded response time">∞</span>
                  ) : (
                    displayValue(row.worstResponse)
                  )}
                </td>
                <td data-label="Slack" className="num">
                  {row.slack ?? <span className="muted">—</span>}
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
  const [tab, setTab] = useState<ResultTab>('overview');
  const [mode, setMode] = useState<ResultMode>('visual');
  useEffect(() => {
    setTab('overview');
    setMode('visual');
  }, [run.id]);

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
  const technique = run.runConfig?.options.technique;
  const noParametersChanged = diff.compared && !diff.hasChanges;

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
  const utilResources = parsed.resources.filter((resource) => resource.utilization);
  const totalTimingResults = parsed.transactions.reduce(
    (count, tx) => count + tx.timingResults.length,
    0,
  );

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

  const tabs = [
    { id: 'overview' as const, label: 'Overview', icon: <Icon name="list" size={15} />, testId: 'result-tab-overview' },
    {
      id: 'flows' as const,
      label: 'Transactions & Tasks',
      icon: <Icon name="cpu" size={15} />,
      count: parsed.transactions.length || undefined,
      testId: 'result-tab-flows',
    },
    {
      id: 'assignment' as const,
      label: 'Assignment',
      icon: <Icon name="sliders" size={15} />,
      count: assignedParams.length || undefined,
      testId: 'result-tab-assignment',
    },
  ];

  return (
    <div className="result-tabs-root">
      <div className="result-tabs-bar">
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
              Text
            </button>
          </div>
          {mode === 'visual' && (
            <Tabs
              tabs={tabs}
              active={tab}
              onChange={setTab}
              ariaLabel="Results views"
              idPrefix="results"
              className="result-view-tabs"
              tabClassName="result-view-tab"
            />
          )}
        </div>
        <div className="result-actions">
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => void handleCopy()}
            title="Copy the raw output"
            data-testid="copy-raw-button"
          >
            <Icon name="copy" size={15} />
            Copy raw
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={handleDownloadRaw}
            title="Download raw MAST output (.txt)"
            data-testid="export-raw-button"
          >
            <Icon name="download" size={15} />
            Raw .txt
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={handleDownloadJson}
            title="Export results and summary (.json)"
            data-testid="export-json-button"
          >
            <Icon name="download" size={15} />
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
              <Icon name="download" size={15} />
              Assigned .txt
            </button>
          )}
        </div>
      </div>

      <TabPanel idPrefix="results" id="overview" active={mode === 'visual' && tab === 'overview'} className="results-body">
        <div className={`verdict-card verdict-${verdict.tone}`} data-testid="result-verdict">
          <span className="verdict-icon">
            <Icon name={verdict.icon} size={28} />
          </span>
          <div>
            <p className="eyebrow">Result</p>
            <h3 className="verdict-title">{verdict.label}</h3>
            <p className="verdict-subtitle">{verdict.subtitle}</p>
          </div>
        </div>

        <div className="result-meta">
          <span className="chip" title="Tool run">
            <Icon name="cpu" size={13} /> {run.tool}
          </span>
          {assignmentRequested && (
            <span className="chip chip-soft" data-testid="result-technique-chip">
              Assignment: {getTechniqueLabel(technique ?? 'default')}
            </span>
          )}
          {run.options
            .filter((option) => option !== '-d' && option !== 'assigned_model.txt')
            .map((option, index) => (
              <span className="chip chip-soft" key={`${option}-${index}`}>
                {option.startsWith('-') ? option : option}
              </span>
            ))}
          {run.options.length > 0 && (
            <span className="chip chip-soft" title={run.options.join(' ')}>
              {formatOptions(run.options)}
            </span>
          )}
          <span className="chip chip-soft">
            <Icon name="fileText" size={13} /> {run.modelName}
          </span>
          <span className="meta-text">
            {formatDateTime(run.createdAt)} · {formatDuration(parsed.durationMs)} · exit{' '}
            {parsed.exitCode ?? '—'}
          </span>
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
                  Increase the maximum time in Advanced options or try a lighter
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
                  There are no structured results to display. See the Raw tab if you
                  need more detail.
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
                complete output is available in the Raw tab.
              </p>
            </div>
          </div>
        )}

        {assignmentRequested && assignedModel && noParametersChanged && (
          <div className="alert alert-info" role="status" data-testid="overview-assignment-no-change">
            <Icon name="info" size={20} />
            <div>
              <p className="alert-title">No parameters changed</p>
              <p className="alert-text">
                Assignment ran, but the scheduling parameters in the original model
                are identical. Check whether tasks are marked Fixed (Preassigned =&gt;
                YES) or try another technique.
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
                    : 'Enable Slack (-s) to calculate it'}
                </span>
              </div>
              {utilResources.length === 0 ? (
                <div className="metric-card" data-testid="result-metric-utilization">
                  <span className="metric-label">Utilization</span>
                  <span className="metric-value">—</span>
                  <span className="metric-sub">No utilization data</span>
                </div>
              ) : (
                utilResources.map((resource, index) => {
                  const tone = utilTone(resource.utilization);
                  const numeric = parsePercent(resource.utilization);
                  return (
                    <div
                      className="metric-card"
                      key={resource.name}
                      data-testid={
                        index === 0
                          ? 'result-metric-utilization'
                          : `result-utilization-${resource.name}`
                      }
                    >
                      <span className="metric-label">Utilization · {resource.name}</span>
                      <span className="metric-value">{resource.utilization ?? '—'}</span>
                      <div className="bar bar-thin">
                        <div
                          className={`bar-fill bar-${tone}`}
                          style={{
                            width: `${Math.min(100, Math.max(0, numeric ?? 0))}%`,
                          }}
                        />
                      </div>
                      <span className="metric-sub">
                        Processor {resource.name}
                        {parsed.resources.length > 1
                          ? ` (${index + 1} of ${utilResources.length} processors with utilization)`
                          : ''}
                      </span>
                    </div>
                  );
                })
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
                <div className="metric-card" data-testid="result-metric-assignment">
                  <span className="metric-label">Assignment</span>
                  <span className="metric-value metric-value-small">
                    {!assignedModel
                      ? 'No assigned model'
                      : !diff.compared
                        ? 'Not comparable'
                        : noParametersChanged
                          ? 'No parameters changed'
                          : 'Parameters changed'}
                  </span>
                  <span className="metric-sub">
                    {technique ? getTechniqueLabel(technique) : 'Assignment (-p)'}
                  </span>
                </div>
              )}
            </div>

            {parsed.system.extra.length > 0 && (
              <div className="extra-results">
                <strong>Other system results:</strong> {extraItems(parsed.system.extra)}
              </div>
            )}

            {parsed.transactions.length === 0 && parsed.resources.length === 0 && (
              <div className="alert alert-info" role="status">
                <Icon name="info" size={20} />
                <div>
                  <p className="alert-title">No structured results</p>
                  <p className="alert-text">
                    MAST did not return transactions or resources for this tool. You
                    can view the complete output in the Raw tab.
                  </p>
                </div>
              </div>
            )}

            {parsed.resources.length > 0 && (
              <div className="table-section">
                <h3 className="subsection-title">
                  Processing resources
                  <span className="count-pill">{parsed.resources.length}</span>
                </h3>
                <div className="table-scroll">
                  <table className="data-table stacked-mobile" data-testid="resources-table">
                    <thead>
                      <tr>
                        <th>Resource</th>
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
                            <td data-label="Resource" className="mono">
                              <EntityLink
                                name={resource.name}
                                kind="processor"
                                onOpenVisual={onOpenVisual}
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
                              {resource.slack ?? <span className="muted">—</span>}
                            </td>
                            <td data-label="Other" className="small">
                              {resource.extra.length > 0 ? (
                                extraItems(resource.extra)
                              ) : (
                                <span className="muted">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}

        {extraMessages.length > 0 && (
          <details className="details-box">
            <summary>
              <Icon name="list" size={15} />
              MAST log ({extraMessages.length} lines)
            </summary>
            <pre className="log-output">{extraMessages.join('\n')}</pre>
          </details>
        )}
      </TabPanel>

      <TabPanel idPrefix="results" id="flows" active={mode === 'visual' && tab === 'flows'} className="results-body">
        {parsed.transactions.length === 0 ? (
          <div className="empty-state compact-empty">
            <h3>No transaction results</h3>
            <p>
              This run did not return transaction timing results. If the model is not
              schedulable, MAST may still report utilization above; see Overview and
              Raw.
            </p>
          </div>
        ) : (
          <>
            <div className="flow-list">
              {parsed.transactions.map((tx) => {
                const txRows = taskRows.filter((row) => row.flow === tx.name);
                const rows = tx.timingResults.length > 0 ? tx.timingResults : [null];
                const structureTx = modelStructure.transactions.find(
                  (item) => item.name.toLowerCase() === tx.name.toLowerCase(),
                );
                const deadlineForEvent = (eventName: string | undefined) => {
                  if (!eventName || eventName === '—') return undefined;
                  const row = txRows.find((item) => item.event === eventName);
                  if (row?.deadline) return row.deadline;
                  const deadlines = structureTx?.deadlines ?? [];
                  return (
                    deadlines.find(
                      (item) =>
                        item.referencedEvent === eventName ||
                        item.internalEventName === eventName,
                    ) ?? deadlines[0]
                  )?.deadline;
                };
                return (
                  <article className="flow-card" key={tx.name} data-testid="flow-card">
                    <div className="flow-card-head">
                      <div className="flow-card-heading">
                        <h3 className="flow-title">
                          <Icon name="cpu" size={16} />
                          <EntityLink
                            name={tx.name}
                            kind="transaction"
                            onOpenVisual={onOpenVisual}
                          />
                        </h3>
                        <span className="flow-kind-label">Transaction</span>
                      </div>
                      <div className="tx-badges">
                        {tx.slack !== undefined && (
                          <span
                            className={`chip ${
                              (parsePercent(tx.slack) ?? 0) < 0
                                ? 'chip-danger'
                                : 'chip-success'
                            }`}
                          >
                            Slack {tx.slack}
                          </span>
                        )}
                        {tx.extra.length > 0 && (
                          <span className="chip chip-soft" title={extraItems(tx.extra)}>
                            {tx.extra[0].type}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="table-scroll">
                      <table className="data-table stacked-mobile" data-testid="flow-timing-table">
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
                          {rows.map((timing, index) => (
                            <tr key={`${tx.name}-${timing?.eventName ?? 'none'}-${index}`}>
                              <td data-label="Event" className="mono">
                                <EntityLink
                                  name={timing?.eventName}
                                  kind="event"
                                  onOpenVisual={onOpenVisual}
                                  transactionName={tx.name}
                                />
                              </td>
                              <td data-label="Deadline" className="num">
                                {displayValue(deadlineForEvent(timing?.eventName))}
                              </td>
                              <td data-label="Worst response" className="num">
                                <ValueList values={timing?.worstResponseTimes ?? []} />
                              </td>
                              <td data-label="Best response" className="num">
                                <ValueList values={timing?.bestResponseTimes ?? []} />
                              </td>
                              <td data-label="Jitter" className="num">
                                <ValueList values={timing?.jitters ?? []} />
                              </td>
                              <td data-label="Blocking" className="num">
                                {timing?.worstBlockingTime !== undefined ? (
                                  formatTimeValue(timing.worstBlockingTime)
                                ) : (
                                  <span className="muted">—</span>
                                )}
                              </td>
                              <td data-label="Susp." className="num">
                                {timing?.numSuspensions ?? <span className="muted">—</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {txRows.length > 0 && (
                      <details className="flow-tasks">
                        <summary>
                          Tasks under this transaction ({txRows.length})
                        </summary>
                        <TaskTable
                          rows={txRows}
                          showFlow={false}
                          testId={`flow-tasks-table-${tx.name}`}
                          onOpenVisual={onOpenVisual}
                        />
                      </details>
                    )}
                  </article>
                );
              })}
            </div>

            <div className="table-section">
              <h3 className="subsection-title">
                All tasks (flat sortable view)
                <span className="count-pill">{taskRows.length}</span>
              </h3>
              <TaskTable
                rows={taskRows}
                showFlow
                testId="tasks-flat-table"
                sortable
                onOpenVisual={onOpenVisual}
              />
            </div>
          </>
        )}
      </TabPanel>

      <TabPanel idPrefix="results" id="assignment" active={mode === 'visual' && tab === 'assignment'} className="results-body">
        {!assignedModel && !assignmentRequested && (
          <div className="empty-state compact-empty" data-testid="assignment-empty">
            <div className="empty-icon">
              <Icon name="sliders" size={24} />
            </div>
            <h3>No assignment ran</h3>
            <p>
              Enable <strong>Assignment</strong> in the run details and run the
              analysis to see assigned priorities or scheduling parameters, compare
              before and after values, and save the assigned model as a new system.
            </p>
          </div>
        )}

        {!assignedModel && assignmentRequested && (
          <div className="alert alert-warning" role="status" data-testid="assignment-missing-model">
            <Icon name="alertTriangle" size={20} />
            <div>
              <p className="alert-title">No assigned model was produced</p>
              <p className="alert-text">
                Assignment was requested, but MAST did not write an assigned model
                file. Check the Raw tab for errors or restrictions.
              </p>
            </div>
          </div>
        )}

        {assignedModel && (
          <>
            {noParametersChanged ? (
              <div className="alert alert-info" role="status" data-testid="assignment-no-change">
                <Icon name="info" size={20} />
                <div>
                  <p className="alert-title">No parameters changed</p>
                  <p className="alert-text">
                    MAST returned the same scheduling parameters as in the original
                    model. If you expected changes, check that tasks are not all
                    marked Fixed (Preassigned =&gt; YES) or try another assignment
                    technique.
                  </p>
                </div>
              </div>
            ) : diff.compared ? (
              <div className="alert alert-success" role="status" data-testid="assignment-changed">
                <Icon name="checkCircle" size={20} />
                <div>
                  <p className="alert-title">Scheduling parameters changed</p>
                  <p className="alert-text">
                    The assigned model differs from the original parameters. Review
                    the before → after comparison below.
                  </p>
                </div>
              </div>
            ) : (
              <div className="alert alert-info" role="status">
                <Icon name="info" size={20} />
                <div>
                  <p className="alert-title">Parameters could not be compared</p>
                  <p className="alert-text">
                    The original model or the assigned model did not contain
                    recognizable Scheduling_Server parameters.
                  </p>
                </div>
              </div>
            )}

            <div className="table-section" data-testid="assigned-params-section">
              <div className="section-head-row">
                <h3 className="subsection-title">
                  Assigned scheduling parameters
                  <span className="count-pill">{assignedParams.length}</span>
                </h3>
                {onSaveAssigned && (
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    onClick={() => onSaveAssigned(assignedModel, run.modelName)}
                    data-testid="save-assigned-system-button"
                  >
                    <Icon name="save" size={15} />
                    Create system from assigned model
                  </button>
                )}
              </div>
              {assignedParams.length === 0 ? (
                <div className="inline-empty">
                  The assigned model did not contain recognizable Scheduling_Server
                  blocks.
                </div>
              ) : (
                <div className="table-scroll">
                  <table className="data-table stacked-mobile" data-testid="assigned-params-table">
                    <thead>
                      <tr>
                        <th>Server</th>
                        <th>Policy</th>
                        <th>Priority</th>
                        <th>Deadline</th>
                        <th>Preassigned</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assignedParams.map((item, index) => (
                        <tr key={`${item.name}-${index}`}>
                          <td data-label="Server" className="mono">
                            <EntityLink
                              name={item.name}
                              kind="server"
                              onOpenVisual={onOpenVisual}
                            />
                          </td>
                          <td data-label="Policy">{item.policy}</td>
                          <td data-label="Priority" className="num">
                            {item.priority ?? '—'}
                          </td>
                          <td data-label="Deadline" className="num">
                            {item.deadline ?? '—'}
                          </td>
                          <td data-label="Preassigned">
                            {item.preassigned ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {diff.rows.length > 0 && (
              <div className="table-section">
                <h3 className="subsection-title">
                  Before → after comparison
                  <span className="count-pill">{diff.rows.length}</span>
                </h3>
                <div className="table-scroll">
                  <table className="data-table stacked-mobile" data-testid="assignment-diff-table">
                    <thead>
                      <tr>
                        <th>Server</th>
                        <th>Before</th>
                        <th>After</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {diff.rows.map((row) => (
                        <tr
                          key={row.server}
                          className={row.changed ? 'diff-changed-row' : undefined}
                        >
                          <td data-label="Server" className="mono">
                            <EntityLink
                              name={row.server}
                              kind="server"
                              onOpenVisual={onOpenVisual}
                            />
                          </td>
                          <td data-label="Before" className="small">
                            <ParameterCell param={row.before} changes={row.changes} />
                            <span className="visually-hidden">
                              {formatParameterSummary(row.before)}
                            </span>
                          </td>
                          <td data-label="After" className="small">
                            <ParameterCell param={row.after} changes={row.changes} />
                            <span className="visually-hidden">
                              {formatParameterSummary(row.after)}
                            </span>
                          </td>
                          <td data-label="Status">
                            {row.changed ? (
                              <span className="chip chip-warning">
                                Changed:{' '}
                                {row.changes
                                  .map(
                                    (change) =>
                                      `${change.field} ${change.before} → ${change.after}`,
                                  )
                                  .join(', ')}
                              </span>
                            ) : (
                              <span className="chip chip-soft">Unchanged</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <details className="details-box" data-testid="assigned-model-details">
              <summary>
                <Icon name="fileText" size={15} />
                Assigned model (.txt)
              </summary>
              <pre className="raw-output" data-testid="assigned-model-output">
                {assignedModel}
              </pre>
            </details>
          </>
        )}
      </TabPanel>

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
  onRunAgain?: () => void;
  onSaveAssigned?: (content: string, name: string) => void;
  onJumpToLine?: (line: number) => void;
  onOpenVisual?: (target: VisualFocusTarget) => void;
}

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
  onRunAgain,
  onSaveAssigned,
  onJumpToLine,
  onOpenVisual,
}: ResultsPanelProps) {
  const toolInfo = getToolInfo(running ? runningTool : run?.tool ?? runningTool);
  const verdict = run && parsed ? resultVerdict(run, parsed) : null;

  return (
    <section
      className="panel results-panel"
      aria-label="Analysis results"
      data-testid="results-panel"
    >
      <div className="panel-head results-head">
        <div className="panel-head-left">
          <span className="panel-icon">
            <Icon name="shieldCheck" size={18} />
          </span>
          <div>
            <p className="eyebrow">Results</p>
            <h2>Analysis results</h2>
          </div>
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
          {!running && !run && <span className="badge tone-neutral">Not run</span>}
          {!running && run && stale && (
            <>
              <span
                className="badge tone-warning results-stale-badge"
                role="status"
                data-testid="results-stale-banner"
                title="The system content or analysis configuration changed after this run"
              >
                <Icon name="clock" size={12} />
                Results from an earlier version
              </span>
              {onRunAgain && (
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={onRunAgain}
                  data-testid="rerun-button"
                >
                  <Icon name="play" size={12} />
                  Run again
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {running && (
        <div className="results-body">
          <div className="running-card" role="status" aria-live="polite">
            <div className="running-spinner" aria-hidden="true" />
            <div>
              <h3>Running {toolInfo.name} in WebAssembly…</h3>
              <p>
                MAST engine compiled to WASM running locally. Elapsed time:{' '}
                <strong>{formatDuration(elapsedMs)}</strong> of{' '}
                {formatDuration(timeoutMs)}.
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
              Configure the analysis above and press <strong>Run analysis</strong>.
              Everything is computed locally in your browser.
            </p>
            <ul className="empty-hints">
              <li>The engine is MAST's real Ada code compiled to WebAssembly.</li>
              <li>Results stay attached to this system and are saved as a snapshot in History.</li>
              <li>Warnings and errors appear together in the Problems view below.</li>
            </ul>
          </div>
        </div>
      )}

      {!running && run && parsed && (
        <>
          <ResultsTabs
            run={run}
            parsed={parsed}
            onNotify={onNotify}
            onSaveAssigned={onSaveAssigned}
            onJumpToLine={onJumpToLine}
            onOpenVisual={onOpenVisual}
          />
        </>
      )}
    </section>
  );
}
