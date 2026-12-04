// Live-site helper: calls the Jira REST API as the signed-in admin, from inside a page on the site, so the
// browser's session cookie authenticates it. Prints status and the JSON body (cut). The build site by default;
// LIVE_SITE=https://one-atlas-jjei.atlassian.net targets the Rovo demo site.
// Usage: node scripts/live/api.mjs <METHOD> <path> [jsonBody] [maxChars]
import { openCopy, BUILD_SITE } from '/Users/arvind/Documents/Hackathons/Codegeist 2026/codegeist-2026/tools/browser/profile.mjs';

const [method, path, body, maxChars = '3000'] = process.argv.slice(2);
const site = process.env.LIVE_SITE || BUILD_SITE;
const ctx = await openCopy({ headless: true });
try {
  const page = await ctx.newPage();
  // A page first, not a REST URL: only a page load runs single sign-on, which a newly provisioned site needs.
  await page.goto(`${site}/jira`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  // Back on the site (it may land on /jira or /welcome/...), not on the sign-in host.
  await page.waitForURL((u) => u.href.startsWith(`${site}/`), { timeout: 60000 });
  const res = await page.evaluate(async ({ method, path, body }) => {
    const r = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Atlassian-Token': 'no-check' },
      body: body || undefined,
    });
    return { status: r.status, text: await r.text() };
  }, { method, path, body });
  console.log('status:', res.status);
  console.log(res.text.slice(0, Number(maxChars)));
} finally {
  await ctx.close();
}
