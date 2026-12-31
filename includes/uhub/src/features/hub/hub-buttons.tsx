// Small buttons used in several places of the hub (13.041, moved out of MainUhubFeatureV001ForMyProfileModal.tsx).
import React, { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import { BarChart3, Volume2, VolumeX, Wrench } from 'lucide-react';
import { useSiteWideMute } from '../../lib/media-sound';
import { soundOn, useRadioWatchingMuted } from '../../lib/radio-engine';

export const AccountStatusButton = ({ showLogout, onClick }: { showLogout: boolean; onClick: () => void }) => (
  <button type="button" className={showLogout ? 'rounded bg-red-600 px-2 py-1 text-xs text-white hover:bg-red-700' : 'uhub-login-status flex items-center gap-1 rounded bg-transparent px-2 py-1 text-xs text-gray-400 hover:text-gray-200'} style={{ border: 0, boxShadow: 'none', outline: 'none' }} onClick={onClick}>
    {showLogout ? 'Log Out?' : <><span className="h-2 w-2 rounded-full bg-green-500" /> Logged In</>}
  </button>
);

export const SiteWideMuteButton = ({ small = false }: { small?: boolean }) => {
  const { muted: siteMuted, toggle } = useSiteWideMute();
  const watchingMuted = useRadioWatchingMuted(); // 22.033: a video playing by itself counts as muted; a click gives it sound
  const muted = siteMuted || watchingMuted;
  return <Button type="button" variant="outline" size="icon" className={`${small ? 'h-8 w-8 ' : ''}uhub-play-button`} style={{ backgroundColor: 'transparent', color: '#ffffff', borderColor: '#374151' }} onClick={() => (watchingMuted && !siteMuted ? soundOn() : toggle())} aria-label={muted ? 'Unmute UnionRadio audio and video' : 'Mute UnionRadio audio and video'} aria-pressed={!muted} title={muted ? 'Site sound muted' : 'Site sound on'}>
    {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
  </Button>;
};

export const AdminHubButton = ({ className = '', onClick }: { className?: string; onClick: () => void }) => (
  <Button type="button" className={`uhub-admin-hub-button uhub-orange-shine bg-orange-500 hover:bg-orange-600 text-black font-bold ${className}`} title="Admin Hub" onClick={onClick}>
    <Wrench className="h-4 w-4" /> Admin Hub
  </Button>
);

// 13.042 round 2 (Salem): the TrafficButton, in the top-left quadrant's old "Admin Coming Soon" slot (high-high-high admins).
// Its window is TrafficModal.tsx (lazy); the numbers come from WordPress (astra-child/inc/uminion-traffic.php).
// 13.045: a red dot while a site check has failed twice in a row (an open alert); asked every 5 minutes while the hub is open.
export const TrafficButton = ({ onClick }: { onClick: () => void }) => {
  const [alerts, setAlerts] = useState(0);
  useEffect(() => {
    let gone = false;
    const ask = () => fetch('/api/monitor/alerts?open=1', { credentials: 'include', cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null)).then(d => { if (!gone && d && typeof d.open === 'number') setAlerts(d.open); }).catch(() => undefined);
    void ask();
    const timer = window.setInterval(() => { void ask(); }, 5 * 60_000);
    return () => { gone = true; window.clearInterval(timer); };
  }, []);
  return <Button id="uhub-traffic-button" type="button" variant="outline" className="relative flex flex-col h-full min-h-0 items-center justify-center gap-0 px-1 py-0 text-xs text-white bg-transparent border-gray-700 hover:bg-gray-700 hover:text-white" style={{ color: '#ffffff', backgroundColor: 'transparent' }} title={alerts ? `TrafficButton: ${alerts} site alert${alerts === 1 ? '' : 's'} open (see Endpoints + uptime)` : 'TrafficButton: page hits for the past day, week, 30, 90, 180 days and year'} aria-label={alerts ? `Traffic, ${alerts} site alert${alerts === 1 ? '' : 's'} open` : undefined} onClick={onClick}>
    <BarChart3 className="h-4 w-4" /> Traffic
    {alerts > 0 && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-red-500" aria-hidden="true" />}{alerts > 0 && <span className="sr-only">{`, ${alerts} site alert${alerts === 1 ? '' : 's'} open`}</span>}{/* 22.017 (Quest 120 item 4): not by colour alone */}
  </Button>;
};
