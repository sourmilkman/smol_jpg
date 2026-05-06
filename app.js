const $ = (id) => document.getElementById(id);
const drop = $("drop");
const fileInput = $("file");
const panel = $("panel");
const thumb = $("thumb");
const origSize = $("origSize");
const origDims = $("origDims");
const estSize = $("estSize");
const sizeSlider = $("size");
const targetLabel = $("targetLabel");
const nameInput = $("name");
const pickFolderBtn = $("pickFolder");
const folderLabel = $("folderLabel");
const saveBtn = $("save");
const resetBtn = $("reset");
const statusEl = $("status");
const installBtn = $("install");

let currentFile = null;
let currentBitmap = null;
let folderHandle = null;
let estimateTimer = null;

const fmtBytes = (b) => {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(2)} MB`;
};

const setStatus = (msg, kind = "") => {
  statusEl.textContent = msg || "";
  statusEl.className = "status" + (kind ? " " + kind : "");
};

const stripExt = (n) => n.replace(/\.[^.]+$/, "");

function bindDrop() {
  drop.addEventListener("click", () => fileInput.click());
  drop.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); }
  });
  fileInput.addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    if (f) loadFile(f);
  });
  ["dragenter", "dragover"].forEach((ev) =>
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("drag"); })
  );
  ["dragleave", "drop"].forEach((ev) =>
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("drag"); })
  );
  drop.addEventListener("drop", (e) => {
    const f = e.dataTransfer?.files?.[0];
    if (f) loadFile(f);
  });
  // also allow dropping anywhere on the page
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => {
    if (e.target.closest("#drop")) return;
    e.preventDefault();
    const f = e.dataTransfer?.files?.[0];
    if (f) loadFile(f);
  });
}

const isHeic = (f) =>
  /hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name);
const isPng = (f) => /png/i.test(f.type) || /\.png$/i.test(f.name);
const isJpeg = (f) => /jpe?g/i.test(f.type) || /\.jpe?g$/i.test(f.name);

let heicLoader = null;
function loadHeic2Any() {
  if (heicLoader) return heicLoader;
  heicLoader = new Promise((resolve, reject) => {
    if (window.heic2any) return resolve(window.heic2any);
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js";
    s.onload = () => window.heic2any ? resolve(window.heic2any) : reject(new Error("heic2any failed to load"));
    s.onerror = () => reject(new Error("couldn't fetch heic decoder — are you online?"));
    document.head.appendChild(s);
  });
  return heicLoader;
}

async function loadFile(file) {
  if (!isJpeg(file) && !isPng(file) && !isHeic(file)) {
    setStatus("please choose a .jpg, .png, or .heic file", "err");
    return;
  }
  currentFile = file;
  setStatus("");
  panel.classList.remove("hidden");
  origSize.textContent = fmtBytes(file.size);

  // Convert HEIC → JPEG blob for preview + decoding.
  let displayBlob = file;
  if (isHeic(file)) {
    setStatus("decoding HEIC…");
    try {
      const heic2any = await loadHeic2Any();
      const out = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.95 });
      displayBlob = Array.isArray(out) ? out[0] : out;
      setStatus("");
    } catch (e) {
      setStatus(e.message || "couldn't decode HEIC", "err");
      return;
    }
  }

  thumb.src = URL.createObjectURL(displayBlob);

  try {
    if (currentBitmap) currentBitmap.close?.();
    currentBitmap = await createImageBitmap(displayBlob);
    origDims.textContent = `${currentBitmap.width} × ${currentBitmap.height}`;
  } catch {
    origDims.textContent = "—";
  }

  // default the slider to ~50% of original size, clamped
  const targetKB = Math.max(20, Math.min(2000, Math.round((file.size / 1024) * 0.5)));
  sizeSlider.value = String(targetKB);
  targetLabel.textContent = String(targetKB);

  // default filename
  nameInput.value = "";
  nameInput.placeholder = stripExt(file.name) + "_smol";

  scheduleEstimate();
}

function scheduleEstimate() {
  clearTimeout(estimateTimer);
  estSize.textContent = "estimating…";
  estimateTimer = setTimeout(() => estimate().catch(() => {}), 250);
}

sizeSlider.addEventListener("input", () => {
  targetLabel.textContent = sizeSlider.value;
  scheduleEstimate();
});

resetBtn.addEventListener("click", () => {
  currentFile = null;
  if (currentBitmap) { currentBitmap.close?.(); currentBitmap = null; }
  panel.classList.add("hidden");
  thumb.src = "";
  fileInput.value = "";
  setStatus("");
});

// Try File System Access API for save folder
const supportsFsAccess = typeof window.showDirectoryPicker === "function";
if (!supportsFsAccess) {
  pickFolderBtn.disabled = true;
  pickFolderBtn.title = "your browser doesn't support choosing a save folder; the file will download instead";
}

pickFolderBtn.addEventListener("click", async () => {
  try {
    folderHandle = await window.showDirectoryPicker({ mode: "readwrite" });
    folderLabel.textContent = `→ ${folderHandle.name}`;
  } catch (e) {
    if (e?.name !== "AbortError") setStatus("couldn't open folder picker", "err");
  }
});

// Compress the current bitmap to a target size in bytes via binary-search on JPEG quality.
async function compressToTarget(bitmap, targetBytes) {
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0);

  const toBlob = (q) => new Promise((res) => canvas.toBlob(res, "image/jpeg", q));

  // First check: at quality 0.92, are we already under target?
  let high = 0.95, low = 0.05;
  let best = await toBlob(high);
  if (best && best.size <= targetBytes) {
    return { blob: best, quality: high, scaled: false };
  }

  // Binary search for quality
  let result = best;
  for (let i = 0; i < 8; i++) {
    const mid = (low + high) / 2;
    const blob = await toBlob(mid);
    if (!blob) break;
    if (blob.size > targetBytes) high = mid; else { low = mid; result = blob; }
  }
  if (result && result.size <= targetBytes) {
    return { blob: result, quality: low, scaled: false };
  }

  // If still too big at low quality, downscale and retry.
  let scale = 0.85;
  let last = result;
  while (scale > 0.15) {
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    canvas.width = w; canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);

    let lo = 0.4, hi = 0.9, found = null;
    for (let i = 0; i < 7; i++) {
      const mid = (lo + hi) / 2;
      const blob = await toBlob(mid);
      if (!blob) break;
      if (blob.size > targetBytes) hi = mid; else { lo = mid; found = blob; }
    }
    if (found) return { blob: found, quality: lo, scaled: true, scale };
    last = await toBlob(0.4);
    scale -= 0.15;
  }
  return { blob: last, quality: 0.4, scaled: true, scale };
}

async function estimate() {
  if (!currentBitmap) return;
  const targetBytes = parseInt(sizeSlider.value, 10) * 1024;
  try {
    const { blob } = await compressToTarget(currentBitmap, targetBytes);
    if (blob) estSize.textContent = fmtBytes(blob.size);
  } catch {
    estSize.textContent = "—";
  }
}

function buildFilename() {
  const base = (nameInput.value.trim() || (stripExt(currentFile.name) + "_smol"));
  return base.replace(/\.jpe?g$/i, "") + ".jpg";
}

async function saveBlob(blob, filename) {
  // 1) Folder chosen via FS Access API
  if (folderHandle) {
    const fileHandle = await folderHandle.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
    return { mode: "folder", path: `${folderHandle.name}/${filename}` };
  }
  // 2) Try save-file picker (user picks per-save), if available
  if (typeof window.showSaveFilePicker === "function") {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: "JPEG image", accept: { "image/jpeg": [".jpg", ".jpeg"] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { mode: "picker", path: handle.name };
    } catch (e) {
      if (e?.name !== "AbortError") {
        // fall through to download
      } else {
        return { mode: "abort" };
      }
    }
  }
  // 3) Fallback: trigger a browser download
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { mode: "download", path: filename };
}

saveBtn.addEventListener("click", async () => {
  if (!currentFile || !currentBitmap) return;
  saveBtn.disabled = true;
  setStatus("shrinking…");
  const targetBytes = parseInt(sizeSlider.value, 10) * 1024;
  try {
    const { blob, scaled, scale } = await compressToTarget(currentBitmap, targetBytes);
    if (!blob) throw new Error("compression failed");
    const filename = buildFilename();
    const out = await saveBlob(blob, filename);
    if (out.mode === "abort") {
      setStatus("save cancelled");
    } else {
      const note = scaled ? ` (scaled to ${Math.round(scale * 100)}%)` : "";
      setStatus(`saved ${out.path} — ${fmtBytes(blob.size)}${note}`, "ok");
    }
  } catch (e) {
    console.error(e);
    setStatus("something went wrong while saving", "err");
  } finally {
    saveBtn.disabled = false;
  }
});

// PWA install prompt
let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  installBtn.classList.remove("hidden");
});
installBtn.addEventListener("click", async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  installBtn.classList.add("hidden");
});
window.addEventListener("appinstalled", () => installBtn.classList.add("hidden"));

// Service worker
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

bindDrop();
