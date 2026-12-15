
// Import the React library.
import * as React from 'react';
// Import the ReactDOM library for rendering React components in the DOM.
import * as ReactDOM from 'react-dom/client';
// Import the main App component.
import App from './App';
import { startSiteMonitor } from './lib/site-monitor';

// Import the main CSS file for global styles.
import './index.css';

// Quest 1 (README 13.013, 2026-12-12): the one-time forced page reload 6 seconds after a tab's first visit
// (scheduleFirstLoadRefresh) was removed. It was meant to give the cache room to breathe, but it made every
// first visit download the whole site twice. The old code is in git history before this change.

// Mount into the front page's dedicated placeholder div (falls back to '#root' for local dev).
// 21.014 (Quest 15): the div was renamed from ...FrontPage001; the old id is still accepted so a cached old page keeps working.
const FRONT_PAGE_MOUNT_IDS = ['emojiLineForGitHubQuest34onFrontPage', 'emojiLineForGitHubQuest34onFrontPage001'];
const mountPoint = FRONT_PAGE_MOUNT_IDS.map(id => document.getElementById(id)).find(Boolean) || document.getElementById('root');

if (!mountPoint) {
  throw new Error('uHub mount point was not found.');
}

mountPoint.classList.add('uhub-root', 'dark');
mountPoint.style.setProperty('display', FRONT_PAGE_MOUNT_IDS.includes(mountPoint.id) ? 'contents' : 'inline-flex', 'important');
mountPoint.style.setProperty('align-items', 'center', 'important');
mountPoint.style.setProperty('width', 'fit-content', 'important');
mountPoint.style.setProperty('height', 'auto', 'important');
mountPoint.style.setProperty('min-height', '0', 'important');
mountPoint.style.setProperty('margin', '0', 'important');
mountPoint.style.setProperty('background', 'transparent', 'important');

// README 13.038 (2026-12-12): never start the uHub twice on one page, even if the bundle gets loaded twice.
const bootWindow = window as Window & { __UHUB_BOOTED__?: boolean };

if (!bootWindow.__UHUB_BOOTED__) {
  bootWindow.__UHUB_BOOTED__ = true;
  // README 13.044: anonymous site-health numbers (clicks, time on page, page speed, browser errors). See lib/site-monitor.ts.
  startSiteMonitor();
  const root = ReactDOM.createRoot(mountPoint);

  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
