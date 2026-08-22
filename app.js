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
const formatSelect = $("format");
const extensionEl = $("extension");
const keepName = $("keepName");
const saveMode = $("saveMode");
const folderRow = $("folderRow");
const pickFolderBtn = $("pickFolder");
const folderLabel = $("folderLabel");
const batchSummary = $("batchSummary");
const fileList = $("fileList");
const saveBtn = $("save");
const resetBtn = $("reset");
const statusEl = $("status");
const installBtn = $("install");

let items = [];
let currentIndex = -1;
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
  drop.addEventListener("click", openFiles);
  drop.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openFiles(); }
  });
  fileInput.addEventListener("change", (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length) loadFiles(files);
  });
  ["dragenter", "dragover"].forEach((ev) =>
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("drag"); })
  );
  ["dragleave", "drop"].forEach((ev) =>
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("drag"); })
  );
  drop.addEventListener("drop", (e) => {
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length) loadFiles(files);
  });
  // also allow dropping anywhere on the page
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => {
    if (e.target.closest("#drop")) return;
    e.preventDefault();
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length) loadFiles(files);
  });
}

async function openFiles() {
  if (typeof window.showOpenFilePicker !== "function") {
    fileInput.click();
    return;
  }
  try {
    const handles = await window.showOpenFilePicker({
      multiple: true,
      types: [{
        description: "Images",
        accept: {
          "image/jpeg": [".jpg", ".jpeg"],
          "image/png": [".png"],
          "image/heic": [".heic", ".heif"],
        },
      }],
    });
    const files = await Promise.all(handles.map((handle) => handle.getFile()));
    loadFiles(files, handles);
  } catch (e) {
    if (e?.name !== "AbortError") fileInput.click();
  }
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

async function loadFiles(files, handles = []) {
  const accepted = files
    .map((file, index) => ({ file, handle: handles[index] || null }))
    .filter(({ file }) => isJpeg(file) || isPng(file) || isHeic(file));
  if (!accepted.length) {
    setStatus("please choose .jpg, .png, or .heic files", "err");
    return;
  }
  if (currentBitmap) currentBitmap.close?.();
  items = accepted;
  currentBitmap = null;
  currentIndex = 0;
  panel.classList.remove("hidden");
  batchSummary.textContent = `${items.length} file${items.length === 1 ? "" : "s"}`;
  fileList.innerHTML = items.map(({ file }, index) =>
    `<option value="${index}">${escapeHtml(file.name)} · ${fmtBytes(file.size)}</option>`
  ).join("");
  fileList.value = "0";
  nameInput.disabled = items.length > 1;
  await loadCurrent();
}

const escapeHtml = (value) => value.replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
}[char]));

async function decodeFile(file) {
  let displayBlob = file;
  if (isHeic(file)) {
    const heic2any = await loadHeic2Any();
    const out = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.95 });
    displayBlob = Array.isArray(out) ? out[0] : out;
  }
  return { displayBlob, bitmap: await createImageBitmap(displayBlob) };
}

async function loadCurrent() {
  const item = items[currentIndex];
  if (!item) return;
  const file = item.file;
  currentFile = file;
  setStatus(isHeic(file) ? "decoding HEIC…" : "");
  origSize.textContent = fmtBytes(file.size);
  try {
    if (currentBitmap) currentBitmap.close?.();
    const decoded = await decodeFile(file);
    currentBitmap = decoded.bitmap;
    if (thumb.src.startsWith("blob:")) URL.revokeObjectURL(thumb.src);
    thumb.src = URL.createObjectURL(decoded.displayBlob);
    origDims.textContent = `${currentBitmap.width} × ${currentBitmap.height}`;
    setStatus("");
  } catch (e) {
    setStatus(e.message || "couldn't decode image", "err");
    origDims.textContent = "—";
    return;
  }

  // default the slider to ~50% of original size, clamped
  const targetKB = Math.max(20, Math.min(2000, Math.round((file.size / 1024) * 0.5)));
  sizeSlider.value = String(targetKB);
  targetLabel.textContent = sizeSlider.value;

  // default filename
  nameInput.value = "";
  nameInput.placeholder = stripExt(file.name) + "_smol";
  updateNamingUi();
  scheduleEstimate();
}

fileList.addEventListener("change", async () => {
  currentIndex = Number(fileList.value);
  await loadCurrent();
});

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
  items = [];
  currentIndex = -1;
  currentFile = null;
  if (currentBitmap) { currentBitmap.close?.(); currentBitmap = null; }
  panel.classList.add("hidden");
  thumb.src = "";
  fileInput.value = "";
  fileList.innerHTML = "";
  setStatus("");
});

function outputExtension(file = currentFile) {
  if (formatSelect.value === "png") return ".png";
  if (keepName.checked && file && /\.jpeg$/i.test(file.name)) return ".jpeg";
  return ".jpg";
}

function updateNamingUi() {
  const ext = outputExtension();
  extensionEl.textContent = ext;
  nameInput.disabled = items.length > 1 || keepName.checked;
  const suffix = keepName.checked ? "" : "_smol";
  const formatExt = ext;
  const example = currentFile ? `${stripExt(currentFile.name)}${suffix}${formatExt}` : `output${formatExt}`;
  nameInput.closest("label").querySelector("small").innerHTML = `output example: <code>${escapeHtml(example)}</code>`;
}

formatSelect.addEventListener("change", () => { updateNamingUi(); scheduleEstimate(); });
keepName.addEventListener("change", updateNamingUi);
saveMode.addEventListener("change", () => {
  folderRow.classList.toggle("hidden", saveMode.value !== "folder");
  if (saveMode.value === "original") {
    keepName.checked = true;
    keepName.disabled = true;
  } else {
    keepName.disabled = false;
  }
  updateNamingUi();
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

// Encode to the selected format, reducing dimensions when quality alone cannot hit the target.
async function compressToTarget(bitmap, targetBytes, format = formatSelect.value) {
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0);

  const mime = format === "png" ? "image/png" : "image/jpeg";
  const toBlob = (q) => new Promise((res) => canvas.toBlob(res, mime, q));

  if (format === "png") {
    let blob = await toBlob();
    if (blob && blob.size <= targetBytes) return { blob, scaled: false, scale: 1 };
    let scale = 1;
    for (let i = 0; i < 10 && blob; i++) {
      scale = Math.max(0.1, Math.min(scale * 0.9, scale * Math.sqrt(targetBytes / blob.size) * 0.96));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      canvas.width = w; canvas.height = h;
      canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
      blob = await toBlob();
      if (blob && blob.size <= targetBytes) return { blob, scaled: true, scale };
      if (scale === 0.1) break;
    }
    return { blob, scaled: scale < 1, scale };
  }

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
  const item = arguments[0] || { file: currentFile };
  const custom = items.length === 1 ? nameInput.value.trim() : "";
  const base = keepName.checked
    ? stripExt(item.file.name)
    : (custom || `${stripExt(item.file.name)}_smol`);
  return base.replace(/\.(jpe?g|png)$/i, "") + outputExtension(item.file);
}

async function saveBlob(blob, filename, item) {
  if (saveMode.value === "original") {
    if (!item.handle) throw new Error("RESELECT_FOR_OVERWRITE");
    if (outputExtension(item.file).toLowerCase() !== item.file.name.slice(item.file.name.lastIndexOf(".")).toLowerCase()) {
      throw new Error("FORMAT_MISMATCH");
    }
    const writable = await item.handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return { mode: "original", path: item.file.name };
  }
  if (saveMode.value === "folder") {
    if (!folderHandle) throw new Error("CHOOSE_FOLDER");
    const fileHandle = await folderHandle.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
    return { mode: "folder", path: `${folderHandle.name}/${filename}` };
  }
  // Downloads fallback; browsers may ask once for permission to download multiple files.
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
  if (!items.length) return;
  saveBtn.disabled = true;
  setStatus(`processing 1 of ${items.length}…`);
  const targetBytes = parseInt(sizeSlider.value, 10) * 1024;
  let saved = 0;
  let totalBytes = 0;
  try {
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      setStatus(`processing ${index + 1} of ${items.length}…`);
      const decoded = await decodeFile(item.file);
      const { blob } = await compressToTarget(decoded.bitmap, targetBytes);
      decoded.bitmap.close?.();
      if (!blob) throw new Error("compression failed");
      await saveBlob(blob, buildFilename(item), item);
      saved++;
      totalBytes += blob.size;
    }
    setStatus(`saved ${saved} file${saved === 1 ? "" : "s"} · ${fmtBytes(totalBytes)} total`, "ok");
  } catch (e) {
    console.error(e);
    const messages = {
      RESELECT_FOR_OVERWRITE: "to overwrite originals, clear and choose the files again by clicking the drop area",
      FORMAT_MISMATCH: "in-place overwrite requires the output format to match each original extension",
      CHOOSE_FOLDER: "choose a destination folder first",
    };
    setStatus(messages[e.message] || `stopped after ${saved} file${saved === 1 ? "" : "s"} — something went wrong`, "err");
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
