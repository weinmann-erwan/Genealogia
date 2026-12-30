import L from 'leaflet';
import { Minus, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import type { Person, Union } from '../types/genealogy';
import { getDisplayName } from '../utils/formatters';
import {
  extractCityAndRegion,
  haversineKm,
  normalizePlaceKey,
} from '../utils/placeAggregation';

interface NarrativeMiniMapProps {
  title?: string;
  caption?: string;
  personIds: string[];
  people: Person[];
  unions: Union[];
  showTrajectory?: boolean;
}

interface MiniCluster {
  key: string;
  city: string;
  lat: number;
  lng: number;
  names: string[];
  minYear?: number;
  maxYear?: number;
}

function buildMiniArc(
  start: [number, number],
  end: [number, number],
  segments = 24
): [number, number][] {
  const [lat1, lng1] = start;
  const [lat2, lng2] = end;
  const midLat = (lat1 + lat2) / 2;
  const midLng = (lng1 + lng2) / 2;
  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  const distance = Math.hypot(dLat, dLng);
  const curveFactor = Math.min(0.28, Math.max(0.11, distance * 0.03));
  const controlLat = midLat - dLng * curveFactor;
  const controlLng = midLng + dLat * curveFactor;

  const pts: [number, number][] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const inv = 1 - t;
    pts.push([
      inv * inv * lat1 + 2 * inv * t * controlLat + t * t * lat2,
      inv * inv * lng1 + 2 * inv * t * controlLng + t * t * lng2,
    ]);
  }
  return pts;
}

export function NarrativeMiniMap({
  title,
  caption,
  personIds,
  people,
  unions,
  showTrajectory = true,
}: NarrativeMiniMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const arcsRef = useRef<L.LayerGroup | null>(null);

  const { clusters, arcs } = useMemo(() => {
    const allowed = new Set(personIds);
    const locatedPeople = people.filter(
      (p) =>
        allowed.has(p.id) &&
        typeof p.birthLat === 'number' &&
        typeof p.birthLng === 'number'
    );

    const list: (MiniCluster & { _keys: Set<string> })[] = [];
    const anchorByPerson = new Map<string, MiniCluster>();

    for (const person of locatedPeople) {
      const lat = person.birthLat!;
      const lng = person.birthLng!;
      const rawPlace = person.birthPlace?.trim() || `${lat.toFixed(2)}, ${lng.toFixed(2)}`;
      const key = normalizePlaceKey(rawPlace) || `${lat.toFixed(2)},${lng.toFixed(2)}`;

      let target = list.find(
        (c) => c._keys.has(key) || haversineKm(c.lat, c.lng, lat, lng) < 3
      );
      if (!target) {
        const parsed = extractCityAndRegion(rawPlace);
        target = {
          key,
          city: parsed.city || rawPlace,
          lat,
          lng,
          names: [],
          minYear: undefined,
          maxYear: undefined,
          _keys: new Set([key]),
        };
        list.push(target);
      } else {
        target._keys.add(key);
      }
      target.names.push(getDisplayName(person, false));
      if (typeof person.birthYear === 'number') {
        target.minYear =
          target.minYear === undefined ? person.birthYear : Math.min(target.minYear, person.birthYear);
        target.maxYear =
          target.maxYear === undefined ? person.birthYear : Math.max(target.maxYear, person.birthYear);
      }
      anchorByPerson.set(person.id, target);
    }

    const builtArcs: { id: string; from: [number, number]; to: [number, number]; label: string }[] = [];
    const seenArcs = new Set<string>();

    if (showTrajectory) {
      for (const union of unions) {
        const parentIds = [union.partner1Id, union.partner2Id].filter(
          (id): id is string => Boolean(id)
        );
        for (const pid of parentIds) {
          const pAnchor = anchorByPerson.get(pid);
          if (!pAnchor) continue;
          for (const cid of union.childrenIds) {
            const cAnchor = anchorByPerson.get(cid);
            if (!cAnchor || cAnchor.key === pAnchor.key) continue;
            if (haversineKm(pAnchor.lat, pAnchor.lng, cAnchor.lat, cAnchor.lng) < 15) continue;
            const arcId = `${pAnchor.key}->${cAnchor.key}`;
            if (seenArcs.has(arcId)) continue;
            seenArcs.add(arcId);
            builtArcs.push({
              id: arcId,
              from: [pAnchor.lat, pAnchor.lng],
              to: [cAnchor.lat, cAnchor.lng],
              label: `${pAnchor.city} → ${cAnchor.city}`,
            });
          }
        }
      }
    }

    return {
      clusters: list.map(({ _keys, ...rest }) => {
        void _keys;
        return rest;
      }),
      arcs: builtArcs,
    };
  }, [personIds, people, unions, showTrajectory]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [48.5, 6.2],
      zoom: 6,
      zoomControl: false,
      scrollWheelZoom: false,
      attributionControl: false,
    });

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 16,
        className: 'lignees-map-tiles-museum',
      }
    ).addTo(map);

    L.tileLayer(
      'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 16,
        className: 'lignees-map-tiles-museum',
      }
    ).addTo(map);

    arcsRef.current = L.layerGroup().addTo(map);
    markersRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      arcsRef.current = null;
      markersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const markers = markersRef.current;
    const arcsLayer = arcsRef.current;
    if (!map || !markers || !arcsLayer) return;

    markers.clearLayers();
    arcsLayer.clearLayers();

    for (const arc of arcs) {
      L.polyline(buildMiniArc(arc.from, arc.to), {
        color: '#B08D57',
        weight: 2,
        opacity: 0.78,
        lineCap: 'round',
      })
        .bindTooltip(arc.label, { sticky: true, className: 'lignees-museum-tooltip' })
        .addTo(arcsLayer);
    }

    clusters.forEach((cluster) => {
      const size = Math.min(34, Math.max(24, 22 + cluster.names.length * 3));
      const icon = L.divIcon({
        className: 'lignees-museum-marker-root',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: `<div class="lignees-museum-marker" style="
          width:${size}px;
          height:${size}px;
          border-radius:9999px;
          display:flex;
          align-items:center;
          justify-content:center;
          background:#1C1B19;
          color:#FAF8F4;
          font-family:'Inter', sans-serif;
          font-size:11px;
          font-weight:600;
          border:2px solid #FFFEFB;
          box-shadow:0 4px 12px rgba(28, 27, 25, 0.25);
        ">${cluster.names.length}</div>`,
      });

      const years =
        cluster.minYear !== undefined && cluster.maxYear !== undefined
          ? cluster.minYear === cluster.maxYear
            ? ` · ${cluster.minYear}`
            : ` · ${cluster.minYear}–${cluster.maxYear}`
          : '';

      L.marker([cluster.lat, cluster.lng], { icon })
        .bindTooltip(`${cluster.city}${years}`, {
          direction: 'top',
          offset: [0, -size / 2 - 4],
          className: 'lignees-museum-tooltip',
          opacity: 1,
        })
        .addTo(markers);
    });

    if (clusters.length === 1) {
      map.setView([clusters[0].lat, clusters[0].lng], 8, { animate: false });
    } else if (clusters.length > 1) {
      const bounds = L.latLngBounds(clusters.map((c) => [c.lat, c.lng] as [number, number]));
      map.fitBounds(bounds.pad(0.28), { maxZoom: 10, animate: false });
    }
  }, [clusters, arcs]);

  if (clusters.length === 0) return null;

  return (
    <figure className="narrative-block my-10 w-full sm:-mx-6 sm:w-[calc(100%+3rem)]">
      {title && (
        <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">
          {title}
        </p>
      )}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-[#EFEAE0] shadow-[var(--shadow-card)]">
        <div ref={containerRef} style={{ height: '260px' }} className="w-full z-0" />
        <div className="no-print absolute bottom-2.5 right-2.5 z-[300] flex items-center gap-0.5 rounded-full border border-border bg-card/90 p-0.5 shadow-xs backdrop-blur-sm">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            aria-label="Dézoomer la carte"
            className="flex h-6 w-6 items-center justify-center rounded-full text-ink hover:bg-paper"
          >
            <Minus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            aria-label="Zoomer la carte"
            className="flex h-6 w-6 items-center justify-center rounded-full text-ink hover:bg-paper"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>
      {caption && (
        <figcaption className="mt-2.5 text-center font-sans text-[12px] leading-relaxed text-muted">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
