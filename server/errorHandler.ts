import type { NextFunction, Request, Response } from 'express';

/** The HTTP status an error carries itself (domain errors, `PeripheralError`, Express's 400 on a malformed body), else 500. */
function statusOf(error: unknown): number {
  const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined;
  return typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500;
}

/**
 * The API's one error answer, registered after every router: JSON `{ error }` with the error's own status, 500 when it has
 * none. Server faults (5xx) are logged. A response already streaming (the live event streams) is left to Express.
 */
export function errorHandler(error: unknown, _req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(error);
    return;
  }
  const status = statusOf(error);
  if (status >= 500) console.error('API request failed:', error);
  res.status(status).json({ error: error instanceof Error && error.message ? error.message : 'Request failed' });
}
