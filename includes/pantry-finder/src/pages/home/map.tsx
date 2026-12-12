
import * as React from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import { Pantry, Politician, Candidate } from './types';
import L from 'leaflet';
import { buttonVariants } from '@/components/ui/button';
import { getIconForPantry, getRandomIcon, getIconForPolitician, getIconForCandidate } from './marker-icons';

interface PantryMapProps {
  pantries: Pantry[];
  politicians?: Politician[];
  candidates?: Candidate[];
  onViewDetails: (pantry: Pantry) => void;
  isPreview?: boolean;
}

export function PantryMap({ pantries = [], politicians = [], candidates = [], onViewDetails, isPreview = false }: PantryMapProps) {
  const mapRef = React.useRef<L.Map>(null);
  
  React.useEffect(() => {
    // DEBUG NOTE: re-enable only when debugging map marker density.
    // const senators = politicians.filter(p => p.office === 'Senate');
    // const stateCount: { [key: string]: number } = {};
    // senators.forEach(s => {
    //   stateCount[s.state] = (stateCount[s.state] || 0) + 1;
    // });
    // console.log('Map - Senators per state:', stateCount);
  }, [politicians]);



  React.useEffect(() => {
    if (!mapRef.current) return;

    const resizeMap = () => {
      mapRef.current?.invalidateSize();
    };

    resizeMap();
    const timeoutId = window.setTimeout(resizeMap, 120);
    const observer = new ResizeObserver(() => resizeMap());
    const container = mapRef.current.getContainer?.();
    if (container) observer.observe(container);

    return () => {
      window.clearTimeout(timeoutId);
      observer.disconnect();
    };
  }, [pantries.length, politicians.length, candidates.length]);

  return (
    <MapContainer
      ref={mapRef}
      center={[39.8283, -98.5795]}
      zoom={isPreview ? 3 : 4}
      scrollWheelZoom={!isPreview}
      className="h-full w-full z-0"
      zoomControl={!isPreview}
      attributionControl={!isPreview}
      dragging={!isPreview}
      doubleClickZoom={!isPreview}
      touchZoom={!isPreview}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <PantryMarkersLayer pantries={pantries} onViewDetails={onViewDetails} isPreview={isPreview} />
      {!isPreview && politicians.map(politician => {
        let { lat, lng } = politician;
        // Add a small jitter to senator positions to avoid overlap
        if (politician.office === 'Senate') {
            lat += (Math.random() - 0.5) * 0.2;
            lng += (Math.random() - 0.5) * 0.2;
        }
        
        return (
          <Marker
            key={`politician-${politician.id}`}
            position={[lat, lng]}
            icon={getIconForPolitician(politician)}
          >
            <Popup>
              <div className="font-sans p-2 rounded-md">
                <h3 className="font-bold text-base mb-1">{politician.name}</h3>
                <p className="text-sm m-0">{politician.office} for {politician.state}{politician.district ? `-${politician.district}` : ''}</p>
                <p className="text-xs text-muted-foreground m-0">In office until: {politician.term_end_date}</p>
              </div>
            </Popup>
          </Marker>
        );
      })}
      {!isPreview && candidates.filter(candidate => candidate.show_on_map !== 0).map(candidate => (
        <Marker
          key={`candidate-${candidate.id}`}
          position={[candidate.lat, candidate.lng]}
          icon={getIconForCandidate(candidate)}
        >
          <Popup>
            <div className="font-sans p-2 rounded-md">
              <h3 className="font-bold text-base mb-1">{candidate.name}</h3>
              <p className="text-sm m-0">Running for {candidate.office}</p>
              <p className="text-sm m-0">{candidate.state}{candidate.district ? `-${candidate.district}` : ''}</p>
              <a href="https://uminion.com" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline text-sm">
                Website
              </a>
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}

// Final lag batch (2026-12-12): every pantry pin is painted onto ONE canvas, so picking USA (2,538), Mexico (2,175),
// Canada (990) or a state shows every pin at once. Same pin pictures (with shadow) and the same click behavior as
// before: the pin changes color and its details box with "View Details" opens inside the map (not a browser popup).
// Each details box is built only when its pin is clicked.
// Out of date: one React <Marker> + <Popup> per pantry (two picture elements per pin), added 50 at a time.
const pinImages = new Map<string, HTMLImageElement>();
const waitingRenderers = new Set<L.Canvas>();
function pinImage(url: string): HTMLImageElement {
  let image = pinImages.get(url);
  if (!image) {
    image = new Image();
    image.onload = () => waitingRenderers.forEach(renderer => (renderer as unknown as { _redraw: () => void })._redraw());
    image.src = url;
    pinImages.set(url, image);
  }
  return image;
}

type CanvasPinOptions = L.CircleMarkerOptions & { pinIcon: L.Icon };
const CanvasPin = L.CircleMarker.extend({
  setPinIcon(this: L.CircleMarker & { options: CanvasPinOptions }, icon: L.Icon) {
    this.options.pinIcon = icon;
    this.redraw();
  },
  _updateBounds(this: { _point: L.Point; _pxBounds: L.Bounds }) {
    const p = this._point;
    this._pxBounds = L.bounds([p.x - 13, p.y - 42], [p.x + 30, p.y + 1]);
  },
  _containsPoint(this: { _point: L.Point }, point: L.Point) {
    const p = this._point;
    return point.x >= p.x - 12 && point.x <= p.x + 13 && point.y >= p.y - 41 && point.y <= p.y;
  },
  _updatePath(this: { _point: L.Point; _renderer: L.Canvas & { _ctx: CanvasRenderingContext2D }; options: CanvasPinOptions }) {
    const { iconUrl, shadowUrl } = this.options.pinIcon.options;
    const ctx = this._renderer._ctx;
    const p = this._point;
    if (shadowUrl) { const shadow = pinImage(shadowUrl); if (shadow.complete && shadow.naturalWidth) ctx.drawImage(shadow, p.x - 12, p.y - 41, 41, 41); }
    if (iconUrl) { const pin = pinImage(iconUrl); if (pin.complete && pin.naturalWidth) ctx.drawImage(pin, p.x - 12, p.y - 41, 25, 41); }
  },
}) as unknown as new (latlng: L.LatLngExpression, options: CanvasPinOptions) => L.CircleMarker & { setPinIcon: (icon: L.Icon) => void };

function PantryMarkersLayer({ pantries, onViewDetails, isPreview }: { pantries: Pantry[]; onViewDetails: (pantry: Pantry) => void; isPreview: boolean }) {
  const map = useMap();
  const layerRef = React.useRef<L.LayerGroup | null>(null);
  const rendererRef = React.useRef<L.Canvas | null>(null);
  const onViewDetailsRef = React.useRef(onViewDetails);
  onViewDetailsRef.current = onViewDetails;

  React.useEffect(() => {
    const renderer = L.canvas({ padding: 0.5 });
    rendererRef.current = renderer;
    waitingRenderers.add(renderer);
    const layer = L.layerGroup();
    layerRef.current = layer;
    layer.addTo(map);
    return () => { layer.remove(); waitingRenderers.delete(renderer); renderer.remove(); layerRef.current = null; rendererRef.current = null; };
  }, [map]);

  React.useEffect(() => {
    const layer = layerRef.current;
    const renderer = rendererRef.current;
    if (!layer || !renderer) return;
    layer.clearLayers();
    layer.remove();
    pantries.forEach(pantry => {
      const pin = new CanvasPin([pantry.lat, pantry.lng], { renderer, radius: 20, stroke: false, fill: false, interactive: !isPreview, pinIcon: getIconForPantry(pantry) });
      if (!isPreview) {
        pin.on('click', () => pin.setPinIcon(getRandomIcon(pantry.type)));
        pin.bindPopup(() => buildPantryDetails(pantry, () => onViewDetailsRef.current(pantry)), { offset: L.point(1, -27) });
      }
      layer.addLayer(pin);
    });
    layer.addTo(map);
    map.getContainer().dataset.pantryPins = String(pantries.length); // lets lag tests see when the pins are drawn
  }, [map, pantries, isPreview]);

  return null;
}

function buildPantryDetails(pantry: Pantry, onView: () => void): HTMLElement {
  const box = document.createElement('div');
  box.className = 'font-sans p-2 rounded-md';
  const title = document.createElement('h3');
  title.className = 'font-bold text-base mb-1';
  title.textContent = pantry.name;
  const address = document.createElement('p');
  address.className = 'text-sm text-muted-foreground m-0';
  address.textContent = pantry.address;
  const notes = document.createElement('p');
  notes.className = 'text-sm mt-2 m-0';
  notes.textContent = pantry.notes;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${buttonVariants({ size: 'sm' })} mt-2 w-full`;
  button.textContent = 'View Details';
  button.addEventListener('click', onView);
  box.append(title, address, notes, button);
  return box;
}
