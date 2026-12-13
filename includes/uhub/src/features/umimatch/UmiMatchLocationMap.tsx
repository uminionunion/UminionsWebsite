// UmiMatch#22 city map (Quest 62, 2026-12-12; README section 17). Loads only when "Choose on map" is opened.
// Old version (out of date, before 13.040): saved only the city name, so the green pin never showed and distance couldn't work;
// pin pictures came from unpkg / raw.githubusercontent / cdnjs; other members were red pins at their own (exact) spot.
// Now: the click is turned into a town name (OpenStreetMap Nominatim) and handed back with the clicked spot; the SERVER rounds
// that spot to ~1.7 miles before saving. Pins are drawn with plain CSS (nothing loaded from other sites except the map tiles
// and the town-name lookup, both OpenStreetMap). Other members show only as one circle per city with how many are there.
import React, { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { umiApi } from './umimatch-shared';

export interface PickedPlace { city: string; lat: number; lng: number }
interface CityMarker { city: string; lat: number; lng: number; count: number }

const myPin = L.divIcon({
  className: 'uhub-umimatch-pin',
  html: '<div style="width:18px;height:18px;border-radius:50%;background:#16a34a;border:3px solid #fff;box-shadow:0 0 6px rgba(0,0,0,.6)"></div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const cityPin = (count: number) => L.divIcon({
  className: 'uhub-umimatch-pin',
  html: `<div style="min-width:26px;height:26px;padding:0 6px;border-radius:13px;background:#dc2626;color:#fff;font:bold 12px/26px sans-serif;text-align:center;border:2px solid #fff;box-shadow:0 0 6px rgba(0,0,0,.6)">${count}</div>`,
  iconSize: [26, 26],
  iconAnchor: [13, 13],
});

const ClickToPick = ({ onPick }: { onPick: (lat: number, lng: number) => void }) => {
  useMapEvents({ click: event => onPick(event.latlng.lat, event.latlng.lng) });
  return null;
};

const UmiMatchLocationMap = ({ saved, onPicked }: { saved: { lat: number; lng: number } | null; onPicked: (place: PickedPlace | null, status: string) => void }) => {
  const [cities, setCities] = useState<CityMarker[]>([]);
  const [picked, setPicked] = useState<{ lat: number; lng: number } | null>(saved);

  useEffect(() => {
    umiApi<{ markers: CityMarker[] }>('all-markers').then(data => setCities(data.markers || [])).catch(() => setCities([]));
  }, []);

  const pick = async (lat: number, lng: number) => {
    setPicked({ lat, lng });
    onPicked(null, 'Looking up the town…');
    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&lat=${lat.toFixed(4)}&lon=${lng.toFixed(4)}`);
      const data = await response.json();
      const a = data?.address || {};
      const town = a.city || a.town || a.village || a.hamlet || a.municipality || a.county || '';
      const region = a.state || a.country || '';
      if (!town && !region) throw new Error('no town');
      onPicked({ city: [town, region].filter(Boolean).join(', ').slice(0, 120), lat, lng }, '');
    } catch {
      onPicked(null, 'Could not find a town there. Please click a little closer to a town.');
    }
  };

  const center = useMemo<[number, number]>(() => (saved ? [saved.lat, saved.lng] : [39.8283, -98.5795]), [saved]);

  return (
    <MapContainer center={center} zoom={saved ? 9 : 4} style={{ height: '100%', width: '100%' }}>
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
      <ClickToPick onPick={pick} />
      {cities.map(city => (
        <Marker key={`${city.city}-${city.lat}-${city.lng}`} position={[city.lat, city.lng]} icon={cityPin(city.count)} interactive>
          <Tooltip>{city.city}: {city.count} {city.count === 1 ? 'member' : 'members'}</Tooltip>
        </Marker>
      ))}
      {picked && <Marker position={[picked.lat, picked.lng]} icon={myPin} />}
    </MapContainer>
  );
};

export default UmiMatchLocationMap;
