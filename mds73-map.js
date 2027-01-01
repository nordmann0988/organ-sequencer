export const DIVISIONS = {
  1: "Swell",
  2: "Great",
  3: "Pedal",
  4: "Choir",
  8: "General"
};

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function midiNoteName(note) {
  const octave = Math.floor(note / 12) - 1;
  return `${NOTE_NAMES[note % 12]}${octave}`;
}

// Key format: "channel:cc99:cc98"
export const NRPN_STOPS = {
  // Swell (Ch 1)
  "1:0:31": "Swell: Geigen Diapason 8",
  "1:0:34": "Swell: Salicional 8",
  "1:0:35": "Swell: Voix Céleste 8",
  "1:0:40": "Swell: Flûte Bouchée 8",
  "1:0:56": "Swell: Principal Conique 4",
  "1:0:63": "Swell: Flûte à fuseau 4",
  "1:0:76": "Swell: Nasard 2 2/3",
  "1:0:84": "Swell: Flûte à bec 2",
  "1:0:91": "Swell: Tierce 1 3/5",
  "1:0:100": "Swell: Fourniture IV",
  "1:0:114": "Swell: Basson 16",
  "1:1:0": "Swell: Trompette 8",
  "1:1:5": "Swell: Hautbois 8",
  "1:1:10": "Swell: Vox Humana 8",
  "1:1:16": "Swell: Clairon 4",
  "1:1:48": "Swell: Tremulant",
  "1:1:49": "General: Aux Tab",
  "1:1:70": "Swell: Orchestral Voices On",
  "1:1:94": "MIDI To Swell",
  "1:2:9": "Swell To Swell 16",
  "1:2:10": "Swell To Swell 4",
  "1:2:15": "Swell: Unison Off",

  // Great (Ch 2)
  "2:0:11": "Great: Gemshorn 16",
  "2:0:31": "Great: Prinzipal 8",
  "2:0:34": "Great: Gamba 8",
  "2:0:40": "Great: Rohrflöte 8",
  "2:0:41": "Great: Harmonic Flute 8",
  "2:0:43": "Great: Flûte Céleste II 8",
  "2:0:56": "Great: Octav 4",
  "2:0:63": "Great: Spitzflöte 4",
  "2:0:75": "Great: Quinte 2 2/3",
  "2:0:80": "Great: Super Octav 2",
  "2:0:84": "Great: Waldflöte 2",
  "2:0:100": "Great: Mixtur IV",
  "2:0:101": "Great: Scharf III",
  "2:0:114": "Great: Posaune 16",
  "2:1:0": "Great: Trompete 8",
  "2:1:16": "Great: Klarine 4",
  "2:1:48": "Great: Tremulant",
  "2:1:68": "Great: Great Bass Coupler",
  "2:1:69": "Great: Sw-Gt Melody Coupler",
  "2:1:70": "Great: Great 2nd Voices",
  "2:1:95": "MIDI To Great",
  "2:1:104": "Gt-Ch Manual Transfer",
  "2:1:119": "Swell To Great 8",
  "2:1:122": "Choir To Great 8",
  "2:2:9": "Swell To Great 16",
  "2:2:10": "Swell To Great 4",

  // Pedal (Ch 3)
  "3:0:2": "Pedal: Contre Bourdon 32",
  "3:0:9": "Pedal: Diapason 16",
  "3:0:12": "Pedal: Bourdon 16",
  "3:0:15": "Pedal: Lieblich Gedackt 16",
  "3:0:31": "Pedal: Octave 8",
  "3:0:40": "Pedal: Gedackt Flöte 8",
  "3:0:56": "Pedal: Choral Bass 4",
  "3:0:63": "Pedal: Flûte Ouverte 4",
  "3:0:100": "Pedal: Mixtur IV",
  "3:0:101": "Pedal: Scharf III",
  "3:0:108": "Pedal: Contre Bombarde 32",
  "3:0:114": "Pedal: Bombarde 16",
  "3:0:119": "Pedal: Fagott 16",
  "3:1:0": "Pedal: Trompette 8",
  "3:1:16": "Pedal: Clairon 4",
  "3:1:96": "MIDI To Pedal",
  "3:1:119": "Swell To Pedal 8",
  "3:1:120": "Great To Pedal 8",
  "3:1:122": "Choir To Pedal 8",
  "3:2:10": "Swell To Pedal 4",

  // Choir (Ch 4)
  "4:0:37": "Choir: Erzähler 8",
  "4:0:38": "Choir: Erzähler Celeste 8",
  "4:0:40": "Choir: Holzgedackt 8",
  "4:0:56": "Choir: Prinzipal 4",
  "4:0:63": "Choir: Traversflöte 4",
  "4:0:76": "Choir: Nasat 2 2/3",
  "4:0:80": "Choir: Oktav 2",
  "4:0:84": "Choir: Blockflöte 2",
  "4:0:91": "Choir: Terz 1 3/5",
  "4:0:95": "Choir: Quintflöte 1 1/3",
  "4:0:100": "Choir: Zimbel IV",
  "4:0:119": "Choir: Cor Anglais 16",
  "4:1:0": "Choir: Festival Trompete 8",
  "4:1:4": "Choir: Krummhorn 8",
  "4:1:48": "Choir: Tremulant",
  "4:1:67": "Choir Unenclosed",
  "4:1:97": "MIDI To Choir",
  "4:1:119": "Swell To Choir 8",
  "4:2:9": "Swell To Choir 16",
  "4:2:10": "Swell To Choir 4",

  // General (Ch 8)
  "8:1:67": "Gt-Pd Unenclosed",
  "8:1:101": "Alternate Tuning",
  "8:16:121": "General: Sforzando",
  "8:16:122": "General: Tutti I",
  "8:16:123": "General: Tutti II"
};

// General Cancel + Expression initialization (intentionally leaves Gt-Ch Manual Transfer untouched)
export function buildZeroPointEvents(expressionLevel = 115) {
  const expr = Math.max(24, Math.min(126, Math.round(expressionLevel)));
  return [
    { t: 0, b: [199, 127] },      // Ch 8 Prog 127: General Cancel
    { t: 20, b: [176, 7, expr] }, // Swell Expression
    { t: 25, b: [177, 7, expr] }, // Great Expression
    { t: 30, b: [178, 7, expr] }, // Pedal Expression
    { t: 35, b: [179, 7, expr] }  // Choir Expression
  ];
}

export class NrpnDecoder {
  constructor() {
    this.msb = new Map();
    this.lsb = new Map();
  }

  decode(bytes) {
    const b0 = bytes[0];
    if (b0 === 0xf0) return `SysEx (${bytes.length} bytes)`;
    const type = b0 & 0xf0;
    const ch = (b0 & 0x0f) + 1;
    const div = DIVISIONS[ch] || `Ch ${ch}`;

    if (type === 0x90) {
      return bytes[2] > 0
        ? `Note On   ${div.padEnd(7)} ${midiNoteName(bytes[1])}`
        : `Note Off  ${div.padEnd(7)} ${midiNoteName(bytes[1])}`;
    }
    if (type === 0x80) {
      return `Note Off  ${div.padEnd(7)} ${midiNoteName(bytes[1])}`;
    }
    if (type === 0xc0) {
      if (ch === 8 && bytes[1] === 127) return "GENERAL CANCEL";
      return `Piston    ${div} #${bytes[1] + 1}`;
    }
    if (type === 0xb0) {
      const cc = bytes[1];
      const val = bytes[2];
      if (cc === 7) return `Expr      ${div.padEnd(7)} ${val}`;
      if (cc === 99) {
        this.msb.set(ch, val);
        return null; // Wait for CC 6 to print one clean stop line
      }
      if (cc === 98) {
        this.lsb.set(ch, val);
        return null;
      }
      if (cc === 6 && this.msb.has(ch) && this.lsb.has(ch)) {
        const key = `${ch}:${this.msb.get(ch)}:${this.lsb.get(ch)}`;
        const name = NRPN_STOPS[key] || `${div} NRPN(${this.msb.get(ch)},${this.lsb.get(ch)})`;
        return `${val >= 64 ? "STOP ON  " : "STOP OFF "} ${name}`;
      }
      return `CC        ${div.padEnd(7)} cc=${cc} val=${val}`;
    }
    return `Other     0x${b0.toString(16)}`;
  }
}