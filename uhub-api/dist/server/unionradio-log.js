// README 13.054 (Salem, question B): UnionRadio's own log, in logs.sqlite (table radio_events).
//   ok = 1 (uploads, airings, archive moves)            → deleted after 7 days
//   ok = 0 (refused or failed uploads, could not air,   → kept 90 days (and server-side failures also go to the
//           listeners' playback problems)                  Errors page, so they raise the usual alerts)
// Every row also adds to the daily/monthly totals (metric 'radio' / 'radio_fail'), which are kept, so the Traffic
// page's UnionRadio numbers reach back a year after the rows themselves are gone.
import { logError, logsDb, stat } from './monitor-db.js';
const SYSTEM_FAILURES = new Set(['upload_failed', 'not_aired', 'processing_failed']);
const insert = logsDb.prepare('INSERT INTO radio_events (ts, kind, ok, episode_id, broadcast_id, user_id, note) VALUES (?, ?, ?, ?, ?, ?, ?)');
export function noteRadio(kind, ok, info = {}) {
    try {
        insert.run(Date.now(), kind, ok ? 1 : 0, info.episodeId ?? null, info.broadcastId ?? null, info.userId ?? null, info.note ? String(info.note).slice(0, 300) : null);
        stat('radio', kind);
        if (!ok)
            stat('radio_fail', kind);
        if (!ok && SYSTEM_FAILURES.has(kind)) {
            logError({ source: 'unionradio', route: null, status: null, message: `UnionRadio ${kind.replace('_', ' ')}${info.episodeId ? ` (episode #${info.episodeId})` : ''}: ${info.note || ''}`.trim(), detail: null });
        }
    }
    catch {
        /* never break the radio because of logging */
    }
}
/** Episodes that already have an on_air / not_aired row (so each airing is checked once, even after a restart). */
export function alreadyChecked(episodeIds) {
    if (!episodeIds.length)
        return new Set();
    const rows = logsDb.prepare(`SELECT DISTINCT episode_id FROM radio_events WHERE kind IN ('on_air', 'not_aired') AND episode_id IN (${episodeIds.map(() => '?').join(',')})`)
        .all(...episodeIds);
    return new Set(rows.map(r => r.episode_id));
}
/** A listener's browser reported a playback problem: at most one row per episode per minute (many listeners, one problem). */
const recentPlayErrors = new Map();
export function notePlayError(episodeId, what) {
    const now = Date.now();
    if ((recentPlayErrors.get(episodeId) || 0) > now - 60000)
        return false;
    recentPlayErrors.set(episodeId, now);
    if (recentPlayErrors.size > 2000)
        recentPlayErrors.clear();
    noteRadio('play_error', false, { episodeId, note: what });
    return true;
}
// ---------------------------------------------------------------- 13.059 (Salem A): heavy media diagnostics
// kind: 'play' (a browser tried to play an item: the event timeline, error codes, what the browser supports, the file's headers),
//       'record' (what the browser recorded: type, chunks, size, length), 'upload' (what the server received and produced: ffprobe
//       before + after, the command that worked). ok = 0 rows are kept 90 days, ok = 1 rows 7 days (monitor-db.ts cleanupLogs).
const insertDebug = logsDb.prepare('INSERT INTO media_debug (ts, kind, ok, episode_id, user_id, summary, detail) VALUES (?, ?, ?, ?, ?, ?, ?)');
let debugThisMinute = 0;
let debugMinute = 0;
export function noteMediaDebug(kind, ok, info) {
    try {
        const minute = Math.floor(Date.now() / 60000);
        if (minute !== debugMinute) {
            debugMinute = minute;
            debugThisMinute = 0;
        }
        if (++debugThisMinute > 300)
            return; // a flood guard: at most 300 rows a minute
        const detail = info.detail === undefined ? null : (typeof info.detail === 'string' ? info.detail : JSON.stringify(info.detail)).slice(0, 12000);
        insertDebug.run(Date.now(), kind, ok ? 1 : 0, info.episodeId ?? null, info.userId ?? null, String(info.summary).slice(0, 400), detail);
        if (!ok)
            process.stdout.write(`[MEDIA-DEBUG] ${kind} problem${info.episodeId ? ` (item #${info.episodeId})` : ''}: ${String(info.summary).slice(0, 300)}\n`);
    }
    catch {
        /* never break playback because of logging */
    }
}
export function recentMediaDebug(limit = 100, onlyProblems = false) {
    return logsDb.prepare(`SELECT id, ts, kind, ok, episode_id, user_id, summary, detail FROM media_debug ${onlyProblems ? 'WHERE ok = 0' : ''} ORDER BY id DESC LIMIT ?`).all(Math.min(500, limit));
}
//# sourceMappingURL=unionradio-log.js.map