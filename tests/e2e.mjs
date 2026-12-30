/**
 * End-to-end smoke & interaction test.
 * Runs against the production build via Vite's preview server.
 *   pnpm build && pnpm test:e2e
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { build, preview } from 'vite';
import { launchBrowser, waitForIsland, WISH_TEXT } from './browser.mjs';

const outDir = path.resolve('artifacts');
await mkdir(outDir, { recursive: true });

if (!existsSync('dist/index.html')) {
  console.log('dist/ not found — building first…');
  await build();
}

const server = await preview({ preview: { host: '127.0.0.1', port: 4179, strictPort: false } });
const baseUrl = server.resolvedUrls.local[0];
const browser = await launchBrowser();

const passed = [];
const failed = [];

async function step(name, fn) {
  try {
    await fn();
    passed.push(name);
    console.log(`  PASS  ${name}`);
  } catch (error) {
    failed.push({ name, error });
    console.error(`  FAIL  ${name}\n        ${error.message.split('\n')[0]}`);
  }
}

const stats = (page) => page.evaluate(() => window.__DREAM_ISLAND__.getStats());
const shortestAngle = (a, b) => Math.abs(((((b - a + 180) % 360) + 360) % 360) - 180);
const norm = (s) => s.replace(/\s+/g, ' ').trim();

async function attachErrorTracking(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  return errors;
}

// ===========================================================================
// 1. Desktop
// ===========================================================================
console.log('\nDesktop 1440×900');
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' });
  const page = await context.newPage();
  const errors = await attachErrorTracking(page);

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await waitForIsland(page);
  await page.waitForTimeout(900);

  await step('desktop: открытка загружается и показывает сцену', async () => {
    assert.equal(await page.locator('.app.is-ready').count(), 1);
    assert.equal(await page.locator('#island-canvas').count(), 1);
    const s = await stats(page);
    assert.ok(s, 'controller stats available');
    assert.ok(s.triangles > 60000 && s.triangles < 180000, `triangles=${s.triangles}`);
    assert.ok(s.drawCalls > 60 && s.drawCalls < 220, `drawCalls=${s.drawCalls}`);
    assert.ok(s.counts.trees >= 28, `trees=${s.counts.trees}`);
    assert.ok(s.counts.palms >= 4, `palms=${s.counts.palms}`);
    assert.ok(s.counts.flowers >= 90, `flowers=${s.counts.flowers}`);
    assert.equal(s.counts.fish, 12);
    assert.equal(s.qualityTier, 'high');
    assert.ok(s.pixelRatio <= 2);
    assert.equal(s.shadowMapSize, 2048);
  });

  await step('desktop: точный текст пожелания и доступное имя заголовка', async () => {
    const title = page.locator('[data-testid="wish-title"]');
    assert.equal(norm(await title.textContent()), WISH_TEXT);
    assert.equal(await title.getAttribute('aria-label'), WISH_TEXT);
    assert.equal(await page.locator('h1').count(), 1);
    assert.equal(await page.locator('[data-testid="loader"]').count(), 0, 'loader removed after fade');
  });

  await step('desktop: автоповорот включён по умолчанию и двигает камеру', async () => {
    const s0 = await stats(page);
    assert.equal(s0.autoRotate, true);
    assert.equal(await page.getAttribute('[data-testid="toggle-rotate"]', 'aria-pressed'), 'true');
    // Poll instead of using one fixed delay: software WebGL runners tick slowly.
    let moved = false;
    let lastAzimuth = s0.azimuthDeg;
    for (let i = 0; i < 16 && !moved; i++) {
      await page.waitForTimeout(500);
      lastAzimuth = (await stats(page)).azimuthDeg;
      moved = shortestAngle(s0.azimuthDeg, lastAzimuth) > 0.15;
    }
    assert.ok(moved, `azimuth did not move from ${s0.azimuthDeg} (last ${lastAzimuth})`);
  });

  await step('desktop: переключатель автоповорота останавливает вращение', async () => {
    await page.click('[data-testid="toggle-rotate"]');
    const s = await stats(page);
    assert.equal(s.autoRotate, false);
    assert.equal(await page.getAttribute('[data-testid="toggle-rotate"]', 'aria-pressed'), 'false');
    await page.waitForTimeout(500);
    const a = await stats(page);
    await page.waitForTimeout(700);
    const b = await stats(page);
    assert.ok(shortestAngle(a.azimuthDeg, b.azimuthDeg) < 0.15, `camera still moving: ${a.azimuthDeg} → ${b.azimuthDeg}`);
  });

  let baseline;
  await step('desktop: кнопка «Сбросить ракурс» возвращает исходную камеру', async () => {
    await page.click('[data-testid="reset-view"]');
    await page.waitForTimeout(450);
    baseline = await stats(page);
    assert.ok(Math.abs(baseline.azimuthDeg - 36.6) < 0.6, `azimuth=${baseline.azimuthDeg}`);
    assert.ok(Math.abs(baseline.polarDeg - 64.2) < 0.4, `polar=${baseline.polarDeg}`);
    assert.ok(baseline.cameraDistance > 25 && baseline.cameraDistance < 45, `distance=${baseline.cameraDistance}`);
  });

  await step('desktop: остров вращается мышью', async () => {
    const before = await stats(page);
    await page.mouse.move(760, 470);
    await page.mouse.down();
    await page.mouse.move(930, 525, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(650);
    const after = await stats(page);
    assert.ok(shortestAngle(before.azimuthDeg, after.azimuthDeg) > 5, `azimuth ${before.azimuthDeg} → ${after.azimuthDeg}`);
    assert.ok(Math.abs(after.polarDeg - before.polarDeg) > 1.5, `polar ${before.polarDeg} → ${after.polarDeg}`);
    assert.ok(Math.abs(after.cameraDistance - before.cameraDistance) < 0.15, 'rotation should not change distance');
  });

  await step('desktop: колесо мыши приближает камеру', async () => {
    const before = await stats(page);
    await page.mouse.move(720, 470);
    await page.mouse.wheel(0, -600);
    await page.waitForTimeout(650);
    const after = await stats(page);
    assert.ok(after.cameraDistance < before.cameraDistance - 0.6, `distance ${before.cameraDistance} → ${after.cameraDistance}`);
    await page.mouse.wheel(0, 260);
    await page.waitForTimeout(450);
    const back = await stats(page);
    assert.ok(back.cameraDistance > after.cameraDistance + 0.15, 'wheel out should zoom out');
  });

  await step('desktop: стрелки и «+» управляют камерой с клавиатуры', async () => {
    const before = await stats(page);
    await page.locator('#island-canvas').focus();
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(300);
    const rotated = await stats(page);
    assert.ok(shortestAngle(before.azimuthDeg, rotated.azimuthDeg) > 3, 'ArrowLeft rotates');
    await page.keyboard.press('+');
    await page.waitForTimeout(300);
    const zoomed = await stats(page);
    assert.ok(zoomed.cameraDistance < rotated.cameraDistance - 0.2, 'plus zooms in');
  });

  await step('desktop: сброс после ручных жестов возвращает исходный ракурс', async () => {
    await page.click('[data-testid="reset-view"]');
    await page.waitForTimeout(450);
    const s = await stats(page);
    assert.ok(Math.abs(s.cameraDistance - baseline.cameraDistance) < 0.12, `distance ${s.cameraDistance} vs ${baseline.cameraDistance}`);
    assert.ok(shortestAngle(s.azimuthDeg, baseline.azimuthDeg) < 0.5, `azimuth ${s.azimuthDeg} vs ${baseline.azimuthDeg}`);
    assert.ok(Math.abs(s.polarDeg - baseline.polarDeg) < 0.3, 'polar restored');
  });

  await step('desktop: камеру можно опустить к самой воде, но не под неё', async () => {
    await page.click('[data-testid="reset-view"]');
    await page.waitForTimeout(400);
    const before = await stats(page);
    for (let i = 0; i < 4; i++) {
      await page.mouse.move(720, 470);
      await page.mouse.down();
      await page.mouse.move(720, 230, { steps: 14 });
      await page.mouse.up();
      await page.waitForTimeout(260);
    }
    await page.waitForTimeout(450);
    const low = await stats(page);
    assert.ok(low.polarDeg > before.polarDeg + 15, `polar ${before.polarDeg} → ${low.polarDeg}`);
    assert.ok(low.polarDeg > 88, `should look almost horizontally, polar=${low.polarDeg}`);
    assert.ok(low.cameraHeight >= 0.44, `camera dipped below the water guard: y=${low.cameraHeight}`);
    assert.ok(low.cameraHeight <= 0.7, `camera should skim the water, y=${low.cameraHeight}`);
    await page.click('[data-testid="reset-view"]');
    await page.waitForTimeout(450);
    const restored = await stats(page);
    assert.ok(restored.cameraHeight > 10, `reset should restore the high overview, y=${restored.cameraHeight}`);
  });

  await step('desktop: день и ночь плавно переключаются, не сбивая ракурс', async () => {
    const day = await stats(page);
    assert.equal(day.timeOfDay, 'day');
    assert.equal(day.nightMix, 0);
    assert.equal(await page.getAttribute('[data-testid="mode-day"]', 'aria-pressed'), 'true');
    assert.equal(await page.getAttribute('[data-testid="mode-night"]', 'aria-pressed'), 'false');
    const dayColor = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="wish-title"]')).color);

    await page.click('[data-testid="mode-night"]');
    assert.equal(await page.getAttribute('[data-testid="mode-night"]', 'aria-pressed'), 'true');
    await page.waitForFunction(() => window.__DREAM_ISLAND__.getStats().nightMix >= 0.98, null, { timeout: 9000 });
    await page.waitForTimeout(450);
    const night = await stats(page);
    assert.equal(night.timeOfDay, 'night');
    assert.ok(night.nightMix >= 0.98, `nightMix=${night.nightMix}`);
    assert.equal(await page.locator('.app.is-night').count(), 1);
    // Warm halos and the masthead lamp add draw calls; the camera must stay put.
    assert.ok(night.drawCalls > day.drawCalls + 5, `drawCalls day=${day.drawCalls} night=${night.drawCalls}`);
    assert.ok(Math.abs(night.cameraDistance - day.cameraDistance) < 0.05, 'camera distance changed on mode switch');
    assert.ok(shortestAngle(night.azimuthDeg, day.azimuthDeg) < 0.4, 'camera azimuth changed on mode switch');
    const nightColor = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="wish-title"]')).color);
    assert.notEqual(nightColor, dayColor, 'headline theme should switch');

    await page.click('[data-testid="mode-day"]');
    await page.waitForFunction(() => window.__DREAM_ISLAND__.getStats().nightMix <= 0.02, null, { timeout: 9000 });
    await page.waitForTimeout(250);
    const back = await stats(page);
    assert.equal(back.timeOfDay, 'day');
    assert.equal(await page.locator('.app.is-night').count(), 0);
    const backColor = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="wish-title"]')).color);
    assert.equal(backColor, dayColor);
  });

  await step('desktop: окно «Мечта в цифрах» открывается, закрывается по Escape и возвращает фокус', async () => {
    await page.click('[data-testid="open-info"]');
    await page.waitForSelector('[data-testid="info-sheet"]');
    const dialogText = norm(await page.locator('[data-testid="info-sheet"]').textContent());
    assert.ok(dialogText.includes('Мечта в цифрах'));
    assert.ok(dialogText.includes('Треугольники в кадре'));
    assert.ok(dialogText.includes('Освещение') && dialogText.includes('Солнечный день'));
    assert.equal(await page.locator('[data-testid="info-sheet"]').getAttribute('role'), 'dialog');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'close-info');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="info-sheet"]', { state: 'detached' });
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'open-info');
    await page.click('[data-testid="open-info"]');
    await page.waitForSelector('[data-testid="info-sheet"]');
    await page.mouse.click(16, 16);
    await page.waitForSelector('[data-testid="info-sheet"]', { state: 'detached' });
  });

  await step('desktop: в консоли нет ошибок выполнения', async () => {
    assert.deepEqual(errors, []);
  });

  await page.screenshot({ path: path.join(outDir, 'e2e-desktop.png') });
  await context.close();
}

// ===========================================================================
// 2. Mobile: touch rotation & pinch zoom
// ===========================================================================
console.log('\nMobile 390×844 (touch)');
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'ru-RU',
  });
  const page = await context.newPage();
  const errors = await attachErrorTracking(page);
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await waitForIsland(page);
  await page.waitForTimeout(900);

  await step('mobile: качество «Баланс», корректная подсказка для касаний', async () => {
    const s = await stats(page);
    assert.equal(s.qualityTier, 'balanced');
    assert.ok(s.dprCap <= 1.7, `dprCap=${s.dprCap}`);
    assert.equal(s.shadowMapSize, 1024);
    const hint = norm(await page.locator('#controls-hint').textContent());
    assert.ok(hint.includes('Потяните') && hint.includes('Щипок'), hint);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 1, `horizontal overflow ${overflow}px`);
    assert.equal(norm(await page.locator('[data-testid="wish-title"]').textContent()), WISH_TEXT);
  });

  await page.click('[data-testid="toggle-rotate"]');
  await page.waitForTimeout(450);
  const client = await context.newCDPSession(page);

  await step('mobile: поворот одним пальцем', async () => {
    const before = await stats(page);
    const x0 = 190;
    const y0 = 430;
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
    for (let i = 1; i <= 10; i++) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x0 + (i / 10) * 110, y: y0 + (i / 10) * 35, id: 1 }],
      });
      await page.waitForTimeout(18);
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(700);
    const after = await stats(page);
    assert.ok(shortestAngle(before.azimuthDeg, after.azimuthDeg) > 4, `azimuth ${before.azimuthDeg} → ${after.azimuthDeg}`);
    assert.ok(Math.abs(after.polarDeg - before.polarDeg) > 1, `polar ${before.polarDeg} → ${after.polarDeg}`);
  });

  await step('mobile: щипок двумя пальцами приближает остров', async () => {
    const before = await stats(page);
    const y = 430;
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: 155, y, id: 1 },
        { x: 235, y, id: 2 },
      ],
    });
    for (let i = 1; i <= 12; i++) {
      const d = (i / 12) * 92;
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          { x: 155 - d, y, id: 1 },
          { x: 235 + d, y, id: 2 },
        ],
      });
      await page.waitForTimeout(20);
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(750);
    const after = await stats(page);
    assert.ok(after.cameraDistance < before.cameraDistance - 0.5, `distance ${before.cameraDistance} → ${after.cameraDistance}`);
  });

  await step('mobile: сенсорные кнопки работают, инфо-окно помещается в экран', async () => {
    await page.tap('[data-testid="reset-view"]');
    await page.waitForTimeout(450);
    const reset = await stats(page);
    assert.ok(Math.abs(reset.azimuthDeg - 36.6) < 0.8, `azimuth after reset=${reset.azimuthDeg}`);
    await page.tap('[data-testid="open-info"]');
    await page.waitForSelector('[data-testid="info-sheet"]');
    const box = await page.locator('[data-testid="info-sheet"]').boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= 390.5 && box.y >= 0 && box.y + box.height <= 844.5, `sheet box ${JSON.stringify(box)}`);
    await page.tap('[data-testid="close-info"]');
    await page.waitForSelector('[data-testid="info-sheet"]', { state: 'detached' });
  });

  await step('mobile: щипок по яхте фокусирует её, камера опускается к воде и не уходит под неё', async () => {
    await page.tap('[data-testid="reset-view"]');
    await page.waitForTimeout(500);
    const pinch = async (cx, cy, startHalf, spread) => {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [
          { x: cx - startHalf, y: cy, id: 1 },
          { x: cx + startHalf, y: cy, id: 2 },
        ],
      });
      for (let i = 1; i <= 12; i++) {
        const d = (i / 12) * spread;
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [
            { x: cx - startHalf - d, y: cy, id: 1 },
            { x: cx + startHalf + d, y: cy, id: 2 },
          ],
        });
        await page.waitForTimeout(20);
      }
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(550);
    };

    // The yacht sits here in the fitted 390×844 view. A pinch over it moves
    // the camera towards it, and on release the picked prop becomes the orbit
    // centre. The following pinch then reaches the close-up limit around it.
    await pinch(178.5, 600.5, 30, 110);
    const focused = await stats(page);
    assert.ok(focused.targetX > 5 && focused.targetZ > 7, `focus target ${focused.targetX},${focused.targetZ}`);
    await pinch(195, 430, 30, 110);
    const close = await stats(page);
    assert.ok(close.cameraDistance <= 5.6, `distance=${close.cameraDistance}`);
    assert.ok(close.cameraHeight > 3, `camera should approach from above the deck, y=${close.cameraHeight}`);

    // One-finger drag upward tilts the view down towards the waterline.
    for (let round = 0; round < 3; round++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 470, id: 1 }] });
      for (let i = 1; i <= 14; i++) {
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: 195, y: 470 - (i / 14) * 220, id: 1 }],
        });
        await page.waitForTimeout(18);
      }
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(420);
    }
    const low = await stats(page);
    assert.ok(low.cameraDistance <= 5.6, `distance after tilt=${low.cameraDistance}`);
    assert.ok(low.polarDeg > 95, `should look up from the waterline, polar=${low.polarDeg}`);
    assert.ok(low.cameraHeight >= 0.44, `camera dipped below the water guard: y=${low.cameraHeight}`);
    assert.ok(low.cameraHeight <= 0.65, `camera should skim the water, y=${low.cameraHeight}`);
    assert.ok(low.targetX > 5 && low.targetZ > 7, 'yacht stays the orbit centre');
    await page.screenshot({ path: path.join(outDir, 'e2e-mobile-yacht.png') });
    await page.tap('[data-testid="reset-view"]');
    await page.waitForTimeout(450);
  });

  await step('mobile: переключатель день/ночь работает касанием', async () => {
    await page.tap('[data-testid="mode-night"]');
    await page.waitForFunction(() => window.__DREAM_ISLAND__.getStats().nightMix >= 0.98, null, { timeout: 9000 });
    const night = await stats(page);
    assert.equal(night.timeOfDay, 'night');
    assert.equal(await page.getAttribute('[data-testid="mode-night"]', 'aria-pressed'), 'true');
    await page.tap('[data-testid="mode-day"]');
    await page.waitForFunction(() => window.__DREAM_ISLAND__.getStats().nightMix <= 0.02, null, { timeout: 9000 });
    const day = await stats(page);
    assert.equal(day.timeOfDay, 'day');
  });

  await step('mobile: в консоли нет ошибок выполнения', async () => {
    assert.deepEqual(errors, []);
  });

  await page.screenshot({ path: path.join(outDir, 'e2e-mobile.png') });
  await context.close();
}

// ===========================================================================
// 3. Reduced motion
// ===========================================================================
console.log('\nReduced motion');
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', locale: 'ru-RU' });
  const page = await context.newPage();
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await waitForIsland(page);
  await page.waitForTimeout(500);
  await step('reduced-motion: автоповорот выключен, камера неподвижна', async () => {
    const a = await stats(page);
    assert.equal(a.autoRotate, false);
    assert.equal(await page.getAttribute('[data-testid="toggle-rotate"]', 'aria-pressed'), 'false');
    await page.waitForTimeout(800);
    const b = await stats(page);
    assert.ok(shortestAngle(a.azimuthDeg, b.azimuthDeg) < 0.15, `camera moved ${a.azimuthDeg} → ${b.azimuthDeg}`);
  });
  await context.close();
}

// ===========================================================================
// 4. Lite tier (low-memory device simulation)
// ===========================================================================
console.log('\nLow-tier device simulation');
{
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'ru-RU' });
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 4, configurable: true });
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 4, configurable: true });
  });
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await waitForIsland(page);
  await step('lite-tier: бережный режим качества для слабых устройств', async () => {
    const s = await stats(page);
    assert.equal(s.qualityTier, 'lite');
    assert.ok(s.dprCap <= 1.25, `dprCap=${s.dprCap}`);
    assert.equal(s.shadowMapSize, 1024);
    assert.ok(s.pixelRatio <= 1.25, `pixelRatio=${s.pixelRatio}`);
  });
  await context.close();
}

await browser.close();
await new Promise((resolve) => setTimeout(resolve, 150));
if (typeof server.close === 'function') await server.close();
else await new Promise((resolve) => server.httpServer.close(resolve));

console.log(`\n${passed.length} passed, ${failed.length} failed`);
if (failed.length) {
  for (const f of failed) console.error(`\n--- ${f.name} ---\n${f.error.stack}`);
  process.exit(1);
}
