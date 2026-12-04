// Live-site helper (build site only): opens a URL in a private copy of the signed-in Chrome profile, waits,
// saves a screenshot and prints the page title and a short text excerpt.
// Usage: node scripts/live/shot.mjs <url> <out.png> [waitMs] [textChars]
import { openCopy } from '/Users/arvind/Documents/Hackathons/Codegeist 2026/codegeist-2026/tools/browser/profile.mjs';

const [url, out, waitMs = '8000', textChars = '1500'] = process.argv.slice(2);
const ctx = await openCopy({ headless: true });
try {
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(Number(waitMs));
  await page.screenshot({ path: out });
  console.log('url:', page.url());
  console.log('title:', await page.title());
  const text = await page.locator('body').innerText();
  console.log(text.replace(/\n+/g, ' | ').slice(0, Number(textChars)));
} finally {
  await ctx.close();
}
