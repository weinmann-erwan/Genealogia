import {
  Archive,
  Calendar,
  ExternalLink,
  FileText,
  Maximize2,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { MediaItem } from '../types/genealogy';
import { formatMediaType, isPdfRef } from '../utils/formatters';

interface MediaLightboxProps {
  item: MediaItem | null;
  onClose: () => void;
}

export function MediaLightbox({ item, onClose }: MediaLightboxProps) {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    setZoom(1);
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [item, onClose]);

  if (!item) return null;

  const isPdf = isPdfRef(item.filePath) || isPdfRef(item.url);
  const isVisual = !isPdf && (item.type === 'photo' || item.type === 'act_scan') && Boolean(item.url);

  const zoomOut = () => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100));
  const zoomIn = () => setZoom((z) => Math.min(4, Math.round((z + 0.25) * 100) / 100));

  return (
    <div
      className="no-print fixed inset-0 z-[1050] flex items-center justify-center bg-ink/65 p-4 sm:p-6 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
    >
      <div
        className="flex h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-gold-soft px-2.5 py-0.5 text-[11px] font-medium text-[#7E6034]">
                {isPdf ? 'Document PDF' : formatMediaType(item.type)}
              </span>
              {item.url && (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-sage hover:underline"
                >
                  <ExternalLink className="h-3 w-3" />
                  Ouvrir l’original
                </a>
              )}
            </div>
            <h2 className="mt-1.5 font-serif text-xl font-semibold text-ink">{item.title}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
              {item.dateText && (
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-sage" />
                  {item.dateText}
                </span>
              )}
              {item.archiveRef && (
                <span className="inline-flex items-center gap-1">
                  <Archive className="h-3.5 w-3.5 text-gold" />
                  {item.archiveRef}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isVisual && (
              <div className="flex items-center gap-0.5 rounded-lg border border-border bg-paper p-0.5">
                <button
                  type="button"
                  onClick={zoomOut}
                  disabled={zoom <= 0.5}
                  title="Dézoomer"
                  aria-label="Dézoomer"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-ink hover:bg-card disabled:opacity-35"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[44px] text-center text-[11px] font-semibold text-ink">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={zoomIn}
                  disabled={zoom >= 4}
                  title="Zoomer"
                  aria-label="Zoomer"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-ink hover:bg-card disabled:opacity-35"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  title="Réinitialiser le zoom"
                  aria-label="Réinitialiser le zoom"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-card hover:text-ink"
                >
                  <Maximize2 className="h-3 w-3" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer l'aperçu"
              className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-ink transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="grid min-h-0 flex-1 overflow-hidden md:grid-cols-5">
          {isVisual && (
            <div className="overflow-auto bg-[#ECE7DC] p-5 md:col-span-3">
              <div className="flex min-h-full min-w-full items-center justify-center">
                <img
                  src={item.url}
                  alt={item.title}
                  onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2))}
                  style={{
                    width: `${zoom * 100}%`,
                    maxWidth: 'none',
                  }}
                  className="cursor-zoom-in rounded-lg border border-border-strong shadow-lg transition-all duration-150"
                />
              </div>
            </div>
          )}

          {isPdf && item.url && (
            <div className="flex flex-col bg-[#ECE7DC] md:col-span-3">
              <iframe
                src={item.url}
                title={item.title}
                className="h-full min-h-[420px] w-full flex-1 border-0"
              />
            </div>
          )}

          {item.type === 'audio' && item.url && (
            <div className="flex items-center justify-center bg-paper p-8 md:col-span-3">
              <audio controls src={item.url} className="w-full max-w-md" />
            </div>
          )}

          {item.type === 'video' && item.url && (
            <div className="flex items-center justify-center bg-black/90 p-4 md:col-span-3">
              <video controls src={item.url} className="max-h-full w-full rounded-lg" />
            </div>
          )}

          <div
            className={`flex flex-col gap-3 overflow-y-auto p-6 ${
              item.url
                ? 'border-t border-border md:col-span-2 md:border-l md:border-t-0'
                : 'md:col-span-5'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-muted">
              <FileText className="h-3.5 w-3.5 text-sage" />
              Transcription & notes
            </div>
            {item.transcription ? (
              <p className="whitespace-pre-wrap font-serif text-[15px] leading-relaxed text-ink">
                {item.transcription}
              </p>
            ) : (
              <p className="text-sm italic text-muted">
                Aucune transcription n’a encore été saisie pour ce document.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
