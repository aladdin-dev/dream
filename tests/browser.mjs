import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import path from 'node:path';

// Use hardware WebGL when available; Chrome falls back to SwiftShader on CI runners.
const WEBGL_FLAGS = ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];

export function chromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p));
}

/** Launch Chrome with software WebGL for reproducible automated checks. */
export async function launchBrowser(extraArgs = []) {
  try {
    return await chromium.launch({
      channel: 'chrome',
      headless: true,
      args: [...WEBGL_FLAGS, ...extraArgs],
    });
  } catch {
    const executablePath = chromeExecutable();
    if (!executablePath) throw new Error('Google Chrome was not found. Set CHROME_PATH to run the browser tests.');
    return await chromium.launch({
      executablePath,
      headless: true,
      args: [...WEBGL_FLAGS, ...extraArgs],
    });
  }
}

export async function waitForIsland(page, timeout = 60000) {
  await page.waitForSelector('.app.is-ready', { timeout });
  await page.waitForFunction(() => Boolean(window.__DREAM_ISLAND__), null, { timeout });
}

export const WISH_TEXT = 'Пусть в этом году твоя заветная мечта наконец обретёт свой берег';

export { path };
