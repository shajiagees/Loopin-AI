import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { LocateFixed, Radio } from 'lucide-react';
import type { BusRoute, BusStopTiming } from '../types';

interface BusRouteMapProps {
  route: BusRoute;
  selectedStop: string;
  onSelectStop: (stopName: string) => void;
}

export function deriveStopTimings(route: BusRoute): BusStopTiming[] {
  if (route.stopTimings && route.stopTimings.length > 0) {
    return route.stopTimings;
  }
  const baseLat = route.lat ?? 12.8855;
  const baseLng = route.lng ?? 80.021;
  const baseTime = route.departureTime || route.scheduleTimes[0] || '08:00';
  const [hh, mm] = baseTime.split(':').map((n) => Number(n) || 0);

  return route.stops.map((name, idx) => {
    const mins = hh * 60 + mm + idx * 6;
    const h = String(Math.floor(mins / 60) % 24).padStart(2, '0');
    const m = String(mins % 60).padStart(2, '0');
    return {
      name,
      time: `${h}:${m}`,
      lat: Number((baseLat + (idx - 1) * 0.004).toFixed(5)),
      lng: Number((baseLng + (idx - 1) * 0.0045).toFixed(5)),
    };
  });
}

export const BusRouteMap: React.FC<BusRouteMapProps> = ({
  route,
  selectedStop,
  onSelectStop,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [userGps, setUserGps] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'tracking' | 'unavailable'>('idle');

  const stopTimings = useMemo(() => deriveStopTimings(route), [route]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [route.lat ?? 12.8855, route.lng ?? 80.021],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const coords: L.LatLngExpression[] = stopTimings.map((s) => [s.lat, s.lng]);

    if (coords.length >= 2) {
      L.polyline(coords, {
        color: route.status === 'on_time' ? '#4f46e5' : '#d97706',
        weight: 4,
        opacity: 0.85,
        dashArray: route.status === 'rerouted' ? '8, 6' : undefined,
      }).addTo(group);
    }

    stopTimings.forEach((stop, idx) => {
      const isSelected = stop.name === selectedStop;
      const marker = L.circleMarker([stop.lat, stop.lng], {
        radius: isSelected ? 8 : 6,
        color: isSelected ? '#1e1b4b' : '#4f46e5',
        weight: isSelected ? 3 : 2,
        fillColor: isSelected ? '#4f46e5' : '#ffffff',
        fillOpacity: 1,
      }).addTo(group);

      marker.bindPopup(
        `<div style="font-family:sans-serif;font-size:12px;line-height:1.4">
          <strong>${idx + 1}. ${stop.name}</strong><br/>
          Scheduled: <span style="font-family:monospace">${stop.time}</span><br/>
          Route ${route.routeNumber}
        </div>`
      );
      marker.on('click', () => onSelectStop(stop.name));
      if (isSelected) {
        marker.openPopup();
      }
    });

    const busLat = route.lat ?? stopTimings[Math.min(1, stopTimings.length - 1)]?.lat ?? 12.8855;
    const busLng = route.lng ?? stopTimings[Math.min(1, stopTimings.length - 1)]?.lng ?? 80.021;

    const busIcon = L.divIcon({
      className: 'loopin-bus-marker',
      html: `<div style="background:#4f46e5;color:#fff;font-weight:700;font-size:11px;padding:4px 8px;border-radius:8px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);white-space:nowrap;">Bus ${route.routeNumber}</div>`,
      iconSize: [64, 26],
      iconAnchor: [32, 13],
    });

    const busMarker = L.marker([busLat, busLng], { icon: busIcon }).addTo(group);
    const trackingLabel =
      route.isSimulated || route.gpsTrackingMode !== 'device_gps'
        ? 'SIMULATED TRACKING (DEMO)'
        : 'LIVE GPS TRACKING';

    busMarker.bindPopup(
      `<div style="font-family:sans-serif;font-size:12px;line-height:1.4">
        <strong>Route ${route.routeNumber} — ${route.name}</strong><br/>
        <span>${trackingLabel}</span><br/>
        <span>Status: ${route.status.replace('_', ' ')} · ETA ${route.nextArrivalMinutes} min</span><br/>
        <span>${route.currentLocationLabel}</span>
      </div>`
    );

    if (userGps) {
      const gpsMarker = L.circleMarker([userGps.lat, userGps.lng], {
        radius: 7,
        color: '#059669',
        weight: 2,
        fillColor: '#10b981',
        fillOpacity: 0.9,
      }).addTo(group);
      gpsMarker.bindPopup('Your Device Live GPS Location');
    }

    if (coords.length >= 2) {
      const bounds = L.latLngBounds(coords);
      if (userGps) bounds.extend([userGps.lat, userGps.lng]);
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
    } else {
      map.setView([busLat, busLng], 14);
    }
  }, [route, stopTimings, selectedStop, userGps, onSelectStop]);

  function enableDeviceGps() {
    if (!navigator.geolocation) {
      setGpsStatus('unavailable');
      return;
    }
    setGpsStatus('tracking');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserGps({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        setGpsStatus('unavailable');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <Radio className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          <span className="font-medium">
            OpenStreetMap Route View ·{' '}
            {route.isSimulated || route.gpsTrackingMode !== 'device_gps'
              ? 'SIMULATED TRACKING (DEMO)'
              : 'LIVE DEVICE GPS'}
          </span>
        </div>
        <button
          type="button"
          onClick={enableDeviceGps}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 rounded-md transition-colors"
        >
          <LocateFixed className="w-3.5 h-3.5" />
          {gpsStatus === 'tracking' && userGps
            ? 'GPS Active'
            : gpsStatus === 'unavailable'
            ? 'GPS Unavailable (Simulated)'
            : 'Locate Me (Real GPS)'}
        </button>
      </div>

      <div
        ref={containerRef}
        className="w-full h-72 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden z-0"
      />
    </div>
  );
};
