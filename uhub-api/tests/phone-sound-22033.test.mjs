// README 22.033 (Salem, 2026-12-17): on phones "ON AIR" sits above the mute button; the site starts unmuted, and an airing video
// that starts by itself is still muted (by the radio engine's own mute) until the person asks for sound.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'includes', 'uhub', 'src');
const read = file => readFile(path.join(root, file), 'utf8');

test('A: on phones ON AIR stacks above the mute button', async () => {
  const css = await read('index.css');
  const block = css.slice(css.lastIndexOf('/* 22.033'));
  assert.match(block, /@media \(max-width: 767px\)/);
  assert.match(block, /\.uhub-mobile-account-row > \.uhub-mobile-sound \{ flex-direction: column; align-items: flex-end;/);
  const hub = await read('features/profile/MainUhubFeatureV001ForMyProfileModal.tsx');
  assert.match(hub, /<div className="uhub-mobile-sound"><OnAirChip \/><RadioUnmuteButton/, 'ON AIR comes first, so it is on top');
});

test('B: the site starts unmuted; muted watching keeps its own mute', async () => {
  const sound = await read('lib/media-sound.ts');
  assert.match(sound, /const siteSound: MutePreference = \{ muted: false,/);
  const engine = await read('lib/radio-engine.ts');
  assert.match(engine, /audio\.muted = isSiteMuted\(\) \|\| mutedWatch;/, 'a video that starts by itself plays muted');
  assert.match(engine, /if \(!isSiteMuted\(\)\) setMutedWatch\(false\);/, 'switching site sound on ends muted watching');
  assert.match(engine, /export function soundOn\(\)/);
  assert.doesNotMatch(engine, /^\s+mutedWatch = (true|false);/m, 'every change goes through setMutedWatch (it updates the player)');
  assert.match(engine, /\n  if \(state\.mode === 'replay' \|\| \(state\.current && !mutedWatch\)\) return;/, 'videos still start by themselves (muted) with the site unmuted');
  const takeover = await read('features/unionradio/radio-takeover.tsx');
  assert.match(takeover, /const hearing = !muted && !watchingMuted &&/, 'the speaker shows muted while a video plays by itself');
  assert.match(takeover, /soundOn\(\);/);
  const video = await read('features/unionradio/radio-video.tsx');
  assert.match(video, /onClick=\{soundOn\} data-radio-video-unmute/);
  const buttons = await read('features/hub/hub-buttons.tsx');
  assert.match(buttons, /watchingMuted && !siteMuted \? soundOn\(\) : toggle\(\)/);
});
