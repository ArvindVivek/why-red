// Live-site helper: opens a URL in a private copy of the signed-in profile and prints every link's text and
// href that matches an optional filter, so a walk can goto a page directly instead of clicking menus.
// Usage: node scripts/live/links.mjs <url> [filterRegex] [waitMs]
import { openCopy } from '/Users/arvind/Documents/Hackathons/Codegeist 2026/codegeist-2026/tools/browser/profile.mjs';

const [url, filter = '.', waitMs = '8000'] = process.argv.slice(2);
const re = new RegExp(filter, 'i');
const ctx = await openCopy({ headless: true });
try {
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(Number(waitMs));
  const links = await page.locator('a[href]').evaluateAll((as) =>
    as.map((a) => [a.textContent.trim().replace(/\s+/g, ' ').slice(0, 60), a.getAttribute('href')]),
  );
  for (const [text, href] of links) if (re.test(text) || re.test(href)) console.log(`${text} -> ${href}`);
} finally {
  await ctx.close();
}
