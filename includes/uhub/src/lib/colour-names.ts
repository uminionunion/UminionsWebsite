// 22.044 (Salem A): a plain name for a #rrggbb colour, for the "you claimed a pixel" toast ("Red (#EF4444)"). The nearest of a short list
// of everyday colour names (by distance in RGB), so any colour from the device's colour wheel gets a name too.
const NAMES: [string, number, number, number][] = [
  ['Black', 0, 0, 0], ['Charcoal', 63, 63, 70], ['Gray', 161, 161, 170], ['Silver', 212, 212, 216], ['White', 255, 255, 255],
  ['Maroon', 127, 29, 29], ['Red', 239, 68, 68], ['Coral', 251, 113, 133], ['Orange', 249, 115, 22], ['Gold', 250, 204, 21],
  ['Yellow', 253, 230, 138], ['Olive', 101, 163, 13], ['Green', 34, 197, 94], ['Forest green', 20, 83, 45], ['Teal', 13, 148, 136],
  ['Cyan', 6, 182, 212], ['Sky blue', 14, 165, 233], ['Blue', 29, 78, 216], ['Navy', 30, 27, 75], ['Purple', 124, 58, 237],
  ['Magenta', 192, 38, 211], ['Pink', 236, 72, 153], ['Rose', 253, 164, 175], ['Brown', 120, 53, 15], ['Bronze', 161, 98, 7],
  ['Tan', 214, 180, 138], ['Cream', 255, 237, 213], ['Lime', 132, 204, 22], ['Lavender', 196, 181, 253], ['Mint', 167, 243, 208],
];
export function colourName(hex: string): string {
  const match = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!match) return hex;
  const [r, g, b] = match.slice(1).map(part => parseInt(part, 16));
  let best = NAMES[0][0];
  let bestDistance = Infinity;
  for (const [name, nr, ng, nb] of NAMES) {
    const distance = (r - nr) ** 2 + (g - ng) ** 2 + (b - nb) ** 2;
    if (distance < bestDistance) { bestDistance = distance; best = name; }
  }
  return best;
}
/** "Red (#EF4444)" */
export const colourLabel = (hex: string) => `${colourName(hex)} (${hex.toUpperCase()})`;
