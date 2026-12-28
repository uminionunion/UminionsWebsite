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
  // Athena's Server's next unlock (Salem, 2026-12-27): a green light once its count of people online at once was reached.
  // Athena's Server (Salem, 2026-12-27): a toggle for each step. A green light once a step's count of people online at once was
  // reached; a step's toggle is live once it's built and tested (ready). ~~The step before it open first; only the newest open step
  // closes~~ (Salem, 2026-12-28: each episode stands on its own).
  athena?: {
    step: number; name: string; players: number | null; next: { step: number; name: string; need: number; lands: string } | null; reached: boolean; reachedAt: string | null;
    pending: { step: number; name: string; madeAt: string } | null; autoOpen?: boolean; lastStep?: number; mode?: string; openCount?: number;
    // Two servers (Salem, 2026-12-28, OneeeMorePatchhh): each episode's switch stands on its own; world = the server that runs it.
    servers?: { classic?: { online: boolean; players: number | null } | null; renewal?: { online: boolean; players: number | null } | null };
    steps?: { step: number; name: string; need: number; lands: string; open: boolean; reached: boolean; ready: boolean; canOpen: boolean; canClose: boolean; renewal?: boolean; world?: string; serverOnline?: boolean }[];
  } | null;
  // Union Tokens (Salem, 2026-12-28, OneeeMorePatchhh): on by themselves once Athena's Server opens the third classes, or earlier with
  // the switch here; every unionDollar purchase on every world with its steps (kept 7 days, or 90 days when it had an error).
  tokens?: {
    on: boolean; adminOn: boolean; athenaStep: number; autoStep: number; autoStepName: string; keepDays: number; keepErrorDays: number;
    totals: { paid: number; paidDollars: number; refused: number; waiting: number; errors: number };
    purchases: TokenPurchase[];
  };
};
type TokenPurchase = {
  world: World['id']; exchangeId: number; memberId: number | null; accountId: number | null; character: string; dollars: number; tokens: number;
  state: 'asked' | 'sending' | 'paid' | 'refused' | 'unsure'; handed?: boolean; error: boolean;
  steps: { at: string; step: string; level: 'info' | 'warn' | 'error'; message: string }[];
};
const TOKEN_STATE: Record<TokenPurchase['state'], string> = { asked: 'Asked', sending: 'Asking the website', paid: 'Paid', refused: 'Refused', unsure: 'Waiting for the website' };
type Players = {
  signedUp: number; onlineCount: Record<string, number>;
  accounts: { uminionUserId: number; accountId: number; gameUsername: string; madeAt: string | null; lastLogin: string | null; logins: number; banned: boolean; locked: boolean; anonymous: string | null; online: { world: string; name: string }[] }[];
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
  const [opening, setOpening] = useState('');
  const [sure, setSure] = useState(''); // "open:31" or "close:31": a second press does it (no browser pop-up: Salem doesn't want those)
  /** A step's toggle: the portal leaves the request in Athena's database, and the world moves there within a minute. */
  const toggle = async (step: number, open: boolean, name: string, lands: string, reached: boolean) => {
    const key = `${open ? 'open' : 'close'}:${step}`;
    if (sure !== key) {
      setSure(key);
      setOpening(open
        ? `Press again to open ${name} (${lands}) for everyone on Athena's Server.${reached ? '' : " Its count of people online at once hasn't been reached yet."} The game announces it to all players.`
        : `Press again to close ${name} for now: players in it go back to the umiRO window to pick another episode. The other episodes stay as they are.`);
      return;
    }
    setSure('');
    setOpening("Asking Athena's Server…");
    try {
      const res = await fetch('/umiro/api/admin/athena-step', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ step, open }) });
      const body = await res.json().catch(() => ({}));
      setOpening(res.ok ? (open ? `${body.name} opens within 10 seconds.` : `${body.name} closes within 10 seconds.`) : body?.error || `The umiRO portal answered ${res.status}.`);
      void load();
    } catch { setOpening("The umiRO portal isn't answering."); }
  };
  const [players, setPlayers] = useState<Players | null>(null);
  const [playersOpen, setPlayersOpen] = useState(false);
  const [banSure, setBanSure] = useState(0);
  const [banNote, setBanNote] = useState('');
  const loadPlayers = useCallback(async () => {
    try {
      const res = await fetch('/umiro/api/admin/accounts', { credentials: 'include', cache: 'no-store' });
      if (res.ok) setPlayers(await res.json());
    } catch { /* the report's own error shows */ }
  }, []);
  const ban = async (accountId: number, banned: boolean, label: string) => {
    if (banned && banSure !== accountId) { setBanSure(accountId); setBanNote(`Press Ban again to ban ${label} from every umiRO world.`); return; }
    setBanSure(0);
    try {
      const res = await fetch('/umiro/api/admin/ban', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId, banned }) });
      const body = await res.json().catch(() => ({}));
      setBanNote(res.ok ? `${label} is ${banned ? 'banned' : 'unbanned'}.` : body?.error || `The umiRO portal answered ${res.status}.`);
      void loadPlayers();
    } catch { setBanNote("The umiRO portal isn't answering."); }
  };

  // Union Tokens: the switch (a second press does it) and which purchases to show.
  const [tokenSure, setTokenSure] = useState(false);
  const [tokenNote, setTokenNote] = useState('');
  const [tokenShow, setTokenShow] = useState<'all' | 'paid' | 'failed' | 'waiting'>('all');
  const [tokenOpen, setTokenOpen] = useState<string>('');
  const switchTokens = async (on: boolean) => {
    if (!tokenSure) { setTokenSure(true); setTokenNote(on ? 'Press again to switch Union Tokens on for every world now, before Athena\'s Server opens the third classes.' : 'Press again to switch your early switch off (Union Tokens stay on if Athena\'s Server has opened the third classes).'); return; }
    setTokenSure(false);
    try {
      const res = await fetch('/umiro/api/admin/tokens', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on }) });
      const body = await res.json().catch(() => ({}));
      setTokenNote(res.ok ? `Union Tokens are ${body.on ? 'on' : 'off'} now. Every world has it at once.` : body?.error || `The umiRO portal answered ${res.status}.`);
      void load();
    } catch { setTokenNote("The umiRO portal isn't answering."); }
  };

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
  useEffect(() => { if (playersOpen) void loadPlayers(); }, [playersOpen, loadPlayers]);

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
            {report.athena?.steps && (
              <div className="mb-3 rounded border border-white/10 bg-[#111827] p-2" data-umiro-admin-athena={report.athena.reached ? 'reached' : 'waiting'}>
                <p className="mb-1 text-xs">
                  <b>Athena's Server</b>: {report.athena.openCount ?? 0} of {report.athena.steps.length} episodes open, {report.athena.players ?? 0} on now.
                  {' '}<span className="text-gray-400" data-umiro-admin-athena-servers>
                    Classic server (Chapters 1 to 4): {report.athena.servers?.classic?.online ? 'up' : 'down'}. Renewal server (Chapters 5 to 7): {report.athena.servers?.renewal?.online ? 'up' : 'down'}.
                    {' '}Each episode switches on or off by itself, in any order. Opening episodes by itself: {report.athena.autoOpen ? 'on' : 'off'} (README "Athena's Server: opening steps automatically").
                  </span>
                </p>
                <ul className="max-h-64 space-y-1 overflow-y-auto" data-umiro-admin-steps>
                  {report.athena.steps.map(x => (
                    <li key={x.step} className="flex flex-wrap items-center gap-2 text-xs" data-umiro-admin-step={x.step} data-umiro-admin-step-open={x.open ? 'yes' : 'no'}>
                      <span className={`inline-block h-3 w-3 rounded-full ${x.reached ? 'bg-green-400' : 'bg-gray-500'}`} title={x.reached ? 'Its count of people online at once was reached' : 'Its count of people online at once is not reached yet'} aria-hidden />
                      <span className={`mr-auto ${x.open ? 'text-white' : 'text-gray-400'}`}>
                        <b>{x.name}</b>{x.need ? ` (${x.need.toLocaleString()} at once)` : ''}: {x.lands}{!x.ready && !x.open ? <span className="text-gray-500"> · not built and tested yet</span> : null}{x.step === 141 || x.step === 11 ? <span className="text-gray-500"> · {x.renewal ? 'renewal server' : 'classic server'}</span> : null}{!x.serverOnline ? <span className="text-amber-300"> · its server is down</span> : null}
                      </span>
                      <button type="button" role="switch" aria-checked={x.open} disabled={!(x.canOpen || x.canClose)}
                        onClick={() => { void toggle(x.step, !x.open, x.name, x.lands, x.reached); }}
                        className={`h-6 rounded-full border px-2 font-bold disabled:cursor-not-allowed disabled:opacity-40 ${x.open ? 'border-green-400 bg-green-600 text-white' : 'border-white/30 bg-transparent text-gray-200'}`}
                        data-umiro-admin-open={x.canOpen ? 'open' : x.canClose ? 'close' : 'off'}>
                        {sure === `${x.open ? 'close' : 'open'}:${x.step}` ? (x.open ? 'Yes, close' : 'Yes, open') : (x.open ? 'On' : 'Off')}
                      </button>
                    </li>
                  ))}
                </ul>
                {opening && <p className="mt-1 text-xs text-amber-200">{opening}</p>}
              </div>
            )}
            <div className="mb-3 rounded border border-white/10 bg-[#111827] p-2" data-umiro-admin-players>
              <button type="button" className="text-xs font-semibold text-amber-300 underline" onClick={() => setPlayersOpen(v => !v)} aria-expanded={playersOpen}>
                {playersOpen ? 'Hide players' : 'Players: sign-ups, who is on, Loki\'s Anonymous numbers and bans'}
              </button>
              {playersOpen && !players && <p className="text-xs text-gray-400">Loading…</p>}
              {playersOpen && players && <>
                <p className="mt-1 text-xs" data-umiro-admin-signups>
                  Signed up: <b>{players.signedUp}</b> · On now: {Object.entries(players.onlineCount).map(([w, n]) => `${nameOf(w)} ${n}`).join(' · ')}
                </p>
                {banNote && <p className="text-xs text-amber-200">{banNote}</p>}
                <div className="mt-1 max-h-72 overflow-auto">
                  <table className="w-full text-xs">
                    <thead><tr className="text-left text-gray-400"><th className="pr-2">Uminion id</th><th className="pr-2">Game account</th><th className="pr-2">Loki name</th><th className="pr-2">On now</th><th className="pr-2">Last login</th><th /></tr></thead>
                    <tbody>
                      {players.accounts.map(a => (
                        <tr key={a.accountId} className="border-t border-white/5" data-umiro-admin-account={a.accountId}>
                          <td className="pr-2">{a.uminionUserId}</td>
                          <td className="pr-2">{a.gameUsername}{a.banned ? <span className="ml-1 text-red-300">(banned)</span> : a.locked ? <span className="ml-1 text-amber-300">(locked)</span> : null}</td>
                          <td className="pr-2">{a.anonymous ?? '—'}</td>
                          <td className="pr-2">{a.online.length ? a.online.map(o => `${o.name} (${nameOf(o.world)})`).join(', ') : '—'}</td>
                          <td className="pr-2 text-gray-400">{a.lastLogin ? when(a.lastLogin) : 'never'}</td>
                          <td>
                            {a.uminionUserId !== 1 && (
                              <button type="button" className={`rounded border px-2 font-bold ${a.banned ? 'border-white/30 text-gray-200' : 'border-red-400 text-red-300'}`} style={{ background: 'transparent' }}
                                onClick={() => { void ban(a.accountId, !a.banned, a.gameUsername); }} data-umiro-admin-ban={a.accountId}>
                                {a.banned ? 'Unban' : banSure === a.accountId ? 'Yes, ban' : 'Ban'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>}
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
            {report.tokens && (() => {
              const t = report.tokens;
              const shown = t.purchases.filter(p => tokenShow === 'all' || (tokenShow === 'paid' ? p.state === 'paid' : tokenShow === 'failed' ? p.state === 'refused' || p.error : p.state !== 'paid' && p.state !== 'refused'));
              return (
                <div className="mb-3 rounded border border-white/10 p-2" data-umiro-admin-tokens data-umiro-tokens-on={t.on ? 'yes' : 'no'}>
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <p className="mr-auto font-semibold">Union Tokens: <span className={t.on ? 'text-green-300' : 'text-gray-400'}>{t.on ? 'on' : 'off'}</span></p>
                    <Button type="button" variant="outline" className="h-7 border-white/30 px-2 text-xs text-white" onClick={() => { void switchTokens(!t.adminOn); }} data-umiro-tokens-switch>
                      {tokenSure ? 'Press again' : t.adminOn ? 'Switch my early switch off' : 'Switch on now'}
                    </Button>
                  </div>
                  <p className="text-xs text-gray-300">
                    {t.athenaStep >= t.autoStep ? `On by themselves: Athena's Server opened the third classes (${t.autoStepName}).` : `They switch on by themselves when Athena's Server opens the third classes (${t.autoStepName}).`}
                    {t.adminOn ? ' Your early switch is on.' : ''} Each world's tokens stay on that world.
                  </p>
                  {tokenNote && <p className="mt-1 text-xs text-amber-200" data-umiro-tokens-note>{tokenNote}</p>}
                  <p className="mt-2 text-xs">Purchases with unionDollars: <b>{t.totals.paid}</b> paid (${t.totals.paidDollars}), <b>{t.totals.refused}</b> refused, <b>{t.totals.waiting}</b> waiting, <b className={t.totals.errors ? 'text-red-300' : ''}>{t.totals.errors}</b> with errors. Tokens are handed over only after the website took the dollars. Kept {t.keepDays} days, or {t.keepErrorDays} days with an error.</p>
                  <div className="mt-1 flex flex-wrap gap-1 text-xs" role="group" aria-label="Show purchases">
                    {(['all', 'paid', 'failed', 'waiting'] as const).map(k => (
                      <button key={k} type="button" onClick={() => setTokenShow(k)} className={`rounded border px-2 py-0.5 ${tokenShow === k ? 'border-amber-400 text-amber-200' : 'border-white/20 text-gray-300'}`} data-umiro-tokens-filter={k}>{k === 'all' ? 'All' : k === 'paid' ? 'Paid' : k === 'failed' ? 'Failed or errors' : 'Waiting'}</button>
                    ))}
                  </div>
                  {shown.length === 0 ? <p className="mt-1 text-xs text-gray-400">No purchases to show.</p> : (
                    <table className="mt-1 w-full text-xs" data-umiro-tokens-table>
                      <thead><tr className="text-left text-gray-400"><th className="pr-2">When</th><th className="pr-2">World</th><th className="pr-2">Who</th><th className="pr-2">Amount</th><th className="pr-2">State</th></tr></thead>
                      <tbody>
                        {shown.map(p => {
                          const key = `${p.world}:${p.exchangeId}`;
                          return (
                            <React.Fragment key={key}>
                              <tr className={`cursor-pointer border-t border-white/5 ${p.error ? 'text-red-200' : ''}`} onClick={() => setTokenOpen(tokenOpen === key ? '' : key)} data-umiro-token-purchase={key}>
                                <td className="pr-2 text-gray-400">{when(p.steps[0]?.at ?? '')}</td>
                                <td className="pr-2">{nameOf(p.world)}</td>
                                <td className="pr-2">{p.character}{p.memberId !== null ? ` (user ${p.memberId})` : ''}</td>
                                <td className="pr-2">${p.dollars} → {p.tokens} tokens</td>
                                <td className="pr-2">{TOKEN_STATE[p.state] ?? p.state}{p.handed ? ', handed over' : ''}</td>
                              </tr>
                              {tokenOpen === key && p.steps.map((st, i) => (
                                <tr key={i} className={st.level === 'error' ? 'text-red-300' : st.level === 'warn' ? 'text-amber-200' : 'text-gray-400'}><td className="pr-2 pl-3">{when(st.at)}</td><td colSpan={4}>{st.step}: {st.message}</td></tr>
                              ))}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              );
            })()}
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
