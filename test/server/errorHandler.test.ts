import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorHandler } from '../../server/errorHandler.js';
import { ReplayUnavailableError } from '../../server/replay/replayServiceTypes.js';
import { PeripheralError } from '../../server/peripherals/peripheralHost.js';

function app(error: unknown) {
  return express()
    .use(express.json())
    .post('/api/echo', (req, res) => { res.json(req.body); })
    .get('/api/throw', () => { throw error; })
    .use(errorHandler);
}

describe('API error handler', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("answers JSON with the error's own status, and 500 with a log line when it has none", async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const missing = await request(app(new ReplayUnavailableError('Replay file and cached trajectory not found: x.Vcr'))).get('/api/throw');
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ error: 'Replay file and cached trajectory not found: x.Vcr' });

    const peripheral = await request(app(new PeripheralError('Wheel base did not answer.', 502))).get('/api/throw');
    expect(peripheral.status).toBe(502);
    expect(peripheral.body).toEqual({ error: 'Wheel base did not answer.' });

    const malformed = await request(app(null)).post('/api/echo').set('Content-Type', 'application/json').send('{"broken"');
    expect(malformed.status).toBe(400);
    expect(malformed.body).toHaveProperty('error');

    const fault = await request(app(new Error('database is locked'))).get('/api/throw');
    expect(fault.status).toBe(500);
    expect(fault.body).toEqual({ error: 'database is locked' });

    const odd = await request(app(Object.assign(new Error('not an HTTP status'), { status: 42 }))).get('/api/throw');
    expect(odd.status).toBe(500);

    expect(log).toHaveBeenCalledTimes(3);
    expect(log).toHaveBeenCalledWith('API request failed:', expect.objectContaining({ message: 'database is locked' }));
  });

  it('leaves a response that already started streaming to Express', () => {
    const error = new Error('stream broke');
    const res = { headersSent: true, status: vi.fn(), json: vi.fn() };
    const next = vi.fn();
    errorHandler(error, {} as express.Request, res as unknown as express.Response, next);
    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalled();
  });
});
