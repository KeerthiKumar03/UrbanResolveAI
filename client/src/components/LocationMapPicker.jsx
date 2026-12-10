import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, CheckCircle2, Map as MapIcon, RotateCcw } from 'lucide-react';

// Custom inline SVG pin avoids Leaflet default PNG asset path issues in Vite builds
const PIN_ICON = L.divIcon({
  className: 'urbanresolve-map-pin',
  html: `<div style="width:28px;height:28px;border-radius:9999px;background:#10b981;border:3px solid #ffffff;box-shadow:0 4px 12px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#022c22;"></div></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14]
});

// Neutral overview center used ONLY for blank map viewport panning before any pin is selected
const NEUTRAL_VIEW_CENTER = [20.5937, 78.9629];

export default function LocationMapPicker({
  coordinates,
  locationSource,
  confirmed,
  onSelectCoordinates,
  onClearCoordinates,
  onConfirmLocation
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const onSelectRef = useRef(onSelectCoordinates);
  onSelectRef.current = onSelectCoordinates;

  const hasCoords =
    coordinates &&
    typeof coordinates.lat === 'number' &&
    typeof coordinates.lng === 'number';

  const [showManualMap, setShowManualMap] = useState(false);
  const mapVisible = hasCoords || showManualMap;

  // Initialize / teardown Leaflet map instance when mapVisible changes
  useEffect(() => {
    if (!mapVisible || !mapContainerRef.current) {
      return undefined;
    }

    const initialCenter = hasCoords ? [coordinates.lat, coordinates.lng] : NEUTRAL_VIEW_CENTER;
    const initialZoom = hasCoords ? 16 : 5;

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: true
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(map);

    map.on('click', (e) => {
      const lat = parseFloat(e.latlng.lat.toFixed(6));
      const lng = parseFloat(e.latlng.lng.toFixed(6));
      onSelectRef.current({ lat, lng });
    });

    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
  }, [mapVisible]);

  // Synchronize marker & map view when coordinates update
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (hasCoords) {
      const latLng = [coordinates.lat, coordinates.lng];
      if (!markerRef.current) {
        const marker = L.marker(latLng, { icon: PIN_ICON, draggable: true }).addTo(map);
        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          onSelectRef.current({
            lat: parseFloat(pos.lat.toFixed(6)),
            lng: parseFloat(pos.lng.toFixed(6))
          });
        });
        markerRef.current = marker;
      } else {
        markerRef.current.setLatLng(latLng);
      }
      map.setView(latLng, Math.max(map.getZoom(), 15), { animate: true });
    } else if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }
  }, [hasCoords, coordinates?.lat, coordinates?.lng, mapVisible]);

  const sourceLabel =
    locationSource === 'gps'
      ? 'GPS Captured'
      : locationSource === 'map'
        ? 'Map Pin Adjusted'
        : 'Manual Address Only';

  return (
    <div className="space-y-3">
      {/* Map Visibility Toggle when no GPS coordinates yet */}
      {!hasCoords && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs">
          <span className="text-slate-400">
            No GPS coordinates captured. You can enter an address manually or pick a spot on the map.
          </span>
          <button
            type="button"
            onClick={() => setShowManualMap((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 cursor-pointer whitespace-nowrap"
          >
            <MapIcon className="w-3.5 h-3.5" />
            <span>{showManualMap ? 'Hide Map Picker' : 'Pick Location on Map'}</span>
          </button>
        </div>
      )}

      {/* Interactive Map Container */}
      {mapVisible && (
        <div className="rounded-2xl overflow-hidden border border-slate-700 bg-slate-950 space-y-0">
          <div
            ref={mapContainerRef}
            className="w-full h-64 z-0"
            aria-label="Interactive issue location map"
          />

          <div className="p-3.5 bg-slate-950 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border ${
                    locationSource === 'gps'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : locationSource === 'map'
                        ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                        : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  {sourceLabel}
                </span>

                {hasCoords ? (
                  <span className="font-mono text-slate-200 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      {coordinates.lat.toFixed(6)}, {coordinates.lng.toFixed(6)}
                    </span>
                  </span>
                ) : (
                  <span className="text-slate-400">
                    Click anywhere on the map to drop a location pin.
                  </span>
                )}
              </div>

              {hasCoords && (
                <p className="text-[11px] text-slate-400">
                  Drag the pin or click the map to correct the exact location.
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 self-end sm:self-center">
              {hasCoords && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onClearCoordinates();
                      setShowManualMap(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer"
                    title="Clear coordinates and use manual address only"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Clear Pin</span>
                  </button>

                  <button
                    type="button"
                    onClick={onConfirmLocation}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                      confirmed
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white border-transparent'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{confirmed ? 'Location Confirmed' : 'Confirm Location'}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
