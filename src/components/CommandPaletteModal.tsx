import {
  Archive,
  BookOpen,
  CornerDownLeft,
  MapPin,
  Search,
  User,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MediaItem, NarrativeChapter, Person, Union } from '../types/genealogy';
import { formatLifespan, getDisplayName, normalizeForSearch } from '../utils/formatters';
import { computeRelationship } from '../utils/relationship';

type PaletteEntry = {
  id: string;
  category: 'person' | 'place' | 'archive' | 'story';
  title: string;
  subtitle: string;
  onSelect: () => void;
};

interface CommandPaletteModalProps {
  isOpen: boolean;
  people: Person[];
  unions: Union[];
  media: MediaItem[];
  chapters?: NarrativeChapter[];
  focusPersonId: string | null;
  onClose: () => void;
  onSelectPerson: (personId: string) => void;
  onSelectPlace: (placeLabel: string) => void;
  onPreviewMedia: (item: MediaItem) => void;
  onSelectChapter?: (chapterId: string) => void;
  onOpenLineageStory: (fromId: string, toId: string) => void;
  onOpenLineagePicker: () => void;
}

export function CommandPaletteModal({
  isOpen,
  people,
  unions,
  media,
  chapters = [],
  focusPersonId,
  onClose,
  onSelectPerson,
  onSelectPlace,
  onPreviewMedia,
  onSelectChapter,
  onOpenLineageStory,
  onOpenLineagePicker,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIndex(0);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen]);

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const norm = normalizeForSearch(query);
    const list: PaletteEntry[] = [];

    // 1. Individus
    const matchedPeople = people
      .filter((p) => {
        if (!norm) return true;
        return normalizeForSearch(
          [
            p.firstName,
            p.middleNames,
            p.lastName,
            p.maidenName,
            p.birthPlace,
            p.deathPlace,
            p.occupation,
          ]
            .filter(Boolean)
            .join(' ')
        ).includes(norm);
      })
      .sort((a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999))
      .slice(0, norm ? 8 : 6);

    for (const p of matchedPeople) {
      list.push({
        id: `person-${p.id}`,
        category: 'person',
        title: getDisplayName(p, false),
        subtitle: [formatLifespan(p), p.birthPlace].filter(Boolean).join(' · '),
        onSelect: () => {
          onSelectPerson(p.id);
          onClose();
        },
      });
    }

    // 2. Lieux distincts (naissances, décès, mariages, archives)
    const placeCounts = new Map<string, { label: string; count: number }>();
    const addPlace = (raw?: string) => {
      if (!raw?.trim()) return;
      const key = normalizeForSearch(raw);
      const existing = placeCounts.get(key);
      if (existing) existing.count += 1;
      else placeCounts.set(key, { label: raw.trim(), count: 1 });
    };
    for (const p of people) {
      addPlace(p.birthPlace);
      addPlace(p.deathPlace);
    }
    for (const u of unions) {
      addPlace(u.startPlace);
    }
    for (const m of media) {
      addPlace(m.place);
    }
    const matchedPlaces = Array.from(placeCounts.values())
      .filter((pl) => !norm || normalizeForSearch(pl.label).includes(norm))
      .sort((a, b) => b.count - a.count)
      .slice(0, norm ? 5 : 3);

    for (const pl of matchedPlaces) {
      list.push({
        id: `place-${pl.label}`,
        category: 'place',
        title: pl.label,
        subtitle: `${pl.count} occurrence${pl.count > 1 ? 's' : ''} · Voir sur la carte`,
        onSelect: () => {
          onSelectPlace(pl.label);
          onClose();
        },
      });
    }

    // 3. Archives
    const matchedMedia = media
      .filter((m) => {
        if (!norm) return true;
        return normalizeForSearch(
          [m.title, m.archiveRef, m.transcription].filter(Boolean).join(' ')
        ).includes(norm);
      })
      .slice(0, norm ? 5 : 2);

    for (const item of matchedMedia) {
      const owner = peopleById.get(item.personId);
      list.push({
        id: `media-${item.id}`,
        category: 'archive',
        title: item.title,
        subtitle: [owner ? getDisplayName(owner, false) : null, item.archiveRef]
          .filter(Boolean)
          .join(' · '),
        onSelect: () => {
          onPreviewMedia(item);
          onClose();
        },
      });
    }

    // 4. Récits & chapitres éditoriaux
    const matchedChapters = chapters
      .filter((ch) => {
        if (!norm) return true;
        return normalizeForSearch(
          [ch.title, ch.subtitle, ch.seriesTitle, ch.periodLabel].filter(Boolean).join(' ')
        ).includes(norm);
      })
      .slice(0, norm ? 5 : 3);

    for (const ch of matchedChapters) {
      list.push({
        id: `chapter-${ch.id}`,
        category: 'story',
        title: ch.title,
        subtitle: [ch.seriesTitle, `Chapitre ${ch.chapterNumber}`, ch.periodLabel]
          .filter(Boolean)
          .join(' · '),
        onSelect: () => {
          onSelectChapter?.(ch.id);
          onClose();
        },
      });
    }

    list.push({
      id: 'story-picker',
      category: 'story',
      title: 'Composer un récit de lignée (A → B)',
      subtitle: 'Choisir deux membres pour ouvrir leur livret illustré',
      onSelect: () => {
        onOpenLineagePicker();
        onClose();
      },
    });

    if (norm && focusPersonId && matchedPeople.length > 0) {
      const firstTarget = matchedPeople.find((p) => p.id !== focusPersonId);
      if (firstTarget) {
        const rel = computeRelationship(focusPersonId, firstTarget.id, people, unions);
        if (rel) {
          list.push({
            id: `story-quick-${firstTarget.id}`,
            category: 'story',
            title: `Raconter la lignée vers ${getDisplayName(firstTarget, false)}`,
            subtitle: `${rel.label} · ${rel.path.length} étapes`,
            onSelect: () => {
              onOpenLineageStory(focusPersonId, firstTarget.id);
              onClose();
            },
          });
        }
      }
    }

    return list;
  }, [
    query,
    people,
    unions,
    media,
    chapters,
    focusPersonId,
    peopleById,
    onSelectPerson,
    onSelectPlace,
    onPreviewMedia,
    onSelectChapter,
    onOpenLineageStory,
    onOpenLineagePicker,
    onClose,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [entries.length, query]);

  if (!isOpen) return null;

  const categoryMeta: Record<PaletteEntry['category'], { label: string; icon: typeof User }> = {
    person: { label: 'Individus', icon: User },
    place: { label: 'Lieux', icon: MapPin },
    archive: { label: 'Archives', icon: Archive },
    story: { label: 'Récits', icon: BookOpen },
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-start justify-center bg-ink/35 px-4 pt-[12vh] backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Palette de recherche"
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-panel)] animate-modal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Champ de recherche */}
        <div className="flex items-center gap-3 border-b border-border px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-muted" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((prev) => (entries.length ? (prev + 1) % entries.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((prev) =>
                  entries.length ? (prev - 1 + entries.length) % entries.length : 0
                );
              } else if (e.key === 'Enter' && entries[activeIndex]) {
                e.preventDefault();
                entries[activeIndex].onSelect();
              } else if (e.key === 'Escape') {
                onClose();
              }
            }}
            placeholder="Rechercher un ancêtre, un lieu, une archive ou un récit…"
            className="flex-1 bg-transparent text-sm text-ink placeholder:text-muted/80 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded-full p-1 text-muted hover:bg-paper hover:text-ink"
              aria-label="Effacer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex rounded border border-border bg-paper px-1.5 py-0.5 text-[10px] font-medium text-muted">
            Échap
          </kbd>
        </div>

        {/* Liste des résultats */}
        <div className="max-h-[58vh] overflow-y-auto p-2">
          {entries.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-muted">
              Aucun résultat pour « {query.trim()} ».
            </p>
          ) : (
            <ul className="space-y-0.5">
              {entries.map((entry, idx) => {
                const prevCategory = idx > 0 ? entries[idx - 1].category : null;
                const showHeader = entry.category !== prevCategory;
                const meta = categoryMeta[entry.category];
                const Icon = meta.icon;
                const isActive = idx === activeIndex;

                return (
                  <li key={entry.id}>
                    {showHeader && (
                      <div className="px-3 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted first:pt-1">
                        {meta.label}
                      </div>
                    )}
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={entry.onSelect}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                        isActive ? 'bg-sage-soft text-ink' : 'text-ink hover:bg-paper'
                      }`}
                    >
                      <div
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                          entry.category === 'story' || entry.category === 'archive'
                            ? 'border-gold/30 bg-gold-soft/70 text-[#7E6034]'
                            : 'border-border bg-paper text-sage'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-serif text-[14.5px] font-medium leading-tight">
                          {entry.title}
                        </p>
                        {entry.subtitle && (
                          <p className="truncate text-[11px] text-muted">{entry.subtitle}</p>
                        )}
                      </div>
                      {isActive && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-sage" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
