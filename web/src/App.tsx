import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { TextEditor } from './components/TextEditor';
import { VisualEditor, type VisualParseState } from './components/VisualEditor';
import { ResultsPanel } from './components/ResultsPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { Explorer } from './components/Explorer';
import { RunBar } from './components/RunBar';
import { Tabs, TabPanel } from './components/Tabs';
import { Icon } from './components/Icon';
import {
  createDefaultVisualModel,
  generateMastModel,
  slugifyModelName,
  type VisualModel,
} from './lib/mastModel';
import { parseMastOutput, type RawRunResult } from './lib/mastOutput';
import { normalisePolicy, parseModelStructure, summarizeModelStructure } from './lib/modelStructure';
import { MastRunner } from './lib/mastRunner';
import { buildToolOptions } from './lib/tools';
import type { ExampleMeta } from './lib/examples';
import {
  APP_VERSION,
  DEFAULT_OPTIONS,
  buildHistoryExport,
  computeResultsHash,
  deleteSnapshot,
  deleteSystem,
  getStorageEstimate,
  importHistoryPayload,
  listSnapshots,
  listSystems,
  listValidationStatuses,
  loadDraft,
  loadPreferences,
  makeUuid,
  normalizeRunConfig,
  onStorageIssue,
  restoreSnapshotAsCopy,
  restoredRunConfig,
  saveDraft,
  savePreferences,
  saveSnapshot,
  saveSystem,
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
import { copyToClipboard, downloadTextFile, readFileAsText } from './lib/download';

type WorkspaceView = 'workspace' | 'history';
type EditorTab = 'visual' | 'text';
type MobilePane = 'model' | 'configure' | 'results';
type SaveState = 'saved' | 'saving' | 'dirty' | 'conflict';

interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

interface RunContext {
  key: string;
  systemId: string | null;
  hash: string;
}

interface RunTarget {
  key: string;
  systemId: string | null;
  systemName: string;
  systemContent: string;
  systemSource: 'visual' | 'text';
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
  const clean = base.trim() || 'model';
  const names = new Set(Array.from(existingNames, (name) => name.toLowerCase()));
  if (!names.has(clean.toLowerCase())) return clean;
  let index = 2;
  while (names.has(`${clean}_${index}`.toLowerCase())) index += 1;
  return `${clean}_${index}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function initialDraftValue(draft: DraftState | null): {
  key: string;
  entry: SystemDraft | null;
  systemId: string | null;
  exampleId: string | null;
} {
  if (!draft) {
    return { key: 'unsaved', entry: null, systemId: null, exampleId: null };
  }
  const key = draft.activeKey || 'unsaved';
  return {
    key,
    entry: draft.drafts[key] ?? null,
    systemId: draft.activeSystemId,
    exampleId: draft.selectedExampleId,
  };
}

export default function App() {
  /* ------------------------------ preferences ----------------------------- */
  const [initialPrefs] = useState<Preferences>(() => loadPreferences());
  const [preferences, setPreferences] = useState<Preferences>(initialPrefs);
  const [theme, setTheme] = useState(initialPrefs.theme);

  /* ------------------------------- draft init ----------------------------- */
  const [initialDraft] = useState<DraftState | null>(() => loadDraft());
  const initial = useMemo(() => initialDraftValue(initialDraft), [initialDraft]);
  const initialVisual = useMemo(
    () => initial.entry?.visualModel ?? createDefaultVisualModel(),
    [initial],
  );
  const initialName = initial.entry?.name ?? 'single_processor_example';
  const initialSource: 'visual' | 'text' = initial.entry?.source ?? 'visual';
  const initialText =
    initial.entry?.textContent ??
    generateMastModel(initialVisual, initialName, today()).text;
  const initialConfig =
    initial.entry?.runConfig ?? defaultConfigFromPreferences(initialPrefs);

  /* ------------------------------ app state ------------------------------- */
  const [view, setView] = useState<WorkspaceView>(initialDraft?.view ?? 'workspace');
  const [activeSystemId, setActiveSystemId] = useState<string | null>(
    initial.systemId,
  );
  const [selectedExampleId, setSelectedExampleId] = useState<string | null>(
    initial.exampleId,
  );
  const [editorTab, setEditorTab] = useState<EditorTab>(
    initialDraft?.editorTab ?? (initialSource === 'visual' ? 'visual' : 'text'),
  );
  const [systemName, setSystemName] = useState(initialName);
  const [source, setSource] = useState<'visual' | 'text'>(initialSource);
  const [textContent, setTextContent] = useState(initialText);
  const [visualModel, setVisualModel] = useState<VisualModel>(initialVisual);
  const [convertedFromVisual, setConvertedFromVisual] = useState(
    initial.entry?.convertedFromVisual ?? false,
  );
  const [baseRevision, setBaseRevision] = useState<number | undefined>(
    initial.entry?.baseRevision,
  );
  const [runConfig, setRunConfig] = useState<RunConfig>(initialConfig);
  const [saveState, setSaveState] = useState<SaveState>('saved');

  const [systems, setSystems] = useState<SavedSystemRecord[]>([]);
  const [snapshots, setSnapshots] = useState<RunSnapshotRecord[]>([]);
  const [validationStatuses, setValidationStatuses] = useState<
    Record<string, ValidationStatusRecord>
  >({});
  const [examples, setExamples] = useState<ExampleMeta[]>([]);
  const [examplesError, setExamplesError] = useState<string | null>(null);
  const [exampleCache, setExampleCache] = useState<Record<string, string>>({});

  const [storageIssue, setStorageIssue] = useState<StorageIssue | null>(null);
  const [conflict, setConflict] = useState<{
    systemId: string;
    current: SavedSystemRecord;
  } | null>(null);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const [storageEstimate, setStorageEstimate] = useState<{
    usage?: number;
    quota?: number;
  } | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<MobilePane>('model');
  const [runDetailsOpen, setRunDetailsOpen] = useState(false);

  /* ------------------------------- running -------------------------------- */
  const runner = useMemo(() => new MastRunner(), []);
  const [running, setRunning] = useState(false);
  const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [runningTool, setRunningTool] = useState('default');
  const [runningTimeout, setRunningTimeout] = useState(30000);
  const [currentRun, setCurrentRun] = useState<RunView | null>(null);
  const [runContext, setRunContext] = useState<RunContext | null>(null);
  const [visualParseState, setVisualParseState] = useState<VisualParseState | null>(
    null,
  );
  const [jumpToLine, setJumpToLine] = useState<{
    line: number;
    token: number;
  } | null>(null);

  /* -------------------------------- misc ---------------------------------- */
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftsRef = useRef<Record<string, SystemDraft>>(
    initialDraft?.drafts ?? {},
  );
  const activeKey = activeSystemId
    ? activeSystemId
    : selectedExampleId
      ? `example:${selectedExampleId}`
      : 'unsaved';
  const activeKeyRef = useRef(activeKey);
  const runningRef = useRef(false);
  const initializedRef = useRef(false);

  /* ------------------------------ derived state --------------------------- */
  const generated = useMemo(
    () =>
      generateMastModel(
        visualModel,
        systemName.trim() || 'visual_model',
        today(),
      ),
    [visualModel, systemName],
  );
  const validation = generated.validation;
  const previewText = generated.text;
  const currentText = source === 'visual' ? previewText : textContent;
  const effectiveRunConfig = useMemo(
    () => withComputedArgs(runConfig),
    [runConfig],
  );
  const validationRunConfig = useMemo(
    () => buildValidateConfig(runConfig.timeoutMs),
    [runConfig.timeoutMs],
  );

  const parsed = useMemo(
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
    currentRun &&
      runContext &&
      runContext.key === activeKey &&
      runContext.hash !== currentHash,
  );

  const activeValidation = activeSystemId
    ? validationStatuses[activeSystemId]
    : undefined;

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
    }
    if (hasFixed && !hasEdf) {
      hints.edf_monoprocessor = 'requires an EDF scheduler (EDF_Only)';
    }
    return hints;
  }, [currentText]);

  const structureSummary = useMemo(
    () => summarizeModelStructure(textContent),
    [textContent],
  );

  const canRun =
    source === 'visual'
      ? validation.valid && Boolean(previewText.trim())
      : Boolean(textContent.trim());
  const disabledReason =
    source === 'visual' && !validation.valid
      ? 'Fix the visual form errors before running.'
      : source === 'text' && !textContent.trim()
        ? 'The model is empty. Load an example or write a MAST model.'
        : undefined;

  /* ------------------------------- toasts --------------------------------- */
  const notify = useCallback(
    (
      message: string,
      tone: 'info' | 'error' = 'info',
      action?: { label: string; onAction: () => void },
    ) => {
      setToast({
        id: Date.now(),
        message,
        tone,
        actionLabel: action?.label,
        onAction: action?.onAction,
      });
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), action ? 9000 : 3600);
    },
    [],
  );

  const handleStorageError = useCallback(
    (error: unknown, context?: string) => {
      if (error instanceof Error && 'code' in error) {
        const code = (error as { code: StorageIssue['kind'] }).code;
        setStorageIssue({ kind: code, message: error.message });
      } else {
        setStorageIssue({
          kind: 'error',
          message: `${context ? `${context}: ` : ''}${errorMessage(error)}`,
        });
      }
      if (context) notify(`${context}: ${errorMessage(error)}`, 'error');
    },
    [notify],
  );

  useEffect(() => {
    const unsubscribe = onStorageIssue((issue) => setStorageIssue(issue));
    return unsubscribe;
  }, []);

  const refreshStorageEstimate = useCallback(async () => {
    const estimate = await getStorageEstimate();
    setStorageEstimate(estimate);
  }, []);

  const refreshSnapshots = useCallback(async () => {
    try {
      setSnapshots(await listSnapshots());
      await refreshStorageEstimate();
    } catch (error) {
      handleStorageError(error, 'Could not read snapshots');
    }
  }, [handleStorageError, refreshStorageEstimate]);

  const refreshSystems = useCallback(async () => {
    try {
      setSystems(await listSystems());
    } catch (error) {
      handleStorageError(error, 'Could not read saved systems');
    }
  }, [handleStorageError]);

  const refreshHistory = useCallback(async () => {
    try {
      const [systemList, snapshotList, statuses] = await Promise.all([
        listSystems(),
        listSnapshots(),
        listValidationStatuses(),
      ]);
      setSystems(systemList);
      setSnapshots(snapshotList);
      const map: Record<string, ValidationStatusRecord> = {};
      for (const status of statuses) map[status.systemId] = status;
      setValidationStatuses(map);
      await refreshStorageEstimate();
      return { systems: systemList, snapshots: snapshotList };
    } catch (error) {
      handleStorageError(error, 'Could not read local history');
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
      convertedFromVisual,
      baseRevision,
      runConfig,
    }),
    [
      systemName,
      source,
      textContent,
      visualModel,
      convertedFromVisual,
      baseRevision,
      runConfig,
    ],
  );

  const flushDraft = useCallback(() => {
    const key = activeKeyRef.current;
    const drafts = {
      ...draftsRef.current,
      [key]: currentDraftEntry(),
    };
    draftsRef.current = drafts;
    saveDraft({
      version: 2,
      view,
      activeSystemId,
      selectedExampleId,
      editorTab,
      activeKey: key,
      drafts,
    });
  }, [
    activeSystemId,
    selectedExampleId,
    editorTab,
    view,
    currentDraftEntry,
  ]);

  useEffect(() => {
    activeKeyRef.current = activeKey;
  }, [activeKey]);

  useEffect(() => {
    runningRef.current = running;
  }, [running]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const key = activeKey;
      const drafts = {
        ...draftsRef.current,
        [key]: currentDraftEntry(),
      };
      draftsRef.current = drafts;
      saveDraft({
        version: 2,
        view,
        activeSystemId,
        selectedExampleId,
        editorTab,
        activeKey: key,
        drafts,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [
    activeKey,
    view,
    activeSystemId,
    selectedExampleId,
    editorTab,
    currentDraftEntry,
  ]);

  /* ------------------------------- effects -------------------------------- */
  useEffect(() => {
    const applyTheme = () => {
      const dark =
        theme === 'dark' ||
        (theme === 'system' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    applyTheme();
    if (theme !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [theme]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!running || runStartedAt === null) return;
    setElapsedMs(Date.now() - runStartedAt);
    const interval = setInterval(() => {
      setElapsedMs(Date.now() - runStartedAt);
    }, 100);
    return () => clearInterval(interval);
  }, [running, runStartedAt]);

  useEffect(() => {
    setVisualParseState(null);
  }, [visualModel]);

  useEffect(
    () => () => {
      runner.dispose();
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [runner],
  );

  /* --------------------------- apply workspace state ---------------------- */
  const applySystemRecord = useCallback(
    (system: SavedSystemRecord, draft?: SystemDraft) => {
      const useDraft =
        draft &&
        (draft.baseRevision === system.revision ||
          draft.baseRevision === undefined);
      const nextSource: 'visual' | 'text' = useDraft
        ? draft.source
        : system.source;
      const nextVisual =
        (useDraft ? draft.visualModel : system.visualModel) ??
        createDefaultVisualModel();
      const nextText = useDraft ? draft.textContent : system.textContent;
      setSystemName(useDraft ? draft.name : system.name);
      setSource(nextSource);
      setVisualModel(nextVisual);
      setTextContent(
        nextText ||
          generateMastModel(nextVisual, system.name || 'visual_model', today())
            .text,
      );
      setConvertedFromVisual(
        useDraft
          ? draft.convertedFromVisual
          : system.convertedFromVisual === true,
      );
      setBaseRevision(system.revision);
      setRunConfig(
        useDraft && draft.runConfig
          ? normalizeRunConfig(draft.runConfig)
          : defaultConfigFromPreferences(preferences),
      );
      setEditorTab(nextSource === 'visual' ? 'visual' : 'text');
      setVisualParseState(null);
    },
    [preferences],
  );

  /* -------------------------- initial data loading ------------------------ */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const loaded = await refreshHistory();
      if (cancelled || initializedRef.current) return;
      initializedRef.current = true;
      if (!loaded) return;
      const { systems: loadedSystems } = loaded;

      if (initialDraft) {
        const draft = initial.entry;
        if (initialDraft.activeSystemId) {
          const system = loadedSystems.find(
            (item) => item.id === initialDraft.activeSystemId,
          );
          if (system) {
            const relevantDraft = draftsRef.current[system.id];
            if (
              !relevantDraft ||
              relevantDraft.baseRevision !== system.revision
            ) {
              applySystemRecord(system);
            }
            return;
          }
          // The saved system disappeared while the draft remained; keep the
          // draft as an unsaved working copy.
          setActiveSystemId(null);
          activeKeyRef.current = 'unsaved';
          return;
        }
        if (initialDraft.selectedExampleId || draft) return;
      }

      if (loadedSystems.length > 0) {
        const system = loadedSystems[0];
        applySystemRecord(system, draftsRef.current[system.id]);
        setActiveSystemId(system.id);
        activeKeyRef.current = system.id;
        return;
      }

      // First run in this browser: create a starter visual system.
      const starterVisual = createDefaultVisualModel();
      const starterName = 'single_processor_example';
      const now = Date.now();
      const starter: SavedSystemRecord = {
        id: makeUuid(),
        name: starterName,
        source: 'visual',
        textContent: generateMastModel(starterVisual, starterName, today()).text,
        visualModel: starterVisual,
        convertedFromVisual: false,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      };
      try {
        await saveSystem(starter);
        if (cancelled) return;
        setSystems([starter]);
        applySystemRecord(starter);
        setActiveSystemId(starter.id);
        activeKeyRef.current = starter.id;
      } catch (error) {
        handleStorageError(error, 'Could not create the starter system');
      }
    })();
    return () => {
      cancelled = true;
    };
    // Initialize once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(new URL('examples/index.json', document.baseURI).href)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<ExampleMeta[]>;
      })
      .then((data) => {
        if (!cancelled) {
          setExamples(Array.isArray(data) ? data : []);
          setExamplesError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setExamples([]);
          setExamplesError('Could not load examples. Check the deployment.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* ------------------------------ autosave -------------------------------- */
  useEffect(() => {
    if (!activeSystemId || selectedExampleId) return;
    if (conflict && conflict.systemId === activeSystemId) return;
    const current = systems.find((item) => item.id === activeSystemId);
    if (!current) return;
    const trimmedName = systemName.trim() || current.name || 'model';
    const savedContent = source === 'visual' ? generated.text : textContent;
    const nextVisual =
      source === 'visual' || convertedFromVisual ? visualModel : undefined;
    const changed =
      current.name !== trimmedName ||
      current.source !== source ||
      current.textContent !== savedContent ||
      JSON.stringify(current.visualModel ?? null) !==
        JSON.stringify(nextVisual ?? null) ||
      Boolean(current.convertedFromVisual) !== convertedFromVisual;
    if (!changed) {
      if (saveState !== 'saved' && saveState !== 'conflict') setSaveState('saved');
      return;
    }
    setSaveState('saving');
    const timer = setTimeout(async () => {
      try {
        const result = await updateSystemWithRevision(
          activeSystemId,
          {
            name: trimmedName,
            source,
            textContent: savedContent,
            visualModel: nextVisual,
            convertedFromVisual,
          },
          baseRevision ?? current.revision,
        );
        if (result.status === 'saved') {
          setSystems((previous) =>
            [result.record, ...previous.filter((item) => item.id !== result.record.id)].sort(
              (a, b) => b.updatedAt - a.updatedAt,
            ),
          );
          setBaseRevision(result.record.revision);
          setSaveState('saved');
        } else if (result.status === 'conflict') {
          setConflict({ systemId: activeSystemId, current: result.current });
          setSaveState('conflict');
          notify(
            'This system was changed in another tab. Use "Save as copy" to keep your edits.',
            'error',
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
    activeSystemId,
    selectedExampleId,
    systemName,
    source,
    textContent,
    visualModel,
    convertedFromVisual,
    generated.text,
    baseRevision,
    systems,
    conflict,
  ]);

  /* ------------------------------ open helpers ---------------------------- */
  const openSystem = (systemArg: SavedSystemRecord) => {
    if (running && activeSystemId === systemArg.id) return;
    flushDraft();
    const system =
      systems.find((item) => item.id === systemArg.id) ?? systemArg;
    applySystemRecord(system, draftsRef.current[system.id]);
    setActiveSystemId(system.id);
    setSelectedExampleId(null);
    setBaseRevision(system.revision);
    setConflict(null);
    setSaveState('saved');
    setCopyNotice(null);
    setCurrentRun(null);
    setRunContext(null);
    setView('workspace');
    setMobilePane('model');
    setSidebarOpen(false);
    setEditorTab(
      (
        draftsRef.current[system.id] &&
        draftsRef.current[system.id].baseRevision === system.revision
          ? draftsRef.current[system.id].source
          : system.source
      ) === 'visual'
        ? 'visual'
        : 'text',
    );
    activeKeyRef.current = system.id;
  };

  const loadExample = async (exampleId: string) => {
    if (running) return;
    const example = examples.find((item) => item.id === exampleId);
    if (!example) return;
    flushDraft();
    try {
      let text = exampleCache[exampleId];
      if (text === undefined) {
        const response = await fetch(
          new URL(`examples/${example.file}`, document.baseURI).href,
        );
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        text = await response.text();
        setExampleCache((previous) => ({ ...previous, [exampleId]: text! }));
      }
      setActiveSystemId(null);
      setSelectedExampleId(exampleId);
      setSystemName(example.id);
      setSource('text');
      setTextContent(text);
      setVisualModel(createDefaultVisualModel());
      setConvertedFromVisual(false);
      setBaseRevision(undefined);
      setEditorTab('text');
      setRunConfig(defaultConfigFromPreferences(preferences));
      setCurrentRun(null);
      setRunContext(null);
      setConflict(null);
      setSaveState('saved');
      setCopyNotice(null);
      setView('workspace');
      setMobilePane('model');
      setSidebarOpen(false);
      setVisualParseState(null);
      activeKeyRef.current = `example:${exampleId}`;
      notify(
        `Example "${example.id}" loaded (read-only). Editing it will create a working copy in My systems.`,
      );
    } catch {
      notify('Could not load the example. Check that examples are published.', 'error');
    }
  };

  /* ------------------------- create / promote systems --------------------- */
  const openCreatedSystem = (
    record: SavedSystemRecord,
    options?: { runConfig?: RunConfig; closeNotice?: boolean },
  ) => {
    setSystems((previous) => [
      record,
      ...previous.filter((item) => item.id !== record.id),
    ]);
    setActiveSystemId(record.id);
    setSelectedExampleId(null);
    setSystemName(record.name);
    setSource(record.source);
    setVisualModel(record.visualModel ?? createDefaultVisualModel());
    setTextContent(record.textContent);
    setConvertedFromVisual(record.convertedFromVisual === true);
    setBaseRevision(record.revision);
    setEditorTab(record.source === 'visual' ? 'visual' : 'text');
    setRunConfig(
      options?.runConfig
        ? normalizeRunConfig(options.runConfig)
        : defaultConfigFromPreferences(preferences),
    );
    setConflict(null);
    setSaveState('saved');
    setVisualParseState(null);
    if (options?.closeNotice !== false) setCopyNotice(null);
    setCurrentRun(null);
    setRunContext(null);
    setView('workspace');
    setMobilePane(record.source === 'visual' ? 'model' : 'model');
    setSidebarOpen(false);
    activeKeyRef.current = record.id;
  };

  const createSystem = async (options: {
    name: string;
    source: 'visual' | 'text';
    textContent: string;
    visualModel?: VisualModel;
    open?: boolean;
    notifyMessage?: string;
    closeNotice?: boolean;
  }): Promise<SavedSystemRecord | null> => {
    flushDraft();
    const now = Date.now();
    const record: SavedSystemRecord = {
      id: makeUuid(),
      name: options.name.trim() || 'model',
      source: options.source,
      textContent: options.textContent,
      visualModel:
        options.source === 'visual' ? options.visualModel : undefined,
      convertedFromVisual: false,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await saveSystem(record);
      setSystems((previous) =>
        [record, ...previous.filter((item) => item.id !== record.id)].sort(
          (a, b) => b.updatedAt - a.updatedAt,
        ),
      );
      if (options.open !== false) {
        openCreatedSystem(record, { closeNotice: options.closeNotice });
      }
      if (options.notifyMessage) notify(options.notifyMessage);
      return record;
    } catch (error) {
      handleStorageError(error, 'Could not save the new system');
      return null;
    }
  };

  const makeName = (base: string) =>
    uniqueLabel(base, systems.map((item) => item.name));

  const handleNewVisual = async () => {
    if (running) return;
    const model = createDefaultVisualModel();
    const name = makeName('visual_model');
    await createSystem({
      name,
      source: 'visual',
      visualModel: model,
      textContent: generateMastModel(model, name, today()).text,
      notifyMessage: 'New visual system created in My systems.',
    });
  };

  const handleNewBlankText = async () => {
    if (running) return;
    const name = makeName('new_model');
    await createSystem({
      name,
      source: 'text',
      textContent: '',
      notifyMessage: 'New blank text system created in My systems.',
    });
  };

  const handleImportFile = async (file: File) => {
    if (running) return;
    if (file.size > 5 * 1024 * 1024) {
      notify('The file is too large (maximum 5 MB).', 'error');
      return;
    }
    try {
      const text = await readFileAsText(file);
      const base = file.name.replace(/\.[^.]+$/, '') || 'model';
      const name = makeName(base);
      await createSystem({
        name,
        source: 'text',
        textContent: text,
        notifyMessage: `Model "${file.name}" imported as a new system.`,
      });
    } catch {
      notify('Could not read the selected file.', 'error');
    }
  };

  const materializeEdits = (patch: {
    name?: string;
    source?: 'visual' | 'text';
    textContent?: string;
    visualModel?: VisualModel;
    convertedFromVisual?: boolean;
  }): boolean => {
    if (!selectedExampleId && activeSystemId) return false;
    const now = Date.now();
    const isExample = Boolean(selectedExampleId);
    const nextSource = patch.source ?? source;
    const nextVisual = patch.visualModel ?? visualModel;
    const rawName =
      patch.name !== undefined
        ? patch.name
        : isExample
          ? uniqueCopyName(selectedExampleId ?? 'example', systems.map((item) => item.name))
          : makeName(systemName || 'model');
    const nextText =
      patch.textContent !== undefined
        ? patch.textContent
        : nextSource === 'visual'
          ? generateMastModel(nextVisual, rawName.trim() || 'visual_model', today()).text
          : textContent;
    const record: SavedSystemRecord = {
      id: makeUuid(),
      name: rawName.trim() || 'model',
      source: nextSource,
      textContent: nextText,
      visualModel: nextSource === 'visual' ? nextVisual : undefined,
      convertedFromVisual: patch.convertedFromVisual ?? false,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    };
    setSystems((previous) =>
      [record, ...previous.filter((item) => item.id !== record.id)].sort(
        (a, b) => b.updatedAt - a.updatedAt,
      ),
    );
    void saveSystem(record).catch((error) =>
      handleStorageError(error, 'Could not save the working copy'),
    );
    setActiveSystemId(record.id);
    setSelectedExampleId(null);
    setBaseRevision(1);
    setSaveState('saved');
    setConflict(null);
    setSystemName(record.name);
    setSource(nextSource);
    setTextContent(nextText);
    setVisualModel(nextVisual);
    setConvertedFromVisual(record.convertedFromVisual === true);
    setCurrentRun(null);
    setRunContext(null);
    activeKeyRef.current = record.id;
    if (isExample) {
      const message =
        'Examples are read-only. A working copy was created in My systems for editing.';
      setCopyNotice(message);
      notify(message);
    }
    return true;
  };

  const handleNameChange = (value: string) => {
    if (materializeEdits({ name: value })) return;
    setSystemName(value);
    setSaveState('dirty');
  };

  const handleTextChange = (value: string) => {
    if (materializeEdits({ textContent: value, source: 'text' })) return;
    setTextContent(value);
    setSaveState('dirty');
  };

  const handleVisualChange = (model: VisualModel) => {
    if (materializeEdits({ visualModel: model, source: 'visual' })) return;
    setVisualModel(model);
    setSaveState('dirty');
  };

  /* --------------------------- visual/text ownership ---------------------- */
  const handleConvertToText = () => {
    setTextContent(previewText);
    setSource('text');
    setConvertedFromVisual(true);
    setEditorTab('text');
    setSaveState('dirty');
    notify(
      'Converted to text. You can edit the text or revert to the visual form until you accept the conversion.',
    );
  };

  const handleRevertToVisual = () => {
    setSource('visual');
    setConvertedFromVisual(false);
    setEditorTab('visual');
    setTextContent(
      generateMastModel(visualModel, systemName.trim() || 'visual_model', today()).text,
    );
    setSaveState('dirty');
    notify('Reverted to the visual model. Text edits were discarded.');
  };

  const handleAcceptText = () => {
    setConvertedFromVisual(false);
    setVisualModel(createDefaultVisualModel());
    setSaveState('dirty');
    notify('Text model accepted; the previous visual state was discarded.');
  };

  /* ------------------------------- run config ----------------------------- */
  const handleRunConfigChange = (next: RunConfig) => {
    const normalized = normalizeRunConfig(next);
    setRunConfig(normalized);
    const nextPrefs: Preferences = {
      ...preferences,
      tool: normalized.tool,
      options: normalized.options,
      timeoutMs: normalized.timeoutMs,
    };
    setPreferences(nextPrefs);
    savePreferences(nextPrefs);
  };

  /* -------------------------------- actions ------------------------------- */
  const handleSaveConflictAsCopy = async () => {
    if (!conflict) return;
    const name = makeName(systemName || 'model');
    const record = await createSystem({
      name,
      source,
      textContent: source === 'visual' ? previewText : textContent,
      visualModel: source === 'visual' || convertedFromVisual ? visualModel : undefined,
      open: true,
      notifyMessage: `Saved as a new copy "${name}".`,
      closeNotice: false,
    });
    if (record) {
      setConvertedFromVisual(convertedFromVisual);
      setConflict(null);
      setSaveState('saved');
    }
  };

  const handleDownloadCurrentSystem = () => {
    const filename = `${slugifyModelName(systemName.trim() || 'model')}.txt`;
    downloadTextFile(filename, currentText);
    notify(`Model downloaded as ${filename}.`);
  };

  const handleDownloadSystemRecord = (system: SavedSystemRecord) => {
    const filename = `${slugifyModelName(system.name || 'model')}.txt`;
    downloadTextFile(filename, system.textContent);
    notify(`Model downloaded as ${filename}.`);
  };

  const handleRenameSystem = async (id: string, name: string) => {
    const clean = name.trim() || 'model';
    if (activeSystemId === id) {
      setSystemName(clean);
      setSaveState('dirty');
      return;
    }
    const target = systems.find((item) => item.id === id);
    if (!target) return;
    try {
      const result = await updateSystemWithRevision(
        id,
        { name: clean },
        target.revision,
      );
      if (result.status === 'saved') {
        setSystems((previous) =>
          previous.map((item) => (item.id === id ? result.record : item)),
        );
        notify(`Renamed to "${clean}".`);
      } else if (result.status === 'conflict') {
        notify('Could not rename: the system changed in another tab.', 'error');
        await refreshSystems();
      }
    } catch (error) {
      handleStorageError(error, 'Could not rename the system');
    }
  };

  const handleDuplicateSystem = async (system: SavedSystemRecord) => {
    const name = uniqueCopyName(system.name, systems.map((item) => item.name));
    const now = Date.now();
    const copy: SavedSystemRecord = {
      ...system,
      id: makeUuid(),
      name,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await saveSystem(copy);
      setSystems((previous) =>
        [copy, ...previous].sort((a, b) => b.updatedAt - a.updatedAt),
      );
      notify(`Duplicated as "${name}".`);
    } catch (error) {
      handleStorageError(error, 'Could not duplicate the system');
    }
  };

  const openFirstAvailable = (remaining: SavedSystemRecord[]) => {
    if (remaining.length > 0) {
      openSystem(remaining[0]);
      return;
    }
    setActiveSystemId(null);
    setSelectedExampleId(null);
    setBaseRevision(undefined);
    activeKeyRef.current = 'unsaved';
  };

  const handleDeleteSystem = async (system: SavedSystemRecord) => {
    if (running) return;
    const remaining = systems.filter((item) => item.id !== system.id);
    try {
      await deleteSystem(system.id);
      setSystems(remaining);
      const drafts = { ...draftsRef.current };
      delete drafts[system.id];
      draftsRef.current = drafts;
      if (activeSystemId === system.id) {
        openFirstAvailable(remaining);
      }
      notify(`Deleted "${system.name}".`, 'info', {
        label: 'Undo',
        onAction: () => {
          void (async () => {
            try {
              await saveSystem(system);
              setSystems((previous) =>
                [system, ...previous.filter((item) => item.id !== system.id)].sort(
                  (a, b) => b.updatedAt - a.updatedAt,
                ),
              );
              notify(`Restored "${system.name}".`);
            } catch (error) {
              handleStorageError(error, 'Could not restore the system');
            }
          })();
        },
      });
    } catch (error) {
      handleStorageError(error, 'Could not delete the system');
    }
  };

  const handleSaveAssignedModel = async (content: string, baseName: string) => {
    const name = makeName(`${baseName} (assigned)`);
    const record = await createSystem({
      name,
      source: 'text',
      textContent: content,
      open: false,
      notifyMessage: `Saved assigned model as a new system "${name}".`,
      closeNotice: false,
    });
    return record;
  };

  /* ------------------------------- running -------------------------------- */
  const runNow = async (kind: 'analysis' | 'validate', override?: RunTarget) => {
    if (runningRef.current) return;
    const target: RunTarget =
      override ??
      (() => {
        const config = normalizeRunConfig(effectiveRunConfig);
        return {
          key: activeKey,
          systemId: activeSystemId,
          systemName: systemName.trim() || (source === 'visual' ? 'visual_model' : 'model'),
          systemContent: source === 'visual' ? previewText : textContent,
          systemSource: source,
          visualModel:
            source === 'visual' || convertedFromVisual ? visualModel : undefined,
          runConfig: config,
        };
      })();

    if (
      !override &&
      source === 'visual' &&
      !validation.valid &&
      kind !== 'validate'
    ) {
      notify('Fix the visual form errors before running.', 'error');
      return;
    }
    if (!target.systemContent.trim()) {
      notify('The model is empty. Load an example or write a MAST model.', 'error');
      return;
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
    setRunningTool(effectiveTool);
    setRunningTimeout(effectiveTimeout);
    setRunStartedAt(Date.now());
    setElapsedMs(0);
    if (activeKeyRef.current === target.key) {
      setCurrentRun(null);
      setRunContext(null);
    }

    const outcome: RawRunResult = await runner.run({
      model: target.systemContent,
      tool: effectiveTool,
      options: effectiveArgs,
      timeoutMs: effectiveTimeout,
    });

    const createdAt = Date.now();
    const parsedRun = parseMastOutput(outcome, effectiveTool);
    runningRef.current = false;
    setRunning(false);
    setRunStartedAt(null);

    const validationMessage =
      parsedRun.status === 'DONE'
        ? `MAST${parsedRun.version ? ` ${parsedRun.version}` : ''} accepted the generated model without syntax errors.`
        : parsedRun.errorMessage ??
          'MAST could not read the generated model. Check the form.';

    if (kind === 'validate') {
      if (!override && source === 'visual' && activeKeyRef.current === target.key) {
        setVisualParseState({
          ok: parsedRun.status === 'DONE',
          message: validationMessage,
        });
      }
      if (target.systemId) {
        const status: ValidationStatusRecord = {
          systemId: target.systemId,
          ok: parsedRun.status === 'DONE',
          message: validationMessage,
          updatedAt: createdAt,
        };
        try {
          await saveValidationStatus(status);
          setValidationStatuses((previous) => ({
            ...previous,
            [status.systemId]: status,
          }));
        } catch (error) {
          handleStorageError(error, 'Could not save validation status');
        }
      }
    }

    const runView: RunView = {
      id: `run-${makeUuid()}`,
      createdAt,
      modelName: target.systemName,
      modelContent: target.systemContent,
      tool: effectiveTool,
      options: effectiveArgs,
      timeoutMs: effectiveTimeout,
      kind,
      outcome,
      systemId: target.systemId,
      systemSource: target.systemSource,
      runConfig: effectiveConfig,
    };

    const hash = computeResultsHash(
      target.systemContent,
      effectiveConfig,
    );

    if (
      kind === 'analysis' &&
      outcome.failure !== 'cancelled'
    ) {
      const snapshot: RunSnapshotRecord = {
        schemaVersion: 2,
        id: makeUuid(),
        createdAt,
        systemId: target.systemId,
        systemName: target.systemName,
        systemContent: target.systemContent,
        systemSource: target.systemSource,
        visualModel: target.visualModel,
        runConfig: effectiveConfig,
        engineVersion: parsedRun.version,
        appVersion: APP_VERSION,
        outcome,
        pinned: false,
      };
      let snapshotSaved = true;
      try {
        await saveSnapshot(snapshot);
        await refreshSnapshots();
        runView.id = snapshot.id;
        runView.snapshotId = snapshot.id;
      } catch (error) {
        snapshotSaved = false;
        handleStorageError(error, 'Could not save the snapshot');
      }
      if (activeKeyRef.current === target.key) {
        setCurrentRun(runView);
        setRunContext({ key: target.key, systemId: target.systemId, hash });
        setMobilePane('results');
      }
      if (snapshotSaved) {
        if (outcome.failure === 'timeout') {
          notify('Execution timed out; the engine was stopped and the snapshot was saved.', 'error');
        } else if (parsedRun.status === 'DONE') {
          notify(
            effectiveTool === 'parse'
              ? 'Validation completed: the model is valid.'
              : `Analysis ${effectiveTool} completed: ${
                  parsedRun.schedulable === false ? 'not schedulable' : 'schedulable'
                }.`,
            parsedRun.schedulable === false ? 'error' : 'info',
          );
        } else if (parsedRun.status === 'NOT_SCHEDULABLE') {
          notify('Analysis completed: the system is not schedulable.', 'error');
        } else {
          notify(
            parsedRun.errorTitle
              ? `${parsedRun.errorTitle}.`
              : 'The run finished with errors.',
            'error',
          );
        }
      }
    } else {
      if (outcome.failure === 'cancelled') {
        notify('Run cancelled.', 'info');
      }
      if (activeKeyRef.current === target.key) {
        setCurrentRun(runView);
        setRunContext({ key: target.key, systemId: target.systemId, hash });
        setMobilePane('results');
      }
      if (kind === 'validate') {
        notify(
          parsedRun.status === 'DONE'
            ? 'Validation completed: the model is valid.'
            : parsedRun.errorTitle
              ? `${parsedRun.errorTitle}.`
              : 'Validation finished with errors.',
          parsedRun.status === 'DONE' ? 'info' : 'error',
        );
      }
    }
  };

  const handleRun = () => {
    void runNow(runConfig.tool === 'parse' ? 'validate' : 'analysis');
  };

  const handleValidate = () => {
    void runNow('validate');
  };

  const handleCancel = () => {
    runner.cancel();
  };

  const handleRunAgain = () => {
    void handleRun();
  };

  const handleJumpToLine = (line: number) => {
    setEditorTab('text');
    setMobilePane('model');
    setJumpToLine({ line, token: Date.now() });
  };

  /* ------------------------------- examples ------------------------------- */
  const handleQuickExample = () => {
    if (examples.some((item) => item.id === 'caseva_example')) {
      void loadExample('caseva_example');
    } else {
      void loadExample('e1');
    }
  };

  /* ------------------------------- history -------------------------------- */
  const handleRestoreSnapshot = async (snapshot: RunSnapshotRecord) => {
    const currentDirty =
      activeSystemId &&
      systems.some((item) => item.id === activeSystemId) &&
      saveState !== 'saved';
    if (
      currentDirty &&
      !window.confirm(
        'Restore this snapshot as a new copy? The current system has unsaved changes that will remain in its local draft.',
      )
    ) {
      return;
    }
    flushDraft();
    const copy = restoreSnapshotAsCopy(snapshot, systems);
    const restoredConfig = withComputedArgs(restoredRunConfig(snapshot));
    try {
      await saveSystem(copy);
      setSystems((previous) =>
        [copy, ...previous].sort((a, b) => b.updatedAt - a.updatedAt),
      );
    } catch (error) {
      handleStorageError(error, 'Could not restore the snapshot');
      return;
    }
    const currentCopyText =
      copy.source === 'visual' && copy.visualModel
        ? generateMastModel(copy.visualModel, copy.name, today()).text
        : copy.textContent;
    const savedCopy: SavedSystemRecord =
      copy.source === 'visual' && copy.visualModel
        ? { ...copy, textContent: currentCopyText }
        : copy;
    if (savedCopy !== copy) {
      try {
        await saveSystem(savedCopy);
        setSystems((previous) =>
          previous.map((item) => (item.id === savedCopy.id ? savedCopy : item)),
        );
      } catch (error) {
        handleStorageError(error, 'Could not save the restored copy');
      }
    }
    openCreatedSystem(savedCopy, { runConfig: restoredConfig });
    const restoredView: RunView = {
      ...snapshotToRunView(snapshot),
      systemId: savedCopy.id,
      modelName: savedCopy.name,
      modelContent: currentCopyText,
    };
    setCurrentRun(restoredView);
    setRunContext({
      key: savedCopy.id,
      systemId: savedCopy.id,
      hash: computeResultsHash(currentCopyText, restoredConfig),
    });
    setMobilePane('results');
    setCopyNotice(
      `Restored snapshot from "${snapshot.systemName}" as a new system copy. Global preferences were not changed.`,
    );
    notify('Snapshot restored as a new system copy.');
  };

  const handleRerunSnapshot = async (snapshot: RunSnapshotRecord) => {
    flushDraft();
    const copy = restoreSnapshotAsCopy(snapshot, systems);
    const restoredConfig = restoredRunConfig(snapshot);
    try {
      await saveSystem(copy);
      setSystems((previous) =>
        [copy, ...previous].sort((a, b) => b.updatedAt - a.updatedAt),
      );
    } catch (error) {
      handleStorageError(error, 'Could not prepare the snapshot for re-run');
      return;
    }
    openCreatedSystem(copy, { runConfig: restoredConfig });
    const content =
      copy.source === 'visual' && copy.visualModel
        ? generateMastModel(copy.visualModel, copy.name, today()).text
        : copy.textContent;
    await runNow('analysis', {
      key: copy.id,
      systemId: copy.id,
      systemName: copy.name,
      systemContent: content,
      systemSource: copy.source,
      visualModel:
        copy.source === 'visual' || copy.convertedFromVisual
          ? copy.visualModel
          : undefined,
      runConfig: restoredConfig,
    });
  };

  const handleDeleteSnapshot = async (snapshot: RunSnapshotRecord) => {
    if (!window.confirm('Delete this snapshot permanently?')) return;
    try {
      await deleteSnapshot(snapshot.id);
      await refreshSnapshots();
      notify('Snapshot deleted.');
    } catch (error) {
      handleStorageError(error, 'Could not delete the snapshot');
    }
  };

  const handleTogglePin = async (snapshot: RunSnapshotRecord) => {
    try {
      await setSnapshotPinned(snapshot.id, !snapshot.pinned);
      await refreshSnapshots();
      notify(snapshot.pinned ? 'Snapshot unpinned.' : 'Snapshot pinned.');
    } catch (error) {
      handleStorageError(error, 'Could not update the snapshot');
    }
  };

  const handleExportHistory = () => {
    const payload = buildHistoryExport(systems, snapshots);
    downloadTextFile(
      `mast-web-history-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2) + '\n',
      'application/json;charset=utf-8',
    );
    notify(
      `History exported (${systems.length} systems, ${snapshots.length} snapshots).`,
    );
  };

  const handleImportHistory = async (file: File) => {
    try {
      const text = await readFileAsText(file);
      const payload: unknown = JSON.parse(text);
      const result = await importHistoryPayload(payload);
      await refreshHistory();
      notify(
        `History imported: ${result.systems} systems and ${result.snapshots} snapshots.`,
      );
    } catch (error) {
      notify(`Could not import: ${errorMessage(error)}`, 'error');
    }
  };

  const handleCycleTheme = () => {
    const order: Array<'system' | 'light' | 'dark'> = ['system', 'light', 'dark'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
    const nextPrefs = { ...preferences, theme: next };
    setPreferences(nextPrefs);
    savePreferences(nextPrefs);
  };

  const navigate = (next: WorkspaceView) => {
    setView(next);
    if (next === 'history') {
      void refreshSnapshots();
      void refreshSystems();
      void refreshStorageEstimate();
    } else {
      setSidebarOpen(false);
    }
  };

  /* ------------------------------- rendering ------------------------------ */
  const saveLabel =
    selectedExampleId
      ? 'Read-only example'
      : saveState === 'saving'
        ? 'Saving…'
        : saveState === 'dirty'
          ? 'Unsaved changes'
          : saveState === 'conflict'
            ? 'Save conflict'
            : 'Saved';

  const validationBadge =
    source === 'visual'
      ? validation.valid
        ? { label: 'Valid form', tone: 'success' as const }
        : { label: 'Invalid form', tone: 'danger' as const }
      : activeValidation
        ? activeValidation.ok
          ? { label: 'Valid (last parse)', tone: 'success' as const }
          : { label: 'Parse error (last parse)', tone: 'danger' as const }
        : { label: 'Not validated', tone: 'neutral' as const };

  const editorTabs = [
    {
      id: 'visual' as const,
      label: 'Visual',
      icon: <Icon name="sliders" size={15} />,
      testId: 'tab-visual',
    },
    {
      id: 'text' as const,
      label: 'Text',
      icon: <Icon name="code" size={15} />,
      testId: 'tab-text',
    },
  ];

  const mobileTabs = [
    { id: 'model' as const, label: 'Model', testId: 'mobile-tab-model' },
    { id: 'configure' as const, label: 'Configure', testId: 'mobile-tab-configure' },
    { id: 'results' as const, label: 'Results', testId: 'mobile-tab-results' },
  ];

  return (
    <div className="app-shell">
      <Header
        view={view}
        onNavigate={navigate}
        historyCount={snapshots.length}
        theme={theme}
        onCycleTheme={handleCycleTheme}
        online={online}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
        sidebarOpen={sidebarOpen}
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
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => setStorageIssue(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {copyNotice && view === 'workspace' && (
        <div className="global-banner banner-info" role="status" data-testid="copy-notice">
          <Icon name="info" size={18} />
          <span>{copyNotice}</span>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => setCopyNotice(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {conflict && view === 'workspace' && activeSystemId === conflict.systemId && (
        <div className="global-banner banner-danger" role="alert" data-testid="save-conflict-banner">
          <Icon name="alertTriangle" size={18} />
          <div>
            <strong>This system changed in another tab</strong>
            <span>
              Your edits were kept in this tab but the saved copy is newer. Save your
              edits as a new copy to avoid overwriting the other tab.
            </span>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={() => void handleSaveConflictAsCopy()}
            data-testid="save-as-copy-button"
          >
            Save as copy
          </button>
        </div>
      )}

      {view === 'workspace' ? (
        <div className="workspace-layout">
          <aside
            className={`explorer-sidebar ${sidebarOpen ? 'open' : ''}`}
            aria-label="Systems explorer"
          >
            <Explorer
              systems={systems}
              examples={examples}
              examplesError={examplesError}
              activeSystemId={activeSystemId}
              selectedExampleId={selectedExampleId}
              running={running}
              onOpenSystem={openSystem}
              onOpenExample={(id) => void loadExample(id)}
              onNewVisual={() => void handleNewVisual()}
              onNewBlankText={() => void handleNewBlankText()}
              onImportFile={(file) => void handleImportFile(file)}
              onRenameSystem={(id, name) => void handleRenameSystem(id, name)}
              onDuplicateSystem={(system) => void handleDuplicateSystem(system)}
              onDeleteSystem={(system) => void handleDeleteSystem(system)}
              onDownloadSystem={handleDownloadSystemRecord}
              onClose={() => setSidebarOpen(false)}
            />
          </aside>
          {sidebarOpen && (
            <button
              type="button"
              className="explorer-backdrop"
              aria-label="Close systems sidebar"
              onClick={() => setSidebarOpen(false)}
            />
          )}

          <main className="workspace-main">
            <section className="panel system-header" aria-label="Active system">
              <div className="system-header-main">
                <label className="system-name-field">
                  <span className="visually-hidden">System name</span>
                  <input
                    type="text"
                    value={systemName}
                    onChange={(event) => handleNameChange(event.target.value)}
                    placeholder="model_name"
                    spellCheck={false}
                    autoCapitalize="off"
                    disabled={running}
                    data-testid="model-name-input"
                  />
                </label>
                <span className={`badge tone-${selectedExampleId ? 'info' : 'neutral'}`} data-testid="system-source-badge">
                  {selectedExampleId ? 'Example' : 'My system'}
                </span>
                <span className={`badge tone-${validationBadge.tone}`} data-testid="validation-status-badge">
                  {validationBadge.label}
                </span>
                <span className="system-save-state" data-testid="save-state">
                  {saveLabel}
                </span>
              </div>
              <div className="system-header-actions">
                {selectedExampleId && (
                  <span className="example-recommended">
                    Recommended:
                    {(examples.find((item) => item.id === selectedExampleId)?.tools ?? []).map(
                      (toolId) => (
                        <button
                          key={toolId}
                          type="button"
                          className={`tool-suggestion ${
                            runConfig.tool === toolId ? 'active' : ''
                          }`}
                          onClick={() =>
                            handleRunConfigChange({
                              ...effectiveRunConfig,
                              tool: toolId,
                            })
                          }
                        >
                          {toolId}
                        </button>
                      ),
                    )}
                  </span>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={handleDownloadCurrentSystem}
                  data-testid="download-system-button"
                >
                  <Icon name="download" size={15} />
                  Download system (.txt)
                </button>
              </div>
            </section>

            {selectedExampleId && (
              <div className="alert alert-info example-banner" data-testid="example-readonly-banner">
                <Icon name="info" size={20} />
                <div>
                  <p className="alert-title">
                    Read-only example: {examples.find((item) => item.id === selectedExampleId)?.title ?? selectedExampleId}
                  </p>
                  <p className="alert-text">
                    {examples.find((item) => item.id === selectedExampleId)?.description ??
                      'Built-in MAST example.'}{' '}
                    Running it does not copy it. Editing it creates a working copy
                    in My systems.
                  </p>
                </div>
              </div>
            )}

            <div className="mobile-pane-tabs">
              <Tabs
                tabs={mobileTabs}
                active={mobilePane}
                onChange={(pane) => {
                  setMobilePane(pane);
                  if (pane === 'configure') setRunDetailsOpen(true);
                }}
                ariaLabel="Workspace panes"
                idPrefix="mobile-pane"
                className="mobile-tabs"
                tabClassName="mobile-tab"
              />
            </div>

            <div className={`workspace-pane pane-editor ${mobilePane === 'model' ? 'pane-active' : ''}`}>
              <section className="panel workspace-panel" aria-label="Model editor">
                <div className="panel-head workspace-head">
                  <Tabs
                    tabs={editorTabs}
                    active={editorTab}
                    onChange={(tab) => {
                      setEditorTab(tab);
                      setMobilePane('model');
                    }}
                    ariaLabel="Model editor mode"
                    idPrefix="editor-mode"
                    className="workspace-tabs"
                    tabClassName="workspace-tab"
                  />
                  <span className="editor-ownership-note" data-testid="editor-ownership-note">
                    {source === 'visual'
                      ? 'Source of truth: Visual form'
                      : convertedFromVisual
                        ? 'Converted from visual (can revert until accepted)'
                        : 'Source of truth: Text model'}
                  </span>
                </div>
                <TabPanel idPrefix="editor-mode" id="visual" active={editorTab === 'visual'} className="editor-panel">
                  {source === 'visual' ? (
                    <VisualEditor
                      model={visualModel}
                      onChange={handleVisualChange}
                      previewText={previewText}
                      validation={validation}
                      parseState={visualParseState}
                      running={running}
                      onConvertToText={handleConvertToText}
                      onDownload={handleDownloadCurrentSystem}
                      onCopy={async () => {
                        const ok = await copyToClipboard(previewText);
                        notify(
                          ok ? 'Preview copied to clipboard.' : 'Could not copy to clipboard.',
                          ok ? 'info' : 'error',
                        );
                      }}
                      onValidate={handleValidate}
                    />
                  ) : (
                    <div className="visual-unavailable" data-testid="visual-unavailable-panel">
                      <div className="alert alert-info" role="status">
                        <Icon name="info" size={20} />
                        <div>
                          <p className="alert-title">Visual editing is not available for this text model</p>
                          <p className="alert-text">
                            This system is owned by the Text editor. MAST text is not
                            automatically reverse-parsed into the visual form in this
                            version.
                          </p>
                        </div>
                      </div>
                      {convertedFromVisual && (
                        <div className="conversion-banner" data-testid="conversion-revert-banner">
                          <span>
                            Converted from the visual editor. Revert to the visual
                            form (discarding text edits) or accept the text model.
                          </span>
                          <div className="conversion-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-small"
                              onClick={handleRevertToVisual}
                              data-testid="revert-to-visual-button"
                            >
                              Revert to visual
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-small"
                              onClick={handleAcceptText}
                              data-testid="accept-text-button"
                            >
                              Accept text model
                            </button>
                          </div>
                        </div>
                      )}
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
                </TabPanel>
                <TabPanel idPrefix="editor-mode" id="text" active={editorTab === 'text'} className="editor-panel">
                  {source === 'visual' ? (
                    <div className="text-preview-panel">
                      <div className="preview-notice" data-testid="text-preview-notice">
                        <span>
                          Read-only preview of the text generated by the visual
                          editor. Convert to text to edit it.
                        </span>
                        <button
                          type="button"
                          className="btn btn-primary btn-small"
                          onClick={handleConvertToText}
                          data-testid="convert-to-text-button"
                        >
                          <Icon name="arrowRight" size={15} />
                          Convert to text
                        </button>
                      </div>
                      <TextEditor
                        key={`preview-${activeKey}`}
                        value={currentText}
                        onChange={() => undefined}
                        readOnly
                      />
                    </div>
                  ) : (
                    <div className="text-editor-panel">
                      {convertedFromVisual && (
                        <div className="conversion-banner" data-testid="conversion-banner">
                          <span>
                            Converted from the visual editor. You can edit the text
                            or revert to the saved visual state until you accept the
                            conversion.
                          </span>
                          <div className="conversion-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-small"
                              onClick={handleRevertToVisual}
                              data-testid="revert-to-visual-button"
                            >
                              Revert to visual
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-small"
                              onClick={handleAcceptText}
                              data-testid="accept-text-button"
                            >
                              Accept text model
                            </button>
                          </div>
                        </div>
                      )}
                      <TextEditor
                        key={`editor-${activeKey}`}
                        value={textContent}
                        onChange={handleTextChange}
                        onOpenFile={(file) => void handleImportFile(file)}
                        onDownload={handleDownloadCurrentSystem}
                        onNewModel={() => void handleNewBlankText()}
                        disabled={running}
                        jumpToLine={jumpToLine}
                      />
                    </div>
                  )}
                </TabPanel>
              </section>
            </div>

            <div className={`workspace-pane pane-run ${mobilePane === 'configure' ? 'pane-active' : ''}`}>
              <RunBar
                config={runConfig}
                onChange={handleRunConfigChange}
                running={running}
                elapsedMs={elapsedMs}
                canRun={canRun}
                disabledReason={disabledReason}
                toolHints={toolHints}
                detailsOpen={runDetailsOpen}
                onToggleDetails={() => setRunDetailsOpen((open) => !open)}
                onValidate={handleValidate}
                onRun={handleRun}
                onCancel={handleCancel}
              />
            </div>

            <div className={`workspace-pane pane-results ${mobilePane === 'results' ? 'pane-active' : ''}`}>
              <ResultsPanel
                run={currentRun}
                parsed={parsed}
                running={running}
                elapsedMs={elapsedMs}
                runningTool={runningTool}
                timeoutMs={runningTimeout}
                stale={stale}
                onCancel={handleCancel}
                onNotify={(message, tone) => notify(message, tone ?? 'info')}
                onRunAgain={handleRunAgain}
                onQuickExample={handleQuickExample}
                onNewTemplate={() => void handleNewVisual()}
                onSaveAssigned={(content, name) => {
                  void handleSaveAssignedModel(content, name);
                }}
                onJumpToLine={source === 'text' ? handleJumpToLine : undefined}
              />
            </div>
          </main>
        </div>
      ) : (
        <main className="history-main">
          <HistoryPanel
            snapshots={snapshots}
            systems={systems}
            storageEstimate={storageEstimate}
            onRestoreSnapshot={(snapshot) => void handleRestoreSnapshot(snapshot)}
            onRerunSnapshot={(snapshot) => void handleRerunSnapshot(snapshot)}
            onDeleteSnapshot={(snapshot) => void handleDeleteSnapshot(snapshot)}
            onTogglePin={(snapshot) => void handleTogglePin(snapshot)}
            onExportHistory={handleExportHistory}
            onImportHistory={(file) => void handleImportHistory(file)}
            onSaveAssigned={(content, name) => {
              void handleSaveAssignedModel(content, name);
            }}
            onNotify={(message, tone) => notify(message, tone ?? 'info')}
          />
        </main>
      )}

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

      <Footer />
    </div>
  );
}
