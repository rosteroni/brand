#!/usr/bin/env node
// Fails the build on anything that would make a published artifact wrong or illegal.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const REQUIRED = [
  'src/svg/logo-light.svg',
  'src/svg/logo-dark.svg',
  'src/svg/mark.svg',
  'src/svg/favicon.svg',
  'src/svg/og-template.svg',
  'src/tokens/tokens.json',
  'LICENSE',
  'TRADEMARK.md',
];
const FONT_EXT = ['.woff', '.woff2', '.ttf', '.otf', '.eot'];
const errors = [];
const warnings = [];

for (const f of REQUIRED) if (!existsSync(f)) errors.push(`missing required file: ${f}`);

// SVG discipline: viewBox, no raster payloads, no text (must be outlines)
for (const f of readdirSync('src/svg').filter((f) => f.endsWith('.svg'))) {
  const svg = readFileSync(path.join('src/svg', f), 'utf8');
  if (!/viewBox=/.test(svg)) errors.push(`${f}: no viewBox (breaks every platform derivative)`);
  if (/data:image\/(png|jpe?g|webp)/i.test(svg)) errors.push(`${f}: embeds a raster image`);
  for (const tag of ['text', 'tspan', 'foreignObject'])
    if (new RegExp(`<${tag}[\\s>]`).test(svg)) errors.push(`${f}: contains <${tag}> — convert text to outlines`);
  if (/url\(#/.test(svg) && !/og-template/.test(f)) warnings.push(`${f}: uses gradients/filters; android vector conversion is skipped for these`);
}

// Font licensing: never redistribute a font we do not own
const walk = (dir) => {
  for (const e of readdirSync(dir)) {
    if (['node_modules', 'dist', '.git'].includes(e)) continue;
    const p = path.join(dir, e);
    if (statSync(p).isDirectory()) walk(p);
    else if (FONT_EXT.includes(path.extname(e).toLowerCase()))
      errors.push(`font file present: ${p} — shipping fonts requires a redistribution license`);
  }
};
walk('.');

// Token integrity
try {
  const tokens = JSON.parse(readFileSync('src/tokens/tokens.json', 'utf8'));
  const leaves = [];
  (function visit(node, trail) {
    for (const [k, v] of Object.entries(node)) {
      if (v && typeof v === 'object' && ('$value' in v || 'value' in v)) leaves.push(trail.concat(k).join('.'));
      else if (v && typeof v === 'object') visit(v, trail.concat(k));
    }
  })(tokens, []);
  if (leaves.length === 0) errors.push('tokens.json: no tokens found');
  if (process.env.VERBOSE) console.log(`  ${leaves.length} tokens`);
} catch (e) {
  errors.push(`tokens.json: ${e.message}`);
}

// Both logo variants must exist in matching pairs (Starlight consumes light+dark)
const light = readFileSync('src/svg/logo-light.svg', 'utf8');
const dark = readFileSync('src/svg/logo-dark.svg', 'utf8');
if (light.length === dark.length && light === dark) errors.push('logo-light and logo-dark are identical');

for (const w of warnings) console.warn(`⚠️  ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`✖  ${e}`);
  console.error(`\nvalidate: ${errors.length} error(s)`);
  process.exit(1);
}
console.log('✔ validate: brand sources OK');
