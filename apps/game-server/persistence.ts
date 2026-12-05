import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { createSqliteTicketReplayStore } from '@elitedevs-org/auth/sqlite';
import type { GameTicketReplayStore } from '@elitedevs-org/auth/game-ticket';
import type { Game } from '../../packages/game-core/model';
import type { Packet } from '../../packages/protocol';
type Receipt = Extract<Packet, { type: 'ack' }>;
export interface Checkpoint {
  game: Game;
  wall: number;
  speed: number;
}
export class WorldStore {
  private db: DatabaseSync;
  private readonly replay: GameTicketReplayStore;
  private readonly legacyTicket: StatementSync;
  private previousDigest: string | null = null;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
     CREATE TABLE IF NOT EXISTS world(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL, digest TEXT NOT NULL);
     CREATE TABLE IF NOT EXISTS commands(account TEXT,key TEXT,receipt TEXT NOT NULL,PRIMARY KEY(account,key));
     CREATE TABLE IF NOT EXISTS tickets(nonce TEXT PRIMARY KEY,expires INTEGER NOT NULL);`);
    this.replay = createSqliteTicketReplayStore(this.db);
    this.legacyTicket = this.db.prepare('SELECT 1 FROM tickets WHERE nonce=?');
  }
  load(worldId: string): Checkpoint | null {
    const row = this.db.prepare('SELECT body,digest FROM world WHERE id=1').get() as
      { body: string; digest: string } | undefined;
    if (!row) return null;
    if (createHash('sha256').update(row.body).digest('hex') !== row.digest)
      throw Error('World checkpoint checksum mismatch');
    const saved: Checkpoint = JSON.parse(row.body);
    if (
      saved.game.format !== 1 ||
      saved.game.worldId !== worldId ||
      !Number.isFinite(saved.wall) ||
      !(saved.speed > 0)
    )
      throw Error('Incompatible world checkpoint');
    this.previousDigest = row.digest;
    return saved;
  }
  receipt(account: string, key: string): Receipt | undefined {
    const row = this.db
      .prepare('SELECT receipt FROM commands WHERE account=? AND key=?')
      .get(account, key);
    return row ? JSON.parse(String(row.receipt)) : undefined;
  }
  save(checkpoint: Checkpoint, account?: string, receipt?: Receipt) {
    const body = JSON.stringify(checkpoint),
      hash = createHash('sha256').update(body).digest('hex');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const write =
        this.previousDigest === null
          ? this.db.prepare('INSERT OR IGNORE INTO world VALUES (1,?,?)').run(body, hash)
          : this.db
              .prepare('UPDATE world SET body=?, digest=? WHERE id=1 AND digest=?')
              .run(body, hash, this.previousDigest);
      if (write.changes !== 1) throw Error('World checkpoint changed in another process');
      if (receipt && account)
        this.db
          .prepare('INSERT INTO commands VALUES (?,?,?)')
          .run(account, receipt.key, JSON.stringify(receipt));
      this.db.exec('COMMIT');
      this.previousDigest = hash;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  consume(nonce: string, retainUntil: number, now: number) {
    // Preserve outstanding receipts from the previous world-store layout.
    if (this.legacyTicket.get(nonce)) return false;
    return this.replay.consume(nonce, retainUntil, now);
  }
  close() {
    this.db.close();
  }
}
