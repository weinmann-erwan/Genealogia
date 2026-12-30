import { Unlink, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Person, Union, UnionType } from '../types/genealogy';
import { getDisplayName } from '../utils/formatters';

interface UnionEditModalProps {
  union: Union | null;
  people: Person[];
  onClose: () => void;
  onSave: (
    unionId: string,
    updates: { unionType: UnionType; startDateText?: string; startPlace?: string }
  ) => Promise<void>;
  onUnlinkCouple: (unionId: string) => Promise<void>;
}

export function UnionEditModal({
  union,
  people,
  onClose,
  onSave,
  onUnlinkCouple,
}: UnionEditModalProps) {
  const [unionType, setUnionType] = useState<UnionType>('marriage');
  const [startDateText, setStartDateText] = useState('');
  const [startPlace, setStartPlace] = useState('');
  const [saving, setSaving] = useState(false);

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  useEffect(() => {
    if (!union) return;
    setUnionType(union.unionType);
    setStartDateText(union.startDateText ?? '');
    setStartPlace(union.startPlace ?? '');
    setSaving(false);
  }, [union]);

  if (!union) return null;

  const p1 = union.partner1Id ? peopleById.get(union.partner1Id) : undefined;
  const p2 = union.partner2Id ? peopleById.get(union.partner2Id) : undefined;
  const hasBothPartners = Boolean(p1 && p2);

  const label = hasBothPartners
    ? `${getDisplayName(p1!)} & ${getDisplayName(p2!)}`
    : p1
      ? `Filiation de ${getDisplayName(p1)}`
      : p2
        ? `Filiation de ${getDisplayName(p2)}`
        : 'Fratrie (parents non renseignés)';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(union.id, {
        unionType,
        startDateText: startDateText.trim() || undefined,
        startPlace: startPlace.trim() || undefined,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleUnlink = async () => {
    setSaving(true);
    try {
      await onUnlinkCouple(union.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-modal"
      >
        <div className="flex items-start justify-between border-b border-border px-6 py-4">
          <div className="min-w-0 pr-3">
            <h2 className="font-serif text-xl font-semibold text-ink">Modifier l'union</h2>
            <p className="mt-0.5 truncate text-xs text-muted">{label}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-muted">Type d'union</label>
            <select
              value={unionType}
              onChange={(e) => setUnionType(e.target.value as UnionType)}
              className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
            >
              <option value="marriage">Mariage</option>
              <option value="pacs">PACS</option>
              <option value="partnership">Union libre</option>
              <option value="divorced">Divorcé / Séparé</option>
              <option value="unknown">Inconnu</option>
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">
                Date (texte libre)
              </label>
              <input
                type="text"
                value={startDateText}
                onChange={(e) => setStartDateText(e.target.value)}
                placeholder="Ex. 12 octobre 1962"
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Lieu</label>
              <input
                type="text"
                value={startPlace}
                onChange={(e) => setStartPlace(e.target.value)}
                placeholder="Ex. Metz (57)"
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
          </div>

          {union.childrenIds.length > 0 && (
            <p className="rounded-lg border border-border bg-paper/70 px-3 py-2 text-xs text-muted">
              Cette union regroupe{' '}
              <span className="font-semibold text-ink">{union.childrenIds.length}</span> enfant
              {union.childrenIds.length > 1 ? 's' : ''}.
            </p>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
            {hasBothPartners ? (
              <button
                type="button"
                onClick={handleUnlink}
                disabled={saving}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                <Unlink className="h-3.5 w-3.5" />
                Délier le couple
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-lg border border-border bg-card px-4 text-xs font-medium text-ink hover:bg-paper"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-9 rounded-lg bg-sage px-4 text-xs font-medium text-paper hover:bg-sage-dark disabled:opacity-50"
              >
                {saving ? 'Sauvegarde…' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
