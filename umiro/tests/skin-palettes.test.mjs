// umiRO skin tones: the browser client's palette maker (umiro/client/skin-palettes.mjs). node --test umiro/tests/skin-palettes.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { skinRequest, skinPalette, isSkin, TONES, SKIN_FIRST } from '../client/skin-palettes.mjs';

const enc = (s) => encodeURI(s); // the browser sends the CP949 bytes of the path as Latin-1 characters, URL-encoded
const palUrl = (n, sex = '\u00b3\u00b2') => '/' + enc(`data/palette/\u00b8\u00f6/\u00b0\u00cb\u00bb\u00e7_${sex}_${n}.pal`); // 검사_남

test('only palettes 100 to 117 are No Team races (MiniPatchOneMore; ~~100 to 111~~)', () => {
  assert.equal(skinRequest(palUrl(1)), null);
  assert.equal(skinRequest(palUrl(99)), null);
  assert.equal(skinRequest(palUrl(118)), null);
  assert.equal(skinRequest(palUrl(117)).tone, 17);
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
  assert.equal(TONES.length, 18); // MiniPatchOneMore: 18 races (~~12 tones~~)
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

test('round 6: the skin is the colours every first class draws with, wherever each sprite keeps them; filler and clothes stay', async () => {
  const { sprUsage, sharedSkinColours, firstClassBodies } = await import('../client/skin-palettes.mjs');
  // A version 2.1 sprite: one frame drawing each entry in `draw` 10 times (run-length zeros between), then its 1,024-byte palette.
  const sprite = (colours, draw) => {
    const px = []; for (const i of draw) { for (let k = 0; k < 10; k++) px.push(i); px.push(0, 2); }
    const head = Buffer.from([0x53, 0x50, 1, 2, 1, 0, 0, 0]); // "SP", version 2.1, 1 indexed frame, 0 rgba
    const frame = Buffer.alloc(6); frame.writeUInt16LE(16, 0); frame.writeUInt16LE(16, 2); frame.writeUInt16LE(px.length, 4);
    const pal = Buffer.alloc(1024);
    for (let i = 128; i < 136; i++) { pal[i * 4] = 255; pal[i * 4 + 2] = 255; } // ff00ff filler, as on the VPS
    for (const [i, c] of Object.entries(colours)) { pal[i * 4] = c[0]; pal[i * 4 + 1] = c[1]; pal[i * 4 + 2] = c[2]; }
    return Buffer.concat([head, frame, Buffer.from(px), pal]);
  };
  const skin = [[255, 231, 206], [239, 198, 165], [206, 156, 123], [165, 115, 90]];
  const clothes = [[60, 80, 200], [150, 40, 160], [40, 140, 60], [230, 230, 230], [180, 130, 40], [90, 120, 60]];
  const bodies = [];
  // Novice: skin at 40 to 43, tan clothes (skin-like!) at 10 to 12
  const tan = [[214, 165, 115], [190, 140, 95], [160, 115, 75]];
  bodies.push(sprite({ 40: skin[0], 41: skin[1], 42: skin[2], 43: skin[3], 10: tan[0], 11: tan[1], 12: tan[2] }, [10, 11, 12, 40, 41, 42, 43]));
  // six other first classes: the same skin at other entries (a step or two off), their own clothes
  clothes.forEach((c, k) => {
    const at = 60 + k * 8;
    const cols = { [at]: skin[0].map((v) => v - (k % 2)), [at + 1]: skin[1], [at + 2]: skin[2], [at + 3]: skin[3], [at + 4]: c, [at + 5]: c.map((v) => v * 0.7 | 0) };
    bodies.push(sprite(cols, [at, at + 1, at + 2, at + 3, at + 4, at + 5]));
  });
  assert.equal(sprUsage(bodies[0])[40], 10, 'pixel counts read from the frame');
  assert.equal(sprUsage(bodies[0])[128], 0, 'the filler is never drawn');
  const shared = sharedSkinColours(bodies);
  assert.equal(shared.length, 4, 'the four skin colours, not the Novice\'s tan clothes');
  const out = skinPalette(bodies[0], 3, null, shared); // Caramel
  assert.deepEqual([...out.subarray(160, 163)], TONES[3], 'skin entry 40 is Caramel');
  assert.deepEqual([...out.subarray(40, 43)], tan[0], 'the tan clothes (entry 10) stay');
  assert.deepEqual([...out.subarray(512, 515)], [255, 0, 255], 'the filler (entry 128) stays');
  // the face, by the same colours: a head palette with skin at 30 to 33 and hair at 5 to 7 that differs between dyes
  const head = Buffer.alloc(1024), dyeB = Buffer.alloc(1024);
  skin.forEach((c, k) => { head.set(c, (30 + k) * 4); dyeB.set(c, (30 + k) * 4); });
  [[250, 220, 160], [230, 200, 140], [200, 170, 120]].forEach((c, k) => { head.set(c, (5 + k) * 4); dyeB.set([120, 60, 200], (5 + k) * 4); });
  const face = headSkinPalette(head, 7, head, dyeB, shared); // Black
  assert.deepEqual([...face.subarray(120, 123)], TONES[7], 'face skin toned');
  assert.deepEqual([...face.subarray(20, 23)], [250, 220, 160], 'blonde hair (skin-coloured!) kept: it changes between dyes');
  assert.equal(firstClassBodies('\u00bf\u00a9').length, 7);
  // OneeeMorePatchhh: Team Water (Blue) dyes the clothes and never the skin; with a tone the skin still takes the tone.
  const { teamDye, TEAM_COLOURS } = await import('../client/skin-palettes.mjs');
  const blue = skinPalette(bodies[0], null, null, shared, 3);
  assert.deepEqual([...blue.subarray(160, 163)], skin[0].map((v) => v - 0), 'no tone, no team on the skin: entry 40 keeps its own colour');
  const tanBlue = [...blue.subarray(40, 43)];
  assert.ok(tanBlue[2] > tanBlue[0] && tanBlue[2] > tanBlue[1], `the tan clothes turn blue (${tanBlue})`);
  assert.deepEqual([...blue.subarray(512, 515)], [255, 0, 255], 'the filler stays');
  const both = skinPalette(bodies[0], 3, null, shared, 3);
  assert.deepEqual([...both.subarray(160, 163)], TONES[3], 'Caramel skin with Team Water');
  assert.deepEqual([...both.subarray(40, 43)], tanBlue, 'and the same blue clothes');
  const onyx = teamDye(Buffer.from(bodies[0].subarray(bodies[0].length - 1024)), 1, [40, 41, 42, 43]);
  const o = [...onyx.subarray(40, 43)];
  assert.ok(Math.max(...o) < 100, `Onyx clothes are near-black (${o})`);
  assert.equal(TEAM_COLOURS.length, 8);
});

test('Teams: one look carries the team and the race (100 + team x 19 + race, 18 = none; MiniPatchOneMore); Doram bodies take the team only', async () => {
  const { lookOf, lookParts, LAST_LOOK, TONES, RACES } = await import('../client/skin-palettes.mjs');
  const { creationLook } = await import('../portal/lib.mjs');
  assert.equal(TONES.length, 18); assert.equal(RACES.length, 18);
  assert.equal(lookOf(0, 3), 103, 'No Team keeps the races at 100 to 117');
  assert.equal(lookOf(0, null), 0, 'nothing chosen: the class\'s own colours');
  assert.equal(lookOf(3, 3), 160, 'Water with LeaveMeAlone');
  assert.equal(lookOf(7, null), 251, 'Ghost Team with no race is the last number');
  assert.equal(LAST_LOOK, 251);
  for (let t = 0; t < 8; t++) for (const tone of [null, 0, 5, 11, 12, 17]) {
    assert.equal(creationLook(t, tone), lookOf(t, tone), `portal and client agree (${t}, ${tone})`);
    if (lookOf(t, tone)) assert.deepEqual(lookParts(lookOf(t, tone)), { team: t, tone });
  }
  assert.equal(lookParts(99), null); assert.equal(lookParts(252), null);
  const human = (n) => `/data/palette/\u00b8\u00f6/\u00c3\u00ca\u00ba\u00b8\u00c0\u00da_\u00bf\u00a9_${n}.pal`;
  const doram = (n) => `/data/palette/\u00b5\u00b5\u00b6\u00f7\u00c1\u00b7/body/x_\u00bf\u00a9_${n}.pal`;
  assert.deepEqual([skinRequest(human(160)).team, skinRequest(human(160)).tone], [3, 3]);
  assert.equal(skinRequest(human(118)), null, 'no team and no race: nothing to make');
  assert.equal(skinRequest(human(112)).tone, 12, 'the Red race');
  assert.equal(skinRequest(human(194)).tone, null, 'Gold with the class\'s own skin');
  assert.equal(skinRequest(doram(103)), null, 'a Doram has no race colour');
  const d = skinRequest(doram(194));
  assert.ok(d.doram && d.team === 4 && d.tone === null && d.sprite.includes('\u00b5\u00b5\u00b6\u00f7\u00c1\u00b7'), 'a Doram with Gold, from its own sprite');
  // MiniPatchOneMore H: the summoner's palettes are named 묘족, its body sprite summoner_<sex>.spr.
  const miao = skinRequest(`/data/palette/\u00b5\u00b5\u00b6\u00f7\u00c1\u00b7/body/\u00b9\u00a6\u00c1\u00b7_\u00bf\u00a9_194.pal`);
  assert.equal(miao.sprite, 'data/sprite/\u00b5\u00b5\u00b6\u00f7\u00c1\u00b7/\u00b8\u00f6\u00c5\u00eb/\u00bf\u00a9/summoner_\u00bf\u00a9.spr');
});

test("OneeeMorePatchhh: Salem's real Novice (female) and hair-style-2 head: only the arms', legs' and face's skin take the tone", async () => {
  const { headSkinRow, skinPalette, headSkinPalette, TONES } = await import('../client/skin-palettes.mjs');
  // A version 2.1 sprite drawing each listed entry, then its palette (the colours Salem's check printed on the VPS, 2026-12-28).
  const sprite = (colours) => {
    const px = []; for (const i of Object.keys(colours).map(Number)) { for (let k = 0; k < 10; k++) px.push(i); px.push(0, 2); }
    const head = Buffer.from([0x53, 0x50, 1, 2, 1, 0, 0, 0]);
    const frame = Buffer.alloc(6); frame.writeUInt16LE(16, 0); frame.writeUInt16LE(16, 2); frame.writeUInt16LE(px.length, 4);
    const pal = Buffer.alloc(1024);
    for (let i = 128; i < 136; i++) { pal[i * 4] = 255; pal[i * 4 + 2] = 255; }
    for (const [i, c] of Object.entries(colours)) { const n = parseInt(c, 16); pal[i * 4] = n >> 16; pal[i * 4 + 1] = (n >> 8) & 255; pal[i * 4 + 2] = n & 255; }
    return Buffer.concat([head, frame, Buffer.from(px), pal]);
  };
  const list = (text) => Object.fromEntries(text.trim().split(/\s+/).map((x) => x.split('=')));
  const novice = sprite(list(`1=ffffff 2=000000 6=ffdec4 7=fabbab 8=f49892 9=e97e7a 10=cb6266 11=b24651 12=8c353e 13=752830 14=8f2218 15=610000
    16=deb3a2 18=af867f 19=99726f 20=835e5f 21=6d494f 22=543640 23=3b2331 24=fff4bc 25=ffe1b6 26=e8c7a5 27=d1b094 28=ba9983 29=a38171 30=966f66
    31=825353 33=ffe1cf 34=ffc6b2 35=f6ae9f 36=dc9084 37=bd736b 38=9e5652 39=823f3b 41=eccac6 42=d8a6a2 43=c88e8c 44=b8747c 45=9e5c66 46=7e4151
    47=5c253b 52=ae7662 53=8e5e4b 54=6e4634 55=4e2e1c 57=eedfd7 58=dccbc3 59=cab7af 60=b8a39b 61=a78f8b 62=967b7b 63=85676b 64=ffe5b5 65=f3c89e
    66=e6aa86 67=d38c6e 68=b37259 69=9e5e49 70=733d2f 71=55251a 73=fde3b2 75=eeb385 77=c57a60 78=ab6957 79=91514e 80=ffffcb 81=ffdeac 82=ffc08c
    83=eba171 84=cf855c 85=b26947 86=8d4e39 87=673429`));
  const headCols = list(`8=fff4bc 9=ffe1b6 10=e8c7a5 11=d1b094 12=ba9983 13=a38171 14=916a63 15=825353 50=f49892 88=fff0e5 90=d8a6a2 91=c88e8c
    97=fbc58b 120=fff3eb 122=dccbc3 123=cab7af 124=b8a39b 125=a98f8b 127=89676b 128=f7f0e5 130=ffc6b2 131=f6ae9f 132=dc9084 133=bd736b
    134=9e5652 135=823f3b 168=ffe5b5 169=f3c89e 171=d38c6e 172=b37259 173=9e5e49 174=7a4132 193=ebc4a8 194=d7aa91 196=ae7662 197=8e5e4b
    198=6e4634 216=ffffcb 219=eba171 221=b26947 222=8d4e39 223=673429`);
  const head = sprite(headCols);
  const row = headSkinRow(head);
  assert.deepEqual(row.map((c) => c.map((v) => v.toString(16).padStart(2, '0')).join('')), ['ffc6b2', 'f6ae9f', 'dc9084', 'bd736b', '9e5652', '823f3b'], 'the head\'s skin row (f7f0e5, near white, is not skin)');
  const before = novice.subarray(novice.length - 1024);
  const out = skinPalette(novice, 3, null, row);
  const changed = []; for (let i = 1; i < 256; i++) if (out.readUInt32BE(i * 4) !== before.readUInt32BE(i * 4)) changed.push(i);
  assert.deepEqual(changed, [34, 35, 36, 37, 38, 39], 'Caramel changes the Novice\'s skin entries only (not the 45 the shared colours took)');
  assert.deepEqual([...out.subarray(34 * 4, 34 * 4 + 3)], TONES[3], 'the lightest skin shade is Caramel');
  const hp = head.subarray(head.length - 1024);
  const face = headSkinPalette(head, 3, hp, hp, row);
  const fchanged = []; for (let i = 1; i < 256; i++) if (face.readUInt32BE(i * 4) !== hp.readUInt32BE(i * 4)) fchanged.push(i);
  assert.deepEqual(fchanged, [130, 131, 132, 133, 134, 135], 'the face: its skin row, nothing else');
  const blue = skinPalette(novice, null, null, row, 3);
  assert.ok([34, 35, 36, 37, 38, 39].every((i) => blue.readUInt32BE(i * 4) === before.readUInt32BE(i * 4)), 'Team Water leaves the skin');
  assert.notEqual(blue.readUInt32BE(73 * 4), before.readUInt32BE(73 * 4), 'and dyes the tan clothes');
});
