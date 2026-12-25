import { useEffect, useMemo, useState } from 'react';
import type { ProblemItem, LogEntry, BottomTab } from '../lib/workbench';
import type { RunSnapshotRecord, SavedSystemRecord } from '../lib/storage';
import {
  formatDateTime,
  formatDuration,
  parseMastOutput,
} from '../lib/mastOutput';
import { formatOptions, getTechniqueLabel } from '../lib/tools';
import { snapshotToRunView } from '../lib/run';
import { Icon } from './Icon';
import { ResultsTabs, resultVerdict } from './ResultsPanel';

interface BottomDockProps {
  open: boolean;
  activeTab: BottomTab;
  onTabChange: (tab: BottomTab) => void;
  onToggleOpen: () => void;
  problems: ProblemItem[];
  onOpenProblem: (problem: ProblemItem) => void;
  logEntries: LogEntry[];
  onClearLog: () => void;
  snapshots: RunSnapshotRecord[];
  cases: SavedSystemRecord[];
  activeCaseId: string | null;
  onRestoreSnapshot: (snapshot: RunSnapshotRecord) => void;
  onRerunSnapshot: (snapshot: RunSnapshotRecord) => void;
  onDeleteSnapshot: (snapshot: RunSnapshotRecord) => void;
  onTogglePinSnapshot: (snapshot: RunSnapshotRecord) => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
  onSaveAssigned: (content: string, name: string) => void;
}

function severityLabel(severity: ProblemItem['severity']): string {
  if (severity === 'error') return 'Error';
  if (severity === 'warning') return 'Warning';
  return 'Info';
}

export function BottomDock({
  open,
  activeTab,
  onTabChange,
  onToggleOpen,
  problems,
  onOpenProblem,
  logEntries,
  onClearLog,
  snapshots,
  cases,
  activeCaseId,
  onRestoreSnapshot,
  onRerunSnapshot,
  onDeleteSnapshot,
  onTogglePinSnapshot,
  onNotify,
  onSaveAssigned,
}: BottomDockProps) {
  const [problemFilter, setProblemFilter] = useState<'all' | 'error' | 'warning'>('all');
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [viewSnapshot, setViewSnapshot] = useState<RunSnapshotRecord | null>(null);

  const errorCount = problems.filter((item) => item.severity === 'error').length;
  const warningCount = problems.filter((item) => item.severity === 'warning').length;
  const filteredProblems = problems.filter((item) =>
    problemFilter === 'all'
      ? item.severity !== 'info'
      : item.severity === problemFilter,
  );
  const activeCaseName = activeCaseId
    ? cases.find((item) => item.id === activeCaseId)?.name ?? 'case'
    : null;
  const visibleSnapshots = useMemo(() => {
    const list = showAllHistory || !activeCaseId
      ? snapshots
      : snapshots.filter((snapshot) => snapshot.systemId === activeCaseId);
    return list;
  }, [snapshots, activeCaseId, showAllHistory]);

  useEffect(() => {
    if (!viewSnapshot) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setViewSnapshot(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [viewSnapshot]);

  const modalRun = useMemo(
    () => (viewSnapshot ? snapshotToRunView(viewSnapshot) : null),
    [viewSnapshot],
  );
  const modalParsed = useMemo(
    () => (viewSnapshot ? parseMastOutput(viewSnapshot.outcome, viewSnapshot.runConfig.tool) : null),
    [viewSnapshot],
  );
  const modalIsModelSnapshot = Boolean(
    viewSnapshot && (viewSnapshot.reason === 'manual' || viewSnapshot.reason === 'convert'),
  );
  const modalVerdict = useMemo(
    () =>
      viewSnapshot && modalRun && modalParsed
        ? resultVerdict(modalRun, modalParsed)
        : null,
    [viewSnapshot, modalRun, modalParsed],
  );

  return (
    <section className={`bottom-dock ${open ? 'open' : 'collapsed'}`} aria-label="Workbench views">
      <div className="dock-tabs-bar">
        <div className="dock-tabs" role="tablist" aria-label="Bottom panels">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'problems'}
            className={`dock-tab ${activeTab === 'problems' ? 'active' : ''}`}
            onClick={() => {
              onTabChange('problems');
              if (!open) onToggleOpen();
            }}
            data-testid="dock-tab-problems"
          >
            <Icon name="alertTriangle" size={13} />
            Problems
            <span className={`dock-count ${errorCount > 0 ? 'errors' : ''}`}>{errorCount}</span>
            <span className={`dock-count ${warningCount > 0 ? 'warnings' : ''}`}>{warningCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'log'}
            className={`dock-tab ${activeTab === 'log' ? 'active' : ''}`}
            onClick={() => {
              onTabChange('log');
              if (!open) onToggleOpen();
            }}
            data-testid="dock-tab-log"
          >
            <Icon name="list" size={13} />
            Log
            <span className="dock-count">{logEntries.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            className={`dock-tab ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => {
              onTabChange('history');
              if (!open) onToggleOpen();
            }}
            data-testid="dock-tab-history"
          >
            <Icon name="history" size={13} />
            History
            <span className="dock-count">
              {activeCaseId && !showAllHistory
                ? snapshots.filter((snapshot) => snapshot.systemId === activeCaseId).length
                : snapshots.length}
            </span>
          </button>
        </div>
        <button
          type="button"
          className="dock-toggle btn btn-ghost btn-small"
          onClick={onToggleOpen}
          title={open ? 'Collapse bottom panel' : 'Expand bottom panel'}
          aria-label={open ? 'Collapse bottom panel' : 'Expand bottom panel'}
          data-testid="dock-toggle"
        >
          <Icon name={open ? 'x' : 'list'} size={13} />
          {open ? 'Collapse' : 'Expand'}
        </button>
      </div>

      {open && (
        <div className="dock-body">
          {activeTab === 'problems' && (
            <div className="dock-pane" data-testid="problems-view">
              <div className="dock-toolbar">
                <div className="dock-filters" role="group" aria-label="Filter problems">
                  <button
                    type="button"
                    className={`dock-filter ${problemFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setProblemFilter('all')}
                    data-testid="problems-filter-all"
                  >
                    All ({errorCount + warningCount})
                  </button>
                  <button
                    type="button"
                    className={`dock-filter ${problemFilter === 'error' ? 'active' : ''}`}
                    onClick={() => setProblemFilter('error')}
                    data-testid="problems-filter-errors"
                  >
                    Errors ({errorCount})
                  </button>
                  <button
                    type="button"
                    className={`dock-filter ${problemFilter === 'warning' ? 'active' : ''}`}
                    onClick={() => setProblemFilter('warning')}
                    data-testid="problems-filter-warnings"
                  >
                    Warnings ({warningCount})
                  </button>
                </div>
                <span className="dock-hint">
                  Problems are derived from model validation and the latest results.
                </span>
              </div>
              {filteredProblems.length === 0 ? (
                <div className="dock-empty" data-testid="problems-empty">
                  <Icon name="checkCircle" size={16} />
                  No problems to report.
                </div>
              ) : (
                <div className="dock-scroll">
                  <table className="dock-table" data-testid="problems-table">
                    <thead>
                      <tr>
                        <th>Severity</th>
                        <th>Source</th>
                        <th>Case</th>
                        <th>Location</th>
                        <th>Message</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredProblems.map((problem) => (
                        <tr
                          key={problem.id}
                          className={`problem-row severity-${problem.severity}`}
                          data-testid="problem-row"
                        >
                          <td>
                            <span className={`badge badge-small tone-${problem.severity === 'error' ? 'danger' : 'warning'}`}>
                              {severityLabel(problem.severity)}
                            </span>
                          </td>
                          <td>{problem.source}</td>
                          <td>{problem.caseName ?? '—'}</td>
                          <td className="mono">{problem.location ?? '—'}</td>
                          <td>
                            {problem.navigation ? (
                              <button
                                type="button"
                                className="problem-link"
                                onClick={() => onOpenProblem(problem)}
                              >
                                {problem.message}
                              </button>
                            ) : (
                              <span>{problem.message}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'log' && (
            <div className="dock-pane" data-testid="log-view">
              <div className="dock-toolbar">
                <span className="dock-hint">Workbench events and notifications.</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={onClearLog}
                  data-testid="log-clear-button"
                >
                  Clear log
                </button>
              </div>
              {logEntries.length === 0 ? (
                <div className="dock-empty">No log entries yet.</div>
              ) : (
                <div className="dock-scroll">
                  <table className="dock-table" data-testid="log-table">
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>Type</th>
                        <th>Case</th>
                        <th>Message</th>
                      </tr>
                    </thead>
                    <tbody>
                      {logEntries.map((entry) => (
                        <tr key={entry.id} data-testid="log-entry">
                          <td className="mono">{formatDateTime(entry.timestamp)}</td>
                          <td>
                            <span
                              className={`badge badge-small tone-${
                                entry.tone === 'error'
                                  ? 'danger'
                                  : entry.tone === 'warning'
                                    ? 'warning'
                                    : 'info'
                              }`}
                            >
                              {entry.tone}
                            </span>
                          </td>
                          <td>{entry.caseName ?? '—'}</td>
                          <td>{entry.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'history' && (
            <div className="dock-pane" data-testid="history-view">
              <div className="dock-toolbar">
                <label className="dock-check">
                  <input
                    type="checkbox"
                    checked={showAllHistory || !activeCaseId}
                    disabled={!activeCaseId}
                    onChange={(event) => setShowAllHistory(event.target.checked)}
                    data-testid="history-show-all"
                  />
                  <span>
                    Show all cases
                    {activeCaseId && !showAllHistory && activeCaseName
                      ? ` (now: ${activeCaseName})`
                      : ''}
                  </span>
                </label>
                <span className="dock-hint">
                  Snapshots are immutable; open one for details or restore it as a new case.
                </span>
              </div>
              {visibleSnapshots.length === 0 ? (
                <div className="dock-empty" data-testid="history-empty">
                  No snapshots for this case yet. Run an analysis or press Snapshot.
                </div>
              ) : (
                <div className="dock-scroll">
                  <table className="dock-table" data-testid="history-runs-list">
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>Case</th>
                        <th>Reason</th>
                        <th>Tool</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleSnapshots.map((snapshot) => {
                        const parsed = parseMastOutput(
                          snapshot.outcome,
                          snapshot.runConfig.tool,
                        );
                        const run = snapshotToRunView(snapshot);
                        const verdict = resultVerdict(run, parsed);
                        return (
                          <tr key={snapshot.id} data-testid="history-snapshot-row">
                            <td className="mono">
                              {formatDateTime(snapshot.createdAt)}
                              <span className="dock-sub">
                                {formatDuration(snapshot.outcome.durationMs)}
                              </span>
                            </td>
                            <td>
                              {snapshot.systemName}
                              {snapshot.pinned && (
                                <span className="chip chip-soft">Pinned</span>
                              )}
                            </td>
                            <td>
                              <span className="badge badge-small tone-neutral">
                                {snapshot.reason ?? 'analysis'}
                              </span>
                            </td>
                            <td>
                              <span className="mono">{snapshot.runConfig.tool}</span>
                              {snapshot.runConfig.options.assign && (
                                <span className="dock-sub">
                                  {getTechniqueLabel(snapshot.runConfig.options.technique)}
                                </span>
                              )}
                              {snapshot.runConfig.args.length > 0 && (
                                <span className="dock-sub" title={snapshot.runConfig.args.join(' ')}>
                                  {formatOptions(snapshot.runConfig.args)}
                                </span>
                              )}
                            </td>
                            <td>
                              {snapshot.reason === 'manual' || snapshot.reason === 'convert' ? (
                                <span className="badge badge-small tone-info">
                                  Model snapshot
                                </span>
                              ) : (
                                <span className={`badge badge-small tone-${verdict.tone}`}>
                                  {verdict.label}
                                </span>
                              )}
                            </td>
                            <td>
                              <div className="snapshot-row-actions">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-small"
                                  onClick={() => setViewSnapshot(snapshot)}
                                  data-testid="snapshot-view-button"
                                >
                                  View
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-small"
                                  onClick={() => onRestoreSnapshot(snapshot)}
                                  data-testid="snapshot-restore-button"
                                >
                                  Restore as copy
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-small"
                                  onClick={() => onRerunSnapshot(snapshot)}
                                  data-testid="snapshot-rerun-button"
                                >
                                  Run again
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-icon btn-small"
                                  onClick={() => onTogglePinSnapshot(snapshot)}
                                  title={snapshot.pinned ? 'Unpin snapshot' : 'Pin snapshot'}
                                  aria-label={snapshot.pinned ? 'Unpin snapshot' : 'Pin snapshot'}
                                  data-testid="snapshot-pin-button"
                                >
                                  <Icon
                                    name={snapshot.pinned ? 'shieldCheck' : 'clock'}
                                    size={13}
                                  />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-icon btn-small danger-text"
                                  onClick={() => onDeleteSnapshot(snapshot)}
                                  title="Delete snapshot"
                                  aria-label={`Delete snapshot for ${snapshot.systemName}`}
                                  data-testid="snapshot-delete-button"
                                >
                                  <Icon name="trash" size={13} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {viewSnapshot && modalRun && modalParsed && modalVerdict && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setViewSnapshot(null);
          }}
        >
          <div
            className="modal snapshot-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Snapshot ${viewSnapshot.systemName}`}
            data-testid="snapshot-detail-modal"
          >
            <div className="modal-head">
              <div>
                <p className="eyebrow">Snapshot</p>
                <h2>
                  {viewSnapshot.systemName}
                  <span
                    className={`badge tone-${
                      modalIsModelSnapshot ? 'info' : modalVerdict.tone
                    }`}
                  >
                    {modalIsModelSnapshot ? 'Model snapshot' : modalVerdict.label}
                  </span>
                </h2>
                <p className="modal-subtitle">
                  {formatDateTime(viewSnapshot.createdAt)} · {viewSnapshot.runConfig.tool}
                  {viewSnapshot.runConfig.options.assign
                    ? ` · ${getTechniqueLabel(viewSnapshot.runConfig.options.technique)}`
                    : ''}{' '}
                  · {formatDuration(viewSnapshot.outcome.durationMs)} · app{' '}
                  {viewSnapshot.appVersion}
                  {viewSnapshot.engineVersion ? ` · MAST ${viewSnapshot.engineVersion}` : ''}
                </p>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => onTogglePinSnapshot(viewSnapshot)}
                >
                  {viewSnapshot.pinned ? 'Unpin' : 'Pin'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => onRestoreSnapshot(viewSnapshot)}
                  data-testid="modal-restore-snapshot"
                >
                  Restore as copy
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  onClick={() => onRerunSnapshot(viewSnapshot)}
                >
                  Run again
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-small"
                  onClick={() => setViewSnapshot(null)}
                  aria-label="Close snapshot"
                  data-testid="snapshot-modal-close"
                >
                  <Icon name="x" size={15} />
                </button>
              </div>
            </div>
            <div className="modal-body">
              {modalIsModelSnapshot ? (
                <div className="snapshot-model-view" data-testid="snapshot-model-view">
                  <div className="snapshot-model-meta">
                    <span className="chip">
                      {viewSnapshot.systemSource === 'visual' ? 'Visual model' : 'Text model'}
                    </span>
                    <span className="chip chip-soft">
                      {viewSnapshot.runConfig.tool}
                    </span>
                    {viewSnapshot.runConfig.options.assign && (
                      <span className="chip chip-soft">
                        {getTechniqueLabel(viewSnapshot.runConfig.options.technique)}
                      </span>
                    )}
                    <span className="meta-text">
                      {formatOptions(viewSnapshot.runConfig.args) || 'No CLI options'}
                    </span>
                  </div>
                  <pre className="raw-output">{viewSnapshot.systemContent}</pre>
                </div>
              ) : (
                <ResultsTabs
                  run={modalRun}
                  parsed={modalParsed}
                  onNotify={onNotify}
                  onSaveAssigned={onSaveAssigned}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
