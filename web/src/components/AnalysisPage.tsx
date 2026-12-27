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
  operationNames: string[];
  run: RunView | null;
  parsed: ParsedRun | null;
  stale: boolean;
  onValidate: () => void;
  onRun: () => void;
  onCancel: () => void;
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
  operationNames,
  run,
  parsed,
  stale,
  onValidate,
  onRun,
  onCancel,
  onSaveAssigned,
  onNotify,
  onJumpToLine,
  onOpenVisual,
}: AnalysisPageProps) {
  return (
    <div className="analysis-page" data-testid="analysis-page">
      <RunBar
        config={normalizeRunConfig(config)}
        onChange={onConfigChange}
        running={runningThisCase}
        busy={busy}
        canRun={canRun}
        disabledReason={disabledReason}
        toolHints={toolHints}
        operationNames={operationNames}
        onValidate={onValidate}
        onRun={onRun}
        onCancel={onCancel}
      />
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
          onSaveAssigned={onSaveAssigned}
          onJumpToLine={onJumpToLine}
          onOpenVisual={onOpenVisual}
        />
      </div>
    </div>
  );
}
