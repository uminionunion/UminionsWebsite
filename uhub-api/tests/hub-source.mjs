// 13.041: the hub's code is split over several files (README section 4). Tests that check the hub's source read all of them.
import { readFile, readdir } from 'node:fs/promises';

const src = new URL('../../includes/uhub/src/', import.meta.url);
export const HUB_SOURCE_FILES = [
  'features/profile/MainUhubFeatureV001ForMyProfileModal.tsx',
  'hooks/useMobileViewport.ts',
];
for (const folder of ['features/hub', 'features/custom-buttons', 'features/unionradio']) {
  for (const name of (await readdir(new URL(`${folder}/`, src))).sort()) {
    if (/\.(tsx?|jsx?)$/.test(name) && name !== 'additional-hard-coded-custom-button-pages.ts') HUB_SOURCE_FILES.push(`${folder}/${name}`);
  }
}
/** The hub file plus every file that was moved out of it, joined. */
export async function hubSource() {
  return (await Promise.all(HUB_SOURCE_FILES.map(file => readFile(new URL(file, src), 'utf8')))).join('\n');
}
