import { DEMO_DATA } from '../data/demoData';
import { getSupabaseClient } from '../lib/supabase';
import type {
  ArchiveCategory,
  ArtifactAnnotation,
  Gender,
  GenealogyData,
  MediaItem,
  MediaType,
  NarrativeBlock,
  NarrativeChapter,
  Person,
  TimelineEntry,
  Union,
  UnionType,
} from '../types/genealogy';
import { generateId, getTodayIsoDate } from '../utils/formatters';
import {
  VALID_UNION_TYPES,
  cloneGenealogyData,
  getRemovedStoragePaths,
  remapDataToUuids,
  sanitizeGenealogyData,
} from '../utils/genealogyGraph';
import {
  deleteStorageFiles,
  resolveSignedUrls,
  uploadDataUrlAsAvatar,
  uploadDataUrlAsMedia,
} from './storageService';

/**
 * Schémas exacts des 4 tables PostgreSQL dans Supabase :
 * - persons
 * - unions
 * - union_children
 * - media_items
 */

export interface PersonRow {
  id: string;
  first_name: string;
  middle_names: string | null;
  last_name: string;
  maiden_name: string | null;
  gender: Gender;
  birth_date_text: string | null;
  birth_year: number | null;
  birth_place: string | null;
  birth_lat: number | null;
  birth_lng: number | null;
  death_date_text: string | null;
  death_year: number | null;
  death_place: string | null;
  is_living: boolean;
  occupation: string | null;
  bio: string | null;
  ai_story: string | null;
  avatar_path: string | null;
}

export interface UnionRow {
  id: string;
  partner_1_id: string | null;
  partner_2_id: string | null;
  union_type: UnionType;
  start_date_text: string | null;
  start_year: number | null;
  start_place: string | null;
  end_date_text: string | null;
}

export interface UnionChildRow {
  union_id: string;
  child_id: string;
  relationship_type: string;
}

export interface MediaItemRow {
  id: string;
  person_id: string;
  type: MediaType;
  category?: ArchiveCategory | null;
  title: string;
  summary?: string | null;
  file_path: string | null;
  external_url: string | null;
  date_text: string | null;
  event_year?: number | null;
  place?: string | null;
  archive_ref: string | null;
  transcription: string | null;
  translation?: string | null;
}

export interface ArtifactAnnotationRow {
  id: string;
  media_id: string;
  person_id: string | null;
  label: string;
  date_label: string | null;
  description: string | null;
  box_x: number;
  box_y: number;
  box_w: number;
  box_h: number;
  sort_order: number;
}

export interface TimelineEntryRow {
  id: string;
  year_start: number;
  year_end: number | null;
  title: string;
  excerpt: string;
  media_id: string | null;
  person_ids: string[] | null;
}

export interface NarrativeChapterRow {
  id: string;
  series_title: string;
  chapter_number: number;
  period_label: string | null;
  title: string;
  subtitle: string | null;
  content_blocks: NarrativeBlock[] | null;
  person_ids: string[] | null;
  created_at: string;
  updated_at: string;
}

export function mapPersonToRow(person: Person): PersonRow {
  return {
    id: person.id,
    first_name: person.firstName,
    middle_names: person.middleNames ?? null,
    last_name: person.lastName,
    maiden_name: person.maidenName ?? null,
    gender: person.gender,
    birth_date_text: person.birthDateText ?? null,
    birth_year: person.birthYear ?? null,
    birth_place: person.birthPlace ?? null,
    birth_lat: person.birthLat ?? null,
    birth_lng: person.birthLng ?? null,
    death_date_text: person.isLiving ? null : person.deathDateText ?? null,
    death_year: person.isLiving ? null : person.deathYear ?? null,
    death_place: person.isLiving ? null : person.deathPlace ?? null,
    is_living: person.isLiving,
    occupation: person.occupation ?? null,
    bio: person.bio ?? null,
    ai_story: person.aiStory ?? null,
    avatar_path: person.avatarPath ?? null,
  };
}

export function mapRowToPerson(row: PersonRow, signedUrls?: Map<string, string>): Person {
  const avatarPath = row.avatar_path ?? undefined;
  const resolvedAvatarUrl =
    avatarPath && avatarPath.startsWith('http')
      ? avatarPath
      : avatarPath
        ? signedUrls?.get(avatarPath)
        : undefined;

  return {
    id: row.id,
    firstName: row.first_name,
    middleNames: row.middle_names ?? undefined,
    lastName: row.last_name,
    maidenName: row.maiden_name ?? undefined,
    gender: row.gender,
    birthDateText: row.birth_date_text ?? undefined,
    birthYear: row.birth_year ?? undefined,
    birthPlace: row.birth_place ?? undefined,
    birthLat: row.birth_lat ?? undefined,
    birthLng: row.birth_lng ?? undefined,
    deathDateText: row.death_date_text ?? undefined,
    deathYear: row.death_year ?? undefined,
    deathPlace: row.death_place ?? undefined,
    isLiving: Boolean(row.is_living),
    occupation: row.occupation ?? undefined,
    bio: row.bio ?? undefined,
    aiStory: row.ai_story ?? undefined,
    avatarPath,
    avatarUrl: resolvedAvatarUrl,
  };
}

export function mapUnionToRow(union: Union): UnionRow {
  return {
    id: union.id,
    partner_1_id: union.partner1Id ?? null,
    partner_2_id: union.partner2Id ?? null,
    union_type: VALID_UNION_TYPES.includes(union.unionType) ? union.unionType : 'unknown',
    start_date_text: union.startDateText ?? null,
    start_year: union.startYear ?? null,
    start_place: union.startPlace ?? null,
    end_date_text: union.endDateText ?? null,
  };
}

export function mapRowToUnion(row: UnionRow, childrenIds: string[]): Union {
  return {
    id: row.id,
    partner1Id: row.partner_1_id ?? undefined,
    partner2Id: row.partner_2_id ?? undefined,
    unionType: VALID_UNION_TYPES.includes(row.union_type) ? row.union_type : 'unknown',
    startDateText: row.start_date_text ?? undefined,
    startYear: row.start_year ?? undefined,
    startPlace: row.start_place ?? undefined,
    endDateText: row.end_date_text ?? undefined,
    childrenIds,
  };
}

export function mapMediaToRow(item: MediaItem): MediaItemRow {
  return {
    id: item.id,
    person_id: item.personId,
    type: item.type,
    category: item.category ?? null,
    title: item.title,
    summary: item.summary ?? null,
    file_path: item.filePath ?? null,
    external_url: item.externalUrl ?? null,
    date_text: item.dateText ?? null,
    event_year: item.eventYear ?? null,
    place: item.place ?? null,
    archive_ref: item.archiveRef ?? null,
    transcription: item.transcription ?? null,
    translation: item.translation ?? null,
  };
}

export function mapRowToMedia(row: MediaItemRow, signedUrls?: Map<string, string>): MediaItem {
  const filePath = row.file_path ?? undefined;
  const externalUrl = row.external_url ?? undefined;
  const resolvedUrl = filePath ? signedUrls?.get(filePath) ?? externalUrl : externalUrl;

  return {
    id: row.id,
    personId: row.person_id,
    type: row.type,
    category: row.category ?? undefined,
    title: row.title,
    summary: row.summary ?? undefined,
    filePath,
    externalUrl,
    url: resolvedUrl,
    dateText: row.date_text ?? undefined,
    eventYear: row.event_year ?? undefined,
    place: row.place ?? undefined,
    archiveRef: row.archive_ref ?? undefined,
    transcription: row.transcription ?? undefined,
    translation: row.translation ?? undefined,
  };
}

export function mapAnnotationToRow(annotation: ArtifactAnnotation): ArtifactAnnotationRow {
  return {
    id: annotation.id,
    media_id: annotation.mediaId,
    person_id: annotation.personId ?? null,
    label: annotation.label,
    date_label: annotation.dateLabel ?? null,
    description: annotation.description ?? null,
    box_x: annotation.boxX,
    box_y: annotation.boxY,
    box_w: annotation.boxW,
    box_h: annotation.boxH,
    sort_order: annotation.sortOrder,
  };
}

export function mapRowToAnnotation(row: ArtifactAnnotationRow): ArtifactAnnotation {
  return {
    id: row.id,
    mediaId: row.media_id,
    personId: row.person_id ?? undefined,
    label: row.label,
    dateLabel: row.date_label ?? undefined,
    description: row.description ?? undefined,
    boxX: Number(row.box_x),
    boxY: Number(row.box_y),
    boxW: Number(row.box_w),
    boxH: Number(row.box_h),
    sortOrder: Number(row.sort_order ?? 0),
  };
}

export function mapTimelineEntryToRow(entry: TimelineEntry): TimelineEntryRow {
  return {
    id: entry.id,
    year_start: entry.yearStart,
    year_end: entry.yearEnd ?? null,
    title: entry.title,
    excerpt: entry.excerpt,
    media_id: entry.mediaId ?? null,
    person_ids: entry.personIds ?? [],
  };
}

export function mapRowToTimelineEntry(row: TimelineEntryRow): TimelineEntry {
  return {
    id: row.id,
    yearStart: Number(row.year_start),
    yearEnd: row.year_end != null ? Number(row.year_end) : undefined,
    title: row.title,
    excerpt: row.excerpt ?? '',
    mediaId: row.media_id ?? undefined,
    personIds: Array.isArray(row.person_ids) ? row.person_ids : [],
  };
}

export function mapNarrativeChapterToRow(chapter: NarrativeChapter): NarrativeChapterRow {
  return {
    id: chapter.id,
    series_title: chapter.seriesTitle,
    chapter_number: chapter.chapterNumber,
    period_label: chapter.periodLabel ?? null,
    title: chapter.title,
    subtitle: chapter.subtitle ?? null,
    content_blocks: Array.isArray(chapter.contentBlocks) ? chapter.contentBlocks : [],
    person_ids: Array.isArray(chapter.personIds) ? chapter.personIds : [],
    created_at: chapter.createdAt,
    updated_at: chapter.updatedAt,
  };
}

export function mapRowToNarrativeChapter(row: NarrativeChapterRow): NarrativeChapter {
  const blocks = Array.isArray(row.content_blocks) ? row.content_blocks : [];
  const personIds = Array.isArray(row.person_ids) ? row.person_ids : [];
  return {
    id: row.id,
    seriesTitle: row.series_title || 'Chroniques familiales',
    chapterNumber: Number(row.chapter_number ?? 1),
    periodLabel: row.period_label ?? undefined,
    title: row.title,
    subtitle: row.subtitle ?? undefined,
    contentBlocks: blocks,
    personIds,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatSupabaseError(context: string, message: string): Error {
  const lower = message.toLowerCase();
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return new Error(`Erreur réseau (${context}) : vérifiez votre connexion internet.`);
  }
  return new Error(`Erreur Supabase (${context}) : ${message}`);
}

export async function attachSignedUrls(data: GenealogyData): Promise<GenealogyData> {
  const paths: string[] = [];
  for (const p of data.people) {
    if (p.avatarPath && !p.avatarPath.startsWith('http')) paths.push(p.avatarPath);
  }
  for (const m of data.media) {
    if (m.filePath) paths.push(m.filePath);
  }

  const signedUrls = paths.length > 0 ? await resolveSignedUrls(paths) : new Map<string, string>();
  const cloned = cloneGenealogyData(data);

  cloned.people = cloned.people.map((person) => ({
    ...person,
    avatarUrl: person.avatarPath
      ? person.avatarPath.startsWith('http')
        ? person.avatarPath
        : signedUrls.get(person.avatarPath) ?? person.avatarUrl
      : person.avatarUrl,
  }));

  cloned.media = cloned.media.map((item) => ({
    ...item,
    url: item.filePath
      ? signedUrls.get(item.filePath) ?? item.externalUrl ?? item.url
      : item.externalUrl ?? item.url,
  }));

  return cloned;
}

export async function loadGenealogyData(): Promise<GenealogyData> {
  const supabase = getSupabaseClient();

  const [personsRes, unionsRes, childrenRes, mediaRes] = await Promise.all([
    supabase.from('persons').select('*'),
    supabase.from('unions').select('*'),
    supabase.from('union_children').select('*'),
    supabase.from('media_items').select('*'),
  ]);

  if (personsRes.error) throw formatSupabaseError('lecture persons', personsRes.error.message);
  if (unionsRes.error) throw formatSupabaseError('lecture unions', unionsRes.error.message);
  if (childrenRes.error)
    throw formatSupabaseError('lecture union_children', childrenRes.error.message);
  if (mediaRes.error) throw formatSupabaseError('lecture media_items', mediaRes.error.message);

  const personRows = (personsRes.data ?? []) as PersonRow[];
  const unionRows = (unionsRes.data ?? []) as UnionRow[];
  const childRows = (childrenRes.data ?? []) as UnionChildRow[];
  const mediaRows = (mediaRes.data ?? []) as MediaItemRow[];

  // Regrouper les enfants par union
  const childrenByUnion = new Map<string, string[]>();
  for (const row of childRows) {
    const list = childrenByUnion.get(row.union_id) ?? [];
    if (!list.includes(row.child_id)) list.push(row.child_id);
    childrenByUnion.set(row.union_id, list);
  }

  // Résoudre en batch toutes les URLs signées du bucket privé `family-media`
  const storagePaths: string[] = [];
  for (const row of personRows) {
    if (row.avatar_path && !row.avatar_path.startsWith('http')) storagePaths.push(row.avatar_path);
  }
  for (const row of mediaRows) {
    if (row.file_path) storagePaths.push(row.file_path);
  }

  const signedUrls =
    storagePaths.length > 0 ? await resolveSignedUrls(storagePaths) : new Map<string, string>();

  const people = personRows.map((row) => mapRowToPerson(row, signedUrls));
  const unions = unionRows.map((row) => mapRowToUnion(row, childrenByUnion.get(row.id) ?? []));
  const media = mediaRows.map((row) => mapRowToMedia(row, signedUrls));

  return sanitizeGenealogyData({
    version: 2,
    people,
    unions,
    media,
  });
}

function rowsEqual(a: object, b: object): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Synchronise le différentiel entre deux états `GenealogyData` vers PostgreSQL
 * en respectant strictement l'ordre des clés étrangères.
 */
export async function syncGenealogyDiff(
  previous: GenealogyData,
  next: GenealogyData,
  options: { deleteRemovedFiles?: boolean } = {}
): Promise<void> {
  const supabase = getSupabaseClient();
  const { deleteRemovedFiles = false } = options;

  // 1. Persons à upserter
  const prevPersonsMap = new Map(previous.people.map((p) => [p.id, mapPersonToRow(p)]));
  const nextPersonsRows = next.people.map(mapPersonToRow);
  const personsToUpsert = nextPersonsRows.filter((row) => {
    const prev = prevPersonsMap.get(row.id);
    return !prev || !rowsEqual(prev, row);
  });

  if (personsToUpsert.length > 0) {
    const { error } = await supabase.from('persons').upsert(personsToUpsert, { onConflict: 'id' });
    if (error) throw formatSupabaseError('écriture persons', error.message);
  }

  // 2. Unions à upserter (inclut la mise à null de partner_1_id / partner_2_id avant suppression d'une personne)
  const prevUnionsMap = new Map(previous.unions.map((u) => [u.id, mapUnionToRow(u)]));
  const nextUnionsRows = next.unions.map(mapUnionToRow);
  const unionsToUpsert = nextUnionsRows.filter((row) => {
    const prev = prevUnionsMap.get(row.id);
    return !prev || !rowsEqual(prev, row);
  });

  if (unionsToUpsert.length > 0) {
    const { error } = await supabase.from('unions').upsert(unionsToUpsert, { onConflict: 'id' });
    if (error) throw formatSupabaseError('écriture unions', error.message);
  }

  // 3. Diff des relations union_children
  const prevChildPairs = new Set<string>();
  for (const u of previous.unions) {
    for (const childId of u.childrenIds) {
      prevChildPairs.add(`${u.id}::${childId}`);
    }
  }

  const nextChildPairs = new Set<string>();
  const childRowsToInsert: UnionChildRow[] = [];
  for (const u of next.unions) {
    for (const childId of u.childrenIds) {
      const key = `${u.id}::${childId}`;
      nextChildPairs.add(key);
      if (!prevChildPairs.has(key)) {
        childRowsToInsert.push({
          union_id: u.id,
          child_id: childId,
          relationship_type: 'biological',
        });
      }
    }
  }

  const childPairsToDelete: { union_id: string; child_id: string }[] = [];
  for (const key of prevChildPairs) {
    if (!nextChildPairs.has(key)) {
      const [union_id, child_id] = key.split('::');
      childPairsToDelete.push({ union_id, child_id });
    }
  }

  if (childPairsToDelete.length > 0) {
    for (const pair of childPairsToDelete) {
      const { error } = await supabase
        .from('union_children')
        .delete()
        .eq('union_id', pair.union_id)
        .eq('child_id', pair.child_id);
      if (error) throw formatSupabaseError('suppression union_children', error.message);
    }
  }

  if (childRowsToInsert.length > 0) {
    const { error } = await supabase
      .from('union_children')
      .upsert(childRowsToInsert, { onConflict: 'union_id,child_id' });
    if (error) throw formatSupabaseError('écriture union_children', error.message);
  }

  // 4. Media items : suppression puis upsert
  const nextMediaIds = new Set(next.media.map((m) => m.id));
  const mediaIdsToDelete = previous.media
    .map((m) => m.id)
    .filter((id) => !nextMediaIds.has(id));

  if (mediaIdsToDelete.length > 0) {
    const { error } = await supabase.from('media_items').delete().in('id', mediaIdsToDelete);
    if (error) throw formatSupabaseError('suppression media_items', error.message);
  }

  const prevMediaMap = new Map(previous.media.map((m) => [m.id, mapMediaToRow(m)]));
  const mediaToUpsert = next.media
    .map(mapMediaToRow)
    .filter((row) => {
      const prev = prevMediaMap.get(row.id);
      return !prev || !rowsEqual(prev, row);
    });

  if (mediaToUpsert.length > 0) {
    const { error } = await supabase
      .from('media_items')
      .upsert(mediaToUpsert, { onConflict: 'id' });
    if (error) {
      // Filet de sécurité si la contrainte CHECK PostgreSQL n'inclut pas encore 'document'
      const isCheckConstraint =
        error.code === '23514' || error.message.toLowerCase().includes('check constraint');
      if (isCheckConstraint && mediaToUpsert.some((row) => row.type === 'document')) {
        const fallbackRows = mediaToUpsert.map((row) =>
          row.type === 'document' ? { ...row, type: 'act_scan' as MediaType } : row
        );
        const { error: fallbackError } = await supabase
          .from('media_items')
          .upsert(fallbackRows, { onConflict: 'id' });
        if (fallbackError) {
          throw formatSupabaseError('écriture media_items', fallbackError.message);
        }
      } else {
        throw formatSupabaseError('écriture media_items', error.message);
      }
    }
  }

  // 5. Suppression des unions devenues inutiles
  const nextUnionIds = new Set(next.unions.map((u) => u.id));
  const unionIdsToDelete = previous.unions
    .map((u) => u.id)
    .filter((id) => !nextUnionIds.has(id));

  if (unionIdsToDelete.length > 0) {
    const { error } = await supabase.from('unions').delete().in('id', unionIdsToDelete);
    if (error) throw formatSupabaseError('suppression unions', error.message);
  }

  // 6. Suppression des personnes retirées
  const nextPersonIds = new Set(next.people.map((p) => p.id));
  const personIdsToDelete = previous.people
    .map((p) => p.id)
    .filter((id) => !nextPersonIds.has(id));

  if (personIdsToDelete.length > 0) {
    const { error } = await supabase.from('persons').delete().in('id', personIdsToDelete);
    if (error) throw formatSupabaseError('suppression persons', error.message);
  }

  // 7. Suppression des fichiers Storage orphelins si demandé
  if (deleteRemovedFiles) {
    const removedPaths = getRemovedStoragePaths(previous, next);
    if (removedPaths.length > 0) {
      await deleteStorageFiles(removedPaths);
    }
  }
}

export async function clearAllData(
  current: GenealogyData,
  options: { deleteFiles?: boolean } = { deleteFiles: true }
): Promise<GenealogyData> {
  const empty: GenealogyData = {
    version: 2,
    people: [],
    unions: [],
    media: [],
  };

  const supabase = getSupabaseClient();

  if (current.unions.length > 0 || current.people.length > 0 || current.media.length > 0) {
    await syncGenealogyDiff(current, empty, {
      deleteRemovedFiles: options.deleteFiles ?? true,
    });
    return empty;
  }

  // Filet de sécurité : vide explicitement les tables même si l'état local semblait vide
  const tables = ['union_children', 'media_items', 'unions', 'persons'] as const;
  for (const table of tables) {
    const { error } = await supabase
      .from(table)
      .delete()
      .not(table === 'union_children' ? 'union_id' : 'id', 'is', null);
    if (error) throw formatSupabaseError(`purge ${table}`, error.message);
  }

  return empty;
}

/**
 * Normalise et uploade les éventuels avatars/médias DataURL vers Storage
 * (utilisé lors d'un import JSON ou de la migration localStorage -> Supabase).
 */
export async function uploadEmbeddedDataUrls(
  rawData: GenealogyData,
  onProgress?: (label: string) => void
): Promise<GenealogyData> {
  const data = cloneGenealogyData(rawData);

  for (let i = 0; i < data.people.length; i += 1) {
    const person = data.people[i];
    if (!person.avatarPath && person.avatarUrl?.startsWith('data:')) {
      onProgress?.(`Envoi du portrait de ${person.firstName} ${person.lastName}…`);
      const uploaded = await uploadDataUrlAsAvatar(person.id, person.avatarUrl);
      person.avatarPath = uploaded.path;
      person.avatarUrl = uploaded.signedUrl;
    } else if (!person.avatarPath && person.avatarUrl?.startsWith('http')) {
      person.avatarPath = person.avatarUrl;
    }
  }

  for (let i = 0; i < data.media.length; i += 1) {
    const item = data.media[i];
    if (!item.filePath && item.url?.startsWith('data:')) {
      onProgress?.(`Envoi de l'archive « ${item.title} »…`);
      const uploaded = await uploadDataUrlAsMedia(item.personId, item.url, item.title);
      item.filePath = uploaded.path;
      item.url = uploaded.signedUrl;
    } else if (!item.filePath && !item.externalUrl && item.url?.startsWith('http')) {
      item.externalUrl = item.url;
    }
  }

  return data;
}

export async function resetToDemoData(current: GenealogyData): Promise<GenealogyData> {
  const demoWithUuids = remapDataToUuids(DEMO_DATA);
  await clearAllData(current, { deleteFiles: false });
  await syncGenealogyDiff(
    { version: 2, people: [], unions: [], media: [] },
    demoWithUuids,
    { deleteRemovedFiles: false }
  );
  return demoWithUuids;
}

export function normalizeImportedShape(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  const candidate = value as Record<string, unknown>;

  const rawPeople = Array.isArray(candidate.people)
    ? candidate.people
    : Array.isArray(candidate.persons)
      ? candidate.persons
      : undefined;

  const people = rawPeople?.map((entry) => {
    if (!entry || typeof entry !== 'object') return entry;
    const rec = entry as Record<string, unknown>;
    if (rec.aiStory === undefined && typeof rec.ai_story === 'string') {
      return { ...rec, aiStory: rec.ai_story };
    }
    return rec;
  });

  const media = Array.isArray(candidate.media)
    ? candidate.media
    : Array.isArray(candidate.mediaItems)
      ? candidate.mediaItems
      : [];

  return {
    version: typeof candidate.version === 'number' ? candidate.version : 2,
    exportedAt: typeof candidate.exportedAt === 'string' ? candidate.exportedAt : undefined,
    people,
    unions: candidate.unions,
    media,
  };
}

export function isValidGenealogyData(value: unknown): value is GenealogyData {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<GenealogyData>;
  if (
    !Array.isArray(candidate.people) ||
    !Array.isArray(candidate.unions) ||
    !Array.isArray(candidate.media)
  ) {
    return false;
  }

  const validPeople = candidate.people.every(
    (p) =>
      p &&
      typeof p === 'object' &&
      typeof p.id === 'string' &&
      typeof p.firstName === 'string' &&
      typeof p.lastName === 'string' &&
      typeof p.isLiving === 'boolean' &&
      ['M', 'F', 'X', 'U'].includes(p.gender)
  );

  const validUnions = candidate.unions.every(
    (u) =>
      u &&
      typeof u === 'object' &&
      typeof u.id === 'string' &&
      VALID_UNION_TYPES.includes(u.unionType) &&
      Array.isArray(u.childrenIds)
  );

  const validMedia = candidate.media.every(
    (m) =>
      m &&
      typeof m === 'object' &&
      typeof m.id === 'string' &&
      typeof m.personId === 'string' &&
      ['photo', 'act_scan', 'document', 'audio', 'video'].includes(m.type) &&
      typeof m.title === 'string'
  );

  return validPeople && validUnions && validMedia;
}

export function exportGenealogyJson(data: GenealogyData): string {
  // Exclut les URLs signées temporaires (expirables) de la sauvegarde portable
  const cleanPeople: Person[] = data.people.map(({ avatarUrl, ...rest }) => ({
    ...rest,
    ...(avatarUrl?.startsWith('http') && !rest.avatarPath ? { avatarUrl } : {}),
  }));

  const cleanMedia: MediaItem[] = data.media.map(({ url, ...rest }) => ({
    ...rest,
    ...(url?.startsWith('http') && !rest.filePath && !rest.externalUrl ? { externalUrl: url } : {}),
  }));

  const exportPayload: GenealogyData = {
    version: data.version || 2,
    exportedAt: getTodayIsoDate(),
    people: cleanPeople,
    unions: data.unions,
    media: cleanMedia,
  };
  return JSON.stringify(exportPayload, null, 2);
}

export async function importGenealogyJson(
  rawJson: string,
  current: GenealogyData
): Promise<GenealogyData> {
  let rawParsed: unknown;
  try {
    rawParsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Le fichier sélectionné ne contient pas de JSON valide.');
  }

  const normalized = normalizeImportedShape(rawParsed);
  if (!isValidGenealogyData(normalized)) {
    throw new Error(
      'Structure JSON invalide : des tableaux "people" (ou "persons"), "unions" et "media" (ou "mediaItems") conformes sont requis.'
    );
  }

  const remapped = remapDataToUuids(normalized);
  const withUploadedAssets = await uploadEmbeddedDataUrls(remapped);

  await clearAllData(current, { deleteFiles: false });
  await syncGenealogyDiff(
    { version: 2, people: [], unions: [], media: [] },
    withUploadedAssets,
    { deleteRemovedFiles: false }
  );

  return attachSignedUrls(withUploadedAssets);
}

export async function updatePersonCoordinates(
  personId: string,
  coords: { lat: number | null; lng: number | null }
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('persons')
    .update({
      birth_lat: coords.lat,
      birth_lng: coords.lng,
    })
    .eq('id', personId);

  if (error) {
    throw formatSupabaseError('mise à jour coordonnées', error.message);
  }
}

export async function batchUpdatePersonCoordinates(
  updates: { id: string; lat: number; lng: number }[]
): Promise<void> {
  if (updates.length === 0) return;
  const supabase = getSupabaseClient();
  await Promise.all(
    updates.map(async (item) => {
      const { error } = await supabase
        .from('persons')
        .update({
          birth_lat: item.lat,
          birth_lng: item.lng,
        })
        .eq('id', item.id);
      if (error) {
        throw formatSupabaseError('géocodage groupé', error.message);
      }
    })
  );
}

export async function importGedcomIntoSupabase(
  imported: GenealogyData,
  current: GenealogyData,
  mode: 'merge' | 'replace'
): Promise<GenealogyData> {
  if (mode === 'replace') {
    await clearAllData(current, { deleteFiles: false });
    await syncGenealogyDiff(
      { version: 2, people: [], unions: [], media: [] },
      imported,
      { deleteRemovedFiles: false }
    );
    return imported;
  }

  const merged: GenealogyData = sanitizeGenealogyData({
    version: 2,
    people: [...current.people, ...imported.people],
    unions: [...current.unions, ...imported.unions],
    media: [...current.media],
  });

  await syncGenealogyDiff(current, merged, { deleteRemovedFiles: false });
  return attachSignedUrls(merged);
}

/* =========================================================================
 * CRUD Annotations interactives sur les archives (artifact_annotations)
 * ========================================================================= */

export async function fetchAnnotations(mediaId: string): Promise<ArtifactAnnotation[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('artifact_annotations')
    .select('*')
    .eq('media_id', mediaId)
    .order('sort_order', { ascending: true });

  if (error) {
    throw formatSupabaseError('lecture artifact_annotations', error.message);
  }
  return ((data ?? []) as ArtifactAnnotationRow[]).map(mapRowToAnnotation);
}

export async function createAnnotation(
  payload: Omit<ArtifactAnnotation, 'id'>
): Promise<ArtifactAnnotation> {
  const supabase = getSupabaseClient();
  const annotation: ArtifactAnnotation = {
    ...payload,
    id: generateId(),
  };
  const { data, error } = await supabase
    .from('artifact_annotations')
    .insert(mapAnnotationToRow(annotation))
    .select('*')
    .single();

  if (error) {
    throw formatSupabaseError('création artifact_annotations', error.message);
  }
  return mapRowToAnnotation(data as ArtifactAnnotationRow);
}

export async function updateAnnotation(
  annotation: ArtifactAnnotation
): Promise<ArtifactAnnotation> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('artifact_annotations')
    .update(mapAnnotationToRow(annotation))
    .eq('id', annotation.id)
    .select('*')
    .single();

  if (error) {
    throw formatSupabaseError('mise à jour artifact_annotations', error.message);
  }
  return mapRowToAnnotation(data as ArtifactAnnotationRow);
}

export async function deleteAnnotation(annotationId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('artifact_annotations')
    .delete()
    .eq('id', annotationId);

  if (error) {
    throw formatSupabaseError('suppression artifact_annotations', error.message);
  }
}

/* =========================================================================
 * CRUD Entrées éditoriales de la Frise (timeline_entries)
 * ========================================================================= */

export async function fetchTimelineEntries(): Promise<TimelineEntry[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('timeline_entries')
    .select('*')
    .order('year_start', { ascending: true });

  if (error) {
    throw formatSupabaseError('lecture timeline_entries', error.message);
  }
  return ((data ?? []) as TimelineEntryRow[]).map(mapRowToTimelineEntry);
}

export async function createTimelineEntry(
  payload: Omit<TimelineEntry, 'id'>
): Promise<TimelineEntry> {
  const supabase = getSupabaseClient();
  const entry: TimelineEntry = {
    ...payload,
    id: generateId(),
  };
  const { data, error } = await supabase
    .from('timeline_entries')
    .insert(mapTimelineEntryToRow(entry))
    .select('*')
    .single();

  if (error) {
    throw formatSupabaseError('création timeline_entries', error.message);
  }
  return mapRowToTimelineEntry(data as TimelineEntryRow);
}

export async function updateTimelineEntry(entry: TimelineEntry): Promise<TimelineEntry> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('timeline_entries')
    .update(mapTimelineEntryToRow(entry))
    .eq('id', entry.id)
    .select('*')
    .single();

  if (error) {
    throw formatSupabaseError('mise à jour timeline_entries', error.message);
  }
  return mapRowToTimelineEntry(data as TimelineEntryRow);
}

export async function deleteTimelineEntry(entryId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from('timeline_entries').delete().eq('id', entryId);

  if (error) {
    throw formatSupabaseError('suppression timeline_entries', error.message);
  }
}

export async function fetchAnnotationsForMediaIds(
  mediaIds: string[]
): Promise<ArtifactAnnotation[]> {
  const uniqueIds = Array.from(new Set(mediaIds.filter(Boolean)));
  if (uniqueIds.length === 0) return [];
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('artifact_annotations')
    .select('*')
    .in('media_id', uniqueIds)
    .order('sort_order', { ascending: true });

  if (error) {
    throw formatSupabaseError('lecture artifact_annotations (lot)', error.message);
  }
  return ((data ?? []) as ArtifactAnnotationRow[]).map(mapRowToAnnotation);
}

/* =========================================================================
 * CRUD Chapitres éditoriaux de la vue Récits (narrative_chapters)
 * ========================================================================= */

export async function fetchNarrativeChapters(): Promise<NarrativeChapter[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('narrative_chapters')
    .select('*')
    .order('series_title', { ascending: true })
    .order('chapter_number', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    throw formatSupabaseError('lecture narrative_chapters', error.message);
  }
  return ((data ?? []) as NarrativeChapterRow[]).map(mapRowToNarrativeChapter);
}

export async function createNarrativeChapter(
  payload: Omit<NarrativeChapter, 'id' | 'createdAt' | 'updatedAt'>
): Promise<NarrativeChapter> {
  const supabase = getSupabaseClient();
  const now = new Date().toISOString();
  const chapter: NarrativeChapter = {
    ...payload,
    id: generateId(),
    createdAt: now,
    updatedAt: now,
  };
  const { data, error } = await supabase
    .from('narrative_chapters')
    .insert(mapNarrativeChapterToRow(chapter))
    .select('*')
    .single();

  if (error) {
    throw formatSupabaseError('création narrative_chapters', error.message);
  }
  return mapRowToNarrativeChapter(data as NarrativeChapterRow);
}

export async function updateNarrativeChapter(
  chapter: NarrativeChapter
): Promise<NarrativeChapter> {
  const supabase = getSupabaseClient();
  const updated: NarrativeChapter = {
    ...chapter,
    updatedAt: new Date().toISOString(),
  };
  const { data, error } = await supabase
    .from('narrative_chapters')
    .update(mapNarrativeChapterToRow(updated))
    .eq('id', updated.id)
    .select('*')
    .single();

  if (error) {
    throw formatSupabaseError('mise à jour narrative_chapters', error.message);
  }
  return mapRowToNarrativeChapter(data as NarrativeChapterRow);
}

export async function deleteNarrativeChapter(chapterId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from('narrative_chapters').delete().eq('id', chapterId);

  if (error) {
    throw formatSupabaseError('suppression narrative_chapters', error.message);
  }
}
