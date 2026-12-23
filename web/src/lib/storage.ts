/**
 * Local persistence: IndexedDB for runs and models, localStorage for
 * preferences and draft. Everything happens in the browser; there is no
 * backend or telemetry. If IndexedDB is unavailable, localStorage is used as
 * a fallback.
 */

import type { RawRunResult } from './mastOutput';
import type { VisualModel } from './mastModel';

export interface RunRecord {
  id: string;
  createdAt: number;
  modelName: string;
  modelContent: string;
  tool: string;
  options: string[];
  timeoutMs: number;
  kind: 'analysis' | 'validate';
  outcome: RawRunResult;
}

export interface SavedModelRecord {
  id: string;
  name: string;
  content: string;
  source: 'text' | 'visual' | 'example';
  createdAt: number;
  updatedAt: number;
}

export interface Preferences {
  tool: string;
  options: {
    verbose: boolean;
    slacks: boolean;
    ceilings: boolean;
    assign: boolean;
    technique: string;
  };
  timeoutMs: number;
  theme: 'light' | 'dark' | 'system';
}

export interface DraftState {
  tab: 'text' | 'visual';
  view: 'editor' | 'history';
  modelName: string;
  textContent: string;
  visualModel: VisualModel;
}

export const PREFS_KEY = 'mast-web.prefs';
export const DRAFT_KEY = 'mast-web.draft';
const DB_NAME = 'mast-web';
const DB_VERSION = 1;
const RUNS_STORE = 'runs';
const MODELS_STORE = 'models';
const MAX_RUNS = 100;
const FALLBACK_PREFIX = 'mast-web.fallback.';

export const DEFAULT_PREFERENCES: Preferences = {
  tool: 'default',
  options: {
    verbose: false,
    slacks: false,
    ceilings: false,
    assign: false,
    technique: 'default',
  },
  timeoutMs: 30000,
  theme: 'system',
};

/* ----------------------------- localStorage ----------------------------- */

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadPreferences(): Preferences {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_PREFERENCES };
  const parsed = safeParse<Partial<Preferences>>(
    localStorage.getItem(PREFS_KEY),
    {},
  );
  const tool = typeof parsed.tool === 'string' ? parsed.tool : DEFAULT_PREFERENCES.tool;
  const rawOptions =
    typeof parsed.options === 'object' && parsed.options !== null
      ? (parsed.options as Partial<Preferences['options']>)
      : {};
  const options = {
    ...DEFAULT_PREFERENCES.options,
    ...rawOptions,
    assign: rawOptions.assign === true,
    technique:
      typeof rawOptions.technique === 'string' ? rawOptions.technique : 'default',
  };
  const timeoutMs =
    typeof parsed.timeoutMs === 'number' && parsed.timeoutMs >= 1000
      ? parsed.timeoutMs
      : DEFAULT_PREFERENCES.timeoutMs;
  const theme =
    parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system'
      ? parsed.theme
      : DEFAULT_PREFERENCES.theme;
  return { tool, options, timeoutMs, theme };
}

export function savePreferences(prefs: Preferences): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Storage full or blocked: not critical.
  }
}

export function loadDraft(): DraftState | null {
  if (typeof localStorage === 'undefined') return null;
  const parsed = safeParse<Partial<DraftState> | null>(
    localStorage.getItem(DRAFT_KEY),
    null,
  );
  if (!parsed || typeof parsed !== 'object') return null;
  if (typeof parsed.textContent !== 'string') return null;
  const tab = parsed.tab === 'visual' ? 'visual' : 'text';
  const rawView = parsed.view as string | undefined;
  const view = rawView === 'history' || rawView === 'historial' ? 'history' : 'editor';
  const visualModel =
    parsed.visualModel && Array.isArray(parsed.visualModel.tasks)
      ? (parsed.visualModel as VisualModel)
      : null;
  if (!visualModel) return null;
  return {
    tab,
    view,
    modelName: typeof parsed.modelName === 'string' ? parsed.modelName : '',
    textContent: parsed.textContent,
    visualModel,
  };
}

export function saveDraft(draft: DraftState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Ignored: the draft is a convenience, not a requirement.
  }
}

/* ------------------------------- IndexedDB ------------------------------ */

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB not available'));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(RUNS_STORE)) {
        db.createObjectStore(RUNS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(MODELS_STORE)) {
        db.createObjectStore(MODELS_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Error opening IndexedDB'));
    request.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
}

function fallbackRead<T>(store: string): T[] {
  if (typeof localStorage === 'undefined') return [];
  return safeParse<T[]>(localStorage.getItem(FALLBACK_PREFIX + store), []);
}

function fallbackWrite<T>(store: string, items: T[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(FALLBACK_PREFIX + store, JSON.stringify(items));
  } catch {
    // Ignored.
  }
}

async function idbGetAll<T>(store: string): Promise<T[]> {
  try {
    const db = await openDb();
    return await new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const request = tx.objectStore(store).getAll();
      request.onsuccess = () => resolve(request.result as T[]);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return fallbackRead<T>(store);
  }
}

async function idbPut<T>(store: string, value: T, keyPath: keyof T & string, id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    const items = fallbackRead<Record<string, unknown>>(store);
    const index = items.findIndex((item) => item[keyPath] === id);
    if (index >= 0) items[index] = value as Record<string, unknown>;
    else items.push(value as Record<string, unknown>);
    fallbackWrite(store, items);
  }
}

async function idbDelete(store: string, id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const items = fallbackRead<Record<string, unknown>>(store);
    fallbackWrite(
      store,
      items.filter((item) => item.id !== id),
    );
  }
}

async function idbClear(store: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    fallbackWrite(store, []);
  }
}

/* --------------------------------- API ---------------------------------- */

export async function listRuns(): Promise<RunRecord[]> {
  const runs = await idbGetAll<RunRecord>(RUNS_STORE);
  return runs.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveRun(run: RunRecord): Promise<void> {
  await idbPut(RUNS_STORE, run, 'id', run.id);
  const all = await idbGetAll<RunRecord>(RUNS_STORE);
  if (all.length > MAX_RUNS) {
    const oldest = all.sort((a, b) => a.createdAt - b.createdAt).slice(0, all.length - MAX_RUNS);
    for (const item of oldest) {
      await idbDelete(RUNS_STORE, item.id);
    }
  }
}

export async function deleteRun(id: string): Promise<void> {
  await idbDelete(RUNS_STORE, id);
}

export async function clearRuns(): Promise<void> {
  await idbClear(RUNS_STORE);
}

export async function listModels(): Promise<SavedModelRecord[]> {
  const models = await idbGetAll<SavedModelRecord>(MODELS_STORE);
  return models.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveModel(model: SavedModelRecord): Promise<void> {
  await idbPut(MODELS_STORE, model, 'id', model.id);
}

export async function deleteModel(id: string): Promise<void> {
  await idbDelete(MODELS_STORE, id);
}

export async function clearModels(): Promise<void> {
  await idbClear(MODELS_STORE);
}

export interface HistoryExport {
  app: 'MAST-web';
  version: 1;
  exportedAt: string;
  runs: RunRecord[];
  models: SavedModelRecord[];
}

export function buildHistoryExport(
  runs: RunRecord[],
  models: SavedModelRecord[],
): HistoryExport {
  return {
    app: 'MAST-web',
    version: 1,
    exportedAt: new Date().toISOString(),
    runs,
    models,
  };
}

function isRunRecord(value: unknown): value is RunRecord {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<RunRecord>;
  return (
    typeof item.id === 'string' &&
    typeof item.createdAt === 'number' &&
    typeof item.modelContent === 'string' &&
    typeof item.tool === 'string' &&
    typeof item.outcome === 'object' &&
    item.outcome !== null &&
    typeof item.outcome.stdout === 'string'
  );
}

function isSavedModel(value: unknown): value is SavedModelRecord {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<SavedModelRecord>;
  return (
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    typeof item.content === 'string'
  );
}

export async function importHistoryPayload(payload: unknown): Promise<{
  runs: number;
  models: number;
}> {
  if (!payload || typeof payload !== 'object') {
    throw new Error('The file does not contain a valid history.');
  }
  const data = payload as { runs?: unknown; models?: unknown };
  const incomingRuns = Array.isArray(data.runs)
    ? data.runs.filter(isRunRecord)
    : [];
  const incomingModels = Array.isArray(data.models)
    ? data.models.filter(isSavedModel)
    : [];
  if (incomingRuns.length === 0 && incomingModels.length === 0) {
    throw new Error('The file does not contain recognizable runs or models.');
  }
  for (const run of incomingRuns) {
    const normalized: RunRecord = {
      ...run,
      modelName: run.modelName ?? 'model',
      options: Array.isArray(run.options) ? run.options : [],
      timeoutMs: typeof run.timeoutMs === 'number' ? run.timeoutMs : 30000,
      kind: run.kind === 'validate' ? 'validate' : 'analysis',
    };
    await idbPut(RUNS_STORE, normalized, 'id', normalized.id);
  }
  for (const model of incomingModels) {
    const normalized: SavedModelRecord = {
      ...model,
      source:
        model.source === 'visual'
          ? 'visual'
          : model.source === 'example' || (model.source as string) === 'ejemplo'
            ? 'example'
            : 'text',
      createdAt: typeof model.createdAt === 'number' ? model.createdAt : Date.now(),
      updatedAt: typeof model.updatedAt === 'number' ? model.updatedAt : Date.now(),
    };
    await idbPut(MODELS_STORE, normalized, 'id', normalized.id);
  }
  return { runs: incomingRuns.length, models: incomingModels.length };
}
