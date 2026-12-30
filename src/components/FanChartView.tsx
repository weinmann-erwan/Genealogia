import {
  ChevronDown,
  Compass,
  Frame,
  GitFork,
  Minus,
  Plus,
  Upload,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { Person, Union } from '../types/genealogy';
import {
  buildFanChartData,
  FAN_CENTER_RADIUS,
  getSectorColors,
  ORIGIN_PALETTE,
  type FanColorMode,
  type FanSector,
} from '../utils/fanChartLayout';
import { formatLifespan, getDisplayName, getInitials } from '../utils/formatters';

interface FanChartViewProps {
  people: Person[];
  unions: Union[];
  focusPersonId: string | null;
  selectedPersonId: string | null;
  onSelectPerson: (personId: string) => void;
  onSwitchToGraph: () => void;
  onOpenPosterStudio?: () => void;
  onAddFirstMember: () => void;
  onTriggerImport: () => void;
}

const DEPTH_CHOICES: { value: number | 'all'; label: string }[] = [
  { value: 3, label: '3 gén.' },
  { value: 4, label: '4 gén.' },
  { value: 5, label: '5 gén.' },
  { value: 6, label: '6 gén.' },
  { value: 'all', label: 'Toutes' },
];

const COLOR_CHOICES: { value: FanColorMode; label: string }[] = [
  { value: 'origin', label: 'Par origine' },
  { value: 'branch', label: 'Par branche' },
  { value: 'minimal', label: 'Épuré' },
];

function truncateLabel(text: string, maxWidthPx: number, fontSizePx: number): string {
  const approxCharWidth = fontSizePx * 0.56;
  const maxChars = Math.max(4, Math.floor(maxWidthPx / approxCharWidth));
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1).trimEnd()}…`;
}

export function FanChartView({
  people,
  unions,
  focusPersonId,
  selectedPersonId,
  onSelectPerson,
  onSwitchToGraph,
  onOpenPosterStudio,
  onAddFirstMember,
  onTriggerImport,
}: FanChartViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 1200, height: 800 });
  const [maxGen, setMaxGen] = useState<number | 'all'>('all');
  const [colorMode, setColorMode] = useState<FanColorMode>('origin');
  const [showLegend, setShowLegend] = useState(true);
  const [hoveredSector, setHoveredSector] = useState<FanSector | null>(null);
  const [pointerPos, setPointerPos] = useState({ x: 0, y: 0 });
  const [transform, setTransform] = useState({ x: 600, y: 520, scale: 1 });
  const [isDragging, setIsDragging] = useState(false);

  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const fanData = useMemo(
    () => buildFanChartData(focusPersonId, people, unions, maxGen),
    [focusPersonId, people, unions, maxGen]
  );

  // Observer la taille du conteneur plein écran
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const computeFitTransform = useCallback(
    (shiftForDrawer = false) => {
      if (!fanData) return { x: size.width / 2, y: size.height * 0.72, scale: 1 };
      const availableWidth = shiftForDrawer ? Math.max(420, size.width - 420) : size.width;
      const padX = 88;
      const padY = 120;
      const scaleX = (availableWidth - padX) / fanData.bounds.width;
      const scaleY = (size.height - padY) / fanData.bounds.height;
      const scale = Math.max(0.4, Math.min(1.18, Math.min(scaleX, scaleY)));
      const centerX = shiftForDrawer ? availableWidth / 2 : size.width / 2;
      const centerY = size.height / 2 - ((fanData.bounds.minY + fanData.bounds.maxY) / 2) * scale;
      return { x: centerX, y: centerY, scale };
    },
    [fanData, size.width, size.height]
  );

  // Recentrer automatiquement au chargement, changement de pivot ou profondeur
  useEffect(() => {
    if (!fanData) return;
    setTransform(computeFitTransform(Boolean(selectedPersonId)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fanData?.focusPerson.id, fanData?.effectiveMaxGeneration, size.width, size.height]);

  // Zoom molette / trackpad pinch centré sur le curseur
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;
      const zoomFactor = e.deltaY < 0 ? 1.12 : 1 / 1.12;

      setTransform((prev) => {
        const nextScale = Math.max(0.35, Math.min(4.5, prev.scale * zoomFactor));
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: cursorX - (cursorX - prev.x) * ratio,
          y: cursorY - (cursorY - prev.y) * ratio,
        };
      });
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  const handlePointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: transform.x,
      originY: transform.y,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      setPointerPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 4) {
      drag.moved = true;
    }
    setTransform((prev) => ({
      ...prev,
      x: drag.originX + dx,
      y: drag.originY + dy,
    }));
  };

  const handlePointerUp = () => {
    dragStateRef.current = null;
    setIsDragging(false);
  };

  const hoveredSosaSet = useMemo(
    () => (hoveredSector ? new Set(hoveredSector.ancestorSosaPath) : null),
    [hoveredSector]
  );

  // Décalage visuel fluide vers la gauche quand le panneau droit est ouvert
  const drawerShiftX = selectedPersonId && size.width > 920 ? -155 : 0;

  if (people.length === 0 || !fanData) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-paper p-6">
        <div className="max-w-md rounded-2xl border border-border bg-card/95 px-8 py-9 text-center shadow-[var(--shadow-float)] animate-modal">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-sage/20 bg-sage-soft text-sage">
            <Compass className="h-7 w-7" />
          </div>
          <h2 className="mt-4 font-serif text-2xl font-medium text-ink">Votre arbre est vide</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Commencez une histoire familiale en ajoutant un premier membre ou en important une
            archive JSON / GEDCOM.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onAddFirstMember}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 text-xs font-medium text-paper transition-colors hover:bg-sage"
            >
              <Plus className="h-4 w-4" />
              Ajouter le premier membre
            </button>
            <button
              type="button"
              onClick={onTriggerImport}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-border bg-paper px-4 text-xs font-medium text-ink transition-colors hover:border-sage/45 hover:text-sage"
            >
              <Upload className="h-3.5 w-3.5 text-sage" />
              Importer un fichier
            </button>
          </div>
        </div>
      </div>
    );
  }

  const focusFullName = getDisplayName(fanData.focusPerson, false);
  const focusYears = formatLifespan(fanData.focusPerson);
  const zoomPercent = Math.round(transform.scale * 100);

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-paper select-none">
      {/* Légende discrète des origines (en mode Par origine) */}
      {colorMode === 'origin' && fanData.usedOrigins.length > 0 && (
        <div className="absolute left-5 top-[68px] z-20 hidden sm:block">
          <button
            type="button"
            onClick={() => setShowLegend((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-full border border-border/90 bg-card/85 px-3 py-1 text-[11px] font-medium text-muted backdrop-blur-md transition-colors hover:text-ink"
          >
            <span>Origines</span>
            <ChevronDown
              className={`h-3 w-3 transition-transform ${showLegend ? 'rotate-180' : ''}`}
            />
          </button>
          {showLegend && (
            <ul className="mt-1.5 space-y-1 rounded-xl border border-border/90 bg-card/88 px-3 py-2 text-[11px] text-ink shadow-[var(--shadow-card)] backdrop-blur-md">
              {fanData.usedOrigins.map((origin) => {
                const sw = ORIGIN_PALETTE[origin];
                return (
                  <li key={origin} className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full border"
                      style={{ backgroundColor: sw.fill, borderColor: sw.stroke }}
                    />
                    <span className="text-muted">{sw.label}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Canvas SVG interactif */}
      <svg
        className={`h-full w-full touch-none ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          handlePointerUp();
          setHoveredSector(null);
        }}
      >
        <defs>
          <clipPath id="fan-center-avatar-clip">
            <circle cx={0} cy={-16} r={24} />
          </clipPath>
        </defs>

        <g
          style={{
            transform: `translate(${transform.x + drawerShiftX}px, ${transform.y}px) scale(${transform.scale})`,
            transformOrigin: '0 0',
            transition: isDragging ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {/* Secteurs d'ascendance */}
          {fanData.sectors.map((sector) => {
            const colors = getSectorColors(sector, colorMode);
            const isSelected = sector.person.id === selectedPersonId;
            const isHovered = hoveredSector?.key === sector.key;
            const isInHoverLineage = hoveredSosaSet?.has(sector.sosa) ?? false;
            const isDimmed = hoveredSosaSet !== null && !isInHoverLineage;

            const nameFontSize =
              sector.generation === 1
                ? 13.5
                : sector.generation === 2
                  ? 12
                  : sector.generation === 3
                    ? 10.5
                    : sector.generation === 4
                      ? 9.2
                      : 9.2;
            const yearFontSize = Math.max(7.6, nameFontSize - 1.8);
            const displayLabel = truncateLabel(sector.nameLine, sector.maxTextWidth, nameFontSize);
            const displayYears =
              sector.generation <= 4
                ? truncateLabel(sector.yearsLine, sector.maxTextWidth, yearFontSize)
                : '';

            return (
              <g
                key={sector.key}
                className="cursor-pointer"
                style={{
                  opacity: isDimmed ? 0.44 : 1,
                  transition: 'opacity 160ms ease',
                }}
                onMouseEnter={() => setHoveredSector(sector)}
                onMouseLeave={() => setHoveredSector(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  if (dragStateRef.current?.moved) return;
                  onSelectPerson(sector.person.id);
                }}
              >
                <path
                  d={sector.pathD}
                  fill={colors.fill}
                  stroke={
                    isSelected
                      ? '#2D5A4C'
                      : isHovered || isInHoverLineage
                        ? '#1C1B19'
                        : colors.stroke
                  }
                  strokeWidth={isSelected ? 2.4 : isHovered ? 1.8 : 1.1}
                  style={{ transition: 'stroke 150ms ease, stroke-width 150ms ease' }}
                />

                <g
                  transform={`translate(${sector.textX.toFixed(2)}, ${sector.textY.toFixed(2)}) rotate(${sector.textRotationDeg.toFixed(2)})`}
                  className="pointer-events-none"
                >
                  <text
                    textAnchor={sector.textAnchor}
                    dominantBaseline="central"
                    y={displayYears ? -5.5 : 0}
                    fill="#1C1B19"
                    style={{
                      fontFamily: 'var(--font-serif)',
                      fontSize: `${nameFontSize}px`,
                      fontWeight: isSelected || sector.generation <= 2 ? 600 : 500,
                      letterSpacing: '-0.01em',
                    }}
                  >
                    {displayLabel}
                  </text>
                  {displayYears && (
                    <text
                      textAnchor={sector.textAnchor}
                      dominantBaseline="central"
                      y={7.5}
                      fill="#5C5851"
                      style={{
                        fontFamily: 'var(--font-sans)',
                        fontSize: `${yearFontSize}px`,
                        fontWeight: 400,
                      }}
                    >
                      {displayYears}
                    </text>
                  )}
                </g>
              </g>
            );
          })}

          {/* Médaillon central (personne pivot) */}
          <g
            className="cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              if (dragStateRef.current?.moved) return;
              onSelectPerson(fanData.focusPerson.id);
            }}
          >
            <circle
              cx={0}
              cy={0}
              r={FAN_CENTER_RADIUS - 4}
              fill="#FFFEFB"
              stroke={selectedPersonId === fanData.focusPerson.id ? '#2D5A4C' : '#D6CFC2'}
              strokeWidth={selectedPersonId === fanData.focusPerson.id ? 2.5 : 1.4}
              style={{
                filter: 'drop-shadow(0 8px 20px rgba(28, 27, 25, 0.08))',
              }}
            />

            {fanData.focusPerson.avatarUrl ? (
              <image
                href={fanData.focusPerson.avatarUrl}
                x={-24}
                y={-40}
                width={48}
                height={48}
                preserveAspectRatio="xMidYMid slice"
                clipPath="url(#fan-center-avatar-clip)"
              />
            ) : (
              <>
                <circle
                  cx={0}
                  cy={-18}
                  r={22}
                  fill="#EAF0ED"
                  stroke="#C8D7D0"
                  strokeWidth={1}
                />
                <text
                  x={0}
                  y={-18}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#2D5A4C"
                  style={{
                    fontFamily: 'var(--font-serif)',
                    fontSize: '15px',
                    fontWeight: 600,
                  }}
                >
                  {getInitials(fanData.focusPerson)}
                </text>
              </>
            )}

            <text
              x={0}
              y={21}
              textAnchor="middle"
              fill="#1C1B19"
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '13.5px',
                fontWeight: 600,
              }}
            >
              {truncateLabel(focusFullName, (FAN_CENTER_RADIUS - 14) * 1.9, 13.5)}
            </text>
            <text
              x={0}
              y={37}
              textAnchor="middle"
              fill="#6E6A63"
              style={{
                fontFamily: 'var(--font-sans)',
                fontSize: '10px',
                fontWeight: 400,
              }}
            >
              {truncateLabel(focusYears, (FAN_CENTER_RADIUS - 14) * 1.9, 10)}
            </text>
          </g>
        </g>
      </svg>

      {/* Tooltip noir élégant au survol */}
      {hoveredSector && !isDragging && (
        <div
          className="pointer-events-none absolute z-30 max-w-[260px] rounded-xl bg-ink px-3.5 py-2 text-paper shadow-lg"
          style={{
            left: Math.min(size.width - 270, Math.max(12, pointerPos.x + 14)),
            top: Math.max(12, pointerPos.y - 54),
          }}
        >
          <p className="font-serif text-[13.5px] font-medium leading-tight">
            {hoveredSector.fullName}
          </p>
          <p className="mt-0.5 text-[10.5px] text-paper/75">
            {hoveredSector.yearsLine || 'Dates inconnues'}
            {hoveredSector.person.birthPlace ? ` · ${hoveredSector.person.birthPlace}` : ''}
          </p>
          <p className="mt-0.5 text-[9.5px] uppercase tracking-[0.1em] text-[#D7BE8E]">
            Gén. {hoveredSector.generation} · Sosa {hoveredSector.sosa}
          </p>
        </div>
      )}

      {/* Barre d'outils contextuelle flottante en bas à droite */}
      <div className="pointer-events-auto absolute bottom-5 right-5 z-[350] flex flex-wrap items-center justify-end gap-2">
        {/* Sélecteur profondeur */}
        <div className="flex items-center gap-1 rounded-2xl border border-border bg-card/92 px-2 py-1 shadow-[var(--shadow-float)] backdrop-blur-md">
          <select
            aria-label="Profondeur en générations"
            value={maxGen === 'all' ? 'all' : String(maxGen)}
            onChange={(e) => {
              const v = e.target.value;
              setMaxGen(v === 'all' ? 'all' : Number.parseInt(v, 10));
            }}
            className="h-7 cursor-pointer rounded-lg bg-transparent px-1.5 text-xs font-medium text-ink focus:outline-none"
          >
            {DEPTH_CHOICES.map((opt) => (
              <option key={String(opt.value)} value={String(opt.value)}>
                {opt.value === 'all'
                  ? `Toutes (${fanData.maxAvailableGenerations} gén.)`
                  : opt.label}
              </option>
            ))}
          </select>

          <span className="h-4 w-px bg-border" />

          {/* Sélecteur couleur */}
          <select
            aria-label="Mode de coloration"
            value={colorMode}
            onChange={(e) => setColorMode(e.target.value as FanColorMode)}
            className="h-7 cursor-pointer rounded-lg bg-transparent px-1.5 text-xs font-medium text-ink focus:outline-none"
          >
            {COLOR_CHOICES.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Ouvrir l'Atelier d'Affiches HD */}
        {onOpenPosterStudio && (
          <button
            type="button"
            onClick={onOpenPosterStudio}
            title="Concevoir et exporter une affiche haute définition"
            className="inline-flex h-9 items-center gap-1.5 rounded-2xl border border-gold/40 bg-gold-soft/95 px-3 text-xs font-medium text-[#6D5025] shadow-[var(--shadow-float)] backdrop-blur-md transition-colors hover:bg-gold-soft"
          >
            <Frame className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Créer une affiche</span>
          </button>
        )}

        {/* Bascule vers l'ancienne vue Graphe Sablier */}
        <button
          type="button"
          onClick={onSwitchToGraph}
          title="Basculer vers le graphe Sablier (fratries & descendants)"
          className="inline-flex h-9 items-center gap-1.5 rounded-2xl border border-border bg-card/92 px-3 text-xs font-medium text-ink shadow-[var(--shadow-float)] backdrop-blur-md transition-colors hover:border-sage/45 hover:text-sage"
        >
          <GitFork className="h-3.5 w-3.5 text-sage" />
          <span className="hidden md:inline">Graphe Sablier</span>
        </button>

        {/* Zoom % + Centrer */}
        <div className="flex items-center gap-0.5 rounded-2xl border border-border bg-card/92 p-1 shadow-[var(--shadow-float)] backdrop-blur-md">
          <button
            type="button"
            onClick={() =>
              setTransform((prev) => ({
                ...prev,
                scale: Math.max(0.35, prev.scale / 1.2),
              }))
            }
            aria-label="Dézoomer"
            className="flex h-7 w-7 items-center justify-center rounded-xl text-ink hover:bg-paper"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[40px] text-center text-[11px] font-medium tabular-nums text-muted">
            {zoomPercent}%
          </span>
          <button
            type="button"
            onClick={() =>
              setTransform((prev) => ({
                ...prev,
                scale: Math.min(4.5, prev.scale * 1.2),
              }))
            }
            aria-label="Zoomer"
            className="flex h-7 w-7 items-center justify-center rounded-xl text-ink hover:bg-paper"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <span className="mx-0.5 h-4 w-px bg-border" />
          <button
            type="button"
            onClick={() => setTransform(computeFitTransform(Boolean(selectedPersonId)))}
            title="Centrer la roue"
            aria-label="Centrer la roue"
            className="flex h-7 w-7 items-center justify-center rounded-xl text-sage hover:bg-sage-soft"
          >
            <Compass className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
