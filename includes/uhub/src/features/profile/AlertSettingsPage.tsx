// README 22.014 (Quest 75): Admin Hub → Site settings → page 4 "Alerts". User id 1 only (the server checks too).
// Which alerts are on, the number each one watches, who gets the email (the WordPress admin address and/or the list below),
// quiet hours and the limit per problem. Saved by uhub-api/server/alert-settings.ts (never in the public site settings).
import React, { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';

type Rule = { on: boolean; value: number; toAdmin: boolean; toList: boolean };
type Settings = { addresses: string[]; quietHours: { on: boolean; from: number; to: number; timeZone: string }; mailsPerProblemPerDay: number; rules: Record<string, Rule> };
type Kinds = Record<string, { label: string; unit: string | null }>;

async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { credentials: 'include', cache: 'no-store', ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status})`);
  return data as T;
}

const box: React.CSSProperties = { opacity: 1, width: 'auto', fontSize: '0.8rem', fontWeight: 400 };

export default function AlertSettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [kinds, setKinds] = useState<Kinds>({});
  const [addresses, setAddresses] = useState('');
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ settings: Settings; kinds: Kinds }>('/api/monitor/alert-settings')
      .then(d => { setSettings(d.settings); setKinds(d.kinds); setAddresses(d.settings.addresses.join('\n')); })
      .catch(e => setState({ ok: false, text: e.message }));
  }, []);
  if (!settings) return state ? <p className="rounded bg-red-950 p-2 text-sm text-red-200" role="alert">{state.text}</p>
    : <div className="uhub-skeleton h-40 w-full rounded" role="status" aria-label="Loading alert settings" />;

  const setRule = (kind: string, change: Partial<Rule>) => setSettings({ ...settings, rules: { ...settings.rules, [kind]: { ...settings.rules[kind], ...change } } });
  const save = async () => {
    setBusy(true);
    setState(null);
    try {
      const body = { settings: { ...settings, addresses: addresses.split(/[\s,;]+/).map(a => a.trim()).filter(Boolean) } };
      const d = await api<{ settings: Settings }>('/api/monitor/alert-settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      setSettings(d.settings);
      setAddresses(d.settings.addresses.join('\n'));
      setState({ ok: true, text: 'Saved. The next 5-minute check uses these settings.' });
    } catch (e) {
      setState({ ok: false, text: e instanceof Error ? e.message : 'Could not save.' });
    } finally {
      setBusy(false);
    }
  };
  const hours = Array.from({ length: 24 }, (_, h) => h);
  return (
    <div className="grid gap-2" data-site-settings-alerts>
      <p className="text-xs text-gray-400">New alerts start off. Each alert opens when its number reaches the limit, shows on the Traffic button, and sends an email; another email follows when it is back to normal. Emails go out through WordPress, so they need WordPress mail working (Quest 73).</p>
      {Object.entries(kinds).map(([kind, info]) => {
        const rule = settings.rules[kind];
        if (!rule) return null;
        return (
          <fieldset key={kind} className="rounded border border-gray-800 p-2 text-sm" data-alert-kind={kind}>
            <legend className="sr-only">{info.label}</legend>
            <label className="flex cursor-pointer items-start gap-2" style={box}>
              <input type="checkbox" className="mt-1" checked={rule.on} onChange={e => setRule(kind, { on: e.target.checked })} />
              <span><b>{info.label}</b> <span className={rule.on ? 'text-green-300' : 'text-red-300'}>({rule.on ? 'on' : 'off'})</span></span>
            </label>
            <div className="mt-1 flex flex-wrap items-center gap-3 pl-6 text-xs text-gray-300">
              {info.unit && <label className="flex items-center gap-1" style={box}>Limit
                <input type="number" min={1} className="w-20 rounded border border-gray-700 bg-black px-1 text-white" value={rule.value}
                  onChange={e => setRule(kind, { value: Number(e.target.value) })} aria-label={`Limit for: ${info.label}`} /> {info.unit}</label>}
              <label className="flex items-center gap-1" style={box}><input type="checkbox" checked={rule.toAdmin} onChange={e => setRule(kind, { toAdmin: e.target.checked })} /> email the WordPress admin address</label>
              <label className="flex items-center gap-1" style={box}><input type="checkbox" checked={rule.toList} onChange={e => setRule(kind, { toList: e.target.checked })} /> email the list below</label>
            </div>
          </fieldset>
        );
      })}
      <label className="grid gap-1 text-sm" style={box} htmlFor="alert-addresses"><b>Email list (up to 10, one per line)</b>
        <span className="text-xs text-gray-400">Only you see this list. Used only by alerts with "email the list below" ticked.</span></label>
      <textarea id="alert-addresses" rows={3} className="rounded border border-gray-700 bg-black p-2 text-sm text-white" value={addresses} onChange={e => setAddresses(e.target.value)} />
      <div className="flex flex-wrap items-center gap-2 rounded border border-gray-800 p-2 text-sm">
        <label className="flex items-center gap-1" style={box}><input type="checkbox" checked={settings.quietHours.on}
          onChange={e => setSettings({ ...settings, quietHours: { ...settings.quietHours, on: e.target.checked } })} /> <b>Quiet hours</b></label>
        <label className="flex items-center gap-1" style={box}>from
          <select className="rounded border border-gray-700 bg-black text-white" value={settings.quietHours.from} onChange={e => setSettings({ ...settings, quietHours: { ...settings.quietHours, from: Number(e.target.value) } })}>
            {hours.map(h => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}</select></label>
        <label className="flex items-center gap-1" style={box}>to
          <select className="rounded border border-gray-700 bg-black text-white" value={settings.quietHours.to} onChange={e => setSettings({ ...settings, quietHours: { ...settings.quietHours, to: Number(e.target.value) } })}>
            {hours.map(h => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}</select></label>
        <span className="text-xs text-gray-400">({settings.quietHours.timeZone}). Emails wait until quiet hours end and go out then if the problem is still there.</span>
      </div>
      <label className="flex items-center gap-2 text-sm" style={box}><b>Emails per problem per day</b>
        <input type="number" min={1} max={50} className="w-16 rounded border border-gray-700 bg-black px-1 text-white" value={settings.mailsPerProblemPerDay}
          onChange={e => setSettings({ ...settings, mailsPerProblemPerDay: Number(e.target.value) })} /></label>
      {state && <p className={`rounded p-2 text-sm ${state.ok ? 'bg-green-950 text-green-200' : 'bg-red-950 text-red-200'}`} role={state.ok ? 'status' : 'alert'}>{state.text}</p>}
      <div><Button type="button" disabled={busy} onClick={() => void save()}>Save alerts</Button></div>
    </div>
  );
}
