## Project
smol jpg — an installable PWA that shrinks images to a target JPEG file size entirely client-side with no uploads. Supports jpg, png, and heic inputs; all outputs are JPEG.

## Stack
Vanilla HTML/CSS/JS, no build step or dependencies. Service Worker for offline capability and installability. Web APIs: Canvas (`toBlob`), File System Access API (`showDirectoryPicker`, `showSaveFilePicker`), `createImageBitmap`, drag-and-drop. HEIC decoding via lazy-loaded `heic2any` from jsDelivr CDN.

## Structure
- **Root:** HTML/CSS/JS source files served directly, no bundler.
- **`icons/`:** SVG icon for manifest and favicon.
- Minimal flat layout designed for direct GitHub Pages deployment.

## Key Files
- **`index.html`** — Drag-drop zone, image preview, target-size slider (KB), optional filename input, folder picker button, save action, install prompt, status display.
- **`app.js`** — File and drag-drop handlers, format detection (jpg/png/heic), PNG decode via `createImageBitmap`, HEIC lazy-load of `heic2any`, binary-search JPEG quality compression with progressive downscaling, File System Access API save with browser download fallback, PWA install prompt, Service Worker registration.
- **`styles.css`** — Dark theme with gradient accents, responsive layout, custom range slider styling.
- **`sw.js`** — Cache-first Service Worker for offline operation.
- **`manifest.webmanifest`** — PWA manifest for installability.
- **`icons/icon.svg`** — App icon.

## Conventions
- Global namespace, no ES modules. DOM accessed via `$()` helper.
- Lowercase naming, terse status messages via `setStatus(msg, kind)`.
- Slider target in KB; compression math uses bytes internally.
- Default filename: `<original>_smol.jpg` when name field is empty.

## State
Fully working. Chromium (Chrome, Edge, Brave, Opera) gets complete feature set including folder picker. Firefox and Safari support drag-drop, compression, and browser download; folder picker falls back to standard download. Service Worker and install prompt require HTTPS or localhost. HEIC decoding requires network on first use (decoder cached by browser thereafter).

## Commands
Serve locally (required for Service Worker and install):
```bash
npx serve .
# or
python -m http.server 8080
```
Deploy to GitHub Pages: push to repo, then enable Pages in **Settings → Pages** with branch `main` / root.
