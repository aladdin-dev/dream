/**
 * Local performance probe (machine-dependent, not part of the assertion suite).
 * Usage: node tests/perf.mjs [baseUrl]
 */
import { existsSync } from 'node:fs';
import { build, preview } from 'vite';
import { launchBrowser, waitForIsland } from './browser.mjs';

let baseUrl = process.argv[2];
let previewServer = null;
if (!baseUrl) {
  if (!existsSync('dist/index.html')) await build();
  previewServer = await preview({ preview: { host: '127.0.0.1', port: 4183, strictPort: false } });
  baseUrl = previewServer.resolvedUrls.local[0];
}

const profiles = [
  { name: 'desktop 1440×900 @1x', width: 1440, height: 900, dpr: 1, mobile: false },
  { name: 'desktop 1440×900 @2x', width: 1440, height: 900, dpr: 2, mobile: false },
  { name: 'desktop 1920×1080 @1x', width: 1920, height: 1080, dpr: 1, mobile: false },
  { name: 'tablet 768×1024 @2x', width: 768, height: 1024, dpr: 2, mobile: true },
  { name: 'phone 390×844 @3x emulated', width: 390, height: 844, dpr: 3, mobile: true },
];

const browser = await launchBrowser();
for (const p of profiles) {
  const context = await browser.newContext({
    viewport: { width: p.width, height: p.height },
    deviceScaleFactor: p.dpr,
    isMobile: p.mobile,
    hasTouch: p.mobile,
    locale: 'ru-RU',
  });
  const page = await context.newPage();
  const t0 = Date.now();
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await waitForIsland(page);
  const readyMs = Date.now() - t0;
  await page.waitForTimeout(1000);

  const measure = async () =>
    page.evaluate(
      () =>
        new Promise((resolve) => {
          let frames = 0;
          const start = performance.now();
          const tick = () => {
            frames++;
            if (performance.now() - start < 3000) requestAnimationFrame(tick);
            else resolve({ frames, seconds: (performance.now() - start) / 1000 });
          };
          requestAnimationFrame(tick);
        }),
    );

  // Daytime window, before adaptive checks have had time to settle.
  const w1 = await measure();
  const s1 = await page.evaluate(() => window.__DREAM_ISLAND__.getStats());
  await page.waitForTimeout(3000);
  const w2 = await measure();
  const s2 = await page.evaluate(() => window.__DREAM_ISLAND__.getStats());

  // Nighttime window.
  await page.click('[data-testid="mode-night"]');
  await page.waitForFunction(() => window.__DREAM_ISLAND__.getStats().nightMix >= 0.98, null, { timeout: 12000 });
  await page.waitForTimeout(500);
  const w3 = await measure();
  const s3 = await page.evaluate(() => window.__DREAM_ISLAND__.getStats());

  console.log(
    `${p.name.padEnd(28)} ready=${readyMs}ms  day fps=${(w1.frames / w1.seconds).toFixed(1)}→${(w2.frames / w2.seconds).toFixed(1)} (dpr ${s2.pixelRatio})  night fps=${(w3.frames / w3.seconds).toFixed(1)} (draws ${s3.drawCalls}, tris ${s3.triangles})  tier=${s2.qualityTier}  day draws=${s2.drawCalls}  tris=${s2.triangles}`,
  );
  await context.close();
}

const rendererCtx = await browser.newContext();
const rendererPage = await rendererCtx.newPage();
const glRenderer = await rendererPage.evaluate(() => {
  const c = document.createElement('canvas');
  const gl = c.getContext('webgl2') || c.getContext('webgl');
  const ext = gl?.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'n/a';
});
await rendererCtx.close();
console.log('WebGL renderer:', glRenderer);

await browser.close();
if (previewServer) {
  await new Promise((resolve) => setTimeout(resolve, 120));
  if (typeof previewServer.close === 'function') await previewServer.close();
  else await new Promise((resolve) => previewServer.httpServer.close(resolve));
}
