import type { Person, Union } from '../types/genealogy';
import {
  extractYearFromText,
  getDisplayName,
  normalizeForSearch,
} from './formatters';
import { detectPlaceMetadata } from './narrativeEngine';
import { computeRelationship, type RelationshipEdgeKind } from './relationship';
import { isUnknownNameToken } from './treeLayout';

export type LineageReadingOrder = 'oldest_first' | 'from_start';

export interface LineageConnector {
  label: string;
  detail?: string;
}

export interface LineageChapterStep {
  stepNumber: number;
  person: Person;
  relationFromAnchor: string;
  connectorToNext?: LineageConnector;
}

export interface LineageMapStop {
  stepNumber: number;
  lat: number;
  lng: number;
  label: string;
  personNames: string[];
}

export interface LineageStoryPlan {
  fromPerson: Person;
  toPerson: Person;
  readingOrder: LineageReadingOrder;
  title: string;
  subtitle: string;
  generationsCount: number;
  minYear?: number;
  maxYear?: number;
  spanYears?: number;
  placesSummary: string[];
  steps: LineageChapterStep[];
  mapStops: LineageMapStop[];
  missingStoryCount: number;
}

function dePrefix(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'De';
  const first = trimmed[0].toLowerCase();
  if ('aeiouyàâäéèêëîïôöùûüœæ'.includes(first)) {
    return `D’${trimmed}`;
  }
  return `De ${trimmed}`;
}

function displayShortName(person: Person): string {
  if (isUnknownNameToken(person.firstName) && isUnknownNameToken(person.lastName)) {
    return getDisplayName(person, false);
  }
  const first = !isUnknownNameToken(person.firstName) ? person.firstName.trim() : '';
  const last = !isUnknownNameToken(person.lastName) ? person.lastName.trim() : '';
  return [first, last].filter(Boolean).join(' ') || getDisplayName(person, false);
}

function cleanPlaceLabel(raw?: string): string | undefined {
  if (!raw?.trim()) return undefined;
  const meta = detectPlaceMetadata(raw);
  const normShort = normalizeForSearch(meta.shortLabel);
  if (
    ['bas-rhin', 'haut-rhin', 'alsace', 'moselle', 'lorraine'].includes(normShort) &&
    meta.region
  ) {
    return meta.region;
  }
  return meta.shortLabel || raw.trim();
}

function buildConnectorBetween(a: Person, b: Person, unions: Union[]): LineageConnector {
  // 1. a est parent de b
  for (const union of unions) {
    const isParent = union.partner1Id === a.id || union.partner2Id === a.id;
    if (isParent && union.childrenIds.includes(b.id)) {
      const label =
        a.gender === 'M' ? 'Père de' : a.gender === 'F' ? 'Mère de' : 'Parent de';
      const bornWord = b.gender === 'F' ? 'née' : b.gender === 'M' ? 'né' : 'né·e';
      const bYear = b.birthYear ?? extractYearFromText(b.birthDateText);
      const bPlace = cleanPlaceLabel(b.birthPlace);
      const detailParts: string[] = [];
      if (bYear !== undefined) detailParts.push(`en ${bYear}`);
      if (bPlace) detailParts.push(`à ${bPlace}`);
      return {
        label,
        detail: detailParts.length > 0 ? `${bornWord} ${detailParts.join(' ')}` : undefined,
      };
    }
  }

  // 2. a est enfant de b
  for (const union of unions) {
    const isParentB = union.partner1Id === b.id || union.partner2Id === b.id;
    if (isParentB && union.childrenIds.includes(a.id)) {
      const label =
        a.gender === 'M' ? 'Fils de' : a.gender === 'F' ? 'Fille de' : 'Enfant de';
      const bornWord = a.gender === 'F' ? 'née' : a.gender === 'M' ? 'né' : 'né·e';
      const aYear = a.birthYear ?? extractYearFromText(a.birthDateText);
      const aPlace = cleanPlaceLabel(a.birthPlace);
      const detailParts: string[] = [];
      if (aYear !== undefined) detailParts.push(`en ${aYear}`);
      if (aPlace) detailParts.push(`à ${aPlace}`);
      return {
        label,
        detail: detailParts.length > 0 ? `${bornWord} ${detailParts.join(' ')}` : undefined,
      };
    }
  }

  // 3. a et b sont conjoints
  for (const union of unions) {
    const isCouple =
      (union.partner1Id === a.id && union.partner2Id === b.id) ||
      (union.partner1Id === b.id && union.partner2Id === a.id);
    if (!isCouple) continue;

    const label =
      union.unionType === 'marriage'
        ? a.gender === 'M'
          ? 'Époux de'
          : a.gender === 'F'
            ? 'Épouse de'
            : 'Conjoint·e de'
        : union.unionType === 'divorced'
          ? 'Ancien·ne conjoint·e de'
          : a.gender === 'M'
            ? 'Conjoint de'
            : a.gender === 'F'
              ? 'Conjointe de'
              : 'Conjoint·e de';

    const uYear = union.startYear ?? extractYearFromText(union.startDateText);
    const uPlace = cleanPlaceLabel(union.startPlace);
    const verb =
      union.unionType === 'marriage'
        ? 'mariés'
        : union.unionType === 'pacs'
          ? 'pacsés'
          : union.unionType === 'divorced'
            ? 'unis'
            : 'unis';
    const detailParts: string[] = [];
    if (uYear !== undefined) detailParts.push(`en ${uYear}`);
    if (uPlace) detailParts.push(`à ${uPlace}`);
    return {
      label,
      detail: detailParts.length > 0 ? `${verb} ${detailParts.join(' ')}` : undefined,
    };
  }

  // 4. a et b sont frère / sœur
  for (const union of unions) {
    if (union.childrenIds.includes(a.id) && union.childrenIds.includes(b.id)) {
      const label =
        a.gender === 'M'
          ? 'Frère de'
          : a.gender === 'F'
            ? 'Sœur de'
            : 'Frère / Sœur de';
      return { label };
    }
  }

  return { label: 'Lié·e à' };
}

function edgeGenDelta(via?: RelationshipEdgeKind): number {
  if (via === 'parent') return -1;
  if (via === 'child') return 1;
  return 0;
}

export function buildLineageStoryPlan(
  fromPersonId: string | null | undefined,
  toPersonId: string | null | undefined,
  people: Person[],
  unions: Union[],
  readingOrder: LineageReadingOrder = 'oldest_first'
): LineageStoryPlan | null {
  if (!fromPersonId || !toPersonId || fromPersonId === toPersonId) return null;

  const rel = computeRelationship(fromPersonId, toPersonId, people, unions);
  if (!rel || rel.path.length < 2) return null;

  const peopleById = new Map(people.map((p) => [p.id, p]));
  const fromPerson = peopleById.get(fromPersonId);
  const toPerson = peopleById.get(toPersonId);
  if (!fromPerson || !toPerson) return null;

  // Détermine quel bout du chemin est le plus ancien
  const fromBirth = fromPerson.birthYear ?? extractYearFromText(fromPerson.birthDateText);
  const toBirth = toPerson.birthYear ?? extractYearFromText(toPerson.birthDateText);
  const toIsOlder =
    rel.generationsDiff < 0
      ? true
      : rel.generationsDiff > 0
        ? false
        : (toBirth ?? 9999) < (fromBirth ?? 9999);

  const orderedIds =
    readingOrder === 'oldest_first' && toIsOlder
      ? [...rel.path].reverse().map((s) => s.personId)
      : rel.path.map((s) => s.personId);

  const orderedPeople = orderedIds
    .map((id) => peopleById.get(id))
    .filter((p): p is Person => Boolean(p));

  if (orderedPeople.length < 2) return null;

  // Calcul du nombre de générations traversées le long du chemin
  let genCursor = 0;
  let minGen = 0;
  let maxGen = 0;
  for (let i = 1; i < rel.path.length; i += 1) {
    genCursor += edgeGenDelta(rel.path[i].via);
    minGen = Math.min(minGen, genCursor);
    maxGen = Math.max(maxGen, genCursor);
  }
  const generationsCount = maxGen - minGen + 1;

  // Années extrêmes & durée couverte
  const currentYear = new Date().getFullYear();
  const years: number[] = [];
  for (const p of orderedPeople) {
    const by = p.birthYear ?? extractYearFromText(p.birthDateText);
    const dy = !p.isLiving ? p.deathYear ?? extractYearFromText(p.deathDateText) : undefined;
    if (by !== undefined) years.push(by);
    if (dy !== undefined) years.push(dy);
    else if (p.isLiving) years.push(currentYear);
  }
  const minYear = years.length > 0 ? Math.min(...years) : undefined;
  const maxYear = years.length > 0 ? Math.max(...years) : undefined;
  const spanYears =
    minYear !== undefined && maxYear !== undefined && maxYear >= minYear
      ? maxYear - minYear
      : undefined;

  // Titre & sous-titre éditoriaux
  const firstPerson = orderedPeople[0];
  const lastPerson = orderedPeople[orderedPeople.length - 1];
  const title = `${dePrefix(displayShortName(firstPerson))} à ${displayShortName(lastPerson)}`;

  const subtitleParts: string[] = [];
  subtitleParts.push(
    generationsCount <= 1 ? 'Même génération' : `${generationsCount} générations`
  );
  if (minYear !== undefined && maxYear !== undefined) {
    subtitleParts.push(minYear === maxYear ? `${minYear}` : `${minYear} – ${maxYear}`);
  }
  if (spanYears !== undefined && spanYears >= 2) {
    subtitleParts.push(`${spanYears} ans d’histoire familiale`);
  }
  const subtitle = subtitleParts.join(' · ');

  // Lieux traversés dédupliqués
  const placesSummary: string[] = [];
  const seenPlaceNorms = new Set<string>();
  for (const p of orderedPeople) {
    for (const rawPlace of [p.birthPlace, !p.isLiving ? p.deathPlace : undefined]) {
      const cleaned = cleanPlaceLabel(rawPlace);
      if (!cleaned) continue;
      const norm = normalizeForSearch(cleaned);
      if (seenPlaceNorms.has(norm)) continue;
      seenPlaceNorms.add(norm);
      placesSummary.push(cleaned);
    }
  }

  // Construction des étapes & connecteurs
  const anchorPersonId = lastPerson.id;
  const steps: LineageChapterStep[] = orderedPeople.map((person, index) => {
    const relToAnchor = computeRelationship(anchorPersonId, person.id, people, unions);
    const relationFromAnchor =
      person.id === anchorPersonId
        ? 'Point d’arrivée du récit'
        : relToAnchor?.label ?? 'Membre de la lignée';

    const connectorToNext =
      index < orderedPeople.length - 1
        ? buildConnectorBetween(person, orderedPeople[index + 1], unions)
        : undefined;

    return {
      stepNumber: index + 1,
      person,
      relationFromAnchor,
      connectorToNext,
    };
  });

  // Étapes GPS dédupliquées pour le bandeau cartographique miniature
  const mapStops: LineageMapStop[] = [];
  for (const person of orderedPeople) {
    if (typeof person.birthLat !== 'number' || typeof person.birthLng !== 'number') continue;
    const label = cleanPlaceLabel(person.birthPlace) || `${person.birthLat.toFixed(2)}, ${person.birthLng.toFixed(2)}`;
    const personName = displayShortName(person);

    const lastStop = mapStops[mapStops.length - 1];
    if (
      lastStop &&
      Math.abs(lastStop.lat - person.birthLat) < 0.01 &&
      Math.abs(lastStop.lng - person.birthLng) < 0.01
    ) {
      if (!lastStop.personNames.includes(personName)) {
        lastStop.personNames.push(personName);
      }
      continue;
    }

    mapStops.push({
      stepNumber: mapStops.length + 1,
      lat: person.birthLat,
      lng: person.birthLng,
      label,
      personNames: [personName],
    });
  }

  const missingStoryCount = orderedPeople.filter((p) => !p.aiStory?.trim()).length;

  return {
    fromPerson,
    toPerson,
    readingOrder,
    title,
    subtitle,
    generationsCount,
    minYear,
    maxYear,
    spanYears,
    placesSummary,
    steps,
    mapStops,
    missingStoryCount,
  };
}
