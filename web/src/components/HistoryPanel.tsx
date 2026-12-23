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
    return run.tool === 'parse' ? 'Sintaxis válida' : 'Schedulable';
  }
  if (status === 'NOT_SCHEDULABLE') return 'No schedulable';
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
          <strong className="history-model-name">{run.modelName || 'modelo'}</strong>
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
          title="Abrir el modelo en el editor y mostrar sus resultados"
        >
          <Icon name="arrowRight" size={15} />
          Abrir
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-icon btn-small"
          onClick={onDelete}
          aria-label={`Eliminar ejecución de ${run.modelName}`}
          title="Eliminar del historial"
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
            <p className="eyebrow">Persistencia local</p>
            <h2>Historial y modelos guardados</h2>
            <p className="section-subtitle">
              Todo se almacena en IndexedDB dentro de este navegador. No se envía nada a
              ningún servidor. Puedes exportar o importar el historial como JSON.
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
            Volver al editor
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={onExportHistory}
            data-testid="export-history-button"
          >
            <Icon name="download" size={15} />
            Exportar historial JSON
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => importInputRef.current?.click()}
            data-testid="import-history-button"
          >
            <Icon name="upload" size={15} />
            Importar JSON
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            aria-label="Importar historial JSON"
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
                <h2>Ejecuciones</h2>
                <p className="eyebrow">{runs.length} guardadas</p>
              </div>
            </div>
            {runs.length > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={onClearRuns}
                title="Vaciar el historial de ejecuciones"
              >
                <Icon name="trash" size={15} />
                Vaciar
              </button>
            )}
          </div>
          {runs.length === 0 ? (
            <div className="inline-empty">
              Todavía no hay ejecuciones guardadas. Lanza un análisis y aparecerá aquí.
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
                <h2>Modelos guardados</h2>
                <p className="eyebrow">{models.length} guardados</p>
              </div>
            </div>
            {models.length > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={onClearModels}
                title="Vaciar los modelos guardados"
              >
                <Icon name="trash" size={15} />
                Vaciar
              </button>
            )}
          </div>
          {models.length === 0 ? (
            <div className="inline-empty">
              Los modelos se guardan automáticamente al validar o ejecutar, o cuando
              pulsas «Guardar». Aquí verás tus modelos recientes.
            </div>
          ) : (
            <ul className="history-list" data-testid="history-models-list">
              {models.map((model) => (
                <li className="history-item" key={model.id} data-testid="history-model-item">
                  <div className="history-item-main">
                    <div className="history-item-title">
                      <Icon name="fileText" size={15} />
                      <strong className="history-model-name">{model.name || 'modelo'}</strong>
                      <span className="chip chip-soft">
                        {model.source === 'visual'
                          ? 'Visual'
                          : model.source === 'ejemplo'
                            ? 'Ejemplo'
                            : 'Texto'}
                      </span>
                    </div>
                    <div className="history-item-meta">
                      <span>{formatDateTime(model.updatedAt)}</span>
                      <span>{model.content.split('\n').length} líneas</span>
                      <span>{model.content.length} caracteres</span>
                    </div>
                  </div>
                  <div className="history-item-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      onClick={() => onOpenModel(model)}
                    >
                      <Icon name="arrowRight" size={15} />
                      Abrir
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-small"
                      onClick={() => onDeleteModel(model.id)}
                      aria-label={`Eliminar modelo ${model.name}`}
                      title="Eliminar modelo"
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
