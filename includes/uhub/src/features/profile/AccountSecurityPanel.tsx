// README 21.004 (V3.06, Salem N + CC): Settings → "Account & security". Change your email, phone number and password, or log out
// on every device. Your current password is asked before anything changes. Server side: uhub-api/server/account-settings.ts.
import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

async function send(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method, credentials: 'include', cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || data?.message || `Request failed (${response.status})`);
  return data;
}

export function AccountSecurityPanel() {
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [contactPassword, setContactPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // 22.013 (Quest 87): the nudge shows only while the member has saved neither an email nor a phone.
  const [missingBoth, setMissingBoth] = useState(false);
  const NUDGE = 'Add an email or phone so you can get back in if you forget your password';

  useEffect(() => {
    send('/api/account/contact', 'GET').then(d => { setEmail(d.email || ''); setPhone(d.phone || ''); setMissingBoth(!d.email && !d.phone); }).catch(() => undefined);
  }, []);

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setMessage(null);
    try { setMessage({ ok: true, text: await work() }); } catch (e) { setMessage({ ok: false, text: e instanceof Error ? e.message : 'Something went wrong.' }); }
    finally { setBusy(false); }
  };

  const saveContact = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await send('/api/account/contact', 'PUT', { email, phone, currentPassword: contactPassword });
      setMissingBoth(!email.trim() && !phone.trim());
      setContactPassword('');
      return 'Your email and phone number are saved.';
    });
  };
  const savePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== repeatPassword) { setMessage({ ok: false, text: 'The two new passwords are not the same.' }); return; }
    void run(async () => {
      await send('/api/account/password', 'PUT', { currentPassword, newPassword });
      setCurrentPassword(''); setNewPassword(''); setRepeatPassword('');
      return 'Your password is changed. Every other device was logged out.';
    });
  };
  const logoutEverywhere = () => {
    if (!window.confirm('Log out on every other phone and computer? This one stays logged in.')) return;
    void run(async () => { await send('/api/account/logout-everywhere', 'POST'); return 'Every other device was logged out.'; });
  };

  return (
    <section className="space-y-4" data-account-security>
      <h4 className="text-lg font-bold">Account &amp; security</h4>
      {/* 22.016 (Quest 63): where the privacy policy lives */}
      <p className="text-xs text-gray-400">What we keep and why: <a className="underline" href="/privacy-policy.html" target="_blank" rel="noopener">Privacy policy</a></p>
      {message && <p role="status" className={`rounded p-2 text-sm ${message.ok ? 'bg-green-950 text-green-200' : 'bg-red-950 text-red-200'}`}>{message.text}</p>}
      <form className="grid gap-2 sm:grid-cols-2" onSubmit={saveContact}>
        <div className="flex flex-col gap-1"><Label htmlFor="acct-email">Email</Label>
          <Input id="acct-email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={missingBoth ? NUDGE : 'you@example.com'} /></div>
        <div className="flex flex-col gap-1"><Label htmlFor="acct-phone">Phone number</Label>
          <Input id="acct-phone" type="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder={missingBoth ? NUDGE : '+1 555 555 5555'} /></div>
        <div className="flex flex-col gap-1 sm:col-span-2"><Label htmlFor="acct-contact-pw">Current password (to save)</Label>
          <Input id="acct-contact-pw" type="password" autoComplete="current-password" value={contactPassword} onChange={e => setContactPassword(e.target.value)} /></div>
        <div className="sm:col-span-2"><Button type="submit" disabled={busy || !contactPassword}>Save email &amp; phone</Button></div>
      </form>
      <form className="grid gap-2 sm:grid-cols-3" onSubmit={savePassword}>
        <div className="flex flex-col gap-1"><Label htmlFor="acct-cur-pw">Current password</Label>
          <Input id="acct-cur-pw" type="password" autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} /></div>
        <div className="flex flex-col gap-1"><Label htmlFor="acct-new-pw">New password (8+)</Label>
          <Input id="acct-new-pw" type="password" autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} /></div>
        <div className="flex flex-col gap-1"><Label htmlFor="acct-rep-pw">New password again</Label>
          <Input id="acct-rep-pw" type="password" autoComplete="new-password" value={repeatPassword} onChange={e => setRepeatPassword(e.target.value)} /></div>
        <div className="flex flex-wrap gap-2 sm:col-span-3">
          <Button type="submit" disabled={busy || !currentPassword || newPassword.length < 8}>Change password</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={logoutEverywhere}>Log out everywhere else</Button>
        </div>
      </form>
    </section>
  );
}
