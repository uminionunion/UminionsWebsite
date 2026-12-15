// README 13.054 (Salem, question A): every route that reads its upload as a stream (createMediaUpload) must be on the
// STREAMED_UPLOAD_PATHS list, or the site-wide express-fileupload reads the file first and the route hangs.
// Build first (`npx.cmd tsc --project tsconfig.server.json`), then: node --experimental-vm-modules --test tests/streamed-uploads.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isStreamedUploadPath, uploadAlreadyRead } from '../dist/server/streamed-uploads.js';

const serverDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server');

/** Finds `const parseX = createMediaUpload(` (and wrappers that call one) and the POST routes that use them. */
function streamedRoutes() {
  const found = [];
  for (const file of readdirSync(serverDir).filter(f => f.endsWith('.ts'))) {
    const source = readFileSync(path.join(serverDir, file), 'utf8');
    const readers = new Set([...source.matchAll(/(?:const|let)\s+(\w+)\s*(?::\s*\w+)?\s*=\s*createMediaUpload\(/g)].map(m => m[1]));
    // exported wrappers such as parseMemeUpload = (req, res, next) => (… parseLimitedMemeUpload …)(req, res, next)
    for (const m of source.matchAll(/export const (\w+)\s*:\s*RequestHandler\s*=([\s\S]{0,400}?);/g)) {
      if ([...readers].some(r => m[2].includes(r))) readers.add(m[1]);
    }
    found.push({ file, source, readers });
  }
  const allReaders = new Set(found.flatMap(f => [...f.readers]));
  const routes = [];
  for (const { file, source } of found) {
    for (const m of source.matchAll(/router\.post\(\s*'([^']+)'([^)]*?)\b(\w+)\s*,\s*async/g)) {
      const handlers = m[2] + m[3];
      const reader = [...allReaders].find(r => new RegExp(`\\b${r}\\b`).test(handlers));
      if (reader) routes.push({ file, route: m[1], reader });
    }
  }
  return routes;
}

test('every streamed upload route is skipped by the site-wide upload reader', () => {
  const routes = streamedRoutes();
  assert.ok(routes.length >= 3, `expected the MemeBox, photo and UnionRadio upload routes, found ${JSON.stringify(routes)}`);
  for (const { file, route, reader } of routes) {
    assert.ok(isStreamedUploadPath('POST', route), `${file}: POST ${route} uses ${reader} (a streamed reader) but is missing from STREAMED_UPLOAD_PATHS in streamed-uploads.ts`);
  }
});

test('the skip list does not catch ordinary routes', () => {
  assert.equal(isStreamedUploadPath('POST', '/api/upload'), false);
  assert.equal(isStreamedUploadPath('GET', '/api/memes/posts'), false);
  assert.equal(isStreamedUploadPath('POST', '/api/memes/posts/5/upvote'), false);
  assert.equal(isStreamedUploadPath('POST', '/api/unionradio/upload'), true);
});

test('a body that was already read is noticed (no silent hang)', () => {
  assert.equal(uploadAlreadyRead({ files: {} }), true);
  assert.equal(uploadAlreadyRead({ readableEnded: true }), true);
  assert.equal(uploadAlreadyRead({ readableEnded: false }), false);
  const media = readFileSync(path.join(serverDir, 'meme-upload.ts'), 'utf8');
  assert.match(media, /if \(uploadAlreadyRead\(req as any\)\)/);
});
