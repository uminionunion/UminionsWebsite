/** File endings that are never a picture, sound or video a member uploaded. */
const PRIVATE_ENDING = /\.(sqlite3?|sqlite-(wal|shm|journal)|db|db-(wal|shm|journal)|bak|backup|old|orig|env|sql|dump|log|jsonl|zip|tar|tgz|tar\.gz|7z|rar|pem|key|crt|p12|pfx|keystore|jks|sh|ps1|cjs|mjs|ts|map)$/i;
/** Folders inside the data volume that hold private things (backups, logs, receipts, voice notes, the store journal). */
const PRIVATE_FOLDER = /^\/(data|api\/uploads)\/(backups?|logs?|store-journal|store-proofs|umimatch-voice|processing|originals-private)(\/|$)/i;
export function isPrivatePath(rawPath) {
    let p = rawPath;
    try {
        p = decodeURIComponent(rawPath);
    }
    catch {
        return true;
    } // a broken %-code is never a real picture address
    if (p.includes('\0') || p.includes('\\'))
        return true;
    // A hidden file or folder anywhere in the address (/.env, /.git/config, /uploads/.something) and any "go up a folder" trick.
    if (/(^|\/)\.[^/]*/.test(p) && !/^\/\.well-known\//.test(p))
        return true;
    if (/(^|\/)\.\.(\/|$)/.test(p))
        return true;
    if (PRIVATE_FOLDER.test(p))
        return true;
    // Only the file-serving addresses are checked for endings, so an API address that happens to end in ".db" etc. is unaffected.
    if (/^\/(data|api\/uploads)\//i.test(p) && PRIVATE_ENDING.test(p))
        return true;
    // The site itself never serves these from any address.
    if (/\.(sqlite3?|sqlite-(wal|shm)|env)$/i.test(p))
        return true;
    return false;
}
export function refusePrivatePaths(req, res, next) {
    if (isPrivatePath(req.path)) {
        res.status(404).end();
        return;
    }
    next();
}
//# sourceMappingURL=private-paths.js.map