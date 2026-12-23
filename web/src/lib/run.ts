import type { RawRunResult } from './mastOutput';
import type { RunConfig, RunSnapshotRecord } from './storage';

/** Ephemeral run shown in the workspace results panel. */
export interface RunView {
  id: string;
  createdAt: number;
  modelName: string;
  modelContent: string;
  tool: string;
  options: string[];
  timeoutMs: number;
  kind: 'analysis' | 'validate';
  outcome: RawRunResult;
  systemId: string | null;
  systemSource?: 'visual' | 'text';
  runConfig?: RunConfig;
  snapshotId?: string;
}

export function snapshotToRunView(snapshot: RunSnapshotRecord): RunView {
  return {
    id: snapshot.id,
    createdAt: snapshot.createdAt,
    modelName: snapshot.systemName,
    modelContent: snapshot.systemContent,
    tool: snapshot.runConfig.tool,
    options: snapshot.runConfig.args,
    timeoutMs: snapshot.runConfig.timeoutMs,
    kind: 'analysis',
    outcome: snapshot.outcome,
    systemId: snapshot.systemId,
    systemSource: snapshot.systemSource,
    runConfig: snapshot.runConfig,
    snapshotId: snapshot.id,
  };
}
