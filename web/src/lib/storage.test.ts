import { describe, expect, it } from 'vitest';
import {
  computeResultsHash,
  hashContent,
  hashRunConfig,
  isQuotaError,
  isUuid,
  makeUuid,
  migrateLegacyDraft,
  migrateV1Data,
  normalizeLegacySource,
  normalizeRunConfig,
  pruneSnapshots,
  restoreSnapshotAsCopy,
  restoredRunConfig,
  uniqueCopyName,
  type LegacyModelRecord,
  type LegacyRunRecord,
  type RunConfig,
  type RunSnapshotRecord,
  type SavedSystemRecord,
} from './storage';
import { createDefaultVisualModel } from './mastModel';

const outcome = {
  exitCode: 0,
  stdout: 'Final analysis status: DONE\n',
  stderr: '',
  durationMs: 12,
};

const runConfig: RunConfig = {
  tool: 'holistic',
  options: {
    verbose: false,
    slacks: true,
    ceilings: true,
    assign: true,
    technique: 'pd',
    operationSlack: '',
    local: false,
    forceGlobal: false,
    scaleVd: '',
    stopFactor: '',
  },
  timeoutMs: 30000,
  args: ['-c', '-s', '-p', '-t', 'pd', '-d', 'assigned_model.txt'],
};

function makeSnapshot(overrides: Partial<RunSnapshotRecord> = {}): RunSnapshotRecord {
  return {
    schemaVersion: 2,
    id: makeUuid(),
    createdAt: 1000,
    systemId: null,
    systemName: 'demo',
    systemContent: 'Model ( Model_Name => demo);',
    systemSource: 'text',
    runConfig,
    appVersion: '0.2.0',
    outcome,
    pinned: false,
    ...overrides,
  };
}

describe('storage v2 identifiers and hashes', () => {
  it('generates RFC 4122 UUIDs', () => {
    const ids = new Set(Array.from({ length: 20 }, () => makeUuid()));
    expect(ids.size).toBe(20);
    for (const id of ids) {
      expect(isUuid(id)).toBe(true);
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
  });

  it('hashes content and run configuration deterministically', () => {
    expect(hashContent('same')).toBe(hashContent('same'));
    expect(hashContent('aaaa')).not.toBe(hashContent('bbbb'));
    expect(hashRunConfig(runConfig)).toBe(hashRunConfig({ ...runConfig }));
    expect(
      computeResultsHash('model', runConfig),
    ).not.toBe(
      computeResultsHash('model', {
        ...runConfig,
        options: { ...runConfig.options, technique: 'npd' },
      }),
    );
    expect(computeResultsHash('model', runConfig)).not.toBe(
      computeResultsHash('model2', runConfig),
    );
  });

  it('normalizes configs and enforces assignment implies ceilings', () => {
    const normalized = normalizeRunConfig({
      tool: 'nope',
      timeoutMs: 123,
      options: {
        assign: true,
        ceilings: false,
        slacks: true,
        technique: 'ud',
        local: true,
        forceGlobal: true,
        scaleVd: '2',
        stopFactor: '5',
      },
      args: ['-p'],
    });
    expect(normalized.tool).toBe('default');
    expect(normalized.timeoutMs).toBe(30000);
    expect(normalized.options.ceilings).toBe(true);
    expect(normalized.options.assign).toBe(true);
    expect(normalized.options).toMatchObject({
      local: true,
      forceGlobal: true,
      scaleVd: '2',
      stopFactor: '5',
    });
    const invalidAdvanced = normalizeRunConfig({
      tool: 'default',
      timeoutMs: 30000,
      options: { scaleVd: '0', stopFactor: 'abc' },
      args: [],
    });
    expect(invalidAdvanced.options.scaleVd).toBe('');
    expect(invalidAdvanced.options.stopFactor).toBe('');
    expect(
      normalizeRunConfig({
        tool: 'default',
        timeoutMs: 0,
        options: { assign: false, ceilings: false, slacks: false, verbose: false, technique: 'default' },
        args: [],
      }).timeoutMs,
    ).toBe(0);
  });
});

describe('storage v1 to v2 migration', () => {
  it('maps legacy Spanish enum values', () => {
    expect(normalizeLegacySource('texto')).toBe('text');
    expect(normalizeLegacySource('ejemplo')).toBe('example');
    expect(normalizeLegacySource('historial')).toBe('history');
    expect(normalizeLegacySource('visual')).toBe('visual');
  });

  it('migrates legacy models to UUID systems and runs to immutable snapshots', () => {
    const models: LegacyModelRecord[] = [
      { id: 'model:demo', name: 'demo', content: 'Model ( Model_Name => demo);', source: 'ejemplo', createdAt: 10, updatedAt: 20 },
    ];
    const runs: LegacyRunRecord[] = [
      {
        id: 'run-1',
        createdAt: 30,
        modelName: 'demo',
        modelContent: 'Model ( Model_Name => demo);',
        tool: 'holistic',
        options: ['-c', '-s', '-p', '-t', 'npd', '-d', 'assigned_model.txt'],
        timeoutMs: 60000,
        kind: 'analysis',
        outcome,
      },
    ];
    const migrated = migrateV1Data(models, runs);
    expect(migrated.systems).toHaveLength(1);
    const system = migrated.systems[0];
    expect(isUuid(system.id)).toBe(true);
    expect(system.id).not.toBe('model:demo');
    expect(system.name).toBe('demo');
    expect(system.source).toBe('text');
    expect(system.textContent).toContain('Model_Name');
    expect(system.revision).toBe(1);

    expect(migrated.snapshots).toHaveLength(1);
    const snapshot = migrated.snapshots[0];
    expect(isUuid(snapshot.id)).toBe(true);
    expect(snapshot.schemaVersion).toBe(2);
    expect(snapshot.systemId).toBe(system.id);
    expect(snapshot.systemName).toBe('demo');
    expect(snapshot.createdAt).toBe(30);
    expect(snapshot.runConfig.tool).toBe('holistic');
    expect(snapshot.runConfig.options).toMatchObject({
      assign: true,
      slacks: true,
      ceilings: true,
      technique: 'npd',
    });
    expect(snapshot.runConfig.timeoutMs).toBe(60000);
    expect(snapshot.outcome.stdout).toContain('DONE');
    expect(snapshot.reason).toBe('analysis');
  });

  it('migrates legacy drafts with Spanish tabs/views', () => {
    const legacy = {
      tab: 'texto',
      view: 'historial',
      modelName: 'e1',
      textContent: 'Model ( Model_Name => e1);',
      visualModel: createDefaultVisualModel(),
    };
    const draft = migrateLegacyDraft(legacy);
    expect(draft).not.toBeNull();
    expect(draft?.version).toBe(2);
    expect(draft?.view).toBe('history');
    expect(draft?.editorTab).toBe('text');
    const systemDraft = draft ? draft.drafts[draft.activeKey] : null;
    expect(systemDraft).toMatchObject({
      name: 'e1',
      source: 'text',
      textContent: 'Model ( Model_Name => e1);',
      convertedFromVisual: false,
    });
    expect(systemDraft?.runConfig.tool).toBe('default');
  });

  it('keeps legacy visual draft state as visual source', () => {
    const draft = migrateLegacyDraft({
      tab: 'visual',
      view: 'editor',
      modelName: 'visual',
      textContent: '',
      visualModel: createDefaultVisualModel(),
    });
    expect(draft?.view).toBe('workspace');
    expect(draft?.editorTab).toBe('visual');
    expect(draft?.drafts[draft.activeKey].source).toBe('visual');
  });
});

describe('snapshot limits, restore, and comparison semantics', () => {
  it('prunes oldest unpinned snapshots first and enforces the limit', () => {
    const snapshots = Array.from({ length: 5 }, (_, index) =>
      makeSnapshot({
        id: makeUuid(),
        createdAt: index + 1,
        pinned: index === 0, // the oldest is pinned
      }),
    );
    const pruned = pruneSnapshots(snapshots, 3);
    expect(pruned).toHaveLength(3);
    // oldest pinned stays; oldest unpinned (2 and 3) are removed
    expect(pruned.map((item) => item.createdAt).sort()).toEqual([1, 4, 5]);
  });

  it('restores a snapshot as a new copy without touching global preferences', () => {
    const visualModel = createDefaultVisualModel();
    const snapshot = makeSnapshot({
      systemName: 'demo',
      systemSource: 'visual',
      systemContent: 'generated text',
      visualModel,
    });
    const existing: SavedSystemRecord[] = [
      {
        id: makeUuid(),
        name: 'demo (copy)',
        source: 'text',
        textContent: '',
        revision: 3,
        createdAt: 1,
        updatedAt: 1,
      },
    ];
    const restored = restoreSnapshotAsCopy(snapshot, existing, 5000);
    expect(isUuid(restored.id)).toBe(true);
    expect(restored.id).not.toBe(existing[0].id);
    expect(restored.name).toBe('demo (copy 2)');
    expect(restored.source).toBe('visual');
    expect(restored.textContent).toBe('generated text');
    expect(restored.visualModel).toEqual(visualModel);
    expect(restored.revision).toBe(1);
    expect(restored.createdAt).toBe(5000);
    expect(snapshot.id).not.toBe(restored.id);
    expect(restoredRunConfig(snapshot)).toEqual(runConfig);
    expect(restoredRunConfig(snapshot)).not.toBe(snapshot.runConfig);
    expect(restored.analysisConfig).toEqual(runConfig);
    expect(uniqueCopyName('demo', ['demo'])).toBe('demo (copy)');
    expect(uniqueCopyName('demo', ['demo', 'demo (copy)'])).toBe('demo (copy 2)');
  });

  it('recognizes quota errors', () => {
    expect(isQuotaError({ name: 'QuotaExceededError' })).toBe(true);
    expect(isQuotaError({ code: 22 })).toBe(true);
    expect(isQuotaError(new Error('disk quota exceeded'))).toBe(true);
    expect(isQuotaError(new Error('other'))).toBe(false);
    expect(isQuotaError(null)).toBe(false);
  });
});
