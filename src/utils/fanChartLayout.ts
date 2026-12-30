import type { Person, Union } from '../types/genealogy';
import { extractYearFromText, getDisplayName, normalizeForSearch } from './formatters';
import { detectPlaceMetadata } from './narrativeEngine';

export type FanColorMode = 'origin' | 'branch' | 'minimal';

export type OriginCategory =
  | 'alsace'
  | 'lorraine'
  | 'france'
  | 'americas'
  | 'europe'
  | 'unknown';

export type BranchCategory =
  | 'paternal'
  | 'maternal'
  | 'pat-pat'
  | 'pat-mat'
  | 'mat-pat'
  | 'mat-mat';

export const ORIGIN_PALETTE: Record<
  OriginCategory,
  { label: string; fill: string; stroke: string }
> = {
  alsace: { label: 'Alsace', fill: '#EFE7D8', stroke: '#DDD0B8' },
  lorraine: { label: 'Lorraine & Moselle', fill: '#DCE8DF', stroke: '#C1D5C6' },
  france: { label: 'France', fill: '#DCE5EC', stroke: '#C0CFDC' },
  americas: { label: 'États-Unis & Amérique', fill: '#F0E0D6', stroke: '#DEC4B4' },
  europe: { label: 'Allemagne & Europe', fill: '#E6E2EC', stroke: '#CFC8DA' },
  unknown: { label: 'Origine inconnue', fill: '#F4F1EA', stroke: '#E4DDD0' },
};

export const BRANCH_PALETTE: Record<
  BranchCategory,
  { label: string; fill: string; stroke: string }
> = {
  paternal: { label: 'Lignée paternelle', fill: '#E4ECE6', stroke: '#CAD8CE' },
  maternal: { label: 'Lignée maternelle', fill: '#F3ECE0', stroke: '#E2D6C2' },
  'pat-pat': { label: 'Père du père', fill: '#DCE8DF', stroke: '#C0D4C5' },
  'pat-mat': { label: 'Mère du père', fill: '#EFE7D8', stroke: '#DDD0B8' },
  'mat-pat': { label: 'Père de la mère', fill: '#DCE5EC', stroke: '#C0CFDC' },
  'mat-mat': { label: 'Mère de la mère', fill: '#F0E0D6', stroke: '#DEC4B4' },
};

export const FAN_START_ANGLE = -195; // degrés (bas-gauche)
export const FAN_END_ANGLE = 15; // degrés (bas-droite)
export const FAN_SWEEP_ANGLE = FAN_END_ANGLE - FAN_START_ANGLE; // 210°
export const FAN_CENTER_RADIUS = 88;
const RING_THICKNESSES = [74, 76, 78, 82]; // générations 1..4
const OUTER_RING_THICKNESS = 112; // générations 5+
const MAX_FAN_CAP = 10;

export interface FanSector {
  key: string;
  sosa: number;
  generation: number; // 1 = parents, 2 = grands-parents, ...
  person: Person;
  origin: OriginCategory;
  branch: BranchCategory;
  ancestorSosaPath: number[];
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
  textAnchor: 'start' | 'middle' | 'end';
  maxTextWidth: number;
  nameLine: string;
  yearsLine: string;
  fullName: string;
}

export interface FanChartData {
  focusPerson: Person;
  sectors: FanSector[];
  maxAvailableGenerations: number;
  effectiveMaxGeneration: number;
  outermostRadius: number;
  usedOrigins: OriginCategory[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
}

const ORIGIN_LORRAINE_RE =
  /metz|moselle|lorraine|nancy|meurthe|vosges|meuse|thionville|sarreguemines|forbach|sarrebourg|saint-avold|phalsbourg|bitche|boulay|epinal|verdun|bar-le-duc|toul|luneville|\b57\d{3}\b|\b54\d{3}\b|\b55\d{3}\b|\b88\d{3}\b|(?:\(\s*|\b)(?:57|54|55|88)(?:\s*\)|\b)/;
const ORIGIN_ALSACE_RE =
  /alsace|bas-rhin|haut-rhin|strasbourg|colmar|mulhouse|haguenau|bouxwiller|saverne|wissembourg|selestat|obernai|molsheim|brumath|bischwiller|ingwiller|pfaffenhoffen|erstein|guebwiller|thann|altkirch|barr|\b67\d{3}\b|\b68\d{3}\b|(?:\(\s*|\b)(?:67|68)(?:\s*\)|\b)/;
const ORIGIN_AMERICAS_RE =
  /chicago|illinois|\busa\b|u\.s\.a|etats-unis|united states|new york|brooklyn|manhattan|ellis island|california|californie|texas|pennsylvania|pennsylvanie|ohio|massachusetts|boston|michigan|detroit|wisconsin|minnesota|louisiana|florida|virginia|new jersey|amerique|america|canada|quebec|montreal/;
const ORIGIN_EUROPE_RE =
  /allemagne|germany|deutschland|berlin|munich|francfort|frankfurt|baden|baviere|bayern|palatinat|pfalz|sarre|saar|suisse|switzerland|bale|basel|geneve|zurich|belgique|belgium|bruxelles|luxembourg|italie|italy|espagne|spain|pologne|poland|autriche|austria|pays-bas|royaume-uni|londres|london/;
const ORIGIN_FRANCE_RE =
  /france|paris|lyon|marseille|bordeaux|toulouse|lille|nantes|rennes|nice|montpellier|dijon|besancon|reims|rouen|bretagne|normandie|provence|bourgogne|ile-de-france|\(\s*\d{2}\s*\)|\b\d{5}\b/;

export function classifyOrigin(birthPlace?: string): OriginCategory {
  if (!birthPlace?.trim()) return 'unknown';
  const norm = normalizeForSearch(birthPlace);
  if (ORIGIN_LORRAINE_RE.test(norm)) return 'lorraine';
  if (ORIGIN_ALSACE_RE.test(norm)) return 'alsace';
  if (ORIGIN_AMERICAS_RE.test(norm)) return 'americas';
  if (ORIGIN_EUROPE_RE.test(norm)) return 'europe';
  if (ORIGIN_FRANCE_RE.test(norm)) return 'france';
  const meta = detectPlaceMetadata(birthPlace);
  if (meta.region === 'Moselle' || meta.region === 'Lorraine') return 'lorraine';
  if (meta.region === 'Alsace') return 'alsace';
  if (meta.isAmerica) return 'americas';
  if (meta.country === 'France') return 'france';
  return 'unknown';
}

export function getSectorColors(
  sector: Pick<FanSector, 'origin' | 'branch'>,
  mode: FanColorMode
): { fill: string; stroke: string } {
  if (mode === 'minimal') {
    return { fill: '#FFFEFB', stroke: '#E5DFD3' };
  }
  if (mode === 'branch') {
    return BRANCH_PALETTE[sector.branch];
  }
  return ORIGIN_PALETTE[sector.origin];
}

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
  const largeArc = sweep > 180 ? 1 : 0;
  const p1 = polarToCartesian(outerRadius, startAngle);
  const p2 = polarToCartesian(outerRadius, endAngle);
  const p3 = polarToCartesian(innerRadius, endAngle);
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
  let inner = FAN_CENTER_RADIUS;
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

function compactYears(person: Person): string {
  const by = person.birthYear ?? extractYearFromText(person.birthDateText);
  const dy = !person.isLiving ? person.deathYear ?? extractYearFromText(person.deathDateText) : undefined;
  if (by !== undefined && dy !== undefined) return `${by} – ${dy}`;
  if (by !== undefined && person.isLiving) return `né${person.gender === 'F' ? 'e' : ''} en ${by}`;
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

function computeAncestorSosaPath(sosa: number): number[] {
  const path: number[] = [];
  let cursor = sosa;
  while (cursor >= 1) {
    path.push(cursor);
    if (cursor === 1) break;
    cursor = Math.floor(cursor / 2);
  }
  return path;
}

function resolveBranchCategory(sosa: number): BranchCategory {
  if (sosa === 2) return 'paternal';
  if (sosa === 3) return 'maternal';
  const path = computeAncestorSosaPath(sosa);
  // path est [sosa, ..., gp, parent, 1]
  const gpSosa = path[path.length - 3];
  if (gpSosa === 4) return 'pat-pat';
  if (gpSosa === 5) return 'pat-mat';
  if (gpSosa === 6) return 'mat-pat';
  if (gpSosa === 7) return 'mat-mat';
  return path[path.length - 2] === 2 ? 'paternal' : 'maternal';
}

export function buildFanChartData(
  focusPersonId: string | null,
  people: Person[],
  unions: Union[],
  maxGenerations: number | 'all' = 'all'
): FanChartData | null {
  if (!focusPersonId || people.length === 0) return null;
  const peopleById = new Map(people.map((p) => [p.id, p]));
  const focusPerson = peopleById.get(focusPersonId);
  if (!focusPerson) return null;

  // Passe 1 : découvrir la profondeur maximale disponible (avec garde anti-cycle par chemin)
  let maxAvailableGenerations = 0;
  function discoverDepth(personId: string, gen: number, pathIds: Set<string>): void {
    if (gen > MAX_FAN_CAP) return;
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
      : Math.max(1, Math.min(maxGenerations, MAX_FAN_CAP));

  const sectors: FanSector[] = [];
  const usedOriginsSet = new Set<OriginCategory>();
  let outermostRadius = FAN_CENTER_RADIUS;

  function populate(personId: string, sosa: number, generation: number, pathIds: Set<string>): void {
    if (generation > effectiveMaxGeneration) return;
    const { father, mother } = findPrimaryParents(personId, unions, peopleById);

    const slotCount = Math.pow(2, generation);
    const slotSpan = FAN_SWEEP_ANGLE / slotCount;
    const { inner, outer } = ringRadii(generation);
    const isRadialText = generation >= 5;

    const addSlot = (ancestor: Person | undefined, childSosa: number) => {
      if (!ancestor || pathIds.has(ancestor.id)) return;
      const slotIndex = childSosa - slotCount;
      const startAngle = FAN_START_ANGLE + slotIndex * slotSpan;
      const endAngle = startAngle + slotSpan;
      const midAngle = (startAngle + endAngle) / 2;
      const midRadius = (inner + outer) / 2;

      const origin = classifyOrigin(ancestor.birthPlace);
      usedOriginsSet.add(origin);
      outermostRadius = Math.max(outermostRadius, outer);

      let textX: number;
      let textY: number;
      let textRotationDeg: number;
      let textAnchor: 'start' | 'middle' | 'end';
      let maxTextWidth: number;

      if (!isRadialText) {
        const pt = polarToCartesian(midRadius, midAngle);
        textX = pt.x;
        textY = pt.y;
        textRotationDeg = normalizeReadableRotation(midAngle + 90);
        textAnchor = 'middle';
        maxTextWidth = Math.max(36, midRadius * degToRad(slotSpan) * 0.86);
      } else {
        const normAngle = midAngle; // dans [-195, +15]
        const onRightHalf = normAngle >= -90;
        const anchorRadius = onRightHalf ? inner + 10 : outer - 10;
        const pt = polarToCartesian(anchorRadius, normAngle);
        textX = pt.x;
        textY = pt.y;
        textRotationDeg = normalizeReadableRotation(normAngle);
        textAnchor = 'start';
        // Vérification : côté gauche (normAngle < -90), rotation +180 => direction vers le centre, on part d'outer - 10 vers l'intérieur
        if (!onRightHalf) {
          textAnchor = 'start';
        }
        maxTextWidth = Math.max(40, outer - inner - 16);
      }

      const fullName = getDisplayName(ancestor, false);
      const nameLine = generation >= 4 ? fullName : fullName;

      sectors.push({
        key: `sosa-${childSosa}-${ancestor.id}`,
        sosa: childSosa,
        generation,
        person: ancestor,
        origin,
        branch: resolveBranchCategory(childSosa),
        ancestorSosaPath: computeAncestorSosaPath(childSosa),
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
        nameLine,
        yearsLine: compactYears(ancestor),
        fullName,
      });

      const nextPath = new Set(pathIds);
      nextPath.add(ancestor.id);
      populate(ancestor.id, childSosa, generation + 1, nextPath);
    };

    addSlot(father, sosa * 2);
    addSlot(mother, sosa * 2 + 1);
  }

  populate(focusPersonId, 1, 1, new Set([focusPersonId]));

  // Bounding box exacte pour centrer proprement la roue dans le viewport
  const pad = 28;
  const bottomY = outermostRadius * Math.sin(degToRad(15));
  const minX = -outermostRadius - pad;
  const maxX = outermostRadius + pad;
  const minY = -outermostRadius - pad;
  const maxY = Math.max(FAN_CENTER_RADIUS + pad, bottomY + pad);

  const originOrder: OriginCategory[] = [
    'alsace',
    'lorraine',
    'france',
    'americas',
    'europe',
    'unknown',
  ];
  const usedOrigins = originOrder.filter((o) => usedOriginsSet.has(o));

  return {
    focusPerson,
    sectors,
    maxAvailableGenerations,
    effectiveMaxGeneration,
    outermostRadius,
    usedOrigins,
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
