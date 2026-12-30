import type { Gender, MediaItem, Person, Union } from '../types/genealogy';
import { extractYearFromText, normalizeForSearch } from '../utils/formatters';

/**
 * Service client pour l'API publique gratuite de l'INSEE / MatchID
 * (`https://deces.matchid.io/deces/api/v1/search`).
 */

const MATCHID_PROXY_URL = '/api/matchid/search';
const MATCHID_API_URL = 'https://deces.matchid.io/deces/api/v1/search';
const MATCHID_WEB_URL = 'https://deces.matchid.io/search';
const MIN_MATCHID_INTERVAL_MS = 1100;

let matchIdQueueChain: Promise<void> = Promise.resolve();
let lastMatchIdRequestAt = 0;

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Recherche annulée.', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Recherche annulée.', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * File d'attente côté client garantissant au maximum 1 requête MatchID toutes les 1,1 s.
 */
function enqueueMatchIdRequest<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const run = async (): Promise<T> => {
    if (signal?.aborted) {
      throw new DOMException('Recherche annulée.', 'AbortError');
    }
    const elapsed = Date.now() - lastMatchIdRequestAt;
    const waitMs = Math.max(0, MIN_MATCHID_INTERVAL_MS - elapsed);
    if (waitMs > 0) {
      await sleepWithAbort(waitMs, signal);
    }
    lastMatchIdRequestAt = Date.now();
    return task();
  };

  const resultPromise = matchIdQueueChain.then(run, run);
  matchIdQueueChain = resultPromise.then(
    () => undefined,
    () => undefined
  );
  return resultPromise;
}

const MONTHS_FR = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

export interface MatchIdSearchParams {
  lastName?: string;
  firstName?: string;
  birthYearFrom?: string;
  birthYearTo?: string;
  birthDateExact?: string;
  birthCity?: string;
  birthDepartment?: string;
  deathYear?: string;
  fuzzy?: boolean;
  size?: number;
}

export interface MatchIdLocationRaw {
  city?: string | string[];
  cityCode?: string;
  departmentCode?: string | string[];
  country?: string;
  countryCode?: string;
  latitude?: number;
  longitude?: number;
}

export interface MatchIdPersonRaw {
  id?: string;
  score?: number;
  name?: {
    first?: string[] | string;
    last?: string;
  };
  sex?: string;
  birth?: {
    date?: string;
    location?: MatchIdLocationRaw;
  };
  death?: {
    date?: string;
    age?: number;
    certificateId?: string;
    location?: MatchIdLocationRaw;
  };
}

export interface MatchIdPerson {
  id: string;
  firstName: string;
  middleNames?: string;
  lastName: string;
  gender: Gender;
  birthDateText?: string;
  birthYear?: number;
  birthPlace?: string;
  birthCity?: string;
  birthLat?: number;
  birthLng?: number;
  deathDateText?: string;
  deathYear?: number;
  deathPlace?: string;
  deathCity?: string;
  age?: number;
  certificateId?: string;
  rawBirthDate?: string;
  rawDeathDate?: string;
  score?: number;
}

export interface MatchIdSearchResult {
  total: number;
  persons: MatchIdPerson[];
  webFallbackUrl: string;
}

export class MatchIdSearchError extends Error {
  readonly webFallbackUrl: string;

  constructor(message: string, webFallbackUrl: string) {
    super(message);
    this.name = 'MatchIdSearchError';
    this.webFallbackUrl = webFallbackUrl;
  }
}

export function formatTitleCaseName(raw?: string): string {
  if (!raw?.trim()) return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/(^|[\s\-’'])(\p{L})/gu, (_m, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
}

export function parseInseeDate(raw?: string): { text?: string; year?: number } {
  if (!raw?.trim()) return {};
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 4) return { text: raw.trim() };

  const year = Number.parseInt(digits.slice(0, 4), 10);
  if (!Number.isFinite(year) || year < 1000) return {};

  const month = digits.length >= 6 ? Number.parseInt(digits.slice(4, 6), 10) : 0;
  const day = digits.length >= 8 ? Number.parseInt(digits.slice(6, 8), 10) : 0;

  if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
    return {
      text: `${day} ${MONTHS_FR[month - 1]} ${year}`,
      year,
    };
  }
  if (month >= 1 && month <= 12) {
    return {
      text: `${MONTHS_FR[month - 1]} ${year}`,
      year,
    };
  }
  return {
    text: String(year),
    year,
  };
}

function pickFirstString(val?: string | string[]): string | undefined {
  if (!val) return undefined;
  if (Array.isArray(val)) return val.find((s) => Boolean(s?.trim()))?.trim();
  return val.trim() || undefined;
}

export function formatInseeLocation(loc?: MatchIdLocationRaw): {
  place?: string;
  city?: string;
  lat?: number;
  lng?: number;
} {
  if (!loc) return {};
  const rawCity = pickFirstString(loc.city);
  const city = rawCity ? formatTitleCaseName(rawCity) : undefined;
  const dept = pickFirstString(loc.departmentCode);
  const country = loc.country?.trim();
  const isFrance =
    !country ||
    country.toLowerCase() === 'france' ||
    loc.countryCode?.toUpperCase() === 'FRA';

  let place: string | undefined;
  if (city && dept && isFrance) {
    place = `${city} (${dept})`;
  } else if (city && country && !isFrance) {
    place = `${city}, ${formatTitleCaseName(country)}`;
  } else if (city) {
    place = city;
  } else if (country && !isFrance) {
    place = formatTitleCaseName(country);
  }

  const lat =
    typeof loc.latitude === 'number' && Number.isFinite(loc.latitude)
      ? Math.round(loc.latitude * 100000) / 100000
      : undefined;
  const lng =
    typeof loc.longitude === 'number' && Number.isFinite(loc.longitude)
      ? Math.round(loc.longitude * 100000) / 100000
      : undefined;

  return { place, city, lat, lng };
}

export function extractCityAndDept(place?: string): {
  city?: string;
  departmentCode?: string;
} {
  if (!place?.trim()) return {};
  const deptMatch = place.match(/\(\s*(\d{2,3}|2[abAB])\s*\)/);
  const departmentCode = deptMatch ? deptMatch[1].toUpperCase() : undefined;
  const city = place
    .replace(/\([^)]*\)/g, '')
    .split(',')[0]
    .trim();
  return {
    city: city || undefined,
    departmentCode,
  };
}

function sanitizeYear(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!/^\d{4}$/.test(trimmed)) return undefined;
  const num = Number.parseInt(trimmed, 10);
  if (num < 1700 || num > 2100) return undefined;
  return trimmed;
}

function buildBirthDateParam(params: MatchIdSearchParams): string | undefined {
  if (params.birthDateExact?.trim()) {
    return params.birthDateExact.trim();
  }
  const from = sanitizeYear(params.birthYearFrom);
  const to = sanitizeYear(params.birthYearTo);
  if (from && to) {
    if (from === to) return from;
    const start = Number.parseInt(from, 10) <= Number.parseInt(to, 10) ? from : to;
    const end = Number.parseInt(from, 10) <= Number.parseInt(to, 10) ? to : from;
    return `01/01/${start}-31/12/${end}`;
  }
  if (from) return `01/01/${from}-31/12/${new Date().getFullYear()}`;
  if (to) return `01/01/1850-31/12/${to}`;
  return undefined;
}

export function buildMatchIdWebUrl(params: MatchIdSearchParams): string {
  const tokens: string[] = [];
  if (params.firstName?.trim()) tokens.push(params.firstName.trim());
  if (params.lastName?.trim()) tokens.push(params.lastName.trim());
  if (params.birthCity?.trim()) tokens.push(params.birthCity.trim());

  const query = new URLSearchParams();
  if (tokens.length > 0) query.set('q', tokens.join(' '));
  if (params.lastName?.trim()) query.set('ln', params.lastName.trim());
  if (params.firstName?.trim()) query.set('fn', params.firstName.trim());
  const birthDate = buildBirthDateParam(params);
  if (birthDate) query.set('bd', birthDate);
  if (params.deathYear?.trim()) query.set('dd', params.deathYear.trim());
  if (params.birthCity?.trim()) query.set('bc', params.birthCity.trim());

  return `${MATCHID_WEB_URL}?${query.toString()}`;
}

export function parseMatchIdPerson(raw: MatchIdPersonRaw): MatchIdPerson {
  const firstArr = Array.isArray(raw.name?.first)
    ? raw.name.first.filter(Boolean)
    : raw.name?.first
      ? raw.name.first.split(/\s+/).filter(Boolean)
      : [];

  const firstName = firstArr[0] ? formatTitleCaseName(firstArr[0]) : 'Inconnu';
  const middleNames =
    firstArr.length > 1
      ? firstArr
          .slice(1)
          .map((n) => formatTitleCaseName(n))
          .join(' ')
      : undefined;
  const lastName = raw.name?.last ? formatTitleCaseName(raw.name.last) : 'Inconnu';

  const sx = raw.sex?.toUpperCase();
  const gender: Gender = sx === 'M' ? 'M' : sx === 'F' ? 'F' : 'U';

  const birthDate = parseInseeDate(raw.birth?.date);
  const deathDate = parseInseeDate(raw.death?.date);
  const birthLoc = formatInseeLocation(raw.birth?.location);
  const deathLoc = formatInseeLocation(raw.death?.location);

  const age =
    typeof raw.death?.age === 'number' && Number.isFinite(raw.death.age)
      ? raw.death.age
      : birthDate.year && deathDate.year
        ? Math.max(0, deathDate.year - birthDate.year)
        : undefined;

  return {
    id: raw.id || `${lastName}-${firstName}-${raw.birth?.date ?? ''}-${raw.death?.date ?? ''}`,
    firstName,
    middleNames,
    lastName,
    gender,
    birthDateText: birthDate.text,
    birthYear: birthDate.year,
    birthPlace: birthLoc.place,
    birthCity: birthLoc.city,
    birthLat: birthLoc.lat,
    birthLng: birthLoc.lng,
    deathDateText: deathDate.text,
    deathYear: deathDate.year,
    deathPlace: deathLoc.place,
    deathCity: deathLoc.city,
    age,
    certificateId: raw.death?.certificateId?.trim() || undefined,
    rawBirthDate: raw.birth?.date,
    rawDeathDate: raw.death?.date,
    score: raw.score,
  };
}

export async function searchMatchId(
  params: MatchIdSearchParams,
  signal?: AbortSignal
): Promise<MatchIdSearchResult> {
  const webFallbackUrl = buildMatchIdWebUrl(params);
  const query = new URLSearchParams();

  if (params.lastName?.trim()) query.set('lastName', params.lastName.trim());
  if (params.firstName?.trim()) query.set('firstName', params.firstName.trim());
  const birthDate = buildBirthDateParam(params);
  if (birthDate) query.set('birthDate', birthDate);
  if (params.birthCity?.trim()) query.set('birthCity', params.birthCity.trim());
  if (params.birthDepartment?.trim()) query.set('birthDepartment', params.birthDepartment.trim());
  const validDeathYear = sanitizeYear(params.deathYear);
  if (validDeathYear) query.set('deathDate', validDeathYear);
  query.set('fuzzy', String(params.fuzzy ?? true));
  query.set('size', String(params.size ?? 20));

  const queryString = query.toString();

  try {
    return await enqueueMatchIdRequest(async () => {
      // Passe d'abord par le proxy Vite local (/api/matchid/search) pour éviter le blocage CORS
      let response = await fetch(`${MATCHID_PROXY_URL}?${queryString}`, {
        method: 'GET',
        signal,
        headers: {
          Accept: 'application/json',
        },
      });

      // Repli automatique direct (ex. si déployé en statique sans proxy)
      if (response.status === 404) {
        response = await fetch(`${MATCHID_API_URL}?${queryString}`, {
          method: 'GET',
          signal,
          headers: {
            Accept: 'application/json',
          },
        });
      }

      if (!response.ok) {
        throw new MatchIdSearchError(
          `L'API INSEE / MatchID a répondu avec une erreur (${response.status}). Vous pouvez consulter directement la recherche officielle.`,
          webFallbackUrl
        );
      }

      const payload = (await response.json()) as {
        response?: {
          total?: number;
          persons?: MatchIdPersonRaw[];
        };
      };

      const rawList = Array.isArray(payload.response?.persons) ? payload.response.persons : [];
      const total =
        typeof payload.response?.total === 'number' ? payload.response.total : rawList.length;

      return {
        total,
        persons: rawList.map(parseMatchIdPerson),
        webFallbackUrl,
      };
    }, signal);
  } catch (err) {
    if (err instanceof MatchIdSearchError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new MatchIdSearchError(
      "Impossible de joindre l'API MatchID directement depuis le navigateur (erreur réseau ou restriction CORS). Ouvrez la recherche pré-remplie sur deces.matchid.io.",
      webFallbackUrl
    );
  }
}

export function buildInseeMediaItem(
  personId: string,
  record: MatchIdPerson
): Omit<MediaItem, 'id'> {
  const fullName = [record.firstName, record.middleNames, record.lastName.toUpperCase()]
    .filter(Boolean)
    .join(' ');
  const deathCityLabel = record.deathCity || record.deathPlace || 'Commune inconnue';
  const archiveRef = record.certificateId
    ? `INSEE / MatchID · Acte n° ${record.certificateId} — Mairie de ${deathCityLabel}${
        record.deathYear ? ` (${record.deathYear})` : ''
      }`
    : `INSEE / MatchID · Index des décès — ${deathCityLabel}${
        record.deathYear ? ` (${record.deathYear})` : ''
      }`;

  const lines: string[] = [];
  lines.push(
    `${fullName}, né${record.gender === 'F' ? 'e' : ''} ${
      record.birthDateText ? `le ${record.birthDateText}` : '(date inconnue)'
    }${record.birthPlace ? ` à ${record.birthPlace}` : ''}, décédé${
      record.gender === 'F' ? 'e' : ''
    } ${record.deathDateText ? `le ${record.deathDateText}` : '(date inconnue)'}${
      record.deathPlace ? ` à ${record.deathPlace}` : ''
    }.`
  );
  if (record.certificateId) {
    lines.push(
      `Numéro d'acte INSEE : ${record.certificateId}. Copie intégrale à demander en mairie pour identifier la filiation.`
    );
  }

  return {
    personId,
    type: 'document',
    category: 'deces',
    title: `Acte de décès INSEE — ${record.firstName} ${record.lastName}`,
    summary: `Référence issue du fichier des décès INSEE (MatchID)${
      record.deathPlace ? ` à ${record.deathPlace}` : ''
    }.`,
    dateText: record.deathDateText,
    eventYear: record.deathYear,
    place: record.deathPlace,
    archiveRef,
    transcription: lines.join(' '),
  };
}

export type MatchIdRelevanceTier = 'strong' | 'verify' | 'homonym';

export interface MatchIdScoreResult {
  score: number;
  tier: MatchIdRelevanceTier;
  label: string;
}

export function estimateBirthYearRange(
  person: Person,
  people: Person[],
  unions: Union[]
): { from?: number; to?: number; estimatedYear?: number; isEstimated: boolean } {
  const knownYear = person.birthYear ?? extractYearFromText(person.birthDateText);
  if (typeof knownYear === 'number') {
    return {
      from: knownYear - 2,
      to: knownYear + 2,
      estimatedYear: knownYear,
      isEstimated: false,
    };
  }

  const byId = new Map(people.map((p) => [p.id, p]));
  const parentYears: number[] = [];
  const childYears: number[] = [];
  const spouseYears: number[] = [];

  for (const union of unions) {
    if (union.childrenIds.includes(person.id)) {
      for (const pid of [union.partner1Id, union.partner2Id]) {
        const parent = pid ? byId.get(pid) : undefined;
        const y = parent?.birthYear ?? extractYearFromText(parent?.birthDateText);
        if (typeof y === 'number') parentYears.push(y);
      }
    }
    const isP1 = union.partner1Id === person.id;
    const isP2 = union.partner2Id === person.id;
    if (isP1 || isP2) {
      const other = byId.get((isP1 ? union.partner2Id : union.partner1Id) ?? '');
      const sy = other?.birthYear ?? extractYearFromText(other?.birthDateText);
      if (typeof sy === 'number') spouseYears.push(sy);
      for (const cid of union.childrenIds) {
        const child = byId.get(cid);
        const cy = child?.birthYear ?? extractYearFromText(child?.birthDateText);
        if (typeof cy === 'number') childYears.push(cy);
      }
    }
  }

  if (parentYears.length > 0) {
    const avg = Math.round(parentYears.reduce((a, b) => a + b, 0) / parentYears.length);
    const est = avg + 28;
    return { from: est - 12, to: est + 12, estimatedYear: est, isEstimated: true };
  }
  if (childYears.length > 0) {
    const earliest = Math.min(...childYears);
    const est = earliest - 28;
    return { from: est - 12, to: est + 12, estimatedYear: est, isEstimated: true };
  }
  if (spouseYears.length > 0) {
    const avg = Math.round(spouseYears.reduce((a, b) => a + b, 0) / spouseYears.length);
    return { from: avg - 8, to: avg + 8, estimatedYear: avg, isEstimated: true };
  }
  return { isEstimated: false };
}

export function scoreMatchIdResult(
  record: MatchIdPerson,
  targetPerson: Person,
  expectedDept?: string
): MatchIdScoreResult {
  let score = 0;

  const targetLast = normalizeForSearch(targetPerson.maidenName || targetPerson.lastName);
  const targetAltLast = normalizeForSearch(targetPerson.lastName);
  const recLast = normalizeForSearch(record.lastName);
  if (recLast && (recLast === targetLast || recLast === targetAltLast)) {
    score += 35;
  } else if (recLast && targetLast && (recLast.includes(targetLast) || targetLast.includes(recLast))) {
    score += 18;
  }

  const targetFirst = normalizeForSearch(targetPerson.firstName);
  const recFirst = normalizeForSearch(record.firstName);
  if (targetFirst && !targetPerson.firstName.startsWith('[')) {
    if (recFirst === targetFirst) score += 25;
    else if (record.middleNames && normalizeForSearch(record.middleNames).includes(targetFirst)) {
      score += 16;
    } else if (recFirst.startsWith(targetFirst) || targetFirst.startsWith(recFirst)) {
      score += 10;
    }
  }

  if (targetPerson.birthYear && record.birthYear) {
    const diff = Math.abs(targetPerson.birthYear - record.birthYear);
    if (diff === 0) score += 25;
    else if (diff <= 1) score += 18;
    else if (diff <= 3) score += 10;
    else if (diff > 10) score -= 20;
  }

  const { city: targetCity, departmentCode: targetDept } = extractCityAndDept(
    targetPerson.birthPlace
  );
  const { city: recCity, departmentCode: recDept } = extractCityAndDept(record.birthPlace);
  const deptGoal = expectedDept?.toUpperCase() || targetDept;

  if (targetCity && recCity && normalizeForSearch(targetCity) === normalizeForSearch(recCity)) {
    score += 15;
  } else if (deptGoal && recDept && deptGoal === recDept) {
    score += 9;
  }

  if (
    targetPerson.gender !== 'U' &&
    record.gender !== 'U' &&
    targetPerson.gender !== record.gender
  ) {
    score -= 25;
  }

  if (score >= 70) {
    return { score, tier: 'strong', label: 'Correspondance forte' };
  }
  if (score >= 42) {
    return { score, tier: 'verify', label: 'À vérifier' };
  }
  return { score, tier: 'homonym', label: 'Homonyme possible' };
}

export function findDuplicatePerson(record: MatchIdPerson, people: Person[]): Person | undefined {
  const recLast = normalizeForSearch(record.lastName);
  const recFirst = normalizeForSearch(record.firstName);

  return people.find((person) => {
    const pLast = normalizeForSearch(person.lastName);
    const pMaiden = person.maidenName ? normalizeForSearch(person.maidenName) : '';
    const pFirst = normalizeForSearch(person.firstName);

    const lastMatches = pLast === recLast || (Boolean(pMaiden) && pMaiden === recLast);
    if (!lastMatches || pFirst !== recFirst) return false;

    if (record.birthYear && person.birthYear) {
      return Math.abs(record.birthYear - person.birthYear) <= 1;
    }
    return true;
  });
}
