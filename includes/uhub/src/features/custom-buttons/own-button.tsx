// README 22.060 (Salem: "i want there to be seperate react file for all 10,000 buttons. Each button should have its own react file ...
// in a folder called 10,000buttons, and in that folder there should be 11 folders"). Every button, 1 to 10,012, has its own React file:
//   features/custom-buttons/10,000buttons/1-1000/Button00001.tsx … 10001-11000/Button10012.tsx
// (buttons 10,001–10,012 are the extra page-715 buttons, so the 11th folder holds them; make new ones with
// `node scripts/make-10000-buttons.cjs`, which never overwrites a button file someone has changed).
//
// How a button file is used (this file is the glue):
//   - The grid (CustomButtonGrid.tsx) still draws each button exactly as before, then hands that drawing to the button's own file as
//     `defaultButton`. A file that returns `defaultButton` (all of them, today) looks the same; return something else to change only it.
//   - A file may also export `press(ctx, page)`: its own job when pressed, from the grid, a banner or an advert
//     (custom-button-actions.ts runCustomButton asks it first, after the switched-off rules). Return true when it handled the press.
//   - The files load in 11 small bundles, one per folder, only when a page from that folder is on screen (after the page is idle).
//     Until then the grid shows `defaultButton` itself, which is the same picture, so nothing jumps or waits.
import React, { useEffect, useSyncExternalStore } from 'react';
import type { CustomButtonContext } from './custom-button-actions';

export type OwnButtonProps = { number: number; page: number; defaultButton: React.ReactElement };
export type OwnButtonPress = (ctx: CustomButtonContext, page: number) => boolean | void;
export type OwnButtonModule = { default: (props: OwnButtonProps) => React.ReactNode; press?: OwnButtonPress };
export type OwnButtonFolder = { buttons: Record<number, OwnButtonModule> };

export const OWN_BUTTON_COUNT = 10012;
export const BUTTONS_PER_FOLDER = 1000;

// One loader per folder (folder 0 = buttons 1–1,000 … folder 10 = buttons 10,001–11,000).
const FOLDERS: (() => Promise<OwnButtonFolder>)[] = [
  () => import('./10,000buttons/1-1000/Buttons1to1000'),
  () => import('./10,000buttons/1001-2000/Buttons1001to2000'),
  () => import('./10,000buttons/2001-3000/Buttons2001to3000'),
  () => import('./10,000buttons/3001-4000/Buttons3001to4000'),
  () => import('./10,000buttons/4001-5000/Buttons4001to5000'),
  () => import('./10,000buttons/5001-6000/Buttons5001to6000'),
  () => import('./10,000buttons/6001-7000/Buttons6001to7000'),
  () => import('./10,000buttons/7001-8000/Buttons7001to8000'),
  () => import('./10,000buttons/8001-9000/Buttons8001to9000'),
  () => import('./10,000buttons/9001-10000/Buttons9001to10000'),
  () => import('./10,000buttons/10001-11000/Buttons10001to11000'),
];
export const folderOf = (number: number) => Math.floor((number - 1) / BUTTONS_PER_FOLDER);

const loaded = new Map<number, OwnButtonModule>();
const asked = new Set<number>();
let version = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const getVersion = () => version;

/** Loads the folders holding these buttons (once each). Answers when they are in. */
export function loadOwnButtons(numbers: Iterable<number>): Promise<void> {
  const wanted = new Set<number>();
  for (const number of numbers) if (Number.isInteger(number) && number >= 1 && number <= OWN_BUTTON_COUNT && !asked.has(folderOf(number))) wanted.add(folderOf(number));
  return Promise.all([...wanted].map(index => {
    asked.add(index);
    return FOLDERS[index]().then(folder => {
      for (const [number, module] of Object.entries(folder.buttons)) loaded.set(Number(number), module);
      version += 1;
      listeners.forEach(listener => listener());
    }).catch(() => { asked.delete(index); }); // a failed download is tried again next time
  })).then(() => undefined);
}

/** The button's own job, when its file has one and its folder is loaded (custom-button-actions.ts). */
export const ownButtonPress = (number: number): OwnButtonPress | undefined => loaded.get(number)?.press;

/** Grid hook: loads this page's folder(s) once the browser is idle, so the first view never waits for them. */
export function useOwnButtonsFor(numbers: number[]) {
  const key = numbers.join(',');
  useEffect(() => {
    const run = () => { void loadOwnButtons(numbers); };
    const idle = (window as any).requestIdleCallback as undefined | ((cb: () => void, options?: { timeout: number }) => number);
    if (idle) { const handle = idle(run, { timeout: 2000 }); return () => (window as any).cancelIdleCallback?.(handle); }
    const timer = window.setTimeout(run, 300);
    return () => window.clearTimeout(timer);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Draws button `number` through its own file (or the shared drawing while its folder is still loading). */
export function OwnButton({ number, page, children }: { number: number; page: number; children: React.ReactElement }) {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  const module = loaded.get(number);
  if (!module) return children;
  const Own = module.default;
  return <Own number={number} page={page} defaultButton={children} />;
}
