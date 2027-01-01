// README-UnionWaterfall11.md W.011 (v5.01.11, Salem G): Settings → UnionWaterfall#11. "Hide my job shares from my profile", on by default
// (~~a switch inside TheWaterfallButton's window, off by default~~). On = nobody else sees the U$ button and job-share grid on the member's
// profile; the anonymous tiles never list job shares either way. Server: GET/PUT /api/waterfall/settings (users.waterfall_show_shares).
import React, { useEffect, useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';

export function WaterfallSharesSetting() {
  const [hide, setHide] = useState<boolean | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    fetch('/api/waterfall/settings', { credentials: 'include' }).then(r => (r.ok ? r.json() : null)).then(data => { if (data) setHide(!!data.hideShares); }).catch(() => undefined);
  }, []);
  const change = async (value: boolean) => {
    setHide(value);
    const response = await fetch('/api/waterfall/settings', { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hideShares: value }) }).catch(() => null);
    if (response?.ok) setNote('');
    else { setHide(!value); setNote('That did not save. Try again in a moment.'); }
  };
  return (
    <div data-waterfall-shares-setting>
      <h4 className="mb-2 text-lg font-bold">UnionWaterfall#11 (the job board)</h4>
      <div className="flex items-center gap-2">
        <Switch id="waterfall-hide-shares" checked={hide ?? true} disabled={hide === null} onCheckedChange={value => void change(value)} data-waterfall-hide-shares />
        <Label htmlFor="waterfall-hide-shares">Hide my job shares from my profile</Label>
      </div>
      <p className="mt-1 text-sm text-gray-300">Your job tiles never show them either way.</p>
      {note && <p role="status" className="mt-2 text-xs text-gray-300">{note}</p>}
    </div>
  );
}
