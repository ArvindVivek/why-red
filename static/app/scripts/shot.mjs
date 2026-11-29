// Screenshot helper for the app page (light, dark, narrow).
// Usage: NODE_PATH="/Users/arvind/Documents/Kitchen Labs/kitchenlabs/node_modules" node <this file> <url> <out.png> [width] [light|dark] [clickText...]
// Each clickText is clicked in order (by visible text) before the shot; the page waits 900 ms after each.
// Prints console errors from the page.
import { createRequire } from 'node:module';

// An ES `import` ignores NODE_PATH; a CommonJS require honors it, so playwright resolves from the Kitchen Labs install.
const { chromium } = createRequire(import.meta.url)('playwright');

const [url, out, width = '1280', scheme = 'light', ...clicks] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: Number(width), height: 900 },
  deviceScaleFactor: 2,
  colorScheme: scheme === 'dark' ? 'dark' : 'light',
});
page.on('console', (m) => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 300)); });
page.on('pageerror', (e) => console.log('[pageerror]', String(e.stack ?? e).slice(0, 1500)));
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(1800);
for (const c of clicks) {
  await page.getByText(c, { exact: true }).first().click();
  await page.waitForTimeout(900);
}
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log('saved', out);
