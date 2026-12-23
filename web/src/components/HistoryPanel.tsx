import { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatDateTime,
  formatDuration,
  parseMastOutput,
  type ParsedRun,
} from '../lib/mastOutput';
import { formatOptions, getTechniqueLabel } from '../lib/tools';
import type { RunSnapshotRecord, SavedSystemRecord } from '../lib/storage';
import { snapshotToRunView } from '../lib/run';
import { Icon } from './Icon';
import { ResultsTabs, resultVerdict } from './ResultsPanel';

interface HistoryPanelProps {
  snapshots: RunSnapshotRecord[];
  systems: SavedSystemRecord[];
  storageEstimate: { usage?: number; quota?: number } | null;
  onRestoreSnapshot: (snapshot: RunSnapshotRecord) => void;
  onRerunSnapshot: (snapshot: RunSnapshotRecord) => void;
  onDeleteSnapshot: (snapshot: RunSnapshotRecord) => void;
  onTogglePin: (snapshot: RunSnapshotRecord) => void;
  onExportHistory: () => void;
  onImportHistory: (file: File) => void;
  onSaveAssigned: (content: string, name: string) => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function snapshotParsed(snapshot: RunSnapshotRecord): ParsedRun {
  return parseMastOutput(snapshot.outcome, snapshot.runConfig.tool);
}

function ComparePanel({
  snapshots,
  onClear,
}: {
  snapshots: RunSnapshotRecord[];
  onClear: () => void;
}) {
  const parsed = snapshots.map(snapshotParsed);
  const rows: Array<{
    label: string;
    values: [string, string];
  }> = [
    {
      label: 'Snapshot',
      values: [
        `${snapshots[0].systemName} · ${formatDateTime(snapshots[0].createdAt)}`,
        `${snapshots[1].systemName} · ${formatDateTime(snapshots[1].createdAt)}`,
      ],
    },
    {
      label: 'Tool',
      values: [snapshots[0].runConfig.tool, snapshots[1].runConfig.tool],
    },
    {
      label: 'Assignment',
      values: [
        snapshots[0].runConfig.options.assign
          ? getTechniqueLabel(snapshots[0].runConfig.options.technique)
          : 'Off',
        snapshots[1].runConfig.options.assign
          ? getTechniqueLabel(snapshots[1].runConfig.options.technique)
          : 'Off',
      ],
    },
    {
      label: 'Options',
      values: [
        formatOptions(snapshots[0].runConfig.args) || '—',
        formatOptions(snapshots[1].runConfig.args) || '—',
      ],
    },
    {
      label: 'Verdict',
      values: [
        resultVerdict(snapshotToRunView(snapshots[0]), parsed[0]).label,
        resultVerdict(snapshotToRunView(snapshots[1]), parsed[1]).label,
      ],
    },
    {
      label: 'System slack',
      values: [parsed[0].system.slack ?? '—', parsed[1].system.slack ?? '—'],
    },
    {
      label: 'Utilization',
      values: [
        parsed[0].resources
          .filter((item) => item.utilization)
          .map((item) => `${item.name}: ${item.utilization}`)
          .join(', ') || '—',
        parsed[1].resources
          .filter((item) => item.utilization)
          .map((item) => `${item.name}: ${item.utilization}`)
          .join(', ') || '—',
      ],
    },
    {
      label: 'Transactions',
      values: [
        String(parsed[0].transactions.length),
        String(parsed[1].transactions.length),
      ],
    },
    {
      label: 'Duration',
      values: [
        formatDuration(snapshots[0].outcome.durationMs),
        formatDuration(snapshots[1].outcome.durationMs),
      ],
    },
    {
      label: 'Exit code',
      values: [
        String(snapshots[0].outcome.exitCode ?? '—'),
        String(snapshots[1].outcome.exitCode ?? '—'),
      ],
    },
  ];
  return (
    <section className="panel compare-panel" data-testid="compare-panel">
      <div className="panel-head">
        <div className="panel-head-left">
          <span className="panel-icon">
            <Icon name="sliders" size={18} />
          </span>
          <div>
            <p className="eyebrow">Run comparison</p>
            <h2>Compare two snapshots</h2>
          </div>
        </div>
        <button type="button" className="btn btn-ghost btn-small" onClick={onClear}>
          <Icon name="x" size={15} />
          Clear comparison
        </button>
      </div>
      <div className="table-scroll">
        <table className="data-table stacked-mobile" data-testid="compare-table">
          <thead>
            <tr>
              <th>Field</th>
              <th>Snapshot A</th>
              <th>Snapshot B</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const differs = row.values[0] !== row.values[1];
              return (
                <tr key={row.label} className={differs ? 'diff-changed-row' : undefined}>
                  <td data-label="Field">
                    <strong>{row.label}</strong>
                  </td>
                  <td data-label="Snapshot A">{row.values[0]}</td>
                  <td data-label="Snapshot B">{row.values[1]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function HistoryPanel({
  snapshots,
  systems,
  storageEstimate,
  onRestoreSnapshot,
  onRerunSnapshot,
  onDeleteSnapshot,
  onTogglePin,
  onExportHistory,
  onImportHistory,
  onSaveAssigned,
  onNotify,
}: HistoryPanelProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(
    snapshots[0]?.id ?? null,
  );
  const [compareIds, setCompareIds] = useState<string[]>([]);

  useEffect(() => {
    if (snapshots.length === 0) {
      setSelectedId(null);
      setCompareIds([]);
      return;
    }
    if (!selectedId || !snapshots.some((item) => item.id === selectedId)) {
      setSelectedId(snapshots[0].id);
    }
  }, [snapshots, selectedId]);

  useEffect(() => {
    setCompareIds((ids) => ids.filter((id) => snapshots.some((item) => item.id === id)));
  }, [snapshots]);

  const selected = useMemo(
    () => snapshots.find((item) => item.id === selectedId) ?? null,
    [snapshots, selectedId],
  );
  const selectedRun = useMemo(
    () => (selected ? snapshotToRunView(selected) : null),
    [selected],
  );
  const selectedParsed = useMemo(
    () => (selected ? snapshotParsed(selected) : null),
    [selected],
  );
  const compareSnapshots = useMemo(
    () =>
      compareIds
        .map((id) => snapshots.find((item) => item.id === id))
        .filter((item): item is RunSnapshotRecord => Boolean(item)),
    [compareIds, snapshots],
  );

  const toggleCompare = (id: string) => {
    setCompareIds((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= 2) return [current[1], id];
      return [...current, id];
    });
  };

  return (
    <div className="history-view" data-testid="history-view">
      <div className="panel history-hero">
        <div className="history-hero-text">
          <span className="panel-icon">
            <Icon name="history" size={18} />
          </span>
          <div>
            <p className="eyebrow">Local persistence</p>
            <h2>History snapshots</h2>
            <p className="section-subtitle">
              One immutable snapshot is saved for each analysis run (failed runs and
              timeouts included; validations and cancellations are not snapshotted).
              Raw output is re-parsed when you open a snapshot. Everything stays in
              this browser.
            </p>
          </div>
        </div>
        <div className="history-actions">
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={onExportHistory}
            data-testid="export-history-button"
          >
            <Icon name="download" size={15} />
            Export history JSON
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => importInputRef.current?.click()}
            data-testid="import-history-button"
          >
            <Icon name="upload" size={15} />
            Import JSON
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            aria-label="Import history JSON"
            data-testid="import-history-input"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onImportHistory(file);
              event.target.value = '';
            }}
          />
        </div>
      </div>

      <div className="history-storage-line">
        <span>
          {snapshots.length} snapshot{snapshots.length === 1 ? '' : 's'} ·{' '}
          {systems.length} saved system{systems.length === 1 ? '' : 's'}
        </span>
        <span data-testid="storage-estimate">
          {storageEstimate && storageEstimate.usage !== undefined
            ? `Storage used: ${formatBytes(storageEstimate.usage)}${
                storageEstimate.quota !== undefined
                  ? ` of ${formatBytes(storageEstimate.quota)}`
                  : ''
              }`
            : 'Storage estimate unavailable'}
        </span>
      </div>

      {compareSnapshots.length === 2 && (
        <ComparePanel
          snapshots={compareSnapshots}
          onClear={() => setCompareIds([])}
        />
      )}

      <div className="history-layout">
        <section className="panel history-list-panel" aria-label="Snapshots">
          <div className="panel-head">
            <div className="panel-head-left">
              <span className="panel-icon">
                <Icon name="list" size={18} />
              </span>
              <div>
                <h2>Snapshots</h2>
                <p className="eyebrow">{snapshots.length} saved</p>
              </div>
            </div>
          </div>
          {snapshots.length === 0 ? (
            <div className="inline-empty" data-testid="history-empty">
              No snapshots yet. Run an analysis in the Workspace and it will appear
              here as an immutable snapshot.
            </div>
          ) : (
            <ul className="history-list" data-testid="history-runs-list">
              {snapshots.map((snapshot) => {
                const parsed = snapshotParsed(snapshot);
                const run = snapshotToRunView(snapshot);
                const verdict = resultVerdict(run, parsed);
                const active = snapshot.id === selectedId;
                const compared = compareIds.includes(snapshot.id);
                return (
                  <li
                    key={snapshot.id}
                    className={`history-item snapshot-item ${active ? 'active' : ''}`}
                    data-testid="history-run-item"
                  >
                    <div className="snapshot-item-top">
                      <label className="snapshot-compare-check" title="Select for comparison">
                        <input
                          type="checkbox"
                          checked={compared}
                          onChange={() => toggleCompare(snapshot.id)}
                          aria-label={`Compare snapshot ${snapshot.systemName}`}
                          data-testid={`compare-snapshot-${snapshot.id}`}
                        />
                      </label>
                      <button
                        type="button"
                        className="snapshot-select"
                        onClick={() => setSelectedId(snapshot.id)}
                        aria-pressed={active}
                        aria-label={`View snapshot ${snapshot.systemName}`}
                        title="View snapshot details"
                      >
                        <span className="history-item-title">
                          <span
                            className={`badge badge-small tone-${verdict.tone}`}
                            data-testid="history-run-status"
                          >
                            {verdict.label}
                          </span>
                          <strong className="history-model-name">
                            {snapshot.systemName || 'model'}
                          </strong>
                          {snapshot.pinned && (
                            <span className="chip chip-soft" data-testid="snapshot-pinned-badge">
                              Pinned
                            </span>
                          )}
                        </span>
                        <span className="history-item-meta">
                          <span className="chip">
                            <Icon name="cpu" size={12} /> {snapshot.runConfig.tool}
                          </span>
                          {snapshot.runConfig.options.assign && (
                            <span className="chip chip-soft">
                              {getTechniqueLabel(snapshot.runConfig.options.technique)}
                            </span>
                          )}
                          <span>{formatDateTime(snapshot.createdAt)}</span>
                          <span>{formatDuration(snapshot.outcome.durationMs)}</span>
                        </span>
                      </button>
                    </div>
                    <div className="history-item-actions snapshot-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-small"
                        onClick={() => onTogglePin(snapshot)}
                        aria-label={snapshot.pinned ? 'Unpin snapshot' : 'Pin snapshot'}
                        title={snapshot.pinned ? 'Unpin snapshot' : 'Pin snapshot'}
                        data-testid="snapshot-pin-button"
                      >
                        <Icon name={snapshot.pinned ? 'shieldCheck' : 'clock'} size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-small"
                        onClick={() => onDeleteSnapshot(snapshot)}
                        aria-label={`Delete snapshot for ${snapshot.systemName}`}
                        title="Delete snapshot"
                        data-testid="snapshot-delete-button"
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section
          className="panel history-detail-panel"
          aria-label="Snapshot detail"
          data-testid="snapshot-detail"
        >
          {!selected || !selectedRun || !selectedParsed ? (
            <div className="inline-empty">
              Select a snapshot to view its configuration and results.
            </div>
          ) : (
            <>
              <div className="snapshot-detail-head">
                <div>
                  <p className="eyebrow">Snapshot detail</p>
                  <h2>
                    {selected.systemName || 'model'}
                    {selected.pinned && (
                      <span className="chip chip-soft">Pinned</span>
                    )}
                  </h2>
                  <p className="section-subtitle">
                    {formatDateTime(selected.createdAt)} ·{' '}
                    {selected.runConfig.tool}
                    {selected.runConfig.options.assign
                      ? ` · Assignment: ${getTechniqueLabel(
                          selected.runConfig.options.technique,
                        )}`
                      : ''}{' '}
                    · {formatDuration(selected.outcome.durationMs)} · app{' '}
                    {selected.appVersion}
                    {selected.engineVersion
                      ? ` · MAST ${selected.engineVersion}`
                      : ''}
                  </p>
                </div>
                <div className="snapshot-detail-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    onClick={() => onRestoreSnapshot(selected)}
                    data-testid="snapshot-restore-button"
                  >
                    <Icon name="copy" size={15} />
                    Restore as copy
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => onRerunSnapshot(selected)}
                    data-testid="snapshot-rerun-button"
                  >
                    <Icon name="play" size={15} />
                    Run again
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => onTogglePin(selected)}
                  >
                    <Icon name="shieldCheck" size={15} />
                    {selected.pinned ? 'Unpin' : 'Pin'}
                  </button>
                </div>
              </div>
              <ResultsTabs
                run={selectedRun}
                parsed={selectedParsed}
                onNotify={onNotify}
                onSaveAssigned={onSaveAssigned}
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
