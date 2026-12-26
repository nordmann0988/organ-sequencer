import { MidiEngine, decodeMidi, toHex } from "./midi-engine.js";
import { LocalLibrary } from "./storage.js";

const inSel = document.getElementById("midi-in");
const outSel = document.getElementById("midi-out");
const filterClock = document.getElementById("filter-clock");
const btnRec = document.getElementById("btn-rec");
const btnStop = document.getElementById("btn-stop");
const btnPlay = document.getElementById("btn-play");
const btnPanic = document.getElementById("btn-panic");
const btnSave = document.getElementById("btn-save");
const btnFolder = document.getElementById("btn-folder");
const btnClearLog = document.getElementById("btn-clear-log");
const recNameInput = document.getElementById("rec-name");
const statusEl = document.getElementById("status");
const folderLabel = document.getElementById("folder-label");
const fileListEl = document.getElementById("file-list");
const logEl = document.getElementById("midi-log");
const offlineBadge = document.getElementById("offline-badge");

const library = new LocalLibrary();
let currentRecording = null;
let wakeLock = null;
let lastTriggerTime = 0;

function log(line) {
  logEl.textContent += line + "\n";
  if (logEl.textContent.length > 40000) {
    logEl.textContent = logEl.textContent.slice(-25000);
  }
  logEl.scrollTop = logEl.scrollHeight;
}

async function setWakeLock(active) {
  if (!("wakeLock" in navigator)) return;
  try {
    if (active && !wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    } else if (!active && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    // Non-fatal if wake lock is unavailable
  }
}

const engine = new MidiEngine({
  onPortsChanged: ({ inputs, outputs }) => {
    const prevIn = inSel.value;
    const prevOut = outSel.value;
    inSel.replaceChildren(...inputs.map((p) => new Option(p.name, p.id)));
    outSel.replaceChildren(...outputs.map((p) => new Option(p.name, p.id)));
    if (inputs.some((p) => p.id === prevIn)) inSel.value = prevIn;
    if (outputs.some((p) => p.id === prevOut)) outSel.value = prevOut;
    engine.setInput(inSel.value);
    engine.setOutput(outSel.value);
    if (inputs.length === 0) {
      statusEl.textContent = "Ready — plug in CME U6MIDI Pro to see MIDI ports.";
    } else {
      statusEl.textContent = `Connected: ${inSel.selectedOptions[0]?.text || "MIDI ready"}`;
    }
  },
  onMessage: ({ bytes, timeStamp, offsetMs, count }) => {
    const tLabel = offsetMs !== null ? `+${offsetMs.toFixed(1)}` : timeStamp.toFixed(1);
    log(`[${tLabel}ms] ${decodeMidi(bytes).padEnd(32)} | ${toHex(bytes)}`);
    if (engine.recording) {
      statusEl.textContent = `Recording... (${count} events captured)`;
    }
  },
  onPlaybackState: ({ playing, title, durationMs, completed }) => {
    btnPlay.disabled = playing || !currentRecording;
    btnRec.disabled = playing;
    btnStop.disabled = !playing;
    setWakeLock(playing);
    if (playing) {
      statusEl.textContent = `Playing "${title}" (${(durationMs / 1000).toFixed(1)}s)...`;
      log(`=== PLAYBACK STARTED: ${title} ===`);
    } else {
      statusEl.textContent = completed ? "Playback finished." : "Playback stopped.";
      log(completed ? "=== PLAYBACK FINISHED ===" : "=== PLAYBACK STOPPED ===");
    }
  }
});

inSel.addEventListener("change", () => engine.setInput(inSel.value));
outSel.addEventListener("change", () => engine.setOutput(outSel.value));
filterClock.addEventListener("change", () => { engine.ignoreClock = filterClock.checked; });

btnRec.addEventListener("click", () => {
  engine.startRecording();
  setWakeLock(true);
  btnRec.disabled = true;
  btnRec.classList.add("rec-active");
  btnStop.disabled = false;
  btnPlay.disabled = true;
  btnSave.disabled = true;
  statusEl.textContent = "Recording armed — play on the organ (timer starts on first event)...";
  log("=== RECORDING STARTED ===");
});

btnStop.addEventListener("click", () => {
  if (engine.recording) {
    const title = recNameInput.value.trim() || `Organ Capture ${new Date().toLocaleTimeString()}`;
    currentRecording = engine.stopRecording(title);
    setWakeLock(false);
    btnRec.disabled = false;
    btnRec.classList.remove("rec-active");
    btnStop.disabled = true;
    btnPlay.disabled = currentRecording.events.length === 0;
    btnSave.disabled = currentRecording.events.length === 0;
    statusEl.textContent = `Captured ${currentRecording.events.length} events (${(currentRecording.durationMs / 1000).toFixed(1)}s).`;
    log(`=== RECORDING STOPPED (${currentRecording.events.length} events) ===`);
  } else if (engine.playing) {
    engine.stopPlayback();
  }
});

function triggerPlayback() {
  const now = performance.now();
  if (engine.playing || engine.recording || !currentRecording) return;
  if (now - lastTriggerTime < 1500) return; // Accidental double-tap lockout
  lastTriggerTime = now;
  try {
    engine.play(currentRecording);
  } catch (err) {
    statusEl.textContent = `Playback error: ${err.message}`;
  }
}

btnPlay.addEventListener("click", triggerPlayback);

btnPanic.addEventListener("click", () => {
  engine.stopPlayback();
  statusEl.textContent = "Panic sent (All Notes Off on channels 1-16).";
  log("=== PANIC SENT ===");
});

btnSave.addEventListener("click", async () => {
  if (!currentRecording) return;
  currentRecording.title = recNameInput.value.trim() || currentRecording.title;
  try {
    const res = await library.saveRecording(currentRecording.title, currentRecording);
    statusEl.textContent = res.savedToFolder
      ? `Saved "${res.fileName}" to ${library.folderName}.`
      : `Downloaded "${res.fileName}".`;
    if (res.savedToFolder) await refreshFileList();
  } catch (err) {
    statusEl.textContent = `Save failed: ${err.message}`;
  }
});

async function refreshFileList() {
  const files = await library.listFiles();
  fileListEl.replaceChildren();
  for (const file of files) {
    const li = document.createElement("li");
    li.textContent = file.name;
    li.addEventListener("click", async () => {
      try {
        currentRecording = await library.loadFile(file.handle);
        recNameInput.value = currentRecording.title || file.name.replace(/\.json$/i, "");
        btnPlay.disabled = false;
        btnSave.disabled = false;
        for (const item of fileListEl.children) item.classList.remove("selected");
        li.classList.add("selected");
        statusEl.textContent = `Loaded "${currentRecording.title}" (${currentRecording.events.length} events, ${(currentRecording.durationMs / 1000).toFixed(1)}s).`;
      } catch (err) {
        statusEl.textContent = `Could not load ${file.name}: ${err.message}`;
      }
    });
    fileListEl.append(li);
  }
}

btnFolder.addEventListener("click", async () => {
  try {
    await library.openFolder();
    folderLabel.textContent = `Folder: ${library.folderName}`;
    await refreshFileList();
  } catch (err) {
    if (err.name !== "AbortError") statusEl.textContent = `Folder error: ${err.message}`;
  }
});

btnClearLog.addEventListener("click", () => { logEl.textContent = ""; });

// Pocket clicker / keyboard triggers (ignored while typing in the title box)
window.addEventListener("keydown", (e) => {
  if (document.activeElement === recNameInput) return;
  if (e.key === "PageDown") {
    e.preventDefault();
    triggerPlayback();
  } else if (e.key === "PageUp") {
    e.preventDefault();
    engine.stopPlayback();
  }
});

// Register offline Service Worker
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js")
    .then(() => { offlineBadge.textContent = "Offline-Ready PWA"; })
    .catch((err) => { offlineBadge.textContent = `Cache error: ${err.message}`; });
}

// Start Web MIDI
engine.init().catch((err) => {
  statusEl.textContent = `MIDI Error: ${err.message}`;
});
