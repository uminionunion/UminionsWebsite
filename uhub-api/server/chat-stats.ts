// README 22.083 / 32.16 (Salem): Traffic window → page 23 "Chat", counts only (never what anyone wrote, never who wrote it).
//   - messages per room per day (the last 14 days; each room's own day), guests' share and pictures
//   - busiest hours (the room's own clock), all rooms together and the busiest room
//   - time until the first messages show (joinRoom → messages sent, server side), average per day
//   - rooms with nothing in a week (of the 210 Sister Union rooms)
// Read from ChatDailyStats (chat-extras.ts bumpDailyStats / noteFirstMessagesMs). Every Traffic viewer (watch only).
import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { db } from './db.js';
import { trafficWatchers } from './admin-roles.js';
import { CHAT_PAGE_NAMES } from './chat-rooms.js';
import { chatPresence } from './chat.js';

const DAY = 86_400_000;
const dayText = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const sisterRoom = (page: number, room: number) => `${CHAT_PAGE_NAMES[page - 1]}-chatroom-${room}`; // the names already start with SisterUnion0NN
export const ALL_SISTER_ROOMS = CHAT_PAGE_NAMES.flatMap((_name, i) => [1, 2, 3, 4, 5, 6, 7].map(r => sisterRoom(i + 1, r)));
export const roomShortName = (room: string) => {
  const m = /^SisterUnion(\d{3})[A-Za-z0-9]*-chatroom-([1-7])$/.exec(room);
  if (m) return `#${m[1].slice(1)} ${(CHAT_PAGE_NAMES[Number(m[1]) - 1] || '').replace(/^SisterUnion\d{3}/, '')} · Chatroom ${m[2]}`;
  const u = /^userroom-(\d+)$/.exec(room);
  return u ? `Member room ${u[1]}` : room;
};
const hoursOf = (text: string | null) => { try { const h = JSON.parse(text || '[]'); return Array.isArray(h) && h.length === 24 ? h.map(n => Number(n) || 0) : Array(24).fill(0); } catch { return Array(24).fill(0); } };

export async function chatPage(now = Date.now()) {
  const since = dayText(now - 13 * DAY);
  const weekAgo = dayText(now - 6 * DAY);
  const rows = await db.selectFrom('ChatDailyStats').selectAll().where('day', '>=', since).execute();
  const days = new Map<string, { messages: number; guest: number; pictures: number; firstTotal: number; firstCount: number }>();
  const rooms = new Map<string, { messages: number; week: number; hours: number[] }>();
  const hours = Array(24).fill(0);
  for (const r of rows) {
    const d = days.get(r.day) || { messages: 0, guest: 0, pictures: 0, firstTotal: 0, firstCount: 0 };
    d.messages += Number(r.messages) || 0; d.guest += Number(r.guest_messages) || 0; d.pictures += Number(r.pictures) || 0;
    d.firstTotal += Number(r.first_ms_total) || 0; d.firstCount += Number(r.first_ms_count) || 0;
    days.set(r.day, d);
    const room = rooms.get(r.room) || { messages: 0, week: 0, hours: Array(24).fill(0) };
    room.messages += Number(r.messages) || 0;
    if (r.day >= weekAgo) room.week += Number(r.messages) || 0;
    hoursOf(r.hours).forEach((n, i) => { room.hours[i] += n; hours[i] += n; });
    rooms.set(r.room, room);
  }
  const dayList = [...Array(14)].map((_, i) => dayText(now - (13 - i) * DAY)).map(day => {
    const d = days.get(day);
    return { day, messages: d?.messages || 0, guestMessages: d?.guest || 0, pictures: d?.pictures || 0,
      firstMessagesMs: d && d.firstCount ? Math.round(d.firstTotal / d.firstCount) : null, opens: d?.firstCount || 0 };
  });
  const roomList = [...rooms.entries()].map(([room, r]) => ({ room, name: roomShortName(room), messages: r.messages, week: r.week }))
    .sort((a, b) => b.messages - a.messages).slice(0, 25);
  const quiet = ALL_SISTER_ROOMS.filter(room => !(rooms.get(room)?.week)).map(roomShortName);
  // Per room per day for the busiest 10 rooms (the table on the page).
  const top = roomList.slice(0, 10).map(r => r.room);
  const perRoomDay = top.map(room => ({ room, name: roomShortName(room),
    days: dayList.map(d => Number(rows.find(row => row.room === room && row.day === d.day)?.messages || 0)) }));
  const online = Object.values(chatPresence()).reduce((a, b) => a + (Number(b) || 0), 0);
  return { days: dayList, rooms: roomList, perRoomDay, hours, busiestHour: hours.indexOf(Math.max(...hours)), quietRooms: quiet,
    quietCount: quiet.length, totalRooms: ALL_SISTER_ROOMS.length, onlineNow: online };
}

export function addChatStatsRoutes(router: Router, authenticate: RequestHandler) {
  const watchers = trafficWatchers('the chat room numbers') as RequestHandler;
  router.get('/api/monitor/chat', authenticate, watchers, async (_req: Request, res: Response, next: NextFunction) => {
    try { res.set('Cache-Control', 'no-store, private').json(await chatPage()); } catch (error) { next(error); }
  });
}
