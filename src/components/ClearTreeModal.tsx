import { AlertTriangle, Download, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';

interface ClearTreeModalProps {
  isOpen: boolean;
  peopleCount: number;
  unionsCount: number;
  mediaCount: number;
  onClose: () => void;
  onExportFirst: () => void;
  onConfirmClear: () => Promise<void>;
}

export function ClearTreeModal({
  isOpen,
  peopleCount,
  unionsCount,
  mediaCount,
  onClose,
  onExportFirst,
  onConfirmClear,
}: ClearTreeModalProps) {
  const [confirmed, setConfirmed] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setConfirmed(false);
    setClearing(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    if (!confirmed) return;
    setClearing(true);
    try {
      await onConfirmClear();
      onClose();
    } finally {
      setClearing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Vider l'arbre"
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-2.5 text-red-800">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h2 className="font-serif text-lg font-semibold text-ink">Vider entièrement l'arbre</h2>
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
          <p className="text-sm leading-relaxed text-ink">
            Cette action effacera l'ensemble des données locales (y compris les données de
            démonstration) :
          </p>

          <div className="flex items-center justify-around rounded-xl border border-red-200/80 bg-red-50/50 py-3 text-center">
            <div>
              <div className="font-serif text-lg font-semibold text-ink">{peopleCount}</div>
              <div className="text-[11px] text-muted">individu{peopleCount > 1 ? 's' : ''}</div>
            </div>
            <div className="h-7 w-px bg-red-200" />
            <div>
              <div className="font-serif text-lg font-semibold text-ink">{unionsCount}</div>
              <div className="text-[11px] text-muted">union{unionsCount > 1 ? 's' : ''}</div>
            </div>
            <div className="h-7 w-px bg-red-200" />
            <div>
              <div className="font-serif text-lg font-semibold text-ink">{mediaCount}</div>
              <div className="text-[11px] text-muted">média{mediaCount > 1 ? 's' : ''}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={onExportFirst}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-border bg-paper text-xs font-medium text-ink transition-colors hover:border-sage/50 hover:bg-sage-soft/45"
          >
            <Download className="h-3.5 w-3.5 text-sage" />
            Exporter une sauvegarde JSON avant de vider
          </button>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-paper/60 p-3 text-xs text-ink">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-border-strong accent-red-700"
            />
            <span>
              Je confirme vouloir supprimer toutes les fiches, unions et archives de cet arbre.
            </span>
          </label>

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
              disabled={!confirmed || clearing}
              onClick={handleConfirm}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-700 px-4 text-xs font-medium text-white transition-colors hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {clearing ? 'Suppression…' : "Vider l'arbre"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
