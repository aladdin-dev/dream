/**
 * Responsive layout audit: captures key viewports, checks for overflow and
 * verifies that the headline, dock and canvas stay inside the viewport.
 * Usage: node tests/layouts.mjs [baseUrl]
 */
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { build, preview } from 'vite';
import { launchBrowser, waitForIsland, WISH_TEXT } from './browser.mjs';

let baseUrl = process.argv[2];
let previewServer = null;
if (!baseUrl) {
  if (!existsSync('dist/index.html')) await build();
  previewServer = await preview({ preview: { host: '127.0.0.1', port: 4182, strictPort: false } });
  baseUrl = previewServer.resolvedUrls.local[0];
}
const outDir = path.resolve('artifacts');
await mkdir(outDir, { recursive: true });

const viewports = [
  { name: 'desktop-1920', width: 1920, height: 1080, mobile: false, dpr: 1 },
  { name: 'desktop-1366', width: 1366, height: 768, mobile: false, dpr: 1 },
  { name: 'tablet-landscape', width: 1024, height: 768, mobile: false, dpr: 1 },
  { name: 'tablet-portrait', width: 768, height: 1024, mobile: true, dpr: 2 },
  { name: 'phone-390', width: 390, height: 844, mobile: true, dpr: 2 },
  { name: 'phone-360', width: 360, height: 780, mobile: true, dpr: 2 },
  { name: 'phone-320', width: 320, height: 568, mobile: true, dpr: 2 },
  { name: 'phone-landscape-844', width: 844, height: 390, mobile: true, dpr: 2, landscape: true },
  { name: 'phone-landscape-667', width: 667, height: 375, mobile: true, dpr: 2, landscape: true },
];

const browser = await launchBrowser();
let failures = 0;

for (const vp of viewports) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.dpr,
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
    locale: 'ru-RU',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  try {
    await waitForIsland(page);
  } catch {
    console.log(`FAIL ${vp.name}: island did not become ready; errors=${errors.join('; ')}`);
    failures++;
    await context.close();
    continue;
  }
  await page.waitForTimeout(1100);
  const audit = await page.evaluate((wishText) => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom) };
    };
    const wish = rect('.wish');
    const dock = rect('.dock');
    const title = document.querySelector('[data-testid="wish-title"]');
    const text = (title?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const buttons = [...document.querySelectorAll('.dock button')].map((b) => {
      const r = b.getBoundingClientRect();
      return { text: (b.textContent || b.getAttribute('aria-label') || '').trim(), x: Math.round(r.x), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height), visible: r.width > 0 && r.height > 0 };
    });
    const s = window.__DREAM_ISLAND__?.getStats();
    return {
      vw: innerWidth,
      vh: innerHeight,
      sw: document.documentElement.scrollWidth,
      sh: document.documentElement.scrollHeight,
      wish,
      dock,
      title: { text, ok: text === wishText, size: title ? getComputedStyle(title).fontSize : null, lines: title ? Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight)) : 0 },
      buttons,
      overlap: Boolean(wish && dock && wish.bottom > dock.y + 1),
      overflowButtons: buttons.some((b) => b.x < 0 || b.right > innerWidth + 0.5),
      stats: s ? { dist: s.cameraDistance, dpr: s.pixelRatio, tier: s.qualityTier, draws: s.drawCalls, tris: s.triangles, auto: s.autoRotate } : null,
    };
  }, WISH_TEXT);

  const ok = audit.sw <= audit.vw + 1 && audit.sh <= audit.vh + 1 && !audit.overlap && !audit.overflowButtons && audit.title.ok;
  if (!ok) failures++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${vp.name.padEnd(20)} wish=${audit.wish?.w}x${audit.wish?.h}${audit.wish?.x < 0 ? ' (clipped)' : ''} dock=${audit.dock?.w}x${audit.dock?.h} overlap=${audit.overlap} sw=${audit.sw}/${audit.vw} title="${audit.title.text}" titleSize=${audit.title.size} dist=${audit.stats?.dist} dpr=${audit.stats?.dpr} tier=${audit.stats?.tier} draws=${audit.stats?.draws} tris=${audit.stats?.tris}`);
  if (errors.length) {
    console.log('  page errors:', errors.join('; '));
    failures++;
  }
  await page.screenshot({ path: path.join(outDir, `layout-${vp.name}.png`) });

  if (vp.name === 'phone-390' || vp.name === 'phone-landscape-844') {
    await page.click('[data-testid="open-info"]');
    await page.waitForTimeout(700);
    const sheet = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="info-sheet"]');
      const r = el.getBoundingClientRect();
      const close = document.querySelector('[data-testid="close-info"]').getBoundingClientRect();
      return {
        x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom),
        scrollH: el.scrollHeight, clientH: el.clientHeight, closeInside: close.top >= r.top && close.right <= r.right + 1,
        vw: innerWidth, vh: innerHeight,
      };
    });
    const sheetOk = sheet.x >= 0 && sheet.right <= sheet.vw + 1 && sheet.y >= 0 && sheet.bottom <= sheet.vh + 1 && sheet.closeInside;
    if (!sheetOk) failures++;
    console.log(`  ${sheetOk ? 'OK' : 'FAIL'} info sheet ${vp.name}:`, JSON.stringify(sheet));
    await page.screenshot({ path: path.join(outDir, `layout-${vp.name}-info.png`) });
  }

  await context.close();
}

await browser.close();
if (previewServer) {
  await new Promise((resolve) => setTimeout(resolve, 120));
  if (typeof previewServer.close === 'function') await previewServer.close();
  else await new Promise((resolve) => previewServer.httpServer.close(resolve));
}
if (failures) {
  console.error(`\n${failures} layout check(s) failed`);
  process.exit(1);
}
console.log('\nAll layout checks passed');
