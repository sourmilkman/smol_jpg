## Project
smol jpg — an installable PWA that shrinks JPEG files to a target file size, entirely client-side. Drag-drop a jpeg, pick a target KB, save.

## Stack
Vanilla HTML/CSS/JS, no build step. Service Worker for offline + install. Web APIs: Canvas (`toBlob`), File System Access (`showDirectoryPicker`, `showSaveFilePicker`), `createImageBitmap`, drag-and-drop.

## Structure
- Root: HTML/CSS/JS source files served as-is.
- `icons/`: app icon (SVG, used by manifest + favicon).
- No bundler; intended for direct GitHub Pages deploy.

## Key Files
- `index.html` — UI markup: drop zone, panel with slider, filename, folder picker, save action.
- `styles.css` — dark theme, gradient accents, range slider styling.
- `app.js` — drag/drop handling, compression via canvas with binary-search on quality and downscale fallback, save via FS Access API or download fallback, PWA install prompt + SW registration.
- `sw.js` — cache-first service worker for offline use.
- `manifest.webmanifest` — PWA manifest (SVG icon).
- `icons/icon.svg` — app icon.
- `README.md` — usage + deploy instructions.

## Conventions
- ES modules not used; single global script (`app.js`).
- Lowercase, terse copy in UI.
- Compression target is in KB on the slider; internal math uses bytes.
- Default filename: `<original>_smol.jpg` when name field is empty.

## State
Working. Folder picker requires Chromium; other browsers fall back to download. PNG icons not generated — manifest references SVG only (Chromium 99+ accepts SVG icons for install).

## Commands
Serve locally for SW + install:
```
npx serve .
# or
python -m http.server 8080
```
Deploy: push to GitHub, enable Pages on `main` / root.
