import { useState } from 'react';
import type { ParsedRun } from '../lib/mastOutput';
import type { RunView } from '../lib/run';
import type { RunConfig, SavedSystemRecord } from '../lib/storage';
import type { VisualFocusTarget } from '../lib/workbench';
import { normalizeRunConfig } from '../lib/storage';
import { RunBar } from './RunBar';
import { ResultsPanel } from './ResultsPanel';

interface AnalysisPageProps {
  caseRecord: SavedSystemRecord;
  config: RunConfig;
  onConfigChange: (config: RunConfig) => void;
  busy: boolean;
  runningThisCase: boolean;
  elapsedMs: number;
  runningTool: string;
  timeoutMs: number;
  canRun: boolean;
  disabledReason?: string;
  toolHints: Record<string, string>;
  run: RunView | null;
  parsed: ParsedRun | null;
  stale: boolean;
  onValidate: () => void;
  onRun: () => void;
  onCancel: () => void;
  onRunAgain: () => void;
  onSaveAssigned: (content: string, name: string) => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
  onJumpToLine?: (line: number) => void;
  onOpenVisual?: (target: VisualFocusTarget) => void;
}

export function AnalysisPage({
  config,
  onConfigChange,
  busy,
  runningThisCase,
  elapsedMs,
  runningTool,
  timeoutMs,
  canRun,
  disabledReason,
  toolHints,
  run,
  parsed,
  stale,
  onValidate,
  onRun,
  onCancel,
  onRunAgain,
  onSaveAssigned,
  onNotify,
  onJumpToLine,
  onOpenVisual,
}: AnalysisPageProps) {
  // Keep the configuration visible by default and never auto-collapse it
  // when a run/validation starts or completes; the user can still hide it
  // explicitly with the Hide configuration button.
  const [collapsed, setCollapsed] = useState(false);
  const runExpanded = () => {
    setCollapsed(false);
    onRun();
  };
  const validateExpanded = () => {
    setCollapsed(false);
    onValidate();
  };

  return (
    <div className="analysis-page" data-testid="analysis-page">
      <div className="analysis-config-wrap">
        <RunBar
          config={normalizeRunConfig(config)}
          onChange={onConfigChange}
          running={runningThisCase}
          busy={busy}
          elapsedMs={elapsedMs}
          canRun={canRun}
          disabledReason={disabledReason}
          toolHints={toolHints}
          collapsed={collapsed}
          onToggleCollapsed={() => setCollapsed((value) => !value)}
          onValidate={validateExpanded}
          onRun={runExpanded}
          onCancel={onCancel}
        />
      </div>
      <div className="analysis-results-wrap">
        <ResultsPanel
          run={run}
          parsed={parsed}
          running={runningThisCase}
          elapsedMs={elapsedMs}
          runningTool={runningTool}
          timeoutMs={timeoutMs}
          stale={stale}
          onCancel={onCancel}
          onNotify={onNotify}
          onRunAgain={onRunAgain}
          onSaveAssigned={onSaveAssigned}
          onJumpToLine={onJumpToLine}
          onOpenVisual={onOpenVisual}
        />
      </div>
    </div>
  );
}
