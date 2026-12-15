// README 13.055 (Salem, question G): who heard each airing, for Traffic → UnionRadio.
// Every open uminion.com tab sends a tiny "I'm here" every 30 s (lib/radio-engine.ts → POST /api/unionradio/presence) with a
// random id for that tab only (the same one the site-health counters use; never the account, never an address), plus the
// channel and episode it is playing, if any. A tab counts as "on the site" for 75 s after its last note.
// While an episode or talk is on air (checked every 15 s with the rest of the radio's housekeeping), we keep, for that airing:
//   channel_at_start    tabs tuned to its channel when it started (they heard it begin)
//   listeners_at_start  tabs playing it in its first minute
//   listeners_total     different tabs that played it at any point;  listeners_peak  most at once;  listeners_at_end  at its end
//   site_at_start / site_at_end / site_peak / site_total   tabs on the site at its start / at its end / most at once / all of them
//   site_joined / site_left / site_whole  came during it / left during it / were there from start to end (the full length)
// When it ends, one summary row is written to logs.sqlite `radio_audience` (kept 400 days). Only counts are stored.
// After a server restart in the middle of an airing, its row is marked "partial" (counted from the restart on).
import { logsDb } from './monitor-db.js';

export const PRESENCE_FRESH_MS = 75_000;
const SESSION = /^[a-z0-9]{8,24}$/;

type Presence = { at: number; ch: number | null; ep: number | null };
const presence = new Map<string, Presence>();

/** One tab's "I'm here" (with what it is playing). Returns false for a malformed note. */
export function notePresence(session: unknown, channel: unknown, episodeId: unknown, now = Date.now()) {
  if (typeof session !== 'string' || !SESSION.test(session)) return false;
  const ch = Number.isInteger(channel) && Number(channel) > 0 && Number(channel) < 1000 ? Number(channel) : null;
  const ep = Number.isInteger(episodeId) && Number(episodeId) > 0 ? Number(episodeId) : null;
  presence.set(session, { at: now, ch: ep ? ch : null, ep });
  if (presence.size > 50_000) for (const [id, p] of presence) if (now - p.at > PRESENCE_FRESH_MS) presence.delete(id);
  return true;
}

function freshTabs(now: number) {
  const out: [string, Presence][] = [];
  for (const [id, p] of presence) {
    if (now - p.at <= PRESENCE_FRESH_MS) out.push([id, p]);
    else if (now - p.at > 10 * 60_000) presence.delete(id);
  }
  return out;
}

/** How many tabs are on the site / listening right now (for the Traffic page's "now" numbers). */
export function audienceNow(now = Date.now()) {
  const tabs = freshTabs(now);
  return { onSite: tabs.length, listening: tabs.filter(([, p]) => p.ep).length };
}

export type AiringNow = { episodeId: number; kind: string; channel: number; broadcastId: number | null; userId: number | null; startMs: number };

type Track = AiringNow & {
  partial: boolean; channelAtStart: number; listenersAtStart: Set<string>; listenersSeen: Set<string>; listenersPeak: number; listenersNow: number;
  siteAtStart: Set<string>; siteSeen: Set<string>; sitePeak: number; siteNow: Set<string>; samples: number;
};
const tracks = new Map<number, Track>();
const START_WINDOW_MS = 60_000;

const write = logsDb.prepare(`INSERT OR REPLACE INTO radio_audience (episode_id, kind, channel, broadcast_id, user_id, started_at, ended_at, partial,
  channel_at_start, listeners_at_start, listeners_total, listeners_peak, listeners_at_end, site_at_start, site_at_end, site_total, site_peak,
  site_joined, site_left, site_whole) VALUES (@episodeId, @kind, @channel, @broadcastId, @userId, @startedAt, @endedAt, @partial, @channelAtStart,
  @listenersAtStart, @listenersTotal, @listenersPeak, @listenersAtEnd, @siteAtStart, @siteAtEnd, @siteTotal, @sitePeak, @siteJoined, @siteLeft, @siteWhole)`);

function finish(track: Track, now: number) {
  const siteAtEnd = track.siteNow;
  let joined = 0;
  let whole = 0;
  for (const id of track.siteSeen) if (!track.siteAtStart.has(id)) joined += 1;
  for (const id of track.siteAtStart) if (siteAtEnd.has(id)) whole += 1;
  const left = track.siteAtStart.size - whole + [...track.siteSeen].filter(id => !track.siteAtStart.has(id) && !siteAtEnd.has(id)).length;
  try {
    write.run({
      episodeId: track.episodeId, kind: track.kind, channel: track.channel, broadcastId: track.broadcastId, userId: track.userId,
      startedAt: track.startMs, endedAt: now, partial: track.partial ? 1 : 0, channelAtStart: track.channelAtStart,
      listenersAtStart: track.listenersAtStart.size, listenersTotal: track.listenersSeen.size, listenersPeak: track.listenersPeak,
      listenersAtEnd: track.listenersNow, siteAtStart: track.siteAtStart.size, siteAtEnd: siteAtEnd.size, siteTotal: track.siteSeen.size,
      sitePeak: track.sitePeak, siteJoined: joined, siteLeft: left, siteWhole: whole,
    });
  } catch { /* never break the radio because of counting */ }
}

/** Called every 15 s with what is on air right now. Starts, updates and finishes each airing's counts. */
export function sampleAudience(onAir: AiringNow[], now = Date.now()) {
  const tabs = freshTabs(now);
  const site = new Set(tabs.map(([id]) => id));
  const live = new Set(onAir.map(a => a.episodeId));
  for (const [id, track] of tracks) {
    if (!live.has(id)) {
      finish(track, now);
      tracks.delete(id);
    }
  }
  for (const airing of onAir) {
    let track = tracks.get(airing.episodeId);
    if (!track) {
      track = {
        ...airing, partial: now - airing.startMs > START_WINDOW_MS,
        channelAtStart: tabs.filter(([, p]) => p.ch === airing.channel).length,
        listenersAtStart: new Set(), listenersSeen: new Set(), listenersPeak: 0, listenersNow: 0,
        siteAtStart: new Set(site), siteSeen: new Set(), sitePeak: 0, siteNow: site, samples: 0,
      };
      tracks.set(airing.episodeId, track);
    }
    const listeners = tabs.filter(([, p]) => p.ep === airing.episodeId).map(([id]) => id);
    listeners.forEach(id => track!.listenersSeen.add(id));
    if (now - airing.startMs <= START_WINDOW_MS) listeners.forEach(id => track!.listenersAtStart.add(id));
    site.forEach(id => track!.siteSeen.add(id));
    track.listenersNow = listeners.length;
    track.listenersPeak = Math.max(track.listenersPeak, listeners.length);
    track.sitePeak = Math.max(track.sitePeak, site.size);
    track.siteNow = site;
    track.samples += 1;
  }
}

/** For tests: forget everything kept in memory. */
export function resetAudienceForTests() {
  presence.clear();
  tracks.clear();
}
