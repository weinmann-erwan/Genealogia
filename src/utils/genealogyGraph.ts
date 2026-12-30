import type {
  CreateMemberPayload,
  CreateRelativePayload,
  DeletionImpact,
  GenealogyData,
  LinkRelativePayload,
  MediaItem,
  Person,
  RelativeKind,
  Union,
  UnionType,
} from '../types/genealogy';
import { extractYearFromText, generateId, isValidUuid } from './formatters';

export const VALID_UNION_TYPES: UnionType[] = [
  'marriage',
  'pacs',
  'partnership',
  'divorced',
  'unknown',
];

export function cloneGenealogyData(data: GenealogyData): GenealogyData {
  return {
    version: data.version,
    exportedAt: data.exportedAt,
    people: data.people.map((person) => ({ ...person })),
    unions: data.unions.map((union) => ({
      ...union,
      childrenIds: [...union.childrenIds],
    })),
    media: data.media.map((item) => ({ ...item })),
  };
}

function normalizePersonFields(person: Person): Person {
  return {
    ...person,
    firstName: person.firstName.trim(),
    middleNames: person.middleNames?.trim() || undefined,
    lastName: person.lastName.trim(),
    maidenName: person.maidenName?.trim() || undefined,
    birthDateText: person.birthDateText?.trim() || undefined,
    birthYear: person.birthYear ?? extractYearFromText(person.birthDateText),
    birthPlace: person.birthPlace?.trim() || undefined,
    birthLat: typeof person.birthLat === 'number' && Number.isFinite(person.birthLat) ? person.birthLat : undefined,
    birthLng: typeof person.birthLng === 'number' && Number.isFinite(person.birthLng) ? person.birthLng : undefined,
    deathDateText: person.isLiving ? undefined : person.deathDateText?.trim() || undefined,
    deathYear: person.isLiving
      ? undefined
      : person.deathYear ?? extractYearFromText(person.deathDateText),
    deathPlace: person.isLiving ? undefined : person.deathPlace?.trim() || undefined,
    occupation: person.occupation?.trim() || undefined,
    bio: person.bio?.trim() || undefined,
    aiStory: person.aiStory?.trim() || undefined,
    avatarPath: person.avatarPath?.trim() || undefined,
    avatarUrl: person.avatarUrl?.trim() || undefined,
  };
}

export function sanitizeGenealogyData(data: GenealogyData): GenealogyData {
  const personIds = new Set(data.people.map((p) => p.id));

  const people: Person[] = data.people.map(normalizePersonFields);

  const unions: Union[] = data.unions
    .map((union) => {
      const partner1Id =
        union.partner1Id && personIds.has(union.partner1Id) ? union.partner1Id : undefined;
      const partner2Id =
        union.partner2Id && personIds.has(union.partner2Id) && union.partner2Id !== partner1Id
          ? union.partner2Id
          : undefined;
      const childrenIds = Array.from(
        new Set(union.childrenIds.filter((childId) => personIds.has(childId)))
      );

      return {
        ...union,
        partner1Id,
        partner2Id,
        unionType: VALID_UNION_TYPES.includes(union.unionType) ? union.unionType : 'unknown',
        startDateText: union.startDateText?.trim() || undefined,
        startYear: union.startYear ?? extractYearFromText(union.startDateText),
        startPlace: union.startPlace?.trim() || undefined,
        endDateText: union.endDateText?.trim() || undefined,
        childrenIds,
      };
    })
    .filter((union) => {
      const hasPartner = Boolean(union.partner1Id || union.partner2Id);
      const hasBothPartners = Boolean(union.partner1Id && union.partner2Id);
      return (
        hasBothPartners ||
        (hasPartner && union.childrenIds.length >= 1) ||
        (!hasPartner && union.childrenIds.length >= 2)
      );
    });

  const media: MediaItem[] = data.media
    .filter((item) => personIds.has(item.personId))
    .map((item) => ({
      ...item,
      title: item.title.trim(),
      category: item.category || undefined,
      summary: item.summary?.trim() || undefined,
      filePath: item.filePath?.trim() || undefined,
      externalUrl: item.externalUrl?.trim() || undefined,
      url: item.url?.trim() || undefined,
      dateText: item.dateText?.trim() || undefined,
      eventYear:
        typeof item.eventYear === 'number' && Number.isFinite(item.eventYear)
          ? item.eventYear
          : extractYearFromText(item.dateText),
      place: item.place?.trim() || undefined,
      archiveRef: item.archiveRef?.trim() || undefined,
      transcription: item.transcription?.trim() || undefined,
      translation: item.translation?.trim() || undefined,
    }));

  return {
    version: data.version || 2,
    exportedAt: data.exportedAt,
    people,
    unions,
    media,
  };
}

/**
 * Convertit tous les IDs non-UUID (ex. `p-roland`, `u-parents`, `m-roland-deces`)
 * vers des UUID v4 valides en préservant intégralement les relations.
 */
export function remapDataToUuids(data: GenealogyData): GenealogyData {
  const personIdMap = new Map<string, string>();
  const unionIdMap = new Map<string, string>();

  const people: Person[] = data.people.map((person) => {
    const newId = isValidUuid(person.id) ? person.id : generateId();
    personIdMap.set(person.id, newId);
    return { ...person, id: newId };
  });

  const unions: Union[] = data.unions.map((union) => {
    const newId = isValidUuid(union.id) ? union.id : generateId();
    unionIdMap.set(union.id, newId);
    return {
      ...union,
      id: newId,
      partner1Id: union.partner1Id ? personIdMap.get(union.partner1Id) ?? union.partner1Id : undefined,
      partner2Id: union.partner2Id ? personIdMap.get(union.partner2Id) ?? union.partner2Id : undefined,
      childrenIds: union.childrenIds.map((childId) => personIdMap.get(childId) ?? childId),
    };
  });

  const media: MediaItem[] = data.media.map((item) => ({
    ...item,
    id: isValidUuid(item.id) ? item.id : generateId(),
    personId: personIdMap.get(item.personId) ?? item.personId,
  }));

  return sanitizeGenealogyData({
    version: data.version || 2,
    exportedAt: data.exportedAt,
    people,
    unions,
    media,
  });
}

/**
 * Retourne la liste des chemins Storage (`avatarPath` / `filePath`) qui étaient référencés
 * dans `previous` et ne le sont plus dans `next`.
 */
export function getRemovedStoragePaths(
  previous: GenealogyData,
  next: GenealogyData
): string[] {
  const prevPaths = new Set<string>();
  const nextPaths = new Set<string>();

  for (const p of previous.people) {
    if (p.avatarPath) prevPaths.add(p.avatarPath);
  }
  for (const m of previous.media) {
    if (m.filePath) prevPaths.add(m.filePath);
  }

  for (const p of next.people) {
    if (p.avatarPath) nextPaths.add(p.avatarPath);
  }
  for (const m of next.media) {
    if (m.filePath) nextPaths.add(m.filePath);
  }

  const removed: string[] = [];
  for (const path of prevPaths) {
    if (!nextPaths.has(path)) {
      removed.push(path);
    }
  }
  return removed;
}

export function getAncestorIds(personId: string, unions: Union[]): Set<string> {
  const ancestors = new Set<string>();
  const queue: string[] = [personId];
  const visited = new Set<string>([personId]);

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    for (const union of unions) {
      if (!union.childrenIds.includes(currentId)) continue;
      for (const parentId of [union.partner1Id, union.partner2Id]) {
        if (parentId && !visited.has(parentId)) {
          visited.add(parentId);
          ancestors.add(parentId);
          queue.push(parentId);
        }
      }
    }
  }
  return ancestors;
}

export function getDescendantIds(personId: string, unions: Union[]): Set<string> {
  const descendants = new Set<string>();
  const queue: string[] = [personId];
  const visited = new Set<string>([personId]);

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    for (const union of unions) {
      if (union.partner1Id !== currentId && union.partner2Id !== currentId) continue;
      for (const childId of union.childrenIds) {
        if (!visited.has(childId)) {
          visited.add(childId);
          descendants.add(childId);
          queue.push(childId);
        }
      }
    }
  }
  return descendants;
}

export function getSiblingsOf(
  personId: string,
  unions: Union[]
): { siblingId: string; union: Union }[] {
  const seen = new Set<string>();
  const result: { siblingId: string; union: Union }[] = [];

  for (const union of unions) {
    if (!union.childrenIds.includes(personId)) continue;
    for (const childId of union.childrenIds) {
      if (childId === personId || seen.has(childId)) continue;
      seen.add(childId);
      result.push({ siblingId: childId, union });
    }
  }
  return result;
}

export function validateRelationLink(
  data: GenealogyData,
  params: {
    sourcePersonId: string;
    targetPersonId: string;
    kind: RelativeKind;
    targetUnionId?: string;
  }
): string | null {
  const { sourcePersonId, targetPersonId, kind, targetUnionId } = params;
  const peopleIds = new Set(data.people.map((p) => p.id));

  if (!peopleIds.has(sourcePersonId) || !peopleIds.has(targetPersonId)) {
    return 'Membre introuvable dans l’arbre.';
  }

  if (sourcePersonId === targetPersonId) {
    return 'Une personne ne peut pas être liée à elle-même.';
  }

  const sourceAncestors = getAncestorIds(sourcePersonId, data.unions);
  const sourceDescendants = getDescendantIds(sourcePersonId, data.unions);

  if (kind === 'parent') {
    const alreadyParent = data.unions.some(
      (u) =>
        u.childrenIds.includes(sourcePersonId) &&
        (u.partner1Id === targetPersonId || u.partner2Id === targetPersonId)
    );
    if (alreadyParent) {
      return 'Cette personne est déjà renseignée comme parent.';
    }
    if (sourceDescendants.has(targetPersonId)) {
      return 'Lien impossible : ce membre est déjà un descendant, cela créerait une boucle généalogique.';
    }
    const openUnion = data.unions.find(
      (u) => u.childrenIds.includes(sourcePersonId) && (!u.partner1Id || !u.partner2Id)
    );
    if (openUnion) {
      const targetDescendants = getDescendantIds(targetPersonId, data.unions);
      for (const siblingId of openUnion.childrenIds) {
        if (siblingId === targetPersonId) {
          return 'Lien impossible : cette personne est déjà enfant de la même fratrie.';
        }
        if (getDescendantIds(siblingId, data.unions).has(targetPersonId)) {
          return 'Lien impossible : cela créerait une boucle avec un enfant de cette union.';
        }
      }
      if (targetDescendants.has(sourcePersonId)) {
        return 'Lien impossible : ce membre est déjà ascendant d’un descendant.';
      }
    }
    return null;
  }

  if (kind === 'child') {
    const alreadyChild = data.unions.some(
      (u) =>
        (u.partner1Id === sourcePersonId || u.partner2Id === sourcePersonId) &&
        u.childrenIds.includes(targetPersonId)
    );
    if (alreadyChild) {
      return 'Cette personne est déjà renseignée comme enfant.';
    }
    if (sourceAncestors.has(targetPersonId)) {
      return "Lien impossible : un ancêtre ne peut pas devenir l'enfant de son descendant.";
    }
    if (targetUnionId) {
      const union = data.unions.find((u) => u.id === targetUnionId);
      if (union) {
        const coParentId =
          union.partner1Id === sourcePersonId ? union.partner2Id : union.partner1Id;
        if (coParentId) {
          if (coParentId === targetPersonId) {
            return 'Lien impossible : une personne ne peut pas être son propre parent.';
          }
          if (getAncestorIds(coParentId, data.unions).has(targetPersonId)) {
            return "Lien impossible : ce membre est déjà ancêtre de l'autre parent de cette union.";
          }
        }
      }
    }
    return null;
  }

  if (kind === 'spouse') {
    const alreadySpouse = data.unions.some(
      (u) =>
        (u.partner1Id === sourcePersonId && u.partner2Id === targetPersonId) ||
        (u.partner1Id === targetPersonId && u.partner2Id === sourcePersonId)
    );
    if (alreadySpouse) {
      return 'Ces deux personnes sont déjà liées par une union.';
    }
    return null;
  }

  if (kind === 'sibling') {
    const alreadySibling = data.unions.some(
      (u) => u.childrenIds.includes(sourcePersonId) && u.childrenIds.includes(targetPersonId)
    );
    if (alreadySibling) {
      return 'Ces deux personnes sont déjà liées comme frères et sœurs.';
    }
    if (sourceAncestors.has(targetPersonId) || sourceDescendants.has(targetPersonId)) {
      return 'Lien impossible : un ascendant ou descendant direct ne peut pas être lié comme frère ou sœur.';
    }
    const sourceParentUnion = data.unions.find((u) => u.childrenIds.includes(sourcePersonId));
    const targetParentUnion = data.unions.find((u) => u.childrenIds.includes(targetPersonId));
    const chosenUnion = sourceParentUnion ?? targetParentUnion;
    if (chosenUnion) {
      const joiningPersonId = sourceParentUnion ? targetPersonId : sourcePersonId;
      const joiningDescendants = getDescendantIds(joiningPersonId, data.unions);
      for (const pId of [chosenUnion.partner1Id, chosenUnion.partner2Id]) {
        if (pId && (pId === joiningPersonId || joiningDescendants.has(pId))) {
          return 'Lien impossible : cela créerait une boucle avec les parents existants.';
        }
      }
    }
    return null;
  }

  return null;
}

export function applyCreateRelative(
  data: GenealogyData,
  payload: CreateRelativePayload
): { data: GenealogyData; createdPerson: Person } {
  const cloned = cloneGenealogyData(data);
  const newId = payload.personId && isValidUuid(payload.personId) ? payload.personId : generateId();
  const newPerson = normalizePersonFields({
    ...payload.person,
    id: newId,
  });

  cloned.people.push(newPerson);

  if (payload.kind === 'spouse') {
    cloned.unions.push({
      id: generateId(),
      partner1Id: payload.sourcePersonId,
      partner2Id: newPerson.id,
      unionType: payload.unionType ?? 'marriage',
      startDateText: payload.unionStartDateText?.trim() || undefined,
      startYear: extractYearFromText(payload.unionStartDateText),
      startPlace: payload.unionStartPlace?.trim() || undefined,
      childrenIds: [],
    });
  } else if (payload.kind === 'child') {
    const existingUnion = payload.targetUnionId
      ? cloned.unions.find((u) => u.id === payload.targetUnionId)
      : undefined;

    if (existingUnion) {
      if (!existingUnion.childrenIds.includes(newPerson.id)) {
        existingUnion.childrenIds.push(newPerson.id);
      }
    } else {
      cloned.unions.push({
        id: generateId(),
        partner1Id: payload.sourcePersonId,
        unionType: 'unknown',
        childrenIds: [newPerson.id],
      });
    }
  } else if (payload.kind === 'parent') {
    const openParentUnion = cloned.unions.find(
      (u) => u.childrenIds.includes(payload.sourcePersonId) && (!u.partner1Id || !u.partner2Id)
    );
    if (openParentUnion) {
      if (!openParentUnion.partner1Id) {
        openParentUnion.partner1Id = newPerson.id;
      } else {
        openParentUnion.partner2Id = newPerson.id;
      }
      if (openParentUnion.unionType === 'unknown' && payload.unionType) {
        openParentUnion.unionType = payload.unionType;
      }
    } else {
      cloned.unions.push({
        id: generateId(),
        partner1Id: newPerson.id,
        unionType: payload.unionType ?? 'unknown',
        childrenIds: [payload.sourcePersonId],
      });
    }
  } else if (payload.kind === 'sibling') {
    const existingParentUnion = cloned.unions.find((u) =>
      u.childrenIds.includes(payload.sourcePersonId)
    );
    if (existingParentUnion) {
      if (!existingParentUnion.childrenIds.includes(newPerson.id)) {
        existingParentUnion.childrenIds.push(newPerson.id);
      }
    } else {
      cloned.unions.push({
        id: generateId(),
        partner1Id: undefined,
        partner2Id: undefined,
        unionType: 'unknown',
        childrenIds: [payload.sourcePersonId, newPerson.id],
      });
    }
  }

  return { data: sanitizeGenealogyData(cloned), createdPerson: newPerson };
}

export function applyLinkExistingRelative(
  data: GenealogyData,
  payload: LinkRelativePayload
): GenealogyData {
  const error = validateRelationLink(data, payload);
  if (error) {
    throw new Error(error);
  }

  const cloned = cloneGenealogyData(data);

  if (payload.kind === 'spouse') {
    cloned.unions.push({
      id: generateId(),
      partner1Id: payload.sourcePersonId,
      partner2Id: payload.targetPersonId,
      unionType: payload.unionType ?? 'marriage',
      startDateText: payload.unionStartDateText?.trim() || undefined,
      startYear: extractYearFromText(payload.unionStartDateText),
      startPlace: payload.unionStartPlace?.trim() || undefined,
      childrenIds: [],
    });
  } else if (payload.kind === 'child') {
    const existingUnion = payload.targetUnionId
      ? cloned.unions.find((u) => u.id === payload.targetUnionId)
      : undefined;

    if (existingUnion) {
      if (!existingUnion.childrenIds.includes(payload.targetPersonId)) {
        existingUnion.childrenIds.push(payload.targetPersonId);
      }
    } else {
      cloned.unions.push({
        id: generateId(),
        partner1Id: payload.sourcePersonId,
        unionType: 'unknown',
        childrenIds: [payload.targetPersonId],
      });
    }
  } else if (payload.kind === 'parent') {
    const openParentUnion = cloned.unions.find(
      (u) => u.childrenIds.includes(payload.sourcePersonId) && (!u.partner1Id || !u.partner2Id)
    );
    if (openParentUnion) {
      if (!openParentUnion.partner1Id) {
        openParentUnion.partner1Id = payload.targetPersonId;
      } else {
        openParentUnion.partner2Id = payload.targetPersonId;
      }
      if (openParentUnion.unionType === 'unknown' && payload.unionType) {
        openParentUnion.unionType = payload.unionType;
      }
    } else {
      cloned.unions.push({
        id: generateId(),
        partner1Id: payload.targetPersonId,
        unionType: payload.unionType ?? 'unknown',
        childrenIds: [payload.sourcePersonId],
      });
    }
  } else if (payload.kind === 'sibling') {
    const sourceParentUnion = cloned.unions.find((u) =>
      u.childrenIds.includes(payload.sourcePersonId)
    );
    const targetParentUnion = cloned.unions.find((u) =>
      u.childrenIds.includes(payload.targetPersonId)
    );

    if (sourceParentUnion) {
      if (!sourceParentUnion.childrenIds.includes(payload.targetPersonId)) {
        sourceParentUnion.childrenIds.push(payload.targetPersonId);
      }
    } else if (targetParentUnion) {
      if (!targetParentUnion.childrenIds.includes(payload.sourcePersonId)) {
        targetParentUnion.childrenIds.push(payload.sourcePersonId);
      }
    } else {
      cloned.unions.push({
        id: generateId(),
        partner1Id: undefined,
        partner2Id: undefined,
        unionType: 'unknown',
        childrenIds: [payload.sourcePersonId, payload.targetPersonId],
      });
    }
  }

  return sanitizeGenealogyData(cloned);
}

export function applyCreateMember(
  data: GenealogyData,
  payload: CreateMemberPayload
): { data: GenealogyData; createdPerson: Person } {
  if (!payload.attach) {
    const cloned = cloneGenealogyData(data);
    const newId =
      payload.personId && isValidUuid(payload.personId) ? payload.personId : generateId();
    const createdPerson = normalizePersonFields({
      ...payload.person,
      id: newId,
    });
    cloned.people.push(createdPerson);
    return { data: sanitizeGenealogyData(cloned), createdPerson };
  }

  return applyCreateRelative(data, {
    kind: payload.attach.newMemberRole,
    sourcePersonId: payload.attach.existingPersonId,
    personId: payload.personId,
    person: payload.person,
    unionType: payload.attach.unionType,
    unionStartDateText: payload.attach.unionStartDateText,
    unionStartPlace: payload.attach.unionStartPlace,
    targetUnionId: payload.attach.targetUnionId,
  });
}

export function applyUpsertPerson(data: GenealogyData, person: Person): GenealogyData {
  const cloned = cloneGenealogyData(data);
  const normalized = normalizePersonFields(person);
  const idx = cloned.people.findIndex((p) => p.id === normalized.id);
  if (idx >= 0) {
    cloned.people[idx] = normalized;
  } else {
    cloned.people.push(normalized);
  }
  return sanitizeGenealogyData(cloned);
}

export function applyUnlinkParent(
  data: GenealogyData,
  childId: string,
  parentId: string
): GenealogyData {
  const cloned = cloneGenealogyData(data);
  const extraUnions: Union[] = [];

  for (const union of cloned.unions) {
    if (!union.childrenIds.includes(childId)) continue;
    const isP1 = union.partner1Id === parentId;
    const isP2 = union.partner2Id === parentId;
    if (!isP1 && !isP2) continue;

    union.childrenIds = union.childrenIds.filter((id) => id !== childId);

    const otherParentId = isP1 ? union.partner2Id : union.partner1Id;
    if (otherParentId) {
      const existingSolo = cloned.unions.find(
        (u) =>
          (u.partner1Id === otherParentId && !u.partner2Id) ||
          (u.partner2Id === otherParentId && !u.partner1Id)
      );
      if (existingSolo) {
        if (!existingSolo.childrenIds.includes(childId)) {
          existingSolo.childrenIds.push(childId);
        }
      } else {
        extraUnions.push({
          id: generateId(),
          partner1Id: otherParentId,
          unionType: 'unknown',
          childrenIds: [childId],
        });
      }
    }
  }

  cloned.unions.push(...extraUnions);
  return sanitizeGenealogyData(cloned);
}

export function applyUnlinkChild(
  data: GenealogyData,
  unionId: string,
  childId: string
): GenealogyData {
  const cloned = cloneGenealogyData(data);
  const union = cloned.unions.find((u) => u.id === unionId);
  if (union) {
    union.childrenIds = union.childrenIds.filter((id) => id !== childId);
  }
  return sanitizeGenealogyData(cloned);
}

export function applyUnlinkSpouse(data: GenealogyData, unionId: string): GenealogyData {
  const cloned = cloneGenealogyData(data);
  const target = cloned.unions.find((u) => u.id === unionId);
  if (!target) return data;

  cloned.unions = cloned.unions.filter((u) => u.id !== unionId);

  if (target.childrenIds.length > 0) {
    for (const partnerId of [target.partner1Id, target.partner2Id]) {
      if (!partnerId) continue;
      cloned.unions.push({
        id: generateId(),
        partner1Id: partnerId,
        unionType: 'unknown',
        childrenIds: [...target.childrenIds],
      });
    }
  }

  return sanitizeGenealogyData(cloned);
}

export function applyUnlinkSibling(
  data: GenealogyData,
  unionId: string,
  siblingId: string
): GenealogyData {
  return applyUnlinkChild(data, unionId, siblingId);
}

export function applyUpdateUnion(
  data: GenealogyData,
  unionId: string,
  updates: {
    unionType: UnionType;
    startDateText?: string;
    startYear?: number;
    startPlace?: string;
    endDateText?: string;
  }
): GenealogyData {
  const cloned = cloneGenealogyData(data);
  const target = cloned.unions.find((u) => u.id === unionId);
  if (!target) return data;

  target.unionType = VALID_UNION_TYPES.includes(updates.unionType) ? updates.unionType : 'unknown';
  target.startDateText = updates.startDateText?.trim() || undefined;
  target.startYear = updates.startYear ?? extractYearFromText(updates.startDateText);
  target.startPlace = updates.startPlace?.trim() || undefined;
  target.endDateText = updates.endDateText?.trim() || undefined;

  return sanitizeGenealogyData(cloned);
}

export function getDeletionImpact(data: GenealogyData, personId: string): DeletionImpact | null {
  const person = data.people.find((p) => p.id === personId);
  if (!person) return null;

  const parentIds = new Set<string>();
  const spouseIds = new Set<string>();
  const childIds = new Set<string>();
  let preservedSiblingGroups = 0;

  for (const union of data.unions) {
    if (union.childrenIds.includes(personId)) {
      if (union.partner1Id) parentIds.add(union.partner1Id);
      if (union.partner2Id) parentIds.add(union.partner2Id);
    }

    const isP1 = union.partner1Id === personId;
    const isP2 = union.partner2Id === personId;
    if (isP1 || isP2) {
      const otherId = isP1 ? union.partner2Id : union.partner1Id;
      if (otherId) spouseIds.add(otherId);
      for (const childId of union.childrenIds) {
        childIds.add(childId);
      }
      if (!otherId && union.childrenIds.length >= 2) {
        preservedSiblingGroups += 1;
      }
    }
  }

  const mediaCount = data.media.filter((m) => m.personId === personId).length;
  const linksCount = parentIds.size + spouseIds.size + childIds.size;

  return {
    person,
    linksCount,
    mediaCount,
    preservedSiblingGroups,
  };
}

export function applyDeletePerson(data: GenealogyData, personId: string): GenealogyData {
  const cloned = cloneGenealogyData(data);
  cloned.people = cloned.people.filter((p) => p.id !== personId);
  cloned.media = cloned.media.filter((m) => m.personId !== personId);
  cloned.unions = cloned.unions.map((union) => ({
    ...union,
    partner1Id: union.partner1Id === personId ? undefined : union.partner1Id,
    partner2Id: union.partner2Id === personId ? undefined : union.partner2Id,
    childrenIds: union.childrenIds.filter((id) => id !== personId),
  }));

  return sanitizeGenealogyData(cloned);
}

export function applyAddMediaItem(data: GenealogyData, item: Omit<MediaItem, 'id'>): GenealogyData {
  const cloned = cloneGenealogyData(data);
  cloned.media.unshift({
    ...item,
    id: generateId(),
    title: item.title.trim(),
    filePath: item.filePath?.trim() || undefined,
    externalUrl: item.externalUrl?.trim() || undefined,
    url: item.url?.trim() || undefined,
    dateText: item.dateText?.trim() || undefined,
    archiveRef: item.archiveRef?.trim() || undefined,
    transcription: item.transcription?.trim() || undefined,
  });
  return sanitizeGenealogyData(cloned);
}

export function applyUpdateMediaItem(data: GenealogyData, item: MediaItem): GenealogyData {
  const cloned = cloneGenealogyData(data);
  cloned.media = cloned.media.map((existing) =>
    existing.id === item.id
      ? {
          ...item,
          title: item.title.trim(),
          filePath: item.filePath?.trim() || undefined,
          externalUrl: item.externalUrl?.trim() || undefined,
          url: item.url?.trim() || undefined,
          dateText: item.dateText?.trim() || undefined,
          archiveRef: item.archiveRef?.trim() || undefined,
          transcription: item.transcription?.trim() || undefined,
        }
      : existing
  );
  return sanitizeGenealogyData(cloned);
}

export function applyDeleteMediaItem(data: GenealogyData, mediaId: string): GenealogyData {
  const cloned = cloneGenealogyData(data);
  cloned.media = cloned.media.filter((m) => m.id !== mediaId);
  return sanitizeGenealogyData(cloned);
}
