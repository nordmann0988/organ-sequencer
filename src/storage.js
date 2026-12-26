export class LocalLibrary {
  constructor() {
    this.dirHandle = null;
  }

  get isFolderOpen() {
    return this.dirHandle !== null;
  }

  get folderName() {
    return this.dirHandle?.name || "";
  }

  async openFolder() {
    if (!window.showDirectoryPicker) {
      throw new Error("Local folder access is not supported in this browser.");
    }
    this.dirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
    return this.listFiles();
  }

  async listFiles() {
    if (!this.dirHandle) return [];
    const files = [];
    for await (const [name, handle] of this.dirHandle.entries()) {
      if (handle.kind === "file" && name.toLowerCase().endsWith(".json")) {
        files.push({ name, handle });
      }
    }
    files.sort((a, b) => a.name.localeCompare(b.name));
    return files;
  }

  async loadFile(fileHandle) {
    const file = await fileHandle.getFile();
    return JSON.parse(await file.text());
  }

  async saveRecording(baseName, payload) {
    const safeName = (baseName || `organ-capture-${Date.now()}`)
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, "_");
    const fileName = safeName.toLowerCase().endsWith(".json") ? safeName : `${safeName}.json`;
    const json = JSON.stringify(payload, null, 2);

    if (this.dirHandle) {
      const fileHandle = await this.dirHandle.getFileHandle(fileName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(json);
      await writable.close();
      return { fileName, savedToFolder: true };
    }

    // Fallback: standard browser download
    const blob = new Blob([json], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return { fileName, savedToFolder: false };
  }
}
