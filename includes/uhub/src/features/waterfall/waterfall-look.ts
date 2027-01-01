// README-UnionWaterfall11.md W.009 (v5.01.09 SOOOSMALLPATCH): one place for the window's readable looks (Salem A, D, H, I).
//   field: every typed box (black with white words; its hint in bright gray). note: the small words (bright gray, like umiRO's rates line).
//   label: white words beside a tick or a switch. plain: a button with no background of its own (the X, the "i", "*").
export const field = 'w-full rounded border border-gray-600 bg-black px-2 py-1.5 text-sm text-white placeholder:text-gray-300';
export const smallField = 'w-full rounded border border-gray-600 bg-black px-1.5 py-1 text-xs text-white placeholder:text-gray-300 sm:text-sm';
export const note = 'uhub-waterfall-note text-xs leading-snug text-gray-300 sm:text-sm';
export const label = 'flex items-start gap-1.5 text-xs leading-snug text-white sm:text-sm';
export const section = 'rounded-lg border border-gray-800 bg-black/70 p-2 sm:p-3';
export const heading = 'mb-1 text-sm font-bold text-white sm:text-base';
export const plain = 'rounded-full border-0 bg-transparent shadow-none text-white hover:text-amber-300';
/** A request key for a payment that must never happen twice. */
export const requestKey = (what: string) => `wf-${what}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
