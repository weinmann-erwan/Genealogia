import { forwardRef } from 'react';
import { getDisplayName, getInitials } from '../utils/formatters';
import {
  ORIGIN_LABELS,
  POSTER_CENTER_RADIUS,
  POSTER_FORMATS,
  POSTER_THEMES,
  resolvePosterSectorColors,
  type PosterConfig,
  type PosterWheelData,
} from '../utils/posterLayout';

interface PosterCanvasSvgProps {
  config: PosterConfig;
  wheelData: PosterWheelData;
  avatarDataUrl: string | null;
  className?: string;
}

function truncatePosterLabel(label: string, maxWidthPx: number, fontSizePx: number): string {
  const clean = label.trim();
  if (!clean) return '';
  const avgCharWidth = fontSizePx * 0.56;
  const maxChars = Math.max(3, Math.floor(maxWidthPx / avgCharWidth));
  if (clean.length <= maxChars) return clean;
  if (maxChars <= 4) return clean.slice(0, maxChars);
  return `${clean.slice(0, maxChars - 1).trimEnd()}…`;
}

function estimateLegendItemWidth(label: string): number {
  return 26 + label.length * 9.2 + 28;
}

export const PosterCanvasSvg = forwardRef<SVGSVGElement, PosterCanvasSvgProps>(
  function PosterCanvasSvg({ config, wheelData, avatarDataUrl, className }, ref) {
    const formatSpec = POSTER_FORMATS[config.format];
    const theme = POSTER_THEMES[config.themeId];
    const { viewBoxW: W, viewBoxH: H } = formatSpec;

    const frameOuter = Math.round(Math.min(W, H) * 0.042);
    const frameInner = frameOuter + 14;
    const contentPadX = frameInner + 44;
    const contentPadTop = frameInner + 42;
    const contentPadBottom = frameInner + 38;

    const hasTitleBlock = Boolean(config.title.trim() || config.subtitle.trim());
    const hasFooter = Boolean(config.footer.trim());
    const showLegend =
      config.colorMode === 'origin' &&
      config.showOriginLegend &&
      wheelData.usedOrigins.length > 0;

    const titleBlockHeight = hasTitleBlock ? (config.format === 'landscape' ? 152 : 178) : 0;
    const legendHeight = showLegend ? 50 : 0;
    const footerHeight = hasFooter ? 42 : 0;

    // Coordonnées verticales précises des blocs éditoriaux
    const topContentY = contentPadTop;
    const bottomContentY = H - contentPadBottom;

    const footerY = hasFooter ? bottomContentY - 8 : bottomContentY;
    const footerReservedTop = hasFooter ? bottomContentY - footerHeight : bottomContentY;

    const legendY = showLegend
      ? footerReservedTop - (hasFooter ? 18 : 12)
      : footerReservedTop;
    const legendReservedTop = showLegend ? footerReservedTop - legendHeight : footerReservedTop;

    const isTitleTop = config.titlePosition === 'top';
    const titleBaselineY = isTitleTop
      ? topContentY + 62
      : legendReservedTop - (hasTitleBlock ? 86 : 0);

    const wheelBoxTop = isTitleTop ? topContentY + titleBlockHeight + (hasTitleBlock ? 18 : 0) : topContentY + 12;
    const wheelBoxBottom = isTitleTop
      ? legendReservedTop - 16
      : legendReservedTop - titleBlockHeight - (hasTitleBlock ? 22 : 0);
    const wheelBoxLeft = contentPadX;
    const wheelBoxRight = W - contentPadX;

    const wheelAvailW = Math.max(200, wheelBoxRight - wheelBoxLeft);
    const wheelAvailH = Math.max(200, wheelBoxBottom - wheelBoxTop);

    const { bounds } = wheelData;
    const wheelScale = Math.min(wheelAvailW / bounds.width, wheelAvailH / bounds.height) * 0.96;
    const wheelCenterX = (wheelBoxLeft + wheelBoxRight) / 2;
    const wheelCenterY = (wheelBoxTop + wheelBoxBottom) / 2;
    const boundsMidX = (bounds.minX + bounds.maxX) / 2;
    const boundsMidY = (bounds.minY + bounds.maxY) / 2;
    const translateX = wheelCenterX - boundsMidX * wheelScale;
    const translateY = wheelCenterY - boundsMidY * wheelScale;

    // Dimensionnement de la légende horizontale centrée
    const legendItems = wheelData.usedOrigins.map((origin) => ({
      origin,
      label: ORIGIN_LABELS[origin],
      swatch: theme.originColors[origin],
      width: estimateLegendItemWidth(ORIGIN_LABELS[origin]),
    }));
    const totalLegendWidth =
      legendItems.reduce((sum, item) => sum + item.width, 0) - (legendItems.length > 0 ? 28 : 0);

    const focusDisplayName = getDisplayName(wheelData.focusPerson, false);
    const focusYears =
      wheelData.focusPerson.birthYear && !wheelData.focusPerson.isLiving && wheelData.focusPerson.deathYear
        ? `${wheelData.focusPerson.birthYear} – ${wheelData.focusPerson.deathYear}`
        : wheelData.focusPerson.birthYear
          ? `${wheelData.focusPerson.birthYear}`
          : '';

    const titleFontSize = config.format === 'landscape' ? 54 : config.format === 'square' ? 56 : 58;
    const subtitleFontSize = config.format === 'landscape' ? 17 : 18;
    const ruleHalfW = 72;
    const cornerTick = 12;

    return (
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        role="img"
        aria-label={config.title || 'Affiche généalogique Lignées'}
        style={{ display: 'block', width: '100%', height: '100%' }}
      >
        <defs>
          <style>{`
            .poster-serif { font-family: "Newsreader", "Playfair Display", Georgia, "Times New Roman", serif; }
            .poster-sans { font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
          `}</style>

          {config.showPaperGrain && (
            <filter id="poster-paper-grain" x="0%" y="0%" width="100%" height="100%">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.72"
                numOctaves="3"
                stitchTiles="stitch"
                result="noise"
              />
              <feColorMatrix type="saturate" values="0" in="noise" result="monoNoise" />
              <feComponentTransfer in="monoNoise" result="softNoise">
                <feFuncA type="linear" slope={theme.grainOpacity} />
              </feComponentTransfer>
            </filter>
          )}

          <clipPath id="poster-center-avatar-clip">
            <circle cx={0} cy={config.showFocusName ? -18 : 0} r={config.showFocusName ? 26 : 44} />
          </clipPath>
        </defs>

        {/* 1. Fond plein format */}
        <rect x={0} y={0} width={W} height={H} fill={theme.background} />

        {/* 2. Grain papier subtil (optionnel) */}
        {config.showPaperGrain && (
          <rect
            x={0}
            y={0}
            width={W}
            height={H}
            filter="url(#poster-paper-grain)"
            opacity={0.95}
            pointerEvents="none"
          />
        )}

        {/* 3. Cadre double filet passe-partout */}
        {config.showDoubleFrame && (
          <g fill="none">
            <rect
              x={frameOuter}
              y={frameOuter}
              width={W - frameOuter * 2}
              height={H - frameOuter * 2}
              stroke={theme.frame}
              strokeWidth={1.6}
            />
            <rect
              x={frameInner}
              y={frameInner}
              width={W - frameInner * 2}
              height={H - frameInner * 2}
              stroke={theme.frameInner}
              strokeWidth={0.9}
            />
            {/* Petits ornements de coins géométriques */}
            {[
              [frameOuter, frameOuter, 1, 1],
              [W - frameOuter, frameOuter, -1, 1],
              [frameOuter, H - frameOuter, 1, -1],
              [W - frameOuter, H - frameOuter, -1, -1],
            ].map(([cx, cy, dx, dy], idx) => (
              <path
                key={idx}
                d={`M ${cx + dx * (frameInner - frameOuter)} ${cy + dy * cornerTick} L ${cx + dx * cornerTick} ${cy + dy * cornerTick} L ${cx + dx * cornerTick} ${cy + dy * (frameInner - frameOuter)}`}
                stroke={theme.accent}
                strokeWidth={1.1}
                opacity={0.7}
              />
            ))}
          </g>
        )}

        {/* 4. Roue d'ascendance centrée au millimètre */}
        <g transform={`translate(${translateX.toFixed(2)}, ${translateY.toFixed(2)}) scale(${wheelScale.toFixed(5)})`}>
          {/* Secteurs d'ascendance */}
          {wheelData.sectors.map((sector) => {
            const colors = resolvePosterSectorColors(sector, theme, config.colorMode);
            const strokeWidth = config.themeId === 'gallery' ? 0.9 : 1.05;

            const nameSize =
              sector.generation === 1
                ? 13.8
                : sector.generation === 2
                  ? 12.2
                  : sector.generation === 3
                    ? 10.6
                    : sector.generation === 4
                      ? 9.2
                      : sector.generation === 5
                        ? 8.8
                        : 7.4;

            const metaSize = Math.max(7.2, nameSize - 1.9);
            const canShowDates =
              config.showDates && Boolean(sector.yearsLine) && sector.generation <= 5;
            const canShowPlace =
              config.showPlaces &&
              Boolean(sector.placeLine) &&
              sector.generation <= 3 &&
              !sector.isRadialText;

            const displayName = sector.isRadialText && canShowDates && sector.generation === 5
              ? truncatePosterLabel(
                  `${sector.nameLine} · ${sector.yearsLine}`,
                  sector.maxTextWidth,
                  nameSize
                )
              : truncatePosterLabel(sector.nameLine, sector.maxTextWidth, nameSize);

            const displayDates =
              !sector.isRadialText && canShowDates
                ? truncatePosterLabel(sector.yearsLine, sector.maxTextWidth, metaSize)
                : '';

            const displayPlace = canShowPlace
              ? truncatePosterLabel(sector.placeLine, sector.maxTextWidth, metaSize)
              : '';

            // Décalage vertical centré selon le nombre de lignes visibles
            const linesCount =
              1 + (displayDates ? 1 : 0) + (displayPlace ? 1 : 0);
            const nameY = linesCount === 1 ? 0 : linesCount === 2 ? -6.5 : -12;
            const dateY = linesCount === 2 ? 7 : 1;
            const placeY = 13.5;

            return (
              <g key={sector.key}>
                <path
                  d={sector.pathD}
                  fill={colors.fill}
                  stroke={colors.stroke}
                  strokeWidth={strokeWidth}
                />
                <g
                  transform={`translate(${sector.textX.toFixed(2)}, ${sector.textY.toFixed(2)}) rotate(${sector.textRotationDeg.toFixed(2)})`}
                >
                  <text
                    className="poster-serif"
                    textAnchor={sector.textAnchor}
                    dominantBaseline="central"
                    y={nameY}
                    fill={theme.ink}
                    fontSize={nameSize}
                    fontWeight={sector.generation <= 2 ? 600 : 500}
                    letterSpacing="-0.01em"
                  >
                    {displayName}
                  </text>
                  {displayDates && (
                    <text
                      className="poster-sans"
                      textAnchor={sector.textAnchor}
                      dominantBaseline="central"
                      y={dateY}
                      fill={theme.mutedInk}
                      fontSize={metaSize}
                      fontWeight={400}
                      letterSpacing="0.02em"
                    >
                      {displayDates}
                    </text>
                  )}
                  {displayPlace && (
                    <text
                      className="poster-sans"
                      textAnchor={sector.textAnchor}
                      dominantBaseline="central"
                      y={placeY}
                      fill={theme.mutedInk}
                      fontSize={metaSize - 0.3}
                      fontWeight={400}
                      opacity={0.82}
                    >
                      {displayPlace}
                    </text>
                  )}
                </g>
              </g>
            );
          })}

          {/* Médaillon central */}
          <g>
            <circle
              cx={0}
              cy={0}
              r={POSTER_CENTER_RADIUS - 3}
              fill={theme.centerFill}
              stroke={theme.centerStroke}
              strokeWidth={1.6}
            />
            <circle
              cx={0}
              cy={0}
              r={POSTER_CENTER_RADIUS - 9}
              fill="none"
              stroke={theme.frameInner}
              strokeWidth={0.75}
            />

            {avatarDataUrl ? (
              <image
                href={avatarDataUrl}
                x={config.showFocusName ? -26 : -44}
                y={config.showFocusName ? -44 : -44}
                width={config.showFocusName ? 52 : 88}
                height={config.showFocusName ? 52 : 88}
                preserveAspectRatio="xMidYMid slice"
                clipPath="url(#poster-center-avatar-clip)"
              />
            ) : (
              <g>
                <circle
                  cx={0}
                  cy={config.showFocusName ? -18 : 0}
                  r={config.showFocusName ? 24 : 42}
                  fill={theme.monogramFill}
                  stroke={theme.centerStroke}
                  strokeWidth={0.9}
                  strokeOpacity={0.55}
                />
                <text
                  className="poster-serif"
                  x={0}
                  y={config.showFocusName ? -18 : 0}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={theme.monogramInk}
                  fontSize={config.showFocusName ? 16 : 28}
                  fontWeight={600}
                  letterSpacing="0.04em"
                >
                  {getInitials(wheelData.focusPerson)}
                </text>
              </g>
            )}

            {config.showFocusName && (
              <>
                <text
                  className="poster-serif"
                  x={0}
                  y={22}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={theme.ink}
                  fontSize={12.8}
                  fontWeight={600}
                >
                  {truncatePosterLabel(focusDisplayName, (POSTER_CENTER_RADIUS - 14) * 1.9, 12.8)}
                </text>
                {config.showDates && focusYears && (
                  <text
                    className="poster-sans"
                    x={0}
                    y={38}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={theme.mutedInk}
                    fontSize={9.4}
                    letterSpacing="0.04em"
                  >
                    {focusYears}
                  </text>
                )}
              </>
            )}
          </g>
        </g>

        {/* 5. Bloc Titre / Filet / Sous-titre */}
        {hasTitleBlock && (
          <g textAnchor="middle">
            <text
              className="poster-serif"
              x={W / 2}
              y={titleBaselineY}
              fill={theme.ink}
              fontSize={titleFontSize}
              fontWeight={400}
              letterSpacing="0.16em"
            >
              {config.title.trim()}
            </text>

            <line
              x1={W / 2 - ruleHalfW}
              y1={titleBaselineY + 26}
              x2={W / 2 + ruleHalfW}
              y2={titleBaselineY + 26}
              stroke={theme.accent}
              strokeWidth={1.4}
            />
            <circle cx={W / 2} cy={titleBaselineY + 26} r={3} fill={theme.accent} />

            {config.subtitle.trim() && (
              <text
                className="poster-sans"
                x={W / 2}
                y={titleBaselineY + 62}
                fill={theme.mutedInk}
                fontSize={subtitleFontSize}
                fontWeight={500}
                letterSpacing="0.22em"
              >
                {config.subtitle.trim()}
              </text>
            )}
          </g>
        )}

        {/* 6. Légende horizontale discrète des origines */}
        {showLegend && (
          <g>
            {(() => {
              let cursorX = W / 2 - totalLegendWidth / 2;
              return legendItems.map((item) => {
                const x = cursorX;
                cursorX += item.width;
                return (
                  <g key={item.origin} transform={`translate(${x.toFixed(1)}, ${legendY})`}>
                    <circle
                      cx={7}
                      cy={-4}
                      r={6.5}
                      fill={item.swatch.fill}
                      stroke={item.swatch.stroke}
                      strokeWidth={1.2}
                    />
                    <text
                      className="poster-sans"
                      x={21}
                      y={0}
                      fill={theme.mutedInk}
                      fontSize={13.5}
                      fontWeight={500}
                      letterSpacing="0.06em"
                    >
                      {item.label}
                    </text>
                  </g>
                );
              });
            })()}
          </g>
        )}

        {/* 7. Mention de pied de page */}
        {hasFooter && (
          <text
            className="poster-sans"
            x={W / 2}
            y={footerY}
            textAnchor="middle"
            fill={theme.mutedInk}
            fontSize={14}
            fontWeight={400}
            letterSpacing="0.12em"
            opacity={0.85}
          >
            {config.footer.trim()}
          </text>
        )}
      </svg>
    );
  }
);
