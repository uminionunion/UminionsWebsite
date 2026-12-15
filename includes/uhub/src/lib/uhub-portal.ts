// README 13.055: one box at the end of <body> for things drawn outside the uHub (popovers, the radio mini bar, preview windows).
// The uHub's Tailwind classes only work inside `.uhub-root` (tailwind.config `important: '.uhub-root'`, no preflight), so anything
// portaled straight into <body> lost all its styles. `display: contents` keeps the box itself out of the layout.
// (13.054 made this box for UnionRadio as `radioPortalRoot()` in features/unionradio/radio-ui.tsx; that now uses this.)
export function uhubPortalRoot(): HTMLElement {
  let box = document.getElementById('uhub-radio-portal');
  if (!box) {
    box = document.createElement('div');
    box.id = 'uhub-radio-portal';
    box.className = 'uhub-root dark';
    box.style.display = 'contents';
    document.body.appendChild(box);
  }
  return box;
}
