import { CloudUpload, Database, Loader2, X } from 'lucide-react';
import { useState } from 'react';

interface MigrationModalProps {
  peopleCount: number;
  unionsCount: number;
  mediaCount: number;
  onMigrate: (onProgress: (label: string) => void) => Promise<void>;
  onDismiss: () => void;
}

export function MigrationModal({
  peopleCount,
  unionsCount,
  mediaCount,
  onMigrate,
  onDismiss,
}: MigrationModalProps) {
  const [migrating, setMigrating] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleStart = async () => {
    setMigrating(true);
    setError(null);
    setProgressLabel('Préparation de la migration…');
    try {
      await onMigrate((label) => setProgressLabel(label));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de la migration vers Supabase.');
      setMigrating(false);
      setProgressLabel(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Migrer les données locales"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-modal">
        <div className="flex items-start justify-between border-b border-border bg-paper/75 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sage-soft text-sage border border-sage/25">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-semibold text-ink">
                Sauvegarde locale détectée
              </h2>
              <p className="text-[11px] text-muted">Migration vers votre base privée Supabase</p>
            </div>
          </div>
          {!migrating && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Fermer"
              className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="space-y-4 px-6 py-5">
          <p className="text-sm leading-relaxed text-ink">
            <span className="font-semibold text-sage">
              {peopleCount} membre{peopleCount > 1 ? 's' : ''}
            </span>{' '}
            trouvé{peopleCount > 1 ? 's' : ''} en sauvegarde locale — Importer dans votre base
            cloud ?
          </p>

          <div className="flex items-center justify-around rounded-xl border border-border bg-paper/70 py-3 text-center">
            <div>
              <div className="font-serif text-lg font-semibold text-ink">{peopleCount}</div>
              <div className="text-[11px] text-muted">individu{peopleCount > 1 ? 's' : ''}</div>
            </div>
            <div className="h-7 w-px bg-border" />
            <div>
              <div className="font-serif text-lg font-semibold text-ink">{unionsCount}</div>
              <div className="text-[11px] text-muted">union{unionsCount > 1 ? 's' : ''}</div>
            </div>
            <div className="h-7 w-px bg-border" />
            <div>
              <div className="font-serif text-lg font-semibold text-ink">{mediaCount}</div>
              <div className="text-[11px] text-muted">média{mediaCount > 1 ? 's' : ''}</div>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-muted">
            Les identifiants seront automatiquement convertis au format UUID, et les éventuelles
            images locales envoyées dans le bucket privé <code className="font-mono">family-media</code>.
            L’ancien <code className="font-mono">localStorage</code> ne sera nettoyé qu’après
            confirmation complète.
          </p>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          {migrating && progressLabel && (
            <div className="flex items-center gap-2 rounded-lg border border-sage/25 bg-sage-soft/50 px-3.5 py-2.5 text-xs font-medium text-sage">
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>{progressLabel}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
            <button
              type="button"
              disabled={migrating}
              onClick={onDismiss}
              className="h-9 rounded-lg border border-border bg-card px-4 text-xs font-medium text-ink hover:bg-paper disabled:opacity-50"
            >
              Plus tard
            </button>
            <button
              type="button"
              disabled={migrating}
              onClick={handleStart}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sage px-4 text-xs font-semibold text-paper transition-colors hover:bg-sage-dark disabled:opacity-55"
            >
              {migrating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CloudUpload className="h-3.5 w-3.5" />
              )}
              {migrating ? 'Migration…' : 'Migrer mes données maintenant'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
