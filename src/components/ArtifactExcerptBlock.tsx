import { FileText, ZoomIn } from 'lucide-react';
import { useState } from 'react';
import type { ArtifactAnnotation, MediaItem } from '../types/genealogy';
import { isPdfRef } from '../utils/formatters';

interface ArtifactExcerptBlockProps {
  mediaItem?: MediaItem;
  annotation?: ArtifactAnnotation;
  caption?: string;
  layout?: 'wide' | 'inset';
  onOpenArtifact: (item: MediaItem, annotationId?: string) => void;
}

export function ArtifactExcerptBlock({
  mediaItem,
  annotation,
  caption,
  layout = 'wide',
  onOpenArtifact,
}: ArtifactExcerptBlockProps) {
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);

  if (!mediaItem) {
    return (
      <figure className="narrative-block my-8 rounded-2xl border border-dashed border-border-strong bg-paper/70 px-5 py-8 text-center">
        <FileText className="mx-auto h-5 w-5 text-muted" />
        <figcaption className="mt-2 text-xs text-muted">
          Archive introuvable ou retirée de la collection.
        </figcaption>
      </figure>
    );
  }

  const isPdf = isPdfRef(mediaItem.filePath) || isPdfRef(mediaItem.url);
  const isImage =
    !isPdf &&
    mediaItem.type !== 'audio' &&
    mediaItem.type !== 'video' &&
    Boolean(mediaItem.url);

  // Calcul du recadrage haute précision avec marge respirante (~6%) autour de l'annotation
  let cropMetrics: {
    aspectRatio: number;
    imgLeftPct: number;
    imgTopPct: number;
    imgWidthPct: number;
  } | null = null;

  if (annotation && naturalSize && naturalSize.w > 0 && naturalSize.h > 0) {
    const padX = Math.max(2, annotation.boxW * 0.12);
    const padY = Math.max(2, annotation.boxH * 0.12);
    const x0 = Math.max(0, annotation.boxX - padX);
    const y0 = Math.max(0, annotation.boxY - padY);
    const x1 = Math.min(100, annotation.boxX + annotation.boxW + padX);
    const y1 = Math.min(100, annotation.boxY + annotation.boxH + padY);
    const cropW = Math.max(8, x1 - x0);
    const cropH = Math.max(8, y1 - y0);

    const cropPixelW = (cropW / 100) * naturalSize.w;
    const cropPixelH = (cropH / 100) * naturalSize.h;
    const rawRatio = cropPixelW / Math.max(1, cropPixelH);
    const aspectRatio = Math.max(0.65, Math.min(4.2, rawRatio));

    cropMetrics = {
      aspectRatio,
      imgWidthPct: (100 / cropW) * 100,
      imgLeftPct: -(x0 / cropW) * 100,
      imgTopPct: -(y0 / cropH) * 100,
    };
  }

  const figureWidthClass =
    layout === 'inset' ? 'mx-auto max-w-[460px]' : 'w-full sm:-mx-8 sm:w-[calc(100%+4rem)]';

  const resolvedCaption =
    caption?.trim() || [mediaItem.title, mediaItem.archiveRef].filter(Boolean).join(' — ');

  return (
    <figure className={`narrative-block my-10 ${figureWidthClass}`}>
      <button
        type="button"
        onClick={() => onOpenArtifact(mediaItem, annotation?.id)}
        className="group relative block w-full overflow-hidden rounded-2xl border border-border bg-[#F4F0E7] text-left shadow-[0_10px_28px_-12px_rgba(28,27,25,0.2)] transition-all duration-200 hover:border-gold/55 hover:shadow-[0_16px_34px_-12px_rgba(28,27,25,0.28)]"
      >
        {isImage ? (
          annotation ? (
            <div
              className="relative w-full overflow-hidden bg-[#F2EDE2]"
              style={{
                aspectRatio: cropMetrics ? String(cropMetrics.aspectRatio) : '16 / 7',
              }}
            >
              <img
                src={mediaItem.url}
                alt={annotation.label || mediaItem.title}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
                  }
                }}
                style={
                  cropMetrics
                    ? {
                        position: 'absolute',
                        left: `${cropMetrics.imgLeftPct}%`,
                        top: `${cropMetrics.imgTopPct}%`,
                        width: `${cropMetrics.imgWidthPct}%`,
                        height: 'auto',
                        maxWidth: 'none',
                      }
                    : {
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        opacity: 0,
                      }
                }
                className="transition-transform duration-300 group-hover:scale-[1.015]"
              />
              {/* Liseré doré subtil évoquant un détail d'archive */}
              <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-gold/25 rounded-2xl" />
              <div className="no-print absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-card/92 px-2.5 py-1 text-[10.5px] font-medium text-[#6D5025] shadow-xs backdrop-blur-sm">
                <span>Détail · {annotation.label}</span>
              </div>
            </div>
          ) : (
            <div className="flex justify-center bg-[#F4F0E7] p-2 sm:p-3">
              <img
                src={mediaItem.url}
                alt={mediaItem.title}
                loading="lazy"
                className="max-h-[480px] w-auto max-w-full rounded-xl object-contain transition-transform duration-300 group-hover:scale-[1.01]"
              />
            </div>
          )
        ) : (
          <div className="flex items-center gap-3.5 px-5 py-6">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-gold/30 bg-gold-soft/70 text-[#7E6034]">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-serif text-base font-medium text-ink">{mediaItem.title}</p>
              {mediaItem.archiveRef && (
                <p className="mt-0.5 truncate text-xs text-muted">{mediaItem.archiveRef}</p>
              )}
            </div>
          </div>
        )}

        {/* Badge discret au survol */}
        <span className="no-print pointer-events-none absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-ink/82 px-3 py-1 text-[11px] font-medium text-paper opacity-0 backdrop-blur-sm transition-opacity duration-200 group-hover:opacity-100">
          <ZoomIn className="h-3 w-3" />
          Examiner dans la Lightbox
        </span>
      </button>

      {resolvedCaption && (
        <figcaption className="mt-2.5 text-center font-sans text-[12px] leading-relaxed text-muted">
          {resolvedCaption}
        </figcaption>
      )}
    </figure>
  );
}
