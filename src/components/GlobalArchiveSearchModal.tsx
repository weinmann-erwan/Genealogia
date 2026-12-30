import { Search, X } from 'lucide-react';
import { ArchiveSearchPanel, type ArchiveAddKind } from './ArchiveSearchPanel';
import type { MatchIdPerson } from '../services/matchIdService';
import type { MediaItem, Person } from '../types/genealogy';

interface GlobalArchiveSearchModalProps {
  isOpen: boolean;
  people: Person[];
  onClose: () => void;
  onSelectPerson: (personId: string) => void;
  onCompletePerson: (updatedPerson: Person, inseeMedia: Omit<MediaItem, 'id'>) => Promise<void>;
  onAddRecord: (
    record: MatchIdPerson,
    linkKind: ArchiveAddKind,
    sourcePersonId?: string
  ) => Promise<void>;
  onOpenMairieRequest: (person: Person, certificateId?: string) => void;
}

export function GlobalArchiveSearchModal({
  isOpen,
  people,
  onClose,
  onSelectPerson,
  onCompletePerson,
  onAddRecord,
  onOpenMairieRequest,
}: GlobalArchiveSearchModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Rechercher dans les archives"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-modal">
        <div className="flex items-start justify-between border-b border-border bg-paper/75 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sage-soft text-sage border border-sage/20">
              <Search className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-serif text-xl font-semibold text-ink">
                Rechercher dans les archives
              </h2>
              <p className="text-[11px] text-muted">
                Index officiel des décès de l’INSEE (MatchID, depuis 1970)
              </p>
            </div>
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

        <div className="flex-1 overflow-y-auto px-6 py-5">
          <ArchiveSearchPanel
            contextPerson={null}
            people={people}
            onSelectPerson={(id) => {
              onClose();
              onSelectPerson(id);
            }}
            onCompletePerson={onCompletePerson}
            onAddRecord={onAddRecord}
            onOpenMairieRequest={onOpenMairieRequest}
          />
        </div>
      </div>
    </div>
  );
}
