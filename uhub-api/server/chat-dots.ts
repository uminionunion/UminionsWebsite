// README 22.082 (Salem F, 2026-12-30): the green "new messages" dot on the uHome-Hub's 30 Sister Union buttons.
// "the green new messages should only show for users when a new message has been added into that chatroom. if that particular user
// already opened the chatroom; the green dot disappears. lets make sure its cleaned up on the server so it doesnt grow heavy"
//
// How it works:
//   - The server keeps, in memory, the time of the newest message on each page (1–30), rebuilt from the database at start.
//   - ChatPageReads keeps ONE row per member per page: when they last opened that page's chat. At most 30 rows per member, replaced in
//     place, never one row per message. Rows of accounts that are gone are removed at every start (init-chatrooms.cjs).
//   - A page's dot is lit for a member when its newest message is newer than their last opening. A member seen for the first time starts
//     with every page read "now", so old messages never light 30 dots at once.
//   - New message → one small note { page, at } to the uHub windows that asked for dots (socket room "chat-dots"), at most one per page
//     every 3 seconds. ~~io.emit to every connected visitor on every message~~ (out of date).
//   - Visitors who are not logged in keep their read times in their own browser (the same notes and GET /api/chat/page-activity).
// Routes:
//   GET  /api/chat/unread-status        (member)  { unread: [page…], reads: {page: iso}, latest: {page: iso} }
//   POST /api/chat/mark-as-read         (member)  { chatroomNumber: 1–30 } → that page read now
//   GET  /api/chat/page-activity        (anyone)  { latest: {page: iso} }
import { Router, Request, Response } from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import { db } from './db.js';
import { requireAuth } from './auth-middleware.js';
import { isoTimestamp, pageOfRoom, PAGE_COUNT } from './chat-days.js';

export const CHAT_DOTS_ROOM = 'chat-dots';
const NOTE_EVERY_MS = 3_000;

const latest = new Map<number, string>(); // page → ISO time of its newest message
let io: SocketIOServer | null = null;
const lastNote = new Map<number, number>();
const pendingNote = new Map<number, NodeJS.Timeout>();

export const setDotsIo = (server: SocketIOServer) => { io = server; };
const later = (a: string | undefined, b: string | undefined) => (!a ? b : !b ? a : (Date.parse(a) >= Date.parse(b) ? a : b));

/** Rebuilt at start from the newest message of each room (today's table and the archive). */
export async function loadPageActivity() {
  try {
    const fromToday = await db.selectFrom('messages').select(['room', db.fn.max('timestamp').as('at')]).groupBy('room').execute();
    const fromArchive = await db.selectFrom('ChatArchiveMessages').select(['room', db.fn.max('timestamp').as('at')]).groupBy('room').execute();
    for (const row of [...fromToday, ...fromArchive]) {
      const page = pageOfRoom(row.room);
      const at = isoTimestamp(row.at as string | null);
      if (page && at) latest.set(page, later(latest.get(page), at)!);
    }
  } catch (error) {
    console.error('[CHAT DOTS] could not read the newest messages:', error);
  }
}

/** A new message on a page: remember its time and tell the watching uHub windows (at most one note per page every 3 seconds). */
export function notePageActivity(page: number, at: string) {
  if (!(page >= 1 && page <= PAGE_COUNT)) return;
  latest.set(page, later(latest.get(page), at)!);
  if (!io) return;
  const send = () => {
    pendingNote.delete(page);
    lastNote.set(page, Date.now());
    io?.to(CHAT_DOTS_ROOM).emit('chatPageActivity', { page, at: latest.get(page) });
  };
  const waited = Date.now() - (lastNote.get(page) || 0);
  if (waited >= NOTE_EVERY_MS) send();
  else if (!pendingNote.has(page)) {
    const timer = setTimeout(send, NOTE_EVERY_MS - waited);
    timer.unref?.();
    pendingNote.set(page, timer);
  }
}

export const latestPageActivity = () => Object.fromEntries([...latest.entries()].sort((a, b) => a[0] - b[0]));

/** Which pages are lit for a member: newest message newer than their last opening. */
export function unreadPages(reads: Record<number, string>): number[] {
  const out: number[] = [];
  for (const [page, at] of latest) {
    const read = reads[page];
    if (read && Date.parse(at) > Date.parse(read)) out.push(page);
  }
  return out.sort((a, b) => a - b);
}

async function readsOf(userId: number): Promise<Record<number, string>> {
  let rows = await db.selectFrom('ChatPageReads').select(['page', 'read_at']).where('user_id', '=', userId).execute();
  if (rows.length < PAGE_COUNT) {
    // First time (or a page never seen): those pages count as read now, so only messages from now on light a dot.
    const now = new Date().toISOString();
    const have = new Set(rows.map(r => r.page));
    const missing = Array.from({ length: PAGE_COUNT }, (_, i) => i + 1).filter(page => !have.has(page));
    if (missing.length) {
      await db.insertInto('ChatPageReads').values(missing.map(page => ({ user_id: userId, page, read_at: now })))
        .onConflict(oc => oc.columns(['user_id', 'page']).doNothing()).execute();
      rows = await db.selectFrom('ChatPageReads').select(['page', 'read_at']).where('user_id', '=', userId).execute();
    }
  }
  return Object.fromEntries(rows.map(r => [r.page, r.read_at]));
}

const router = Router();

router.get('/api/chat/unread-status', requireAuth, async (req: Request, res: Response) => {
  try {
    const reads = await readsOf(Number(req.user!.userId));
    res.set('Cache-Control', 'no-store');
    res.json({ unread: unreadPages(reads), reads, latest: latestPageActivity() });
  } catch (error) {
    console.error('[CHAT DOTS] unread-status failed:', error);
    res.status(500).json({ error: 'Could not load the new-message dots' });
  }
});

router.post('/api/chat/mark-as-read', requireAuth, async (req: Request, res: Response) => {
  try {
    const page = Number(req.body?.chatroomNumber);
    if (!Number.isInteger(page) || page < 1 || page > PAGE_COUNT) return res.status(400).json({ error: 'chatroomNumber must be 1 to 30' });
    const now = new Date().toISOString();
    // ~~UPDATE chatroom_unread_status … WHERE chatroom_room_name = 'SisterUnion01-chatroom-1'~~ (out of date: no room has that name, so the
    // dot was never cleared on the server). One row per member per page, replaced in place.
    await db.insertInto('ChatPageReads').values({ user_id: Number(req.user!.userId), page, read_at: now })
      .onConflict(oc => oc.columns(['user_id', 'page']).doUpdateSet({ read_at: now })).execute();
    res.json({ success: true, page, read_at: now });
  } catch (error) {
    console.error('[CHAT DOTS] mark-as-read failed:', error);
    res.status(500).json({ error: 'Could not save that' });
  }
});

router.get('/api/chat/page-activity', (_req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store');
  res.json({ latest: latestPageActivity() });
});

export default router;
