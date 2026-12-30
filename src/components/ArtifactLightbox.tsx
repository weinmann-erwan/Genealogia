import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Maximize2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { invokeAiTranscribeDocument } from '../services/aiAssistantService';
import {
  createAnnotation,
  deleteAnnotation,
  fetchAnnotations,
} from '../services/dataService';
import type { ArtifactAnnotation, MediaItem, Person, Union } from '../types/genealogy';
import {
  formatArchiveCategory,
  getDisplayName,
  isPdfRef,
} from '../utils/formatters';

interface ArtifactLightboxProps {
  items: MediaItem[];
  activeItemId: string | null;
  initialAnnotationId?: string | null;
  people: Person[];
  unions: Union[];
  onClose: () => void;
  onChangeActive: (mediaId: string) => void;
  onEditMedia: (item: MediaItem) => void;
  onUpdateMedia: (updated: MediaItem) => Promise<void>;
  onSelectPerson: (personId: string) => void;
}

interface DraftBox {
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
}

export function ArtifactLightbox({
  items,
  activeItemId,
  initialAnnotationId,
  people,
  unions,
  onClose,
  onChangeActive,
  onEditMedia,
  onUpdateMedia,
  onSelectPerson,
}: ArtifactLightboxProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const imgBoxRef = useRef<HTMLDivElement>(null);

  const [stageSize, setStageSize] = useState({ width: 800, height: 600 });
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  const [isAnimatingZoom, setIsAnimatingZoom] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  // Annotations
  const [annotations, setAnnotations] = useState<ArtifactAnnotation[]>([]);
  const [loadingAnnotations, setLoadingAnnotations] = useState(false);
  const [showMarkers, setShowMarkers] = useState(true);
  const [activeAnnotationId, setActiveAnnotationId] = useState<string | null>(null);
  const [isDrawingMode, setIsDrawingMode] = useState(false);
  const [draftBox, setDraftBox] = useState<DraftBox | null>(null);
  const [newLabel, setNewLabel] = useState('');
  const [newDateLabel, setNewDateLabel] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newPersonId, setNewPersonId] = useState('');
  const [savingAnnotation, setSavingAnnotation] = useState(false);

  // Transcription / Traduction
  const [textTab, setTextTab] = useState<'original' | 'translation'>('original');
  const [readingMode, setReadingMode] = useState<'original' | 'translation' | null>(null);
  const [isEditingText, setIsEditingText] = useState(false);
  const [textDraft, setTextDraft] = useState('');
  const [savingText, setSavingText] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [inspectorError, setInspectorError] = useState<string | null>(null);

  const panRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const drawStartRef = useRef<{ xPct: number; yPct: number } | null>(null);
  const appliedInitialAnnRef = useRef<string | null>(null);

  const activeIndex = useMemo(
    () => (activeItemId ? items.findIndex((i) => i.id === activeItemId) : -1),
    [items, activeItemId]
  );
  const activeItem = activeIndex >= 0 ? items[activeIndex] : null;
  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const ownerPerson = activeItem ? peopleById.get(activeItem.personId) : undefined;

  const isPdf = activeItem ? isPdfRef(activeItem.filePath) || isPdfRef(activeItem.url) : false;
  const isImage = Boolean(
    activeItem &&
      !isPdf &&
      (activeItem.type === 'photo' || activeItem.type === 'act_scan' || activeItem.url?.match(/\.(jpg|jpeg|png|webp)(\?|$)/i)) &&
      activeItem.url
  );

  // Mesure du conteneur document
  useEffect(() => {
    const el = stageRef.current;
    if (!el || !activeItem) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeItem]);

  // Réinitialisation & chargement des annotations à chaque changement d'archive
  useEffect(() => {
    if (!activeItem) return;
    setNaturalSize(null);
    setTransform({ x: 0, y: 0, scale: 1 });
    setIsAnimatingZoom(false);
    setActiveAnnotationId(null);
    setIsDrawingMode(false);
    setDraftBox(null);
    setReadingMode(null);
    setIsEditingText(false);
    setInspectorError(null);
    setTextTab(activeItem.transcription ? 'original' : activeItem.translation ? 'translation' : 'original');
    setNewPersonId(activeItem.personId);

    let cancelled = false;
    setLoadingAnnotations(true);
    fetchAnnotations(activeItem.id)
      .then((list) => {
        if (!cancelled) setAnnotations(list);
      })
      .catch(() => {
        if (!cancelled) setAnnotations([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingAnnotations(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeItem?.id]);

  // Zoom molette / trackpad pinch centré sur le pointeur
  useEffect(() => {
    const el = stageRef.current;
    if (!el || !isImage) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (isDrawingMode) return;
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left - rect.width / 2;
      const cy = e.clientY - rect.top - rect.height / 2;
      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;

      setIsAnimatingZoom(false);
      setTransform((prev) => {
        const nextScale = Math.max(0.25, Math.min(8, prev.scale * factor));
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: cx - (cx - prev.x) * ratio,
          y: cy - (cy - prev.y) * ratio,
        };
      });
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [isImage, isDrawingMode]);

  const goPrev = useCallback(() => {
    if (activeIndex > 0) onChangeActive(items[activeIndex - 1].id);
  }, [activeIndex, items, onChangeActive]);

  const goNext = useCallback(() => {
    if (activeIndex >= 0 && activeIndex < items.length - 1) {
      onChangeActive(items[activeIndex + 1].id);
    }
  }, [activeIndex, items, onChangeActive]);

  // Navigation clavier (flèches ← / → et Échap)
  useEffect(() => {
    if (!activeItem) return;
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement;
      if (e.key === 'Escape') {
        if (isDrawingMode) {
          setIsDrawingMode(false);
          setDraftBox(null);
        } else if (readingMode) {
          setReadingMode(null);
        } else {
          onClose();
        }
        return;
      }
      if (typing) return;
      if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeItem, isDrawingMode, readingMode, onClose, goPrev, goNext]);

  // Calcul dimensions de base (ajusté dans la zone document)
  const fitDimensions = useMemo(() => {
    if (!naturalSize) return { dispW: 0, dispH: 0, fitScale: 1 };
    const availW = Math.max(200, stageSize.width - 84);
    const availH = Math.max(200, stageSize.height - 132);
    const fitScale = Math.min(availW / naturalSize.w, availH / naturalSize.h);
    return {
      dispW: naturalSize.w * fitScale,
      dispH: naturalSize.h * fitScale,
      fitScale,
    };
  }, [naturalSize, stageSize]);

  // Zoom animé automatique si la Lightbox s'ouvre sur une annotation précise (ex: depuis Récits)
  useEffect(() => {
    if (!activeItemId || !initialAnnotationId) {
      appliedInitialAnnRef.current = null;
      return;
    }
    const targetKey = `${activeItemId}::${initialAnnotationId}`;
    if (appliedInitialAnnRef.current === targetKey) return;
    if (loadingAnnotations || !fitDimensions.dispW || !fitDimensions.dispH) return;

    const ann = annotations.find((a) => a.id === initialAnnotationId);
    if (!ann) return;

    appliedInitialAnnRef.current = targetKey;
    const { dispW, dispH } = fitDimensions;
    const cx = ((ann.boxX + ann.boxW / 2) / 100 - 0.5) * dispW;
    const cy = ((ann.boxY + ann.boxH / 2) / 100 - 0.5) * dispH;
    const zw = Math.max(12, (ann.boxW / 100) * dispW);
    const zh = Math.max(12, (ann.boxH / 100) * dispH);
    const targetScale = Math.max(
      1.35,
      Math.min(5.5, Math.min((stageSize.width * 0.62) / zw, (stageSize.height * 0.56) / zh))
    );

    setShowMarkers(true);
    setActiveAnnotationId(ann.id);
    setIsAnimatingZoom(true);
    setTransform({
      scale: targetScale,
      x: -cx * targetScale,
      y: -cy * targetScale,
    });
  }, [activeItemId, initialAnnotationId, loadingAnnotations, annotations, fitDimensions, stageSize]);

  // Regrouper les annotations par dateLabel
  const groupedAnnotations = useMemo(() => {
    const groups: { dateLabel: string | null; items: ArtifactAnnotation[] }[] = [];
    const byKey = new Map<string, ArtifactAnnotation[]>();
    for (const ann of annotations) {
      const key = ann.dateLabel?.trim() || '__none__';
      const list = byKey.get(key) ?? [];
      list.push(ann);
      byKey.set(key, list);
    }
    for (const [key, list] of byKey.entries()) {
      groups.push({ dateLabel: key === '__none__' ? null : key, items: list });
    }
    return groups;
  }, [annotations]);

  // Personnes liées uniques (propriétaire + annotations liées)
  const linkedPeople = useMemo(() => {
    const ids = new Set<string>();
    if (activeItem) ids.add(activeItem.personId);
    for (const ann of annotations) {
      if (ann.personId) ids.add(ann.personId);
    }
    return Array.from(ids)
      .map((id) => peopleById.get(id))
      .filter((p): p is Person => Boolean(p));
  }, [activeItem, annotations, peopleById]);

  if (!activeItem) return null;

  const resetZoom = () => {
    setIsAnimatingZoom(true);
    setActiveAnnotationId(null);
    setTransform({ x: 0, y: 0, scale: 1 });
  };

  const setActualSize = () => {
    if (!naturalSize) return;
    const scale11 = Math.max(0.5, Math.min(8, 1 / fitDimensions.fitScale));
    setIsAnimatingZoom(true);
    setActiveAnnotationId(null);
    setTransform({ x: 0, y: 0, scale: scale11 });
  };

  const focusAnnotation = (ann: ArtifactAnnotation) => {
    if (activeAnnotationId === ann.id) {
      resetZoom();
      return;
    }
    if (!fitDimensions.dispW || !fitDimensions.dispH) return;
    const { dispW, dispH } = fitDimensions;
    const cx = ((ann.boxX + ann.boxW / 2) / 100 - 0.5) * dispW;
    const cy = ((ann.boxY + ann.boxH / 2) / 100 - 0.5) * dispH;
    const zw = Math.max(12, (ann.boxW / 100) * dispW);
    const zh = Math.max(12, (ann.boxH / 100) * dispH);
    const targetScale = Math.max(
      1.35,
      Math.min(5.5, Math.min((stageSize.width * 0.62) / zw, (stageSize.height * 0.56) / zh))
    );

    setShowMarkers(true);
    setActiveAnnotationId(ann.id);
    setIsAnimatingZoom(true);
    setTransform({
      scale: targetScale,
      x: -cx * targetScale,
      y: -cy * targetScale,
    });
  };

  const getPointerPctInImage = (clientX: number, clientY: number): { xPct: number; yPct: number } | null => {
    const rect = imgBoxRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    const xPct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    return { xPct, yPct };
  };

  const handleStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isImage || e.button !== 0) return;

    if (isDrawingMode) {
      const pt = getPointerPctInImage(e.clientX, e.clientY);
      if (!pt) return;
      drawStartRef.current = pt;
      setDraftBox({ boxX: pt.xPct, boxY: pt.yPct, boxW: 0, boxH: 0 });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    setIsAnimatingZoom(false);
    panRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: transform.x,
      originY: transform.y,
    };
    setIsPanning(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleStagePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isDrawingMode && drawStartRef.current) {
      const pt = getPointerPctInImage(e.clientX, e.clientY);
      if (!pt) return;
      const sx = drawStartRef.current.xPct;
      const sy = drawStartRef.current.yPct;
      setDraftBox({
        boxX: Math.min(sx, pt.xPct),
        boxY: Math.min(sy, pt.yPct),
        boxW: Math.abs(pt.xPct - sx),
        boxH: Math.abs(pt.yPct - sy),
      });
      return;
    }

    const pan = panRef.current;
    if (!pan || pan.pointerId !== e.pointerId) return;
    setTransform((prev) => ({
      ...prev,
      x: pan.originX + (e.clientX - pan.startX),
      y: pan.originY + (e.clientY - pan.startY),
    }));
  };

  const handleStagePointerUp = () => {
    if (isDrawingMode && drawStartRef.current) {
      drawStartRef.current = null;
      if (draftBox && (draftBox.boxW < 1.5 || draftBox.boxH < 1.5)) {
        setDraftBox(null);
      } else if (draftBox) {
        setNewLabel('');
        setNewDateLabel('');
        setNewDescription('');
        setNewPersonId(activeItem.personId);
      }
      return;
    }
    panRef.current = null;
    setIsPanning(false);
  };

  const handleSaveNewAnnotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftBox || !newLabel.trim()) return;
    setSavingAnnotation(true);
    setInspectorError(null);
    try {
      const created = await createAnnotation({
        mediaId: activeItem.id,
        personId: newPersonId || undefined,
        label: newLabel.trim(),
        dateLabel: newDateLabel.trim() || undefined,
        description: newDescription.trim() || undefined,
        boxX: Math.round(draftBox.boxX * 100) / 100,
        boxY: Math.round(draftBox.boxY * 100) / 100,
        boxW: Math.round(draftBox.boxW * 100) / 100,
        boxH: Math.round(draftBox.boxH * 100) / 100,
        sortOrder: annotations.length,
      });
      setAnnotations((prev) => [...prev, created]);
      setDraftBox(null);
      setIsDrawingMode(false);
      setActiveAnnotationId(created.id);
    } catch (err) {
      setInspectorError(
        err instanceof Error ? err.message : 'Erreur lors de la sauvegarde du repère.'
      );
    } finally {
      setSavingAnnotation(false);
    }
  };

  const handleDeleteAnnotation = async (id: string) => {
    try {
      await deleteAnnotation(id);
      setAnnotations((prev) => prev.filter((a) => a.id !== id));
      if (activeAnnotationId === id) resetZoom();
    } catch (err) {
      setInspectorError(
        err instanceof Error ? err.message : 'Impossible de supprimer ce repère.'
      );
    }
  };

  const handleAiTranscribe = async () => {
    setAiBusy(true);
    setInspectorError(null);
    try {
      const result = await invokeAiTranscribeDocument(activeItem, ownerPerson, people, unions);
      const updated: MediaItem = {
        ...activeItem,
        transcription: result.transcription ?? activeItem.transcription,
        translation: result.translation ?? activeItem.translation,
        summary: result.summary ?? activeItem.summary,
      };
      await onUpdateMedia(updated);
      if (result.translation && !result.transcription) {
        setTextTab('translation');
      } else {
        setTextTab('original');
      }
    } catch (err) {
      setInspectorError(
        err instanceof Error ? err.message : 'Impossible de déchiffrer ce document.'
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleSaveText = async () => {
    setSavingText(true);
    setInspectorError(null);
    try {
      const updated: MediaItem =
        textTab === 'original'
          ? { ...activeItem, transcription: textDraft.trim() || undefined }
          : { ...activeItem, translation: textDraft.trim() || undefined };
      await onUpdateMedia(updated);
      setIsEditingText(false);
    } catch (err) {
      setInspectorError(
        err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.'
      );
    } finally {
      setSavingText(false);
    }
  };

  const handleCopyText = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 2000);
    } catch {
      // ignore
    }
  };

  const displayedText =
    textTab === 'original' ? activeItem.transcription : activeItem.translation;
  const captionMeta = [
    activeItem.dateText ?? activeItem.eventYear,
    activeItem.place,
    activeItem.archiveRef,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={activeItem.title}
      className="no-print fixed inset-0 z-[1050] flex flex-col bg-[#0E0E0D] text-[#F3EFE6] lg:flex-row"
    >
      {/* ZONE DOCUMENT (GAUCHE) */}
      <div className="relative flex min-h-[48vh] flex-1 flex-col overflow-hidden">
        {/* Mini barre haut-gauche */}
        <div className="pointer-events-auto absolute left-4 top-4 z-20 flex flex-wrap items-center gap-1.5 rounded-full border border-[#2A2825] bg-[#171615]/90 px-2 py-1 text-[11px] backdrop-blur-md">
          {isImage && (
            <>
              <button
                type="button"
                onClick={resetZoom}
                className="inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[#F3EFE6]/85 hover:bg-[#2A2825] hover:text-[#F3EFE6]"
              >
                <Maximize2 className="h-3 w-3" />
                Ajuster
              </button>
              <button
                type="button"
                onClick={setActualSize}
                className="h-6 rounded-full px-2 text-[#F3EFE6]/85 hover:bg-[#2A2825] hover:text-[#F3EFE6]"
              >
                1:1
              </button>
              <span className="min-w-[38px] text-center font-medium tabular-nums text-[#9C968C]">
                {Math.round(transform.scale * 100)}%
              </span>
              <span className="h-3.5 w-px bg-[#2A2825]" />
              <button
                type="button"
                onClick={() => setShowMarkers((prev) => !prev)}
                className={`inline-flex h-6 items-center gap-1 rounded-full px-2.5 transition-colors ${
                  showMarkers
                    ? 'bg-[#C9A66B]/20 text-[#C9A66B]'
                    : 'text-[#9C968C] hover:text-[#F3EFE6]'
                }`}
              >
                {showMarkers ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                Repères
              </button>
              {activeAnnotationId && (
                <button
                  type="button"
                  onClick={resetZoom}
                  className="h-6 rounded-full bg-[#C9A66B] px-2.5 font-medium text-[#141312]"
                >
                  Vue complète
                </button>
              )}
            </>
          )}
          {!isImage && (
            <span className="px-2 text-[#9C968C]">
              {activeIndex + 1} / {items.length}
            </span>
          )}
        </div>

        {/* Bandeau mode dessin */}
        {isDrawingMode && (
          <div className="pointer-events-none absolute left-1/2 top-16 z-20 -translate-x-1/2 rounded-full border border-[#C9A66B]/50 bg-[#171615]/95 px-4 py-1.5 text-xs font-medium text-[#E5C992] shadow-lg">
            Tracez un rectangle sur une signature, une date ou un nom
          </div>
        )}

        {/* Flèches de navigation < > */}
        {activeIndex > 0 && (
          <button
            type="button"
            onClick={goPrev}
            aria-label="Archive précédente"
            className="absolute left-3 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[#2A2825] bg-[#171615]/85 text-[#F3EFE6]/80 backdrop-blur-sm transition-colors hover:border-[#C9A66B]/50 hover:text-[#F3EFE6]"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}
        {activeIndex >= 0 && activeIndex < items.length - 1 && (
          <button
            type="button"
            onClick={goNext}
            aria-label="Archive suivante"
            className="absolute right-3 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[#2A2825] bg-[#171615]/85 text-[#F3EFE6]/80 backdrop-blur-sm transition-colors hover:border-[#C9A66B]/50 hover:text-[#F3EFE6]"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}

        {/* Scène de visualisation */}
        <div
          ref={stageRef}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerLeave={handleStagePointerUp}
          className={`relative flex flex-1 items-center justify-center overflow-hidden p-8 pb-20 ${
            isImage
              ? isDrawingMode
                ? 'cursor-crosshair'
                : isPanning
                  ? 'cursor-grabbing'
                  : 'cursor-grab'
              : ''
          }`}
        >
          {isImage ? (
            <div
              ref={imgBoxRef}
              style={{
                width: naturalSize ? `${fitDimensions.dispW}px` : 'auto',
                height: naturalSize ? `${fitDimensions.dispH}px` : 'auto',
                transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
                transformOrigin: 'center center',
                transition: isAnimatingZoom
                  ? 'transform 600ms cubic-bezier(0.22, 1, 0.36, 1)'
                  : 'none',
              }}
              className="relative select-none"
            >
              <img
                src={activeItem.url}
                alt={activeItem.title}
                draggable={false}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth && img.naturalHeight) {
                    setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
                  }
                }}
                className="block h-full w-full rounded-[2px] shadow-2xl"
              />

              {/* Repères existants */}
              {showMarkers &&
                naturalSize &&
                annotations.map((ann) => {
                  const isActive = ann.id === activeAnnotationId;
                  return (
                    <button
                      key={ann.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        focusAnnotation(ann);
                      }}
                      title={ann.label}
                      style={{
                        left: `${ann.boxX}%`,
                        top: `${ann.boxY}%`,
                        width: `${ann.boxW}%`,
                        height: `${ann.boxH}%`,
                      }}
                      className={`absolute rounded-[3px] transition-all duration-300 ${
                        isActive
                          ? 'border-[2px] border-[#C9A66B] bg-[#C9A66B]/10 shadow-[0_0_0_2px_rgba(201,166,107,0.3)]'
                          : 'border border-[#C9A66B]/55 bg-[#C9A66B]/[0.04] hover:border-[#C9A66B] hover:bg-[#C9A66B]/12'
                      }`}
                    />
                  );
                })}

              {/* Rectangle en cours de tracé */}
              {draftBox && (
                <div
                  style={{
                    left: `${draftBox.boxX}%`,
                    top: `${draftBox.boxY}%`,
                    width: `${draftBox.boxW}%`,
                    height: `${draftBox.boxH}%`,
                  }}
                  className="pointer-events-none absolute rounded-[3px] border-2 border-dashed border-[#C9A66B] bg-[#C9A66B]/15"
                />
              )}
            </div>
          ) : isPdf && activeItem.url ? (
            <iframe
              src={activeItem.url}
              title={activeItem.title}
              className="h-full w-full max-w-4xl rounded-xl border border-[#2A2825] bg-white"
            />
          ) : activeItem.type === 'audio' && activeItem.url ? (
            <div className="w-full max-w-md rounded-2xl border border-[#2A2825] bg-[#171615] p-6 text-center">
              <p className="font-serif text-xl text-[#F3EFE6]">{activeItem.title}</p>
              <audio controls src={activeItem.url} className="mt-5 w-full" />
            </div>
          ) : activeItem.type === 'video' && activeItem.url ? (
            <video
              controls
              src={activeItem.url}
              className="max-h-full max-w-full rounded-xl border border-[#2A2825]"
            />
          ) : (
            <div className="max-w-lg rounded-2xl border border-[#2A2825] bg-[#171615] p-8 text-center">
              <FileText className="mx-auto h-10 w-10 text-[#C9A66B]" />
              <p className="mt-4 font-serif text-2xl text-[#F3EFE6]">{activeItem.title}</p>
              {activeItem.archiveRef && (
                <p className="mt-1 text-xs text-[#C9A66B]">{activeItem.archiveRef}</p>
              )}
              <p className="mt-3 text-xs text-[#9C968C]">
                Aucun fichier image attaché à cette référence d’archive.
              </p>
            </div>
          )}
        </div>

        {/* Légende centrée en bas sous le document */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0E0E0D] via-[#0E0E0D]/85 to-transparent px-6 pb-4 pt-10 text-center">
          <p className="font-serif text-[16px] font-medium text-[#F3EFE6]">{activeItem.title}</p>
          {captionMeta && <p className="mt-0.5 text-[11px] text-[#9C968C]">{captionMeta}</p>}
        </div>
      </div>

      {/* PANNEAU INSPECTEUR SOMBRE (DROITE, 390px) */}
      <aside className="flex max-h-[52vh] w-full shrink-0 flex-col border-t border-[#2A2825] bg-[#171615] lg:max-h-none lg:w-[390px] lg:border-l lg:border-t-0">
        {readingMode ? (
          /* Mode lecture intégrale confortable */
          <>
            <div className="flex shrink-0 items-center justify-between border-b border-[#2A2825] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setReadingMode(null)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C9A66B] hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Retour à l’archive
              </button>
              <div className="flex items-center gap-1.5">
                {displayedText && (
                  <button
                    type="button"
                    onClick={() => void handleCopyText(displayedText)}
                    className="inline-flex h-7 items-center gap-1 rounded-full border border-[#2A2825] px-2.5 text-[11px] text-[#F3EFE6]/85 hover:bg-[#2A2825]"
                  >
                    {copiedText ? <Check className="h-3 w-3 text-[#C9A66B]" /> : <Copy className="h-3 w-3" />}
                    {copiedText ? 'Copié' : 'Copier'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fermer"
                  className="rounded-full p-1 text-[#9C968C] hover:bg-[#2A2825] hover:text-[#F3EFE6]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#C9A66B]">
                {readingMode === 'original' ? 'Transcription originale' : 'Traduction française'}
              </p>
              <p className="whitespace-pre-wrap font-serif text-[15px] leading-[1.85] text-[#F3EFE6]">
                {(readingMode === 'original' ? activeItem.transcription : activeItem.translation) ||
                  'Aucun texte enregistré.'}
              </p>
            </div>
          </>
        ) : (
          <>
            {/* 1. En-tête inspecteur */}
            <div className="shrink-0 border-b border-[#2A2825] px-5 py-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#C9A66B]">
                  {formatArchiveCategory(activeItem.category)}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onEditMedia(activeItem)}
                    title="Modifier les métadonnées"
                    className="inline-flex h-7 items-center gap-1 rounded-full border border-[#2A2825] px-2.5 text-[11px] text-[#F3EFE6]/85 hover:bg-[#2A2825]"
                  >
                    <Edit3 className="h-3 w-3" />
                    Modifier
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Fermer la visionneuse"
                    className="flex h-7 w-7 items-center justify-center rounded-full text-[#9C968C] hover:bg-[#2A2825] hover:text-[#F3EFE6]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <h2 className="mt-1.5 font-serif text-[21px] font-medium leading-tight text-[#F3EFE6]">
                {activeItem.title}
              </h2>
              {activeItem.summary && (
                <p className="mt-2 text-[12.5px] leading-relaxed text-[#9C968C]">
                  {activeItem.summary}
                </p>
              )}
            </div>

            {/* Contenu inspecteur scrollable */}
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {inspectorError && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-950/40 px-3 py-2.5 text-[11.5px] text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>{inspectorError}</span>
                </div>
              )}

              {/* 2. Repères sur le document */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.13em] text-[#9C968C]">
                    Repères sur le document ({annotations.length})
                  </h3>
                  {isImage && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsDrawingMode((prev) => !prev);
                        setDraftBox(null);
                      }}
                      className={`inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[10.5px] font-medium transition-colors ${
                        isDrawingMode
                          ? 'bg-[#C9A66B] text-[#141312]'
                          : 'border border-[#2A2825] text-[#C9A66B] hover:border-[#C9A66B]/60'
                      }`}
                    >
                      <Plus className="h-3 w-3" />
                      {isDrawingMode ? 'Annuler tracé' : 'Ajouter un repère'}
                    </button>
                  )}
                </div>

                {/* Formulaire inline après tracé d'un rectangle */}
                {draftBox && draftBox.boxW >= 1.5 && draftBox.boxH >= 1.5 && !drawStartRef.current && (
                  <form
                    onSubmit={handleSaveNewAnnotation}
                    className="space-y-2.5 rounded-xl border border-[#C9A66B]/45 bg-[#1F1D1A] p-3"
                  >
                    <p className="text-[11px] font-medium text-[#C9A66B]">Nouveau repère</p>
                    <input
                      type="text"
                      required
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                      placeholder="Ex. Signature d'Albert Weinmann"
                      className="h-8 w-full rounded-lg border border-[#38342F] bg-[#141312] px-2.5 text-xs text-[#F3EFE6] placeholder:text-[#757068] focus:border-[#C9A66B] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newDateLabel}
                      onChange={(e) => setNewDateLabel(e.target.value)}
                      placeholder="Date / groupe optionnel (ex. 1901)"
                      className="h-8 w-full rounded-lg border border-[#38342F] bg-[#141312] px-2.5 text-xs text-[#F3EFE6] placeholder:text-[#757068] focus:border-[#C9A66B] focus:outline-none"
                    />
                    <select
                      value={newPersonId}
                      onChange={(e) => setNewPersonId(e.target.value)}
                      className="h-8 w-full rounded-lg border border-[#38342F] bg-[#141312] px-2 text-xs text-[#F3EFE6] focus:border-[#C9A66B] focus:outline-none"
                    >
                      <option value="">Aucune personne liée</option>
                      {people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {getDisplayName(p, false)}
                        </option>
                      ))}
                    </select>
                    <textarea
                      rows={2}
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                      placeholder="Note ou détail optionnel…"
                      className="w-full rounded-lg border border-[#38342F] bg-[#141312] px-2.5 py-1.5 text-xs text-[#F3EFE6] placeholder:text-[#757068] focus:border-[#C9A66B] focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDraftBox(null);
                          setIsDrawingMode(false);
                        }}
                        className="h-7 rounded-full border border-[#38342F] px-3 text-[11px] text-[#9C968C] hover:text-[#F3EFE6]"
                      >
                        Annuler
                      </button>
                      <button
                        type="submit"
                        disabled={savingAnnotation || !newLabel.trim()}
                        className="h-7 rounded-full bg-[#C9A66B] px-3 text-[11px] font-semibold text-[#141312] disabled:opacity-45"
                      >
                        {savingAnnotation ? '…' : 'Enregistrer'}
                      </button>
                    </div>
                  </form>
                )}

                {loadingAnnotations ? (
                  <div className="flex items-center gap-2 py-2 text-xs text-[#9C968C]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Chargement des repères…
                  </div>
                ) : annotations.length === 0 ? (
                  <p className="text-[11.5px] italic text-[#7B766E]">
                    Aucun repère tracé. Utilisez « Ajouter un repère » pour zoomer sur une
                    signature ou une mention précise.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {groupedAnnotations.map((group) => (
                      <div key={group.dateLabel ?? 'ungrouped'} className="space-y-1">
                        {group.dateLabel && (
                          <p className="px-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#C9A66B]/85">
                            {group.dateLabel}
                          </p>
                        )}
                        {group.items.map((ann) => {
                          const isActive = ann.id === activeAnnotationId;
                          return (
                            <div
                              key={ann.id}
                              className={`group/ann flex items-start gap-2 rounded-xl border px-3 py-2 transition-colors ${
                                isActive
                                  ? 'border-[#C9A66B] bg-[#C9A66B]/12'
                                  : 'border-[#2A2825] bg-[#1E1C1A] hover:border-[#3D3933]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => focusAnnotation(ann)}
                                className="flex min-w-0 flex-1 items-start gap-2 text-left"
                              >
                                <Search
                                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                    isActive ? 'text-[#C9A66B]' : 'text-[#9C968C]'
                                  }`}
                                />
                                <div className="min-w-0">
                                  <p
                                    className={`text-[12.5px] font-medium leading-snug ${
                                      isActive ? 'text-[#F3EFE6]' : 'text-[#E5E0D6]'
                                    }`}
                                  >
                                    {ann.label}
                                  </p>
                                  {ann.description && (
                                    <p className="mt-0.5 text-[11px] leading-snug text-[#9C968C]">
                                      {ann.description}
                                    </p>
                                  )}
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteAnnotation(ann.id)}
                                title="Supprimer ce repère"
                                aria-label="Supprimer ce repère"
                                className="rounded p-1 text-[#7B766E] opacity-0 transition-opacity hover:bg-red-950/60 hover:text-red-300 group-hover/ann:opacity-100"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 3. Transcription & Traduction */}
              <section className="space-y-2.5 border-t border-[#2A2825] pt-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center rounded-full border border-[#2A2825] bg-[#131211] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setTextTab('original');
                        setIsEditingText(false);
                      }}
                      className={`rounded-full px-2.5 py-0.5 font-medium transition-colors ${
                        textTab === 'original'
                          ? 'bg-[#2A2825] text-[#F3EFE6]'
                          : 'text-[#9C968C] hover:text-[#F3EFE6]'
                      }`}
                    >
                      Original
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTextTab('translation');
                        setIsEditingText(false);
                      }}
                      className={`rounded-full px-2.5 py-0.5 font-medium transition-colors ${
                        textTab === 'translation'
                          ? 'bg-[#2A2825] text-[#F3EFE6]'
                          : 'text-[#9C968C] hover:text-[#F3EFE6]'
                      }`}
                    >
                      Traduction
                    </button>
                  </div>

                  {!isEditingText && (
                    <button
                      type="button"
                      onClick={() => {
                        setTextDraft(displayedText ?? '');
                        setIsEditingText(true);
                      }}
                      className="text-[11px] text-[#9C968C] hover:text-[#F3EFE6]"
                    >
                      Éditer
                    </button>
                  )}
                </div>

                {isEditingText ? (
                  <div className="space-y-2">
                    <textarea
                      rows={5}
                      value={textDraft}
                      onChange={(e) => setTextDraft(e.target.value)}
                      placeholder={
                        textTab === 'original'
                          ? 'Saisissez la transcription originale…'
                          : 'Saisissez la traduction française…'
                      }
                      className="w-full rounded-xl border border-[#38342F] bg-[#131211] p-3 font-serif text-[13px] leading-relaxed text-[#F3EFE6] focus:border-[#C9A66B] focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setIsEditingText(false)}
                        className="h-7 rounded-full border border-[#2A2825] px-3 text-[11px] text-[#9C968C] hover:text-[#F3EFE6]"
                      >
                        Annuler
                      </button>
                      <button
                        type="button"
                        disabled={savingText}
                        onClick={() => void handleSaveText()}
                        className="h-7 rounded-full bg-[#C9A66B] px-3 text-[11px] font-semibold text-[#141312] disabled:opacity-50"
                      >
                        {savingText ? '…' : 'Enregistrer'}
                      </button>
                    </div>
                  </div>
                ) : displayedText ? (
                  <div className="space-y-2 rounded-xl border border-[#2A2825] bg-[#131211] p-3.5">
                    <p className="line-clamp-4 whitespace-pre-wrap font-serif text-[13.5px] leading-relaxed text-[#E5E0D6]">
                      {displayedText}
                    </p>
                    <button
                      type="button"
                      onClick={() => setReadingMode(textTab)}
                      className="text-[11.5px] font-medium text-[#C9A66B] hover:underline"
                    >
                      Lire en entier →
                    </button>
                  </div>
                ) : (
                  <p className="text-[11.5px] italic text-[#7B766E]">
                    {textTab === 'original'
                      ? 'Aucune transcription enregistrée.'
                      : 'Aucune traduction enregistrée.'}
                  </p>
                )}

                {isImage && (
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={() => void handleAiTranscribe()}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-full border border-[#C9A66B]/40 bg-[#C9A66B]/12 text-[11.5px] font-medium text-[#E5C992] transition-colors hover:bg-[#C9A66B]/22 disabled:opacity-50"
                  >
                    {aiBusy ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Déchiffrage en cours…
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        Déchiffrer &amp; Traduire (IA)
                      </>
                    )}
                  </button>
                )}
              </section>

              {/* 4. Personne(s) liée(s) */}
              {linkedPeople.length > 0 && (
                <section className="space-y-2 border-t border-[#2A2825] pt-4">
                  <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.13em] text-[#9C968C]">
                    Personne{linkedPeople.length > 1 ? 's' : ''} liée
                    {linkedPeople.length > 1 ? 's' : ''}
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {linkedPeople.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectPerson(p.id);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#2A2825] bg-[#1E1C1A] px-3 py-1 text-xs font-medium text-[#F3EFE6] transition-colors hover:border-[#C9A66B]/60 hover:text-[#E5C992]"
                      >
                        <User className="h-3 w-3 text-[#C9A66B]" />
                        {getDisplayName(p, false)}
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
