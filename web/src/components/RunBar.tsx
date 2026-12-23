import {
  ASSIGN_TECHNIQUES,
  buildToolOptions,
  formatOptions,
  getTechniqueInfo,
  getToolInfo,
  TIMEOUT_OPTIONS,
  TOOLS,
  type RunOptionsState,
} from '../lib/tools';
import type { RunConfig } from '../lib/storage';
import { formatDuration } from '../lib/mastOutput';
import { Icon } from './Icon';

interface RunBarProps {
  config: RunConfig;
  onChange: (config: RunConfig) => void;
  running: boolean;
  elapsedMs: number;
  canRun: boolean;
  disabledReason?: string;
  toolHints: Record<string, string>;
  detailsOpen: boolean;
  onToggleDetails: () => void;
  onValidate: () => void;
  onRun: () => void;
  onCancel: () => void;
}

function withArgs(config: RunConfig): RunConfig {
  const args =
    config.tool === 'parse' ? [] : buildToolOptions(config.tool, config.options);
  return { ...config, args };
}

export function RunBar({
  config,
  onChange,
  running,
  elapsedMs,
  canRun,
  disabledReason,
  toolHints,
  detailsOpen,
  onToggleDetails,
  onValidate,
  onRun,
  onCancel,
}: RunBarProps) {
  const effective = withArgs(config);
  const options = effective.options;
  const isParse = effective.tool === 'parse';
  const toolInfo = getToolInfo(effective.tool);
  const hint = toolHints[effective.tool];
  const techniqueInfo = getTechniqueInfo(options.technique);
  const cliPreview = `mast_analysis ${effective.tool}${
    effective.args.length > 0 ? ` ${effective.args.join(' ')}` : ''
  } model.txt`;

  const updateOptions = (patch: Partial<RunOptionsState>) => {
    const nextOptions: RunOptionsState = { ...options, ...patch };
    if (patch.assign === true) nextOptions.ceilings = true;
    onChange(withArgs({ ...effective, options: nextOptions }));
  };

  return (
    <section className="panel runbar compact-runbar" aria-label="Run configuration">
      <div className="runbar-summary">
        <div className="runbar-summary-text" data-testid="run-summary">
          <span className="run-summary-item">
            <span className="run-summary-label">Analysis:</span>{' '}
            <strong>{toolInfo.name}</strong>{' '}
            <code>{effective.tool}</code>
          </span>
          <span className="run-summary-item">
            <span className="run-summary-label">Assignment:</span>{' '}
            {options.assign ? (
              <strong>{techniqueInfo.label}</strong>
            ) : (
              'Off'
            )}
          </span>
          <span className="run-summary-item">
            <span className="run-summary-label">Slack:</span>{' '}
            {options.slacks ? 'On' : 'Off'}
          </span>
          {(options.ceilings || options.assign) && (
            <span className="run-summary-item">
              <span className="run-summary-label">Ceilings:</span> On
            </span>
          )}
          {options.verbose && (
            <span className="run-summary-item">
              <span className="run-summary-label">Verbose:</span> On
            </span>
          )}
          {running && (
            <span className="run-summary-item run-summary-running" role="status">
              Running… {formatDuration(elapsedMs)}
            </span>
          )}
        </div>
        <div className="runbar-actions">
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={onToggleDetails}
            aria-expanded={detailsOpen}
            aria-controls="runbar-details"
            data-testid="runbar-details-toggle"
          >
            <Icon name="sliders" size={15} />
            {detailsOpen ? 'Hide details' : 'Details'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onValidate}
            disabled={running || !canRun}
            title={
              canRun
                ? 'Validate model syntax with parse (does not create a snapshot)'
                : disabledReason
            }
            data-testid="validate-button"
          >
            <Icon name="shieldCheck" size={17} />
            Validate
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onRun}
            disabled={running || !canRun}
            title={canRun ? undefined : disabledReason}
            data-testid="run-button"
          >
            <Icon
              name={running ? 'loader' : 'play'}
              size={17}
              className={running ? 'spin' : undefined}
            />
            {running ? 'Running…' : 'Run analysis'}
          </button>
          {running && (
            <button
              type="button"
              className="btn btn-danger"
              onClick={onCancel}
              data-testid="cancel-button"
            >
              <Icon name="ban" size={16} />
              Cancel
            </button>
          )}
        </div>
      </div>

      {detailsOpen && (
        <div className="runbar-details" id="runbar-details" data-testid="runbar-details">
          <div className="runbar-grid">
            <label className="field field-analysis">
              <span>Analysis</span>
              <select
                value={effective.tool}
                onChange={(event) =>
                  onChange(withArgs({ ...effective, tool: event.target.value }))
                }
                disabled={running}
                data-testid="tool-select"
                aria-describedby="tool-hint"
              >
                {TOOLS.map((item) => {
                  const incompatible = toolHints[item.id];
                  return (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.id})
                      {incompatible ? ` — ${incompatible}` : ''}
                    </option>
                  );
                })}
              </select>
            </label>

            <div className="field field-assignment">
              <span>Assignment</span>
              <label className="toggle-row">
                <input
                  type="checkbox"
                  checked={options.assign}
                  onChange={(event) => updateOptions({ assign: event.target.checked })}
                  disabled={running || isParse}
                  data-testid="opt-assign"
                />
                <span>
                  Assign priorities / scheduling parameters <code>-p</code>
                </span>
              </label>
              {options.assign && (
                <>
                  <select
                    value={options.technique}
                    onChange={(event) =>
                      onChange(
                        withArgs({
                          ...effective,
                          options: { ...options, technique: event.target.value },
                        }),
                      )
                    }
                    disabled={running}
                    data-testid="technique-select"
                    aria-label="Assignment technique"
                  >
                    {ASSIGN_TECHNIQUES.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                  <span className="field-hint">{techniqueInfo.description}</span>
                </>
              )}
            </div>

            <div className="field field-options">
              <span>Options</span>
              <div className="check-group">
                <label className="check-pill" title="Calculate slacks and utilization (-s)">
                  <input
                    type="checkbox"
                    checked={options.slacks}
                    onChange={(event) => updateOptions({ slacks: event.target.checked })}
                    disabled={running || isParse}
                    data-testid="opt-slacks"
                  />
                  <span>Slack (-s)</span>
                </label>
                <label
                  className="check-pill"
                  title={
                    options.assign
                      ? 'Assignment implies ceilings (-c is locked on)'
                      : 'Calculate resource ceilings (-c)'
                  }
                >
                  <input
                    type="checkbox"
                    checked={options.ceilings || options.assign}
                    onChange={(event) => updateOptions({ ceilings: event.target.checked })}
                    disabled={running || isParse || options.assign}
                    data-testid="opt-ceilings"
                  />
                  <span>
                    Ceilings (-c)
                    {options.assign && <span className="lock-note"> implied by assignment</span>}
                  </span>
                </label>
              </div>
            </div>
          </div>

          <p className="runbar-hint" id="tool-hint">
            <Icon name="info" size={14} />
            <span>
              <strong>{toolInfo.name}</strong>: {toolInfo.description}
              {toolInfo.restrictionHint && (
                <>
                  {' '}
                  <em>Restriction hint: {toolInfo.restrictionHint}</em>
                </>
              )}
              {hint && (
                <>
                  {' '}
                  <em className="likely-incompatible">Likely incompatible: {hint}</em>
                </>
              )}
            </span>
          </p>

          <details className="advanced-box" data-testid="run-advanced">
            <summary>
              <Icon name="sliders" size={15} />
              Advanced (verbose, timeout, CLI preview)
            </summary>
            <div className="advanced-grid">
              <label className="check-pill" title="Detailed MAST output (-v, verbose)">
                <input
                  type="checkbox"
                  checked={options.verbose}
                  onChange={(event) => updateOptions({ verbose: event.target.checked })}
                  disabled={running || isParse}
                  data-testid="opt-verbose"
                />
                <span>Verbose (-v)</span>
              </label>
              <label className="field field-timeout">
                <span>Maximum time</span>
                <select
                  value={effective.timeoutMs}
                  onChange={(event) =>
                    onChange(
                      withArgs({
                        ...effective,
                        timeoutMs: Number(event.target.value),
                      }),
                    )
                  }
                  disabled={running}
                  data-testid="timeout-select"
                >
                  {TIMEOUT_OPTIONS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="cli-preview">
                <span className="cli-preview-label">Equivalent CLI command</span>
                <code data-testid="cli-preview">{cliPreview}</code>
                {effective.args.length > 0 && (
                  <span className="field-hint">
                    Options: {formatOptions(effective.args)}
                  </span>
                )}
              </div>
            </div>
          </details>
          {!canRun && disabledReason && (
            <p className="runbar-blocked" role="status" data-testid="run-disabled-reason">
              {disabledReason}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
