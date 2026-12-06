# Rosteroni brand

Source of truth for Rosteroni's brand assets and design tokens. Nothing in
`rosteroni.com`, `docs`, the application, or the mobile apps should originate
brand art — they consume this repository's published artifacts.

## Layout

```
src/svg/       SVG masters (light/dark logo, mark, favicon, OG template)
src/tokens/    tokens.json in W3C design-token (DTCG) format
scripts/       validate, build, verify
dist/          generated: web/, ios/, android/, raster/, manifest.json
```

## Develop

```bash
npm install
npm run build     # validate + emit every platform derivative
npm run verify    # re-hash dist/ and compare against manifest.json
```

Every emitted file is recorded with a SHA-256 in `dist/manifest.json`.

## Release

Releases are automated with release-please. Merge conventional-commit PRs into
`main`; release-please opens a release PR that bumps `package.json`,
`.release-please-manifest.json` and `CHANGELOG.md`. Merging that PR tags
`brand-vX.Y.Z` and creates the GitHub Release. CI runs on every pull request
and on every push to `main` but never publishes. The Release workflow also runs
on every push to `main`; when release-please cuts a release it publishes the npm
package and attaches the release assets (zip + manifest).

Publishing happens only from `main` — a pull request never publishes to npm.

Squash-merge with the PR title as the commit subject. Do not tag by hand.

Version mapping while `< 1.0.0`:

| PR title | Bump | Example |
| --- | --- | --- |
| `fix:`, `perf:`, `revert:` | patch | 0.1.0 → 0.1.1 |
| `feat:` | patch (`bump-patch-for-minor-pre-major`) | 0.1.0 → 0.1.1 |
| `feat!:`, or any type with a `BREAKING CHANGE:` footer | minor | 0.1.0 → 0.2.0 |
| `docs:`, `chore:`, `ci:`, `test:`, `build:`, `style:`, `refactor:` | none | no release |

`feat!:` is the canonical way to signal a visual-identity change; a
`BREAKING CHANGE:` footer is accepted as a secondary path. To request an
explicit version, add a `Release-As: X.Y.Z` footer to a commit on `main`.
Published versions are immutable. Never reuse a version number.

## Consuming

**Astro (sites, docs)**

```bash
npm i @rosteroni/brand@0.1.0
```

```js
import '@rosteroni/brand/tokens.css';
```

**React Native**

```js
import { tokens, assets } from '@rosteroni/brand';
```

**iOS (Swift Package Manager)** — the repository is a valid SPM package at the
release tag; see `dist/ios/`.

**Android** — download the release zip for the pinned version and merge
`dist/android/res/` into your module's resources.

**Anything else** — fetch `brand-X.Y.Z.zip` from the GitHub Release; it is
public and requires no authentication.

## License

All rights reserved — see [LICENSE](LICENSE) and [TRADEMARK.md](TRADEMARK.md).
The assets are published for use by Rosteroni and to refer to Rosteroni; they
are not open source.
