import path from 'node:path';
import express, { Router } from 'express';

/**
 * Serves the built UI (`npm run build`) in place of Vite, for `launch-release.bat`. Mounted after the API routers.
 * Only a page navigation falls back to index.html: a missing script or an unknown API path stays a 404.
 */
export function createWebAppRouter(directory: string): Router {
  const router = Router();
  // The launcher compares it with the code's last change: an app left open keeps running the old code.
  const started = String(Date.now());
  router.use('/assets', express.static(path.join(directory, 'assets'), { immutable: true, maxAge: '1y' }));
  router.use(express.static(directory, { index: false }));
  router.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/') || !req.headers.accept?.includes('text/html')) {
      next();
      return;
    }
    // A cached page would ask for the previous build's scripts.
    res.sendFile('index.html', { root: directory, headers: { 'Cache-Control': 'no-cache', 'X-App-Started': started }, cacheControl: false });
  });
  return router;
}
