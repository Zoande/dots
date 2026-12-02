import type { IncomingMessage, ServerResponse } from 'node:http';
export function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(JSON.stringify(value));
}
export async function body(req: IncomingMessage) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw Error('Expected JSON');
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > 4096) throw Error('Request too large');
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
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
