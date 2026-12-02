import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright-core';
import { testServer } from './server';
import type { Packet } from '../../packages/protocol';
const server = await testServer();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: [
    '--enable-unsafe-webgpu',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--enable-features=Vulkan',
    '--use-vulkan=swiftshader',
  ],
});
const errors: string[] = [];
async function player(renderer: 'WebGPU' | 'Canvas 2D', name: string, nation: string) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } }),
    page = await context.newPage();
  page.setDefaultTimeout(15000);
  console.log('Opening ' + renderer);
  page.on('pageerror', (e) => errors.push(e.message));
  const packets: Packet[] = [];
  page.on('websocket', (s) =>
    s.on('framereceived', (frame) => packets.push(JSON.parse(frame.payload.toString()))),
  );
  await page.goto(server.url + (renderer === 'Canvas 2D' ? '/?renderer=canvas' : ''));
  await page.locator('#enter:enabled').waitFor();
  await page.locator('#settings').click();
  assert.match(await page.locator('#renderer-info').innerText(), new RegExp(renderer));
  await page.locator('#dismiss').click();
  await page.locator('#filter').fill(nation);
  await page.locator('.country').first().click();
  await page.locator('#enter').click();
  await page.locator('#username').fill(name);
  await page.locator('#password').fill('qa-campaign-password');
  await page.locator('#auth button').click();
  await page.locator('#identity:visible').waitFor();
  assert.match(await page.locator('#identity').innerText(), /50 troops/);
  console.log('Seat claimed: ' + nation);
  return { page, packets };
}
async function waitFor<T>(read: () => T | undefined) {
  for (let i = 0; i < 150; i++) {
    const value = read();
    if (value !== undefined) return value;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw Error('Timed out waiting for authoritative packet');
}
async function drag(page: Page) {
  const box = (await page.locator('#map-input').boundingBox())!,
    x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 72, y + 24, { steps: 8 });
  console.log('Drag preview:', await page.locator('#preview').textContent());
  await page.waitForFunction(() =>
    document.querySelector('#preview')?.textContent?.includes('travel'),
  );
  await page.mouse.up();
}
try {
  const a = await player('WebGPU', 'Commander A', 'France'),
    b = await player('Canvas 2D', 'Commander B', 'Germany');
  await drag(a.page);
  const movement = (list: Packet[]) =>
    list.find((p) => p.type === 'delta' && p.add.length) as
      Extract<Packet, { type: 'delta' }> | undefined;
  const p = await waitFor(() => movement(a.packets)),
    q = await waitFor(() => movement(b.packets));
  assert.equal(p.add[0].troops.length, 25);
  assert.deepEqual(p.add, q.add);
  assert.equal(p.garrisons[27].count, 25);
  await a.page.keyboard.down('Shift');
  await a.page.mouse.click(715, 431);
  await a.page.keyboard.up('Shift');
  await waitFor(() =>
    a.packets.find(
      (x) => x.type === 'delta' && Object.values(x.queues).some((path) => path.length),
    ),
  );
  console.log('Queue replicated; restarting authority');
  const prior = a.packets.length;
  await server.restart();
  const restored = await waitFor(
    () =>
      a.packets.slice(prior).find((x) => x.type === 'baseline') as
        Extract<Packet, { type: 'baseline' }> | undefined,
  );
  assert.equal(restored.country, 2);
  assert.equal(restored.state.garrisons[27].count, 25);
  assert.equal(restored.state.armies[0].queue.length, 1);
  await b.page.reload();
  await b.page.locator('#identity:visible').waitFor();
  assert.match(await b.page.locator('#identity').innerText(), /Germany/);
  assert.deepEqual(errors, []);
  console.log(
    'WebGPU and Canvas clients registered, claimed separate seats, replicated 25 troops, queued a waypoint, and recovered across a server restart.',
  );
} finally {
  await browser.close();
  await server.close();
}
