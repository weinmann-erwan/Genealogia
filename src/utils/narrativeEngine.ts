import type { Gender, Person, Union } from '../types/genealogy';
import {
  extractYearFromText,
  formatUnionType,
  getDisplayName,
  normalizeForSearch,
} from './formatters';
import { getSiblingsOf } from './genealogyGraph';
import { isUnknownNameToken } from './treeLayout';

export interface JourneyInfo {
  summary: string;
  originLabel: string;
  destinationLabel: string;
  distanceKm?: number;
  isTransatlantic: boolean;
}

export interface NarrativeResult {
  paragraphs: string[];
  journey: JourneyInfo | null;
  geminiPrompt: string;
}

interface PlaceMetadata {
  raw: string;
  shortLabel: string;
  region?: string;
  country: 'France' | 'États-Unis' | 'Allemagne' | 'Suisse' | 'Belgique' | 'Canada' | 'Europe' | 'Autre';
  isAmerica: boolean;
  isEurope: boolean;
  fallbackCoords?: { lat: number; lng: number };
}

const KNOWN_PLACE_RULES: {
  pattern: RegExp;
  region?: string;
  country: PlaceMetadata['country'];
  coords: { lat: number; lng: number };
}[] = [
  { pattern: /\bchicago\b/i, region: 'Illinois', country: 'États-Unis', coords: { lat: 41.8781, lng: -87.6298 } },
  { pattern: /\billinois\b/i, region: 'Illinois', country: 'États-Unis', coords: { lat: 40.6331, lng: -89.3985 } },
  { pattern: /\bnew york\b|\bbrooklyn\b|\bmanhattan\b|\bellis island\b/i, region: 'New York', country: 'États-Unis', coords: { lat: 40.7128, lng: -74.006 } },
  { pattern: /\bcalifornia\b|\bcalifornie\b|\bsan francisco\b|\blos angeles\b/i, region: 'Californie', country: 'États-Unis', coords: { lat: 36.7783, lng: -119.4179 } },
  { pattern: /\bboston\b|\bmassachusetts\b/i, region: 'Massachusetts', country: 'États-Unis', coords: { lat: 42.3601, lng: -71.0589 } },
  { pattern: /\bphiladelphia\b|\bphiladelphie\b|\bpennsylvania\b|\bpennsylvanie\b/i, region: 'Pennsylvanie', country: 'États-Unis', coords: { lat: 39.9526, lng: -75.1652 } },
  { pattern: /\betats-unis\b|\bétats-unis\b|\busa\b|\bunited states\b|\bu\.s\.a\.?\b|\bamérique\b|\bamerique\b/i, country: 'États-Unis', coords: { lat: 39.8283, lng: -98.5795 } },
  { pattern: /\bmontreal\b|\bmontréal\b|\bquebec\b|\bquébec\b|\bcanada\b/i, country: 'Canada', coords: { lat: 45.5017, lng: -73.5673 } },
  { pattern: /\bbouxwiller\b/i, region: 'Alsace', country: 'France', coords: { lat: 48.8253, lng: 7.4828 } },
  { pattern: /\bstrasbourg\b/i, region: 'Alsace', country: 'France', coords: { lat: 48.5734, lng: 7.7521 } },
  { pattern: /\bhaguenau\b/i, region: 'Alsace', country: 'France', coords: { lat: 48.8156, lng: 7.7906 } },
  { pattern: /\bsaverne\b/i, region: 'Alsace', country: 'France', coords: { lat: 48.7417, lng: 7.3622 } },
  { pattern: /\bwissembourg\b/i, region: 'Alsace', country: 'France', coords: { lat: 49.0369, lng: 7.9469 } },
  { pattern: /\bcolmar\b/i, region: 'Alsace', country: 'France', coords: { lat: 48.0794, lng: 7.3585 } },
  { pattern: /\bmulhouse\b/i, region: 'Alsace', country: 'France', coords: { lat: 47.7508, lng: 7.3359 } },
  { pattern: /\bselestat\b|\bsélestat\b/i, region: 'Alsace', country: 'France', coords: { lat: 48.2594, lng: 7.4542 } },
  { pattern: /\balsace\b|\bbas-rhin\b|\bhaut-rhin\b|\(\s*67\s*\)|\(\s*68\s*\)|\b67\d{3}\b|\b68\d{3}\b/i, region: 'Alsace', country: 'France', coords: { lat: 48.3182, lng: 7.4416 } },
  { pattern: /\bmetz\b/i, region: 'Moselle', country: 'France', coords: { lat: 49.1193, lng: 6.1757 } },
  { pattern: /\bthionville\b/i, region: 'Moselle', country: 'France', coords: { lat: 49.3578, lng: 6.1681 } },
  { pattern: /\bsarreguemines\b/i, region: 'Moselle', country: 'France', coords: { lat: 49.1103, lng: 7.0672 } },
  { pattern: /\bforbach\b/i, region: 'Moselle', country: 'France', coords: { lat: 49.1881, lng: 6.9 } },
  { pattern: /\bmoselle\b|\(\s*57\s*\)|\b57\d{3}\b/i, region: 'Moselle', country: 'France', coords: { lat: 49.0292, lng: 6.6631 } },
  { pattern: /\bnancy\b|\blorraine\b|\bmeurthe-et-moselle\b|\bvosges\b|\bmeuse\b|\(\s*54\s*\)|\(\s*55\s*\)|\(\s*88\s*\)/i, region: 'Lorraine', country: 'France', coords: { lat: 48.6921, lng: 6.1844 } },
  { pattern: /\bparis\b|\bîle-de-france\b|\bile-de-france\b|\(\s*75\s*\)|\(\s*92\s*\)|\(\s*93\s*\)|\(\s*94\s*\)/i, region: 'Île-de-France', country: 'France', coords: { lat: 48.8566, lng: 2.3522 } },
  { pattern: /\blyon\b|\brhône\b|\brhone\b|\(\s*69\s*\)/i, region: 'Auvergne-Rhône-Alpes', country: 'France', coords: { lat: 45.764, lng: 4.8357 } },
  { pattern: /\bmarseille\b|\bprovence\b|\(\s*13\s*\)/i, region: 'Provence', country: 'France', coords: { lat: 43.2965, lng: 5.3698 } },
  { pattern: /\bbordeaux\b|\(\s*33\s*\)/i, region: 'Nouvelle-Aquitaine', country: 'France', coords: { lat: 44.8378, lng: -0.5792 } },
  { pattern: /\bberlin\b|\bmunich\b|\bfrankfurt\b|\bfrancfort\b|\ballemagne\b|\bgermany\b|\bdeutschland\b|\bbaden\b|\bbavière\b/i, country: 'Allemagne', coords: { lat: 50.1109, lng: 8.6821 } },
  { pattern: /\bbâle\b|\bbasel\b|\bgenève\b|\bgeneva\b|\bzurich\b|\bsuisse\b|\bswitzerland\b/i, country: 'Suisse', coords: { lat: 47.5596, lng: 7.5886 } },
  { pattern: /\bbruxelles\b|\bbelgique\b|\bbelgium\b/i, country: 'Belgique', coords: { lat: 50.8503, lng: 4.3517 } },
];

const ALSACE_MOSELLE_REGEX =
  /alsace|bas-rhin|haut-rhin|moselle|strasbourg|colmar|mulhouse|metz|thionville|haguenau|bouxwiller|saverne|wissembourg|sarreguemines|forbach|s[eé]lestat|\(\s*(?:57|67|68)\s*\)/i;

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function roundDistance(km: number): number {
  if (km >= 1000) return Math.round(km / 100) * 100;
  if (km >= 100) return Math.round(km / 10) * 10;
  return Math.round(km);
}

const GENERIC_REGION_LABELS = new Set([
  'alsace',
  'bas-rhin',
  'haut-rhin',
  'moselle',
  'lorraine',
  'ile-de-france',
  'auvergne-rhone-alpes',
  'provence',
  'nouvelle-aquitaine',
  'france',
  'etats-unis',
  'usa',
  'united states',
  'allemagne',
  'suisse',
  'belgique',
  'canada',
]);

function cleanShortPlace(raw: string): string {
  const firstPart = raw.split(',')[0].trim();
  const withoutLeadingZip = firstPart.replace(/^\d{4,5}\s+/, '').trim();
  const withoutDept = withoutLeadingZip.replace(/\s*\(\s*\d{2,3}[ABab]?\s*\)\s*/g, '').trim();
  return withoutDept || withoutLeadingZip || firstPart || raw.trim();
}

function formatJourneyEndpoint(
  meta: PlaceMetadata,
  includeCountryForCrossBorder: boolean
): string {
  const normShort = normalizeForSearch(meta.shortLabel);
  let base: string;
  if (GENERIC_REGION_LABELS.has(normShort)) {
    base = meta.region || meta.country || meta.shortLabel;
  } else {
    base = meta.shortLabel;
  }
  if (
    includeCountryForCrossBorder &&
    meta.country !== 'Autre' &&
    normalizeForSearch(base) !== normalizeForSearch(meta.country)
  ) {
    return `${base}, ${meta.country}`;
  }
  return base;
}

export function detectPlaceMetadata(raw: string): PlaceMetadata {
  const trimmed = raw.trim();
  const shortLabel = cleanShortPlace(trimmed);

  for (const rule of KNOWN_PLACE_RULES) {
    if (rule.pattern.test(trimmed)) {
      const isAmerica = rule.country === 'États-Unis' || rule.country === 'Canada';
      const isEurope =
        rule.country === 'France' ||
        rule.country === 'Allemagne' ||
        rule.country === 'Suisse' ||
        rule.country === 'Belgique' ||
        rule.country === 'Europe';
      return {
        raw: trimmed,
        shortLabel,
        region: rule.region,
        country: rule.country,
        isAmerica,
        isEurope,
        fallbackCoords: rule.coords,
      };
    }
  }

  // Repli France si département français entre parenthèses (ex: (69), (75))
  const looksFrench = /\(\s*\d{2}\s*\)|france/i.test(trimmed);
  return {
    raw: trimmed,
    shortLabel,
    country: looksFrench ? 'France' : 'Autre',
    isAmerica: false,
    isEurope: looksFrench,
  };
}

export function isUsPlace(raw?: string): boolean {
  if (!raw?.trim()) return false;
  return detectPlaceMetadata(raw).country === 'États-Unis';
}

export function isAlsaceMosellePlace(raw?: string): boolean {
  if (!raw?.trim()) return false;
  return ALSACE_MOSELLE_REGEX.test(raw);
}

function getHistoricalTerritoryNote(place?: string, year?: number): string | undefined {
  if (!place || year === undefined) return undefined;
  if (!isAlsaceMosellePlace(place)) return undefined;
  if (year >= 1871 && year <= 1918) return "alors dans l'Empire allemand";
  if (year >= 1940 && year <= 1944) return "durant l'annexion de fait";
  return undefined;
}

function elideDe(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '';
  const first = trimmed[0].toLowerCase();
  if ('aeiouyàâäéèêëîïôöùûüœæ'.includes(first)) {
    return `d’${trimmed}`;
  }
  return `de ${trimmed}`;
}

function formatDatePhrase(dateText?: string, year?: number): string | undefined {
  const trimmed = dateText?.trim();
  if (trimmed) {
    if (/^(vers|avant|apr[eè]s|entre|calcul[eé])\b/i.test(trimmed)) {
      return trimmed;
    }
    if (/^\d{1,2}\s+/.test(trimmed) || /^\d{1,2}\//.test(trimmed)) {
      return `le ${trimmed}`;
    }
    return `en ${trimmed}`;
  }
  if (year !== undefined) {
    return `en ${year}`;
  }
  return undefined;
}

function formatPlacePhrase(place?: string): string | undefined {
  const trimmed = place?.trim();
  if (!trimmed) return undefined;
  if (/^(états-unis|etats-unis|usa|united states)\b/i.test(trimmed)) {
    return `aux ${trimmed}`;
  }
  return `à ${trimmed}`;
}

function formatFrenchList(items: string[]): string {
  const clean = items.filter(Boolean);
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} et ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')} et ${clean[clean.length - 1]}`;
}

function pronoun(gender: Gender): {
  subject: string;
  born: string;
  childOf: string;
  deceased: string;
  married: string;
  unionWith: string;
  parentWord: string;
} {
  if (gender === 'F') {
    return {
      subject: 'Elle',
      born: 'Née',
      childOf: 'fille',
      deceased: 'décédée',
      married: 's’est mariée',
      unionWith: 'a partagé sa vie',
      parentWord: 'mère',
    };
  }
  if (gender === 'M') {
    return {
      subject: 'Il',
      born: 'Né',
      childOf: 'fils',
      deceased: 'décédé',
      married: 's’est marié',
      unionWith: 'a partagé sa vie',
      parentWord: 'père',
    };
  }
  return {
    subject: 'Cette personne',
    born: 'Né·e',
    childOf: 'enfant',
    deceased: 'décédé·e',
    married: 's’est uni·e',
    unionWith: 'a partagé sa vie',
    parentWord: 'parent',
  };
}

function isNamedPerson(person?: Person): person is Person {
  if (!person) return false;
  return !(isUnknownNameToken(person.firstName) && isUnknownNameToken(person.lastName));
}

function shortNamedDisplay(person: Person): string {
  const first = !isUnknownNameToken(person.firstName) ? person.firstName.trim() : '';
  const last = !isUnknownNameToken(person.lastName) ? person.lastName.trim() : '';
  return [first, last].filter(Boolean).join(' ') || getDisplayName(person, false);
}

export function computeJourney(
  person: Person,
  children: Person[]
): JourneyInfo | null {
  interface Stop {
    label: string;
    meta: PlaceMetadata;
    lat?: number;
    lng?: number;
    order: number;
  }

  const stops: Stop[] = [];
  if (person.birthPlace?.trim()) {
    const meta = detectPlaceMetadata(person.birthPlace);
    stops.push({
      label: meta.shortLabel,
      meta,
      lat: person.birthLat ?? meta.fallbackCoords?.lat,
      lng: person.birthLng ?? meta.fallbackCoords?.lng,
      order: 0,
    });
  }

  const sortedChildren = [...children].sort(
    (a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999)
  );
  for (const child of sortedChildren) {
    if (!child.birthPlace?.trim()) continue;
    const meta = detectPlaceMetadata(child.birthPlace);
    stops.push({
      label: meta.shortLabel,
      meta,
      lat: child.birthLat ?? meta.fallbackCoords?.lat,
      lng: child.birthLng ?? meta.fallbackCoords?.lng,
      order: 1,
    });
  }

  if (!person.isLiving && person.deathPlace?.trim()) {
    const meta = detectPlaceMetadata(person.deathPlace);
    stops.push({
      label: meta.shortLabel,
      meta,
      lat: meta.fallbackCoords?.lat,
      lng: meta.fallbackCoords?.lng,
      order: 2,
    });
  }

  if (stops.length < 2) return null;

  const origin = stops[0];
  let bestDest: Stop | null = null;
  let bestDist: number | undefined;
  let bestScore = -1;
  let bestCountryChanged = false;

  for (let i = 1; i < stops.length; i += 1) {
    const candidate = stops[i];
    const normOriginShort = normalizeForSearch(origin.meta.shortLabel);
    const normCandShort = normalizeForSearch(candidate.meta.shortLabel);

    // Jamais de badge si départ et arrivée normalisés sont identiques (ex: Bas-Rhin -> Bas-Rhin)
    if (normOriginShort === normCandShort) continue;

    const countryChanged =
      origin.meta.country !== 'Autre' &&
      candidate.meta.country !== 'Autre' &&
      origin.meta.country !== candidate.meta.country;

    const originClean = formatJourneyEndpoint(origin.meta, false);
    const destClean = formatJourneyEndpoint(candidate.meta, countryChanged);
    if (normalizeForSearch(originClean) === normalizeForSearch(destClean)) continue;

    let dist: number | undefined;
    if (
      origin.lat !== undefined &&
      origin.lng !== undefined &&
      candidate.lat !== undefined &&
      candidate.lng !== undefined
    ) {
      dist = haversineKm(origin.lat, origin.lng, candidate.lat, candidate.lng);
    }

    // Seuil strict : pays différents OU distance réelle >= 40 km
    const isSignificant = countryChanged || (dist !== undefined && dist >= 40);
    if (!isSignificant) continue;

    const score = (dist ?? (countryChanged ? 1500 : 0)) + (candidate.order === 2 ? 1 : 0);
    if (!bestDest || score >= bestScore) {
      bestDest = candidate;
      bestDist = dist;
      bestScore = score;
      bestCountryChanged = countryChanged;
    }
  }

  if (!bestDest) return null;

  const isTransatlantic =
    (origin.meta.isEurope && bestDest.meta.isAmerica) ||
    (origin.meta.isAmerica && bestDest.meta.isEurope);

  const originDisplay = formatJourneyEndpoint(origin.meta, false);
  const destDisplay = formatJourneyEndpoint(bestDest.meta, bestCountryChanged);

  if (normalizeForSearch(originDisplay) === normalizeForSearch(destDisplay)) {
    return null;
  }

  const distanceKm = bestDist !== undefined ? roundDistance(bestDist) : undefined;

  return {
    summary: `${originDisplay} → ${destDisplay}`,
    originLabel: originDisplay,
    destinationLabel: destDisplay,
    distanceKm: distanceKm && distanceKm >= 40 ? distanceKm : undefined,
    isTransatlantic,
  };
}

export function computePersonJourney(
  person: Person,
  people: Person[],
  unions: Union[]
): JourneyInfo | null {
  const peopleById = new Map(people.map((p) => [p.id, p]));
  const childrenMap = new Map<string, Person>();
  for (const union of unions) {
    if (union.partner1Id !== person.id && union.partner2Id !== person.id) continue;
    for (const cid of union.childrenIds) {
      const child = peopleById.get(cid);
      if (child && !childrenMap.has(child.id)) childrenMap.set(child.id, child);
    }
  }
  return computeJourney(person, Array.from(childrenMap.values()));
}

export function buildGeminiBiographyPrompt(
  person: Person,
  people: Person[],
  unions: Union[]
): string {
  return generatePersonNarrative(person, people, unions).geminiPrompt;
}

export function generatePersonNarrative(
  person: Person,
  people: Person[],
  unions: Union[]
): NarrativeResult {
  const currentYear = new Date().getFullYear();
  const peopleById = new Map(people.map((p) => [p.id, p]));
  const terms = pronoun(person.gender);
  const fullName = getDisplayName(person, true);
  const displayShort = isNamedPerson(person) ? getDisplayName(person, false) : 'Cette personne';

  // Collecte des proches
  const parentSet = new Set<string>();
  const spouseUnions: { union: Union; partner?: Person }[] = [];
  const childrenMap = new Map<string, Person>();

  for (const union of unions) {
    if (union.childrenIds.includes(person.id)) {
      if (union.partner1Id) parentSet.add(union.partner1Id);
      if (union.partner2Id) parentSet.add(union.partner2Id);
    }
    const isP1 = union.partner1Id === person.id;
    const isP2 = union.partner2Id === person.id;
    if (isP1 || isP2) {
      const otherId = isP1 ? union.partner2Id : union.partner1Id;
      const partner = otherId ? peopleById.get(otherId) : undefined;
      spouseUnions.push({ union, partner });
      for (const cid of union.childrenIds) {
        const child = peopleById.get(cid);
        if (child && !childrenMap.has(child.id)) {
          childrenMap.set(child.id, child);
        }
      }
    }
  }

  const parents = Array.from(parentSet)
    .map((id) => peopleById.get(id))
    .filter(isNamedPerson)
    .sort((a, b) => (a.gender === 'M' ? -1 : b.gender === 'M' ? 1 : 0));

  const siblings = getSiblingsOf(person.id, unions)
    .map(({ siblingId }) => peopleById.get(siblingId))
    .filter(isNamedPerson);

  const children = Array.from(childrenMap.values()).sort(
    (a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999)
  );
  const namedChildren = children.filter(isNamedPerson);

  const journey = computeJourney(person, children);

  const paragraphs: string[] = [];

  // --- PARAGRAPHE 1 : Naissance, parents, fratrie, profession ---
  const p1Sentences: string[] = [];
  const birthYear = person.birthYear ?? extractYearFromText(person.birthDateText);
  const deathYear = !person.isLiving
    ? person.deathYear ?? extractYearFromText(person.deathDateText)
    : undefined;

  const birthDatePhrase = formatDatePhrase(person.birthDateText, birthYear);
  const birthPlacePhrase = formatPlacePhrase(person.birthPlace);
  const territoryNote = getHistoricalTerritoryNote(person.birthPlace, birthYear);

  if (birthDatePhrase || birthPlacePhrase || parents.length > 0) {
    const parts: string[] = [];
    if (person.maidenName && person.maidenName.trim() !== person.lastName.trim()) {
      parts.push(`${fullName} (née ${person.maidenName.trim()})`.replace('née ', person.gender === 'M' ? 'né ' : person.gender === 'F' ? 'née ' : 'né·e '));
    } else {
      parts.push(isNamedPerson(person) ? fullName : displayShort);
    }

    const birthClauseParts: string[] = [];
    if (birthDatePhrase) birthClauseParts.push(birthDatePhrase);
    if (birthPlacePhrase) {
      birthClauseParts.push(
        territoryNote ? `${birthPlacePhrase} (${territoryNote})` : birthPlacePhrase
      );
    }

    if (birthClauseParts.length > 0) {
      const opening = `${terms.born} ${birthClauseParts.join(' ')}, ${parts[0]}`;
      if (parents.length === 2) {
        p1Sentences.push(
          `${opening} est ${terms.childOf === 'fille' ? 'la fille' : terms.childOf === 'fils' ? 'le fils' : 'l’enfant'} ${elideDe(shortNamedDisplay(parents[0]))} et ${elideDe(shortNamedDisplay(parents[1]))}.`
        );
      } else if (parents.length === 1) {
        p1Sentences.push(
          `${opening} est ${terms.childOf === 'fille' ? 'la fille' : terms.childOf === 'fils' ? 'le fils' : 'l’enfant'} ${elideDe(shortNamedDisplay(parents[0]))}.`
        );
      } else {
        p1Sentences.push(`${opening} appartient à l’archive familiale Lignées.`);
      }
    } else if (parents.length > 0) {
      const parentNames =
        parents.length >= 2
          ? `${elideDe(shortNamedDisplay(parents[0]))} et ${elideDe(shortNamedDisplay(parents[1]))}`
          : elideDe(shortNamedDisplay(parents[0]));
      p1Sentences.push(
        `${parts[0]} est ${terms.childOf === 'fille' ? 'la fille' : terms.childOf === 'fils' ? 'le fils' : 'l’enfant'} ${parentNames}.`
      );
    }
  }

  if (siblings.length > 0) {
    const totalSiblings = siblings.length + 1;
    const namedPreview = siblings.slice(0, 3).map((s) => s.firstName.trim());
    if (totalSiblings >= 3) {
      p1Sentences.push(
        `${terms.subject} grandit au sein d’une fratrie de ${totalSiblings} enfants, aux côtés ${formatFrenchList(namedPreview.map((n) => elideDe(n)))}${siblings.length > 3 ? ` et ${siblings.length - 3} autre${siblings.length - 3 > 1 ? 's' : ''}` : ''}.`
      );
    } else if (siblings.length === 1) {
      const sib = siblings[0];
      const sibTerm = sib.gender === 'F' ? 'une sœur' : sib.gender === 'M' ? 'un frère' : 'un·e proche de fratrie';
      p1Sentences.push(`${terms.subject} a ${sibTerm}, ${shortNamedDisplay(sib)}.`);
    }
  }

  if (person.occupation?.trim()) {
    const verb = person.isLiving ? 'exerce la profession de' : 'a exercé le métier de';
    p1Sentences.push(
      `${terms.subject} ${verb} ${person.occupation.trim().toLowerCase().replace(/^([aeiouyàâéèêëîïôöùûü])/, '$1')}.`
        .replace(/de ([aeiouyàâéèêëîïôöùûü])/i, 'd’$1')
    );
  }

  if (p1Sentences.length > 0) {
    paragraphs.push(p1Sentences.join(' '));
  }

  // --- PARAGRAPHE 2 : Unions, enfants, migration ---
  const p2Sentences: string[] = [];

  const namedSpouseUnions = spouseUnions
    .filter((su) => isNamedPerson(su.partner))
    .sort((a, b) => (a.union.startYear ?? 9999) - (b.union.startYear ?? 9999));

  if (namedSpouseUnions.length === 1) {
    const { union, partner } = namedSpouseUnions[0];
    const uDate = formatDatePhrase(union.startDateText, union.startYear ?? extractYearFromText(union.startDateText));
    const uPlace = formatPlacePhrase(union.startPlace);
    const verb =
      union.unionType === 'marriage'
        ? terms.married
        : union.unionType === 'pacs'
          ? 's’est pacsé·e'
          : union.unionType === 'divorced'
            ? 'a été uni·e puis séparé·e'
            : terms.unionWith;
    const extras = [uDate, uPlace].filter(Boolean).join(' ');
    p2Sentences.push(
      `${terms.subject} ${verb}${extras ? ` ${extras}` : ''} avec ${shortNamedDisplay(partner!)}.`
    );
  } else if (namedSpouseUnions.length >= 2) {
    const list = namedSpouseUnions.map(({ union, partner }) => {
      const y = union.startYear ?? extractYearFromText(union.startDateText);
      return `${shortNamedDisplay(partner!)}${y ? ` (${y})` : ''}`;
    });
    p2Sentences.push(
      `${terms.subject} a connu ${namedSpouseUnions.length} unions, avec ${formatFrenchList(list)}.`
    );
  }

  if (children.length > 0) {
    const firstChild = children[0];
    const firstChildYear = firstChild.birthYear ?? extractYearFromText(firstChild.birthDateText);
    const ageAtFirst =
      birthYear !== undefined &&
      firstChildYear !== undefined &&
      firstChildYear - birthYear >= 14 &&
      firstChildYear - birthYear <= 75
        ? firstChildYear - birthYear
        : undefined;

    const countLabel = children.length === 1 ? 'un enfant' : `${children.length} enfants`;
    const namesPreview = namedChildren.slice(0, 4).map((c) => c.firstName.trim());
    const namesClause =
      namesPreview.length > 0
        ? ` (${formatFrenchList(namesPreview)}${namedChildren.length > 4 ? '…' : ''})`
        : '';
    const ageClause = ageAtFirst !== undefined ? `, à l’âge de ${ageAtFirst} ans` : '';
    p2Sentences.push(
      `De sa vie familiale ${children.length === 1 ? 'est né' : 'sont nés'} ${countLabel}${namesClause}${ageClause}.`
    );
  }

  if (journey) {
    const distNote = journey.distanceKm
      ? ` (environ ${journey.distanceKm.toLocaleString('fr-FR')} km)`
      : '';
    if (journey.isTransatlantic) {
      p2Sentences.push(
        `Son parcours traverse l’Atlantique, de ${journey.originLabel} vers ${journey.destinationLabel}${distNote}.`
      );
    } else {
      p2Sentences.push(
        `Son itinéraire de vie mène de ${journey.originLabel} vers ${journey.destinationLabel}${distNote}.`
      );
    }
  }

  if (p2Sentences.length > 0) {
    paragraphs.push(p2Sentences.join(' '));
  }

  // --- PARAGRAPHE 3 : Décès ou âge actuel ---
  const p3Sentences: string[] = [];
  if (!person.isLiving) {
    const deathDatePhrase = formatDatePhrase(person.deathDateText, deathYear);
    const deathPlacePhrase = formatPlacePhrase(person.deathPlace);
    const deathTerritoryNote = getHistoricalTerritoryNote(person.deathPlace, deathYear);
    const ageAtDeath =
      birthYear !== undefined &&
      deathYear !== undefined &&
      deathYear - birthYear >= 0 &&
      deathYear - birthYear <= 120
        ? deathYear - birthYear
        : undefined;

    if (deathDatePhrase || deathPlacePhrase || ageAtDeath !== undefined) {
      const clauses = [
        deathDatePhrase,
        deathPlacePhrase
          ? deathTerritoryNote
            ? `${deathPlacePhrase} (${deathTerritoryNote})`
            : deathPlacePhrase
          : undefined,
      ].filter(Boolean);
      const ageClause =
        ageAtDeath !== undefined
          ? `, à l’âge de ${ageAtDeath} ${ageAtDeath <= 1 ? 'an' : 'ans'}`
          : '';
      p3Sentences.push(
        `${terms.subject} est ${terms.deceased}${clauses.length > 0 ? ` ${clauses.join(' ')}` : ''}${ageClause}.`
      );
    }
  } else if (birthYear !== undefined && birthYear <= currentYear && currentYear - birthYear <= 115) {
    const age = currentYear - birthYear;
    p3Sentences.push(
      `Toujours en vie, ${terms.subject.toLowerCase()} est âgé${person.gender === 'F' ? 'e' : person.gender === 'M' ? '' : '·e'} de ${age} ${age <= 1 ? 'an' : 'ans'}.`
    );
  }

  if (p3Sentences.length > 0) {
    paragraphs.push(p3Sentences.join(' '));
  }

  // Repli éditorial propre si la fiche ne comporte aucune date ni lien
  if (paragraphs.length === 0) {
    paragraphs.push(
      `${displayShort} figure dans l’archive familiale Lignées. Complétez ses dates, lieux ou liens de parenté pour enrichir automatiquement son récit.`
    );
  }

  // Prompt prêt à copier pour enrichir avec Gemini
  const factLines: string[] = [
    `Nom : ${fullName}${person.maidenName ? ` (né·e ${person.maidenName})` : ''}`,
    `Genre : ${person.gender === 'M' ? 'Homme' : person.gender === 'F' ? 'Femme' : 'Non précisé'}`,
    person.birthDateText || birthYear
      ? `Naissance : ${[person.birthDateText || birthYear, person.birthPlace].filter(Boolean).join(' — ')}${territoryNote ? ` (${territoryNote})` : ''}`
      : 'Naissance : inconnue',
    person.isLiving
      ? 'Statut : en vie'
      : `Décès : ${[person.deathDateText || deathYear || 'date inconnue', person.deathPlace].filter(Boolean).join(' — ')}`,
  ];
  if (person.occupation) factLines.push(`Profession : ${person.occupation}`);
  if (parents.length > 0) {
    factLines.push(`Parents : ${parents.map((p) => shortNamedDisplay(p)).join(', ')}`);
  }
  if (siblings.length > 0) {
    factLines.push(`Fratrie : ${siblings.map((s) => shortNamedDisplay(s)).join(', ')}`);
  }
  if (namedSpouseUnions.length > 0) {
    factLines.push(
      `Union(s) : ${namedSpouseUnions
        .map(({ union, partner }) => {
          const extras = [formatUnionType(union.unionType), union.startDateText, union.startPlace]
            .filter(Boolean)
            .join(', ');
          return `${shortNamedDisplay(partner!)} (${extras})`;
        })
        .join(' ; ')}`
    );
  }
  if (namedChildren.length > 0) {
    factLines.push(
      `Enfants : ${namedChildren
        .map((c) => `${shortNamedDisplay(c)}${c.birthYear ? ` (${c.birthYear})` : ''}`)
        .join(', ')}`
    );
  }
  if (journey) {
    factLines.push(
      `Parcours détecté : ${journey.summary}${journey.distanceKm ? ` (~${journey.distanceKm} km)` : ''}`
    );
  }
  if (person.bio?.trim()) {
    factLines.push(`Notes familiales existantes : ${person.bio.trim()}`);
  }

  const geminiPrompt = [
    'Tu es un historien et biographe familial spécialisé dans l’histoire française et européenne.',
    'Rédige une notice biographique élégante, humaine et vivante (2 à 3 courts paragraphes, ton musée familial moderne) en français à partir des faits vérifiés ci-dessous.',
    'Consigne stricte : n’invente aucun fait personnel, aucune date, ni aucun métier absent de la liste. Tu peux uniquement apporter un éclairage sobre sur le contexte historique et territorial de l’époque.',
    '',
    'Faits établis :',
    ...factLines.map((line) => `- ${line}`),
  ].join('\n');

  return {
    paragraphs,
    journey,
    geminiPrompt,
  };
}
