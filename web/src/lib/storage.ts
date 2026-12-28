/**
 * Local persistence (schema v2): IndexedDB for user systems, immutable run
 * snapshots, and validation status; localStorage for global preferences and
 * per-system drafts. Everything happens in the browser; there is no backend,
 * no telemetry, and no silent fallback that could look like data loss.
 */
import type { RawRunResult } from './mastOutput';
import type { VisualModel } from './mastModel';
import type { TimelineResult } from './timeline';
import {
  optionsFromArgs,
  TIMEOUT_OPTIONS,
  TOOL_IDS,
  type RunOptionsState,
} from './tools';

export const APP_VERSION = '0.2.0';
export const MAX_SNAPSHOTS = 100;
export const MAX_SYSTEMS = 100;

export interface RunConfig {
  tool: string;
  options: RunOptionsState;
  timeoutMs: number;
  /** Actual CLI arguments used for the run (for exact replay/preview). */
  args: string[];
}

export interface SavedSystemRecord {
  id: string;
  name: string;
  source: 'visual' | 'text';
  textContent: string;
  visualModel?: VisualModel;
  /** Legacy flag kept for migrated drafts/records. */
  convertedFromVisual?: boolean;
  /** Per-case analysis configuration (belongs to the case, not global prefs). */
  analysisConfig?: RunConfig;
  /** Informational only (e.g. builtin:<id>); never used for permissions. */
  origin?: string;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface RunSnapshotRecord {
  schemaVersion: 2;
  id: string;
  createdAt: number;
  systemId: string | null;
  systemName: string;
  systemContent: string;
  systemSource: 'visual' | 'text';
  visualModel?: VisualModel;
  runConfig: RunConfig;
  engineVersion?: string;
  appVersion: string;
  outcome: RawRunResult;
  pinned: boolean;
  reason?: 'analysis' | 'convert' | 'manual';
}

export interface ValidationStatusRecord {
  systemId: string;
  ok: boolean;
  message: string;
  updatedAt: number;
}

export interface TimelineSimulationRecord {
  systemId: string;
  result: TimelineResult;
  sourceSignature: string;
  updatedAt: number;
}

export interface LegacyRunRecord {
  id: string;
  createdAt: number;
  modelName?: string;
  modelContent: string;
  tool: string;
  options?: string[];
  timeoutMs?: number;
  kind?: string;
  outcome: RawRunResult;
}

export interface LegacyModelRecord {
  id: string;
  name: string;
  content: string;
  source?: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface Preferences {
  tool: string;
  options: RunOptionsState;
  timeoutMs: number;
  theme: 'light' | 'dark' | 'system';
}

export interface SystemDraft {
  name: string;
  source: 'visual' | 'text';
  textContent: string;
  visualModel: VisualModel;
  convertedFromVisual: boolean;
  baseRevision?: number;
  runConfig: RunConfig;
}

export interface DraftState {
  version: 2;
  view: 'workspace' | 'history';
  activeSystemId: string | null;
  selectedExampleId: string | null;
  editorTab: 'visual' | 'text';
  activeKey: string;
  drafts: Record<string, SystemDraft>;
  /** Eclipse-style workbench UI state (optional for legacy drafts). */
  openCaseIds?: string[];
  casePages?: Record<string, 'visual' | 'simple' | 'text' | 'analysis' | 'timeline'>;
  bottomPanelTab?: 'problems' | 'log' | 'history';
  bottomPanelOpen?: boolean;
}

export const PREFS_KEY = 'mast-web.prefs';
export const SEED_KEY = 'mast-web.seed.v1';
/** Fallback marker used only when the example catalog cannot be fetched. */
export const SEED_VERSION = '3';
export const DRAFT_KEY = 'mast-web.draft';
const DB_NAME = 'mast-web';
const DB_VERSION = 3;
const SYSTEMS_STORE = 'systems';
const SNAPSHOTS_STORE = 'snapshots';
const VALIDATIONS_STORE = 'validations';
const TIMELINE_SIMULATIONS_STORE = 'timelineSimulations';

export const DEFAULT_OPTIONS: RunOptionsState = {
  verbose: false,
  slacks: false,
  operationSlack: '',
  ceilings: false,
  assign: false,
  technique: 'default',
  local: false,
  forceGlobal: false,
  scaleVd: '',
  stopFactor: '',
};

export const DEFAULT_PREFERENCES: Preferences = {
  tool: 'default',
  options: DEFAULT_OPTIONS,
  timeoutMs: 30000,
  theme: 'system',
};

export const DEFAULT_RUN_CONFIG: RunConfig = {
  tool: 'default',
  options: DEFAULT_OPTIONS,
  timeoutMs: 30000,
  args: [],
};

/* ----------------------------- storage issues --------------------------- */

export type StorageIssueKind =
  | 'blocked'
  | 'versionchange'
  | 'quota'
  | 'unavailable'
  | 'error';

export interface StorageIssue {
  kind: StorageIssueKind;
  message: string;
}

export class StorageError extends Error {
  readonly code: StorageIssueKind;
  constructor(code: StorageIssueKind, message: string) {
    super(message);
    this.name = 'StorageError';
    this.code = code;
  }
}

const issueListeners = new Set<(issue: StorageIssue) => void>();

export function onStorageIssue(listener: (issue: StorageIssue) => void): () => void {
  issueListeners.add(listener);
  return () => issueListeners.delete(listener);
}

export function reportStorageIssue(issue: StorageIssue): void {
  for (const listener of issueListeners) {
    try {
      listener(issue);
    } catch {
      // A broken listener must not break persistence.
    }
  }
}

export function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: string; code?: number; message?: string };
  return (
    candidate.name === 'QuotaExceededError' ||
    candidate.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    candidate.code === 22 ||
    /quota/i.test(candidate.message ?? '')
  );
}

function wrapStorageError(error: unknown, fallback: string): StorageError {
  if (error instanceof StorageError) return error;
  if (isQuotaError(error)) {
    return new StorageError(
      'quota',
      'Local storage is full (quota exceeded). Delete old snapshots or export them to free space.',
    );
  }
  const message =
    error instanceof Error && error.message ? error.message : fallback;
  return new StorageError('error', message);
}

/* ---------------------------- identifiers/hash -------------------------- */

function isVisualModelData(value: unknown): value is VisualModel {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as {
    processors?: unknown;
    schedulers?: unknown;
    servers?: unknown;
    sharedResources?: unknown;
    operations?: unknown;
    transactions?: unknown;
    tasks?: unknown;
  };
  return (
    (Array.isArray(candidate.processors) &&
      Array.isArray(candidate.schedulers) &&
      Array.isArray(candidate.servers) &&
      Array.isArray(candidate.operations) &&
      Array.isArray(candidate.transactions)) ||
    Array.isArray(candidate.tasks)
  );
}

export function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC 4122 v4 fallback for environments without crypto.randomUUID.
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'));
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex
    .slice(6, 8)
    .join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** Deterministic 64-bit-ish FNV-1a hash returned as 16 hex characters. */
export function hashString(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  );
}

export function hashContent(content: string): string {
  return hashString(content);
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`;
}

export function hashRunConfig(config: RunConfig): string {
  return hashString(
    stableStringify({
      tool: config.tool,
      timeoutMs: config.timeoutMs,
      options: config.options,
    }),
  );
}

/** Hash used for stale-results detection (system content + run config). */
export function computeResultsHash(content: string, config: RunConfig): string {
  return hashString(`${hashContent(content)}:${hashRunConfig(config)}`);
}

/* ----------------------------- localStorage ----------------------------- */

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizePositiveIntegerOption(value: unknown): string {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? String(value) : '';
  }
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return '';
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? String(parsed) : '';
}

function normalizeOptions(raw: unknown): RunOptionsState {
  const value =
    typeof raw === 'object' && raw !== null
      ? (raw as Partial<RunOptionsState>)
      : {};
  return {
    verbose: value.verbose === true,
    slacks: value.slacks === true,
    operationSlack:
      typeof value.operationSlack === 'string'
        ? value.operationSlack.trim()
        : '',
    ceilings: value.ceilings === true,
    assign: value.assign === true,
    technique:
      typeof value.technique === 'string' ? value.technique : 'default',
    local: value.local === true,
    forceGlobal: value.forceGlobal === true,
    scaleVd: normalizePositiveIntegerOption(value.scaleVd),
    stopFactor: normalizePositiveIntegerOption(value.stopFactor),
  };
}

export function normalizeRunConfig(raw: unknown): RunConfig {
  const value =
    typeof raw === 'object' && raw !== null ? (raw as Partial<RunConfig>) : {};
  const tool =
    typeof value.tool === 'string' && TOOL_IDS.includes(value.tool)
      ? value.tool
      : 'default';
  const timeoutMs =
    typeof value.timeoutMs === 'number' &&
    TIMEOUT_OPTIONS.some((item) => item.value === value.timeoutMs)
      ? value.timeoutMs
      : 30000;
  const options = normalizeOptions(value.options);
  if (options.assign) options.ceilings = true;
  return {
    tool,
    timeoutMs,
    options,
    args: Array.isArray(value.args)
      ? value.args.filter((item): item is string => typeof item === 'string')
      : [],
  };
}

export function loadPreferences(): Preferences {
  if (typeof localStorage === 'undefined') {
    return { ...DEFAULT_PREFERENCES, options: { ...DEFAULT_PREFERENCES.options } };
  }
  const parsed = safeParse<Partial<Preferences>>(
    localStorage.getItem(PREFS_KEY),
    {},
  );
  const tool =
    typeof parsed.tool === 'string' && TOOL_IDS.includes(parsed.tool)
      ? parsed.tool
      : DEFAULT_PREFERENCES.tool;
  const options = normalizeOptions(parsed.options);
  const timeoutMs =
    typeof parsed.timeoutMs === 'number' &&
    TIMEOUT_OPTIONS.some((item) => item.value === parsed.timeoutMs)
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
  } catch (error) {
    if (isQuotaError(error)) {
      reportStorageIssue({
        kind: 'quota',
        message:
          'Could not save preferences: browser storage is full. Free space in your browser settings.',
      });
    }
  }
}

function normalizeView(value: unknown): 'workspace' | 'history' {
  return value === 'history' || value === 'historial' ? 'history' : 'workspace';
}

function normalizeTab(value: unknown): 'visual' | 'text' {
  return value === 'visual' ? 'visual' : 'text';
}

function normalizeSource(value: unknown): 'visual' | 'text' {
  return value === 'visual' ? 'visual' : 'text';
}

export function migrateLegacyDraft(raw: unknown): DraftState | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as Record<string, unknown>;
  if (
    parsed.version === 2 &&
    typeof parsed.drafts === 'object' &&
    parsed.drafts !== null
  ) {
    return parsed as unknown as DraftState;
  }
  if (typeof parsed.textContent !== 'string') return null;
  const visualModel = isVisualModelData(parsed.visualModel)
    ? (parsed.visualModel as VisualModel)
    : null;
  if (!visualModel) return null;
  const tab = normalizeTab(parsed.tab);
  const source = normalizeSource(parsed.source ?? tab);
  const name =
    typeof parsed.modelName === 'string' && parsed.modelName.trim()
      ? parsed.modelName
      : 'model';
  const key = 'unsaved';
  return {
    version: 2,
    view: normalizeView(parsed.view),
    activeSystemId: null,
    selectedExampleId: null,
    editorTab: tab,
    activeKey: key,
    drafts: {
      [key]: {
        name,
        source,
        textContent: parsed.textContent,
        visualModel,
        convertedFromVisual: false,
        runConfig: normalizeRunConfig(parsed.runConfig),
      },
    },
  };
}

export function loadDraft(): DraftState | null {
  if (typeof localStorage === 'undefined') return null;
  const raw = safeParse<unknown>(localStorage.getItem(DRAFT_KEY), null);
  return migrateLegacyDraft(raw);
}

export function loadSeedVersion(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(SEED_KEY);
  } catch {
    return null;
  }
}

export function saveSeedVersion(version: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SEED_KEY, version);
  } catch {
    // Seeding marker is a convenience; seeding checks origins too.
  }
}

export function clearDraft(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Draft cleanup is best-effort.
  }
}

export function saveDraft(draft: DraftState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch (error) {
    if (isQuotaError(error)) {
      reportStorageIssue({
        kind: 'quota',
        message:
          'Could not save the draft: browser storage is full. Export or delete history to free space.',
      });
    }
  }
}

/* ------------------------------- IndexedDB ------------------------------ */

let cachedDb: IDBDatabase | null = null;
let openPromise: Promise<IDBDatabase> | null = null;

function deleteLegacyStore(db: IDBDatabase, name: string): void {
  try {
    if (db.objectStoreNames.contains(name)) {
      db.deleteObjectStore(name);
    }
  } catch {
    // Leaving an unused legacy store is harmless.
  }
}

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(
      new StorageError(
        'unavailable',
        'IndexedDB is not available in this browser. History and saved systems cannot be stored.',
      ),
    );
  }
  if (cachedDb) return Promise.resolve(cachedDb);
  if (openPromise) return openPromise;

  openPromise = new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false;
    const fail = (error: StorageError) => {
      if (settled) return;
      settled = true;
      openPromise = null;
      reportStorageIssue({ kind: error.code, message: error.message });
      reject(error);
    };

    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      fail(wrapStorageError(error, 'Could not open local storage.'));
      return;
    }

    request.onupgradeneeded = (event) => {
      const db = request.result;
      const tx = request.transaction;
      if (!db.objectStoreNames.contains(SYSTEMS_STORE)) {
        db.createObjectStore(SYSTEMS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(SNAPSHOTS_STORE)) {
        db.createObjectStore(SNAPSHOTS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(VALIDATIONS_STORE)) {
        db.createObjectStore(VALIDATIONS_STORE, { keyPath: 'systemId' });
      }
      if (!db.objectStoreNames.contains(TIMELINE_SIMULATIONS_STORE)) {
        db.createObjectStore(TIMELINE_SIMULATIONS_STORE, { keyPath: 'systemId' });
      }
      const hasRuns = db.objectStoreNames.contains('runs');
      const hasModels = db.objectStoreNames.contains('models');
      if (event.oldVersion > 0 && event.oldVersion < 2 && tx && (hasRuns || hasModels)) {
        const runReq = hasRuns ? tx.objectStore('runs').getAll() : null;
        const modelReq = hasModels ? tx.objectStore('models').getAll() : null;
        let runs: LegacyRunRecord[] = [];
        let models: LegacyModelRecord[] = [];
        let pending = (runReq ? 1 : 0) + (modelReq ? 1 : 0);
        const finish = () => {
          if (pending > 0) return;
          const migrated = migrateV1Data(models, runs);
          const systemsStore = tx.objectStore(SYSTEMS_STORE);
          const snapshotsStore = tx.objectStore(SNAPSHOTS_STORE);
          for (const system of migrated.systems) systemsStore.put(system);
          for (const snapshot of migrated.snapshots) snapshotsStore.put(snapshot);
          deleteLegacyStore(db, 'runs');
          deleteLegacyStore(db, 'models');
        };
        if (runReq) {
          runReq.onsuccess = () => {
            runs = Array.isArray(runReq.result)
              ? (runReq.result as LegacyRunRecord[])
              : [];
            pending -= 1;
            finish();
          };
        }
        if (modelReq) {
          modelReq.onsuccess = () => {
            models = Array.isArray(modelReq.result)
              ? (modelReq.result as LegacyModelRecord[])
              : [];
            pending -= 1;
            finish();
          };
        }
      }
    };

    request.onblocked = () => {
      fail(
        new StorageError(
          'blocked',
          'Local storage upgrade is blocked by another tab or window. Close other MAST-web tabs and reload this page.',
        ),
      );
    };

    request.onerror = () => {
      fail(wrapStorageError(request.error, 'Could not open local storage.'));
    };

    request.onsuccess = () => {
      if (settled) {
        request.result.close();
        return;
      }
      const db = request.result;
      cachedDb = db;
      openPromise = null;
      settled = true;
      db.onversionchange = () => {
        db.close();
        if (cachedDb === db) cachedDb = null;
        reportStorageIssue({
          kind: 'versionchange',
          message:
            'Local data was upgraded in another tab. Reload this page to continue with the latest database version.',
        });
      };
      resolve(db);
    };
  });
  return openPromise;
}

function wrapRequest<T>(
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, tx: IDBTransaction) => IDBRequest<T> | void,
): Promise<T> {
  return openDb()
    .then(
      (db) =>
        new Promise<T>((resolve, reject) => {
          let result: T;
          let hasResult = false;
          let failed = false;
          const fail = (error: unknown) => {
            if (failed) return;
            failed = true;
            const wrapped = wrapStorageError(error, 'Local storage operation failed.');
            if (wrapped.code === 'quota') {
              reportStorageIssue({ kind: 'quota', message: wrapped.message });
            }
            reject(wrapped);
          };

          let tx: IDBTransaction;
          try {
            tx = db.transaction(storeName, mode);
          } catch (error) {
            fail(error);
            return;
          }
          tx.oncomplete = () => {
            if (!failed) resolve(result);
          };
          tx.onerror = () => fail(tx.error);
          tx.onabort = () => fail(tx.error);
          try {
            const request = run(tx.objectStore(storeName), tx);
            if (request) {
              request.onsuccess = () => {
                result = request.result;
                hasResult = true;
              };
              request.onerror = () => fail(request.error);
            }
          } catch (error) {
            fail(error);
          }
          void hasResult;
        }),
    )
    .catch((error) => {
      throw wrapStorageError(error, 'Local storage operation failed.');
    });
}

function idbGetAll<T>(storeName: string): Promise<T[]> {
  return wrapRequest<T[]>(storeName, 'readonly', (store) => store.getAll());
}

function idbPut<T>(storeName: string, value: T): Promise<void> {
  return wrapRequest<IDBValidKey>(storeName, 'readwrite', (store) =>
    store.put(value),
  ).then(() => undefined);
}

function idbDelete(storeName: string, key: IDBValidKey): Promise<void> {
  return wrapRequest<undefined>(storeName, 'readwrite', (store) =>
    store.delete(key),
  ).then(() => undefined);
}

function idbClear(storeName: string): Promise<void> {
  return wrapRequest<undefined>(storeName, 'readwrite', (store) =>
    store.clear(),
  ).then(() => undefined);
}

/* --------------------------- migration helpers -------------------------- */

export function normalizeLegacySource(value: unknown): string {
  if (value === 'ejemplo' || value === 'example') return 'example';
  if (value === 'visual') return 'visual';
  if (value === 'texto' || value === 'text') return 'text';
  if (value === 'historial' || value === 'history') return 'history';
  return typeof value === 'string' ? value : 'text';
}

export function migrateV1Model(model: LegacyModelRecord): SavedSystemRecord {
  const now = Date.now();
  // Old saved models did not store visual editor state, so migrated models
  // are owned by the text editor to avoid inventing visual data.
  return {
    id: isUuid(model.id) ? model.id : makeUuid(),
    name: model.name?.trim() || 'model',
    source: 'text',
    textContent: typeof model.content === 'string' ? model.content : '',
    revision: 1,
    createdAt: typeof model.createdAt === 'number' ? model.createdAt : now,
    updatedAt: typeof model.updatedAt === 'number' ? model.updatedAt : now,
  };
}

export function migrateV1Run(
  run: LegacyRunRecord,
  systemIdByName?: Map<string, string>,
): RunSnapshotRecord {
  const args = Array.isArray(run.options)
    ? run.options.filter((item): item is string => typeof item === 'string')
    : [];
  const options = optionsFromArgs(args);
  const tool =
    typeof run.tool === 'string' && TOOL_IDS.includes(run.tool)
      ? run.tool
      : 'default';
  const timeoutMs =
    typeof run.timeoutMs === 'number' && run.timeoutMs >= 1000
      ? run.timeoutMs
      : 30000;
  const systemName = run.modelName?.trim() || 'model';
  return {
    schemaVersion: 2,
    id: makeUuid(),
    createdAt: typeof run.createdAt === 'number' ? run.createdAt : Date.now(),
    systemId: systemIdByName?.get(systemName) ?? null,
    systemName,
    systemContent: typeof run.modelContent === 'string' ? run.modelContent : '',
    systemSource: 'text',
    runConfig: { tool, options, timeoutMs, args },
    appVersion: APP_VERSION,
    outcome: run.outcome,
    pinned: false,
    reason: 'analysis',
  };
}

export function migrateV1Data(
  models: LegacyModelRecord[],
  runs: LegacyRunRecord[],
): { systems: SavedSystemRecord[]; snapshots: RunSnapshotRecord[] } {
  const systems = models
    .filter((model) => model && typeof model === 'object' && typeof model.content === 'string')
    .map(migrateV1Model);
  const systemIdByName = new Map<string, string>();
  for (const system of systems) {
    if (!systemIdByName.has(system.name)) systemIdByName.set(system.name, system.id);
  }
  const snapshots = runs
    .filter(
      (run) =>
        run &&
        typeof run === 'object' &&
        typeof run.outcome === 'object' &&
        run.outcome !== null &&
        typeof run.outcome.stdout === 'string',
    )
    .map((run) => migrateV1Run(run, systemIdByName));
  return { systems, snapshots };
}

export function pruneSnapshots(
  snapshots: RunSnapshotRecord[],
  max = MAX_SNAPSHOTS,
): RunSnapshotRecord[] {
  if (snapshots.length <= max) return snapshots;
  const sorted = [...snapshots].sort((a, b) => a.createdAt - b.createdAt);
  const unpinned = sorted.filter((item) => !item.pinned);
  const pinned = sorted.filter((item) => item.pinned);
  const keep = new Set<string>();
  // Keep the newest snapshots; drop oldest unpinned first, then oldest pinned.
  const removeCount = snapshots.length - max;
  const removeIds = new Set<string>();
  for (const item of unpinned) {
    if (removeIds.size >= removeCount) break;
    removeIds.add(item.id);
  }
  for (const item of pinned) {
    if (removeIds.size >= removeCount) break;
    removeIds.add(item.id);
  }
  const survivors = sorted.filter((item) => !removeIds.has(item.id));
  for (const item of survivors) keep.add(item.id);
  // Preserve original ordering for callers that rely on it.
  return snapshots.filter((item) => keep.has(item.id));
}

/* --------------------------------- API ---------------------------------- */

export async function listSystems(): Promise<SavedSystemRecord[]> {
  const systems = await idbGetAll<SavedSystemRecord>(SYSTEMS_STORE);
  return systems
    .filter((item) => item && typeof item.id === 'string')
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getSystem(id: string): Promise<SavedSystemRecord | null> {
  const result = await wrapRequest<SavedSystemRecord | undefined>(
    SYSTEMS_STORE,
    'readonly',
    (store) => store.get(id),
  );
  return result ?? null;
}

export async function saveSystem(system: SavedSystemRecord): Promise<void> {
  await idbPut(SYSTEMS_STORE, system);
  const all = await listSystems();
  if (all.length > MAX_SYSTEMS) {
    const remove = all.slice(MAX_SYSTEMS);
    for (const item of remove) await idbDelete(SYSTEMS_STORE, item.id);
  }
}

export async function deleteSystem(id: string): Promise<void> {
  await idbDelete(SYSTEMS_STORE, id);
}

export async function clearSystems(): Promise<void> {
  await idbClear(SYSTEMS_STORE);
}

export type UpdateSystemResult =
  | { status: 'saved'; record: SavedSystemRecord }
  | { status: 'conflict'; current: SavedSystemRecord }
  | { status: 'missing' };

export async function updateSystemWithRevision(
  id: string,
  patch: Partial<
    Pick<
      SavedSystemRecord,
      | 'name'
      | 'source'
      | 'textContent'
      | 'visualModel'
      | 'convertedFromVisual'
      | 'analysisConfig'
      | 'origin'
    >
  >,
  expectedRevision: number,
): Promise<UpdateSystemResult> {
  return openDb()
    .then(
      (db) =>
        new Promise<UpdateSystemResult>((resolve, reject) => {
          let outcome: UpdateSystemResult = { status: 'missing' };
          let failed = false;
          const tx = db.transaction(SYSTEMS_STORE, 'readwrite');
          tx.oncomplete = () => {
            if (!failed) resolve(outcome);
          };
          tx.onerror = () => {
            if (!failed) {
              failed = true;
              reject(wrapStorageError(tx.error, 'Could not update the system.'));
            }
          };
          tx.onabort = () => {
            if (!failed) {
              failed = true;
              reject(wrapStorageError(tx.error, 'Could not update the system.'));
            }
          };
          const store = tx.objectStore(SYSTEMS_STORE);
          const req = store.get(id);
          req.onerror = () => {
            failed = true;
            reject(wrapStorageError(req.error, 'Could not read the system.'));
          };
          req.onsuccess = () => {
            const current = req.result as SavedSystemRecord | undefined;
            if (!current) {
              outcome = { status: 'missing' };
              return;
            }
            if (current.revision !== expectedRevision) {
              outcome = { status: 'conflict', current };
              return;
            }
            const updated: SavedSystemRecord = {
              ...current,
              ...patch,
              id: current.id,
              revision: current.revision + 1,
              updatedAt: Date.now(),
            };
            try {
              store.put(updated);
              outcome = { status: 'saved', record: updated };
            } catch (error) {
              failed = true;
              reject(wrapStorageError(error, 'Could not update the system.'));
            }
          };
        }),
    )
    .catch((error) => {
      throw wrapStorageError(error, 'Could not update the system.');
    });
}

export async function listSnapshots(): Promise<RunSnapshotRecord[]> {
  const snapshots = await idbGetAll<RunSnapshotRecord>(SNAPSHOTS_STORE);
  return snapshots
    .filter((item) => item && typeof item.id === 'string')
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.createdAt - a.createdAt;
    });
}

export async function getSnapshot(id: string): Promise<RunSnapshotRecord | null> {
  const result = await wrapRequest<RunSnapshotRecord | undefined>(
    SNAPSHOTS_STORE,
    'readonly',
    (store) => store.get(id),
  );
  return result ?? null;
}

export async function saveSnapshot(snapshot: RunSnapshotRecord): Promise<void> {
  await idbPut(SNAPSHOTS_STORE, snapshot);
  const all = await idbGetAll<RunSnapshotRecord>(SNAPSHOTS_STORE);
  if (all.length > MAX_SNAPSHOTS) {
    const keep = new Set(pruneSnapshots(all).map((item) => item.id));
    for (const item of all) {
      if (!keep.has(item.id)) await idbDelete(SNAPSHOTS_STORE, item.id);
    }
  }
}

export async function deleteSnapshot(id: string): Promise<void> {
  await idbDelete(SNAPSHOTS_STORE, id);
}

export async function setSnapshotPinned(id: string, pinned: boolean): Promise<void> {
  const snapshot = await getSnapshot(id);
  if (!snapshot) return;
  await idbPut(SNAPSHOTS_STORE, { ...snapshot, pinned });
}

export async function clearSnapshots(): Promise<void> {
  await idbClear(SNAPSHOTS_STORE);
}

export async function clearValidationStatuses(): Promise<void> {
  await idbClear(VALIDATIONS_STORE);
}

export async function getValidationStatus(
  systemId: string,
): Promise<ValidationStatusRecord | null> {
  const result = await wrapRequest<ValidationStatusRecord | undefined>(
    VALIDATIONS_STORE,
    'readonly',
    (store) => store.get(systemId),
  );
  return result ?? null;
}

export async function saveValidationStatus(
  status: ValidationStatusRecord,
): Promise<void> {
  await idbPut(VALIDATIONS_STORE, status);
}

export async function listValidationStatuses(): Promise<ValidationStatusRecord[]> {
  return idbGetAll<ValidationStatusRecord>(VALIDATIONS_STORE);
}

export async function deleteValidationStatus(systemId: string): Promise<void> {
  await idbDelete(VALIDATIONS_STORE, systemId);
}

function isTimelineSimulationRecord(
  value: unknown,
): value is TimelineSimulationRecord {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<TimelineSimulationRecord>;
  if (
    typeof item.systemId !== 'string' ||
    typeof item.sourceSignature !== 'string' ||
    typeof item.updatedAt !== 'number' ||
    !item.result ||
    typeof item.result !== 'object'
  ) {
    return false;
  }
  const result = item.result as Partial<TimelineResult>;
  return (
    typeof result.horizon === 'number' &&
    typeof result.policy === 'string' &&
    typeof result.mixedPolicies === 'boolean' &&
    Array.isArray(result.processors) &&
    Array.isArray(result.tasks) &&
    Array.isArray(result.resources) &&
    Array.isArray(result.jobs) &&
    Array.isArray(result.slices) &&
    typeof result.truncated === 'boolean' &&
    typeof result.events === 'number' &&
    typeof result.finishCount === 'number'
  );
}

export async function getTimelineSimulation(
  systemId: string,
): Promise<TimelineSimulationRecord | null> {
  const result = await wrapRequest<TimelineSimulationRecord | undefined>(
    TIMELINE_SIMULATIONS_STORE,
    'readonly',
    (store) => store.get(systemId),
  );
  return result && isTimelineSimulationRecord(result) ? result : null;
}

export async function saveTimelineSimulation(
  record: TimelineSimulationRecord,
): Promise<void> {
  await idbPut(TIMELINE_SIMULATIONS_STORE, record);
}

export async function deleteTimelineSimulation(systemId: string): Promise<void> {
  await idbDelete(TIMELINE_SIMULATIONS_STORE, systemId);
}

export async function listTimelineSimulations(): Promise<
  TimelineSimulationRecord[]
> {
  const records = await idbGetAll<unknown>(TIMELINE_SIMULATIONS_STORE);
  return records
    .filter(isTimelineSimulationRecord)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function clearTimelineSimulations(): Promise<void> {
  await idbClear(TIMELINE_SIMULATIONS_STORE);
}

export async function getStorageEstimate(): Promise<{
  usage?: number;
  quota?: number;
} | null> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.estimate === 'function'
    ) {
      const estimate = await navigator.storage.estimate();
      return { usage: estimate.usage, quota: estimate.quota };
    }
  } catch {
    // Not available (or blocked); the UI handles a null estimate.
  }
  return null;
}

/* ----------------------------- history I/O ------------------------------ */

export interface HistoryExport {
  app: 'MAST-web';
  version: 2;
  exportedAt: string;
  systems: SavedSystemRecord[];
  snapshots: RunSnapshotRecord[];
}

export function buildHistoryExport(
  systems: SavedSystemRecord[],
  snapshots: RunSnapshotRecord[],
): HistoryExport {
  return {
    app: 'MAST-web',
    version: 2,
    exportedAt: new Date().toISOString(),
    systems,
    snapshots,
  };
}

function isLegacyRun(value: unknown): value is LegacyRunRecord {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<LegacyRunRecord>;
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

function isLegacyModel(value: unknown): value is LegacyModelRecord {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<LegacyModelRecord>;
  return (
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    typeof item.content === 'string'
  );
}

function normalizeImportedSystem(value: unknown): SavedSystemRecord | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Partial<SavedSystemRecord>;
  if (typeof item.name !== 'string' || typeof item.textContent !== 'string') {
    return null;
  }
  const source = item.source === 'visual' && item.visualModel ? 'visual' : 'text';
  const now = Date.now();
  return {
    id: isUuid(item.id) ? item.id : makeUuid(),
    name: item.name.trim() || 'model',
    source,
    textContent: item.textContent,
    visualModel: isVisualModelData(item.visualModel)
      ? item.visualModel
      : undefined,
    convertedFromVisual: item.convertedFromVisual === true,
    analysisConfig:
      item.analysisConfig !== undefined
        ? normalizeRunConfig(item.analysisConfig)
        : undefined,
    origin: typeof item.origin === 'string' ? item.origin : undefined,
    revision: typeof item.revision === 'number' && item.revision >= 1 ? item.revision : 1,
    createdAt: typeof item.createdAt === 'number' ? item.createdAt : now,
    updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : now,
  };
}

function normalizeImportedSnapshot(value: unknown): RunSnapshotRecord | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Partial<RunSnapshotRecord>;
  if (
    typeof item.systemContent !== 'string' ||
    typeof item.outcome !== 'object' ||
    item.outcome === null ||
    typeof item.outcome.stdout !== 'string'
  ) {
    return null;
  }
  const systemSource = item.systemSource === 'visual' ? 'visual' : 'text';
  return {
    schemaVersion: 2,
    id: isUuid(item.id) ? item.id : makeUuid(),
    createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
    systemId: typeof item.systemId === 'string' ? item.systemId : null,
    systemName:
      typeof item.systemName === 'string' && item.systemName.trim()
        ? item.systemName
        : 'model',
    systemContent: item.systemContent,
    systemSource,
    visualModel: isVisualModelData(item.visualModel)
      ? item.visualModel
      : undefined,
    runConfig: normalizeRunConfig(item.runConfig),
    engineVersion:
      typeof item.engineVersion === 'string' ? item.engineVersion : undefined,
    appVersion: typeof item.appVersion === 'string' ? item.appVersion : APP_VERSION,
    outcome: item.outcome,
    pinned: item.pinned === true,
    reason:
      item.reason === 'convert' || item.reason === 'manual'
        ? item.reason
        : 'analysis',
  };
}

export async function importHistoryPayload(payload: unknown): Promise<{
  systems: number;
  snapshots: number;
}> {
  if (!payload || typeof payload !== 'object') {
    throw new Error('The file does not contain a valid history.');
  }
  const data = payload as {
    version?: unknown;
    systems?: unknown;
    snapshots?: unknown;
    runs?: unknown;
    models?: unknown;
  };
  let incomingSystems: SavedSystemRecord[] = [];
  let incomingSnapshots: RunSnapshotRecord[] = [];

  if (Array.isArray(data.systems) || Array.isArray(data.snapshots)) {
    incomingSystems = (Array.isArray(data.systems) ? data.systems : [])
      .map(normalizeImportedSystem)
      .filter((item): item is SavedSystemRecord => item !== null);
    incomingSnapshots = (Array.isArray(data.snapshots) ? data.snapshots : [])
      .map(normalizeImportedSnapshot)
      .filter((item): item is RunSnapshotRecord => item !== null);
  } else if (Array.isArray(data.runs) || Array.isArray(data.models)) {
    const legacyRuns = (Array.isArray(data.runs) ? data.runs : []).filter(isLegacyRun);
    const legacyModels = (Array.isArray(data.models) ? data.models : []).filter(
      isLegacyModel,
    );
    const migrated = migrateV1Data(legacyModels, legacyRuns);
    incomingSystems = migrated.systems;
    incomingSnapshots = migrated.snapshots;
  }

  if (incomingSystems.length === 0 && incomingSnapshots.length === 0) {
    throw new Error('The file does not contain recognizable systems or snapshots.');
  }

  const existingSystems = await listSystems();
  const existingSnapshots = await listSnapshots();
  const systemsById = new Map(existingSystems.map((item) => [item.id, item]));
  for (const system of incomingSystems) systemsById.set(system.id, system);
  let systems = Array.from(systemsById.values()).sort(
    (a, b) => b.updatedAt - a.updatedAt,
  );
  if (systems.length > MAX_SYSTEMS) systems = systems.slice(0, MAX_SYSTEMS);

  const snapshotsById = new Map(existingSnapshots.map((item) => [item.id, item]));
  for (const snapshot of incomingSnapshots) snapshotsById.set(snapshot.id, snapshot);
  const snapshots = pruneSnapshots(Array.from(snapshotsById.values()));

  for (const system of systems) await idbPut(SYSTEMS_STORE, system);
  for (const item of existingSystems) {
    if (!systems.some((system) => system.id === item.id)) {
      await idbDelete(SYSTEMS_STORE, item.id);
    }
  }
  for (const snapshot of snapshots) await idbPut(SNAPSHOTS_STORE, snapshot);
  for (const item of existingSnapshots) {
    if (!snapshots.some((snapshot) => snapshot.id === item.id)) {
      await idbDelete(SNAPSHOTS_STORE, item.id);
    }
  }
  return { systems: incomingSystems.length, snapshots: incomingSnapshots.length };
}

/* ---------------------------- restore helpers --------------------------- */

export function uniqueCopyName(baseName: string, existingNames: Iterable<string>): string {
  const names = new Set(Array.from(existingNames, (name) => name.toLowerCase()));
  const base = `${baseName || 'model'} (copy)`;
  if (!names.has(base.toLowerCase())) return base;
  let index = 2;
  while (names.has(`${baseName} (copy ${index})`.toLowerCase())) index += 1;
  return `${baseName} (copy ${index})`;
}

/**
 * Builds a new saved-system copy from a snapshot. It does not read or write
 * preferences; restoring a snapshot must never overwrite global preferences.
 */
export function restoreSnapshotAsCopy(
  snapshot: RunSnapshotRecord,
  existingSystems: SavedSystemRecord[],
  now = Date.now(),
): SavedSystemRecord {
  const useVisual =
    snapshot.systemSource === 'visual' && isVisualModelData(snapshot.visualModel);
  return {
    id: makeUuid(),
    name: uniqueCopyName(
      snapshot.systemName,
      existingSystems.map((item) => item.name),
    ),
    source: useVisual ? 'visual' : 'text',
    textContent: snapshot.systemContent,
    visualModel: useVisual ? snapshot.visualModel : undefined,
    convertedFromVisual: false,
    analysisConfig: normalizeRunConfig(snapshot.runConfig),
    revision: 1,
    createdAt: now,
    updatedAt: now,
  };
}

export function restoredRunConfig(snapshot: RunSnapshotRecord): RunConfig {
  return normalizeRunConfig(snapshot.runConfig);
}
