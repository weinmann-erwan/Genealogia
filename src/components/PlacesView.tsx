import L from 'leaflet';
import {
  Compass,
  Loader2,
  MapPin,
  Minus,
  Plus,
  Route,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MediaItem, Person, Union } from '../types/genealogy';
import { geocodeMissingPlaces, type GeocodeProgress } from '../utils/geocoding';
import {
  aggregatePlaces,
  findBestMatchingPlace,
  normalizePlaceKey,
  type LineageFilter,
} from '../utils/placeAggregation';
import { PlaceDrawer } from './PlaceDrawer';

interface PlacesViewProps {
  people: Person[];
  unions: Union[];
  media: MediaItem[];
  focusPersonId: string | null;
  requestedPlace: { label: string; nonce: number } | null;
  personDrawerOpen: boolean;
  onSelectPerson: (personId: string) => void;
  onOpenArtifact: (item: MediaItem, orderedList: MediaItem[]) => void;
  onBatchUpdateCoords: (updates: { id: string; lat: number; lng: number }[]) => Promise<void>;
  onPlaceDrawerOpenChange?: (isOpen: boolean) => void;
}

function buildCurvedArc(
  start: [number, number],
  end: [number, number],
  segments = 32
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

  const points: [number, number][] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const inv = 1 - t;
    const lat = inv * inv * lat1 + 2 * inv * t * controlLat + t * t * lat2;
    const lng = inv * inv * lng1 + 2 * inv * t * controlLng + t * t * lng2;
    points.push([lat, lng]);
  }
  return points;
}

function buildArrowChevron(
  points: [number, number][],
  ratio = 0.62
): [number, number][] | null {
  if (points.length < 4) return null;
  const idx = Math.min(points.length - 2, Math.max(2, Math.floor(points.length * ratio)));
  const prev = points[idx - 1];
  const tip = points[idx];
  const dLat = tip[0] - prev[0];
  const dLng = tip[1] - prev[1];
  const len = Math.hypot(dLat, dLng);
  if (len === 0) return null;

  const ux = dLng / len;
  const uy = dLat / len;
  const arrowSize = Math.min(0.32, Math.max(0.06, Math.hypot(points[points.length - 1][0] - points[0][0], points[points.length - 1][1] - points[0][1]) * 0.045));
  const wing = arrowSize * 0.52;

  const left: [number, number] = [
    tip[0] - uy * arrowSize - ux * wing,
    tip[1] - ux * arrowSize + uy * wing,
  ];
  const right: [number, number] = [
    tip[0] - uy * arrowSize + ux * wing,
    tip[1] - ux * arrowSize - uy * wing,
  ];
  return [left, tip, right];
}

function getMarkerSize(count: number): number {
  return Math.round(Math.min(42, Math.max(26, 24 + Math.sqrt(count) * 4.2)));
}

export function PlacesView({
  people,
  unions,
  media,
  focusPersonId,
  requestedPlace,
  personDrawerOpen,
  onSelectPerson,
  onOpenArtifact,
  onBatchUpdateCoords,
  onPlaceDrawerOpenChange,
}: PlacesViewProps) {
  const currentYear = new Date().getFullYear();

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const arcsLayerRef = useRef<L.LayerGroup | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const hasAutoFittedRef = useRef(false);
  const lastHandledNonceRef = useRef<number | null>(null);

  const [selectedPlaceKey, setSelectedPlaceKey] = useState<string | null>(null);
  const [lineageFilter, setLineageFilter] = useState<LineageFilter>('all');
  const [showTrajectories, setShowTrajectories] = useState(true);
  const [maxYearFilter, setMaxYearFilter] = useState<number | null>(null);
  const [isPeriodOpen, setIsPeriodOpen] = useState(false);
  const [extraCoords, setExtraCoords] = useState<Map<string, { lat: number; lng: number }>>(
    () => new Map()
  );
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [geocodeProgress, setGeocodeProgress] = useState<GeocodeProgress | null>(null);

  const aggregated = useMemo(
    () =>
      aggregatePlaces({
        people,
        unions,
        media,
        focusPersonId,
        lineageFilter,
        maxYear: maxYearFilter,
        extraCoords,
      }),
    [people, unions, media, focusPersonId, lineageFilter, maxYearFilter, extraCoords]
  );

  const selectedPlace = useMemo(() => {
    if (!selectedPlaceKey) return null;
    return aggregated.places.find((pl) => pl.key === selectedPlaceKey) ?? null;
  }, [aggregated.places, selectedPlaceKey]);

  // Ferme le tiroir de ville si la personne drawer s'ouvre
  useEffect(() => {
    if (personDrawerOpen && selectedPlaceKey) {
      setSelectedPlaceKey(null);
    }
  }, [personDrawerOpen, selectedPlaceKey]);

  useEffect(() => {
    onPlaceDrawerOpenChange?.(Boolean(selectedPlace));
  }, [selectedPlace, onPlaceDrawerOpenChange]);

  // Initialisation directe de Leaflet (sans react-leaflet)
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [46.603354, 2.5],
      zoom: 6,
      zoomControl: false,
      minZoom: 2,
      maxZoom: 16,
    });

    // Tuiles Esri World Light Gray sans clé API, adoucies ton papier chaud
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      {
        attribution:
          'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ | &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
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

    arcsLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    map.on('click', () => {
      setSelectedPlaceKey(null);
    });

    return () => {
      abortControllerRef.current?.abort();
      map.remove();
      mapRef.current = null;
      arcsLayerRef.current = null;
      markersLayerRef.current = null;
      hasAutoFittedRef.current = false;
    };
  }, []);

  // Recentrage fluide légèrement décalé à gauche pour laisser respirer le tiroir droit
  const focusPlaceOnMap = useCallback((lat: number, lng: number, zoomFloor = 8) => {
    const map = mapRef.current;
    if (!map) return;
    const targetZoom = Math.max(map.getZoom(), zoomFloor);
    const point = map.project([lat, lng], targetZoom);
    const isDesktop = window.innerWidth >= 768;
    const shifted = isDesktop ? L.point(point.x + 190, point.y) : point;
    const targetLatLng = map.unproject(shifted, targetZoom);
    map.flyTo(targetLatLng, targetZoom, { duration: 0.55 });
  }, []);

  // Fit bounds global
  const handleFitBounds = useCallback(() => {
    const map = mapRef.current;
    if (!map || aggregated.places.length === 0) return;

    if (aggregated.places.length === 1) {
      map.flyTo([aggregated.places[0].lat, aggregated.places[0].lng], 9, { duration: 0.5 });
      return;
    }

    const bounds = L.latLngBounds(
      aggregated.places.map((pl) => [pl.lat, pl.lng] as [number, number])
    );
    map.fitBounds(bounds.pad(0.24), { maxZoom: 11, animate: true });
  }, [aggregated.places]);

  useEffect(() => {
    if (hasAutoFittedRef.current || aggregated.places.length === 0) return;
    if (requestedPlace && requestedPlace.nonce !== lastHandledNonceRef.current) {
      hasAutoFittedRef.current = true;
      return;
    }
    hasAutoFittedRef.current = true;
    handleFitBounds();
  }, [aggregated.places, handleFitBounds, requestedPlace]);

  // Connexion depuis la palette ⌘K
  useEffect(() => {
    if (!requestedPlace || requestedPlace.nonce === lastHandledNonceRef.current) return;
    if (aggregated.places.length === 0) return;

    const match = findBestMatchingPlace(aggregated.places, requestedPlace.label);
    lastHandledNonceRef.current = requestedPlace.nonce;
    if (match) {
      setSelectedPlaceKey(match.key);
      focusPlaceOnMap(match.lat, match.lng, 9);
    }
  }, [requestedPlace, aggregated.places, focusPlaceOnMap]);

  // Rendu des courbes de migration et des marqueurs circulaires noirs numérotés
  useEffect(() => {
    const markersLayer = markersLayerRef.current;
    const arcsLayer = arcsLayerRef.current;
    if (!markersLayer || !arcsLayer) return;

    markersLayer.clearLayers();
    arcsLayer.clearLayers();

    if (showTrajectories) {
      for (const arc of aggregated.arcs) {
        const points = buildCurvedArc(arc.from, arc.to);
        const isGeneration = arc.kind === 'generation';
        const color = isGeneration ? '#B08D57' : 'rgba(28, 27, 25, 0.45)';

        L.polyline(points, {
          color,
          weight: Math.min(2.6, 1.3 + Math.log2(arc.count + 1) * 0.45),
          opacity: isGeneration ? 0.72 : 0.48,
          dashArray: isGeneration ? undefined : '4 5',
          lineCap: 'round',
        })
          .bindTooltip(`${arc.fromLabel} → ${arc.toLabel}${arc.count > 1 ? ` (${arc.count})` : ''}`, {
            sticky: true,
            className: 'lignees-museum-tooltip',
          })
          .addTo(arcsLayer);

        const chevron = buildArrowChevron(points);
        if (chevron) {
          L.polyline(chevron, {
            color,
            weight: 1.5,
            opacity: isGeneration ? 0.85 : 0.6,
            lineCap: 'round',
            lineJoin: 'round',
            interactive: false,
          }).addTo(arcsLayer);
        }
      }
    }

    for (const place of aggregated.places) {
      const size = getMarkerSize(place.counts.all);
      const isSelected = place.key === selectedPlaceKey;
      const yearText =
        place.minYear !== undefined && place.maxYear !== undefined
          ? place.minYear === place.maxYear
            ? String(place.minYear)
            : `${place.minYear}–${place.maxYear}`
          : '';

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
          font-size:${size >= 36 ? '12.5px' : '11px'};
          font-weight:600;
          letter-spacing:-0.01em;
          border:2px solid ${isSelected ? '#B08D57' : '#FFFEFB'};
          box-shadow:${
            isSelected
              ? '0 0 0 6px rgba(176, 141, 87, 0.28), 0 8px 20px rgba(28, 27, 25, 0.34)'
              : '0 4px 14px rgba(28, 27, 25, 0.24)'
          };
          cursor:pointer;
        ">${place.counts.all}</div>`,
      });

      const marker = L.marker([place.lat, place.lng], {
        icon,
        zIndexOffset: isSelected ? 600 : place.counts.all,
      });

      marker.bindTooltip(
        yearText ? `${place.city} · ${yearText}` : place.city,
        {
          direction: 'top',
          offset: [0, -size / 2 - 6],
          className: 'lignees-museum-tooltip',
          opacity: 1,
        }
      );

      marker.on('click', (event) => {
        L.DomEvent.stopPropagation(event);
        setSelectedPlaceKey(place.key);
        focusPlaceOnMap(place.lat, place.lng, 8);
      });

      marker.addTo(markersLayer);
    }
  }, [aggregated.places, aggregated.arcs, showTrajectories, selectedPlaceKey, focusPlaceOnMap]);

  const handleGeocodeAll = async () => {
    if (aggregated.missingPlaces.length === 0 || isGeocoding) return;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsGeocoding(true);
    setGeocodeProgress({
      completed: 0,
      total: aggregated.missingPlaces.length,
      locatedCount: 0,
      currentPlace: aggregated.missingPlaces[0].rawPlace,
    });

    try {
      const itemsToGeocode = aggregated.missingPlaces.map((entry) => ({
        id: entry.key,
        place: entry.rawPlace,
      }));
      const results = await geocodeMissingPlaces(
        itemsToGeocode,
        (progress) => setGeocodeProgress(progress),
        controller.signal
      );

      if (results.length > 0) {
        // 1. Met à jour le cache session pour tous les lieux (décès, mariages, archives)
        setExtraCoords((prev) => {
          const next = new Map(prev);
          for (const res of results) {
            next.set(res.id, { lat: res.lat, lng: res.lng });
          }
          return next;
        });

        // 2. Persiste en base Supabase les lieux de naissance correspondants
        const coordsByKey = new Map(results.map((r) => [r.id, { lat: r.lat, lng: r.lng }]));
        const personUpdates: { id: string; lat: number; lng: number }[] = [];
        for (const bp of aggregated.missingBirthPeople) {
          const key = normalizePlaceKey(bp.place);
          const hit = coordsByKey.get(key);
          if (hit) {
            personUpdates.push({ id: bp.id, lat: hit.lat, lng: hit.lng });
          }
        }
        if (personUpdates.length > 0) {
          await onBatchUpdateCoords(personUpdates);
        }
        hasAutoFittedRef.current = false;
      }
    } finally {
      setIsGeocoding(false);
      setGeocodeProgress(null);
      abortControllerRef.current = null;
    }
  };

  const progressPct =
    geocodeProgress && geocodeProgress.total > 0
      ? Math.round((geocodeProgress.completed / geocodeProgress.total) * 100)
      : 0;

  const sliderValue = maxYearFilter ?? aggregated.maxYear;
  const missingCount = aggregated.missingPlaces.length;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#EFEAE0]">
      {/* Carte plein écran */}
      <div ref={mapContainerRef} className="h-full w-full z-0" />

      {/* État de progression du géocodage */}
      {isGeocoding && geocodeProgress && (
        <div className="pointer-events-auto fixed left-1/2 top-5 z-[390] w-[320px] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-2xl border border-border bg-card/95 px-4 py-3 shadow-[var(--shadow-float)] backdrop-blur-md">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-gold" />
              Localisation ({geocodeProgress.completed}/{geocodeProgress.total})
            </span>
            <button
              type="button"
              onClick={() => abortControllerRef.current?.abort()}
              aria-label="Arrêter la localisation"
              className="rounded-full p-0.5 text-muted hover:bg-paper hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-border">
            <div
              className="h-full rounded-full bg-ink transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p className="mt-1.5 truncate text-[11px] text-muted">
            {geocodeProgress.currentPlace} · {geocodeProgress.locatedCount} trouvé(s)
          </p>
        </div>
      )}

      {/* État vide discret */}
      {aggregated.places.length === 0 && !isGeocoding && (
        <div className="pointer-events-none fixed inset-0 z-[300] flex items-center justify-center p-6">
          <div className="pointer-events-auto max-w-sm rounded-2xl border border-border bg-card/95 px-6 py-6 text-center shadow-[var(--shadow-float)] backdrop-blur-sm">
            <MapPin className="mx-auto h-6 w-6 text-gold" />
            <h3 className="mt-2.5 font-serif text-lg text-ink">Aucun lieu affiché</h3>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              {missingCount > 0
                ? 'Cliquez sur « Localiser » en bas à droite pour placer automatiquement vos villes sur la carte.'
                : 'Renseignez des lieux de naissance, de mariage ou de décès sur vos fiches.'}
            </p>
          </div>
        </div>
      )}

      {/* Popover curseur de période */}
      {isPeriodOpen && (
        <div className="pointer-events-auto fixed bottom-[68px] right-5 z-[360] w-[270px] rounded-2xl border border-border bg-card/96 p-4 shadow-[var(--shadow-panel)] backdrop-blur-md">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-ink">Événements jusqu&apos;en</span>
            <span className="font-serif text-[15px] font-medium text-ink">
              {maxYearFilter === null ? 'Toutes' : sliderValue}
            </span>
          </div>
          <input
            type="range"
            min={aggregated.minYear}
            max={Math.max(currentYear, aggregated.maxYear)}
            value={Math.min(
              Math.max(sliderValue, aggregated.minYear),
              Math.max(currentYear, aggregated.maxYear)
            )}
            onChange={(e) => setMaxYearFilter(Number.parseInt(e.target.value, 10))}
            aria-label="Filtrer par année maximale"
            className="lignees-range mt-3 w-full"
          />
          <div className="mt-2.5 flex items-center justify-between text-[11px] text-muted">
            <span>{aggregated.minYear}</span>
            {maxYearFilter !== null && (
              <button
                type="button"
                onClick={() => setMaxYearFilter(null)}
                className="font-medium text-sage hover:underline"
              >
                Tout afficher
              </button>
            )}
            <span>{Math.max(currentYear, aggregated.maxYear)}</span>
          </div>
        </div>
      )}

      {/* Barre flottante contextuelle bas droite */}
      <div className="pointer-events-auto fixed bottom-5 right-5 z-[350] flex max-w-[calc(100vw-2.5rem)] flex-wrap items-center justify-end gap-2">
        {/* Localiser les lieux manquants */}
        {missingCount > 0 && !isGeocoding && (
          <button
            type="button"
            onClick={() => void handleGeocodeAll()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-gold/40 bg-gold-soft/95 px-3.5 text-[11.5px] font-medium text-[#6D5025] shadow-[var(--shadow-float)] backdrop-blur-md transition-colors hover:bg-gold-soft"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Localiser {missingCount} lieu{missingCount > 1 ? 'x' : ''}
          </button>
        )}

        {/* Filtre de lignée */}
        {focusPersonId && (
          <div className="flex items-center rounded-full border border-border bg-card/92 p-1 shadow-[var(--shadow-float)] backdrop-blur-md">
            {(
              [
                { id: 'all', label: 'Toutes' },
                { id: 'paternal', label: 'Paternelle' },
                { id: 'maternal', label: 'Maternelle' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLineageFilter(opt.id)}
                className={`h-7 rounded-full px-2.5 text-[11.5px] font-medium transition-colors ${
                  lineageFilter === opt.id ? 'bg-ink text-paper' : 'text-muted hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {/* Période & Trajectoires */}
        <div className="flex items-center gap-1 rounded-full border border-border bg-card/92 p-1 shadow-[var(--shadow-float)] backdrop-blur-md">
          <button
            type="button"
            onClick={() => setIsPeriodOpen((prev) => !prev)}
            className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium transition-colors ${
              maxYearFilter !== null || isPeriodOpen
                ? 'bg-ink text-paper'
                : 'text-ink hover:bg-paper'
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>{maxYearFilter === null ? 'Toutes dates' : `≤ ${maxYearFilter}`}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTrajectories((prev) => !prev)}
            aria-pressed={showTrajectories}
            className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium transition-colors ${
              showTrajectories
                ? 'bg-gold-soft text-[#6D5025]'
                : 'text-muted hover:bg-paper hover:text-ink'
            }`}
          >
            <Route className="h-3 w-3" />
            <span className="hidden sm:inline">Trajectoires</span>
          </button>
        </div>

        {/* Zoom + / - et Ajuster */}
        <div className="flex items-center gap-0.5 rounded-full border border-border bg-card/92 p-1 shadow-[var(--shadow-float)] backdrop-blur-md">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            aria-label="Dézoomer"
            className="flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-paper"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            aria-label="Zoomer"
            className="flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-paper"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFitBounds}
            disabled={aggregated.places.length === 0}
            className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium text-ink transition-colors hover:bg-paper disabled:opacity-40"
          >
            <Compass className="h-3 w-3 text-muted" />
            <span className="hidden sm:inline">Ajuster</span>
          </button>
        </div>
      </div>

      {/* Tiroir latéral de ville */}
      {selectedPlace && !personDrawerOpen && (
        <PlaceDrawer
          place={selectedPlace}
          onClose={() => setSelectedPlaceKey(null)}
          onSelectPerson={(personId) => {
            setSelectedPlaceKey(null);
            onSelectPerson(personId);
          }}
          onOpenArtifact={onOpenArtifact}
        />
      )}
    </div>
  );
}
