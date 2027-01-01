const DB_NAME = "organ-sequencer-db";
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("tracks")) {
        db.createObjectStore("tracks", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("services")) {
        db.createObjectStore("services", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function makeId(prefix) {
  if (crypto?.randomUUID) return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export class OrganStore {
  async _tx(storeName, mode, fn) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = fn(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async listTracks() {
    const items = await this._tx("tracks", "readonly", (s) => s.getAll());
    return items.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
  }

  async getTrack(id) {
    return this._tx("tracks", "readonly", (s) => s.get(id));
  }

  async saveTrack(track) {
    const record = {
      schemaVersion: 2,
      id: track.id || makeId("trk"),
      title: (track.title || "Untitled").trim(),
      capturedAt: track.capturedAt || new Date().toISOString(),
      sourcePort: track.sourcePort || "unknown",
      durationMs: track.durationMs || 0,
      zeroPointApplied: Boolean(track.zeroPointApplied),
      events: track.events || []
    };
    await this._tx("tracks", "readwrite", (s) => s.put(record));
    return record;
  }

  async deleteTrack(id) {
    await this._tx("tracks", "readwrite", (s) => s.delete(id));
    const services = await this.listServices();
    for (const svc of services) {
      if (svc.trackIds?.includes(id)) {
        svc.trackIds = svc.trackIds.filter((tid) => tid !== id);
        await this.saveService(svc);
      }
    }
  }

  async listServices() {
    const items = await this._tx("services", "readonly", (s) => s.getAll());
    return items.sort((a, b) => (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99"));
  }

  async getService(id) {
    return this._tx("services", "readonly", (s) => s.get(id));
  }

  async saveService(service) {
    const record = {
      id: service.id || makeId("svc"),
      title: (service.title || "Untitled Service").trim(),
      date: service.date || new Date().toISOString().slice(0, 10),
      trackIds: Array.isArray(service.trackIds) ? service.trackIds : []
    };
    await this._tx("services", "readwrite", (s) => s.put(record));
    return record;
  }

  async deleteService(id) {
    return this._tx("services", "readwrite", (s) => s.delete(id));
  }

  async exportBundle() {
    const [tracks, services] = await Promise.all([this.listTracks(), this.listServices()]);
    const bundle = {
      schemaVersion: 2,
      type: "organ-sequencer-backup",
      exportedAt: new Date().toISOString(),
      tracks,
      services
    };
    const dateTag = new Date().toISOString().slice(0, 10);
    const fileName = `organ-backup-${dateTag}.json`;
    const json = JSON.stringify(bundle, null, 2);
    const file = new File([json], fileName, { type: "application/json" });

    // Triggers Quick Share on Samsung/Android tablets offline
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: "Allen Organ Sequencer Backup",
          files: [file]
        });
        return { method: "share", fileName, trackCount: tracks.length, serviceCount: services.length };
      } catch (err) {
        if (err.name === "AbortError") return { method: "cancelled" };
      }
    }

    // Fallback: standard browser download (ChromeOS / desktop)
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return { method: "download", fileName, trackCount: tracks.length, serviceCount: services.length };
  }

  async importFiles(fileList) {
    let tracksImported = 0;
    let servicesImported = 0;

    for (const file of fileList) {
      const data = JSON.parse(await file.text());

      if (data.type === "organ-sequencer-backup") {
        for (const trk of data.tracks || []) {
          await this.saveTrack(trk);
          tracksImported++;
        }
        for (const svc of data.services || []) {
          await this.saveService(svc);
          servicesImported++;
        }
      } else if (Array.isArray(data.events)) {
        // Supports single v1 or v2 recording JSON files directly
        const fallbackTitle = file.name.replace(/(\.midi)?\.json$/i, "");
        await this.saveTrack({ ...data, title: data.title || fallbackTitle });
        tracksImported++;
      }
    }
    return { tracksImported, servicesImported };
  }
}