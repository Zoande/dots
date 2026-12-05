import type { IncomingMessage, ServerResponse } from 'node:http';
export function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(JSON.stringify(value));
}
export function originOK(req: IncomingMessage) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return process.env.PUBLIC_ORIGIN
      ? origin === process.env.PUBLIC_ORIGIN
      : new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}
