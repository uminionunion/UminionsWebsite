// UnionRadio rules (README 13.053). Pure functions, no database: channels, the talk queue, length caps.
// Tested in tests/unionradio.test.mjs.

export const TALK_MAX_SECONDS = 10 * 60; // Salem: talks ("sharing thoughts") up to 10 minutes
export const EPISODE_MAX_SECONDS = 60 * 60; // Salem: uploaded episodes up to 60 minutes
export const MIN_UPLOAD_SECONDS = 7; // 13.056 (Salem D): every episode and talk is at least 7 seconds long
export const MIN_UPLOAD_TEXT = 'Min Upload Time: 7-Seconds Please';
export const AIR_NOW_LEAD_MS = 5_000; // "Air now" airs within 10 seconds: 5 s after it is queued
export const TALK_GAP_MS = 3_000; // the 3-second gap (with preload) between two talks
export const MAX_WAITING_TALKS_PER_MEMBER = 10; // Salem (13.054): 10 waiting talks per member
export const MAX_SHARED_TALKS = 500; // Salem (13.055): the shared talk queue holds up to 500 (~~no limit~~, 13.054, out of date)
export const TALK_CHANNEL = 2; // broadcasts take 1, 3, 4, …; the talk channel is 2 (1 when no broadcast is on)
// README 13.059 (Salem B.2): unionTV#15. Go-Live! = a camera recording (up to 10 min) in its own first-come-first-served queue;
// it airs on Channel 1 when nothing else is on the air, otherwise on Channel 3. unionTV#15 episodes = videos in a show (up to 60
// min), aired like unionRadio#15 episodes (their own channel, most favorites first).
export const GOLIVE_CHANNEL = 3;
export const GOLIVE_MAX_SECONDS = 10 * 60;
export const MAX_GOLIVES_PER_WEEK = 100; // Salem: up to 100 Go-Lives a week per member
export const MAX_TV_SHOWS = 3; // Salem: up to 3 unionTV shows per member
export const MAX_RADIO_BROADCASTS = 7;
export const TITLE_MAX = 60; // 13.059 (Salem EE): every title 60 characters
export const DESCRIPTION_MAX = 5000; // 13.059 (Salem EE): every description 5,000 characters
/** README 22.029: UserBroadcastEpisodes.posted_from for a Share-A-Thought made with the big platinum record button at the top of the phone layout. */
export const FRONT_PAGE_SOURCE = 'frontpage';
// 22.030 (Salem): front-page recordings are named "AnonymousRecording N"; the last N is kept in SiteSettings under this (non-setting) key.
export const FRONT_PAGE_NAME = 'AnonymousRecording';
export const FRONT_PAGE_COUNTER_KEY = 'frontPageRecordingCounter';

// ~~export type RadioKind = 'episode' | 'talk';~~ (out of date, 13.059)
export type RadioKind = 'episode' | 'talk' | 'golive' | 'tv';
export const RADIO_KINDS: RadioKind[] = ['talk', 'episode', 'golive', 'tv'];
export const isVideoKind = (kind: unknown) => kind === 'golive' || kind === 'tv';
export const isQueuedKind = (kind: unknown) => kind === 'talk' || kind === 'golive'; // first come, first served
export const isShowKind = (kind: unknown) => kind === 'episode' || kind === 'tv'; // part of a show, its own channel
/** What members see (Salem B.2.8): the real names of the four kinds. */
export const KIND_NAMES: Record<RadioKind, string> = { talk: 'Share-A-Thought', episode: 'unionRadio#15', golive: 'Go-Live!', tv: 'unionTV#15' };
export const asKind = (value: unknown): RadioKind => (RADIO_KINDS.includes(value as RadioKind) ? value as RadioKind : 'episode');

export interface AiringItem {
  id: number;
  kind: RadioKind | string;
  broadcast_id: number;
  scheduled_at: string | null;
  duration_seconds: number | null;
  favoriteCount?: number; // favorites of the whole broadcast
}

export interface Channel<T extends AiringItem = AiringItem> {
  number: number;
  kind: RadioKind; // 'talk' | 'golive' = a queue channel; 'episode' | 'tv' = a show's own channel
  item: T | null; // null = the talk (or Go-Live!) channel is between items (silent)
}

export const startMs = (item: Pick<AiringItem, 'scheduled_at'>) => (item.scheduled_at ? Date.parse(item.scheduled_at) : NaN);
export const endMs = (item: Pick<AiringItem, 'scheduled_at' | 'duration_seconds'>) =>
  startMs(item) + Math.max(0, Number(item.duration_seconds) || 0) * 1000;
export const isOnAir = (item: AiringItem, now: number) =>
  Number.isFinite(startMs(item)) && !!item.duration_seconds && startMs(item) <= now && now < endMs(item);

/** A fixed shuffle: the same episode always lands in the same place, so every listener sees the same channel numbers. */
export function tieBreak(id: number) {
  let x = (Math.imul(id ^ 0x9e3779b9, 0x85ebca6b) >>> 0) ^ (id << 13);
  x = Math.imul(x ^ (x >>> 16), 0x27d4eb2d) >>> 0;
  return x;
}

/**
 * Salem's channel rule: Channel 1 = the show (radio or TV) with the most favorites, then descending; ties and shows with
 * no favorites are placed in a random (but stable) order. The talk channel is 2 while anything else is on, 1 when it is alone.
 * 13.059 (Salem B.2.1): the Go-Live! channel is 1 when it is the only thing on the air, otherwise 3 (other shows then start at 4).
 * Channels exist only while something airs; the talk and Go-Live! channels also exist while their queue is waiting.
 */
export function assignChannels<T extends AiringItem>(items: T[], now: number, talksWaiting: boolean, goLivesWaiting = false): Channel<T>[] {
  const onAir = items.filter(item => isOnAir(item, now));
  const shows = onAir
    .filter(item => isShowKind(item.kind) || !isQueuedKind(item.kind))
    .sort((a, b) => (b.favoriteCount || 0) - (a.favoriteCount || 0) || tieBreak(a.id) - tieBreak(b.id) || a.id - b.id);
  const firstOf = (kind: string) => onAir.filter(item => item.kind === kind).sort((a, b) => startMs(a) - startMs(b))[0] || null;
  const talk = firstOf('talk');
  const golive = firstOf('golive');
  const hasTalkChannel = !!talk || talksWaiting;
  const hasGoLiveChannel = !!golive || goLivesWaiting;
  const channels: Channel<T>[] = [];
  if (!shows.length) {
    if (hasGoLiveChannel && !hasTalkChannel) return [{ number: 1, kind: 'golive', item: golive }];
    if (hasTalkChannel) channels.push({ number: 1, kind: 'talk', item: talk });
    if (hasGoLiveChannel) channels.push({ number: GOLIVE_CHANNEL, kind: 'golive', item: golive });
    return channels;
  }
  const firstOther = hasGoLiveChannel ? 4 : 3; // 2 is kept for talks, 3 for Go-Live! while it has a channel
  shows.forEach((item, index) => {
    const number = index === 0 ? 1 : index - 1 + firstOther;
    channels.push({ number, kind: item.kind === 'tv' ? 'tv' : 'episode', item });
  });
  if (hasTalkChannel) channels.push({ number: TALK_CHANNEL, kind: 'talk', item: talk });
  if (hasGoLiveChannel) channels.push({ number: GOLIVE_CHANNEL, kind: 'golive', item: golive });
  return channels.sort((a, b) => a.number - b.number);
}

/** FIFO: a new talk airs after the last queued talk ends (+3 s gap), never earlier than "now + 5 s". */
export function nextTalkSlot(queuedTalks: Pick<AiringItem, 'scheduled_at' | 'duration_seconds'>[], now: number) {
  let start = now + AIR_NOW_LEAD_MS;
  for (const talk of queuedTalks) {
    const end = endMs(talk);
    if (Number.isFinite(end) && end + TALK_GAP_MS > start) start = end + TALK_GAP_MS;
  }
  return new Date(start).toISOString();
}

/** null when allowed, otherwise the message to show. Allows one extra second for rounding in the file. */
export function lengthProblem(kind: RadioKind, seconds: number | null) {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return isVideoKind(kind) ? 'The video has no length we could measure.' : 'The file has no sound we could measure.';
  if (seconds < MIN_UPLOAD_SECONDS) return MIN_UPLOAD_TEXT; // 13.056 (Salem D)
  const max = kind === 'talk' ? TALK_MAX_SECONDS : kind === 'golive' ? GOLIVE_MAX_SECONDS : EPISODE_MAX_SECONDS;
  if (seconds > max + 1) {
    return kind === 'talk' ? 'A Share-A-Thought can be up to 10 minutes long.' : kind === 'golive' ? 'A Go-Live! can be up to 10 minutes long.'
      : kind === 'tv' ? 'A unionTV#15 episode can be up to 60 minutes long.' : 'Episodes can be up to 60 minutes long.';
  }
  return null;
}

/** Tags are typed "news, music, union"; at most 10, each up to 30 characters, lower-case for matching. */
export function parseTags(value: unknown) {
  const seen = new Set<string>();
  for (const raw of String(value ?? '').split(',')) {
    const tag = cleanRadioText(raw, 60).replace(/^#+/, '').replace(/[,<>"'`]/g, '').replace(/\s+/g, ' ').slice(0, 30).trim(); // 13.056: cleaned
    if (tag) seen.add(tag.toLowerCase());
    if (seen.size >= 10) break;
  }
  return [...seen];
}

/** Archive tabs. Returns null for an unknown one. */
export const ARCHIVE_MODES = ['all', 'popular', 'random', 'recent', 'this-year', 'last-year'] as const;
export type ArchiveMode = typeof ARCHIVE_MODES[number];
export const isArchiveMode = (value: unknown): value is ArchiveMode => ARCHIVE_MODES.includes(value as ArchiveMode);
export function yearRange(mode: ArchiveMode, now: Date) {
  const year = now.getUTCFullYear() - (mode === 'last-year' ? 1 : 0);
  return { from: new Date(Date.UTC(year, 0, 1)).toISOString(), to: new Date(Date.UTC(year + 1, 0, 1)).toISOString() };
}

/** The end time of the next change (an episode starting or ending), so the browser can set one timer. */
export function nextChangeAt(items: AiringItem[], now: number) {
  let next = Infinity;
  for (const item of items) {
    const s = startMs(item);
    const e = endMs(item);
    if (s > now && s < next) next = s;
    if (e > now && e < next) next = e;
  }
  return Number.isFinite(next) ? new Date(next).toISOString() : null;
}

// ---------------------------------------------------------------- 13.056 (Salem FF): cleaning what members type

/**
 * Text members type into UnionRadio (titles, descriptions, tags, comments, broadcast names): control characters, the
 * invisible direction-flipping characters (they can disguise a title or a link) and HTML tags are removed, then it is cut
 * to `max` characters. The page never runs it as HTML anyway (React shows it as text); this keeps the stored copy clean
 * for everything else that reads it (emails, the Traffic pages, exports).
 */
export function cleanRadioText(value: unknown, max: number) {
  return String(value ?? '').normalize('NFC')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[​-‏‪-‮⁦-⁩﻿]/g, '')
    .replace(/<\/?[a-z!][^>]*>/gi, '')
    .trim().slice(0, max);
}

/** A website link: only http(s), no user:password@, no spaces; "www.x" becomes "https://www.x". null = not allowed. */
export function cleanWebsite(value: unknown): string | null {
  const raw = cleanRadioText(value, 300);
  if (!raw) return '';
  if (/\s/.test(raw)) return null;
  const withScheme = /^www\./i.test(raw) ? `https://${raw}` : raw;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password || !url.hostname.includes('.')) return null;
    return url.toString().slice(0, 300);
  } catch {
    return null;
  }
}
