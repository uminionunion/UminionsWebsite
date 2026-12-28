// umiRO skin tones: the browser client's palette maker (umiro/client/skin-palettes.mjs). node --test umiro/tests/skin-palettes.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { skinRequest, skinPalette, isSkin, TONES, SKIN_FIRST } from '../client/skin-palettes.mjs';

const enc = (s) => encodeURI(s); // the browser sends the CP949 bytes of the path as Latin-1 characters, URL-encoded
const palUrl = (n, sex = '\u00b3\u00b2') => '/' + enc(`data/palette/\u00b8\u00f6/\u00b0\u00cb\u00bb\u00e7_${sex}_${n}.pal`); // 검사_남

test('only palettes 100 to 111 are skin tones', () => {
  assert.equal(skinRequest(palUrl(1)), null);
  assert.equal(skinRequest(palUrl(99)), null);
  assert.equal(skinRequest(palUrl(112)), null);
  const r = skinRequest(palUrl(103));
  assert.equal(r.tone, 3);
  assert.equal(r.sprite, 'data/sprite/\u00c0\u00ce\u00b0\u00a3\u00c1\u00b7/\u00b8\u00f6\u00c5\u00eb/\u00b3\u00b2/\u00b0\u00cb\u00bb\u00e7_\u00b3\u00b2.spr');
  assert.equal(skinRequest(palUrl(100, '\u00bf\u00a9')).tone, 0); // 여
  assert.equal(skinRequest('/data/sprite/x.spr'), null);
});

test('skin shades are found by colour, clothes colours are left', () => {
  for (const c of [[255, 226, 198], [239, 190, 156], [206, 148, 115], [165, 107, 82]]) assert.ok(isSkin(...c), `skin ${c}`);
  for (const c of [[40, 60, 200], [200, 30, 30], [128, 128, 128], [0, 0, 0], [30, 160, 40], [255, 255, 255]]) assert.ok(!isSkin(...c), `not skin ${c}`);
});

test('each tone recolours the skin shades, keeps shading, and nothing else', () => {
  const spr = Buffer.alloc(100 + 1024);
  const pal = spr.subarray(100);
  const put = (i, c) => { pal[i * 4] = c[0]; pal[i * 4 + 1] = c[1]; pal[i * 4 + 2] = c[2]; };
  put(10, [255, 226, 198]); put(11, [206, 148, 115]); put(20, [40, 60, 200]); put(21, [200, 30, 30]);
  for (let tone = 0; tone < TONES.length; tone++) {
    const out = skinPalette(spr, tone);
    assert.equal(out.length, 1024);
    assert.deepEqual([...out.subarray(40, 43)], TONES[tone], `tone ${tone} lightest shade`);
    assert.ok(out[44] <= out[40] && out[45] <= out[41], `tone ${tone} keeps the darker shade darker`);
    assert.deepEqual([...out.subarray(80, 83)], [40, 60, 200]);
    assert.deepEqual([...out.subarray(84, 87)], [200, 30, 30]);
  }
  assert.equal(TONES.length, 12);
  assert.equal(SKIN_FIRST, 100);
});

// Onyx hair (Salem, 2026-12-28): hair palette 100, made from the style's dye palettes 1 and 2.
const { onyxRequest, onyxPalette, ONYX_HAIR } = await import('../client/skin-palettes.mjs');
const hairUrl = (n) => '/' + enc(`data/palette/\u00b8\u00d3\u00b8\u00ae/\u00b8\u00d3\u00b8\u00ae12_\u00bf\u00a9_${n}.pal`); // 머리12_여_n

test('only hair palette 100 is Onyx, and it reads the style\'s palettes 1 and 2', () => {
  assert.equal(ONYX_HAIR, 100);
  assert.equal(onyxRequest(hairUrl(7)), null);
  assert.equal(onyxRequest(palUrl(100)), null); // a body palette is not hair
  const r = onyxRequest(hairUrl(100));
  assert.equal(r.a, 'data/palette/\u00b8\u00d3\u00b8\u00ae/\u00b8\u00d3\u00b8\u00ae12_\u00bf\u00a9_1.pal');
  assert.equal(r.b, 'data/palette/\u00b8\u00d3\u00b8\u00ae/\u00b8\u00d3\u00b8\u00ae12_\u00bf\u00a9_2.pal');
});

test('Onyx turns only the hair shades near-black, keeping light and shade', () => {
  const a = Buffer.alloc(1024), b = Buffer.alloc(1024);
  const put = (buf, i, c) => { buf[i * 4] = c[0]; buf[i * 4 + 1] = c[1]; buf[i * 4 + 2] = c[2]; };
  // hair (differs between dyes): 30 light, 31 dark; face (the same in both): 40
  put(a, 30, [250, 230, 120]); put(b, 30, [200, 160, 240]);
  put(a, 31, [150, 120, 40]); put(b, 31, [120, 80, 170]);
  put(a, 40, [255, 226, 198]); put(b, 40, [255, 226, 198]);
  const out = onyxPalette(a, b);
  assert.equal(out.length, 1024);
  assert.ok(out[120] < 80 && out[121] < 80 && out[122] < 90, `light hair is near-black: ${[...out.subarray(120, 123)]}`);
  assert.ok(out[124] < out[120], 'the darker hair shade stays darker');
  assert.deepEqual([...out.subarray(160, 163)], [255, 226, 198], 'the face is left');
  assert.equal(onyxPalette(null, b), null);
});

// Round 5 (Salem, 2026-12-28: the tone "is changing the dye of the clothes; not the skin"): the skin is palette entries 128 to 135.
const { skinEntries, headSkinRequest, headSkinPalette, SKIN_SLOTS } = await import('../client/skin-palettes.mjs');

test('the skin is entries 128 to 135; tan clothes elsewhere stay as they are', () => {
  const spr = Buffer.alloc(200 + 1024);
  const pal = spr.subarray(200);
  const put = (i, c) => { pal[i * 4] = c[0]; pal[i * 4 + 1] = c[1]; pal[i * 4 + 2] = c[2]; };
  const skin = [[255, 231, 206], [247, 214, 189], [239, 198, 165], [222, 173, 140], [206, 148, 115], [181, 123, 99], [148, 99, 82], [115, 74, 66]];
  SKIN_SLOTS.forEach((i, k) => put(i, skin[k]));
  put(40, [214, 165, 115]); put(41, [189, 140, 90]); // a Novice's tan clothes (the colour test called these skin)
  put(60, [247, 214, 189]); // another entry with one of the skin's colours (also skin)
  assert.deepEqual(skinEntries(pal), [60, ...SKIN_SLOTS]);
  const green = 10; // Green
  const out = skinPalette(spr, green);
  assert.deepEqual([...out.subarray(128 * 4, 128 * 4 + 3)], TONES[green], 'the lightest skin shade is the tone');
  assert.ok(out[135 * 4 + 1] < out[128 * 4 + 1], 'darker skin shades stay darker');
  assert.deepEqual([...out.subarray(160, 163)], [214, 165, 115], 'clothes untouched');
  assert.deepEqual([...out.subarray(164, 167)], [189, 140, 90], 'clothes untouched');
  assert.deepEqual([...out.subarray(240, 243)], [...out.subarray(129 * 4, 129 * 4 + 3)], 'the same skin colour elsewhere is toned too');
});

test('the face asks for its head palette with the tone, from the sprite, a dye or Onyx', () => {
  const face = (hair, s) => '/' + enc(`data/palette/\u00b8\u00d3\u00b8\u00ae/\u00b8\u00d3\u00b8\u00ae2_\u00bf\u00a9_${hair}_s${s}.pal`);
  const own = headSkinRequest(face(0, 103));
  assert.equal(own.tone, 3);
  assert.equal(own.sprite, 'data/sprite/\u00c0\u00ce\u00b0\u00a3\u00c1\u00b7/\u00b8\u00d3\u00b8\u00ae\u00c5\u00eb/\u00bf\u00a9/2_\u00bf\u00a9.spr');
  assert.equal(headSkinRequest(face(4, 110)).palette, 'data/palette/\u00b8\u00d3\u00b8\u00ae/\u00b8\u00d3\u00b8\u00ae2_\u00bf\u00a9_4.pal');
  assert.deepEqual(headSkinRequest(face(100, 107)).onyx, { a: 'data/palette/\u00b8\u00d3\u00b8\u00ae/\u00b8\u00d3\u00b8\u00ae2_\u00bf\u00a9_1.pal', b: 'data/palette/\u00b8\u00d3\u00b8\u00ae/\u00b8\u00d3\u00b8\u00ae2_\u00bf\u00a9_2.pal' });
  assert.equal(headSkinRequest(face(0, 99)), null);
  assert.equal(headSkinRequest(hairUrl(100)), null, 'plain Onyx is not a face request');
  assert.equal(onyxRequest(face(100, 103)), null, 'a face request is not plain Onyx');
  const head = Buffer.alloc(1024);
  [128, 129, 130].forEach((i, k) => { head[i * 4] = 250 - k * 20; head[i * 4 + 1] = 220 - k * 20; head[i * 4 + 2] = 200 - k * 20; });
  head[30 * 4] = 90; head[30 * 4 + 1] = 60; head[30 * 4 + 2] = 30; // hair
  const out = headSkinPalette(head, 7); // Black
  assert.deepEqual([...out.subarray(512, 515)], TONES[7]);
  assert.deepEqual([...out.subarray(120, 123)], [90, 60, 30], 'hair untouched');
});

test('the face\'s colours find the body\'s skin wherever it sits, and the face keeps its hair and eyes', async () => {
  const { faceColours } = await import('../client/skin-palettes.mjs');
  const put = (buf, i, c) => { buf[i * 4] = c[0]; buf[i * 4 + 1] = c[1]; buf[i * 4 + 2] = c[2]; };
  const skin = [[255, 239, 214], [239, 206, 173], [214, 173, 140], [181, 132, 107]];
  // head dyes: hair entries 10 to 12 differ, face skin 50 to 53 and an eye 60 are the same
  const dyeA = Buffer.alloc(1024), dyeB = Buffer.alloc(1024);
  [[10, [250, 220, 90], [180, 120, 220]], [11, [200, 170, 60], [140, 90, 180]], [12, [150, 120, 40], [100, 60, 140]]].forEach(([i, a, b]) => { put(dyeA, i, a); put(dyeB, i, b); });
  skin.forEach((c, k) => { put(dyeA, 50 + k, c); put(dyeB, 50 + k, c); });
  put(dyeA, 60, [40, 60, 120]); put(dyeB, 60, [40, 60, 120]);
  const face = faceColours(dyeA, dyeB);
  assert.equal(face.length, 4, 'four face colours (not the hair, not the eye)');
  // a body whose skin sits at 90 to 93 (not 128 to 135) and whose tan clothes sit at 128 to 131
  const spr = Buffer.alloc(50 + 1024); const body = spr.subarray(50);
  skin.forEach((c, k) => put(body, 90 + k, c));
  [[214, 165, 115], [200, 150, 100], [189, 140, 90], [170, 120, 80]].forEach((c, k) => put(body, 128 + k, c));
  const out = skinPalette(spr, 3, face); // Caramel
  assert.deepEqual([...out.subarray(360, 363)], TONES[3], 'the skin (entry 90) is Caramel');
  assert.deepEqual([...out.subarray(512, 515)], [214, 165, 115], 'the tan clothes (entry 128) stay');
  // the face palette: skin toned, hair and eye kept
  const toned = headSkinPalette(dyeA, 7, dyeA, dyeB); // Black
  assert.deepEqual([...toned.subarray(200, 203)], TONES[7], 'face skin toned');
  assert.deepEqual([...toned.subarray(40, 43)], [250, 220, 90], 'hair kept');
  assert.deepEqual([...toned.subarray(240, 243)], [40, 60, 120], 'eye kept');
});
