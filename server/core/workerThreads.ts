import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

// Shared by every worker client and the workers themselves; kept free of heavy imports so a
// small worker (the live shared memory reader) does not load the replay decoder with it.

/**
 * True when `message` is one our worker posted: an object whose `type` is one of `types`. Every worker
 * client reads its port through this. The port also carries messages that are not ours: under
 * `node --watch` (npm run dev), tsx posts { 'watch:import': [...] } for each module the worker loads.
 * Taken as an answer, that once failed every replay decode and lost every new session at startup.
 */
export function isWorkerMessage<T extends { type: string }>(message: unknown, types: ReadonlyArray<T['type']>): message is T {
  const type = (message as { type?: unknown } | null)?.type;
  return typeof type === 'string' && (types as ReadonlyArray<string>).includes(type);
}

/**
 * The path of a worker's .mjs bootstrap, `serverRelativePath` under server/. Next to the calling
 * module when it runs from a file; otherwise (bundled or transformed, as under the test runner)
 * found by walking up from the entry script and the working directory.
 */
export function findWorkerBootstrap(moduleUrl: string, serverRelativePath: string[]): string {
  const url = new URL(moduleUrl);
  const fileName = serverRelativePath[serverRelativePath.length - 1];
  if (url.protocol === 'file:') {
    return fileURLToPath(new URL(`./${fileName}`, url));
  }

  const startingDirectories = [path.dirname(path.resolve(process.argv[1] || '.')), process.cwd()];
  for (const startingDirectory of startingDirectories) {
    let directory = startingDirectory;
    while (true) {
      const candidate = path.join(directory, 'server', ...serverRelativePath);
      if (fs.existsSync(candidate)) return candidate;
      const parent = path.dirname(directory);
      if (parent === directory) break;
      directory = parent;
    }
  }

  throw new Error(`Unable to locate worker bootstrap ${fileName}`);
}

export type JobReply<T> =
  | { type: 'result'; result: T }
  | { type: 'error'; message: string };

/** CPU jobs finish at the first reply. Use runWorkerOnce when callers need native handles released. */
export function runWorkerJob<T>(workerPath: string | URL, workerData: unknown, name: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerPath, { workerData });
    let settled = false;
    const finish = (outcome: () => void) => {
      if (settled) return;
      settled = true;
      outcome();
      void worker.terminate();
    };
    worker.on('message', (message: unknown) => {
      if (!isWorkerMessage<JobReply<T>>(message, ['result', 'error'])) return;
      finish(() => message.type === 'result' ? resolve(message.result) : reject(new Error(message.message)));
    });
    worker.on('error', error => finish(() => reject(error instanceof Error ? error : new Error(String(error)))));
    worker.on('exit', code => finish(() => reject(new Error(`${name} worker exited with code ${code} before returning a result`))));
  });
}

export interface OneShotWorkerOptions {
  /** Ends the worker after this many milliseconds and rejects with `timeoutError()`. */
  timeoutMs: number;
  timeoutError: () => Error;
  /** The rejection when the worker exits without posting an answer. */
  missingError: (code: number) => Error;
  /** Aborting the signal ends the worker and rejects with `error()`. */
  abort?: { signal: AbortSignal; error: () => Error };
}

/**
 * Runs a worker that posts one answer of `types` and exits. Settles only once the worker has exited,
 * so its native handles (DuckDB on Windows, SQLite) are released before the caller moves on.
 */
export function runWorkerOnce<T extends { type: string }>(bootstrap: string, workerData: unknown,
  types: ReadonlyArray<T['type']>, options: OneShotWorkerOptions): Promise<T> {
  const { abort } = options;
  if (abort?.signal.aborted) return Promise.reject(abort.error());
  return new Promise((resolve, reject) => {
    const worker = new Worker(bootstrap, { workerData });
    let answer: T | null = null;
    let failure: Error | null = null;
    const end = (error: Error): void => { failure ??= error; void worker.terminate(); };
    const cancel = (): void => end(abort?.error() ?? new Error('Worker cancelled'));
    const timer = setTimeout(() => end(options.timeoutError()), options.timeoutMs);
    timer.unref();
    abort?.signal.addEventListener('abort', cancel, { once: true });
    worker.on('message', (message: unknown) => { if (isWorkerMessage<T>(message, types)) answer = message; });
    worker.on('error', error => { failure ??= error instanceof Error ? error : new Error(String(error)); });
    worker.on('exit', code => {
      clearTimeout(timer);
      abort?.signal.removeEventListener('abort', cancel);
      if (failure) reject(failure);
      else if (answer && code === 0) resolve(answer);
      else reject(options.missingError(code));
    });
  });
}
