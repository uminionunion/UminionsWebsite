// UmiMatch notifications on the page (13.041, Salem; README section 17). Tiny and always loaded: the uHub's own Socket.IO
// connection (MainUhubFeatureV001ForMyProfileModal.tsx, "listen for unread notifications globally") hands every
// `umimatchNotify` event to showUmiMatchNotification(). The server only sends them to members who said Yes to
// "Would you like notifications?" when they signed up (uhub-api/server/umimatch.ts notify()).
// How it shows: a browser notification if the member allowed them in the browser, otherwise a small note at the bottom of
// the page. Nothing shows while the UmiMatch window is open and on screen (it already updates live).
// Notifications that reach a CLOSED browser (Web Push) are not built yet: they need a service worker and a server key (see
// the UmiMatch notes in the Quests file).

let umiMatchOpen = false;
export const setUmiMatchOpen = (open: boolean) => { umiMatchOpen = open; };

export const browserNotificationsSupported = () => typeof window !== 'undefined' && 'Notification' in window;

/** Asks the browser for permission (only called after the member says Yes when signing up, or in UmiMatch Settings). */
export async function askBrowserPermission(): Promise<boolean> {
  if (!browserNotificationsSupported()) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try { return (await Notification.requestPermission()) === 'granted'; } catch { return false; }
}

function pageNote(text: string) {
  const note = document.createElement('div');
  note.setAttribute('role', 'status');
  note.textContent = `❤️ ${text}`;
  Object.assign(note.style, {
    position: 'fixed', right: '16px', bottom: '16px', zIndex: '100002', maxWidth: '320px', padding: '12px 16px',
    borderRadius: '12px', background: '#7f1d1d', color: '#fff', font: '600 14px/1.4 system-ui, sans-serif',
    boxShadow: '0 8px 24px rgba(0,0,0,.4)', cursor: 'pointer',
  } as CSSStyleDeclaration);
  note.onclick = () => note.remove();
  document.body.appendChild(note);
  window.setTimeout(() => note.remove(), 8000);
}

export function showUmiMatchNotification(payload: { text?: string }) {
  const text = payload?.text || "There's ppl Chanting Yo Name Ovah-at: UmiMatch";
  if (umiMatchOpen && document.visibilityState === 'visible') return;
  if (browserNotificationsSupported() && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
    try {
      new Notification('UmiMatch', { body: text, icon: '/defaultUminionUassets/defaultUminionUbadge.png', tag: 'umimatch' });
      return;
    } catch { /* some phones only allow notifications from a service worker: fall back to the page note */ }
  }
  pageNote(text);
}
