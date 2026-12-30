import {
  Check,
  Copy,
  ExternalLink,
  GitBranch,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  AiEdgeError,
  buildGeminiChapterPrompt,
  invokeAiWriteChapter,
  parseGeminiChapterResponse,
  type AiChapterDraftResult,
} from '../services/aiAssistantService';
import type { MediaItem, Person, Union } from '../types/genealogy';
import { getDisplayName, normalizeForSearch } from '../utils/formatters';

interface AiChapterDraftModalProps {
  isOpen: boolean;
  people: Person[];
  unions: Union[];
  media: MediaItem[];
  focusPersonId: string | null;
  defaultPersonIds?: string[];
  onClose: () => void;
  onApplyDraft: (draft: AiChapterDraftResult, selectedPersonIds: string[]) => void;
}

const THEME_SUGGESTIONS = [
  "L'installation de la famille à Metz",
  'Une traversée entre Alsace, Lorraine et Amérique',
  'Portraits de générations au tournant du XXe siècle',
];

function collectDirectAncestors(
  focusPersonId: string | null,
  people: Person[],
  unions: Union[]
): string[] {
  if (!focusPersonId) return [];
  const validIds = new Set(people.map((p) => p.id));
  if (!validIds.has(focusPersonId)) return [];

  const parentsOf = new Map<string, string[]>();
  for (const u of unions) {
    const parents = [u.partner1Id, u.partner2Id].filter(
      (id): id is string => Boolean(id && validIds.has(id))
    );
    for (const c of u.childrenIds) {
      if (!validIds.has(c)) continue;
      const list = parentsOf.get(c) ?? [];
      for (const pid of parents) {
        if (!list.includes(pid)) list.push(pid);
      }
      parentsOf.set(c, list);
    }
  }

  const visited = new Set<string>();
  const queue = [focusPersonId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const pid of parentsOf.get(current) ?? []) {
      if (!visited.has(pid)) queue.push(pid);
    }
  }
  return Array.from(visited);
}

export function AiChapterDraftModal({
  isOpen,
  people,
  unions,
  media,
  focusPersonId,
  defaultPersonIds,
  onClose,
  onApplyDraft,
}: AiChapterDraftModalProps) {
  const [mode, setMode] = useState<'auto' | 'gemini'>('auto');
  const [theme, setTheme] = useState('');
  const [selectedPersonIds, setSelectedPersonIds] = useState<string[]>([]);
  const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>([]);
  const [personQuery, setPersonQuery] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestBridge, setSuggestBridge] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [geminiJsonText, setGeminiJsonText] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setMode('auto');
    setError(null);
    setSuggestBridge(false);
    setCopiedPrompt(false);
    setGeminiJsonText('');
    setPersonQuery('');
    setIsGenerating(false);

    if (defaultPersonIds && defaultPersonIds.length > 0) {
      setSelectedPersonIds(defaultPersonIds);
    } else if (focusPersonId) {
      setSelectedPersonIds([focusPersonId]);
    } else {
      setSelectedPersonIds([]);
    }
    setSelectedMediaIds([]);
  }, [isOpen, defaultPersonIds, focusPersonId]);

  const sortedPeople = useMemo(
    () =>
      [...people].sort((a, b) => {
        const ya = a.birthYear ?? 9999;
        const yb = b.birthYear ?? 9999;
        if (ya !== yb) return ya - yb;
        return getDisplayName(a, false).localeCompare(getDisplayName(b, false), 'fr');
      }),
    [people]
  );

  const filteredPeople = useMemo(() => {
    const q = normalizeForSearch(personQuery);
    if (!q) return sortedPeople.slice(0, 48);
    return sortedPeople.filter((p) =>
      normalizeForSearch(
        `${p.firstName} ${p.middleNames ?? ''} ${p.lastName} ${p.maidenName ?? ''} ${p.birthPlace ?? ''}`
      ).includes(q)
    );
  }, [sortedPeople, personQuery]);

  const suggestedMedia = useMemo(() => {
    const selectedSet = new Set(selectedPersonIds);
    const matching = media.filter((m) => selectedSet.has(m.personId));
    const others = media.filter((m) => !selectedSet.has(m.personId));
    return [...matching, ...others].slice(0, 30);
  }, [media, selectedPersonIds]);

  const selectedPeople = useMemo(
    () => people.filter((p) => selectedPersonIds.includes(p.id)),
    [people, selectedPersonIds]
  );

  const selectedMedia = useMemo(
    () => media.filter((m) => selectedMediaIds.includes(m.id)),
    [media, selectedMediaIds]
  );

  const geminiPrompt = useMemo(
    () =>
      buildGeminiChapterPrompt({
        theme: theme.trim() || 'Portrait historique de la famille',
        persons: selectedPeople,
        media: selectedMedia,
      }),
    [theme, selectedPeople, selectedMedia]
  );

  if (!isOpen) return null;

  const togglePerson = (id: string) => {
    setSelectedPersonIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleMedia = (id: string) => {
    setSelectedMediaIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectDirectLineage = () => {
    const ancestors = collectDirectAncestors(focusPersonId, people, unions);
    if (ancestors.length > 0) {
      setSelectedPersonIds(ancestors);
    }
  };

  const handleGenerateAuto = async () => {
    setError(null);
    setSuggestBridge(false);

    if (!theme.trim()) {
      setError('Veuillez préciser le thème du chapitre.');
      return;
    }
    if (selectedPeople.length === 0) {
      setError('Sélectionnez au moins un ancêtre à intégrer au chapitre.');
      return;
    }

    setIsGenerating(true);
    try {
      const draft = await invokeAiWriteChapter({
        theme: theme.trim(),
        persons: selectedPeople,
        media: selectedMedia,
      });
      onApplyDraft(draft, selectedPersonIds);
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Impossible de générer le brouillon de chapitre.';
      setError(msg);
      if (err instanceof AiEdgeError && err.shouldSuggestBridge) {
        setSuggestBridge(true);
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(geminiPrompt);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2400);
    } catch {
      setError('Accès au presse-papiers refusé.');
    }
  };

  const handleLoadGeminiJson = () => {
    setError(null);
    try {
      const draft = parseGeminiChapterResponse(geminiJsonText, selectedPeople, selectedMedia);
      onApplyDraft(draft, selectedPersonIds);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'JSON Gemini invalide.');
    }
  };

  return (
    <div className="fixed inset-0 z-[1080] flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Rédiger un brouillon de chapitre avec l'IA"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-panel)] animate-modal"
      >
        {/* En-tête */}
        <div className="flex items-start justify-between border-b border-border px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold/30 bg-gold-soft text-[#7E6034]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-serif text-xl font-medium text-ink">
                Rédiger un brouillon avec l&apos;IA
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Composez un chapitre éditorial complet avec mentions, citations, archives et carte.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-full p-1.5 text-muted transition-colors hover:bg-paper hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Bascule mode */}
        <div className="flex items-center gap-2 border-b border-border/80 bg-paper/55 px-6 py-2.5">
          <button
            type="button"
            onClick={() => {
              setMode('auto');
              setError(null);
            }}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors ${
              mode === 'auto' ? 'bg-ink text-paper' : 'text-muted hover:bg-card hover:text-ink'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Automatique (IA cloud)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('gemini');
              setError(null);
            }}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors ${
              mode === 'gemini'
                ? 'bg-gold-soft text-[#6D5025] border border-gold/40'
                : 'text-muted hover:bg-card hover:text-ink'
            }`}
          >
            <Copy className="h-3.5 w-3.5" />
            Pont Gemini (Mon abonnement)
          </button>
        </div>

        {/* Contenu */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {error && (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900">
              <p>{error}</p>
              {suggestBridge && mode === 'auto' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('gemini');
                    setError(null);
                  }}
                  className="inline-flex h-7 items-center gap-1.5 rounded-full bg-[#6D5025] px-3 text-[11px] font-medium text-paper hover:bg-[#5A421E]"
                >
                  <Copy className="h-3 w-3" />
                  Basculer sur le Pont Gemini
                </button>
              )}
            </div>
          )}

          {/* Thème libre */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
              Thème du chapitre *
            </label>
            <input
              type="text"
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              placeholder="Ex. L'installation de la famille à Metz…"
              className="h-10 w-full rounded-xl border border-border bg-paper px-3.5 text-sm text-ink placeholder:text-muted/70 focus:border-sage focus:bg-card focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {THEME_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setTheme(s)}
                  className="rounded-full border border-border bg-paper/80 px-2.5 py-0.5 text-[11px] text-muted transition-colors hover:border-border-strong hover:text-ink"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* Personnes */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                Ancêtres à intégrer ({selectedPersonIds.length})
              </span>
              <div className="flex items-center gap-2">
                {focusPersonId && (
                  <button
                    type="button"
                    onClick={handleSelectDirectLineage}
                    className="inline-flex h-7 items-center gap-1 rounded-full border border-sage/30 bg-sage-soft px-2.5 text-[11px] font-medium text-sage hover:bg-sage/15"
                  >
                    <GitBranch className="h-3 w-3" />
                    Sélectionner ma lignée directe
                  </button>
                )}
                {selectedPersonIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedPersonIds([])}
                    className="text-[11px] text-muted hover:text-ink"
                  >
                    Effacer
                  </button>
                )}
              </div>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted" />
              <input
                type="text"
                value={personQuery}
                onChange={(e) => setPersonQuery(e.target.value)}
                placeholder="Rechercher par nom ou lieu…"
                className="h-8 w-full rounded-lg border border-border bg-paper pl-8 pr-3 text-xs text-ink placeholder:text-muted/70 focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>

            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-border bg-paper/55 p-2.5">
              {filteredPeople.map((p) => {
                const active = selectedPersonIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => togglePerson(p.id)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                      active
                        ? 'border-ink bg-ink text-paper'
                        : 'border-border bg-card text-ink hover:border-border-strong'
                    }`}
                  >
                    {active && <Check className="h-3 w-3" />}
                    <span>{getDisplayName(p, false)}</span>
                    {p.birthYear && (
                      <span className={active ? 'text-paper/70' : 'text-muted'}>
                        {p.birthYear}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Archives */}
          {media.length > 0 && (
            <div className="space-y-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                Archives à inclure ({selectedMediaIds.length})
              </span>
              <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-border bg-paper/55 p-2.5">
                {suggestedMedia.map((m) => {
                  const active = selectedMediaIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleMedia(m.id)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                        active
                          ? 'border-gold bg-gold-soft text-[#6D5025] font-medium'
                          : 'border-border bg-card text-ink hover:border-border-strong'
                      }`}
                    >
                      {active && <Check className="h-3 w-3" />}
                      <span className="max-w-[200px] truncate">{m.title}</span>
                      {m.eventYear && <span className="text-muted">{m.eventYear}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Zone spécifique au mode Pont Gemini */}
          {mode === 'gemini' && (
            <div className="space-y-3 rounded-2xl border border-gold/40 bg-gold-soft/30 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#5C4624]">
                  1. Copiez ce prompt structuré dans Gemini
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-gold/45 bg-card px-3 text-[11.5px] font-medium text-[#6D5025] hover:bg-gold-soft"
                  >
                    {copiedPrompt ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-sage" />
                        <span className="text-sage">Prompt copié</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copier le prompt
                      </>
                    )}
                  </button>
                  <a
                    href="https://gemini.google.com"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-card px-3 text-[11.5px] text-ink hover:bg-paper"
                  >
                    Ouvrir Gemini
                    <ExternalLink className="h-3 w-3 text-muted" />
                  </a>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#5C4624]">
                  2. Collez la réponse JSON de Gemini ci-dessous
                </p>
                <textarea
                  rows={5}
                  value={geminiJsonText}
                  onChange={(e) => setGeminiJsonText(e.target.value)}
                  placeholder='```json&#10;{ "title": "...", "contentBlocks": [...] }&#10;```'
                  className="w-full resize-y rounded-xl border border-gold/35 bg-card px-3 py-2 font-mono text-[11px] text-ink placeholder:text-muted/60 focus:border-gold focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>

        {/* Pied */}
        <div className="flex items-center justify-end gap-2 border-t border-border bg-paper/45 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating}
            className="h-9 rounded-full border border-border bg-card px-4 text-xs font-medium text-ink hover:bg-paper disabled:opacity-50"
          >
            Annuler
          </button>

          {mode === 'auto' ? (
            <button
              type="button"
              onClick={() => void handleGenerateAuto()}
              disabled={isGenerating}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-5 text-xs font-medium text-paper hover:bg-ink/90 disabled:opacity-60"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Rédaction en cours…
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Générer le brouillon
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLoadGeminiJson}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#6D5025] px-5 text-xs font-medium text-paper hover:bg-[#5A421E]"
            >
              <Check className="h-3.5 w-3.5" />
              Charger le brouillon
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
