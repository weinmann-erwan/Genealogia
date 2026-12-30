import { Compass, MapPin, Sparkles, X } from 'lucide-react';
import type { Person } from '../types/genealogy';
import { formatLifespan, getDisplayName, getInitials } from '../utils/formatters';

interface BranchEndsModalProps {
  isOpen: boolean;
  branchEnds: Person[];
  onClose: () => void;
  onInvestigate: (personId: string) => void;
}

export function BranchEndsModal({
  isOpen,
  branchEnds,
  onClose,
  onInvestigate,
}: BranchEndsModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Bouts de branches à explorer"
    >
      <div
        className="flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-border bg-paper/75 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gold-soft text-[#7E6034] border border-gold/30">
              <Compass className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-semibold text-ink">
                Pistes à explorer ({branchEnds.length})
              </h2>
              <p className="text-[11px] text-muted">
                Membres sans parents renseignés, triés du plus récent au plus ancien.
              </p>
            </div>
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

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {branchEnds.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted">
              Tous les membres de votre arbre ont déjà au moins un parent renseigné !
            </div>
          ) : (
            <ul className="space-y-2">
              {branchEnds.map((person) => (
                <li
                  key={person.id}
                  className="flex items-center gap-3 rounded-xl border border-border bg-paper/65 px-3.5 py-2.5 transition-colors hover:border-sage/45 hover:bg-card"
                >
                  {person.avatarUrl ? (
                    <img
                      src={person.avatarUrl}
                      alt=""
                      className="h-10 w-10 shrink-0 rounded-full border border-border object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gold/35 bg-gold-soft font-serif text-xs font-semibold text-[#7E6034]">
                      {getInitials(person)}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="truncate font-serif text-[14.5px] font-semibold text-ink">
                      {getDisplayName(person, false)}
                    </p>
                    <div className="flex items-center gap-2 text-[11px] text-muted">
                      <span className="font-medium text-sage">{formatLifespan(person)}</span>
                      {person.birthPlace && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 truncate">
                            <MapPin className="h-3 w-3 shrink-0 text-gold" />
                            {person.birthPlace}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onInvestigate(person.id);
                    }}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-sage px-3 text-xs font-medium text-paper transition-colors hover:bg-sage-dark"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Enquêter
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
