// Button 25 · button page 2 · its own file (README 22.060; how to change it: ../README.md).
// Today: umiRO (Salem, 2026-12-27): the yellow double sword from the umiRO window. Pressing it closes the uHub and opens the umiRO window,
// the same as the front page's "Play umiRO?" button.
import React from 'react';
import { Swords } from 'lucide-react';
import type { OwnButtonPress, OwnButtonProps } from '../../own-button';

export const press: OwnButtonPress = (ctx) => {
  ctx.closeHub?.();
  window.dispatchEvent(new CustomEvent('umiro:open')); // App.tsx UMIRO_OPEN_EVENT
  return true;
};

export default function Button00025({ defaultButton }: OwnButtonProps) {
  return React.cloneElement(defaultButton, { title: 'Play umiRO', 'aria-label': 'Play umiRO', 'data-umiro-button': '25' },
    <span className="text-xl leading-none"><Swords className="h-5 w-5" color="#fbbf24" aria-hidden /></span>);
}
