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
  assert.equal(r.sprite, 'data/sprite/\u00c0\u00ce\u00b0\u00a3\u00c1\u00b7/\u00b8\u00f6\u00c5\u00eb/\u00b3\u00b2/\u00b0\u00cb\u00bb\u00e7_\u00b3\u00b2.spr'.toLowerCase());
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
