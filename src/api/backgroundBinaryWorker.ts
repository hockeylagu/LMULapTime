import { fetchBinary } from './apiClient.js';

/** Worker side of `fetchBinaryInBackground`: reads one file per request and hands its bytes over without copying them. */
interface Request { id: number; url?: string }
const scope = self as unknown as {
  addEventListener(type: 'message', listener: (event: MessageEvent<Request>) => void): void;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};
const requests = new Map<number, AbortController>();

scope.addEventListener('message', ({ data: { id, url } }) => {
  if (url === undefined) { requests.get(id)?.abort(); return; }
  const controller = new AbortController();
  requests.set(id, controller);
  void fetchBinary(url, {signal: controller.signal}).then(
    bytes => { if (!controller.signal.aborted) scope.postMessage({ id, bytes }, [bytes]); },
    (error: unknown) => { if (!controller.signal.aborted) scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) }); },
  ).finally(() => { requests.delete(id); });
});
