import { MidiEngine, toHex } from "./midi-engine.js";
import { OrganStore } from "./storage.js";

const store = new OrganStore();

// Views & Header
const viewServices = document.getElementById("view-services");
const viewPlayer = document.getElementById("view-player");
const viewAdmin = document.getElementById("view-admin");
const headerTitle = document.getElementById("header-title");
const midiDot = document.getElementById("midi-dot");
const btnBackServices = document.getElementById("btn-back-services");
const btnToggleAdmin = document.getElementById("btn-toggle-admin");

// Clergy Service Picker & Player
const serviceListEl = document.getElementById("service-list");
const emptyServicesEl = document.getElementById("empty-services");
const playerTitleEl = document.getElementById("player-service-title");
const playerDateEl = document.getElementById("player-service-date");
const playerBannerEl = document.getElementById("player-banner");
const queueListEl = document.getElementById("queue-list");
const clergyPlayBtn = document.getElementById("clergy-play");
const clergyPlayFill = document.getElementById("clergy-play-fill");
const clergyPlayLabel = document.getElementById("clergy-play-label");
const clergyStopBtn = document.getElementById("clergy-stop");
const clergyPrevBtn = document.getElementById("clergy-prev");
const clergyNextBtn = document.getElementById("clergy-next");

// Admin Controls
const inSel = document.getElementById("midi-in");
const outSel = document.getElementById("midi-out");
const offlineBadge = document.getElementById("offline-badge");
const adminStatus = document.getElementById("admin-status");
const btnZeroNow = document.getElementById("btn-zero-now");
const chkZeroPoint = document.getElementById("chk-zero-point");
const exprLevelInput = document.getElementById("expr-level");
const btnRec = document.getElementById("btn-rec");
const btnStop = document.getElementById("btn-stop");
const btnTestPlay = document.getElementById("btn-test-play");
const btnPanic = document.getElementById("btn-panic");
const recTitleInput = document.getElementById("rec-title");
const btnSaveTrack = document.getElementById("btn-save-track");
const btnClearLog = document.getElementById("btn-clear-log");
const logEl = document.getElementById("midi-log");

// Admin Services & Library
const editServiceSelect = document.getElementById("edit-service-select");
const btnNewService = document.getElementById("btn-new-service");
const btnDeleteService = document.getElementById("btn-delete-service");
const svcTitleInput = document.getElementById("svc-title");
const svcDateInput = document.getElementById("svc-date");
const btnSaveService = document.getElementById("btn-save-service");
const addTrackSelect = document.getElementById("add-track-select");
const btnAddTrack = document.getElementById("btn-add-track");
const svcTracksList = document.getElementById("svc-tracks-list");
const btnExportBackup = document.getElementById("btn-export-backup");
const btnImportTrigger = document.getElementById("btn-import-trigger");
const importFileInput = document.getElementById("import-file-input");
const libraryListEl = document.getElementById("library-list");

// App State
let currentView = "services"; // "services" | "player" | "admin"
let allTracks = [];
let allServices = [];
let activeService = null;
let activeQueueTracks = [];
let cursorIndex = 0;
let draftRecording = null;
let editingService = null;
let wakeLock = null;
let dimTimer = null;
let lastTriggerTime = 0;
let progressRaf = null;

function formatDuration(ms) {
  const sec = Math.max(0, Math.round((ms || 0) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function log(line) {
  logEl.textContent += line + "\n";
  if (logEl.textContent.length > 40000) logEl.textContent = logEl.textContent.slice(-25000);
  logEl.scrollTop = logEl.scrollHeight;
}

// Play button progress-bar visual helper
function setPlayButtonVisual(mode, ratio = 0) {
  const pct = `${(Math.max(0, Math.min(1, ratio)) * 100).toFixed(2)}%`;
  if (mode === "playing") {
    clergyPlayBtn.classList.add("in-progress");
    clergyPlayBtn.classList.remove("paused");
    clergyPlayFill.style.width = pct;
    clergyPlayLabel.textContent = "|| Pause...";
  } else if (mode === "paused") {
    clergyPlayBtn.classList.add("in-progress", "paused");
    clergyPlayFill.style.width = pct;
    clergyPlayLabel.textContent = "▶ Resume";
  } else {
    clergyPlayBtn.classList.remove("in-progress", "paused");
    clergyPlayFill.style.width = "0%";
    clergyPlayLabel.textContent = "▶ PLAY";
  }
}

function stopProgressLoop() {
  if (progressRaf !== null) {
    cancelAnimationFrame(progressRaf);
    progressRaf = null;
  }
}

function startProgressLoop() {
  stopProgressLoop();
  const tick = () => {
    if (!engine.playing || currentView !== "player") {
      progressRaf = null;
      return;
    }
    const { ratio } = engine.getProgress();
    clergyPlayFill.style.width = `${(ratio * 100).toFixed(2)}%`;
    progressRaf = requestAnimationFrame(tick);
  };
  progressRaf = requestAnimationFrame(tick);
}

// Keep screen awake & manage Sanctuary Dim (dims gently after 3 min idle)
async function updateWakeLock(shouldHold) {
  if (!("wakeLock" in navigator)) return;
  try {
    if (shouldHold && !wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    } else if (!shouldHold && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch { /* non-fatal */ }
}

function resetSanctuaryDim() {
  document.body.classList.remove("sanctuary-dim");
  clearTimeout(dimTimer);
  if (currentView === "player" && !engine.playing) {
    dimTimer = setTimeout(() => document.body.classList.add("sanctuary-dim"), 180000);
  }
}

["pointerdown", "keydown", "touchstart"].forEach((evt) =>
  window.addEventListener(evt, resetSanctuaryDim, { passive: true })
);

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && currentView === "player") {
    updateWakeLock(true);
  }
});

// MIDI Engine
const engine = new MidiEngine({
  onPortsChanged: ({ inputs, outputs }) => {
    const prevIn = inSel.value;
    const prevOut = outSel.value;
    inSel.replaceChildren(...inputs.map((p) => new Option(p.name, p.id)));
    outSel.replaceChildren(...outputs.map((p) => new Option(p.name, p.id)));

    const preferredIn = inputs.find((p) => p.id === prevIn) || inputs.find((p) => /u6midi/i.test(p.name)) || inputs[0];
    const preferredOut = outputs.find((p) => p.id === prevOut) || outputs.find((p) => /u6midi/i.test(p.name)) || outputs[0];

    if (preferredIn) inSel.value = preferredIn.id;
    if (preferredOut) outSel.value = preferredOut.id;
    engine.setInput(inSel.value);
    engine.setOutput(outSel.value);

    const connected = outputs.length > 0;
    midiDot.classList.toggle("ok", connected);
    adminStatus.textContent = connected
      ? `Connected: ${outSel.selectedOptions[0]?.text}`
      : "No MIDI interface detected — connect CME U6MIDI Pro.";
  },
  onMessage: ({ bytes, decoded, timeStamp, offsetMs, count }) => {
    const tLabel = offsetMs !== null ? `+${offsetMs.toFixed(0)}ms` : `${timeStamp.toFixed(0)}ms`;
    log(`[${tLabel.padStart(9)}] ${decoded.padEnd(38)} | ${toHex(bytes)}`);
    if (engine.recording) adminStatus.textContent = `Recording... (${count} events)`;
  },
  onPlaybackState: ({ playing, paused, title, durationMs, elapsedMs, completed }) => {
    if (playing) {
      resetSanctuaryDim();
      playerBannerEl.classList.add("playing");
      playerBannerEl.classList.remove("paused");
      playerBannerEl.textContent = `Playing: ${title} (${formatDuration(durationMs)})`;
      adminStatus.textContent = `Playing "${title}"...`;
      if (currentView === "player") {
        const { ratio } = engine.getProgress();
        setPlayButtonVisual("playing", ratio);
        startProgressLoop();
      }
    } else if (paused) {
      stopProgressLoop();
      playerBannerEl.classList.remove("playing");
      playerBannerEl.classList.add("paused");
      playerBannerEl.textContent = `Paused: ${title} (${formatDuration(elapsedMs)} / ${formatDuration(durationMs)})`;
      adminStatus.textContent = `Paused "${title}".`;
      if (currentView === "player") {
        const { ratio } = engine.getProgress();
        setPlayButtonVisual("paused", ratio);
      }
      resetSanctuaryDim();
    } else {
      stopProgressLoop();
      playerBannerEl.classList.remove("playing", "paused");
      setPlayButtonVisual("idle", 0);
      if (completed && currentView === "player" && activeQueueTracks.length > 0) {
        if (cursorIndex < activeQueueTracks.length - 1) {
          cursorIndex++;
          playerBannerEl.textContent = `Finished. Next up: ${activeQueueTracks[cursorIndex].title}`;
        } else {
          playerBannerEl.textContent = "Service queue complete.";
        }
      } else {
        playerBannerEl.textContent = completed
          ? "Playback finished."
          : "Performance aborted (All Notes Off sent).";
      }
      adminStatus.textContent = completed ? "Playback finished." : "Playback stopped.";
      resetSanctuaryDim();
    }

    if (currentView === "player") renderQueue();
    btnRec.disabled = playing || paused;
    btnTestPlay.disabled = playing || paused || !draftRecording;
  }
});

// Navigation
function setView(view) {
  if (engine.playing || engine.paused) engine.stopPlayback();
  stopProgressLoop();
  setPlayButtonVisual("idle", 0);
  currentView = view;
  viewServices.classList.toggle("hidden", view !== "services");
  viewPlayer.classList.toggle("hidden", view !== "player");
  viewAdmin.classList.toggle("hidden", view !== "admin");
  btnBackServices.classList.toggle("hidden", view !== "player");
  btnToggleAdmin.textContent = view === "admin" ? "← Clergy View" : "⚙ Organist";
  headerTitle.textContent = view === "admin" ? "Organist Admin" : "Organ Service Music";
  updateWakeLock(view === "player");
  resetSanctuaryDim();
}

btnBackServices.addEventListener("click", () => setView("services"));
btnToggleAdmin.addEventListener("click", async () => {
  if (currentView === "admin") {
    await refreshData();
    setView("services");
  } else {
    await refreshData();
    renderAdminServices();
    renderAdminLibrary();
    setView("admin");
  }
});

// Data Loading & Clergy Service Picker
async function refreshData() {
  [allTracks, allServices] = await Promise.all([store.listTracks(), store.listServices()]);
  renderServicePicker();
}

function findNearestServiceId(services) {
  if (!services.length) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let best = services[0];
  let bestDiff = Infinity;
  for (const svc of services) {
    const d = new Date(`${svc.date}T00:00:00`);
    const diff = Math.abs(d - today);
    if (diff < bestDiff) { bestDiff = diff; best = svc; }
  }
  return best.id;
}

function renderServicePicker() {
  serviceListEl.replaceChildren();
  emptyServicesEl.classList.toggle("hidden", allServices.length > 0);
  const nearestId = findNearestServiceId(allServices);

  for (const svc of allServices) {
    const btn = document.createElement("button");
    btn.className = `service-card${svc.id === nearestId ? " nearest" : ""}`;
    const count = svc.trackIds?.length || 0;
    btn.innerHTML = `
      <div>
        <div class="service-title"></div>
        <div class="service-meta"></div>
      </div>
      ${svc.id === nearestId ? '<span class="pill">Suggested</span>' : ""}
    `;
    btn.querySelector(".service-title").textContent = svc.title;
    btn.querySelector(".service-meta").textContent = `${svc.date} • ${count} ${count === 1 ? "piece" : "pieces"}`;
    btn.addEventListener("click", () => openServicePlayer(svc));
    serviceListEl.append(btn);
  }
}

// Clergy Service Queue Player
function openServicePlayer(svc) {
  activeService = svc;
  const trackMap = new Map(allTracks.map((t) => [t.id, t]));
  activeQueueTracks = (svc.trackIds || []).map((id) => trackMap.get(id)).filter(Boolean);
  cursorIndex = 0;
  playerTitleEl.textContent = svc.title;
  playerDateEl.textContent = svc.date;
  playerBannerEl.textContent = activeQueueTracks.length
    ? `Next up: ${activeQueueTracks[0].title}`
    : "This service has no tracks yet.";
  setView("player");
  renderQueue();
}

function renderQueue() {
  queueListEl.replaceChildren();
  const busy = engine.playing || engine.paused;

  activeQueueTracks.forEach((trk, idx) => {
    const li = document.createElement("li");
    li.className = "queue-item";
    if (idx === cursorIndex) li.classList.add("active");
    if (idx < cursorIndex) li.classList.add("done");

    const left = document.createElement("span");
    left.textContent = `${idx + 1}. ${trk.title}`;
    const right = document.createElement("span");
    if (idx === cursorIndex) {
      right.className = "cursor-tag";
      right.textContent = engine.playing ? "PLAYING" : engine.paused ? "PAUSED" : "▶ NEXT";
    } else {
      right.className = "muted";
      right.textContent = formatDuration(trk.durationMs);
    }

    li.append(left, right);
    li.addEventListener("click", () => {
      if (busy) return;
      cursorIndex = idx;
      playerBannerEl.textContent = `Selected: ${trk.title}`;
      renderQueue();
    });
    queueListEl.append(li);
  });

  clergyPlayBtn.disabled = !activeQueueTracks[cursorIndex];
  clergyPrevBtn.disabled = busy || cursorIndex <= 0;
  clergyNextBtn.disabled = busy || cursorIndex >= activeQueueTracks.length - 1;
}

function triggerClergyPlayOrPause() {
  const now = performance.now();
  if (now - lastTriggerTime < 400) return; // Short bounce guard
  lastTriggerTime = now;

  if (engine.playing) {
    engine.pause();
    return;
  }
  if (engine.paused) {
    try {
      engine.resume();
    } catch (err) {
      playerBannerEl.textContent = `Cannot resume: ${err.message}`;
    }
    return;
  }
  if (!activeQueueTracks[cursorIndex]) return;
  try {
    engine.play(activeQueueTracks[cursorIndex]);
    renderQueue();
  } catch (err) {
    playerBannerEl.textContent = `Cannot play: ${err.message}`;
  }
}

clergyPlayBtn.addEventListener("click", triggerClergyPlayOrPause);
clergyStopBtn.addEventListener("click", () => {
  engine.stopPlayback();
  setPlayButtonVisual("idle", 0);
  renderQueue();
});
clergyPrevBtn.addEventListener("click", () => {
  if (engine.playing || engine.paused || cursorIndex <= 0) return;
  cursorIndex--;
  playerBannerEl.textContent = `Selected: ${activeQueueTracks[cursorIndex].title}`;
  renderQueue();
});
clergyNextBtn.addEventListener("click", () => {
  if (engine.playing || engine.paused || cursorIndex >= activeQueueTracks.length - 1) return;
  cursorIndex++;
  playerBannerEl.textContent = `Selected: ${activeQueueTracks[cursorIndex].title}`;
  renderQueue();
});

// Remote clicker & keyboard bindings in Clergy Player view
window.addEventListener("keydown", (e) => {
  if (currentView !== "player") return;
  if (e.key === "PageDown" || e.key === " " || e.key === "Enter") {
    e.preventDefault();
    triggerClergyPlayOrPause();
  } else if (e.key === "PageUp" || e.key === "Escape") {
    e.preventDefault();
    engine.stopPlayback();
    setPlayButtonVisual("idle", 0);
    renderQueue();
  } else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
    e.preventDefault();
    clergyNextBtn.click();
  } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
    e.preventDefault();
    clergyPrevBtn.click();
  }
});

// Admin Tabs
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    const tab = btn.dataset.tab;
    document.getElementById("tab-record").classList.toggle("hidden", tab !== "record");
    document.getElementById("tab-services").classList.toggle("hidden", tab !== "services");
    document.getElementById("tab-library").classList.toggle("hidden", tab !== "library");
  });
});

// Admin: MIDI & Recording
inSel.addEventListener("change", () => engine.setInput(inSel.value));
outSel.addEventListener("change", () => engine.setOutput(outSel.value));

btnZeroNow.addEventListener("click", () => {
  const ok = engine.sendZeroPoint(Number(exprLevelInput.value) || 115);
  adminStatus.textContent = ok
    ? "Sent General Cancel + Expression level."
    : "No MIDI Out connected.";
});

btnRec.addEventListener("click", () => {
  const expr = Number(exprLevelInput.value) || 115;
  engine.startRecording({ sendZeroPointFirst: chkZeroPoint.checked, expressionLevel: expr });
  updateWakeLock(true);
  btnRec.disabled = true;
  btnStop.disabled = false;
  btnTestPlay.disabled = true;
  btnSaveTrack.disabled = true;
  adminStatus.textContent = "Recording armed — play on the organ (timer starts on first event)...";
  log("=== RECORDING STARTED ===");
});

btnStop.addEventListener("click", () => {
  if (engine.recording) {
    const title = recTitleInput.value.trim() || `Organ Capture ${new Date().toLocaleTimeString()}`;
    const expr = Number(exprLevelInput.value) || 115;
    draftRecording = engine.stopRecording(title, {
      prependZeroPoint: chkZeroPoint.checked,
      expressionLevel: expr
    });
    updateWakeLock(false);
    btnRec.disabled = false;
    btnStop.disabled = true;
    btnTestPlay.disabled = draftRecording.events.length === 0;
    btnSaveTrack.disabled = draftRecording.events.length === 0;
    adminStatus.textContent = `Captured ${draftRecording.events.length} events (${formatDuration(draftRecording.durationMs)}).`;
    log(`=== RECORDING STOPPED (${draftRecording.events.length} events) ===`);
  } else if (engine.playing || engine.paused) {
    engine.stopPlayback();
  }
});

btnTestPlay.addEventListener("click", () => {
  if (!draftRecording) return;
  try {
    engine.play(draftRecording);
    btnStop.disabled = false;
  } catch (err) {
    adminStatus.textContent = err.message;
  }
});

btnPanic.addEventListener("click", () => {
  engine.stopPlayback();
  adminStatus.textContent = "Panic sent (All Notes Off on channels 1-16).";
});

btnSaveTrack.addEventListener("click", async () => {
  if (!draftRecording) return;
  draftRecording.title = recTitleInput.value.trim() || draftRecording.title;
  const saved = await store.saveTrack(draftRecording);
  adminStatus.textContent = `Saved "${saved.title}" to offline library.`;
  await refreshData();
  renderAdminServices();
  renderAdminLibrary();
});

btnClearLog.addEventListener("click", () => { logEl.textContent = ""; });

// Admin: Service Queue Builder
function renderAdminServices() {
  editServiceSelect.replaceChildren(
    ...allServices.map((s) => new Option(`${s.date} — ${s.title}`, s.id))
  );
  addTrackSelect.replaceChildren(
    ...allTracks.map((t) => new Option(`${t.title} (${formatDuration(t.durationMs)})`, t.id))
  );

  if (!editingService || !allServices.some((s) => s.id === editingService.id)) {
    editingService = allServices[0]
      ? { ...allServices[0], trackIds: [...allServices[0].trackIds] }
      : { id: null, title: "", date: new Date().toISOString().slice(0, 10), trackIds: [] };
  }
  if (editingService.id) editServiceSelect.value = editingService.id;
  svcTitleInput.value = editingService.title;
  svcDateInput.value = editingService.date;
  renderEditingServiceTracks();
}

function renderEditingServiceTracks() {
  svcTracksList.replaceChildren();
  const trackMap = new Map(allTracks.map((t) => [t.id, t]));
  (editingService.trackIds || []).forEach((tid, idx) => {
    const trk = trackMap.get(tid);
    if (!trk) return;
    const row = document.createElement("div");
    row.className = "list-item";
    const label = document.createElement("span");
    label.textContent = `${idx + 1}. ${trk.title} (${formatDuration(trk.durationMs)})`;
    const actions = document.createElement("div");
    actions.className = "row";

    const up = document.createElement("button");
    up.className = "ghost"; up.textContent = "↑"; up.disabled = idx === 0;
    up.onclick = () => {
      [editingService.trackIds[idx - 1], editingService.trackIds[idx]] = [editingService.trackIds[idx], editingService.trackIds[idx - 1]];
      renderEditingServiceTracks();
    };
    const down = document.createElement("button");
    down.className = "ghost"; down.textContent = "↓"; down.disabled = idx === editingService.trackIds.length - 1;
    down.onclick = () => {
      [editingService.trackIds[idx + 1], editingService.trackIds[idx]] = [editingService.trackIds[idx], editingService.trackIds[idx + 1]];
      renderEditingServiceTracks();
    };
    const rm = document.createElement("button");
    rm.className = "ghost"; rm.textContent = "✕";
    rm.onclick = () => {
      editingService.trackIds.splice(idx, 1);
      renderEditingServiceTracks();
    };

    actions.append(up, down, rm);
    row.append(label, actions);
    svcTracksList.append(row);
  });
}

editServiceSelect.addEventListener("change", () => {
  const found = allServices.find((s) => s.id === editServiceSelect.value);
  if (found) {
    editingService = { ...found, trackIds: [...found.trackIds] };
    svcTitleInput.value = editingService.title;
    svcDateInput.value = editingService.date;
    renderEditingServiceTracks();
  }
});

btnNewService.addEventListener("click", () => {
  editingService = { id: null, title: "", date: new Date().toISOString().slice(0, 10), trackIds: [] };
  svcTitleInput.value = "";
  svcDateInput.value = editingService.date;
  renderEditingServiceTracks();
  svcTitleInput.focus();
});

btnAddTrack.addEventListener("click", () => {
  if (!addTrackSelect.value) return;
  editingService.trackIds.push(addTrackSelect.value);
  renderEditingServiceTracks();
});

btnSaveService.addEventListener("click", async () => {
  editingService.title = svcTitleInput.value.trim() || "Untitled Service";
  editingService.date = svcDateInput.value || new Date().toISOString().slice(0, 10);
  editingService = await store.saveService(editingService);
  adminStatus.textContent = `Saved service "${editingService.title}".`;
  await refreshData();
  renderAdminServices();
});

btnDeleteService.addEventListener("click", async () => {
  if (!editingService?.id) return;
  if (!confirm(`Delete service "${editingService.title}"?`)) return;
  await store.deleteService(editingService.id);
  editingService = null;
  await refreshData();
  renderAdminServices();
});

// Admin: Library & Backup
function renderAdminLibrary() {
  libraryListEl.replaceChildren();
  if (!allTracks.length) {
    libraryListEl.innerHTML = '<div class="muted">No tracks in library yet. Record one or import a .json file.</div>';
    return;
  }
  for (const trk of allTracks) {
    const row = document.createElement("div");
    row.className = "list-item";
    const info = document.createElement("span");
    info.textContent = `${trk.title} (${formatDuration(trk.durationMs)}, ${trk.events.length} events)`;
    const actions = document.createElement("div");
    actions.className = "row";

    const play = document.createElement("button");
    play.className = "secondary"; play.textContent = "Play";
    play.onclick = () => {
      try { engine.play(trk); } catch (err) { adminStatus.textContent = err.message; }
    };
    const del = document.createElement("button");
    del.className = "ghost"; del.textContent = "Delete";
    del.onclick = async () => {
      if (!confirm(`Delete "${trk.title}"?`)) return;
      await store.deleteTrack(trk.id);
      await refreshData();
      renderAdminServices();
      renderAdminLibrary();
    };
    actions.append(play, del);
    row.append(info, actions);
    libraryListEl.append(row);
  }
}

btnExportBackup.addEventListener("click", async () => {
  try {
    const res = await store.exportBundle();
    if (res.method === "cancelled") return;
    adminStatus.textContent = `Exported ${res.trackCount} tracks & ${res.serviceCount} services (${res.fileName}).`;
  } catch (err) {
    adminStatus.textContent = `Export failed: ${err.message}`;
  }
});

btnImportTrigger.addEventListener("click", () => importFileInput.click());
importFileInput.addEventListener("change", async () => {
  if (!importFileInput.files.length) return;
  try {
    const res = await store.importFiles(importFileInput.files);
    adminStatus.textContent = `Imported ${res.tracksImported} track(s) and ${res.servicesImported} service(s).`;
    importFileInput.value = "";
    await refreshData();
    renderAdminServices();
    renderAdminLibrary();
  } catch (err) {
    adminStatus.textContent = `Import failed: ${err.message}`;
  }
});

// Boot
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js")
    .then(() => { offlineBadge.textContent = "Offline-Ready PWA (v2.1)"; })
    .catch((err) => { offlineBadge.textContent = `Cache error: ${err.message}`; });
}

engine.init().catch((err) => {
  adminStatus.textContent = `MIDI Error: ${err.message}`;
});
refreshData();