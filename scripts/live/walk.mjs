// Live-site helper: replays a list of browser steps from a JSON file in a private copy of the signed-in
// profile, taking a screenshot after each step and printing the URL and a text excerpt.
// Step forms: {"goto": url} | {"click": "role=button[name=...]" or any Playwright selector, "nth"?: n}
//             | {"fill": selector, "value": text} | {"press": key} | {"wait": ms} | {"text": chars}
//             | {"frame": iframeSelector} with click/fill, | {"frameText": chars} (the frame's text after the step)
//             | "popup": true with click: the click opens a new tab, and later steps run in that tab
//             | {"scroll": px} wheels the page under the mouse at the center (Jira scrolls an inner pane);
//               "at": [x, y] wheels elsewhere (e.g. [1200, 600] for a work item's details column)
//             | "shot": false skips that step's screenshot
//             | "optional": true with click: a missing target is skipped, not a failure (the cookie banner)
// Usage: node scripts/live/walk.mjs <steps.json> <shotPrefix> [headless=1]   (env WALK_CONSOLE=<regex>, see below;
//        WALK_SCHEME=dark renders in dark mode). Shots are 2x (devicePixelRatio 2).
// Never point it at Delete or Uninstall controls on anything this app did not create.
import { readFileSync } from 'node:fs';
import { openCopy } from '/Users/arvind/Documents/Hackathons/Codegeist 2026/codegeist-2026/tools/browser/profile.mjs';

const [stepsFile, prefix, headless = '1'] = process.argv.slice(2);
const steps = JSON.parse(readFileSync(stepsFile, 'utf8'));
const ctx = await openCopy({ headless: headless === '1', colorScheme: process.env.WALK_SCHEME === 'dark' ? 'dark' : 'light' });
const started = Date.now();
try {
  let page = await ctx.newPage();
  await page.setViewportSize({ width: 1400, height: 1000 });
  // WALK_CONSOLE=<regex> prints matching console errors and warnings from every frame (the app iframe included).
  if (process.env.WALK_CONSOLE) {
    const re = new RegExp(process.env.WALK_CONSOLE, 'i');
    page.on('console', (m) => {
      if ((m.type() === 'error' || m.type() === 'warning') && re.test(m.text())) {
        console.log(`  [console.${m.type()}]`, m.text().slice(0, 300));
      }
    });
  }
  let i = 0;
  for (const s of steps) {
    i += 1;
    if (s.goto) await page.goto(s.goto, { waitUntil: 'domcontentloaded', timeout: 60000 });
    // "frame": an iframe selector (e.g. "iframe[id*=forge]") makes click and fill reach into a Custom UI frame.
    const root = s.frame ? page.frameLocator(s.frame).first() : page;
    if (s.click && s.popup) {
      const [tab] = await Promise.all([
        ctx.waitForEvent('page', { timeout: 30000 }),
        root.locator(s.click).nth(s.nth ?? 0).click({ timeout: s.timeout ?? 20000 }),
      ]);
      await tab.setViewportSize({ width: 1400, height: 1000 });
      await tab.waitForLoadState('domcontentloaded');
      page = tab;
    } else if (s.click && s.optional) {
      // "optional": true skips a click whose target may be absent (the cookie banner shows only on some runs).
      await root.locator(s.click).nth(s.nth ?? 0).click({ timeout: s.timeout ?? 5000 }).catch(() => console.log(`#${i} optional click skipped`));
    } else if (s.click) await root.locator(s.click).nth(s.nth ?? 0).click({ timeout: s.timeout ?? 20000 });
    if (s.fill) await root.locator(s.fill).nth(s.nth ?? 0).fill(s.value, { timeout: 20000 });
    if (s.frameText) {
      const t = await root.locator('body').innerText({ timeout: 20000 });
      console.log('    [frame]', t.replace(/\s*\n+\s*/g, ' | ').slice(0, s.frameText));
    }
    if (s.press) await page.keyboard.press(s.press);
    if (s.scroll) { await page.mouse.move(...(s.at ?? [700, 600])); await page.mouse.wheel(0, s.scroll); }
    await page.waitForTimeout(s.wait ?? 3000);
    if (s.shot !== false) await page.screenshot({ path: `${prefix}-${i}.png` });
    const text = await page.locator('body').innerText();
    console.log(`#${i} +${Math.round((Date.now() - started) / 1000)}s ${page.url()}`);
    if (s.text !== 0) console.log('   ', text.replace(/\s*\n+\s*/g, ' | ').slice(0, s.text ?? 600));
  }
} catch (e) {
  console.error('step failed:', e instanceof Error ? e.message.split('\n').slice(0, 12).join('\n') : e);
  process.exitCode = 1;
} finally {
  await ctx.close();
}
