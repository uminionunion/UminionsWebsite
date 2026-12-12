// Small on-screen WebP copies of uploaded pictures (Quests 8 + 45, 2026-12-12). Mirrors uhub-api/server/picture-assets.ts.
// Pictures that just appear on screen use pictureAsset(url); clicking opens the original (pass it as data-original).
// /api/uploads/<path>  ->  /api/uploads/pictureAssets/<path>.webp  (the server redirects to the original until the copy exists).
// Anything else (site pictures, videos, outside links, profile/cover photos under user-photos/) is returned unchanged.
const PICTURE = /\.(jpe?g|png|gif|webp)$/i;

// Built-in site pictures that have a small WebP twin next to them (final lag batch, 2026-12-12). The PNG stays the original.
const STATIC_WEBP = new Set([
  '/defaultUminionUassets/defaultUminionUbadge.png',
  '/uhub/dist/UminionAnchor.png',
]);

// README 13.038 (2026-12-12): site pictures (/includesUserPictures, /EmojisForUminionWebsite, /defaultUminionUassets) get
// ?v=<fingerprint> made at build time (vite.config.js), so a picture replaced under the same name is never shown stale.
const SITE_PICTURE = /^\/(?:includesUserPictures|EmojisForUminionWebsite|defaultUminionUassets)\//;
const SITE_PICTURE_VERSIONS: Record<string, string> = typeof __SITE_PICTURE_VERSIONS__ === 'undefined' ? {} : __SITE_PICTURE_VERSIONS__;

export function sitePicture(url: string): string {
  const bare = url.split('?')[0];
  const version = SITE_PICTURE.test(bare) ? SITE_PICTURE_VERSIONS[bare] : undefined;
  return version ? `${bare}?v=${version}` : url;
}

export function pictureAsset(url: string | null | undefined): string {
  if (!url) return url || '';
  const bare = url.split('?')[0];
  if (STATIC_WEBP.has(bare)) return sitePicture(bare.replace(/\.png$/, '.webp'));
  if (SITE_PICTURE.test(bare)) return sitePicture(url);
  // /data/uploads/<path> is the same folder (store badges and banners use it), so it gets the same copy (2026-12-12).
  const match = /^\/(?:api|data)\/uploads\/(.+)$/.exec(url.split('?')[0]);
  if (!match || match[1].startsWith('pictureAssets/') || match[1].startsWith('user-photos/') || !PICTURE.test(match[1])) return url;
  return `/api/uploads/pictureAssets/${match[1]}.webp`;
}
