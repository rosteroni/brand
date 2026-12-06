#!/usr/bin/env node
// scripts/next-version.mjs
//
// Prints the version release-please would propose for this checkout, by calling
// release-please's own library code (the same 17.x line that
// googleapis/release-please-action@v5 bundles) instead of scraping CLI stdout.
//
// The library takes an `Scm` object. The shipped implementations resolve files
// and commits from a git *ref* (LocalGitHub runs `git show <ref>:path` and
// `git log <ref>`), which is wrong for this workflow: on the PR that first adds
// release-please-config.json / .release-please-manifest.json those files do not
// exist on main yet, so a ref-based read fails or silently falls back to
// defaults. The adapter below reads files from the working tree and commits from
// HEAD, which is exactly the checkout under test.
//
// Usage:
//   node scripts/next-version.mjs                 # prints next version, or nothing
//   node scripts/next-version.mjs --json          # JSON result on stdout
//   node scripts/next-version.mjs --github-output # append key=value to $GITHUB_OUTPUT
//   node scripts/next-version.mjs --verbose       # keep release-please's logs
//
// Exit codes: 0 = computed (release may or may not be warranted), 1 = unexpected
// failure. "Not configured for release-please yet" is not a failure: it exits 0
// with release=false and preview=false so CI can fall back to package.json.

import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { Manifest } = require('release-please/build/src/manifest.js');
const { FileNotFoundError, ConfigurationError } = require('release-please/build/src/errors/index.js');
const { setLogger } = require('release-please');

const CONFIG_FILE = 'release-please-config.json';
const MANIFEST_FILE = '.release-please-manifest.json';
const PKG_FILE = 'package.json';

const argv = new Set(process.argv.slice(2));
const asJson = argv.has('--json');
const toGithubOutput = argv.has('--github-output');
const verbose = argv.has('--verbose');

// release-please's default logger writes progress to stdout; keep stdout clean
// so `VERSION=$(node scripts/next-version.mjs)` is safe.
if (!verbose) {
  const silent = {
    info() {}, warn() {}, debug() {}, trace() {},
    error: (...args) => console.error(...args),
    child() { return silent; },
  };
  setLogger(silent);
}

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

// release-please only needs a handful of Scm methods for a single-package,
// non-glob manifest. Everything is answered from the local checkout.
class LocalScm {
  constructor(cwd, { owner, repo, branch }) {
    this.cwd = cwd;
    this.repository = { owner, repo, defaultBranch: branch };
  }

  async getFileContentsOnBranch(file) {
    const abs = path.join(this.cwd, file);
    if (!existsSync(abs)) throw new FileNotFoundError(file);
    const text = readFileSync(abs, 'utf8');
    return {
      content: Buffer.from(text).toString('base64'),
      parsedContent: text,
      sha: git(['hash-object', '--', file]),
      mode: '100644',
    };
  }
  async getFileContents(file) {
    return this.getFileContentsOnBranch(file);
  }
  async getFileJson(file) {
    return JSON.parse((await this.getFileContentsOnBranch(file)).parsedContent);
  }
  async findFilesByGlob() { return []; }
  async findFilesByGlobAndRef() { return []; }
  async findFilesByExtension() { return []; }
  async findFilesByExtensionAndRef() { return []; }
  async findFilesByFilename() { return []; }
  async findFilesByFilenameAndRef() { return []; }

  async *tagIterator() {
    for (const name of git(['tag', '--list']).split('\n').filter(Boolean)) {
      yield { name, sha: git(['rev-list', '-n', '1', name]) };
    }
  }

  async *releaseIterator() {
    // Manifest filters tags by component/path/version itself; only skip names
    // that cannot be a version tag at all.
    for await (const tag of this.tagIterator()) {
      if (!/\d+\.\d+\.\d+/.test(tag.name)) continue;
      yield { id: 0, tagName: tag.name, name: tag.name, sha: tag.sha, notes: '', url: '' };
    }
  }

  async *mergeCommitIterator(_branch, options = {}) {
    const sep = '\x1f';
    const rec = '\x1e';
    // --topo-order is required: Manifest stops iterating as soon as it reaches
    // the release commit, so no ancestor may be listed before a descendant. The
    // default commit-date order can place a same-second commit (or the second
    // parent of a PR merge) *after* the release commit, dropping it silently.
    const args = ['log', 'HEAD', '--topo-order', `--format=%H${sep}%an${sep}%ae${sep}%B${rec}`];
    if (options.maxResults) args.push('-n', String(options.maxResults));
    let out = '';
    try { out = git(args); } catch { return; }
    for (const block of out.split(rec)) {
      const text = block.trim();
      if (!text) continue;
      const [sha, name, email, ...rest] = text.split(sep);
      if (!sha) continue;
      yield {
        sha,
        message: rest.join(sep).trim(),
        files: [],
        pullRequest: undefined,
        author: { name, email },
      };
    }
  }
}

function targetBranch() {
  if (process.env.GITHUB_BASE_REF) return process.env.GITHUB_BASE_REF; // pull_request
  if (process.env.GITHUB_REF_TYPE === 'branch') return process.env.GITHUB_REF_NAME; // push
  return 'main';
}

function repoSlug() {
  if (process.env.GITHUB_REPOSITORY) {
    const [owner, repo] = process.env.GITHUB_REPOSITORY.split('/');
    return { owner, repo };
  }
  try {
    const url = git(['remote', 'get-url', 'origin']);
    const m = url.match(/[/:]([^/:]+)\/([^/]+?)(?:\.git)?$/);
    if (m) return { owner: m[1], repo: m[2] };
  } catch { /* no remote in a scratch clone */ }
  return { owner: 'rosteroni', repo: 'brand' };
}

function currentVersion() {
  try { return readJson(PKG_FILE).version ?? '0.0.0'; } catch { return '0.0.0'; }
}

function manifestVersion() {
  try { return readJson(MANIFEST_FILE)['.'] ?? null; } catch { return null; }
}

function compareVersions(a, b) {
  const pa = String(a).split('-')[0].split('.').map(Number);
  const pb = String(b).split('-')[0].split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

function latestTagVersion() {
  let tags = [];
  try { tags = git(['tag', '--list', 'brand-v*']).split('\n').filter(Boolean); } catch { return null; }
  const versions = tags
    .map((tag) => tag.replace(/^brand-v/, ''))
    .filter((version) => /^\d+\.\d+\.\d+/.test(version));
  if (versions.length === 0) return null;
  return versions.sort(compareVersions).at(-1);
}

function emit(result) {
  if (toGithubOutput && process.env.GITHUB_OUTPUT) {
    const lines = [
      `version=${result.version}`,
      `current=${result.current}`,
      `release=${result.release}`,
      `preview=${result.preview}`,
      `pending=${result.pending}`,
      `reason=${result.reason.replace(/\r?\n/g, ' ')}`,
    ];
    appendFileSync(process.env.GITHUB_OUTPUT, lines.join('\n') + '\n');
  }
  if (asJson) {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } else if (result.release) {
    process.stdout.write(result.version + '\n');
  }
}

const current = currentVersion();

if (!existsSync(CONFIG_FILE) || !existsSync(MANIFEST_FILE)) {
  emit({
    version: current,
    current,
    release: false,
    preview: false,
    pending: false,
    reason: 'release-please not configured in this tree (bootstrap or config removed)',
  });
  process.exit(0);
}

// A release PR (or the push that just merged it) has a newer version in
// .release-please-manifest.json than the newest brand-v* tag. release-please
// would otherwise treat that untagged version as a bootstrap and propose yet
// another bump, so report the in-flight version instead.
const pendingVersion = manifestVersion();
const latestTag = latestTagVersion();
if (latestTag && pendingVersion && compareVersions(pendingVersion, latestTag) > 0) {
  emit({
    version: pendingVersion,
    current,
    release: true,
    preview: true,
    pending: true,
    reason: `release PR: ${pendingVersion} is committed but not tagged yet`,
  });
  process.exit(0);
}

const branch = targetBranch();
const { owner, repo } = repoSlug();
const scm = new LocalScm(process.cwd(), { owner, repo, branch });

try {
  const manifest = await Manifest.fromManifest(scm, branch);
  const prs = await manifest.buildPullRequests();
  const pr = prs.find((candidate) => candidate.version);

  if (!pr) {
    emit({
      version: current,
      current,
      release: false,
      preview: true,
      pending: false,
      reason: 'no release-worthy commits since the last release',
    });
  } else {
    emit({
      version: pr.version.toString(),
      current,
      release: true,
      preview: true,
      pending: false,
      reason: pr.title.toString(),
    });
  }
} catch (err) {
  const unconfigured =
    err instanceof FileNotFoundError ||
    (err instanceof ConfigurationError && /manifest/i.test(err.message));
  if (!unconfigured) throw err;
  emit({
    version: current,
    current,
    release: false,
    preview: false,
    pending: false,
    reason: `release-please configuration incomplete: ${err.message}`,
  });
}
