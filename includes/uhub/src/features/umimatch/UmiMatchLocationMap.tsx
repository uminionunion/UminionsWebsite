// UmiMatch#22 city map (Quest 62, 2026-12-12; README section 17). Loads only when the map is opened from Settings.
// Old version (out of date, before 13.040): saved only the city name, so the green pin never showed and distance couldn't work;
// pin pictures came from unpkg / raw.githubusercontent / cdnjs; other members were red pins at their own (exact) spot.
// Now: the click is turned into a town name (OpenStreetMap Nominatim) and handed back with the clicked spot; the SERVER rounds
// that spot to ~1.7 miles before saving. Nothing is loaded from other sites except the map tiles and the town-name lookup
// (both OpenStreetMap). UmiMatch never asks the device where it is: the member chooses the spot.
// 13.042 (Salem):
//  - Towns glow instead of plain circles: the more members, the bigger and brighter the glow (still no names, only the town and a
//    count in the hover text; members with "Hide my marker" or "Hide my town" aren't counted).
//  - Your own town pulses when someone from your town is Supah-Interested in you.
//  - mode 'draw': press and drag to trace your own search area (instead of a distance). The map doesn't pan while drawing.
//  - The county/region of the clicked spot is handed back too (used by "Hide my town").
// 13.043 (Salem):
//  - Night lights: from 6 pm to 6 am (the member's own clock) the same OpenStreetMap tiles are darkened in the browser (a CSS filter;
//    no other map service), so the town glows look like city lights.
//  - Fog: a town stays misty until you've swiped through everyone there who can show up for you; when new people join there it
//    gets misty again (the server works this out: all-markers `fog`).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents, Tooltip, Polygon, Polyline } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { umiApi } from './umimatch-shared';

export interface PickedPlace { city: string; region: string; lat: number; lng: number }
interface CityMarker { city: string; lat: number; lng: number; count: number; fog?: boolean }

const GLOW_CSS = `
.uhub-umimatch-glow{border-radius:50%;pointer-events:auto}
@keyframes uhub-umimatch-pulse{0%{transform:scale(.6);opacity:.9}100%{transform:scale(2.4);opacity:0}}
.uhub-umimatch-pulse{position:absolute;inset:0;border-radius:50%;border:3px solid #60a5fa;animation:uhub-umimatch-pulse 1.6s ease-out infinite}
@media (prefers-reduced-motion: reduce){.uhub-umimatch-pulse{animation:none;opacity:.8;transform:scale(1.6)}}
.uhub-umimatch-night-tiles{filter:invert(1) hue-rotate(180deg) brightness(.7) contrast(.9) saturate(.5)}
.uhub-umimatch-night .leaflet-container{background:#0b1020}
.uhub-umimatch-mist{position:absolute;inset:-35%;border-radius:50%;pointer-events:none;filter:blur(3px);background:radial-gradient(circle at 38% 40%, rgba(220,38,38,.78) 0%, rgba(220,38,38,0) 42%),radial-gradient(circle at 64% 58%, rgba(234,88,12,.7) 0%, rgba(234,88,12,0) 46%),radial-gradient(circle at 52% 30%, rgba(251,146,60,.55) 0%, rgba(251,146,60,0) 40%),radial-gradient(circle, rgba(185,28,28,.6) 0%, rgba(239,68,68,.5) 24%, rgba(249,115,22,.45) 42%, rgba(251,191,36,.25) 60%, rgba(251,191,36,0) 74%)}`;
// ~~fog was a flat grey-blue mist: radial-gradient(circle, rgba(203,213,225,.85) 0%, rgba(203,213,225,.55) 40%, rgba(203,213,225,0) 72%)~~
// out of date (Salem, 2026-12-14: "more orange to hot red like an actual heat map but with gradient colors in it so not pure one color"):
// now layered heat colours — hot red core, red-orange and orange swirls, amber edge fading out.

/** Evening and night on the member's own clock (6 pm to 6 am). */
const isNight = (date = new Date()) => date.getHours() >= 18 || date.getHours() < 6;

const myPin = (pulse: boolean) => L.divIcon({
  className: 'uhub-umimatch-pin',
  html: `<div style="position:relative;width:18px;height:18px">${pulse ? '<span class="uhub-umimatch-pulse"></span><span class="uhub-umimatch-pulse" style="animation-delay:.8s"></span>' : ''}<div style="position:absolute;inset:0;border-radius:50%;background:#16a34a;border:3px solid #fff;box-shadow:0 0 6px rgba(0,0,0,.6)"></div></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

/** A glow whose size and brightness grow with how many members are in the town (relative to the busiest town). */
const glowPin = (count: number, busiest: number, pulse: boolean, fog = false) => {
  const heat = Math.min(1, Math.log(count + 1) / Math.log(Math.max(busiest, 1) + 1));
  const size = Math.round(28 + heat * 52);
  const alpha = (0.35 + heat * 0.55).toFixed(2);
  return L.divIcon({
    className: 'uhub-umimatch-pin',
    html: `<div class="uhub-umimatch-glow" style="position:relative;width:${size}px;height:${size}px;background:radial-gradient(circle, rgba(255,214,102,${alpha}) 0%, rgba(239,68,68,${alpha}) 35%, rgba(220,38,38,0) 70%)">${pulse ? '<span class="uhub-umimatch-pulse"></span><span class="uhub-umimatch-pulse" style="animation-delay:.8s"></span>' : ''}${fog ? '<span class="uhub-umimatch-mist"></span>' : ''}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
};

const ClickToPick = ({ onPick }: { onPick: (lat: number, lng: number) => void }) => {
  useMapEvents({ click: event => onPick(event.latlng.lat, event.latlng.lng) });
  return null;
};

/** Freehand drawing: press, drag around the area, let go. Works with a finger or a mouse (pointer events). */
const DrawLayer = ({ onDone, onProgress }: { onDone: (points: [number, number][]) => void; onProgress: (points: [number, number][]) => void }) => {
  const map = useMap();
  const points = useRef<[number, number][]>([]);
  const drawing = useRef(false);
  useEffect(() => {
    const box = map.getContainer();
    map.dragging.disable();
    map.doubleClickZoom.disable();
    box.style.touchAction = 'none';
    box.style.cursor = 'crosshair';
    const at = (e: PointerEvent): [number, number] => { const ll = map.mouseEventToLatLng(e as unknown as MouseEvent); return [ll.lat, ll.lng]; };
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('.leaflet-control')) return;
      drawing.current = true;
      points.current = [at(e)];
      box.setPointerCapture?.(e.pointerId);
      onProgress(points.current);
    };
    const move = (e: PointerEvent) => {
      if (!drawing.current) return;
      const next = at(e);
      const last = points.current[points.current.length - 1];
      const a = map.latLngToContainerPoint(last);
      const b = map.latLngToContainerPoint(next);
      if (a.distanceTo(b) < 6) return; // skip tiny wiggles
      points.current = [...points.current, next];
      onProgress(points.current);
    };
    const up = () => {
      if (!drawing.current) return;
      drawing.current = false;
      onDone(points.current);
    };
    box.addEventListener('pointerdown', down);
    box.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      box.removeEventListener('pointerdown', down);
      box.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      map.dragging.enable();
      map.doubleClickZoom.enable();
      box.style.touchAction = '';
      box.style.cursor = '';
    };
  }, [map, onDone, onProgress]);
  return null;
};

const UmiMatchLocationMap = ({ mode = 'pick', saved, shape, onPicked, onDrawn }: {
  mode?: 'pick' | 'draw';
  saved: { lat: number; lng: number } | null;
  shape?: [number, number][] | null;
  onPicked: (place: PickedPlace | null, status: string) => void;
  onDrawn?: (points: [number, number][] | null, status: string) => void;
}) => {
  const [cities, setCities] = useState<CityMarker[]>([]);
  const [pulse, setPulse] = useState(false);
  const [myCity, setMyCity] = useState('');
  const [picked, setPicked] = useState<{ lat: number; lng: number } | null>(saved);
  const [trace, setTrace] = useState<[number, number][]>([]);
  const [night, setNight] = useState(isNight());
  useEffect(() => { const t = window.setInterval(() => setNight(isNight()), 60_000); return () => window.clearInterval(t); }, []);

  useEffect(() => {
    umiApi<{ markers: CityMarker[]; pulse?: boolean; myCity?: string }>('all-markers')
      .then(data => { setCities(data.markers || []); setPulse(!!data.pulse); setMyCity((data.myCity || '').trim().toLowerCase()); })
      .catch(() => setCities([]));
  }, []);

  const pick = async (lat: number, lng: number) => {
    setPicked({ lat, lng });
    onPicked(null, 'Looking up the town…');
    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&lat=${lat.toFixed(4)}&lon=${lng.toFixed(4)}`);
      const data = await response.json();
      const a = data?.address || {};
      const town = a.city || a.town || a.village || a.hamlet || a.municipality || a.county || '';
      const state = a.state || a.country || '';
      if (!town && !state) throw new Error('no town');
      // "Hide my town" shows this instead: the county (or the state/region if there is no county).
      const region = [a.county && a.county !== town ? a.county : '', state].filter(Boolean).join(', ') || state;
      onPicked({ city: [town, state].filter(Boolean).join(', ').slice(0, 120), region: region.slice(0, 120), lat, lng }, '');
    } catch {
      onPicked(null, 'Could not find a town there. Please click a little closer to a town.');
    }
  };

  const onProgress = React.useCallback((points: [number, number][]) => setTrace(points), []);
  const onDone = React.useCallback((points: [number, number][]) => {
    setTrace([]);
    if (points.length < 3) { onDrawn?.(null, 'That was too small. Press and drag all the way around the area.'); return; }
    onDrawn?.(points, '');
  }, [onDrawn]);

  const center = useMemo<[number, number]>(() => (saved ? [saved.lat, saved.lng] : [39.8283, -98.5795]), [saved]);
  const busiest = Math.max(1, ...cities.map(c => c.count));
  const myTown = (city: CityMarker) => !!myCity && city.city.trim().toLowerCase() === myCity;

  return (
    <div className={night ? 'uhub-umimatch-night' : ''} style={{ position: 'relative', height: '100%', width: '100%' }}>
      <style>{GLOW_CSS}</style>
      <MapContainer center={center} zoom={saved ? 9 : 4} style={{ height: '100%', width: '100%' }}>
        <TileLayer key={night ? 'night' : 'day'} className={night ? 'uhub-umimatch-night-tiles' : ''} url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
        {mode === 'pick' ? <ClickToPick onPick={pick} /> : <DrawLayer onDone={onDone} onProgress={onProgress} />}
        {cities.map(city => (
          <Marker key={`${city.city}-${city.lat}-${city.lng}`} position={[city.lat, city.lng]} icon={glowPin(city.count, busiest, pulse && myTown(city), !!city.fog)} interactive={mode === 'pick'}>
            <Tooltip>{city.city}: {city.count} {city.count === 1 ? 'member' : 'members'}{pulse && myTown(city) ? ' · someone here is Supah-Interested in you!' : ''}
              {city.fog === true ? ' · misty: people here you haven\'t swiped through yet' : city.fog === false ? ' · clear: you\'ve swiped through everyone here' : ''}</Tooltip>
          </Marker>
        ))}
        {picked && <Marker position={[picked.lat, picked.lng]} icon={myPin(pulse && !cities.some(myTown))} interactive={false} />}
        {shape && shape.length >= 3 && <Polygon positions={shape} pathOptions={{ color: '#60a5fa', weight: 2, fillOpacity: 0.15 }} />}
        {trace.length > 1 && <Polyline positions={trace} pathOptions={{ color: '#60a5fa', weight: 3, dashArray: '6 6' }} />}
      </MapContainer>
      <p className="pointer-events-none absolute bottom-1 left-1 z-[500] m-0 rounded bg-black/70 px-2 py-0.5 text-[11px] text-gray-200">
        Glow = members · mist = people you haven't swiped through yet{night ? ' · night lights' : ''}</p>
    </div>
  );
};

export default UmiMatchLocationMap;
