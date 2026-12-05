import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createGameSessionEndpoint } from '@elitedevs-org/auth/game-ticket';
import { createAuthHttpHandler } from '@elitedevs-org/auth/http';
import { z } from 'zod';
import { authPort, dataDir, gameAuthoritySecret, port } from '../server/config';
import { json } from '../server/http';
import { ticketApplication, worldTickets } from '../server/game-auth';
import { openDotsAuth } from './auth';

const { auth, close } = openDotsAuth(dataDir);
const manifest = JSON.parse(
  await readFile(new URL('../../public/world/manifest.json', import.meta.url), 'utf8'),
) as { id: string };
if (!/^[a-f0-9]{64}$/.test(manifest.id)) throw new Error('Invalid world identity');
const tickets = worldTickets(manifest.id);
const checkGameSession = createGameSessionEndpoint({
  application: ticketApplication,
  secret: gameAuthoritySecret(),
  isSessionActive: auth.isGameSessionActive,
});
const publicOrigin = process.env.PUBLIC_ORIGIN;
const publicHost = publicOrigin ? new URL(publicOrigin).host : undefined;
const credentials = z.object({
  username: z.string().min(3).max(32),
  password: z.string().min(8).max(256),
});

const handle = createAuthHttpHandler({
  auth,
  allowedOrigins: publicOrigin
    ? [publicOrigin]
    : [`http://127.0.0.1:${port}`, `http://localhost:${port}`],
  cookie: {
    name: 'dots_session',
    secure: !!publicOrigin?.startsWith('https://'),
    sameSite: 'Strict',
  },
  allowMissingOrigin: true,
  ...(publicOrigin?.startsWith('https://') && {
    // Only the local gateway may relay a request for the configured TLS origin.
    identifyServingOrigin: (request: import('node:http').IncomingMessage) =>
      request.socket.remoteAddress === '127.0.0.1' && request.headers.host === publicHost
        ? publicOrigin
        : undefined,
  }),
  routes: {
    register: '/api/register',
    login: '/api/login',
    logout: '/api/logout',
    session: '/api/session',
    password: false,
  },
  formatAccount: (account) => ({ username: account?.username ?? null }),
  registerStatus: 200,
  validateCredentials: (input) => credentials.safeParse(input).success,
  rateLimit: { peer: { limit: 40, windowMs: 60_000 }, account: null, global: null },
  // The local gateway overwrites this header with its own socket's peer.
  identifyPeer: (request) => {
    const forwarded = request.headers['x-dots-peer'];
    return request.socket.remoteAddress === '127.0.0.1' && typeof forwarded === 'string'
      ? forwarded
      : (request.socket.remoteAddress ?? 'local');
  },
  messages: {
    input: 'Check your username and password length',
    invalid_username: 'Username must be 3–32 characters.',
    invalid_password: 'Password must be 8–256 characters.',
    username_taken: 'Username is already registered.',
    credentials: 'Username or password is incorrect',
    method: 'Use POST',
    rate: 'Too many attempts. Try again in a minute.',
  },
  extra: {
    '/api/ticket': {
      unauthenticated: 'Sign in to enter the world',
      run: (_account, authority) => ({ ticket: tickets.issue(authority) }),
    },
  },
});

const server = createServer(async (request, response) => {
  if ((await checkGameSession(request, response)) || (await handle(request, response))) return;
  if (request.method !== 'POST') json(response, 405, { error: 'Use POST' });
  else json(response, 404, { error: 'Unknown endpoint' });
}).listen(authPort, '127.0.0.1', () => console.log('Account service ready on ' + authPort));

const timer = setInterval(async () => {
  try {
    await auth.cleanup();
  } catch {
    console.error('Could not clean up Dots sessions');
  }
}, 60_000).unref();
let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  clearInterval(timer);
  server.close(close);
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
