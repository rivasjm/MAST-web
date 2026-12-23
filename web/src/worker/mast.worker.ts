/// <reference lib="webworker" />
/**
 * Web Worker that runs mast_analysis.wasm with @bjorn3/browser_wasi_shim and
 * an in-memory virtual filesystem. It does not use Node APIs.
 */
import {
  ConsoleStdout,
  File,
  OpenFile,
  PreopenDirectory,
  WASI,
} from '@bjorn3/browser_wasi_shim';

interface RunRequest {
  type: 'run';
  id: number;
  wasmUrl: string;
  model: string;
  tool: string;
  options: string[];
}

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

const ctx = self as unknown as {
  onmessage: ((event: MessageEvent<RunRequest>) => void) | null;
  postMessage: (message: RunResponse) => void;
};

let compiledModule: WebAssembly.Module | null = null;
let compiledUrl = '';

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.byteLength;
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

async function loadModule(wasmUrl: string): Promise<WebAssembly.Module> {
  if (compiledModule && compiledUrl === wasmUrl) return compiledModule;
  let response: Response;
  try {
    response = await fetch(wasmUrl);
  } catch (error) {
    throw new Error(
      `Could not download the WebAssembly engine (${wasmUrl}): ${
        error instanceof Error ? error.message : String(error)
      }. Check that mast_analysis.wasm has been built and published.`,
    );
  }
  if (!response.ok) {
    throw new Error(
      `Could not load the WebAssembly engine (${response.status} ${response.statusText}) from ${wasmUrl}. Run scripts/build-wasm.sh or check the deployment.`,
    );
  }
  const bytes = await response.arrayBuffer();
  compiledModule = await WebAssembly.compile(bytes);
  compiledUrl = wasmUrl;
  return compiledModule;
}

async function runMast(request: RunRequest): Promise<RunResponse> {
  const started = performance.now();
  try {
    const module = await loadModule(request.wasmUrl);
    const encoder = new TextEncoder();
    const outChunks: Uint8Array[] = [];
    const errChunks: Uint8Array[] = [];

    const virtualRoot = new PreopenDirectory(
      '.',
      new Map([['model.txt', new File(encoder.encode(request.model))]]),
    );
    const fds = [
      new OpenFile(new File([])),
      new ConsoleStdout((buffer: Uint8Array) => {
        outChunks.push(Uint8Array.from(buffer));
      }),
      new ConsoleStdout((buffer: Uint8Array) => {
        errChunks.push(Uint8Array.from(buffer));
      }),
      virtualRoot,
    ];

    const args = [
      'mast_analysis.wasm',
      request.tool,
      ...request.options,
      'model.txt',
    ];
    const wasi = new WASI(args, ['TZ=CET'], fds, { debug: false });
    const instance = await WebAssembly.instantiate(module, {
      wasi_snapshot_preview1: wasi.wasiImport,
    });

    let exitCode: number | null = 0;
    let runtimeError: string | undefined;
    try {
      exitCode = wasi.start(
        instance as unknown as {
          exports: { memory: WebAssembly.Memory; _start: () => unknown };
        },
      );
    } catch (error) {
      runtimeError =
        error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      exitCode = null;
    }

    const decoder = new TextDecoder('utf-8');
    const stdout = decoder.decode(concatChunks(outChunks));
    const stderr = decoder.decode(concatChunks(errChunks));

    const files: Record<string, string> = {};
    for (const [name, entry] of virtualRoot.dir.contents.entries()) {
      if (name === 'model.txt') continue;
      if (entry instanceof File) {
        files[name] = decoder.decode(entry.data);
      }
    }

    return {
      type: 'result',
      id: request.id,
      exitCode,
      stdout,
      stderr,
      durationMs: performance.now() - started,
      error: runtimeError,
      files,
    };
  } catch (error) {
    return {
      type: 'result',
      id: request.id,
      exitCode: null,
      stdout: '',
      stderr: '',
      durationMs: performance.now() - started,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

ctx.onmessage = (event: MessageEvent<RunRequest>) => {
  const request = event.data;
  if (!request || request.type !== 'run') return;
  void runMast(request).then((response) => {
    ctx.postMessage(response);
  });
};
