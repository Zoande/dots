import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createServer } from 'node:net';
async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const addr = s.address();
  if (!addr || typeof addr === 'string') throw Error('Missing port');
  const p = addr.port;
  await new Promise<void>((r) => s.close(() => r()));
  return p;
}
// Every QA run owns its temporary database, secret, processes and ports.
export async function testServer(prepare?: (directory: string) => Promise<void>, speed = 1) {
  const data = await mkdtemp(join(tmpdir(), 'dots-qa-')),
    port = await freePort(),
    auth = await freePort(),
    url = 'http://127.0.0.1:' + port;
  let child: ChildProcess;
  async function stop() {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill('SIGTERM');
      await exited;
    }
  }
  async function start() {
    child = spawn(process.execPath, ['--import', 'tsx', 'scripts/start.ts'], {
      env: {
        ...process.env,
        PORT: String(port),
        AUTH_PORT: String(auth),
        DATA_DIR: data,
        HOST: '127.0.0.1',
        SIM_SPEED: String(speed),
        WORLD_TIMEZONE: 'UTC',
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    for (let tries = 0; tries < 120; tries++) {
      if (child.exitCode !== null) throw Error('QA server exited');
      try {
        if ((await fetch(url + '/health')).ok && (await fetch(url + '/api/session')).ok) return;
      } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }
    throw Error('QA server did not start');
  }
  if (prepare) await prepare(data);
  await start();
  return {
    url,
    restart: async () => {
      await stop();
      await start();
    },
    close: async () => {
      await stop();
      await rm(data, { recursive: true, force: true });
    },
  };
}
