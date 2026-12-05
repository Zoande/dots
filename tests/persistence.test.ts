import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { diskAtlas } from '../scripts/world/load';
import { WorldStore } from '../apps/game-server/persistence';
import { Runtime } from '../apps/game-server/runtime';
import { claim } from '../packages/game-core/territory';
import { issue } from '../packages/game-core/orders';
const atlas = await diskAtlas();
test('a week of restart recovery agrees with uninterrupted simulation', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dots-recovery-')),
    file = join(dir, 'world.sqlite');
  try {
    let store = new WorldStore(file);
    const r = new Runtime(atlas, store, 0, 1);
    claim(atlas, r.game, 'A', 1);
    const id = issue(r.sim.nav, r.game, 1, {
      source: { kind: 'province', id: 1 },
      target: atlas.provinces.get(3)!.center,
      percent: 65,
      queue: false,
    });
    issue(r.sim.nav, r.game, 1, {
      source: { kind: 'army', id },
      target: atlas.provinces.get(1)!.center,
      percent: 100,
      queue: true,
    });
    r.advance(18_000, 1000);
    store.save(r.checkpoint, 'A', { type: 'ack', key: 'once', army: id });
    const copy = structuredClone(r.checkpoint);
    store.close();
    store = new WorldStore(file);
    const restored = new Runtime(atlas, store, 1, 1);
    assert.deepEqual(restored.checkpoint, copy);
    assert.equal(store.receipt('A', 'once')?.army, id);
    const separate = new WorldStore(':memory:');
    separate.save(copy);
    const reference = new Runtime(atlas, separate, 1, 1);
    const end = 7 * 86400_000;
    while (!reference.advance(end, 100).complete) {}
    await restored.recover(end, 1);
    assert.deepEqual(restored.game, reference.game);
    assert.throws(() => store.load('another map'));
    separate.close();
    store.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test('a stale process cannot overwrite a newer checkpoint', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dots-writers-')),
    file = join(dir, 'world.sqlite');
  const first = new WorldStore(file),
    second = new WorldStore(file);
  try {
    const a = new Runtime(atlas, first, 0, 1);
    first.save(a.checkpoint);
    const b = new Runtime(atlas, second, 0, 1);
    claim(atlas, a.game, 'first', 1);
    first.save(a.checkpoint);
    claim(atlas, b.game, 'second', 2);
    assert.throws(() => second.save(b.checkpoint), /another process/);
    assert.equal(first.load(atlas.id)!.game.seats[0].account, 'first');
  } finally {
    first.close();
    second.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test('parked hostile troops accrue the same losses during fast recovery as individual ticks', () => {
  const store = new WorldStore(':memory:'),
    r = new Runtime(atlas, store, 0, 1);
  claim(atlas, r.game, 'A', 1);
  claim(atlas, r.game, 'B', 2);
  const p = atlas.provinces.get(1)!.center;
  issue(r.sim.nav, r.game, 1, {
    source: { kind: 'province', id: 1 },
    target: [p[0] + 16, p[1]],
    percent: 10,
    queue: false,
  });
  for (let i = 0; i < 1000; i++) r.sim.tick();
  assert(r.game.armies[0].troops.every((t) => t.status === 'holding'));
  r.game.garrisons[1].owner = 2;
  const other = new WorldStore(':memory:');
  other.save(structuredClone(r.checkpoint));
  const slow = new Runtime(atlas, other, 0, 1);
  for (let i = 0; i < 360; i++) slow.sim.tick();
  while (!r.advance(360000, 1000).complete) {}
  assert.deepEqual(r.game, slow.game);
  other.close();
  store.close();
});

test('old and new ticket receipts survive a world restart across a clock change', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dots-replay-'));
  const file = join(dir, 'world.sqlite');
  const legacy = new DatabaseSync(file);
  legacy.exec('CREATE TABLE tickets(nonce TEXT PRIMARY KEY,expires INTEGER NOT NULL)');
  legacy.prepare('INSERT INTO tickets VALUES (?,?)').run('legacy', 20_000);
  legacy.close();
  let store = new WorldStore(file);
  try {
    assert.equal(await store.consume('legacy', 25_000, 19_500), false);
    assert.equal(await store.consume('fresh', 25_000, 19_500), true);
    assert.equal(await store.consume('advance', 70_000, 30_000), true);
    store.close();
    store = new WorldStore(file);
    assert.equal(await store.consume('fresh', 25_000, 19_600), false);
    assert.equal(await store.consume('legacy', 25_000, 19_600), false);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
