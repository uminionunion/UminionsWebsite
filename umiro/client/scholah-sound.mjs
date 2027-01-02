// ScholahRO's own sounds (Salem, 2026-12-31, ScholahROv1.0.00: "everything now must look different and change and still work exactly
// as is but with our own languages and sprites and map tiles and everything to make sure its not related to athena or gravity").
//
// Every sound effect ScholahRO's game asks for (data/wav/..., the hits, spells, footsteps, clicks and monster cries) is answered with a
// sound made here by code instead of the game data's recording. Nothing of Gravity's sound is read, changed or copied: the file's name
// only picks what kind of sound to make (a hit, a spell, a heal, a fall ...) and seeds its pitch, so the same name always gets the same
// sound and different names sound different. umiRO plays no music, so there is no music to replace.
//
// The sound: 22,050 samples a second, 16-bit, one channel (a plain WAV, which roBrowser plays like the originals).

export const SCHOLAH_SOUND_VERSION = 1;
const RATE = 22050;

/** Whether ScholahRO makes this game file's sound itself (every .wav under data/wav/). */
export function scholahSounds(path) {
  return typeof path === 'string' && /^data\/wav\/.+\.wav$/i.test(path.replace(/\\/g, '/'));
}

function seedOf(text) { let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let s = seed || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1000000) / 1000000; }; }

// What kind of sound a name asks for. The game's names are English words or Korean ones; both are matched.
const KINDS = [
  ['click', /(click|button|버튼|ui_|_ui|menu|window|chat|메뉴)/],
  ['heal', /(heal|bless|agi|holy|angel|sanct|resur|recov|levelup|level_up|lvup|레벨|힐|축복|회복)/],
  ['fire', /(fire|flame|burn|meteor|explo|bomb|화염|파이어|폭발)/],
  ['ice', /(ice|frost|cold|freez|snow|water|빙|아이스|물)/],
  ['thunder', /(thunder|lightning|bolt|storm|jupitel|번개|썬더)/],
  ['wind', /(wind|teleport|warp|wing|fly|바람|텔레포트|워프)/],
  ['magic', /(magic|spell|cast|ef_|skill|soul|curse|dark|마법|스킬)/],
  ['fall', /(die|dead|death|down|죽|사망)/],
  ['step', /(step|walk|foot|발)/],
  ['hit', /(hit|attack|atk|sword|axe|blade|spear|bow|arrow|punch|kick|damage|swing|_\d+\.wav$|타격|공격|칼|활)/],
  ['cry', /(monster|mob|cry|roar|bark|howl|몬스터|울음)/],
];
export function soundKind(path) {
  const p = path.toLowerCase();
  for (const [kind, re] of KINDS) if (re.test(p)) return kind;
  return 'blip';
}

function envelope(t, len, attack, curve) {
  if (t < attack) return t / attack;
  return Math.pow(Math.max(0, 1 - (t - attack) / Math.max(1e-6, len - attack)), curve);
}

// One sample of each kind at time t (seconds) of a sound len seconds long. r() is the sound's own seeded random numbers; p its pitch.
function makeSamples(kind, len, p, r) {
  const n = Math.max(1, Math.round(len * RATE));
  const out = new Float32Array(n);
  let lp = 0, phase = 0, phase2 = 0;
  const notes = [1, 1.25, 1.5, 2].map((m) => m * p);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const noise = r() * 2 - 1;
    let v = 0;
    switch (kind) {
      case 'click': phase += 2 * Math.PI * (p * 2) / RATE; v = Math.sign(Math.sin(phase)) * 0.35 * envelope(t, len, 0.002, 3); break;
      case 'heal': {
        const step = Math.min(notes.length - 1, Math.floor((t / len) * notes.length));
        phase += 2 * Math.PI * notes[step] / RATE; phase2 += 2 * Math.PI * notes[step] * 2.01 / RATE;
        v = (Math.sin(phase) * 0.45 + Math.sin(phase2) * 0.15) * envelope(t, len, 0.01, 1.2); break;
      }
      case 'fire': lp += (noise - lp) * 0.18; v = lp * (0.7 + 0.3 * Math.sin(t * 40 + r())) * envelope(t, len, 0.02, 1.5) * 1.6; break;
      case 'ice': phase += 2 * Math.PI * (p * 3 + 400 * Math.sin(t * 9)) / RATE; v = (Math.sin(phase) * 0.3 + noise * 0.05) * envelope(t, len, 0.003, 2.5); break;
      case 'thunder': lp += (noise - lp) * (0.05 + 0.4 * Math.exp(-t * 12)); v = lp * 2.2 * envelope(t, len, 0.001, 1.8); break;
      case 'wind': { const f = 0.02 + 0.08 * (0.5 + 0.5 * Math.sin(t * 6 + p)); lp += (noise - lp) * f; v = lp * 3 * envelope(t, len, len * 0.3, 1.5); break; }
      case 'magic': phase += 2 * Math.PI * (p * (1 + t / len)) / RATE; phase2 += 2 * Math.PI * (p * 1.5) / RATE; v = (Math.sin(phase) * 0.35 + Math.sin(phase2 + Math.sin(phase) * 2) * 0.2) * envelope(t, len, 0.02, 1.3); break;
      case 'fall': phase += 2 * Math.PI * (p * (1 - 0.6 * t / len)) / RATE; v = (Math.sin(phase) * 0.45 + noise * 0.05) * envelope(t, len, 0.01, 1.4); break;
      case 'step': lp += (noise - lp) * 0.08; v = lp * 2.5 * envelope(t, len, 0.002, 4); break;
      case 'hit': lp += (noise - lp) * 0.35; phase += 2 * Math.PI * (p * 0.5 * Math.exp(-t * 20)) / RATE; v = (lp * 0.7 + Math.sin(phase) * 0.5) * envelope(t, len, 0.001, 3); break;
      case 'cry': phase += 2 * Math.PI * (p * (1 + 0.3 * Math.sin(t * 18))) / RATE; v = Math.tanh(Math.sin(phase) * 2 + noise * 0.4) * 0.35 * envelope(t, len, 0.03, 1.2); break;
      default: phase += 2 * Math.PI * p / RATE; v = Math.sin(phase) * 0.3 * envelope(t, len, 0.005, 2);
    }
    out[i] = v;
  }
  return out;
}

const LENGTHS = { click: [0.03, 0.05], heal: [0.5, 0.9], fire: [0.4, 0.8], ice: [0.3, 0.6], thunder: [0.5, 0.9], wind: [0.4, 0.8], magic: [0.3, 0.7], fall: [0.4, 0.7], step: [0.06, 0.1], hit: [0.08, 0.16], cry: [0.25, 0.5], blip: [0.08, 0.2] };
const PITCHES = { click: [900, 1600], heal: [440, 700], fire: [100, 200], ice: [700, 1200], thunder: [60, 120], wind: [100, 300], magic: [250, 600], fall: [300, 500], step: [80, 160], hit: [120, 240], cry: [180, 420], blip: [300, 900] };

/** ScholahRO's own sound for a game path ("data/wav/_hit_sword.wav"): a WAV file made from the name alone. */
export function makeSound(path) {
  const name = path.replace(/\\/g, '/').toLowerCase();
  const kind = soundKind(name);
  const r = rng(seedOf(`scholah-sound-${SCHOLAH_SOUND_VERSION}:${name}`));
  const [l0, l1] = LENGTHS[kind]; const [p0, p1] = PITCHES[kind];
  const samples = makeSamples(kind, l0 + (l1 - l0) * r(), p0 + (p1 - p0) * r(), r);
  let peak = 0; for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const gain = peak > 0 ? 0.7 / peak : 0;
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(samples[i] * gain * 32767))), i * 2);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVE', 8);
  head.write('fmt ', 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}
