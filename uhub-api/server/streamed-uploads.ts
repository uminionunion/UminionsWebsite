// README 13.054 (Salem, question A): ONE list of the upload routes that read their files themselves, as a stream
// (createMediaUpload in meme-upload.ts). The site-wide express-fileupload in index.ts must skip exactly these routes:
// if it runs first it reads the whole upload and the route's own reader then waits forever (this is what made the new
// UnionRadio uploads hang in 13.053, and earlier the MemeBox).
//
// Three guards keep it from happening again:
//   1. index.ts asks isStreamedUploadPath() instead of keeping its own copy of the list;
//   2. createMediaUpload refuses at once, with a clear message in the Errors page, if the site-wide reader got there first
//      (no more silent hang);
//   3. tests/streamed-uploads.test.mjs fails when a route that uses a streamed reader is missing from this list.
// Adding a new streamed upload route = add its path here (README "Rules that bite").
export const STREAMED_UPLOAD_PATHS: readonly RegExp[] = [
  /^\/api\/memes\/posts\/?$/i, // MemeBox posts (memes.ts)
  /^\/api\/user-photos\/?$/i, // photo library (user-photos.ts)
  /^\/api\/auth\/(?:profile-image|cover-image)\/?$/i, // profile + cover pictures (auth.ts)
  /^\/api\/unionradio\/upload\/?$/i, // UnionRadio talks + episodes (unionradio.ts, 13.053)
  /^\/api\/unionradio\/cover\/?$/i, // UnionRadio cover pictures, drawn again by sharp (unionradio.ts, 13.056)
  /^\/api\/gardenbux\/posts\/?$/i, // TheGardenBux posts, up to 30 pictures or videos (gardenbux.ts, 22.041)
];

export const isStreamedUploadPath = (method: string, requestPath: string) =>
  method === 'POST' && STREAMED_UPLOAD_PATHS.some(pattern => pattern.test(requestPath));

/** True when express-fileupload (or anything else) already read this request's body. */
export const uploadAlreadyRead = (req: { files?: unknown; readableEnded?: boolean; complete?: boolean }) =>
  req.files !== undefined || req.readableEnded === true;

export const ALREADY_READ_MESSAGE = 'This upload route is missing from STREAMED_UPLOAD_PATHS in uhub-api/server/streamed-uploads.ts: '
  + 'the site-wide upload reader read the file first, so this route cannot. Add the route there (README "Rules that bite").';
