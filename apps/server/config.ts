import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { randomBytes } from 'node:crypto';
export const dataDir = resolve(process.env.DATA_DIR ?? 'data');
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
export const authPort = Number(process.env.AUTH_PORT ?? 3101),
  port = Number(process.env.PORT ?? 3000);
export const zone = process.env.WORLD_TIMEZONE ?? 'Europe/Amsterdam';
new Intl.DateTimeFormat('en', { timeZone: zone }).format();
export const speed = Number(process.env.SIM_SPEED ?? 1);
if (!Number.isFinite(speed) || speed <= 0 || speed > 86400)
  throw Error('SIM_SPEED must be in (0, 86400]');
export const ticketSecret = () => localSecret('ticket.key');
export const gameAuthoritySecret = () => localSecret('game-authority.key');

function localSecret(name: string) {
  const key = join(dataDir, name);
  try {
    writeFileSync(key, randomBytes(48).toString('base64url'), { flag: 'wx', mode: 0o600 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
  }
  return readFileSync(key, 'utf8');
}
