// Button 20 · button page 2 · its own file (README 22.060; how to change it: ../README.md).
// Today: TheWaterfallButton (README-UnionWaterfall11.md, v5.01.02): the pink U$ logo; opens UnionWaterfall#11, the job board for
// $30.22+/hr and/or $62,500+/yr work. (It was on button 24 in V5.01.01; Salem moved it here so it never clashes with main.)
// The shared grid already draws the U$ (CustomButtonGrid.tsx) and opens the window (custom-button-actions.ts); this file does the same
// on purpose, so the button keeps working whichever of the two loads first.
import type { OwnButtonPress, OwnButtonProps } from '../../own-button';

export default function Button00020({ defaultButton }: OwnButtonProps) {
  return defaultButton;
}

export const press: OwnButtonPress = (ctx, page) => {
  if (page !== 2 || !ctx.openWaterfall) return;
  ctx.openWaterfall();
  return true;
};
