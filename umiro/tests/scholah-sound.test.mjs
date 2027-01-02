// ScholahRO's own sounds (client/scholah-sound.mjs): every data/wav sound is made by code from its name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { scholahSounds, soundKind, makeSound } from '../client/scholah-sound.mjs';

test('only game sound effects are made by code', () => {
  assert.ok(scholahSounds('data/wav/_hit_sword.wav'));
  assert.ok(scholahSounds('data/wav/effect/ef_heal.wav'));
  assert.ok(!scholahSounds('data/texture/x.bmp'));
  assert.ok(!scholahSounds('data/bgm/01.mp3'));
});

test('the name picks the kind of sound', () => {
  assert.equal(soundKind('data/wav/_hit_sword.wav'), 'hit');
  assert.equal(soundKind('data/wav/effect/ef_heal.wav'), 'heal');
  assert.equal(soundKind('data/wav/effect/ef_firewall.wav'), 'fire');
  assert.equal(soundKind('data/wav/effect/ef_frostdiver1.wav'), 'ice');
  assert.equal(soundKind('data/wav/effect/ef_thunder.wav'), 'thunder');
  assert.equal(soundKind('data/wav/버튼소리.wav'), 'click');
});

test('each sound is a playable WAV, the same every time, and different names sound different', () => {
  const a = makeSound('data/wav/_hit_sword.wav');
  assert.equal(a.toString('ascii', 0, 4), 'RIFF');
  assert.equal(a.toString('ascii', 8, 12), 'WAVE');
  assert.equal(a.readUInt32LE(24), 22050);
  assert.equal(a.readUInt16LE(34), 16);
  assert.equal(a.readUInt32LE(40), a.length - 44);
  assert.ok(a.length > 44 + 1000, 'it has sound in it');
  assert.ok(a.equals(makeSound('data/wav/_hit_sword.wav')));
  assert.ok(!a.equals(makeSound('data/wav/_hit_axe.wav')));
  let peak = 0;
  for (let i = 44; i < a.length; i += 2) peak = Math.max(peak, Math.abs(a.readInt16LE(i)));
  assert.ok(peak > 10000 && peak < 32767, `loud enough and not clipped (${peak})`);
});
