// About Us (button 9998), Terms of Use & Service (button 9999) and the Welcome sentence (13.041, moved out of
// MainUhubFeatureV001ForMyProfileModal.tsx; README section 4). The text is saved by admins and read from /api/site-pages/<key>.
// The window that shows/edits a page (SitePageModal.tsx) loads only when one is opened.
import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';

const SitePageModal = React.lazy(() => import('./SitePageModal'));

export type SitePageKey = 'about' | 'terms' | 'welcome';
export interface SitePageData { content: string; enabled: boolean; lastUpdated: string }

// To override the "Last Updated" date by hand, put text here (for example 'May 1, 2025'); empty means "use the date of the last save".
const TERMS_LAST_UPDATED_OVERRIDE = '';

export const sanitizeSitePageHtml = (html: string) => html
  .replace(/<\s*(script|iframe|object|embed|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
  .replace(/<\s*(script|iframe|object|embed|style)[^>]*>/gi, '')
  .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  .replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1=$2#$2');

export const sitePageConfig: Record<SitePageKey, { button: string; title: string; line: (lastUpdated: string) => string }> = {
  about: { button: 'Button 9998', title: 'About Us', line: () => 'Welcome To The Uminion Union About Us Section:' },
  terms: { button: 'Button 9999', title: 'Terms of Use & Service', line: (lastUpdated) => `Last Updated ${TERMS_LAST_UPDATED_OVERRIDE || lastUpdated || '___'}` },
  welcome: { button: 'Button T', title: 'Welcome Title', line: () => '' },
};

export const useSitePage = (key: SitePageKey, enabled = true) => {
  const [page, setPage] = useState<SitePageData>({ content: '', enabled: false, lastUpdated: '' });
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(() => {
    fetch(`/api/site-pages/${key}`, { credentials: 'include' })
      .then(response => response.ok ? response.json() : null)
      .then((data: SitePageData | null) => { if (data) setPage(data); })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, [key]);
  useEffect(() => { if (enabled) load(); }, [enabled, load]);
  return { page, setPage, loaded, reload: load };
};

export const welcomeChangedEvent = 'uhub:welcome-changed';

// The welcome sentence next to the play button. It shows the admin-saved rich text, or the built-in sentence until one is saved.
export const WelcomeDescription = ({ fallback, className }: { fallback: string; className: string }) => {
  const { page, reload } = useSitePage('welcome');
  useEffect(() => {
    window.addEventListener(welcomeChangedEvent, reload);
    return () => window.removeEventListener(welcomeChangedEvent, reload);
  }, [reload]);
  if (!page.content) return <p className={className}>{fallback}</p>;
  return <div className={`${className} [&_h1]:text-lg [&_h1]:font-bold [&_h2]:text-base [&_h2]:font-bold [&_h3]:font-bold [&_img]:mx-auto [&_img]:max-w-full [&_a]:text-orange-400 [&_a]:underline`} dangerouslySetInnerHTML={{ __html: sanitizeSitePageHtml(page.content) }} />;
};

// "T" (Title) button: only a high-high-high admin sees it; it edits the welcome sentence.
export const WelcomeTitleButton = ({ fallback, small = false }: { fallback: string; small?: boolean }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        className={`font-extrabold hover:opacity-90 ${small ? 'text-xs h-8' : 'text-sm'}`}
        style={{ backgroundColor: '#800020', color: '#FFD700' }}
        title="Title (welcome text)"
        onClick={() => setOpen(true)}
      >T</Button>
      {open && <React.Suspense fallback={null}><SitePageModal pageKey="welcome" isAdmin onClose={() => setOpen(false)} onChanged={() => window.dispatchEvent(new Event(welcomeChangedEvent))} defaultContent={fallback} /></React.Suspense>}
    </>
  );
};
