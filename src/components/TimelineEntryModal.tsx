import { Check, Loader2, Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { MediaItem, Person, TimelineEntry } from '../types/genealogy';
import { getDisplayName, isPdfRef, normalizeForSearch } from '../utils/formatters';

interface TimelineEntryModalProps {
  isOpen: boolean;
  initialEntry: TimelineEntry | null;
  people: Person[];
  media: MediaItem[];
  onClose: () => void;
  onSave: (payload: Omit<TimelineEntry, 'id'>, existingId?: string) => Promise<void>;
  onDelete: (entryId: string) => Promise<void>;
}

export function TimelineEntryModal({
  isOpen,
  initialEntry,
  people,
  media,
  onClose,
  onSave,
  onDelete,
}: TimelineEntryModalProps) {
  const [yearStartText, setYearStartText] = useState('');
  const [yearEndText, setYearEndText] = useState('');
  const [title, setTitle] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [mediaId, setMediaId] = useState('');
  const [personIds, setPersonIds] = useState<string[]>([]);
  const [personQuery, setPersonQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (initialEntry) {
      setYearStartText(String(initialEntry.yearStart));
      setYearEndText(initialEntry.yearEnd ? String(initialEntry.yearEnd) : '');
      setTitle(initialEntry.title);
      setExcerpt(initialEntry.excerpt);
      setMediaId(initialEntry.mediaId ?? '');
      setPersonIds(initialEntry.personIds ?? []);
    } else {
      setYearStartText('');
      setYearEndText('');
      setTitle('');
      setExcerpt('');
      setMediaId('');
      setPersonIds([]);
    }
    setPersonQuery('');
    setError(null);
    setConfirmDelete(false);
    setIsSaving(false);
  }, [isOpen, initialEntry]);

  const sortedPeople = useMemo(
    () =>
      [...people].sort((a, b) =>
        getDisplayName(a, false).localeCompare(getDisplayName(b, false), 'fr')
      ),
    [people]
  );

  const filteredPeople = useMemo(() => {
    const q = normalizeForSearch(personQuery);
    if (!q) return sortedPeople.slice(0, 40);
    return sortedPeople.filter((p) =>
      normalizeForSearch(`${p.firstName} ${p.middleNames ?? ''} ${p.lastName} ${p.maidenName ?? ''}`).includes(q)
    );
  }, [sortedPeople, personQuery]);

  const selectedMedia = useMemo(
    () => (mediaId ? media.find((m) => m.id === mediaId) ?? null : null),
    [media, mediaId]
  );

  if (!isOpen) return null;

  const togglePerson = (id: string) => {
    setPersonIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const parsedStart = Number.parseInt(yearStartText.trim(), 10);
    if (!Number.isFinite(parsedStart) || parsedStart < 1000 || parsedStart > 2200) {
      setError('Veuillez saisir une année de début valide (ex. 1924).');
      return;
    }

    let parsedEnd: number | undefined;
    if (yearEndText.trim()) {
      const candidate = Number.parseInt(yearEndText.trim(), 10);
      if (!Number.isFinite(candidate) || candidate < parsedStart || candidate > 2200) {
        setError("L'année de fin doit être supérieure ou égale à l'année de début.");
        return;
      }
      parsedEnd = candidate;
    }

    if (!title.trim()) {
      setError('Veuillez donner un titre à ce moment.');
      return;
    }

    setIsSaving(true);
    try {
      await onSave(
        {
          yearStart: parsedStart,
          yearEnd: parsedEnd,
          title: title.trim(),
          excerpt: excerpt.trim(),
          mediaId: mediaId || undefined,
          personIds,
        },
        initialEntry?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'enregistrer ce moment.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialEntry) return;
    setIsSaving(true);
    setError(null);
    try {
      await onDelete(initialEntry.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de supprimer ce moment.');
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1050] flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={initialEntry ? 'Modifier le moment' : 'Ajouter un moment à la frise'}
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-panel)] animate-modal"
      >
        {/* En-tête */}
        <div className="flex items-start justify-between border-b border-border px-6 py-4">
          <div>
            <h2 className="font-serif text-xl font-medium text-ink">
              {initialEntry ? 'Modifier le moment' : 'Ajouter un moment à la frise'}
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Événement éditorial sauvegardé dans la chronique familiale.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre"
            className="rounded-full p-1.5 text-muted transition-colors hover:bg-paper hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Formulaire */}
        <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          {/* Années */}
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
                Année de début *
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={yearStartText}
                onChange={(e) => setYearStartText(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                placeholder="Ex. 1924"
                className="h-9 w-full rounded-xl border border-border bg-paper px-3 text-sm text-ink placeholder:text-muted/70 focus:border-sage focus:bg-card focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
                Année de fin (optionnel)
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={yearEndText}
                onChange={(e) => setYearEndText(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                placeholder="Ex. 1934"
                className="h-9 w-full rounded-xl border border-border bg-paper px-3 text-sm text-ink placeholder:text-muted/70 focus:border-sage focus:bg-card focus:outline-none"
              />
            </label>
          </div>

          {/* Titre */}
          <label className="block space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
              Titre *
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex. Départ vers Metz et installation familiale"
              className="h-9 w-full rounded-xl border border-border bg-paper px-3 text-sm text-ink placeholder:text-muted/70 focus:border-sage focus:bg-card focus:outline-none"
            />
          </label>

          {/* Récit */}
          <label className="block space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
              Récit éditorial
            </span>
            <textarea
              rows={3}
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value)}
              placeholder="Quelques lignes pour contextualiser cet épisode dans l'histoire de la famille…"
              className="w-full resize-y rounded-xl border border-border bg-paper px-3 py-2 text-sm leading-relaxed text-ink placeholder:text-muted/70 focus:border-sage focus:bg-card focus:outline-none"
            />
          </label>

          {/* Archive liée */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
              Archive illustrant ce moment
            </label>
            <select
              value={mediaId}
              onChange={(e) => setMediaId(e.target.value)}
              className="h-9 w-full rounded-xl border border-border bg-paper px-3 text-xs text-ink focus:border-sage focus:bg-card focus:outline-none"
            >
              <option value="">Aucune archive liée</option>
              {media.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.eventYear ? `[${m.eventYear}] ` : ''}
                  {m.title}
                </option>
              ))}
            </select>
            {selectedMedia && selectedMedia.url && !isPdfRef(selectedMedia.url) &&
              selectedMedia.type !== 'audio' && selectedMedia.type !== 'video' && (
                <div className="mt-2 flex items-center gap-3 rounded-xl border border-border bg-paper p-2">
                  <img
                    src={selectedMedia.url}
                    alt={selectedMedia.title}
                    className="h-12 w-12 rounded-lg object-cover border border-border"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-serif text-xs font-medium text-ink">
                      {selectedMedia.title}
                    </p>
                    {selectedMedia.archiveRef && (
                      <p className="truncate text-[10.5px] text-muted">
                        {selectedMedia.archiveRef}
                      </p>
                    )}
                  </div>
                </div>
              )}
          </div>

          {/* Personnes liées */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
                Ancêtres concernés ({personIds.length})
              </span>
              {personIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPersonIds([])}
                  className="text-[11px] text-muted hover:text-ink"
                >
                  Tout désélectionner
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted" />
              <input
                type="text"
                value={personQuery}
                onChange={(e) => setPersonQuery(e.target.value)}
                placeholder="Rechercher un membre à associer…"
                className="h-8 w-full rounded-lg border border-border bg-paper pl-8 pr-3 text-xs text-ink placeholder:text-muted/70 focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>

            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-border bg-paper/60 p-2.5">
              {filteredPeople.length === 0 ? (
                <p className="text-[11px] text-muted">Aucun membre trouvé.</p>
              ) : (
                filteredPeople.map((p) => {
                  const selected = personIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => togglePerson(p.id)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                        selected
                          ? 'border-ink bg-ink text-paper'
                          : 'border-border bg-card text-ink hover:border-border-strong'
                      }`}
                    >
                      {selected && <Check className="h-3 w-3" />}
                      <span>{getDisplayName(p, false)}</span>
                      {p.birthYear && (
                        <span className={selected ? 'text-paper/75' : 'text-muted'}>
                          {p.birthYear}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Pied de formulaire */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <div>
              {initialEntry &&
                (!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    disabled={isSaving}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-red-200 bg-red-50/70 px-3.5 text-xs font-medium text-red-800 hover:bg-red-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Supprimer
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-red-800">Confirmer ?</span>
                    <button
                      type="button"
                      onClick={() => void handleDelete()}
                      disabled={isSaving}
                      className="h-8 rounded-full bg-red-700 px-3 text-[11px] font-medium text-white hover:bg-red-800 disabled:opacity-50"
                    >
                      Oui, supprimer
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
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="h-9 rounded-full border border-border bg-paper px-4 text-xs font-medium text-ink hover:bg-card disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-xs font-medium text-paper hover:bg-ink/90 disabled:opacity-60"
              >
                {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {initialEntry ? 'Enregistrer' : 'Ajouter à la frise'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
