// README 13.059 (Salem DD): Settings → "My stuff". Everything you made, by category (MemeBox, unionRadio#15, unionTV#15, World Feed,
// comments, chat), each with a Delete button. Deleting is a soft delete: gone from the site, kept in the database (an admin can still
// bring it back). Also the upgraded "Delete My Account": your password, then everything is gone from the site and the username can
// never be used again. Server side: uhub-api/server/my-stuff.ts.
import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

type Item = { kind: string; id: number; title: string; created_at: string | null; detail?: string };
type Category = { key: string; label: string; items: Item[] };

async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { credentials: 'include', cache: 'no-store', ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status})`);
  return data as T;
}
const post = <T,>(url: string, body: unknown) => api<T>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export function MyStuffPanel() {
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => { api<{ categories: Category[] }>('/api/my-stuff').then(d => setCategories(d.categories)).catch(e => setError(e.message)); }, []);
  useEffect(() => { load(); }, [load]);
  const remove = async (item: Item) => {
    if (!window.confirm(`Delete "${item.title || item.detail || 'this'}"? It disappears from the site (it is kept in our records).`)) return;
    setBusy(`${item.kind}-${item.id}`);
    setError('');
    try {
      await post('/api/my-stuff/delete', { kind: item.kind, id: item.id });
      setCategories(list => list?.map(c => ({ ...c, items: c.items.filter(i => !(i.kind === item.kind && i.id === item.id)) })) || null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete it.');
    } finally {
      setBusy('');
    }
  };
  return (
    <section className="space-y-2" data-my-stuff>
      <h4 className="text-lg font-bold">My stuff</h4>
      <p className="text-xs text-gray-400">Everything you made, newest first. Delete removes it from the site.</p>
      {error && <p className="rounded bg-red-950 p-2 text-sm text-red-200" role="alert">{error}</p>}
      {!categories ? <div className="uhub-skeleton h-24 w-full rounded" role="status" aria-label="Loading your things" /> : (
        <div className="space-y-1">
          {categories.map(c => (
            <div key={c.key} className="rounded border border-gray-800" data-my-stuff-category={c.key}>
              <button type="button" className="flex w-full items-center justify-between bg-transparent px-2 py-1 text-left text-sm font-semibold text-white hover:bg-gray-900"
                aria-expanded={open === c.key} onClick={() => setOpen(open === c.key ? null : c.key)}>
                <span>{c.label}</span><span className="text-xs text-gray-400">{c.items.length}{c.items.length >= 300 ? '+' : ''} {open === c.key ? '▲' : '▼'}</span>
              </button>
              {open === c.key && (
                c.items.length ? <ul className="max-h-72 overflow-y-auto border-t border-gray-800">
                  {c.items.map(item => (
                    <li key={`${item.kind}-${item.id}`} className="flex items-center gap-2 px-2 py-1 text-sm" data-my-stuff-item={`${item.kind}-${item.id}`}>
                      <span className="min-w-0 flex-1 truncate" title={item.title}>{item.title || '(no title)'}
                        <span className="ml-1 text-xs text-gray-500">{item.detail ? `${item.detail} · ` : ''}{item.created_at ? new Date(item.created_at.replace(' ', 'T') + (item.created_at.includes('Z') || item.created_at.includes('+') ? '' : 'Z')).toLocaleDateString() : ''}</span></span>
                      <Button type="button" size="sm" variant="destructive" disabled={busy === `${item.kind}-${item.id}`} onClick={() => void remove(item)} data-my-stuff-delete>Delete</Button>
                    </li>
                  ))}
                </ul> : <p className="border-t border-gray-800 px-2 py-1 text-xs text-gray-500">Nothing here.</p>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** "Are you sure you wanna delete everything? Please re-enter your Password if so:" (Salem DD) */
export function DeleteAccountBox({ onDeleted }: { onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await post('/api/account/delete', { password });
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete the account.');
    } finally {
      setBusy(false);
    }
  };
  if (!open) return <Button variant="destructive" onClick={() => setOpen(true)} data-delete-account>Delete My Account</Button>;
  return (
    <form onSubmit={submit} className="space-y-2 rounded border border-red-700 p-3" data-delete-account-form>
      <p className="font-bold text-red-200">Are you sure you wanna delete everything? Please re-enter your Password if so:</p>
      <p className="text-xs text-gray-400">Everything you made disappears from the site, you are logged out, and this username can never be used again.</p>
      <input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" aria-label="Your password"
        className="w-full rounded border border-gray-700 bg-black px-2 py-1 text-sm text-white" data-delete-account-password />
      {error && <p className="text-sm text-red-300" role="alert">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" variant="destructive" disabled={busy || !password}>{busy ? 'Deleting…' : 'Yes, delete everything'}</Button>
        <Button type="button" variant="outline" onClick={() => { setOpen(false); setPassword(''); setError(''); }}>Cancel</Button>
      </div>
    </form>
  );
}
