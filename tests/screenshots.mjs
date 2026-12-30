/**
 * Regenerates the preview images embedded in README.md.
 * Usage: node tests/screenshots.mjs
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { build, preview } from 'vite';
import { launchBrowser, waitForIsland } from './browser.mjs';

const outDir = path.resolve('docs');
await mkdir(outDir, { recursive: true });
await build();
const server = await preview({ preview: { host: '127.0.0.1', port: 4181, strictPort: false } });
const baseUrl = server.resolvedUrls.local[0];
const browser = await launchBrowser();

async function openReady(context) {
  const page = await context.newPage();
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await waitForIsland(page);
  await page.waitForTimeout(1100);
  // Freeze the showcase angle: stop auto-rotation and snap back to the fitted view.
  const toggle = page.locator('[data-testid="toggle-rotate"]');
  if ((await toggle.getAttribute('aria-pressed')) === 'true') await toggle.click();
  await page.locator('[data-testid="reset-view"]').click();
  await page.waitForTimeout(500);
  return page;
}

async function switchToNight(page) {
  await page.locator('[data-testid="mode-night"]').click();
  await page.waitForFunction(() => window.__DREAM_ISLAND__.getStats().nightMix >= 0.98, null, { timeout: 12000 });
  await page.waitForTimeout(700);
}

// Desktop hero, info sheet and moonlit mode
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'ru-RU' });
  const page = await openReady(context);
  await page.screenshot({ path: path.join(outDir, 'preview-desktop.png') });
  await page.click('[data-testid="open-info"]');
  await page.waitForSelector('[data-testid="info-sheet"]');
  await page.waitForTimeout(650);
  await page.screenshot({ path: path.join(outDir, 'preview-info.png') });
  await page.keyboard.press('Escape');
  await switchToNight(page);
  await page.screenshot({ path: path.join(outDir, 'preview-night.png') });
  await context.close();
}

// Mobile: daytime and night
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'ru-RU',
  });
  const page = await openReady(context);
  await page.screenshot({ path: path.join(outDir, 'preview-mobile.png') });
  await switchToNight(page);
  await page.screenshot({ path: path.join(outDir, 'preview-night-mobile.png') });
  await context.close();
}

// Mobile close-up: pinch on the yacht, then lower the camera to the waterline.
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'ru-RU',
  });
  const page = await openReady(context);
  const client = await context.newCDPSession(page);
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
  await pinch(178.5, 600.5, 30, 110);
  await pinch(195, 430, 30, 110);
  for (let round = 0; round < 2; round++) {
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
  await page.screenshot({ path: path.join(outDir, 'preview-mobile-yacht.png') });
  await context.close();
}

await browser.close();
await new Promise((resolve) => setTimeout(resolve, 150));
if (typeof server.close === 'function') await server.close();
else await new Promise((resolve) => server.httpServer.close(resolve));
console.log('Preview images saved to docs/');
