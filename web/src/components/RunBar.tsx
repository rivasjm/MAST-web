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
  busy?: boolean;
  elapsedMs: number;
  canRun: boolean;
  disabledReason?: string;
  toolHints: Record<string, string>;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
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
  busy = false,
  elapsedMs,
  canRun,
  disabledReason,
  toolHints,
  collapsed = false,
  onToggleCollapsed,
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
    <section
      className="panel runbar run-inspector"
      aria-label="Analysis configuration"
      data-testid="run-inspector"
    >
      <header className="run-inspector-header">
        <span className="inspector-icon">
          <Icon name="sliders" size={16} />
        </span>
        <div>
          <h2 className="run-inspector-title">Analysis configuration</h2>
          <p className="run-inspector-subtitle">
            {getToolInfo(effective.tool).name}
            {options.assign ? ` · ${techniqueInfo.label}` : ' · Assignment off'}
          </p>
        </div>
        {running && (
          <span className="badge tone-info run-inspector-running">
            <Icon name="loader" size={12} className="spin" />
            Running
          </span>
        )}
        {onToggleCollapsed && (
          <button
            type="button"
            className="btn btn-ghost btn-small run-collapse-button"
            onClick={onToggleCollapsed}
            aria-expanded={!collapsed}
            title={collapsed ? 'Show analysis configuration' : 'Hide analysis configuration'}
            data-testid="analysis-config-collapse"
          >
            {collapsed ? 'Show configuration' : 'Hide configuration'}
          </button>
        )}
      </header>

      {!collapsed && (
      <div className="run-inspector-body" id="runbar-details" data-testid="runbar-details">
        <section className="inspector-section">
          <h3 className="inspector-section-title">Analysis tool</h3>
          <label className="field">
            <span className="visually-hidden">Analysis</span>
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
          <div className="tool-description-box" id="tool-hint">
            <strong>{toolInfo.name}.</strong> {toolInfo.description}
            {toolInfo.restrictionHint && (
              <span className="tool-restriction">
                {' '}
                Restriction hint: {toolInfo.restrictionHint}
              </span>
            )}
            {hint && (
              <span className="hint-warning">Likely incompatible: {hint}.</span>
            )}
          </div>
        </section>

        <section className="inspector-section">
          <h3 className="inspector-section-title">Assignment</h3>
          <label className="option-row">
            <input
              type="checkbox"
              checked={options.assign}
              onChange={(event) => updateOptions({ assign: event.target.checked })}
              disabled={busy || isParse}
              data-testid="opt-assign"
            />
            <span>
              <strong>Assign parameters</strong>
              <small>Let MAST assign priorities or scheduling parameters (-p)</small>
            </span>
          </label>
          {options.assign && (
            <>
              <label className="field">
                <span>Technique</span>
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
              </label>
              <p className="field-hint">{techniqueInfo.description}</p>
            </>
          )}
        </section>

        <section className="inspector-section">
          <h3 className="inspector-section-title">Analysis options</h3>
          <label className="option-row" title="Calculate slacks and utilization (-s)">
            <input
              type="checkbox"
              checked={options.slacks}
              onChange={(event) => updateOptions({ slacks: event.target.checked })}
              disabled={busy || isParse}
              data-testid="opt-slacks"
            />
            <span>
              <strong>Slack and utilization</strong>
              <small>Report system, transaction, and processor slack (-s)</small>
            </span>
          </label>
          <label
            className="option-row"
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
              disabled={busy || isParse || options.assign}
              data-testid="opt-ceilings"
            />
            <span>
              <strong>
                Ceilings
                {options.assign && <span className="lock-note"> · implied by assignment</span>}
              </strong>
              <small>Calculate resource ceilings (-c)</small>
            </span>
          </label>
        </section>

        <section className="inspector-section inspector-section-advanced">
          <details className="advanced-box" data-testid="run-advanced">
            <summary>
              <Icon name="sliders" size={14} />
              Advanced
            </summary>
            <div className="advanced-grid">
              <label className="option-row">
                <input
                  type="checkbox"
                  checked={options.verbose}
                  onChange={(event) => updateOptions({ verbose: event.target.checked })}
                  disabled={busy || isParse}
                  data-testid="opt-verbose"
                />
                <span>
                  <strong>Verbose output</strong>
                  <small>Detailed MAST output (-v)</small>
                </span>
              </label>
              <label className="field">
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
                <span className="cli-preview-label">Equivalent CLI</span>
                <code data-testid="cli-preview">{cliPreview}</code>
                {effective.args.length > 0 && (
                  <span className="field-hint">
                    {formatOptions(effective.args)}
                  </span>
                )}
              </div>
            </div>
          </details>
        </section>
      </div>
      )}

      <footer className="run-inspector-footer">
        <div className="inspector-summary" data-testid="run-summary">
          <span>
            <span className="summary-key">Tool</span> {effective.tool}
          </span>
          <span>
            <span className="summary-key">Assign</span>{' '}
            {options.assign ? techniqueInfo.label : 'Off'}
          </span>
          <span>
            <span className="summary-key">Slack</span> {options.slacks ? 'On' : 'Off'}
          </span>
          {(options.ceilings || options.assign) && (
            <span>
              <span className="summary-key">Ceilings</span> On
            </span>
          )}
          {options.verbose && (
            <span>
              <span className="summary-key">Verbose</span> On
            </span>
          )}
        </div>
        {running && (
          <p className="inspector-running" role="status">
            <Icon name="loader" size={13} className="spin" />
            Running in WebAssembly… {formatDuration(elapsedMs)} /{' '}
            {formatDuration(effective.timeoutMs)}
          </p>
        )}
        {!canRun && disabledReason && (
          <p className="runbar-blocked" role="status" data-testid="run-disabled-reason">
            {disabledReason}
          </p>
        )}
        <div className="inspector-actions">
          <button
            type="button"
            className="btn btn-primary btn-small btn-run"
            onClick={onRun}
            disabled={busy || !canRun}
            title={canRun ? undefined : disabledReason}
            data-testid="run-button"
          >
            <Icon
              name={running ? 'loader' : 'play'}
              size={16}
              className={running ? 'spin' : undefined}
            />
            {running ? 'Running…' : 'Run analysis'}
          </button>
          <div className="inspector-secondary-actions">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={onValidate}
              disabled={busy || !canRun}
              title={
                canRun
                  ? 'Validate model syntax with parse (does not create a snapshot)'
                  : disabledReason
              }
              data-testid="validate-button"
            >
              <Icon name="shieldCheck" size={15} />
              Validate
            </button>
            {running && (
              <button
                type="button"
                className="btn btn-danger btn-small"
                onClick={onCancel}
                data-testid="cancel-button"
              >
                <Icon name="ban" size={14} />
                Cancel
              </button>
            )}
          </div>
        </div>
      </footer>
    </section>
  );
}
