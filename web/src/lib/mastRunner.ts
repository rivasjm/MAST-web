/**
 * Client for the MAST engine Web Worker. Manages the worker lifecycle,
 * cancellation, and the maximum execution time by terminating the worker.
 */
import type { RawRunResult } from './mastOutput';

interface RunResponse {
  type: 'result';
  id: number;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  error?: string;
  files?: Record<string, string>;
}

export interface RunnerRequest {
  model: string;
  tool: string;
  options: string[];
  timeoutMs: number;
}

interface PendingRun {
  id: number;
  resolve: (result: RawRunResult) => void;
  timer: ReturnType<typeof setTimeout> | null;
  startedAt: number;
}

export class MastRunner {
  private worker: Worker | null = null;
  private pending: PendingRun | null = null;
  private nextId = 1;

  private wasmUrl(): string {
    return new URL('mast_analysis.wasm', document.baseURI).href;
  }

  private createWorker(): Worker {
    const worker = new Worker(new URL('../worker/mast.worker.ts', import.meta.url), {
      type: 'module',
      name: 'mast-engine',
    });
    worker.onmessage = (event: MessageEvent<RunResponse>) => {
      const data = event.data;
      if (!data || data.type !== 'result') return;
      const pending = this.pending;
      if (!pending || pending.id !== data.id) return;
      if (pending.timer !== null) window.clearTimeout(pending.timer);
      this.pending = null;
      pending.resolve({
        exitCode: data.exitCode,
        stdout: data.stdout,
        stderr: data.stderr,
        durationMs: data.durationMs,
        error: data.error,
        failure: data.error ? 'crash' : undefined,
        files: data.files,
      });
    };
    worker.onerror = (event: ErrorEvent) => {
      const pending = this.pending;
      if (!pending) return;
      event.preventDefault?.();
      if (pending.timer !== null) window.clearTimeout(pending.timer);
      this.pending = null;
      this.destroyWorker();
      pending.resolve({
        exitCode: null,
        stdout: '',
        stderr: '',
        durationMs: performance.now() - pending.startedAt,
        error:
          event.message ||
          'The WebAssembly engine worker failed unexpectedly.',
        failure: 'crash',
      });
    };
    return worker;
  }

  private destroyWorker(): void {
    if (!this.worker) return;
    this.worker.onmessage = null;
    this.worker.onerror = null;
    this.worker.terminate();
    this.worker = null;
  }

  run(request: RunnerRequest): Promise<RawRunResult> {
    if (this.pending) {
      this.abortPending('cancelled', 'The previous run was cancelled.');
    }
    const worker = this.worker ?? (this.worker = this.createWorker());
    const id = this.nextId;
    this.nextId += 1;
    const startedAt = performance.now();

    return new Promise<RawRunResult>((resolve) => {
      const timer =
        request.timeoutMs > 0
          ? setTimeout(() => {
              if (!this.pending || this.pending.id !== id) return;
              const pending = this.pending;
              this.pending = null;
              this.destroyWorker();
              resolve({
                exitCode: null,
                stdout: '',
                stderr: '',
                durationMs: performance.now() - pending.startedAt,
                error: `The run exceeded the ${Math.round(
                  request.timeoutMs / 1000,
                )} s limit and the engine was stopped. Try a longer timeout or a lighter tool.`,
                failure: 'timeout',
              });
            }, request.timeoutMs)
          : null;

      this.pending = { id, resolve, timer, startedAt };
      worker.postMessage({
        type: 'run',
        id,
        wasmUrl: this.wasmUrl(),
        model: request.model,
        tool: request.tool,
        options: request.options,
      });
    });
  }

  cancel(): void {
    this.abortPending('cancelled', "The run was cancelled at the user's request.");
  }

  private abortPending(
    failure: 'cancelled',
    message: string,
  ): void {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    if (pending.timer !== null) window.clearTimeout(pending.timer);
    this.destroyWorker();
    pending.resolve({
      exitCode: null,
      stdout: '',
      stderr: '',
      durationMs: performance.now() - pending.startedAt,
      error: message,
      failure,
    });
  }

  dispose(): void {
    if (this.pending) {
      if (this.pending.timer !== null) window.clearTimeout(this.pending.timer);
      this.pending = null;
    }
    this.destroyWorker();
  }
}
