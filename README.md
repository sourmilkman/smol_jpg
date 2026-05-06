# smol jpg

A tiny installable PWA that shrinks images to a target JPEG file size. Drag a jpg, png, or heic in, pick a size with the slider, save it. All processing happens locally in your browser — nothing is uploaded.

## Features

- Drag-and-drop (or click) to load `.jpg` / `.jpeg`, `.png`, or `.heic` / `.heif`
- PNG and HEIC inputs are decoded and re-encoded to JPEG (HEIC decoder is loaded on demand from a CDN the first time you drop a HEIC file)
- Slider to pick a target size in KB (live size estimate)
- Optional custom file name (defaults to `<original>_smol.jpg`)
- Optional save folder via the File System Access API (Chromium); falls back to a normal browser download elsewhere
- Installable PWA, works offline once loaded
- Pure HTML/CSS/JS — no build step

## How target size works

JPEG quality and file size aren't linear, so the app binary-searches the JPEG quality to land at or under the target. If the lowest quality is still too large for the target, the image is progressively downscaled and re-tested.

## Run locally

Just open `index.html` in a modern browser. For service-worker / install prompt to work the page should be served over `http://localhost` or `https://`. Quick option:

```bash
npx serve .
# or
python -m http.server 8080
```

## Deploy to GitHub Pages

1. Push this folder to a new GitHub repo.
2. In the repo: **Settings → Pages → Build from branch → `main` / `(root)`**.
3. Open the published URL. The first load registers the service worker; afterwards Chromium will offer the **install** button in the footer.

## Browser support

- **Chromium (Chrome / Edge / Brave / Opera):** full feature set including "choose folder…"
- **Firefox / Safari:** drag-drop, slider, compression, and download all work; the folder picker falls back to a regular download.

## License

MIT
