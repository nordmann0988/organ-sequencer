import { NrpnDecoder, buildZeroPointEvents } from "./mds73-map.js";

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
    this.decoder = new NrpnDecoder();

    this.recording = false;
    this.recordStartTime = null;
    this.recordedEvents = [];
    this.lastProgramEvent = null;

    this.playing = false;
    this.paused = false;
    this.currentRecording = null;
    this.baseTime = 0;
    this.pausedAtMs = 0;
    this.playIndex = 0;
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

    // Filter mechanical switch bounce on duplicate rapid Program Changes (<250ms)
    if ((bytes[0] & 0xf0) === 0xc0) {
      const key = `${bytes[0]}:${bytes[1]}`;
      if (this.lastProgramEvent && this.lastProgramEvent.key === key && (event.timeStamp - this.lastProgramEvent.t) < 250) {
        return;
      }
      this.lastProgramEvent = { key, t: event.timeStamp };
    }

    let offsetMs = null;
    if (this.recording) {
      if (this.recordStartTime === null) this.recordStartTime = event.timeStamp;
      offsetMs = +(event.timeStamp - this.recordStartTime).toFixed(2);
      this.recordedEvents.push({ t: offsetMs, b: Array.from(bytes) });
    }

    const decoded = this.decoder.decode(bytes);
    if (decoded !== null) {
      this.onMessage({
        bytes,
        decoded,
        timeStamp: event.timeStamp,
        offsetMs,
        count: this.recordedEvents.length
      });
    }
  }

  sendZeroPoint(expressionLevel = 115) {
    if (!this.activeOutput) return false;
    const base = performance.now() + 10;
    for (const ev of buildZeroPointEvents(expressionLevel)) {
      this.activeOutput.send(new Uint8Array(ev.b), base + ev.t);
    }
    return true;
  }

  startRecording({ sendZeroPointFirst = false, expressionLevel = 115 } = {}) {
    this.stopPlayback();
    if (sendZeroPointFirst) this.sendZeroPoint(expressionLevel);
    this.recordedEvents = [];
    this.recordStartTime = null;
    this.lastProgramEvent = null;
    this.recording = true;
  }

  stopRecording(title = "Untitled", { prependZeroPoint = false, expressionLevel = 115 } = {}) {
    this.recording = false;
    let events = this.recordedEvents;

    if (prependZeroPoint && events.length > 0) {
      const prefix = buildZeroPointEvents(expressionLevel);
      const SHIFT_MS = 120;
      events = [
        ...prefix,
        ...events.map((ev) => ({ t: +(ev.t + SHIFT_MS).toFixed(2), b: ev.b }))
      ];
    }

    const durationMs = events.length ? events[events.length - 1].t : 0;
    return {
      schemaVersion: 2,
      title,
      capturedAt: new Date().toISOString(),
      sourcePort: this.activeInput?.name || "unknown",
      zeroPointApplied: prependZeroPoint,
      durationMs,
      events
    };
  }

  _startScheduler(startOffsetMs = 0) {
    const recording = this.currentRecording;
    const events = recording.events;
    const LOOKAHEAD_MS = 200;
    const TICK_MS = 50;

    this.baseTime = performance.now() + 60 - startOffsetMs;
    this.playIndex = events.findIndex((ev) => ev.t >= startOffsetMs);
    if (this.playIndex === -1) this.playIndex = events.length;

    this.playing = true;
    this.paused = false;

    const scheduleChunk = () => {
      if (!this.playing) return;
      const horizon = performance.now() - this.baseTime + LOOKAHEAD_MS;

      while (this.playIndex < events.length && events[this.playIndex].t <= horizon) {
        const ev = events[this.playIndex];
        this.activeOutput.send(new Uint8Array(ev.b), this.baseTime + ev.t);
        this.playIndex++;
      }

      if (this.playIndex >= events.length) {
        const remainingMs = Math.max(0, this.baseTime + recording.durationMs - performance.now()) + 120;
        clearInterval(this.schedulerTimer);
        this.schedulerTimer = setTimeout(() => {
          this.playing = false;
          this.paused = false;
          this.pausedAtMs = 0;
          this.currentRecording = null;
          this.schedulerTimer = null;
          this.onPlaybackState({ playing: false, paused: false, completed: true });
        }, remainingMs);
      }
    };

    scheduleChunk();
    this.schedulerTimer = setInterval(scheduleChunk, TICK_MS);
  }

  play(recording) {
    if (!this.activeOutput) throw new Error("No MIDI output port connected.");
    if (!recording?.events?.length) throw new Error("Track has no MIDI events.");
    if (this.playing) return;

    this.currentRecording = recording;
    this.pausedAtMs = 0;
    this._startScheduler(0);
    this.onPlaybackState({
      playing: true,
      paused: false,
      title: recording.title,
      durationMs: recording.durationMs,
      elapsedMs: 0
    });
  }

  pause() {
    if (!this.playing || !this.currentRecording) return;
    const { elapsedMs, durationMs } = this.getProgress();
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      clearTimeout(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.playing = false;
    this.paused = true;
    this.pausedAtMs = elapsedMs;
    this.panic();
    this.onPlaybackState({
      playing: false,
      paused: true,
      completed: false,
      title: this.currentRecording.title,
      durationMs,
      elapsedMs
    });
  }

  resume() {
    if (!this.paused || !this.currentRecording) return;
    if (!this.activeOutput) throw new Error("No MIDI output port connected.");
    this._startScheduler(this.pausedAtMs);
    this.onPlaybackState({
      playing: true,
      paused: false,
      title: this.currentRecording.title,
      durationMs: this.currentRecording.durationMs,
      elapsedMs: this.pausedAtMs
    });
  }

  getProgress() {
    if (!this.currentRecording) return { elapsedMs: 0, durationMs: 0, ratio: 0 };
    const durationMs = this.currentRecording.durationMs || 0;
    const rawElapsed = this.playing
      ? performance.now() - this.baseTime
      : this.pausedAtMs;
    const elapsedMs = Math.max(0, Math.min(durationMs, rawElapsed));
    const ratio = durationMs > 0 ? elapsedMs / durationMs : 0;
    return { elapsedMs, durationMs, ratio };
  }

  stopPlayback() {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      clearTimeout(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    const wasActive = this.playing || this.paused;
    this.playing = false;
    this.paused = false;
    this.pausedAtMs = 0;
    this.currentRecording = null;
    this.panic();
    if (wasActive) this.onPlaybackState({ playing: false, paused: false, completed: false });
  }

  panic() {
    if (!this.activeOutput) return;
    if (typeof this.activeOutput.clear === "function") this.activeOutput.clear();
    for (let ch = 0; ch < 16; ch++) {
      this.activeOutput.send([0xb0 | ch, 123, 0]);
    }
  }
}