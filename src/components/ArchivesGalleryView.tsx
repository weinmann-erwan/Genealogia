import {
  Archive,
  FileText,
  Film,
  Image as ImageIcon,
  Mic,
  ScrollText,
  Search,
  User,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { MediaItem, MediaType, Person } from '../types/genealogy';
import { formatMediaType, getDisplayName, isPdfRef, normalizeForSearch } from '../utils/formatters';

interface ArchivesGalleryViewProps {
  people: Person[];
  media: MediaItem[];
  onPreviewMedia: (item: MediaItem) => void;
  onSelectPerson: (personId: string) => void;
  onOpenArchiveSearch: () => void;
}

const FILTER_OPTIONS: { id: 'all' | MediaType; label: string }[] = [
  { id: 'all', label: 'Tous' },
  { id: 'photo', label: 'Photos' },
  { id: 'act_scan', label: 'Actes' },
  { id: 'document', label: 'Documents' },
  { id: 'audio', label: 'Audio' },
  { id: 'video', label: 'Vidéo' },
];

export function ArchivesGalleryView({
  people,
  media,
  onPreviewMedia,
  onSelectPerson,
  onOpenArchiveSearch,
}: ArchivesGalleryViewProps) {
  const [query, setQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | MediaType>('all');

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const filtered = useMemo(() => {
    const norm = normalizeForSearch(query);
    return media.filter((item) => {
      if (filterType !== 'all' && item.type !== filterType) return false;
      if (!norm) return true;
      const owner = peopleById.get(item.personId);
      const hay = normalizeForSearch(
        [
          item.title,
          item.archiveRef,
          item.dateText,
          item.transcription,
          owner ? getDisplayName(owner, false) : '',
        ]
          .filter(Boolean)
          .join(' ')
      );
      return hay.includes(norm);
    });
  }, [media, query, filterType, peopleById]);

  const renderBadgeIcon = (type: MediaType) => {
    if (type === 'photo') return <ImageIcon className="h-4 w-4 text-sage" />;
    if (type === 'act_scan') return <ScrollText className="h-4 w-4 text-gold" />;
    if (type === 'audio') return <Mic className="h-4 w-4 text-sage" />;
    if (type === 'video') return <Film className="h-4 w-4 text-gold" />;
    return <FileText className="h-4 w-4 text-sage" />;
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-paper px-6 pb-24 pt-20 sm:px-10">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
          <div>
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-gold">
              Fonds familial
            </p>
            <h2 className="mt-1 font-serif text-3xl font-medium tracking-tight text-ink">
              Archives &amp; documents
            </h2>
            <p className="mt-1 text-xs text-muted">
              {media.length} pièce{media.length > 1 ? 's' : ''} conservée
              {media.length > 1 ? 's' : ''} dans votre coffre privé Supabase.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenArchiveSearch}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-gold/45 bg-gold-soft/60 px-4 text-xs font-medium text-[#6D5025] transition-colors hover:bg-gold-soft"
          >
            <Search className="h-3.5 w-3.5" />
            Rechercher dans l’INSEE
          </button>
        </div>

        {/* Filtres & recherche */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-full border border-border bg-card p-1">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilterType(opt.id)}
                className={`h-7 rounded-full px-3 text-xs font-medium transition-colors ${
                  filterType === opt.id
                    ? 'bg-ink text-paper'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrer les archives…"
              className="h-9 w-full rounded-full border border-border bg-card pl-8.5 pr-3 text-xs text-ink placeholder:text-muted/80 focus:border-sage focus:outline-none"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong bg-card/70 px-6 py-16 text-center">
            <Archive className="h-8 w-8 text-gold/75" />
            <p className="mt-3 font-serif text-xl text-ink">Aucune archive affichée</p>
            <p className="mt-1 max-w-sm text-xs text-muted">
              Ajoutez des photographies, scans d’actes ou transcriptions depuis la fiche d’un
              membre.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((item) => {
              const owner = peopleById.get(item.personId);
              const isPdf = isPdfRef(item.filePath) || isPdfRef(item.url);
              const isVisual =
                !isPdf &&
                (item.type === 'photo' || item.type === 'act_scan') &&
                Boolean(item.url);

              return (
                <article
                  key={item.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-card)] transition-shadow hover:shadow-[var(--shadow-card-hover)]"
                >
                  <button
                    type="button"
                    onClick={() => onPreviewMedia(item)}
                    className="relative flex h-40 w-full items-center justify-center overflow-hidden border-b border-border bg-paper text-left"
                  >
                    {isVisual ? (
                      <img
                        src={item.url}
                        alt={item.title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-muted">
                        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card">
                          {renderBadgeIcon(item.type)}
                        </div>
                        <span className="text-[11px] font-medium">
                          {formatMediaType(item.type)}
                        </span>
                      </div>
                    )}
                  </button>

                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-muted">
                      <span>{formatMediaType(item.type)}</span>
                      {item.dateText && (
                        <>
                          <span>·</span>
                          <span>{item.dateText}</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1 line-clamp-1 font-serif text-[16px] font-medium text-ink">
                      {item.title}
                    </h3>
                    {item.archiveRef && (
                      <p className="mt-0.5 truncate text-[11px] text-[#7E6034]">
                        {item.archiveRef}
                      </p>
                    )}
                    {item.transcription && (
                      <p className="mt-2 line-clamp-2 font-serif text-[12.5px] italic text-muted">
                        « {item.transcription} »
                      </p>
                    )}

                    {owner && (
                      <button
                        type="button"
                        onClick={() => onSelectPerson(owner.id)}
                        className="mt-auto inline-flex items-center gap-1.5 pt-3 text-[11px] font-medium text-sage hover:underline"
                      >
                        <User className="h-3 w-3" />
                        {getDisplayName(owner, false)}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
