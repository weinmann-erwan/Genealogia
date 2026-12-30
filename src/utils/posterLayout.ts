import type { Person, Union } from '../types/genealogy';
import {
  classifyOrigin,
  type BranchCategory,
  type OriginCategory,
} from './fanChartLayout';
import { extractYearFromText, getDisplayName } from './formatters';
import { extractCityAndRegion } from './placeAggregation';

export type PosterFormat = 'portrait' | 'landscape' | 'square';
export type PosterSweep = 210 | 270 | 360;
export type PosterColorMode = 'origin' | 'branch' | 'generation' | 'monochrome';
export type PosterThemeId =
  | 'archive'
  | 'night-gold'
  | 'forest-brass'
  | 'gallery'
  | 'earth-linen';
export type PosterTitlePosition = 'top' | 'bottom';
export type PosterFrameSimulation = 'none' | 'oak' | 'black';

export interface PosterConfig {
  focusPersonId: string | null;
  themeId: PosterThemeId;
  format: PosterFormat;
  sweep: PosterSweep;
  maxGenerations: number | 'all';
  colorMode: PosterColorMode;
  title: string;
  subtitle: string;
  footer: string;
  titlePosition: PosterTitlePosition;
  showDates: boolean;
  showPlaces: boolean;
  showDoubleFrame: boolean;
  showOriginLegend: boolean;
  showPaperGrain: boolean;
  showFocusName: boolean;
}

export interface PosterFormatSpec {
  id: PosterFormat;
  label: string;
  sublabel: string;
  viewBoxW: number;
  viewBoxH: number;
  exportW: number;
  exportH: number;
}

export const POSTER_FORMATS: Record<PosterFormat, PosterFormatSpec> = {
  portrait: {
    id: 'portrait',
    label: 'Portrait',
    sublabel: '50×70 / A3',
    viewBoxW: 1400,
    viewBoxH: 1960,
    exportW: 3508,
    exportH: 4961,
  },
  landscape: {
    id: 'landscape',
    label: 'Paysage',
    sublabel: '70×50',
    viewBoxW: 1960,
    viewBoxH: 1400,
    exportW: 4961,
    exportH: 3508,
  },
  square: {
    id: 'square',
    label: 'Carré',
    sublabel: '50×50',
    viewBoxW: 1600,
    viewBoxH: 1600,
    exportW: 4000,
    exportH: 4000,
  },
};

export interface PosterTheme {
  id: PosterThemeId;
  name: string;
  subtitle: string;
  background: string;
  surface: string;
  frame: string;
  frameInner: string;
  ink: string;
  mutedInk: string;
  accent: string;
  sectorStroke: string;
  centerFill: string;
  centerStroke: string;
  monogramFill: string;
  monogramInk: string;
  grainOpacity: number;
  swatches: [string, string, string];
  originColors: Record<OriginCategory, { fill: string; stroke: string }>;
  branchColors: Record<BranchCategory, { fill: string; stroke: string }>;
  generationRamp: string[];
  monochromeFill: string;
  monochromeAltFill: string;
}

export const ORIGIN_LABELS: Record<OriginCategory, string> = {
  alsace: 'Alsace',
  lorraine: 'Lorraine & Moselle',
  france: 'France',
  americas: 'États-Unis & Amérique',
  europe: 'Allemagne & Europe',
  unknown: 'Origine inconnue',
};

export const POSTER_THEMES: Record<PosterThemeId, PosterTheme> = {
  archive: {
    id: 'archive',
    name: "Papier d'Archive",
    subtitle: 'Crème chaud & pastel',
    background: '#F7F3EB',
    surface: '#FFFCF6',
    frame: '#C9BEA9',
    frameInner: '#DDD4C3',
    ink: '#1C1B19',
    mutedInk: '#645F57',
    accent: '#B08D57',
    sectorStroke: '#D6CBB8',
    centerFill: '#FFFEFA',
    centerStroke: '#C6B494',
    monogramFill: '#ECE5D8',
    monogramInk: '#2D5A4C',
    grainOpacity: 0.055,
    swatches: ['#F7F3EB', '#DCE8DF', '#B08D57'],
    originColors: {
      alsace: { fill: '#EFE7D8', stroke: '#D6C8AE' },
      lorraine: { fill: '#DCE8DF', stroke: '#BDD1C2' },
      france: { fill: '#DCE5EC', stroke: '#BCCBD7' },
      americas: { fill: '#F0E0D6', stroke: '#DBC0B0' },
      europe: { fill: '#E6E2EC', stroke: '#CCC5D8' },
      unknown: { fill: '#F2EEE5', stroke: '#DDD5C6' },
    },
    branchColors: {
      paternal: { fill: '#DCE8DF', stroke: '#BDD1C2' },
      maternal: { fill: '#F2E7D5', stroke: '#D9C8AA' },
      'pat-pat': { fill: '#D5E4DA', stroke: '#B4CCB9' },
      'pat-mat': { fill: '#EFE7D8', stroke: '#D5C7AE' },
      'mat-pat': { fill: '#DCE5EC', stroke: '#BCCBD7' },
      'mat-mat': { fill: '#F0E0D6', stroke: '#DBC0B0' },
    },
    generationRamp: ['#EFE8DA', '#E9E0CE', '#E3D7C1', '#DCCDB3', '#D4C2A3', '#CCB793', '#C4AC84', '#BCA276'],
    monochromeFill: '#FBF8F2',
    monochromeAltFill: '#F1ECE2',
  },
  'night-gold': {
    id: 'night-gold',
    name: 'Nuit & Or',
    subtitle: 'Bleu nuit & champagne',
    background: '#111822',
    surface: '#16202D',
    frame: '#D4B475',
    frameInner: 'rgba(212, 180, 117, 0.42)',
    ink: '#F5F0E6',
    mutedInk: '#BFB5A0',
    accent: '#D4B475',
    sectorStroke: 'rgba(212, 180, 117, 0.36)',
    centerFill: '#15202E',
    centerStroke: '#D4B475',
    monogramFill: '#1F2E40',
    monogramInk: '#E3C88E',
    grainOpacity: 0.045,
    swatches: ['#111822', '#21364A', '#D4B475'],
    originColors: {
      alsace: { fill: '#223142', stroke: 'rgba(212, 180, 117, 0.42)' },
      lorraine: { fill: '#1A3437', stroke: 'rgba(212, 180, 117, 0.42)' },
      france: { fill: '#1D2B44', stroke: 'rgba(212, 180, 117, 0.42)' },
      americas: { fill: '#2D2736', stroke: 'rgba(212, 180, 117, 0.42)' },
      europe: { fill: '#26303E', stroke: 'rgba(212, 180, 117, 0.42)' },
      unknown: { fill: '#17212F', stroke: 'rgba(212, 180, 117, 0.32)' },
    },
    branchColors: {
      paternal: { fill: '#1B3439', stroke: 'rgba(212, 180, 117, 0.42)' },
      maternal: { fill: '#2C2A3B', stroke: 'rgba(212, 180, 117, 0.42)' },
      'pat-pat': { fill: '#1A3636', stroke: 'rgba(212, 180, 117, 0.42)' },
      'pat-mat': { fill: '#1F3042', stroke: 'rgba(212, 180, 117, 0.42)' },
      'mat-pat': { fill: '#242D45', stroke: 'rgba(212, 180, 117, 0.42)' },
      'mat-mat': { fill: '#312937', stroke: 'rgba(212, 180, 117, 0.42)' },
    },
    generationRamp: ['#1A2535', '#1E2C3E', '#223348', '#273A52', '#2B405A', '#304762', '#354E6B', '#3A5573'],
    monochromeFill: '#15202E',
    monochromeAltFill: '#1A2738',
  },
  'forest-brass': {
    id: 'forest-brass',
    name: 'Forêt & Laiton',
    subtitle: 'Botanique & parchemin',
    background: '#192B25',
    surface: '#20362F',
    frame: '#C9A86A',
    frameInner: 'rgba(201, 168, 106, 0.42)',
    ink: '#F4EFE6',
    mutedInk: '#C4BCAC',
    accent: '#C9A86A',
    sectorStroke: 'rgba(201, 168, 106, 0.36)',
    centerFill: '#1D322B',
    centerStroke: '#C9A86A',
    monogramFill: '#284339',
    monogramInk: '#E0C58E',
    grainOpacity: 0.05,
    swatches: ['#192B25', '#2D4B3F', '#C9A86A'],
    originColors: {
      alsace: { fill: '#2A4035', stroke: 'rgba(201, 168, 106, 0.42)' },
      lorraine: { fill: '#223E34', stroke: 'rgba(201, 168, 106, 0.42)' },
      france: { fill: '#243B3B', stroke: 'rgba(201, 168, 106, 0.42)' },
      americas: { fill: '#36362A', stroke: 'rgba(201, 168, 106, 0.42)' },
      europe: { fill: '#2A3936', stroke: 'rgba(201, 168, 106, 0.42)' },
      unknown: { fill: '#1F332C', stroke: 'rgba(201, 168, 106, 0.3)' },
    },
    branchColors: {
      paternal: { fill: '#223F34', stroke: 'rgba(201, 168, 106, 0.42)' },
      maternal: { fill: '#343A2C', stroke: 'rgba(201, 168, 106, 0.42)' },
      'pat-pat': { fill: '#1F3D31', stroke: 'rgba(201, 168, 106, 0.42)' },
      'pat-mat': { fill: '#294338', stroke: 'rgba(201, 168, 106, 0.42)' },
      'mat-pat': { fill: '#253D3B', stroke: 'rgba(201, 168, 106, 0.42)' },
      'mat-mat': { fill: '#39392B', stroke: 'rgba(201, 168, 106, 0.42)' },
    },
    generationRamp: ['#1F342D', '#243D34', '#2A463B', '#304F42', '#36584A', '#3C6151', '#426A59', '#497361'],
    monochromeFill: '#1E322B',
    monochromeAltFill: '#243C34',
  },
  gallery: {
    id: 'gallery',
    name: 'Galerie Minimaliste',
    subtitle: 'Épure suisse noir & blanc',
    background: '#FCFBFA',
    surface: '#FFFFFF',
    frame: '#181818',
    frameInner: '#B8B8B6',
    ink: '#181818',
    mutedInk: '#626260',
    accent: '#181818',
    sectorStroke: '#181818',
    centerFill: '#FFFFFF',
    centerStroke: '#181818',
    monogramFill: '#F2F2F0',
    monogramInk: '#181818',
    grainOpacity: 0.02,
    swatches: ['#FCFBFA', '#EAEAE8', '#181818'],
    originColors: {
      alsace: { fill: '#F4F4F2', stroke: '#222222' },
      lorraine: { fill: '#EAEAE7', stroke: '#222222' },
      france: { fill: '#E1E1DE', stroke: '#222222' },
      americas: { fill: '#D8D8D4', stroke: '#222222' },
      europe: { fill: '#EEEEEC', stroke: '#222222' },
      unknown: { fill: '#FFFFFF', stroke: '#3A3A3A' },
    },
    branchColors: {
      paternal: { fill: '#EDEDEB', stroke: '#1F1F1F' },
      maternal: { fill: '#F8F8F6', stroke: '#1F1F1F' },
      'pat-pat': { fill: '#E3E3E0', stroke: '#1F1F1F' },
      'pat-mat': { fill: '#EFEFED', stroke: '#1F1F1F' },
      'mat-pat': { fill: '#F5F5F3', stroke: '#1F1F1F' },
      'mat-mat': { fill: '#DCDCD9', stroke: '#1F1F1F' },
    },
    generationRamp: ['#FFFFFF', '#F6F6F4', '#EFEFED', '#E7E7E4', '#DFDFDC', '#D6D6D3', '#CECECB', '#C5C5C2'],
    monochromeFill: '#FFFFFF',
    monochromeAltFill: '#F5F5F3',
  },
  'earth-linen': {
    id: 'earth-linen',
    name: 'Terre & Lin',
    subtitle: 'Argile, ocre & olive douce',
    background: '#F3ECE1',
    surface: '#FAF5ED',
    frame: '#A68362',
    frameInner: '#D4C2AE',
    ink: '#2B221B',
    mutedInk: '#6E5E50',
    accent: '#9E5A3E',
    sectorStroke: '#CFBEA9',
    centerFill: '#FAF5ED',
    centerStroke: '#9E5A3E',
    monogramFill: '#E6D8C7',
    monogramInk: '#6E452C',
    grainOpacity: 0.06,
    swatches: ['#F3ECE1', '#DFC1AC', '#9E5A3E'],
    originColors: {
      alsace: { fill: '#EADCC8', stroke: '#CEB99D' },
      lorraine: { fill: '#DDE0CE', stroke: '#BEC4AA' },
      france: { fill: '#E3D5C5', stroke: '#C6B39D' },
      americas: { fill: '#E8CDBE', stroke: '#CEAB97' },
      europe: { fill: '#E2D8D2', stroke: '#C5B6AD' },
      unknown: { fill: '#EFE6DA', stroke: '#D7C9B6' },
    },
    branchColors: {
      paternal: { fill: '#DDE0CE', stroke: '#BEC4AA' },
      maternal: { fill: '#EAD1BE', stroke: '#CFAF97' },
      'pat-pat': { fill: '#D5D9C3', stroke: '#B5BC9E' },
      'pat-mat': { fill: '#EADCC8', stroke: '#CEB99D' },
      'mat-pat': { fill: '#E7D5C4', stroke: '#CAAE95' },
      'mat-mat': { fill: '#E6C6B5', stroke: '#C9A38E' },
    },
    generationRamp: ['#EFE6D8', '#E9DCCB', '#E3D1BC', '#DCC5AC', '#D4B99C', '#CCAD8C', '#C4A07D', '#BC946F'],
    monochromeFill: '#F7F0E6',
    monochromeAltFill: '#EDE2D3',
  },
};

export interface PosterWheelSector {
  key: string;
  sosa: number;
  generation: number;
  person: Person;
  origin: OriginCategory;
  branch: BranchCategory;
  startAngle: number;
  endAngle: number;
  midAngle: number;
  innerRadius: number;
  outerRadius: number;
  pathD: string;
  isRadialText: boolean;
  textX: number;
  textY: number;
  textRotationDeg: number;
  textAnchor: 'start' | 'middle';
  maxTextWidth: number;
  nameLine: string;
  yearsLine: string;
  placeLine: string;
}

export interface PosterWheelData {
  focusPerson: Person;
  sectors: PosterWheelSector[];
  maxAvailableGenerations: number;
  effectiveMaxGeneration: number;
  outermostRadius: number;
  usedOrigins: OriginCategory[];
  minYear?: number;
  maxYear?: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
}

export const POSTER_CENTER_RADIUS = 84;
const RING_THICKNESSES = [72, 74, 78, 82]; // générations 1..4
const OUTER_RING_THICKNESS = 104; // générations 5..8
const MAX_POSTER_CAP = 8;

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function polarToCartesian(radius: number, angleDeg: number): { x: number; y: number } {
  const rad = degToRad(angleDeg);
  return {
    x: radius * Math.cos(rad),
    y: radius * Math.sin(rad),
  };
}

function describeAnnularSector(
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number
): string {
  const sweep = endAngle - startAngle;
  // Evite les arcs dégénérés à exactement 360°
  const clampedSweep = Math.min(359.95, sweep);
  const effectiveEnd = startAngle + clampedSweep;
  const largeArc = clampedSweep > 180 ? 1 : 0;

  const p1 = polarToCartesian(outerRadius, startAngle);
  const p2 = polarToCartesian(outerRadius, effectiveEnd);
  const p3 = polarToCartesian(innerRadius, effectiveEnd);
  const p4 = polarToCartesian(innerRadius, startAngle);

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${outerRadius.toFixed(2)} ${outerRadius.toFixed(2)} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${innerRadius.toFixed(2)} ${innerRadius.toFixed(2)} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

function ringRadii(generation: number): { inner: number; outer: number } {
  let inner = POSTER_CENTER_RADIUS;
  for (let g = 1; g < generation; g += 1) {
    inner += g <= RING_THICKNESSES.length ? RING_THICKNESSES[g - 1] : OUTER_RING_THICKNESS;
  }
  const thickness =
    generation <= RING_THICKNESSES.length
      ? RING_THICKNESSES[generation - 1]
      : OUTER_RING_THICKNESS;
  return { inner, outer: inner + thickness };
}

function normalizeReadableRotation(deg: number): number {
  let r = deg;
  while (r > 90) r -= 180;
  while (r < -90) r += 180;
  return r;
}

function getSweepAngles(sweep: PosterSweep): { start: number; end: number } {
  if (sweep === 210) return { start: -195, end: 15 };
  if (sweep === 270) return { start: -225, end: 45 };
  return { start: -270, end: 90 };
}

function compactYears(person: Person): string {
  const by = person.birthYear ?? extractYearFromText(person.birthDateText);
  const dy = !person.isLiving
    ? person.deathYear ?? extractYearFromText(person.deathDateText)
    : undefined;
  if (by !== undefined && dy !== undefined) return `${by} – ${dy}`;
  if (by !== undefined && person.isLiving) return `${by}`;
  if (by !== undefined) return `${by}`;
  if (dy !== undefined) return `† ${dy}`;
  return '';
}

function findPrimaryParents(
  personId: string,
  unions: Union[],
  peopleById: Map<string, Person>
): { father?: Person; mother?: Person } {
  const union = unions.find(
    (u) =>
      u.childrenIds.includes(personId) &&
      ((u.partner1Id && peopleById.has(u.partner1Id)) ||
        (u.partner2Id && peopleById.has(u.partner2Id)))
  );
  if (!union) return {};

  const p1 = union.partner1Id ? peopleById.get(union.partner1Id) : undefined;
  const p2 = union.partner2Id ? peopleById.get(union.partner2Id) : undefined;

  if (p1 && p2) {
    if (p1.gender === 'F' && p2.gender !== 'F') return { father: p2, mother: p1 };
    if (p2.gender === 'F' && p1.gender !== 'F') return { father: p1, mother: p2 };
    return { father: p1, mother: p2 };
  }
  const solo = p1 ?? p2;
  if (!solo) return {};
  return solo.gender === 'F' ? { mother: solo } : { father: solo };
}

function resolveBranchCategory(sosa: number): BranchCategory {
  if (sosa === 2) return 'paternal';
  if (sosa === 3) return 'maternal';
  const path: number[] = [];
  let cursor = sosa;
  while (cursor >= 1) {
    path.push(cursor);
    if (cursor === 1) break;
    cursor = Math.floor(cursor / 2);
  }
  const gpSosa = path[path.length - 3];
  if (gpSosa === 4) return 'pat-pat';
  if (gpSosa === 5) return 'pat-mat';
  if (gpSosa === 6) return 'mat-pat';
  if (gpSosa === 7) return 'mat-mat';
  return path[path.length - 2] === 2 ? 'paternal' : 'maternal';
}

export function resolvePosterSectorColors(
  sector: Pick<PosterWheelSector, 'origin' | 'branch' | 'generation' | 'sosa'>,
  theme: PosterTheme,
  colorMode: PosterColorMode
): { fill: string; stroke: string } {
  if (colorMode === 'monochrome') {
    return {
      fill: sector.sosa % 2 === 0 ? theme.monochromeFill : theme.monochromeAltFill,
      stroke: theme.sectorStroke,
    };
  }
  if (colorMode === 'generation') {
    const idx = Math.min(theme.generationRamp.length - 1, Math.max(0, sector.generation - 1));
    return {
      fill: theme.generationRamp[idx],
      stroke: theme.sectorStroke,
    };
  }
  if (colorMode === 'branch') {
    return theme.branchColors[sector.branch];
  }
  return theme.originColors[sector.origin];
}

export function buildPosterWheelLayout(
  focusPersonId: string | null,
  people: Person[],
  unions: Union[],
  sweep: PosterSweep,
  maxGenerations: number | 'all'
): PosterWheelData | null {
  if (!focusPersonId || people.length === 0) return null;
  const peopleById = new Map(people.map((p) => [p.id, p]));
  const focusPerson = peopleById.get(focusPersonId);
  if (!focusPerson) return null;

  let maxAvailableGenerations = 0;
  function discoverDepth(personId: string, gen: number, pathIds: Set<string>): void {
    if (gen > MAX_POSTER_CAP) return;
    const { father, mother } = findPrimaryParents(personId, unions, peopleById);
    if (father && !pathIds.has(father.id)) {
      maxAvailableGenerations = Math.max(maxAvailableGenerations, gen);
      const next = new Set(pathIds);
      next.add(father.id);
      discoverDepth(father.id, gen + 1, next);
    }
    if (mother && !pathIds.has(mother.id)) {
      maxAvailableGenerations = Math.max(maxAvailableGenerations, gen);
      const next = new Set(pathIds);
      next.add(mother.id);
      discoverDepth(mother.id, gen + 1, next);
    }
  }
  discoverDepth(focusPersonId, 1, new Set([focusPersonId]));

  const effectiveMaxGeneration =
    maxGenerations === 'all'
      ? Math.max(1, maxAvailableGenerations)
      : Math.max(1, Math.min(maxGenerations, MAX_POSTER_CAP));

  const { start: sweepStart } = getSweepAngles(sweep);
  const sectors: PosterWheelSector[] = [];
  const usedOriginsSet = new Set<OriginCategory>();
  let outermostRadius = POSTER_CENTER_RADIUS;

  const yearValues: number[] = [];
  const pushPersonYears = (person: Person) => {
    const by = person.birthYear ?? extractYearFromText(person.birthDateText);
    const dy = !person.isLiving
      ? person.deathYear ?? extractYearFromText(person.deathDateText)
      : undefined;
    if (typeof by === 'number') yearValues.push(by);
    if (typeof dy === 'number') yearValues.push(dy);
  };
  pushPersonYears(focusPerson);

  function populate(personId: string, sosa: number, generation: number, pathIds: Set<string>): void {
    if (generation > effectiveMaxGeneration) return;
    const { father, mother } = findPrimaryParents(personId, unions, peopleById);

    const slotCount = Math.pow(2, generation);
    const slotSpan = sweep / slotCount;
    const { inner, outer } = ringRadii(generation);
    const isRadialText = generation >= 5 || (generation === 4 && sweep === 210);

    const addSlot = (ancestor: Person | undefined, childSosa: number) => {
      if (!ancestor || pathIds.has(ancestor.id)) return;
      const slotIndex = childSosa - slotCount;
      const startAngle = sweepStart + slotIndex * slotSpan;
      const endAngle = startAngle + slotSpan;
      const midAngle = (startAngle + endAngle) / 2;
      const midRadius = (inner + outer) / 2;

      const origin = classifyOrigin(ancestor.birthPlace);
      usedOriginsSet.add(origin);
      outermostRadius = Math.max(outermostRadius, outer);
      pushPersonYears(ancestor);

      let textX: number;
      let textY: number;
      let textRotationDeg: number;
      let textAnchor: 'start' | 'middle';
      let maxTextWidth: number;

      if (!isRadialText) {
        const pt = polarToCartesian(midRadius, midAngle);
        textX = pt.x;
        textY = pt.y;
        textRotationDeg = normalizeReadableRotation(midAngle + 90);
        textAnchor = 'middle';
        maxTextWidth = Math.max(34, midRadius * degToRad(slotSpan) * 0.84);
      } else {
        // Test modulo 360° pour que le texte radial soit TOUJOURS redressé dans 210°, 270° et 360°
        const angleMod = ((midAngle % 360) + 360) % 360;
        const onRightHalf = angleMod < 90 || angleMod > 270;
        const anchorRadius = onRightHalf ? inner + 8 : outer - 8;
        const pt = polarToCartesian(anchorRadius, midAngle);
        textX = pt.x;
        textY = pt.y;
        textRotationDeg = normalizeReadableRotation(midAngle);
        textAnchor = 'start';
        maxTextWidth = Math.max(38, outer - inner - 14);
      }

      const city = ancestor.birthPlace ? extractCityAndRegion(ancestor.birthPlace).city : '';

      sectors.push({
        key: `ps-${childSosa}-${ancestor.id}`,
        sosa: childSosa,
        generation,
        person: ancestor,
        origin,
        branch: resolveBranchCategory(childSosa),
        startAngle,
        endAngle,
        midAngle,
        innerRadius: inner,
        outerRadius: outer,
        pathD: describeAnnularSector(inner, outer, startAngle, endAngle),
        isRadialText,
        textX,
        textY,
        textRotationDeg,
        textAnchor,
        maxTextWidth,
        nameLine: getDisplayName(ancestor, false),
        yearsLine: compactYears(ancestor),
        placeLine: city,
      });

      const nextPath = new Set(pathIds);
      nextPath.add(ancestor.id);
      populate(ancestor.id, childSosa, generation + 1, nextPath);
    };

    addSlot(father, sosa * 2);
    addSlot(mother, sosa * 2 + 1);
  }

  populate(focusPersonId, 1, 1, new Set([focusPersonId]));

  // Boîte englobante exacte selon l'ouverture
  const pad = 16;
  const minX = -outermostRadius - pad;
  const maxX = outermostRadius + pad;
  const minY = -outermostRadius - pad;
  const maxY =
    sweep === 360
      ? outermostRadius + pad
      : sweep === 270
        ? Math.max(POSTER_CENTER_RADIUS + pad, outermostRadius * Math.sin(degToRad(45)) + pad)
        : Math.max(POSTER_CENTER_RADIUS + pad, outermostRadius * Math.sin(degToRad(15)) + pad);

  const originOrder: OriginCategory[] = [
    'alsace',
    'lorraine',
    'france',
    'americas',
    'europe',
    'unknown',
  ];
  const usedOrigins = originOrder.filter((o) => usedOriginsSet.has(o));

  const minYear = yearValues.length > 0 ? Math.min(...yearValues) : undefined;
  const maxYear =
    yearValues.length > 0
      ? Math.max(focusPerson.isLiving ? new Date().getFullYear() : 0, Math.max(...yearValues))
      : undefined;

  return {
    focusPerson,
    sectors,
    maxAvailableGenerations,
    effectiveMaxGeneration,
    outermostRadius,
    usedOrigins,
    minYear,
    maxYear,
    bounds: {
      minX,
      minY,
      maxX,
      maxY,
      width: maxX - minX,
      height: maxY - minY,
    },
  };
}

export function buildPosterDefaultTexts(wheelData: PosterWheelData): {
  title: string;
  subtitle: string;
  footer: string;
} {
  const familyName = (wheelData.focusPerson.lastName || 'Familiale').trim().toUpperCase();
  const title = `FAMILLE ${familyName}`;

  const regions = wheelData.usedOrigins
    .filter((o) => o !== 'unknown')
    .map((o) => {
      if (o === 'lorraine') return 'MOSELLE';
      if (o === 'americas') return 'ÉTATS-UNIS';
      if (o === 'europe') return 'EUROPE';
      return ORIGIN_LABELS[o].toUpperCase();
    });

  const yearSpan =
    wheelData.minYear && wheelData.maxYear
      ? `${wheelData.minYear} — ${wheelData.maxYear}`
      : undefined;

  const subtitle = [...regions.slice(0, 4), yearSpan].filter(Boolean).join(' · ');

  const actualDepth =
    wheelData.sectors.length > 0
      ? Math.max(...wheelData.sectors.map((s) => s.generation)) + 1
      : 1;
  const footer = `Lignée ascendante de ${getDisplayName(wheelData.focusPerson, false)} · ${actualDepth} génération${actualDepth > 1 ? 's' : ''}`;

  return { title, subtitle, footer };
}
