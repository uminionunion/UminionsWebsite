// README 22.084 / 32.7 (Salem, 2026-12-31): Settings → Followed chat rooms. Two switches, both on until turned off:
// a phone notification (the app only; the same switch as Phone notifications → "A chat room I follow…") and a umiMail.
// A followed room sends at most one note an hour; both switches apply to every room the member follows.
// Server: GET/PUT /api/chat/follows/settings in uhub-api/server/chat-extras.ts.
import React, { useEffect, useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';

type Wants = { phone: boolean; umimail: boolean };
const ROWS: { key: keyof Wants; label: string }[] = [
  { key: 'phone', label: 'Phone notifications (in the app)' },
  { key: 'umimail', label: 'umiMail notices' },
];

export function FollowedRoomsPanel() {
  const [wants, setWants] = useState<Wants | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    fetch('/api/chat/follows/settings', { credentials: 'include' }).then(r => (r.ok ? r.json() : null)).then(data => { if (data) setWants(data); }).catch(() => undefined);
  }, []);
  const change = async (key: keyof Wants, value: boolean) => {
    if (!wants) return;
    setWants({ ...wants, [key]: value });
    const response = await fetch('/api/chat/follows/settings', { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [key]: value }) }).catch(() => null);
    if (response?.ok) { const saved = await response.json().catch(() => null); if (saved) setWants(saved); setNote(''); }
    else { setWants(current => current && { ...current, [key]: !value }); setNote('That did not save. Try again in a moment.'); }
  };
  return (
    <div data-followed-rooms-settings>
      <h4 className="mb-2 text-lg font-bold">Followed chat rooms</h4>
      <p className="mb-3 text-sm text-gray-300">When a room you follow has new messages (at most one note an hour per room):</p>
      <div className="space-y-3">
        {ROWS.map(row => (
          <div key={row.key} className="flex items-center gap-2">
            <Switch id={`follow-${row.key}`} checked={wants ? wants[row.key] : true} disabled={!wants} onCheckedChange={value => void change(row.key, value)} data-followed-rooms-switch={row.key} />
            <Label htmlFor={`follow-${row.key}`}>{row.label}</Label>
          </div>
        ))}
      </div>
      {note && <p role="status" className="mt-2 text-xs text-gray-300">{note}</p>}
    </div>
  );
}
