import { useEffect, useMemo, useState } from 'react';
import {
  extractRestrictionId,
  formatDateTime,
  formatDuration,
  formatTimeValue,
  isUnboundedValue,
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
    return run.tool === 'parse' ? 'Sintaxis válida' : 'Schedulable';
  }
  if (parsed.status === 'NOT_SCHEDULABLE') return 'No schedulable';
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
            <span className="unbounded" title={`Sin cota (${item.value})`}>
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
  const [view, setView] = useState<'summary' | 'raw'>('summary');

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
    return parts.join('\n') || '(sin salida)';
  }, [run]);

  const handleCopy = async () => {
    const ok = await copyToClipboard(rawText);
    onNotify(ok ? 'Salida copiada al portapapeles' : 'No se pudo copiar al portapapeles');
  };

  const handleDownloadRaw = () => {
    if (!run) return;
    downloadTextFile(
      `${slugifyModelName(run.modelName)}-${run.tool}.txt`,
      rawText + '\n',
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
    <section className="panel results-panel" aria-label="Resultados del análisis" data-testid="results-panel">
      <div className="panel-head results-head">
        <div className="panel-head-left">
          <span className="panel-icon">
            <Icon name="shieldCheck" size={18} />
          </span>
          <div>
            <p className="eyebrow">Salida interpretada</p>
            <h2>Resultados</h2>
          </div>
          {running && (
            <span className="badge tone-info" data-testid="result-status-badge">
              <Icon name="loader" size={14} className="spin" />
              Ejecutando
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
            <span className="badge tone-neutral">Sin ejecutar</span>
          )}
        </div>
        {run && parsed && !running && (
          <div className="result-actions">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={handleCopy}
              title="Copiar la salida en bruto"
            >
              <Icon name="copy" size={15} />
              Copiar
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={handleDownloadRaw}
              title="Descargar la salida MAST en bruto (.txt)"
              data-testid="export-raw-button"
            >
              <Icon name="download" size={15} />
              .txt
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={handleDownloadJson}
              title="Exportar resultados y resumen (.json)"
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
              <h3>Ejecutando {toolInfo.name} en WebAssembly…</h3>
              <p>
                Motor MAST compilado a WASM ejecutándose en local. Tiempo transcurrido:{' '}
                <strong>{formatDuration(elapsedMs)}</strong> de {formatDuration(timeoutMs)}.
              </p>
              <p className="muted">
                La interfaz sigue disponible; puedes cancelar la ejecución en
                cualquier momento.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-danger"
              onClick={onCancel}
              data-testid="cancel-run-button"
            >
              <Icon name="ban" size={16} />
              Cancelar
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
            <h3>Aún no hay resultados</h3>
            <p>
              Carga un ejemplo o escribe un modelo MAST, elige una herramienta
              (por ejemplo <code>default</code> o <code>classic_rm</code>) y pulsa{' '}
              <strong>Ejecutar análisis</strong>. Todo se calcula en tu navegador.
            </p>
            <div className="empty-actions">
              {onQuickExample && (
                <button type="button" className="btn btn-secondary btn-small" onClick={onQuickExample}>
                  <Icon name="folderOpen" size={15} />
                  Probar con caseva_example
                </button>
              )}
              {onNewTemplate && (
                <button type="button" className="btn btn-ghost btn-small" onClick={onNewTemplate}>
                  <Icon name="fileText" size={15} />
                  Usar plantilla monoprocesador
                </button>
              )}
            </div>
            <ul className="empty-hints">
              <li>El motor es el código Ada real de MAST compilado a WebAssembly.</li>
              <li>Sin servidor ni red: el modelo nunca sale de tu equipo.</li>
              <li>El historial y los modelos se guardan en este navegador.</li>
            </ul>
          </div>
        </div>
      )}

      {!running && run && parsed && (
        <>
          <div className="result-view-tabs" role="tablist" aria-label="Vista de resultados">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'summary'}
              className={`result-view-tab ${view === 'summary' ? 'active' : ''}`}
              onClick={() => setView('summary')}
              data-testid="result-tab-summary"
            >
              <Icon name="list" size={15} />
              Resumen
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
              Salida MAST en bruto
              <span className="tab-count">
                {run.outcome.stdout ? run.outcome.stdout.split('\n').length : 0}
              </span>
            </button>
          </div>

          {view === 'raw' ? (
            <div className="results-body">
              <div className="raw-meta">
                <span>
                  <strong>{run.tool}</strong> {run.options.length > 0 && `· ${run.options.join(' ')}`} · modelo{' '}
                  <code>{run.modelName}</code>
                </span>
                <span>
                  {formatDateTime(run.createdAt)} · {formatDuration(parsed.durationMs)} ·
                  código de salida {parsed.exitCode ?? '—'}
                </span>
              </div>
              <pre className="raw-output" data-testid="raw-output">
                {run.outcome.stdout || '(sin salida en stdout)'}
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
                  <h3 className="subsection-title">Error del motor</h3>
                  <pre className="raw-output raw-stderr">{run.outcome.error}</pre>
                </>
              )}
            </div>
          ) : (
            <div className="results-body">
              <div className="result-meta">
                <span className="chip" title="Herramienta ejecutada">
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
                  {formatDateTime(run.createdAt)} · {formatDuration(parsed.durationMs)} · salida{' '}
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
                        Error de sintaxis en la línea {parsed.parseError.line}, columna{' '}
                        {parsed.parseError.col}. Revisa paréntesis, comas, punto y coma y
                        campos obligatorios en esa zona del modelo.
                      </p>
                    )}
                    {parsed.status === 'ERROR' && extractRestrictionId(parsed.errorMessage) && (
                      <p className="alert-detail">
                        Restricción incumplida: <code>{extractRestrictionId(parsed.errorMessage)}</code>.
                        Prueba otra herramienta o adapta el modelo (por ejemplo,{' '}
                        <code>default</code> suele aceptar más modelos que las herramientas
                        específicas).
                      </p>
                    )}
                    {parsed.status === 'TIMEOUT' && (
                      <p className="alert-detail">
                        Puedes aumentar el tiempo máximo en la barra de configuración o
                        probar una herramienta más ligera.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {parsed.status === 'DONE' && run.tool === 'parse' && (
                <div className="alert alert-success" role="status">
                  <Icon name="checkCircle" size={20} />
                  <div>
                    <p className="alert-title">El modelo es válido</p>
                    <p className="alert-text">
                      MAST {parsed.version ? `(${parsed.version})` : ''} ha leído el modelo sin
                      errores. Ya puedes ejecutar el análisis que quieras.
                    </p>
                  </div>
                </div>
              )}

              {parsed.status !== 'DONE' && parsed.status !== 'NOT_SCHEDULABLE' && parsed.status !== 'ERROR' && parsed.status !== 'PARSE_ERROR' && (
                <div className="alert alert-warning" role="status">
                  <Icon name="info" size={20} />
                  <div>
                    <p className="alert-title">La ejecución no terminó</p>
                    <p className="alert-text">
                      No hay resultados estructurados que mostrar. Consulta la pestaña de
                      salida en bruto si necesitas más detalle.
                    </p>
                  </div>
                </div>
              )}

              {parsed.status === 'NOT_SCHEDULABLE' && !parsed.errorMessage && (
                <div className="alert alert-warning" role="status">
                  <Icon name="alertTriangle" size={20} />
                  <div>
                    <p className="alert-title">Requisitos de tiempo no cumplidos</p>
                    <p className="alert-text">
                      MAST ha analizado el modelo, pero el sistema no es schedulable con la
                      herramienta y opciones seleccionadas. Revisa los tiempos de respuesta,
                      la utilización y los avisos.
                    </p>
                  </div>
                </div>
              )}

              {parsed.resultsParseFailed && (
                <div className="alert alert-info" role="status">
                  <Icon name="info" size={20} />
                  <div>
                    <p className="alert-title">No se pudo interpretar la salida estructurada</p>
                    <p className="alert-text">
                      La ejecución terminó correctamente, pero el formato de resultados no
                      se pudo leer. La salida completa está disponible en «Salida MAST en
                      bruto».
                    </p>
                  </div>
                </div>
              )}

              {parsed.status === 'DONE' && run.tool !== 'parse' && (
                <>
                  <div className="metrics-grid">
                    <div className="metric-card" data-testid="result-metric-slack">
                      <span className="metric-label">Slack del sistema</span>
                      <span className="metric-value">
                        {parsed.system.slack ?? '—'}
                      </span>
                      <span className="metric-sub">
                        {parsed.system.slack
                          ? 'Holgura global (opción -s)'
                          : 'Activa «Slack» en opciones para calcularlo'}
                      </span>
                    </div>
                    <div className="metric-card" data-testid="result-metric-utilization">
                      <span className="metric-label">Utilización</span>
                      <span className="metric-value">
                        {parsed.resources.find((r) => r.utilization)?.utilization ?? '—'}
                      </span>
                      <span className="metric-sub">
                        {parsed.resources.find((r) => r.utilization)?.name
                          ? `Procesador ${parsed.resources.find((r) => r.utilization)?.name}`
                          : 'Sin dato de utilización'}
                      </span>
                    </div>
                    <div className="metric-card">
                      <span className="metric-label">Transacciones</span>
                      <span className="metric-value">{parsed.transactions.length}</span>
                      <span className="metric-sub">
                        {parsed.transactions.reduce(
                          (count, tx) => count + tx.timingResults.length,
                          0,
                        )}{' '}
                        resultados de tiempos
                      </span>
                    </div>
                    <div className="metric-card">
                      <span className="metric-label">Peor tiempo de respuesta</span>
                      <span className="metric-value">{maxWorstResponse(parsed)}</span>
                      <span className="metric-sub">Máximo de todos los eventos</span>
                    </div>
                  </div>

                  {parsed.system.extra.length > 0 && (
                    <div className="extra-results">
                      <strong>Otros resultados del sistema:</strong>{' '}
                      {extraItems(parsed.system.extra)}
                    </div>
                  )}

                  {parsed.transactions.length === 0 && parsed.resources.length === 0 && (
                    <div className="alert alert-info" role="status">
                      <Icon name="info" size={20} />
                      <div>
                        <p className="alert-title">Sin resultados estructurados</p>
                        <p className="alert-text">
                          MAST no ha devuelto transacciones ni recursos para esta herramienta.
                          Puedes consultar la salida completa en la pestaña «Salida MAST en
                          bruto».
                        </p>
                      </div>
                    </div>
                  )}

                  {parsed.transactions.length > 0 && (
                    <div className="table-section">
                      <h3 className="subsection-title">
                        Tiempos de respuesta por transacción
                        <span className="count-pill">{parsed.transactions.length}</span>
                      </h3>
                      <div className="table-scroll">
                        <table className="data-table" data-testid="transactions-table">
                          <thead>
                            <tr>
                              <th>Transacción</th>
                              <th>Evento</th>
                              <th>Resp. peor</th>
                              <th>Resp. mejor</th>
                              <th>Jitter</th>
                              <th>Bloqueo</th>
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
                        Recursos de procesamiento
                        <span className="count-pill">{parsed.resources.length}</span>
                      </h3>
                      <div className="table-scroll">
                        <table className="data-table" data-testid="resources-table">
                          <thead>
                            <tr>
                              <th>Recurso</th>
                              <th>Utilización</th>
                              <th>Slack</th>
                              <th>Otros</th>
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
                    <p className="alert-title">Avisos de MAST</p>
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
                    Registro de MAST ({extraMessages.length} líneas)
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
