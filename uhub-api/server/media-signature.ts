// README 22.012 (Quest 135, 2026-12-16): which recordings UnionRadio#15 / unionTV#15 accept, checked by the file's FIRST BYTES, not only
// by its name ending. A file whose bytes do not match its ending is refused before ffmpeg ever opens it. Every accepted file is still
// re-made by ffmpeg (sound → .m4a / .mp3 / .wav copy, video → H.264 MP4), so the uploaded original is never served as it came.
//
// Where the types come from (phones and computers' own recorder apps):
//   iPhone Voice Memos .m4a (AAC or Apple Lossless), iPhone/iPad video .mov (H.264 or HEVC), iOS .caf; Android recorders .m4a, .3gp,
//   .amr, .ogg/.opus; Samsung Voice Recorder .m4a; Windows Voice Recorder .m4a (older .wma); Mac .aiff/.m4a/.mov; .flac; .mkv video.
// Undo: remove the new endings from RADIO_EXTENSIONS in unionradio.ts and the `matchesSignature` check there.
import { open } from 'node:fs/promises';

/** Endings accepted for sound and for video uploads (the browser's own recordings are .webm / .ogg / .mp4). */
export const RADIO_SOUND_ENDINGS = ['.mp3', '.m4a', '.aac', '.wav', '.ogg', '.opus', '.webm', '.flac', '.aif', '.aiff', '.caf', '.amr', '.3gp', '.3g2', '.wma', '.mp4', '.mov'] as const;
export const RADIO_VIDEO_ENDINGS = ['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.3gp'] as const;

type Family = 'mp3' | 'mp4' | 'adts' | 'wav' | 'ogg' | 'matroska' | 'flac' | 'aiff' | 'caf' | 'amr' | 'asf';

/** Which container families each ending may hold. */
const FAMILIES: Record<string, Family[]> = {
  '.mp3': ['mp3'],
  '.m4a': ['mp4'], '.mp4': ['mp4'], '.mov': ['mp4'], '.m4v': ['mp4'], '.3gp': ['mp4'], '.3g2': ['mp4'],
  '.aac': ['adts', 'mp4'],
  '.wav': ['wav'],
  '.ogg': ['ogg'], '.opus': ['ogg'],
  '.webm': ['matroska'], '.mkv': ['matroska'],
  '.flac': ['flac'],
  '.aif': ['aiff'], '.aiff': ['aiff'],
  '.caf': ['caf'],
  '.amr': ['amr'],
  '.wma': ['asf'],
};

const ascii = (bytes: Buffer, at: number, text: string) => bytes.length >= at + text.length && bytes.toString('latin1', at, at + text.length) === text;
const MP4_BOXES = ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot']; // older QuickTime files may start with a box other than ftyp

/** The container family the first bytes show, or null when they match none we accept. */
export function familyOf(bytes: Buffer): Family | null {
  if (bytes.length < 4) return null;
  // MP3 and FLAC can both start with an ID3 tag; look behind it.
  if (ascii(bytes, 0, 'ID3') && bytes.length >= 10) {
    const size = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
    const after = 10 + size;
    if (after + 4 <= bytes.length && ascii(bytes, after, 'fLaC')) return 'flac';
    return 'mp3';
  }
  if (ascii(bytes, 0, 'fLaC')) return 'flac';
  if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) return 'adts'; // AAC ADTS sync word (layer bits 00)
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return 'mp3'; // MPEG audio frame sync
  if (bytes.length >= 8 && MP4_BOXES.some(box => ascii(bytes, 4, box))) return 'mp4';
  if (ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WAVE')) return 'wav';
  if (ascii(bytes, 0, 'OggS')) return 'ogg';
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'matroska';
  if (ascii(bytes, 0, 'FORM') && (ascii(bytes, 8, 'AIFF') || ascii(bytes, 8, 'AIFC'))) return 'aiff';
  if (ascii(bytes, 0, 'caff')) return 'caf';
  if (ascii(bytes, 0, '#!AMR')) return 'amr';
  const asf = [0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11];
  if (bytes.length >= 8 && asf.every((b, i) => bytes[i] === b)) return 'asf';
  return null;
}

/** True when the first bytes fit the ending (e.g. a ".m4a" really is an MP4-family file). */
export function bytesFitEnding(bytes: Buffer, extension: string): boolean {
  const allowed = FAMILIES[extension.toLowerCase()];
  const family = familyOf(bytes);
  return !!allowed && !!family && allowed.includes(family);
}

/** Reads the first 4 KB of a file and checks them against its ending. */
export async function matchesSignature(file: string, extension: string): Promise<boolean> {
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(4096);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return bytesFitEnding(buffer.subarray(0, bytesRead), extension);
  } finally {
    await handle.close();
  }
}

/** The plain list for messages: "MP3, M4A, …". */
export const soundList = () => RADIO_SOUND_ENDINGS.map(e => e.slice(1).toUpperCase()).join(', ');
export const videoList = () => RADIO_VIDEO_ENDINGS.map(e => e.slice(1).toUpperCase()).join(', ');
