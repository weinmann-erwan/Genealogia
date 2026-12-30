import { FileText, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { MediaItem } from '../types/genealogy';
import { isPdfRef } from '../utils/formatters';
import type { AggregatedPlace, PlaceEventKind } from '../utils/placeAggregation';

interface PlaceDrawerProps {
  place: AggregatedPlace;
  onClose: () => void;
  onSelectPerson: (personId: string) => void;
  onOpenArtifact: (item: MediaItem, orderedList: MediaItem[]) => void;
}

type FilterOption = 'all' | PlaceEventKind;

const KIND_LABELS: Record<PlaceEventKind, { singular: string; plural: string; badge: string }> = {
  birth: {
    singular: 'Naissance',
    plural: 'Naissances',
    badge: 'bg-sage-soft text-sage border-sage/20',
  },
  marriage: {
    singular: 'Mariage',
    plural: 'Mariages',
    badge: 'bg-gold-soft text-[#7E6034] border-gold/25',
  },
  death: {
    singular: 'Décès',
    plural: 'Décès',
    badge: 'bg-[#ECEAE5] text-[#4C4944] border-[#D8D3C8]',
  },
  archive: {
    singular: 'Archive',
    plural: 'Archives',
    badge: 'bg-paper text-ink/80 border-border-strong',
  },
};

function isRenderableImage(item: MediaItem): boolean {
  if (!item.url) return false;
  if (item.type === 'audio' || item.type === 'video') return false;
  if (isPdfRef(item.url) || isPdfRef(item.filePath)) return false;
  return true;
}

export function PlaceDrawer({
  place,
  onClose,
  onSelectPerson,
  onOpenArtifact,
}: PlaceDrawerProps) {
  const [activeFilter, setActiveFilter] = useState<FilterOption>('all');

  useEffect(() => {
    setActiveFilter('all');
  }, [place.key]);

  const filteredEvents = useMemo(() => {
    if (activeFilter === 'all') return place.events;
    return place.events.filter((ev) => ev.kind === activeFilter);
  }, [place.events, activeFilter]);

  const mediaById = useMemo(
    () => new Map(place.mediaItems.map((m) => [m.id, m])),
    [place.mediaItems]
  );

  const yearSummary =
    place.minYear !== undefined && place.maxYear !== undefined
      ? place.minYear === place.maxYear
        ? String(place.minYear)
        : `${place.minYear}–${place.maxYear}`
      : null;

  const filterPills: { id: FilterOption; label: string; count: number }[] = (
    [
      { id: 'all', label: 'Tous', count: place.counts.all },
      { id: 'birth', label: 'Naissances', count: place.counts.birth },
      { id: 'marriage', label: 'Mariages', count: place.counts.marriage },
      { id: 'death', label: 'Décès', count: place.counts.death },
      { id: 'archive', label: 'Archives', count: place.counts.archive },
    ] satisfies { id: FilterOption; label: string; count: number }[]
  ).filter((pill) => pill.id === 'all' || pill.count > 0);

  return (
    <aside
      aria-label={`Détails du lieu ${place.city}`}
      className="fixed right-4 top-[68px] bottom-[72px] z-[420] flex w-[420px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-border bg-card/98 shadow-[var(--shadow-panel)] backdrop-blur-md animate-drawer"
    >
      {/* En-tête éditorial */}
      <header className="shrink-0 border-b border-border px-6 pt-5 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-serif text-[26px] font-normal leading-tight text-ink">
              {place.city}
            </h2>
            {place.region && (
              <p className="mt-0.5 text-[12.5px] text-muted">{place.region}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fiche du lieu"
            className="shrink-0 rounded-full p-1.5 text-muted transition-colors hover:bg-paper hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-[12px] text-muted">
          <span className="font-medium text-ink">
            {place.counts.all} événement{place.counts.all > 1 ? 's' : ''}
          </span>
          {' · '}
          <span>
            {place.personIds.length} personne{place.personIds.length > 1 ? 's' : ''}
          </span>
          {yearSummary && (
            <>
              {' · '}
              <span>{yearSummary}</span>
            </>
          )}
        </p>
      </header>

      {/* Contenu scrollable */}
      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
        {/* Archives de ce lieu */}
        {place.mediaItems.length > 0 && (
          <section>
            <p className="mb-2.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
              Archives de ce lieu ({place.mediaItems.length})
            </p>
            <div className="flex gap-2.5 overflow-x-auto pb-1.5">
              {place.mediaItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenArtifact(item, place.mediaItems)}
                  className="group flex w-[112px] shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-paper text-left transition-all hover:border-border-strong hover:shadow-[var(--shadow-card)]"
                >
                  {isRenderableImage(item) ? (
                    <img
                      src={item.url}
                      alt={item.title}
                      className="h-20 w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-20 w-full items-center justify-center bg-paper text-muted">
                      <FileText className="h-5 w-5" />
                    </div>
                  )}
                  <div className="p-2">
                    <p className="line-clamp-1 font-serif text-[11.5px] leading-tight text-ink">
                      {item.title}
                    </p>
                    {(item.eventYear || item.dateText) && (
                      <p className="mt-0.5 text-[10px] text-muted">
                        {item.eventYear ?? item.dateText}
                      </p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Filtres d'événements */}
        <section>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {filterPills.map((pill) => {
              const active = activeFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setActiveFilter(pill.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-ink bg-ink text-paper'
                      : 'border-border bg-paper text-muted hover:border-border-strong hover:text-ink'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span className={active ? 'text-paper/75' : 'text-muted/80'}>{pill.count}</span>
                </button>
              );
            })}
          </div>

          {/* Liste chronologique */}
          {filteredEvents.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted">
              Aucun événement dans cette catégorie.
            </p>
          ) : (
            <ol className="divide-y divide-border/80">
              {filteredEvents.map((ev) => {
                const kindMeta = KIND_LABELS[ev.kind];
                const mediaItem = ev.mediaId ? mediaById.get(ev.mediaId) : undefined;

                return (
                  <li key={ev.id} className="flex items-start gap-3.5 py-3">
                    <div className="w-[46px] shrink-0 pt-0.5 font-serif text-[15px] text-muted">
                      {ev.year ?? '—'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${kindMeta.badge}`}
                        >
                          {kindMeta.singular}
                        </span>
                        {ev.dateText && ev.dateText !== String(ev.year) && (
                          <span className="text-[11px] text-muted">{ev.dateText}</span>
                        )}
                      </div>

                      {ev.kind === 'archive' && mediaItem ? (
                        <button
                          type="button"
                          onClick={() => onOpenArtifact(mediaItem, place.mediaItems)}
                          className="mt-1 block text-left font-serif text-[14.5px] font-medium text-ink transition-colors hover:text-sage hover:underline"
                        >
                          {ev.title}
                        </button>
                      ) : ev.personId && ev.personName ? (
                        <button
                          type="button"
                          onClick={() => onSelectPerson(ev.personId!)}
                          className="mt-1 block text-left text-[13.5px] font-semibold text-ink transition-colors hover:text-sage hover:underline"
                        >
                          {ev.personName}
                        </button>
                      ) : (
                        <p className="mt-1 text-[13.5px] font-semibold text-ink">{ev.title}</p>
                      )}

                      {ev.subtitle && (
                        <p className="mt-0.5 truncate text-[11px] text-muted">{ev.subtitle}</p>
                      )}
                      {ev.kind === 'archive' && ev.personId && ev.personName && (
                        <button
                          type="button"
                          onClick={() => onSelectPerson(ev.personId!)}
                          className="mt-0.5 text-[11px] text-muted hover:text-ink hover:underline"
                        >
                          Lié à {ev.personName}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </aside>
  );
}
