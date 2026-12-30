import { AlertCircle, ArrowLeftRight, BookOpen, GitBranch, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Person, Union } from '../types/genealogy';
import {
  formatLifespan,
  getDisplayName,
  normalizeForSearch,
} from '../utils/formatters';
import { computeRelationship } from '../utils/relationship';

interface LineagePairPickerModalProps {
  isOpen: boolean;
  people: Person[];
  unions: Union[];
  defaultFromId: string | null;
  onClose: () => void;
  onStartStory: (fromId: string, toId: string) => void;
}

export function LineagePairPickerModal({
  isOpen,
  people,
  unions,
  defaultFromId,
  onClose,
  onStartStory,
}: LineagePairPickerModalProps) {
  const [fromId, setFromId] = useState<string>('');
  const [toId, setToId] = useState<string>('');
  const [queryA, setQueryA] = useState('');
  const [queryB, setQueryB] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const fallbackA =
      defaultFromId && people.some((p) => p.id === defaultFromId)
        ? defaultFromId
        : people[0]?.id ?? '';
    setFromId(fallbackA);
    setToId('');
    setQueryA('');
    setQueryB('');
  }, [isOpen, defaultFromId, people]);

  const sortedPeople = useMemo(
    () =>
      [...people].sort((a, b) => {
        const na = normalizeForSearch(getDisplayName(a, false));
        const nb = normalizeForSearch(getDisplayName(b, false));
        return na.localeCompare(nb);
      }),
    [people]
  );

  const filterList = (query: string) => {
    const norm = normalizeForSearch(query);
    if (!norm) return sortedPeople;
    return sortedPeople.filter((p) =>
      normalizeForSearch(
        [p.firstName, p.middleNames, p.lastName, p.maidenName, p.birthPlace]
          .filter(Boolean)
          .join(' ')
      ).includes(norm)
    );
  };

  const optionsA = useMemo(() => filterList(queryA), [sortedPeople, queryA]);
  const optionsB = useMemo(() => filterList(queryB), [sortedPeople, queryB]);

  const previewRel = useMemo(() => {
    if (!fromId || !toId || fromId === toId) return null;
    return computeRelationship(fromId, toId, people, unions);
  }, [fromId, toId, people, unions]);

  if (!isOpen) return null;

  const canLaunch = Boolean(fromId && toId && fromId !== toId && previewRel);

  return (
    <div className="fixed inset-0 z-[910] flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lineage-picker-title"
        className="flex w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-float)] animate-modal"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border bg-paper/75 px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gold/30 bg-gold-soft text-[#7E6034]">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h2 id="lineage-picker-title" className="font-serif text-xl font-semibold text-ink">
                Récits de lignée
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Choisissez deux membres de l’arbre pour composer leur livret familial illustré.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-black/5 hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
            {/* Colonne A */}
            <div className="space-y-2 rounded-xl border border-border bg-paper/55 p-3">
              <label className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
                Point de départ (A)
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted" />
                <input
                  type="text"
                  value={queryA}
                  onChange={(e) => setQueryA(e.target.value)}
                  placeholder="Filtrer…"
                  className="h-8 w-full rounded-lg border border-border bg-card pl-8 pr-2.5 text-xs text-ink focus:border-sage focus:outline-none"
                />
              </div>
              <select
                value={fromId}
                onChange={(e) => setFromId(e.target.value)}
                size={6}
                className="w-full rounded-lg border border-border bg-card p-1 text-xs text-ink focus:border-sage focus:outline-none"
              >
                {optionsA.map((p) => (
                  <option key={p.id} value={p.id} className="rounded px-2 py-1">
                    {getDisplayName(p, false)} ({formatLifespan(p)})
                  </option>
                ))}
              </select>
            </div>

            {/* Bouton inversion */}
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => {
                  const prevA = fromId;
                  setFromId(toId);
                  setToId(prevA);
                }}
                title="Inverser A et B"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card text-sage shadow-xs transition-colors hover:border-sage hover:bg-sage-soft"
              >
                <ArrowLeftRight className="h-4 w-4" />
              </button>
            </div>

            {/* Colonne B */}
            <div className="space-y-2 rounded-xl border border-border bg-paper/55 p-3">
              <label className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
                Destination (B)
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted" />
                <input
                  type="text"
                  value={queryB}
                  onChange={(e) => setQueryB(e.target.value)}
                  placeholder="Filtrer…"
                  className="h-8 w-full rounded-lg border border-border bg-card pl-8 pr-2.5 text-xs text-ink focus:border-sage focus:outline-none"
                />
              </div>
              <select
                value={toId}
                onChange={(e) => setToId(e.target.value)}
                size={6}
                className="w-full rounded-lg border border-border bg-card p-1 text-xs text-ink focus:border-sage focus:outline-none"
              >
                {optionsB.map((p) => (
                  <option key={p.id} value={p.id} className="rounded px-2 py-1">
                    {getDisplayName(p, false)} ({formatLifespan(p)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Prévisualisation du lien */}
          <div className="min-h-[44px]">
            {fromId && toId && fromId === toId ? (
              <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/75 px-4 py-2.5 text-xs text-amber-950">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                Choisissez deux personnes différentes pour composer un récit.
              </div>
            ) : previewRel ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-sage/25 bg-sage-soft/55 px-4 py-2.5 text-xs text-ink">
                <span className="inline-flex items-center gap-2 font-medium text-sage">
                  <GitBranch className="h-3.5 w-3.5" />
                  {previewRel.label}
                </span>
                <span className="text-[11px] font-semibold text-muted">
                  {previewRel.path.length} étapes
                </span>
              </div>
            ) : fromId && toId ? (
              <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/75 px-4 py-2.5 text-xs text-amber-950">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                Aucun lien de parenté direct ou indirect n’a été trouvé entre ces deux personnes.
              </div>
            ) : (
              <p className="py-2 text-center text-xs text-muted">
                Sélectionnez un point de départ et une destination ci-dessus.
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-border bg-paper/60 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg border border-border bg-card px-4 text-xs font-medium text-ink hover:bg-paper"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={!canLaunch}
            onClick={() => {
              if (!canLaunch) return;
              onStartStory(fromId, toId);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sage px-4 text-xs font-semibold text-paper shadow-xs transition-colors hover:bg-sage-dark disabled:opacity-45"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Ouvrir le récit de lignée
          </button>
        </div>
      </div>
    </div>
  );
}
