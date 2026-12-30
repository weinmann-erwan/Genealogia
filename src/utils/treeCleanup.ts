import type { GenealogyData, MediaItem, Person, Union, UnionType } from '../types/genealogy';
import { getDisplayName, normalizeForSearch } from './formatters';
import { applyDeletePerson, sanitizeGenealogyData } from './genealogyGraph';
import { isEmptyUnknownPerson, isUnknownNameToken } from './treeLayout';

export interface DuplicatePair {
  id: string;
  personA: Person;
  personB: Person;
  recommendedKeepId: string;
  isCertain: boolean;
  reason: string;
  scoreA: { fields: number; links: number; media: number };
  scoreB: { fields: number; links: number; media: number };
}

export interface StaleLivingIssue {
  person: Person;
  reason: string;
}

export interface DateAnomalyIssue {
  person: Person;
  reason: string;
}

export interface UselessUnknownIssue {
  person: Person;
  linksCount: number;
}

export interface TreeHealthReport {
  duplicates: DuplicatePair[];
  certainDuplicatesCount: number;
  staleLiving: StaleLivingIssue[];
  dateAnomalies: DateAnomalyIssue[];
  uselessUnknowns: UselessUnknownIssue[];
  totalIssuesCount: number;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

function isFirstNameClose(a: string, b: string): { exact: boolean; close: boolean } {
  if (!a || !b) return { exact: false, close: false };
  if (isUnknownNameToken(a) || isUnknownNameToken(b)) return { exact: false, close: false };
  if (a === b) return { exact: true, close: true };
  const dist = levenshtein(a, b);
  const maxLen = Math.max(a.length, b.length);
  const close = (maxLen >= 4 && dist <= 1) || (maxLen >= 7 && dist <= 2);
  return { exact: false, close };
}

function surnameSet(person: Person): Set<string> {
  const set = new Set<string>();
  const last = normalizeForSearch(person.lastName);
  if (last && !isUnknownNameToken(last)) set.add(last);
  if (person.maidenName) {
    const maiden = normalizeForSearch(person.maidenName);
    if (maiden && !isUnknownNameToken(maiden)) set.add(maiden);
  }
  return set;
}

function countFilledFields(person: Person): number {
  let count = 0;
  if (!isUnknownNameToken(person.firstName)) count += 1;
  if (person.middleNames?.trim()) count += 1;
  if (!isUnknownNameToken(person.lastName)) count += 1;
  if (person.maidenName?.trim()) count += 1;
  if (person.gender !== 'U') count += 1;
  if (person.birthDateText?.trim()) count += 1;
  if (person.birthYear !== undefined) count += 1;
  if (person.birthPlace?.trim()) count += 1;
  if (person.birthLat !== undefined && person.birthLng !== undefined) count += 1;
  if (person.deathDateText?.trim()) count += 1;
  if (person.deathYear !== undefined) count += 1;
  if (person.deathPlace?.trim()) count += 1;
  if (person.occupation?.trim()) count += 1;
  if (person.bio?.trim()) count += 1;
  if (person.aiStory?.trim()) count += 1;
  if (person.avatarPath?.trim() || person.avatarUrl?.trim()) count += 1;
  return count;
}

function buildLinksCountMap(data: GenealogyData): Map<string, number> {
  const map = new Map<string, number>();
  const existingIds = new Set(data.people.map((p) => p.id));
  const bump = (id: string) => map.set(id, (map.get(id) ?? 0) + 1);

  for (const union of data.unions) {
    if (union.partner1Id && existingIds.has(union.partner1Id)) bump(union.partner1Id);
    if (union.partner2Id && existingIds.has(union.partner2Id)) bump(union.partner2Id);
    for (const childId of union.childrenIds) {
      if (existingIds.has(childId)) bump(childId);
    }
  }
  return map;
}

function getParentPairKeys(personId: string, unions: Union[]): Set<string> {
  const keys = new Set<string>();
  for (const union of unions) {
    if (!union.childrenIds.includes(personId)) continue;
    const pair = [union.partner1Id, union.partner2Id].filter((id): id is string => Boolean(id)).sort();
    if (pair.length > 0) keys.add(pair.join('|'));
  }
  return keys;
}

function getSpouseIds(personId: string, unions: Union[]): Set<string> {
  const set = new Set<string>();
  for (const union of unions) {
    if (union.partner1Id === personId && union.partner2Id) set.add(union.partner2Id);
    if (union.partner2Id === personId && union.partner1Id) set.add(union.partner1Id);
  }
  return set;
}

function setsIntersect<T>(a: Set<T>, b: Set<T>): boolean {
  for (const item of a) {
    if (b.has(item)) return true;
  }
  return false;
}

export function analyzeTreeHealth(data: GenealogyData): TreeHealthReport {
  const currentYear = new Date().getFullYear();
  const peopleById = new Map(data.people.map((p) => [p.id, p]));
  const existingIds = new Set(peopleById.keys());
  const linksCountMap = buildLinksCountMap(data);
  const mediaCountMap = new Map<string, number>();
  for (const item of data.media) {
    mediaCountMap.set(item.personId, (mediaCountMap.get(item.personId) ?? 0) + 1);
  }

  // Index des parents / enfants par personne
  const parentIdsByChild = new Map<string, Set<string>>();
  const childIdsByParent = new Map<string, Set<string>>();
  for (const union of data.unions) {
    const parents = [union.partner1Id, union.partner2Id].filter(
      (id): id is string => Boolean(id && existingIds.has(id))
    );
    for (const childId of union.childrenIds) {
      if (!existingIds.has(childId)) continue;
      if (!parentIdsByChild.has(childId)) parentIdsByChild.set(childId, new Set());
      for (const pid of parents) {
        parentIdsByChild.get(childId)!.add(pid);
        if (!childIdsByParent.has(pid)) childIdsByParent.set(pid, new Set());
        childIdsByParent.get(pid)!.add(childId);
      }
    }
  }

  // 1. Détection des doublons
  const parentPairsCache = new Map<string, Set<string>>();
  const spousesCache = new Map<string, Set<string>>();
  for (const p of data.people) {
    parentPairsCache.set(p.id, getParentPairKeys(p.id, data.unions));
    spousesCache.set(p.id, getSpouseIds(p.id, data.unions));
  }

  const duplicates: DuplicatePair[] = [];
  for (let i = 0; i < data.people.length; i += 1) {
    const a = data.people[i];
    const fnA = normalizeForSearch(a.firstName);
    const lnA = normalizeForSearch(a.lastName);
    const sA = surnameSet(a);
    const placeA = normalizeForSearch(a.birthPlace ?? '');

    for (let j = i + 1; j < data.people.length; j += 1) {
      const b = data.people[j];
      const fnB = normalizeForSearch(b.firstName);
      const lnB = normalizeForSearch(b.lastName);

      // Ignore deux fiches totalement inconnues
      if (
        isUnknownNameToken(fnA) &&
        isUnknownNameToken(lnA) &&
        isUnknownNameToken(fnB) &&
        isUnknownNameToken(lnB)
      ) {
        continue;
      }

      const fnMatch = isFirstNameClose(fnA, fnB);
      if (!fnMatch.close) continue;

      const sB = surnameSet(b);
      const shareSurname = setsIntersect(sA, sB);
      const sameLastExact = !isUnknownNameToken(lnA) && lnA === lnB;
      const sameParentPair = setsIntersect(parentPairsCache.get(a.id)!, parentPairsCache.get(b.id)!);
      const shareSpouse = setsIntersect(spousesCache.get(a.id)!, spousesCache.get(b.id)!);
      const placeB = normalizeForSearch(b.birthPlace ?? '');
      const sameBirthPlace = Boolean(placeA && placeB && (placeA === placeB || placeA.includes(placeB) || placeB.includes(placeA)));

      const bothHaveBirthYear = a.birthYear !== undefined && b.birthYear !== undefined;
      const exactBirthYear = bothHaveBirthYear && a.birthYear === b.birthYear;
      const closeBirthYear = bothHaveBirthYear && Math.abs(a.birthYear! - b.birthYear!) <= 2;

      let isMatch = false;
      let isCertain = false;
      let reason = '';

      if (sameLastExact && fnMatch.exact && exactBirthYear) {
        isMatch = true;
        isCertain = true;
        reason = `Nom, prénom et année de naissance identiques (${a.birthYear})`;
      } else if (shareSurname && fnMatch.close && closeBirthYear) {
        isMatch = true;
        reason = exactBirthYear
          ? `Nom et prénom proches, même année (${a.birthYear})`
          : `Nom/prénom similaires, naissances proches (${a.birthYear} / ${b.birthYear})`;
      } else if (sameParentPair && fnMatch.close) {
        isMatch = true;
        if (fnMatch.exact && (!bothHaveBirthYear || exactBirthYear)) {
          isCertain = bothHaveBirthYear;
          reason = 'Mêmes parents et même prénom';
        } else {
          reason = 'Mêmes parents et prénoms très proches';
        }
      } else if (sameLastExact && fnMatch.exact && !bothHaveBirthYear && (sameBirthPlace || shareSpouse)) {
        isMatch = true;
        reason = sameBirthPlace
          ? 'Même nom, prénom et lieu de naissance'
          : 'Même nom, prénom et conjoint en commun';
      }

      if (!isMatch) continue;

      const scoreA = {
        fields: countFilledFields(a),
        links: linksCountMap.get(a.id) ?? 0,
        media: mediaCountMap.get(a.id) ?? 0,
      };
      const scoreB = {
        fields: countFilledFields(b),
        links: linksCountMap.get(b.id) ?? 0,
        media: mediaCountMap.get(b.id) ?? 0,
      };
      const weightA = scoreA.fields * 2 + scoreA.links * 3 + scoreA.media * 4;
      const weightB = scoreB.fields * 2 + scoreB.links * 3 + scoreB.media * 4;
      const recommendedKeepId = weightA >= weightB ? a.id : b.id;

      duplicates.push({
        id: `${a.id}__${b.id}`,
        personA: a,
        personB: b,
        recommendedKeepId,
        isCertain,
        reason,
        scoreA,
        scoreB,
      });
    }
  }

  duplicates.sort((a, b) => Number(b.isCertain) - Number(a.isCertain));

  // 2. Statuts « En vie » incohérents
  const staleLiving: StaleLivingIssue[] = [];
  for (const person of data.people) {
    if (!person.isLiving) continue;

    if (person.birthYear !== undefined && person.birthYear <= currentYear - 105) {
      staleLiving.push({
        person,
        reason: `Né·e en ${person.birthYear} (${currentYear - person.birthYear} ans)`,
      });
      continue;
    }

    const childIds = childIdsByParent.get(person.id);
    if (childIds) {
      let oldestChildYear: number | undefined;
      for (const cid of childIds) {
        const child = peopleById.get(cid);
        if (child?.birthYear !== undefined && child.birthYear <= currentYear - 85) {
          oldestChildYear =
            oldestChildYear === undefined
              ? child.birthYear
              : Math.min(oldestChildYear, child.birthYear);
        }
      }
      if (oldestChildYear !== undefined) {
        staleLiving.push({
          person,
          reason: `Parent d'un enfant né en ${oldestChildYear}`,
        });
      }
    }
  }
  staleLiving.sort((a, b) => (a.person.birthYear ?? 9999) - (b.person.birthYear ?? 9999));

  // 3. Dates impossibles
  const dateAnomalies: DateAnomalyIssue[] = [];
  const seenAnomalyKey = new Set<string>();
  const pushAnomaly = (person: Person, reason: string) => {
    const key = `${person.id}:${reason}`;
    if (seenAnomalyKey.has(key)) return;
    seenAnomalyKey.add(key);
    dateAnomalies.push({ person, reason });
  };

  for (const person of data.people) {
    if (person.birthYear !== undefined && person.deathYear !== undefined) {
      if (person.deathYear < person.birthYear) {
        pushAnomaly(
          person,
          `Décès (${person.deathYear}) antérieur à la naissance (${person.birthYear})`
        );
      } else if (person.deathYear - person.birthYear > 115) {
        pushAnomaly(
          person,
          `Écart improbable entre naissance (${person.birthYear}) et décès (${person.deathYear})`
        );
      }
    }

    if (person.birthYear !== undefined) {
      const childIds = childIdsByParent.get(person.id);
      if (childIds) {
        for (const cid of childIds) {
          const child = peopleById.get(cid);
          if (child?.birthYear === undefined) continue;
          const ageAtBirth = child.birthYear - person.birthYear;
          if (ageAtBirth < 12) {
            pushAnomaly(
              person,
              `Écart d'âge impossible avec ${getDisplayName(child, false)} (${ageAtBirth} ans à sa naissance)`
            );
          }
        }
      }
    }
  }

  // 4. Fiches « Inconnu » inutiles (pas de dates/médias et pas un pont parent↔enfant)
  const uselessUnknowns: UselessUnknownIssue[] = [];
  for (const person of data.people) {
    if (!isEmptyUnknownPerson(person, mediaCountMap)) continue;
    const hasParent = (parentIdsByChild.get(person.id)?.size ?? 0) > 0;
    const hasChild = (childIdsByParent.get(person.id)?.size ?? 0) > 0;
    if (hasParent && hasChild) continue;
    uselessUnknowns.push({
      person,
      linksCount: linksCountMap.get(person.id) ?? 0,
    });
  }

  const certainDuplicatesCount = duplicates.filter((d) => d.isCertain).length;
  const totalIssuesCount =
    duplicates.length + staleLiving.length + dateAnomalies.length + uselessUnknowns.length;

  return {
    duplicates,
    certainDuplicatesCount,
    staleLiving,
    dateAnomalies,
    uselessUnknowns,
    totalIssuesCount,
  };
}

const UNION_TYPE_RANK: Record<UnionType, number> = {
  marriage: 5,
  pacs: 4,
  divorced: 3,
  partnership: 2,
  unknown: 1,
};

function mergeText(primary?: string, fallback?: string): string | undefined {
  const a = primary?.trim();
  const b = fallback?.trim();
  if (a) return a;
  if (b) return b;
  return undefined;
}

export function applyMergePersons(
  data: GenealogyData,
  keepId: string,
  removeId: string
): GenealogyData {
  if (keepId === removeId) return data;
  const keep = data.people.find((p) => p.id === keepId);
  const remove = data.people.find((p) => p.id === removeId);
  if (!keep || !remove) return data;

  const mergedBio =
    keep.bio?.trim() && remove.bio?.trim() && keep.bio.trim() !== remove.bio.trim()
      ? `${keep.bio.trim()}\n\n---\n\n${remove.bio.trim()}`
      : mergeText(keep.bio, remove.bio);

  const isLiving = keep.isLiving && remove.isLiving;

  const mergedPerson: Person = {
    ...keep,
    firstName: !isUnknownNameToken(keep.firstName) ? keep.firstName : remove.firstName,
    middleNames: mergeText(keep.middleNames, remove.middleNames),
    lastName: !isUnknownNameToken(keep.lastName) ? keep.lastName : remove.lastName,
    maidenName: mergeText(keep.maidenName, remove.maidenName),
    gender: keep.gender !== 'U' ? keep.gender : remove.gender,
    birthDateText: mergeText(keep.birthDateText, remove.birthDateText),
    birthYear: keep.birthYear ?? remove.birthYear,
    birthPlace: mergeText(keep.birthPlace, remove.birthPlace),
    birthLat: keep.birthLat ?? remove.birthLat,
    birthLng: keep.birthLng ?? remove.birthLng,
    deathDateText: isLiving ? undefined : mergeText(keep.deathDateText, remove.deathDateText),
    deathYear: isLiving ? undefined : keep.deathYear ?? remove.deathYear,
    deathPlace: isLiving ? undefined : mergeText(keep.deathPlace, remove.deathPlace),
    isLiving,
    occupation: mergeText(keep.occupation, remove.occupation),
    bio: mergedBio,
    aiStory: mergeText(keep.aiStory, remove.aiStory),
    avatarPath: mergeText(keep.avatarPath, remove.avatarPath),
    avatarUrl: mergeText(keep.avatarUrl, remove.avatarUrl),
  };

  const people = data.people
    .filter((p) => p.id !== removeId)
    .map((p) => (p.id === keepId ? mergedPerson : p));

  // Réécrit les unions en remplaçant removeId par keepId puis déduplique les paires identiques
  const unionsByPartnerKey = new Map<string, Union>();
  const unmergedUnions: Union[] = [];

  for (const union of data.unions) {
    let p1 = union.partner1Id === removeId ? keepId : union.partner1Id;
    let p2 = union.partner2Id === removeId ? keepId : union.partner2Id;
    if (p1 && p2 && p1 === p2) {
      p2 = undefined;
    }

    const remappedChildren = Array.from(
      new Set(
        union.childrenIds
          .map((cid) => (cid === removeId ? keepId : cid))
          .filter((cid) => cid !== p1 && cid !== p2)
      )
    );

    const candidate: Union = {
      ...union,
      partner1Id: p1,
      partner2Id: p2,
      childrenIds: remappedChildren,
    };

    if (p1 && p2) {
      const key = [p1, p2].sort().join('|');
      const existing = unionsByPartnerKey.get(key);
      if (!existing) {
        unionsByPartnerKey.set(key, candidate);
      } else {
        const mergedType =
          UNION_TYPE_RANK[candidate.unionType] > UNION_TYPE_RANK[existing.unionType]
            ? candidate.unionType
            : existing.unionType;
        unionsByPartnerKey.set(key, {
          ...existing,
          unionType: mergedType,
          startDateText: mergeText(existing.startDateText, candidate.startDateText),
          startYear: existing.startYear ?? candidate.startYear,
          startPlace: mergeText(existing.startPlace, candidate.startPlace),
          endDateText: mergeText(existing.endDateText, candidate.endDateText),
          childrenIds: Array.from(new Set([...existing.childrenIds, ...candidate.childrenIds])),
        });
      }
    } else if (p1 || p2) {
      const soloId = (p1 ?? p2)!;
      const key = `solo:${soloId}`;
      // Ne fusionne les unions monoparentales que si elles n'ont pas de date/lieu distinct
      if (!candidate.startDateText && !candidate.startPlace) {
        const existing = unionsByPartnerKey.get(key);
        if (!existing) {
          unionsByPartnerKey.set(key, candidate);
        } else {
          unionsByPartnerKey.set(key, {
            ...existing,
            childrenIds: Array.from(new Set([...existing.childrenIds, ...candidate.childrenIds])),
          });
        }
      } else {
        unmergedUnions.push(candidate);
      }
    } else {
      unmergedUnions.push(candidate);
    }
  }

  const unions = [...unionsByPartnerKey.values(), ...unmergedUnions];

  // Transfère tous les médias vers keepId sans doublon exact
  const seenMediaKeys = new Set<string>();
  const media: MediaItem[] = [];
  for (const item of data.media) {
    const nextPersonId = item.personId === removeId ? keepId : item.personId;
    const dedupKey = `${nextPersonId}|${normalizeForSearch(item.title)}|${normalizeForSearch(item.archiveRef ?? '')}`;
    if (seenMediaKeys.has(dedupKey)) continue;
    seenMediaKeys.add(dedupKey);
    media.push({ ...item, personId: nextPersonId });
  }

  return sanitizeGenealogyData({
    ...data,
    people,
    unions,
    media,
  });
}

export function applyMergeAllCertainDuplicates(data: GenealogyData): {
  data: GenealogyData;
  mergedCount: number;
  idRemap: Map<string, string>;
} {
  let current = data;
  let mergedCount = 0;
  const idRemap = new Map<string, string>();
  const maxIterations = 200;

  for (let i = 0; i < maxIterations; i += 1) {
    const report = analyzeTreeHealth(current);
    const certain = report.duplicates.find((d) => d.isCertain);
    if (!certain) break;

    const keepId = certain.recommendedKeepId;
    const removeId = keepId === certain.personA.id ? certain.personB.id : certain.personA.id;
    current = applyMergePersons(current, keepId, removeId);
    idRemap.set(removeId, keepId);
    // Met à jour les chaînes éventuelles A -> B -> C
    for (const [k, v] of idRemap.entries()) {
      if (v === removeId) idRemap.set(k, keepId);
    }
    mergedCount += 1;
  }

  return { data: current, mergedCount, idRemap };
}

export function applyMarkAncestorsDeceased(
  data: GenealogyData,
  personIds: string[]
): GenealogyData {
  const idSet = new Set(personIds);
  if (idSet.size === 0) return data;

  return {
    ...data,
    people: data.people.map((person) =>
      idSet.has(person.id) ? { ...person, isLiving: false } : person
    ),
  };
}

export function applyDeleteUselessUnknowns(
  data: GenealogyData,
  personIds: string[]
): GenealogyData {
  let current = data;
  for (const id of personIds) {
    if (current.people.some((p) => p.id === id)) {
      current = applyDeletePerson(current, id);
    }
  }
  return current;
}
