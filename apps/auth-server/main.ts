import { createServer } from 'node:http';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AuthStore } from './store';
import { RateLimiter } from './rate-limit';
import { authPort, dataDir, ticketSecret } from '../server/config';
import { json, body } from '../server/http';
import { signGameTicket } from '../../packages/protocol/ticket';
const store = new AuthStore(join(dataDir, 'accounts.sqlite')),
  limiter = new RateLimiter(40, 60_000),
  secret = ticketSecret();
const credentials = z.object({
  username: z.string().min(3).max(32),
  password: z.string().min(8).max(256),
});
const cookie = (token: string, age: number) =>
  'dots_session=' +
  token +
  '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' +
  age +
  (process.env.PUBLIC_ORIGIN?.startsWith('https://') ? '; Secure' : '');
createServer(async (req, res) => {
  try {
    const token = req.headers.cookie
      ?.split(/;\s*/)
      .find((x) => x.startsWith('dots_session='))
      ?.slice(13);
    if (req.method === 'GET' && req.url === '/api/session') {
      const a = store.sessionAccount(token);
      return json(res, 200, { username: a?.username ?? null });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Use POST' });
    if (req.url === '/api/login' || req.url === '/api/register') {
      if (!limiter.consume(String(req.headers['x-dots-peer'] ?? req.socket.remoteAddress)))
        return json(res, 429, { error: 'Too many attempts. Try again in a minute.' });
      const { username, password } = credentials.parse(await body(req));
      const a =
        req.url === '/api/register'
          ? await store.register(username, password)
          : await store.authenticate(username, password);
      if (!a) return json(res, 401, { error: 'Username or password is incorrect' });
      const age = 30 * 86400,
        session = store.createSession(a.id, age * 1000);
      store.revoke(token);
      res.setHeader('set-cookie', cookie(session.token, age));
      return json(res, 200, { username: a.username });
    }
    if (req.url === '/api/logout') {
      store.revoke(token);
      res.setHeader('set-cookie', cookie('', 0));
      return json(res, 200, { ok: true });
    }
    if (req.url === '/api/ticket') {
      const a = store.sessionAccount(token);
      if (!a) return json(res, 401, { error: 'Sign in to enter the world' });
      return json(res, 200, {
        ticket: signGameTicket(
          {
            account: a.id,
            nonce: randomUUID(),
            audience: 'game-server',
            protocolVersion: 1,
            expiresAt: Date.now() + 30_000,
          },
          secret,
        ),
      });
    }
    json(res, 404, { error: 'Unknown endpoint' });
  } catch (e) {
    json(res, 400, {
      error:
        e instanceof z.ZodError
          ? 'Check your username and password length'
          : e instanceof Error
            ? e.message
            : 'Invalid request',
    });
  }
}).listen(authPort, '127.0.0.1', () => console.log('Account service ready on ' + authPort));
setInterval(() => {
  limiter.cleanup();
  store.cleanup();
}, 60_000).unref();
