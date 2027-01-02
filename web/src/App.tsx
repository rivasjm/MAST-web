import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Header } from './components/Header';
import { SimpleTasksEditor } from './components/SimpleTasksEditor';
import {
  TimelineEditor,
  type TimelineSimulationSnapshot,
  type TimelineStatsUiState,
} from './components/TimelineEditor';
import { TextEditor } from './components/TextEditor';
import {
  VisualEditor,
  type VisualPage,
  type VisualSelectionState,
} from './components/VisualEditor';
import { AnalysisPage } from './components/AnalysisPage';
import { BottomDock } from './components/BottomDock';
import { Explorer } from './components/Explorer';
import { Tabs } from './components/Tabs';
import { Icon } from './components/Icon';
import { useSystemsSidebarResizer } from './components/usePropertiesResizer';
import {
  createDefaultVisualModel,
  createEmptyVisualModel,
  generateMastModel,
  normalizeVisualModel,
  slugifyModelName,
  validateVisualModel,
  type VisualModel,
} from './lib/mastModel';
import { parseMastOutput, type ParsedRun, type RawRunResult } from './lib/mastOutput';
import { normalisePolicy, parseModelStructure, summarizeModelStructure } from './lib/modelStructure';
import { parseMastToVisual } from './lib/mastToVisual';
import { projectSimpleTasks } from './lib/simpleTasks';
import { projectTimelineModel } from './lib/timelineModel';
import type { TimelineSystemProjection } from './lib/timeline';
import { analysisWcrtByTask } from './lib/timelineStats';
import { createZip } from './lib/zip';
import { MastRunner } from './lib/mastRunner';
import { buildToolOptions, TIMEOUT_OPTIONS, TOOLS, type RunOptionsState } from './lib/tools';
import {
  DEFAULT_EXAMPLE_CATALOG,
  VISUAL_TEMPLATE_ORIGIN,
  catalogFromExamplesIndex,
  examplesIndexSignature,
  fetchExamplesIndex,
  type ExampleCatalog,
} from './lib/examples';
import {
  APP_VERSION,
  DEFAULT_OPTIONS,
  SEED_VERSION,
  buildHistoryExport,
  clearDraft,
  clearSnapshots,
  clearSystems,
  clearTimelineSimulations,
  clearValidationStatuses,
  computeResultsHash,
  deleteSnapshot,
  deleteSystem,
  deleteTimelineSimulation,
  deleteValidationStatus,
  getStorageEstimate,
  importHistoryPayload,
  listSnapshots,
  listSystems,
  listTimelineSimulations,
  listValidationStatuses,
  loadDraft,
  loadPreferences,
  loadSeedVersion,
  makeUuid,
  normalizeRunConfig,
  onStorageIssue,
  restoreSnapshotAsCopy,
  saveDraft,
  savePreferences,
  saveSeedVersion,
  saveSnapshot,
  saveSystem,
  saveTimelineSimulation,
  saveValidationStatus,
  setSnapshotPinned,
  uniqueCopyName,
  updateSystemWithRevision,
  type DraftState,
  type Preferences,
  type RunConfig,
  type RunSnapshotRecord,
  type SavedSystemRecord,
  type StorageIssue,
  type SystemDraft,
  type ValidationStatusRecord,
} from './lib/storage';
import { snapshotToRunView, type RunView } from './lib/run';
import { copyToClipboard, downloadBlob, downloadTextFile, readFileAsText } from './lib/download';
import type { BottomTab, EditorPage, LogEntry, ProblemItem, VisualFocusTarget } from './lib/workbench';
import type { MenuDef } from './components/MenuBar';
import {
  THEMES,
  getNextTheme,
  getTheme,
  isThemePreference,
  resolveTheme,
  type ThemeId,
  type ThemePreference,
} from './lib/themes';

type SaveState = 'saved' | 'saving' | 'dirty' | 'conflict';

interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

interface CaseResult {
  run: RunView;
  contextHash: string;
}

interface RunTarget {
  caseId: string;
  caseName: string;
  modelContent: string;
  source: 'visual' | 'text';
  visualModel?: VisualModel;
  runConfig: RunConfig;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function withComputedArgs(config: RunConfig): RunConfig {
  const args =
    config.tool === 'parse' ? [] : buildToolOptions(config.tool, config.options);
  return { ...config, args };
}

function buildValidateConfig(timeoutMs: number): RunConfig {
  return {
    tool: 'parse',
    options: { ...DEFAULT_OPTIONS },
    timeoutMs: Math.min(timeoutMs, 30000),
    args: [],
  };
}

function defaultConfigFromPreferences(prefs: Preferences): RunConfig {
  return normalizeRunConfig({
    tool: prefs.tool,
    options: prefs.options,
    timeoutMs: prefs.timeoutMs,
    args: [],
  });
}

function uniqueLabel(base: string, existingNames: Iterable<string>): string {
  const clean = base.trim() || 'system';
  const names = new Set(Array.from(existingNames, (name) => name.toLowerCase()));
  if (!names.has(clean.toLowerCase())) return clean;
  let index = 2;
  while (names.has(`${clean}_${index}`.toLowerCase())) index += 1;
  return `${clean}_${index}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function defaultPageForSource(source: 'visual' | 'text'): EditorPage {
  return source === 'visual' ? 'visual' : 'text';
}

function isSimpleRecordEligible(record: SavedSystemRecord): boolean {
  if (record.source === 'visual') {
    return projectSimpleTasks(
      normalizeVisualModel(record.visualModel ?? createDefaultVisualModel()),
    ).eligible;
  }
  const parsed = parseMastToVisual(record.textContent);
  return (
    parsed.parsed &&
    parsed.unsupported.length === 0 &&
    projectSimpleTasks(parsed.model).eligible
  );
}

function defaultPageForRecord(record: SavedSystemRecord): EditorPage {
  // Opening a system defaults to the Simple editor when the model fits the
  // simple periodic-task subset, otherwise to the full Visual editor.
  return isSimpleRecordEligible(record) ? 'simple' : 'visual';
}

const EMPTY_TIMELINE_PROJECTION: TimelineSystemProjection = {
  eligible: false,
  reasons: ['No system is open.'],
  processors: [],
  tasks: [],
  resources: [],
  transactions: [],
};

/**
 * The Timeline page always simulates the last saved version of the system,
 * independently of unsaved edits in the Visual/Simple/Text editors.
 */
function projectSavedTimeline(record: SavedSystemRecord): TimelineSystemProjection {
  let model: VisualModel | null = null;
  let parseReason = '';
  if (record.source === 'visual') {
    model = normalizeVisualModel(record.visualModel ?? createDefaultVisualModel());
  } else {
    const parsed = parseMastToVisual(record.textContent);
    if (parsed.parsed && parsed.unsupported.length === 0) {
      model = parsed.model;
    } else {
      parseReason = parsed.parsed
        ? 'The saved text model contains constructs not supported by the Timeline visual model.'
        : 'The saved text model could not be parsed as MAST text.';
    }
  }
  if (!model) {
    return {
      eligible: false,
      reasons: [parseReason],
      processors: [],
      tasks: [],
      resources: [],
      transactions: [],
    };
  }
  return projectTimelineModel(model);
}

function stableConfigKey(config: RunConfig): string {
  return JSON.stringify(config);
}

function comparableModelText(text: string): string {
  return text
    .replace(/\bModel_Name\s*=>[^,\n)]*/i, 'Model_Name =>')
    .replace(/\bModel_Date\s*=>[^,\n)]*/i, 'Model_Date =>')
    .replace(/\s+/g, ' ')
    .trim();
}

interface VisualHistoryState {
  page: VisualPage;
  selection: VisualSelectionState | null;
}

interface AppHistoryState {
  mastWeb: true;
  caseId: string | null;
  page: EditorPage | null;
  visual?: VisualHistoryState;
}

const EDITOR_PAGES: EditorPage[] = [
  'visual',
  'simple',
  'text',
  'analysis',
  'timeline',
];

const VISUAL_PAGES: VisualPage[] = [
  'resources',
  'servers',
  'shared',
  'operations',
  'transactions',
];

function parseAppHistoryState(value: unknown): AppHistoryState | null {
  if (!value || typeof value !== 'object') return null;
  const state = value as Partial<AppHistoryState>;
  if (state.mastWeb !== true) return null;
  const caseId = typeof state.caseId === 'string' ? state.caseId : null;
  const page =
    typeof state.page === 'string' &&
    EDITOR_PAGES.includes(state.page as EditorPage)
      ? (state.page as EditorPage)
      : null;
  let visual: VisualHistoryState | undefined;
  if (state.visual && typeof state.visual === 'object') {
    const raw = state.visual as {
      page?: unknown;
      selection?: unknown;
    };
    if (
      typeof raw.page === 'string' &&
      VISUAL_PAGES.includes(raw.page as VisualPage)
    ) {
      let selection: VisualSelectionState | null | undefined;
      if (raw.selection === null) {
        selection = null;
      } else if (raw.selection && typeof raw.selection === 'object') {
        const rawSelection = raw.selection as Partial<VisualSelectionState>;
        if (
          typeof rawSelection.kind === 'string' &&
          typeof rawSelection.id === 'string'
        ) {
          selection = {
            kind: rawSelection.kind,
            id: rawSelection.id,
            ...(typeof rawSelection.transactionId === 'string'
              ? { transactionId: rawSelection.transactionId }
              : {}),
            ...(rawSelection.eventSource === 'external' ||
            rawSelection.eventSource === 'internal'
              ? { eventSource: rawSelection.eventSource }
              : {}),
          };
        }
      }
      if (selection !== undefined) {
        visual = { page: raw.page as VisualPage, selection };
      }
    }
  }
  return { mastWeb: true, caseId, page, ...(visual ? { visual } : {}) };
}

function appHistoryState(
  caseId: string | null,
  page: EditorPage | null,
  visual?: VisualHistoryState,
): AppHistoryState {
  return {
    mastWeb: true,
    caseId,
    page: caseId ? page : null,
    ...(caseId && page === 'visual' && visual ? { visual } : {}),
  };
}

function latestAnalysisSnapshots(
  snapshots: RunSnapshotRecord[],
): Map<string, RunSnapshotRecord> {
  const latest = new Map<string, RunSnapshotRecord>();
  for (const snapshot of snapshots) {
    if (!snapshot.systemId) continue;
    if (snapshot.reason === 'manual' || snapshot.reason === 'convert') continue;
    const previous = latest.get(snapshot.systemId);
    if (!previous || snapshot.createdAt > previous.createdAt) {
      latest.set(snapshot.systemId, snapshot);
    }
  }
  return latest;
}

export default function App() {
  /* ------------------------------ preferences ----------------------------- */
  const [preferences, setPreferences] = useState<Preferences>(() => loadPreferences());
  const [theme, setTheme] = useState(preferences.theme);
  const [systemDark, setSystemDark] = useState(() =>
    typeof window === 'undefined'
      ? false
      : window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [engineInfoOpen, setEngineInfoOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const resettingRef = useRef(false);
  const [prefsDraft, setPrefsDraft] = useState<Preferences>(preferences);

  /* ------------------------------- draft init ----------------------------- */
  const [initialDraft] = useState<DraftState | null>(() => loadDraft());
  const initialKey = initialDraft?.activeKey || initialDraft?.activeSystemId || 'none';
  const initialEntry = initialDraft?.drafts?.[initialKey] ?? null;
  const initialVisual = normalizeVisualModel(
    initialEntry?.visualModel ?? createDefaultVisualModel(),
  );
  const [systemName, setSystemName] = useState(initialEntry?.name ?? '');
  const [source, setSource] = useState<'visual' | 'text'>(initialEntry?.source ?? 'visual');
  const [textContent, setTextContent] = useState(initialEntry?.textContent ?? '');
  const [textDraft, setTextDraft] = useState(initialEntry?.textContent ?? '');
  const [textDirty, setTextDirty] = useState(false);
  const [visualDirty, setVisualDirty] = useState(false);
  const [textSaving, setTextSaving] = useState(false);
  const [textSaveError, setTextSaveError] = useState<{
    message: string;
    line?: number;
    col?: number;
  } | null>(null);
  const [visualModel, setVisualModel] = useState<VisualModel>(initialVisual);
  const [baseRevision, setBaseRevision] = useState<number | undefined>(
    initialEntry?.baseRevision,
  );
  const [runConfig, setRunConfig] = useState<RunConfig>(
    initialEntry?.runConfig ?? defaultConfigFromPreferences(preferences),
  );
  const [saveState, setSaveState] = useState<SaveState>('saved');

  /* ------------------------------ workbench ------------------------------- */
  const [cases, setCases] = useState<SavedSystemRecord[]>([]);
  const [exampleCatalog, setExampleCatalog] =
    useState<ExampleCatalog>(DEFAULT_EXAMPLE_CATALOG);
  const [snapshots, setSnapshots] = useState<RunSnapshotRecord[]>([]);
  const [, setValidationStatuses] = useState<
    Record<string, ValidationStatusRecord>
  >({});
  const [openCaseIds, setOpenCaseIds] = useState<string[]>(
    initialDraft?.openCaseIds ??
      (initialDraft?.activeSystemId ? [initialDraft.activeSystemId] : []),
  );
  const [activeCaseId, setActiveCaseId] = useState<string | null>(
    initialDraft?.activeSystemId ?? null,
  );
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(
    initialDraft?.activeSystemId ?? null,
  );
  const [casePages, setCasePages] = useState<Record<string, EditorPage>>(
    initialDraft?.casePages ?? {},
  );
  const [visualPages, setVisualPages] = useState<Record<string, VisualPage>>({});
  const [visualFocus, setVisualFocus] = useState<{
    caseId: string;
    token: number;
    target: VisualFocusTarget;
  } | null>(null);
  const [visualSelectionRestore, setVisualSelectionRestore] = useState<{
    caseId: string;
    token: number;
    selection: VisualSelectionState | null;
  } | null>(null);
  const visualSelectionRef = useRef<Record<string, VisualSelectionState | null>>(
    {},
  );
  const [bottomPanelOpen, setBottomPanelOpen] = useState(false);
  const [bottomPanelTab, setBottomPanelTab] = useState<BottomTab>(
    initialDraft?.bottomPanelTab ?? 'problems',
  );
  const [casesVisible, setCasesVisible] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [explorerResetToken, setExplorerResetToken] = useState(0);
  const systemsSidebarResizer = useSystemsSidebarResizer();
  const [storageIssue, setStorageIssue] = useState<StorageIssue | null>(null);
  const [conflict, setConflict] = useState<{
    caseId: string;
    current: SavedSystemRecord;
  } | null>(null);
  const [storageEstimate, setStorageEstimate] = useState<{
    usage?: number;
    quota?: number;
  } | null>(null);
  const [logEntries, setLogEntries] = useState<LogEntry[]>([]);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ------------------------------- results -------------------------------- */
  const [resultsByCase, setResultsByCase] = useState<Record<string, CaseResult>>({});
  const [timelineSimulations, setTimelineSimulations] = useState<
    Record<string, TimelineSimulationSnapshot>
  >({});
  const timelineStatsUiRef = useRef<Record<string, TimelineStatsUiState>>({});
  const [jumpToLine, setJumpToLine] = useState<{
    line: number;
    token: number;
  } | null>(null);

  /* ------------------------------- running -------------------------------- */
  const runner = useMemo(() => new MastRunner(), []);
  const [running, setRunning] = useState(false);
  const [runningCaseId, setRunningCaseId] = useState<string | null>(null);
  const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [runningTool, setRunningTool] = useState('default');
  const [runningTimeout, setRunningTimeout] = useState(30000);

  /* -------------------------------- misc ---------------------------------- */
  const draftsRef = useRef<Record<string, SystemDraft>>(initialDraft?.drafts ?? {});
  const activeCaseIdRef = useRef<string | null>(initialCaseId(initialDraft));
  const systemsRef = useRef<SavedSystemRecord[]>([]);
  const runningRef = useRef(false);
  const convertingRef = useRef(false);
  const textDirtyRef = useRef(false);
  const visualDirtyRef = useRef(false);
  const initializedRef = useRef(false);
  const historyReadyRef = useRef(false);
  const globalImportInputRef = useRef<HTMLInputElement | null>(null);
  const workspaceImportInputRef = useRef<HTMLInputElement | null>(null);

  /* ------------------------------ derived state --------------------------- */
  const sortedCases = useMemo(
    () =>
      [...cases].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
      ),
    [cases],
  );
  const activeCaseRecord = activeCaseId
    ? cases.find((item) => item.id === activeCaseId) ?? null
    : null;
  const activeCaseSavedSignature = useMemo(
    () =>
      activeCaseRecord ? comparableModelText(activeCaseRecord.textContent) : '',
    [activeCaseRecord],
  );
  const activeTimelineSimulation = activeCaseId
    ? timelineSimulations[activeCaseId] ?? null
    : null;
  const timelineOutdated = Boolean(
    activeTimelineSimulation &&
      activeTimelineSimulation.sourceSignature !== activeCaseSavedSignature,
  );
  const activePage: EditorPage = activeCaseId
    ? casePages[activeCaseId] ??
      (activeCaseRecord
        ? defaultPageForRecord(activeCaseRecord)
        : defaultPageForSource(source))
    : 'visual';

  const generated = useMemo(
    () =>
      generateMastModel(
        visualModel,
        systemName.trim() || 'system',
        today(),
      ),
    [visualModel, systemName],
  );
  const validation = generated.validation;
  const previewText = generated.text;
  const currentText = source === 'visual' ? previewText : textContent;
  const operationNames = useMemo(() => {
    if (!currentText.trim()) return [];
    try {
      const structure = parseModelStructure(currentText);
      const seen = new Set<string>();
      const names: string[] = [];
      const addName = (raw: string | undefined) => {
        const name = raw?.trim();
        if (!name) return;
        const key = name.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        names.push(name);
      };
      // Only operations actually executed by task handlers appear in the Task
      // tables, so restrict -os choices to them (not composite sub-operations).
      for (const transaction of structure.transactions) {
        for (const handler of transaction.handlers) {
          addName(handler.operation);
        }
      }
      if (names.length === 0) {
        for (const operation of structure.operations) {
          addName(operation.name);
        }
      }
      return names;
    } catch {
      return [];
    }
  }, [currentText]);
  const hasUnsavedChanges = textDirty || visualDirty;

  const effectiveRunConfig = useMemo(() => withComputedArgs(runConfig), [runConfig]);
  const validationRunConfig = useMemo(
    () => buildValidateConfig(runConfig.timeoutMs),
    [runConfig.timeoutMs],
  );

  const activeResult = activeCaseId ? resultsByCase[activeCaseId] : undefined;
  const currentRun = activeResult?.run ?? null;
  const parsed: ParsedRun | null = useMemo(
    () => (currentRun ? parseMastOutput(currentRun.outcome, currentRun.tool) : null),
    [currentRun],
  );
  const currentHash = useMemo(
    () =>
      computeResultsHash(
        currentText,
        currentRun?.kind === 'validate'
          ? validationRunConfig
          : effectiveRunConfig,
      ),
    [currentText, effectiveRunConfig, validationRunConfig, currentRun?.kind],
  );
  const stale = Boolean(
    activeResult && activeResult.contextHash !== currentHash,
  );

  const timelineWcrtByTask = useMemo(() => {
    if (!currentRun || !parsed || currentRun.kind !== 'analysis') return {};
    return analysisWcrtByTask(
      parsed,
      currentRun.modelContent,
      currentRun.outcome.files?.['assigned_model.txt'],
    );
  }, [currentRun, parsed]);
  const timelineHasAnalysis = Boolean(
    currentRun &&
      parsed &&
      currentRun.kind === 'analysis' &&
      parsed.transactions.length > 0,
  );
  const timelineAnalysisStale = useMemo(() => {
    if (!timelineHasAnalysis || !currentRun || !activeCaseRecord) return false;
    return (
      comparableModelText(currentRun.modelContent) !==
      comparableModelText(currentText)
    );
  }, [timelineHasAnalysis, currentRun, activeCaseRecord, currentText]);

  const toolHints = useMemo(() => {
    const hints: Record<string, string> = {};
    if (!currentText.trim()) return hints;
    let policies = new Set<string>();
    try {
      const structure = parseModelStructure(currentText);
      policies = new Set(
        structure.servers
          .map((server) => normalisePolicy(server.policy))
          .filter(Boolean),
      );
    } catch {
      policies = new Set();
    }
    const hasEdf = policies.has('EDF') || /EDF_Policy/i.test(currentText);
    const hasFixed =
      policies.has('Fixed_Priority') ||
      policies.has('Interrupt_FP') ||
      /Fixed_Priority|Non_Preemptible_FP/i.test(currentText);
    if (hasEdf && !hasFixed) {
      hints.classic_rm = 'requires a Fixed_Priority scheduler';
      hints.non_preemptive_rm = 'requires a Fixed_Priority scheduler';
      hints.non_preemptive_regions = 'requires a Fixed_Priority processor';
    }
    if (hasFixed && !hasEdf) {
      hints.edf_monoprocessor = 'requires an EDF scheduler (EDF_Only)';
    }
    if (!/Secondary_Scheduler/i.test(currentText)) {
      hints.edf_within_priorities =
        'requires a Secondary_Scheduler (EDF within fixed priorities)';
    }
    return hints;
  }, [currentText]);

  const structureSummary = useMemo(
    () => summarizeModelStructure(textContent),
    [textContent],
  );
  const textVisualResult = useMemo(
    () => (source === 'text' ? parseMastToVisual(textContent) : null),
    [source, textContent],
  );
  const textVisualValidation = useMemo(
    () =>
      textVisualResult?.parsed
        ? validateVisualModel(textVisualResult.model)
        : null,
    [textVisualResult],
  );
  const simpleProjection = useMemo(() => {
    if (source === 'text') {
      if (!textVisualResult?.parsed) {
        return {
          eligible: false,
          reasons: ['The text model could not be parsed as MAST text.'],
          tasks: [],
          resources: [],
        };
      }
      if (textVisualResult.unsupported.length > 0) {
        return {
          eligible: false,
          reasons: [
            'The text contains constructs not supported by the simple editor.',
          ],
          tasks: [],
          resources: [],
        };
      }
      return projectSimpleTasks(textVisualResult.model);
    }
    return projectSimpleTasks(visualModel);
  }, [source, visualModel, textVisualResult]);
  const simpleEditorModel =
    source === 'visual'
      ? visualModel
      : textVisualResult?.parsed
        ? textVisualResult.model
        : null;
  const savedTimeline = useMemo(
    () => (activeCaseRecord ? projectSavedTimeline(activeCaseRecord) : null),
    [activeCaseRecord],
  );
  const timelineProjection = savedTimeline ?? EMPTY_TIMELINE_PROJECTION;
  const parsedTextViewable =
    textVisualResult?.parsed === true &&
    (textVisualResult.model.processors.length > 0 ||
      textVisualResult.model.schedulers.length > 0 ||
      textVisualResult.model.servers.length > 0 ||
      textVisualResult.model.sharedResources.length > 0 ||
      textVisualResult.model.operations.length > 0 ||
      textVisualResult.model.transactions.length > 0);
  const showVisualEditor = source === 'visual' || parsedTextViewable;

  useEffect(() => {
    if (activeCaseId) setSelectedCaseId(activeCaseId);
  }, [activeCaseId]);

  useEffect(() => {
    if (!activeCaseId || activePage !== 'simple' || simpleProjection.eligible) {
      return;
    }
    setCasePages((previous) => ({ ...previous, [activeCaseId]: 'visual' }));
  }, [activeCaseId, activePage, simpleProjection.eligible]);

  useEffect(() => {
    if (!activeCaseId || activePage !== 'timeline' || timelineProjection.eligible) {
      return;
    }
    setCasePages((previous) => ({ ...previous, [activeCaseId]: 'visual' }));
  }, [activeCaseId, activePage, timelineProjection.eligible]);

  const canRun = activeCaseId
    ? source === 'visual'
      ? validation.valid && Boolean(previewText.trim())
      : Boolean(textContent.trim())
    : false;
  const disabledReason = !activeCaseId
    ? 'Open a system from the Systems view first.'
    : source === 'visual' && !validation.valid
      ? 'Fix the model problems before running.'
      : source === 'text' && !textContent.trim()
        ? 'The model is empty. Write a MAST model or import a .txt file.'
        : undefined;

  /* -------------------------------- logging -------------------------------- */
  const addLog = useCallback(
    (
      message: string,
      tone: LogEntry['tone'] = 'info',
      caseId: string | null = null,
      caseName?: string,
    ) => {
      const resolvedName =
        caseName ??
        (caseId
          ? systemsRef.current.find((item) => item.id === caseId)?.name
          : undefined);
      const entry: LogEntry = {
        id: makeUuid(),
        timestamp: Date.now(),
        tone,
        message,
        caseId,
        caseName: resolvedName,
      };
      setLogEntries((previous) => [entry, ...previous].slice(0, 250));
    },
    [],
  );

  const showUndoToast = useCallback(
    (message: string, actionLabel: string, onAction: () => void) => {
      setToast({ id: Date.now(), message, tone: 'info', actionLabel, onAction });
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), 9000);
    },
    [],
  );

  const handleStorageError = useCallback(
    (error: unknown, context?: string) => {
      let issue: StorageIssue;
      if (error instanceof Error && 'code' in error) {
        const code = (error as { code: StorageIssue['kind'] }).code;
        issue = { kind: code, message: error.message };
      } else {
        issue = {
          kind: 'error',
          message: `${context ? `${context}: ` : ''}${errorMessage(error)}`,
        };
      }
      setStorageIssue(issue);
      addLog(issue.message, 'error');
    },
    [addLog],
  );

  useEffect(() => {
    const unsubscribe = onStorageIssue((issue) => setStorageIssue(issue));
    return unsubscribe;
  }, []);

  useEffect(() => {
    systemsRef.current = cases;
  }, [cases]);

  const refreshStorageEstimate = useCallback(async () => {
    const estimate = await getStorageEstimate();
    setStorageEstimate(estimate);
  }, []);

  const refreshSnapshots = useCallback(async () => {
    try {
      setSnapshots(await listSnapshots());
      await refreshStorageEstimate();
    } catch (error) {
      handleStorageError(error, 'Could not read History');
    }
  }, [handleStorageError, refreshStorageEstimate]);

  const refreshSystems = useCallback(async () => {
    try {
      const list = await listSystems();
      systemsRef.current = list;
      setCases(list);
    } catch (error) {
      handleStorageError(error, 'Could not read systems');
    }
  }, [handleStorageError]);

  const refreshHistory = useCallback(async () => {
    try {
      const [caseList, snapshotList, statuses] = await Promise.all([
        listSystems(),
        listSnapshots(),
        listValidationStatuses(),
      ]);
      systemsRef.current = caseList;
      setCases(caseList);
      setSnapshots(snapshotList);
      const map: Record<string, ValidationStatusRecord> = {};
      for (const status of statuses) map[status.systemId] = status;
      setValidationStatuses(map);
      await refreshStorageEstimate();
      return { cases: caseList, snapshots: snapshotList };
    } catch (error) {
      handleStorageError(error, 'Could not read local data');
      return null;
    }
  }, [handleStorageError, refreshStorageEstimate]);

  /* ---------------------------- draft persistence ------------------------- */
  const currentDraftEntry = useCallback(
    (): SystemDraft => ({
      name: systemName,
      source,
      textContent,
      visualModel,
      convertedFromVisual: false,
      baseRevision,
      runConfig,
    }),
    [systemName, source, textContent, visualModel, baseRevision, runConfig],
  );

  const persistDraft = useCallback(
    (overrideKey?: string) => {
      const key = overrideKey ?? activeCaseIdRef.current;
      const drafts = { ...draftsRef.current };
      if (key && key !== 'none') {
        drafts[key] = currentDraftEntry();
        draftsRef.current = drafts;
      }
      saveDraft({
        version: 2,
        view: 'workspace',
        activeSystemId: activeCaseIdRef.current,
        selectedExampleId: null,
        editorTab: activePage === 'text' ? 'text' : 'visual',
        activeKey: key ?? 'none',
        drafts,
        openCaseIds,
        casePages,
        bottomPanelTab,
        bottomPanelOpen,
      });
    },
    [
      currentDraftEntry,
      activePage,
      openCaseIds,
      casePages,
      bottomPanelTab,
      bottomPanelOpen,
    ],
  );

  const flushDraft = useCallback(() => {
    persistDraft();
  }, [persistDraft]);

  useEffect(() => {
    const timer = setTimeout(() => {
      persistDraft();
    }, 300);
    return () => clearTimeout(timer);
  }, [persistDraft, activeCaseId, systemName, source, textContent, visualModel, runConfig]);

  /* ------------------------------- effects -------------------------------- */
  const effectiveTheme: ThemeId = resolveTheme(theme, systemDark);
  const previewTheme = getTheme(
    resolveTheme(prefsDraft.theme as ThemePreference, systemDark),
  );

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = effectiveTheme;
    document.documentElement.dataset.scheme = getTheme(effectiveTheme).scheme;
  }, [effectiveTheme]);

  useEffect(() => {
    if (!running || runStartedAt === null) return;
    setElapsedMs(Date.now() - runStartedAt);
    const interval = setInterval(() => {
      setElapsedMs(Date.now() - runStartedAt);
    }, 100);
    return () => clearInterval(interval);
  }, [running, runStartedAt]);

  useEffect(
    () => () => {
      runner.dispose();
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [runner],
  );

  /* ------------------------------ loading state --------------------------- */
  const loadCaseState = useCallback(
    (caseRecord: SavedSystemRecord, draft?: SystemDraft) => {
      const useDraft =
        draft &&
        (draft.baseRevision === caseRecord.revision ||
          draft.baseRevision === undefined);
      const nextSource: 'visual' | 'text' = useDraft ? draft.source : caseRecord.source;
      const nextVisual = normalizeVisualModel(
        (useDraft ? draft.visualModel : caseRecord.visualModel) ??
          createDefaultVisualModel(),
      );
      const nextText = useDraft ? draft.textContent : caseRecord.textContent;
      setSystemName(useDraft ? draft.name : caseRecord.name);
      setSource(nextSource);
      setVisualModel(nextVisual);
      const hasVisualObjects =
        nextVisual.processors.length > 0 ||
        nextVisual.schedulers.length > 0 ||
        nextVisual.servers.length > 0 ||
        nextVisual.sharedResources.length > 0 ||
        nextVisual.operations.length > 0 ||
        nextVisual.transactions.length > 0;
      const resolvedText =
        nextText ||
        (nextSource === 'visual' && hasVisualObjects
          ? generateMastModel(nextVisual, caseRecord.name || 'system', today()).text
          : '');
      const recordVisual = normalizeVisualModel(
        caseRecord.visualModel ?? createDefaultVisualModel(),
      );
      const draftModelDiffers =
        Boolean(useDraft) &&
        (nextSource !== caseRecord.source ||
          resolvedText !== caseRecord.textContent ||
          (nextSource === 'visual' &&
            JSON.stringify(normalizeVisualModel(nextVisual)) !==
              JSON.stringify(recordVisual)));
      const nextVisualDirty = draftModelDiffers && nextSource === 'visual';
      const nextTextDirty = draftModelDiffers && nextSource === 'text';
      setTextContent(resolvedText);
      setTextDraft(resolvedText);
      setTextDirty(nextTextDirty);
      textDirtyRef.current = nextTextDirty;
      setVisualDirty(nextVisualDirty);
      visualDirtyRef.current = nextVisualDirty;
      setTextSaving(false);
      setTextSaveError(null);
      setBaseRevision(caseRecord.revision);
      setRunConfig(
        useDraft && draft.runConfig
          ? normalizeRunConfig(draft.runConfig)
          : normalizeRunConfig(
              caseRecord.analysisConfig ?? defaultConfigFromPreferences(preferences),
            ),
      );
      setSaveState(draftModelDiffers ? 'dirty' : 'saved');
      setConflict(null);
      setJumpToLine(null);
    },
    [preferences],
  );

  const activateCase = useCallback(
    (caseId: string, pageOverride?: EditorPage) => {
      flushDraft();
      const system = systemsRef.current.find((item) => item.id === caseId);
      if (!system) return;
      const draft = draftsRef.current[system.id];
      loadCaseState(system, draft);
      activeCaseIdRef.current = system.id;
      setActiveCaseId(system.id);
      setSelectedCaseId(system.id);
      setCasePages((previous) => {
        const nextPage =
          pageOverride ??
          previous[system.id] ??
          defaultPageForRecord(system);
        return { ...previous, [system.id]: nextPage };
      });
      setSidebarOpen(false);
    },
    [flushDraft, loadCaseState],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = (event: PopStateEvent) => {
      if (!historyReadyRef.current) return;
      const next = parseAppHistoryState(event.state);
      if (!next) return;
      if (!next.caseId) {
        activeCaseIdRef.current = null;
        setActiveCaseId(null);
        setSelectedCaseId(null);
        return;
      }
      const system = systemsRef.current.find((item) => item.id === next.caseId);
      if (!system) {
        const fallback = appHistoryState(null, null);
        window.history.replaceState(fallback, '', window.location.href);
        activeCaseIdRef.current = null;
        setActiveCaseId(null);
        setSelectedCaseId(null);
        return;
      }
      const resolvedPage = next.page ?? defaultPageForRecord(system);
      setOpenCaseIds((previous) =>
        previous.includes(system.id) ? previous : [...previous, system.id],
      );
      const restoreVisualState = () => {
        if (!next.visual) return;
        setVisualPages((previous) => ({
          ...previous,
          [system.id]: next.visual!.page,
        }));
        setVisualSelectionRestore({
          caseId: system.id,
          token: Date.now(),
          selection: next.visual!.selection,
        });
      };
      if (activeCaseIdRef.current === system.id) {
        setSelectedCaseId(system.id);
        setCasePages((previous) => ({
          ...previous,
          [system.id]: resolvedPage,
        }));
        restoreVisualState();
        return;
      }
      restoreVisualState();
      activateCase(system.id, resolvedPage);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activateCase]);

  useEffect(() => {
    if (!historyReadyRef.current || typeof window === 'undefined') return;
    const next = appHistoryState(activeCaseId, activeCaseId ? activePage : null);
    const current = parseAppHistoryState(window.history.state);
    if (
      current &&
      current.caseId === next.caseId &&
      current.page === next.page
    ) {
      return;
    }
    window.history.pushState(next, '', window.location.href);
  }, [activeCaseId, activePage]);

  const openCaseRecord = useCallback(
    (caseRecord: SavedSystemRecord, pageOverride?: EditorPage) => {
      const resolvedPage = pageOverride ?? defaultPageForRecord(caseRecord);
      if (!openCaseIds.includes(caseRecord.id)) {
        setOpenCaseIds((previous) =>
          previous.includes(caseRecord.id) ? previous : [...previous, caseRecord.id],
        );
      }
      if (activeCaseIdRef.current === caseRecord.id) {
        setSelectedCaseId(caseRecord.id);
        if (resolvedPage) {
          setCasePages((previous) => ({ ...previous, [caseRecord.id]: resolvedPage }));
        }
        setSidebarOpen(false);
        return;
      }
      activateCase(caseRecord.id, resolvedPage);
    },
    [openCaseIds, activateCase],
  );

  const closeCaseTab = useCallback(
    (caseId: string) => {
      const index = openCaseIds.indexOf(caseId);
      const remaining = openCaseIds.filter((id) => id !== caseId);
      flushDraft();
      setOpenCaseIds(remaining);
      if (activeCaseIdRef.current === caseId) {
        if (remaining.length > 0) {
          const nextId = remaining[Math.min(index, remaining.length - 1)];
          activateCase(nextId);
        } else {
          activeCaseIdRef.current = null;
          setActiveCaseId(null);
          setSelectedCaseId(null);
        }
      }
      setCasePages((previous) => {
        const next = { ...previous };
        delete next[caseId];
        return next;
      });
    },
    [openCaseIds, flushDraft, activateCase],
  );

  /* ------------------------------ case actions ----------------------------- */
  const caseNames = useCallback(
    () => systemsRef.current.map((item) => item.name),
    [],
  );

  const createCaseRecord = async (options: {
    name: string;
    source: 'visual' | 'text';
    textContent: string;
    visualModel?: VisualModel;
    origin?: string;
    open?: boolean;
    page?: EditorPage;
    logMessage?: string;
    analysisConfig?: RunConfig;
  }): Promise<SavedSystemRecord | null> => {
    flushDraft();
    const now = Date.now();
    const record: SavedSystemRecord = {
      id: makeUuid(),
      name: options.name.trim() || 'system',
      source: options.source,
      textContent: options.textContent,
      visualModel: options.source === 'visual' ? options.visualModel : undefined,
      convertedFromVisual: false,
      analysisConfig:
        options.analysisConfig ?? defaultConfigFromPreferences(preferences),
      origin: options.origin,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await saveSystem(record);
      systemsRef.current = [...systemsRef.current, record];
      setCases((previous) => [...previous, record]);
      if (options.open !== false) {
        openCaseRecord(record, options.page);
      }
      if (options.logMessage) {
        addLog(options.logMessage, 'info', record.id, record.name);
      }
      return record;
    } catch (error) {
      handleStorageError(error, 'Could not create the system');
      return null;
    }
  };

  const handleNewSystem = async () => {
    const model = createEmptyVisualModel();
    const name = uniqueLabel('system', caseNames());
    await createCaseRecord({
      name,
      source: 'visual',
      visualModel: model,
      textContent: '',
      page: 'visual',
      logMessage: `Created system "${name}".`,
    });
  };

  const handleImportFiles = async (fileList: File[] | FileList) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    const created: SavedSystemRecord[] = [];
    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) {
        addLog(`Import failed: "${file.name}" is too large (maximum 5 MB).`, 'error');
        continue;
      }
      try {
        const text = await readFileAsText(file);
        const base = file.name.replace(/\.[^.]+$/, '') || 'model';
        const name = uniqueLabel(base, [
          ...systemsRef.current.map((item) => item.name),
          ...created.map((item) => item.name),
        ]);
        const record = await createCaseRecord({
          name,
          source: 'text',
          textContent: text,
          open: false,
        });
        if (record) created.push(record);
      } catch {
        addLog(`Could not read "${file.name}".`, 'error');
      }
    }
    if (created.length > 0) {
      openCaseRecord(created[0]);
      addLog(
        created.length === 1
          ? `Imported "${created[0].name}" from .txt.`
          : `Imported ${created.length} systems from .txt files.`,
        'info',
        created[0].id,
        created[0].name,
      );
    }
  };

  const handleDownloadCase = (
    caseRecord?: SavedSystemRecord,
    contentOverride?: string,
  ) => {
    const target = caseRecord
      ? {
          name: caseRecord.name,
          content:
            contentOverride ??
            (caseRecord.id === activeCaseId && caseRecord.source === source
              ? currentText
              : caseRecord.textContent),
        }
      : activeCaseRecord
        ? {
            name: caseRecordName(activeCaseRecord),
            content: contentOverride ?? currentText,
          }
        : null;
    if (!target) return;
    const filename = `${slugifyModelName(target.name || 'system')}.txt`;
    downloadTextFile(filename, target.content);
    addLog(`Downloaded ${filename}.`, 'info', activeCaseId, target.name);
  };

  const handleDownloadAllSystemsZip = () => {
    if (cases.length === 0) return;
    const usedNames = new Set<string>();
    const entries = [...cases]
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
      )
      .map((caseRecord) => {
        const base = slugifyModelName(caseRecord.name || 'system');
        let filename = `${base}.txt`;
        let suffix = 2;
        while (usedNames.has(filename.toLowerCase())) {
          filename = `${base}_${suffix}.txt`;
          suffix += 1;
        }
        usedNames.add(filename.toLowerCase());
        return { name: filename, content: caseRecord.textContent };
      });
    const zip = createZip(entries);
    const date = new Date().toISOString().slice(0, 10);
    downloadBlob(
      `mast-web-systems-${date}.zip`,
      new Blob([zip as BlobPart], { type: 'application/zip' }),
    );
    addLog(`Downloaded all systems as ZIP (${entries.length} files).`, 'info');
  };

  function caseRecordName(record: SavedSystemRecord): string {
    return record.id === activeCaseId ? systemName.trim() || record.name : record.name;
  }

  const handleRenameCase = async (id: string, name: string) => {
    const clean = name.trim() || 'system';
    if (activeCaseIdRef.current === id) {
      setSystemName(clean);
      setSaveState('dirty');
      addLog(`Renamed active system to "${clean}".`, 'info', id, clean);
      return;
    }
    const target = systemsRef.current.find((item) => item.id === id);
    if (!target) return;
    try {
      const result = await updateSystemWithRevision(id, { name: clean }, target.revision);
      if (result.status === 'saved') {
        setCases((previous) =>
          previous.map((item) => (item.id === id ? result.record : item)),
        );
        addLog(`Renamed system to "${clean}".`, 'info', id, clean);
      } else if (result.status === 'conflict') {
        addLog(`Could not rename "${target.name}": it changed in another tab.`, 'error', id, target.name);
        await refreshSystems();
      }
    } catch (error) {
      handleStorageError(error, 'Could not rename the system');
    }
  };

  const handleDuplicateCase = async (caseRecord: SavedSystemRecord) => {
    const name = uniqueCopyName(caseRecord.name, caseNames());
    const now = Date.now();
    const copy: SavedSystemRecord = {
      ...caseRecord,
      id: makeUuid(),
      name,
      origin: undefined,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await saveSystem(copy);
      systemsRef.current = [...systemsRef.current, copy];
      setCases((previous) => [...previous, copy]);
      addLog(`Duplicated "${caseRecord.name}" as "${name}".`, 'info', copy.id, copy.name);
    } catch (error) {
      handleStorageError(error, 'Could not duplicate the system');
    }
  };

  const handleDeleteCase = async (caseRecord: SavedSystemRecord) => {
    if (running && runningCaseId === caseRecord.id) return;
    const relatedSnapshots = snapshots.filter(
      (snapshot) => snapshot.systemId === caseRecord.id,
    );
    const relatedSimulation = timelineSimulations[caseRecord.id] ?? null;
    try {
      await deleteSystem(caseRecord.id);
      await deleteTimelineSimulation(caseRecord.id);
      for (const snapshot of relatedSnapshots) {
        await deleteSnapshot(snapshot.id);
      }
      setTimelineSimulations((previous) => {
        if (!(caseRecord.id in previous)) return previous;
        const next = { ...previous };
        delete next[caseRecord.id];
        return next;
      });
      const remaining = cases.filter((item) => item.id !== caseRecord.id);
      systemsRef.current = remaining;
      setCases(remaining);
      setSnapshots((previous) =>
        previous.filter((snapshot) => snapshot.systemId !== caseRecord.id),
      );
      const drafts = { ...draftsRef.current };
      delete drafts[caseRecord.id];
      draftsRef.current = drafts;
      if (activeCaseIdRef.current === caseRecord.id) {
        closeCaseTab(caseRecord.id);
      }
      addLog(`Deleted system "${caseRecord.name}".`, 'info');
      showUndoToast(`Deleted "${caseRecord.name}".`, 'Undo', () => {
        void (async () => {
          try {
            await saveSystem(caseRecord);
            for (const snapshot of relatedSnapshots) {
              await saveSnapshot(snapshot);
            }
            if (relatedSimulation) {
              await saveTimelineSimulation({
                systemId: caseRecord.id,
                result: relatedSimulation.result,
                sourceSignature: relatedSimulation.sourceSignature,
                updatedAt: Date.now(),
              });
              setTimelineSimulations((previous) => ({
                ...previous,
                [caseRecord.id]: relatedSimulation,
              }));
            }
            systemsRef.current = [...systemsRef.current, caseRecord];
            setCases((previous) => [...previous, caseRecord]);
            setSnapshots((previous) =>
              [...previous, ...relatedSnapshots].sort((a, b) => {
                if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
                return b.createdAt - a.createdAt;
              }),
            );
            addLog(`Restored system "${caseRecord.name}".`, 'info', caseRecord.id, caseRecord.name);
          } catch (error) {
            handleStorageError(error, 'Could not restore the system');
          }
        })();
      });
    } catch (error) {
      handleStorageError(error, 'Could not delete the system');
    }
  };

  const handleSaveConflictAsCopy = async () => {
    if (!conflict) return;
    const name = uniqueLabel(systemName || 'system', caseNames());
    const record = await createCaseRecord({
      name,
      source,
      textContent: source === 'visual' ? previewText : textContent,
      visualModel: source === 'visual' ? visualModel : undefined,
      logMessage: `Saved current edits as new system "${name}".`,
    });
    if (record) {
      setConflict(null);
      setSaveState('saved');
    }
  };

  const handleSaveAssignedModel = async (content: string, baseName: string) => {
    const name = uniqueLabel(`${baseName} (assigned)`, caseNames());
    const record = await createCaseRecord({
      name,
      source: 'text',
      textContent: content,
      logMessage: `Created system "${name}" from the assigned model.`,
      page: 'text',
    });
    return record;
  };

  /* ---------------------------- built-in seeding -------------------------- */
  const ensureBuiltInCases = useCallback(
    async (
      existingSystems: SavedSystemRecord[],
      mode: 'initial' | 'restore' | 'reset',
    ): Promise<SavedSystemRecord[]> => {
      let systems = [...existingSystems];
      try {
        const index = await fetchExamplesIndex();
        if (!Array.isArray(index) || index.length === 0) return systems;
        setExampleCatalog(catalogFromExamplesIndex(index));
        const contents = await Promise.all(
          index.map(async (example) => {
            const fileResponse = await fetch(
              new URL(`examples/${example.file}`, document.baseURI).href,
            );
            if (!fileResponse.ok) throw new Error(`HTTP ${fileResponse.status}`);
            return {
              example,
              text: await fileResponse.text(),
            };
          }),
        );
        const visualOrigin = VISUAL_TEMPLATE_ORIGIN;
        const definitions: Array<{
          origin: string;
          baseName: string;
          build: (
            name: string,
            id: string,
            revision: number,
            createdAt: number,
            updatedAt: number,
          ) => SavedSystemRecord;
        }> = [
          {
            origin: visualOrigin,
            baseName: 'single_processor_example',
            build: (name, id, revision, createdAt, updatedAt) => {
              const model = createDefaultVisualModel();
              return {
                id,
                name,
                source: 'visual',
                textContent: generateMastModel(model, name, today()).text,
                visualModel: model,
                convertedFromVisual: false,
                analysisConfig: defaultConfigFromPreferences(preferences),
                origin: visualOrigin,
                revision,
                createdAt,
                updatedAt,
              };
            },
          },
          ...contents.map(({ example, text }) => ({
            origin: `builtin:${example.id}`,
            baseName: example.id,
            build: (
              name: string,
              id: string,
              revision: number,
              createdAt: number,
              updatedAt: number,
            ): SavedSystemRecord => ({
              id,
              name,
              source: 'text' as const,
              textContent: text,
              convertedFromVisual: false,
              analysisConfig: defaultConfigFromPreferences(preferences),
              origin: `builtin:${example.id}`,
              revision,
              createdAt,
              updatedAt,
            }),
          })),
        ];

        let addedCount = 0;
        let resetCount = 0;
        const resetIds = new Set<string>();
        for (const definition of definitions) {
          const existingIndex = systems.findIndex(
            (item) => item.origin === definition.origin,
          );
          if (existingIndex >= 0) {
            if (mode !== 'restore') continue;
            const existing = systems[existingIndex];
            const otherNames = systems
              .filter((_, itemIndex) => itemIndex !== existingIndex)
              .map((item) => item.name);
            const name = uniqueLabel(definition.baseName, otherNames);
            const now = Date.now();
            const fresh = definition.build(
              name,
              existing.id,
              existing.revision + 1,
              existing.createdAt,
              now,
            );
            try {
              await saveSystem(fresh);
              systems = systems.map((item, itemIndex) =>
                itemIndex === existingIndex ? fresh : item,
              );
              resetIds.add(existing.id);
              resetCount += 1;
            } catch (error) {
              handleStorageError(error, 'Could not reset built-in system');
            }
            continue;
          }
          const name = uniqueLabel(
            definition.baseName,
            systems.map((item) => item.name),
          );
          const now = Date.now();
          const record = definition.build(name, makeUuid(), 1, now, now);
          try {
            await saveSystem(record);
            systems = [...systems, record];
            addedCount += 1;
          } catch (error) {
            handleStorageError(error, 'Could not save built-in system');
          }
        }

        if (mode === 'restore' && resetIds.size > 0) {
          try {
            const allSnapshots = await listSnapshots();
            for (const snapshot of allSnapshots) {
              if (snapshot.systemId && resetIds.has(snapshot.systemId)) {
                await deleteSnapshot(snapshot.id);
              }
            }
            setSnapshots(await listSnapshots());
          } catch (error) {
            handleStorageError(error, 'Could not clear built-in snapshots');
          }
          for (const id of resetIds) {
            try {
              await deleteValidationStatus(id);
              await deleteTimelineSimulation(id);
            } catch (error) {
              handleStorageError(error, 'Could not clear built-in validation');
            }
            delete draftsRef.current[id];
          }
          setValidationStatuses((previous) => {
            const next = { ...previous };
            for (const id of resetIds) delete next[id];
            return next;
          });
          setResultsByCase((previous) => {
            const next = { ...previous };
            for (const id of resetIds) delete next[id];
            return next;
          });
          setTimelineSimulations((previous) => {
            const next = { ...previous };
            for (const id of resetIds) delete next[id];
            return next;
          });
          const storedDraft = loadDraft();
          if (storedDraft) {
            let draftChanged = false;
            for (const id of resetIds) {
              if (storedDraft.drafts[id]) {
                delete storedDraft.drafts[id];
                draftChanged = true;
              }
            }
            if (draftChanged) saveDraft(storedDraft);
          }
          const activeId = activeCaseIdRef.current;
          if (activeId && resetIds.has(activeId)) {
            const freshActive = systems.find((item) => item.id === activeId);
            if (freshActive) {
              loadCaseState(freshActive);
              setCasePages((previous) => ({
                ...previous,
                [activeId]: defaultPageForRecord(freshActive),
              }));
            }
          }
        }

        const changedCount = addedCount + resetCount;
        if (changedCount > 0) {
          systemsRef.current = systems;
          setCases(systems);
          if (mode === 'restore') {
            addLog(
              `Restored ${changedCount} built-in system${changedCount === 1 ? '' : 's'} to their initial state.`,
            );
          } else if (mode === 'reset') {
            addLog(
              `Reset to ${addedCount} initial system${addedCount === 1 ? '' : 's'}.`,
            );
          } else {
            addLog(`Loaded ${addedCount} built-in system${addedCount === 1 ? '' : 's'}.`);
          }
        }
        saveSeedVersion(examplesIndexSignature(index));
        return systems;
      } catch (error) {
        addLog(
          `Could not load built-in systems: ${errorMessage(error)}. Use File → Restore built-in examples or File → Reset when online.`,
          'warning',
        );
        return systems;
      }
    },
    [addLog, handleStorageError, loadCaseState, preferences],
  );

  /* --------------------------- initial data loading ----------------------- */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [loaded, exampleIndex, storedSimulations] = await Promise.all([
        refreshHistory(),
        fetchExamplesIndex().catch(() => null),
        listTimelineSimulations().catch((error) => {
          handleStorageError(error, 'Could not read saved timeline simulations');
          return [];
        }),
      ]);
      if (cancelled || initializedRef.current) return;
      initializedRef.current = true;
      if (exampleIndex) setExampleCatalog(catalogFromExamplesIndex(exampleIndex));
      if (storedSimulations.length > 0) {
        const restoredSimulations: Record<string, TimelineSimulationSnapshot> = {};
        for (const record of storedSimulations) {
          restoredSimulations[record.systemId] = {
            result: record.result,
            sourceSignature: record.sourceSignature,
          };
        }
        setTimelineSimulations((previous) => ({
          ...restoredSimulations,
          ...previous,
        }));
      }
      if (!loaded) return;
      const existingSystemIds = new Set(loaded.cases.map((item) => item.id));
      const restoredResults: Record<string, CaseResult> = {};
      for (const [systemId, snapshot] of latestAnalysisSnapshots(loaded.snapshots)) {
        if (!existingSystemIds.has(systemId)) continue;
        const restoredConfig = withComputedArgs(
          normalizeRunConfig(snapshot.runConfig),
        );
        restoredResults[systemId] = {
          run: snapshotToRunView(snapshot),
          contextHash: computeResultsHash(snapshot.systemContent, restoredConfig),
        };
      }
      if (Object.keys(restoredResults).length > 0) {
        setResultsByCase((previous) => ({ ...restoredResults, ...previous }));
      }
      let systems = loaded.cases;
      const seedMatches = exampleIndex
        ? loadSeedVersion() === examplesIndexSignature(exampleIndex)
        : loadSeedVersion() === SEED_VERSION;
      if (!seedMatches) {
        systems = await ensureBuiltInCases(systems, 'initial');
      }
      if (cancelled) return;
      let recoveredCaseId: string | null = null;
      if (
        initialDraft &&
        !initialDraft.activeSystemId &&
        initialDraft.activeKey &&
        initialDraft.activeKey !== 'none' &&
        initialEntry &&
        initialEntry.textContent.trim() &&
        !systems.some(
          (item) =>
            item.name === initialEntry.name &&
            item.textContent === initialEntry.textContent,
        )
      ) {
        const name = uniqueLabel(
          initialEntry.name || 'recovered_system',
          systems.map((item) => item.name),
        );
        const now = Date.now();
        const recovered: SavedSystemRecord = {
          id: makeUuid(),
          name,
          source: 'text',
          textContent: initialEntry.textContent,
          convertedFromVisual: false,
          analysisConfig:
            initialEntry.runConfig ?? defaultConfigFromPreferences(preferences),
          revision: 1,
          createdAt: now,
          updatedAt: now,
        };
        try {
          await saveSystem(recovered);
          systems = [...systems, recovered];
          systemsRef.current = systems;
          setCases(systems);
          recoveredCaseId = recovered.id;
          addLog(`Recovered unsaved draft as system "${name}".`, 'info', recovered.id, name);
        } catch (error) {
          handleStorageError(error, 'Could not recover the previous draft');
        }
      }
      const existingIds = new Set(systems.map((item) => item.id));
      const draftOpen = (initialDraft?.openCaseIds ?? []).filter((id) =>
        existingIds.has(id),
      );
      let activeId =
        initialDraft?.activeSystemId && existingIds.has(initialDraft.activeSystemId)
          ? initialDraft.activeSystemId
          : recoveredCaseId;
      let openIds = draftOpen;
      if (openIds.length === 0 && activeId) openIds = [activeId];
      // Auto-open a starter system only on a brand-new workspace. If a draft
      // exists with no open/active systems (e.g. after Reset or closing every
      // tab), preserve that empty workspace across refreshes.
      if (openIds.length === 0 && systems.length > 0 && !initialDraft) {
        const preferred =
          systems.find((item) => item.origin === VISUAL_TEMPLATE_ORIGIN) ??
          systems[0];
        openIds = [preferred.id];
        activeId = preferred.id;
      } else if (activeId && !openIds.includes(activeId)) {
        openIds = [activeId, ...openIds];
      }
      setOpenCaseIds(openIds);
      let initialHistoryCaseId: string | null = null;
      let initialHistoryPage: EditorPage | null = null;
      if (activeId) {
        const system = systems.find((item) => item.id === activeId);
        if (system) {
          const draft = draftsRef.current[system.id];
          const page =
            initialDraft?.casePages?.[system.id] ??
            defaultPageForRecord(system);
          loadCaseState(system, draft);
          activeCaseIdRef.current = system.id;
          setActiveCaseId(system.id);
          setSelectedCaseId(system.id);
          setCasePages((previous) => ({ ...previous, [system.id]: page }));
          initialHistoryCaseId = system.id;
          initialHistoryPage = page;
        }
      } else {
        setActiveCaseId(null);
        activeCaseIdRef.current = null;
      }
      if (typeof window !== 'undefined') {
        window.history.replaceState(
          appHistoryState(initialHistoryCaseId, initialHistoryPage),
          '',
          window.location.href,
        );
      }
      historyReadyRef.current = true;
    })();
    return () => {
      cancelled = true;
    };
    // Initialize once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ------------------------------ autosave -------------------------------- */
  useEffect(() => {
    if (!activeCaseId) return;
    if (conflict && conflict.caseId === activeCaseId) return;
    const current = cases.find((item) => item.id === activeCaseId);
    if (!current) return;
    const trimmedName = systemName.trim() || current.name || 'system';
    const workingContent = source === 'visual' ? generated.text : textContent;
    const workingVisual = source === 'visual' ? visualModel : undefined;
    const nextConfig = normalizeRunConfig(runConfig);
    const modelDirtyNow = textDirtyRef.current || visualDirtyRef.current;
    const metaChanged =
      current.name !== trimmedName ||
      stableConfigKey(current.analysisConfig ?? defaultConfigFromPreferences(preferences)) !==
        stableConfigKey(nextConfig);
    const modelChanged =
      current.source !== source ||
      current.textContent !== workingContent ||
      JSON.stringify(current.visualModel ?? null) !== JSON.stringify(workingVisual ?? null);
    // Model edits stay unsaved until Save/Discard. Metadata (name/analysis
    // configuration) still autosaves without touching pending model changes.
    const changed = metaChanged || (!modelDirtyNow && modelChanged);
    if (!changed) {
      if (modelDirtyNow) {
        if (saveState === 'saving') setSaveState('dirty');
      } else if (saveState !== 'saved' && saveState !== 'conflict') {
        setSaveState('saved');
      }
      return;
    }
    setSaveState('saving');
    const timer = setTimeout(async () => {
      if (resettingRef.current) return;
      try {
        const result = await updateSystemWithRevision(
          activeCaseId,
          {
            name: trimmedName,
            source: modelDirtyNow ? current.source : source,
            textContent: modelDirtyNow ? current.textContent : workingContent,
            visualModel: modelDirtyNow ? current.visualModel : workingVisual,
            analysisConfig: nextConfig,
          },
          baseRevision ?? current.revision,
        );
        if (result.status === 'saved') {
          setCases((previous) =>
            previous.map((item) => (item.id === result.record.id ? result.record : item)),
          );
          setBaseRevision(result.record.revision);
          setSaveState(modelDirtyNow ? 'dirty' : 'saved');
        } else if (result.status === 'conflict') {
          setConflict({ caseId: activeCaseId, current: result.current });
          setSaveState('conflict');
          addLog(
            `System "${trimmedName}" changed in another tab. Save as copy to keep your edits.`,
            'warning',
            activeCaseId,
            trimmedName,
          );
        } else {
          setSaveState('dirty');
        }
      } catch (error) {
        handleStorageError(error, 'Could not save the system');
        setSaveState('dirty');
      }
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeCaseId,
    systemName,
    source,
    textContent,
    visualModel,
    generated.text,
    runConfig,
    baseRevision,
    cases,
    conflict,
    preferences,
    textDirty,
    visualDirty,
  ]);

  /* ------------------------------ editing actions ------------------------- */
  const handleTextChange = (value: string) => {
    setTextDraft(value);
    setTextDirty(true);
    textDirtyRef.current = true;
    setTextSaveError(null);
    setSaveState('dirty');
  };

  const handleRunConfigChange = (next: RunConfig) => {
    setRunConfig(normalizeRunConfig(next));
    setSaveState('dirty');
  };

  const handleOpenVisualTarget = (target: VisualFocusTarget) => {
    if (!activeCaseId) return;
    const pageByKind: Record<VisualFocusTarget['kind'], VisualPage> = {
      processor: 'resources',
      scheduler: 'resources',
      server: 'servers',
      shared: 'shared',
      operation: 'operations',
      transaction: 'transactions',
      event: 'transactions',
    };
    setVisualPages((previous) => ({
      ...previous,
      [activeCaseId]: pageByKind[target.kind],
    }));
    setVisualFocus({ caseId: activeCaseId, token: Date.now(), target });
    setCasePages((previous) => ({ ...previous, [activeCaseId]: 'visual' }));
    setSidebarOpen(false);
  };

  const saveModelSnapshot = async (
    reason: 'manual' | 'convert',
    snapshotCase = activeCaseRecord,
    modelText = currentText,
  ): Promise<RunSnapshotRecord | null> => {
    const target = snapshotCase;
    if (!target) return null;
    const config = withComputedArgs(normalizeRunConfig(runConfig));
    const snapshot: RunSnapshotRecord = {
      schemaVersion: 2,
      id: makeUuid(),
      createdAt: Date.now(),
      systemId: target.id,
      systemName: target.id === activeCaseId ? systemName.trim() || target.name : target.name,
      systemContent: modelText,
      systemSource: source,
      visualModel: source === 'visual' ? visualModel : undefined,
      runConfig: config,
      appVersion: APP_VERSION,
      outcome: { exitCode: 0, stdout: '', stderr: '', durationMs: 0 },
      pinned: false,
      reason,
    };
    try {
      await saveSnapshot(snapshot);
      await refreshSnapshots();
      addLog(
        reason === 'convert'
          ? `Saved pre-conversion snapshot for "${snapshot.systemName}".`
          : `Saved snapshot for "${snapshot.systemName}".`,
        'info',
        target.id,
        snapshot.systemName,
      );
      return snapshot;
    } catch (error) {
      handleStorageError(error, 'Could not save the snapshot');
      return null;
    }
  };

  const handleSaveSnapshot = () => {
    if (!activeCaseRecord) return;
    void saveModelSnapshot('manual');
  };

  const persistSavedText = async (
    nextSource: 'visual' | 'text',
    nextVisual: VisualModel,
    nextText: string,
    caseName: string,
  ): Promise<boolean> => {
    if (!activeCaseId || !activeCaseRecord) return false;
    setSaveState('saving');
    try {
      const result = await updateSystemWithRevision(
        activeCaseId,
        {
          source: nextSource,
          textContent: nextText,
          visualModel: nextSource === 'visual' ? nextVisual : undefined,
        },
        baseRevision ?? activeCaseRecord.revision,
      );
      if (result.status === 'saved') {
        setCases((previous) =>
          previous.map((item) =>
            item.id === result.record.id ? result.record : item,
          ),
        );
        setBaseRevision(result.record.revision);
        setSaveState('saved');
        setTextDirty(false);
        textDirtyRef.current = false;
        setVisualDirty(false);
        visualDirtyRef.current = false;
        setTextSaveError(null);
        addLog(`Saved changes to "${caseName}".`, 'info', activeCaseId, caseName);
        return true;
      }
      if (result.status === 'conflict') {
        setConflict({ caseId: activeCaseId, current: result.current });
        setSaveState('conflict');
        addLog(
          `System "${caseName}" changed in another tab. Save as copy to keep your edits.`,
          'warning',
          activeCaseId,
          caseName,
        );
        return false;
      }
      setSaveState('dirty');
      return false;
    } catch (error) {
      handleStorageError(error, 'Could not save the system');
      setSaveState('dirty');
      return false;
    }
  };

  const handleSaveText = async () => {
    if (!activeCaseId || !activeCaseRecord || textSaving) return;
    if (runningRef.current) return;
    const draft = textDraft;
    const caseName = systemName.trim() || activeCaseRecord.name || 'system';
    setTextSaveError(null);
    if (!draft.trim()) {
      const emptyModel = createEmptyVisualModel();
      setVisualModel(emptyModel);
      setSource('visual');
      setTextContent('');
      setTextDraft('');
      const saved = await persistSavedText('visual', emptyModel, '', caseName);
      if (saved) {
        addLog(`Saved "${caseName}" as an empty system.`, 'info', activeCaseId, caseName);
      }
      return;
    }
    setTextSaving(true);
    runningRef.current = true;
    let outcome: RawRunResult;
    try {
      outcome = await runner.run({
        model: draft,
        tool: 'parse',
        options: [],
        timeoutMs: buildValidateConfig(runConfig.timeoutMs).timeoutMs,
      });
    } catch (error) {
      runningRef.current = false;
      setTextSaving(false);
      const message = errorMessage(error);
      setTextSaveError({ message });
      addLog(`Could not save "${caseName}": ${message}`, 'error', activeCaseId, caseName);
      return;
    }
    runningRef.current = false;
    const parsedRun = parseMastOutput(outcome, 'parse');
    if (parsedRun.parseError || parsedRun.status !== 'DONE') {
      setTextSaving(false);
      const line = parsedRun.parseError?.line;
      const col = parsedRun.parseError?.col;
      const message =
        parsedRun.errorMessage ??
        parsedRun.parseError?.message ??
        'MAST could not parse the text model.';
      setTextSaveError({ message, line, col });
      addLog(`Could not save "${caseName}": ${message}`, 'error', activeCaseId, caseName);
      if (line !== undefined) setJumpToLine({ line, token: Date.now() });
      return;
    }
    const parsedVisual = parseMastToVisual(draft);
    const nextSource: 'visual' | 'text' =
      parsedVisual.parsed && parsedVisual.unsupported.length === 0
        ? 'visual'
        : 'text';
    const nextVisual =
      nextSource === 'visual' ? parsedVisual.model : createEmptyVisualModel();
    setVisualModel(nextVisual);
    setSource(nextSource);
    setTextContent(draft);
    setTextDraft(draft);
    const saved = await persistSavedText(nextSource, nextVisual, draft, caseName);
    if (!saved) {
      setTextDirty(true);
      textDirtyRef.current = true;
    }
    setTextSaving(false);
  };

  const handleSaveVisual = async () => {
    if (!activeCaseId || !activeCaseRecord || saveState === 'saving') return;
    if (textDirtyRef.current) {
      await handleSaveText();
      return;
    }
    if (!visualDirtyRef.current) return;
    const caseName = systemName.trim() || activeCaseRecord.name || 'system';
    setTextSaveError(null);
    const nextText = generateMastModel(visualModel, caseName, today()).text;
    const saved = await persistSavedText('visual', visualModel, nextText, caseName);
    if (saved) {
      setSource('visual');
      setTextContent(nextText);
      setTextDraft(nextText);
    }
  };

  const handleDiscardChanges = () => {
    if (!activeCaseRecord || !activeCaseId) return;
    if (saveState === 'saving' || textSaving) return;
    const savedVisual = normalizeVisualModel(
      activeCaseRecord.visualModel ?? createDefaultVisualModel(),
    );
    const savedText = activeCaseRecord.textContent;
    const savedSource = activeCaseRecord.source;
    setSystemName(activeCaseRecord.name);
    setSource(savedSource);
    setVisualModel(savedVisual);
    setTextContent(savedText);
    setTextDraft(savedText);
    setTextDirty(false);
    textDirtyRef.current = false;
    setVisualDirty(false);
    visualDirtyRef.current = false;
    setTextSaving(false);
    setTextSaveError(null);
    setRunConfig(
      normalizeRunConfig(
        activeCaseRecord.analysisConfig ?? defaultConfigFromPreferences(preferences),
      ),
    );
    setBaseRevision(activeCaseRecord.revision);
    setSaveState('saved');
    setJumpToLine(null);
    const caseName = activeCaseRecord.name || 'system';
    addLog(
      `Discarded unsaved changes in "${systemName.trim() || caseName}".`,
      'info',
      activeCaseId,
      systemName.trim() || caseName,
    );
  };

  const convertTextCaseToVisual = (nextModel: VisualModel) => {
    const currentParsed = parseMastToVisual(textContent);
    if (!currentParsed.parsed || currentParsed.unsupported.length > 0) return;
    if (convertingRef.current || !activeCaseRecord) return;
    convertingRef.current = true;
    // Capture the snapshot synchronously from the pre-edit text; the save
    // itself completes asynchronously while the editor switches ownership
    // immediately so fast typing is not lost.
    const snapshotCase = activeCaseRecord;
    const originalText = textContent;
    void saveModelSnapshot('convert', snapshotCase, originalText).finally(() => {
      convertingRef.current = false;
    });
    const nextText = generateMastModel(
      nextModel,
      systemName.trim() || snapshotCase.name || 'system',
      today(),
    ).text;
    setVisualModel(nextModel);
    setSource('visual');
    setTextContent(nextText);
    setTextDraft(nextText);
    setTextDirty(false);
    textDirtyRef.current = false;
    setVisualDirty(true);
    visualDirtyRef.current = true;
    setTextSaveError(null);
    setSaveState('dirty');
    addLog(
      'Updated the system from the visual editor; text regenerated automatically and the original text was saved as a snapshot in History.',
      'info',
      activeCaseId,
      systemName || snapshotCase.name,
    );
  };

  const handleVisualChange = (model: VisualModel) => {
    if (source === 'visual') {
      const nextText = generateMastModel(
        model,
        systemName.trim() || activeCaseRecord?.name || 'system',
        today(),
      ).text;
      setVisualModel(model);
      setTextContent(nextText);
      setTextDraft(nextText);
      setTextDirty(false);
      textDirtyRef.current = false;
      setVisualDirty(true);
      visualDirtyRef.current = true;
      setTextSaveError(null);
      setSaveState('dirty');
      return;
    }
    convertTextCaseToVisual(model);
  };

  /* ---------------------------- results / problems ------------------------ */
  const parsedResultsByCase = useMemo(() => {
    const entries: Array<[string, RunView, ParsedRun]> = [];
    for (const [caseId, result] of Object.entries(resultsByCase)) {
      if (result.run.kind === 'analysis' && !cases.some((item) => item.id === caseId)) {
        continue;
      }
      entries.push([
        caseId,
        result.run,
        parseMastOutput(result.run.outcome, result.run.tool),
      ]);
    }
    return entries;
  }, [resultsByCase, cases]);

  const problems = useMemo<ProblemItem[]>(() => {
    const list: ProblemItem[] = [];
    const nameById = new Map<string, string>();
    for (const item of cases) nameById.set(item.id, item.name);
    if (activeCaseId) nameById.set(activeCaseId, systemName.trim() || nameById.get(activeCaseId) || 'system');

    for (const item of cases) {
      if (item.id !== activeCaseId) continue;
      const model =
        source === 'visual'
          ? visualModel
          : item.source === 'visual'
            ? item.visualModel
            : undefined;
      if (!model) continue;
      const normalized = normalizeVisualModel(model);
      const result = validateVisualModel(normalized);
      const caseName = nameById.get(item.id) ?? item.name;
      for (const [index, message] of result.errors.entries()) {
        list.push({
          id: `visual:${item.id}:error:${index}:${message}`,
          severity: 'error',
          source: 'Model',
          caseId: item.id,
          caseName,
          message,
          navigation: { caseId: item.id, page: 'visual' },
        });
      }
      for (const [index, message] of result.warnings.entries()) {
        list.push({
          id: `visual:${item.id}:warning:${index}:${message}`,
          severity: 'warning',
          source: 'Model',
          caseId: item.id,
          caseName,
          message,
          navigation: { caseId: item.id, page: 'visual' },
        });
      }
    }

    for (const [caseId, run, parsedRun] of parsedResultsByCase) {
      if (caseId !== activeCaseId) continue;
      const caseName = nameById.get(caseId) ?? run.modelName;
      if (parsedRun.parseError) {
        const line = parsedRun.parseError.line;
        const col = parsedRun.parseError.col;
        list.push({
          id: `parser:${caseId}:${run.id}`,
          severity: 'error',
          source: 'Parser',
          caseId,
          caseName,
          location: line !== undefined ? `line ${line}${col !== undefined ? `, col ${col}` : ''}` : undefined,
          message: parsedRun.errorMessage ?? parsedRun.parseError.message,
          navigation: { caseId, page: 'text', line },
        });
      } else if (
        parsedRun.errorMessage &&
        parsedRun.status !== 'NOT_SCHEDULABLE' &&
        parsedRun.status !== 'CANCELLED'
      ) {
        list.push({
          id: `mast-error:${caseId}:${run.id}`,
          severity: parsedRun.status === 'TIMEOUT' ? 'warning' : 'error',
          source: parsedRun.status === 'TIMEOUT' ? 'Runtime' : 'MAST',
          caseId,
          caseName,
          location: run.tool,
          message: `${parsedRun.errorTitle ? `${parsedRun.errorTitle}: ` : ''}${parsedRun.errorMessage}`,
          navigation: { caseId, page: 'analysis' },
        });
      }
      const seenWarnings = new Set<string>();
      for (const [index, warning] of parsedRun.warnings.entries()) {
        if (
          warning === parsedRun.errorMessage ||
          (parsedRun.errorMessage && parsedRun.errorMessage.includes(warning))
        ) {
          continue;
        }
        if (seenWarnings.has(warning)) continue;
        seenWarnings.add(warning);
        list.push({
          id: `mast-warning:${caseId}:${run.id}:${index}:${warning}`,
          severity: 'warning',
          source: 'MAST',
          caseId,
          caseName,
          location: run.tool,
          message: warning,
          navigation: { caseId, page: 'analysis' },
        });
      }
      if (parsedRun.resultsParseFailed) {
        list.push({
          id: `parse-structured:${caseId}:${run.id}`,
          severity: 'warning',
          source: 'Parser',
          caseId,
          caseName,
          message: `Could not parse structured output: ${parsedRun.resultsParseError ?? 'unknown format'}`,
          navigation: { caseId, page: 'analysis' },
        });
      }
    }

    if (activeCaseId && textSaveError) {
      const caseName = systemName.trim() || nameById.get(activeCaseId) || 'system';
      list.push({
        id: `text-save:${activeCaseId}:${textSaveError.message}`,
        severity: 'error',
        source: 'Parser',
        caseId: activeCaseId,
        caseName,
        location:
          textSaveError.line !== undefined
            ? `line ${textSaveError.line}${
                textSaveError.col !== undefined ? `, col ${textSaveError.col}` : ''
              }`
            : undefined,
        message: textSaveError.message,
        navigation: {
          caseId: activeCaseId,
          page: 'text',
          line: textSaveError.line,
        },
      });
    }

    if (storageIssue) {
      list.push({
        id: `storage:${storageIssue.kind}:${storageIssue.message}`,
        severity: 'error',
        source: 'Storage',
        caseId: null,
        message: storageIssue.message,
      });
    }
    return list;
  }, [
    cases,
    activeCaseId,
    source,
    visualModel,
    systemName,
    parsedResultsByCase,
    storageIssue,
    textSaveError,
  ]);

  const problemCounts = useMemo(() => {
    const counts: Record<string, { errors: number; warnings: number }> = {};
    for (const problem of problems) {
      if (!problem.caseId) continue;
      const entry = counts[problem.caseId] ?? { errors: 0, warnings: 0 };
      if (problem.severity === 'error') entry.errors += 1;
      else if (problem.severity === 'warning') entry.warnings += 1;
      counts[problem.caseId] = entry;
    }
    return counts;
  }, [problems]);
  const totalErrors = problems.filter((item) => item.severity === 'error').length;
  const totalWarnings = problems.filter((item) => item.severity === 'warning').length;

  const openProblem = (problem: ProblemItem) => {
    if (!problem.navigation) return;
    const { caseId, page, line } = problem.navigation;
    const system = systemsRef.current.find((item) => item.id === caseId);
    if (!system) return;
    openCaseRecord(system, page);
    if (line !== undefined) {
      setJumpToLine({ line, token: Date.now() });
    }
  };

  /* ------------------------------- running -------------------------------- */
  const runNow = async (kind: 'analysis' | 'validate', override?: RunTarget) => {
    if (runningRef.current) return;
    let target: RunTarget;
    if (override) {
      target = override;
    } else {
      if (!activeCaseId || !activeCaseRecord) return;
      target = {
        caseId: activeCaseId,
        caseName: systemName.trim() || activeCaseRecord.name || 'system',
        modelContent: source === 'visual' ? previewText : textContent,
        source,
        visualModel: source === 'visual' ? visualModel : undefined,
        runConfig: normalizeRunConfig(effectiveRunConfig),
      };
    }
    if (!target.modelContent.trim()) {
      addLog('The model is empty. Write a MAST model or import a .txt file.', 'error', target.caseId, target.caseName);
      return;
    }
    if (target.source === 'visual') {
      const targetValidation =
        target.caseId === activeCaseId
          ? validation
          : validateVisualModel(normalizeVisualModel(target.visualModel ?? visualModel));
      if (!targetValidation.valid) {
        addLog('Fix the model problems before running.', 'error', target.caseId, target.caseName);
        return;
      }
    }

    const validateConfig = buildValidateConfig(target.runConfig.timeoutMs);
    const effectiveConfig =
      kind === 'validate'
        ? validateConfig
        : withComputedArgs(normalizeRunConfig(target.runConfig));
    const effectiveTool = effectiveConfig.tool;
    const effectiveArgs = effectiveConfig.args;
    const effectiveTimeout = effectiveConfig.timeoutMs;

    runningRef.current = true;
    setRunning(true);
    setRunningCaseId(target.caseId);
    setRunningTool(effectiveTool);
    setRunningTimeout(effectiveTimeout);
    setRunStartedAt(Date.now());
    setElapsedMs(0);
    addLog(
      `${kind === 'validate' ? 'Validating' : 'Running'} "${target.caseName}" with ${effectiveTool}.`,
      'info',
      target.caseId,
      target.caseName,
    );

    const outcome: RawRunResult = await runner.run({
      model: target.modelContent,
      tool: effectiveTool,
      options: effectiveArgs,
      timeoutMs: effectiveTimeout,
    });

    const createdAt = Date.now();
    const parsedRun = parseMastOutput(outcome, effectiveTool);
    runningRef.current = false;
    setRunning(false);
    setRunningCaseId(null);
    setRunStartedAt(null);

    const runView: RunView = {
      id: `run-${makeUuid()}`,
      createdAt,
      modelName: target.caseName,
      modelContent: target.modelContent,
      tool: effectiveTool,
      options: effectiveArgs,
      timeoutMs: effectiveTimeout,
      kind,
      outcome,
      systemId: target.caseId,
      systemSource: target.source,
      runConfig: effectiveConfig,
    };
    const hash = computeResultsHash(target.modelContent, effectiveConfig);

    if (kind === 'validate') {
      const status: ValidationStatusRecord = {
        systemId: target.caseId,
        ok: parsedRun.status === 'DONE',
        message:
          parsedRun.status === 'DONE'
            ? `MAST${parsedRun.version ? ` ${parsedRun.version}` : ''} accepted the model without syntax errors.`
            : parsedRun.errorMessage ?? 'MAST could not read the model.',
        updatedAt: createdAt,
      };
      try {
        await saveValidationStatus(status);
        setValidationStatuses((previous) => ({ ...previous, [target.caseId]: status }));
      } catch (error) {
        handleStorageError(error, 'Could not save validation status');
      }
      try {
        const nextSystems = await listSystems();
        systemsRef.current = nextSystems;
        setCases(nextSystems);
      } catch {
        // Ignore refresh errors; validation status is auxiliary.
      }
      setResultsByCase((previous) => ({
        ...previous,
        [target.caseId]: { run: runView, contextHash: hash },
      }));
      addLog(
        parsedRun.status === 'DONE'
          ? `Validation completed for "${target.caseName}": model is valid.`
          : `Validation finished for "${target.caseName}" with errors.`,
        parsedRun.status === 'DONE' ? 'info' : 'error',
        target.caseId,
        target.caseName,
      );
      if (activeCaseIdRef.current === target.caseId) {
        setCasePages((previous) => ({ ...previous, [target.caseId]: 'analysis' }));
      }
      return;
    }

    if (outcome.failure !== 'cancelled') {
      const snapshot: RunSnapshotRecord = {
        schemaVersion: 2,
        id: makeUuid(),
        createdAt,
        systemId: target.caseId,
        systemName: target.caseName,
        systemContent: target.modelContent,
        systemSource: target.source,
        visualModel: target.visualModel,
        runConfig: effectiveConfig,
        engineVersion: parsedRun.version,
        appVersion: APP_VERSION,
        outcome,
        pinned: false,
        reason: 'analysis',
      };
      try {
        await saveSnapshot(snapshot);
        await refreshSnapshots();
        runView.id = snapshot.id;
        runView.snapshotId = snapshot.id;
      } catch (error) {
        handleStorageError(error, 'Could not save the snapshot');
      }
    }

    setResultsByCase((previous) => ({
      ...previous,
      [target.caseId]: { run: runView, contextHash: hash },
    }));
    if (activeCaseIdRef.current === target.caseId) {
      setCasePages((previous) => ({ ...previous, [target.caseId]: 'analysis' }));
    }

    if (outcome.failure === 'cancelled') {
      addLog(`Run cancelled for "${target.caseName}".`, 'warning', target.caseId, target.caseName);
    } else if (outcome.failure === 'timeout') {
      addLog(`Execution timed out for "${target.caseName}"; snapshot saved.`, 'warning', target.caseId, target.caseName);
    } else if (parsedRun.status === 'DONE') {
      addLog(
        `Analysis ${effectiveTool} completed for "${target.caseName}": ${
          parsedRun.schedulable === false ? 'not schedulable' : 'schedulable'
        }.`,
        parsedRun.schedulable === false ? 'warning' : 'info',
        target.caseId,
        target.caseName,
      );
    } else if (parsedRun.status === 'NOT_SCHEDULABLE') {
      addLog(
        `Analysis completed for "${target.caseName}": not schedulable.`,
        'warning',
        target.caseId,
        target.caseName,
      );
    } else {
      addLog(
        parsedRun.errorTitle
          ? `${parsedRun.errorTitle}.`
          : `The run for "${target.caseName}" finished with errors.`,
        'error',
        target.caseId,
        target.caseName,
      );
    }
  };

  const handleRun = () => {
    if (!activeCaseRecord) return;
    if (activeCaseId) {
      setCasePages((previous) => ({ ...previous, [activeCaseId]: 'analysis' }));
    }
    void runNow(runConfig.tool === 'parse' ? 'validate' : 'analysis');
  };

  const handleValidate = () => {
    if (!activeCaseRecord) return;
    if (activeCaseId) {
      setCasePages((previous) => ({ ...previous, [activeCaseId]: 'analysis' }));
    }
    void runNow('validate');
  };

  const handleCancel = () => {
    runner.cancel();
  };

  /* ------------------------------- snapshots ------------------------------ */
  const handleRestoreSnapshot = async (snapshot: RunSnapshotRecord) => {
    flushDraft();
    const copy = restoreSnapshotAsCopy(snapshot, systemsRef.current);
    let savedCopy = copy;
    if (copy.source === 'visual' && copy.visualModel) {
      const generatedText = generateMastModel(
        copy.visualModel,
        copy.name,
        today(),
      ).text;
      savedCopy = { ...copy, textContent: generatedText };
    }
    try {
      await saveSystem(savedCopy);
      systemsRef.current = [...systemsRef.current, savedCopy];
      setCases((previous) => [...previous, savedCopy]);
    } catch (error) {
      handleStorageError(error, 'Could not restore the snapshot');
      return;
    }
    openCaseRecord(savedCopy, 'analysis');
    if (savedCopy.source === 'visual' && savedCopy.visualModel) {
      const restoredContent = generateMastModel(
        savedCopy.visualModel,
        savedCopy.name,
        today(),
      ).text;
      const restoredConfig = withComputedArgs(
        normalizeRunConfig(savedCopy.analysisConfig ?? snapshot.runConfig),
      );
      if (snapshot.reason === 'manual' || snapshot.reason === 'convert') {
        addLog(`Restored snapshot as new system "${savedCopy.name}".`, 'info', savedCopy.id, savedCopy.name);
      } else {
        const restoredView: RunView = {
          ...snapshotToRunView(snapshot),
          systemId: savedCopy.id,
          modelName: savedCopy.name,
          modelContent: restoredContent,
        };
        setResultsByCase((previous) => ({
          ...previous,
          [savedCopy.id]: {
            run: restoredView,
            contextHash: computeResultsHash(restoredContent, restoredConfig),
          },
        }));
      }
    } else if (snapshot.reason === 'manual' || snapshot.reason === 'convert') {
      addLog(`Restored snapshot as new system "${savedCopy.name}".`, 'info', savedCopy.id, savedCopy.name);
    } else {
      const restoredConfig = withComputedArgs(
        normalizeRunConfig(savedCopy.analysisConfig ?? snapshot.runConfig),
      );
      const restoredView: RunView = {
        ...snapshotToRunView(snapshot),
        systemId: savedCopy.id,
        modelName: savedCopy.name,
        modelContent: savedCopy.textContent,
      };
      setResultsByCase((previous) => ({
        ...previous,
        [savedCopy.id]: {
          run: restoredView,
          contextHash: computeResultsHash(savedCopy.textContent, restoredConfig),
        },
      }));
    }
    if (snapshot.reason !== 'manual' && snapshot.reason !== 'convert') {
      addLog(`Restored snapshot from "${snapshot.systemName}" as "${savedCopy.name}".`, 'info', savedCopy.id, savedCopy.name);
    }
  };

  const handleRerunSnapshot = async (snapshot: RunSnapshotRecord) => {
    flushDraft();
    const copy = restoreSnapshotAsCopy(snapshot, systemsRef.current);
    let savedCopy = copy;
    if (copy.source === 'visual' && copy.visualModel) {
      savedCopy = {
        ...copy,
        textContent: generateMastModel(copy.visualModel, copy.name, today()).text,
      };
    }
    try {
      await saveSystem(savedCopy);
      systemsRef.current = [...systemsRef.current, savedCopy];
      setCases((previous) => [...previous, savedCopy]);
    } catch (error) {
      handleStorageError(error, 'Could not prepare the snapshot for re-run');
      return;
    }
    openCaseRecord(savedCopy, 'analysis');
    if (activeCaseIdRef.current !== savedCopy.id) {
      activeCaseIdRef.current = savedCopy.id;
    }
    const content =
      savedCopy.source === 'visual' && savedCopy.visualModel
        ? generateMastModel(savedCopy.visualModel, savedCopy.name, today()).text
        : savedCopy.textContent;
    const config = withComputedArgs(
      normalizeRunConfig(savedCopy.analysisConfig ?? snapshot.runConfig),
    );
    await runNow('analysis', {
      caseId: savedCopy.id,
      caseName: savedCopy.name,
      modelContent: content,
      source: savedCopy.source,
      visualModel: savedCopy.source === 'visual' ? savedCopy.visualModel : undefined,
      runConfig: config,
    });
  };

  const handleDeleteSnapshot = async (snapshot: RunSnapshotRecord) => {
    try {
      await deleteSnapshot(snapshot.id);
      await refreshSnapshots();
      addLog(`Deleted snapshot for "${snapshot.systemName}".`, 'info');
    } catch (error) {
      handleStorageError(error, 'Could not delete the snapshot');
    }
  };

  const handleTogglePinSnapshot = async (snapshot: RunSnapshotRecord) => {
    try {
      await setSnapshotPinned(snapshot.id, !snapshot.pinned);
      await refreshSnapshots();
      addLog(snapshot.pinned ? 'Snapshot unpinned.' : 'Snapshot pinned.', 'info');
    } catch (error) {
      handleStorageError(error, 'Could not update the snapshot');
    }
  };

  /* ------------------------------ workspace I/O --------------------------- */
  const handleExportWorkspace = () => {
    const payload = buildHistoryExport(cases, snapshots);
    downloadTextFile(
      `mast-web-workspace-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2) + '\n',
      'application/json;charset=utf-8',
    );
    addLog(
      `Exported workspace backup (${cases.length} systems, ${snapshots.length} snapshots).`,
    );
  };

  const handleImportWorkspace = async (file: File) => {
    try {
      const text = await readFileAsText(file);
      const payload: unknown = JSON.parse(text);
      const result = await importHistoryPayload(payload);
      await refreshHistory();
      addLog(
        `Imported workspace: ${result.systems} systems and ${result.snapshots} snapshots.`,
      );
    } catch (error) {
      addLog(`Could not import workspace: ${errorMessage(error)}`, 'error');
    }
  };

  const handleRestoreBuiltIns = async () => {
    if (resettingRef.current || runningRef.current) return;
    resettingRef.current = true;
    try {
      await ensureBuiltInCases(systemsRef.current, 'restore');
    } finally {
      resettingRef.current = false;
    }
  };

  const handleResetSystems = async () => {
    if (resettingRef.current || runningRef.current) return;
    resettingRef.current = true;
    setResetOpen(false);
    systemsRef.current = [];
    draftsRef.current = {};
    setCases([]);
    setSnapshots([]);
    setValidationStatuses({});
    setResultsByCase({});
    setConflict(null);
    setOpenCaseIds([]);
    setCasePages({});
    setVisualPages({});
    setVisualFocus(null);
    setExplorerResetToken((token) => token + 1);
    activeCaseIdRef.current = null;
    setActiveCaseId(null);
    setSelectedCaseId(null);
    setSystemName('');
    setTextContent('');
    setTextDraft('');
    setTextDirty(false);
    textDirtyRef.current = false;
    setTextSaving(false);
    setTextSaveError(null);
    setVisualModel(createEmptyVisualModel());
    setSource('visual');
    setBaseRevision(undefined);
    setSaveState('saved');
    setLogEntries([]);
    setTimelineSimulations({});
    setBottomPanelOpen(false);
    setBottomPanelTab('problems');
    try {
      await clearSystems();
      await clearSnapshots();
      await clearTimelineSimulations();
      await clearValidationStatuses();
      clearDraft();
      await ensureBuiltInCases([], 'reset');
      // After a full reset, start with the initial systems listed but none
      // open; the user picks a system explicitly. Persist that empty state so
      // a browser refresh does not auto-open a starter system.
      saveDraft({
        version: 2,
        view: 'workspace',
        activeSystemId: null,
        selectedExampleId: null,
        editorTab: 'visual',
        activeKey: 'none',
        drafts: {},
        openCaseIds: [],
        casePages: {},
        bottomPanelTab: 'problems',
        bottomPanelOpen: false,
      });
      await refreshStorageEstimate();
    } catch (error) {
      handleStorageError(error, 'Could not reset');
    } finally {
      resettingRef.current = false;
    }
  };

  /* ------------------------------ preferences ----------------------------- */
  const openPreferences = () => {
    setPrefsDraft({
      ...preferences,
      options: { ...preferences.options },
    });
    setPreferencesOpen(true);
  };

  const savePreferencesModal = () => {
    const next = {
      ...prefsDraft,
      theme: isThemePreference(prefsDraft.theme)
        ? prefsDraft.theme
        : effectiveTheme,
      options: { ...prefsDraft.options },
    };
    setPreferences(next);
    setTheme(next.theme);
    savePreferences(next);
    setPreferencesOpen(false);
    addLog('Preferences saved.');
  };

  const handleCycleTheme = () => {
    const next = getNextTheme(effectiveTheme);
    setTheme(next);
    const nextPrefs = { ...preferences, theme: next };
    setPreferences(nextPrefs);
    savePreferences(nextPrefs);
  };

  const closeOverlay = () => {
    if (preferencesOpen) setPreferencesOpen(false);
    if (aboutOpen) setAboutOpen(false);
    if (resetOpen) setResetOpen(false);
    if (engineInfoOpen) setEngineInfoOpen(false);
  };

  const toggleCasesView = () => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(max-width: 1024px)').matches
    ) {
      setSidebarOpen((value) => !value);
    } else {
      setCasesVisible((value) => !value);
    }
  };

  /* --------------------------------- menus -------------------------------- */
  const hasActive = Boolean(activeCaseRecord);
  const menus: MenuDef[] = [
    {
      label: 'File',
      testId: 'menu-file',
      items: [
        { label: 'New system', action: () => void handleNewSystem(), testId: 'menu-new-system' },
        { label: 'Import .txt…', action: () => globalImportInputRef.current?.click(), testId: 'menu-import-txt' },
        { label: 'Save snapshot', action: handleSaveSnapshot, disabled: !hasActive, separatorBefore: true, testId: 'menu-save-snapshot' },
        { label: 'Download active system (.txt)', action: () => handleDownloadCase(), disabled: !hasActive, testId: 'menu-download-txt' },
        { label: 'Download all systems (.zip)', action: handleDownloadAllSystemsZip, disabled: cases.length === 0, testId: 'menu-download-all-zip' },
        { label: 'Export workspace JSON…', action: handleExportWorkspace, separatorBefore: true, testId: 'menu-export-workspace' },
        { label: 'Import workspace JSON…', action: () => workspaceImportInputRef.current?.click(), testId: 'menu-import-workspace' },
        { label: 'Restore built-in examples', action: () => void handleRestoreBuiltIns(), disabled: running, testId: 'menu-restore-builtins' },
        { label: 'Reset', action: () => setResetOpen(true), disabled: running, testId: 'menu-reset-systems' },
        { label: 'Preferences…', action: openPreferences, separatorBefore: true, testId: 'menu-preferences' },
      ],
    },
    {
      label: 'Analysis',
      testId: 'menu-analysis',
      items: [
        { label: 'Validate active system', action: handleValidate, disabled: !hasActive || running || !canRun, testId: 'menu-validate' },
        { label: 'Run analysis', action: handleRun, disabled: !hasActive || running || !canRun, testId: 'menu-run' },
        { label: 'Stop', action: handleCancel, disabled: !running, testId: 'menu-stop' },
      ],
    },
    {
      label: 'View',
      testId: 'menu-view',
      items: [
        { label: casesVisible ? 'Hide Systems view' : 'Show Systems view', action: toggleCasesView, testId: 'menu-toggle-cases' },
        { label: bottomPanelOpen ? 'Collapse bottom panel' : 'Expand bottom panel', action: () => setBottomPanelOpen((value) => !value), testId: 'menu-toggle-dock' },
        { label: 'Problems', action: () => { setBottomPanelTab('problems'); setBottomPanelOpen(true); }, separatorBefore: true, testId: 'menu-problems' },
        { label: 'Log', action: () => { setBottomPanelTab('log'); setBottomPanelOpen(true); }, testId: 'menu-log' },
        { label: 'History', action: () => { setBottomPanelTab('history'); setBottomPanelOpen(true); }, testId: 'menu-history' },
      ],
    },
    {
      label: 'Help',
      testId: 'menu-help',
      items: [
        { label: 'About MAST-web', action: () => setAboutOpen(true), testId: 'menu-about' },
      ],
    },
  ];

  /* ------------------------------- rendering ------------------------------ */
  const saveLabel =
    saveState === 'saving'
      ? 'Saving…'
      : saveState === 'dirty'
        ? 'Unsaved changes'
        : saveState === 'conflict'
          ? 'Save conflict'
          : 'Saved';
  const runningCaseName = runningCaseId
    ? cases.find((item) => item.id === runningCaseId)?.name ?? 'system'
    : '';
  const editorTabs = openCaseIds
    .map((id) => cases.find((item) => item.id === id))
    .filter((item): item is SavedSystemRecord => Boolean(item));
  const simpleDisabledReason = simpleProjection.eligible
    ? undefined
    : [
        'Simple editor unavailable for this system:',
        ...Array.from(new Set(simpleProjection.reasons)).map(
          (reason) => `• ${reason}`,
        ),
      ].join('\n');
  const timelineDisabledReason = timelineProjection.eligible
    ? undefined
    : [
        'Timeline unavailable for this system:',
        ...Array.from(new Set(timelineProjection.reasons)).map(
          (reason) => `• ${reason}`,
        ),
      ].join('\n');
  const pageTabs = [
    {
      id: 'visual' as const,
      label: 'Visual editor',
      icon: <Icon name="diagram" size={14} />,
      testId: 'page-tab-visual',
    },
    {
      id: 'simple' as const,
      label: 'Simple editor',
      icon: <Icon name="clock" size={14} />,
      testId: 'page-tab-simple',
      disabled: !simpleProjection.eligible,
      title: simpleDisabledReason,
    },
    {
      id: 'text' as const,
      label: 'Text editor',
      icon: <Icon name="code" size={14} />,
      testId: 'page-tab-text',
    },
    {
      id: 'analysis' as const,
      label: 'Analysis',
      icon: <Icon name="play" size={14} />,
      testId: 'page-tab-analysis',
      className: 'case-page-tab-analysis',
      separatorBefore: true,
    },
    {
      id: 'timeline' as const,
      label: 'Timeline',
      icon: <Icon name="timeline" size={14} />,
      testId: 'page-tab-timeline',
      className: 'case-page-tab-timeline',
      disabled: !timelineProjection.eligible,
      title: timelineDisabledReason,
    },
  ];

  return (
    <div className="app-shell">
      <Header
        menus={menus}
        theme={effectiveTheme}
        onCycleTheme={handleCycleTheme}
        onOpenPreferences={openPreferences}
        onOpenEngineInfo={() => setEngineInfoOpen(true)}
      />
      <input
        ref={globalImportInputRef}
        type="file"
        accept=".txt,.mast,.mst,text/plain"
        multiple
        className="visually-hidden"
        aria-label="Import MAST model files"
        onChange={(event) => {
          if (event.target.files) void handleImportFiles(event.target.files);
          event.target.value = '';
        }}
      />
      <input
        ref={workspaceImportInputRef}
        type="file"
        accept=".json,application/json"
        className="visually-hidden"
        aria-label="Import workspace JSON"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void handleImportWorkspace(file);
          event.target.value = '';
        }}
      />

      {storageIssue && (
        <div className="global-banner banner-danger" role="alert" data-testid="storage-issue-banner">
          <Icon name="alertOctagon" size={18} />
          <div>
            <strong>
              {storageIssue.kind === 'blocked'
                ? 'Close other tabs to finish the local storage upgrade'
                : storageIssue.kind === 'quota'
                  ? 'Local storage quota exceeded'
                  : storageIssue.kind === 'versionchange'
                    ? 'Local storage upgraded in another tab'
                    : 'Local storage problem'}
            </strong>
            <span>{storageIssue.message}</span>
          </div>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setStorageIssue(null)}>
            Dismiss
          </button>
        </div>
      )}

      {conflict && activeCaseId === conflict.caseId && (
        <div className="global-banner banner-danger" role="alert" data-testid="save-conflict-banner">
          <Icon name="alertTriangle" size={18} />
          <div>
            <strong>This system changed in another tab</strong>
            <span>
              Your edits were kept in this tab but the saved copy is newer. Save your edits as a new system.
            </span>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={() => void handleSaveConflictAsCopy()}
            data-testid="save-as-copy-button"
          >
            Save as new system
          </button>
        </div>
      )}

      <div
        className={`workbench-body ${casesVisible ? '' : 'cases-hidden'}`}
        style={systemsSidebarResizer.paneStyle}
      >
        {casesVisible ? (
          <>
            <aside
              className={`cases-sidebar ${sidebarOpen ? 'open' : ''}`}
              aria-label="Systems view"
            >
              <Explorer
                cases={sortedCases}
                exampleCatalog={exampleCatalog}
                resetToken={explorerResetToken}
                selectedCaseId={selectedCaseId}
                activeCaseId={activeCaseId}
                problemCounts={problemCounts}
                onSelectCase={setSelectedCaseId}
                onOpenCase={(caseRecord) => openCaseRecord(caseRecord)}
                onAnalyzeCase={(caseRecord) => openCaseRecord(caseRecord, 'analysis')}
                onNewSystem={() => void handleNewSystem()}
                onImportFile={(file) => void handleImportFiles([file])}
                onRenameCase={(id, name) => void handleRenameCase(id, name)}
                onDuplicateCase={(caseRecord) => void handleDuplicateCase(caseRecord)}
                onDeleteCase={(caseRecord) => void handleDeleteCase(caseRecord)}
                onDownloadCase={(caseRecord) => handleDownloadCase(caseRecord)}
                onCollapse={toggleCasesView}
              />
            </aside>
            <div
              className={`systems-sidebar-resizer${
                systemsSidebarResizer.resizing ? ' resizing' : ''
              }`}
              data-testid="systems-sidebar-resizer"
              {...systemsSidebarResizer.resizerProps}
            />
          </>
        ) : (
          <aside
            className="cases-sidebar collapsed"
            aria-label="Systems view (collapsed)"
          >
            <button
              type="button"
              className="sidebar-expand-button"
              onClick={toggleCasesView}
              title="Show Systems view"
              aria-label="Show Systems view"
              data-testid="sidebar-expand-button"
            >
              <Icon name="chevronRight" size={15} />
            </button>
          </aside>
        )}
        {!sidebarOpen && (
          <button
            type="button"
            className="sidebar-mobile-open"
            onClick={toggleCasesView}
            title="Show Systems view"
            aria-label="Show Systems view"
            data-testid="sidebar-mobile-open"
          >
            <Icon name="chevronRight" size={15} />
          </button>
        )}
        {sidebarOpen && casesVisible && (
          <button
            type="button"
            className="explorer-backdrop"
            aria-label="Close Systems view"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        <main className="workbench-main">
          <div className="editor-area">
            <div className="editor-tab-strip" role="tablist" aria-label="Open systems">
              {editorTabs.length === 0 && (
                <span className="editor-tab-empty">No open editors</span>
              )}
              {editorTabs.map((caseRecord) => {
                const active = caseRecord.id === activeCaseId;
                return (
                  <div
                    key={caseRecord.id}
                    className={`editor-tab ${active ? 'active' : ''}`}
                    data-testid="editor-tab"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className="editor-tab-main"
                      onClick={() => activateCase(caseRecord.id)}
                      data-testid={`editor-tab-${caseRecord.id}`}
                    >
                      <Icon
                        name={caseRecord.source === 'visual' ? 'sliders' : 'fileText'}
                        size={13}
                      />
                      <span>{caseRecord.name}</span>
                      {problemCounts[caseRecord.id] &&
                        (problemCounts[caseRecord.id].errors > 0 ||
                          problemCounts[caseRecord.id].warnings > 0) && (
                          <span className="editor-tab-problems">
                            {problemCounts[caseRecord.id].errors > 0
                              ? `${problemCounts[caseRecord.id].errors}E`
                              : `${problemCounts[caseRecord.id].warnings}W`}
                          </span>
                        )}
                    </button>
                    <button
                      type="button"
                      className="editor-tab-close"
                      aria-label={`Close ${caseRecord.name}`}
                      onClick={() => closeCaseTab(caseRecord.id)}
                      data-testid={`editor-tab-close-${caseRecord.id}`}
                    >
                      <Icon name="x" size={12} />
                    </button>
                  </div>
                );
              })}
            </div>

            {!activeCaseRecord ? (
              <div className="editor-empty" data-testid="editor-empty">
                <Icon name="folderOpen" size={34} />
                <h2>No system open</h2>
                <p>
                  Double-click a system in the <strong>Systems</strong> view to open it, or create
                  a new system or import a <code>.txt</code> model.
                </p>
                <div className="empty-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    onClick={() => void handleNewSystem()}
                  >
                    <Icon name="plus" size={14} />
                    New system
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => globalImportInputRef.current?.click()}
                  >
                    <Icon name="upload" size={14} />
                    Import .txt
                  </button>
                </div>
                <p className="editor-empty-hint">
                  The Systems view on the left contains pre-existing examples and your systems. All
                  systems can be edited, renamed, duplicated, deleted, and exported the same way.
                </p>
              </div>
            ) : (
              <>
                <div className="case-header-bar">
                  <div className="case-page-tabs">
                    <Tabs
                      tabs={pageTabs}
                      active={activePage}
                      onChange={(next) => {
                        if (!activeCaseId) return;
                        setCasePages((previous) => ({
                          ...previous,
                          [activeCaseId]: next,
                        }));
                      }}
                      ariaLabel="System editor pages"
                      idPrefix="case-page"
                      className="case-pages-tabs"
                      tabClassName="case-page-tab"
                    />
                  </div>
                </div>

                <div className="case-page-content">
                  {activePage === 'visual' && (
                    <div
                      id="case-page-panel-visual"
                      role="tabpanel"
                      aria-labelledby="case-page-tab-visual"
                      className="case-page-panel"
                    >
                      {showVisualEditor ? (
                        <div
                          className="text-visual-panel"
                          data-testid={
                            source === 'text' ? 'text-visual-panel' : 'visual-panel'
                          }
                        >
                          {source === 'text' &&
                          textVisualResult &&
                          textVisualResult.unsupported.length > 0 ? (
                            <div
                              key="parse-notice"
                              className="visual-parse-notice visual-parse-warning"
                              data-testid="text-visual-unsupported"
                            >
                              <Icon name="alertTriangle" size={14} />
                              <span>
                                The text contains constructs not supported by the graphical
                                editor:{' '}
                                {textVisualResult.unsupported.slice(0, 6).join('; ')}
                                {textVisualResult.unsupported.length > 6
                                  ? `; and ${textVisualResult.unsupported.length - 6} more`
                                  : ''}
                                . The graphical view below is read-only; edit the Text page.
                              </span>
                            </div>
                          ) : null}
                          <div key="editor-host" className="visual-editor-host">
                            <VisualEditor
                              model={
                                source === 'visual'
                                  ? visualModel
                                  : textVisualResult?.model ?? createDefaultVisualModel()
                              }
                              page={
                                activeCaseId
                                  ? visualPages[activeCaseId] ?? 'resources'
                                  : 'resources'
                              }
                              onPageChange={(nextPage) => {
                                if (!activeCaseId) return;
                                setVisualPages((previous) => ({
                                  ...previous,
                                  [activeCaseId]: nextPage,
                                }));
                              }}
                              focusSelection={
                                visualFocus && visualFocus.caseId === activeCaseId
                                  ? {
                                      token: visualFocus.token,
                                      ...visualFocus.target,
                                    }
                                  : null
                              }
                              restoreSelection={
                                visualSelectionRestore &&
                                visualSelectionRestore.caseId === activeCaseId
                                  ? {
                                      token: visualSelectionRestore.token,
                                      selection: visualSelectionRestore.selection,
                                    }
                                  : null
                              }
                              onRestoreSelectionApplied={(token) => {
                                setVisualSelectionRestore((current) =>
                                  current && current.token === token
                                    ? null
                                    : current,
                                );
                              }}
                              onSelectionChange={(nextSelection) => {
                                if (activeCaseId) {
                                  visualSelectionRef.current[activeCaseId] =
                                    nextSelection;
                                }
                              }}
                              onVisualNavigate={(navigation) => {
                                if (!activeCaseId) return;
                                const currentVisualPage =
                                  visualPages[activeCaseId] ?? 'resources';
                                const currentSelection =
                                  visualSelectionRef.current[activeCaseId] ?? null;
                                window.history.replaceState(
                                  appHistoryState(activeCaseId, 'visual', {
                                    page: currentVisualPage,
                                    selection: currentSelection,
                                  }),
                                  '',
                                  window.location.href,
                                );
                                window.history.pushState(
                                  appHistoryState(activeCaseId, 'visual', {
                                    page: navigation.page,
                                    selection: navigation.selection,
                                  }),
                                  '',
                                  window.location.href,
                                );
                              }}
                              onChange={handleVisualChange}
                              onSave={() => void handleSaveVisual()}
                              onDiscard={handleDiscardChanges}
                              onCopy={async () => {
                                const content = source === 'visual' ? previewText : textContent;
                                const ok = await copyToClipboard(content);
                                addLog(
                                  ok
                                    ? source === 'visual'
                                      ? 'Copied generated MAST model to clipboard.'
                                      : 'Copied model text to clipboard.'
                                    : 'Could not copy to clipboard.',
                                  ok ? 'info' : 'error',
                                  activeCaseId,
                                  systemName,
                                );
                              }}
                              onDownload={() =>
                                handleDownloadCase(
                                  undefined,
                                  source === 'visual' ? previewText : textContent,
                                )
                              }
                              dirty={hasUnsavedChanges}
                              saving={saveState === 'saving'}
                              validation={
                                source === 'visual'
                                  ? validation
                                  : textVisualValidation ?? {
                                      valid: true,
                                      errors: [],
                                      warnings: [],
                                      utilization: 0,
                                    }
                              }
                              readOnly={
                                source === 'text' &&
                                (textVisualResult?.unsupported.length ?? 0) > 0
                              }
                            />
                          </div>
                        </div>
                      ) : (
                        <div
                          className="visual-unavailable"
                          data-testid="visual-unavailable-panel"
                        >
                          <div className="alert alert-info" role="status">
                            <Icon name="info" size={18} />
                            <div>
                              <p className="alert-title">
                                Could not build a graphical view of this system
                              </p>
                              <p className="alert-text">
                                {textVisualResult?.error ??
                                  'The model could not be parsed as MAST text.'}
                              </p>
                            </div>
                          </div>
                          <div className="structure-summary" data-testid="structure-summary">
                            <h3>Read-only structure summary</h3>
                            {structureSummary.length === 0 ? (
                              <p className="muted">No structure summary available.</p>
                            ) : (
                              <ul>
                                {structureSummary.map((line) => (
                                  <li key={line}>{line}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {activePage === 'simple' && (
                    <div
                      id="case-page-panel-simple"
                      role="tabpanel"
                      aria-labelledby="case-page-tab-simple"
                      className="case-page-panel"
                    >
                      {simpleEditorModel && simpleProjection.eligible ? (
                        <SimpleTasksEditor
                          model={simpleEditorModel}
                          projection={simpleProjection}
                          validation={
                            source === 'visual'
                              ? validation
                              : textVisualValidation ?? {
                                  valid: true,
                                  errors: [],
                                  warnings: [],
                                  utilization: 0,
                                }
                          }
                          dirty={hasUnsavedChanges}
                          saving={saveState === 'saving'}
                          onChange={handleVisualChange}
                          onSave={() => void handleSaveVisual()}
                          onDiscard={handleDiscardChanges}
                          onCopy={async () => {
                            const content = source === 'visual' ? previewText : textContent;
                            const ok = await copyToClipboard(content);
                            addLog(
                              ok
                                ? source === 'visual'
                                  ? 'Copied generated MAST model to clipboard.'
                                  : 'Copied model text to clipboard.'
                                : 'Could not copy to clipboard.',
                              ok ? 'info' : 'error',
                              activeCaseId,
                              systemName,
                            );
                          }}
                          onDownload={() =>
                            handleDownloadCase(
                              undefined,
                              source === 'visual' ? previewText : textContent,
                            )
                          }
                        />
                      ) : (
                        <div className="visual-unavailable" data-testid="simple-unavailable-panel">
                          <div className="alert alert-info" role="status">
                            <Icon name="info" size={18} />
                            <div>
                              <p className="alert-title">
                                Simple editor is not available for this system
                              </p>
                              <p className="alert-text">
                                {simpleProjection.reasons.join(' ')}
                              </p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {activePage === 'text' && (
                    <div
                      id="case-page-panel-text"
                      role="tabpanel"
                      aria-labelledby="case-page-tab-text"
                      className="case-page-panel"
                    >
                      <div className="text-editor-panel">
                        {textSaveError && (
                          <div
                            className="text-save-error"
                            role="alert"
                            data-testid="text-save-error"
                          >
                            <Icon name="alertTriangle" size={15} />
                            <span>{textSaveError.message}</span>
                          </div>
                        )}
                        <TextEditor
                          key={`editor-${activeCaseId}`}
                          value={textDraft}
                          onChange={handleTextChange}
                          onOpenFile={(file) => void handleImportFiles([file])}
                          jumpToLine={jumpToLine}
                          onSave={() => void handleSaveText()}
                          onDiscard={handleDiscardChanges}
                          onCopy={async () => {
                            const ok = await copyToClipboard(textDraft);
                            addLog(
                              ok
                                ? 'Copied MAST text to clipboard.'
                                : 'Could not copy to clipboard.',
                              ok ? 'info' : 'error',
                              activeCaseId,
                              systemName,
                            );
                          }}
                          onDownload={() => handleDownloadCase(undefined, textDraft)}
                          saving={textSaving}
                          dirty={hasUnsavedChanges}
                        />
                      </div>
                    </div>
                  )}

                  {activePage === 'analysis' && (
                    <div
                      id="case-page-panel-analysis"
                      role="tabpanel"
                      aria-labelledby="case-page-tab-analysis"
                      className="case-page-panel"
                    >
                      <AnalysisPage
                        caseRecord={activeCaseRecord}
                        config={runConfig}
                        onConfigChange={handleRunConfigChange}
                        busy={running}
                        runningThisCase={running && runningCaseId === activeCaseId}
                        elapsedMs={elapsedMs}
                        runningTool={runningTool}
                        timeoutMs={runningTimeout}
                        canRun={canRun}
                        disabledReason={disabledReason}
                        toolHints={toolHints}
                        operationNames={operationNames}
                        run={currentRun}
                        parsed={parsed}
                        stale={stale}
                        onValidate={handleValidate}
                        onRun={handleRun}
                        onCancel={handleCancel}
                        onSaveAssigned={(content, name) => {
                          void handleSaveAssignedModel(content, name);
                        }}
                        onOpenVisual={handleOpenVisualTarget}
                        onNotify={(message, tone) => {
                          addLog(message, tone === 'error' ? 'error' : 'info', activeCaseId, systemName);
                        }}
                        onJumpToLine={
                          source === 'text'
                            ? (line) => {
                                setCasePages((previous) => ({
                                  ...previous,
                                  [activeCaseId ?? '']: 'text',
                                }));
                                setJumpToLine({ line, token: Date.now() });
                              }
                            : undefined
                        }
                      />
                    </div>
                  )}

                  {activePage === 'timeline' && (
                    <div
                      id="case-page-panel-timeline"
                      role="tabpanel"
                      aria-labelledby="case-page-tab-timeline"
                      className="case-page-panel"
                    >
                      {activeCaseRecord && timelineProjection.eligible ? (
                        <TimelineEditor
                          key={activeCaseId ?? 'timeline'}
                          projection={timelineProjection}
                          systemName={activeCaseRecord.name}
                          dirty={hasUnsavedChanges}
                          simulation={activeTimelineSimulation}
                          outdated={timelineOutdated}
                          statsUi={
                            activeCaseId
                              ? timelineStatsUiRef.current[activeCaseId]
                              : undefined
                          }
                          onStatsUiChange={(nextStatsUi) => {
                            if (activeCaseId) {
                              timelineStatsUiRef.current[activeCaseId] = nextStatsUi;
                            }
                          }}
                          onSimulate={(nextResult) => {
                            if (!activeCaseId) return;
                            const caseId = activeCaseId;
                            const sourceSignature = activeCaseSavedSignature;
                            const snapshot = { result: nextResult, sourceSignature };
                            setTimelineSimulations((previous) => ({
                              ...previous,
                              [caseId]: snapshot,
                            }));
                            void saveTimelineSimulation({
                              systemId: caseId,
                              result: nextResult,
                              sourceSignature,
                              updatedAt: Date.now(),
                            }).catch((error) =>
                              handleStorageError(
                                error,
                                'Could not save the timeline simulation',
                              ),
                            );
                          }}
                          analysis={{
                            hasResult: timelineHasAnalysis,
                            tool: currentRun?.tool ?? null,
                            stale: timelineAnalysisStale,
                            byTask: timelineWcrtByTask,
                            running: running && runningCaseId === activeCaseId,
                            canRun: canRun && !running,
                            disabledReason,
                            onRunAnalysis: handleRun,
                            onOpenAnalysis: () => {
                              if (!activeCaseId) return;
                              setCasePages((previous) => ({
                                ...previous,
                                [activeCaseId]: 'analysis',
                              }));
                            },
                          }}
                        />
                      ) : (
                        <div
                          className="visual-unavailable"
                          data-testid="timeline-unavailable-panel"
                        >
                          <div className="alert alert-info" role="status">
                            <Icon name="info" size={18} />
                            <div>
                              <p className="alert-title">
                                Timeline is not available for this system
                              </p>
                              <p className="alert-text">
                                {timelineProjection.reasons.join(' ')}
                              </p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <BottomDock
            open={bottomPanelOpen}
            activeTab={bottomPanelTab}
            onTabChange={setBottomPanelTab}
            onToggleOpen={() => setBottomPanelOpen((value) => !value)}
            problems={problems}
            onOpenProblem={openProblem}
            logEntries={logEntries}
            onClearLog={() => setLogEntries([])}
            snapshots={snapshots}
            cases={sortedCases}
            activeCaseId={activeCaseId}
            onRestoreSnapshot={(snapshot) => void handleRestoreSnapshot(snapshot)}
            onRerunSnapshot={(snapshot) => void handleRerunSnapshot(snapshot)}
            onDeleteSnapshot={(snapshot) => void handleDeleteSnapshot(snapshot)}
            onTogglePinSnapshot={(snapshot) => void handleTogglePinSnapshot(snapshot)}
            onNotify={(message, tone) => {
              addLog(message, tone === 'error' ? 'error' : 'info', activeCaseId, systemName);
            }}
            onSaveAssigned={(content, name) => {
              void handleSaveAssignedModel(content, name);
            }}
          />
        </main>
      </div>

      <div className="status-bar" data-testid="status-bar">
        <div className="status-section">
          <span className="status-item" data-testid="status-active-case">
            <Icon name="fileText" size={12} />
            <span className="status-text">
              {activeCaseRecord
                ? systemName.trim() || activeCaseRecord.name
                : 'No system open'}
            </span>
          </span>
          <span className="status-item" data-testid="status-save-state">
            <span className="status-text">{saveLabel}</span>
          </span>
          {running && (
            <span className="status-item status-running" data-testid="status-running">
              <Icon name="loader" size={12} className="spin" />
              <span className="status-text">
                Running {runningTool} for {runningCaseName}… {Math.round(elapsedMs)} ms
              </span>
            </span>
          )}
        </div>
        <div className="status-section">
          <span
            className="status-item status-storage"
            title="Local storage estimate"
            data-testid="status-storage"
          >
            <span className="status-text">
              {storageEstimate?.usage !== undefined
                ? `${Math.round(storageEstimate.usage / 1024)} KB used`
                : 'Local storage'}
            </span>
          </span>
          <button
            type="button"
            className="status-button"
            onClick={() => {
              if (bottomPanelOpen && bottomPanelTab === 'log') {
                setBottomPanelOpen(false);
              } else {
                setBottomPanelTab('log');
                setBottomPanelOpen(true);
              }
            }}
            aria-expanded={bottomPanelOpen && bottomPanelTab === 'log'}
            data-testid="status-log"
          >
            <span className="status-text">Log ({logEntries.length})</span>
          </button>
          <button
            type="button"
            className={`status-button ${totalErrors > 0 ? 'has-errors' : ''}`}
            onClick={() => {
              if (bottomPanelOpen && bottomPanelTab === 'problems') {
                setBottomPanelOpen(false);
              } else {
                setBottomPanelTab('problems');
                setBottomPanelOpen(true);
              }
            }}
            aria-expanded={bottomPanelOpen && bottomPanelTab === 'problems'}
            data-testid="status-problems"
          >
            <span className="status-text">
              {totalErrors} error{totalErrors === 1 ? '' : 's'}, {totalWarnings}{' '}
              warning{totalWarnings === 1 ? '' : 's'}
            </span>
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`toast ${toast.tone === 'error' ? 'toast-error' : ''}`}
          role="status"
          data-testid="toast"
        >
          <Icon
            name={toast.tone === 'error' ? 'alertTriangle' : 'checkCircle'}
            size={17}
          />
          <span>{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              className="btn btn-ghost btn-small toast-action"
              onClick={() => {
                const action = toast.onAction;
                setToast(null);
                action?.();
              }}
              data-testid="toast-action"
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}

      {resetOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setResetOpen(false);
          }}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Reset"
            data-testid="reset-systems-dialog"
          >
            <div className="modal-head">
              <div>
                <p className="eyebrow">File</p>
                <h2>Reset</h2>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-small"
                onClick={() => setResetOpen(false)}
                aria-label="Close reset"
              >
                <Icon name="x" size={15} />
              </button>
            </div>
            <div className="modal-body">
              <p>
                This replaces all systems, snapshots, and validation statuses
                with the initial built-in systems. Preferences are kept.
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => setResetOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={() => void handleResetSystems()}
                data-testid="reset-systems-confirm"
              >
                <Icon name="trash" size={13} />
                Reset
              </button>
            </div>
          </div>
        </div>
      )}

      {preferencesOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeOverlay();
          }}
        >
          <div
            className="modal preferences-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Preferences"
            data-testid="preferences-dialog"
          >
            <div className="modal-head">
              <div>
                <p className="eyebrow">MAST-web</p>
                <h2>Preferences</h2>
              </div>
              <button type="button" className="btn btn-ghost btn-icon btn-small" onClick={closeOverlay} aria-label="Close preferences">
                <Icon name="x" size={15} />
              </button>
            </div>
            <div className="modal-body preferences-body">
              <p className="field-hint">
                Global defaults are used for newly created systems. Each system stores its own
                analysis configuration.
              </p>
              <div className="theme-picker">
                <label className="field">
                  <span>Theme</span>
                  <select
                    value={prefsDraft.theme}
                    onChange={(event) =>
                      setPrefsDraft({
                        ...prefsDraft,
                        theme: event.target.value as Preferences['theme'],
                      })
                    }
                    data-testid="pref-theme"
                  >
                    <option value="system">System (auto)</option>
                    {THEMES.map((themeOption) => (
                      <option key={themeOption.id} value={themeOption.id}>
                        {themeOption.label}
                      </option>
                    ))}
                  </select>
                </label>
                <div
                  className="theme-preview"
                  aria-hidden="true"
                  data-testid="pref-theme-preview"
                  style={{
                    backgroundColor: previewTheme.swatch.background,
                    borderColor: previewTheme.swatch.accent,
                  }}
                >
                  <span
                    className="theme-preview-surface"
                    style={{ backgroundColor: previewTheme.swatch.surface }}
                  >
                    <span
                      className="theme-preview-line"
                      style={{ backgroundColor: previewTheme.swatch.text }}
                    />
                    <span
                      className="theme-preview-line theme-preview-line-short"
                      style={{ backgroundColor: previewTheme.swatch.text }}
                    />
                  </span>
                  <span
                    className="theme-preview-accent"
                    style={{ backgroundColor: previewTheme.swatch.accent }}
                  />
                  <span className="theme-preview-label">
                    {prefsDraft.theme === 'system'
                      ? `${previewTheme.label} · follows system`
                      : previewTheme.label}
                  </span>
                </div>
                <p className="field-hint">{previewTheme.description}</p>
              </div>
              <label className="field">
                <span>Default analysis tool for new systems</span>
                <select
                  value={prefsDraft.tool}
                  onChange={(event) =>
                    setPrefsDraft({ ...prefsDraft, tool: event.target.value })
                  }
                  data-testid="pref-tool"
                >
                  {TOOLS.map((tool) => (
                    <option key={tool.id} value={tool.id}>
                      {tool.name} ({tool.id})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Default maximum time for new systems</span>
                <select
                  value={prefsDraft.timeoutMs}
                  onChange={(event) =>
                    setPrefsDraft({ ...prefsDraft, timeoutMs: Number(event.target.value) })
                  }
                  data-testid="pref-timeout"
                >
                  {TIMEOUT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="option-row">
                <input
                  type="checkbox"
                  checked={prefsDraft.options.slacks}
                  onChange={(event) =>
                    setPrefsDraft({
                      ...prefsDraft,
                      options: { ...prefsDraft.options, slacks: event.target.checked } as RunOptionsState,
                    })
                  }
                />
                <span>
                  <strong>Enable Slack and utilization by default</strong>
                  <small>Used for new systems (-s)</small>
                </span>
              </label>
              <label className="option-row">
                <input
                  type="checkbox"
                  checked={prefsDraft.options.ceilings}
                  onChange={(event) =>
                    setPrefsDraft({
                      ...prefsDraft,
                      options: { ...prefsDraft.options, ceilings: event.target.checked } as RunOptionsState,
                    })
                  }
                />
                <span>
                  <strong>Enable Ceilings by default</strong>
                  <small>Used for new systems (-c)</small>
                </span>
              </label>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary btn-small" onClick={closeOverlay}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={savePreferencesModal}
                data-testid="preferences-save"
              >
                Save preferences
              </button>
            </div>
          </div>
        </div>
      )}

      {engineInfoOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setEngineInfoOpen(false);
          }}
        >
          <div
            className="modal about-modal"
            role="dialog"
            aria-modal="true"
            aria-label="MAST WebAssembly engine"
            data-testid="engine-info-dialog"
          >
            <div className="modal-head">
              <div>
                <p className="eyebrow">Engine</p>
                <h2>MAST 1.7.0.1 · WebAssembly</h2>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-small"
                onClick={() => setEngineInfoOpen(false)}
                aria-label="Close engine information"
                data-testid="engine-info-close"
              >
                <Icon name="x" size={15} />
              </button>
            </div>
            <div className="modal-body">
              <p>
                <strong>MAST-web</strong> · MAST engine 1.7.0.1 (Universidad de
                Cantabria) compiled to WebAssembly with GNAT-LLVM · License{' '}
                <a
                  href="https://github.com/rivasjm/MAST-web/blob/main/LICENSE"
                  target="_blank"
                  rel="noreferrer"
                >
                  GPL-3.0-or-later
                </a>
                .
              </p>
              <p className="muted">
                Source code, patches, and build scripts at{' '}
                <a
                  href="https://github.com/rivasjm/MAST-web"
                  target="_blank"
                  rel="noreferrer"
                >
                  github.com/rivasjm/MAST-web
                </a>{' '}
                · Original MAST at{' '}
                <a
                  href="https://github.com/istr-uc/MAST"
                  target="_blank"
                  rel="noreferrer"
                >
                  github.com/istr-uc/MAST
                </a>
                . No backend or telemetry: models and results stay in your
                browser.
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={() => setEngineInfoOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {aboutOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeOverlay();
          }}
        >
          <div className="modal about-modal" role="dialog" aria-modal="true" aria-label="About MAST-web" data-testid="about-dialog">
            <div className="modal-head">
              <div>
                <p className="eyebrow">About</p>
                <h2>MAST-web</h2>
              </div>
              <button type="button" className="btn btn-ghost btn-icon btn-small" onClick={closeOverlay} aria-label="Close about">
                <Icon name="x" size={15} />
              </button>
            </div>
            <div className="modal-body">
              <p>
                Static workbench for real-time systems modeling and analysis with MAST
                (Modelling and Analysis Suite for Real-Time Applications), compiled from its
                Ada sources to WebAssembly and executed locally in your browser.
              </p>
              <p className="muted">
                Version {APP_VERSION} · GPL-3.0-or-later · No backend, no remote API, no
                telemetry.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function initialCaseId(draft: DraftState | null): string | null {
  return draft?.activeSystemId ?? null;
}
