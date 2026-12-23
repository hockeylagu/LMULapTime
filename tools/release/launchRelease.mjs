import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const BUILD_INPUTS = ['src', 'shared', 'public', 'index.html', 'vite.config.ts', 'package-lock.json'];

/** Newest change under `target`; a folder's own time covers files deleted from it.
 * @param {string} target @returns {number}
 */
function newestChange(target) {
  const stats = fs.statSync(target, { throwIfNoEntry: false });
  if (!stats) return 0;
  if (!stats.isDirectory()) return stats.mtimeMs;
  return fs.readdirSync(target, { withFileTypes: true }).reduce((newest, entry) => {
    const child = path.join(target, entry.name);
    return Math.max(newest, entry.isDirectory() ? newestChange(child) : fs.statSync(child).mtimeMs);
  }, stats.mtimeMs);
}

/** True when the built UI is missing or older than anything it is built from.
 * @param {string} root @returns {boolean}
 */
export function isBuildStale(root) {
  const built = fs.statSync(path.join(root, 'dist', 'index.html'), { throwIfNoEntry: false });
  return !built || BUILD_INPUTS.some(input => newestChange(path.join(root, input)) > built.mtimeMs);
}

/** When the code last changed, UI or server. The database and recordings the app writes under server/ are not code.
 * @param {string} root @returns {number}
 */
export function lastCodeChange(root) {
  const server = path.join(root, 'server');
  const serverCode = fs.readdirSync(server)
    .filter(name => !name.startsWith('lmu_cache.db') && name !== 'live-captures')
    .map(name => path.join(server, name));
  return Math.max(...[...BUILD_INPUTS.map(input => path.join(root, input)), ...serverCode].map(newestChange));
}

/** Says which code this start runs: the last commit, and how many files are changed since. */
async function printVersion() {
  const git = promisify(execFile);
  try {
    const [commit, changes] = await Promise.all([
      git('git', ['log', '-1', '--format=%h %s (%cr)']),
      git('git', ['status', '--porcelain']),
    ]);
    const files = changes.stdout.split('\n').filter(Boolean).length;
    console.log(`Code: ${commit.stdout.trim()}${files ? `, plus ${files} files not committed` : ''}`);
  } catch { /* A copy without git still starts. */ }
}

/** @param {string[]} args @param {NodeJS.ProcessEnv} [env] */
function runNode(args, env = process.env) {
  const child = spawn(process.execPath, args, { stdio: 'inherit', env });
  /** @type {Promise<number>} */
  const exit = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', code => { resolve(code ?? 1); });
  });
  return exit;
}

/** The answer, or null when there is none or it is an error.
 * @param {string} url @returns {Promise<Response | null>}
 */
async function answer(url) {
  try {
    const response = await fetch(url, { headers: { accept: 'text/html' }, signal: AbortSignal.timeout(2000) });
    return response.ok ? response : null;
  } catch {
    return null;
  }
}

/** @param {string} url */
function openBrowser(url) {
  spawn('cmd.exe', ['/c', 'start', '', url], { stdio: 'ignore', windowsHide: true })
    .once('error', () => { console.log(`Open ${url} in your browser.`); });
}

async function launch() {
  const root = process.cwd();
  // The same address as dev: the browser keeps view settings and telemetry presets per address.
  const page = `http://localhost:${Number(process.env.LMU_UI_PORT) || 5173}/`;
  const status = `http://127.0.0.1:${Number(process.env.PORT) || 3001}/api/status`;

  // Two servers would both write the database and record the same live session.
  if (await answer(status)) {
    const open = await answer(page);
    if (!open) {
      console.error(`A server without the UI already runs (${status}). Stop it, then start the app again.`);
      return 1;
    }
    // Dev has no such header: it reloads each change itself.
    const started = Number(open.headers.get('x-app-started'));
    if (started && lastCodeChange(root) > started) {
      console.log('The app is already open, but it runs OLDER code: the code changed since it started.');
      console.log('For the latest: right-click its tray icon, choose Exit, then start it again.');
      const prompt = createInterface({ input: process.stdin, output: process.stdout });
      await prompt.question('Or press Enter to open the older one. ');
      prompt.close();
    } else {
      console.log('The app is already open with the latest code (or in dev mode): opening it.');
    }
    openBrowser(page);
    return 0;
  }

  const version = printVersion();
  if (isBuildStale(root)) {
    console.log('The app changed since its last build: building it.');
    const vite = path.join(path.dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin', 'vite.js');
    const code = await runNode([vite, 'build', '--logLevel', 'warn']);
    if (code !== 0) return code;
  }
  await version;

  const stopped = new AbortController();
  // Ctrl+C reaches the server too: stay until it has flushed its live capture.
  process.on('SIGINT', () => {});
  const exit = runNode(['--import', 'tsx', '--env-file-if-exists=.env.local', 'server/index.ts'],
    { ...process.env, LMU_SERVE_UI: '1' }).finally(() => { stopped.abort(); });
  void (async () => {
    while (!stopped.signal.aborted && !await answer(page)) await new Promise(resolve => { setTimeout(resolve, 50); });
    if (!stopped.signal.aborted) openBrowser(page);
  })();
  return exit;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  launch().then(code => { process.exitCode = code; }).catch(error => {
    console.error('The app could not start:', error);
    process.exitCode = 1;
  });
}
