import { getSupabaseClient } from '../lib/supabase';
import type {
  AiConfidence,
  AiInvestigationResult,
  AiSuggestedPersonData,
  AiSuggestion,
  AiSuggestionKind,
  AiWebSource,
  FamilyContextMember,
} from '../types/aiAssistant';
import type {
  ArchiveCategory,
  Gender,
  MediaItem,
  NarrativeBlock,
  NarrativeFootnote,
  Person,
  RelativeKind,
  Union,
  UnionType,
} from '../types/genealogy';
import {
  extractYearFromText,
  generateId,
  getDisplayName,
  normalizeForSearch,
} from '../utils/formatters';
import { getSiblingsOf } from '../utils/genealogyGraph';
import { isUnknownNameToken } from '../utils/treeLayout';

export class AiEdgeError extends Error {
  readonly shouldSuggestBridge: boolean;
  readonly code?: string;

  constructor(message: string, shouldSuggestBridge = false, code?: string) {
    super(message);
    this.name = 'AiEdgeError';
    this.shouldSuggestBridge = shouldSuggestBridge;
    this.code = code;
  }
}

export interface ConsistencyReport {
  duplicate?: Person;
  warnings: string[];
}

function summarizePerson(person: Person, relation: RelativeKind): FamilyContextMember {
  return {
    relation,
    firstName: person.firstName,
    middleNames: person.middleNames,
    lastName: person.lastName,
    maidenName: person.maidenName,
    gender: person.gender,
    birthDateText: person.birthDateText,
    birthYear: person.birthYear,
    birthPlace: person.birthPlace,
    deathDateText: person.deathDateText,
    deathYear: person.deathYear,
    deathPlace: person.deathPlace,
    isLiving: person.isLiving,
    occupation: person.occupation,
  };
}

/**
 * Prépare automatiquement le contexte familial autour d'une personne
 * (parents, conjoints, enfants, fratrie) afin d'éliminer les homonymes.
 */
export function buildFamilyContext(
  targetPerson: Person,
  people: Person[],
  unions: Union[]
): FamilyContextMember[] {
  const byId = new Map(people.map((p) => [p.id, p]));
  const context: FamilyContextMember[] = [];
  const seen = new Set<string>([targetPerson.id]);

  for (const union of unions) {
    if (union.childrenIds.includes(targetPerson.id)) {
      for (const pId of [union.partner1Id, union.partner2Id]) {
        if (pId && !seen.has(pId)) {
          const p = byId.get(pId);
          if (p) {
            seen.add(pId);
            context.push(summarizePerson(p, 'parent'));
          }
        }
      }
    }

    const isP1 = union.partner1Id === targetPerson.id;
    const isP2 = union.partner2Id === targetPerson.id;
    if (isP1 || isP2) {
      const otherId = isP1 ? union.partner2Id : union.partner1Id;
      if (otherId && !seen.has(otherId)) {
        const spouse = byId.get(otherId);
        if (spouse) {
          seen.add(otherId);
          context.push(summarizePerson(spouse, 'spouse'));
        }
      }
      for (const childId of union.childrenIds) {
        if (!seen.has(childId)) {
          const child = byId.get(childId);
          if (child) {
            seen.add(childId);
            context.push(summarizePerson(child, 'child'));
          }
        }
      }
    }
  }

  for (const { siblingId } of getSiblingsOf(targetPerson.id, unions)) {
    if (!seen.has(siblingId)) {
      const sib = byId.get(siblingId);
      if (sib) {
        seen.add(siblingId);
        context.push(summarizePerson(sib, 'sibling'));
      }
    }
  }

  return context;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Lecture base64 impossible.'));
    };
    reader.onerror = () => reject(new Error('Impossible de lire ce fichier.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Convertit un acte ou une capture en base64 pur (sans préfixe data:),
 * en préservant une haute résolution pour la lisibilité manuscrite.
 */
export async function prepareDocumentForAi(
  file: File
): Promise<{ imageBase64: string; mimeType: string }> {
  const mimeType = file.type || 'application/octet-stream';

  if (mimeType.startsWith('image/') && mimeType !== 'image/svg+xml') {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Impossible de charger l'image."));
        el.src = objectUrl;
      });

      const maxDim = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
      if (maxDim > 2400) {
        const scale = 2200 / maxDim;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round((img.naturalWidth || img.width) * scale);
        canvas.height = Math.round((img.naturalHeight || img.height) * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
          return {
            imageBase64: dataUrl.split(',')[1] ?? '',
            mimeType: 'image/jpeg',
          };
        }
      }
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  const dataUrl = await readFileAsDataUrl(file);
  const commaIdx = dataUrl.indexOf(',');
  return {
    imageBase64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
    mimeType,
  };
}

function handleEdgeInvokeError(error: unknown, data?: unknown): never {
  const dataObj = data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  const dataCode = typeof dataObj?.code === 'string' ? dataObj.code : undefined;
  const dataError = typeof dataObj?.error === 'string' ? dataObj.error : undefined;

  if (dataCode === 'QUOTA_EXCEEDED' || dataError?.toUpperCase().includes('QUOTA')) {
    throw new AiEdgeError(
      "Le quota gratuit de la fonction IA cloud est temporairement atteint. Utilisez le Mode « Pont Gemini » pour continuer gratuitement avec votre abonnement.",
      true,
      'QUOTA_EXCEEDED'
    );
  }

  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : dataError || 'Erreur inconnue.';
  const lower = message.toLowerCase();

  const isQuota =
    lower.includes('429') || lower.includes('quota') || lower.includes('rate limit');
  const isMissing =
    lower.includes('404') ||
    lower.includes('not found') ||
    lower.includes('failed to send a request') ||
    lower.includes('edge function') ||
    lower.includes('failed to fetch');

  if (isQuota) {
    throw new AiEdgeError(
      "Le quota de la fonction cloud `genealogy-ai` est atteint (429). Basculez sur le Mode « Pont Gemini » pour analyser sans limite via votre abonnement.",
      true,
      'QUOTA_EXCEEDED'
    );
  }

  if (isMissing) {
    throw new AiEdgeError(
      "La Supabase Edge Function « genealogy-ai » n’est pas encore déployée ou est injoignable. Vous pouvez basculer immédiatement sur le Mode « Pont Gemini (Mon abonnement) » qui fonctionne sans clé API.",
      true,
      'FUNCTION_UNAVAILABLE'
    );
  }

  throw new AiEdgeError(message, true);
}

export async function invokeAiInvestigate(
  targetPerson: Person,
  familyContext: FamilyContextMember[]
): Promise<AiInvestigationResult> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('genealogy-ai', {
    body: {
      mode: 'investigate',
      targetPerson,
      familyContext,
    },
  });

  if (error) {
    handleEdgeInvokeError(error, data);
  }
  if (!data || typeof data !== 'object') {
    throw new AiEdgeError(
      "La fonction IA n'a renvoyé aucune donnée exploitable.",
      true
    );
  }
  if ('error' in (data as Record<string, unknown>) && (data as Record<string, unknown>).error) {
    handleEdgeInvokeError(String((data as Record<string, unknown>).error), data);
  }

  return normalizeInvestigationPayload(data);
}

export async function invokeAiExtractDocument(
  targetPerson: Person,
  familyContext: FamilyContextMember[],
  imageBase64: string,
  mimeType: string
): Promise<AiInvestigationResult> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('genealogy-ai', {
    body: {
      mode: 'extract_document',
      targetPerson,
      familyContext,
      imageBase64,
      mimeType,
    },
  });

  if (error) {
    handleEdgeInvokeError(error, data);
  }
  if (!data || typeof data !== 'object') {
    throw new AiEdgeError(
      "La fonction IA n'a renvoyé aucune donnée exploitable.",
      true
    );
  }
  if ('error' in (data as Record<string, unknown>) && (data as Record<string, unknown>).error) {
    handleEdgeInvokeError(String((data as Record<string, unknown>).error), data);
  }

  return normalizeInvestigationPayload(data);
}

export interface BiographyFamilyContext {
  parents: {
    name: string;
    gender: Gender;
    birthDateText?: string;
    birthYear?: number;
    birthPlace?: string;
    deathDateText?: string;
    deathYear?: number;
    deathPlace?: string;
  }[];
  siblings: {
    name: string;
    gender: Gender;
    birthDateText?: string;
    birthYear?: number;
  }[];
  unions: {
    spouseName?: string;
    spouseGender?: Gender;
    spouseBirthYear?: number;
    spouseDeathYear?: number;
    unionType: UnionType;
    startDateText?: string;
    startYear?: number;
    startPlace?: string;
  }[];
  children: {
    firstName: string;
    fullName: string;
    gender: Gender;
    birthDateText?: string;
    birthYear?: number;
    birthPlace?: string;
  }[];
}

export interface WriteBiographyResult {
  story: string;
  warnings: string[];
}

function isNamed(person?: Person): person is Person {
  if (!person) return false;
  return !(isUnknownNameToken(person.firstName) && isUnknownNameToken(person.lastName));
}

export function buildBiographyFamilyContext(
  targetPerson: Person,
  people: Person[],
  unions: Union[]
): BiographyFamilyContext {
  const byId = new Map(people.map((p) => [p.id, p]));
  const parentIds = new Set<string>();
  const childrenMap = new Map<string, Person>();
  const unionEntries: BiographyFamilyContext['unions'] = [];

  for (const union of unions) {
    if (union.childrenIds.includes(targetPerson.id)) {
      if (union.partner1Id) parentIds.add(union.partner1Id);
      if (union.partner2Id) parentIds.add(union.partner2Id);
    }

    const isP1 = union.partner1Id === targetPerson.id;
    const isP2 = union.partner2Id === targetPerson.id;
    if (isP1 || isP2) {
      const otherId = isP1 ? union.partner2Id : union.partner1Id;
      const spouse = otherId ? byId.get(otherId) : undefined;
      if (isNamed(spouse) || union.startDateText || union.startYear || union.startPlace) {
        unionEntries.push({
          spouseName: isNamed(spouse) ? getDisplayName(spouse, false) : undefined,
          spouseGender: spouse?.gender,
          spouseBirthYear: spouse?.birthYear,
          spouseDeathYear: spouse?.isLiving ? undefined : spouse?.deathYear,
          unionType: union.unionType,
          startDateText: union.startDateText,
          startYear: union.startYear ?? extractYearFromText(union.startDateText),
          startPlace: union.startPlace,
        });
      }

      for (const childId of union.childrenIds) {
        const child = byId.get(childId);
        if (isNamed(child) && !childrenMap.has(child.id)) {
          childrenMap.set(child.id, child);
        }
      }
    }
  }

  const parents = Array.from(parentIds)
    .map((id) => byId.get(id))
    .filter(isNamed)
    .sort((a, b) => (a.gender === 'M' ? -1 : b.gender === 'M' ? 1 : 0))
    .map((p) => ({
      name: getDisplayName(p, false),
      gender: p.gender,
      birthDateText: p.birthDateText,
      birthYear: p.birthYear ?? extractYearFromText(p.birthDateText),
      birthPlace: p.birthPlace,
      deathDateText: p.isLiving ? undefined : p.deathDateText,
      deathYear: p.isLiving ? undefined : p.deathYear ?? extractYearFromText(p.deathDateText),
      deathPlace: p.isLiving ? undefined : p.deathPlace,
    }));

  const siblings = getSiblingsOf(targetPerson.id, unions)
    .map(({ siblingId }) => byId.get(siblingId))
    .filter(isNamed)
    .sort((a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999))
    .map((s) => ({
      name: getDisplayName(s, false),
      gender: s.gender,
      birthDateText: s.birthDateText,
      birthYear: s.birthYear ?? extractYearFromText(s.birthDateText),
    }));

  unionEntries.sort((a, b) => (a.startYear ?? 9999) - (b.startYear ?? 9999));

  const children = Array.from(childrenMap.values())
    .sort((a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999))
    .map((c) => ({
      firstName: c.firstName.trim(),
      fullName: getDisplayName(c, false),
      gender: c.gender,
      birthDateText: c.birthDateText,
      birthYear: c.birthYear ?? extractYearFromText(c.birthDateText),
      birthPlace: c.birthPlace,
    }));

  return {
    parents,
    siblings,
    unions: unionEntries,
    children,
  };
}

export async function invokeAiWriteBiography(
  targetPerson: Person,
  people: Person[],
  unions: Union[]
): Promise<WriteBiographyResult> {
  const supabase = getSupabaseClient();
  const familyContext = buildBiographyFamilyContext(targetPerson, people, unions);

  const { data, error } = await supabase.functions.invoke('genealogy-ai', {
    body: {
      mode: 'write_biography',
      targetPerson,
      familyContext,
    },
  });

  if (error) {
    handleEdgeInvokeError(error, data);
  }
  if (!data || typeof data !== 'object') {
    throw new AiEdgeError(
      "La fonction IA n'a renvoyé aucune donnée exploitable.",
      true
    );
  }

  const record = data as Record<string, unknown>;
  if (record.error) {
    handleEdgeInvokeError(String(record.error), data);
  }

  const story = typeof record.story === 'string' ? record.story.trim() : '';
  if (!story) {
    throw new AiEdgeError(
      "La fonction IA n'a pas renvoyé de récit biographique exploitable.",
      true
    );
  }

  const warnings = Array.isArray(record.warnings)
    ? record.warnings
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean)
    : [];

  return { story, warnings };
}

export interface TranscribeDocumentResult {
  transcription?: string;
  translation?: string;
  summary?: string;
}

/**
 * Télécharge un scan depuis son URL signée et appelle l'Edge Function `genealogy-ai`
 * (mode `extract_document`) pour pré-remplir transcription, traduction et résumé.
 */
export async function invokeAiTranscribeDocument(
  mediaItem: MediaItem,
  targetPerson: Person | undefined,
  people: Person[],
  unions: Union[]
): Promise<TranscribeDocumentResult> {
  if (!mediaItem.url) {
    throw new AiEdgeError("Ce document ne possède pas d'image accessible pour la lecture IA.", false);
  }

  const response = await fetch(mediaItem.url);
  if (!response.ok) {
    throw new AiEdgeError("Impossible de charger le fichier source pour l'analyse IA.", false);
  }
  const blob = await response.blob();
  const file = new File([blob], mediaItem.title || 'archive.jpg', {
    type: blob.type || 'image/jpeg',
  });
  const { imageBase64, mimeType } = await prepareDocumentForAi(file);

  const familyContext = targetPerson ? buildFamilyContext(targetPerson, people, unions) : [];
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('genealogy-ai', {
    body: {
      mode: 'extract_document',
      targetPerson: targetPerson ?? { firstName: 'Archive', lastName: mediaItem.title },
      familyContext,
      imageBase64,
      mimeType,
    },
  });

  if (error) {
    handleEdgeInvokeError(error, data);
  }
  if (!data || typeof data !== 'object') {
    throw new AiEdgeError("La fonction IA n'a renvoyé aucune transcription.", true);
  }
  const rec = data as Record<string, unknown>;
  if (rec.error) {
    handleEdgeInvokeError(String(rec.error), data);
  }

  const transcription =
    typeof rec.transcription === 'string' && rec.transcription.trim()
      ? rec.transcription.trim()
      : undefined;
  const translation =
    typeof rec.translation === 'string' && rec.translation.trim()
      ? rec.translation.trim()
      : undefined;
  const summary =
    typeof rec.summary === 'string' && rec.summary.trim()
      ? rec.summary.trim()
      : undefined;

  return { transcription, translation, summary };
}

function normalizeConfidence(raw: unknown): AiConfidence {
  if (raw === 'high' || raw === 'medium' || raw === 'low') return raw;
  return 'medium';
}

function normalizeKind(raw: unknown): AiSuggestionKind {
  return raw === 'update_person' ? 'update_person' : 'add_relative';
}

function normalizeRelation(raw: unknown): RelativeKind | null {
  if (raw === 'parent' || raw === 'spouse' || raw === 'child' || raw === 'sibling') return raw;
  return null;
}

function normalizeGender(raw: unknown): Gender | undefined {
  if (raw === 'M' || raw === 'F' || raw === 'X' || raw === 'U') return raw;
  return undefined;
}

function normalizePersonData(raw: unknown): AiSuggestedPersonData {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;

  const str = (k: string) =>
    typeof obj[k] === 'string' && (obj[k] as string).trim()
      ? (obj[k] as string).trim()
      : undefined;
  const num = (k: string) =>
    typeof obj[k] === 'number' && Number.isFinite(obj[k]) ? (obj[k] as number) : undefined;

  const birthDateText = str('birthDateText');
  const deathDateText = str('deathDateText');
  const birthYear = num('birthYear') ?? extractYearFromText(birthDateText);
  const deathYear = num('deathYear') ?? extractYearFromText(deathDateText);

  const witnesses = Array.isArray(obj.witnesses)
    ? obj.witnesses
        .map((w) => (typeof w === 'string' ? w.trim() : ''))
        .filter(Boolean)
    : undefined;

  return {
    firstName: str('firstName'),
    middleNames: str('middleNames'),
    lastName: str('lastName'),
    maidenName: str('maidenName'),
    gender: normalizeGender(obj.gender),
    birthDateText,
    birthYear,
    birthPlace: str('birthPlace'),
    deathDateText,
    deathYear,
    deathPlace: str('deathPlace'),
    isLiving: typeof obj.isLiving === 'boolean' ? obj.isLiving : undefined,
    occupation: str('occupation'),
    address: str('address'),
    witnesses: witnesses && witnesses.length > 0 ? witnesses : undefined,
    bio: str('bio'),
  };
}

const VALID_ARCHIVE_CATEGORIES: ArchiveCategory[] = [
  'acte_naissance',
  'mariage',
  'deces',
  'notaire',
  'recensement',
  'photo',
  'presse',
  'document',
];

function normalizeArchiveCategory(raw: unknown): ArchiveCategory | undefined {
  if (typeof raw !== 'string') return undefined;
  const val = raw.trim().toLowerCase() as ArchiveCategory;
  return VALID_ARCHIVE_CATEGORIES.includes(val) ? val : undefined;
}

/**
 * Ajoute proprement un bloc daté (adresse / témoins) à la fin de `bio`
 * sans jamais écraser les notes existantes.
 */
export function appendActNotesToBio(
  existingBio: string | undefined,
  payload: { dateLabel?: string; address?: string; witnesses?: string[] }
): string {
  const details: string[] = [];
  if (payload.address?.trim()) {
    details.push(`Adresse : ${payload.address.trim()}`);
  }
  if (payload.witnesses && payload.witnesses.length > 0) {
    details.push(`Témoins : ${payload.witnesses.join(', ')}`);
  }
  if (details.length === 0) return existingBio ?? '';

  const header = payload.dateLabel?.trim()
    ? `[Extrait d'acte — ${payload.dateLabel.trim()}]`
    : "[Extrait d'acte]";
  const block = `${header}\n${details.join('\n')}`;
  const current = existingBio?.trim();
  return current ? `${current}\n\n${block}` : block;
}

function normalizeInvestigationPayload(raw: unknown): AiInvestigationResult {
  if (!raw || typeof raw !== 'object') {
    throw new Error('La réponse JSON doit être un objet.');
  }
  const obj = raw as Record<string, unknown>;
  const summary =
    typeof obj.summary === 'string' && obj.summary.trim()
      ? obj.summary.trim()
      : 'Analyse terminée.';
  const transcription =
    typeof obj.transcription === 'string' && obj.transcription.trim()
      ? obj.transcription.trim()
      : undefined;
  const translation =
    typeof obj.translation === 'string' && obj.translation.trim()
      ? obj.translation.trim()
      : undefined;
  const documentTitle =
    typeof obj.documentTitle === 'string' && obj.documentTitle.trim()
      ? obj.documentTitle.trim()
      : undefined;
  const documentDateText =
    typeof obj.documentDateText === 'string' && obj.documentDateText.trim()
      ? obj.documentDateText.trim()
      : undefined;
  const documentEventYear =
    typeof obj.documentEventYear === 'number' && Number.isFinite(obj.documentEventYear)
      ? obj.documentEventYear
      : extractYearFromText(documentDateText);
  const documentPlace =
    typeof obj.documentPlace === 'string' && obj.documentPlace.trim()
      ? obj.documentPlace.trim()
      : undefined;
  const documentRef =
    typeof obj.documentRef === 'string' && obj.documentRef.trim()
      ? obj.documentRef.trim()
      : undefined;
  const documentCategory = normalizeArchiveCategory(obj.documentCategory);

  const rawSuggestions = Array.isArray(obj.suggestions) ? obj.suggestions : [];
  const suggestions: AiSuggestion[] = rawSuggestions
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const kind = normalizeKind(item.kind);
      return {
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : generateId(),
        kind,
        relationToTarget: kind === 'add_relative' ? normalizeRelation(item.relationToTarget) : null,
        confidence: normalizeConfidence(item.confidence),
        reasoning:
          typeof item.reasoning === 'string' && item.reasoning.trim()
            ? item.reasoning.trim()
            : 'Piste extraite sans justification détaillée.',
        sourceTitle:
          typeof item.sourceTitle === 'string' && item.sourceTitle.trim()
            ? item.sourceTitle.trim()
            : undefined,
        sourceRef:
          typeof item.sourceRef === 'string' && item.sourceRef.trim()
            ? item.sourceRef.trim()
            : undefined,
        sourceUrl:
          typeof item.sourceUrl === 'string' && item.sourceUrl.trim()
            ? item.sourceUrl.trim()
            : undefined,
        data: normalizePersonData(item.data),
        status: 'pending',
      };
    });

  const webSources: AiWebSource[] = Array.isArray(obj.webSources)
    ? obj.webSources
        .filter(
          (s): s is Record<string, unknown> =>
            Boolean(s && typeof s === 'object' && typeof (s as Record<string, unknown>).url === 'string')
        )
        .map((s) => ({
          title:
            typeof s.title === 'string' && s.title.trim() ? s.title.trim() : String(s.url),
          url: String(s.url).trim(),
        }))
    : [];

  return {
    summary,
    transcription,
    translation,
    documentTitle,
    documentCategory,
    documentDateText,
    documentEventYear,
    documentPlace,
    documentRef,
    suggestions,
    webSources: webSources.length > 0 ? webSources : undefined,
  };
}

/**
 * Parse la réponse JSON collée depuis Gemini (même entourée de balises ```json ... ``` ou de texte).
 */
export function parseAiInvestigationResponse(rawText: string): AiInvestigationResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Veuillez coller la réponse JSON générée par Gemini.');
  }

  let jsonCandidate = trimmed;

  // 1. Extrait le bloc markdown ```json ... ``` s'il existe
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    jsonCandidate = fencedMatch[1].trim();
  } else {
    // 2. Sinon extrait du premier '{' au dernier '}'
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      jsonCandidate = trimmed.slice(firstBrace, lastBrace + 1);
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonCandidate);
  } catch {
    throw new Error(
      "Le texte collé ne contient pas un JSON valide. Demandez à Gemini de renvoyer uniquement le bloc JSON demandé."
    );
  }

  return normalizeInvestigationPayload(parsed);
}

const JSON_SCHEMA_EXAMPLE = `{
  "summary": "Résumé concis des découvertes et incertitudes en français",
  "transcription": "Transcription intégrale si un acte a été fourni (sinon omis)",
  "translation": "Traduction française si l'acte est en allemand ou latin (sinon omis)",
  "documentTitle": "Ex. Acte de naissance de Roland Weinmann",
  "documentCategory": "acte_naissance | mariage | deces | notaire | recensement | photo | presse | document",
  "documentDateText": "26 janvier 1934",
  "documentEventYear": 1934,
  "documentPlace": "Metz (57)",
  "documentRef": "Acte n° 1351 — Mairie de Metz (1989)",
  "webSources": [
    { "title": "Nom de la source", "url": "https://..." }
  ],
  "suggestions": [
    {
      "id": "sugg-1",
      "kind": "update_person",
      "relationToTarget": null,
      "confidence": "high",
      "reasoning": "Explication factuelle et vérification de l'homonymie",
      "sourceTitle": "Acte de décès INSEE",
      "sourceRef": "Acte n° 1351 — Metz (1989)",
      "sourceUrl": "https://...",
      "data": {
        "middleNames": "Martin",
        "birthDateText": "26 janvier 1934",
        "birthYear": 1934,
        "birthPlace": "Metz (57)",
        "deathDateText": "11 août 1989",
        "deathYear": 1989,
        "deathPlace": "Metz (57)",
        "isLiving": false,
        "occupation": "Menuisier",
        "address": "12 rue des Jardins, Metz",
        "witnesses": ["Jean Dupont", "Marie Martin"]
      }
    },
    {
      "id": "sugg-2",
      "kind": "add_relative",
      "relationToTarget": "parent",
      "confidence": "medium",
      "reasoning": "Pourquoi ce lien est probable ou mentionné dans la source",
      "sourceTitle": "Mention marginale / Archive",
      "sourceRef": "...",
      "data": {
        "firstName": "Prénom",
        "lastName": "Nom",
        "maidenName": "Nom de naissance si femme mariée",
        "gender": "M",
        "birthDateText": "vers 1905",
        "birthYear": 1905,
        "birthPlace": "Ville (dépt.)",
        "isLiving": false
      }
    }
  ]
}`;

function formatContextBlock(targetPerson: Person, familyContext: FamilyContextMember[]): string {
  const targetLines = [
    `- Nom complet : ${getDisplayName(targetPerson, true)}${
      targetPerson.maidenName ? ` (né·e ${targetPerson.maidenName})` : ''
    }`,
    `- Genre : ${targetPerson.gender}`,
    `- Naissance : ${targetPerson.birthDateText || targetPerson.birthYear || 'inconnue'}${
      targetPerson.birthPlace ? ` à ${targetPerson.birthPlace}` : ''
    }`,
    targetPerson.isLiving
      ? `- Statut : en vie`
      : `- Décès : ${targetPerson.deathDateText || targetPerson.deathYear || 'inconnu'}${
          targetPerson.deathPlace ? ` à ${targetPerson.deathPlace}` : ''
        }`,
  ];
  if (targetPerson.occupation) targetLines.push(`- Profession : ${targetPerson.occupation}`);
  if (targetPerson.bio) targetLines.push(`- Biographie connue : ${targetPerson.bio}`);

  const relLabel: Record<RelativeKind, string> = {
    parent: 'Parent',
    spouse: 'Conjoint·e',
    child: 'Enfant',
    sibling: 'Frère / Sœur',
  };

  const contextLines =
    familyContext.length > 0
      ? familyContext.map(
          (m) =>
            `- ${relLabel[m.relation]} : ${m.firstName} ${m.lastName}${
              m.maidenName ? ` (né·e ${m.maidenName})` : ''
            } (${m.birthYear ?? '?'} – ${m.isLiving ? 'en vie' : m.deathYear ?? '?'}${
              m.birthPlace ? `, ${m.birthPlace}` : ''
            })`
        )
      : ['- Aucun proche renseigné pour le moment.'];

  return `### Personne cible\n${targetLines.join('\n')}\n\n### Contexte familial déjà présent dans l'arbre (pour éliminer les homonymes)\n${contextLines.join('\n')}`;
}

export function buildWebInvestigationPrompt(
  targetPerson: Person,
  familyContext: FamilyContextMember[]
): string {
  return `Tu es un généalogiste archiviste expert en état civil français et européen.
Effectue une recherche rigoureuse dans les sources publiques accessibles (INSEE, archives départementales, Geneanet, presse ancienne, mémoire militaire) pour vérifier et compléter la fiche suivante, puis identifier d'éventuels parents, conjoints, enfants ou frères et sœurs.

${formatContextBlock(targetPerson, familyContext)}

### Règles impératives
- N'invente AUCUNE date, lieu ou filiation. Si une donnée est incertaine, mets \`confidence: "low"\` ou \`"medium"\` et explique pourquoi dans \`reasoning\`.
- Vérifie la cohérence chronologique et géographique avec le contexte familial fourni.
- Réponds UNIQUEMENT avec un bloc JSON valide respectant exactement ce schéma :

\`\`\`json
${JSON_SCHEMA_EXAMPLE}
\`\`\``;
}

export function buildDocumentExtractionPrompt(
  targetPerson: Person,
  familyContext: FamilyContextMember[]
): string {
  return `Tu es un paléographe et généalogiste archiviste expert en lecture d'actes d'état civil anciens (français, allemand, latin).
Analyse attentivement l'image ou le document joint (capture d'écran, acte de naissance, mariage ou décès, livret de famille, fiche militaire).

${formatContextBlock(targetPerson, familyContext)}

### Tâches
1. Fournis une \`transcription\` fidèle du document dans le champ dédié.
2. Propose des \`suggestions\` structurées pour compléter la personne cible (\`kind: "update_person"\`) et ajouter chaque proche explicitement cité dans l'acte (\`kind: "add_relative"\`, avec \`relationToTarget\` parmi \`"parent"\`, \`"spouse"\`, \`"child"\`, \`"sibling"\`).
3. N'invente aucune information illisible. Précise \`[illisible]\` si nécessaire dans la transcription et adapte \`confidence\`.
4. Réponds UNIQUEMENT avec un bloc JSON valide respectant exactement ce schéma :

\`\`\`json
${JSON_SCHEMA_EXAMPLE}
\`\`\``;
}

/**
 * Détecte localement les doublons potentiels et les incohérences biologiques/chronologiques
 * avant que l'utilisateur ne valide une piste IA.
 */
export function analyzeSuggestionConsistency(
  suggestion: AiSuggestion,
  targetPerson: Person,
  people: Person[]
): ConsistencyReport {
  const warnings: string[] = [];
  let duplicate: Person | undefined;
  const d = suggestion.data;

  // 1. Cohérence interne de la fiche proposée
  const effBirth =
    d.birthYear ?? (suggestion.kind === 'update_person' ? targetPerson.birthYear : undefined);
  const effDeath =
    d.deathYear ?? (suggestion.kind === 'update_person' ? targetPerson.deathYear : undefined);

  if (typeof effBirth === 'number' && typeof effDeath === 'number') {
    if (effDeath < effBirth) {
      warnings.push(`Incohérence : décès (${effDeath}) antérieur à la naissance (${effBirth}).`);
    } else if (effDeath - effBirth > 115) {
      warnings.push(`Âge inhabituel : ${effDeath - effBirth} ans entre naissance et décès.`);
    }
  }

  if (suggestion.kind === 'add_relative') {
    // 2. Doublon potentiel dans l'arbre existant
    if (d.firstName && d.lastName) {
      const sLast = normalizeForSearch(d.lastName);
      const sMaiden = d.maidenName ? normalizeForSearch(d.maidenName) : '';
      const sFirst = normalizeForSearch(d.firstName);

      duplicate = people.find((p) => {
        const pLast = normalizeForSearch(p.lastName);
        const pMaiden = p.maidenName ? normalizeForSearch(p.maidenName) : '';
        const pFirst = normalizeForSearch(p.firstName);

        const lastMatch =
          pLast === sLast ||
          (Boolean(pMaiden) && pMaiden === sLast) ||
          (Boolean(sMaiden) && (pLast === sMaiden || pMaiden === sMaiden));
        if (!lastMatch || pFirst !== sFirst) return false;

        if (typeof d.birthYear === 'number' && typeof p.birthYear === 'number') {
          return Math.abs(d.birthYear - p.birthYear) <= 2;
        }
        return true;
      });
    }

    // 3. Écarts d'âge biologiques avec la personne cible
    const rel = suggestion.relationToTarget;
    if (rel === 'parent') {
      if (typeof d.birthYear === 'number' && typeof targetPerson.birthYear === 'number') {
        const ageAtBirth = targetPerson.birthYear - d.birthYear;
        if (ageAtBirth < 15) {
          warnings.push(
            `Écart d'âge suspect : le parent aurait eu ${ageAtBirth} ans à la naissance de ${targetPerson.firstName}.`
          );
        } else if (ageAtBirth > 60) {
          warnings.push(
            `Écart d'âge élevé : le parent aurait eu ${ageAtBirth} ans à la naissance de ${targetPerson.firstName}.`
          );
        }
      }
      if (typeof d.deathYear === 'number' && typeof targetPerson.birthYear === 'number') {
        if (d.deathYear < targetPerson.birthYear - 1) {
          warnings.push(
            `Incohérence : décès du parent (${d.deathYear}) avant la naissance de ${targetPerson.firstName} (${targetPerson.birthYear}).`
          );
        }
      }
    } else if (rel === 'child') {
      if (typeof targetPerson.birthYear === 'number' && typeof d.birthYear === 'number') {
        const ageAtBirth = d.birthYear - targetPerson.birthYear;
        if (ageAtBirth < 15) {
          warnings.push(
            `Écart d'âge suspect : ${targetPerson.firstName} aurait eu ${ageAtBirth} ans à la naissance de cet enfant.`
          );
        } else if (ageAtBirth > 60) {
          warnings.push(
            `Écart d'âge élevé : ${targetPerson.firstName} aurait eu ${ageAtBirth} ans à la naissance de cet enfant.`
          );
        }
      }
      if (typeof targetPerson.deathYear === 'number' && typeof d.birthYear === 'number') {
        if (d.birthYear > targetPerson.deathYear + 1) {
          warnings.push(
            `Incohérence : enfant né en ${d.birthYear}, après le décès de ${targetPerson.firstName} (${targetPerson.deathYear}).`
          );
        }
      }
    } else if (rel === 'sibling') {
      if (typeof targetPerson.birthYear === 'number' && typeof d.birthYear === 'number') {
        const gap = Math.abs(d.birthYear - targetPerson.birthYear);
        if (gap > 30) {
          warnings.push(`Écart inhabituel de ${gap} ans au sein d'une même fratrie.`);
        }
      }
    } else if (rel === 'spouse') {
      if (typeof targetPerson.birthYear === 'number' && typeof d.birthYear === 'number') {
        const gap = Math.abs(d.birthYear - targetPerson.birthYear);
        if (gap > 35) {
          warnings.push(`Écart d'âge important entre conjoints (${gap} ans).`);
        }
      }
    }
  }

  return { duplicate, warnings };
}

/**
 * Retourne tous les membres de l'arbre sans parents renseignés (bouts de branches),
 * triés du plus récent au plus ancien.
 */
export function findBranchEnds(people: Person[], unions: Union[]): Person[] {
  const hasKnownParent = new Set<string>();
  for (const union of unions) {
    if (!union.partner1Id && !union.partner2Id) continue;
    for (const childId of union.childrenIds) {
      hasKnownParent.add(childId);
    }
  }

  return people
    .filter((p) => !hasKnownParent.has(p.id))
    .sort((a, b) => {
      const ya = a.birthYear ?? a.deathYear ?? -9999;
      const yb = b.birthYear ?? b.deathYear ?? -9999;
      if (ya !== yb) return yb - ya;
      return a.lastName.localeCompare(b.lastName);
    });
}

/* =========================================================================
 * Rédaction IA d'un chapitre éditorial complet (`write_chapter`) + Pont Gemini
 * ========================================================================= */

export interface AiChapterDraftResult {
  seriesTitle?: string;
  periodLabel?: string;
  title: string;
  subtitle?: string;
  contentBlocks: NarrativeBlock[];
}

function truncateString(value: string | undefined, maxLen: number): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

function extractBlockText(obj: Record<string, unknown>): string {
  for (const key of ['text', 'content', 'body'] as const) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return '';
}

function normalizeBlockType(rawType: unknown): NarrativeBlock['type'] | 'section' | null {
  if (typeof rawType !== 'string') return null;
  const t = rawType.trim().toLowerCase();
  if (t === 'paragraph' || t === 'text' || t === 'p') return 'paragraph';
  if (t === 'heading' || t === 'title' || t === 'subtitle' || t === 'h2' || t === 'h3') {
    return 'heading';
  }
  if (t === 'quote' || t === 'citation') return 'quote';
  if (t === 'artifact_excerpt' || t === 'artifact' || t === 'media') return 'artifact_excerpt';
  if (t === 'mini_map' || t === 'map') return 'mini_map';
  if (t === 'section') return 'section';
  return null;
}

function splitTextIntoParagraphBlocks(rawText: string): NarrativeBlock[] {
  return rawText
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((text) => ({
      id: generateId(),
      type: 'paragraph' as const,
      text,
    }));
}

function normalizeFootnotes(rawFootnotes: unknown): NarrativeFootnote[] {
  if (!Array.isArray(rawFootnotes)) return [];
  return rawFootnotes
    .filter((fn): fn is Record<string, unknown> => Boolean(fn && typeof fn === 'object'))
    .map((fn, idx) => ({
      id: typeof fn.id === 'string' && fn.id.trim() ? fn.id.trim() : String(idx + 1),
      text: extractBlockText(fn),
    }))
    .filter((fn) => fn.text.length > 0);
}

function normalizeNarrativeBlock(raw: unknown): NarrativeBlock[] {
  if (typeof raw === 'string') {
    const text = raw.trim();
    return text ? [{ id: generateId(), type: 'paragraph', text }] : [];
  }
  if (!raw || typeof raw !== 'object') return [];

  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : generateId();
  const normalizedType = normalizeBlockType(obj.type);

  // Cas section mixte (ex: { heading/title, text/content/body })
  const sectionHeading =
    typeof obj.heading === 'string' && obj.heading.trim()
      ? obj.heading.trim()
      : typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim()
        : '';
  const bodyText = extractBlockText(obj);

  if (
    (normalizedType === 'section' || normalizedType === null) &&
    sectionHeading &&
    bodyText
  ) {
    const out: NarrativeBlock[] = [{ id: generateId(), type: 'heading', text: sectionHeading }];
    const footnotes = normalizeFootnotes(obj.footnotes);
    const paragraphs = splitTextIntoParagraphBlocks(bodyText);
    if (paragraphs.length > 0 && footnotes.length > 0) {
      const last = paragraphs[paragraphs.length - 1];
      if (last.type === 'paragraph') {
        last.footnotes = footnotes;
      }
    }
    out.push(...paragraphs);
    return out;
  }

  // Fallback intelligent si `type` est absent mais un texte est présent
  const effectiveType =
    normalizedType === 'section' ? 'paragraph' : normalizedType ?? (bodyText ? 'paragraph' : null);

  if (effectiveType === 'paragraph') {
    if (!bodyText) return [];
    const footnotes = normalizeFootnotes(obj.footnotes);
    return [
      footnotes.length > 0
        ? { id, type: 'paragraph', text: bodyText, footnotes }
        : { id, type: 'paragraph', text: bodyText },
    ];
  }

  if (effectiveType === 'heading') {
    const text = bodyText || sectionHeading;
    return text ? [{ id, type: 'heading', text }] : [];
  }

  if (effectiveType === 'quote') {
    if (!bodyText) return [];
    const attribution =
      typeof obj.attribution === 'string' && obj.attribution.trim()
        ? obj.attribution.trim()
        : typeof obj.source === 'string' && obj.source.trim()
          ? obj.source.trim()
          : undefined;
    return [{ id, type: 'quote', text: bodyText, attribution }];
  }

  if (effectiveType === 'artifact_excerpt') {
    const mediaId =
      typeof obj.mediaId === 'string' && obj.mediaId.trim()
        ? obj.mediaId.trim()
        : typeof obj.media_id === 'string' && obj.media_id.trim()
          ? obj.media_id.trim()
          : '';
    if (!mediaId) return [];
    const annotationId =
      typeof obj.annotationId === 'string' && obj.annotationId.trim()
        ? obj.annotationId.trim()
        : typeof obj.annotation_id === 'string' && obj.annotation_id.trim()
          ? obj.annotation_id.trim()
          : undefined;
    const caption =
      typeof obj.caption === 'string' && obj.caption.trim() ? obj.caption.trim() : undefined;
    const layout = obj.layout === 'inset' ? 'inset' : 'wide';
    return [{ id, type: 'artifact_excerpt', mediaId, annotationId, caption, layout }];
  }

  if (effectiveType === 'mini_map') {
    const rawIds = Array.isArray(obj.personIds)
      ? obj.personIds
      : Array.isArray(obj.person_ids)
        ? obj.person_ids
        : [];
    const personIds = rawIds.filter(
      (pid): pid is string => typeof pid === 'string' && Boolean(pid.trim())
    );
    if (personIds.length === 0) return [];
    return [
      {
        id,
        type: 'mini_map',
        title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : undefined,
        caption: typeof obj.caption === 'string' && obj.caption.trim() ? obj.caption.trim() : undefined,
        personIds,
        showTrajectory: typeof obj.showTrajectory === 'boolean' ? obj.showTrajectory : true,
      },
    ];
  }

  return [];
}

function normalizeNarrativeBlocks(rawList: unknown[]): NarrativeBlock[] {
  const blocks: NarrativeBlock[] = [];
  for (const item of rawList) {
    blocks.push(...normalizeNarrativeBlock(item));
  }
  return blocks;
}

function formatRawPreview(raw: unknown, maxLen = 150): string {
  try {
    const serialized = typeof raw === 'string' ? raw : JSON.stringify(raw);
    if (!serialized) return String(raw);
    return serialized.length > maxLen ? `${serialized.slice(0, maxLen)}…` : serialized;
  } catch {
    const str = String(raw);
    return str.length > maxLen ? `${str.slice(0, maxLen)}…` : str;
  }
}

function tryParseJsonString(text: string): unknown | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  let jsonCandidate = trimmed;
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    jsonCandidate = fencedMatch[1].trim();
  } else {
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      jsonCandidate = trimmed.slice(firstBrace, lastBrace + 1);
    } else {
      return null;
    }
  }
  try {
    return JSON.parse(jsonCandidate);
  } catch {
    return null;
  }
}

function enrichChapterBlocks(
  blocks: NarrativeBlock[],
  persons: Person[],
  media: MediaItem[]
): NarrativeBlock[] {
  const result = [...blocks];

  // Ajoute un bloc mini_map automatique si >= 2 lieux distincts géocodés et aucune carte présente
  const hasMiniMap = result.some((b) => b.type === 'mini_map');
  if (!hasMiniMap) {
    const geocoded = persons.filter(
      (p) => typeof p.birthLat === 'number' && typeof p.birthLng === 'number'
    );
    const distinctCoords = new Set(
      geocoded.map((p) => `${p.birthLat!.toFixed(2)},${p.birthLng!.toFixed(2)}`)
    );
    if (distinctCoords.size >= 2) {
      result.push({
        id: generateId(),
        type: 'mini_map',
        title: 'Géographie de ce chapitre',
        caption: 'Lieux de naissance et trajectoires familiales évoqués dans ce récit.',
        personIds: geocoded.map((p) => p.id),
        showTrajectory: true,
      });
    }
  }

  // Ajoute un bloc artifact_excerpt pour chaque archive sélectionnée non encore placée
  const usedMediaIds = new Set(
    result
      .filter((b): b is Extract<NarrativeBlock, { type: 'artifact_excerpt' }> => b.type === 'artifact_excerpt')
      .map((b) => b.mediaId)
  );
  for (const item of media) {
    if (!usedMediaIds.has(item.id)) {
      result.push({
        id: generateId(),
        type: 'artifact_excerpt',
        mediaId: item.id,
        caption: [item.title, item.archiveRef].filter(Boolean).join(' — '),
        layout: 'wide',
      });
    }
  }

  return result;
}

export function normalizeChapterDraftPayload(
  raw: unknown,
  persons: Person[],
  media: MediaItem[]
): AiChapterDraftResult {
  // Si la réponse est une chaîne, tenter d'extraire un JSON avant de découper en texte brut
  let source: unknown = raw;
  if (typeof raw === 'string') {
    const parsedFromString = tryParseJsonString(raw);
    if (parsedFromString && typeof parsedFromString === 'object') {
      source = parsedFromString;
    } else {
      const blocksFromText = splitTextIntoParagraphBlocks(raw);
      if (blocksFromText.length > 0) {
        return {
          title: 'Nouveau chapitre',
          contentBlocks: enrichChapterBlocks(blocksFromText, persons, media),
        };
      }
      console.warn('Réponse brute write_chapter:', raw);
      throw new AiEdgeError(
        `Aucun bloc narratif exploitable n'a été trouvé dans la réponse. Extrait : ${formatRawPreview(raw)}`,
        true
      );
    }
  }

  if (!source || typeof source !== 'object') {
    console.warn('Réponse brute write_chapter:', raw);
    throw new AiEdgeError(
      `La réponse du chapitre doit être un objet JSON. Extrait : ${formatRawPreview(raw)}`,
      true
    );
  }

  const rootObj = source as Record<string, unknown>;

  // Déballe une éventuelle réponse imbriquée (`chapter` puis `data`)
  const nestedChapter =
    rootObj.chapter && typeof rootObj.chapter === 'object' && !Array.isArray(rootObj.chapter)
      ? (rootObj.chapter as Record<string, unknown>)
      : null;
  const nestedData =
    rootObj.data && typeof rootObj.data === 'object' && !Array.isArray(rootObj.data)
      ? (rootObj.data as Record<string, unknown>)
      : null;
  const targetObj = nestedChapter ?? nestedData ?? rootObj;

  const candidateArrays: unknown[] = [];
  const blockKeys = ['blocks', 'contentBlocks', 'content_blocks', 'sections', 'paragraphs'] as const;
  for (const container of targetObj === rootObj ? [rootObj] : [targetObj, rootObj]) {
    for (const key of blockKeys) {
      if (Array.isArray(container[key])) {
        candidateArrays.push(container[key]);
      }
    }
  }

  let blocks: NarrativeBlock[] = [];
  for (const candidate of candidateArrays) {
    const normalized = normalizeNarrativeBlocks(candidate as unknown[]);
    if (normalized.length > 0) {
      blocks = normalized;
      break;
    }
  }

  // Fallback : champ texte brut (`story`, `text`, `content`, `narrative`, `body`) découpé sur \n\n
  if (blocks.length === 0) {
    const textKeys = ['story', 'text', 'content', 'narrative', 'body'] as const;
    for (const container of targetObj === rootObj ? [rootObj] : [targetObj, rootObj]) {
      for (const key of textKeys) {
        const val = container[key];
        if (typeof val === 'string' && val.trim()) {
          blocks = splitTextIntoParagraphBlocks(val);
          if (blocks.length > 0) break;
        }
      }
      if (blocks.length > 0) break;
    }
  }

  if (blocks.length === 0) {
    console.warn('Réponse brute write_chapter:', raw);
    throw new AiEdgeError(
      `Aucun bloc narratif exploitable n'a été trouvé dans la réponse. Extrait : ${formatRawPreview(raw)}`,
      true
    );
  }

  const pickString = (...keys: string[]): string | undefined => {
    for (const container of targetObj === rootObj ? [rootObj] : [targetObj, rootObj]) {
      for (const key of keys) {
        const val = container[key];
        if (typeof val === 'string' && val.trim()) {
          return val.trim();
        }
      }
    }
    return undefined;
  };

  const title = pickString('title') ?? 'Nouveau chapitre';
  const subtitle = pickString('subtitle');
  const seriesTitle = pickString('seriesTitle', 'series_title');
  const periodLabel = pickString('periodLabel', 'period_label');

  return {
    seriesTitle,
    periodLabel,
    title,
    subtitle,
    contentBlocks: enrichChapterBlocks(blocks, persons, media),
  };
}

export function buildSlimWriteChapterPayload(params: {
  theme: string;
  persons: Person[];
  media: MediaItem[];
}) {
  const persons = params.persons.map((p) => ({
    id: p.id,
    firstName: p.firstName,
    lastName: p.lastName,
    gender: p.gender,
    birthDateText: p.birthDateText,
    birthYear: p.birthYear,
    birthPlace: p.birthPlace,
    deathDateText: p.isLiving ? undefined : p.deathDateText,
    deathYear: p.isLiving ? undefined : p.deathYear,
    deathPlace: p.isLiving ? undefined : p.deathPlace,
    occupation: p.occupation,
    bio: truncateString(p.bio, 250),
  }));

  const media = params.media.map((m) => ({
    id: m.id,
    title: m.title,
    category: m.category,
    eventYear: m.eventYear,
    place: m.place,
    summary: m.summary,
    transcription: truncateString(m.transcription, 500),
    translation: truncateString(m.translation, 500),
  }));

  return {
    mode: 'write_chapter' as const,
    targetPerson: { theme: params.theme },
    familyContext: {
      persons,
      media,
    },
  };
}

export async function invokeAiWriteChapter(params: {
  theme: string;
  persons: Person[];
  media: MediaItem[];
}): Promise<AiChapterDraftResult> {
  const supabase = getSupabaseClient();
  const body = buildSlimWriteChapterPayload(params);
  const { data, error } = await supabase.functions.invoke('genealogy-ai', { body });

  if (error) {
    handleEdgeInvokeError(error, data);
  }
  if (data === null || data === undefined || (typeof data === 'string' && !data.trim())) {
    throw new AiEdgeError("La fonction IA n'a renvoyé aucun brouillon de chapitre.", true);
  }
  if (
    typeof data === 'object' &&
    'error' in (data as Record<string, unknown>) &&
    (data as Record<string, unknown>).error
  ) {
    handleEdgeInvokeError(String((data as Record<string, unknown>).error), data);
  }

  return normalizeChapterDraftPayload(data, params.persons, params.media);
}

export function buildGeminiChapterPrompt(params: {
  theme: string;
  persons: Person[];
  media: MediaItem[];
}): string {
  const peopleLines = params.persons.map(
    (p) =>
      `- id: "${p.id}" | ${getDisplayName(p, true)}${p.maidenName ? ` (né·e ${p.maidenName})` : ''} | ${p.birthDateText || p.birthYear || '?'} ${p.birthPlace ? `à ${p.birthPlace}` : ''} – ${p.isLiving ? 'en vie' : `${p.deathDateText || p.deathYear || '?'} ${p.deathPlace ? `à ${p.deathPlace}` : ''}`}${p.occupation ? ` | ${p.occupation}` : ''}`
  );
  const mediaLines =
    params.media.length > 0
      ? params.media.map(
          (m) =>
            `- mediaId: "${m.id}" | ${m.title}${m.eventYear ? ` (${m.eventYear})` : ''}${m.place ? ` · ${m.place}` : ''}${m.archiveRef ? ` · ${m.archiveRef}` : ''}`
        )
      : ['- Aucune archive sélectionnée.'];

  return `Tu es un historien et rédacteur en chef d'une revue muséale consacrée à la mémoire familiale.
Rédige un chapitre éditorial élégant, rigoureux et incarné (style magazine / livre d'art) en français sur le thème suivant :

### Thème du chapitre
${params.theme}

### Personnes à mobiliser (utilise leur exact \`id\` pour les mentions [[Nom Complet|id]])
${peopleLines.join('\n')}

### Archives disponibles (utilise leur exact \`mediaId\` pour les blocs artifact_excerpt)
${mediaLines.join('\n')}

### Règles impératives
- N'invente AUCUNE date, filiation ou fait non fourni. Contextualise historiquement sobrement.
- Insère des mentions interactives au format exact \`[[Prénom Nom|person_id]]\` dans les paragraphes dès qu'un membre apparaît.
- Utilise éventuellement des notes de bas de page \`[^1]\` avec un tableau \`footnotes: [{ "id": "1", "text": "..." }]\`.
- Structure le récit avec des blocs \`heading\`, \`paragraph\`, \`quote\`, et place les \`artifact_excerpt\` pertinents.
- Réponds UNIQUEMENT avec un bloc JSON valide au format exact :

\`\`\`json
{
  "seriesTitle": "Chroniques familiales",
  "periodLabel": "1871–1945",
  "title": "Titre littéraire du chapitre",
  "subtitle": "Sous-titre évocateur en une phrase",
  "contentBlocks": [
    {
      "id": "b1",
      "type": "paragraph",
      "text": "Au tournant du siècle, [[Prénom Nom|id-exact]] quitte...",
      "footnotes": [{ "id": "1", "text": "Source ou précision historique." }]
    },
    { "id": "b2", "type": "heading", "text": "Intertitre de section" },
    { "id": "b3", "type": "quote", "text": "Citation ou extrait significatif.", "attribution": "Acte ou contexte" },
    { "id": "b4", "type": "artifact_excerpt", "mediaId": "mediaId-exact", "caption": "Légende sobre", "layout": "wide" }
  ]
}
\`\`\``;
}

export function parseGeminiChapterResponse(
  rawText: string,
  persons: Person[],
  media: MediaItem[]
): AiChapterDraftResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Veuillez coller la réponse JSON générée par Gemini.');
  }

  let jsonCandidate = trimmed;
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    jsonCandidate = fencedMatch[1].trim();
  } else {
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      jsonCandidate = trimmed.slice(firstBrace, lastBrace + 1);
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonCandidate);
  } catch {
    throw new Error(
      "Le texte collé ne contient pas un JSON valide. Demandez à Gemini de renvoyer uniquement le bloc JSON demandé."
    );
  }

  return normalizeChapterDraftPayload(parsed, persons, media);
}
