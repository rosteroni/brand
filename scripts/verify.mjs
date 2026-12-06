#!/usr/bin/env node
// Reads the manifest back and re-hashes the tree. A publish is not done until this passes.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const DIST = 'dist';
const manifest = JSON.parse(readFileSync(`${DIST}/manifest.json`, 'utf8'));
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const errors = [];

try {
  const version = readFileSync(`${DIST}/VERSION`, 'utf8').trim();
  if (manifest.version !== version) {
    errors.push(`manifest.version ${manifest.version} does not match dist/VERSION ${version}`);
  }
} catch {
  errors.push('dist/VERSION is missing');
}

for (const [rel, meta] of Object.entries(manifest.files)) {
  const abs = path.join(DIST, rel);
  let actual;
  try { actual = sha(abs); } catch { errors.push(`missing from dist: ${rel}`); continue; }
  if (actual !== meta.sha256) errors.push(`hash mismatch: ${rel}`);
}

const onDisk = new Set();
(function walk(dir) {
  for (const e of readdirSync(dir)) {
    const p = path.join(dir, e);
    if (statSync(p).isDirectory()) walk(p);
    else onDisk.add(path.relative(DIST, p));
  }
})(DIST);
for (const rel of onDisk) if (rel !== 'manifest.json' && !manifest.files[rel]) errors.push(`unmanifested file: ${rel}`);

if (errors.length) {
  errors.forEach((e) => console.error(`✖  ${e}`));
  process.exit(1);
}
console.log(`✔ verify: ${Object.keys(manifest.files).length} files match manifest for ${manifest.name}@${manifest.version}`);
