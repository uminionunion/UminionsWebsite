// README 13.058 (Salem N): how many umiMails you have not read yet (the red dot + mail icon on the 10,000 buttons' settings gear).
// Asked once when you log in, then every 2 minutes while this tab is visible (a hidden tab asks nothing), and after you read mail.
import { useEffect, useSyncExternalStore } from 'react';

let unread = 0;
let forUser: number | null = null;
let timer: number | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());

export async function refreshUmiMailUnread() {
  if (!forUser) return;
  if (typeof document !== 'undefined' && document.hidden) return;
  try {
    const response = await fetch('/api/umimail/unread', { credentials: 'include', cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json();
    const next = Number(data?.unread) || 0;
    if (next !== unread) { unread = next; emit(); }
  } catch { /* offline: try again later */ }
}

export function setUmiMailUnread(count: number) {
  if (count !== unread) { unread = count; emit(); }
}

function start(userId: number | null) {
  if (forUser === userId) return;
  forUser = userId;
  if (timer) window.clearInterval(timer);
  timer = null;
  if (!userId) { setUmiMailUnread(0); return; }
  void refreshUmiMailUnread();
  timer = window.setInterval(() => { void refreshUmiMailUnread(); }, 120_000);
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshUmiMailUnread(); });

export function useUmiMailUnread(userId: number | null | undefined) {
  useEffect(() => { start(userId ?? null); }, [userId]);
  return useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => unread, () => unread);
}
