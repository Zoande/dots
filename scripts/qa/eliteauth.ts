import assert from 'node:assert/strict';
import { createHash, randomBytes, scryptSync } from 'node:crypto';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright-core';
import type { BrowserContext, WebSocket } from 'playwright-core';
import { Runtime } from '../../apps/game-server/runtime';
import { WorldStore } from '../../apps/game-server/persistence';
import { claim } from '../../packages/game-core/territory';
import type { Packet } from '../../packages/protocol';
import { diskAtlas } from '../world/load';
import { testServer } from './server';

const username = 'Legacy Commander';
const password = 'synthetic-fixture!';
const legacyId = 'ea534da6-db84-4536-af1c-c2f943c6bb68';
const obsoleteToken = randomBytes(32).toString('base64url');
const legacyCountry = 2;
const atlas = await diskAtlas();
const server = await testServer(async (directory) => {
  const db = new DatabaseSync(join(directory, 'accounts.sqlite'));
  try {
    db.exec(`
      CREATE TABLE accounts (
        id TEXT PRIMARY KEY, username TEXT NOT NULL, normalized_username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL, password_salt TEXT NOT NULL, created_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id),
        expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL
      ) STRICT;
    `);
    const salt = randomBytes(16).toString('base64url');
    db.prepare('INSERT INTO accounts VALUES (?,?,?,?,?,?)').run(
      legacyId,
      username,
      username.toLowerCase(),
      scryptSync(password, salt, 64).toString('base64url'),
      salt,
      Date.now(),
    );
    db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run(
      createHash('sha256').update(obsoleteToken).digest('base64url'),
      legacyId,
      Date.now() + 86_400_000,
      Date.now(),
    );
  } finally {
    db.close();
  }
  const world = new WorldStore(join(directory, 'world.sqlite'));
  try {
    const runtime = new Runtime(atlas, world, Date.now(), 1);
    claim(atlas, runtime.game, legacyId, legacyCountry);
    world.save(runtime.checkpoint);
  } finally {
    world.close();
  }
});

let browser;
try {
  const internal = await fetch(server.url + '/internal/eliteauth/game-session', {
    method: 'POST',
  });
  assert.equal(internal.status, 404);
  console.log('The public gateway returns 404 for the private session authority route.');
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const expiredLegacy = await fetch(server.url + '/api/session', {
    headers: { cookie: 'dots_session=' + obsoleteToken },
  });
  assert.deepEqual(await expiredLegacy.json(), { username: null });

  const player = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await player.newPage();
  const baselines: Extract<Packet, { type: 'baseline' }>[] = [];
  let gameSocket: WebSocket | undefined;
  page.on('websocket', (socket) => {
    if (new URL(socket.url()).pathname === '/play') gameSocket = socket;
    socket.on('framereceived', ({ payload }) => {
      const packet = JSON.parse(String(payload)) as Packet;
      if (packet.type === 'baseline') baselines.push(packet);
    });
  });
  await page.goto(server.url + '/?renderer=canvas');
  await page.locator('#enter:enabled').waitFor();
  await page.locator('#account').click();
  await page.locator('#username').fill(username.toUpperCase());
  await page.locator('#password').fill(password);
  const login = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/login',
  );
  await page.locator('#auth button').click();
  const loginResponse = await login;
  assert.equal(loginResponse.status(), 200);
  assert.deepEqual(await loginResponse.json(), { username });
  assert.match(
    (await loginResponse.headerValue('set-cookie'))!,
    /HttpOnly; SameSite=Strict; Path=\/; Max-Age=2592000$/,
  );
  await page.locator('#stage.playing').waitFor();
  assert.equal(baselines.at(-1)?.country, legacyCountry);
  console.log(
    'Legacy account retained its Dots seat through the existing case-insensitive login UI.',
  );

  await server.restart();
  await page.reload();
  await page.locator('#stage.playing').waitFor();
  const session = async (context: BrowserContext) =>
    (await context.request.get(server.url + '/api/session')).json();
  assert.deepEqual(await session(player), { username });

  const newcomer = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const newPage = await newcomer.newPage();
  await newPage.goto(server.url + '/?renderer=canvas');
  await newPage.locator('#enter:enabled').waitFor();
  await newPage.locator('#enter').click();
  await newPage.locator('#username').fill('New Fixture');
  await newPage.locator('#password').fill('longletters');
  const register = newPage.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/register',
  );
  await newPage.locator('#auth button').click();
  const registerResponse = await register;
  assert.equal(registerResponse.status(), 200);
  assert.deepEqual(await registerResponse.json(), { username: 'New Fixture' });
  await newPage.locator('#stage.playing').waitFor();

  assert.ok(gameSocket);
  const disconnected = gameSocket.waitForEvent('close', { timeout: 6000 });
  const logout = await player.request.post(server.url + '/api/logout', {
    headers: { origin: server.url },
  });
  assert.deepEqual(await logout.json(), { ok: true });
  assert.match(logout.headers()['set-cookie'], /Max-Age=0$/);
  assert.deepEqual(await session(player), { username: null });
  assert.deepEqual(await session(newcomer), { username: 'New Fixture' });
  await disconnected;
  console.log('The active game socket closed after browser logout.');
  console.log(
    'Native signup, fixed-cookie session continuity across restart, and current-session logout passed.',
  );
} finally {
  await browser?.close();
  await server.close();
}
