import L from 'leaflet';
import {
  Compass,
  Loader2,
  MapPin,
  Route,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Person, Union } from '../types/genealogy';
import { formatLifespan, getDisplayName, getInitials } from '../utils/formatters';
import { geocodeMissingPlaces, type GeocodeProgress } from '../utils/geocoding';

interface MigrationMapViewProps {
  people: Person[];
  unions: Union[];
  selectedPersonId: string | null;
  drawerOpen: boolean;
  onSelectPerson: (personId: string) => void;
  onBatchUpdateCoords: (updates: { id: string; lat: number; lng: number }[]) => Promise<void>;
}

interface PlaceCluster {
  key: string;
  lat: number;
  lng: number;
  label: string;
  people: Person[];
}

function buildCurvedArc(
  start: [number, number],
  end: [number, number],
  segments = 28
): [number, number][] {
  const [lat1, lng1] = start;
  const [lat2, lng2] = end;
  const midLat = (lat1 + lat2) / 2;
  const midLng = (lng1 + lng2) / 2;
  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  const distance = Math.hypot(dLat, dLng);

  // Décalage perpendiculaire subtil pour créer un arc élégant
  const curveFactor = Math.min(0.28, Math.max(0.12, distance * 0.03));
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

export function MigrationMapView({
  people,
  unions,
  selectedPersonId,
  drawerOpen,
  onSelectPerson,
  onBatchUpdateCoords,
}: MigrationMapViewProps) {
  const currentYear = new Date().getFullYear();

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const arcsLayerRef = useRef<L.LayerGroup | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const hasAutoFittedRef = useRef(false);

  const [basemapStyle, setBasemapStyle] = useState<'editorial' | 'detailed'>('editorial');
  const [showTrajectories, setShowTrajectories] = useState(true);
  const [maxYear, setMaxYear] = useState<number>(currentYear);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [geocodeProgress, setGeocodeProgress] = useState<GeocodeProgress | null>(null);

  const minBirthYear = useMemo(() => {
    const years = people
      .map((p) => p.birthYear)
      .filter((y): y is number => typeof y === 'number');
    if (years.length === 0) return 1850;
    return Math.min(currentYear - 10, Math.min(...years));
  }, [people, currentYear]);

  // Assure que maxYear suit l'ajout de dates plus récentes ou l'état initial
  useEffect(() => {
    if (maxYear < minBirthYear) {
      setMaxYear(currentYear);
    }
  }, [minBirthYear, maxYear, currentYear]);

  // Personnes ayant un birthPlace mais pas encore de coordonnées
  const missingPeople = useMemo(
    () =>
      people.filter(
        (p) =>
          Boolean(p.birthPlace?.trim()) &&
          (typeof p.birthLat !== 'number' || typeof p.birthLng !== 'number')
      ),
    [people]
  );

  // Personnes géolocalisées filtrées par le curseur temporel
  const visibleLocatedPeople = useMemo(
    () =>
      people.filter((p) => {
        if (typeof p.birthLat !== 'number' || typeof p.birthLng !== 'number') return false;
        if (typeof p.birthYear === 'number' && p.birthYear > maxYear) return false;
        return true;
      }),
    [people, maxYear]
  );

  // Regroupement par coordonnées arrondies (~100 m)
  const clusters = useMemo<PlaceCluster[]>(() => {
    const map = new Map<string, PlaceCluster>();
    for (const person of visibleLocatedPeople) {
      const lat = person.birthLat!;
      const lng = person.birthLng!;
      const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
      const existing = map.get(key);
      if (existing) {
        existing.people.push(person);
      } else {
        map.set(key, {
          key,
          lat,
          lng,
          label: person.birthPlace?.trim() || `${lat.toFixed(2)}, ${lng.toFixed(2)}`,
          people: [person],
        });
      }
    }
    return Array.from(map.values());
  }, [visibleLocatedPeople]);

  // Initialisation directe de la carte Leaflet (sans react-leaflet)
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [46.603354, 2.5], // France métropolitaine
      zoom: 6,
      zoomControl: false,
      minZoom: 2,
      maxZoom: 16,
    });

    L.control.zoom({ position: 'topright' }).addTo(map);

    baseLayerRef.current = L.layerGroup().addTo(map);
    arcsLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      abortControllerRef.current?.abort();
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      markersLayerRef.current = null;
      arcsLayerRef.current = null;
      hasAutoFittedRef.current = false;
    };
  }, []);

  // Fond de carte 100 % gratuit sans clé API (Esri Light Gray éditorial / OpenStreetMap détaillé)
  useEffect(() => {
    const baseLayer = baseLayerRef.current;
    if (!baseLayer) return;

    baseLayer.clearLayers();

    if (basemapStyle === 'editorial') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        {
          attribution:
            'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ | &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          maxZoom: 16,
          className: 'lignees-map-tiles',
        }
      ).addTo(baseLayer);

      L.tileLayer(
        'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 16,
          className: 'lignees-map-tiles',
        }
      ).addTo(baseLayer);
    } else {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
        className: 'lignees-map-tiles-osm',
      }).addTo(baseLayer);
    }
  }, [basemapStyle]);

  // Recalcule la taille de la carte lorsque le drawer s'ouvre ou se ferme
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const timer = window.setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 240);
    return () => window.clearTimeout(timer);
  }, [drawerOpen]);

  const handleFitBounds = useCallback(() => {
    const map = mapRef.current;
    if (!map || clusters.length === 0) return;

    if (clusters.length === 1) {
      map.setView([clusters[0].lat, clusters[0].lng], 9, { animate: true });
      return;
    }

    const bounds = L.latLngBounds(clusters.map((c) => [c.lat, c.lng] as [number, number]));
    map.fitBounds(bounds.pad(0.28), { maxZoom: 11, animate: true });
  }, [clusters]);

  // Centrage automatique au premier affichage avec des points géolocalisés
  useEffect(() => {
    if (hasAutoFittedRef.current || clusters.length === 0) return;
    hasAutoFittedRef.current = true;
    handleFitBounds();
  }, [clusters, handleFitBounds]);

  // Rendu des marqueurs regroupés et des arcs de migration courbes
  useEffect(() => {
    const markersLayer = markersLayerRef.current;
    const arcsLayer = arcsLayerRef.current;
    if (!markersLayer || !arcsLayer) return;

    markersLayer.clearLayers();
    arcsLayer.clearLayers();

    // 1. Arcs de migration (parent -> enfant quand lieux de naissance différents)
    if (showTrajectories) {
      const visibleById = new Map(visibleLocatedPeople.map((p) => [p.id, p]));
      const drawnArcKeys = new Set<string>();

      for (const union of unions) {
        const parentIds = [union.partner1Id, union.partner2Id].filter(
          (id): id is string => Boolean(id)
        );
        for (const parentId of parentIds) {
          const parent = visibleById.get(parentId);
          if (!parent) continue;

          for (const childId of union.childrenIds) {
            const child = visibleById.get(childId);
            if (!child) continue;

            const startKey = `${parent.birthLat!.toFixed(3)},${parent.birthLng!.toFixed(3)}`;
            const endKey = `${child.birthLat!.toFixed(3)},${child.birthLng!.toFixed(3)}`;
            if (startKey === endKey) continue;

            const arcKey = `${startKey}->${endKey}`;
            if (drawnArcKeys.has(arcKey)) continue;
            drawnArcKeys.add(arcKey);

            const arcPoints = buildCurvedArc(
              [parent.birthLat!, parent.birthLng!],
              [child.birthLat!, child.birthLng!]
            );

            L.polyline(arcPoints, {
              color: '#B08D57',
              weight: 2.2,
              opacity: 0.78,
              dashArray: '5 5',
              lineCap: 'round',
            })
              .bindTooltip(
                `${parent.birthPlace ?? 'Origine'} → ${child.birthPlace ?? 'Destination'}`,
                { sticky: true, opacity: 0.92 }
              )
              .addTo(arcsLayer);
          }
        }
      }
    }

    // 2. Marqueurs de lieux regroupés avec popup interactif
    for (const cluster of clusters) {
      const count = cluster.people.length;
      const containsSelected = cluster.people.some((p) => p.id === selectedPersonId);
      const badgeContent = count > 1 ? String(count) : getInitials(cluster.people[0]);
      const size = count > 1 ? 38 : 34;

      const icon = L.divIcon({
        className: 'lignees-marker-wrapper',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        popupAnchor: [0, -size / 2 - 4],
        html: `<div style="
          width:${size}px;
          height:${size}px;
          border-radius:9999px;
          display:flex;
          align-items:center;
          justify-content:center;
          background:${containsSelected ? '#22453A' : '#2D5A4C'};
          color:#FAF8F5;
          font-family:${count > 1 ? "'Inter', sans-serif" : "'Playfair Display', Georgia, serif"};
          font-size:${count > 1 ? '13px' : '12px'};
          font-weight:600;
          border:2.5px solid ${containsSelected ? '#B08D57' : '#FFFEFB'};
          box-shadow:${
            containsSelected
              ? '0 0 0 5px rgba(176, 141, 87, 0.28), 0 6px 16px rgba(31, 36, 33, 0.24)'
              : '0 4px 12px rgba(31, 36, 33, 0.2)'
          };
          cursor:pointer;
          transition:transform 150ms ease;
        ">${badgeContent}</div>`,
      });

      // Construction DOM propre pour éviter toute injection HTML et attacher les clics React
      const popupContainer = document.createElement('div');
      popupContainer.style.padding = '12px 14px';
      popupContainer.style.maxWidth = '260px';

      const header = document.createElement('div');
      header.style.fontFamily = "'Playfair Display', Georgia, serif";
      header.style.fontSize = '15px';
      header.style.fontWeight = '600';
      header.style.color = '#1F2421';
      header.style.marginBottom = '2px';
      header.textContent = cluster.label;

      const sub = document.createElement('div');
      sub.style.fontSize = '11px';
      sub.style.color = '#5C635E';
      sub.style.marginBottom = '8px';
      sub.textContent = `${count} personne${count > 1 ? 's' : ''} née${count > 1 ? 's' : ''} ici`;

      const list = document.createElement('div');
      list.style.display = 'flex';
      list.style.flexDirection = 'column';
      list.style.gap = '4px';
      list.style.maxHeight = '190px';
      list.style.overflowY = 'auto';

      const sortedPeople = [...cluster.people].sort(
        (a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999)
      );

      for (const person of sortedPeople) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.style.display = 'flex';
        btn.style.flexDirection = 'column';
        btn.style.alignItems = 'flex-start';
        btn.style.width = '100%';
        btn.style.textAlign = 'left';
        btn.style.padding = '6px 8px';
        btn.style.borderRadius = '8px';
        btn.style.border = '1px solid #E6E0D4';
        btn.style.background = person.id === selectedPersonId ? '#EAF0ED' : '#FAF8F5';
        btn.style.cursor = 'pointer';

        const nameEl = document.createElement('span');
        nameEl.style.fontFamily = "'Playfair Display', Georgia, serif";
        nameEl.style.fontSize = '13px';
        nameEl.style.fontWeight = '600';
        nameEl.style.color = '#1F2421';
        nameEl.textContent = getDisplayName(person, false);

        const metaEl = document.createElement('span');
        metaEl.style.fontSize = '11px';
        metaEl.style.color = '#2D5A4C';
        metaEl.style.fontWeight = '500';
        metaEl.textContent = formatLifespan(person);

        btn.appendChild(nameEl);
        btn.appendChild(metaEl);
        btn.addEventListener('click', () => {
          onSelectPerson(person.id);
        });
        list.appendChild(btn);
      }

      popupContainer.appendChild(header);
      popupContainer.appendChild(sub);
      popupContainer.appendChild(list);

      L.marker([cluster.lat, cluster.lng], { icon })
        .bindPopup(popupContainer, { maxWidth: 280 })
        .addTo(markersLayer);
    }
  }, [clusters, visibleLocatedPeople, unions, showTrajectories, selectedPersonId, onSelectPerson]);

  // Centre doucement la carte sur la personne sélectionnée si elle possède des coordonnées
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedPersonId) return;
    const person = people.find((p) => p.id === selectedPersonId);
    if (!person || typeof person.birthLat !== 'number' || typeof person.birthLng !== 'number') {
      return;
    }
    map.panTo([person.birthLat, person.birthLng], { animate: true, duration: 0.45 });
  }, [selectedPersonId, people]);

  const handleGeocodeAll = async () => {
    if (missingPeople.length === 0 || isGeocoding) return;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsGeocoding(true);
    setGeocodeProgress({
      completed: 0,
      total: missingPeople.length,
      locatedCount: 0,
      currentPlace: missingPeople[0].birthPlace ?? '',
    });

    try {
      const updates = await geocodeMissingPlaces(
        missingPeople.map((p) => ({ id: p.id, place: p.birthPlace! })),
        (progress) => setGeocodeProgress(progress),
        controller.signal
      );

      if (updates.length > 0) {
        await onBatchUpdateCoords(updates);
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

  return (
    <div className="relative h-full w-full flex-1 overflow-hidden bg-[#EFEAE0]">
      {/* Conteneur natif Leaflet */}
      <div ref={mapContainerRef} className="h-full w-full z-0" />

      {/* Bandeau discret de géocodage des lieux manquants */}
      {missingPeople.length > 0 && (
        <div className="pointer-events-auto absolute left-4 top-4 z-[450] max-w-md rounded-2xl border border-gold/45 bg-card/95 px-4 py-3 shadow-[var(--shadow-float)] backdrop-blur-md">
          {!isGeocoding ? (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs text-ink">
                <MapPin className="h-4 w-4 shrink-0 text-gold" />
                <span>
                  <span className="font-semibold">{missingPeople.length}</span> lieu
                  {missingPeople.length > 1 ? 'x' : ''} de naissance sans coordonnées GPS.
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleGeocodeAll()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sage px-3 text-xs font-semibold text-paper transition-colors hover:bg-sage-dark"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Localiser les {missingPeople.length} lieu{missingPeople.length > 1 ? 'x' : ''}{' '}
                manquant{missingPeople.length > 1 ? 's' : ''}
              </button>
            </div>
          ) : (
            <div className="space-y-2 min-w-[260px]">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-sage">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Géocodage en cours ({geocodeProgress?.completed ?? 0}/
                  {geocodeProgress?.total ?? 0})
                </span>
                <button
                  type="button"
                  onClick={() => abortControllerRef.current?.abort()}
                  title="Arrêter le géocodage"
                  className="rounded p-0.5 text-muted hover:bg-paper hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
                <div
                  className="h-full rounded-full bg-sage transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="truncate text-[11px] text-muted">
                Lieu : {geocodeProgress?.currentPlace} · {geocodeProgress?.locatedCount ?? 0}{' '}
                trouvé(s)
              </p>
            </div>
          )}
        </div>
      )}

      {/* État informatif si aucune coordonnée */}
      {clusters.length === 0 && !isGeocoding && (
        <div className="pointer-events-none absolute inset-0 z-[400] flex items-center justify-center p-6">
          <div className="pointer-events-auto max-w-sm rounded-2xl border border-border bg-card/95 px-6 py-6 text-center shadow-[var(--shadow-float)] backdrop-blur-sm">
            <MapPin className="mx-auto h-7 w-7 text-gold" />
            <h3 className="mt-2.5 font-serif text-lg font-semibold text-ink">
              Aucun lieu affiché sur cette période
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              {missingPeople.length > 0
                ? 'Cliquez sur « Localiser les lieux manquants » en haut à gauche pour placer vos ancêtres sur la carte.'
                : 'Renseignez le lieu de naissance sur vos fiches pour voir apparaître les migrations familiales.'}
            </p>
          </div>
        </div>
      )}

      {/* Barre de contrôles flottante en bas de carte */}
      <div className="pointer-events-auto absolute bottom-5 left-1/2 z-[450] flex w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card/95 px-4 py-2.5 shadow-[var(--shadow-float)] backdrop-blur-md">
        {/* Curseur temporel */}
        <div className="flex min-w-[200px] flex-1 items-center gap-3">
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-sage" />
          <div className="flex flex-1 flex-col gap-0.5">
            <div className="flex items-center justify-between text-[10.5px] text-muted">
              <span>Nés jusqu'en</span>
              <span className="font-semibold text-sage">{maxYear}</span>
            </div>
            <input
              type="range"
              min={minBirthYear}
              max={currentYear}
              value={Math.min(Math.max(maxYear, minBirthYear), currentYear)}
              onChange={(e) => setMaxYear(Number.parseInt(e.target.value, 10))}
              aria-label="Filtrer par année de naissance maximale"
              className="lignees-range w-full"
            />
          </div>
        </div>

        <div className="hidden sm:block h-6 w-px bg-border" />

        {/* Toggle trajectoires familiales */}
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink select-none">
          <input
            type="checkbox"
            checked={showTrajectories}
            onChange={(e) => setShowTrajectories(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-border-strong accent-gold"
          />
          <Route className="h-3.5 w-3.5 text-gold" />
          <span>Afficher les trajectoires familiales</span>
        </label>

        <div className="hidden sm:block h-6 w-px bg-border" />

        {/* Sélecteur de fond de carte (sans clé API) */}
        <div
          role="group"
          aria-label="Style de carte"
          className="flex items-center rounded-lg border border-border bg-paper p-0.5"
        >
          <button
            type="button"
            onClick={() => setBasemapStyle('editorial')}
            className={`h-7 rounded-md px-2.5 text-[11px] font-medium transition-colors ${
              basemapStyle === 'editorial'
                ? 'bg-card text-sage shadow-xs'
                : 'text-muted hover:text-ink'
            }`}
          >
            Clair
          </button>
          <button
            type="button"
            onClick={() => setBasemapStyle('detailed')}
            className={`h-7 rounded-md px-2.5 text-[11px] font-medium transition-colors ${
              basemapStyle === 'detailed'
                ? 'bg-card text-sage shadow-xs'
                : 'text-muted hover:text-ink'
            }`}
          >
            Détaillé
          </button>
        </div>

        <div className="hidden sm:block h-6 w-px bg-border" />

        {/* Ajuster la vue */}
        <button
          type="button"
          onClick={handleFitBounds}
          disabled={clusters.length === 0}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-paper px-3 text-xs font-medium text-ink transition-colors hover:border-sage/50 hover:bg-sage-soft/45 disabled:opacity-40"
        >
          <Compass className="h-3.5 w-3.5 text-sage" />
          Ajuster la vue
        </button>
      </div>
    </div>
  );
}
