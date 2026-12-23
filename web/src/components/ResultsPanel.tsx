import { useEffect, useMemo, useState } from 'react';
import {
  extractRestrictionId,
  formatDateTime,
  formatDuration,
  formatTimeValue,
  isUnboundedValue,
  parseAssignedModel,
  parsePercent,
  statusLabel,
  statusTone,
  type ParsedRun,
  type ResponseTime,
  type ResultItem,
} from '../lib/mastOutput';
import { getToolInfo } from '../lib/tools';
import { slugifyModelName } from '../lib/mastModel';
import { copyToClipboard, downloadTextFile } from '../lib/download';
import type { RunRecord } from '../lib/storage';
import { Icon } from './Icon';

interface ResultsPanelProps {
  run: RunRecord | null;
  parsed: ParsedRun | null;
  running: boolean;
  elapsedMs: number;
  runningTool: string;
  timeoutMs: number;
  onCancel: () => void;
  onNotify: (message: string) => void;
  onQuickExample?: () => void;
  onNewTemplate?: () => void;
}

function headline(run: RunRecord, parsed: ParsedRun): string {
  if (parsed.status === 'DONE') {
    return run.tool === 'parse' ? 'Valid syntax' : 'Schedulable';
  }
  if (parsed.status === 'NOT_SCHEDULABLE') return 'Not schedulable';
  return statusLabel(parsed.status);
}

function ValueList({ values }: { values: ResponseTime[] }) {
  if (values.length === 0) return <span className="muted">—</span>;
  return (
    <>
      {values.map((item, index) => (
        <span key={`${item.event}-${index}`} className="value-item" title={`${item.event}: ${item.value}`}>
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

export function ResultsPanel({
  run,
  parsed,
  running,
  elapsedMs,
  runningTool,
  timeoutMs,
  onCancel,
  onNotify,
  onQuickExample,
  onNewTemplate,
}: ResultsPanelProps) {
  const [view, setView] = useState<'summary' | 'raw' | 'assigned'>('summary');

  useEffect(() => {
    setView('summary');
  }, [run?.id]);

  const rawText = useMemo(() => {
    if (!run) return '';
    const parts: string[] = [];
    if (run.outcome.stdout) parts.push(run.outcome.stdout.replace(/\s+$/, ''));
    if (run.outcome.stderr.trim()) {
      parts.push(`--- stderr ---\n${run.outcome.stderr.replace(/\s+$/, '')}`);
    }
    if (parts.length === 0 && run.outcome.error) parts.push(run.outcome.error);
    return parts.join('\n') || '(no output)';
  }, [run]);

  const handleCopy = async () => {
    const ok = await copyToClipboard(rawText);
    onNotify(ok ? 'Output copied to clipboard' : 'Could not copy to clipboard');
  };

  const handleDownloadRaw = () => {
    if (!run) return;
    downloadTextFile(
      `${slugifyModelName(run.modelName)}-${run.tool}.txt`,
      rawText + '\n',
    );
  };

  const handleDownloadAssigned = () => {
    if (!run || !assignedModel) return;
    downloadTextFile(
      `${slugifyModelName(run.modelName)}-assigned.txt`,
      assignedModel,
    );
  };

  const handleDownloadJson = () => {
    if (!run || !parsed) return;
    const payload = {
      app: 'MAST-web',
      exportedAt: new Date().toISOString(),
      modelName: run.modelName,
      tool: run.tool,
      options: run.options,
      timeoutMs: run.timeoutMs,
      createdAt: new Date(run.createdAt).toISOString(),
      outcome: run.outcome,
      summary: parsed,
    };
    downloadTextFile(
      `${slugifyModelName(run.modelName)}-${run.tool}.json`,
      JSON.stringify(payload, null, 2) + '\n',
      'application/json;charset=utf-8',
    );
  };

  const assignedModel = run?.outcome.files?.['assigned_model.txt'];
  const assignedParams = useMemo(
    () => (assignedModel ? parseAssignedModel(assignedModel) : []),
    [assignedModel],
  );
  const toolInfo = getToolInfo(run?.tool ?? runningTool);
  const extraMessages = useMemo(() => {
    if (!parsed) return [];
    const errorMsg = parsed.errorMessage;
    return parsed.messages.filter(
      (message) =>
        message !== errorMsg &&
        !(errorMsg && errorMsg.includes(message)) &&
        !/^Input file not found$/i.test(message),
    );
  }, [parsed]);

  const warnings = useMemo(() => {
    if (!parsed) return [];
    return parsed.warnings.filter(
      (warning) =>
        warning !== parsed.errorMessage &&
        !(parsed.errorMessage && parsed.errorMessage.includes(warning)) &&
        !/Input file not found/i.test(warning),
    );
  }, [parsed]);

  return (
    <section className="panel results-panel" aria-label="Analysis results" data-testid="results-panel">
      <div className="panel-head results-head">
        <div className="panel-head-left">
          <span className="panel-icon">
            <Icon name="shieldCheck" size={18} />
          </span>
          <div>
            <p className="eyebrow">Parsed output</p>
            <h2>Results</h2>
          </div>
          {running && (
            <span className="badge tone-info" data-testid="result-status-badge">
              <Icon name="loader" size={14} className="spin" />
              Running
            </span>
          )}
          {!running && run && parsed && (
            <span
              className={`badge tone-${statusTone(parsed.status)}`}
              data-testid="result-status-badge"
            >
              <Icon
                name={
                  parsed.status === 'DONE'
                    ? 'checkCircle'
                    : parsed.status === 'NOT_SCHEDULABLE'
                      ? 'alertTriangle'
                      : 'alertOctagon'
                }
                size={14}
              />
              {headline(run, parsed)}
            </span>
          )}
          {!running && !run && (
            <span className="badge tone-neutral">Not run</span>
          )}
        </div>
        {run && parsed && !running && (
          <div className="result-actions">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={handleCopy}
              title="Copy the raw output"
            >
              <Icon name="copy" size={15} />
              Copy
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={handleDownloadRaw}
              title="Download raw MAST output (.txt)"
              data-testid="export-raw-button"
            >
              <Icon name="download" size={15} />
              .txt
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={handleDownloadJson}
              title="Export results and summary (.json)"
              data-testid="export-json-button"
            >
              <Icon name="download" size={15} />
              .json
            </button>
          </div>
        )}
      </div>

      {running && (
        <div className="results-body">
          <div className="running-card" role="status" aria-live="polite">
            <div className="running-spinner" aria-hidden="true" />
            <div>
              <h3>Running {toolInfo.name} in WebAssembly…</h3>
              <p>
                MAST engine compiled to WASM running locally. Elapsed time:{' '}
                <strong>{formatDuration(elapsedMs)}</strong> of {formatDuration(timeoutMs)}.
              </p>
              <p className="muted">
                The interface remains available; you can cancel the run at
                any time.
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
              Load an example or write a MAST model, choose a tool
              (for example <code>default</code> or <code>classic_rm</code>), and press{' '}
              <strong>Run analysis</strong>. Everything is computed in your browser.
            </p>
            <div className="empty-actions">
              {onQuickExample && (
                <button type="button" className="btn btn-secondary btn-small" onClick={onQuickExample}>
                  <Icon name="folderOpen" size={15} />
                  Try caseva_example
                </button>
              )}
              {onNewTemplate && (
                <button type="button" className="btn btn-ghost btn-small" onClick={onNewTemplate}>
                  <Icon name="fileText" size={15} />
                  Use single-processor template
                </button>
              )}
            </div>
            <ul className="empty-hints">
              <li>The engine is MAST's real Ada code compiled to WebAssembly.</li>
              <li>No server or network: the model never leaves your device.</li>
              <li>History and models are stored in this browser.</li>
            </ul>
          </div>
        </div>
      )}

      {!running && run && parsed && (
        <>
          <div className="result-view-tabs" role="tablist" aria-label="Results view">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'summary'}
              className={`result-view-tab ${view === 'summary' ? 'active' : ''}`}
              onClick={() => setView('summary')}
              data-testid="result-tab-summary"
            >
              <Icon name="list" size={15} />
              Summary
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'raw'}
              className={`result-view-tab ${view === 'raw' ? 'active' : ''}`}
              onClick={() => setView('raw')}
              data-testid="result-tab-raw"
            >
              <Icon name="code" size={15} />
              Raw MAST output
              <span className="tab-count">
                {run.outcome.stdout ? run.outcome.stdout.split('\n').length : 0}
              </span>
            </button>
            {assignedModel && (
              <button
                type="button"
                role="tab"
                aria-selected={view === 'assigned'}
                className={`result-view-tab ${view === 'assigned' ? 'active' : ''}`}
                onClick={() => setView('assigned')}
                data-testid="result-tab-assigned"
              >
                <Icon name="sliders" size={15} />
                Assigned model
                {assignedParams.length > 0 && (
                  <span className="tab-count">{assignedParams.length}</span>
                )}
              </button>
            )}
          </div>

          {view === 'raw' ? (
            <div className="results-body">
              <div className="raw-meta">
                <span>
                  <strong>{run.tool}</strong> {run.options.length > 0 && `· ${run.options.join(' ')}`} · model{' '}
                  <code>{run.modelName}</code>
                </span>
                <span>
                  {formatDateTime(run.createdAt)} · {formatDuration(parsed.durationMs)} ·
                  exit code {parsed.exitCode ?? '—'}
                </span>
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
            </div>
          ) : view === 'assigned' && assignedModel ? (
            <div className="results-body">
              <div className="raw-meta">
                <span>
                  <strong>Assigned model</strong> · tool{' '}
                  <code>{run.tool}</code> · model <code>{run.modelName}</code>
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={handleDownloadAssigned}
                  data-testid="export-assigned-button"
                >
                  <Icon name="download" size={15} />
                  Download assigned .txt
                </button>
              </div>
              <pre className="raw-output" data-testid="assigned-model-output">
                {assignedModel}
              </pre>
            </div>
          ) : (
            <div className="results-body">
              <div className="result-meta">
                <span className="chip" title="Tool run">
                  <Icon name="cpu" size={13} /> {run.tool}
                </span>
                {run.options.map((option) => (
                  <span className="chip chip-soft" key={option}>
                    {option}
                  </span>
                ))}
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
                        You can increase the maximum time in the configuration bar or
                        try a lighter tool.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {parsed.status === 'DONE' && run.tool === 'parse' && (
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

              {parsed.status !== 'DONE' && parsed.status !== 'NOT_SCHEDULABLE' && parsed.status !== 'ERROR' && parsed.status !== 'PARSE_ERROR' && (
                <div className="alert alert-warning" role="status">
                  <Icon name="info" size={20} />
                  <div>
                    <p className="alert-title">The run did not finish</p>
                    <p className="alert-text">
                      There are no structured results to display. See the raw output tab
                      if you need more detail.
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
                      warnings.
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
                      The run finished successfully, but the results format could not be
                      read. The complete output is available in "Raw MAST output".
                    </p>
                  </div>
                </div>
              )}

              {parsed.status === 'DONE' && run.tool !== 'parse' && (
                <>
                  {assignedParams.length > 0 && (
                    <div className="table-section" data-testid="assigned-params-section">
                      <h3 className="subsection-title">
                        Assigned scheduling parameters
                        <span className="count-pill">{assignedParams.length}</span>
                      </h3>
                      <div className="table-scroll">
                        <table className="data-table" data-testid="assigned-params-table">
                          <thead>
                            <tr>
                              <th>Server</th>
                              <th>Policy</th>
                              <th>Priority</th>
                              <th>Deadline</th>
                            </tr>
                          </thead>
                          <tbody>
                            {assignedParams.map((item, index) => (
                              <tr key={`${item.name}-${index}`}>
                                <td className="mono">{item.name}</td>
                                <td>{item.policy}</td>
                                <td className="num">{item.priority ?? '—'}</td>
                                <td className="num">{item.deadline ?? '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  <div className="metrics-grid">
                    <div className="metric-card" data-testid="result-metric-slack">
                      <span className="metric-label">System slack</span>
                      <span className="metric-value">
                        {parsed.system.slack ?? '—'}
                      </span>
                      <span className="metric-sub">
                        {parsed.system.slack
                          ? 'Global slack (option -s)'
                          : 'Enable "Slack" in options to calculate it'}
                      </span>
                    </div>
                    <div className="metric-card" data-testid="result-metric-utilization">
                      <span className="metric-label">Utilization</span>
                      <span className="metric-value">
                        {parsed.resources.find((r) => r.utilization)?.utilization ?? '—'}
                      </span>
                      <span className="metric-sub">
                        {parsed.resources.find((r) => r.utilization)?.name
                          ? `Processor ${parsed.resources.find((r) => r.utilization)?.name}`
                          : 'No utilization data'}
                      </span>
                    </div>
                    <div className="metric-card">
                      <span className="metric-label">Transactions</span>
                      <span className="metric-value">{parsed.transactions.length}</span>
                      <span className="metric-sub">
                        {parsed.transactions.reduce(
                          (count, tx) => count + tx.timingResults.length,
                          0,
                        )}{' '}
                        timing results
                      </span>
                    </div>
                    <div className="metric-card">
                      <span className="metric-label">Worst response time</span>
                      <span className="metric-value">{maxWorstResponse(parsed)}</span>
                      <span className="metric-sub">Maximum over all events</span>
                    </div>
                  </div>

                  {parsed.system.extra.length > 0 && (
                    <div className="extra-results">
                      <strong>Other system results:</strong>{' '}
                      {extraItems(parsed.system.extra)}
                    </div>
                  )}

                  {parsed.transactions.length === 0 && parsed.resources.length === 0 && (
                    <div className="alert alert-info" role="status">
                      <Icon name="info" size={20} />
                      <div>
                        <p className="alert-title">No structured results</p>
                        <p className="alert-text">
                          MAST did not return transactions or resources for this tool.
                          You can view the complete output in the "Raw MAST output" tab.
                        </p>
                      </div>
                    </div>
                  )}

                  {parsed.transactions.length > 0 && (
                    <div className="table-section">
                      <h3 className="subsection-title">
                        Response times by transaction
                        <span className="count-pill">{parsed.transactions.length}</span>
                      </h3>
                      <div className="table-scroll">
                        <table className="data-table" data-testid="transactions-table">
                          <thead>
                            <tr>
                              <th>Transaction</th>
                              <th>Event</th>
                              <th>Worst resp.</th>
                              <th>Best resp.</th>
                              <th>Jitter</th>
                              <th>Blocking</th>
                              <th>Susp.</th>
                            </tr>
                          </thead>
                          <tbody>
                            {parsed.transactions.map((tx) => {
                              const rows =
                                tx.timingResults.length > 0
                                  ? tx.timingResults
                                  : [null];
                              return rows.map((timing, index) => (
                                <tr key={`${tx.name}-${timing?.eventName ?? 'none'}-${index}`}>
                                  {index === 0 && (
                                    <td rowSpan={rows.length} className="tx-name-cell">
                                      <span className="tx-name">{tx.name}</span>
                                      <span className="tx-badges">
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
                                      </span>
                                    </td>
                                  )}
                                  <td className="mono">{timing?.eventName ?? '—'}</td>
                                  <td className="num">
                                    <ValueList values={timing?.worstResponseTimes ?? []} />
                                  </td>
                                  <td className="num">
                                    <ValueList values={timing?.bestResponseTimes ?? []} />
                                  </td>
                                  <td className="num">
                                    <ValueList values={timing?.jitters ?? []} />
                                  </td>
                                  <td className="num">
                                    {timing?.worstBlockingTime !== undefined ? (
                                      formatTimeValue(timing.worstBlockingTime)
                                    ) : (
                                      <span className="muted">—</span>
                                    )}
                                  </td>
                                  <td className="num">
                                    {timing?.numSuspensions ?? <span className="muted">—</span>}
                                  </td>
                                </tr>
                              ));
                            })}
                          </tbody>
                        </table>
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
                        <table className="data-table" data-testid="resources-table">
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
                                  <td className="mono">{resource.name}</td>
                                  <td>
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
                                  <td className="num">
                                    {resource.slack ?? <span className="muted">—</span>}
                                  </td>
                                  <td className="small">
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

              {warnings.length > 0 && (
                <div className="alert alert-warning" role="status">
                  <Icon name="alertTriangle" size={20} />
                  <div>
                    <p className="alert-title">MAST warnings</p>
                    <ul className="alert-list">
                      {warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  </div>
                </div>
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
            </div>
          )}
        </>
      )}
    </section>
  );
}
