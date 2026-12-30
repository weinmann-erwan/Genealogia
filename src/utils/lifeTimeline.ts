import type { Person, Union } from '../types/genealogy';
import { extractYearFromText, formatUnionType, getDisplayName } from './formatters';
import { getSiblingsOf } from './genealogyGraph';
import { isAlsaceMosellePlace, isUsPlace } from './narrativeEngine';
import { computeRelationship } from './relationship';
import { isUnknownNameToken } from './treeLayout';

export type LifeEventKind =
  | 'birth'
  | 'union'
  | 'child_birth'
  | 'sibling_birth'
  | 'relative_death'
  | 'death'
  | 'historical';

export interface LifeEvent {
  id: string;
  year: number;
  dateText?: string;
  ageAtEvent?: number;
  ageLabel: string;
  kind: LifeEventKind;
  title: string;
  subtitle?: string;
  relatedPersonId?: string;
  relatedPersonName?: string;
  isApproximate?: boolean;
}

export interface ContemporaryEntry {
  person: Person;
  relationLabel: string;
  sharedYears: number;
  overlapStart: number;
  overlapEnd: number;
  generationGap: number;
}

export interface MissedAncestorEntry {
  person: Person;
  relationLabel: string;
  yearsBeforeBirth: number;
}

export interface LifeTimelineResult {
  personalEvents: LifeEvent[];
  historicalEvents: LifeEvent[];
  combinedEvents: LifeEvent[];
  hasUsContext: boolean;
  contemporaries: ContemporaryEntry[];
  missedGrandparents: MissedAncestorEntry[];
}

interface HistoricalMilestone {
  id: string;
  startYear: number;
  endYear?: number;
  title: string;
  subtitle: string;
  scope: 'fr_eu' | 'alsace_moselle' | 'us';
  priority: number; // 3 = majeur, 2 = important, 1 = contextuel
}

const HISTORICAL_MILESTONES: HistoricalMilestone[] = [
  {
    id: 'ind-rev',
    startYear: 1840,
    title: 'Révolution industrielle',
    subtitle: 'Essor du chemin de fer et de l’industrie en Europe',
    scope: 'fr_eu',
    priority: 1,
  },
  {
    id: 'us-civil-war',
    startYear: 1861,
    endYear: 1865,
    title: 'Guerre de Sécession',
    subtitle: 'Guerre civile aux États-Unis (1861–1865)',
    scope: 'us',
    priority: 2,
  },
  {
    id: 'war-1870',
    startYear: 1870,
    endYear: 1871,
    title: 'Guerre franco-prussienne',
    subtitle: 'Conflit de 1870–1871 et fin du Second Empire',
    scope: 'fr_eu',
    priority: 3,
  },
  {
    id: 'annexation-1871',
    startYear: 1871,
    title: 'Annexion de l’Alsace-Moselle',
    subtitle: 'Rattachement à l’Empire allemand (Traité de Francfort)',
    scope: 'alsace_moselle',
    priority: 3,
  },
  {
    id: 'chicago-fire',
    startYear: 1871,
    title: 'Grand Incendie de Chicago',
    subtitle: 'Destruction et reconstruction rapide de Chicago',
    scope: 'us',
    priority: 3,
  },
  {
    id: 'eiffel-1889',
    startYear: 1889,
    title: 'Inauguration de la Tour Eiffel',
    subtitle: 'Exposition universelle de Paris',
    scope: 'fr_eu',
    priority: 2,
  },
  {
    id: 'ellis-island',
    startYear: 1892,
    title: 'Ouverture d’Ellis Island',
    subtitle: 'Grande porte d’entrée de l’immigration européenne à New York',
    scope: 'us',
    priority: 3,
  },
  {
    id: 'ww1',
    startYear: 1914,
    endYear: 1918,
    title: 'Première Guerre mondiale',
    subtitle: 'Grande Guerre (1914–1918)',
    scope: 'fr_eu',
    priority: 3,
  },
  {
    id: 'return-1918',
    startYear: 1918,
    title: 'Retour de l’Alsace-Moselle à la France',
    subtitle: 'Armistice du 11 novembre 1918',
    scope: 'alsace_moselle',
    priority: 3,
  },
  {
    id: 'prohibition',
    startYear: 1920,
    endYear: 1933,
    title: 'Prohibition aux États-Unis',
    subtitle: 'Interdiction de l’alcool (1920–1933)',
    scope: 'us',
    priority: 2,
  },
  {
    id: 'crash-1929',
    startYear: 1929,
    title: 'Krach de 1929 et Grande Dépression',
    subtitle: 'Crise économique mondiale partie de Wall Street',
    scope: 'us',
    priority: 3,
  },
  {
    id: 'ww2',
    startYear: 1939,
    endYear: 1945,
    title: 'Seconde Guerre mondiale',
    subtitle: 'Conflit mondial (1939–1945)',
    scope: 'fr_eu',
    priority: 3,
  },
  {
    id: 'trente-glorieuses',
    startYear: 1945,
    endYear: 1975,
    title: 'Début des Trente Glorieuses',
    subtitle: 'Période de forte croissance et de reconstruction (1945–1975)',
    scope: 'fr_eu',
    priority: 2,
  },
  {
    id: 'moon-1969',
    startYear: 1969,
    title: 'Premiers pas sur la Lune',
    subtitle: 'Mission Apollo 11 (juillet 1969)',
    scope: 'fr_eu',
    priority: 2,
  },
  {
    id: 'berlin-wall-1989',
    startYear: 1989,
    title: 'Chute du mur de Berlin',
    subtitle: 'Fin de la guerre froide en Europe (novembre 1989)',
    scope: 'fr_eu',
    priority: 3,
  },
];

const KIND_SORT_ORDER: Record<LifeEventKind, number> = {
  birth: 0,
  sibling_birth: 1,
  union: 2,
  child_birth: 3,
  relative_death: 4,
  historical: 5,
  death: 6,
};

function isApproximateDate(dateText?: string): boolean {
  if (!dateText) return false;
  return /\b(vers|env\.?|environ|abt|est|avant|apr[eè]s|calcul[eé])\b/i.test(dateText);
}

function formatAgeLabel(
  eventYear: number,
  birthYear: number | undefined,
  approx = false
): string {
  if (birthYear === undefined) return '—';
  const diff = eventYear - birthYear;
  if (diff < 0) return '—';
  if (diff === 0) return approx ? '~0 an' : '0 an';
  if (diff === 1) return approx ? '~1 an' : '1 an';
  return `${approx ? '~' : ''}${diff} ans`;
}

function shortName(person: Person): string {
  const first = !isUnknownNameToken(person.firstName) ? person.firstName.trim() : '';
  const last = !isUnknownNameToken(person.lastName) ? person.lastName.trim() : '';
  return [first, last].filter(Boolean).join(' ') || getDisplayName(person, false);
}

function sortEvents(events: LifeEvent[]): LifeEvent[] {
  return [...events].sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return KIND_SORT_ORDER[a.kind] - KIND_SORT_ORDER[b.kind];
  });
}

export function buildLifeTimeline(
  person: Person,
  people: Person[],
  unions: Union[]
): LifeTimelineResult {
  const currentYear = new Date().getFullYear();
  const peopleById = new Map(people.map((p) => [p.id, p]));
  const birthYear = person.birthYear ?? extractYearFromText(person.birthDateText);
  const birthApprox = isApproximateDate(person.birthDateText);
  const deathYear = !person.isLiving
    ? person.deathYear ?? extractYearFromText(person.deathDateText)
    : undefined;

  // Borne de fin utilisée pour filtrer les événements survenus de son vivant
  const lifeEndYear = person.isLiving
    ? currentYear
    : deathYear ?? (birthYear !== undefined ? Math.min(currentYear, birthYear + 85) : undefined);

  const personalEvents: LifeEvent[] = [];
  const allRelevantPlaces: string[] = [];
  if (person.birthPlace) allRelevantPlaces.push(person.birthPlace);
  if (person.deathPlace) allRelevantPlaces.push(person.deathPlace);

  // Collecter parents, conjoints et enfants
  const parents: Person[] = [];
  const spouseUnions: { union: Union; partner?: Person }[] = [];
  const children: Person[] = [];
  const seenParents = new Set<string>();
  const seenChildren = new Set<string>();

  for (const union of unions) {
    if (union.childrenIds.includes(person.id)) {
      for (const pid of [union.partner1Id, union.partner2Id]) {
        if (pid && !seenParents.has(pid)) {
          seenParents.add(pid);
          const parent = peopleById.get(pid);
          if (parent) parents.push(parent);
        }
      }
    }

    const isP1 = union.partner1Id === person.id;
    const isP2 = union.partner2Id === person.id;
    if (isP1 || isP2) {
      const otherId = isP1 ? union.partner2Id : union.partner1Id;
      const partner = otherId ? peopleById.get(otherId) : undefined;
      spouseUnions.push({ union, partner });
      if (union.startPlace) allRelevantPlaces.push(union.startPlace);
      if (partner?.birthPlace) allRelevantPlaces.push(partner.birthPlace);
      if (partner?.deathPlace) allRelevantPlaces.push(partner.deathPlace);

      for (const cid of union.childrenIds) {
        if (seenChildren.has(cid)) continue;
        seenChildren.add(cid);
        const child = peopleById.get(cid);
        if (child) {
          children.push(child);
          if (child.birthPlace) allRelevantPlaces.push(child.birthPlace);
        }
      }
    }
  }

  // Naissance de la personne
  if (birthYear !== undefined) {
    personalEvents.push({
      id: `birth-${person.id}`,
      year: birthYear,
      dateText: person.birthDateText,
      ageAtEvent: 0,
      ageLabel: '0 an',
      kind: 'birth',
      title: 'Naissance',
      subtitle: person.birthPlace,
      isApproximate: birthApprox,
    });
  }

  // Naissance des frères et sœurs plus jeunes survenue de son vivant
  if (birthYear !== undefined) {
    const siblings = getSiblingsOf(person.id, unions);
    for (const { siblingId } of siblings) {
      const sib = peopleById.get(siblingId);
      if (!sib) continue;
      const sy = sib.birthYear ?? extractYearFromText(sib.birthDateText);
      if (sy === undefined || sy <= birthYear) continue;
      if (lifeEndYear !== undefined && sy > lifeEndYear) continue;
      const approx = birthApprox || isApproximateDate(sib.birthDateText);
      const sibLabel =
        sib.gender === 'F'
          ? 'sa sœur'
          : sib.gender === 'M'
            ? 'son frère'
            : 'un·e frère/sœur';
      personalEvents.push({
        id: `sib-birth-${sib.id}`,
        year: sy,
        dateText: sib.birthDateText,
        ageAtEvent: sy - birthYear,
        ageLabel: formatAgeLabel(sy, birthYear, approx),
        kind: 'sibling_birth',
        title: `Naissance de ${sibLabel}`,
        subtitle: sib.birthPlace,
        relatedPersonId: sib.id,
        relatedPersonName: shortName(sib),
        isApproximate: approx,
      });
    }
  }

  // Unions datées
  for (const { union, partner } of spouseUnions) {
    const uy = union.startYear ?? extractYearFromText(union.startDateText);
    if (uy === undefined) continue;
    const approx = birthApprox || isApproximateDate(union.startDateText);
    personalEvents.push({
      id: `union-${union.id}`,
      year: uy,
      dateText: union.startDateText,
      ageAtEvent: birthYear !== undefined ? uy - birthYear : undefined,
      ageLabel: formatAgeLabel(uy, birthYear, approx),
      kind: 'union',
      title: `${formatUnionType(union.unionType)}`,
      subtitle: union.startPlace,
      relatedPersonId: partner?.id,
      relatedPersonName: partner ? shortName(partner) : undefined,
      isApproximate: approx,
    });
  }

  // Naissances des enfants
  for (const child of children) {
    const cy = child.birthYear ?? extractYearFromText(child.birthDateText);
    if (cy === undefined) continue;
    const approx = birthApprox || isApproximateDate(child.birthDateText);
    const childWord =
      child.gender === 'F'
        ? 'sa fille'
        : child.gender === 'M'
          ? 'son fils'
          : 'son enfant';
    personalEvents.push({
      id: `child-birth-${child.id}`,
      year: cy,
      dateText: child.birthDateText,
      ageAtEvent: birthYear !== undefined ? cy - birthYear : undefined,
      ageLabel: formatAgeLabel(cy, birthYear, approx),
      kind: 'child_birth',
      title: `Naissance de ${childWord}`,
      subtitle: child.birthPlace,
      relatedPersonId: child.id,
      relatedPersonName: shortName(child),
      isApproximate: approx,
    });
  }

  // Décès des parents et conjoint(s) survenus pendant sa vie
  if (birthYear !== undefined) {
    for (const parent of parents) {
      if (parent.isLiving) continue;
      const py = parent.deathYear ?? extractYearFromText(parent.deathDateText);
      if (py === undefined || py < birthYear) continue;
      if (lifeEndYear !== undefined && py > lifeEndYear) continue;
      const approx = birthApprox || isApproximateDate(parent.deathDateText);
      const pWord =
        parent.gender === 'F' ? 'sa mère' : parent.gender === 'M' ? 'son père' : 'son parent';
      personalEvents.push({
        id: `parent-death-${parent.id}`,
        year: py,
        dateText: parent.deathDateText,
        ageAtEvent: py - birthYear,
        ageLabel: formatAgeLabel(py, birthYear, approx),
        kind: 'relative_death',
        title: `Décès de ${pWord}`,
        subtitle: parent.deathPlace,
        relatedPersonId: parent.id,
        relatedPersonName: shortName(parent),
        isApproximate: approx,
      });
    }

    for (const { partner } of spouseUnions) {
      if (!partner || partner.isLiving) continue;
      const spY = partner.deathYear ?? extractYearFromText(partner.deathDateText);
      if (spY === undefined || spY < birthYear) continue;
      if (deathYear !== undefined && spY >= deathYear) continue;
      if (lifeEndYear !== undefined && spY > lifeEndYear) continue;
      const approx = birthApprox || isApproximateDate(partner.deathDateText);
      const sWord =
        partner.gender === 'F'
          ? 'son épouse / conjointe'
          : partner.gender === 'M'
            ? 'son époux / conjoint'
            : 'son conjoint';
      personalEvents.push({
        id: `spouse-death-${partner.id}`,
        year: spY,
        dateText: partner.deathDateText,
        ageAtEvent: spY - birthYear,
        ageLabel: formatAgeLabel(spY, birthYear, approx),
        kind: 'relative_death',
        title: `Décès de ${sWord}`,
        subtitle: partner.deathPlace,
        relatedPersonId: partner.id,
        relatedPersonName: shortName(partner),
        isApproximate: approx,
      });
    }
  }

  // Décès de la personne
  if (!person.isLiving && deathYear !== undefined) {
    const approx = birthApprox || isApproximateDate(person.deathDateText);
    personalEvents.push({
      id: `death-${person.id}`,
      year: deathYear,
      dateText: person.deathDateText,
      ageAtEvent: birthYear !== undefined ? deathYear - birthYear : undefined,
      ageLabel: formatAgeLabel(deathYear, birthYear, approx),
      kind: 'death',
      title: 'Décès',
      subtitle: person.deathPlace,
      isApproximate: approx,
    });
  }

  // Repères historiques pertinents
  const hasUsContext = allRelevantPlaces.some((pl) => isUsPlace(pl));
  const hasAlsaceMoselleContext = allRelevantPlaces.some((pl) => isAlsaceMosellePlace(pl));
  const historicalEvents: LifeEvent[] = [];

  if (birthYear !== undefined) {
    const histEnd = person.isLiving ? currentYear : deathYear ?? currentYear;
    const candidates = HISTORICAL_MILESTONES.filter((m) => {
      if (m.scope === 'us' && !hasUsContext) return false;
      if (m.scope === 'alsace_moselle' && !hasAlsaceMoselleContext) return false;
      const mEnd = m.endYear ?? m.startYear;
      return m.startYear <= histEnd && mEnd >= birthYear;
    });

    // Garder jusqu'à 8 jalons clés, en priorisant les plus importants & géographiquement ciblés
    const ranked = [...candidates].sort((a, b) => {
      const scopeBonusA = a.scope === 'us' || a.scope === 'alsace_moselle' ? 0.5 : 0;
      const scopeBonusB = b.scope === 'us' || b.scope === 'alsace_moselle' ? 0.5 : 0;
      const scoreDiff = b.priority + scopeBonusB - (a.priority + scopeBonusA);
      if (scoreDiff !== 0) return scoreDiff;
      return a.startYear - b.startYear;
    });

    const selected = ranked.slice(0, 8).sort((a, b) => a.startYear - b.startYear);

    for (const m of selected) {
      const effectiveStart = Math.max(m.startYear, birthYear);
      const effectiveEnd = Math.min(m.endYear ?? m.startYear, histEnd);
      const startAge = Math.max(0, effectiveStart - birthYear);
      const endAge = Math.max(0, effectiveEnd - birthYear);
      const ageLabel =
        m.endYear && endAge > startAge
          ? `${birthApprox ? '~' : ''}${startAge}–${endAge} ans`
          : formatAgeLabel(effectiveStart, birthYear, birthApprox);

      historicalEvents.push({
        id: `hist-${m.id}`,
        year: m.startYear,
        ageAtEvent: startAge,
        ageLabel,
        kind: 'historical',
        title: m.title,
        subtitle: m.subtitle,
        isApproximate: birthApprox,
      });
    }
  }

  const sortedPersonal = sortEvents(personalEvents);
  const sortedHistorical = sortEvents(historicalEvents);
  const combinedEvents = sortEvents([...sortedPersonal, ...sortedHistorical]);

  // Contemporains dans l'arbre (« Qui a-t-il / elle pu connaître ? »)
  const contemporaries: ContemporaryEntry[] = [];
  const nearGenFallback: ContemporaryEntry[] = [];
  const missedGrandparents: MissedAncestorEntry[] = [];

  const personRealEnd = person.isLiving ? currentYear : deathYear;
  if (birthYear !== undefined && personRealEnd !== undefined) {
    for (const other of people) {
      if (other.id === person.id) continue;
      const otherBirth = other.birthYear ?? extractYearFromText(other.birthDateText);
      const otherEnd = other.isLiving
        ? currentYear
        : other.deathYear ?? extractYearFromText(other.deathDateText);
      if (otherBirth === undefined || otherEnd === undefined) continue;

      const rel = computeRelationship(person.id, other.id, people, unions);
      if (!rel) continue;
      const genGap = Math.abs(rel.generationsDiff);

      const overlapStart = Math.max(birthYear, otherBirth);
      const overlapEnd = Math.min(personRealEnd, otherEnd);

      if (overlapStart <= overlapEnd) {
        const sharedYears = overlapEnd - overlapStart;
        const entry: ContemporaryEntry = {
          person: other,
          relationLabel: rel.label,
          sharedYears,
          overlapStart,
          overlapEnd,
          generationGap: genGap,
        };
        if (genGap >= 2) {
          contemporaries.push(entry);
        } else if (genGap === 1 && !rel.isDirectLineage && rel.distance <= 2 && sharedYears >= 1) {
          nearGenFallback.push(entry);
        }
      } else if (
        genGap >= 2 &&
        rel.generationsDiff <= -2 &&
        rel.isDirectLineage &&
        otherEnd < birthYear &&
        birthYear - otherEnd <= 15
      ) {
        missedGrandparents.push({
          person: other,
          relationLabel: rel.label,
          yearsBeforeBirth: birthYear - otherEnd,
        });
      }
    }
  }

  const finalContemporaries = (contemporaries.length > 0 ? contemporaries : nearGenFallback)
    .sort((a, b) => {
      if (b.generationGap !== a.generationGap) return b.generationGap - a.generationGap;
      return b.sharedYears - a.sharedYears;
    })
    .slice(0, 10);

  missedGrandparents.sort((a, b) => a.yearsBeforeBirth - b.yearsBeforeBirth);

  return {
    personalEvents: sortedPersonal,
    historicalEvents: sortedHistorical,
    combinedEvents,
    hasUsContext,
    contemporaries: finalContemporaries,
    missedGrandparents: missedGrandparents.slice(0, 4),
  };
}
