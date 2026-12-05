import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createAuth } from '@elitedevs-org/auth';
import { createNodeCrypto } from '@elitedevs-org/auth/node';
import { createSqliteAuthStore, readLegacyBase64urlAccounts } from '@elitedevs-org/auth/sqlite';

const sessionLifetime = 30 * 86_400_000;

function legacyAccounts(file: string) {
  const legacy = new DatabaseSync(file, { readOnly: true });
  try {
    return readLegacyBase64urlAccounts(legacy);
  } finally {
    legacy.close();
  }
}

export function openDotsAuth(directory: string) {
  const db = new DatabaseSync(join(directory, 'accounts-eliteauth.sqlite'));
  try {
    db.exec(
      'PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;',
    );
    const store = createSqliteAuthStore(db, { applicationId: 'dots', initialize: true });
    const legacy = join(directory, 'accounts.sqlite');
    if (!store.hasAccountImport('dots-v1') && existsSync(legacy)) {
      store.importAccounts('dots-v1', legacyAccounts(legacy));
    }
    const auth = createAuth({
      store,
      crypto: createNodeCrypto({ maxQueued: 32 }),
      options: {
        password: { numberOrSymbol: false },
        username: {
          normalize: (username) => username.toLocaleLowerCase('en-US'),
          validate: (username) => /^[\p{L}\p{N}_ .-]+$/u.test(username),
        },
        session: {
          mode: 'fixed',
          initialLifetimeMs: sessionLifetime,
          absoluteLifetimeMs: sessionLifetime,
        },
      },
    });
    return { auth, close: () => db.close() };
  } catch (error) {
    db.close();
    throw error;
  }
}
