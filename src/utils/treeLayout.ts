import dagre from '@dagrejs/dagre';
import { Position, type BuiltInEdge, type Edge, type Node } from '@xyflow/react';
import type {
  DepthLimit,
  GenerationMarkerNodeData,
  GenealogyData,
  LayoutDirection,
  LineageResult,
  LineageSide,
  Person,
  PersonNodeData,
  TreeMode,
  Union,
  UnionNodeData,
} from '../types/genealogy';
import { normalizeForSearch } from './formatters';

export const PERSON_WIDTH = 224;
export const PERSON_HEIGHT = 92;
export const COUPLE_GAP = 24;
export const UNION_SIZE = 20;

const SUBTREE_GAP = 36;
const SIBLING_GAP = 28;
const UNKNOWN_NAME_TOKENS = new Set(['', 'inconnu', 'inconnue', '?', 'nn', 'n.n.', 'unknown']);

export interface TreeLayoutOptions {
  mode: TreeMode;
  focusPersonId: string | null;
  ancestorDepth: DepthLimit;
  descendantDepth: DepthLimit;
  direction: LayoutDirection;
  hideEmptyUnknowns: boolean;
}

export function partnerEdgeId(slot: 'p1' | 'p2', unionId: string): string {
  return `e-${slot}-${unionId}`;
}

export function childEdgeId(unionId: string, childId: string): string {
  return `e-c-${unionId}-${childId}`;
}

function buildMediaCountMap(data: GenealogyData): Map<string, number> {
  const map = new Map<string, number>();
  for (const item of data.media) {
    map.set(item.personId, (map.get(item.personId) ?? 0) + 1);
  }
  return map;
}

export function isUnknownNameToken(raw?: string): boolean {
  if (!raw) return true;
  return UNKNOWN_NAME_TOKENS.has(normalizeForSearch(raw));
}

export function isEmptyUnknownPerson(
  person: Person,
  mediaCountByPerson: Map<string, number>
): boolean {
  if (!isUnknownNameToken(person.firstName) || !isUnknownNameToken(person.lastName)) {
    return false;
  }
  if (person.middleNames?.trim() || person.maidenName?.trim()) return false;
  if (person.birthDateText?.trim() || person.birthYear !== undefined || person.birthPlace?.trim()) {
    return false;
  }
  if (person.deathDateText?.trim() || person.deathYear !== undefined || person.deathPlace?.trim()) {
    return false;
  }
  if (person.occupation?.trim() || person.bio?.trim()) return false;
  if (person.avatarPath?.trim() || person.avatarUrl?.trim()) return false;
  if ((mediaCountByPerson.get(person.id) ?? 0) > 0) return false;
  return true;
}

export function resolveDefaultFocusPersonId(
  data: GenealogyData,
  preferredId?: string | null
): string | null {
  if (data.people.length === 0) return null;
  if (preferredId && data.people.some((p) => p.id === preferredId)) {
    return preferredId;
  }

  const parentIds = new Set<string>();
  for (const union of data.unions) {
    if (union.childrenIds.length > 0) {
      if (union.partner1Id) parentIds.add(union.partner1Id);
      if (union.partner2Id) parentIds.add(union.partner2Id);
    }
  }

  const erwan = data.people.find((p) => normalizeForSearch(p.firstName) === 'erwan');
  if (erwan) return erwan.id;

  const livingWithoutChildren = data.people
    .filter((p) => p.isLiving && !parentIds.has(p.id))
    .sort((a, b) => (b.birthYear ?? 0) - (a.birthYear ?? 0));
  if (livingWithoutChildren.length > 0) return livingWithoutChildren[0].id;

  const living = data.people
    .filter((p) => p.isLiving)
    .sort((a, b) => (b.birthYear ?? 0) - (a.birthYear ?? 0));
  if (living.length > 0) return living[0].id;

  return data.people[0].id;
}

function getParentIdsOf(personId: string, unions: Union[], existingIds: Set<string>): string[] {
  const result = new Set<string>();
  for (const union of unions) {
    if (!union.childrenIds.includes(personId)) continue;
    if (union.partner1Id && existingIds.has(union.partner1Id)) result.add(union.partner1Id);
    if (union.partner2Id && existingIds.has(union.partner2Id)) result.add(union.partner2Id);
  }
  return Array.from(result);
}

function getChildrenIdsOf(personId: string, unions: Union[], existingIds: Set<string>): string[] {
  const result = new Set<string>();
  for (const union of unions) {
    if (union.partner1Id !== personId && union.partner2Id !== personId) continue;
    for (const childId of union.childrenIds) {
      if (existingIds.has(childId)) result.add(childId);
    }
  }
  return Array.from(result);
}

function filterEmptyUnknowns(
  data: GenealogyData,
  focusPersonId: string | null,
  mediaCountByPerson: Map<string, number>
): GenealogyData {
  const allIds = new Set(data.people.map((p) => p.id));
  const hiddenIds = new Set<string>();

  for (const person of data.people) {
    if (person.id === focusPersonId) continue;
    if (!isEmptyUnknownPerson(person, mediaCountByPerson)) continue;
    const hasParent = getParentIdsOf(person.id, data.unions, allIds).length > 0;
    const hasChild = getChildrenIdsOf(person.id, data.unions, allIds).length > 0;
    if (hasParent && hasChild) {
      // Conserve les ponts indispensables entre deux branches
      continue;
    }
    hiddenIds.add(person.id);
  }

  if (hiddenIds.size === 0) return data;

  const people = data.people.filter((p) => !hiddenIds.has(p.id));
  const unions: Union[] = [];
  for (const union of data.unions) {
    const partner1Id =
      union.partner1Id && !hiddenIds.has(union.partner1Id) ? union.partner1Id : undefined;
    const partner2Id =
      union.partner2Id && !hiddenIds.has(union.partner2Id) ? union.partner2Id : undefined;
    const childrenIds = union.childrenIds.filter((cid) => !hiddenIds.has(cid));
    if (!partner1Id && !partner2Id && childrenIds.length === 0) continue;
    unions.push({ ...union, partner1Id, partner2Id, childrenIds });
  }

  return {
    ...data,
    people,
    unions,
  };
}

function getGenerationLabel(generation: number): { label: string; sublabel: string } {
  if (generation === 0) return { label: 'Gén. 0', sublabel: 'Personne centrale' };
  if (generation === -1) return { label: 'Gén. -1', sublabel: 'Parents' };
  if (generation === -2) return { label: 'Gén. -2', sublabel: 'Grands-parents' };
  if (generation === -3) return { label: 'Gén. -3', sublabel: 'Arrière-grands-parents' };
  if (generation === -4) return { label: 'Gén. -4', sublabel: 'Trisaïeux' };
  if (generation < -4) {
    const abs = Math.abs(generation);
    return { label: `Gén. -${abs}`, sublabel: `${abs}ᵉ génération` };
  }
  if (generation === 1) return { label: 'Gén. +1', sublabel: 'Enfants' };
  if (generation === 2) return { label: 'Gén. +2', sublabel: 'Petits-enfants' };
  if (generation === 3) return { label: 'Gén. +3', sublabel: 'Arrière-petits-enfants' };
  return { label: `Gén. +${generation}`, sublabel: `Descendants (+${generation})` };
}

function orderCouplePartners(
  union: Union,
  peopleById: Map<string, Person>
): { fatherId?: string; motherId?: string; fatherSlot?: 'p1' | 'p2'; motherSlot?: 'p1' | 'p2' } {
  const p1 = union.partner1Id ? peopleById.get(union.partner1Id) : undefined;
  const p2 = union.partner2Id ? peopleById.get(union.partner2Id) : undefined;

  if (p1 && p2) {
    if (p1.gender === 'F' && p2.gender !== 'F') {
      return { fatherId: p2.id, motherId: p1.id, fatherSlot: 'p2', motherSlot: 'p1' };
    }
    if (p2.gender === 'F' && p1.gender !== 'F') {
      return { fatherId: p1.id, motherId: p2.id, fatherSlot: 'p1', motherSlot: 'p2' };
    }
    return { fatherId: p1.id, motherId: p2.id, fatherSlot: 'p1', motherSlot: 'p2' };
  }
  if (p1) {
    if (p1.gender === 'F') {
      return { motherId: p1.id, motherSlot: 'p1' };
    }
    return { fatherId: p1.id, fatherSlot: 'p1' };
  }
  if (p2) {
    if (p2.gender === 'F') {
      return { motherId: p2.id, motherSlot: 'p2' };
    }
    return { fatherId: p2.id, fatherSlot: 'p2' };
  }
  return {};
}

function sortPeopleByBirthYear(ids: string[], peopleById: Map<string, Person>): string[] {
  return [...ids].sort((a, b) => {
    const pa = peopleById.get(a);
    const pb = peopleById.get(b);
    const ya = pa?.birthYear ?? 9999;
    const yb = pb?.birthYear ?? 9999;
    if (ya !== yb) return ya - yb;
    return a.localeCompare(b);
  });
}

function findPrimaryParentUnion(
  personId: string,
  unions: Union[],
  peopleById: Map<string, Person>
): Union | undefined {
  const candidates = unions.filter((u) => u.childrenIds.includes(personId));
  if (candidates.length === 0) return undefined;
  return (
    candidates.find(
      (u) =>
        (u.partner1Id && peopleById.has(u.partner1Id)) ||
        (u.partner2Id && peopleById.has(u.partner2Id))
    ) ?? candidates[0]
  );
}

interface LayoutBuilderContext {
  direction: LayoutDirection;
  cardU: number;
  cardV: number;
  rowStep: number;
  mediaCountByPerson: Map<string, number>;
  focusPersonId: string | null;
  nodes: Node[];
  edges: Edge[];
  placedPersonIds: Set<string>;
  placedUnionIds: Set<string>;
  personNodeIndex: Map<string, Node>;
  unionNodeIndex: Map<string, Node>;
  minU: number;
  generationRows: Map<number, number>;
}

function createBuilderContext(
  direction: LayoutDirection,
  mediaCountByPerson: Map<string, number>,
  focusPersonId: string | null
): LayoutBuilderContext {
  const cardU = direction === 'TB' ? PERSON_WIDTH : PERSON_HEIGHT;
  const cardV = direction === 'TB' ? PERSON_HEIGHT : PERSON_WIDTH;
  const rowGap = direction === 'TB' ? 76 : 92;
  return {
    direction,
    cardU,
    cardV,
    rowStep: cardV + rowGap,
    mediaCountByPerson,
    focusPersonId,
    nodes: [],
    edges: [],
    placedPersonIds: new Set(),
    placedUnionIds: new Set(),
    personNodeIndex: new Map(),
    unionNodeIndex: new Map(),
    minU: Number.POSITIVE_INFINITY,
    generationRows: new Map(),
  };
}

function toXY(direction: LayoutDirection, u: number, v: number): { x: number; y: number } {
  return direction === 'TB'
    ? { x: Math.round(u), y: Math.round(v) }
    : { x: Math.round(v), y: Math.round(u) };
}

function addPersonNode(
  ctx: LayoutBuilderContext,
  person: Person,
  u: number,
  v: number,
  generation: number | null,
  options: {
    lineageSide: LineageSide;
    sosaNumber?: number;
  }
): void {
  if (ctx.placedPersonIds.has(person.id)) return;
  ctx.placedPersonIds.add(person.id);
  ctx.minU = Math.min(ctx.minU, u);
  if (generation !== null) {
    ctx.generationRows.set(generation, v);
  }

  const pos = toXY(ctx.direction, u, v);
  const nodeData: PersonNodeData = {
    person,
    direction: ctx.direction,
    mediaCount: ctx.mediaCountByPerson.get(person.id) ?? 0,
    isSelected: false,
    isHovered: false,
    isInLineage: false,
    isDimmed: false,
    isFocusPerson: person.id === ctx.focusPersonId,
    sosaNumber: options.sosaNumber,
    lineageSide: options.lineageSide,
    hiddenParentsCount: 0,
    hiddenChildrenCount: 0,
  };

  const node: Node = {
    id: person.id,
    type: 'personNode',
    position: pos,
    width: PERSON_WIDTH,
    height: PERSON_HEIGHT,
    sourcePosition: ctx.direction === 'TB' ? Position.Bottom : Position.Right,
    targetPosition: ctx.direction === 'TB' ? Position.Top : Position.Left,
    data: nodeData,
  };
  ctx.nodes.push(node);
  ctx.personNodeIndex.set(person.id, node);
}

function addUnionNode(
  ctx: LayoutBuilderContext,
  union: Union,
  u: number,
  v: number,
  isWeldedCouple: boolean
): void {
  if (ctx.placedUnionIds.has(union.id)) return;
  ctx.placedUnionIds.add(union.id);
  ctx.minU = Math.min(ctx.minU, u);

  const pos = toXY(ctx.direction, u, v);
  const nodeData: UnionNodeData = {
    union,
    direction: ctx.direction,
    isInLineage: false,
    isDimmed: false,
    isWeldedCouple,
  };

  const node: Node = {
    id: union.id,
    type: 'unionNode',
    position: pos,
    width: UNION_SIZE,
    height: UNION_SIZE,
    sourcePosition: ctx.direction === 'TB' ? Position.Bottom : Position.Right,
    targetPosition: ctx.direction === 'TB' ? Position.Top : Position.Left,
    draggable: false,
    selectable: true,
    data: nodeData,
  };
  ctx.nodes.push(node);
  ctx.unionNodeIndex.set(union.id, node);
}

function addPartnerEdge(
  ctx: LayoutBuilderContext,
  slot: 'p1' | 'p2',
  personId: string,
  unionId: string,
  mode: 'left-of-union' | 'right-of-union' | 'above-union' | 'below-union'
): void {
  const edgeId = partnerEdgeId(slot, unionId);
  if (ctx.edges.some((e) => e.id === edgeId)) return;

  let sourceHandle: string;
  let targetHandle: string;
  if (mode === 'left-of-union') {
    sourceHandle = ctx.direction === 'TB' ? 's-right' : 's-bottom';
    targetHandle = ctx.direction === 'TB' ? 't-left' : 't-top';
  } else if (mode === 'right-of-union') {
    sourceHandle = ctx.direction === 'TB' ? 's-left' : 's-top';
    targetHandle = ctx.direction === 'TB' ? 't-right' : 't-bottom';
  } else if (mode === 'above-union') {
    sourceHandle = ctx.direction === 'TB' ? 's-bottom' : 's-right';
    targetHandle = ctx.direction === 'TB' ? 't-top' : 't-left';
  } else {
    sourceHandle = ctx.direction === 'TB' ? 's-top' : 's-left';
    targetHandle = ctx.direction === 'TB' ? 't-bottom' : 't-right';
  }

  ctx.edges.push({
    id: edgeId,
    source: personId,
    target: unionId,
    sourceHandle,
    targetHandle,
    type: 'straight',
    style: { stroke: '#C8BFA9', strokeWidth: 1.75 },
  });
}

function addChildEdge(ctx: LayoutBuilderContext, unionId: string, childId: string): void {
  const edgeId = childEdgeId(unionId, childId);
  if (ctx.edges.some((e) => e.id === edgeId)) return;

  const edge: BuiltInEdge = {
    id: edgeId,
    source: unionId,
    target: childId,
    sourceHandle: ctx.direction === 'TB' ? 's-bottom' : 's-right',
    targetHandle: ctx.direction === 'TB' ? 't-top' : 't-left',
    type: 'smoothstep',
    pathOptions: { borderRadius: 12 },
    style: { stroke: '#9EA8A1', strokeWidth: 1.7 },
  };
  ctx.edges.push(edge);
}

function placeWeldedPairUnion(
  ctx: LayoutBuilderContext,
  union: Union,
  leftPartnerId: string,
  leftSlot: 'p1' | 'p2',
  rightPartnerId: string,
  rightSlot: 'p1' | 'p2',
  leftU: number,
  rowV: number
): number {
  const unionU = leftU + ctx.cardU + (COUPLE_GAP - UNION_SIZE) / 2;
  const unionV = rowV + (ctx.cardV - UNION_SIZE) / 2;
  addUnionNode(ctx, union, unionU, unionV, true);
  addPartnerEdge(ctx, leftSlot, leftPartnerId, union.id, 'left-of-union');
  addPartnerEdge(ctx, rightSlot, rightPartnerId, union.id, 'right-of-union');
  return unionU + UNION_SIZE / 2;
}

function placeSingleParentUnion(
  ctx: LayoutBuilderContext,
  union: Union,
  partnerId: string,
  slot: 'p1' | 'p2',
  partnerU: number,
  rowV: number
): number {
  const unionU = partnerU + (ctx.cardU - UNION_SIZE) / 2;
  const unionV = rowV + ctx.cardV + 14;
  addUnionNode(ctx, union, unionU, unionV, false);
  addPartnerEdge(ctx, slot, partnerId, union.id, 'above-union');
  return unionU + UNION_SIZE / 2;
}

function addGenerationMarkers(ctx: LayoutBuilderContext): void {
  if (ctx.generationRows.size === 0 || !Number.isFinite(ctx.minU)) return;

  const sortedGens = Array.from(ctx.generationRows.entries()).sort((a, b) => a[0] - b[0]);
  for (const [gen, rowV] of sortedGens) {
    const { label, sublabel } = getGenerationLabel(gen);
    const markerData: GenerationMarkerNodeData = {
      generation: gen,
      label,
      sublabel,
      direction: ctx.direction,
    };

    const position =
      ctx.direction === 'TB'
        ? { x: Math.round(ctx.minU - 204), y: Math.round(rowV + (PERSON_HEIGHT - 48) / 2) }
        : { x: Math.round(rowV), y: Math.round(ctx.minU - 74) };

    ctx.nodes.push({
      id: `gen-marker-${gen}`,
      type: 'generationMarkerNode',
      position,
      width: ctx.direction === 'TB' ? 176 : PERSON_WIDTH,
      height: 48,
      draggable: false,
      selectable: false,
      focusable: false,
      zIndex: -5,
      data: markerData,
    });
  }
}

function populateHiddenCounts(
  ctx: LayoutBuilderContext,
  data: GenealogyData,
  options: { includeChildren: boolean }
): void {
  const existingIds = new Set(data.people.map((p) => p.id));

  for (const [personId, node] of ctx.personNodeIndex.entries()) {
    const allParents = getParentIdsOf(personId, data.unions, existingIds);
    const hiddenParentsCount = allParents.filter((id) => !ctx.placedPersonIds.has(id)).length;

    let hiddenChildrenCount = 0;
    if (options.includeChildren) {
      const allChildren = getChildrenIdsOf(personId, data.unions, existingIds);
      hiddenChildrenCount = allChildren.filter((id) => !ctx.placedPersonIds.has(id)).length;
    }

    const nodeData = node.data as PersonNodeData;
    node.data = {
      ...nodeData,
      hiddenParentsCount,
      hiddenChildrenCount,
    };
  }
}

interface AncestorCoupleTree {
  union: Union;
  father?: Person;
  mother?: Person;
  fatherSlot?: 'p1' | 'p2';
  motherSlot?: 'p1' | 'p2';
  fatherSosa?: number;
  motherSosa?: number;
  fatherSide: LineageSide;
  motherSide: LineageSide;
  generation: number; // négatif : -1, -2, ...
  fatherAncestors: AncestorCoupleTree | null;
  motherAncestors: AncestorCoupleTree | null;
  leftHalf: number;
  rightHalf: number;
  totalWidth: number;
}

function buildAncestorTree(
  childId: string,
  childSosa: number,
  generation: number, // -1 pour les parents du focus
  maxDepth: number,
  unions: Union[],
  peopleById: Map<string, Person>,
  reservedIds: Set<string>,
  lineageOverride?: LineageSide
): AncestorCoupleTree | null {
  const depth = Math.abs(generation);
  if (depth > maxDepth) return null;

  const parentUnion = findPrimaryParentUnion(childId, unions, peopleById);
  if (!parentUnion) return null;

  const ordered = orderCouplePartners(parentUnion, peopleById);
  let father =
    ordered.fatherId && !reservedIds.has(ordered.fatherId)
      ? peopleById.get(ordered.fatherId)
      : undefined;
  let mother =
    ordered.motherId && !reservedIds.has(ordered.motherId)
      ? peopleById.get(ordered.motherId)
      : undefined;

  if (!father && !mother) return null;

  if (father) reservedIds.add(father.id);
  if (mother) reservedIds.add(mother.id);

  const fatherSosa = father ? childSosa * 2 : undefined;
  const motherSosa = mother ? childSosa * 2 + 1 : undefined;
  const fatherSide: LineageSide = lineageOverride ?? 'paternal';
  const motherSide: LineageSide = lineageOverride ?? 'maternal';

  const fatherAncestors =
    father && fatherSosa !== undefined
      ? buildAncestorTree(
          father.id,
          fatherSosa,
          generation - 1,
          maxDepth,
          unions,
          peopleById,
          reservedIds,
          fatherSide
        )
      : null;

  const motherAncestors =
    mother && motherSosa !== undefined
      ? buildAncestorTree(
          mother.id,
          motherSosa,
          generation - 1,
          maxDepth,
          unions,
          peopleById,
          reservedIds,
          motherSide
        )
      : null;

  return {
    union: parentUnion,
    father,
    mother,
    fatherSlot: father ? ordered.fatherSlot : undefined,
    motherSlot: mother ? ordered.motherSlot : undefined,
    fatherSosa,
    motherSosa,
    fatherSide,
    motherSide,
    generation,
    fatherAncestors,
    motherAncestors,
    leftHalf: 0,
    rightHalf: 0,
    totalWidth: 0,
  };
}

function measureAncestorTree(tree: AncestorCoupleTree, cardU: number): void {
  if (tree.fatherAncestors) measureAncestorTree(tree.fatherAncestors, cardU);
  if (tree.motherAncestors) measureAncestorTree(tree.motherAncestors, cardU);

  const coupleHalf = cardU + COUPLE_GAP / 2;
  if (tree.father && tree.mother) {
    tree.leftHalf = Math.max(
      coupleHalf,
      tree.fatherAncestors ? tree.fatherAncestors.totalWidth + SUBTREE_GAP / 2 : 0
    );
    tree.rightHalf = Math.max(
      coupleHalf,
      tree.motherAncestors ? tree.motherAncestors.totalWidth + SUBTREE_GAP / 2 : 0
    );
  } else if (tree.father) {
    const fWidth = tree.fatherAncestors ? tree.fatherAncestors.totalWidth : cardU;
    tree.leftHalf = Math.max(cardU / 2, fWidth / 2);
    tree.rightHalf = Math.max(cardU / 2, fWidth / 2);
  } else {
    const mWidth = tree.motherAncestors ? tree.motherAncestors.totalWidth : cardU;
    tree.leftHalf = Math.max(cardU / 2, mWidth / 2);
    tree.rightHalf = Math.max(cardU / 2, mWidth / 2);
  }

  tree.totalWidth = tree.leftHalf + tree.rightHalf;
}

function placeAncestorTree(
  ctx: LayoutBuilderContext,
  tree: AncestorCoupleTree,
  centerU: number,
  childIdToConnect?: string
): { unionCenterU: number } {
  const rowV = tree.generation * ctx.rowStep;
  let unionCenterU = centerU;

  if (tree.father && tree.mother && tree.fatherSlot && tree.motherSlot) {
    const fatherU = centerU - COUPLE_GAP / 2 - ctx.cardU;
    const motherU = centerU + COUPLE_GAP / 2;

    addPersonNode(ctx, tree.father, fatherU, rowV, tree.generation, {
      lineageSide: tree.fatherSide,
      sosaNumber: tree.fatherSosa,
    });
    addPersonNode(ctx, tree.mother, motherU, rowV, tree.generation, {
      lineageSide: tree.motherSide,
      sosaNumber: tree.motherSosa,
    });

    unionCenterU = placeWeldedPairUnion(
      ctx,
      tree.union,
      tree.father.id,
      tree.fatherSlot,
      tree.mother.id,
      tree.motherSlot,
      fatherU,
      rowV
    );

    if (tree.fatherAncestors) {
      const fTree = tree.fatherAncestors;
      const rightEdge = centerU - SUBTREE_GAP / 2;
      const fCenterU = Math.min(
        fatherU + ctx.cardU / 2,
        rightEdge - fTree.rightHalf
      );
      placeAncestorTree(ctx, fTree, fCenterU, tree.father.id);
    }

    if (tree.motherAncestors) {
      const mTree = tree.motherAncestors;
      const leftEdge = centerU + SUBTREE_GAP / 2;
      const mCenterU = Math.max(
        motherU + ctx.cardU / 2,
        leftEdge + mTree.leftHalf
      );
      placeAncestorTree(ctx, mTree, mCenterU, tree.mother.id);
    }
  } else {
    const solo = (tree.father ?? tree.mother)!;
    const soloSlot = (tree.father ? tree.fatherSlot : tree.motherSlot)!;
    const soloSide = tree.father ? tree.fatherSide : tree.motherSide;
    const soloSosa = tree.father ? tree.fatherSosa : tree.motherSosa;
    const soloSubtree = tree.father ? tree.fatherAncestors : tree.motherAncestors;
    const soloU = centerU - ctx.cardU / 2;

    addPersonNode(ctx, solo, soloU, rowV, tree.generation, {
      lineageSide: soloSide,
      sosaNumber: soloSosa,
    });

    unionCenterU = placeSingleParentUnion(ctx, tree.union, solo.id, soloSlot, soloU, rowV);

    if (soloSubtree) {
      placeAncestorTree(ctx, soloSubtree, centerU, solo.id);
    }
  }

  if (childIdToConnect) {
    addChildEdge(ctx, tree.union.id, childIdToConnect);
  }

  return { unionCenterU };
}

function buildAncestorsSosaLayout(
  data: GenealogyData,
  options: TreeLayoutOptions,
  mediaCountByPerson: Map<string, number>
): { nodes: Node[]; edges: Edge[] } {
  const focusId = resolveDefaultFocusPersonId(data, options.focusPersonId);
  if (!focusId) return { nodes: [], edges: [] };

  const peopleById = new Map(data.people.map((p) => [p.id, p]));
  const focusPerson = peopleById.get(focusId);
  if (!focusPerson) return { nodes: [], edges: [] };

  const ctx = createBuilderContext(options.direction, mediaCountByPerson, focusId);
  const maxDepth = options.ancestorDepth === 'all' ? 12 : options.ancestorDepth;
  const reservedIds = new Set<string>([focusId]);

  addPersonNode(ctx, focusPerson, -ctx.cardU / 2, 0, 0, {
    lineageSide: 'center',
    sosaNumber: 1,
  });

  const rootParents = buildAncestorTree(
    focusId,
    1,
    -1,
    maxDepth,
    data.unions,
    peopleById,
    reservedIds
  );

  if (rootParents) {
    measureAncestorTree(rootParents, ctx.cardU);
    placeAncestorTree(ctx, rootParents, 0, focusId);
  }

  populateHiddenCounts(ctx, data, { includeChildren: false });
  addGenerationMarkers(ctx);

  return { nodes: ctx.nodes, edges: ctx.edges };
}

interface DescendantUnit {
  primary: Person;
  generation: number; // +1, +2, ...
  spouses: { person: Person; union: Union; primarySlot: 'p1' | 'p2'; spouseSlot: 'p1' | 'p2' }[];
  soloUnions: { union: Union; primarySlot: 'p1' | 'p2'; children: DescendantUnit[] }[];
  pairChildrenByUnionId: Map<string, DescendantUnit[]>;
  unitWidth: number;
  subtreeWidth: number;
  childrenTotalWidth: number;
}

function buildDescendantSubtree(
  personId: string,
  generation: number,
  maxDepth: number,
  unions: Union[],
  peopleById: Map<string, Person>,
  reservedIds: Set<string>,
  cardU: number
): DescendantUnit | null {
  const person = peopleById.get(personId);
  if (!person) return null;

  const personUnions = unions.filter((u) => u.partner1Id === personId || u.partner2Id === personId);
  const spouses: DescendantUnit['spouses'] = [];
  const soloUnions: DescendantUnit['soloUnions'] = [];
  const pairChildrenByUnionId = new Map<string, DescendantUnit[]>();

  for (const union of personUnions) {
    const isP1 = union.partner1Id === personId;
    const primarySlot: 'p1' | 'p2' = isP1 ? 'p1' : 'p2';
    const spouseSlot: 'p1' | 'p2' = isP1 ? 'p2' : 'p1';
    const spouseId = isP1 ? union.partner2Id : union.partner1Id;
    const spouse = spouseId && !reservedIds.has(spouseId) ? peopleById.get(spouseId) : undefined;

    const children: DescendantUnit[] = [];
    if (generation < maxDepth) {
      const sortedChildren = sortPeopleByBirthYear(union.childrenIds, peopleById);
      for (const childId of sortedChildren) {
        if (reservedIds.has(childId)) continue;
        reservedIds.add(childId);
        const childUnit = buildDescendantSubtree(
          childId,
          generation + 1,
          maxDepth,
          unions,
          peopleById,
          reservedIds,
          cardU
        );
        if (childUnit) children.push(childUnit);
      }
    }

    if (spouse) {
      reservedIds.add(spouse.id);
      spouses.push({ person: spouse, union, primarySlot, spouseSlot });
      pairChildrenByUnionId.set(union.id, children);
    } else if (children.length > 0) {
      soloUnions.push({ union, primarySlot, children });
    }
  }

  const cardsCount = 1 + spouses.length;
  const unitWidth = cardsCount * cardU + Math.max(0, cardsCount - 1) * COUPLE_GAP;

  let childrenTotalWidth = 0;
  let childGroupsCount = 0;
  for (const sp of spouses) {
    const list = pairChildrenByUnionId.get(sp.union.id) ?? [];
    for (const child of list) {
      childrenTotalWidth += child.subtreeWidth;
      childGroupsCount += 1;
    }
  }
  for (const su of soloUnions) {
    for (const child of su.children) {
      childrenTotalWidth += child.subtreeWidth;
      childGroupsCount += 1;
    }
  }
  if (childGroupsCount > 1) {
    childrenTotalWidth += (childGroupsCount - 1) * SUBTREE_GAP;
  }

  return {
    primary: person,
    generation,
    spouses,
    soloUnions,
    pairChildrenByUnionId,
    unitWidth,
    subtreeWidth: Math.max(unitWidth, childrenTotalWidth),
    childrenTotalWidth,
  };
}

function placeDescendantSubtree(
  ctx: LayoutBuilderContext,
  unit: DescendantUnit,
  centerU: number,
  parentUnionIdToConnect?: string
): void {
  const rowV = unit.generation * ctx.rowStep;
  const unitLeftU = centerU - unit.unitWidth / 2;

  // Place primary + welded spouse(s): [spouse0, u0, primary, u1, spouse1, ...]
  const allChildBatches: { unionId: string; children: DescendantUnit[] }[] = [];

  if (unit.spouses.length === 0) {
    addPersonNode(ctx, unit.primary, unitLeftU, rowV, unit.generation, { lineageSide: 'neutral' });
    if (parentUnionIdToConnect) {
      addChildEdge(ctx, parentUnionIdToConnect, unit.primary.id);
    }
    for (const su of unit.soloUnions) {
      placeSingleParentUnion(ctx, su.union, unit.primary.id, su.primarySlot, unitLeftU, rowV);
      allChildBatches.push({ unionId: su.union.id, children: su.children });
    }
  } else if (unit.spouses.length === 1) {
    const sp = unit.spouses[0];
    const spU = unitLeftU + ctx.cardU + COUPLE_GAP;
    addPersonNode(ctx, unit.primary, unitLeftU, rowV, unit.generation, { lineageSide: 'neutral' });
    addPersonNode(ctx, sp.person, spU, rowV, unit.generation, { lineageSide: 'neutral' });
    placeWeldedPairUnion(
      ctx,
      sp.union,
      unit.primary.id,
      sp.primarySlot,
      sp.person.id,
      sp.spouseSlot,
      unitLeftU,
      rowV
    );
    if (parentUnionIdToConnect) {
      addChildEdge(ctx, parentUnionIdToConnect, unit.primary.id);
    }
    allChildBatches.push({
      unionId: sp.union.id,
      children: unit.pairChildrenByUnionId.get(sp.union.id) ?? [],
    });
    for (const su of unit.soloUnions) {
      placeSingleParentUnion(ctx, su.union, unit.primary.id, su.primarySlot, unitLeftU, rowV);
      allChildBatches.push({ unionId: su.union.id, children: su.children });
    }
  } else {
    // 2+ conjoints : place le 1er conjoint à gauche du primary, le 2e à droite, et les suivants à la suite
    const leftSpouse = unit.spouses[0];
    const primaryU = unitLeftU + ctx.cardU + COUPLE_GAP;
    const rightSpouse = unit.spouses[1];
    const rightSpouseU = primaryU + ctx.cardU + COUPLE_GAP;

    addPersonNode(ctx, leftSpouse.person, unitLeftU, rowV, unit.generation, {
      lineageSide: 'neutral',
    });
    addPersonNode(ctx, unit.primary, primaryU, rowV, unit.generation, { lineageSide: 'neutral' });
    addPersonNode(ctx, rightSpouse.person, rightSpouseU, rowV, unit.generation, {
      lineageSide: 'neutral',
    });

    placeWeldedPairUnion(
      ctx,
      leftSpouse.union,
      leftSpouse.person.id,
      leftSpouse.spouseSlot,
      unit.primary.id,
      leftSpouse.primarySlot,
      unitLeftU,
      rowV
    );
    placeWeldedPairUnion(
      ctx,
      rightSpouse.union,
      unit.primary.id,
      rightSpouse.primarySlot,
      rightSpouse.person.id,
      rightSpouse.spouseSlot,
      primaryU,
      rowV
    );

    if (parentUnionIdToConnect) {
      addChildEdge(ctx, parentUnionIdToConnect, unit.primary.id);
    }

    allChildBatches.push({
      unionId: leftSpouse.union.id,
      children: unit.pairChildrenByUnionId.get(leftSpouse.union.id) ?? [],
    });
    allChildBatches.push({
      unionId: rightSpouse.union.id,
      children: unit.pairChildrenByUnionId.get(rightSpouse.union.id) ?? [],
    });

    let cursorU = rightSpouseU + ctx.cardU + COUPLE_GAP;
    for (let i = 2; i < unit.spouses.length; i += 1) {
      const extra = unit.spouses[i];
      addPersonNode(ctx, extra.person, cursorU, rowV, unit.generation, { lineageSide: 'neutral' });
      const uNodeU = cursorU - COUPLE_GAP / 2 - UNION_SIZE / 2;
      const uNodeV = rowV + ctx.cardV + 14;
      addUnionNode(ctx, extra.union, uNodeU, uNodeV, false);
      addPartnerEdge(ctx, extra.primarySlot, unit.primary.id, extra.union.id, 'above-union');
      addPartnerEdge(ctx, extra.spouseSlot, extra.person.id, extra.union.id, 'above-union');
      allChildBatches.push({
        unionId: extra.union.id,
        children: unit.pairChildrenByUnionId.get(extra.union.id) ?? [],
      });
      cursorU += ctx.cardU + COUPLE_GAP;
    }

    for (const su of unit.soloUnions) {
      placeSingleParentUnion(ctx, su.union, unit.primary.id, su.primarySlot, primaryU, rowV);
      allChildBatches.push({ unionId: su.union.id, children: su.children });
    }
  }

  // Place les enfants côte à côte centrés sous l'unité
  let childCursorU = centerU - unit.childrenTotalWidth / 2;
  for (const batch of allChildBatches) {
    for (const childUnit of batch.children) {
      const childCenterU = childCursorU + childUnit.subtreeWidth / 2;
      placeDescendantSubtree(ctx, childUnit, childCenterU, batch.unionId);
      childCursorU += childUnit.subtreeWidth + SUBTREE_GAP;
    }
  }
}

function buildHourglassLayout(
  data: GenealogyData,
  options: TreeLayoutOptions,
  mediaCountByPerson: Map<string, number>
): { nodes: Node[]; edges: Edge[] } {
  const focusId = resolveDefaultFocusPersonId(data, options.focusPersonId);
  if (!focusId) return { nodes: [], edges: [] };

  const peopleById = new Map(data.people.map((p) => [p.id, p]));
  const focusPerson = peopleById.get(focusId);
  if (!focusPerson) return { nodes: [], edges: [] };

  const ctx = createBuilderContext(options.direction, mediaCountByPerson, focusId);
  const maxAncestorDepth = options.ancestorDepth === 'all' ? 12 : options.ancestorDepth;
  const maxDescendantDepth = options.descendantDepth === 'all' ? 8 : options.descendantDepth;
  const reservedIds = new Set<string>([focusId]);

  // 1. Conjoints et unions directes de la personne centrale
  const focusUnions = data.unions.filter(
    (u) => u.partner1Id === focusId || u.partner2Id === focusId
  );
  const focusSpouses: {
    person: Person;
    union: Union;
    primarySlot: 'p1' | 'p2';
    spouseSlot: 'p1' | 'p2';
  }[] = [];
  const focusSoloUnions: { union: Union; primarySlot: 'p1' | 'p2' }[] = [];

  for (const union of focusUnions) {
    const isP1 = union.partner1Id === focusId;
    const primarySlot: 'p1' | 'p2' = isP1 ? 'p1' : 'p2';
    const spouseSlot: 'p1' | 'p2' = isP1 ? 'p2' : 'p1';
    const spouseId = isP1 ? union.partner2Id : union.partner1Id;
    const spouse = spouseId && !reservedIds.has(spouseId) ? peopleById.get(spouseId) : undefined;
    if (spouse) {
      reservedIds.add(spouse.id);
      focusSpouses.push({ person: spouse, union, primarySlot, spouseSlot });
    } else if (union.childrenIds.length > 0) {
      focusSoloUnions.push({ union, primarySlot });
    }
  }

  // 2. Fratrie de la personne centrale (depuis son union parentale principale)
  const parentUnion = findPrimaryParentUnion(focusId, data.unions, peopleById);
  const siblingIds = parentUnion
    ? sortPeopleByBirthYear(
        parentUnion.childrenIds.filter((cid) => cid !== focusId && !reservedIds.has(cid)),
        peopleById
      )
    : [];
  const siblings = siblingIds
    .map((id) => peopleById.get(id))
    .filter((p): p is Person => Boolean(p));
  for (const sib of siblings) {
    reservedIds.add(sib.id);
  }

  // Répartir fratrie : moitié gauche, moitié droite autour du bloc central (focus + conjoints)
  const leftSiblings = siblings.slice(0, Math.ceil(siblings.length / 2));
  const rightSiblings = siblings.slice(Math.ceil(siblings.length / 2));

  // Positionner la personne centrale à u = -cardU/2 (centre en 0)
  const focusU = -ctx.cardU / 2;
  addPersonNode(ctx, focusPerson, focusU, 0, 0, { lineageSide: 'center' });

  let blockLeftEdge = focusU;
  let blockRightEdge = focusU + ctx.cardU;

  const childBatches: { unionId: string; childIds: string[] }[] = [];

  if (focusSpouses.length === 1) {
    const sp = focusSpouses[0];
    const spU = focusU + ctx.cardU + COUPLE_GAP;
    addPersonNode(ctx, sp.person, spU, 0, 0, { lineageSide: 'neutral' });
    placeWeldedPairUnion(
      ctx,
      sp.union,
      focusId,
      sp.primarySlot,
      sp.person.id,
      sp.spouseSlot,
      focusU,
      0
    );
    blockRightEdge = spU + ctx.cardU;
    childBatches.push({
      unionId: sp.union.id,
      childIds: sortPeopleByBirthYear(sp.union.childrenIds, peopleById),
    });
  } else if (focusSpouses.length >= 2) {
    const leftSp = focusSpouses[0];
    const rightSp = focusSpouses[1];
    const leftSpU = focusU - COUPLE_GAP - ctx.cardU;
    const rightSpU = focusU + ctx.cardU + COUPLE_GAP;

    addPersonNode(ctx, leftSp.person, leftSpU, 0, 0, { lineageSide: 'neutral' });
    addPersonNode(ctx, rightSp.person, rightSpU, 0, 0, { lineageSide: 'neutral' });

    placeWeldedPairUnion(
      ctx,
      leftSp.union,
      leftSp.person.id,
      leftSp.spouseSlot,
      focusId,
      leftSp.primarySlot,
      leftSpU,
      0
    );
    placeWeldedPairUnion(
      ctx,
      rightSp.union,
      focusId,
      rightSp.primarySlot,
      rightSp.person.id,
      rightSp.spouseSlot,
      focusU,
      0
    );

    blockLeftEdge = leftSpU;
    blockRightEdge = rightSpU + ctx.cardU;

    childBatches.push({
      unionId: leftSp.union.id,
      childIds: sortPeopleByBirthYear(leftSp.union.childrenIds, peopleById),
    });
    childBatches.push({
      unionId: rightSp.union.id,
      childIds: sortPeopleByBirthYear(rightSp.union.childrenIds, peopleById),
    });

    let extraCursorU = blockRightEdge + COUPLE_GAP;
    for (let i = 2; i < focusSpouses.length; i += 1) {
      const extra = focusSpouses[i];
      addPersonNode(ctx, extra.person, extraCursorU, 0, 0, { lineageSide: 'neutral' });
      const uNodeU = extraCursorU - COUPLE_GAP / 2 - UNION_SIZE / 2;
      addUnionNode(ctx, extra.union, uNodeU, ctx.cardV + 14, false);
      addPartnerEdge(ctx, extra.primarySlot, focusId, extra.union.id, 'above-union');
      addPartnerEdge(ctx, extra.spouseSlot, extra.person.id, extra.union.id, 'above-union');
      childBatches.push({
        unionId: extra.union.id,
        childIds: sortPeopleByBirthYear(extra.union.childrenIds, peopleById),
      });
      blockRightEdge = extraCursorU + ctx.cardU;
      extraCursorU += ctx.cardU + COUPLE_GAP;
    }
  }

  for (const su of focusSoloUnions) {
    placeSingleParentUnion(ctx, su.union, focusId, su.primarySlot, focusU, 0);
    childBatches.push({
      unionId: su.union.id,
      childIds: sortPeopleByBirthYear(su.union.childrenIds, peopleById),
    });
  }

  // Placer la fratrie à gauche et à droite du bloc central
  let leftSibCursor = blockLeftEdge - SIBLING_GAP;
  for (let i = leftSiblings.length - 1; i >= 0; i -= 1) {
    const sib = leftSiblings[i];
    const sibU = leftSibCursor - ctx.cardU;
    addPersonNode(ctx, sib, sibU, 0, 0, { lineageSide: 'neutral' });
    leftSibCursor = sibU - SIBLING_GAP;
  }

  let rightSibCursor = blockRightEdge + SIBLING_GAP;
  for (const sib of rightSiblings) {
    addPersonNode(ctx, sib, rightSibCursor, 0, 0, { lineageSide: 'neutral' });
    rightSibCursor += ctx.cardU + SIBLING_GAP;
  }

  // 3. Ancêtres directs (Gén. -1 à -maxAncestorDepth)
  if (parentUnion) {
    const hasParentPartner =
      (parentUnion.partner1Id && peopleById.has(parentUnion.partner1Id)) ||
      (parentUnion.partner2Id && peopleById.has(parentUnion.partner2Id));

    if (hasParentPartner && maxAncestorDepth >= 1) {
      const ancestorTree = buildAncestorTree(
        focusId,
        1,
        -1,
        maxAncestorDepth,
        data.unions,
        peopleById,
        reservedIds
      );
      if (ancestorTree) {
        measureAncestorTree(ancestorTree, ctx.cardU);
        placeAncestorTree(ctx, ancestorTree, 0, focusId);
        for (const sib of siblings) {
          addChildEdge(ctx, parentUnion.id, sib.id);
        }
      }
    } else if (!hasParentPartner && siblings.length > 0) {
      // Fratrie sans parents renseignés : petit nœud d'union centré au-dessus
      const unionV = -ctx.rowStep / 2 - UNION_SIZE / 2;
      addUnionNode(ctx, parentUnion, -UNION_SIZE / 2, unionV, false);
      addChildEdge(ctx, parentUnion.id, focusId);
      for (const sib of siblings) {
        addChildEdge(ctx, parentUnion.id, sib.id);
      }
    }
  }

  // 4. Descendants (Gén. +1 à +maxDescendantDepth)
  if (maxDescendantDepth >= 1) {
    const renderedBatches: { unionId: string; units: DescendantUnit[] }[] = [];
    let totalDescWidth = 0;
    let descCount = 0;

    for (const batch of childBatches) {
      const units: DescendantUnit[] = [];
      for (const cid of batch.childIds) {
        if (reservedIds.has(cid)) continue;
        reservedIds.add(cid);
        const unit = buildDescendantSubtree(
          cid,
          1,
          maxDescendantDepth,
          data.unions,
          peopleById,
          reservedIds,
          ctx.cardU
        );
        if (unit) {
          units.push(unit);
          totalDescWidth += unit.subtreeWidth;
          descCount += 1;
        }
      }
      if (units.length > 0) {
        renderedBatches.push({ unionId: batch.unionId, units });
      }
    }

    if (descCount > 1) {
      totalDescWidth += (descCount - 1) * SUBTREE_GAP;
    }

    const focusBlockCenter = (blockLeftEdge + blockRightEdge) / 2;
    let cursorU = focusBlockCenter - totalDescWidth / 2;
    for (const batch of renderedBatches) {
      for (const unit of batch.units) {
        const unitCenterU = cursorU + unit.subtreeWidth / 2;
        placeDescendantSubtree(ctx, unit, unitCenterU, batch.unionId);
        cursorU += unit.subtreeWidth + SUBTREE_GAP;
      }
    }
  }

  populateHiddenCounts(ctx, data, { includeChildren: true });
  addGenerationMarkers(ctx);

  return { nodes: ctx.nodes, edges: ctx.edges };
}

interface FamilySuperNode {
  id: string;
  kind: 'people' | 'orphan-union';
  orderedPeopleIds: string[];
  weldedUnions: {
    union: Union;
    leftIdx: number;
    leftSlot: 'p1' | 'p2';
    rightIdx: number;
    rightSlot: 'p1' | 'p2';
  }[];
  extraPairUnions: {
    union: Union;
    p1Slot: 'p1' | 'p2';
    p2Slot: 'p1' | 'p2';
    p1Id: string;
    p2Id: string;
  }[];
  soloUnions: { union: Union; partnerId: string; slot: 'p1' | 'p2' }[];
  orphanUnion?: Union;
  widthU: number;
  heightV: number;
}

function buildFullTreeLayout(
  data: GenealogyData,
  options: TreeLayoutOptions,
  mediaCountByPerson: Map<string, number>
): { nodes: Node[]; edges: Edge[] } {
  if (data.people.length === 0) return { nodes: [], edges: [] };

  const ctx = createBuilderContext(options.direction, mediaCountByPerson, options.focusPersonId);
  const peopleById = new Map(data.people.map((p) => [p.id, p]));
  const personIds = new Set(peopleById.keys());

  // Construire les composantes connexes de couples (unions à 2 partenaires)
  const adjacency = new Map<string, Union[]>();
  for (const person of data.people) adjacency.set(person.id, []);
  for (const union of data.unions) {
    if (
      union.partner1Id &&
      union.partner2Id &&
      personIds.has(union.partner1Id) &&
      personIds.has(union.partner2Id)
    ) {
      adjacency.get(union.partner1Id)?.push(union);
      adjacency.get(union.partner2Id)?.push(union);
    }
  }

  const visited = new Set<string>();
  const superNodes: FamilySuperNode[] = [];
  const personToSuperNode = new Map<string, string>();
  const unionToSuperNode = new Map<string, string>();

  const sortedPeople = [...data.people].sort((a, b) => {
    const ya = a.birthYear ?? 9999;
    const yb = b.birthYear ?? 9999;
    if (ya !== yb) return ya - yb;
    return a.id.localeCompare(b.id);
  });

  for (const startPerson of sortedPeople) {
    if (visited.has(startPerson.id)) continue;

    // BFS pour récupérer toute la composante conjugale
    const componentSet = new Set<string>([startPerson.id]);
    const queue: string[] = [startPerson.id];
    const componentUnions = new Map<string, Union>();

    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const u of adjacency.get(current) ?? []) {
        componentUnions.set(u.id, u);
        const other = u.partner1Id === current ? u.partner2Id! : u.partner1Id!;
        if (!componentSet.has(other)) {
          componentSet.add(other);
          queue.push(other);
        }
      }
    }

    for (const id of componentSet) visited.add(id);

    // Ordonner la composante : couple de 2 = père à gauche / mère à droite ; chaîne de 3 = pivot au centre
    let orderedPeopleIds: string[];
    const unionList = Array.from(componentUnions.values());

    if (componentSet.size === 1) {
      orderedPeopleIds = [startPerson.id];
    } else if (componentSet.size === 2 && unionList.length >= 1) {
      const ord = orderCouplePartners(unionList[0], peopleById);
      const ids = [ord.fatherId, ord.motherId].filter((id): id is string => Boolean(id));
      for (const id of componentSet) {
        if (!ids.includes(id)) ids.push(id);
      }
      orderedPeopleIds = ids;
    } else {
      // Trouver la personne avec le plus de unions conjugales (pivot de remariage)
      const degree = (id: string) => (adjacency.get(id) ?? []).length;
      const pivot = Array.from(componentSet).sort((a, b) => degree(b) - degree(a))[0];
      const neighbors = new Set<string>();
      for (const u of adjacency.get(pivot) ?? []) {
        const other = u.partner1Id === pivot ? u.partner2Id! : u.partner1Id!;
        if (other !== pivot) neighbors.add(other);
      }
      const neighborList = Array.from(neighbors);
      const left = neighborList.slice(0, Math.ceil(neighborList.length / 2));
      const right = neighborList.slice(Math.ceil(neighborList.length / 2));
      orderedPeopleIds = [...left, pivot, ...right];
      for (const id of componentSet) {
        if (!orderedPeopleIds.includes(id)) orderedPeopleIds.push(id);
      }
    }

    const indexByPerson = new Map<string, number>();
    orderedPeopleIds.forEach((id, idx) => indexByPerson.set(id, idx));

    const weldedUnions: FamilySuperNode['weldedUnions'] = [];
    const extraPairUnions: FamilySuperNode['extraPairUnions'] = [];
    const usedAdjacentSlots = new Set<number>();

    for (const u of unionList) {
      const idx1 = indexByPerson.get(u.partner1Id!)!;
      const idx2 = indexByPerson.get(u.partner2Id!)!;
      const leftIdx = Math.min(idx1, idx2);
      const rightIdx = Math.max(idx1, idx2);
      const leftSlot: 'p1' | 'p2' = idx1 < idx2 ? 'p1' : 'p2';
      const rightSlot: 'p1' | 'p2' = idx1 < idx2 ? 'p2' : 'p1';

      if (rightIdx === leftIdx + 1 && !usedAdjacentSlots.has(leftIdx)) {
        usedAdjacentSlots.add(leftIdx);
        weldedUnions.push({ union: u, leftIdx, leftSlot, rightIdx, rightSlot });
      } else {
        extraPairUnions.push({
          union: u,
          p1Id: u.partner1Id!,
          p2Id: u.partner2Id!,
          p1Slot: 'p1',
          p2Slot: 'p2',
        });
      }
    }

    const soloUnions: FamilySuperNode['soloUnions'] = [];
    for (const u of data.unions) {
      const hasP1 = Boolean(u.partner1Id && personIds.has(u.partner1Id));
      const hasP2 = Boolean(u.partner2Id && personIds.has(u.partner2Id));
      if (hasP1 && hasP2) continue;
      if (!hasP1 && !hasP2) continue;
      const partnerId = (hasP1 ? u.partner1Id : u.partner2Id)!;
      const slot: 'p1' | 'p2' = hasP1 ? 'p1' : 'p2';
      if (componentSet.has(partnerId)) {
        soloUnions.push({ union: u, partnerId, slot });
      }
    }

    const superId = `fam-${orderedPeopleIds[0]}`;
    const widthU =
      orderedPeopleIds.length * ctx.cardU +
      Math.max(0, orderedPeopleIds.length - 1) * COUPLE_GAP;
    const heightV = ctx.cardV + (soloUnions.length > 0 || extraPairUnions.length > 0 ? 32 : 0);

    for (const id of orderedPeopleIds) personToSuperNode.set(id, superId);
    for (const wu of weldedUnions) unionToSuperNode.set(wu.union.id, superId);
    for (const eu of extraPairUnions) unionToSuperNode.set(eu.union.id, superId);
    for (const su of soloUnions) unionToSuperNode.set(su.union.id, superId);

    superNodes.push({
      id: superId,
      kind: 'people',
      orderedPeopleIds,
      weldedUnions,
      extraPairUnions,
      soloUnions,
      widthU,
      heightV,
    });
  }

  // Unions sans aucun partenaire (fratries orphelines)
  for (const union of data.unions) {
    const hasP1 = Boolean(union.partner1Id && personIds.has(union.partner1Id));
    const hasP2 = Boolean(union.partner2Id && personIds.has(union.partner2Id));
    if (hasP1 || hasP2) continue;
    const superId = `orphan-${union.id}`;
    unionToSuperNode.set(union.id, superId);
    superNodes.push({
      id: superId,
      kind: 'orphan-union',
      orderedPeopleIds: [],
      weldedUnions: [],
      extraPairUnions: [],
      soloUnions: [],
      orphanUnion: union,
      widthU: UNION_SIZE,
      heightV: UNION_SIZE,
    });
  }

  // Layout Dagre sur les super-nœuds (couples soudés impossibles à séparer)
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: options.direction,
    ranker: 'network-simplex',
    nodesep: 48,
    ranksep: options.direction === 'TB' ? 76 : 96,
    edgesep: 24,
    marginx: 40,
    marginy: 40,
  });

  for (const sn of superNodes) {
    g.setNode(sn.id, {
      width: options.direction === 'TB' ? sn.widthU : sn.heightV,
      height: options.direction === 'TB' ? sn.heightV : sn.widthU,
    });
  }

  const dagreEdgeKeys = new Set<string>();
  for (const union of data.unions) {
    const parentSuperId = unionToSuperNode.get(union.id);
    if (!parentSuperId) continue;
    for (const childId of union.childrenIds) {
      const childSuperId = personToSuperNode.get(childId);
      if (!childSuperId || childSuperId === parentSuperId) continue;
      const key = `${parentSuperId}->${childSuperId}`;
      if (dagreEdgeKeys.has(key)) continue;
      dagreEdgeKeys.add(key);
      g.setEdge(parentSuperId, childSuperId, { weight: 2 });
    }
  }

  dagre.layout(g);

  // Déplier chaque super-nœud en coordonnées exactes avec couples soudés à 24px
  for (const sn of superNodes) {
    const pos = g.node(sn.id);
    const centerU = options.direction === 'TB' ? pos.x : pos.y;
    const centerV = options.direction === 'TB' ? pos.y : pos.x;
    const topV = centerV - sn.heightV / 2;

    if (sn.kind === 'orphan-union' && sn.orphanUnion) {
      addUnionNode(ctx, sn.orphanUnion, centerU - UNION_SIZE / 2, centerV - UNION_SIZE / 2, false);
      continue;
    }

    const leftU = centerU - sn.widthU / 2;
    const personUById = new Map<string, number>();

    sn.orderedPeopleIds.forEach((pid, idx) => {
      const person = peopleById.get(pid);
      if (!person) return;
      const pU = leftU + idx * (ctx.cardU + COUPLE_GAP);
      personUById.set(pid, pU);
      addPersonNode(ctx, person, pU, topV, null, {
        lineageSide: pid === options.focusPersonId ? 'center' : 'neutral',
      });
    });

    for (const wu of sn.weldedUnions) {
      const leftPid = sn.orderedPeopleIds[wu.leftIdx];
      const rightPid = sn.orderedPeopleIds[wu.rightIdx];
      const lpU = personUById.get(leftPid);
      if (lpU === undefined) continue;
      placeWeldedPairUnion(ctx, wu.union, leftPid, wu.leftSlot, rightPid, wu.rightSlot, lpU, topV);
    }

    for (const eu of sn.extraPairUnions) {
      const u1 = personUById.get(eu.p1Id) ?? centerU;
      const u2 = personUById.get(eu.p2Id) ?? centerU;
      const unionU = (u1 + u2) / 2 + (ctx.cardU - UNION_SIZE) / 2;
      const unionV = topV + ctx.cardV + 12;
      addUnionNode(ctx, eu.union, unionU, unionV, false);
      addPartnerEdge(ctx, eu.p1Slot, eu.p1Id, eu.union.id, 'above-union');
      addPartnerEdge(ctx, eu.p2Slot, eu.p2Id, eu.union.id, 'above-union');
    }

    for (const su of sn.soloUnions) {
      const pU = personUById.get(su.partnerId);
      if (pU === undefined) continue;
      placeSingleParentUnion(ctx, su.union, su.partnerId, su.slot, pU, topV);
    }
  }

  // Ajouter toutes les arêtes union -> enfant en smoothstep orthogonal
  for (const union of data.unions) {
    if (!ctx.placedUnionIds.has(union.id)) continue;
    for (const childId of union.childrenIds) {
      if (!ctx.placedPersonIds.has(childId)) continue;
      addChildEdge(ctx, union.id, childId);
    }
  }

  return { nodes: ctx.nodes, edges: ctx.edges };
}

export function buildTreeLayout(
  data: GenealogyData,
  options: TreeLayoutOptions
): { nodes: Node[]; edges: Edge[] } {
  if (data.people.length === 0) {
    return { nodes: [], edges: [] };
  }

  const mediaCountByPerson = buildMediaCountMap(data);
  const workingData = options.hideEmptyUnknowns
    ? filterEmptyUnknowns(data, options.focusPersonId, mediaCountByPerson)
    : data;

  if (options.mode === 'ancestors') {
    return buildAncestorsSosaLayout(workingData, options, mediaCountByPerson);
  }
  if (options.mode === 'hourglass') {
    return buildHourglassLayout(workingData, options, mediaCountByPerson);
  }
  return buildFullTreeLayout(workingData, options, mediaCountByPerson);
}

export function computeDirectLineage(
  focusPersonId: string | null,
  people: Person[],
  unions: Union[]
): LineageResult | null {
  if (!focusPersonId) return null;
  const personIds = new Set<string>();
  const existingPersonIds = new Set(people.map((p) => p.id));
  if (!existingPersonIds.has(focusPersonId)) return null;

  const unionIds = new Set<string>();
  const edgeIds = new Set<string>();
  personIds.add(focusPersonId);

  const ascQueue: string[] = [focusPersonId];
  const visitedAsc = new Set<string>([focusPersonId]);
  while (ascQueue.length > 0) {
    const currentId = ascQueue.shift()!;
    for (const union of unions) {
      if (!union.childrenIds.includes(currentId)) continue;
      unionIds.add(union.id);
      edgeIds.add(childEdgeId(union.id, currentId));

      if (union.partner1Id && existingPersonIds.has(union.partner1Id)) {
        personIds.add(union.partner1Id);
        edgeIds.add(partnerEdgeId('p1', union.id));
        if (!visitedAsc.has(union.partner1Id)) {
          visitedAsc.add(union.partner1Id);
          ascQueue.push(union.partner1Id);
        }
      }
      if (union.partner2Id && existingPersonIds.has(union.partner2Id)) {
        personIds.add(union.partner2Id);
        edgeIds.add(partnerEdgeId('p2', union.id));
        if (!visitedAsc.has(union.partner2Id)) {
          visitedAsc.add(union.partner2Id);
          ascQueue.push(union.partner2Id);
        }
      }
    }
  }

  const descQueue: string[] = [focusPersonId];
  const visitedDesc = new Set<string>([focusPersonId]);
  while (descQueue.length > 0) {
    const currentId = descQueue.shift()!;
    for (const union of unions) {
      const isP1 = union.partner1Id === currentId;
      const isP2 = union.partner2Id === currentId;
      if (!isP1 && !isP2) continue;

      unionIds.add(union.id);
      if (isP1) edgeIds.add(partnerEdgeId('p1', union.id));
      if (isP2) edgeIds.add(partnerEdgeId('p2', union.id));

      for (const childId of union.childrenIds) {
        if (!existingPersonIds.has(childId)) continue;
        personIds.add(childId);
        edgeIds.add(childEdgeId(union.id, childId));
        if (!visitedDesc.has(childId)) {
          visitedDesc.add(childId);
          descQueue.push(childId);
        }
      }
    }
  }

  return { personIds, unionIds, edgeIds };
}

export function countGenerations(people: Person[], unions: Union[]): number {
  if (people.length === 0) return 0;

  const existingIds = new Set(people.map((p) => p.id));
  const parentsMap = new Map<string, string[]>();
  for (const person of people) {
    parentsMap.set(person.id, []);
  }

  for (const union of unions) {
    for (const childId of union.childrenIds) {
      if (!existingIds.has(childId)) continue;
      const list = parentsMap.get(childId) ?? [];
      if (union.partner1Id && existingIds.has(union.partner1Id)) {
        list.push(union.partner1Id);
      }
      if (union.partner2Id && existingIds.has(union.partner2Id)) {
        list.push(union.partner2Id);
      }
      parentsMap.set(childId, list);
    }
  }

  const memo = new Map<string, number>();
  const visiting = new Set<string>();

  function depthOf(personId: string): number {
    if (memo.has(personId)) return memo.get(personId)!;
    if (visiting.has(personId)) return 1;
    visiting.add(personId);

    const parents = parentsMap.get(personId) ?? [];
    let best = 1;
    for (const parentId of parents) {
      best = Math.max(best, depthOf(parentId) + 1);
    }

    visiting.delete(personId);
    memo.set(personId, best);
    return best;
  }

  let maxGen = 1;
  for (const person of people) {
    maxGen = Math.max(maxGen, depthOf(person.id));
  }
  return maxGen;
}

export function applyLineageVisuals(
  nodes: Node[],
  edges: Edge[],
  activeLineage: LineageResult | null,
  selectedPersonId: string | null,
  hoveredPersonId: string | null
): { nodes: Node[]; edges: Edge[] } {
  const hasFocus = activeLineage !== null;

  const updatedNodes = nodes.map((node) => {
    if (node.type === 'personNode') {
      const data = node.data as PersonNodeData;
      const isSelected = node.id === selectedPersonId;
      const isHovered = node.id === hoveredPersonId;
      const isInLineage = hasFocus ? activeLineage.personIds.has(node.id) : false;
      const isDimmed = hasFocus && !isInLineage;

      if (
        data.isSelected === isSelected &&
        data.isHovered === isHovered &&
        data.isInLineage === isInLineage &&
        data.isDimmed === isDimmed
      ) {
        return node;
      }

      return {
        ...node,
        data: {
          ...data,
          isSelected,
          isHovered,
          isInLineage,
          isDimmed,
        } satisfies PersonNodeData,
      };
    }

    if (node.type === 'unionNode') {
      const data = node.data as UnionNodeData;
      const isInLineage = hasFocus ? activeLineage.unionIds.has(node.id) : false;
      const isDimmed = hasFocus && !isInLineage;

      if (data.isInLineage === isInLineage && data.isDimmed === isDimmed) {
        return node;
      }

      return {
        ...node,
        data: {
          ...data,
          isInLineage,
          isDimmed,
        } satisfies UnionNodeData,
      };
    }

    return node;
  });

  const updatedEdges = edges.map((edge) => {
    const isPartnerEdge = edge.id.startsWith('e-p1-') || edge.id.startsWith('e-p2-');
    const isInLineage = hasFocus ? activeLineage.edgeIds.has(edge.id) : false;
    const isDimmed = hasFocus && !isInLineage;

    const stroke = isInLineage
      ? isPartnerEdge
        ? '#B08D57'
        : '#2D5A4C'
      : isPartnerEdge
        ? '#C8BFA9'
        : '#9EA8A1';

    const strokeWidth = isInLineage ? 2.5 : 1.65;
    const opacity = isDimmed ? 0.18 : 1;

    return {
      ...edge,
      zIndex: isInLineage ? 5 : 1,
      style: {
        ...edge.style,
        stroke,
        strokeWidth,
        opacity,
      },
    };
  });

  return { nodes: updatedNodes, edges: updatedEdges };
}
