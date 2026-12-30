import {
  ArrowDownUp,
  FileText,
  Landmark,
  Pencil,
  Plus,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { MediaItem, Person, TimelineEntry, Union } from '../types/genealogy';
import {
  extractYearFromText,
  formatArchiveCategory,
  getDisplayName,
  isPdfRef,
} from '../utils/formatters';
import { LifespanBarsView } from './LifespanBarsView';

interface TimelineViewProps {
  people: Person[];
  unions: Union[];
  media: MediaItem[];
  entries: TimelineEntry[];
  selectedPersonId: string | null;
  onSelectPerson: (personId: string) => void;
  onOpenArtifact: (item: MediaItem, orderedList: MediaItem[]) => void;
  onOpenAddEntry: () => void;
  onEditEntry: (entry: TimelineEntry) => void;
}

type TimelineSubMode = 'chronicle' | 'bars';
type ChronicleFilter = 'all' | 'editorial' | 'archive' | 'family';
type SortOrder = 'asc' | 'desc';

interface ChronicleRow {
  id: string;
  kind: 'editorial' | 'archive' | 'family' | 'historical';
  yearStart: number;
  yearEnd?: number;
  kicker: string;
  title: string;
  excerpt: string;
  place?: string;
  mediaItem?: MediaItem;
  personIds: string[];
  rawEntry?: TimelineEntry;
  bulletEvents?: {
    id: string;
    label: string;
    detail?: string;
    personId?: string;
  }[];
}

interface HistoricalLandmark {
  id: string;
  yearStart: number;
  yearEnd?: number;
  title: string;
  excerpt: string;
}

const HISTORICAL_LANDMARKS: HistoricalLandmark[] = [
  {
    id: 'hist-1870',
    yearStart: 1870,
    yearEnd: 1871,
    title: 'Guerre franco-prussienne',
    excerpt: 'Conflit majeur qui redessine les frontières de l’Est de la France et provoque de nombreux départs.',
  },
  {
    id: 'hist-1871',
    yearStart: 1871,
    yearEnd: 1918,
    title: 'Annexion de l’Alsace-Moselle',
    excerpt: 'Les registres d’état civil basculent sous administration allemande jusqu’au retour à la France en 1918.',
  },
  {
    id: 'hist-1914',
    yearStart: 1914,
    yearEnd: 1918,
    title: 'Première Guerre mondiale',
    excerpt: 'Mobilisation générale et bouleversement durable des générations nées à la fin du XIXe siècle.',
  },
  {
    id: 'hist-1939',
    yearStart: 1939,
    yearEnd: 1945,
    title: 'Seconde Guerre mondiale',
    excerpt: 'Occupation, évacuations et déplacements de familles à travers l’Europe.',
  },
  {
    id: 'hist-1989',
    yearStart: 1989,
    title: 'Chute du mur de Berlin',
    excerpt: 'Fin de la guerre froide et ouverture d’un nouveau chapitre européen.',
  },
];

function getCenturyLabel(year: number): { century: number; label: string } {
  const century = Math.floor((year - 1) / 100) + 1;
  const roman: Record<number, string> = {
    16: 'XVIe',
    17: 'XVIIe',
    18: 'XVIIIe',
    19: 'XIXe',
    20: 'XXe',
    21: 'XXIe',
    22: 'XXIIe',
  };
  return { century, label: roman[century] ?? `${century}e` };
}

function formatYearSpan(yearStart: number, yearEnd?: number): string {
  if (yearEnd && yearEnd !== yearStart) {
    return `${yearStart}–${yearEnd}`;
  }
  return String(yearStart);
}

function isRenderableImage(item?: MediaItem): boolean {
  if (!item?.url) return false;
  if (item.type === 'audio' || item.type === 'video') return false;
  if (isPdfRef(item.url) || isPdfRef(item.filePath)) return false;
  return true;
}

export function TimelineView({
  people,
  unions,
  media,
  entries,
  selectedPersonId,
  onSelectPerson,
  onOpenArtifact,
  onOpenAddEntry,
  onEditEntry,
}: TimelineViewProps) {
  const [subMode, setSubMode] = useState<TimelineSubMode>('chronicle');
  const [filter, setFilter] = useState<ChronicleFilter>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');
  const [showHistorical, setShowHistorical] = useState(true);

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media]);

  const { rows, orderedMediaList, yearSpanLabel, centuries } = useMemo(() => {
    const attachedMediaIds = new Set<string>();
    const builtRows: ChronicleRow[] = [];

    // 1. Entrées éditoriales manuelles (timeline_entries)
    for (const entry of entries) {
      const linkedMedia = entry.mediaId ? mediaById.get(entry.mediaId) : undefined;
      if (linkedMedia) attachedMediaIds.add(linkedMedia.id);

      builtRows.push({
        id: `editorial-${entry.id}`,
        kind: 'editorial',
        yearStart: entry.yearStart,
        yearEnd: entry.yearEnd,
        kicker: 'Moment éditorial',
        title: entry.title,
        excerpt: entry.excerpt,
        place: linkedMedia?.place,
        mediaItem: linkedMedia,
        personIds: entry.personIds.filter((id) => peopleById.has(id)),
        rawEntry: entry,
      });
    }

    // 2. Archives datées non déjà rattachées à une entrée manuelle
    const archiveRowsMedia: MediaItem[] = [];
    for (const item of media) {
      if (attachedMediaIds.has(item.id)) continue;
      const year = item.eventYear ?? extractYearFromText(item.dateText);
      if (typeof year !== 'number') continue;

      archiveRowsMedia.push(item);
      builtRows.push({
        id: `archive-${item.id}`,
        kind: 'archive',
        yearStart: year,
        kicker: formatArchiveCategory(item.category),
        title: item.title,
        excerpt:
          item.summary?.trim() ||
          item.archiveRef?.trim() ||
          (item.dateText ? `Document daté du ${item.dateText}.` : 'Archive familiale numérisée.'),
        place: item.place,
        mediaItem: item,
        personIds: peopleById.has(item.personId) ? [item.personId] : [],
      });
    }

    // 3. Jalons familiaux regroupés proprement par année
    const milestonesByYear = new Map<
      number,
      {
        label: string;
        detail?: string;
        personId?: string;
        place?: string;
        category: 'birth' | 'marriage' | 'death';
      }[]
    >();

    const pushMilestone = (
      year: number,
      entry: {
        label: string;
        detail?: string;
        personId?: string;
        place?: string;
        category: 'birth' | 'marriage' | 'death';
      }
    ) => {
      const list = milestonesByYear.get(year) ?? [];
      list.push(entry);
      milestonesByYear.set(year, list);
    };

    for (const person of people) {
      const name = getDisplayName(person, false);
      const bYear = person.birthYear ?? extractYearFromText(person.birthDateText);
      if (typeof bYear === 'number') {
        pushMilestone(bYear, {
          label: `Naissance de ${name}`,
          detail: [person.birthDateText, person.birthPlace].filter(Boolean).join(' · ') || undefined,
          personId: person.id,
          place: person.birthPlace,
          category: 'birth',
        });
      }

      if (!person.isLiving) {
        const dYear = person.deathYear ?? extractYearFromText(person.deathDateText);
        if (typeof dYear === 'number') {
          const age = typeof bYear === 'number' && dYear >= bYear ? ` (${dYear - bYear} ans)` : '';
          pushMilestone(dYear, {
            label: `Décès de ${name}${age}`,
            detail: [person.deathDateText, person.deathPlace].filter(Boolean).join(' · ') || undefined,
            personId: person.id,
            place: person.deathPlace,
            category: 'death',
          });
        }
      }
    }

    for (const union of unions) {
      const uYear = union.startYear ?? extractYearFromText(union.startDateText);
      if (typeof uYear !== 'number') continue;
      const p1 = union.partner1Id ? peopleById.get(union.partner1Id) : undefined;
      const p2 = union.partner2Id ? peopleById.get(union.partner2Id) : undefined;
      if (!p1 && !p2) continue;

      const label =
        p1 && p2
          ? `Union de ${getDisplayName(p1, false)} & ${getDisplayName(p2, false)}`
          : `Union de ${getDisplayName((p1 ?? p2)!, false)}`;

      pushMilestone(uYear, {
        label,
        detail: [union.startDateText, union.startPlace].filter(Boolean).join(' · ') || undefined,
        personId: p1?.id ?? p2?.id,
        place: union.startPlace,
        category: 'marriage',
      });
    }

    for (const [year, items] of milestonesByYear.entries()) {
      const uniquePeopleIds = Array.from(
        new Set(items.map((it) => it.personId).filter((id): id is string => Boolean(id)))
      );
      const distinctPlaces = Array.from(
        new Set(items.map((it) => it.place?.trim()).filter((p): p is string => Boolean(p)))
      );

      if (items.length === 1) {
        const single = items[0];
        builtRows.push({
          id: `family-${year}`,
          kind: 'family',
          yearStart: year,
          kicker:
            single.category === 'birth'
              ? 'Naissance'
              : single.category === 'marriage'
                ? 'Union'
                : 'Décès',
          title: single.label,
          excerpt: single.detail ?? '',
          place: distinctPlaces[0],
          personIds: uniquePeopleIds,
        });
      } else {
        const bCount = items.filter((i) => i.category === 'birth').length;
        const mCount = items.filter((i) => i.category === 'marriage').length;
        const dCount = items.filter((i) => i.category === 'death').length;
        const summaryParts: string[] = [];
        if (bCount > 0) summaryParts.push(`${bCount} naissance${bCount > 1 ? 's' : ''}`);
        if (mCount > 0) summaryParts.push(`${mCount} union${mCount > 1 ? 's' : ''}`);
        if (dCount > 0) summaryParts.push(`${dCount} décès`);

        builtRows.push({
          id: `family-${year}`,
          kind: 'family',
          yearStart: year,
          kicker: 'Vie familiale',
          title: summaryParts.join(' · '),
          excerpt: '',
          place: distinctPlaces.length <= 2 ? distinctPlaces.join(' · ') : undefined,
          personIds: uniquePeopleIds,
          bulletEvents: items.map((it, idx) => ({
            id: `${year}-${idx}`,
            label: it.label,
            detail: it.detail,
            personId: it.personId,
          })),
        });
      }
    }

    // Filtrage selon le sélecteur bas droite
    const filtered = builtRows.filter((row) => {
      if (filter === 'all') return true;
      return row.kind === filter;
    });

    // Plage temporelle globale des données familiales (pour les repères historiques et siècles)
    const familyYears = filtered.map((r) => r.yearStart);
    const minFamilyYear = familyYears.length > 0 ? Math.min(...familyYears) : 1850;
    const maxFamilyYear = familyYears.length > 0 ? Math.max(...familyYears) : new Date().getFullYear();

    // 4. Repères historiques en filigrane si activés
    if (showHistorical && filtered.length > 0) {
      for (const landmark of HISTORICAL_LANDMARKS) {
        const end = landmark.yearEnd ?? landmark.yearStart;
        if (end >= minFamilyYear - 5 && landmark.yearStart <= maxFamilyYear + 5) {
          filtered.push({
            id: landmark.id,
            kind: 'historical',
            yearStart: landmark.yearStart,
            yearEnd: landmark.yearEnd,
            kicker: 'Repère historique',
            title: landmark.title,
            excerpt: landmark.excerpt,
            personIds: [],
          });
        }
      }
    }

    const kindPriority: Record<ChronicleRow['kind'], number> = {
      historical: 0,
      editorial: 1,
      archive: 2,
      family: 3,
    };

    filtered.sort((a, b) => {
      if (a.yearStart !== b.yearStart) {
        return sortOrder === 'asc' ? a.yearStart - b.yearStart : b.yearStart - a.yearStart;
      }
      return kindPriority[a.kind] - kindPriority[b.kind];
    });

    // Siècles présents dynamiquement pour le saut rapide
    const centuryMap = new Map<number, { century: number; label: string; firstRowId: string }>();
    for (const row of filtered) {
      const info = getCenturyLabel(row.yearStart);
      if (!centuryMap.has(info.century)) {
        centuryMap.set(info.century, { ...info, firstRowId: row.id });
      }
    }
    const centuryList = Array.from(centuryMap.values()).sort((a, b) =>
      sortOrder === 'asc' ? a.century - b.century : b.century - a.century
    );

    // Liste ordonnée des médias pour la navigation < > de la Lightbox
    const mediaOrder = [
      ...entries
        .map((e) => (e.mediaId ? mediaById.get(e.mediaId) : undefined))
        .filter((m): m is MediaItem => Boolean(m)),
      ...archiveRowsMedia,
    ];
    const dedupMedia: MediaItem[] = [];
    const seen = new Set<string>();
    for (const m of mediaOrder) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        dedupMedia.push(m);
      }
    }

    return {
      rows: filtered,
      orderedMediaList: dedupMedia.length > 0 ? dedupMedia : media,
      yearSpanLabel:
        familyYears.length > 0 ? `${minFamilyYear} – ${maxFamilyYear}` : 'Aucune date enregistrée',
      centuries: centuryList,
    };
  }, [entries, media, people, unions, peopleById, mediaById, filter, sortOrder, showHistorical]);

  const scrollToRow = (rowId: string) => {
    const el = document.getElementById(`chronicle-row-${rowId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-paper">
      {/* Sélecteur flottant haut centre : Chronique | Barres de vie */}
      <div className="pointer-events-auto fixed left-1/2 top-4 z-[380] -translate-x-1/2">
        <div
          role="tablist"
          aria-label="Mode d'affichage de la frise"
          className="inline-flex items-center rounded-full border border-border bg-card/92 p-1 shadow-[var(--shadow-float)] backdrop-blur-md"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subMode === 'chronicle'}
            onClick={() => setSubMode('chronicle')}
            className={`h-7 rounded-full px-3.5 text-[12px] font-medium transition-all ${
              subMode === 'chronicle'
                ? 'bg-ink text-paper shadow-xs'
                : 'text-muted hover:text-ink'
            }`}
          >
            Chronique
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subMode === 'bars'}
            onClick={() => setSubMode('bars')}
            className={`h-7 rounded-full px-3.5 text-[12px] font-medium transition-all ${
              subMode === 'bars'
                ? 'bg-ink text-paper shadow-xs'
                : 'text-muted hover:text-ink'
            }`}
          >
            Barres de vie
          </button>
        </div>
      </div>

      {subMode === 'bars' ? (
        <LifespanBarsView
          people={people}
          unions={unions}
          selectedPersonId={selectedPersonId}
          onSelectPerson={onSelectPerson}
        />
      ) : (
        <>
          <div className="h-full flex-1 overflow-y-auto px-5 sm:px-10 pt-24 pb-32">
            <div className="mx-auto max-w-4xl">
              {/* En-tête éditorial */}
              <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted">
                    Chronique familiale
                  </p>
                  <h1 className="mt-1 font-serif text-3xl sm:text-4xl font-normal tracking-tight text-ink">
                    Fil des générations
                  </h1>
                </div>
                <div className="text-right">
                  <p className="font-serif text-lg text-ink/85">{yearSpanLabel}</p>
                  <p className="text-[11.5px] text-muted">
                    {rows.filter((r) => r.kind !== 'historical').length} jalon
                    {rows.filter((r) => r.kind !== 'historical').length > 1 ? 's' : ''}
                    {entries.length > 0 && ` · ${entries.length} moment${entries.length > 1 ? 's' : ''} éditoria${entries.length > 1 ? 'ux' : 'l'}`}
                  </p>
                </div>
              </header>

              {/* État vide */}
              {rows.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border-strong bg-card/65 px-6 py-16 text-center">
                  <p className="font-serif text-xl text-ink">
                    Aucun événement ne correspond à ce filtre
                  </p>
                  <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-muted">
                    Ajoutez des dates à vos fiches, datez vos archives ou composez votre premier
                    moment éditorial pour enrichir la chronique familiale.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenAddEntry}
                    className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-xs font-medium text-paper transition-colors hover:bg-ink/90"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Ajouter un moment
                  </button>
                </div>
              ) : (
                <ol className="divide-y divide-border">
                  {rows.map((row) => {
                    if (row.kind === 'historical') {
                      return (
                        <li
                          key={row.id}
                          id={`chronicle-row-${row.id}`}
                          className="grid grid-cols-[104px_1fr] sm:grid-cols-[132px_140px_1fr] gap-4 sm:gap-7 py-5 bg-gold-soft/25 -mx-4 px-4 rounded-xl my-1 border-b-0"
                        >
                          <div className="pt-0.5">
                            <p className="font-serif text-lg sm:text-xl text-[#8A6C3D]">
                              {formatYearSpan(row.yearStart, row.yearEnd)}
                            </p>
                            <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#9B7D4C]">
                              Histoire
                            </p>
                          </div>
                          <div className="hidden sm:flex items-center justify-center">
                            <div className="flex h-9 w-9 items-center justify-center rounded-full border border-gold/30 bg-gold-soft/70 text-[#8A6C3D]">
                              <Landmark className="h-4 w-4" />
                            </div>
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-serif text-[16px] font-medium text-[#5C4624]">
                              {row.title}
                            </h3>
                            <p className="mt-1 text-[12.5px] leading-relaxed text-[#7A6648]">
                              {row.excerpt}
                            </p>
                          </div>
                        </li>
                      );
                    }

                    const isEditorial = row.kind === 'editorial';
                    const canShowImage = isRenderableImage(row.mediaItem);

                    return (
                      <li
                        key={row.id}
                        id={`chronicle-row-${row.id}`}
                        className="group grid grid-cols-[104px_1fr] sm:grid-cols-[132px_140px_1fr] gap-4 sm:gap-7 py-7 transition-colors"
                      >
                        {/* Colonne 1 : Grande année en Serif */}
                        <div className="pt-0.5">
                          <p
                            className={`font-serif text-2xl sm:text-[30px] leading-none tracking-tight ${
                              isEditorial ? 'text-ink' : 'text-ink/75'
                            }`}
                          >
                            {formatYearSpan(row.yearStart, row.yearEnd)}
                          </p>
                          <p className="mt-1.5 text-[10px] font-medium uppercase tracking-[0.1em] text-muted">
                            {row.kicker}
                          </p>
                        </div>

                        {/* Colonne 2 : Miniature d'archive (ou repère sobre) */}
                        <div className="hidden sm:flex items-start justify-center">
                          {row.mediaItem ? (
                            <button
                              type="button"
                              onClick={() => onOpenArtifact(row.mediaItem!, orderedMediaList)}
                              title={`Ouvrir « ${row.mediaItem.title} »`}
                              className="group/thumb block w-full overflow-hidden rounded-lg transition-all duration-200 hover:-translate-y-0.5"
                            >
                              {canShowImage ? (
                                <img
                                  src={row.mediaItem.url}
                                  alt={row.mediaItem.title}
                                  loading="lazy"
                                  className="mx-auto max-h-[150px] w-auto max-w-full rounded-md object-contain shadow-[0_6px_18px_-6px_rgba(28,27,25,0.22)] transition-shadow group-hover/thumb:shadow-[0_12px_24px_-8px_rgba(28,27,25,0.3)]"
                                />
                              ) : (
                                <div className="flex h-[88px] w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2 text-center shadow-[var(--shadow-card)]">
                                  <FileText className="h-4 w-4 text-muted" />
                                  <span className="line-clamp-2 text-[10px] text-muted">
                                    {row.mediaItem.title}
                                  </span>
                                </div>
                              )}
                            </button>
                          ) : (
                            <div className="mt-3 h-px w-8 bg-border-strong/70" aria-hidden="true" />
                          )}
                        </div>

                        {/* Colonne 3 : Contenu éditorial & ancêtres liés */}
                        <div className="min-w-0">
                          <div className="flex items-start justify-between gap-3">
                            <h2
                              className={`font-serif leading-snug text-ink ${
                                isEditorial
                                  ? 'text-xl sm:text-[22px] font-normal'
                                  : 'text-[17px] sm:text-[18px] font-normal'
                              }`}
                            >
                              {row.mediaItem && !isEditorial ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenArtifact(row.mediaItem!, orderedMediaList)}
                                  className="text-left transition-colors hover:text-sage"
                                >
                                  {row.title}
                                </button>
                              ) : (
                                row.title
                              )}
                            </h2>

                            {isEditorial && row.rawEntry && (
                              <button
                                type="button"
                                onClick={() => onEditEntry(row.rawEntry!)}
                                title="Modifier ce moment"
                                className="shrink-0 rounded-full border border-transparent p-1.5 text-muted opacity-0 transition-all hover:border-border hover:bg-card hover:text-ink group-hover:opacity-100 focus:opacity-100"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>

                          {/* Miniature mobile compacte */}
                          {row.mediaItem && (
                            <button
                              type="button"
                              onClick={() => onOpenArtifact(row.mediaItem!, orderedMediaList)}
                              className="mt-2.5 block sm:hidden"
                            >
                              {canShowImage ? (
                                <img
                                  src={row.mediaItem.url}
                                  alt={row.mediaItem.title}
                                  loading="lazy"
                                  className="max-h-36 w-auto rounded-md object-contain shadow-[var(--shadow-card)]"
                                />
                              ) : (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] text-ink">
                                  <FileText className="h-3 w-3 text-muted" />
                                  {row.mediaItem.title}
                                </span>
                              )}
                            </button>
                          )}

                          {row.excerpt && (
                            <p className="mt-1.5 max-w-[60ch] text-[13.5px] leading-relaxed text-muted">
                              {row.excerpt}
                            </p>
                          )}

                          {/* Événements regroupés (si plusieurs jalons la même année) */}
                          {row.bulletEvents && row.bulletEvents.length > 0 && (
                            <ul className="mt-2.5 space-y-1.5">
                              {row.bulletEvents.map((ev) => (
                                <li key={ev.id} className="flex items-baseline gap-2 text-[13px]">
                                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-border-strong" />
                                  <div className="min-w-0">
                                    {ev.personId ? (
                                      <button
                                        type="button"
                                        onClick={() => onSelectPerson(ev.personId!)}
                                        className="font-medium text-ink transition-colors hover:text-sage hover:underline"
                                      >
                                        {ev.label}
                                      </button>
                                    ) : (
                                      <span className="font-medium text-ink">{ev.label}</span>
                                    )}
                                    {ev.detail && (
                                      <span className="ml-1.5 text-[11.5px] text-muted">
                                        · {ev.detail}
                                      </span>
                                    )}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}

                          {/* Lieu & pastilles des personnes */}
                          {(row.place || (row.personIds.length > 0 && !row.bulletEvents)) && (
                            <div className="mt-3 flex flex-wrap items-center gap-1.5">
                              {row.place && (
                                <span className="mr-1 text-[11px] text-muted">{row.place}</span>
                              )}
                              {!row.bulletEvents &&
                                row.personIds.map((pid) => {
                                  const person = peopleById.get(pid);
                                  if (!person) return null;
                                  const isSelected = pid === selectedPersonId;
                                  return (
                                    <button
                                      key={pid}
                                      type="button"
                                      onClick={() => onSelectPerson(pid)}
                                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                                        isSelected
                                          ? 'border-ink bg-ink text-paper'
                                          : 'border-border bg-card text-ink/85 hover:border-border-strong hover:bg-paper'
                                      }`}
                                    >
                                      {getDisplayName(person, false)}
                                    </button>
                                  );
                                })}
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </div>

          {/* Barre flottante contextuelle bas droite */}
          <div className="pointer-events-auto fixed bottom-5 right-5 z-[350] flex max-w-[calc(100vw-2.5rem)] flex-wrap items-center justify-end gap-2">
            {/* Filtre de source */}
            <div className="flex items-center rounded-full border border-border bg-card/92 p-1 shadow-[var(--shadow-float)] backdrop-blur-md">
              {(
                [
                  { id: 'all', label: 'Tout' },
                  { id: 'editorial', label: 'Moments' },
                  { id: 'archive', label: 'Archives' },
                  { id: 'family', label: 'Vie familiale' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilter(opt.id)}
                  className={`h-7 rounded-full px-2.5 text-[11.5px] font-medium transition-colors ${
                    filter === opt.id ? 'bg-ink text-paper' : 'text-muted hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Sauts rapides par siècle */}
            {centuries.length > 1 && (
              <div className="hidden lg:flex items-center rounded-full border border-border bg-card/92 p-1 shadow-[var(--shadow-float)] backdrop-blur-md">
                {centuries.map((c) => (
                  <button
                    key={c.century}
                    type="button"
                    onClick={() => scrollToRow(c.firstRowId)}
                    className="h-7 rounded-full px-2.5 text-[11px] font-serif text-muted transition-colors hover:bg-paper hover:text-ink"
                    title={`Aller au ${c.label} siècle`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            )}

            {/* Ordre chronologique + repères */}
            <div className="flex items-center gap-1 rounded-full border border-border bg-card/92 p-1 shadow-[var(--shadow-float)] backdrop-blur-md">
              <button
                type="button"
                onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                title="Inverser l'ordre chronologique"
                className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium text-ink transition-colors hover:bg-paper"
              >
                <ArrowDownUp className="h-3 w-3 text-muted" />
                <span className="hidden sm:inline">
                  {sortOrder === 'asc' ? 'Ancien → Récent' : 'Récent → Ancien'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowHistorical((prev) => !prev)}
                aria-pressed={showHistorical}
                title="Afficher ou masquer les repères historiques"
                className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                  showHistorical
                    ? 'bg-gold-soft text-[#6D5025]'
                    : 'text-muted hover:bg-paper hover:text-ink'
                }`}
              >
                <Landmark className="h-3 w-3" />
                <span className="hidden sm:inline">Repères</span>
              </button>
            </div>

            {/* Ajouter un moment */}
            <button
              type="button"
              onClick={onOpenAddEntry}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-[12px] font-medium text-paper shadow-[var(--shadow-float)] transition-colors hover:bg-ink/90"
            >
              <Plus className="h-3.5 w-3.5" />
              Ajouter un moment
            </button>
          </div>
        </>
      )}
    </div>
  );
}
