// README 13.047 (Salem): the black-and-orange notice for a PermaBanned visitor (instead of the uHub) or a member removed from
// UmiMatch (instead of UmiMatch). Stays 12 seconds, or until closed. Text lives in lib/ban-status.ts.
import { useEffect } from 'react';
import { X } from 'lucide-react';
import { hideBanNotice, useBanState } from '@/lib/ban-status';

export default function BanNotice() {
  const { notice, noticeId } = useBanState();
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(hideBanNotice, 12000);
    return () => window.clearTimeout(t);
  }, [notice, noticeId]);
  if (!notice) return null;
  return (
    <div role="alert" data-ban-notice
      className="fixed bottom-6 left-1/2 z-[2147483000] flex w-[min(460px,calc(100vw-24px))] -translate-x-1/2 items-start gap-3 rounded-lg border-2 border-orange-500 bg-black px-4 py-3 font-semibold text-orange-400 shadow-2xl">
      <span className="flex-1 text-sm leading-snug">{notice}</span>
      {/* Inline colours: the WordPress theme's own button style would otherwise paint this light grey. */}
      <button type="button" onClick={hideBanNotice} aria-label="Close notice" className="rounded p-1 text-orange-400 hover:text-orange-200"
        style={{ background: 'transparent', border: '1px solid #f97316', color: '#fb923c', boxShadow: 'none' }}><X className="h-4 w-4" /></button>
    </div>
  );
}
