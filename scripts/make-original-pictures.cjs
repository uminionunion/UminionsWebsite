#!/usr/bin/env node
/*
 * make-original-pictures.cjs (Quest 50)
 *
 * Fills the server-side picture store with the ORIGINALS that open when someone clicks a picture.
 * The store lives in the uHub data volume (DATA_DIRECTORY/originals/<folder>/), never in git, and is served at
 * /data/originals/<folder>/<file>. The small on-screen versions stay in includesUserPictures/ (in git).
 *
 *   node scripts/make-original-pictures.cjs <source folder> <data directory> <folder name> [retired names...]
 *
 * Example on the VPS (Salem runs this; it only READS the private folder and writes into the uHub data volume):
 *   docker run --rm -e NODE_PATH=/app/node_modules \
 *     -v /root/private-includes/StoreProductsAndImagery:/src:ro \
 *     -v uminionclassicv001_uhub_data:/app/data \
 *     -v /root/<repo checkout>/scripts:/scripts:ro \
 *     <uhub-api image> node /scripts/make-original-pictures.cjs /src /app/data StoreProductsAndImagery TapestryVersion001
 *
 * Rules (Salem, 2026-12-12: "if a user clicks an image it must be the original"):
 *   - PNG and GIF become LOSSLESS WebP when that is pixel-identical (checked) and smaller; otherwise the original file is kept.
 *   - JPG/JPEG are copied unchanged (re-encoding a JPG would either lose quality or grow the file).
 *   - A picture that lossless WebP can't hold exactly (over 16,383 px, or more than 8 bits per channel) is copied unchanged.
 *   - Names listed as "retired" are skipped (e.g. TapestryVersion001, retired on 2026-12-12).
 *   - Each original is named after its on-screen version (same base-name rule as make-web-pictures.cjs).
 *   - catalog.json in DATA_DIRECTORY/originals lists every picture; the uHub API imports it into the
 *     UhubPictureOriginals table on every start (scripts/init-data.cjs).
 * Safe to re-run: pictures already in the store are skipped.
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const [sourceDir, dataDir, folder, ...retired] = process.argv.slice(2);
if (!sourceDir || !dataDir || !folder) {
  console.error('Usage: node scripts/make-original-pictures.cjs <source folder> <data directory> <folder name> [retired names...]');
  process.exit(1);
}
const WEBP_MAX = 16383;
sharp.cache(false);
sharp.concurrency(2);

(async () => {
  const storeRoot = path.join(dataDir, 'originals');
  const outDir = path.join(storeRoot, folder);
  fs.mkdirSync(outDir, { recursive: true });
  const catalogPath = path.join(storeRoot, 'catalog.json');
  const catalog = fs.existsSync(catalogPath) ? JSON.parse(fs.readFileSync(catalogPath, 'utf8')) : {};

  const retiredSet = new Set(retired.map((name) => name.toLowerCase()));
  const files = fs.readdirSync(sourceDir).filter((name) => /\.(png|jpe?g|gif|webp)$/i.test(name)).sort();

  // Same naming as make-web-pictures.cjs: when A.png and A.JPG both exist, the .png is "A" and the other "A-jpg".
  const byBase = new Map();
  for (const name of files) {
    const base = path.parse(name).name;
    if (!byBase.has(base)) byBase.set(base, []);
    byBase.get(base).push(name);
  }

  let before = 0;
  let after = 0;
  let count = 0;
  for (const [base, names] of byBase) {
    if (retiredSet.has(base.toLowerCase())) { console.log(`skipped (retired): ${names.join(', ')}`); continue; }
    names.sort((a, b) => (/\.png$/i.test(b) ? 1 : 0) - (/\.png$/i.test(a) ? 1 : 0));
    for (const [index, name] of names.entries()) {
      const ext = path.parse(name).ext.slice(1).toLowerCase();
      const webBase = index === 0 ? base : `${base}-${ext}`;
      const source = path.join(sourceDir, name);
      const sourceSize = fs.statSync(source).size;
      const meta = await sharp(source, { limitInputPixels: false, animated: ext === 'gif' }).metadata();
      const height = meta.pageHeight || meta.height;
      const canBeLossless = (ext === 'png' || ext === 'gif')
        && meta.width <= WEBP_MAX && height <= WEBP_MAX
        && (!meta.depth || meta.depth === 'uchar');
      const webpTarget = path.join(outDir, `${webBase}.webp`);
      const copyTarget = path.join(outDir, `${webBase}.${ext}`);
      let fileName = fs.existsSync(webpTarget) ? `${webBase}.webp` : fs.existsSync(copyTarget) ? `${webBase}.${ext}` : null;

      if (!fileName) {
        const started = Date.now();
        let how = 'unchanged copy';
        if (canBeLossless) {
          const temp = `${webpTarget}.part`;
          await sharp(source, { limitInputPixels: false, sequentialRead: true, animated: ext === 'gif' })
            .keepIccProfile()
            .webp({ lossless: true, exact: true, effort: 0 }) // lossless + exact = every pixel identical, even invisible transparent ones; effort 0 = fastest
            .toFile(temp);
          // Check every pixel against the original; anything different means the original file is kept as it is.
          const read = (file) => sharp(file, { limitInputPixels: false, animated: ext === 'gif' }).ensureAlpha().raw().toBuffer();
          const [a, b] = await Promise.all([read(source), read(temp)]);
          // Keep the WebP only if it is pixel-identical AND smaller; otherwise the original file is the better copy.
          if (a.equals(b) && fs.statSync(temp).size < sourceSize) {
            fs.renameSync(temp, webpTarget);
            fileName = `${webBase}.webp`;
            how = 'lossless WebP, every pixel checked';
          } else {
            fs.rmSync(temp, { force: true });
          }
        }
        if (!fileName) {
          fs.copyFileSync(source, `${copyTarget}.part`);
          fs.renameSync(`${copyTarget}.part`, copyTarget);
          fileName = `${webBase}.${ext}`;
        }
        const stored = path.join(outDir, fileName);
        console.log(`${name} -> ${folder}/${fileName}: ${(sourceSize / 1048576).toFixed(1)} MB -> ${(fs.statSync(stored).size / 1048576).toFixed(1)} MB (${how}, ${((Date.now() - started) / 1000).toFixed(1)} s)`);
      }
      const target = path.join(outDir, fileName);
      const bytes = fs.statSync(target).size;
      before += sourceSize;
      after += bytes;
      count += 1;
      catalog[`/includesUserPictures/${webBase}.webp`] = {
        original: `/data/originals/${folder}/${fileName}`,
        legacy: `/${folder}/${name}`,
        bytes,
        width: meta.width,
        height,
      };
    }
  }

  const sorted = Object.fromEntries(Object.entries(catalog).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(catalogPath, JSON.stringify(sorted, null, 2) + '\n');
  console.log(`Done: ${count} originals in ${outDir} (${(before / 1048576).toFixed(0)} MB read, ${(after / 1048576).toFixed(0)} MB stored).`);
})().catch((error) => {
  console.error('make-original-pictures failed:', error);
  process.exit(1);
});
