/**
 * Géocodage automatique via l'API publique OpenStreetMap Nominatim (sans clé API).
 * Respecte strictement la limite de 1 requête / seconde en file d'attente (1100 ms).
 */

export interface GeoCoords {
  lat: number;
  lng: number;
}

export interface GeocodeProgress {
  completed: number;
  total: number;
  locatedCount: number;
  currentPlace: string;
}

const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/search';
const MIN_DELAY_MS = 1100;

const geocodeCache = new Map<string, GeoCoords | null>();

const KNOWN_COUNTRIES_REGEX =
  /\b(france|allemagne|germany|belgique|belgium|suisse|switzerland|luxembourg|italie|italy|espagne|spain|portugal|royaume-uni|uk|angleterre|england|irlande|pays-bas|netherlands|pologne|poland|autriche|austria|etats-unis|usa|canada|maroc|algerie|tunisie|russie|ukraine|espagne|grece|suede|norvege|danemark)\b/i;

function normalizeCacheKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Nettoie un libellé de lieu généalogique pour améliorer le taux de correspondance Nominatim.
 * Exemples :
 * - "Metz (57)" -> "Metz, France"
 * - "Paris 14e (75)" -> "Paris 14e, France"
 * - "Beaune (Côte-d'Or)" -> "Beaune, Côte-d'Or, France"
 * - "Berlin, Allemagne" -> "Berlin, Allemagne"
 */
export function cleanPlaceForGeocoding(rawPlace: string): string {
  let cleaned = rawPlace.trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';

  let hasFrenchDeptCode = false;

  // Remplace les parenthèses contenant un code département français (ex: (57), (2A), (974))
  cleaned = cleaned.replace(/\s*\(\s*(\d{2,3}|2[abAB])\s*\)\s*/g, () => {
    hasFrenchDeptCode = true;
    return ', ';
  });

  // Remplace les autres parenthèses (ex: nom de département) par un segment séparé par virgule
  cleaned = cleaned.replace(/\s*\(([^)]+)\)\s*/g, (_match, inner: string) => {
    const trimmed = inner.trim();
    return trimmed ? `, ${trimmed}, ` : ', ';
  });

  // Nettoyage des virgules/espaces en excès
  cleaned = cleaned
    .replace(/\s*,\s*/g, ', ')
    .replace(/(,\s*)+/g, ', ')
    .replace(/^,\s*|,\s*$/g, '')
    .trim();

  if (!cleaned) return '';

  const hasCountry = KNOWN_COUNTRIES_REGEX.test(cleaned);
  if (hasFrenchDeptCode && !hasCountry) {
    return `${cleaned}, France`;
  }
  if (!hasCountry && cleaned.split(',').length >= 1) {
    // Heuristique prudente : si lieu sans pays et potentiellement français (ex. "Beaune, Côte-d'Or")
    if (cleaned.includes(',')) {
      return `${cleaned}, France`;
    }
  }

  return cleaned;
}

async function queryNominatim(query: string, signal?: AbortSignal): Promise<GeoCoords | null> {
  const url = `${NOMINATIM_ENDPOINT}?format=json&limit=1&accept-language=fr&q=${encodeURIComponent(query)}`;
  try {
    const response = await fetch(url, {
      method: 'GET',
      signal,
      headers: {
        Accept: 'application/json',
      },
    });
    if (!response.ok) return null;
    const results = (await response.json()) as Array<{ lat?: string; lon?: string }>;
    if (!Array.isArray(results) || results.length === 0) return null;

    const lat = Number.parseFloat(results[0].lat ?? '');
    const lng = Number.parseFloat(results[0].lon ?? '');
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    return {
      lat: Math.round(lat * 100000) / 100000,
      lng: Math.round(lng * 100000) / 100000,
    };
  } catch {
    return null;
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}

export async function geocodePlace(
  rawPlace: string,
  signal?: AbortSignal
): Promise<GeoCoords | null> {
  const cleaned = cleanPlaceForGeocoding(rawPlace);
  if (!cleaned) return null;

  const key = normalizeCacheKey(cleaned);
  if (geocodeCache.has(key)) {
    return geocodeCache.get(key) ?? null;
  }

  let coords = await queryNominatim(cleaned, signal);

  // Fallback : essaie la ville seule si plusieurs segments n'ont rien donné
  if (!coords && !signal?.aborted && cleaned.includes(',')) {
    const cityOnly = cleaned.split(',')[0].trim();
    if (cityOnly && normalizeCacheKey(cityOnly) !== key) {
      await sleep(MIN_DELAY_MS, signal);
      if (!signal?.aborted) {
        coords = await queryNominatim(cityOnly, signal);
      }
    }
  }

  if (!signal?.aborted) {
    geocodeCache.set(key, coords);
  }
  return coords;
}

/**
 * Géocode en file d'attente plusieurs personnes en dédupliquant les lieux identiques
 * et en respectant une pause minimale de 1,1 s entre chaque requête Nominatim.
 */
export async function geocodeMissingPlaces(
  items: { id: string; place: string }[],
  onProgress?: (progress: GeocodeProgress) => void,
  signal?: AbortSignal
): Promise<{ id: string; lat: number; lng: number }[]> {
  if (items.length === 0) return [];

  // Regrouper par lieu normalisé pour ne pas interroger plusieurs fois la même ville
  const byPlaceKey = new Map<string, { rawPlace: string; ids: string[] }>();
  for (const item of items) {
    const cleaned = cleanPlaceForGeocoding(item.place);
    if (!cleaned) continue;
    const key = normalizeCacheKey(cleaned);
    const existing = byPlaceKey.get(key);
    if (existing) {
      existing.ids.push(item.id);
    } else {
      byPlaceKey.set(key, { rawPlace: item.place, ids: [item.id] });
    }
  }

  const groups = Array.from(byPlaceKey.entries());
  const updates: { id: string; lat: number; lng: number }[] = [];
  let locatedPeopleCount = 0;

  for (let i = 0; i < groups.length; i += 1) {
    if (signal?.aborted) break;
    const [key, group] = groups[i];
    const wasCached = geocodeCache.has(key);

    onProgress?.({
      completed: i,
      total: groups.length,
      locatedCount: locatedPeopleCount,
      currentPlace: group.rawPlace,
    });

    if (i > 0 && !wasCached) {
      await sleep(MIN_DELAY_MS, signal);
      if (signal?.aborted) break;
    }

    const coords = await geocodePlace(group.rawPlace, signal);
    if (coords) {
      for (const id of group.ids) {
        updates.push({ id, lat: coords.lat, lng: coords.lng });
      }
      locatedPeopleCount += group.ids.length;
    }

    onProgress?.({
      completed: i + 1,
      total: groups.length,
      locatedCount: locatedPeopleCount,
      currentPlace: group.rawPlace,
    });
  }

  return updates;
}
