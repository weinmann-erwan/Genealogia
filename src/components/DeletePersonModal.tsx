import { AlertTriangle, Trash2, X } from 'lucide-react';
import type { DeletionImpact } from '../types/genealogy';
import { getDisplayName, getInitials } from '../utils/formatters';

interface DeletePersonModalProps {
  impact: DeletionImpact | null;
  onClose: () => void;
  onConfirm: (personId: string) => Promise<void>;
}

export function DeletePersonModal({ impact, onClose, onConfirm }: DeletePersonModalProps) {
  if (!impact) return null;

  const { person, linksCount, mediaCount, preservedSiblingGroups } = impact;
  const displayName = getDisplayName(person, true);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Supprimer ${displayName}`}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-2.5 text-red-800">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h2 className="font-serif text-lg font-semibold text-ink">Supprimer ce membre</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div className="flex items-center gap-3 rounded-xl border border-border bg-paper/70 p-3">
            {person.avatarUrl ? (
              <img
                src={person.avatarUrl}
                alt={displayName}
                className="h-11 w-11 rounded-full border border-border object-cover shrink-0"
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-gold-soft font-serif text-sm font-semibold text-[#7E6034]">
                {getInitials(person)}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate font-serif text-base font-semibold text-ink">{displayName}</p>
              <p className="text-xs text-muted">Cette action peut être annulée juste après.</p>
            </div>
          </div>

          <ul className="space-y-2 rounded-xl border border-red-200/80 bg-red-50/55 px-4 py-3 text-xs text-ink">
            <li>
              • <span className="font-semibold">{linksCount}</span> lien
              {linksCount > 1 ? 's' : ''} de parenté seront retiré{linksCount > 1 ? 's' : ''}.
            </li>
            <li>
              • <span className="font-semibold">{mediaCount}</span> archive
              {mediaCount > 1 ? 's' : ''} / média{mediaCount > 1 ? 's' : ''} associé
              {mediaCount > 1 ? 's' : ''} seront supprimé{mediaCount > 1 ? 's' : ''}.
            </li>
            {preservedSiblingGroups > 0 && (
              <li className="text-sage font-medium">
                • Les liens entre les enfants restants (fratrie) seront conservés.
              </li>
            )}
          </ul>

          <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-lg border border-border bg-card px-4 text-xs font-medium text-ink hover:bg-paper"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={() => onConfirm(person.id)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-700 px-4 text-xs font-medium text-white transition-colors hover:bg-red-800"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Supprimer ce membre
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
