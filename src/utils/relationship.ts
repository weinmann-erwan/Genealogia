import type { Gender, Person, Union } from '../types/genealogy';

export type RelationshipEdgeKind = 'parent' | 'child' | 'spouse' | 'sibling';

export interface RelationshipPathStep {
  personId: string;
  via?: RelationshipEdgeKind;
}

export interface RelationshipResult {
  label: string;
  generationsDiff: number;
  isDirectLineage: boolean;
  distance: number;
  path: RelationshipPathStep[];
}

interface AdjacencyEdge {
  to: string;
  via: RelationshipEdgeKind;
  genDelta: number;
}

function genderPick(gender: Gender, male: string, female: string, neutral: string): string {
  if (gender === 'M') return male;
  if (gender === 'F') return female;
  return neutral;
}

function sideSuffix(sideGender: Gender | undefined, targetGender: Gender): string {
  if (!sideGender || (sideGender !== 'M' && sideGender !== 'F')) return '';
  if (targetGender === 'M') return sideGender === 'M' ? ' paternel' : ' maternel';
  if (targetGender === 'F') return sideGender === 'M' ? ' paternelle' : ' maternelle';
  return sideGender === 'M' ? ' (côté paternel)' : ' (côté maternel)';
}

function buildAdjacency(people: Person[], unions: Union[]): Map<string, AdjacencyEdge[]> {
  const existingIds = new Set(people.map((p) => p.id));
  const raw = new Map<string, AdjacencyEdge[]>();
  for (const p of people) {
    raw.set(p.id, []);
  }

  const pushUnique = (from: string, to: string, via: RelationshipEdgeKind, genDelta: number) => {
    if (from === to || !existingIds.has(from) || !existingIds.has(to)) return;
    const list = raw.get(from);
    if (!list) return;
    if (list.some((e) => e.to === to && e.via === via)) return;
    list.push({ to, via, genDelta });
  };

  for (const union of unions) {
    const p1 = union.partner1Id && existingIds.has(union.partner1Id) ? union.partner1Id : undefined;
    const p2 = union.partner2Id && existingIds.has(union.partner2Id) ? union.partner2Id : undefined;
    const validChildren = union.childrenIds.filter((cid) => existingIds.has(cid));

    // Liens parent ↔ enfant
    for (const childId of validChildren) {
      if (p1) {
        pushUnique(childId, p1, 'parent', -1);
        pushUnique(p1, childId, 'child', 1);
      }
      if (p2) {
        pushUnique(childId, p2, 'parent', -1);
        pushUnique(p2, childId, 'child', 1);
      }
    }

    // Liens fratrie
    for (let i = 0; i < validChildren.length; i += 1) {
      for (let j = i + 1; j < validChildren.length; j += 1) {
        pushUnique(validChildren[i], validChildren[j], 'sibling', 0);
        pushUnique(validChildren[j], validChildren[i], 'sibling', 0);
      }
    }

    // Liens conjoints
    if (p1 && p2) {
      pushUnique(p1, p2, 'spouse', 0);
      pushUnique(p2, p1, 'spouse', 0);
    }
  }

  // Trier par priorité : parent -> child -> sibling -> spouse
  const order: Record<RelationshipEdgeKind, number> = {
    parent: 0,
    child: 1,
    sibling: 2,
    spouse: 3,
  };
  for (const list of raw.values()) {
    list.sort((a, b) => order[a.via] - order[b.via]);
  }

  return raw;
}

function formatRelationshipLabel(
  viaList: RelationshipEdgeKind[],
  targetGender: Gender,
  sideGender: Gender | undefined,
  generationsDiff: number
): { label: string; isDirectLineage: boolean } {
  const k = viaList.length;
  const sig = viaList.join(',');

  // Ancêtres directs
  if (viaList.every((v) => v === 'parent')) {
    const side = sideSuffix(sideGender, targetGender);
    if (k === 1) {
      return { label: genderPick(targetGender, 'Père', 'Mère', 'Parent'), isDirectLineage: true };
    }
    if (k === 2) {
      return {
        label: genderPick(targetGender, `Grand-père${side}`, `Grand-mère${side}`, `Grand-parent${side}`),
        isDirectLineage: true,
      };
    }
    if (k === 3) {
      return {
        label: genderPick(
          targetGender,
          `Arrière-grand-père${side}`,
          `Arrière-grand-mère${side}`,
          `Arrière-grand-parent${side}`
        ),
        isDirectLineage: true,
      };
    }
    if (k === 4) {
      return {
        label: genderPick(targetGender, `Trisaïeul${side}`, `Trisaïeule${side}`, `Trisaïeul·e${side}`),
        isDirectLineage: true,
      };
    }
    return {
      label: `Ancêtre direct (${k}e génération)`,
      isDirectLineage: true,
    };
  }

  // Descendants directs
  if (viaList.every((v) => v === 'child')) {
    if (k === 1) {
      return { label: genderPick(targetGender, 'Fils', 'Fille', 'Enfant'), isDirectLineage: true };
    }
    if (k === 2) {
      return {
        label: genderPick(targetGender, 'Petit-fils', 'Petite-fille', 'Petit-enfant'),
        isDirectLineage: true,
      };
    }
    if (k === 3) {
      return {
        label: genderPick(
          targetGender,
          'Arrière-petit-fils',
          'Arrière-petite-fille',
          'Arrière-petit-enfant'
        ),
        isDirectLineage: true,
      };
    }
    return {
      label: genderPick(
        targetGender,
        `Descendant direct (${k}e génération)`,
        `Descendante directe (${k}e génération)`,
        `Descendant·e direct·e (${k}e génération)`
      ),
      isDirectLineage: true,
    };
  }

  const side = viaList[0] === 'parent' ? sideSuffix(sideGender, targetGender) : '';

  switch (sig) {
    case 'spouse':
      return {
        label: genderPick(targetGender, 'Conjoint', 'Conjointe', 'Conjoint(e)'),
        isDirectLineage: false,
      };
    case 'sibling':
    case 'parent,child':
      return {
        label: genderPick(targetGender, 'Frère', 'Sœur', 'Frère / Sœur'),
        isDirectLineage: false,
      };
    case 'parent,sibling':
      return {
        label: genderPick(targetGender, `Oncle${side}`, `Tante${side}`, `Oncle / Tante${side}`),
        isDirectLineage: false,
      };
    case 'parent,parent,sibling':
      return {
        label: genderPick(targetGender, 'Grand-oncle', 'Grand-tante', 'Grand-oncle / Grand-tante'),
        isDirectLineage: false,
      };
    case 'parent,parent,parent,sibling':
      return {
        label: genderPick(
          targetGender,
          'Arrière-grand-oncle',
          'Arrière-grand-tante',
          'Arrière-grand-oncle / tante'
        ),
        isDirectLineage: false,
      };
    case 'sibling,child':
      return {
        label: genderPick(targetGender, 'Neveu', 'Nièce', 'Neveu / Nièce'),
        isDirectLineage: false,
      };
    case 'sibling,child,child':
      return {
        label: genderPick(targetGender, 'Petit-neveu', 'Petite-nièce', 'Petit-neveu / nièce'),
        isDirectLineage: false,
      };
    case 'parent,sibling,child':
      return {
        label: genderPick(
          targetGender,
          'Cousin germain',
          'Cousine germaine',
          'Cousin·e germain·e'
        ),
        isDirectLineage: false,
      };
    case 'parent,sibling,child,child':
      return {
        label: genderPick(targetGender, 'Petit-cousin', 'Petite-cousine', 'Petit-cousin·e'),
        isDirectLineage: false,
      };
    case 'parent,parent,sibling,child':
      return {
        label: genderPick(targetGender, 'Grand-cousin', 'Grand-cousine', 'Cousin de parent'),
        isDirectLineage: false,
      };
    case 'parent,parent,sibling,child,child':
      return {
        label: genderPick(
          targetGender,
          'Cousin issu de germain',
          'Cousine issue de germain',
          'Cousin·e issu·e de germain'
        ),
        isDirectLineage: false,
      };
    case 'spouse,parent':
    case 'parent,spouse':
      return {
        label: genderPick(targetGender, 'Beau-père', 'Belle-mère', 'Beau-parent'),
        isDirectLineage: false,
      };
    case 'spouse,sibling':
    case 'sibling,spouse':
      return {
        label: genderPick(targetGender, 'Beau-frère', 'Belle-sœur', 'Beau-frère / Belle-sœur'),
        isDirectLineage: false,
      };
    case 'child,spouse':
      return {
        label: genderPick(targetGender, 'Gendre', 'Belle-fille', 'Conjoint·e de l’enfant'),
        isDirectLineage: false,
      };
    case 'parent,sibling,spouse':
      return {
        label: genderPick(
          targetGender,
          'Oncle par alliance',
          'Tante par alliance',
          'Oncle / Tante par alliance'
        ),
        isDirectLineage: false,
      };
    case 'parent,parent,sibling,spouse':
      return {
        label: genderPick(
          targetGender,
          'Grand-oncle par alliance',
          'Grand-tante par alliance',
          'Grand-oncle / tante par alliance'
        ),
        isDirectLineage: false,
      };
    case 'parent,sibling,child,spouse':
      return {
        label: genderPick(
          targetGender,
          'Cousin par alliance',
          'Cousine par alliance',
          'Cousin·e par alliance'
        ),
        isDirectLineage: false,
      };
    default:
      break;
  }

  if (viaList.includes('spouse')) {
    return {
      label: `Parent par alliance (${k} liens)`,
      isDirectLineage: false,
    };
  }

  if (generationsDiff < 0) {
    return {
      label: `Parent éloigné (${Math.abs(generationsDiff)}e gén. au-dessus)`,
      isDirectLineage: false,
    };
  }

  return {
    label: `Parent éloigné (${k} liens)`,
    isDirectLineage: false,
  };
}

export function computeRelationship(
  focusPersonId: string | null | undefined,
  targetPersonId: string | null | undefined,
  people: Person[],
  unions: Union[]
): RelationshipResult | null {
  if (!focusPersonId || !targetPersonId) return null;

  const peopleById = new Map(people.map((p) => [p.id, p]));
  const focus = peopleById.get(focusPersonId);
  const target = peopleById.get(targetPersonId);
  if (!focus || !target) return null;

  if (focusPersonId === targetPersonId) {
    return {
      label: 'Toi (personne centrale)',
      generationsDiff: 0,
      isDirectLineage: true,
      distance: 0,
      path: [{ personId: focusPersonId }],
    };
  }

  const adj = buildAdjacency(people, unions);

  interface QueueItem {
    personId: string;
  }
  const visited = new Set<string>([focusPersonId]);
  const prev = new Map<string, { from: string; via: RelationshipEdgeKind; genDelta: number }>();
  const queue: QueueItem[] = [{ personId: focusPersonId }];
  let found = false;

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.personId === targetPersonId) {
      found = true;
      break;
    }
    const neighbors = adj.get(current.personId) ?? [];
    for (const edge of neighbors) {
      if (visited.has(edge.to)) continue;
      visited.add(edge.to);
      prev.set(edge.to, { from: current.personId, via: edge.via, genDelta: edge.genDelta });
      queue.push({ personId: edge.to });
    }
  }

  if (!found) return null;

  // Reconstruction du chemin ordonné
  const reversed: RelationshipPathStep[] = [];
  const viaListRev: RelationshipEdgeKind[] = [];
  let generationsDiff = 0;
  let cursor = targetPersonId;

  while (cursor !== focusPersonId) {
    const step = prev.get(cursor)!;
    reversed.push({ personId: cursor, via: step.via });
    viaListRev.push(step.via);
    generationsDiff += step.genDelta;
    cursor = step.from;
  }
  reversed.push({ personId: focusPersonId });

  const path = reversed.reverse();
  const viaList = viaListRev.reverse();
  const sidePerson = path.length >= 2 ? peopleById.get(path[1].personId) : undefined;
  const { label, isDirectLineage } = formatRelationshipLabel(
    viaList,
    target.gender,
    sidePerson?.gender,
    generationsDiff
  );

  return {
    label,
    generationsDiff,
    isDirectLineage,
    distance: viaList.length,
    path,
  };
}
