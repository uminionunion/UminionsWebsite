// README 22.084 / 32.14 (Salem, 2026-12-31): the chat's "Easy font" uses OpenDyslexic (SIL Open Font License 1.1;
// src/assets/fonts/opendyslexic/OFL.txt). This file is its own small chunk: the chat window imports it only when a member turns
// Easy font on, so nobody else downloads the font. The two font files ride inside this chunk as data addresses, so they load from
// the same place as the rest of the uHub (no server, Apache or WordPress change). Until it loads, Verdana/Tahoma stand in.
import regular from '@/assets/fonts/opendyslexic/opendyslexic-latin-400-normal.woff2?inline';
import bold from '@/assets/fonts/opendyslexic/opendyslexic-latin-700-normal.woff2?inline';

export const OPEN_DYSLEXIC_FAMILY = 'OpenDyslexic';
const LATIN = 'U+20-7E, U+A0-FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+300-301, U+303-304, U+308-309, U+323, U+329, U+2002, U+2009, U+200B, U+2013-2014, U+2018-201A, U+201C-201E, U+2022, U+2026, U+202F, U+2032-2033, U+2039-203A, U+2044, U+20AC, U+2122, U+2191, U+2193, U+2212';
let loading: Promise<boolean> | null = null;

/** Adds OpenDyslexic to the page once (both weights). Resolves true when it is ready; false if the browser refused it. */
export function loadOpenDyslexic(): Promise<boolean> {
  if (loading) return loading;
  loading = (async () => {
    try {
      if (typeof FontFace === 'undefined' || !document.fonts) return false;
      const faces = [
        new FontFace(OPEN_DYSLEXIC_FAMILY, `url(${regular}) format('woff2')`, { weight: '400', style: 'normal', display: 'swap', unicodeRange: LATIN }),
        new FontFace(OPEN_DYSLEXIC_FAMILY, `url(${bold}) format('woff2')`, { weight: '700', style: 'normal', display: 'swap', unicodeRange: LATIN }),
      ];
      for (const face of faces) document.fonts.add(await face.load());
      return true;
    } catch {
      loading = null; // a later press may try again
      return false;
    }
  })();
  return loading;
}
