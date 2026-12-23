# The 10,000 buttons, one file each (README 22.060)

Salem: "i want there to be seperate react file for all 10,000 buttons. Each button should have its own react file. They should be in a
folder called 10,000buttons, and in that folder there should be 11 folders ... They should all still work as is; but by doing it this way;
we'll have more control over what goes into each individual button since itd be its own react page."

- **Where:** `1-1000/Button00001.tsx` … `9001-10000/Button10000.tsx`, and `10001-11000/` for buttons 10,001–10,012 (the extra page-715
  buttons; 10,011 is the Beta Button). That is 10,012 files in 11 folders. Each folder also has a list file (`Buttons1to1000.ts` …) made by
  the script; never edit those by hand.
- **Today every file returns `defaultButton`,** the button exactly as the shared grid draws it (`../CustomButtonGrid.tsx`), and a press runs
  the shared rules (`../custom-button-actions.ts`). So everything works as before. The top line of each file says what that button does today.
- **To change one button's look:** return your own element instead of `defaultButton` (for example `<span>🌻</span>` inside the same
  `defaultButton` with `React.cloneElement(defaultButton, {}, '🌻')`, or anything else). Keep a click that does something.
- **To give one button its own job:** add to its file
  ```tsx
  import type { OwnButtonPress } from '../../own-button';
  export const press: OwnButtonPress = (ctx, page) => { ctx.setCenterView('broadcasts'); return true; };
  ```
  Return `true` when the press is handled (the shared job is then skipped); return nothing to let the shared job run too. `ctx` is the
  `CustomButtonContext` (custom-button-actions.ts): open windows, change the centre view, the page, and so on. Switched-off rules (logged out,
  Million-Pixel switch, About/Terms off) still apply first.
- **Loading:** each folder is one small download, fetched only when a page from it is on screen, after the page is idle. Until it arrives the
  grid shows `defaultButton` itself, so nothing looks different while it loads.
- **New buttons:** raise `COUNT` in `includes/uhub/scripts/make-10000-buttons.cjs` (and `OWN_BUTTON_COUNT` in `../own-button.tsx`), then run
  `node scripts/make-10000-buttons.cjs` from `includes/uhub`. It never overwrites a button file that already exists.
- **Pages:** which button sits where is still `../custom-button-pages.ts` + `../additional-hard-coded-custom-button-pages.ts` (715 pages of 16).
