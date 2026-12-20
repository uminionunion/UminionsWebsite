// README 22.047 (Salem B): another part of the uHub can press one of the 10,000 buttons exactly as if it were clicked in the grid.
// The hub listens for this event and runs it through activateCustomButton() (README section 3), so every rule (switched off, logged out,
// who may open it) stays in one place. Only the buttons listed in ALLOWED can be pressed this way.
export const PRESS_BUTTON_EVENT = 'uhub:press-custom-button';
export type PressButtonDetail = { page: number; number: number };
const ALLOWED = new Set(['1:14']); // TheGardenBux's bee (Million-Pixel#23 → Option 2)
export const mayPressFromElsewhere = (detail: PressButtonDetail | undefined | null): detail is PressButtonDetail =>
  !!detail && Number.isInteger(detail.page) && Number.isInteger(detail.number) && ALLOWED.has(`${detail.page}:${detail.number}`);
