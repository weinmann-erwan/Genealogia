import type { NarrativeBlock } from '../types/genealogy';

export type ParagraphToken =
  | { kind: 'text'; value: string }
  | { kind: 'mention'; label: string; personId: string }
  | { kind: 'footnote'; refId: string };

export interface ResolvedFootnote {
  key: string;
  blockId: string;
  refId: string;
  number: number;
  text: string;
}

const INLINE_TOKEN_REGEX = /\[\[([^\]|]+)\|([^\]]+)\]\]|\[\^([^\]]+)\]/g;

/**
 * Découpe un paragraphe en texte brut, mentions d'ancêtres `[[Nom Complet|person_id]]`
 * et appels de note de bas de page `[^ref]`.
 */
export function parseParagraphTokens(text: string): ParagraphToken[] {
  const tokens: ParagraphToken[] = [];
  if (!text) return tokens;

  let lastIndex = 0;
  INLINE_TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = INLINE_TOKEN_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'text', value: text.slice(lastIndex, match.index) });
    }

    if (match[1] !== undefined && match[2] !== undefined) {
      const label = match[1].trim();
      const personId = match[2].trim();
      if (label && personId) {
        tokens.push({ kind: 'mention', label, personId });
      } else {
        tokens.push({ kind: 'text', value: match[0] });
      }
    } else if (match[3] !== undefined) {
      const refId = match[3].trim();
      if (refId) {
        tokens.push({ kind: 'footnote', refId });
      } else {
        tokens.push({ kind: 'text', value: match[0] });
      }
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    tokens.push({ kind: 'text', value: text.slice(lastIndex) });
  }

  return tokens;
}

/**
 * Collecte toutes les notes de bas de page du chapitre dans l'ordre de lecture
 * et leur attribue un numéro global séquentiel (1, 2, 3…).
 */
export function collectChapterFootnotes(blocks: NarrativeBlock[]): {
  list: ResolvedFootnote[];
  byKey: Map<string, ResolvedFootnote>;
} {
  const list: ResolvedFootnote[] = [];
  const byKey = new Map<string, ResolvedFootnote>();

  for (const block of blocks) {
    if (block.type !== 'paragraph' || !block.footnotes || block.footnotes.length === 0) continue;

    // Préserve l'ordre des appels dans le texte puis ajoute les notes éventuelles non appelées
    const orderedIds: string[] = [];
    for (const token of parseParagraphTokens(block.text)) {
      if (token.kind === 'footnote' && !orderedIds.includes(token.refId)) {
        orderedIds.push(token.refId);
      }
    }
    for (const fn of block.footnotes) {
      if (!orderedIds.includes(fn.id)) {
        orderedIds.push(fn.id);
      }
    }

    const footnoteMap = new Map(block.footnotes.map((fn) => [fn.id, fn.text]));
    for (const refId of orderedIds) {
      const text = footnoteMap.get(refId)?.trim();
      if (!text) continue;
      const key = `${block.id}::${refId}`;
      if (byKey.has(key)) continue;
      const resolved: ResolvedFootnote = {
        key,
        blockId: block.id,
        refId,
        number: list.length + 1,
        text,
      };
      list.push(resolved);
      byKey.set(key, resolved);
    }
  }

  return { list, byKey };
}

/**
 * Extrait tous les identifiants de personnes mentionnées via `[[Nom|id]]` dans les paragraphes.
 */
export function extractMentionedPersonIds(blocks: NarrativeBlock[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const block of blocks) {
    if (block.type !== 'paragraph') continue;
    for (const token of parseParagraphTokens(block.text)) {
      if (token.kind === 'mention' && !seen.has(token.personId)) {
        seen.add(token.personId);
        result.push(token.personId);
      }
    }
  }
  return result;
}
