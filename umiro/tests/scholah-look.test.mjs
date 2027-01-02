// ScholahRO's own look (umiro/client/scholah-look.mjs, ScholahROv1.0.00): every picture format the game uses comes out in
// ScholahRO's colours; magenta, colour 0, players' bodies and heads, and the hair and clothes palettes stay as they are.
// Run: node --test umiro/tests/scholah-look.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { recolour, scholahColour, scholahRecolours, scholahLookRequest, lookPaths, isMagenta, SCHOLAH_LOOK_VERSION } from '../client/scholah-look.mjs';

const GREEN = [40, 160, 40];
const changed = (a, b) => a.some((v, i) => v !== b[i]);

function palette(colours) {
  const p = Buffer.alloc(1024);
  colours.forEach(([r, g, b], i) => { p[i * 4] = r; p[i * 4 + 1] = g; p[i * 4 + 2] = b; });
  return p;
}

test('the colour rule: hues turn, greys get the tint, magenta stays, light stays', () => {
  assert.ok(changed(scholahColour(...GREEN), GREEN), 'green changes');
  assert.ok(changed(scholahColour(128, 128, 128), [128, 128, 128]), 'grey changes too');
  assert.deepEqual(scholahColour(255, 0, 255), [255, 0, 255]);
  assert.ok(isMagenta(255, 0, 255) && isMagenta(252, 3, 253));
  assert.deepEqual(scholahColour(0, 0, 0), [0, 0, 0], 'black stays black');
  const [r, g, b] = scholahColour(...GREEN);
  const light = (x) => (Math.max(...x) + Math.min(...x)) / 2;
  assert.ok(Math.abs(light([r, g, b]) - light(GREEN)) <= 1, 'as light as before');
});

test('which files: pictures yes, players\' bodies and palettes no', () => {
  assert.ok(scholahRecolours('data/texture/grass01.bmp'));
  assert.ok(scholahRecolours('data/sprite/몬스터/poring.spr'));
  assert.ok(scholahRecolours('data/texture/effect/a.tga'));
  assert.ok(!scholahRecolours('data/sprite/인간족/몸통/남/x.spr'));
  assert.ok(!scholahRecolours('data/sprite/도람족/몸통/여/x.spr'));
  assert.ok(!scholahRecolours('data/palette/몸/x.pal'));
  assert.ok(!scholahRecolours('data/prontera.gat'));
  assert.ok(!scholahRecolours('data/sprite/몬스터/poring.act'));
});

test('addresses: the look prefix comes off; Korean folders read both ways', () => {
  assert.equal(scholahLookRequest(`/scholah-look/v${SCHOLAH_LOOK_VERSION}/data/texture/a.bmp`), '/data/texture/a.bmp');
  assert.equal(scholahLookRequest('/data/texture/a.bmp'), null);
  const p = lookPaths('/data/sprite/' + encodeURIComponent('\xC0\xCE\xB0\xA3\xC1\xB7') + '/x.spr');
  assert.equal(p.named, 'data/sprite/인간족/x.spr');
  assert.equal(p.raw, 'data/sprite/\xC0\xCE\xB0\xA3\xC1\xB7/x.spr');
});

test('.pal: every colour but colour 0', () => {
  const pal = palette([[255, 0, 255], GREEN]);
  const out = recolour('data/texture/x.pal', pal);
  assert.deepEqual([...out.subarray(0, 3)], [255, 0, 255]);
  assert.ok(changed([...out.subarray(4, 7)], GREEN));
  assert.deepEqual([...pal.subarray(4, 7)], GREEN, 'the original is left alone');
});

test('.spr 2.1 (still recoloured where not drawn new): palette and full-colour frames; packed frames untouched', () => {
  const head = Buffer.from([0x53, 0x50, 1, 2, 1, 0, 1, 0]); // "SP", version 2.1, 1 indexed frame, 1 full-colour frame
  const indexed = Buffer.concat([Buffer.from([2, 0, 1, 0, 3, 0]), Buffer.from([0, 2, 5])]); // 2x1, packed size 3
  const rgba = Buffer.concat([Buffer.from([1, 0, 1, 0]), Buffer.from([255, GREEN[2], GREEN[1], GREEN[0]])]); // 1x1, alpha blue green red
  const spr = Buffer.concat([head, indexed, rgba, palette([[255, 0, 255], GREEN])]);
  const out = recolour('data/sprite/기타/x.spr', spr);
  assert.deepEqual([...out.subarray(8, 17)], [...spr.subarray(8, 17)], 'packed frame unchanged');
  const px = out.subarray(21, 25);
  assert.ok(changed([px[3], px[2], px[1]], GREEN), 'full-colour pixel changes');
  const pal = out.subarray(out.length - 1024);
  assert.deepEqual([...pal.subarray(0, 3)], [255, 0, 255]);
  assert.ok(changed([...pal.subarray(4, 7)], GREEN));
});

test('.bmp: 8-bit colour table and 24-bit pixels; magenta stays', () => {
  const bmp8 = Buffer.alloc(54 + 1024 + 4);
  bmp8.write('BM', 0); bmp8.writeUInt32LE(54 + 1024, 10); bmp8.writeUInt32LE(40, 14); bmp8.writeInt32LE(1, 18); bmp8.writeInt32LE(1, 22);
  bmp8.writeUInt16LE(8, 28); bmp8.writeUInt32LE(2, 46);
  bmp8[54] = 255; bmp8[55] = 0; bmp8[56] = 255; // colour 0: magenta (blue green red)
  bmp8[58] = GREEN[2]; bmp8[59] = GREEN[1]; bmp8[60] = GREEN[0];
  const o8 = recolour('data/texture/x.bmp', bmp8);
  assert.deepEqual([...o8.subarray(54, 57)], [255, 0, 255]);
  assert.ok(changed([o8[60], o8[59], o8[58]], GREEN));
  const bmp24 = Buffer.alloc(54 + 8);
  bmp24.write('BM', 0); bmp24.writeUInt32LE(54, 10); bmp24.writeUInt32LE(40, 14); bmp24.writeInt32LE(2, 18); bmp24.writeInt32LE(1, 22); bmp24.writeUInt16LE(24, 28);
  bmp24.set([GREEN[2], GREEN[1], GREEN[0], 255, 0, 255], 54);
  const o24 = recolour('data/texture/x.bmp', bmp24);
  assert.ok(changed([o24[56], o24[55], o24[54]], GREEN));
  assert.deepEqual([...o24.subarray(57, 60)], [255, 0, 255]);
});

test('.tga: plain and packed pixels', () => {
  const head = (type) => { const h = Buffer.alloc(18); h[2] = type; h.writeUInt16LE(2, 12); h.writeUInt16LE(1, 14); h[16] = 24; return h; };
  const plain = Buffer.concat([head(2), Buffer.from([GREEN[2], GREEN[1], GREEN[0], GREEN[2], GREEN[1], GREEN[0]])]);
  const op = recolour('data/texture/x.tga', plain);
  assert.ok(changed([op[20], op[19], op[18]], GREEN) && changed([op[23], op[22], op[21]], GREEN));
  const packed = Buffer.concat([head(10), Buffer.from([0x81, GREEN[2], GREEN[1], GREEN[0]])]); // one packet: 2 of the same pixel
  const ok = recolour('data/texture/x.tga', packed);
  assert.equal(ok.length, packed.length);
  assert.ok(changed([ok[21], ok[20], ok[19]], GREEN));
});

test('anything it can\'t read goes out as it was', () => {
  const junk = Buffer.from('not a picture');
  assert.equal(recolour('data/texture/x.bmp', junk), junk);
  assert.equal(recolour('data/sprite/인간족/x.spr', junk), junk);
  assert.equal(recolour('data/texture/x.bmp', null), null);
});

import { drawTexture, scholahDraws } from '../client/scholah-look.mjs';
function bmp24(w, h, fn) {
  const row = Math.ceil((w * 3) / 4) * 4, b = Buffer.alloc(54 + row * h);
  b.write('BM', 0); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14); b.writeInt32LE(w, 18); b.writeInt32LE(h, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, bl] = fn(x, y); const o = 54 + y * row + x * 3; b[o] = bl; b[o + 1] = g; b[o + 2] = r; }
  return b;
}

test('map textures are drawn new: which ones', () => {
  assert.ok(scholahDraws('data/texture/바닥/grass01.bmp'));
  assert.ok(scholahDraws('data/texture/내부소품/wall.tga'));
  assert.ok(!scholahDraws('data/texture/scr_logo.bmp'), 'logos straight in data/texture/ are recoloured only');
  assert.ok(!scholahDraws('data/texture/유저인터페이스/btn_ok.bmp'), 'windows are recoloured, not redrawn');
  assert.ok(!scholahDraws('data/texture/effect/fire.tga'));
  assert.ok(!scholahDraws('data/sprite/몬스터/poring.spr'));
});

test('a drawn texture: same size, same see-through outline, none of the original drawing, the same every time', () => {
  const circle = (x, y) => (x - 16) ** 2 + (y - 16) ** 2 < 150;
  // Two originals with the same outline and the same average colour but different drawings inside.
  const a = bmp24(32, 32, (x, y) => (circle(x, y) ? [60, 140, 50] : [255, 0, 255]));
  const b = bmp24(32, 32, (x, y) => (circle(x, y) ? ((x + y) % 2 ? [40, 120, 30] : [80, 160, 70]) : [255, 0, 255]));
  const da = drawTexture('data/texture/나무/leaf.bmp', a), db = drawTexture('data/texture/나무/leaf.bmp', b);
  assert.equal(da.readInt32LE(18), 32); assert.equal(da.readInt32LE(22), 32);
  assert.deepEqual(da, db, 'the drawing inside the original makes no difference');
  assert.deepEqual(drawTexture('data/texture/나무/leaf.bmp', a), da, 'the same every time');
  const px = (buf, x, y) => { const o = 54 + y * 96 + x * 3; return [buf[o + 2], buf[o + 1], buf[o]]; };
  assert.deepEqual(px(da, 0, 0), [255, 0, 255], 'see-through stays see-through');
  assert.notDeepEqual(px(da, 16, 16), [60, 140, 50], 'drawn in ScholahRO colours');
  assert.notDeepEqual(drawTexture('data/texture/나무/other.bmp', a), da, 'each file its own pattern');
});

test('a drawn ground tile meets its neighbours without a seam', () => {
  const t = drawTexture('data/texture/필드/grass01.bmp', bmp24(64, 64, () => [60, 140, 50]));
  const px = (x, y) => { const o = 54 + y * 192 + x * 3; return [t[o], t[o + 1], t[o + 2]]; };
  let jump = 0;
  for (let y = 0; y < 64; y++) jump += px(63, y).reduce((s, v, i) => s + Math.abs(v - px(0, y)[i]), 0);
  assert.ok(jump / 64 < 60, `left and right edges match (${(jump / 64).toFixed(1)})`);
});

import { drawSprite, drawIcon, scholahDrawsKind } from '../client/scholah-look.mjs';

/** A .spr 2.0 with indexed frames of the given sizes, each filled by fn(frame, x, y) (palette index), and a palette. */
function spr20(sizes, fn) {
  const parts = [Buffer.from([0x53, 0x50, 0, 2]), Buffer.alloc(4)];
  parts[1].writeUInt16LE(sizes.length, 0);
  sizes.forEach(([w, h], f) => {
    const head = Buffer.alloc(4); head.writeUInt16LE(w, 0); head.writeUInt16LE(h, 2);
    const px = Buffer.alloc(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[y * w + x] = fn(f, x, y);
    parts.push(head, px);
  });
  parts.push(palette([[255, 0, 255], GREEN, [200, 30, 30]]));
  return Buffer.concat(parts);
}

test('sprites drawn new: which ones', () => {
  assert.equal(scholahDrawsKind('data/sprite/몬스터/poring.spr'), 'creature');
  assert.equal(scholahDrawsKind('data/sprite/npc/4_f_kafra1.spr'), 'figure');
  assert.equal(scholahDrawsKind('data/sprite/아이템/apple.spr'), 'item');
  assert.equal(scholahDrawsKind('data/texture/유저인터페이스/item/apple.bmp'), 'icon');
  assert.equal(scholahDrawsKind('data/texture/유저인터페이스/collection/apple.bmp'), 'icon');
  assert.equal(scholahDrawsKind('data/sprite/인간족/몸통/남/x.spr'), null, 'players keep their bodies');
  assert.equal(scholahDrawsKind('data/sprite/인간족/머리통/남/1_남.spr'), null, 'and their heads');
  assert.equal(scholahDrawsKind('data/sprite/인간족/검사/검사_남_검.spr'), 'weapon');
  assert.equal(scholahDrawsKind('data/sprite/악세사리/남/남_cap.spr'), 'headgear');
  assert.equal(scholahDrawsKind('data/sprite/방패/검사/검사_남_가드.spr'), 'shield');
  assert.equal(scholahDrawsKind('data/sprite/이팩트/fire.spr'), 'effect');
  assert.equal(scholahDrawsKind('data/texture/유저인터페이스/illust/kafra_01.bmp'), 'illust');
  assert.equal(scholahDrawsKind('data/texture/유저인터페이스/cardbmp/poring.bmp'), 'card');
  assert.equal(scholahDrawsKind('data/sprite/몬스터/poring.act'), null, 'animations stay, so frames still line up');
  assert.equal(scholahDrawsKind('data/texture/유저인터페이스/btn_ok.bmp'), null, 'windows are recoloured only');
});

test('a drawn sprite: same frames and sizes, none of the original drawing, the same every time', () => {
  const sizes = [[40, 36], [42, 38], [1, 1], [60, 50]];
  const a = spr20(sizes, () => 1), b = spr20(sizes, (f, x, y) => (x + y + f) % 3);
  const da = drawSprite('data/sprite/몬스터/poring.spr', a), db = drawSprite('data/sprite/몬스터/poring.spr', b);
  assert.deepEqual(da, db, 'the drawing inside the original makes no difference');
  assert.deepEqual(drawSprite('data/sprite/몬스터/poring.spr', a), da, 'the same every time');
  assert.equal(da.toString('latin1', 0, 2), 'SP'); assert.equal(da[3], 2); assert.equal(da.readUInt16LE(4), 4); assert.equal(da.readUInt16LE(6), 0);
  let at = 8;
  for (const [w, h] of sizes) { assert.equal(da.readUInt16LE(at), w); assert.equal(da.readUInt16LE(at + 2), h); at += 4 + w * h; }
  assert.equal(da.length, at + 1024, 'frames then a 256-colour palette');
  const first = da.subarray(12, 12 + 40 * 36);
  assert.ok(first.some((c) => c > 1) && first.some((c) => c === 0), 'a drawing on a see-through background');
  assert.notDeepEqual(drawSprite('data/sprite/몬스터/lunatic.spr', a), da, 'another monster looks different');
  assert.deepEqual([...da.subarray(da.length - 1024, da.length - 1021)], [255, 0, 255], 'colour 0 stays see-through');
  assert.equal(recolour('data/sprite/몬스터/poring.spr', b).toString('hex'), da.toString('hex'), 'recolour() hands out the drawing');
});

test('full-colour frames are drawn too, bottom row first', () => {
  const head = Buffer.from([0x53, 0x50, 0, 2, 0, 0, 1, 0]);
  const frame = Buffer.concat([Buffer.from([30, 0, 30, 0]), Buffer.alloc(30 * 30 * 4, 7)]);
  const out = drawSprite('data/sprite/npc/guide.spr', Buffer.concat([head, frame]));
  assert.equal(out.readUInt16LE(4), 0); assert.equal(out.readUInt16LE(6), 1);
  assert.equal(out.readUInt16LE(8), 30); assert.equal(out.readUInt16LE(10), 30);
  const px = out.subarray(12, 12 + 30 * 30 * 4);
  assert.ok(px.some((v, i) => i % 4 === 0 && v === 255) && px.some((v, i) => i % 4 === 0 && v === 0), 'solid drawing, see-through around it');
});

test('a drawn item picture: same size, magenta around a new object', () => {
  const a = bmp24(24, 24, () => [10, 200, 10]), b = bmp24(24, 24, (x, y) => ((x * y) % 2 ? [255, 0, 255] : [1, 2, 3]));
  const da = drawIcon('data/texture/유저인터페이스/item/apple.bmp', a);
  assert.deepEqual(da, drawIcon('data/texture/유저인터페이스/item/apple.bmp', b), 'the original drawing makes no difference');
  assert.equal(da.readInt32LE(18), 24); assert.equal(da.readInt32LE(22), 24);
  const corner = [da[54 + 2], da[54 + 1], da[54]];
  assert.deepEqual(corner, [255, 0, 255], 'magenta around it');
  assert.equal(drawIcon('data/texture/유저인터페이스/btn_ok.bmp', a), null);
});

test('weapons, headgear, shields and effects drawn new; a weapon in the players\' folder is drawn though bodies are kept', () => {
  const sizes = [[30, 40], [32, 40]];
  for (const path of ['data/sprite/인간족/검사/검사_남_검.spr', 'data/sprite/악세사리/남/남_cap.spr', 'data/sprite/방패/검사/검사_남_가드.spr', 'data/sprite/이팩트/fire.spr']) {
    const a = spr20(sizes, () => 1), b = spr20(sizes, (f, x, y) => (x * y + f) % 3);
    const da = recolour(path, a);
    assert.deepEqual(da, recolour(path, b), `${path}: the original drawing makes no difference`);
    assert.ok(da.subarray(12, 12 + 30 * 40).some((c) => c > 0), `${path}: something is drawn`);
  }
  const body = spr20(sizes, () => 1);
  assert.equal(recolour('data/sprite/인간족/몸통/남/x.spr', body), body, 'bodies go out as they are');
});

test('NPC pictures and card pictures drawn new', () => {
  const a = bmp24(80, 120, () => [10, 200, 10]), b = bmp24(80, 120, (x, y) => [x, y, 7]);
  const ill = drawIcon('data/texture/유저인터페이스/illust/kafra_01.bmp', a);
  assert.deepEqual(ill, drawIcon('data/texture/유저인터페이스/illust/kafra_01.bmp', b));
  assert.equal(ill.readInt32LE(18), 80); assert.equal(ill.readInt32LE(22), 120);
  const card = drawIcon('data/texture/유저인터페이스/cardbmp/poring.bmp', a);
  assert.deepEqual(card, drawIcon('data/texture/유저인터페이스/cardbmp/poring.bmp', b));
  assert.notDeepEqual([card[54 + 2], card[54 + 1], card[54]], [255, 0, 255], 'a card is framed all the way to its edge');
});

import { drawEffectTexture, scholahDrawsEffect } from '../client/scholah-look.mjs';
test('effect textures drawn as ScholahRO\'s own glow: same size, nothing of the original, not even its outline', () => {
  assert.ok(scholahDrawsEffect('data/texture/effect/fire.tga'));
  assert.ok(!scholahDrawsEffect('data/texture/바닥/grass.bmp'));
  const a = bmp24(32, 32, () => [255, 0, 255]), b = bmp24(32, 32, (x, y) => [x * 8, y * 8, 0]);
  const da = drawEffectTexture('data/texture/effect/fire.bmp', a);
  assert.deepEqual(da, drawEffectTexture('data/texture/effect/fire.bmp', b));
  assert.equal(da.readInt32LE(18), 32);
  assert.deepEqual([da[54 + 2], da[54 + 1], da[54]], [0, 0, 0], 'black (see-through when added) at the corner');
  assert.equal(recolour('data/texture/effect/fire.bmp', b).toString('hex'), da.toString('hex'));
});

import { drawWindow, scholahDrawsWindow } from '../client/scholah-look.mjs';
test('windows drawn new: same size and see-through outline, buttons carry ScholahRO\'s own word, nothing of the original drawing', () => {
  const W = 'data/texture/유저인터페이스/basic_interface/';
  assert.ok(scholahDrawsWindow(W + 'btn_ok.bmp') && scholahDrawsWindow('data/texture/유저인터페이스/login_interface/win_select.bmp'));
  for (const kept of ['data/texture/유저인터페이스/item/apple.bmp', 'data/texture/유저인터페이스/illust/k.bmp', 'data/texture/유저인터페이스/loading01.bmp', 'data/texture/유저인터페이스/login_interface/bg_login.tga', 'data/texture/유저인터페이스/map/prontera.bmp'])
    assert.ok(!scholahDrawsWindow(kept), kept);
  // A button: magenta corners stay see-through, the rest is drawn the same whatever the original showed.
  const a = bmp24(42, 20, (x, y) => ((x < 2 && y < 2) ? [255, 0, 255] : [10, 10, 200])), b = bmp24(42, 20, (x, y) => ((x < 2 && y < 2) ? [255, 0, 255] : [x * 5, y * 9, 40]));
  const da = drawWindow(W + 'btn_ok.bmp', a);
  assert.deepEqual(da, drawWindow(W + 'btn_ok.bmp', b));
  assert.equal(da.readInt32LE(18), 42); assert.equal(da.readInt32LE(22), 20);
  assert.deepEqual([da[54 + 2], da[54 + 1], da[54]], [255, 0, 255], 'the see-through corner stays');
  const row = Math.ceil((42 * 24) / 32) * 4, colours = new Set();
  for (let y = 0; y < 20; y++) for (let x = 0; x < 42; x++) { const o = 54 + y * row + x * 3; colours.add(da.readUIntLE(o, 3)); }
  assert.ok(colours.size >= 3, 'a button with its word written on it');
  assert.notDeepEqual(drawWindow(W + 'btn_ok.bmp', b), drawWindow(W + 'btn_cancel.bmp', b), 'each button its own word');
  assert.equal(recolour(W + 'btn_ok.bmp', b).toString('hex'), da.toString('hex'), 'the game gets the drawing');
});
