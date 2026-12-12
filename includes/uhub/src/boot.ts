// README 13.038 (2026-12-12): uhub.js is now only this tiny loader. The real app is a hashed chunk (chunks/main-*.js).
// Why: WordPress loads uhub.js?ver=…, but lazy chunks imported "../uhub.js" with no ?ver, so the browser treated it as a
// second file and ran the whole app twice (two React roots → removeChild errors, broken Log In, "launches twice").
// Now every chunk imports chunks/main-*.js, which has one address only.
import('./main');
