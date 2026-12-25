import { Icon } from './Icon';

interface WorkbenchToolbarProps {
  running: boolean;
  canRun: boolean;
  hasActiveCase: boolean;
  onNewVisual: () => void;
  onNewBlankText: () => void;
  onImportClick: () => void;
  onSaveSnapshot: () => void;
  onValidate: () => void;
  onRun: () => void;
  onCancel: () => void;
  onToggleCases: () => void;
  casesVisible: boolean;
}

export function WorkbenchToolbar({
  running,
  canRun,
  hasActiveCase,
  onNewVisual,
  onNewBlankText,
  onImportClick,
  onSaveSnapshot,
  onValidate,
  onRun,
  onCancel,
  onToggleCases,
  casesVisible,
}: WorkbenchToolbarProps) {
  return (
    <div className="workbench-toolbar" role="toolbar" aria-label="Workbench actions">
      <div className="toolbar-section">
        <button
          type="button"
          className="tb-btn"
          onClick={onToggleCases}
          title={casesVisible ? 'Hide Cases view' : 'Show Cases view'}
          aria-pressed={casesVisible}
          data-testid="toolbar-cases-toggle"
        >
          <Icon name="list" size={15} />
          Cases
        </button>
        <span className="toolbar-separator" />
        <button
          type="button"
          className="tb-btn"
          onClick={onNewVisual}
          title="Create a new visual case"
          data-testid="toolbar-new-visual"
        >
          <Icon name="sliders" size={15} />
          New visual case
        </button>
        <button
          type="button"
          className="tb-btn"
          onClick={onNewBlankText}
          title="Create a new blank text case"
          data-testid="toolbar-new-text"
        >
          <Icon name="fileText" size={15} />
          New text case
        </button>
        <button
          type="button"
          className="tb-btn"
          onClick={onImportClick}
          title="Import one or more MAST .txt models as cases"
          data-testid="toolbar-import"
        >
          <Icon name="upload" size={15} />
          Import .txt
        </button>
      </div>
      <div className="toolbar-section">
        <button
          type="button"
          className="tb-btn"
          onClick={onSaveSnapshot}
          disabled={!hasActiveCase}
          title="Save a snapshot of the active case in History"
          data-testid="toolbar-snapshot"
        >
          <Icon name="save" size={15} />
          Snapshot
        </button>
        <span className="toolbar-separator" />
        <button
          type="button"
          className="tb-btn"
          onClick={onValidate}
          disabled={running || !hasActiveCase || !canRun}
          title="Validate the active case with parse"
          data-testid="toolbar-validate"
        >
          <Icon name="shieldCheck" size={15} />
          Validate
        </button>
        <button
          type="button"
          className="tb-btn tb-btn-primary"
          onClick={onRun}
          disabled={running || !hasActiveCase || !canRun}
          title="Run the analysis for the active case"
          data-testid="toolbar-run"
        >
          <Icon name={running ? 'loader' : 'play'} size={15} className={running ? 'spin' : undefined} />
          {running ? 'Running…' : 'Run analysis'}
        </button>
        <button
          type="button"
          className="tb-btn tb-btn-danger"
          onClick={onCancel}
          disabled={!running}
          title="Stop the running analysis"
          data-testid="toolbar-stop"
        >
          <Icon name="ban" size={14} />
          Stop
        </button>
      </div>
    </div>
  );
}
