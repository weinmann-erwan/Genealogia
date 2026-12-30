import { Check, Copy, ExternalLink, FileText, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Person } from '../types/genealogy';
import {
  SERVICE_PUBLIC_DEATH_ACT_URL,
  buildMairieRequestLetter,
} from '../utils/archiveLinks';
import { getDisplayName } from '../utils/formatters';

interface MairieRequestModalProps {
  person: Person | null;
  certificateId?: string;
  onClose: () => void;
}

export function MairieRequestModal({ person, certificateId, onClose }: MairieRequestModalProps) {
  const [letter, setLetter] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!person) return;
    setLetter(buildMairieRequestLetter(person, certificateId));
    setCopied(false);
  }, [person, certificateId]);

  if (!person) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(letter);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    } catch {
      // Fallback silencieux si clipboard refusé
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Demander l'acte officiel en mairie"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-modal">
        <div className="flex items-start justify-between border-b border-border bg-paper/75 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gold-soft text-[#7E6034] border border-gold/30">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-semibold text-ink">
                Demander l'acte officiel en mairie
              </h2>
              <p className="text-[11px] text-muted">
                {getDisplayName(person, true)}
                {certificateId ? ` · Acte INSEE n° ${certificateId}` : ''}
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

        <div className="space-y-4 px-6 py-5">
          <p className="text-xs leading-relaxed text-muted">
            La demande de <span className="font-medium text-ink">copie intégrale</span> est
            gratuite auprès de la mairie du lieu de décès ou de naissance. Elle mentionne
            généralement les noms et prénoms des parents ainsi que les mentions marginales.
          </p>

          <textarea
            rows={13}
            value={letter}
            onChange={(e) => setLetter(e.target.value)}
            className="w-full rounded-xl border border-border bg-paper p-4 font-serif text-[13.5px] leading-relaxed text-ink focus:border-sage focus:bg-card focus:outline-none focus:ring-2 focus:ring-sage/15"
          />

          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border pt-4">
            <a
              href={SERVICE_PUBLIC_DEATH_ACT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-paper px-3.5 text-xs font-medium text-ink transition-colors hover:border-sage/50 hover:bg-sage-soft/45"
            >
              <ExternalLink className="h-3.5 w-3.5 text-sage" />
              Ouvrir service-public.fr
            </a>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-lg border border-border bg-card px-4 text-xs font-medium text-ink hover:bg-paper"
              >
                Fermer
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sage px-4 text-xs font-semibold text-paper transition-colors hover:bg-sage-dark"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Texte copié !' : 'Copier le texte'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
