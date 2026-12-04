#!/usr/bin/env node
// The one sync script for forge-agent-kit (contract C15, design section 9).
// Apps call it and never write their own. It has no dependencies and uses no network.
//
//   First sync, run from the kit's copy:
//     node "<kit>/scripts/sync-kit.mjs" --to "<app>" --tag v0.1.0
//   Later syncs, run from the app's vendored copy (the app is the folder above scripts/):
//     node "<app>/scripts/sync-kit.mjs" --from "<kit>" --tag v0.1.1
//   The gate check, from the app's vendored copy:
//     node "<app>/scripts/sync-kit.mjs" --check
//
// Files come from the tag's commit, never from the kit's working tree, so uncommitted
// edits in the kit cannot reach an app. Git runs through execFileSync with an argument
// array, never through a shell.
//
// Optional modules (v0.2.9): an app may put `{ "exclude": ["seed/confluence"] }` in
// <app>/kit.config.json. A name is excludable when a kit file marks a line with
// `// kit-module: <name>` and src/<name>.ts exists. The sync leaves that file out and drops
// every marked line naming it, so forge lint never sees code the app does not use. --check
// fails when the config and the copy disagree. No config means the plain copy, unchanged.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_REL = 'scripts/sync-kit.mjs';
const VENDOR_REL = 'src/kit';
const VERSION_FILE = 'KIT_VERSION';
const CONFIG_FILE = 'kit.config.json';
const MARKER = /\/\/ kit-module: ([A-Za-z0-9/_-]+)\s*$/;
// Kit modules an app may never leave out, with the reason sync-kit gives. Checked before the
// optional-module markers, so the refusal says why rather than "unknown module".
export const REQUIRED_MODULES = {
  privacy: 'Atlassian requires every app that stores account ids to report them (contract C20)',
};
// Large enough for any single source file; execFileSync fails past this.
const MAX_BUFFER = 64 * 1024 * 1024;

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// Test-only code never reaches an app: *.test.ts, *.test.tsx and any fixtures folder.
export function isVendored(srcRelPath) {
  if (/\.test\.tsx?$/.test(srcRelPath)) return false;
  if (srcRelPath.split('/').includes('fixtures')) return false;
  return true;
}

// Builds a git runner. `execFile` is injectable so tests can assert the spawn arguments.
export function makeGit(execFile = execFileSync) {
  return (args) => execFile('git', args, { maxBuffer: MAX_BUFFER, stdio: ['ignore', 'pipe', 'pipe'] });
}

class SyncError extends Error {}

// The modules the app leaves out, sorted; [] when there is no config. Throws on a bad file.
export function readExclude(app) {
  const full = path.join(app, CONFIG_FILE);
  if (!fs.existsSync(full)) return [];
  let config;
  try {
    config = JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch {
    throw new SyncError(`${CONFIG_FILE} is not valid JSON.`);
  }
  const exclude = config && typeof config === 'object' ? (config.exclude ?? []) : null;
  if (!Array.isArray(exclude) || !exclude.every((e) => typeof e === 'string' && e !== '')) {
    throw new SyncError(`${CONFIG_FILE} "exclude" must be a list of module names, for example ["seed/confluence"].`);
  }
  for (const name of exclude) {
    const top = name.split('/')[0];
    const required = Object.hasOwn(REQUIRED_MODULES, top) ? REQUIRED_MODULES[top] : undefined;
    if (required) throw new SyncError(`${CONFIG_FILE} excludes "${name}", but every app needs it: ${required}.`);
  }
  return [...new Set(exclude)].sort();
}

// Drops every line whose kit-module marker names an excluded module. Other lines stay byte for byte.
export function dropExcludedLines(text, exclude) {
  if (exclude.length === 0 || !text.includes('// kit-module:')) return text;
  return text
    .split('\n')
    .filter((line) => {
      const m = MARKER.exec(line);
      return !(m && exclude.includes(m[1]));
    })
    .join('\n');
}

// Relative import specifiers in a TypeScript file.
function relativeImports(text) {
  const found = [];
  const re = /(?:from\s+|import\s*\(?\s*)['"](\.{1,2}\/[^'"]+)['"]/g;
  for (let m = re.exec(text); m; m = re.exec(text)) found.push(m[1]);
  return found;
}

// Applies the exclude list to the tag's files. Throws before anything is written when a name is
// not an optional module of this tag, or when a kept file would still import a left-out one.
function applyExclude(files, exclude) {
  if (exclude.length === 0) return files;
  const declared = new Set();
  for (const buf of files.values()) {
    const text = buf.toString('utf8');
    if (!text.includes('// kit-module:')) continue;
    for (const line of text.split('\n')) {
      const m = MARKER.exec(line);
      if (m) declared.add(m[1]);
    }
  }
  const dropped = new Set();
  for (const name of exclude) {
    const rel = `${VENDOR_REL}/${name}.ts`;
    if (!declared.has(name) || !files.has(rel)) {
      const known = [...declared].sort().join(', ') || 'none';
      throw new SyncError(`${CONFIG_FILE} excludes "${name}", which this kit tag cannot leave out. Optional modules: ${known}.`);
    }
    dropped.add(rel);
  }
  const out = new Map();
  for (const [rel, buf] of files) {
    if (dropped.has(rel)) continue;
    if (!/\.tsx?$/.test(rel)) {
      out.set(rel, buf);
      continue;
    }
    const text = dropExcludedLines(buf.toString('utf8'), exclude);
    for (const spec of relativeImports(text)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec)).replace(/\.tsx?$/, '');
      if (dropped.has(`${target}.ts`)) {
        throw new SyncError(`${rel} still imports ${target}.ts, so this kit tag cannot leave it out.`);
      }
    }
    out.set(rel, text === buf.toString('utf8') ? buf : Buffer.from(text, 'utf8'));
  }
  return out;
}

function parseArgs(argv) {
  const out = { check: false, to: null, from: null, tag: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--check') out.check = true;
    else if (arg === '--to' || arg === '--from' || arg === '--tag') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new SyncError(`${arg} needs a value.`);
      out[arg.slice(2)] = value;
      i += 1;
    } else throw new SyncError(`Unknown argument "${arg}". ${usage()}`);
  }
  return out;
}

function usage() {
  return 'Use --to <app> --tag <tag> (first sync), --from <kit> --tag <tag> (later syncs), or --check.';
}

function walk(dir, base = dir) {
  const found = [];
  if (!fs.existsSync(dir)) return found;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...walk(full, base));
    else found.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return found;
}

// Reads the tag's commit and every vendored file from it. Nothing is written here, so a
// failure leaves the app untouched.
function readTag(git, kit, tag) {
  if (tag.startsWith('-')) throw new SyncError(`"${tag}" is not a valid tag name.`);
  let commit;
  try {
    commit = git(['-C', kit, 'rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`]).toString('utf8').trim();
  } catch {
    commit = '';
  }
  if (!commit) {
    throw new SyncError(
      `The tag "${tag}" was not found in ${kit}. Create it first, for example: git -C "${kit}" tag ${tag}`,
    );
  }
  const date = git(['-C', kit, 'show', '-s', '--format=%cI', commit]).toString('utf8').trim();
  const listing = git(['-C', kit, 'ls-tree', '-r', '-z', commit, '--', 'src', SCRIPT_REL]).toString('utf8');
  const files = new Map(); // app-relative path -> Buffer
  for (const line of listing.split('\0')) {
    if (!line) continue;
    const tab = line.indexOf('\t');
    const [mode, type, blob] = line.slice(0, tab).split(' ');
    const repoPath = line.slice(tab + 1);
    if (type !== 'blob' || mode === '120000') continue; // regular files only, no symlinks
    let target;
    if (repoPath === SCRIPT_REL) target = SCRIPT_REL;
    else if (repoPath.startsWith('src/') && isVendored(repoPath.slice(4))) target = `${VENDOR_REL}/${repoPath.slice(4)}`;
    else continue;
    files.set(target, git(['-C', kit, 'cat-file', 'blob', blob]));
  }
  if (!files.has(SCRIPT_REL)) {
    throw new SyncError(`The tag "${tag}" has no ${SCRIPT_REL}, so it cannot be vendored. Use a newer tag.`);
  }
  return { commit, date, files };
}

function sync({ git, kit, app, tag, out }) {
  if (path.resolve(kit) === path.resolve(app)) throw new SyncError('The kit and the app are the same folder.');
  if (!fs.existsSync(app) || !fs.statSync(app).isDirectory()) throw new SyncError(`The app folder ${app} does not exist.`);
  const exclude = readExclude(app);
  const tagged = readTag(git, kit, tag);
  const { commit, date } = tagged;
  const files = applyExclude(tagged.files, exclude);

  // Replace src/kit/ wholesale so files that left the tag do not linger.
  const vendorDir = path.join(app, VENDOR_REL);
  fs.rmSync(vendorDir, { recursive: true, force: true });
  const hashes = {};
  for (const rel of [...files.keys()].sort()) {
    const buf = files.get(rel);
    const dest = path.join(app, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, buf);
    hashes[rel] = sha256(buf);
  }
  // `exclude` is written only when non-empty, so an app with no config gets the same file as before.
  const version = exclude.length > 0 ? { tag, commit, date, exclude, files: hashes } : { tag, commit, date, files: hashes };
  fs.writeFileSync(path.join(vendorDir, VERSION_FILE), `${JSON.stringify(version, null, 2)}\n`);
  const left = exclude.length > 0 ? `, leaving out ${exclude.join(', ')}` : '';
  out(`Synced ${Object.keys(hashes).length} files from ${tag} (${commit.slice(0, 7)}) into ${app}${left}.`);
}

// Returns the problem lines; an empty list means the copy is clean.
function checkApp(app) {
  const versionPath = path.join(app, VENDOR_REL, VERSION_FILE);
  if (!fs.existsSync(versionPath)) {
    return [`missing: ${VENDOR_REL}/${VERSION_FILE} (run the first sync)`];
  }
  let version;
  try {
    version = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
  } catch {
    return [`edited: ${VENDOR_REL}/${VERSION_FILE} (it is not valid JSON)`];
  }
  const recorded = version?.files;
  if (!recorded || typeof recorded !== 'object') return [`edited: ${VENDOR_REL}/${VERSION_FILE} (it lists no files)`];
  const problems = [];
  const synced = Array.isArray(version.exclude) ? [...version.exclude].sort() : [];
  let wanted;
  try {
    wanted = readExclude(app);
  } catch (e) {
    return [`config: ${e.message}`];
  }
  if (wanted.join(',') !== synced.join(',')) {
    const list = (a) => (a.length > 0 ? a.join(', ') : 'nothing');
    problems.push(`config: ${CONFIG_FILE} leaves out ${list(wanted)}, but the copy was synced leaving out ${list(synced)} (re-sync)`);
  }
  for (const [rel, expected] of Object.entries(recorded).sort(([a], [b]) => a.localeCompare(b))) {
    const full = path.join(app, rel);
    if (!fs.existsSync(full)) problems.push(`missing: ${rel}`);
    else if (sha256(fs.readFileSync(full)) !== expected) problems.push(`edited: ${rel}`);
  }
  for (const rel of walk(path.join(app, VENDOR_REL)).sort()) {
    if (rel === VERSION_FILE) continue;
    const appRel = `${VENDOR_REL}/${rel}`;
    if (!(appRel in recorded)) problems.push(`added: ${appRel}`);
  }
  return problems;
}

// Runs the script. Returns the exit code. `deps` lets tests inject git, output and the
// script's own location.
export function main(argv, deps = {}) {
  const git = deps.git ?? makeGit();
  const out = deps.out ?? ((m) => console.log(m));
  const err = deps.err ?? ((m) => console.error(m));
  const scriptPath = deps.scriptPath ?? fileURLToPath(import.meta.url);
  const here = path.resolve(path.dirname(fs.realpathSync(scriptPath)), '..'); // the folder above scripts/
  try {
    const args = parseArgs(argv);
    if (args.check) {
      if (args.to || args.from || args.tag) throw new SyncError(`--check takes no other arguments. ${usage()}`);
      const problems = checkApp(here);
      if (problems.length > 0) {
        err(`The vendored kit in ${here} does not match ${VENDOR_REL}/${VERSION_FILE}:`);
        for (const p of problems) err(`  ${p}`);
        err('Never edit src/kit/. Undo the change, or re-sync with --from <kit> --tag <tag>.');
        return 1;
      }
      out(`The vendored kit in ${here} is clean.`);
      return 0;
    }
    if (args.to && args.from) throw new SyncError('Use --to or --from, not both.');
    if (!args.to && !args.from) throw new SyncError(usage());
    if (!args.tag) throw new SyncError('--tag is required.');
    // --to: this script is the kit's copy, so the kit is the folder above it. --from: this
    // script is the app's copy, so the app is the folder above it.
    const kit = args.to ? here : path.resolve(args.from);
    const app = args.to ? path.resolve(args.to) : here;
    sync({ git, kit, app, tag: args.tag, out });
    return 0;
  } catch (e) {
    if (e instanceof SyncError) err(e.message);
    else err(`Sync failed: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
