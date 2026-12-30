import type { ArchiveCategory, Gender, MediaType, Person, UnionType } from '../types/genealogy';

export function getInitials(person: Pick<Person, 'firstName' | 'lastName'>): string {
  const firstClean = person.firstName.trim().replace(/^[^\p{L}\p{N}]+/u, '');
  const lastClean = person.lastName.trim().replace(/^[^\p{L}\p{N}]+/u, '');
  const first = firstClean.charAt(0);
  const last = lastClean.charAt(0);
  return `${first}${last}`.toUpperCase() || '?';
}

export function getDisplayName(
  person: Pick<Person, 'firstName' | 'middleNames' | 'lastName'>,
  includeMiddle = false
): string {
  const parts = [person.firstName.trim()];
  if (includeMiddle && person.middleNames?.trim()) {
    parts.push(person.middleNames.trim());
  }
  parts.push(person.lastName.trim());
  return parts.filter(Boolean).join(' ');
}

export function getMaidenPrefix(gender: Gender): string {
  if (gender === 'F') return 'née';
  if (gender === 'M') return 'né';
  return 'né·e';
}

export function extractYearFromText(text?: string): number | undefined {
  if (!text) return undefined;
  const match = text.match(/\b(1[5-9]\d{2}|20\d{2}|2100)\b/);
  if (!match) return undefined;
  const year = Number.parseInt(match[1], 10);
  return Number.isFinite(year) ? year : undefined;
}

function compactDateLabel(text?: string, year?: number): string | undefined {
  if (year && text && /\bvers\b/i.test(text)) {
    return `vers ${year}`;
  }
  if (year) {
    return String(year);
  }
  if (text?.trim()) {
    return text.trim();
  }
  return undefined;
}

export function formatLifespan(person: Person): string {
  const birth = compactDateLabel(person.birthDateText, person.birthYear);
  const death = compactDateLabel(person.deathDateText, person.deathYear);

  if (person.isLiving) {
    if (birth) {
      const prefix = person.gender === 'F' ? 'née' : person.gender === 'M' ? 'né' : 'né·e';
      const preposition = /^\d{4}$/.test(birth) ? 'en ' : '';
      return `${prefix} ${preposition}${birth}`;
    }
    return 'En vie';
  }

  if (birth && death) return `${birth} – ${death}`;
  if (birth) return `${birth} – ?`;
  if (death) return `? – ${death}`;
  return 'Dates inconnues';
}

export function formatPrimaryLocation(person: Person): string | undefined {
  if (person.birthPlace?.trim()) return person.birthPlace.trim();
  if (person.deathPlace?.trim()) return person.deathPlace.trim();
  return undefined;
}

export function normalizeForSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function formatUnionType(type: UnionType): string {
  switch (type) {
    case 'marriage':
      return 'Mariage';
    case 'pacs':
      return 'PACS';
    case 'partnership':
      return 'Union libre';
    case 'divorced':
      return 'Divorcé / Séparé';
    case 'unknown':
    default:
      return 'Inconnu';
  }
}

export function formatMediaType(type: MediaType): string {
  switch (type) {
    case 'photo':
      return 'Photographie';
    case 'act_scan':
      return "Scan d'acte";
    case 'document':
      return 'Document';
    case 'audio':
      return 'Audio';
    case 'video':
      return 'Vidéo';
  }
}

export function formatArchiveCategory(category?: ArchiveCategory): string {
  switch (category) {
    case 'acte_naissance':
      return 'Acte de naissance';
    case 'mariage':
      return 'Acte de mariage';
    case 'deces':
      return 'Acte de décès';
    case 'notaire':
      return 'Acte notarié';
    case 'recensement':
      return 'Recensement';
    case 'photo':
      return 'Photographie';
    case 'presse':
      return 'Presse';
    case 'document':
    default:
      return 'Document';
  }
}

export function formatGender(gender: Gender): string {
  switch (gender) {
    case 'M':
      return 'Homme';
    case 'F':
      return 'Femme';
    case 'X':
      return 'Non binaire / X';
    case 'U':
    default:
      return 'Non renseigné';
  }
}

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_V4_REGEX.test(value);
}

/**
 * Génère systématiquement un UUID v4 compatible avec les colonnes PostgreSQL UUID.
 */
export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const rand = (Math.random() * 16) | 0;
    const value = char === 'x' ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function sanitizeStorageFilename(filename: string): string {
  const normalized = filename
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return normalized.slice(0, 80) || 'fichier';
}

export function isPdfRef(pathOrUrl?: string): boolean {
  if (!pathOrUrl) return false;
  const clean = pathOrUrl.split('?')[0].toLowerCase();
  return clean.endsWith('.pdf') || pathOrUrl.startsWith('data:application/pdf');
}

export function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}
