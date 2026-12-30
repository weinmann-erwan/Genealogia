import L from 'leaflet';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Briefcase,
  Calendar,
  FileText,
  Loader2,
  MapPin,
  Printer,
  RefreshCw,
  ScrollText,
  Sparkles,
  Square,
  User,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { invokeAiWriteBiography } from '../services/aiAssistantService';
import type { MediaItem, Person, Union } from '../types/genealogy';
import {
  formatLifespan,
  getDisplayName,
  getInitials,
  getMaidenPrefix,
  isPdfRef,
} from '../utils/formatters';
import {
  buildLineageStoryPlan,
  type LineageMapStop,
  type LineageReadingOrder,
} from '../utils/lineageStory';

function buildCurvedArc(
  start: [number, number],
  end: [number, number],
  segments = 24
): [number, number][] {
  const [lat1, lng1] = start;
  const [lat2, lng2] = end;
  const midLat = (lat1 + lat2) / 2;
  const midLng = (lng1 + lng2) / 2;
  const dLat = lat2 - lat1;
  const dLng = lat2 - lng1;
  const distance = Math.hypot(dLat, dLng);
  const curveFactor = Math.min(0.25, Math.max(0.1, distance * 0.03));
  const controlLat = midLat - dLng * curveFactor;
  const controlLng = midLng + dLat * curveFactor;

  const points: [number, number][] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const inv = 1 - t;
    points.push([
      inv * inv * lat1 + 2 * inv * t * controlLat + t * t * lat2,
      inv * inv * lng1 + 2 * inv * t * controlLng + t * t * lng2,
    ]);
  }
  return points;
}

function LineageMiniMap({ stops }: { stops: LineageMapStop[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current || stops.length < 2) return;

    const map = L.map(containerRef.current, {
      zoomControl: false,
      scrollWheelZoom: false,
      attributionControl: true,
      minZoom: 2,
      maxZoom: 13,
    });
    mapRef.current = map;

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Esri &copy; OpenStreetMap',
        maxZoom: 16,
        className: 'lignees-map-tiles',
      }
    ).addTo(map);

    L.tileLayer(
      'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 16,
        className: 'lignees-map-tiles',
      }
    ).addTo(map);

    // Lignes courbes entre étapes consécutives
    for (let i = 0; i < stops.length - 1; i += 1) {
      const a = stops[i];
      const b = stops[i + 1];
      const arc = buildCurvedArc([a.lat, a.lng], [b.lat, b.lng]);
      L.polyline(arc, {
        color: '#B08D57',
        weight: 2.2,
        opacity: 0.85,
        dashArray: '5 5',
      }).addTo(map);
    }

    // Marqueurs numérotés
    const latLngs: [number, number][] = [];
    for (const stop of stops) {
      latLngs.push([stop.lat, stop.lng]);
      const icon = L.divIcon({
        className: '',
        html: `<div style="width:26px;height:26px;border-radius:9999px;background:#2D5A4C;color:#FAF8F5;border:2px solid #FFFEFB;box-shadow:0 2px 8px rgba(31,36,33,0.28);display:flex;align-items:center;justify-content:center;font-family:Inter,sans-serif;font-size:11px;font-weight:700;">${stop.stepNumber}</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });

      const namesText = stop.personNames.join(', ');
      L.marker([stop.lat, stop.lng], { icon })
        .bindTooltip(
          `<strong>${stop.stepNumber}. ${stop.label}</strong><br/><span style="opacity:0.85">${namesText}</span>`,
          { direction: 'top', offset: [0, -10] }
        )
        .addTo(map);
    }

    const bounds = L.latLngBounds(latLngs);
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 10 });

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 10 });
    }, 180);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
    };
  }, [stops]);

  if (stops.length < 2) return null;

  return (
    <div className="lineage-map-card overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-card)]">
      <div ref={containerRef} className="h-[220px] w-full" />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/70 bg-paper/70 px-4 py-2 text-[11px] text-muted">
        {stops.map((stop) => (
          <span key={`${stop.stepNumber}-${stop.label}`} className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-sage text-[9.5px] font-bold text-paper">
              {stop.stepNumber}
            </span>
            <span className="font-medium text-ink">{stop.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

interface LineageStoryModalProps {
  isOpen: boolean;
  fromPersonId: string | null;
  toPersonId: string | null;
  focusPersonId: string | null;
  people: Person[];
  unions: Union[];
  media: MediaItem[];
  onClose: () => void;
  onChangePair: () => void;
  onOpenPerson: (personId: string) => void;
  onSaveAiStory: (person: Person, aiStory: string) => Promise<void>;
  onPreviewMedia: (item: MediaItem) => void;
}

export function LineageStoryModal({
  isOpen,
  fromPersonId,
  toPersonId,
  focusPersonId,
  people,
  unions,
  media,
  onClose,
  onChangePair,
  onOpenPerson,
  onSaveAiStory,
  onPreviewMedia,
}: LineageStoryModalProps) {
  const [readingOrder, setReadingOrder] = useState<LineageReadingOrder>('oldest_first');
  const [singleBusyId, setSingleBusyId] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    currentName: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortBatchRef = useRef(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) {
      abortBatchRef.current = true;
      setBatchProgress(null);
      setSingleBusyId(null);
      setErrorMsg(null);
      return;
    }
    abortBatchRef.current = false;
    setErrorMsg(null);
    setReadingOrder('oldest_first');
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [isOpen, fromPersonId, toPersonId]);

  const plan = useMemo(
    () =>
      isOpen
        ? buildLineageStoryPlan(fromPersonId, toPersonId, people, unions, readingOrder)
        : null,
    [isOpen, fromPersonId, toPersonId, people, unions, readingOrder]
  );

  const mediaByPerson = useMemo(() => {
    const map = new Map<string, MediaItem[]>();
    for (const item of media) {
      const list = map.get(item.personId) ?? [];
      list.push(item);
      map.set(item.personId, list);
    }
    return map;
  }, [media]);

  if (!isOpen || !fromPersonId || !toPersonId || !plan) return null;

  const isBusy = singleBusyId !== null || batchProgress !== null;
  const includesFocus = fromPersonId === focusPersonId || toPersonId === focusPersonId;

  const handleGenerateOne = async (person: Person) => {
    setSingleBusyId(person.id);
    setErrorMsg(null);
    try {
      const result = await invokeAiWriteBiography(person, people, unions);
      await onSaveAiStory(person, result.story);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : `Impossible de rédiger l’histoire de ${getDisplayName(person, false)}.`
      );
    } finally {
      setSingleBusyId(null);
    }
  };

  const handleGenerateAllMissing = async () => {
    const missing = plan.steps
      .map((s) => s.person)
      .filter((p) => !p.aiStory?.trim());
    if (missing.length === 0) return;

    abortBatchRef.current = false;
    setErrorMsg(null);
    setBatchProgress({
      current: 0,
      total: missing.length,
      currentName: getDisplayName(missing[0], false),
    });

    try {
      for (let i = 0; i < missing.length; i += 1) {
        if (abortBatchRef.current) break;
        const target = missing[i];
        setBatchProgress({
          current: i + 1,
          total: missing.length,
          currentName: getDisplayName(target, false),
        });

        const result = await invokeAiWriteBiography(target, people, unions);
        if (abortBatchRef.current) break;
        await onSaveAiStory(target, result.story);

        if (i < missing.length - 1 && !abortBatchRef.current) {
          await new Promise((resolve) => window.setTimeout(resolve, 600));
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Génération interrompue. Les histoires déjà rédigées ont bien été sauvegardées.'
      );
    } finally {
      setBatchProgress(null);
    }
  };

  const handleClose = () => {
    abortBatchRef.current = true;
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={plan.title}
      className="lineage-story-root fixed inset-0 z-[950] flex flex-col bg-paper text-ink"
    >
      {/* Barre supérieure discrète (masquée à l'impression) */}
      <header className="no-print flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 sm:px-6 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sage text-paper">
            <BookOpen className="h-4 w-4" />
          </div>
          <div className="min-w-0 leading-tight">
            <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-gold">
              Récit de lignée
            </span>
            <span className="block truncate font-serif text-sm font-semibold text-ink">
              {plan.title}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={onChangePair}
            className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-paper px-3 text-xs font-medium text-ink transition-colors hover:border-sage/45 hover:bg-sage-soft/45 disabled:opacity-50"
          >
            <ArrowLeftRight className="h-3.5 w-3.5 text-sage" />
            Changer de lignée
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-gold/45 bg-gold-soft/55 px-3 text-xs font-medium text-[#6D5025] transition-colors hover:bg-gold-soft"
          >
            <Printer className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Imprimer / PDF</span>
          </button>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Fermer le récit de lignée"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted transition-colors hover:bg-paper hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Corps défilant */}
      <div ref={scrollContainerRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-8 sm:px-8 sm:py-12">
        <article className="mx-auto w-full max-w-[760px] space-y-8">
          {/* Couverture éditoriale */}
          <section className="lineage-cover rounded-3xl border border-border bg-card px-6 py-8 text-center shadow-[var(--shadow-card)] sm:px-10 sm:py-10">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.2em] text-gold">
              Archive familiale · Lignées
            </p>
            <h1 className="mt-3 font-serif text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-[38px]">
              {plan.title}
            </h1>
            <p className="mt-3 text-sm font-medium text-sage">{plan.subtitle}</p>

            {plan.placesSummary.length > 0 && (
              <div className="mt-4 inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-border bg-paper px-4 py-1.5 text-xs text-muted">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-gold" />
                <span>{plan.placesSummary.join(' → ')}</span>
              </div>
            )}

            {/* Toggle sens de lecture + bouton génération IA en lot */}
            <div className="no-print mt-7 flex flex-col items-center gap-3 border-t border-border/70 pt-6">
              <div
                role="group"
                aria-label="Sens de lecture"
                className="inline-flex items-center rounded-xl border border-border bg-paper p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setReadingOrder('oldest_first')}
                  className={`h-8 rounded-[10px] px-3 text-xs font-medium transition-all ${
                    readingOrder === 'oldest_first'
                      ? 'bg-card text-sage shadow-xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {includesFocus ? 'Du plus ancien vers moi' : 'Chronologique'}
                </button>
                <button
                  type="button"
                  onClick={() => setReadingOrder('from_start')}
                  className={`h-8 rounded-[10px] px-3 text-xs font-medium transition-all ${
                    readingOrder === 'from_start'
                      ? 'bg-card text-sage shadow-xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {includesFocus ? 'De moi vers l’ancêtre' : 'Inversé'}
                </button>
              </div>

              {plan.missingStoryCount > 0 && !batchProgress && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleGenerateAllMissing()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-sage px-4 text-xs font-semibold text-paper shadow-xs transition-colors hover:bg-sage-dark disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Rédiger {plan.missingStoryCount === 1 ? 'l’histoire manquante' : `les ${plan.missingStoryCount} histoires manquantes`} (IA)
                </button>
              )}

              {batchProgress && (
                <div className="w-full max-w-md space-y-2 rounded-xl border border-sage/25 bg-sage-soft/55 px-4 py-3 text-left">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-sage truncate">
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                      Rédaction : {batchProgress.currentName}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-ink">
                      {batchProgress.current} / {batchProgress.total}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-card">
                    <div
                      className="h-full rounded-full bg-sage transition-all duration-300"
                      style={{
                        width: `${Math.round((batchProgress.current / batchProgress.total) * 100)}%`,
                      }}
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        abortBatchRef.current = true;
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-muted hover:text-ink"
                    >
                      <Square className="h-2.5 w-2.5" />
                      Arrêter
                    </button>
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="flex w-full max-w-md items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-left text-xs text-amber-950">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </div>
          </section>

          {/* Bandeau cartographique miniature (Leaflet) */}
          {plan.mapStops.length >= 2 && <LineageMiniMap stops={plan.mapStops} />}

          {/* Chapitres par personne */}
          <div className="space-y-0">
            {plan.steps.map((step) => {
              const { person } = step;
              const fullName = getDisplayName(person, true);
              const personMedia = mediaByPerson.get(person.id) ?? [];
              const visualMedia = personMedia.filter(
                (m) =>
                  (m.type === 'photo' || m.type === 'act_scan' || m.type === 'document') &&
                  Boolean(m.url)
              );
              const isGeneratingThis = singleBusyId === person.id;
              const storyParagraphs = person.aiStory
                ? person.aiStory
                    .split(/\n\s*\n/)
                    .map((p) => p.trim())
                    .filter(Boolean)
                : [];
              const avatarTone =
                person.gender === 'F'
                  ? 'bg-gold-soft text-[#7E6034] border-gold/30'
                  : person.gender === 'M'
                    ? 'bg-sage-soft text-sage border-sage/25'
                    : 'bg-[#EEECE6] text-ink border-border-strong';

              return (
                <div key={person.id}>
                  <section className="lineage-chapter group rounded-2xl border border-border bg-card px-6 py-6 shadow-[var(--shadow-card)] sm:px-9 sm:py-8">
                    {/* En-tête du chapitre */}
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-5">
                      <div className="flex items-start gap-4 min-w-0">
                        {person.avatarUrl ? (
                          <img
                            src={person.avatarUrl}
                            alt={fullName}
                            className="h-16 w-16 shrink-0 rounded-full border-2 border-paper object-cover shadow-sm"
                          />
                        ) : (
                          <div
                            className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-full border font-serif text-xl font-medium ${avatarTone}`}
                          >
                            {getInitials(person)}
                          </div>
                        )}

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gold">
                              Chapitre {String(step.stepNumber).padStart(2, '0')}
                            </span>
                            <span className="text-border-strong">·</span>
                            <span className="rounded-full bg-sage-soft px-2 py-0.5 text-[10.5px] font-medium text-sage">
                              {step.relationFromAnchor}
                            </span>
                          </div>
                          <h2 className="mt-1 font-serif text-2xl font-semibold leading-tight text-ink">
                            {fullName}
                          </h2>
                          {person.maidenName && (
                            <p className="font-serif text-sm italic text-muted">
                              {getMaidenPrefix(person.gender)} {person.maidenName}
                            </p>
                          )}
                          <p className="mt-1 text-xs font-medium text-sage">
                            {formatLifespan(person)}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenPerson(person.id);
                        }}
                        className="no-print inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-paper px-2.5 text-[11px] font-medium text-muted transition-colors hover:border-sage/45 hover:text-sage"
                      >
                        <User className="h-3 w-3" />
                        Voir la fiche
                      </button>
                    </div>

                    {/* Corps du chapitre */}
                    <div className="mt-5 space-y-4">
                      {person.aiStory?.trim() ? (
                        <div className="relative space-y-3.5">
                          {storyParagraphs.map((paragraph, pIdx) => (
                            <p
                              key={pIdx}
                              className="font-serif text-[15.5px] leading-[1.8] text-ink"
                            >
                              {paragraph}
                            </p>
                          ))}
                          <div className="no-print flex justify-end opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleGenerateOne(person)}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-paper px-2.5 text-[11px] font-medium text-muted transition-colors hover:border-sage/45 hover:text-sage disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${isGeneratingThis ? 'animate-spin' : ''}`}
                              />
                              Régénérer
                            </button>
                          </div>
                        </div>
                      ) : (
                        /* Bloc minimaliste : faits bruts connus uniquement */
                        <div className="flex flex-col justify-between gap-4 rounded-xl border border-dashed border-border-strong bg-paper/65 px-4 py-4 sm:flex-row sm:items-center">
                          <div className="space-y-1 text-xs text-muted">
                            {(person.birthDateText || person.birthPlace) && (
                              <p className="flex items-center gap-1.5">
                                <Calendar className="h-3.5 w-3.5 shrink-0 text-sage" />
                                <span>
                                  Naissance :{' '}
                                  {[person.birthDateText, person.birthPlace]
                                    .filter(Boolean)
                                    .join(' — ')}
                                </span>
                              </p>
                            )}
                            {!person.isLiving && (person.deathDateText || person.deathPlace) && (
                              <p className="flex items-center gap-1.5">
                                <MapPin className="h-3.5 w-3.5 shrink-0 text-gold" />
                                <span>
                                  Décès :{' '}
                                  {[person.deathDateText, person.deathPlace]
                                    .filter(Boolean)
                                    .join(' — ')}
                                </span>
                              </p>
                            )}
                            {person.occupation && (
                              <p className="flex items-center gap-1.5">
                                <Briefcase className="h-3.5 w-3.5 shrink-0 text-gold" />
                                <span>{person.occupation}</span>
                              </p>
                            )}
                            {!person.birthDateText &&
                              !person.birthPlace &&
                              !person.deathDateText &&
                              !person.deathPlace &&
                              !person.occupation && (
                                <p className="italic">
                                  Chapitre non rédigé — dates et lieux encore à compléter.
                                </p>
                              )}
                          </div>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleGenerateOne(person)}
                            className="no-print inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-sage px-3 text-[11.5px] font-semibold text-paper transition-colors hover:bg-sage-dark disabled:opacity-50"
                          >
                            {isGeneratingThis ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Rédaction…
                              </>
                            ) : (
                              <>
                                <Sparkles className="h-3.5 w-3.5" />
                                Rédiger ce chapitre avec l’IA
                              </>
                            )}
                          </button>
                        </div>
                      )}

                      {/* Encart Notes familiales si person.bio existe */}
                      {person.bio?.trim() && (
                        <blockquote className="rounded-r-xl border-l-[3px] border-gold bg-gold-soft/35 px-4 py-3">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7E6034]">
                            Notes familiales
                          </p>
                          <p className="mt-1 whitespace-pre-wrap font-serif text-[13.5px] italic leading-relaxed text-ink/90">
                            {person.bio}
                          </p>
                        </blockquote>
                      )}

                      {/* Galerie miniature des archives & photos */}
                      {visualMedia.length > 0 && (
                        <div className="pt-1">
                          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                            Archives associées ({visualMedia.length})
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {visualMedia.map((item) => {
                              const isPdf = isPdfRef(item.filePath) || isPdfRef(item.url);
                              const isImg =
                                !isPdf && (item.type === 'photo' || item.type === 'act_scan');
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => onPreviewMedia(item)}
                                  title={item.title}
                                  className="group/thumb flex items-center gap-2 overflow-hidden rounded-lg border border-border bg-paper text-left transition-colors hover:border-sage"
                                >
                                  {isImg ? (
                                    <img
                                      src={item.url}
                                      alt={item.title}
                                      className="h-14 w-14 object-cover transition-transform duration-200 group-hover/thumb:scale-105"
                                    />
                                  ) : (
                                    <div className="flex h-14 w-14 items-center justify-center bg-gold-soft/50 text-[#7E6034]">
                                      {isPdf ? (
                                        <ScrollText className="h-5 w-5" />
                                      ) : (
                                        <FileText className="h-5 w-5" />
                                      )}
                                    </div>
                                  )}
                                  <span className="max-w-[140px] truncate pr-2.5 text-[11px] font-medium text-ink">
                                    {item.title}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Connecteur sobre entre deux chapitres */}
                  {step.connectorToNext && (
                    <div className="flex flex-col items-center py-1" aria-label={step.connectorToNext.label}>
                      <span className="h-5 w-px bg-border-strong" />
                      <div className="inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-border bg-paper px-3.5 py-1 text-[11px] shadow-xs">
                        <span className="font-semibold text-sage">
                          {step.connectorToNext.label}
                        </span>
                        {step.connectorToNext.detail && (
                          <>
                            <span className="text-border-strong">·</span>
                            <span className="text-muted">{step.connectorToNext.detail}</span>
                          </>
                        )}
                      </div>
                      <span className="h-5 w-px bg-border-strong" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <footer className="pb-6 pt-2 text-center text-[11px] italic text-muted">
            Livret édité depuis « Lignées » — {plan.steps.length} chapitre
            {plan.steps.length > 1 ? 's' : ''}.
          </footer>
        </article>
      </div>
    </div>
  );
}
