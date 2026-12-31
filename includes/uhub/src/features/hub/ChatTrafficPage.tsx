// README 22.083 / 32.16 (Salem): Traffic → page 23 "Chat" (every Traffic viewer, watch only). Counts only, never what anyone wrote and
// never who: messages per day (14 days) with guests' share and pictures, the busiest rooms, the busiest hours (each room's own clock), the
// time until a room's first messages show, and the Sister Union rooms with nothing in a week. Server: uhub-api/server/chat-stats.ts.
import React, { useEffect, useState } from 'react';

type Stats = {
  days: { day: string; messages: number; guestMessages: number; pictures: number; firstMessagesMs: number | null; opens: number }[];
  rooms: { room: string; name: string; messages: number; week: number }[];
  perRoomDay: { room: string; name: string; days: number[] }[];
  hours: number[]; busiestHour: number; quietRooms: string[]; quietCount: number; totalRooms: number; onlineNow: number;
};
const n = (value: number | null | undefined) => Number(value || 0).toLocaleString();
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const Box = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="mt-3 rounded border p-3" style={{ borderColor: '#374151' }} aria-label={title}><h4 className="mb-2 text-sm font-semibold">{title}</h4>{children}</section>
);

export default function ChatTrafficPage() {
  const [data, setData] = useState<Stats | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch('/api/monitor/chat', { credentials: 'include', cache: 'no-store' })
      .then(async response => {
        const body = await response.json().catch(() => ({}));
        if (response.status === 401 || response.status === 403) throw new Error('Only Traffic viewers can see the chat room numbers.');
        if (!response.ok) throw new Error(body.error || `Could not load (${response.status}).`);
        setData(body);
      })
      .catch(problem => setError((problem as Error).message));
  }, []);
  if (error) return <p className="text-sm text-red-300">{error}</p>;
  if (!data) return <div className="uhub-skeleton h-40 rounded" aria-hidden="true" />;
  const maxHour = Math.max(1, ...data.hours);
  const timed = data.days.filter(d => d.firstMessagesMs !== null);
  return (
    <div className="text-sm" data-traffic-chat>
      <p className="text-xs text-gray-400">Counts only: never what anyone wrote, never who wrote it. {n(data.onlineNow)} people are in a chat room right now.</p>
      <Box title="Messages per day (last 14 days)">
        <table className="w-full text-xs"><thead><tr className="text-left text-gray-400"><th>Day</th><th>Messages</th><th>From guests</th><th>Pictures</th><th>First messages shown in</th></tr></thead>
          <tbody>{data.days.map(d => <tr key={d.day}><td>{d.day}</td><td>{n(d.messages)}</td><td>{n(d.guestMessages)}</td><td>{n(d.pictures)}</td>
            <td>{d.firstMessagesMs === null ? '–' : `${(d.firstMessagesMs / 1000).toFixed(2)} s (${n(d.opens)} opens)`}</td></tr>)}</tbody></table>
        {timed.length > 0 && <p className="mt-1 text-xs text-gray-400">Average over the {timed.length} days with opens: {(timed.reduce((a, d) => a + (d.firstMessagesMs || 0), 0) / timed.length / 1000).toFixed(2)} s (goal 0.33–0.50 s).</p>}
      </Box>
      <Box title="Busiest hours (each room's own clock, 14 days)">
        <div className="flex h-24 items-end gap-0.5" aria-label={`Busiest hour: ${hourLabel(data.busiestHour)}`}>
          {data.hours.map((count, h) => <div key={h} className="flex-1 rounded-t bg-cyan-600" style={{ height: `${Math.max(2, (count / maxHour) * 100)}%` }} title={`${hourLabel(h)}: ${n(count)}`} />)}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-gray-400"><span>12 AM</span><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>11 PM</span></div>
        <p className="mt-1 text-xs">Busiest: <b>{hourLabel(data.busiestHour)}</b></p>
      </Box>
      <Box title="Messages per room per day (the 10 busiest rooms)">
        {!data.perRoomDay.length ? <p className="text-xs text-gray-400">No messages yet.</p> : <div className="overflow-x-auto">
          <table className="text-xs"><thead><tr className="text-left text-gray-400"><th className="pr-2">Room</th>{data.days.map(d => <th key={d.day} className="px-1">{d.day.slice(5)}</th>)}</tr></thead>
            <tbody>{data.perRoomDay.map(r => <tr key={r.room}><td className="pr-2">{r.name}</td>{r.days.map((v, i) => <td key={i} className="px-1 text-center">{v || ''}</td>)}</tr>)}</tbody></table></div>}
      </Box>
      <Box title="Busiest rooms (14 days)">
        <ol className="list-decimal pl-5 text-xs">{data.rooms.map(r => <li key={r.room}>{r.name}: {n(r.messages)} ({n(r.week)} this week)</li>)}</ol>
      </Box>
      <Box title={`Rooms with nothing in a week (${data.quietCount} of ${data.totalRooms})`}>
        <p className="text-xs text-gray-400">Worth renaming, merging or keeping as they are (Admin Hub → 💬 Chatrooms gives each room a name and purpose).</p>
        <details className="text-xs"><summary className="cursor-pointer">Show the list</summary><ul className="columns-2 pl-4">{data.quietRooms.map(r => <li key={r}>{r}</li>)}</ul></details>
      </Box>
    </div>
  );
}
