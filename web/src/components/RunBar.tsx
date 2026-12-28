import { useEffect, useRef, useState } from 'react';
import {
  ASSIGN_TECHNIQUES,
  buildToolOptions,
  TIMEOUT_OPTIONS,
  TOOLS,
  type RunOptionsState,
} from '../lib/tools';
import type { RunConfig } from '../lib/storage';
import { HelpTip } from './HelpTip';
import { Icon } from './Icon';

interface RunBarProps {
  config: RunConfig;
  onChange: (config: RunConfig) => void;
  running: boolean;
  busy?: boolean;
  canRun: boolean;
  disabledReason?: string;
  toolHints: Record<string, string>;
  operationNames: string[];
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
  canRun,
  disabledReason,
  toolHints,
  operationNames,
  onValidate,
  onRun,
  onCancel,
}: RunBarProps) {
  const effective = withArgs(config);
  const options = effective.options;
  const isParse = effective.tool === 'parse';
  const selectedOperationSlack = options.operationSlack ?? '';
  const resolvedOperationSlackOption =
    operationNames.find(
      (name) => name.toLowerCase() === selectedOperationSlack.toLowerCase(),
    ) ?? selectedOperationSlack;
  const hasSelectedOperationSlackOption =
    selectedOperationSlack !== '' &&
    operationNames.some(
      (name) => name.toLowerCase() === selectedOperationSlack.toLowerCase(),
    );

  const updateOptions = (patch: Partial<RunOptionsState>) => {
    const nextOptions: RunOptionsState = { ...options, ...patch };
    if (patch.assign === true) nextOptions.ceilings = true;
    onChange(withArgs({ ...effective, options: nextOptions }));
  };

  const [advancedOpen, setAdvancedOpen] = useState(false);
  const advancedRef = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (!advancedOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        advancedRef.current &&
        !advancedRef.current.contains(event.target as Node)
      ) {
        setAdvancedOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAdvancedOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [advancedOpen]);

  return (
    <div className="analysis-runbar-wrap" data-testid="runbar-details">
      <div
        className="visual-page-toolbar analysis-toolbar"
        data-testid="analysis-toolbar"
      >
        <div className="visual-toolbar-actions analysis-toolbar-actions">
          <button
            type="button"
            className="btn btn-success btn-small analysis-run-button"
            onClick={onRun}
            disabled={busy || !canRun}
            title={canRun ? undefined : disabledReason}
            data-testid="run-button"
          >
            <Icon
              name={running ? 'loader' : 'play'}
              size={13}
              className={running ? 'spin' : undefined}
            />
            {running ? 'Running…' : 'Run analysis'}
          </button>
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
            <Icon name="shieldCheck" size={13} />
            Validate
          </button>
          <span
            className="simple-toolbar-separator"
            role="separator"
            aria-orientation="vertical"
          />

          <select
            value={effective.tool}
            onChange={(event) =>
              onChange(withArgs({ ...effective, tool: event.target.value }))
            }
            disabled={running}
            data-testid="tool-select"
            aria-label="Analysis tool"
            aria-describedby="tool-hint"
            title="Analysis tool"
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
          <HelpTip
            label="Analysis tool"
            testId="analysis-tool-help"
            text="MAST analysis backend (mast_analysis <tool>). default selects a method compatible with the model structure; explicit tools require specific processor/scheduler/transaction classes and may use sufficient (approximate) or exact offset-based tests."
          />

          <span className="analysis-toolbar-check analysis-assignment-control">
            <select
              value={options.assign ? options.technique : 'none'}
              onChange={(event) => {
                const value = event.target.value;
                const nextOptions: RunOptionsState =
                  value === 'none'
                    ? { ...options, assign: false, technique: 'default' }
                    : {
                        ...options,
                        assign: true,
                        technique: value,
                        ceilings: true,
                      };
                onChange(withArgs({ ...effective, options: nextOptions }));
              }}
              disabled={busy || running || isParse}
              data-testid="technique-select"
              aria-label="Assignment technique"
              title="Assignment: choose No assignment or a MAST assignment technique (-p)"
            >
              <option value="none">No assignment</option>
              {ASSIGN_TECHNIQUES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            <HelpTip
              label="Assign parameters"
              testId="assign-help"
              text="Let MAST assign priorities or scheduling parameters (-p). Choose No assignment or an assignment technique to compute feasible priorities, deadlines or ceilings (ceilings are implied with -c) from transaction timing."
            />
          </span>

          <span className="analysis-toolbar-check">
            <label
              className="assign-inline-check"
              title={
                options.assign
                  ? 'Assignment implies ceilings (-c is locked on)'
                  : 'Calculate resource ceilings (-c)'
              }
            >
              <input
                type="checkbox"
                checked={options.ceilings || options.assign}
                onChange={(event) =>
                  updateOptions({ ceilings: event.target.checked })
                }
                disabled={busy || isParse || options.assign}
                data-testid="opt-ceilings"
              />
              <strong>Ceilings</strong>
            </label>
            <HelpTip
              label="Ceilings"
              testId="ceilings-help"
              text="Enables MAST -c: computes the priority ceiling of every shared resource (maximum priority of tasks that can lock it) for immediate-ceiling or stack-resource-policy (SRP) blocking analysis. It is implied and locked on when -p assignment is enabled."
            />
          </span>

          <span className="analysis-toolbar-check">
            <label
              className="assign-inline-check"
              title="Calculate slacks and utilization (-s)"
            >
              <input
                type="checkbox"
                checked={options.slacks}
                onChange={(event) =>
                  updateOptions({ slacks: event.target.checked })
                }
                disabled={busy || isParse}
                data-testid="opt-slacks"
              />
              <strong>Slacks</strong>
            </label>
            <HelpTip
              label="Slack and utilization"
              testId="slack-help"
              text="Enables MAST -s: computes deadline slack (deadline minus worst-case response time, negative if missed) for the system and each transaction, plus processor utilization (execution demand / available capacity)."
            />
          </span>

          <span className="simple-toolbar-separator" role="separator" aria-orientation="vertical" />
          <span className="analysis-advanced-wrap" ref={advancedRef}>
            <button
              type="button"
              className={`btn btn-secondary btn-small analysis-advanced-button${
                advancedOpen ? ' active' : ''
              }`}
              onClick={() => setAdvancedOpen((value) => !value)}
              aria-expanded={advancedOpen}
              aria-controls="analysis-advanced-panel"
              title="Advanced options: verbose output, operation slack, local/EDF options and timeout"
              data-testid="advanced-options-button"
            >
              <Icon name="sliders" size={13} />
              Advanced options
            </button>
            {advancedOpen && (
              <div
                id="analysis-advanced-panel"
                className="analysis-advanced-panel"
                role="dialog"
                aria-label="Advanced analysis options"
                data-testid="advanced-options-panel"
              >
                <div className="analysis-advanced-head">
                  <strong>Advanced options</strong>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-small"
                    onClick={() => setAdvancedOpen(false)}
                    aria-label="Close advanced options"
                    data-testid="advanced-options-close"
                  >
                    <Icon name="x" size={13} />
                  </button>
                </div>
                <label className="option-row analysis-advanced-check">
                  <input
                    type="checkbox"
                    checked={options.verbose}
                    onChange={(event) =>
                      updateOptions({ verbose: event.target.checked })
                    }
                    disabled={busy || isParse}
                    data-testid="opt-verbose"
                  />
                  <span>
                    <strong>Verbose output</strong>
                    <small>Detailed MAST output (-v)</small>
                  </span>
                </label>
                <label className="field analysis-advanced-field">
                  <span>Operation slack</span>
                  <select
                    value={resolvedOperationSlackOption}
                    onChange={(event) =>
                      updateOptions({ operationSlack: event.target.value })
                    }
                    disabled={busy || running || isParse}
                    data-testid="operation-slack-select"
                    aria-label="Operation slack"
                    title="Calculate operation slack (-os) for one operation; task Slack is shown only when enabled"
                  >
                    <option value="">Off (-os not used)</option>
                    {operationNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                    {selectedOperationSlack !== '' &&
                      !hasSelectedOperationSlackOption && (
                        <option value={selectedOperationSlack}>
                          {selectedOperationSlack} (not a task operation)
                        </option>
                      )}
                  </select>
                  <small className="field-hint">
                    Runs mast_analysis -os for the selected operation; task Slack is
                    shown only when enabled.
                  </small>
                </label>
                <label className="option-row analysis-advanced-check">
                  <input
                    type="checkbox"
                    checked={options.local}
                    onChange={(event) =>
                      updateOptions({ local: event.target.checked })
                    }
                    disabled={busy || isParse}
                    data-testid="opt-local"
                  />
                  <span>
                    <strong>Local analysis</strong>
                    <small>Enable local analysis mode (-l)</small>
                  </span>
                </label>
                <label className="option-row analysis-advanced-check">
                  <input
                    type="checkbox"
                    checked={options.forceGlobal}
                    onChange={(event) =>
                      updateOptions({ forceGlobal: event.target.checked })
                    }
                    disabled={busy || isParse}
                    data-testid="opt-force-global"
                  />
                  <span>
                    <strong>Force global deadlines</strong>
                    <small>Force global deadline assignment for local analysis (-gsd)</small>
                  </span>
                </label>
                <label className="field analysis-advanced-field">
                  <span>Virtual deadline scale</span>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    value={options.scaleVd}
                    placeholder="1 (MAST default)"
                    onChange={(event) =>
                      updateOptions({
                        scaleVd: event.target.value.replace(/[^\d]/g, ''),
                      })
                    }
                    disabled={busy || isParse}
                    data-testid="opt-scale-vd"
                    aria-label="Virtual deadline scaling factor"
                    title="Scale virtual deadlines (-ds factor)"
                  />
                  <small className="field-hint">
                    Positive integer for -ds; blank uses the MAST default.
                  </small>
                </label>
                <label className="field analysis-advanced-field">
                  <span>Stop factor</span>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    value={options.stopFactor}
                    placeholder="100 (MAST default)"
                    onChange={(event) =>
                      updateOptions({
                        stopFactor: event.target.value.replace(/[^\d]/g, ''),
                      })
                    }
                    disabled={busy || isParse}
                    data-testid="opt-stop-factor"
                    aria-label="Stop factor for non-schedulable assignment"
                    title="Stop factor for assignment when the system is not schedulable (-f factor)"
                  />
                  <small className="field-hint">
                    Positive integer for -f; blank uses the MAST default (100).
                  </small>
                </label>
                <label className="field analysis-advanced-field">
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
                    aria-label="Maximum time"
                    title="Maximum execution time before the engine is stopped; No timeout runs until completion or Cancel"
                  >
                    {TIMEOUT_OPTIONS.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                  <small className="field-hint">
                    Default 30 s. No timeout runs until completion or Cancel.
                  </small>
                </label>
              </div>
            )}
          </span>

          {running && (
            <button
              type="button"
              className="btn btn-danger btn-small analysis-cancel-button"
              onClick={onCancel}
              data-testid="cancel-button"
            >
              <Icon name="ban" size={13} />
              Cancel
            </button>
          )}
        </div>
      </div>

    </div>
  );
}
