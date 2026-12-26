import { chromium } from 'playwright';

const URL = process.env.APP_URL ?? 'http://127.0.0.1:4173/';
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH ?? '/root/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux-arm64/chrome-headless-shell',
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

await page.goto(URL, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);

const info = await page.evaluate(() => {
  const canvas = document.querySelector('canvas.stage-canvas');
  return {
    title: document.title,
    canvas: canvas ? { width: canvas.width, height: canvas.height } : null,
    backend: document.querySelector('.pill.ok, .pill.warn')?.textContent ?? null,
    hud: document.querySelector('.hud')?.textContent ?? null,
    tabs: Array.from(document.querySelectorAll('.tab-label')).map((e) => e.textContent),
    fallback: document.querySelector('.notice-warn')?.textContent ?? null,
  };
});

console.log(JSON.stringify(info, null, 2));
console.log('CONSOLE ERRORS:', errors.length, errors.slice(0, 10));
await page.screenshot({ path: '/tmp/opencode/mobile-studio.png' });

for (const label of ['Motion', 'Effects', 'Layers', 'Presets', 'Export', 'Settings']) {
  await page.getByRole('button', { name: label, exact: true }).click();
  await page.waitForTimeout(200);
  const panels = await page.locator('.panel-title').allTextContents();
  console.log(`TAB ${label}: ${panels.length} panels -> ${panels.join(' | ')}`);
}
await page.screenshot({ path: '/tmp/opencode/mobile-settings.png' });
await browser.close();
if (errors.length) process.exitCode = 1;
