import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWebAppRouter } from '../../../server/routes/webAppRoutes.js';

describe('built UI', () => {
  let directory: string;
  const app = express();

  beforeAll(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lmu-web-app-'));
    fs.mkdirSync(path.join(directory, 'assets'));
    fs.writeFileSync(path.join(directory, 'index.html'), '<title>app</title>');
    fs.writeFileSync(path.join(directory, 'assets', 'page-abc.js'), 'export {};');
    app.use(createWebAppRouter(directory));
  });
  afterAll(() => { fs.rmSync(directory, { recursive: true }); });

  it.each(['/', '/dashboard', '/session/2026_12_01-R1.xml'])('answers the page for %s and has the browser check it again', async url => {
    const response = await request(app).get(url).set('Accept', 'text/html');
    expect(response.status).toBe(200);
    expect(response.text).toContain('<title>app</title>');
    expect(response.headers['cache-control']).toBe('no-cache');
    expect(Number(response.headers['x-app-started'])).toBeGreaterThan(0);
  });

  it('lets the browser keep the hashed scripts', async () => {
    const response = await request(app).get('/assets/page-abc.js');
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toContain('immutable');
  });

  it('answers 404, not the page, for a missing script or API path', async () => {
    expect((await request(app).get('/assets/old-build.js')).status).toBe(404);
    expect((await request(app).get('/api/unknown').set('Accept', 'text/html')).status).toBe(404);
  });
});
