// Button 24 · button page 2 · its own file (README 22.060; how to change it: ../README.md).
// Today: TheWaterfallButton (README section 32, V5.01.01 ItBegins): the pink U$ logo; opens UnionWaterfall#11, the job board for
// $30.22+/hr and/or $62,500+/yr work. (It was the wrench / GitHub link; the GitHub code page is the "Code" button on button page 1.)
// The shared grid already draws the U$ (CustomButtonGrid.tsx) and opens the window (custom-button-actions.ts); this file does the same
// on purpose, so the button keeps working whichever of the two loads first.
import type { OwnButtonPress, OwnButtonProps } from '../../own-button';

export default function Button00024({ defaultButton }: OwnButtonProps) {
  return defaultButton;
}

export const press: OwnButtonPress = (ctx, page) => {
  if (page !== 2 || !ctx.openWaterfall) return;
  ctx.openWaterfall();
  return true;
};
