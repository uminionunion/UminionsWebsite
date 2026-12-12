#!/usr/bin/env node
/*
 * make-web-pictures.cjs (Quest 44)
 *
 * Makes small WebP "web versions" of big images, for showing on the website.
 * The originals are only READ, never changed. Clicking an image on the site still opens the original.
 *
 *   node scripts/make-web-pictures.cjs <source folder> <output folder> [url prefix of originals]
 *
 * Example (inside the uHub API image, which already has the `sharp` image library):
 *   docker run --rm -e NODE_PATH=/app/node_modules \
 *     -v <StoreProductsAndImagery folder>:/src:ro -v <repo>:/repo \
 *     uminion-preview-uhub-api node /repo/scripts/make-web-pictures.cjs /src /repo/includesUserPictures /StoreProductsAndImagery
 *
 * Output:
 *   <name>.webp for every .png/.jpg/.jpeg/.webp/.gif in the source folder (max 1600 px wide, quality 80)
 *   originals.json: { "<name>.webp": "<url prefix>/<original file name>" }, used for click-to-original
 * Already-converted images are skipped unless the original is newer, so it is safe to re-run.
 * Animated GIFs become animated WebP (Quest 50).
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const [sourceDir, outputDir, urlPrefix = '/StoreProductsAndImagery'] = process.argv.slice(2);
if (!sourceDir || !outputDir) {
  console.error('Usage: node scripts/make-web-pictures.cjs <source folder> <output folder> [url prefix of originals]');
  process.exit(1);
}

const MAX_WIDTH = 1600;
const QUALITY = 80;
sharp.cache(false);
sharp.concurrency(2);

(async () => {
  fs.mkdirSync(outputDir, { recursive: true });
  const manifestPath = path.join(outputDir, 'originals.json');
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : {};

  const files = fs.readdirSync(sourceDir)
    .filter((name) => /\.(png|jpe?g|webp|gif)$/i.test(name))
    .sort();

  // Two originals can share a base name (e.g. A.png and A.JPG). The .png keeps the plain name
  // (A.webp, which is what the site references); the other becomes A-jpg.webp.
  const seen = new Map();
  const byBase = new Map();
  for (const name of files) {
    const base = path.parse(name).name;
    if (!byBase.has(base)) byBase.set(base, []);
    byBase.get(base).push(name);
  }
  for (const [base, names] of byBase) {
    names.sort((a, b) => (/\.png$/i.test(b) ? 1 : 0) - (/\.png$/i.test(a) ? 1 : 0));
    names.forEach((name, index) => {
      const ext = path.parse(name).ext.slice(1).toLowerCase();
      const webName = index === 0 ? `${base}.webp` : `${base}-${ext}.webp`;
      if (seen.has(webName)) throw new Error(`Name clash: ${seen.get(webName)} and ${name} would both become ${webName}`);
      seen.set(webName, name);
    });
  }

  let before = 0;
  let after = 0;
  for (const [webName, name] of seen) {
    const source = path.join(sourceDir, name);
    const target = path.join(outputDir, webName);
    const sourceSize = fs.statSync(source).size;
    before += sourceSize;
    const fresh = fs.existsSync(target) && fs.statSync(target).mtimeMs >= fs.statSync(source).mtimeMs;
    if (!fresh) {
      const started = Date.now();
      // GIFs keep their animation (animated WebP); everything else is a single still picture.
      const animated = /\.gif$/i.test(name);
      await sharp(source, { limitInputPixels: false, sequentialRead: true, animated })
        .rotate()
        .resize({ width: MAX_WIDTH, withoutEnlargement: true })
        .webp({ quality: QUALITY, effort: 4 })
        .toFile(target);
      console.log(`${name}: ${(sourceSize / 1048576).toFixed(1)} MB -> ${(fs.statSync(target).size / 1024).toFixed(0)} KB (${((Date.now() - started) / 1000).toFixed(1)} s)`);
    }
    after += fs.statSync(target).size;
    manifest[webName] = `${urlPrefix}/${name}`;
  }

  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(manifestPath, JSON.stringify(sorted, null, 2) + '\n');
  console.log(`Done: ${seen.size} images, ${(before / 1048576).toFixed(0)} MB of originals -> ${(after / 1048576).toFixed(1)} MB of web versions.`);
})().catch((error) => {
  console.error('make-web-pictures failed:', error);
  process.exit(1);
});
