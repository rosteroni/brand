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

Tag `brand-vX.Y.Z` on `main`. CI validates, builds, publishes the npm package
with OIDC provenance, and attaches the zip + manifest to a GitHub Release.

Version policy:

- **major** — visual identity change (new logo/mascot/palette)
- **minor** — new asset or token added
- **patch** — correction to an existing asset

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
