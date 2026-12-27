// Admin Hub → umiRO (Salem, 2026-12-27; user id 1 only): "the logs for umiRO and how many people are online for each server; and any
// health reports and analytics involving the server being online and any issues with it."
// Reads GET /umiro/api/admin from the umiRO portal (umiro/portal/server.mjs adminReport), which checks user id 1 itself; hiding the
// button from everyone else is only looks. Refreshes every 30 seconds while open.
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { UMIRO_DISPLAY_NAMES } from './umiro-names';

type World = {
  id: 'odin' | 'loki' | 'salem'; name: string; online: boolean; players: number | null; connections: number; characters: number | null;
  uptime24h: number | null; uptime7d: number | null; peakPlayers24h: number | null; lastDown: string | null;
};
type Report = {
  checkedAt: string; accounts: number | null; worlds: World[];
  portal: { startedAt: string; uptimeSeconds: number; memoryMb: number; node: string; logins: number; loginsRefused: number; bridgeErrors: number };
  history: { hour: string; world: string; up: number; players: number | null }[];
  events: { at: string; level: 'info' | 'warn' | 'error'; world: string | null; message: string }[];
};

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const hourLabel = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric' });
function duration(seconds: number) {
  const d = Math.floor(seconds / 86400), h = Math.floor((seconds % 86400) / 3600), m = Math.floor((seconds % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}
const nameOf = (id: string | null) => (id ? UMIRO_DISPLAY_NAMES[id as World['id']] ?? id : 'Portal');
const pct = (n: number | null) => (n === null ? '—' : `${n}%`);

export default function UmiroAdminPanel({ onClose }: { onClose: () => void }) {
  const [report, setReport] = useState<Report | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch('/umiro/api/admin', { credentials: 'include', cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || (res.status === 502 || res.status === 503 || res.status === 500 ? "The umiRO portal isn't answering (is umiRO started on the VPS?)." : `The umiRO portal answered ${res.status}.`));
      setReport(body as Report);
      setProblem('');
    } catch (error) { setProblem((error as Error).message); }
    setBusy(false);
  }, []);
  useEffect(() => { void load(); const t = window.setInterval(() => { void load(); }, 30_000); return () => window.clearInterval(t); }, [load]);

  const hours = report ? [...new Set(report.history.map(h => h.hour))] : [];
  return (
    <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/75 p-2">
      <div role="dialog" aria-modal="true" aria-label="umiRO" className="flex max-h-[92vh] w-[96vw] max-w-3xl flex-col rounded-md border bg-black p-3 text-white" data-umiro-admin>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="font-bold">umiRO: players, health and log</h3>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="icon" aria-label="Refresh" disabled={busy} onClick={() => { void load(); }}><RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} /></Button>
            <Button type="button" variant="outline" size="icon" aria-label="Close umiRO" onClick={onClose}><X className="h-4 w-4" /></Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto text-sm">
          {problem && <p className="mb-2 rounded border border-red-500/50 bg-red-500/10 p-2 text-red-200" role="alert">{problem}</p>}
          {!report && !problem && <p className="text-gray-400">Loading…</p>}
          {report && <>
            <div className="mb-3 grid gap-2 sm:grid-cols-3">
              {report.worlds.map(w => (
                <div key={w.id} className="rounded border border-white/10 bg-[#111827] p-2" data-umiro-admin-world={w.id}>
                  <div className="flex items-center justify-between">
                    <b>{nameOf(w.id)}</b>
                    <span className={`text-xs font-bold ${w.online ? 'text-green-300' : 'text-red-300'}`}>{w.online ? 'Online' : 'Offline'}</span>
                  </div>
                  <p className="text-2xl font-black">{w.players ?? '—'} <span className="text-xs font-normal text-gray-400">playing now</span></p>
                  <p className="text-xs text-gray-400">Open game connections: {w.connections} · Characters: {w.characters ?? '—'}</p>
                  <p className="text-xs text-gray-400">Up {pct(w.uptime24h)} of the last day, {pct(w.uptime7d)} of the last week · Most players in a day: {w.peakPlayers24h ?? '—'}</p>
                  <p className="text-xs text-gray-400">Last seen down: {w.lastDown ? when(w.lastDown) : 'never (in the last 30 days)'}</p>
                </div>
              ))}
            </div>
            <p className="mb-3 text-xs text-gray-400">
              Game accounts: {report.accounts ?? '—'} · Portal up {duration(report.portal.uptimeSeconds)} (since {when(report.portal.startedAt)}), using {report.portal.memoryMb} MB ·
              Since then: {report.portal.logins} game logins, {report.portal.loginsRefused} refused, {report.portal.bridgeErrors} failed game connections · Checked {when(report.checkedAt)}
            </p>
            {hours.length > 0 && (
              <div className="mb-3 overflow-x-auto">
                <p className="mb-1 font-semibold">The last day, hour by hour (players at the busiest moment; red = down part of that hour)</p>
                <table className="w-full text-xs">
                  <thead><tr><th className="pr-2 text-left">Hour</th>{report.worlds.map(w => <th key={w.id} className="pr-2 text-left">{nameOf(w.id)}</th>)}</tr></thead>
                  <tbody>
                    {hours.slice(-24).reverse().map(hour => (
                      <tr key={hour} className="border-t border-white/5">
                        <td className="pr-2 text-gray-400">{hourLabel(hour)}</td>
                        {report.worlds.map(w => {
                          const h = report.history.find(x => x.hour === hour && x.world === w.id);
                          return <td key={w.id} className={`pr-2 ${h && h.up < 100 ? 'text-red-300' : ''}`}>{h ? `${h.players ?? 0}${h.up < 100 ? ` (up ${h.up}%)` : ''}` : '—'}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mb-1 font-semibold">Log (newest first)</p>
            {report.events.length === 0 ? <p className="text-xs text-gray-400">Nothing logged yet.</p> : (
              <ul className="space-y-1" data-umiro-admin-log>
                {report.events.map((e, i) => (
                  <li key={`${e.at}-${i}`} className={`rounded border px-2 py-1 text-xs ${e.level === 'error' ? 'border-red-500/40 text-red-200' : e.level === 'warn' ? 'border-amber-500/40 text-amber-200' : 'border-white/10 text-gray-200'}`}>
                    <span className="text-gray-400">{when(e.at)} · {nameOf(e.world)}:</span> {e.message}
                  </li>
                ))}
              </ul>
            )}
          </>}
        </div>
      </div>
    </div>
  );
}
