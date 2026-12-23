#!/usr/bin/env node
// README 22.060: makes the 10,000 buttons' own React files (Salem: "seperate react file for all 10,000 buttons ... in a folder called
// 10,000buttons ... 11 folders"). Run from includes/uhub:  node scripts/make-10000-buttons.cjs
//   - A button file that already exists is NEVER changed (someone may have given that button its own look or job).
//   - The 11 folder lists (Buttons1to1000.ts …) are always rewritten, so a new button file is picked up.
//   - Which page each button sits on comes from custom-button-pages.ts + additional-hard-coded-custom-button-pages.ts.
const fs = require('fs');
const path = require('path');

const here = path.join(__dirname, '..', 'src', 'features', 'custom-buttons');
const root = path.join(here, '10,000buttons');
const COUNT = 10012; // 1–10,000, plus 10,001–10,012 on page 715
const PER_FOLDER = 1000;

const pagesText = ['custom-button-pages.ts', 'additional-hard-coded-custom-button-pages.ts'].map(f => fs.readFileSync(path.join(here, f), 'utf8')).join('\n');
const pageOf = { 1: 1, 2: 1 }; // Friends (1) and Code (2) are drawn first on page 1, outside the page lists
for (const match of pagesText.matchAll(/^\s*(\d+):\s*\[(.*)\],?\s*$/gm)) {
  for (const token of match[2].split(',')) if (/^\s*\d+\s*$/.test(token)) pageOf[Number(token)] = Number(match[1]);
}

// What each button does today (from custom-button-actions.ts / CustomButtonGrid.tsx), for the line at the top of its file.
const today = {
  1: 'Friends (top left of page 1; members only).',
  2: 'Code: opens the GitHub discussion page.',
  3: 'UmiMatch#22 (the heart): opens UmiMatch in the centre; again = back to UnionNews#14.',
  4: 'Million-Pixel#23 (the palm tree): lit by the Million-Pixel switch; opens the board.',
  5: 'Find-a-Pantry#13 (the lion): opens the Pantry Finder in the centre.',
  6: 'Switched off (ship wheel).',
  7: 'Settings (the gear; a mail icon while there is unread umiMail; members only).',
  8: 'The star: see-through hub on / off.',
  9: 'The book: opens an outside website in a new tab.',
  10: 'Opens a Facebook group in a new tab.',
  11: 'Opens a Facebook group in a new tab.',
  12: 'Opens a Facebook group in a new tab.',
  13: 'The key: opens the GitHub discussion page.',
  14: 'TheGardenBux (the bee): lit by the Million-Pixel switch; opens TheGardenBux.',
  15: 'The projector: UnionRadio#15 → My Broadcasts on Go-Live!, then unionTV#15, and so on.',
  18: 'Snake (the snake glyph turns green while the game is open).',
  24: 'The wrench: opens the GitHub code page.',
  9998: 'About Us (switched off for members while its page is off).',
  9999: 'Terms of Use & Service (switched off for members while its page is off).',
  10000: 'The paw: opens www.uminion.com.',
  10011: 'Beta Button (users 1 and 2 only).',
};
for (let n = 10001; n <= 10012; n += 1) if (!today[n]) today[n] = 'Switched off (greyed out).';

const pad = n => String(n).padStart(5, '0');
const folderName = i => `${i * PER_FOLDER + 1}-${(i + 1) * PER_FOLDER}`;
const listName = i => `Buttons${i * PER_FOLDER + 1}to${(i + 1) * PER_FOLDER}`;
const commas = n => n.toLocaleString('en-US');

let made = 0;
let kept = 0;
for (let i = 0; i * PER_FOLDER + 1 <= COUNT; i += 1) {
  const dir = path.join(root, folderName(i));
  fs.mkdirSync(dir, { recursive: true });
  const first = i * PER_FOLDER + 1;
  const last = Math.min(COUNT, (i + 1) * PER_FOLDER);
  const imports = [];
  const entries = [];
  for (let n = first; n <= last; n += 1) {
    const file = path.join(dir, `Button${pad(n)}.tsx`);
    if (fs.existsSync(file)) kept += 1;
    else {
      fs.writeFileSync(file, `// Button ${commas(n)} · button page ${pageOf[n] || '?'} · its own file (README 22.060; how to change it: ../README.md).
// Today: ${today[n] || 'not given a job yet.'}
import type { OwnButtonProps } from '../../own-button';

export default function Button${pad(n)}({ defaultButton }: OwnButtonProps) {
  return defaultButton;
}
`);
      made += 1;
    }
    imports.push(`import * as B${pad(n)} from './Button${pad(n)}';`);
    entries.push(`  ${n}: B${pad(n)},`);
  }
  fs.writeFileSync(path.join(dir, `${listName(i)}.ts`), `// Buttons ${commas(first)}–${commas(last)}: the list of this folder's button files (README 22.060).
// Made by scripts/make-10000-buttons.cjs: don't edit by hand, run the script after adding a button file.
import type { OwnButtonFolder } from '../../own-button';
${imports.join('\n')}

export const buttons: OwnButtonFolder['buttons'] = {
${entries.join('\n')}
};
`);
}
console.log(`[10,000 buttons] ${made} new button file(s), ${kept} kept as they were, 11 folder lists written.`);
