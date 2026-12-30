import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  AtSign,
  Check,
  FileText,
  Heading2,
  Loader2,
  MapPin,
  Plus,
  Quote,
  Save,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchAnnotationsForMediaIds } from '../services/dataService';
import type { AiChapterDraftResult } from '../services/aiAssistantService';
import type {
  ArtifactAnnotation,
  MediaItem,
  NarrativeBlock,
  NarrativeChapter,
  Person,
  Union,
} from '../types/genealogy';
import { generateId, getDisplayName, normalizeForSearch } from '../utils/formatters';
import { extractMentionedPersonIds } from '../utils/narrativeParser';
import { AiChapterDraftModal } from './AiChapterDraftModal';

interface NarrativeEditorProps {
  initialChapter: NarrativeChapter | null;
  defaultSeriesTitle?: string;
  defaultChapterNumber?: number;
  openAiOnMount?: boolean;
  people: Person[];
  unions: Union[];
  media: MediaItem[];
  focusPersonId: string | null;
  onCancel: () => void;
  onSave: (
    payload: Omit<NarrativeChapter, 'id' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onDelete: (chapterId: string) => Promise<void>;
}

export function NarrativeEditor({
  initialChapter,
  defaultSeriesTitle = 'Chroniques familiales',
  defaultChapterNumber = 1,
  openAiOnMount = false,
  people,
  unions,
  media,
  focusPersonId,
  onCancel,
  onSave,
  onDelete,
}: NarrativeEditorProps) {
  const [seriesTitle, setSeriesTitle] = useState(
    initialChapter?.seriesTitle ?? defaultSeriesTitle
  );
  const [chapterNumberText, setChapterNumberText] = useState(
    String(initialChapter?.chapterNumber ?? defaultChapterNumber)
  );
  const [periodLabel, setPeriodLabel] = useState(initialChapter?.periodLabel ?? '');
  const [title, setTitle] = useState(initialChapter?.title ?? '');
  const [subtitle, setSubtitle] = useState(initialChapter?.subtitle ?? '');
  const [personIds, setPersonIds] = useState<string[]>(initialChapter?.personIds ?? []);
  const [blocks, setBlocks] = useState<NarrativeBlock[]>(
    initialChapter?.contentBlocks && initialChapter.contentBlocks.length > 0
      ? initialChapter.contentBlocks
      : [{ id: generateId(), type: 'paragraph', text: '' }]
  );

  const [annotationsByMedia, setAnnotationsByMedia] = useState<Map<string, ArtifactAnnotation[]>>(
    () => new Map()
  );
  const [mentionPickerBlockId, setMentionPickerBlockId] = useState<string | null>(null);
  const [mentionQuery, setMentionQuery] = useState('');
  const [chapterPersonQuery, setChapterPersonQuery] = useState('');
  const [isAiModalOpen, setIsAiModalOpen] = useState(openAiOnMount);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const textareaRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map());

  const sortedPeople = useMemo(
    () =>
      [...people].sort((a, b) =>
        getDisplayName(a, false).localeCompare(getDisplayName(b, false), 'fr')
      ),
    [people]
  );

  const geocodedPeople = useMemo(
    () =>
      sortedPeople.filter(
        (p) => typeof p.birthLat === 'number' && typeof p.birthLng === 'number'
      ),
    [sortedPeople]
  );

  const filteredChapterPeople = useMemo(() => {
    const q = normalizeForSearch(chapterPersonQuery);
    if (!q) return sortedPeople.slice(0, 36);
    return sortedPeople.filter((p) =>
      normalizeForSearch(`${p.firstName} ${p.middleNames ?? ''} ${p.lastName} ${p.maidenName ?? ''}`).includes(q)
    );
  }, [sortedPeople, chapterPersonQuery]);

  const filteredMentionPeople = useMemo(() => {
    const q = normalizeForSearch(mentionQuery);
    if (!q) return sortedPeople.slice(0, 14);
    return sortedPeople
      .filter((p) =>
        normalizeForSearch(`${p.firstName} ${p.middleNames ?? ''} ${p.lastName} ${p.maidenName ?? ''}`).includes(q)
      )
      .slice(0, 14);
  }, [sortedPeople, mentionQuery]);

  // Charge les annotations des archives sélectionnées dans les blocs artifact_excerpt
  const excerptMediaIdsKey = useMemo(() => {
    const ids = blocks
      .filter((b): b is Extract<NarrativeBlock, { type: 'artifact_excerpt' }> => b.type === 'artifact_excerpt')
      .map((b) => b.mediaId)
      .filter(Boolean);
    return Array.from(new Set(ids)).sort().join(',');
  }, [blocks]);

  useEffect(() => {
    const ids = excerptMediaIdsKey ? excerptMediaIdsKey.split(',') : [];
    const missing = ids.filter((id) => !annotationsByMedia.has(id));
    if (missing.length === 0) return;

    let cancelled = false;
    fetchAnnotationsForMediaIds(missing)
      .then((list) => {
        if (cancelled) return;
        setAnnotationsByMedia((prev) => {
          const next = new Map(prev);
          for (const id of missing) {
            if (!next.has(id)) next.set(id, []);
          }
          for (const ann of list) {
            const arr = next.get(ann.mediaId) ?? [];
            arr.push(ann);
            next.set(ann.mediaId, arr);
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
  }, [excerptMediaIdsKey, annotationsByMedia]);

  const updateBlock = (blockId: string, updater: (block: NarrativeBlock) => NarrativeBlock) => {
    setBlocks((prev) => prev.map((b) => (b.id === blockId ? updater(b) : b)));
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    setBlocks((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const removeBlock = (blockId: string) => {
    setBlocks((prev) => prev.filter((b) => b.id !== blockId));
  };

  const addBlock = (type: NarrativeBlock['type']) => {
    const id = generateId();
    let newBlock: NarrativeBlock;
    switch (type) {
      case 'paragraph':
        newBlock = { id, type: 'paragraph', text: '', footnotes: [] };
        break;
      case 'heading':
        newBlock = { id, type: 'heading', text: '' };
        break;
      case 'quote':
        newBlock = { id, type: 'quote', text: '', attribution: '' };
        break;
      case 'artifact_excerpt':
        newBlock = {
          id,
          type: 'artifact_excerpt',
          mediaId: media[0]?.id ?? '',
          caption: '',
          layout: 'wide',
        };
        break;
      case 'mini_map':
        newBlock = {
          id,
          type: 'mini_map',
          title: 'Géographie de ce chapitre',
          caption: '',
          personIds: personIds.filter((pid) => geocodedPeople.some((gp) => gp.id === pid)),
          showTrajectory: true,
        };
        break;
    }
    setBlocks((prev) => [...prev, newBlock]);
  };

  const insertAtCursor = (blockId: string, snippet: string, currentText: string) => {
    const textarea = textareaRefs.current.get(blockId);
    if (!textarea) {
      updateBlock(blockId, (b) =>
        b.type === 'paragraph' ? { ...b, text: `${currentText}${snippet}` } : b
      );
      return;
    }
    const start = textarea.selectionStart ?? currentText.length;
    const end = textarea.selectionEnd ?? currentText.length;
    const nextText = `${currentText.slice(0, start)}${snippet}${currentText.slice(end)}`;
    updateBlock(blockId, (b) => (b.type === 'paragraph' ? { ...b, text: nextText } : b));
    window.requestAnimationFrame(() => {
      textarea.focus();
      const pos = start + snippet.length;
      textarea.setSelectionRange(pos, pos);
    });
  };

  const handleInsertMention = (block: Extract<NarrativeBlock, { type: 'paragraph' }>, person: Person) => {
    const display = getDisplayName(person, false);
    insertAtCursor(block.id, `[[${display}|${person.id}]]`, block.text);
    setPersonIds((prev) => (prev.includes(person.id) ? prev : [...prev, person.id]));
    setMentionPickerBlockId(null);
    setMentionQuery('');
  };

  const handleAddFootnote = (block: Extract<NarrativeBlock, { type: 'paragraph' }>) => {
    const existing = block.footnotes ?? [];
    const nextNum = existing.length + 1;
    const fnId = String(nextNum);
    insertAtCursor(block.id, `[^${fnId}]`, block.text);
    updateBlock(block.id, (b) =>
      b.type === 'paragraph'
        ? { ...b, footnotes: [...(b.footnotes ?? []), { id: fnId, text: '' }] }
        : b
    );
  };

  const handleApplyAiDraft = (draft: AiChapterDraftResult, aiPersonIds: string[]) => {
    if (draft.seriesTitle) setSeriesTitle(draft.seriesTitle);
    if (draft.periodLabel) setPeriodLabel(draft.periodLabel);
    setTitle(draft.title);
    setSubtitle(draft.subtitle ?? '');
    setBlocks(draft.contentBlocks);
    setPersonIds((prev) =>
      Array.from(
        new Set([...prev, ...aiPersonIds, ...extractMentionedPersonIds(draft.contentBlocks)])
      )
    );
  };

  const handleSave = async () => {
    setError(null);
    if (!title.trim()) {
      setError('Veuillez donner un titre à ce chapitre.');
      return;
    }

    const parsedNum = Number.parseInt(chapterNumberText.trim(), 10);
    const chapterNumber = Number.isFinite(parsedNum) && parsedNum > 0 ? parsedNum : 1;
    const mergedPersonIds = Array.from(
      new Set([...personIds, ...extractMentionedPersonIds(blocks)])
    );

    const cleanedBlocks = blocks.filter((b) => {
      if (b.type === 'paragraph' || b.type === 'heading' || b.type === 'quote') {
        return b.text.trim().length > 0;
      }
      if (b.type === 'artifact_excerpt') {
        return Boolean(b.mediaId);
      }
      return true;
    });

    setIsSaving(true);
    try {
      await onSave(
        {
          seriesTitle: seriesTitle.trim() || 'Chroniques familiales',
          chapterNumber,
          periodLabel: periodLabel.trim() || undefined,
          title: title.trim(),
          subtitle: subtitle.trim() || undefined,
          contentBlocks: cleanedBlocks,
          personIds: mergedPersonIds,
        },
        initialChapter?.id
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'enregistrer ce chapitre.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialChapter) return;
    setIsSaving(true);
    setError(null);
    try {
      await onDelete(initialChapter.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de supprimer ce chapitre.');
      setIsSaving(false);
    }
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-paper px-5 pb-32 pt-20 sm:px-8">
      <div className="mx-auto max-w-[780px] space-y-6">
        {/* Barre supérieure de l'éditeur */}
        <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-border bg-card/95 px-4 py-2.5 shadow-[var(--shadow-float)] backdrop-blur-md">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-muted transition-colors hover:bg-paper hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Retour à la lecture
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsAiModalOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-gold/45 bg-gold-soft px-3.5 text-xs font-medium text-[#6D5025] transition-colors hover:bg-gold/20"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Rédiger un brouillon avec l&apos;IA
            </button>

            {initialChapter &&
              (!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={isSaving}
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-red-200 bg-red-50/70 px-3 text-xs font-medium text-red-800 hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Supprimer
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleDelete()}
                    disabled={isSaving}
                    className="h-8 rounded-full bg-red-700 px-3 text-[11px] font-medium text-white hover:bg-red-800"
                  >
                    Confirmer
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="h-8 rounded-full border border-border px-2.5 text-[11px] text-muted hover:text-ink"
                  >
                    Annuler
                  </button>
                </div>
              ))}

            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-ink px-4 text-xs font-medium text-paper transition-colors hover:bg-sage disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Enregistrer
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
            {error}
          </div>
        )}

        {/* Métadonnées du chapitre */}
        <section className="space-y-4 rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)]">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_92px_180px]">
            <label className="block space-y-1">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
                Série / Recueil
              </span>
              <input
                type="text"
                value={seriesTitle}
                onChange={(e) => setSeriesTitle(e.target.value)}
                placeholder="Chroniques familiales"
                className="h-9 w-full rounded-xl border border-border bg-paper px-3 text-xs text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
                Chapitre n°
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={chapterNumberText}
                onChange={(e) =>
                  setChapterNumberText(e.target.value.replace(/[^\d]/g, '').slice(0, 3))
                }
                placeholder="1"
                className="h-9 w-full rounded-xl border border-border bg-paper px-3 text-xs text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
                Période (optionnel)
              </span>
              <input
                type="text"
                value={periodLabel}
                onChange={(e) => setPeriodLabel(e.target.value)}
                placeholder="Ex. 1871–1945"
                className="h-9 w-full rounded-xl border border-border bg-paper px-3 text-xs text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </label>
          </div>

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Titre du chapitre…"
            className="w-full border-b border-border bg-transparent pb-2 font-serif text-3xl font-normal text-ink placeholder:text-muted/50 focus:border-gold focus:outline-none"
          />

          <input
            type="text"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="Sous-titre ou chapô éditorial (optionnel)…"
            className="w-full bg-transparent font-serif text-base italic text-muted placeholder:text-muted/50 focus:outline-none"
          />

          {/* Personnes liées au chapitre */}
          <div className="space-y-2 border-t border-border/70 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
                Personnes évoquées ({personIds.length})
              </span>
              <input
                type="text"
                value={chapterPersonQuery}
                onChange={(e) => setChapterPersonQuery(e.target.value)}
                placeholder="Filtrer…"
                className="h-7 w-40 rounded-lg border border-border bg-paper px-2.5 text-[11px] text-ink focus:border-sage focus:outline-none"
              />
            </div>
            <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
              {filteredChapterPeople.map((p) => {
                const active = personIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      setPersonIds((prev) =>
                        prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                      active
                        ? 'border-ink bg-ink text-paper'
                        : 'border-border bg-paper text-ink hover:border-border-strong'
                    }`}
                  >
                    {active && <Check className="h-2.5 w-2.5" />}
                    {getDisplayName(p, false)}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Liste des blocs éditoriaux */}
        <section className="space-y-4">
          {blocks.map((block, index) => (
            <div
              key={block.id}
              className="rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-card)]"
            >
              {/* En-tête du bloc */}
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
                  {block.type === 'paragraph' && (
                    <>
                      <Type className="h-3.5 w-3.5 text-sage" /> Paragraphe
                    </>
                  )}
                  {block.type === 'heading' && (
                    <>
                      <Heading2 className="h-3.5 w-3.5 text-ink" /> Intertitre
                    </>
                  )}
                  {block.type === 'quote' && (
                    <>
                      <Quote className="h-3.5 w-3.5 text-gold" /> Citation
                    </>
                  )}
                  {block.type === 'artifact_excerpt' && (
                    <>
                      <FileText className="h-3.5 w-3.5 text-gold" /> Extrait d&apos;archive
                    </>
                  )}
                  {block.type === 'mini_map' && (
                    <>
                      <MapPin className="h-3.5 w-3.5 text-sage" /> Mini-carte
                    </>
                  )}
                </span>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => moveBlock(index, -1)}
                    title="Monter ce bloc"
                    className="rounded-full p-1 text-muted hover:bg-paper hover:text-ink disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={index === blocks.length - 1}
                    onClick={() => moveBlock(index, 1)}
                    title="Descendre ce bloc"
                    className="rounded-full p-1 text-muted hover:bg-paper hover:text-ink disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeBlock(block.id)}
                    title="Supprimer ce bloc"
                    className="rounded-full p-1 text-muted hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Corps selon le type */}
              {block.type === 'paragraph' && (
                <div className="space-y-3">
                  <textarea
                    ref={(el) => {
                      if (el) textareaRefs.current.set(block.id, el);
                      else textareaRefs.current.delete(block.id);
                    }}
                    rows={5}
                    value={block.text}
                    onChange={(e) =>
                      updateBlock(block.id, (b) =>
                        b.type === 'paragraph' ? { ...b, text: e.target.value } : b
                      )
                    }
                    placeholder="Écrivez votre récit… Utilisez « @ Mentionner » pour créer un lien doré vers une fiche."
                    className="w-full resize-y rounded-xl border border-border bg-paper/70 px-3.5 py-2.5 font-serif text-[15.5px] leading-relaxed text-ink placeholder:font-sans placeholder:text-xs placeholder:text-muted/70 focus:border-sage focus:bg-card focus:outline-none"
                  />

                  <div className="relative flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMentionPickerBlockId((prev) => (prev === block.id ? null : block.id));
                        setMentionQuery('');
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-full border border-gold/40 bg-gold-soft/60 px-2.5 text-[11px] font-medium text-[#6D5025] hover:bg-gold-soft"
                    >
                      <AtSign className="h-3 w-3" />
                      Mentionner un ancêtre
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAddFootnote(block)}
                      className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-paper px-2.5 text-[11px] font-medium text-ink hover:bg-card"
                    >
                      <Plus className="h-3 w-3 text-muted" />
                      Note de bas de page
                    </button>

                    {mentionPickerBlockId === block.id && (
                      <div className="absolute left-0 top-[calc(100%+6px)] z-30 w-72 rounded-xl border border-border bg-card p-2 shadow-[var(--shadow-panel)]">
                        <div className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-border bg-paper px-2">
                          <input
                            type="text"
                            autoFocus
                            value={mentionQuery}
                            onChange={(e) => setMentionQuery(e.target.value)}
                            placeholder="Nom de l'ancêtre…"
                            className="h-7 flex-1 bg-transparent text-xs text-ink focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setMentionPickerBlockId(null)}
                            className="text-muted hover:text-ink"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="max-h-44 space-y-0.5 overflow-y-auto">
                          {filteredMentionPeople.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleInsertMention(block, p)}
                              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-ink hover:bg-sage-soft/60"
                            >
                              <span className="truncate font-serif font-medium">
                                {getDisplayName(p, false)}
                              </span>
                              {p.birthYear && (
                                <span className="ml-2 text-[10.5px] text-muted">{p.birthYear}</span>
                              )}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Mini-éditeur de notes de bas de page */}
                  {block.footnotes && block.footnotes.length > 0 && (
                    <div className="space-y-1.5 rounded-xl border border-border/80 bg-paper/60 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                        Notes de ce paragraphe
                      </p>
                      {block.footnotes.map((fn) => (
                        <div key={fn.id} className="flex items-center gap-2">
                          <span className="w-8 shrink-0 font-mono text-[10.5px] text-[#7E6034]">
                            [^{fn.id}]
                          </span>
                          <input
                            type="text"
                            value={fn.text}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.type === 'paragraph'
                                  ? {
                                      ...b,
                                      footnotes: (b.footnotes ?? []).map((item) =>
                                        item.id === fn.id ? { ...item, text: e.target.value } : item
                                      ),
                                    }
                                  : b
                              )
                            }
                            placeholder="Source ou précision historique…"
                            className="h-8 flex-1 rounded-lg border border-border bg-card px-2.5 text-xs text-ink focus:border-sage focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateBlock(block.id, (b) =>
                                b.type === 'paragraph'
                                  ? {
                                      ...b,
                                      footnotes: (b.footnotes ?? []).filter(
                                        (item) => item.id !== fn.id
                                      ),
                                    }
                                  : b
                              )
                            }
                            className="rounded p-1 text-muted hover:text-red-700"
                            aria-label="Retirer cette note"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {block.type === 'heading' && (
                <input
                  type="text"
                  value={block.text}
                  onChange={(e) =>
                    updateBlock(block.id, (b) =>
                      b.type === 'heading' ? { ...b, text: e.target.value } : b
                    )
                  }
                  placeholder="Titre de section…"
                  className="h-10 w-full rounded-xl border border-border bg-paper/70 px-3.5 font-serif text-xl text-ink focus:border-sage focus:bg-card focus:outline-none"
                />
              )}

              {block.type === 'quote' && (
                <div className="space-y-2.5 border-l-2 border-gold pl-4">
                  <textarea
                    rows={3}
                    value={block.text}
                    onChange={(e) =>
                      updateBlock(block.id, (b) =>
                        b.type === 'quote' ? { ...b, text: e.target.value } : b
                      )
                    }
                    placeholder="Extrait d'acte, lettre ou parole mémorable…"
                    className="w-full resize-y rounded-xl border border-border bg-paper/70 px-3 py-2 font-serif text-base italic text-ink focus:border-sage focus:bg-card focus:outline-none"
                  />
                  <input
                    type="text"
                    value={block.attribution ?? ''}
                    onChange={(e) =>
                      updateBlock(block.id, (b) =>
                        b.type === 'quote' ? { ...b, attribution: e.target.value } : b
                      )
                    }
                    placeholder="Source / Attribution (optionnel)"
                    className="h-8 w-full rounded-lg border border-border bg-paper/70 px-3 text-xs text-muted focus:border-sage focus:bg-card focus:text-ink focus:outline-none"
                  />
                </div>
              )}

              {block.type === 'artifact_excerpt' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block space-y-1">
                      <span className="text-[10.5px] font-medium text-muted">Archive</span>
                      <select
                        value={block.mediaId}
                        onChange={(e) =>
                          updateBlock(block.id, (b) =>
                            b.type === 'artifact_excerpt'
                              ? { ...b, mediaId: e.target.value, annotationId: undefined }
                              : b
                          )
                        }
                        className="h-9 w-full rounded-xl border border-border bg-paper px-3 text-xs text-ink focus:border-sage focus:outline-none"
                      >
                        <option value="">Choisir une archive…</option>
                        {media.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.eventYear ? `[${m.eventYear}] ` : ''}
                            {m.title}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[10.5px] font-medium text-muted">
                        Zoom sur un repère (optionnel)
                      </span>
                      <select
                        value={block.annotationId ?? ''}
                        onChange={(e) =>
                          updateBlock(block.id, (b) =>
                            b.type === 'artifact_excerpt'
                              ? { ...b, annotationId: e.target.value || undefined }
                              : b
                          )
                        }
                        disabled={!block.mediaId}
                        className="h-9 w-full rounded-xl border border-border bg-paper px-3 text-xs text-ink focus:border-sage focus:outline-none disabled:opacity-50"
                      >
                        <option value="">Document entier</option>
                        {(annotationsByMedia.get(block.mediaId) ?? []).map((ann) => (
                          <option key={ann.id} value={ann.id}>
                            {ann.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_140px]">
                    <input
                      type="text"
                      value={block.caption ?? ''}
                      onChange={(e) =>
                        updateBlock(block.id, (b) =>
                          b.type === 'artifact_excerpt' ? { ...b, caption: e.target.value } : b
                        )
                      }
                      placeholder="Légende éditoriale sous l'image…"
                      className="h-9 w-full rounded-xl border border-border bg-paper px-3 text-xs text-ink focus:border-sage focus:outline-none"
                    />
                    <select
                      value={block.layout ?? 'wide'}
                      onChange={(e) =>
                        updateBlock(block.id, (b) =>
                          b.type === 'artifact_excerpt'
                            ? { ...b, layout: e.target.value === 'inset' ? 'inset' : 'wide' }
                            : b
                        )
                      }
                      className="h-9 rounded-xl border border-border bg-paper px-3 text-xs text-ink focus:border-sage focus:outline-none"
                    >
                      <option value="wide">Format large</option>
                      <option value="inset">Format encadré</option>
                    </select>
                  </div>
                </div>
              )}

              {block.type === 'mini_map' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      value={block.title ?? ''}
                      onChange={(e) =>
                        updateBlock(block.id, (b) =>
                          b.type === 'mini_map' ? { ...b, title: e.target.value } : b
                        )
                      }
                      placeholder="Titre de la carte…"
                      className="h-9 rounded-xl border border-border bg-paper px-3 text-xs text-ink focus:border-sage focus:outline-none"
                    />
                    <input
                      type="text"
                      value={block.caption ?? ''}
                      onChange={(e) =>
                        updateBlock(block.id, (b) =>
                          b.type === 'mini_map' ? { ...b, caption: e.target.value } : b
                        )
                      }
                      placeholder="Légende sous la carte…"
                      className="h-9 rounded-xl border border-border bg-paper px-3 text-xs text-ink focus:border-sage focus:outline-none"
                    />
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={block.showTrajectory !== false}
                      onChange={(e) =>
                        updateBlock(block.id, (b) =>
                          b.type === 'mini_map' ? { ...b, showTrajectory: e.target.checked } : b
                        )
                      }
                      className="h-3.5 w-3.5 accent-gold"
                    />
                    Afficher les trajectoires familiales
                  </label>

                  <div className="space-y-1.5">
                    <span className="text-[10.5px] font-medium text-muted">
                      Ancêtres géolocalisés affichés ({block.personIds.length})
                    </span>
                    {geocodedPeople.length === 0 ? (
                      <p className="text-[11px] text-muted">
                        Aucun membre n&apos;a encore de coordonnées GPS. Localisez-les dans
                        l&apos;onglet Lieux.
                      </p>
                    ) : (
                      <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-border bg-paper/60 p-2">
                        {geocodedPeople.map((p) => {
                          const active = block.personIds.includes(p.id);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() =>
                                updateBlock(block.id, (b) => {
                                  if (b.type !== 'mini_map') return b;
                                  return {
                                    ...b,
                                    personIds: b.personIds.includes(p.id)
                                      ? b.personIds.filter((id) => id !== p.id)
                                      : [...b.personIds, p.id],
                                  };
                                })
                              }
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                                active
                                  ? 'border-ink bg-ink text-paper'
                                  : 'border-border bg-card text-ink hover:border-border-strong'
                              }`}
                            >
                              {active && <Check className="h-2.5 w-2.5" />}
                              {getDisplayName(p, false)}
                              <span className={active ? 'text-paper/70' : 'text-muted'}>
                                · {p.birthPlace}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </section>

        {/* Barre + Ajouter un bloc */}
        <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-dashed border-border-strong bg-card/70 p-4">
          <span className="mr-1 text-[11px] font-medium text-muted">+ Ajouter un bloc :</span>
          {(
            [
              { type: 'paragraph', label: 'Paragraphe', icon: Type },
              { type: 'heading', label: 'Intertitre', icon: Heading2 },
              { type: 'quote', label: 'Citation', icon: Quote },
              { type: 'artifact_excerpt', label: "Extrait d'archive", icon: FileText },
              { type: 'mini_map', label: 'Mini-carte', icon: MapPin },
            ] as const
          ).map(({ type, label, icon: Icon }) => (
            <button
              key={type}
              type="button"
              onClick={() => addBlock(type)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-medium text-ink transition-colors hover:border-border-strong hover:bg-paper"
            >
              <Icon className="h-3.5 w-3.5 text-muted" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <AiChapterDraftModal
        isOpen={isAiModalOpen}
        people={people}
        unions={unions}
        media={media}
        focusPersonId={focusPersonId}
        defaultPersonIds={personIds}
        onClose={() => setIsAiModalOpen(false)}
        onApplyDraft={handleApplyAiDraft}
      />
    </div>
  );
}
