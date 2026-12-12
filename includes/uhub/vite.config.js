import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

// README 13.038 (2026-12-12): site pictures are cached for 7 days (13.019). If a picture is replaced under the same
// name, browsers would keep the old copy. So every address to these folders gets ?v=<fingerprint of the file's bytes>:
// a changed picture gets a new address automatically. Pictures that did not change keep their address (and cache).
const SITE_PICTURE_FOLDERS = {
  includesUserPictures: path.resolve(process.cwd(), '../../includesUserPictures'),
  EmojisForUminionWebsite: path.resolve(process.cwd(), 'public/EmojisForUminionWebsite'),
  defaultUminionUassets: path.resolve(process.cwd(), 'public/defaultUminionUassets'),
};
function readSitePictureVersions() {
  const versions = {};
  for (const [folder, dir] of Object.entries(SITE_PICTURE_FOLDERS)) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      if (!fs.statSync(file).isFile()) continue;
      versions[`/${folder}/${name}`] = crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 10);
    }
  }
  return versions;
}
const sitePictureVersions = readSitePictureVersions();
const SITE_PICTURE_LITERAL = /\/(?:includesUserPictures|EmojisForUminionWebsite|defaultUminionUassets)\/[^"'`?\s)]+(?=["'`])/g;
// Adds ?v= to complete site-picture addresses written in the uHub code. lib/picture-assets.ts is skipped on purpose:
// it compares addresses and adds the version itself (sitePicture()).
const sitePictureVersionsPlugin = {
  name: 'uminion-site-picture-versions',
  enforce: 'pre',
  transform(code, id) {
    const file = id.split('?')[0].replace(/\\/g, '/');
    if (!/\/src\/.*\.(tsx?|jsx?)$/.test(file) || file.endsWith('/lib/picture-assets.ts')) return null;
    let changed = false;
    const next = code.replace(SITE_PICTURE_LITERAL, (address) => {
      const version = sitePictureVersions[address];
      if (!version) return address;
      changed = true;
      return `${address}?v=${version}`;
    });
    return changed ? { code: next, map: null } : null;
  },
};

export default defineConfig({
  plugins: [sitePictureVersionsPlugin, react()],
  define: {
    __SITE_PICTURE_VERSIONS__: JSON.stringify(sitePictureVersions),
  },
  resolve: {
    alias: {
      '@': path.resolve(process.cwd(), 'src'),
    },
  },
  build: {
    outDir: path.resolve(process.cwd(), 'dist'),
    emptyOutDir: true,
    // Quest 12 (2026-12-12): parts opened later (the Pantry map, the UmiMatch map) are split into dist/chunks/*.js and
    // load only when needed. All CSS stays in the one uhub.css. Chunks are fetched relative to uhub.js, so no preload helper.
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {
      input: path.resolve(process.cwd(), 'index.html'),
      output: {
        entryFileNames: 'uhub.js',
        // README 13.038: nothing may import uhub.js (WordPress loads it as uhub.js?ver=…, a different address → the app ran
        // twice). Vite's small loading helper would land in uhub.js and be imported from there, so it gets its own chunk.
        manualChunks: (id) => (id.includes('vite/preload-helper') ? 'vite-loader' : undefined),
        chunkFileNames: 'chunks/[name]-[hash].js',
        // Old value (out of date, Quest 12): assetFileNames: 'uhub.[ext]'
        assetFileNames: (asset) => (asset.names?.[0] || asset.name || '').endsWith('.css') ? 'uhub.css' : 'assets/[name]-[hash][extname]',
      },
    },
  },
});
