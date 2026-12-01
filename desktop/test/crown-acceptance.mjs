import { chromium } from 'file:///C:/Users/Administrator/.workbuddy/binaries/node/workspace/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--enable-unsafe-webgpu'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error' && !message.text().includes('Failed to load resource')) errors.push(message.text()); });
try {
  await page.goto('http://127.0.0.1:5191/?fly&noAudio&noClouds', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__app?.meritUI && document.querySelector('.tw-start.is-on'), null, { timeout: 60000 });
  await page.locator('.tw-start-cta').click();
  const skip = page.locator('.gm-guide-skip');
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await page.evaluate(() => {
    for (const element of document.querySelectorAll('body > :not(#app):not(script)')) element.style.display = 'none';
    window.__app.pagodaUI.root.style.display = 'none';
    window.__app.meritUI.root.style.display = 'none';
  });
  const setCamera = async (position, target) => page.evaluate(async ({ position, target }) => {
    const { Vector3 } = await import('/src/engine/index.js');
    const app = window.__app;
    app.meritUI.follow = null;
    app.setFreeCam(true);
    const p = new Vector3(...position), t = new Vector3(...target);
    app.fly.setPose(p, Math.atan2(-(t.x - p.x), -(t.z - p.z)), Math.atan2(t.y - p.y, Math.hypot(t.x - p.x, t.z - p.z)));
  }, { position, target });
  const state = await page.evaluate(() => {
    const app = window.__app;
    const bounds = app.whitePagoda.steps.slice(10).map(step => {
      const boxes = step.children.map(mesh => mesh.geometry.boundingBox);
      const minZ = Math.min(...boxes.map(b => b.min.z)), maxZ = Math.max(...boxes.map(b => b.max.z));
      return { minY: Math.min(...boxes.map(b => b.min.y)), maxY: Math.max(...boxes.map(b => b.max.y)), minZ, maxZ, centerZ: (minZ + maxZ) / 2, triangles: step.children.reduce((n, m) => n + m.geometry.index.count / 3, 0) };
    });
    return { crown: bounds, height: Math.max(...app.whitePagoda.steps.flatMap(step => step.children.map(m => m.geometry.boundingBox.max.y))) };
  });
  assert.ok(Math.abs(state.height - 27) < 0.01, 'crown should keep the canonical 27m height');
  assert.ok(Math.abs(state.crown[1].centerZ) < 1e-6, 'moon and sun should share the Z=0 centre plane');
  const x = 41.5, z = -111, base = await page.evaluate(() => window.__app.whitePagoda.baseY);
  await setCamera([x, base + 25.7, z + 7], [x, base + 25.5, z]);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'outputs/pagoda-crown-front.png' });
  await setCamera([x + 7, base + 25.7, z], [x, base + 25.5, z]);
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'outputs/pagoda-crown-side.png' });
  await setCamera([x + 39, base + 23, z + 47], [x, base + 13.5, z]);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'outputs/pagoda-crown-installed-full.png' });
  await setCamera([x + 4, base + 23.2, z + 5], [x, base + 22.9, z]);
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'outputs/pagoda-crown-bells.png' });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ ok: true, ...state, errors, screenshots: ['pagoda-crown-front.png', 'pagoda-crown-side.png', 'pagoda-crown-installed-full.png', 'pagoda-crown-bells.png'] }, null, 2));
} finally {
  await browser.close();
}
