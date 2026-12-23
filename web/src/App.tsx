import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { TextEditor } from './components/TextEditor';
import { VisualEditor, type VisualParseState } from './components/VisualEditor';
import { ResultsPanel } from './components/ResultsPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { Icon } from './components/Icon';
import {
  createDefaultVisualModel,
  generateMastModel,
  makeId,
  slugifyModelName,
  type VisualModel,
} from './lib/mastModel';
import { parseMastOutput, type RawRunResult } from './lib/mastOutput';
import { MastRunner } from './lib/mastRunner';
import {
  ASSIGN_TECHNIQUES,
  buildToolOptions,
  getToolInfo,
  optionsFromArgs,
  TIMEOUT_OPTIONS,
  TOOL_IDS,
  TOOLS,
  type RunOptionsState,
} from './lib/tools';
import {
  buildHistoryExport,
  clearModels,
  clearRuns,
  deleteModel,
  deleteRun,
  importHistoryPayload,
  listModels,
  listRuns,
  loadDraft,
  loadPreferences,
  saveDraft,
  saveModel,
  savePreferences,
  saveRun,
  type DraftState,
  type RunRecord,
  type SavedModelRecord,
} from './lib/storage';
import { copyToClipboard, downloadTextFile, readFileAsText } from './lib/download';

interface ExampleMeta {
  id: string;
  file: string;
  title: string;
  description: string;
  tools: string[];
  lines: number;
  bytes: number;
}

type ToastState = { id: number; message: string; tone: 'info' | 'error' };

const DEFAULT_MODEL_NAME = 'single_processor_example';

function makeInitialText(model: VisualModel, name: string): string {
  return generateMastModel(model, name, new Date().toISOString().slice(0, 10)).text;
}

export default function App() {
  /* ------------------------------ preferences ----------------------------- */
  const [initialPrefs] = useState(() => loadPreferences());
  const [tool, setTool] = useState(() =>
    TOOL_IDS.includes(initialPrefs.tool) ? initialPrefs.tool : 'default',
  );
  const [options, setOptions] = useState<RunOptionsState>(initialPrefs.options);
  const [timeoutMs, setTimeoutMs] = useState(() =>
    TIMEOUT_OPTIONS.some((item) => item.value === initialPrefs.timeoutMs)
      ? initialPrefs.timeoutMs
      : 30000,
  );
  const [theme, setTheme] = useState(initialPrefs.theme);

  /* -------------------------- draft and editor state ---------------------- */
  const [initialDraft] = useState<DraftState | null>(() => loadDraft());
  const [view, setView] = useState<'editor' | 'history'>(
    initialDraft?.view ?? 'editor',
  );
  const [activeTab, setActiveTab] = useState<'text' | 'visual'>(
    initialDraft?.tab ?? 'text',
  );
  const [modelName, setModelName] = useState(
    initialDraft?.modelName || DEFAULT_MODEL_NAME,
  );
  const [visualModel, setVisualModel] = useState<VisualModel>(() => {
    if (initialDraft?.visualModel) return initialDraft.visualModel;
    return createDefaultVisualModel();
  });
  const [textContent, setTextContent] = useState(() => {
    if (initialDraft) return initialDraft.textContent;
    return makeInitialText(createDefaultVisualModel(), DEFAULT_MODEL_NAME);
  });
  const [selectedExample, setSelectedExample] = useState('');

  /* -------------------------------- runs ---------------------------------- */
  const runner = useMemo(() => new MastRunner(), []);
  const [running, setRunning] = useState(false);
  const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [runningTool, setRunningTool] = useState('default');
  const [runningTimeout, setRunningTimeout] = useState(30000);
  const [currentRun, setCurrentRun] = useState<RunRecord | null>(null);
  const [visualParseState, setVisualParseState] = useState<VisualParseState | null>(
    null,
  );

  /* ------------------------------- history ------------------------------- */
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [models, setModels] = useState<SavedModelRecord[]>([]);
  const [examples, setExamples] = useState<ExampleMeta[]>([]);
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const generated = useMemo(
    () =>
      generateMastModel(
        visualModel,
        modelName.trim() || 'visual_model',
        new Date().toISOString().slice(0, 10),
      ),
    [visualModel, modelName],
  );
  const validation = generated.validation;
  const previewText = generated.text;

  const parsed = useMemo(
    () => (currentRun ? parseMastOutput(currentRun.outcome, currentRun.tool) : null),
    [currentRun],
  );

  const toolInfo = getToolInfo(tool);
  const selectedExampleInfo = examples.find((item) => item.id === selectedExample);

  const notify = useCallback(
    (message: string, tone: 'info' | 'error' = 'info') => {
      setToast({ id: Date.now(), message, tone });
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), 3200);
    },
    [],
  );

  const refreshHistory = useCallback(async () => {
    try {
      const [runList, modelList] = await Promise.all([listRuns(), listModels()]);
      setRuns(runList);
      setModels(modelList);
    } catch (error) {
      console.warn('Could not read local history', error);
    }
  }, []);

  /* --------------------------------- effects ------------------------------- */
  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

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
    savePreferences({ tool, options, timeoutMs, theme });
  }, [tool, options, timeoutMs, theme]);

  useEffect(() => {
    const timer = setTimeout(() => {
      saveDraft({
        tab: activeTab,
        view,
        modelName,
        textContent,
        visualModel,
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [activeTab, view, modelName, textContent, visualModel]);

  useEffect(() => {
    setVisualParseState(null);
  }, [visualModel]);

  useEffect(() => {
    if (!running || runStartedAt === null) return;
    setElapsedMs(Date.now() - runStartedAt);
    const interval = setInterval(() => {
      setElapsedMs(Date.now() - runStartedAt);
    }, 100);
    return () => clearInterval(interval);
  }, [running, runStartedAt]);

  useEffect(() => {
    let cancelled = false;
    fetch(new URL('examples/index.json', document.baseURI).href)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<ExampleMeta[]>;
      })
      .then((data) => {
        if (!cancelled) setExamples(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setExamples([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(
    () => () => {
      runner.dispose();
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [runner],
  );

  /* -------------------------------- actions ------------------------------- */
  const upsertSavedModel = useCallback(
    async (name: string, content: string, source: SavedModelRecord['source']) => {
      const cleanName = name.trim() || 'model';
      const id = `model:${slugifyModelName(cleanName, 'model').toLowerCase()}`;
      const existing = await listModels();
      const previous = existing.find((item) => item.id === id);
      const now = Date.now();
      const record: SavedModelRecord = {
        id,
        name: cleanName,
        content,
        source,
        createdAt: previous?.createdAt ?? now,
        updatedAt: now,
      };
      await saveModel(record);
      setModels(await listModels());
    },
    [],
  );

  const execute = useCallback(
    async (toolId: string, kind: 'analysis' | 'validate') => {
      if (running) return;
      if (activeTab === 'visual' && !validation.valid) {
        notify(
          'Fix the visual form errors before running.',
          'error',
        );
        return;
      }
      const isVisual = activeTab === 'visual';
      const model = isVisual ? previewText : textContent;
      if (!model.trim()) {
        notify('The model is empty. Load an example or write a MAST model.', 'error');
        return;
      }
      const effectiveTool = kind === 'validate' ? 'parse' : toolId;
      const effectiveOptions =
        effectiveTool === 'parse' ? [] : buildToolOptions(effectiveTool, options);
      const effectiveTimeout =
        effectiveTool === 'parse' ? Math.min(timeoutMs, 30000) : timeoutMs;
      const name = modelName.trim() || (isVisual ? 'visual_model' : 'model');

      setRunning(true);
      setRunningTool(effectiveTool);
      setRunningTimeout(effectiveTimeout);
      setRunStartedAt(Date.now());
      setElapsedMs(0);
      setCurrentRun(null);

      const outcome: RawRunResult = await runner.run({
        model,
        tool: effectiveTool,
        options: effectiveOptions,
        timeoutMs: effectiveTimeout,
      });

      const createdAt = Date.now();
      const record: RunRecord = {
        id: makeId('run'),
        createdAt,
        modelName: name,
        modelContent: model,
        tool: effectiveTool,
        options: effectiveOptions,
        timeoutMs: effectiveTimeout,
        kind,
        outcome,
      };
      const parsedRun = parseMastOutput(outcome, effectiveTool);

      setRunning(false);
      setRunStartedAt(null);
      setCurrentRun(record);

      if (isVisual && (effectiveTool === 'parse' || kind === 'validate')) {
        if (parsedRun.status === 'DONE') {
          setVisualParseState({
            ok: true,
            message: `MAST${
              parsedRun.version ? ` ${parsedRun.version}` : ''
            } accepted the generated model without syntax errors.`,
          });
        } else {
          setVisualParseState({
            ok: false,
            message:
              parsedRun.errorMessage ??
              'MAST could not read the generated model. Check the form.',
          });
        }
      }

      try {
        await saveRun(record);
        setRuns(await listRuns());
        await upsertSavedModel(name, model, isVisual ? 'visual' : 'text');
      } catch (error) {
        console.warn('Could not save the run to history', error);
      }

      if (outcome.failure === 'cancelled') {
        notify('Run cancelled.', 'info');
      } else if (outcome.failure === 'timeout') {
        notify('Execution timed out; the engine was stopped.', 'error');
      } else if (parsedRun.status === 'DONE') {
        if (effectiveTool === 'parse') {
          notify('Validation completed: the model is valid.');
        } else {
          notify(
            `Analysis ${effectiveTool} completed: ${
              parsedRun.schedulable === false ? 'not schedulable' : 'schedulable'
            }.`,
            parsedRun.schedulable === false ? 'error' : 'info',
          );
        }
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
    },
    [
      activeTab,
      modelName,
      notify,
      options,
      previewText,
      runner,
      running,
      textContent,
      timeoutMs,
      upsertSavedModel,
      validation.valid,
    ],
  );

  const handleRun = () => {
    void execute(tool, tool === 'parse' ? 'validate' : 'analysis');
  };

  const handleValidate = () => {
    void execute('parse', 'validate');
  };

  const handleCancel = () => {
    runner.cancel();
  };

  const handleSaveModel = async () => {
    if (activeTab === 'visual' && !validation.valid) {
      notify('Fix the form errors before saving.', 'error');
      return;
    }
    const model = activeTab === 'visual' ? previewText : textContent;
    if (!model.trim()) {
      notify('There is no model to save.', 'error');
      return;
    }
    try {
      await upsertSavedModel(
        modelName,
        model,
        activeTab === 'visual' ? 'visual' : 'text',
      );
      notify('Model saved in this browser.');
    } catch {
      notify('Could not save the model to local storage.', 'error');
    }
  };

  const handleOpenFile = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      notify('The file is too large (maximum 5 MB).', 'error');
      return;
    }
    try {
      const text = await readFileAsText(file);
      setTextContent(text);
      setModelName(file.name.replace(/\.[^.]+$/, '') || 'model');
      setSelectedExample('');
      setActiveTab('text');
      setView('editor');
      setCurrentRun(null);
      setVisualParseState(null);
      notify(`Model "${file.name}" loaded into the editor.`);
    } catch {
      notify('Could not read the selected file.', 'error');
    }
  };

  const handleLoadExample = async (exampleId: string) => {
    const example = examples.find((item) => item.id === exampleId);
    if (!example) return;
    try {
      const response = await fetch(
        new URL(`examples/${example.file}`, document.baseURI).href,
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      setTextContent(text);
      setModelName(example.id);
      setSelectedExample(example.id);
      setActiveTab('text');
      setView('editor');
      setCurrentRun(null);
      setVisualParseState(null);
      notify(`Example "${example.id}" loaded into the editor.`);
    } catch {
      notify('Could not load the example. Check that examples are published.', 'error');
    }
  };

  const handleQuickExample = () => {
    if (examples.some((item) => item.id === 'caseva_example')) {
      void handleLoadExample('caseva_example');
    } else {
      notify('The caseva_example example is not available.', 'error');
    }
  };

  const handleDownloadModel = () => {
    const content = activeTab === 'visual' ? previewText : textContent;
    const filename = `${slugifyModelName(modelName || 'model')}.txt`;
    downloadTextFile(filename, content);
    notify(`Model downloaded as ${filename}.`);
  };

  const handleCopyPreview = async () => {
    const ok = await copyToClipboard(previewText);
    notify(ok ? 'Preview copied to clipboard.' : 'Could not copy to clipboard.', ok ? 'info' : 'error');
  };

  const handleUseVisualInText = () => {
    setTextContent(previewText);
    setActiveTab('text');
    setSelectedExample('');
    notify('Visual model moved to the text editor.');
  };

  const handleNewTemplate = () => {
    const fresh = createDefaultVisualModel();
    const text = makeInitialText(fresh, DEFAULT_MODEL_NAME);
    setVisualModel(fresh);
    setTextContent(text);
    setModelName(DEFAULT_MODEL_NAME);
    setSelectedExample('');
    setCurrentRun(null);
    setVisualParseState(null);
    setView('editor');
    notify('Single-processor template reset.');
  };

  const handleOpenRun = (run: RunRecord) => {
    setModelName(run.modelName);
    setTextContent(run.modelContent);
    setActiveTab('text');
    setView('editor');
    setCurrentRun(run);
    setVisualParseState(null);
    setSelectedExample('');
    setTool(TOOL_IDS.includes(run.tool) ? run.tool : 'default');
    setOptions(optionsFromArgs(run.options));
    if (TIMEOUT_OPTIONS.some((item) => item.value === run.timeoutMs)) {
      setTimeoutMs(run.timeoutMs);
    }
  };

  const handleOpenModel = (model: SavedModelRecord) => {
    setModelName(model.name);
    setTextContent(model.content);
    setActiveTab('text');
    setView('editor');
    setSelectedExample('');
    setCurrentRun(null);
    setVisualParseState(null);
    notify(`Model "${model.name}" opened in the editor.`);
  };

  const handleDeleteRun = async (id: string) => {
    try {
      await deleteRun(id);
      setRuns(await listRuns());
    } catch {
      notify('Could not delete the run.', 'error');
    }
  };

  const handleDeleteModel = async (id: string) => {
    try {
      await deleteModel(id);
      setModels(await listModels());
    } catch {
      notify('Could not delete the model.', 'error');
    }
  };

  const handleExportHistory = () => {
    const payload = buildHistoryExport(runs, models);
    downloadTextFile(
      `mast-web-history-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2) + '\n',
      'application/json;charset=utf-8',
    );
    notify(`History exported (${runs.length} runs, ${models.length} models).`);
  };

  const handleImportHistory = async (file: File) => {
    try {
      const text = await readFileAsText(file);
      const payload: unknown = JSON.parse(text);
      const result = await importHistoryPayload(payload);
      await refreshHistory();
      notify(
        `History imported: ${result.runs} runs and ${result.models} models.`,
      );
    } catch (error) {
      notify(
        error instanceof Error
          ? `Could not import: ${error.message}`
          : 'Could not import history.',
        'error',
      );
    }
  };

  const handleClearRuns = async () => {
    if (!window.confirm('Clear all saved runs in this browser?')) return;
    await clearRuns();
    setRuns([]);
    notify('Runs removed from history.');
  };

  const handleClearModels = async () => {
    if (!window.confirm('Clear all saved models in this browser?')) return;
    await clearModels();
    setModels([]);
    notify('Saved models removed.');
  };

  const handleCycleTheme = () => {
    const order: Array<'system' | 'light' | 'dark'> = ['system', 'light', 'dark'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
  };

  const cycleOptions = (key: 'verbose' | 'slacks' | 'ceilings' | 'assign') => {
    setOptions((previous) => ({ ...previous, [key]: !previous[key] }));
  };

  if (view === 'history') {
    return (
      <div className="app-shell">
        <Header
          view={view}
          onNavigate={setView}
          historyCount={runs.length}
          theme={theme}
          onCycleTheme={handleCycleTheme}
          online={online}
        />
        <main className="app-main">
          <HistoryPanel
            runs={runs}
            models={models}
            onOpenRun={handleOpenRun}
            onOpenModel={handleOpenModel}
            onDeleteRun={(id) => void handleDeleteRun(id)}
            onDeleteModel={(id) => void handleDeleteModel(id)}
            onExportHistory={handleExportHistory}
            onImportHistory={(file) => void handleImportHistory(file)}
            onClearRuns={() => void handleClearRuns()}
            onClearModels={() => void handleClearModels()}
            onBackToEditor={() => setView('editor')}
          />
        </main>
        {toast && (
          <div
            className={`toast ${toast.tone === 'error' ? 'toast-error' : ''}`}
            role="status"
            data-testid="toast"
          >
            <Icon name={toast.tone === 'error' ? 'alertTriangle' : 'checkCircle'} size={17} />
            <span>{toast.message}</span>
          </div>
        )}
        <Footer />
      </div>
    );
  }

  return (
    <div className="app-shell">
      <Header
        view={view}
        onNavigate={setView}
        historyCount={runs.length}
        theme={theme}
        onCycleTheme={handleCycleTheme}
        online={online}
      />

      <main className="app-main">
        <section className="panel runbar" aria-label="Run configuration">
          <div className="runbar-row">
            <label className="field field-model">
              <span>Model</span>
              <input
                type="text"
                value={modelName}
                onChange={(event) => setModelName(event.target.value)}
                placeholder="model_name"
                spellCheck={false}
                autoCapitalize="off"
                disabled={running}
                data-testid="model-name-input"
              />
            </label>

            <label className="field field-tool">
              <span>Tool</span>
              <select
                value={tool}
                onChange={(event) => setTool(event.target.value)}
                disabled={running}
                data-testid="tool-select"
                aria-describedby="tool-hint"
              >
                {TOOLS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} — {item.summary}
                  </option>
                ))}
              </select>
            </label>

            <div className="field field-options">
              <span>Options</span>
              <div className="check-group">
                <label
                  className="check-pill"
                  title="Detailed MAST output (-v, verbose)"
                >
                  <input
                    type="checkbox"
                    checked={options.verbose}
                    onChange={() => cycleOptions('verbose')}
                    disabled={running || tool === 'parse'}
                    data-testid="opt-verbose"
                  />
                  <span>-v</span>
                </label>
                <label
                  className="check-pill"
                  title="Calculate resource ceilings (-c, ceilings)"
                >
                  <input
                    type="checkbox"
                    checked={options.ceilings}
                    onChange={() => cycleOptions('ceilings')}
                    disabled={running || tool === 'parse'}
                    data-testid="opt-ceilings"
                  />
                  <span>-c</span>
                </label>
                <label
                  className="check-pill"
                  title="Calculate slacks and utilization (-s, slack)"
                >
                  <input
                    type="checkbox"
                    checked={options.slacks}
                    onChange={() => cycleOptions('slacks')}
                    disabled={running || tool === 'parse'}
                    data-testid="opt-slacks"
                  />
                  <span>-s</span>
                </label>
                <label
                  className="check-pill"
                  title="Assign priorities or scheduling parameters (-p, sched_parameters)"
                >
                  <input
                    type="checkbox"
                    checked={options.assign}
                    onChange={() => cycleOptions('assign')}
                    disabled={running || tool === 'parse'}
                    data-testid="opt-assign"
                  />
                  <span>-p</span>
                </label>
              </div>
            </div>

            {options.assign && tool !== 'parse' && (
              <label className="field field-technique">
                <span>Assignment technique</span>
                <select
                  value={options.technique}
                  onChange={(event) =>
                    setOptions((previous) => ({
                      ...previous,
                      technique: event.target.value,
                    }))
                  }
                  disabled={running}
                  data-testid="technique-select"
                >
                  {ASSIGN_TECHNIQUES.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="field field-timeout">
              <span>Max time</span>
              <select
                value={timeoutMs}
                onChange={(event) => setTimeoutMs(Number(event.target.value))}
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

            <div className="runbar-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleValidate}
                disabled={running || (activeTab === 'visual' && !validation.valid)}
                title="Validate model syntax with parse"
                data-testid="validate-button"
              >
                <Icon name="shieldCheck" size={17} />
                Validate
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleRun}
                disabled={running || (activeTab === 'visual' && !validation.valid)}
                data-testid="run-button"
              >
                <Icon
                  name={running ? 'loader' : 'play'}
                  size={17}
                  className={running ? 'spin' : undefined}
                />
                {running
                  ? 'Running…'
                  : tool === 'parse'
                    ? 'Validate model'
                    : 'Run analysis'}
              </button>
              {running && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleCancel}
                  data-testid="cancel-button"
                >
                  <Icon name="ban" size={16} />
                  Cancel
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => void handleSaveModel()}
                disabled={running}
                title="Save the model in this browser"
                aria-label="Save model"
                data-testid="save-model-button"
              >
                <Icon name="save" size={18} />
              </button>
            </div>
          </div>
          <p className="runbar-hint" id="tool-hint">
            <Icon name="info" size={14} />
            <span>
              <strong>{toolInfo.name}</strong>: {toolInfo.description}
              {toolInfo.restrictionHint && (
                <>
                  {' '}
                  <em>{toolInfo.restrictionHint}</em>
                </>
              )}
            </span>
          </p>
        </section>

        <div className="workspace-grid">
          <section className="panel workspace-panel" aria-label="Model editor">
            <div className="panel-head workspace-head">
              <div className="workspace-tabs" role="tablist" aria-label="Edit mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'text'}
                  className={`workspace-tab ${activeTab === 'text' ? 'active' : ''}`}
                  onClick={() => setActiveTab('text')}
                  data-testid="tab-text"
                >
                  <Icon name="code" size={16} />
                  Text editor
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'visual'}
                  className={`workspace-tab ${activeTab === 'visual' ? 'active' : ''}`}
                  onClick={() => setActiveTab('visual')}
                  data-testid="tab-visual"
                >
                  <Icon name="sliders" size={16} />
                  Visual editor
                </button>
              </div>
              <div className="example-picker">
                <label htmlFor="example-select" className="example-label">
                  <Icon name="folderOpen" size={15} />
                  Example library
                </label>
                <select
                  id="example-select"
                  value={selectedExample}
                  onChange={(event) => {
                    const value = event.target.value;
                    setSelectedExample(value);
                    if (value) void handleLoadExample(value);
                  }}
                  disabled={running}
                  data-testid="example-select"
                >
                  <option value="">
                    {examples.length > 0
                      ? 'Load a MAST example…'
                      : 'Examples not available'}
                  </option>
                  {examples.map((example) => (
                    <option key={example.id} value={example.id}>
                      {example.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {activeTab === 'text' && selectedExampleInfo && (
              <div className="example-banner">
                <Icon name="info" size={16} />
                <div>
                  <span>{selectedExampleInfo.description}</span>
                  {selectedExampleInfo.tools.length > 0 && (
                    <span className="example-tools">
                      {' '}
                      Recommended:{' '}
                      {selectedExampleInfo.tools.map((toolId) => (
                        <button
                          key={toolId}
                          type="button"
                          className={`tool-suggestion ${tool === toolId ? 'active' : ''}`}
                          onClick={() => setTool(toolId)}
                        >
                          {toolId}
                        </button>
                      ))}
                    </span>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'text' ? (
              <TextEditor
                value={textContent}
                onChange={setTextContent}
                onOpenFile={(file) => void handleOpenFile(file)}
                onDownload={handleDownloadModel}
                onNewModel={handleNewTemplate}
              />
            ) : (
              <VisualEditor
                model={visualModel}
                onChange={setVisualModel}
                previewText={previewText}
                validation={validation}
                parseState={visualParseState}
                running={running}
                onUseInText={handleUseVisualInText}
                onDownload={handleDownloadModel}
                onCopy={() => void handleCopyPreview()}
                onValidate={handleValidate}
              />
            )}
          </section>

          <ResultsPanel
            run={currentRun}
            parsed={parsed}
            running={running}
            elapsedMs={elapsedMs}
            runningTool={runningTool}
            timeoutMs={runningTimeout}
            onCancel={handleCancel}
            onNotify={(message) => notify(message)}
            onQuickExample={handleQuickExample}
            onNewTemplate={handleNewTemplate}
          />
        </div>
      </main>

      {toast && (
        <div
          className={`toast ${toast.tone === 'error' ? 'toast-error' : ''}`}
          role="status"
          data-testid="toast"
        >
          <Icon name={toast.tone === 'error' ? 'alertTriangle' : 'checkCircle'} size={17} />
          <span>{toast.message}</span>
        </div>
      )}

      <Footer />
    </div>
  );
}
