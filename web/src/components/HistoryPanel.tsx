import { useMemo, useRef } from 'react';
import {
  formatDateTime,
  formatDuration,
  parseMastOutput,
  statusLabel,
  statusTone,
} from '../lib/mastOutput';
import { formatOptions } from '../lib/tools';
import type { RunRecord, SavedModelRecord } from '../lib/storage';
import { Icon } from './Icon';

interface HistoryPanelProps {
  runs: RunRecord[];
  models: SavedModelRecord[];
  onOpenRun: (run: RunRecord) => void;
  onOpenModel: (model: SavedModelRecord) => void;
  onDeleteRun: (id: string) => void;
  onDeleteModel: (id: string) => void;
  onExportHistory: () => void;
  onImportHistory: (file: File) => void;
  onClearRuns: () => void;
  onClearModels: () => void;
  onBackToEditor: () => void;
}

function runHeadline(run: RunRecord, status: ReturnType<typeof parseMastOutput>['status']): string {
  if (status === 'DONE') {
    return run.tool === 'parse' ? 'Valid syntax' : 'Schedulable';
  }
  if (status === 'NOT_SCHEDULABLE') return 'Not schedulable';
  return statusLabel(status);
}

function HistoryRunItem({
  run,
  onOpen,
  onDelete,
}: {
  run: RunRecord;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const parsed = useMemo(
    () => parseMastOutput(run.outcome, run.tool),
    [run.outcome, run.tool],
  );
  return (
    <li className="history-item" data-testid="history-run-item">
      <div className="history-item-main">
        <div className="history-item-title">
          <span
            className={`badge badge-small tone-${statusTone(parsed.status)}`}
            data-testid="history-run-status"
          >
            {runHeadline(run, parsed.status)}
          </span>
          <strong className="history-model-name">{run.modelName || 'model'}</strong>
        </div>
        <div className="history-item-meta">
          <span className="chip">
            <Icon name="cpu" size={12} /> {run.tool}
          </span>
          {run.options.length > 0 && (
            <span className="chip chip-soft">{formatOptions(run.options)}</span>
          )}
          <span>{formatDateTime(run.createdAt)}</span>
          <span>{formatDuration(parsed.durationMs)}</span>
        </div>
      </div>
      <div className="history-item-actions">
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={onOpen}
          title="Open the model in the editor and show its results"
        >
          <Icon name="arrowRight" size={15} />
          Open
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-icon btn-small"
          onClick={onDelete}
          aria-label={`Delete run for ${run.modelName}`}
          title="Delete from history"
        >
          <Icon name="trash" size={15} />
        </button>
      </div>
    </li>
  );
}

export function HistoryPanel({
  runs,
  models,
  onOpenRun,
  onOpenModel,
  onDeleteRun,
  onDeleteModel,
  onExportHistory,
  onImportHistory,
  onClearRuns,
  onClearModels,
  onBackToEditor,
}: HistoryPanelProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="history-view" data-testid="history-view">
      <div className="panel history-hero">
        <div className="history-hero-text">
          <span className="panel-icon">
            <Icon name="history" size={18} />
          </span>
          <div>
            <p className="eyebrow">Local persistence</p>
            <h2>History and saved models</h2>
            <p className="section-subtitle">
              Everything is stored in IndexedDB inside this browser. Nothing is sent to
              any server. You can export or import the history as JSON.
            </p>
          </div>
        </div>
        <div className="history-actions">
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={onBackToEditor}
          >
            <Icon name="arrowRight" size={15} />
            Back to editor
          </button>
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
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onImportHistory(file);
              event.target.value = '';
            }}
          />
        </div>
      </div>

      <div className="history-grid">
        <section className="panel">
          <div className="panel-head">
            <div className="panel-head-left">
              <span className="panel-icon">
                <Icon name="list" size={18} />
              </span>
              <div>
                <h2>Runs</h2>
                <p className="eyebrow">{runs.length} saved</p>
              </div>
            </div>
            {runs.length > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={onClearRuns}
                title="Clear run history"
              >
                <Icon name="trash" size={15} />
                Clear
              </button>
            )}
          </div>
          {runs.length === 0 ? (
            <div className="inline-empty">
              No saved runs yet. Run an analysis and it will appear here.
            </div>
          ) : (
            <ul className="history-list" data-testid="history-runs-list">
              {runs.map((run) => (
                <HistoryRunItem
                  key={run.id}
                  run={run}
                  onOpen={() => onOpenRun(run)}
                  onDelete={() => onDeleteRun(run.id)}
                />
              ))}
            </ul>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <div className="panel-head-left">
              <span className="panel-icon">
                <Icon name="database" size={18} />
              </span>
              <div>
                <h2>Saved models</h2>
                <p className="eyebrow">{models.length} saved</p>
              </div>
            </div>
            {models.length > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={onClearModels}
                title="Clear saved models"
              >
                <Icon name="trash" size={15} />
                Clear
              </button>
            )}
          </div>
          {models.length === 0 ? (
            <div className="inline-empty">
              Models are saved automatically when you validate or run, or when you
              press "Save". Your recent models will appear here.
            </div>
          ) : (
            <ul className="history-list" data-testid="history-models-list">
              {models.map((model) => (
                <li className="history-item" key={model.id} data-testid="history-model-item">
                  <div className="history-item-main">
                    <div className="history-item-title">
                      <Icon name="fileText" size={15} />
                      <strong className="history-model-name">{model.name || 'model'}</strong>
                      <span className="chip chip-soft">
                        {model.source === 'visual'
                          ? 'Visual'
                          : model.source === 'example'
                            ? 'Example'
                            : 'Text'}
                      </span>
                    </div>
                    <div className="history-item-meta">
                      <span>{formatDateTime(model.updatedAt)}</span>
                      <span>{model.content.split('\n').length} lines</span>
                      <span>{model.content.length} characters</span>
                    </div>
                  </div>
                  <div className="history-item-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      onClick={() => onOpenModel(model)}
                    >
                      <Icon name="arrowRight" size={15} />
                      Open
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-small"
                      onClick={() => onDeleteModel(model.id)}
                      aria-label={`Delete model ${model.name}`}
                      title="Delete model"
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
