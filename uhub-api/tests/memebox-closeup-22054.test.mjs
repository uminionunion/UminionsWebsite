// README 22.054 (Salem, with a photo of the MemeBox close-up): "There shouldnt be the word close just an x and the x button should be in top
// right. And between next post and prev post should be a random button. While all the way to far right would be a share button just emoji no
// word that says share." Source checks on the MemeBox (no browser here).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const memeFile = path.join(root, 'includes', 'uhub', 'src', 'features', 'profile', 'TheMemeBoxImplementation001.jsx');

test('MemeBox close-up: X top right, Prev · Random · Next, Share emoji at the far right; shared links open it', async () => {
  const meme = await readFile(memeFile, 'utf8');
  const start = meme.indexOf('const renderZoomModal = () => {');
  const closeup = meme.slice(start, meme.indexOf('const renderUploadDialog', start));
  assert.ok(start > 0 && closeup.length > 0);
  // The old "✕ Close" button is gone; the X is alone at the top right.
  assert.ok(!/\n\s*✕ Close\n/.test(closeup), 'no "✕ Close" button left');
  assert.match(closeup, /data-meme-closeup-x aria-label="Close"[^>]*\n?\s*style=\{\{ \.\.\.styles\.closeButton, position: "absolute", top: "8px", right: "8px"/);
  assert.ok(closeup.includes('>✕</button>'), 'only the ✕, no word');
  // Bottom row order: Prev Post, Random, Next Post, then Share at the far right (emoji only).
  const prev = closeup.indexOf('/> Prev Post');
  const random = closeup.indexOf('🎲 Random');
  const next = closeup.indexOf('/> Next Post');
  const share = closeup.indexOf('data-meme-closeup-share');
  assert.ok(prev > 0 && prev < random && random < next && next < share, 'Prev · Random · Next · Share');
  assert.match(closeup, /position: "absolute", right: 0[^}]*\}\}>\s*<Share2 size=\{20\} color="#00ff00" \/>\s*<\/button>/, 'far right, no word');
  // Random jumps to another post (never the one on screen), loading more first when needed.
  assert.ok(meme.includes('while (next === currentPostIndexRef.current) next = Math.floor(Math.random() * posts.length);'));
  assert.ok(meme.includes('if (filteredPostsRef.current.length < 2) await loadMorePosts();'));
  // The small card's Share and the favourites close-up's Share are emoji only too.
  assert.ok(meme.includes('<Share2 size={18} />{/* 22.054 (Salem): just the emoji, no word (was "Share") */}'));
  assert.ok(meme.includes('data-meme-favorite-share={selectedFavoritePost.id}'));
  assert.ok(!meme.includes('<Share2 size={16} />Share'));
  // A shared link opens the close-up on that post.
  assert.ok(meme.includes('setIsZoomModalOpen(true); // 22.054 (Salem): a shared post opens in its close-up'));
  assert.ok(!meme.includes('data-meme-shared-bar'), 'the old "Shared with you" bar is gone');
  const stats = await readFile(path.join(root, 'uhub-api', 'server', 'memebox-stats.ts'), 'utf8');
  assert.ok(stats.includes("'random', // 22.054"));
});
