// README 22.006 (Quest 52, 2026-12-16): one more lock behind the /data fix (13.021). Whatever folder a file ends up in, uhub-api
// never hands out a database, a backup, a log, a secret file or anything under a hidden folder. Apache refuses the same names for
// the files it serves itself (apache-uminion-security.conf), but /api and /data are passed straight through to this app, so the
// app has to refuse them too.
//
// The full list of what IS public on purpose is README 22.006 ("Every public path").
// Undo: remove `app.use(refusePrivatePaths)` in index.ts.
import type { Request, Response, NextFunction } from 'express';

/** File endings that are never a picture, sound or video a member uploaded. */
const PRIVATE_ENDING = /\.(sqlite3?|sqlite-(wal|shm|journal)|db|db-(wal|shm|journal)|bak|backup|old|orig|env|sql|dump|log|jsonl|zip|tar|tgz|tar\.gz|7z|rar|pem|key|crt|p12|pfx|keystore|jks|sh|ps1|cjs|mjs|ts|map)$/i;
/** Folders inside the data volume that hold private things (backups, logs, receipts, voice notes, the store journal). */
const PRIVATE_FOLDER = /^\/(data|api\/uploads)\/(backups?|logs?|store-journal|store-proofs|umimatch-voice|processing|originals-private)(\/|$)/i;

export function isPrivatePath(rawPath: string): boolean {
  let p = rawPath;
  try { p = decodeURIComponent(rawPath); } catch { return true; } // a broken %-code is never a real picture address
  if (p.includes('\0') || p.includes('\\')) return true;
  // A hidden file or folder anywhere in the address (/.env, /.git/config, /uploads/.something) and any "go up a folder" trick.
  if (/(^|\/)\.[^/]*/.test(p) && !/^\/\.well-known\//.test(p)) return true;
  if (/(^|\/)\.\.(\/|$)/.test(p)) return true;
  if (PRIVATE_FOLDER.test(p)) return true;
  // Only the file-serving addresses are checked for endings, so an API address that happens to end in ".db" etc. is unaffected.
  if (/^\/(data|api\/uploads)\//i.test(p) && PRIVATE_ENDING.test(p)) return true;
  // The site itself never serves these from any address.
  if (/\.(sqlite3?|sqlite-(wal|shm)|env)$/i.test(p)) return true;
  return false;
}

export function refusePrivatePaths(req: Request, res: Response, next: NextFunction) {
  if (isPrivatePath(req.path)) {
    res.status(404).end();
    return;
  }
  next();
}
