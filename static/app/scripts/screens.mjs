// Captures every state of the app page in mock mode, in light and dark, at devicePixelRatio 2, into
// docs/screens/app-<scene>-<theme>.png, and measures the text contrast of each capture (WCAG ratio, bar 4.5:1
// for all text). Modeled on on-notice/static/panel/scripts/screens.mjs.
// Run: NODE_PATH="/Users/arvind/Documents/Kitchen Labs/kitchenlabs/node_modules" node <this file> [--only=paste,empty]
// It builds the app (a production build, as Forge serves it), serves it with Vite preview on localhost and
// exits 1 if a page threw, the page scrolls sideways, any enabled text is under the contrast bar, or a block moved
// between a loading placeholder and the loaded page.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';

// An ES `import` ignores NODE_PATH; a CommonJS require honors it, so playwright resolves from the Kitchen Labs install.
const { chromium } = createRequire(import.meta.url)('playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
const repoRoot = path.resolve(appRoot, '..', '..');
const outDir = path.join(repoRoot, 'docs', 'screens');
const BAR = 4.5;
// A Jira global page on a laptop is about 1280 px wide; 390 is a phone.
const WIDE = 1280;
const NARROW = 390;
const THEMES = ['light', 'dark'];

const click = (text) => async (page) => {
  await page.getByRole('button', { name: text, exact: true }).first().click();
  await page.waitForTimeout(700);
};
const paste = (log) => async (page) => {
  await page.getByLabel('Failed build log').fill(log);
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await page.getByTestId('check-result').waitFor();
};

const SETUP_ROWS = ['Add to your CI', 'Search in Rovo', 'AI titles and merging', 'Jira project and issue type', 'Sample data'];

/** name: file name part. state: the mock ?state=. steps: what to do before the capture. */
const SCENES = [
  { name: 'ready', state: '' },
  { name: 'ready-narrow', state: '', width: NARROW },
  // The loading placeholder: on a return visit it draws the shape this browser remembers (src/layoutMemory.ts), on a
  // first visit the sample week's shape on a new, not yet connected install. Each of these also checks that nothing
  // moves when the data lands.
  { name: 'loading', state: '', loading: 'return' },
  { name: 'loading-narrow', state: '', loading: 'return', width: NARROW },
  { name: 'loading-first', state: 'unconnected', loading: 'first' },
  { name: 'loading-first-narrow', state: 'unconnected', loading: 'first', width: NARROW },
  { name: 'empty', state: 'empty' },
  { name: 'empty-narrow', state: 'empty', width: NARROW },
  { name: 'unconnected', state: 'unconnected' },
  { name: 'error', state: 'error' },
  { name: 'cap', state: 'cap' },
  { name: 'cause-open', state: '', steps: [click('How these were grouped')] },
  { name: 'paste-match', state: '', steps: [paste('npm run build\nsh: 1: tsc: command not found\nError: Process completed with exit code 127.')] },
  { name: 'paste-new', state: '', steps: [paste('Running tests\nError: connect ECONNREFUSED 127.0.0.1:5432\nexit code 1')] },
  { name: 'loading-week', state: 'empty', steps: [click('Load sample week'), async (p) => p.waitForTimeout(800)] },
  // Setup rows start closed, so each of these opens its row first, as a person would.
  { name: 'one-more', state: '', steps: [click('Sample data'), click('Send one more failure')] },
  { name: 'remove-confirm', state: '', steps: [click('Sample data'), click('Remove sample data')] },
  { name: 'secret-shown', state: '', steps: [click('Add to your CI'), click('Show secret')] },
  // Everything a closed row or toggle hides, so its text is measured for contrast too.
  { name: 'setup-open', state: '', steps: SETUP_ROWS.map(click) },
  { name: 'proof-open', state: '', steps: [click('How we measured')] },
];

/** Runs in the page: one entry per visible text run under the bar, plus elements whose text is cut off. */
function measure(bar) {
  const doc = globalThis.document;
  const css = (el) => globalThis.getComputedStyle(el);
  const canvas = doc.createElement('canvas');
  canvas.width = 1; canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const parse = (value) => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = value;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const over = (top, bottom) => [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3]));
  const lum = (c) => {
    const f = (v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  const backgroundOf = (el) => {
    const layers = [];
    let solid = null;
    for (let n = el; n; n = n.parentElement) {
      const c = parse(css(n).backgroundColor);
      if (c[3] >= 0.999) { solid = c; break; }
      if (c[3] > 0) layers.push(c);
    }
    let color = solid ? solid.slice(0, 3) : [255, 255, 255];
    for (const l of layers.reverse()) color = over(l, color);
    return color;
  };
  const where = (el) => {
    const t = el.closest('[data-testid]');
    const cls = typeof el.className === 'string' && el.className ? `.${el.className.split(/\s+/)[0]}` : '';
    return `${el.tagName.toLowerCase()}${cls}${t ? ` in ${t.getAttribute('data-testid')}` : ''}`;
  };
  const low = [];
  const cut = [];
  const walker = doc.createTreeWalker(doc.body, globalThis.NodeFilter.SHOW_TEXT);
  const range = doc.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue.replace(/\s+/g, ' ').trim();
    const el = node.parentElement;
    if (!text || !el || ['SCRIPT', 'STYLE', 'TEXTAREA'].includes(el.tagName)) continue;
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    // Text clipped to a 1px box on purpose is for screen readers only (.sr-only): nobody sees it, so skip it.
    const box = el.getBoundingClientRect();
    if (box.width <= 1 && box.height <= 1) continue;
    range.selectNodeContents(node);
    if (![...range.getClientRects()].some((r) => r.width > 1 && r.height > 1)) continue;
    const cs = css(el);
    let opacity = 1;
    for (let n = el; n; n = n.parentElement) opacity *= parseFloat(css(n).opacity);
    const fg = parse(cs.webkitTextFillColor && cs.webkitTextFillColor !== cs.color ? cs.webkitTextFillColor : cs.color);
    // Words set in a fully clear color and hidden from screen readers only size a loading placeholder bar (.sc-skel):
    // they are not there to be read. Any text a person can see, however faint, is still measured.
    if (fg[3] === 0 && el.closest('[aria-hidden="true"]')) continue;
    const bg = backgroundOf(el);
    const painted = over([fg[0], fg[1], fg[2], fg[3] * opacity], bg);
    const r = ratio(painted, bg);
    const disabled = Boolean(el.closest('button:disabled, input:disabled, [aria-disabled="true"]'));
    if (r < bar) low.push({ text: text.slice(0, 40), ratio: Math.round(r * 100) / 100, fg: hex(painted), bg: hex(bg), where: where(el), disabled });
    // Text cut off by its own box (no ellipsis on purpose would still show here).
    if (el.scrollWidth > el.clientWidth + 1 && ['hidden', 'clip'].includes(cs.overflowX)) cut.push(`${text.slice(0, 40)} (${where(el)})`);
  }
  const sideways = doc.documentElement.scrollWidth > globalThis.innerWidth + 1;
  return { low, cut: [...new Set(cut)], sideways, width: doc.documentElement.scrollWidth, height: doc.documentElement.scrollHeight };
}

/** Runs in the page: where each block sits, to compare the loading placeholder with the loaded page. */
function places() {
  const doc = globalThis.document;
  const box = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { top: Math.round(b.top + globalThis.scrollY), height: Math.round(b.height) };
  };
  const main = doc.querySelector('.sc-main');
  const log = doc.querySelector('[data-testid="paste-box"]');
  const out = { 'the funnel': box(main?.firstElementChild), 'the list heading': box(main?.querySelector('.sc-section-title')) };
  [...(main?.querySelectorAll('li.sc-cause') ?? [])].forEach((c, i) => { out[`cause card ${i + 1}`] = box(c); });
  out['the log box'] = box(log);
  out['the Proof card'] = box(log?.nextElementSibling);
  out['the Setup card'] = box(log?.nextElementSibling?.nextElementSibling);
  return out;
}

/** One line per block that is not where, or not as tall as, the placeholder drew it. */
function movedBetween(before, after) {
  const out = [];
  for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const b = before[name];
    const a = after[name];
    if (!b || !a) out.push(`${name} is only ${b ? 'in the placeholder' : 'on the loaded page'}`);
    else if (Math.abs(a.top - b.top) > 1 || Math.abs(a.height - b.height) > 1) out.push(`${name}: top ${b.top} to ${a.top}, height ${b.height} to ${a.height}`);
  }
  return out;
}

// The mock answers in MOCK_MS (src/mock/overview.ts); a loading scene holds that answer back for HOLD_MS so the
// placeholder is still up when the capture and its measurements finish.
const MOCK_MS = 350;
const HOLD_MS = 2500;

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const scenes = only ? SCENES.filter((s) => only.some((o) => s.name.includes(o))) : SCENES;
mkdirSync(outDir, { recursive: true });
const configFile = path.join(appRoot, 'vite.config.ts');
const buildDir = mkdtempSync(path.join(tmpdir(), 'why-red-screens-'));
let server;
let browser;
let failed = 0;
try {
  await build({ root: appRoot, configFile, logLevel: 'error', build: { outDir: buildDir, emptyOutDir: true } });
  server = await preview({ root: appRoot, configFile, logLevel: 'error', build: { outDir: buildDir }, preview: { port: 0, host: '127.0.0.1' } });
  const address = server.httpServer.address();
  const base = `http://127.0.0.1:${address.port}/`;
  browser = await chromium.launch();
  for (const scene of scenes) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: scene.width ?? WIDE, height: 800 }, deviceScaleFactor: 2, colorScheme: theme,
        locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce',
      });
      if (scene.loading) {
        await context.addInitScript(([from, to]) => {
          const set = globalThis.setTimeout;
          globalThis.setTimeout = (fn, ms, ...rest) => set(fn, ms === from ? to : ms, ...rest);
        }, [MOCK_MS, HOLD_MS]);
      }
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(String(e)));
      const url = `${base}${scene.state ? `?state=${scene.state}` : ''}`;
      await page.goto(url, { waitUntil: scene.loading ? 'domcontentloaded' : 'networkidle' });
      let placeholder = null;
      if (scene.loading) {
        if (scene.loading === 'return') {
          // A return visit: the first load leaves the page's shape in this browser, and the placeholder draws it.
          await page.waitForFunction(() => globalThis.localStorage.getItem('why-red.layout'));
          await page.reload({ waitUntil: 'domcontentloaded' });
        }
        await page.getByTestId('page-skeleton').waitFor();
        await page.evaluate(() => globalThis.document.fonts.ready);
        placeholder = await page.evaluate(places);
      } else {
        await page.waitForFunction(() => !globalThis.document.querySelector('[data-testid="page-skeleton"]'));
        await page.waitForTimeout(400);
      }
      for (const step of scene.steps ?? []) await step(page);
      const file = path.join(outDir, `app-${scene.name}-${theme}.png`);
      await page.screenshot({ path: file, fullPage: true });
      const m = await page.evaluate(measure, BAR);
      let moved = [];
      if (placeholder) {
        if ((await page.getByTestId('page-skeleton').count()) === 0) problems.push('the placeholder was gone before the capture finished');
        await page.waitForFunction(() => !globalThis.document.querySelector('[data-testid="page-skeleton"]'));
        await page.waitForTimeout(400);
        moved = movedBetween(placeholder, await page.evaluate(places));
      }
      const enabledLow = m.low.filter((l) => !l.disabled);
      console.log(`${path.relative(repoRoot, file)}  ${m.width}x${m.height}  low ${enabledLow.length}${m.low.length > enabledLow.length ? ` (+${m.low.length - enabledLow.length} disabled)` : ''}`);
      for (const l of m.low) console.log(`  ${l.disabled ? 'disabled ' : ''}${l.ratio}:1 ${l.fg} on ${l.bg}  "${l.text}"  ${l.where}`);
      for (const c of m.cut) console.log(`  cut off: ${c}`);
      if (m.sideways) console.log('  the page scrolls sideways');
      if (placeholder && moved.length === 0) console.log('  nothing moved when the data landed');
      for (const line of moved) console.log(`  moved when the data landed: ${line}`);
      if (problems.length > 0) console.log(`  page errors: ${problems.join(' | ').slice(0, 400)}`);
      if (enabledLow.length > 0 || m.sideways || moved.length > 0 || problems.length > 0) failed += 1;
      await context.close();
    }
  }
} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.httpServer.close(resolve));
  rmSync(buildDir, { recursive: true, force: true });
}
if (failed > 0) { console.error(`${failed} capture(s) need a look.`); process.exit(1); }
