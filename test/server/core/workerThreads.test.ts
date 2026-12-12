import { describe, expect, it } from 'vitest';
import { runWorkerJob } from '../../../server/core/workerThreads.js';

function job(script: string) {
  const source = `import { parentPort, workerData } from 'node:worker_threads';
${script}`;
  return runWorkerJob<number>(new URL(`data:text/javascript,${encodeURIComponent(source)}`), 42, 'Example');
}

describe('CPU worker jobs', () => {
  it('ignores watch messages and takes the first reply even if the worker stays alive', async () => {
    await expect(job(`
      parentPort.postMessage({ 'watch:import': [] });
      parentPort.postMessage({ type: 'result', result: workerData });
      parentPort.postMessage({ type: 'error', message: 'too late' });
      setInterval(() => {}, 1000);
    `)).resolves.toBe(42);
  });

  it('propagates reported and uncaught failures', async () => {
    await expect(job("parentPort.postMessage({ type: 'error', message: 'invalid lap' })")).rejects.toThrow('invalid lap');
    await expect(job("throw new Error('decode failed')")).rejects.toThrow('decode failed');
  });

  it.each([0, 3])('rejects exit code %i without a reply', async code => {
    await expect(job(`process.exit(${code})`)).rejects.toThrow(`Example worker exited with code ${code} before returning a result`);
  });
});
