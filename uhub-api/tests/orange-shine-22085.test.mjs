// README 22.085 (Salem, "chaaaangeMini": "Lets upgrade all of em to the shine version"): every orange button in the uHub, the Admin Hub,
// the stores and the front page gets the orange version of the UnionRadio gold, with its moving shine. This checks the look is defined
// once, reaches every button on the list Salem picked from, stays off for less motion, and is in the built files that ship.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const src = file => read(path.join('includes/uhub/src', file));

test('the orange shine is one look, with the UnionRadio shine, a less-motion switch and readable states', () => {
  const css = src('index.css');
  const block = css.slice(css.indexOf('README 22.085'));
  assert.ok(block.length > 500, 'the 22.085 block is there');
  assert.match(block, /--uhub-orange-shine: linear-gradient\(45deg, #7c2d12 0%, #c2410c 22%, #ff8a1f 48%, #ffd3a8 62%, #f97316 80%, #9a3412 100%\)/);
  for (const selector of ['.uhub-root .uhub-orange-shine::after', '.uhub-root .uhub-orange-gradient::after', '.uhub-root .uhub-orange-shine-hover:hover::after',
    '.uhub-root .uhub-radio-pause-button:active::after', '.uhub-root button.uhub-cart-checkout:not(:disabled)::after'])
    assert.ok(block.includes(selector), `shine on ${selector}`);
  assert.match(block, /animation: uhub-radio-shine 2\.8s ease-in-out infinite/, 'the same shine as the UnionRadio button');
  assert.match(block, /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none; display: none;/);
  assert.match(block, /\.uhub-orange-shine:disabled[^{]*\{ opacity: \.55/);
  assert.match(block, /color: #1a0b00 !important/, 'dark text on the bright stripe, like the gold');
  assert.match(block, /\.uhub-orange-shine:not\(\.absolute\):not\(\.fixed\)/, 'absolutely placed buttons keep their place');
  assert.match(css, /~~\.uhub-root \.uhub-orange-gradient \{ background: linear-gradient\(135deg/, 'the old flat gradient is kept as a struck-out note');
  assert.match(css, /button\.uhub-cart-checkout:disabled \{\s*background-color: #374151;/, 'an empty cart still shows a grey Checkout');
});

test('every orange button on the list Salem picked from carries the shine', () => {
  const places = {
    'features/profile/MainUhubFeatureV001ForMyProfileModal.tsx': 4, // 1 Sign Up (computer), 2 Sign Up (phone), 5 pencil, 6 Users' Stores "+"
    'features/auth/AuthModal.tsx': 1, // 3
    'features/hub/hub-buttons.tsx': 1, // 4
    'App.tsx': 1, // 5
    'features/profile/QuadrantsModal.tsx': 1, // 7
    'features/profile/MainUhubFeatureV001ForAddProductModal.tsx': 2, // 8
    'features/profile/MainUhubFeatureV001ForEditProductModal.tsx': 1, // 9
    'features/profile/MainUhubFeatureV001ForProductDetailModal.tsx': 1, // 10
    'features/hub/BroadcastView.tsx': 1, // 12
    'features/hub/HomeModal.tsx': 1, // 13
    'features/profile/FeedEntryCard.tsx': 1, // 14
    'features/profile/MainUhubFeatureV001ForUserProfileModal.tsx': 1, // 15
    'features/profile/ProfilePhotoEditor.tsx': 1, // 16 Save (+ the file button below)
    'features/profile/UserPhotoLibrary.tsx': 1, // 17
    'features/waterfall/WaterfallSharePanel.tsx': 1, // 18 (W.009: was WaterfallRightPanel.tsx)
    'features/unionradio/UnionRadioView.tsx': 5, // 19, 20, 22, 23, 24
    'features/unionradio/radio-ui.tsx': 1, // 21
    'features/uminion/MainUhubFeatureV001ForChatModal.tsx': 3, // 28
    'features/profile/AdminHub.tsx': 3, // 29 (two), 30
    'features/profile/SiteSettingsPanel.tsx': 3, // 31
    'features/store/StoreAdminPanel.tsx': 1, // 32
    'features/profile/ChatSafetyAdminPanel.tsx': 1, // 33 (15 min; 3 hrs is red)
    'features/profile/DraftUminionMail.tsx': 1, // 34
    'features/hub/SitePageModal.tsx': 1, // 35
    'features/umimatch/UmiMatchSettings.tsx': 1, // 36
  };
  for (const [file, count] of Object.entries(places)) {
    const found = (src(file).match(/uhub-orange-shine(?![-\w])/g) || []).length;
    assert.equal(found, count, `${file}: ${count} orange shine button(s)`);
  }
  assert.match(src('features/profile/ProfilePhotoEditor.tsx'), /uhub-orange-shine-file /, '16: the Choose file button');
  assert.match(src('features/unionradio/radio-video.tsx'), /uhub-orange-shine-hover /, '26: the video control on hover');
  assert.match(src('features/unionradio/NowPlayingBar.tsx'), /uhub-radio-pause-button/, '25: Pause / Listen while pressed (CSS)');
  assert.match(src('features/profile/MainCartView.tsx'), /uhub-cart-checkout/, '11: Checkout (CSS)');
  assert.match(src('features/umimail/UmiMailPanel.tsx'), /uhub-orange-gradient/, '27: umiMail keeps the older class, now the shine');
});

test('the front page header buttons get the same orange shine (Salem: all of em)', () => {
  const front = read('wp-content/themes/astra-child/front-page.php');
  assert.match(front, /background-image: linear-gradient\(45deg, #7c2d12 0%, #c2410c 22%, #ff8a1f 48%, #ffd3a8 62%, #f97316 80%, #9a3412 100%\);/);
  assert.match(front, /\.header-center-container button::after,\s*\.extra-content-container button::after \{/);
  assert.match(front, /@keyframes uminion-orange-shine/);
  assert.match(front, /prefers-reduced-motion: reduce\) \{\s*\.header-center-container button::after/);
});

test('the built uHub that ships has the shine', () => {
  const css = read('includes/uhub/dist/uhub.css');
  assert.ok(css.includes('uhub-orange-shine'), 'dist/uhub.css carries the class');
  assert.ok(css.includes('--uhub-orange-shine'), 'and the colours');
});
