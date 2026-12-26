export function decodeMidi(bytes) {
  const b0 = bytes[0];
  if (b0 === 0xf0) return `SysEx (${bytes.length} bytes)`;
  const type = b0 & 0xf0;
  const ch = (b0 & 0x0f) + 1;
  if (type === 0x90) {
    return bytes[2] > 0
      ? `Note On  ch=${ch} note=${bytes[1]} vel=${bytes[2]}`
      : `Note Off ch=${ch} note=${bytes[1]}`;
  }
  if (type === 0x80) return `Note Off ch=${ch} note=${bytes[1]}`;
  if (type === 0xb0) return `CC       ch=${ch} cc=${bytes[1]} val=${bytes[2]}`;
  if (type === 0xc0) return `ProgChg  ch=${ch} prog=${bytes[1]}`;
  return `Other    0x${b0.toString(16)}`;
}

export function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" ");
}

export class MidiEngine {
  constructor({ onPortsChanged, onMessage, onPlaybackState }) {
    this.onPortsChanged = onPortsChanged;
    this.onMessage = onMessage;
    this.onPlaybackState = onPlaybackState;

    this.midi = null;
    this.activeInput = null;
    this.activeOutput = null;
    this.ignoreClock = true;

    this.recording = false;
    this.recordStartTime = null;
    this.recordedEvents = [];

    this.playing = false;
    this.schedulerTimer = null;
  }

  async init() {
    if (!navigator.requestMIDIAccess) {
      throw new Error("Web MIDI API is not available in this browser.");
    }
    this.midi = await navigator.requestMIDIAccess({ sysex: true });
    this.midi.onstatechange = () => this._emitPorts();
    this._emitPorts();
  }

  _emitPorts() {
    const inputs = [...this.midi.inputs.values()].map((p) => ({ id: p.id, name: p.name }));
    const outputs = [...this.midi.outputs.values()].map((p) => ({ id: p.id, name: p.name }));
    this.onPortsChanged({ inputs, outputs });
  }

  setInput(id) {
    if (this.activeInput) this.activeInput.onmidimessage = null;
    this.activeInput = this.midi?.inputs.get(id) || null;
    if (this.activeInput) {
      this.activeInput.onmidimessage = (e) => this._handleIncoming(e);
    }
  }

  setOutput(id) {
    this.activeOutput = this.midi?.outputs.get(id) || null;
  }

  _handleIncoming(event) {
    const bytes = event.data;
    if (this.ignoreClock && (bytes[0] === 0xfe || bytes[0] === 0xf8)) return;

    let offsetMs = null;
    if (this.recording) {
      if (this.recordStartTime === null) this.recordStartTime = event.timeStamp;
      offsetMs = +(event.timeStamp - this.recordStartTime).toFixed(2);
      this.recordedEvents.push({ t: offsetMs, b: Array.from(bytes) });
    }

    this.onMessage({
      bytes,
      timeStamp: event.timeStamp,
      offsetMs,
      count: this.recordedEvents.length
    });
  }

  startRecording() {
    this.stopPlayback();
    this.recordedEvents = [];
    this.recordStartTime = null;
    this.recording = true;
  }

  stopRecording(title = "Untitled") {
    this.recording = false;
    const events = this.recordedEvents;
    const durationMs = events.length ? events[events.length - 1].t : 0;
    return {
      schemaVersion: 1,
      title,
      capturedAt: new Date().toISOString(),
      sourcePort: this.activeInput?.name || "unknown",
      durationMs,
      events
    };
  }

  play(recording) {
    if (!this.activeOutput) throw new Error("No MIDI output port selected.");
    if (!recording?.events?.length) throw new Error("Recording has no MIDI events.");
    if (this.playing) return;

    const events = recording.events;
    const LOOKAHEAD_MS = 200;
    const TICK_MS = 50;
    const baseTime = performance.now() + 60;
    let index = 0;

    this.playing = true;
    this.onPlaybackState({ playing: true, title: recording.title, durationMs: recording.durationMs });

    const scheduleChunk = () => {
      if (!this.playing) return;
      const horizon = performance.now() - baseTime + LOOKAHEAD_MS;

      while (index < events.length && events[index].t <= horizon) {
        const ev = events[index];
        this.activeOutput.send(new Uint8Array(ev.b), baseTime + ev.t);
        index++;
      }

      if (index >= events.length) {
        const remainingMs = Math.max(0, baseTime + recording.durationMs - performance.now()) + 100;
        clearInterval(this.schedulerTimer);
        this.schedulerTimer = setTimeout(() => {
          this.playing = false;
          this.schedulerTimer = null;
          this.onPlaybackState({ playing: false, completed: true });
        }, remainingMs);
      }
    };

    scheduleChunk();
    this.schedulerTimer = setInterval(scheduleChunk, TICK_MS);
  }

  stopPlayback() {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      clearTimeout(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    const wasPlaying = this.playing;
    this.playing = false;
    this.panic();
    if (wasPlaying) this.onPlaybackState({ playing: false, completed: false });
  }

  panic() {
    if (!this.activeOutput) return;
    if (typeof this.activeOutput.clear === "function") this.activeOutput.clear();
    for (let ch = 0; ch < 16; ch++) {
      this.activeOutput.send([0xb0 | ch, 123, 0]);
    }
  }
}
