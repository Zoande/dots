import test from 'node:test';
import assert from 'node:assert/strict';
import { ReplicaClock } from '../apps/client/clock';
import { daylight } from '../apps/client/render/scene';
test('renderer time slews small corrections, freezes on disconnect and resets on baseline', () => {
  let time = 0;
  const clock = new ReplicaClock(() => time);
  clock.sync(10000, 1, true);
  time = 500;
  assert.equal(clock.read(), 10500);
  clock.sync(10450, 1, false);
  assert.equal(clock.read(), 10500);
  time = 600;
  assert.equal(clock.read(), 10590);
  clock.freeze();
  time = 2000;
  assert.equal(clock.read(), 10590);
  clock.sync(40000, 2, true);
  time += 100;
  assert.equal(clock.read(), 40200);
});
test('world timezone drives the same continuous twilight curve for both renderers', () => {
  const utc = Date.UTC(2026, 0, 1, 12);
  assert.equal(daylight(utc, 'UTC'), 1);
  assert.equal(daylight(utc + 12 * 3600000, 'UTC'), 0);
  assert(daylight(utc, 'Pacific/Honolulu') < 0.1);
  const dawn = utc - 6 * 3600000;
  assert(daylight(dawn + 1000, 'UTC') > daylight(dawn, 'UTC'));
});
