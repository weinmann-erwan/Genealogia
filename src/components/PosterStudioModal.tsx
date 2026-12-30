import {
  Check,
  Download,
  FileCode2,
  Frame,
  Loader2,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Person, Union } from '../types/genealogy';
import { getDisplayName } from '../utils/formatters';
import {
  exportPosterAsPngHd,
  exportPosterAsSvg,
  imageUrlToDataUrl,
  slugifyPosterFilename,
} from '../utils/posterExport';
import {
  POSTER_FORMATS,
  POSTER_THEMES,
  buildPosterDefaultTexts,
  buildPosterWheelLayout,
  type PosterColorMode,
  type PosterConfig,
  type PosterFormat,
  type PosterFrameSimulation,
  type PosterSweep,
  type PosterThemeId,
} from '../utils/posterLayout';
import { PosterCanvasSvg } from './PosterCanvasSvg';

interface PosterStudioModalProps {
  isOpen: boolean;
  people: Person[];
  unions: Union[];
  defaultFocusPersonId: string | null;
  onClose: () => void;
}

const THEME_LIST: PosterThemeId[] = [
  'archive',
  'night-gold',
  'forest-brass',
  'gallery',
  'earth-linen',
];

const COLOR_MODE_OPTIONS: { id: PosterColorMode; label: string }[] = [
  { id: 'origin', label: 'Par origine' },
  { id: 'branch', label: 'Par branche' },
  { id: 'generation', label: 'Par génération' },
  { id: 'monochrome', label: 'Monochrome' },
];

const SWEEP_OPTIONS: { value: PosterSweep; label: string }[] = [
  { value: 210, label: 'Éventail (210°)' },
  { value: 270, label: 'Arc ample (270°)' },
  { value: 360, label: 'Roue complète (360°)' },
];

const FRAME_OPTIONS: { id: PosterFrameSimulation; label: string }[] = [
  { id: 'none', label: 'Sans cadre' },
  { id: 'oak', label: 'Chêne clair' },
  { id: 'black', label: 'Noir mat' },
];

function ToggleRow({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label
      className={`flex items-center justify-between gap-3 py-1.5 text-xs ${
        disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <span className="text-ink">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-ink' : 'bg-border-strong'
        }`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-card shadow-xs transition-transform ${
            checked ? 'left-[18px]' : 'left-0.5'
          }`}
        />
      </button>
    </label>
  );
}

export function PosterStudioModal({
  isOpen,
  people,
  unions,
  defaultFocusPersonId,
  onClose,
}: PosterStudioModalProps) {
  const svgRef = useRef<SVGSVGElement>(null);

  const [config, setConfig] = useState<PosterConfig>({
    focusPersonId: defaultFocusPersonId,
    themeId: 'archive',
    format: 'portrait',
    sweep: 210,
    maxGenerations: 'all',
    colorMode: 'origin',
    title: '',
    subtitle: '',
    footer: '',
    titlePosition: 'bottom',
    showDates: true,
    showPlaces: true,
    showDoubleFrame: true,
    showOriginLegend: true,
    showPaperGrain: true,
    showFocusName: true,
  });
  const [frameSimulation, setFrameSimulation] = useState<PosterFrameSimulation>('oak');
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null>(null);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [exportStatus, setExportStatus] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const sortedPeople = useMemo(
    () =>
      [...people].sort((a, b) =>
        getDisplayName(a, false).localeCompare(getDisplayName(b, false), 'fr')
      ),
    [people]
  );

  // Initialisation propre à l'ouverture
  useEffect(() => {
    if (!isOpen) return;
    const focusId =
      defaultFocusPersonId && people.some((p) => p.id === defaultFocusPersonId)
        ? defaultFocusPersonId
        : people[0]?.id ?? null;

    const previewWheel = buildPosterWheelLayout(focusId, people, unions, 210, 'all');
    const defaults = previewWheel
      ? buildPosterDefaultTexts(previewWheel)
      : { title: 'ARBRE FAMILIAL', subtitle: '', footer: '' };

    setConfig((prev) => ({
      ...prev,
      focusPersonId: focusId,
      title: defaults.title,
      subtitle: defaults.subtitle,
      footer: defaults.footer,
      titlePosition: prev.sweep === 210 ? 'bottom' : prev.titlePosition,
    }));
    setExportStatus(null);
  }, [isOpen, defaultFocusPersonId, people, unions]);

  const wheelData = useMemo(
    () =>
      buildPosterWheelLayout(
        config.focusPersonId,
        people,
        unions,
        config.sweep,
        config.maxGenerations
      ),
    [config.focusPersonId, people, unions, config.sweep, config.maxGenerations]
  );

  // Convertit l'avatar distant en base64 pour un export PNG sans blocage CORS
  useEffect(() => {
    if (!isOpen || !wheelData?.focusPerson.avatarUrl) {
      setAvatarDataUrl(null);
      return;
    }
    let cancelled = false;
    imageUrlToDataUrl(wheelData.focusPerson.avatarUrl).then((dataUrl) => {
      if (!cancelled) setAvatarDataUrl(dataUrl);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, wheelData?.focusPerson.avatarUrl]);

  if (!isOpen) return null;

  const formatSpec = POSTER_FORMATS[config.format];
  const aspectRatio = `${formatSpec.viewBoxW} / ${formatSpec.viewBoxH}`;

  const updateConfig = <K extends keyof PosterConfig>(key: K, value: PosterConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
    setExportStatus(null);
  };

  const handleChangeFocusPerson = (nextId: string) => {
    const nextWheel = buildPosterWheelLayout(nextId, people, unions, config.sweep, config.maxGenerations);
    const defaults = nextWheel ? buildPosterDefaultTexts(nextWheel) : null;
    setConfig((prev) => ({
      ...prev,
      focusPersonId: nextId,
      ...(defaults ? defaults : {}),
    }));
    setExportStatus(null);
  };

  const handleResetTexts = () => {
    if (!wheelData) return;
    const defaults = buildPosterDefaultTexts(wheelData);
    setConfig((prev) => ({
      ...prev,
      title: defaults.title,
      subtitle: defaults.subtitle,
      footer: defaults.footer,
    }));
    setExportStatus(null);
  };

  const handleExportPng = async () => {
    if (!svgRef.current || isExportingPng) return;
    setIsExportingPng(true);
    setExportStatus(null);
    try {
      const filename = slugifyPosterFilename(config.title);
      await exportPosterAsPngHd(
        svgRef.current,
        formatSpec.exportW,
        formatSpec.exportH,
        filename
      );
      setExportStatus({
        kind: 'success',
        text: `PNG HD exporté (${formatSpec.exportW}×${formatSpec.exportH} px).`,
      });
    } catch (err) {
      setExportStatus({
        kind: 'error',
        text: err instanceof Error ? err.message : "Erreur lors de l'export PNG HD.",
      });
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    try {
      const filename = slugifyPosterFilename(config.title);
      exportPosterAsSvg(svgRef.current, formatSpec.viewBoxW, formatSpec.viewBoxH, filename);
      setExportStatus({
        kind: 'success',
        text: 'Fichier vectoriel SVG téléchargé.',
      });
    } catch (err) {
      setExportStatus({
        kind: 'error',
        text: err instanceof Error ? err.message : "Erreur lors de l'export SVG.",
      });
    }
  };

  // Classes de simulation de cadre réaliste
  const frameWrapperStyle =
    frameSimulation === 'oak'
      ? {
          padding: '14px',
          background: 'linear-gradient(145deg, #D5B890 0%, #B89364 55%, #C9A678 100%)',
          boxShadow:
            '0 28px 65px -20px rgba(28, 27, 25, 0.36), inset 0 1px 1px rgba(255,255,255,0.45), inset 0 -1px 2px rgba(70,48,22,0.35)',
        }
      : frameSimulation === 'black'
        ? {
            padding: '14px',
            background: 'linear-gradient(145deg, #2B2A28 0%, #161614 60%, #242321 100%)',
            boxShadow:
              '0 28px 65px -20px rgba(28, 27, 25, 0.42), inset 0 1px 1px rgba(255,255,255,0.12)',
          }
        : {
            boxShadow:
              '0 26px 60px -18px rgba(28, 27, 25, 0.28), 0 4px 12px rgba(28, 27, 25, 0.08)',
          };

  const maxDepthForSlider = Math.max(3, Math.min(8, wheelData?.maxAvailableGenerations || 6));
  const sliderVal =
    config.maxGenerations === 'all' ? maxDepthForSlider : Math.min(8, Math.max(3, config.maxGenerations));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Atelier d'Affiches"
      className="poster-studio-print-root fixed inset-0 z-[1040] flex flex-col lg:flex-row bg-[#EAE6DF] overflow-hidden"
    >
      {/* Zone centrale : Aperçu en direct */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Barre supérieure de l'atelier */}
        <header className="no-print flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#DCD6CC] bg-[#F2EFE9]/90 px-5 py-3 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-gold/35 bg-card text-[#7E6034] shadow-2xs">
              <Frame className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-medium leading-none text-ink">
                Atelier d&apos;Affiches
              </h2>
              <p className="mt-0.5 text-[11px] text-muted">
                {formatSpec.label} ({formatSpec.sublabel}) · {formatSpec.exportW}×{formatSpec.exportH} px · 300 DPI
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Simuler un cadre */}
            <div
              role="group"
              aria-label="Simuler un cadre"
              className="flex items-center gap-0.5 rounded-full border border-[#DCD6CC] bg-card p-0.5"
            >
              {FRAME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFrameSimulation(opt.id)}
                  className={`h-7 rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                    frameSimulation === opt.id
                      ? 'bg-ink text-paper'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#DCD6CC] bg-card px-3.5 text-xs font-medium text-ink transition-colors hover:bg-paper"
            >
              <X className="h-3.5 w-3.5" />
              Fermer
            </button>
          </div>
        </header>

        {/* Table d'aperçu */}
        <div className="flex flex-1 items-center justify-center overflow-auto p-6 sm:p-10 print:p-0">
          {!wheelData ? (
            <div className="rounded-2xl border border-border bg-card px-8 py-10 text-center shadow-sm">
              <p className="font-serif text-xl text-ink">Aucune donnée à afficher</p>
              <p className="mt-1 text-xs text-muted">
                Ajoutez des membres à votre arbre pour générer une affiche.
              </p>
            </div>
          ) : (
            <div
              className="poster-print-canvas transition-all duration-300"
              style={{
                ...frameWrapperStyle,
                maxHeight: '100%',
                maxWidth: '100%',
              }}
            >
              {/* Passe-partout discret lorsque le cadre est simulé */}
              <div
                className={
                  frameSimulation !== 'none'
                    ? 'bg-[#F8F5F0] p-3.5 sm:p-5 shadow-inner print:bg-transparent print:p-0 print:shadow-none'
                    : ''
                }
              >
                <div
                  style={{
                    aspectRatio,
                    height: config.format === 'landscape' ? 'min(64vh, 580px)' : 'min(74vh, 720px)',
                    maxWidth: 'min(78vw, 900px)',
                  }}
                  className="relative overflow-hidden bg-white print:h-auto print:max-w-none"
                >
                  <PosterCanvasSvg
                    ref={svgRef}
                    config={config}
                    wheelData={wheelData}
                    avatarDataUrl={avatarDataUrl}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Panneau de personnalisation à droite (370px) */}
      <aside className="no-print flex w-full shrink-0 flex-col border-t lg:border-l lg:border-t-0 border-border bg-card lg:w-[370px] max-h-[45vh] lg:max-h-none">
        <div className="flex-1 overflow-y-auto divide-y divide-border/80">
          {/* Personne centrale */}
          <section className="p-5 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">
                Personne centrale
              </h3>
              <button
                type="button"
                onClick={handleResetTexts}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-muted hover:text-ink"
              >
                <RotateCcw className="h-3 w-3" />
                Textes auto
              </button>
            </div>
            <select
              value={config.focusPersonId ?? ''}
              onChange={(e) => handleChangeFocusPerson(e.target.value)}
              className="h-9 w-full rounded-xl border border-border bg-paper px-3 text-xs font-medium text-ink focus:border-sage focus:outline-none"
            >
              {sortedPeople.map((p) => (
                <option key={p.id} value={p.id}>
                  {getDisplayName(p, false)}
                  {p.birthYear ? ` (${p.birthYear})` : ''}
                </option>
              ))}
            </select>
          </section>

          {/* 1. Thèmes visuels */}
          <section className="p-5 space-y-3">
            <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">
              Thème visuel
            </h3>
            <div className="space-y-2">
              {THEME_LIST.map((themeId) => {
                const t = POSTER_THEMES[themeId];
                const active = config.themeId === themeId;
                return (
                  <button
                    key={themeId}
                    type="button"
                    onClick={() => updateConfig('themeId', themeId)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-all ${
                      active
                        ? 'border-ink bg-paper shadow-2xs ring-1 ring-ink/15'
                        : 'border-border bg-card hover:border-border-strong'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-serif text-[14px] font-medium leading-tight text-ink">
                        {t.name}
                      </p>
                      <p className="text-[10.5px] text-muted">{t.subtitle}</p>
                    </div>
                    <div className="flex shrink-0 items-center -space-x-1">
                      {t.swatches.map((hex, i) => (
                        <span
                          key={i}
                          style={{ backgroundColor: hex }}
                          className="h-5 w-5 rounded-full border border-black/15 shadow-2xs"
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Format & Géométrie */}
          <section className="p-5 space-y-4">
            <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">
              Format &amp; Géométrie
            </h3>

            {/* Format */}
            <div className="grid grid-cols-3 gap-1.5">
              {(['portrait', 'landscape', 'square'] as PosterFormat[]).map((fmt) => {
                const spec = POSTER_FORMATS[fmt];
                const active = config.format === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => updateConfig('format', fmt)}
                    className={`rounded-xl border px-2 py-2 text-center transition-colors ${
                      active
                        ? 'border-ink bg-ink text-paper'
                        : 'border-border bg-paper text-ink hover:border-border-strong'
                    }`}
                  >
                    <p className="text-[11.5px] font-medium">{spec.label}</p>
                    <p className={`text-[9.5px] ${active ? 'text-paper/70' : 'text-muted'}`}>
                      {spec.sublabel}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Ouverture */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-muted">Ouverture de la roue</span>
              <div className="grid grid-cols-3 gap-1.5">
                {SWEEP_OPTIONS.map((opt) => {
                  const active = config.sweep === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setConfig((prev) => ({
                          ...prev,
                          sweep: opt.value,
                          titlePosition: opt.value === 210 ? 'bottom' : prev.titlePosition,
                        }));
                        setExportStatus(null);
                      }}
                      className={`h-8 rounded-lg border px-1.5 text-[10.5px] font-medium transition-colors ${
                        active
                          ? 'border-ink bg-ink text-paper'
                          : 'border-border bg-paper text-ink hover:border-border-strong'
                      }`}
                    >
                      {opt.value}°
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Profondeur */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-muted">Profondeur</span>
                <div className="flex items-center gap-2">
                  <span className="font-medium text-ink">
                    {config.maxGenerations === 'all'
                      ? `Toutes (${wheelData?.maxAvailableGenerations ?? 0} gén.)`
                      : `${config.maxGenerations} générations`}
                  </span>
                  {config.maxGenerations !== 'all' && (
                    <button
                      type="button"
                      onClick={() => updateConfig('maxGenerations', 'all')}
                      className="text-[10.5px] text-sage hover:underline"
                    >
                      Toutes
                    </button>
                  )}
                </div>
              </div>
              <input
                type="range"
                min={3}
                max={8}
                step={1}
                value={sliderVal}
                onChange={(e) =>
                  updateConfig('maxGenerations', Number.parseInt(e.target.value, 10))
                }
                aria-label="Nombre de générations"
                className="lignees-range w-full"
              />
            </div>

            {/* Coloration */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-muted">Coloration des secteurs</span>
              <div className="grid grid-cols-2 gap-1.5">
                {COLOR_MODE_OPTIONS.map((opt) => {
                  const active = config.colorMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateConfig('colorMode', opt.id)}
                      className={`h-8 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-ink bg-ink text-paper'
                          : 'border-border bg-paper text-ink hover:border-border-strong'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 3. Typographie & Textes */}
          <section className="p-5 space-y-3">
            <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">
              Typographie &amp; Textes
            </h3>

            <label className="block space-y-1">
              <span className="text-[11px] text-muted">Titre principal</span>
              <input
                type="text"
                value={config.title}
                onChange={(e) => updateConfig('title', e.target.value)}
                placeholder="FAMILLE WEINMANN"
                className="h-9 w-full rounded-xl border border-border bg-paper px-3 font-serif text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-muted">Sous-titre</span>
              <input
                type="text"
                value={config.subtitle}
                onChange={(e) => updateConfig('subtitle', e.target.value)}
                placeholder="ALSACE · MOSELLE · 1807 — 2026"
                className="h-9 w-full rounded-xl border border-border bg-paper px-3 text-xs text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-muted">Mention de pied de page</span>
              <input
                type="text"
                value={config.footer}
                onChange={(e) => updateConfig('footer', e.target.value)}
                placeholder="Lignée ascendante · 6 générations"
                className="h-9 w-full rounded-xl border border-border bg-paper px-3 text-xs text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </label>

            <div className="space-y-1.5 pt-1">
              <span className="text-[11px] text-muted">Position du bloc titre</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'top', label: 'En haut' },
                    { id: 'bottom', label: 'En bas' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateConfig('titlePosition', opt.id)}
                    className={`h-8 rounded-lg border text-[11.5px] font-medium transition-colors ${
                      config.titlePosition === opt.id
                        ? 'border-ink bg-ink text-paper'
                        : 'border-border bg-paper text-ink hover:border-border-strong'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 4. Détails & Finitions */}
          <section className="p-5 space-y-1">
            <h3 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">
              Détails &amp; Finitions
            </h3>
            <ToggleRow
              label="Afficher les dates"
              checked={config.showDates}
              onChange={(v) => updateConfig('showDates', v)}
            />
            <ToggleRow
              label="Afficher les lieux (anneaux intérieurs)"
              checked={config.showPlaces}
              onChange={(v) => updateConfig('showPlaces', v)}
            />
            <ToggleRow
              label="Cadre double filet"
              checked={config.showDoubleFrame}
              onChange={(v) => updateConfig('showDoubleFrame', v)}
            />
            <ToggleRow
              label="Légende des origines"
              checked={config.showOriginLegend}
              disabled={config.colorMode !== 'origin'}
              onChange={(v) => updateConfig('showOriginLegend', v)}
            />
            <ToggleRow
              label="Grain papier subtil"
              checked={config.showPaperGrain}
              onChange={(v) => updateConfig('showPaperGrain', v)}
            />
            <ToggleRow
              label="Nom de la personne centrale"
              checked={config.showFocusName}
              onChange={(v) => updateConfig('showFocusName', v)}
            />
          </section>
        </div>

        {/* Zone d'exports HD sticky */}
        <footer className="shrink-0 space-y-2 border-t border-border bg-paper/75 p-4">
          {exportStatus && (
            <div
              className={`flex items-center gap-2 rounded-xl px-3 py-2 text-[11px] font-medium ${
                exportStatus.kind === 'success'
                  ? 'bg-sage-soft text-sage'
                  : 'bg-red-50 text-red-800 border border-red-200'
              }`}
            >
              {exportStatus.kind === 'success' && <Check className="h-3.5 w-3.5 shrink-0" />}
              <span className="truncate">{exportStatus.text}</span>
            </div>
          )}

          <button
            type="button"
            disabled={!wheelData || isExportingPng}
            onClick={() => void handleExportPng()}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 text-xs font-medium text-paper shadow-xs transition-colors hover:bg-sage disabled:opacity-50"
          >
            {isExportingPng ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Génération HD 300 DPI…
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                Télécharger PNG HD (300 DPI)
              </>
            )}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!wheelData}
              onClick={handleExportSvg}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-3 text-[11.5px] font-medium text-ink transition-colors hover:border-border-strong hover:bg-paper disabled:opacity-50"
            >
              <FileCode2 className="h-3.5 w-3.5 text-muted" />
              SVG (Vectoriel)
            </button>
            <button
              type="button"
              disabled={!wheelData}
              onClick={() => window.print()}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-3 text-[11.5px] font-medium text-ink transition-colors hover:border-border-strong hover:bg-paper disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5 text-muted" />
              Imprimer / PDF
            </button>
          </div>
        </footer>
      </aside>
    </div>
  );
}
