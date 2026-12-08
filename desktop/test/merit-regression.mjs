import { chromium } from 'file:///C:/Users/Administrator/.workbuddy/binaries/node/workspace/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';

const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--enable-unsafe-webgpu'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error' && !message.text().includes('Failed to load resource')) errors.push(message.text());
});
await page.addInitScript(() => {
  if (sessionStorage.getItem('merit-regression-initialized')) return;
  sessionStorage.setItem('merit-regression-initialized', '1');
  localStorage.setItem('tidewater.meritField.v1', JSON.stringify({
    version: 2,
    ring: 2,
    cursor: 6,
    selectedSize: 1,
    runs: [{ s: 1, n: 2 }, { s: 4.764, n: 2 }, { s: 1, n: 2 }],
    manual: [],
    positions: [],
  }));
});

const ready = async () => {
  await page.waitForFunction(() => window.__app?.meritUI && window.__app?.highlandScenery, null, { timeout: 45000 });
  // The start overlay is installed after the loader finishes, not together with meritUI.
  await page.waitForFunction(() => window.__ui?._start && document.querySelector('.tw-start.is-on'), null, { timeout: 15000 });
  await page.locator('.tw-start-cta').click();
  await page.waitForFunction(() => !window.__ui._start && !document.querySelector('.tw-start.is-on'));
  const guideSkip = page.locator('.gm-guide-skip');
  if (await guideSkip.isVisible().catch(() => false)) await guideSkip.click();
};
const state = async () => page.evaluate(async () => {
  const app = window.__app;
  const field = app.meritField;
  const { indexToGrid, meritBuildDuration, MERIT_SIZE_OPTIONS, MERIT_FOUNDATION_HALF, MERIT_GEOMETRY_SCALE, isMountainProtected } = await import('/src/world/MeritField.js');
  const { CROWN_BASE_Y, CROWN_SAMPLE_MIN_Y, CROWN_SAMPLE_MAX_Y, CROWN_SCALE, CROWN_MOON_BOTTOM, CROWN_SUN_BOTTOM, CROWN_SUN_RADIUS, CROWN_SKIRT_SEAT_Y, CROWN_SUPPORT_BOTTOM, CROWN_LOWER_SKIRT_LIFT, CROWN_MOON_SUPPORT_BOTTOM, CROWN_MOON_SUPPORT_TOP } = await import('/src/world/CrownGeometry.js');
  const crownMoonBottom = CROWN_BASE_Y + (CROWN_MOON_BOTTOM - CROWN_SAMPLE_MIN_Y) * CROWN_SCALE;
  const crownSunBottom = CROWN_BASE_Y + (CROWN_SUN_BOTTOM - CROWN_SAMPLE_MIN_Y) * CROWN_SCALE;
  const crownSunTop = crownSunBottom + 2 * CROWN_SUN_RADIUS * CROWN_SCALE;
  const crownBallRadius = (CROWN_SAMPLE_MAX_Y - CROWN_SUN_BOTTOM - 2 * CROWN_SUN_RADIUS) / 2;
  const towers = Array.from({ length: field.count }, (_, index) => {
    const p = field.positions.get(index) || indexToGrid(index);
    return { index, gx: p.gx, gz: p.gz, size: field._sizeAt(index) };
  });
  let overlaps = 0;
  for (let i = 0; i < towers.length; i++) for (let j = i + 1; j < towers.length; j++) {
    const a = towers[i], b = towers[j];
    const clearance = MERIT_FOUNDATION_HALF * (a.size + b.size) + 2;
    if (Math.abs((a.gx - b.gx) * 12) < clearance && Math.abs((a.gz - b.gz) * 12) < clearance) overlaps++;
  }
  const outside = towers.filter(t => Math.max(Math.abs(t.gx), Math.abs(t.gz)) * 12 + MERIT_FOUNDATION_HALF * t.size + 2 > field.platformHalf + 1e-6);
  const mountainSafe = towers.every(t => {
    const x = -75 + t.gx * 12, z = -110 + t.gz * 12;
    const half = MERIT_FOUNDATION_HALF * t.size + 2;
    return ![-half, 0, half].some(dx => [-half, 0, half].some(dz => isMountainProtected(x + dx, z + dz)));
  });
  const hasDownwardCap = (mesh, y) => {
    if (!mesh) return false;
    const p = mesh.geometry.attributes.position, n = mesh.geometry.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getY(i) - y) < 1e-4 && n.getY(i) < -0.99) return true;
    }
    return false;
  };
  const closedUndersides = [
    hasDownwardCap(app.whitePagoda.steps[10].children.find(m => m.name.endsWith('_hard')), CROWN_BASE_Y + CROWN_LOWER_SKIRT_LIFT * CROWN_SCALE),
    hasDownwardCap(app.whitePagoda.steps[7].children.find(m => m.name.endsWith('_stone')), 6.3),
    field.parts[7].meshes.some(m => hasDownwardCap(m, 6.3 * MERIT_GEOMETRY_SCALE)),
    field.parts[10].meshes.some(m => hasDownwardCap(m, (CROWN_BASE_Y + CROWN_LOWER_SKIRT_LIFT * CROWN_SCALE) * MERIT_GEOMETRY_SCALE)),
  ].every(Boolean);
  const cleanWhiteSurfaces = [...app.whitePagoda.steps, ...field.parts].every(part =>
    part.children ? part.children.filter(m => m.name.endsWith('_stone')).every(m => {
      const data = m.geometry.attributes.vdata;
      for (let i = 0; i < data.count; i++) if (Math.abs(data.getY(i) - 3) > 1e-5) return false;
      return true;
    }) : part.meshes.filter(m => m.name.endsWith('_stone')).every(m => {
      const data = m.geometry.attributes.vdata;
      for (let i = 0; i < data.count; i++) if (Math.abs(data.getY(i) - 3) > 1e-5) return false;
      return true;
    })
  );
  const maxY = meshes => Math.max(...meshes.map(m => m.geometry.boundingBox.max.y));
  const sameStageHeights = app.whitePagoda.steps.every((step, i) =>
    i === 0 || Math.abs(maxY(field.parts[i].meshes) / MERIT_GEOMETRY_SCALE - maxY(step.children)) < 0.01
  );
  const foundationBox = field.parts[0].meshes[0].geometry.boundingBox;
  const noQuickStairs = Math.abs(foundationBox.max.z - 6.3 * MERIT_GEOMETRY_SCALE) < 1e-4 && Math.abs(foundationBox.min.z + 6.3 * MERIT_GEOMETRY_SCALE) < 1e-4;
  const originalStairs = Math.max(...app.whitePagoda.steps[0].children.map(m => m.geometry.boundingBox.max.z)) > 10;
  const whiteCanopy = field.parts[10].meshes.some(m => m.name.endsWith('_hard'));
  const meritTriangles = field.parts.reduce((sum, part) => sum + part.meshes.reduce((n, m) => n + m.geometry.index.count / 3, 0), 0);
  const originalTriangles = app.whitePagoda.steps.reduce((sum, step) => sum + step.children.reduce((n, m) => n + m.geometry.index.count / 3, 0), 0);
  const unifiedStyle = sameStageHeights && noQuickStairs && originalStairs && whiteCanopy;
  const originalHeight = Math.max(...app.whitePagoda.steps.flatMap(step => step.children.map(m => m.geometry.boundingBox.max.y)));
  const bodyBox = app.whitePagoda.steps[7].children[0].geometry.boundingBox;
  const bodyDiameter = bodyBox.max.x - bodyBox.min.x;
  const tierWidths = [2, 3, 4, 5].map(i => {
    const box = app.whitePagoda.steps[i].children[0].geometry.boundingBox;
    return box.max.x - box.min.x;
  });
  const referenceProportions = Math.abs(originalHeight - 27) < 0.01 &&
    Math.abs(bodyDiameter - 9) < 0.01 &&
    Math.abs(app.whitePagoda._bodyRadius(0) - 3.6) < 0.01 &&
    Math.abs(app.whitePagoda._bodyRadius(4) - 4.5) < 0.01 &&
    Math.abs(app.whitePagoda._bodyRadius(6) - 3.6) < 0.01 &&
    [10.8, 9.9, 9, 8.1].every((v, i) => Math.abs(tierWidths[i] - v) < 0.01) &&
    Math.abs(app.whitePagoda.steps[9].children[0].geometry.boundingBox.max.y - 21.6) < 0.01;
  const noMiaoyingParts = app.whitePagoda.steps.every(step => step.children.every(m => !m.name.endsWith('_wood')));
  const crownLayoutValid = crownSunBottom > crownMoonBottom && crownBallRadius > 0.15 &&
    Math.abs(crownSunTop + 2 * crownBallRadius * CROWN_SCALE - 27) < 1e-6;
  const crownSupportConnected = CROWN_SUPPORT_BOTTOM <= 22.2 && CROWN_SKIRT_SEAT_Y > 22.2;
  const crownMoonSupportConnected = CROWN_MOON_SUPPORT_BOTTOM < CROWN_MOON_SUPPORT_TOP &&
    Math.abs(CROWN_MOON_SUPPORT_TOP - crownMoonBottom) < 1e-6;
  return {
    count: field.count,
    merit: field.merit,
    repaired: field.repairedOverlaps,
    overlaps,
    outside,
    towers,
    ring: field.ring,
    platformRing: field.platformRing,
    stages: app.pagodaUI.root.querySelectorAll('[data-step]').length,
    builtCount: app.whitePagoda.builtCount,
    originalMountains: !app.scene.getObjectByName('DistantSnowMountains') && !!app.terrain.mesh,
    mountainHeight: app.terrainData.heightAt(0, -500),
    mountainSafe,
    mountainOpening: !field.containsWorld(0, -500),
    closedUndersides,
    cleanWhiteSurfaces,
    unifiedStyle,
    referenceProportions,
    crownLayoutValid,
    crownSupportConnected,
    crownMoonSupportConnected,
    crownLayout: { moonBottom: crownMoonBottom, sunBottom: crownSunBottom, sunTop: crownSunTop, ballRadius: crownBallRadius * CROWN_SCALE },
    noMiaoyingParts,
    noQuickStairs,
    meritTriangles,
    originalTriangles,
    buddha: {
      loaded: app.buddha.loaded,
      error: app.buddha.error,
      meshes: app.buddha.meshes.length,
      height: app.buddha.meshes.length ? Math.max(...app.buddha.meshes.map(m => m.geometry.boundingBox.max.y)) - Math.min(...app.buddha.meshes.map(m => m.geometry.boundingBox.min.y)) : 0,
    },
    biome: app.highlandScenery.biomeName,
    durations: MERIT_SIZE_OPTIONS.map(o => meritBuildDuration(o.scale)),
    marineConnected: app.reef.meritField === field && app.reef.fish.field === field && app.whale.field === field,
    fishingPurseHidden: !document.querySelector('.gm-money, .gm-cooler') && (!document.querySelector('.gm-purse') || getComputedStyle(document.querySelector('.gm-purse')).display === 'none'),
    terrainDelta: app.terrainData.heightAt(-75, -110) - (field.baseY - 0.42),
  };
});

try {
  await page.goto(`${process.env.TIDEWATER_TEST_URL || 'http://127.0.0.1:5189'}/?fly&noAudio&noClouds`, { waitUntil: 'domcontentloaded' });
  await ready();
  const loaded = await state();
  assert.equal(loaded.count, 6);
  assert.equal(loaded.merit, 648);
  assert.ok(loaded.repaired > 0, 'old overlapping towers should be relocated');
  assert.equal(loaded.overlaps, 0);
  assert.equal(loaded.outside.length, 0);
  assert.equal(loaded.stages, 12);
  assert.equal(loaded.builtCount, 12);
  assert.ok(loaded.originalMountains, 'original Tidewater terrain should remain visible');
  assert.ok(loaded.mountainHeight > 10, 'the original high ridge must not be flattened');
  assert.ok(loaded.mountainSafe && loaded.mountainOpening, 'towers and reclaimed land must route around mountain reserves');
  assert.ok(loaded.closedUndersides, 'pagoda bodies, canopies, finials and cylinders must have real downward-facing caps');
  assert.ok(loaded.cleanWhiteSurfaces, 'every teaching and merit stupa stone batch must use intact lime plaster style 3');
  assert.ok(loaded.unifiedStyle, 'all merit towers must reuse the original twelve-stage design without its southern stair');
  assert.ok(loaded.referenceProportions, 'Buton canon: 27 m overall, D=9 m, four square tiers, 16→20→16 body and 18-unit thirteen wheels');
  assert.ok(loaded.crownSupportConnected, 'lower skirt must overlap a continuous support rising from the sorrow-top');
  assert.ok(loaded.crownMoonSupportConnected, 'raised crescent must meet a central support rising from the hollow upper skirt');
  assert.ok(loaded.noMiaoyingParts, 'Miaoying copper canopy, small dagoba finial and chains must not remain');
  assert.ok(loaded.meritTriangles < loaded.originalTriangles, 'instanced towers should reduce tessellation without changing the design');
  assert.ok(loaded.buddha.loaded, `Buddha model should load: ${loaded.buddha.error || 'not loaded'}`);
  assert.ok(loaded.buddha.meshes > 0);
  assert.ok(Math.abs(loaded.buddha.height - 58) < 0.01, 'Buddha figure should be 58 metres above its separate pedestal');
  assert.ok(loaded.marineConnected);
  assert.ok(loaded.fishingPurseHidden, 'money and cooler HUD must be removed without leaving an empty pill');
  assert.ok(Math.abs(loaded.terrainDelta) < 0.02);
  assert.ok(loaded.durations.every((v, i, a) => !i || v > a[i - 1]));
  assert.ok(loaded.durations.at(-1) < 2.2);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready();
  const reloaded = await state();
  assert.deepEqual(reloaded.towers, loaded.towers, 'repaired positions must survive refresh');
  assert.equal(reloaded.count, loaded.count);
  assert.equal(reloaded.merit, loaded.merit);

  // 多福地：换一处福地继续造塔，旧福地必须原样留着、随时能切回来
  const fields = await page.evaluate(() => {
    const f = window.__app.meritField;
    const first = { id: f.activeFieldId, count: f.count, ring: f.ring };
    const made = f.createField();
    const second = { id: made.id, count: f.count, ring: f.ring, fields: f.fieldCount };
    for (let i = 0; i < 3; i++) f.buildNext(false);
    const secondBuilt = f.count;
    const back = f.switchField(first.id);
    return {
      first, second, secondBuilt, back,
      active: f.activeFieldId, count: f.count, ring: f.ring,
      total: f.totalCount, merit: f.merit, fieldCount: f.fieldCount,
      doc: JSON.parse(localStorage.getItem('tidewater.meritField.v1')),
    };
  });
  assert.equal(fields.second.count, 0, 'a new merit field starts empty');
  assert.equal(fields.second.ring, 2, 'a new merit field starts with its own 25 sites');
  assert.equal(fields.second.fields, 2);
  assert.equal(fields.secondBuilt, 3);
  assert.ok(fields.back);
  assert.equal(fields.active, fields.first.id);
  assert.equal(fields.count, fields.first.count, 'switching back must restore the old field');
  assert.equal(fields.ring, fields.first.ring);
  assert.equal(fields.fieldCount, 2);
  assert.equal(fields.total, fields.first.count + 3, 'merit totals across every field');
  assert.equal(fields.merit, fields.total * 108);
  assert.equal(fields.doc.version, 3);
  assert.equal(fields.doc.active, fields.first.id);
  assert.deepEqual(fields.doc.fields.map(f => f.cursor), [fields.first.count, 3]);
  assert.ok(JSON.stringify(fields.doc).length < 64 * 1024, 'two fields should stay a compact save');

  // 另辟新福地要沿用当前选定的塔体大小，不能重置回标准塔；各福地记住各自的选择
  const sizeCarry = await page.evaluate(() => {
    const f = window.__app.meritField;
    const home = f.activeFieldId;
    const homeSize = f.selectedSize;
    const other = f.fields.find(field => field.id !== home);
    f.switchField(other.id);
    f.setSize(2.5);
    const made = f.createField();
    const carried = { active: f.selectedSize, stored: made.selectedSize };
    f.buildNext(false);
    const builtSize = f.renderTowers[0]?.size ?? f.sizeOption.scale;
    f.switchField(other.id);
    const own = f.selectedSize;
    f.switchField(home);
    const restored = f.selectedSize;
    return { carried, builtSize, own, restored, homeSize };
  });
  assert.equal(sizeCarry.carried.active, 2.5, 'new field keeps the currently selected tower size');
  assert.equal(sizeCarry.carried.stored, 2.5, 'carried size must be persisted with the new field');
  assert.equal(sizeCarry.builtSize, 2.5, 'first tower in the new field uses the carried size');
  assert.equal(sizeCarry.own, 2.5, 'the source field keeps its own size');
  assert.equal(sizeCarry.restored, sizeCarry.homeSize, 'switching back restores each field\'s own size');

  // 切到旧福地时台基要按它自己的 ring 重建，塔不能被挤出台基外
  const swapped = await page.evaluate(() => {
    const f = window.__app.meritField;
    const other = f.fields.find(field => field.id !== f.activeFieldId);
    f.switchField(other.id);
    const half = f.platformHalf;
    const outside = f.renderTowers.filter(t => Math.max(Math.abs(t.gx), Math.abs(t.gz)) * 12 > half + 1e-6).length;
    return { ring: f.ring, side: f.side, half, outside, count: f.count, platformRing: f.platformRing };
  });
  assert.equal(swapped.count, 3);
  assert.equal(swapped.ring, 2);
  assert.equal(swapped.ring, swapped.platformRing);
  assert.equal(swapped.outside, 0, 'towers must stay inside the rebuilt terrace');
  await page.evaluate(() => {
    const f = window.__app.meritField;
    f.switchField(f.fields[0].id);
  });

  // 海上福地：石台有真实站立面，鸟瞰镜头退出飞行时也不能落进海里
  const walkable = await page.evaluate(() => {
    const app = window.__app, f = app.meritField;
    const x = f.group.position.x + f.platformHalf - 2;
    const z = f.group.position.z + f.platformHalf - 2;
    const terrace = app.colliders.groundHeightAt(x, z, f.baseY + 10);
    app.meritUI.visit();
    app.setFreeCam(false);
    const p = app.player;
    const landingGround = p.groundAt(p.position.x, p.position.z, p.position.y + 100);
    const result = {
      terrace, baseY: f.baseY, mode: p.mode,
      inside: f.containsWorld(p.position.x, p.position.z), landingGround,
    };
    app.setFreeCam(true);
    return result;
  });
  assert.ok(Math.abs(walkable.terrace - walkable.baseY) < 1e-6, 'terrace must have a walkable collider at its visible top');
  assert.equal(walkable.mode, 'walk');
  assert.ok(walkable.inside, 'dropping from a sea overview must move to a safe point inside the active field');
  assert.ok(walkable.landingGround >= walkable.baseY, 'safe landing must stand on the terrace or a tower, not in the sea');

  const giant = await page.evaluate(() => {
    const f = window.__app.meritField;
    f.setSize(47.64);
    const oldRing = f.ring;
    const built = f.buildNext();
    const index = f.cursor - 1;
    const p = f.positions.get(index);
    return { built, oldRing, ring: f.ring, platformRing: f.platformRing, index, p };
  });
  assert.ok(giant.built);
  assert.ok(giant.p, 'giant should use a safe relocated site');
  assert.ok(giant.ring > giant.oldRing, 'giant foundation should expand the terrace first');
  assert.equal(giant.ring, giant.platformRing);
  const afterGiant = await state();
  assert.equal(afterGiant.overlaps, 0);
  assert.equal(afterGiant.outside.length, 0);

  // 一座建完才能落下一塔：等大塔营造动画完整结束再提交下一座
  await page.waitForFunction(() => !window.__app.meritField.isBuilding, null, { timeout: 15000 });
  const followStart = await page.evaluate(() => {
    const app = window.__app;
    app.meritField.setSize(1);
    const previousIndex = app.meritField.cursor - 1;
    app.meritUI.action('build');
    const currentIndex = app.meritField.cursor - 1;
    return {
      active: !!app.meritUI.follow,
      previousIndex,
      currentIndex,
      previousGrid: app.meritField.positions.get(previousIndex),
      currentGrid: app.meritField.positions.get(currentIndex),
      x: app.camera.position.x,
      y: app.camera.position.y,
      z: app.camera.position.z,
    };
  });
  assert.ok(followStart.active);
  const afterGiantHop = Math.max(
    Math.abs(followStart.currentGrid.gx - followStart.previousGrid.gx),
    Math.abs(followStart.currentGrid.gz - followStart.previousGrid.gz),
  );
  assert.ok(afterGiantHop > 0 && afterGiantHop <= 16, `the tower after a giant must stay beside it, got hop ${afterGiantHop}`);
  await page.waitForFunction(() => window.__app.meritUI.follow?.time >= 0.2, null, { timeout: 15000 });
  const followMiddle = await page.evaluate(() => ({
    x: window.__app.camera.position.x,
    y: window.__app.camera.position.y,
    z: window.__app.camera.position.z,
    active: !!window.__app.meritUI.follow,
  }));
  assert.ok(Math.hypot(followMiddle.x - followStart.x, followMiddle.z - followStart.z) > 0.01);
  assert.equal(followMiddle.y, followStart.y, 'follow must preserve flight height');
  await page.waitForFunction(() => !window.__app.meritUI.follow, null, { timeout: 15000 });
  const followEnd = await page.evaluate(() => {
    const app = window.__app, field = app.meritField;
    const tower = field.renderTowers.at(-1);
    const visibleStages = field.parts.filter(part => part.slots.has(tower.index)).length;
    const fixedScales = field.parts.every(part => {
      const slot = part.slots.get(tower.index);
      if (slot === undefined || !part.meshes.length) return true;
      const a = part.meshes[0].instanceMatrix.array, o = slot * 16;
      return Math.abs(a[o] - tower.size) < 1e-6 && Math.abs(a[o + 5] - tower.size) < 1e-6 && Math.abs(a[o + 10] - tower.size) < 1e-6;
    });
    return {
      y: app.camera.position.y,
      active: !!app.meritUI.follow,
      born: tower?.born,
      visibleStages,
      fixedScales,
      stageCount: field.parts.length,
    };
  });
  assert.equal(followEnd.active, false);
  assert.equal(followEnd.y, followStart.y, 'height must remain unchanged after follow');
  assert.ok(followEnd.born > 0 && followEnd.born < 1, 'component construction should be visible after camera arrival');
  assert.equal(followEnd.stageCount, 12);
  assert.ok(followEnd.visibleStages > 0 && followEnd.visibleStages < 12, 'parts should appear sequentially');
  assert.ok(followEnd.fixedScales, 'components must never use whole-tower scaling animation');
  await page.waitForFunction(() => window.__app.meritField.renderTowers.at(-1)?.born >= 1, null, { timeout: 15000 });
  const completedParts = await page.evaluate(() => {
    const f = window.__app.meritField, tower = f.renderTowers.at(-1);
    return f.parts.filter(part => part.slots.has(tower.index)).length;
  });
  assert.equal(completedParts, 12, 'all twelve components should be present at completion');

  const compact = await page.evaluate(async () => {
    const f = window.__app.meritField;
    const { indexToGrid } = await import('/src/world/MeritField.js');
    const start = f.cursor, steps = [];
    const previous = f.positions.get(f.cursor - 1) || indexToGrid(f.cursor - 1);
    const initialRadius = Math.hypot(previous.gx, previous.gz);
    f.setSize(1);
    for (let i = 0; i < 48; i++) {
      const previous = f.positions.get(f.cursor - 1) || indexToGrid(f.cursor - 1);
      const previousRadius = Math.hypot(previous.gx, previous.gz);
      const previousSize = f._sizeAt(f.cursor - 1);
      f.buildNext(false);
      const p = f.positions.get(f.cursor - 1) || indexToGrid(f.cursor - 1);
      const radius = Math.hypot(p.gx, p.gz);
      steps.push({
        index: f.cursor - 1,
        previousSize,
        hop: Math.max(Math.abs(p.gx - previous.gx), Math.abs(p.gz - previous.gz)),
        radius,
        inward: radius < previousRadius,
      });
    }
    return {
      start,
      initialRadius,
      count: f.count,
      maxHop: Math.max(...steps.filter(s => s.previousSize === 1).map(s => s.hop)),
      inwardMoves: steps.filter(s => s.inward).length,
      maxRadius: Math.max(...steps.map(s => s.radius)),
      steps,
    };
  });
  assert.equal(compact.count, compact.start + 48);
  assert.ok(compact.maxHop <= 4, `tower sequence should stay local, got hop ${compact.maxHop}`);
  assert.ok(compact.inwardMoves > 0, 'layout should fill inward gaps instead of only moving outward');
  assert.ok(compact.maxRadius < compact.initialRadius + 20, 'the cluster must grow locally instead of jumping between distant rings');
  const afterCompact = await state();
  assert.equal(afterCompact.overlaps, 0);
  assert.equal(afterCompact.outside.length, 0);

  const whaleHidden = await page.evaluate(() => {
    const app = window.__app, whale = app.whale, field = app.meritField;
    if (!whale?.ready) return { skipped: true };
    const old = whale.brain.position.clone(), updateBrain = whale.brain.update;
    // Brain.update(0) recomputes its route position, so hold navigation still
    // while testing the land-exclusion branch at a known reclaimed coordinate.
    whale.brain.update = () => {};
    whale.brain.position.set(-75, -5, -110);
    whale.update(0, app.camera);
    const hidden = whale.meshes.every(mesh => !mesh.visible);
    whale.brain.position.copy(old);
    whale.update(0, app.camera);
    whale.brain.update = updateBrain;
    return { hidden, skipped: false };
  });
  assert.ok(whaleHidden.skipped || whaleHidden.hidden, 'whale must be hidden over reclaimed land');

  const ecology = await page.evaluate(() => {
    const app = window.__app, f = app.meritField;
    const y = app.camera.position.y;
    while (f.ring < 14) f.expand();
    return { ring: f.ring, biome: f.scenery.biomeName, cameraY: app.camera.position.y, expectedY: y };
  });
  assert.ok(ecology.ring >= 14);
  assert.ok(ecology.biome.includes('雪山'));
  assert.equal(ecology.cameraY, ecology.expectedY, 'manual expansion should not move the camera');

  const flight = await page.evaluate(() => {
    const app = window.__app, fly = app.fly, input = app.input;
    const saved = {
      position: fly.camera.position.clone(), yaw: fly.yaw, pitch: fly.pitch,
      velocity: fly.velocity.clone(), boost: fly.boostSpeed, keys: new Set(input.keys), freeCam: app.freeCam,
    };
    app.freeCam = true;
    fly.velocity.set(0, 0, 0);
    fly.boostSpeed = 0;
    input.keys.clear();
    input.keys.add('KeyW');
    let earlySpeed = 0, normalSpeed = 0, normalMax = 0;
    for (let i = 0; i < 600; i++) {
      fly.update(1 / 60);
      const speed = fly.velocity.length();
      normalMax = Math.max(normalMax, speed);
      if (i === 29) earlySpeed = speed;
      normalSpeed = speed;
    }
    input.keys.clear();
    for (let i = 0; i < 240; i++) fly.update(1 / 60);
    const releasedSpeed = fly.velocity.length(), releasedBoost = fly.boostSpeed;
    fly.velocity.set(0, 0, 0);
    fly.boostSpeed = 0;
    input.keys.add('KeyW');
    input.keys.add('ShiftLeft');
    let fastSpeed = 0, fastMax = 0;
    for (let i = 0; i < 600; i++) {
      fly.update(1 / 60);
      fastSpeed = fly.velocity.length();
      fastMax = Math.max(fastMax, fastSpeed);
    }
    input.keys.clear();
    for (const key of saved.keys) input.keys.add(key);
    fly.setPose(saved.position, saved.yaw, saved.pitch);
    fly.velocity.copy(saved.velocity);
    fly.boostSpeed = saved.boost;
    app.freeCam = saved.freeCam;
    return { earlySpeed, normalSpeed, normalMax, releasedSpeed, releasedBoost, fastSpeed, fastMax };
  });
  assert.ok(flight.earlySpeed > 8 && flight.normalSpeed > flight.earlySpeed * 2, 'holding W should accelerate gradually');
  assert.ok(flight.normalMax <= 48.001 && Math.abs(flight.normalSpeed - 48) < 0.01, 'normal flight must be capped at 48 m/s');
  assert.ok(flight.fastMax <= 96.001 && Math.abs(flight.fastSpeed - 96) < 0.01, 'Shift flight must be capped at 96 m/s');
  assert.ok(flight.releasedSpeed < 0.001 && flight.releasedBoost === 0, 'releasing W should slow smoothly to rest');

  const visibleGuideSkip = page.locator('.gm-guide-skip');
  if (await visibleGuideSkip.isVisible().catch(() => false)) await visibleGuideSkip.click();
  const pointer = await page.evaluate(() => {
    document.exitPointerLock?.();
    const canvas = window.__app.engine.domElement;
    let point = null;
    for (let y = 40; y < innerHeight - 40 && !point; y += 40) {
      for (let x = 40; x < innerWidth - 40; x += 40) {
        if (document.elementFromPoint(x, y) === canvas) { point = { x, y }; break; }
      }
    }
    const describe = element => element ? {
      tag: element.tagName,
      id: element.id,
      class: element.className,
      pointerEvents: getComputedStyle(element).pointerEvents,
      visibility: getComputedStyle(element).visibility,
    } : null;
    return {
      count: window.__app.meritField.count,
      point,
      centreHit: describe(document.elementFromPoint(innerWidth / 2, innerHeight / 2)),
      start: { active: window.__ui._start, element: describe(document.querySelector('.tw-start')) },
      loader: describe(document.querySelector('#loader')),
    };
  });
  assert.ok(pointer.point, `test should click an unobstructed canvas point: ${JSON.stringify(pointer)}`);
  await page.mouse.click(pointer.point.x, pointer.point.y);
  await page.waitForFunction(() => !!document.pointerLockElement, null, { timeout: 5000 });
  const lock = await page.evaluate(() => ({
    locked: !!document.pointerLockElement,
    count: window.__app.meritField.count,
    yaw: window.__app.fly.yaw,
  }));
  await page.mouse.move(700, 390, { steps: 5 });
  await page.waitForFunction(yaw => window.__app.fly.yaw !== yaw, lock.yaw, { timeout: 2000 });
  const looked = await page.evaluate(() => ({ yaw: window.__app.fly.yaw, count: window.__app.meritField.count }));
  assert.equal(lock.count, pointer.count);
  assert.equal(looked.count, pointer.count);
  assert.ok(lock.locked, 'canvas click should restore pointer lock');
  assert.notEqual(looked.yaw, lock.yaw, 'mouse movement should turn the flight camera');

  await page.addStyleTag({ content: '.tw-root,.pagoda-panel,.pagoda-reopen,.merit-panel,.merit-notice{display:none!important}' });
  await page.screenshot({ path: 'merit-final.png' });
  await page.evaluate(() => {
    document.exitPointerLock?.();
    window.__app.meritUI.action('overview');
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'merit-mountain-shore.png' });
  await page.evaluate(() => {
    const app = window.__app, b = app.whitePagoda;
    const p = app.camera.position.clone().set(b.group.position.x + 62, b.baseY + 32, b.group.position.z + 74);
    const tx = b.group.position.x, ty = b.baseY + 25, tz = b.group.position.z;
    app.fly.setPose(p, Math.atan2(-(tx - p.x), -(tz - p.z)), Math.atan2(ty - p.y, Math.hypot(tx - p.x, tz - p.z)));
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: 'pagoda-style-final.png' });
  await page.evaluate(async () => {
    const app = window.__app, f = app.meritField;
    const { MERIT_GEOMETRY_SCALE, indexToGrid } = await import('/src/world/MeritField.js');
    const tower = f.renderTowers.at(-1), grid = f.positions.get(tower.index) || indexToGrid(tower.index);
    const x = f.group.position.x + grid.gx * 12, z = f.group.position.z + grid.gz * 12;
    const scale = tower.size * MERIT_GEOMETRY_SCALE;
    const p = app.camera.position.clone().set(x + 62 * scale, f.baseY + 32 * scale, z + 74 * scale);
    const ty = f.baseY + 25 * scale;
    app.fly.setPose(p, Math.atan2(-(x - p.x), -(z - p.z)), Math.atan2(ty - p.y, Math.hypot(x - p.x, z - p.z)));
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: 'merit-style-final.png' });
  await page.evaluate(() => {
    const app = window.__app, b = app.whitePagoda;
    const p = app.camera.position.clone().set(b.group.position.x + 8, b.baseY + 41.5, b.group.position.z + 8);
    const tx = b.group.position.x, ty = b.baseY + 45, tz = b.group.position.z;
    app.fly.setPose(p, Math.atan2(-(tx - p.x), -(tz - p.z)), Math.atan2(ty - p.y, Math.hypot(tx - p.x, tz - p.z)));
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'pagoda-underside-final.png' });
  await page.evaluate(() => {
    const app = window.__app, f = app.meritField;
    const grid = f.positions.get(6), size = f._sizeAt(6);
    const x = f.group.position.x + grid.gx * 12, z = f.group.position.z + grid.gz * 12;
    const p = app.camera.position.clone().set(x + 1.6 * size, f.baseY + 7.7 * size, z + 1.6 * size);
    const ty = f.baseY + 9.6 * size;
    app.fly.setPose(p, Math.atan2(-(x - p.x), -(z - p.z)), Math.atan2(ty - p.y, Math.hypot(x - p.x, z - p.z)));
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'merit-underside-final.png' });
  await page.evaluate(() => {
    const app = window.__app, b = app.buddha;
    const dx = 41.5 - b.group.position.x, dz = -111 - b.group.position.z;
    const length = Math.hypot(dx, dz);
    const p = app.camera.position.clone().set(
      b.group.position.x + dx / length * 76,
      b.baseY + 38,
      b.group.position.z + dz / length * 76,
    );
    app.fly.setPose(p, Math.atan2(-(b.group.position.x - p.x), -(b.group.position.z - p.z)), Math.atan2(b.baseY + 30 - p.y, Math.hypot(b.group.position.x - p.x, b.group.position.z - p.z)));
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'buddha-final.png' });
  const performance = [];
  for (const count of [512, 1536]) {
    await page.evaluate(async count => {
      const app = window.__app, f = app.meritField;
      f.cursor = count;
      f.runs = [{ s: 1, n: count }];
      f.manual.clear();
      f.positions.clear();
      f.births.clear();
      f.ring = 40;
      f._buildPlatform();
      f._refreshInstances();
      const x = f.group.position.x, z = f.group.position.z;
      const p = app.camera.position.clone().set(x + 280, f.baseY + 210, z + 330);
      app.fly.setPose(p, Math.atan2(-(x - p.x), -(z - p.z)), Math.atan2(f.baseY + 8 - p.y, Math.hypot(x - p.x, z - p.z)));
    }, count);
    const sample = await page.evaluate(async () => {
      const frames = [];
      let previous = performance.now();
      for (let i = 0; i < 110; i++) {
        const now = await new Promise(requestAnimationFrame);
        if (i >= 20) frames.push(now - previous);
        previous = now;
      }
      frames.sort((a, b) => a - b);
      const meanMs = frames.reduce((a, b) => a + b, 0) / frames.length;
      return {
        renderedTowers: window.__app.meritField.renderedCount,
        averageFps: 1000 / meanMs,
        meanMs,
        p95Ms: frames[Math.floor(frames.length * 0.95)],
      };
    });
    assert.equal(sample.renderedTowers, count);
    performance.push(sample);
  }
  await page.screenshot({ path: 'merit-1536-performance.png' });
  console.log(JSON.stringify({ loaded, reloaded, giant, afterGiant, followStart, followMiddle, followEnd, completedParts, compact, afterCompact, whaleHidden, ecology, flight, pointerLock: lock.locked, performance, errors }, null, 2));
  assert.deepEqual(errors, []);
} catch (error) {
  console.error('Browser errors:', errors);
  console.error('Page text:', await page.locator('body').innerText().catch(() => '(unavailable)'));
  throw error;
} finally {
  await browser.close();
}
