import { AlertTriangle, FileText, Loader2, Upload, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { GedcomParseResult } from '../types/genealogy';

interface GedcomImportModalProps {
  fileName: string | null;
  parseResult: GedcomParseResult | null;
  onClose: () => void;
  onConfirm: (mode: 'merge' | 'replace') => Promise<void>;
}

export function GedcomImportModal({
  fileName,
  parseResult,
  onClose,
  onConfirm,
}: GedcomImportModalProps) {
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!parseResult) return;
    setMode('merge');
    setConfirmReplace(false);
    setImporting(false);
    setError(null);
  }, [parseResult]);

  if (!parseResult) return null;

  const { stats, warnings } = parseResult;
  const canSubmit = mode === 'merge' || confirmReplace;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setImporting(true);
    setError(null);
    try {
      await onConfirm(mode);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de l'import GEDCOM.");
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Aperçu de l'import GEDCOM"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-modal">
        <div className="flex items-start justify-between border-b border-border bg-paper/75 px-6 py-4">
          <div className="flex items-center gap-2.5 min-w-0 pr-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sage-soft text-sage border border-sage/20">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-serif text-lg font-semibold text-ink">
                Importer un fichier GEDCOM
              </h2>
              {fileName && <p className="truncate text-[11px] text-muted">{fileName}</p>}
            </div>
          </div>
          {!importing && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          {/* Compteurs détectés */}
          <div className="flex items-center justify-around rounded-xl border border-border bg-paper/70 py-3 text-center">
            <div>
              <div className="font-serif text-xl font-semibold text-ink">{stats.peopleCount}</div>
              <div className="text-[11px] text-muted">
                individu{stats.peopleCount > 1 ? 's' : ''} détecté{stats.peopleCount > 1 ? 's' : ''}
              </div>
            </div>
            <div className="h-8 w-px bg-border" />
            <div>
              <div className="font-serif text-xl font-semibold text-ink">{stats.unionsCount}</div>
              <div className="text-[11px] text-muted">
                union{stats.unionsCount > 1 ? 's' : ''} détectée{stats.unionsCount > 1 ? 's' : ''}
              </div>
            </div>
          </div>

          {/* Échantillon de vérification d'encodage */}
          <div className="rounded-xl border border-border bg-paper/45 p-3.5">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
              Échantillon de vérification (accents & encodage)
            </p>
            <ul className="mt-2 space-y-1">
              {stats.sampleNames.map((name, idx) => (
                <li key={`${name}-${idx}`} className="font-serif text-sm text-ink">
                  • {name}
                </li>
              ))}
            </ul>
          </div>

          {warnings.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-gold/40 bg-gold-soft/50 px-3 py-2 text-[11.5px] text-[#6D5025]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div className="space-y-0.5">
                {warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            </div>
          )}

          {/* Choix du mode d'import */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted">Mode d'importation</p>
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                mode === 'merge'
                  ? 'border-sage bg-sage-soft/45'
                  : 'border-border bg-card hover:bg-paper/60'
              }`}
            >
              <input
                type="radio"
                name="gedcom-mode"
                checked={mode === 'merge'}
                onChange={() => setMode('merge')}
                className="mt-0.5 accent-sage"
              />
              <div>
                <p className="text-xs font-semibold text-ink">Ajouter à mon arbre actuel</p>
                <p className="text-[11px] text-muted">
                  Conserve vos membres, médias et unions existants et ajoute les fiches importées.
                </p>
              </div>
            </label>

            <label
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                mode === 'replace'
                  ? 'border-red-300 bg-red-50/50'
                  : 'border-border bg-card hover:bg-paper/60'
              }`}
            >
              <input
                type="radio"
                name="gedcom-mode"
                checked={mode === 'replace'}
                onChange={() => setMode('replace')}
                className="mt-0.5 accent-red-700"
              />
              <div>
                <p className="text-xs font-semibold text-ink">Remplacer tout mon arbre</p>
                <p className="text-[11px] text-muted">
                  Efface les fiches et unions actuelles avant d’insérer le contenu du fichier .ged.
                </p>
              </div>
            </label>

            {mode === 'replace' && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/70 p-2.5 text-xs text-red-900">
                <input
                  type="checkbox"
                  checked={confirmReplace}
                  onChange={(e) => setConfirmReplace(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-red-700"
                />
                <span>Je confirme vouloir remplacer l’intégralité de mon arbre actuel.</span>
              </label>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
            <button
              type="button"
              disabled={importing}
              onClick={onClose}
              className="h-9 rounded-lg border border-border bg-card px-4 text-xs font-medium text-ink hover:bg-paper disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={importing || !canSubmit}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold text-paper transition-colors disabled:opacity-45 ${
                mode === 'replace'
                  ? 'bg-red-700 hover:bg-red-800'
                  : 'bg-sage hover:bg-sage-dark'
              }`}
            >
              {importing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {importing ? 'Importation…' : 'Valider l’import'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
