import { spawn } from 'node:child_process';
import { gameAuthoritySecret, ticketSecret } from '../apps/server/config';
ticketSecret();
gameAuthoritySecret();
const children = ['apps/auth-server/main.ts', 'apps/game-server/main.ts'].map((path) =>
  spawn(process.execPath, ['--import', 'tsx', path], { stdio: 'inherit' }),
);
let stopping = false;
function stop(code: number) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const c of children) c.kill('SIGTERM');
}
for (const child of children) {
  child.on('error', () => stop(1));
  child.on('exit', (code) => stop(code ?? 1));
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
