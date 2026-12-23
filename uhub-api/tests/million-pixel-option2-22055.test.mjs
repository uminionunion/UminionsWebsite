// README 22.055 (Salem, with a photo of Million-Pixel#23): "Lets remove bold of Sharing in TheGardenBux here: and after the button, instead of a
// new line, have the words continue unbolded after the button". Plus the Share button under layer 10 that spilled past the left edge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const viewFile = path.join(root, 'includes', 'uhub', 'src', 'features', 'profile', 'MillionPixelView.tsx');

test('Option 2: only the heading is bold, the bee sits in the line, the sentence flows on; Share under layer 10 is icon only', async () => {
  const view = await readFile(viewFile, 'utf8');
  const start = view.indexOf('<div className="mt-4" data-pixel-option-2>');
  const block = view.slice(start, view.indexOf('</div>', start));
  const live = block.replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  // One paragraph only (no line break after the bee), plain grey text with a bold white heading ending at the semicolon.
  assert.equal((live.match(/<p /g) || []).length, 1, 'one paragraph');
  assert.match(live, /<p className="text-xs leading-relaxed text-gray-200" data-pixel-option-2-text>/);
  assert.match(live, /<b className="font-semibold text-white" data-pixel-option-2-heading>Option 2: Get FREE PixelTickets to paint the MillionPixelBoard;<\/b>/);
  const plain = live.slice(live.indexOf('</b>'));
  assert.ok(plain.includes('by Sharing in TheGardenBux Here:'), '"by Sharing in TheGardenBux Here:" after the bold part');
  assert.ok(!/font-semibold|<b /.test(plain), 'nothing after the heading is bold');
  const bee = plain.indexOf('data-pixel-gardenbux-bee');
  const rest = plain.indexOf('something Green for the Earth');
  assert.ok(plain.indexOf('by Sharing in TheGardenBux Here:') < bee && bee < rest, 'text, bee, then the rest of the sentence');
  assert.match(plain, /<\/button>\{' '\}\s*something Green/, 'the words continue right after the button');
  assert.ok(!/&ldquo;|&rdquo;/.test(live), 'no stray quote marks');
  // The bee: always the bright green TheGardenBux colours, sized for a text line.
  assert.match(live, /className="uhub-gardenbux-button mx-0\.5 inline-flex h-6 w-9 items-center justify-center rounded-md border align-middle text-white shadow"/);
  assert.ok(live.includes('🐝'));
  // Share under layer 10: icon only, so it fits the column.
  const share = view.slice(view.indexOf('data-pixel-share'), view.indexOf('</Button>', view.indexOf('data-pixel-share')));
  assert.ok(share.includes('<Share2 className="h-4 w-4" />'));
  assert.ok(!/<Share2[^>]*\/>\s*Share/.test(share), 'no "Share" word beside the icon');
});
