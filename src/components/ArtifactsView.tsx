import {
  Archive,
  FileText,
  Film,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Mic,
  Plus,
  ScrollText,
  User,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ArchiveCategory, MediaItem, Person } from '../types/genealogy';
import {
  extractYearFromText,
  formatArchiveCategory,
  getDisplayName,
  isPdfRef,
} from '../utils/formatters';

interface ArtifactsViewProps {
  people: Person[];
  media: MediaItem[];
  onOpenArtifact: (item: MediaItem, orderedList: MediaItem[]) => void;
  onSelectPerson: (personId: string) => void;
  onOpenAddArchive: () => void;
}

type ViewMode = 'gallery' | 'list';
type CategoryFilter = 'all' | 'acts' | ArchiveCategory;
type SortMode = 'chronological' | 'recent';

const CATEGORY_FILTER_OPTIONS: { value: CategoryFilter; label: string }[] = [
  { value: 'all', label: 'Tout' },
  { value: 'acts', label: 'Actes' },
  { value: 'acte_naissance', label: 'Naissance' },
  { value: 'mariage', label: 'Mariage' },
  { value: 'deces', label: 'Décès' },
  { value: 'notaire', label: 'Notaire' },
  { value: 'recensement', label: 'Recensement' },
  { value: 'photo', label: 'Photos' },
  { value: 'presse', label: 'Presse' },
  { value: 'document', label: 'Documents' },
];

const ACT_CATEGORIES = new Set<ArchiveCategory>([
  'acte_naissance',
  'mariage',
  'deces',
  'notaire',
  'recensement',
]);

function effectiveYear(item: MediaItem): number | undefined {
  return item.eventYear ?? extractYearFromText(item.dateText);
}

function matchesCategory(item: MediaItem, filter: CategoryFilter): boolean {
  if (filter === 'all') return true;
  const derivedCat: ArchiveCategory =
    item.category ?? (item.type === 'photo' ? 'photo' : item.type === 'act_scan' ? 'acte_naissance' : 'document');
  if (filter === 'acts') {
    return ACT_CATEGORIES.has(derivedCat) || item.type === 'act_scan';
  }
  return derivedCat === filter;
}

export function ArtifactsView({
  people,
  media,
  onOpenArtifact,
  onSelectPerson,
  onOpenAddArchive,
}: ArtifactsViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('gallery');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('chronological');
  const [density, setDensity] = useState<number>(3); // 1 = très grand (2 cols), 5 = compact (6 cols)

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const orderedItems = useMemo(() => {
    const filtered = media.filter((item) => matchesCategory(item, categoryFilter));
    if (sortMode === 'recent') {
      return [...filtered].reverse();
    }
    return [...filtered].sort((a, b) => {
      const ya = effectiveYear(a) ?? 9999;
      const yb = effectiveYear(b) ?? 9999;
      if (ya !== yb) return ya - yb;
      return a.title.localeCompare(b.title);
    });
  }, [media, categoryFilter, sortMode]);

  const columnCountClass =
    density <= 1
      ? 'columns-1 sm:columns-2'
      : density === 2
        ? 'columns-1 sm:columns-2 lg:columns-3'
        : density === 3
          ? 'columns-2 sm:columns-3 lg:columns-4'
          : density === 4
            ? 'columns-2 sm:columns-3 md:columns-4 lg:columns-5'
            : 'columns-2 sm:columns-4 lg:columns-6';

  const renderFallbackIcon = (item: MediaItem) => {
    if (item.type === 'audio') return <Mic className="h-5 w-5 text-sage" />;
    if (item.type === 'video') return <Film className="h-5 w-5 text-gold" />;
    if (item.type === 'act_scan') return <ScrollText className="h-5 w-5 text-gold" />;
    return <FileText className="h-5 w-5 text-sage" />;
  };

  return (
    <div className="relative h-full w-full overflow-y-auto bg-paper px-6 pb-28 pt-20 sm:px-10">
      {/* Sélecteur flottant en haut au centre : Galerie | Liste */}
      <div className="no-print fixed left-1/2 top-4 z-[380] -translate-x-1/2">
        <div
          role="group"
          aria-label="Mode d'affichage des archives"
          className="inline-flex items-center rounded-full border border-border bg-card/90 p-1 shadow-[var(--shadow-card)] backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => setViewMode('gallery')}
            className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-all ${
              viewMode === 'gallery' ? 'bg-ink text-paper shadow-xs' : 'text-muted hover:text-ink'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Galerie
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-all ${
              viewMode === 'list' ? 'bg-ink text-paper shadow-xs' : 'text-muted hover:text-ink'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            Liste
          </button>
        </div>
      </div>

      {/* Contenu principal */}
      <div className="mx-auto max-w-[1440px]">
        {orderedItems.length === 0 ? (
          <div className="mx-auto mt-16 flex max-w-md flex-col items-center rounded-3xl border border-dashed border-border-strong bg-card/75 px-8 py-14 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-gold/30 bg-gold-soft text-[#7E6034]">
              <Archive className="h-6 w-6" />
            </div>
            <h2 className="mt-4 font-serif text-2xl font-medium text-ink">
              {media.length === 0 ? 'Votre fonds d’archives est vide' : 'Aucun document trouvé'}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {media.length === 0
                ? 'Importez vos premiers actes d’état civil, photographies anciennes ou coupures de presse pour composer votre musée familial.'
                : 'Essayez une autre catégorie dans le filtre en bas à droite.'}
            </p>
            <button
              type="button"
              onClick={onOpenAddArchive}
              className="mt-6 inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-xs font-medium text-paper shadow-xs transition-colors hover:bg-sage"
            >
              <Plus className="h-4 w-4" />
              Ajouter ma première archive
            </button>
          </div>
        ) : viewMode === 'gallery' ? (
          /* Mode GALERIE : masonry respectant les proportions naturelles */
          <div className={`${columnCountClass} gap-5 space-y-5`}>
            {orderedItems.map((item) => {
              const isPdf = isPdfRef(item.filePath) || isPdfRef(item.url);
              const isVisual =
                !isPdf &&
                (item.type === 'photo' || item.type === 'act_scan') &&
                Boolean(item.url);
              const year = effectiveYear(item);

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenArtifact(item, orderedItems)}
                  className="group relative block w-full break-inside-avoid overflow-hidden rounded-lg text-left transition-all duration-300 hover:-translate-y-1 focus:outline-none"
                >
                  {isVisual ? (
                    <div className="relative overflow-hidden rounded-lg bg-[#EFEAE0] shadow-[0_6px_22px_-8px_rgba(28,27,25,0.22)] transition-shadow duration-300 group-hover:shadow-[0_14px_34px_-10px_rgba(28,27,25,0.3)]">
                      <img
                        src={item.url}
                        alt={item.title}
                        loading="lazy"
                        className="block h-auto w-full object-cover"
                      />
                      {/* Léger cartouche discret au survol */}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1C1B19]/85 via-[#1C1B19]/45 to-transparent px-3.5 pb-3 pt-10 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                        <p className="font-serif text-[14px] font-medium leading-snug text-[#FAF8F4]">
                          {item.title}
                        </p>
                        {(year || item.place) && (
                          <p className="mt-0.5 text-[10.5px] text-[#FAF8F4]/80">
                            {[year, item.place].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    /* Feuillet d'archive sobre pour PDF / documents texte / références */
                    <div className="flex min-h-[160px] flex-col justify-between rounded-lg border border-border bg-card p-5 shadow-[0_6px_20px_-10px_rgba(28,27,25,0.16)] transition-shadow duration-300 group-hover:border-border-strong group-hover:shadow-[0_14px_32px_-12px_rgba(28,27,25,0.24)]">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gold">
                          {formatArchiveCategory(item.category)}
                        </span>
                        {renderFallbackIcon(item)}
                      </div>
                      <div className="my-3">
                        <p className="font-serif text-[17px] font-medium leading-snug text-ink">
                          {item.title}
                        </p>
                        {item.summary && (
                          <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-muted">
                            {item.summary}
                          </p>
                        )}
                        {!item.summary && item.transcription && (
                          <p className="mt-1.5 line-clamp-3 font-serif text-[12px] italic leading-relaxed text-muted">
                            « {item.transcription} »
                          </p>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-[10.5px] text-muted">
                        <span className="truncate">{item.archiveRef || item.place || 'Archive'}</span>
                        {year && <span className="shrink-0 font-semibold text-ink">{year}</span>}
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          /* Mode LISTE : catalogue de musée */
          <div className="mx-auto max-w-5xl divide-y divide-border/80 overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-card)]">
            {orderedItems.map((item) => {
              const owner = peopleById.get(item.personId);
              const isPdf = isPdfRef(item.filePath) || isPdfRef(item.url);
              const isVisual =
                !isPdf &&
                (item.type === 'photo' || item.type === 'act_scan') &&
                Boolean(item.url);
              const year = effectiveYear(item);

              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center gap-4 px-5 py-3.5 transition-colors hover:bg-paper/75 sm:flex-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => onOpenArtifact(item, orderedItems)}
                    className="flex min-w-0 flex-1 items-center gap-4 text-left"
                  >
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-paper">
                      {isVisual ? (
                        <img
                          src={item.url}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        renderFallbackIcon(item)
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-serif text-[16.5px] font-medium text-ink">
                        {item.title}
                      </p>
                      <p className="mt-0.5 truncate text-[11.5px] text-muted">
                        <span className="text-[#7E6034] font-medium">
                          {formatArchiveCategory(item.category)}
                        </span>
                        {item.archiveRef && <span> · {item.archiveRef}</span>}
                      </p>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-4 text-xs text-muted">
                    {item.place && (
                      <span className="hidden md:inline max-w-[160px] truncate">{item.place}</span>
                    )}
                    <span className="w-16 text-right font-medium tabular-nums text-ink">
                      {year ?? item.dateText ?? '—'}
                    </span>
                    {owner && (
                      <button
                        type="button"
                        onClick={() => onSelectPerson(owner.id)}
                        className="inline-flex items-center gap-1 rounded-full border border-border bg-paper px-2.5 py-1 text-[11px] font-medium text-sage transition-colors hover:border-sage hover:bg-sage-soft"
                      >
                        <User className="h-3 w-3" />
                        <span className="max-w-[110px] truncate">
                          {getDisplayName(owner, false)}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Barre flottante contextuelle en bas à droite */}
      <div className="no-print fixed bottom-5 right-5 z-[350] flex flex-wrap items-center justify-end gap-2">
        <div className="flex items-center gap-1 rounded-full border border-border bg-card/92 px-2.5 py-1 shadow-[var(--shadow-float)] backdrop-blur-md">
          <select
            aria-label="Filtrer par catégorie"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as CategoryFilter)}
            className="h-7 cursor-pointer rounded-lg bg-transparent px-1 text-xs font-medium text-ink focus:outline-none"
          >
            {CATEGORY_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <span className="h-4 w-px bg-border" />

          <select
            aria-label="Ordre de tri"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="h-7 cursor-pointer rounded-lg bg-transparent px-1 text-xs font-medium text-ink focus:outline-none"
          >
            <option value="chronological">Chronologique</option>
            <option value="recent">Récents</option>
          </select>
        </div>

        {viewMode === 'gallery' && (
          <div className="hidden sm:flex items-center gap-2 rounded-full border border-border bg-card/92 px-3 py-1.5 shadow-[var(--shadow-float)] backdrop-blur-md">
            <ImageIcon className="h-4 w-4 text-muted" />
            <input
              type="range"
              min={1}
              max={5}
              step={1}
              value={density}
              onChange={(e) => setDensity(Number.parseInt(e.target.value, 10))}
              aria-label="Taille des vignettes"
              className="lignees-range w-20 cursor-pointer"
            />
            <ImageIcon className="h-3 w-3 text-muted" />
          </div>
        )}

        <button
          type="button"
          onClick={onOpenAddArchive}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-xs font-medium text-paper shadow-[var(--shadow-float)] transition-colors hover:bg-sage"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Ajouter une archive</span>
        </button>
      </div>
    </div>
  );
}
