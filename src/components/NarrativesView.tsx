import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronDown,
  Edit3,
  Plus,
  Printer,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchAnnotationsForMediaIds } from '../services/dataService';
import type {
  ArtifactAnnotation,
  MediaItem,
  NarrativeBlock,
  NarrativeChapter,
  Person,
  Union,
} from '../types/genealogy';
import { formatLifespan, getDisplayName } from '../utils/formatters';
import {
  collectChapterFootnotes,
  extractMentionedPersonIds,
  parseParagraphTokens,
} from '../utils/narrativeParser';
import { ArtifactExcerptBlock } from './ArtifactExcerptBlock';
import { NarrativeEditor } from './NarrativeEditor';
import { NarrativeMiniMap } from './NarrativeMiniMap';

interface NarrativesViewProps {
  chapters: NarrativeChapter[];
  activeChapterId: string | null;
  people: Person[];
  unions: Union[];
  media: MediaItem[];
  focusPersonId: string | null;
  selectedPersonId: string | null;
  onChangeActiveChapter: (chapterId: string | null) => void;
  onSelectPerson: (personId: string) => void;
  onOpenArtifact: (item: MediaItem, orderedList: MediaItem[], annotationId?: string) => void;
  onOpenLineagePicker: () => void;
  onSaveChapter: (
    payload: Omit<NarrativeChapter, 'id' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<NarrativeChapter>;
  onDeleteChapter: (chapterId: string) => Promise<void>;
}

export function NarrativesView({
  chapters,
  activeChapterId,
  people,
  unions,
  media,
  focusPersonId,
  selectedPersonId,
  onChangeActiveChapter,
  onSelectPerson,
  onOpenArtifact,
  onOpenLineagePicker,
  onSaveChapter,
  onDeleteChapter,
}: NarrativesViewProps) {
  const [mode, setMode] = useState<'read' | 'edit'>('read');
  const [editingChapter, setEditingChapter] = useState<NarrativeChapter | null>(null);
  const [openAiOnMount, setOpenAiOnMount] = useState(false);
  const [isTocOpen, setIsTocOpen] = useState(false);
  const [activeFootnoteKey, setActiveFootnoteKey] = useState<string | null>(null);
  const [highlightedFootnoteKey, setHighlightedFootnoteKey] = useState<string | null>(null);
  const [annotationsById, setAnnotationsById] = useState<Map<string, ArtifactAnnotation>>(
    () => new Map()
  );

  const tocRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media]);

  const activeIndex = useMemo(() => {
    if (chapters.length === 0) return -1;
    if (!activeChapterId) return 0;
    const found = chapters.findIndex((c) => c.id === activeChapterId);
    return found >= 0 ? found : 0;
  }, [chapters, activeChapterId]);

  const activeChapter = activeIndex >= 0 ? chapters[activeIndex] : null;
  const prevChapter = activeIndex > 0 ? chapters[activeIndex - 1] : null;
  const nextChapter =
    activeIndex >= 0 && activeIndex < chapters.length - 1 ? chapters[activeIndex + 1] : null;

  // Regroupe les chapitres par série pour le Sommaire
  const seriesGroups = useMemo(() => {
    const map = new Map<string, NarrativeChapter[]>();
    for (const ch of chapters) {
      const key = ch.seriesTitle?.trim() || 'Chroniques familiales';
      const list = map.get(key) ?? [];
      list.push(ch);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([series, items]) => ({
      series,
      items: [...items].sort((a, b) => a.chapterNumber - b.chapterNumber),
    }));
  }, [chapters]);

  // Charge les annotations référencées par les blocs artifact_excerpt du chapitre actif
  const chapterExcerptMediaKey = useMemo(() => {
    if (!activeChapter) return '';
    const ids = activeChapter.contentBlocks
      .filter((b): b is Extract<NarrativeBlock, { type: 'artifact_excerpt' }> => b.type === 'artifact_excerpt')
      .map((b) => b.mediaId)
      .filter(Boolean);
    return Array.from(new Set(ids)).sort().join(',');
  }, [activeChapter]);

  useEffect(() => {
    const ids = chapterExcerptMediaKey ? chapterExcerptMediaKey.split(',') : [];
    if (ids.length === 0) return;

    let cancelled = false;
    fetchAnnotationsForMediaIds(ids)
      .then((list) => {
        if (cancelled) return;
        setAnnotationsById((prev) => {
          const next = new Map(prev);
          for (const ann of list) {
            next.set(ann.id, ann);
          }
          return next;
        });
      })
      .catch(() => {
        // Non bloquant
      });
    return () => {
      cancelled = true;
    };
  }, [chapterExcerptMediaKey]);

  // Ferme le sommaire au clic extérieur
  useEffect(() => {
    if (!isTocOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (tocRef.current && !tocRef.current.contains(e.target as Node)) {
        setIsTocOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isTocOpen]);

  // Remonte en haut lors du changement de chapitre
  useEffect(() => {
    setActiveFootnoteKey(null);
    setHighlightedFootnoteKey(null);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeChapter?.id]);

  // Personnes évoquées (personIds + mentions inline dans le texte)
  const chapterPeople = useMemo(() => {
    if (!activeChapter) return [];
    const ids = Array.from(
      new Set([...activeChapter.personIds, ...extractMentionedPersonIds(activeChapter.contentBlocks)])
    );
    return ids
      .map((id) => peopleById.get(id))
      .filter((p): p is Person => Boolean(p));
  }, [activeChapter, peopleById]);

  const orderedChapterMedia = useMemo(() => {
    if (!activeChapter) return media;
    const ids = activeChapter.contentBlocks
      .filter((b): b is Extract<NarrativeBlock, { type: 'artifact_excerpt' }> => b.type === 'artifact_excerpt')
      .map((b) => b.mediaId);
    const list = Array.from(new Set(ids))
      .map((id) => mediaById.get(id))
      .filter((m): m is MediaItem => Boolean(m));
    return list.length > 0 ? list : media;
  }, [activeChapter, mediaById, media]);

  const footnotes = useMemo(
    () =>
      activeChapter
        ? collectChapterFootnotes(activeChapter.contentBlocks)
        : { list: [], byKey: new Map() },
    [activeChapter]
  );

  const firstParagraphId = useMemo(() => {
    if (!activeChapter) return null;
    const first = activeChapter.contentBlocks.find((b) => b.type === 'paragraph');
    return first?.id ?? null;
  }, [activeChapter]);

  const startNewChapter = (withAi: boolean) => {
    setEditingChapter(null);
    setOpenAiOnMount(withAi);
    setIsTocOpen(false);
    setMode('edit');
  };

  const startEditCurrentChapter = () => {
    if (!activeChapter) return;
    setEditingChapter(activeChapter);
    setOpenAiOnMount(false);
    setIsTocOpen(false);
    setMode('edit');
  };

  const handleSaveFromEditor = async (
    payload: Omit<NarrativeChapter, 'id' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const saved = await onSaveChapter(payload, existingId);
    onChangeActiveChapter(saved.id);
    setMode('read');
    setEditingChapter(null);
    setOpenAiOnMount(false);
  };

  const handleDeleteFromEditor = async (chapterId: string) => {
    await onDeleteChapter(chapterId);
    setMode('read');
    setEditingChapter(null);
    setOpenAiOnMount(false);
  };

  const jumpToFootnote = (key: string) => {
    setActiveFootnoteKey(null);
    setHighlightedFootnoteKey(key);
    const el = document.getElementById(`narrative-fn-${key}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    window.setTimeout(() => {
      setHighlightedFootnoteKey((curr) => (curr === key ? null : curr));
    }, 2600);
  };

  if (mode === 'edit') {
    return (
      <NarrativeEditor
        initialChapter={editingChapter}
        defaultSeriesTitle={activeChapter?.seriesTitle ?? 'Chroniques familiales'}
        defaultChapterNumber={chapters.length + 1}
        openAiOnMount={openAiOnMount}
        people={people}
        unions={unions}
        media={media}
        focusPersonId={focusPersonId}
        onCancel={() => {
          setMode('read');
          setEditingChapter(null);
          setOpenAiOnMount(false);
        }}
        onSave={handleSaveFromEditor}
        onDelete={handleDeleteFromEditor}
      />
    );
  }

  return (
    <div className="narrative-article-root relative h-full w-full overflow-hidden bg-paper">
      {/* Sommaire flottant haut centre */}
      {chapters.length > 0 && (
        <div ref={tocRef} className="no-print pointer-events-auto fixed left-1/2 top-4 z-[380] -translate-x-1/2">
          <button
            type="button"
            onClick={() => setIsTocOpen((prev) => !prev)}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-card/92 px-4 text-[12px] font-medium text-ink shadow-[var(--shadow-float)] backdrop-blur-md transition-colors hover:border-border-strong"
          >
            <span className="font-serif text-[13px]">
              Chapitre {activeIndex + 1} / {chapters.length}
            </span>
            <span className="text-border-strong">·</span>
            <span className="text-muted">Sommaire</span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-muted transition-transform ${
                isTocOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {isTocOpen && (
            <div className="absolute left-1/2 top-[calc(100%+10px)] w-[360px] max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden rounded-2xl border border-border bg-card/98 shadow-[var(--shadow-panel)] backdrop-blur-md animate-modal">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">
                  Sommaire des récits
                </span>
                <button
                  type="button"
                  onClick={() => setIsTocOpen(false)}
                  aria-label="Fermer le sommaire"
                  className="rounded-full p-1 text-muted hover:bg-paper hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="max-h-[55vh] overflow-y-auto p-2 space-y-3">
                {seriesGroups.map(({ series, items }) => (
                  <div key={series}>
                    <p className="px-3 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-gold">
                      {series}
                    </p>
                    <ul className="space-y-0.5">
                      {items.map((ch) => {
                        const isActive = ch.id === activeChapter?.id;
                        return (
                          <li key={ch.id}>
                            <button
                              type="button"
                              onClick={() => {
                                onChangeActiveChapter(ch.id);
                                setIsTocOpen(false);
                              }}
                              className={`flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                                isActive ? 'bg-sage-soft text-ink' : 'text-ink hover:bg-paper'
                              }`}
                            >
                              <span className="mt-0.5 font-serif text-xs text-muted">
                                {String(ch.chapterNumber).padStart(2, '0')}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-serif text-[14.5px] font-medium leading-snug">
                                  {ch.title}
                                </p>
                                <p className="truncate text-[11px] text-muted">
                                  {[
                                    ch.periodLabel,
                                    ch.personIds.length > 0
                                      ? `${ch.personIds.length} personne${ch.personIds.length > 1 ? 's' : ''}`
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-border bg-paper/55 px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsTocOpen(false);
                    onOpenLineagePicker();
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[11px] font-medium text-muted hover:bg-card hover:text-ink"
                >
                  <BookOpen className="h-3 w-3" />
                  Récit de lignée (A → B)
                </button>
                <button
                  type="button"
                  onClick={() => startNewChapter(false)}
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-ink px-3 text-[11px] font-medium text-paper hover:bg-sage"
                >
                  <Plus className="h-3 w-3" />
                  Nouveau chapitre
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* État vide : page d'accueil éditoriale */}
      {!activeChapter ? (
        <div className="flex h-full items-center justify-center overflow-y-auto px-6 py-24">
          <div className="mx-auto max-w-xl text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">
              Livre de famille
            </p>
            <h1 className="mt-3 font-serif text-4xl sm:text-5xl font-normal tracking-tight text-ink">
              Composez vos récits illustrés
            </h1>
            <p className="mx-auto mt-4 max-w-md font-serif text-[16.5px] leading-relaxed text-muted">
              Écrivez de véritables chapitres éditoriaux mêlant portraits d&apos;ancêtres, citations,
              détails d&apos;archives et cartes de migrations.
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => startNewChapter(true)}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-6 text-xs font-medium text-paper shadow-[var(--shadow-float)] transition-colors hover:bg-sage"
              >
                <Sparkles className="h-4 w-4 text-gold-soft" />
                Créer un premier chapitre avec l&apos;IA
              </button>
              <button
                type="button"
                onClick={() => startNewChapter(false)}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-card px-6 text-xs font-medium text-ink shadow-[var(--shadow-card)] transition-colors hover:border-border-strong hover:bg-paper"
              >
                <Edit3 className="h-3.5 w-3.5 text-muted" />
                Écrire manuellement
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenLineagePicker}
              className="mt-7 inline-flex items-center gap-1.5 text-xs text-muted underline-offset-4 transition-colors hover:text-ink hover:underline"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Ou ouvrir le générateur instantané « Récit de lignée » (A → B)
            </button>
          </div>
        </div>
      ) : (
        /* Mode Lecture livre plein écran */
        <div
          ref={scrollContainerRef}
          className="h-full overflow-y-auto px-6 pb-36 pt-24 sm:px-10 print:overflow-visible print:p-0"
        >
          <article className="mx-auto max-w-[700px]">
            {/* En-tête éditorial centré */}
            <header className="mb-12 text-center">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-muted">
                {[
                  activeChapter.seriesTitle,
                  `CHAPITRE ${activeChapter.chapterNumber}`,
                  activeChapter.periodLabel,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>

              <h1 className="mt-4 font-serif text-4xl sm:text-5xl font-normal leading-[1.12] tracking-tight text-ink">
                {activeChapter.title}
              </h1>

              {activeChapter.subtitle && (
                <p className="mx-auto mt-4 max-w-[540px] font-serif text-lg sm:text-[19px] italic leading-relaxed text-muted">
                  {activeChapter.subtitle}
                </p>
              )}

              <div className="mx-auto mt-8 h-px w-20 bg-border-strong" />

              {chapterPeople.length > 0 && (
                <div className="mt-6 flex flex-wrap items-center justify-center gap-1.5">
                  {chapterPeople.map((person) => {
                    const isSelected = person.id === selectedPersonId;
                    return (
                      <button
                        key={person.id}
                        type="button"
                        onClick={() => onSelectPerson(person.id)}
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                          isSelected
                            ? 'border-ink bg-ink text-paper'
                            : 'border-border bg-card text-ink/85 hover:border-gold/60 hover:bg-gold-soft/40'
                        }`}
                      >
                        {getDisplayName(person, false)}
                      </button>
                    );
                  })}
                </div>
              )}
            </header>

            {/* Corps du chapitre */}
            <div className="space-y-6 font-serif text-[18px] leading-[1.82] text-ink">
              {activeChapter.contentBlocks.map((block) => {
                if (block.type === 'paragraph') {
                  const isFirstParagraph = block.id === firstParagraphId;
                  const tokens = parseParagraphTokens(block.text);

                  return (
                    <p
                      key={block.id}
                      className={`narrative-block whitespace-pre-line ${
                        isFirstParagraph
                          ? 'narrative-dropcap first-letter:float-left first-letter:mr-2.5 first-letter:mt-1 first-letter:font-serif first-letter:text-[3.4rem] first-letter:font-normal first-letter:leading-[0.82] first-letter:text-gold'
                          : ''
                      }`}
                    >
                      {tokens.map((tok, idx) => {
                        if (tok.kind === 'text') {
                          return <span key={idx}>{tok.value}</span>;
                        }
                        if (tok.kind === 'mention') {
                          const target = peopleById.get(tok.personId);
                          const tooltip = target
                            ? `${getDisplayName(target, false)} · ${formatLifespan(target)}${
                                target.birthPlace ? ` · ${target.birthPlace}` : ''
                              }`
                            : tok.label;
                          return (
                            <button
                              key={idx}
                              type="button"
                              title={tooltip}
                              onClick={() => {
                                if (target) onSelectPerson(target.id);
                              }}
                              className="inline border-b border-gold/80 font-normal text-ink transition-colors hover:border-gold hover:bg-gold-soft/45 hover:text-ink"
                            >
                              {tok.label}
                            </button>
                          );
                        }

                        // Note de bas de page [^ref]
                        const key = `${block.id}::${tok.refId}`;
                        const resolved = footnotes.byKey.get(key);
                        const label = resolved ? String(resolved.number) : tok.refId;
                        const isOpen = activeFootnoteKey === key;

                        return (
                          <span key={idx} className="relative inline-block">
                            <button
                              type="button"
                              onClick={() =>
                                setActiveFootnoteKey((curr) => (curr === key ? null : key))
                              }
                              aria-label={`Note ${label}`}
                              className="ml-0.5 align-super font-sans text-[11px] font-semibold text-gold transition-colors hover:text-[#6D5025]"
                            >
                              {label}
                            </button>
                            {isOpen && resolved && (
                              <span className="no-print absolute bottom-[calc(100%+6px)] left-1/2 z-40 block w-64 -translate-x-1/2 rounded-xl border border-border bg-card p-3 text-left font-sans text-[11.5px] leading-relaxed text-ink shadow-[var(--shadow-panel)]">
                                <span className="flex items-start justify-between gap-2">
                                  <span className="font-semibold text-gold">Note {resolved.number}</span>
                                  <button
                                    type="button"
                                    onClick={() => setActiveFootnoteKey(null)}
                                    className="text-muted hover:text-ink"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </span>
                                <span className="mt-1 block text-muted">{resolved.text}</span>
                                <button
                                  type="button"
                                  onClick={() => jumpToFootnote(key)}
                                  className="mt-1.5 text-[10.5px] font-medium text-sage hover:underline"
                                >
                                  Voir en bas du chapitre →
                                </button>
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </p>
                  );
                }

                if (block.type === 'heading') {
                  return (
                    <h2
                      key={block.id}
                      className="narrative-block pt-6 font-serif text-2xl sm:text-[26px] font-normal tracking-tight text-ink"
                    >
                      {block.text}
                    </h2>
                  );
                }

                if (block.type === 'quote') {
                  return (
                    <blockquote
                      key={block.id}
                      className="narrative-block my-9 border-l-2 border-gold pl-5 sm:pl-6"
                    >
                      <p className="font-serif text-[19px] sm:text-[21px] italic leading-relaxed text-ink/90">
                        « {block.text} »
                      </p>
                      {block.attribution && (
                        <footer className="mt-2 font-sans text-[11.5px] tracking-wide text-muted">
                          — {block.attribution}
                        </footer>
                      )}
                    </blockquote>
                  );
                }

                if (block.type === 'artifact_excerpt') {
                  const mediaItem = mediaById.get(block.mediaId);
                  const annotation = block.annotationId
                    ? annotationsById.get(block.annotationId)
                    : undefined;
                  return (
                    <ArtifactExcerptBlock
                      key={block.id}
                      mediaItem={mediaItem}
                      annotation={annotation}
                      caption={block.caption}
                      layout={block.layout}
                      onOpenArtifact={(item, annId) =>
                        onOpenArtifact(item, orderedChapterMedia, annId)
                      }
                    />
                  );
                }

                if (block.type === 'mini_map') {
                  return (
                    <NarrativeMiniMap
                      key={block.id}
                      title={block.title}
                      caption={block.caption}
                      personIds={block.personIds}
                      people={people}
                      unions={unions}
                      showTrajectory={block.showTrajectory}
                    />
                  );
                }

                return null;
              })}
            </div>

            {/* Pied de chapitre : Notes & Sources */}
            {footnotes.list.length > 0 && (
              <section className="narrative-block mt-14 border-t border-border pt-6">
                <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted">
                  Notes &amp; Sources
                </h3>
                <ol className="mt-3 space-y-2">
                  {footnotes.list.map((fn) => {
                    const isHighlighted = highlightedFootnoteKey === fn.key;
                    return (
                      <li
                        key={fn.key}
                        id={`narrative-fn-${fn.key}`}
                        className={`flex items-baseline gap-3 rounded-lg px-2 py-1 font-sans text-[12.5px] leading-relaxed transition-colors ${
                          isHighlighted ? 'bg-gold-soft/75 text-ink' : 'text-muted'
                        }`}
                      >
                        <span className="shrink-0 font-semibold text-gold">{fn.number}.</span>
                        <span>{fn.text}</span>
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}

            {/* Navigation chapitre précédent / suivant */}
            {(prevChapter || nextChapter) && (
              <nav
                aria-label="Navigation entre chapitres"
                className="no-print mt-14 flex items-stretch justify-between gap-4 border-t border-border pt-6"
              >
                {prevChapter ? (
                  <button
                    type="button"
                    onClick={() => onChangeActiveChapter(prevChapter.id)}
                    className="group flex max-w-[48%] flex-col items-start text-left"
                  >
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted group-hover:text-ink">
                      <ArrowLeft className="h-3 w-3" />
                      Chapitre précédent
                    </span>
                    <span className="mt-1 font-serif text-[16px] text-ink group-hover:text-sage">
                      {prevChapter.title}
                    </span>
                  </button>
                ) : (
                  <div />
                )}

                {nextChapter ? (
                  <button
                    type="button"
                    onClick={() => onChangeActiveChapter(nextChapter.id)}
                    className="group flex max-w-[48%] flex-col items-end text-right"
                  >
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted group-hover:text-ink">
                      Chapitre suivant
                      <ArrowRight className="h-3 w-3" />
                    </span>
                    <span className="mt-1 font-serif text-[16px] text-ink group-hover:text-sage">
                      {nextChapter.title}
                    </span>
                  </button>
                ) : (
                  <div />
                )}
              </nav>
            )}
          </article>
        </div>
      )}

      {/* Barre d'actions flottante bas droite */}
      {activeChapter && (
        <div className="no-print pointer-events-auto fixed bottom-5 right-5 z-[350] flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-full border border-border bg-card/92 p-1 shadow-[var(--shadow-float)] backdrop-blur-md">
            <button
              type="button"
              onClick={startEditCurrentChapter}
              className="inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium text-ink transition-colors hover:bg-paper"
            >
              <Edit3 className="h-3 w-3 text-muted" />
              Modifier
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium text-ink transition-colors hover:bg-paper"
            >
              <Printer className="h-3 w-3 text-muted" />
              <span className="hidden sm:inline">Imprimer / PDF</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => startNewChapter(false)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-[12px] font-medium text-paper shadow-[var(--shadow-float)] transition-colors hover:bg-ink/90"
          >
            <Plus className="h-3.5 w-3.5" />
            Nouveau chapitre
          </button>
        </div>
      )}
    </div>
  );
}
