// README 22.058 (v3.7): Settings → Phone notifications, inside the Android/iPhone app only. Three switches (umiMail, direct messages,
// replies in chat rooms; all on until turned off), and a button to let this phone ask again. Saved on the server
// (/api/push/preferences), so they hold on every phone the member uses. Server side: uhub-api/server/push.ts.
import React, { useEffect, useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { phonePushAvailable, turnOnPhonePush } from '../../lib/native-push';

type Prefs = { umimail: boolean; direct_messages: boolean; chat_replies: boolean; chat_mentions?: boolean; chat_follows?: boolean; phones: number }; // 22.083: + mentions, follows
const ROWS: { key: keyof Omit<Prefs, 'phones'>; label: string }[] = [
  { key: 'umimail', label: 'A new umiMail' },
  { key: 'direct_messages', label: 'A message from a friend' },
  { key: 'chat_replies', label: 'Someone replies to me in a chat room' },
  { key: 'chat_mentions', label: 'Someone tags me (@my name) in a chat room' }, // 22.083
  { key: 'chat_follows', label: 'A chat room I follow has new messages' }, // 22.083
];

export function PhoneNotificationsPanel() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [note, setNote] = useState('');
  const available = phonePushAvailable();
  useEffect(() => {
    if (!available) return;
    fetch('/api/push/preferences', { credentials: 'include' }).then(r => (r.ok ? r.json() : null)).then(data => { if (data) setPrefs(data); }).catch(() => undefined);
  }, [available]);
  if (!available) return null;

  const change = async (key: keyof Omit<Prefs, 'phones'>, value: boolean) => {
    if (!prefs) return;
    setPrefs({ ...prefs, [key]: value });
    const response = await fetch('/api/push/preferences', { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [key]: value }) }).catch(() => null);
    if (response?.ok) { const saved = await response.json().catch(() => null); if (saved) setPrefs(current => ({ ...(current as Prefs), ...saved })); setNote(''); }
    else { setPrefs(current => current && { ...current, [key]: !value }); setNote('That did not save. Try again in a moment.'); }
  };
  const askAgain = async () => {
    const answer = await turnOnPhonePush(true);
    if (answer === 'granted') setNote('Notifications are on for this phone.');
    else if (answer === 'denied') setNote("This phone says no to Uminion notifications. Turn them on in the phone's Settings → Notifications → Uminion.");
    else setNote('Notifications could not be turned on just now.');
  };

  return (
    <div data-phone-notifications>
      <h4 className="mb-2 text-lg font-bold">Phone notifications</h4>
      <p className="mb-3 text-sm text-gray-300">Your phone buzzes when:</p>
      <div className="space-y-3">
        {ROWS.map(row => (
          <div key={row.key} className="flex items-center gap-2">
            <Switch id={`push-${row.key}`} checked={prefs ? prefs[row.key] ?? true : true} disabled={!prefs} onCheckedChange={value => void change(row.key, value)} data-phone-notification-switch={row.key} />
            <Label htmlFor={`push-${row.key}`}>{row.label}</Label>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={() => void askAgain()} data-phone-notifications-ask>Turn on for this phone</Button>
        {note && <span role="status" className="text-xs text-gray-300">{note}</span>}
      </div>
    </div>
  );
}
