import type { VisualModel, VisualTask, VisualValidation } from '../lib/mastModel';
import {
  assignRateMonotonicPriorities,
  createVisualTask,
} from '../lib/mastModel';
import { Icon } from './Icon';

export interface VisualParseState {
  ok: boolean;
  message: string;
}

interface VisualEditorProps {
  model: VisualModel;
  onChange: (model: VisualModel) => void;
  previewText: string;
  validation: VisualValidation;
  parseState: VisualParseState | null;
  running: boolean;
  onUseInText: () => void;
  onDownload: () => void;
  onCopy: () => void;
  onValidate: () => void;
}

export function VisualEditor({
  model,
  onChange,
  previewText,
  validation,
  parseState,
  running,
  onUseInText,
  onDownload,
  onCopy,
  onValidate,
}: VisualEditorProps) {
  const isEdf = model.schedulerPolicy === 'edf';

  const updateTask = (id: string, patch: Partial<VisualTask>) => {
    onChange({
      ...model,
      tasks: model.tasks.map((task) =>
        task.id === id ? { ...task, ...patch } : task,
      ),
    });
  };

  const handlePeriodChange = (task: VisualTask, period: string) => {
    const patch: Partial<VisualTask> = { period };
    if (task.deadline === task.period || task.deadline.trim() === '') {
      patch.deadline = period;
    }
    updateTask(task.id, patch);
  };

  const handleAddTask = () => {
    const count = model.tasks.length + 1;
    const existing = new Set(model.tasks.map((task) => task.name.toLowerCase()));
    let name = `tarea_${count}`;
    let suffix = count;
    while (existing.has(name.toLowerCase())) {
      suffix += 1;
      name = `tarea_${suffix}`;
    }
    const task = createVisualTask({
      name,
      period: '30',
      execution: '2',
      deadline: '30',
      priority: '1',
    });
    onChange({ ...model, tasks: [...model.tasks, task] });
  };

  const handleDeleteTask = (id: string) => {
    onChange({ ...model, tasks: model.tasks.filter((task) => task.id !== id) });
  };

  const handleAssignRm = () => {
    onChange({
      ...model,
      tasks: assignRateMonotonicPriorities(model.tasks),
    });
  };

  const utilization = validation.utilization;
  const utilTone = utilization > 100 ? 'danger' : utilization > 80 ? 'warning' : 'ok';

  return (
    <div className="visual-editor" data-testid="visual-editor">
      <section className="form-section">
        <div className="section-title">
          <div>
            <h3>Procesador y planificador</h3>
            <p className="section-subtitle">
              Un recurso <code>Regular_Processor</code> y un planificador primario.
            </p>
          </div>
        </div>
        <div className="form-grid form-grid-3">
          <label className="field">
            <span>Nombre del procesador</span>
            <input
              type="text"
              value={model.processorName}
              spellCheck={false}
              autoCapitalize="off"
              onChange={(event) =>
                onChange({ ...model, processorName: event.target.value })
              }
              placeholder="cpu_1"
            />
          </label>
          <label className="field">
            <span>Planificador</span>
            <select
              value={model.schedulerPolicy}
              onChange={(event) =>
                onChange({
                  ...model,
                  schedulerPolicy: event.target.value as VisualModel['schedulerPolicy'],
                })
              }
            >
              <option value="fixed_priority">Fixed_Priority (prioridades fijas)</option>
              <option value="edf">EDF (plazo como prioridad)</option>
            </select>
          </label>
          <label className="field">
            <span>Cambio de contexto (peor caso)</span>
            <input
              type="number"
              min="0"
              step="any"
              value={model.contextSwitch}
              onChange={(event) =>
                onChange({ ...model, contextSwitch: event.target.value })
              }
              placeholder="0.00"
            />
          </label>
        </div>
      </section>

      <section className="form-section">
        <div className="section-title">
          <div>
            <h3>Tareas periódicas</h3>
            <p className="section-subtitle">
              Cada tarea genera una transacción periódica, una operación{' '}
              <code>Simple</code> y un servidor <code>Regular</code>.
              {!isEdf &&
                ' En Fixed_Priority, un número mayor indica mayor prioridad.'}
            </p>
          </div>
          <div className="section-actions">
            {!isEdf && (
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={handleAssignRm}
                disabled={model.tasks.length === 0}
                title="Ordena por periodo: a menor periodo, mayor prioridad"
              >
                <Icon name="sparkles" size={15} />
                Prioridades RM
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={handleAddTask}
              data-testid="add-task-button"
            >
              <Icon name="plus" size={15} />
              Añadir tarea
            </button>
          </div>
        </div>

        {model.tasks.length === 0 ? (
          <div className="inline-empty">
            No hay tareas. Pulsa «Añadir tarea» para crear la primera.
          </div>
        ) : (
          <div className="task-list">
            {model.tasks.map((task, index) => {
              const label = task.name.trim() || `Tarea ${index + 1}`;
              return (
                <div className="task-card" key={task.id} data-testid={`task-card-${index}`}>
                  <div className="task-card-head">
                    <span className="task-index">Tarea {index + 1}</span>
                    <span className="task-derived">{label}</span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-small"
                      onClick={() => handleDeleteTask(task.id)}
                      aria-label={`Eliminar ${label}`}
                      title="Eliminar tarea"
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                  <div className={`task-fields ${isEdf ? 'task-fields-edf' : ''}`}>
                    <label className="field">
                      <span>Nombre</span>
                      <input
                        type="text"
                        value={task.name}
                        spellCheck={false}
                        autoCapitalize="off"
                        onChange={(event) =>
                          updateTask(task.id, { name: event.target.value })
                        }
                        placeholder="tarea"
                        data-testid={`task-name-${index}`}
                      />
                    </label>
                    <label className="field">
                      <span>
                        Periodo <em>T</em>
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={task.period}
                        onChange={(event) =>
                          handlePeriodChange(task, event.target.value)
                        }
                        placeholder="10"
                        data-testid={`task-period-${index}`}
                      />
                    </label>
                    <label className="field">
                      <span>
                        Ejecución <em>C</em>
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={task.execution}
                        onChange={(event) =>
                          updateTask(task.id, { execution: event.target.value })
                        }
                        placeholder="2"
                        data-testid={`task-execution-${index}`}
                      />
                    </label>
                    <label className="field">
                      <span>
                        Plazo <em>D</em>
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={task.deadline}
                        onChange={(event) =>
                          updateTask(task.id, { deadline: event.target.value })
                        }
                        placeholder="10"
                        data-testid={`task-deadline-${index}`}
                      />
                    </label>
                    {!isEdf && (
                      <label className="field">
                        <span>Prioridad</span>
                        <input
                          type="number"
                          min="1"
                          max="1000"
                          step="1"
                          value={task.priority}
                          onChange={(event) =>
                            updateTask(task.id, { priority: event.target.value })
                          }
                          placeholder="1"
                          data-testid={`task-priority-${index}`}
                        />
                      </label>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="utilization-box">
          <div className="utilization-head">
            <span>
              Utilización total <strong>U = Σ C/T</strong>
            </span>
            <span className={`utilization-value tone-${utilTone}`}>
              {Number.isFinite(utilization) ? `${utilization.toFixed(2)} %` : '—'}
            </span>
          </div>
          <div
            className="bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, Math.round(utilization || 0))}
            aria-label="Utilización total del procesador"
          >
            <div
              className={`bar-fill bar-${utilTone}`}
              style={{ width: `${Math.min(100, Math.max(0, utilization || 0))}%` }}
            />
          </div>
        </div>

        {validation.errors.length > 0 && (
          <div className="alert alert-danger" role="alert">
            <Icon name="alertOctagon" size={18} />
            <div>
              <p className="alert-title">Corrige los campos del formulario</p>
              <ul className="alert-list">
                {validation.errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
        {validation.warnings.length > 0 && (
          <div className="alert alert-warning">
            <Icon name="alertTriangle" size={18} />
            <div>
              <p className="alert-title">Avisos</p>
              <ul className="alert-list">
                {validation.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>

      <section className="form-section preview-section">
        <div className="section-title">
          <div>
            <h3>Vista previa del modelo MAST</h3>
            <p className="section-subtitle">
              Este es el <code>.txt</code> que se ejecutará y que puedes llevar al
              editor de texto libre.
            </p>
          </div>
          <div className="section-actions">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={onCopy}
            >
              <Icon name="copy" size={15} />
              Copiar
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={onDownload}
            >
              <Icon name="download" size={15} />
              Descargar .txt
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={onUseInText}
              data-testid="use-in-text-button"
            >
              <Icon name="arrowRight" size={15} />
              Usar en editor de texto
            </button>
            <button
              type="button"
              className="btn btn-primary btn-small"
              onClick={onValidate}
              disabled={running || !validation.valid}
              data-testid="visual-validate-button"
              title={
                validation.valid
                  ? 'Valida el modelo generado ejecutando parse'
                  : 'Corrige los errores del formulario antes de validar'
              }
            >
              <Icon name={running ? 'loader' : 'shieldCheck'} size={15} className={running ? 'spin' : undefined} />
              Validar con parse
            </button>
          </div>
        </div>

        {parseState && (
          <div
            className={`alert ${parseState.ok ? 'alert-success' : 'alert-danger'}`}
            role="status"
            data-testid="visual-parse-state"
          >
            <Icon name={parseState.ok ? 'checkCircle' : 'alertOctagon'} size={18} />
            <div>
              <p className="alert-title">
                {parseState.ok ? 'Modelo válido' : 'MAST ha rechazado el modelo'}
              </p>
              <p className="alert-text">{parseState.message}</p>
            </div>
          </div>
        )}

        <div className="preview-box">
          <pre className="code-preview" data-testid="visual-preview">
            {previewText}
          </pre>
        </div>
      </section>
    </div>
  );
}
