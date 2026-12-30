import type { MediaItem, Person, Union } from '../types/genealogy';
import {
  extractYearFromText,
  getDisplayName,
  normalizeForSearch,
} from './formatters';

export type LineageFilter = 'all' | 'paternal' | 'maternal';
export type PlaceEventKind = 'birth' | 'marriage' | 'death' | 'archive';

export interface PlaceEvent {
  id: string;
  kind: PlaceEventKind;
  year?: number;
  dateText?: string;
  title: string;
  subtitle?: string;
  personId?: string;
  personName?: string;
  mediaId?: string;
  unionId?: string;
}

export interface AggregatedPlace {
  key: string;
  city: string;
  region?: string;
  label: string;
  lat: number;
  lng: number;
  minYear?: number;
  maxYear?: number;
  events: PlaceEvent[];
  mediaItems: MediaItem[];
  personIds: string[];
  counts: {
    all: number;
    birth: number;
    marriage: number;
    death: number;
    archive: number;
  };
}

export interface MigrationArc {
  id: string;
  fromKey: string;
  toKey: string;
  from: [number, number];
  to: [number, number];
  fromLabel: string;
  toLabel: string;
  kind: 'generation' | 'life';
  count: number;
}

export interface MissingPlaceEntry {
  key: string;
  rawPlace: string;
  birthPersonIds: string[];
  isSecondaryOnly: boolean;
}

export interface AggregatePlacesInput {
  people: Person[];
  unions: Union[];
  media: MediaItem[];
  focusPersonId: string | null;
  lineageFilter: LineageFilter;
  maxYear: number | null;
  extraCoords?: Map<string, { lat: number; lng: number }>;
}

export interface AggregatePlacesResult {
  places: AggregatedPlace[];
  arcs: MigrationArc[];
  missingPlaces: MissingPlaceEntry[];
  missingBirthPeople: { id: string; place: string }[];
  minYear: number;
  maxYear: number;
}

export function normalizePlaceKey(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/\s*\(\s*(\d{2,3}|2[abAB])\s*\)\s*/g, ' ')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .split(',')[0]
    .replace(/[-_'’]+/g, ' ')
    .replace(/\s+/g, ' ');
  return normalizeForSearch(cleaned);
}

export function extractCityAndRegion(raw: string): { city: string; region?: string } {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return { city: '' };

  const deptMatch = trimmed.match(/\(([^)]+)\)/);
  const commaParts = trimmed.split(',').map((s) => s.trim()).filter(Boolean);

  if (commaParts.length >= 2) {
    const cityPart = commaParts[0].replace(/\s*\([^)]*\)\s*/g, '').trim();
    const regionPart = commaParts.slice(1).join(', ').trim();
    return {
      city: cityPart || commaParts[0],
      region: regionPart || undefined,
    };
  }

  const cityWithoutParen = trimmed.replace(/\s*\([^)]*\)\s*/g, '').trim();
  return {
    city: cityWithoutParen || trimmed,
    region: deptMatch?.[1]?.trim() || undefined,
  };
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Calcule les ensembles d'ancêtres appartenant à la branche paternelle ou maternelle
 * à partir de `focusPersonId`.
 */
export function computeLineageMemberSets(
  focusPersonId: string | null,
  people: Person[],
  unions: Union[]
): { paternal: Set<string>; maternal: Set<string>; centerId: string | null } {
  const paternal = new Set<string>();
  const maternal = new Set<string>();
  if (!focusPersonId) return { paternal, maternal, centerId: null };

  const peopleById = new Map(people.map((p) => [p.id, p]));
  if (!peopleById.has(focusPersonId)) return { paternal, maternal, centerId: null };

  const parentsOf = new Map<string, string[]>();
  for (const union of unions) {
    const parentIds = [union.partner1Id, union.partner2Id].filter(
      (id): id is string => Boolean(id && peopleById.has(id))
    );
    for (const childId of union.childrenIds) {
      if (!peopleById.has(childId)) continue;
      const list = parentsOf.get(childId) ?? [];
      for (const pid of parentIds) {
        if (!list.includes(pid)) list.push(pid);
      }
      parentsOf.set(childId, list);
    }
  }

  const collectAncestors = (startIds: string[], target: Set<string>) => {
    const queue = [...startIds];
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (target.has(current)) continue;
      target.add(current);
      for (const pid of parentsOf.get(current) ?? []) {
        if (!target.has(pid)) queue.push(pid);
      }
    }
  };

  // Identifie les parents directs de la personne centrale pour répartir père / mère
  const directParents = parentsOf.get(focusPersonId) ?? [];
  const fatherSeeds: string[] = [];
  const motherSeeds: string[] = [];

  for (const pid of directParents) {
    const parent = peopleById.get(pid);
    if (!parent) continue;
    if (parent.gender === 'M') fatherSeeds.push(pid);
    else if (parent.gender === 'F') motherSeeds.push(pid);
    else if (fatherSeeds.length === 0) fatherSeeds.push(pid);
    else motherSeeds.push(pid);
  }

  collectAncestors(fatherSeeds, paternal);
  collectAncestors(motherSeeds, maternal);

  // Inclut la personne centrale dans les deux filtres pour garder le contexte
  paternal.add(focusPersonId);
  maternal.add(focusPersonId);

  return { paternal, maternal, centerId: focusPersonId };
}

function getKnownYearRange(people: Person[], unions: Union[], media: MediaItem[]): { min: number; max: number } {
  const currentYear = new Date().getFullYear();
  const years: number[] = [];

  for (const p of people) {
    if (typeof p.birthYear === 'number') years.push(p.birthYear);
    if (typeof p.deathYear === 'number') years.push(p.deathYear);
  }
  for (const u of unions) {
    const uy = u.startYear ?? extractYearFromText(u.startDateText);
    if (typeof uy === 'number') years.push(uy);
  }
  for (const m of media) {
    const my = m.eventYear ?? extractYearFromText(m.dateText);
    if (typeof my === 'number') years.push(my);
  }

  if (years.length === 0) return { min: 1850, max: currentYear };
  return {
    min: Math.min(currentYear - 10, Math.min(...years)),
    max: Math.max(currentYear, Math.max(...years)),
  };
}

export function aggregatePlaces({
  people,
  unions,
  media,
  focusPersonId,
  lineageFilter,
  maxYear,
  extraCoords,
}: AggregatePlacesInput): AggregatePlacesResult {
  const peopleById = new Map(people.map((p) => [p.id, p]));
  const mediaById = new Map(media.map((m) => [m.id, m]));
  const yearRange = getKnownYearRange(people, unions, media);

  const lineageSets = computeLineageMemberSets(focusPersonId, people, unions);
  const allowedPersonIds =
    lineageFilter === 'paternal'
      ? lineageSets.paternal
      : lineageFilter === 'maternal'
        ? lineageSets.maternal
        : null;

  const isPersonAllowed = (personId?: string) => {
    if (!allowedPersonIds) return true;
    if (!personId) return false;
    return allowedPersonIds.has(personId);
  };

  const isYearAllowed = (year?: number) => {
    if (maxYear === null || typeof year !== 'number') return true;
    return year <= maxYear;
  };

  // Dictionnaire de coordonnées déjà connues par lieu normalisé
  const coordsByKey = new Map<string, { lat: number; lng: number; rawLabel: string }>();
  for (const person of people) {
    if (
      person.birthPlace?.trim() &&
      typeof person.birthLat === 'number' &&
      typeof person.birthLng === 'number'
    ) {
      const key = normalizePlaceKey(person.birthPlace);
      if (key && !coordsByKey.has(key)) {
        coordsByKey.set(key, {
          lat: person.birthLat,
          lng: person.birthLng,
          rawLabel: person.birthPlace.trim(),
        });
      }
    }
  }

  if (extraCoords) {
    for (const [key, coords] of extraCoords.entries()) {
      if (!coordsByKey.has(key)) {
        coordsByKey.set(key, { lat: coords.lat, lng: coords.lng, rawLabel: key });
      }
    }
  }

  // Suivi des lieux manquants (priorité aux birthPlace qui peuvent être sauvegardés dans Supabase)
  const missingPlacesMap = new Map<string, MissingPlaceEntry>();
  const registerMissing = (rawPlace: string, birthPersonId?: string) => {
    const trimmed = rawPlace.trim();
    if (!trimmed) return;
    const key = normalizePlaceKey(trimmed);
    if (!key || coordsByKey.has(key)) return;
    const existing = missingPlacesMap.get(key);
    if (existing) {
      if (birthPersonId && !existing.birthPersonIds.includes(birthPersonId)) {
        existing.birthPersonIds.push(birthPersonId);
        existing.isSecondaryOnly = false;
      }
    } else {
      missingPlacesMap.set(key, {
        key,
        rawPlace: trimmed,
        birthPersonIds: birthPersonId ? [birthPersonId] : [],
        isSecondaryOnly: !birthPersonId,
      });
    }
  };

  const resolveCoords = (
    rawPlace?: string,
    explicitLat?: number,
    explicitLng?: number
  ): { lat: number; lng: number; key: string } | null => {
    if (!rawPlace?.trim()) return null;
    const key = normalizePlaceKey(rawPlace);
    if (!key) return null;
    if (typeof explicitLat === 'number' && typeof explicitLng === 'number') {
      return { lat: explicitLat, lng: explicitLng, key };
    }
    const known = coordsByKey.get(key);
    if (known) return { lat: known.lat, lng: known.lng, key };
    return null;
  };

  // Fusion intelligente par clé normalisée OU proximité < 3 km
  const placesList: (AggregatedPlace & {
    _mediaSet: Set<string>;
    _personSet: Set<string>;
    _keys: Set<string>;
  })[] = [];

  const getOrCreatePlace = (
    rawPlace: string,
    key: string,
    lat: number,
    lng: number
  ) => {
    let target = placesList.find(
      (pl) => pl._keys.has(key) || haversineKm(pl.lat, pl.lng, lat, lng) < 3
    );

    if (!target) {
      const { city, region } = extractCityAndRegion(rawPlace);
      target = {
        key,
        city: city || rawPlace.trim(),
        region,
        label: region ? `${city || rawPlace.trim()}, ${region}` : city || rawPlace.trim(),
        lat,
        lng,
        minYear: undefined,
        maxYear: undefined,
        events: [],
        mediaItems: [],
        personIds: [],
        counts: { all: 0, birth: 0, marriage: 0, death: 0, archive: 0 },
        _mediaSet: new Set(),
        _personSet: new Set(),
        _keys: new Set([key]),
      };
      placesList.push(target);
    } else {
      target._keys.add(key);
      if (!target.region) {
        const parsed = extractCityAndRegion(rawPlace);
        if (parsed.region) {
          target.region = parsed.region;
          target.label = `${target.city}, ${parsed.region}`;
        }
      }
    }

    return target;
  };

  const pushEvent = (
    place: (typeof placesList)[number],
    event: PlaceEvent,
    mediaItem?: MediaItem
  ) => {
    place.events.push(event);
    place.counts.all += 1;
    place.counts[event.kind] += 1;

    if (typeof event.year === 'number') {
      place.minYear = place.minYear === undefined ? event.year : Math.min(place.minYear, event.year);
      place.maxYear = place.maxYear === undefined ? event.year : Math.max(place.maxYear, event.year);
    }
    if (event.personId) place._personSet.add(event.personId);
    if (mediaItem && !place._mediaSet.has(mediaItem.id)) {
      place._mediaSet.add(mediaItem.id);
      place.mediaItems.push(mediaItem);
    }
  };

  // Suivi des lieux de naissance/décès visibles pour construire les arcs de migration
  const birthAnchorByPerson = new Map<string, { key: string; lat: number; lng: number; city: string }>();
  const deathAnchorByPerson = new Map<string, { key: string; lat: number; lng: number; city: string }>();

  // 1. Naissances et décès
  for (const person of people) {
    if (!isPersonAllowed(person.id)) continue;
    const personName = getDisplayName(person, false);

    // Naissance
    if (person.birthPlace?.trim()) {
      const birthYear = person.birthYear ?? extractYearFromText(person.birthDateText);
      const resolved = resolveCoords(person.birthPlace, person.birthLat, person.birthLng);
      if (!resolved) {
        registerMissing(person.birthPlace, person.id);
      } else if (isYearAllowed(birthYear)) {
        const place = getOrCreatePlace(person.birthPlace, resolved.key, resolved.lat, resolved.lng);
        pushEvent(place, {
          id: `birth-${person.id}`,
          kind: 'birth',
          year: birthYear,
          dateText: person.birthDateText ?? (birthYear ? String(birthYear) : undefined),
          title: `Naissance de ${personName}`,
          personId: person.id,
          personName,
        });
        birthAnchorByPerson.set(person.id, {
          key: place.key,
          lat: place.lat,
          lng: place.lng,
          city: place.city,
        });
      }
    }

    // Décès
    if (!person.isLiving && person.deathPlace?.trim()) {
      const deathYear = person.deathYear ?? extractYearFromText(person.deathDateText);
      const resolved = resolveCoords(person.deathPlace);
      if (!resolved) {
        registerMissing(person.deathPlace);
      } else if (isYearAllowed(deathYear)) {
        const place = getOrCreatePlace(person.deathPlace, resolved.key, resolved.lat, resolved.lng);
        pushEvent(place, {
          id: `death-${person.id}`,
          kind: 'death',
          year: deathYear,
          dateText: person.deathDateText ?? (deathYear ? String(deathYear) : undefined),
          title: `Décès de ${personName}`,
          personId: person.id,
          personName,
        });
        deathAnchorByPerson.set(person.id, {
          key: place.key,
          lat: place.lat,
          lng: place.lng,
          city: place.city,
        });
      }
    }
  }

  // 2. Mariages / Unions
  for (const union of unions) {
    if (!union.startPlace?.trim()) continue;
    const p1 = union.partner1Id ? peopleById.get(union.partner1Id) : undefined;
    const p2 = union.partner2Id ? peopleById.get(union.partner2Id) : undefined;
    const allowed =
      !allowedPersonIds ||
      (p1 && allowedPersonIds.has(p1.id)) ||
      (p2 && allowedPersonIds.has(p2.id));
    if (!allowed) continue;

    const unionYear = union.startYear ?? extractYearFromText(union.startDateText);
    const resolved = resolveCoords(union.startPlace);
    if (!resolved) {
      registerMissing(union.startPlace);
      continue;
    }
    if (!isYearAllowed(unionYear)) continue;

    const place = getOrCreatePlace(union.startPlace, resolved.key, resolved.lat, resolved.lng);
    const coupleLabel =
      p1 && p2
        ? `${getDisplayName(p1, false)} & ${getDisplayName(p2, false)}`
        : p1
          ? getDisplayName(p1, false)
          : p2
            ? getDisplayName(p2, false)
            : 'Union familiale';

    pushEvent(place, {
      id: `union-${union.id}`,
      kind: 'marriage',
      year: unionYear,
      dateText: union.startDateText ?? (unionYear ? String(unionYear) : undefined),
      title: union.unionType === 'pacs' ? `PACS · ${coupleLabel}` : `Mariage · ${coupleLabel}`,
      personId: p1?.id ?? p2?.id,
      personName: coupleLabel,
      unionId: union.id,
    });
  }

  // 3. Archives localisées
  for (const item of media) {
    if (!item.place?.trim()) continue;
    if (!isPersonAllowed(item.personId)) continue;
    const itemYear = item.eventYear ?? extractYearFromText(item.dateText);
    const resolved = resolveCoords(item.place);
    if (!resolved) {
      registerMissing(item.place);
      continue;
    }
    if (!isYearAllowed(itemYear)) continue;

    const owner = peopleById.get(item.personId);
    const place = getOrCreatePlace(item.place, resolved.key, resolved.lat, resolved.lng);
    pushEvent(
      place,
      {
        id: `archive-${item.id}`,
        kind: 'archive',
        year: itemYear,
        dateText: item.dateText ?? (itemYear ? String(itemYear) : undefined),
        title: item.title,
        subtitle: item.archiveRef,
        personId: owner?.id,
        personName: owner ? getDisplayName(owner, false) : undefined,
        mediaId: item.id,
      },
      mediaById.get(item.id)
    );
  }

  // Finalise le tri des événements et les listes d'IDs
  const finalizedPlaces: AggregatedPlace[] = placesList
    .map(({ _mediaSet, _personSet, _keys, ...rest }) => {
      void _mediaSet;
      void _keys;
      const sortedEvents = [...rest.events].sort((a, b) => {
        const ya = a.year ?? 9999;
        const yb = b.year ?? 9999;
        if (ya !== yb) return ya - yb;
        return a.title.localeCompare(b.title);
      });
      return {
        ...rest,
        events: sortedEvents,
        personIds: Array.from(_personSet),
      };
    })
    .sort((a, b) => b.counts.all - a.counts.all);

  // 4. Arcs de migration (parent -> enfant et naissance -> décès)
  const arcMap = new Map<string, MigrationArc>();
  const registerArc = (
    from: { key: string; lat: number; lng: number; city: string },
    to: { key: string; lat: number; lng: number; city: string },
    kind: 'generation' | 'life'
  ) => {
    if (from.key === to.key) return;
    if (haversineKm(from.lat, from.lng, to.lat, to.lng) < 15) return;
    const arcId = `${from.key}->${to.key}`;
    const existing = arcMap.get(arcId);
    if (existing) {
      existing.count += 1;
      if (kind === 'generation') existing.kind = 'generation';
      return;
    }
    arcMap.set(arcId, {
      id: arcId,
      fromKey: from.key,
      toKey: to.key,
      from: [from.lat, from.lng],
      to: [to.lat, to.lng],
      fromLabel: from.city,
      toLabel: to.city,
      kind,
      count: 1,
    });
  };

  for (const union of unions) {
    const parentIds = [union.partner1Id, union.partner2Id].filter(
      (id): id is string => Boolean(id)
    );
    for (const pid of parentIds) {
      const parentAnchor = birthAnchorByPerson.get(pid);
      if (!parentAnchor) continue;
      for (const childId of union.childrenIds) {
        const childAnchor = birthAnchorByPerson.get(childId);
        if (!childAnchor) continue;
        registerArc(parentAnchor, childAnchor, 'generation');
      }
    }
  }

  for (const [personId, bAnchor] of birthAnchorByPerson.entries()) {
    const dAnchor = deathAnchorByPerson.get(personId);
    if (!dAnchor) continue;
    registerArc(bAnchor, dAnchor, 'life');
  }

  // Déduplique les personnes dont birthPlace n'est pas encore géocodé dans la table `persons`
  const missingBirthPeople = people
    .filter(
      (p) =>
        Boolean(p.birthPlace?.trim()) &&
        (typeof p.birthLat !== 'number' || typeof p.birthLng !== 'number')
    )
    .map((p) => ({ id: p.id, place: p.birthPlace!.trim() }));

  return {
    places: finalizedPlaces,
    arcs: Array.from(arcMap.values()),
    missingPlaces: Array.from(missingPlacesMap.values()),
    missingBirthPeople,
    minYear: yearRange.min,
    maxYear: yearRange.max,
  };
}

export function findBestMatchingPlace(
  places: AggregatedPlace[],
  rawQuery: string
): AggregatedPlace | null {
  const norm = normalizePlaceKey(rawQuery);
  const fullNorm = normalizeForSearch(rawQuery);
  if (!norm && !fullNorm) return null;

  const exact = places.find((pl) => normalizePlaceKey(pl.city) === norm || normalizePlaceKey(pl.label) === norm);
  if (exact) return exact;

  const partial = places.find(
    (pl) =>
      normalizeForSearch(pl.label).includes(norm) ||
      normalizeForSearch(pl.city).includes(norm) ||
      (fullNorm && normalizeForSearch(pl.label).includes(fullNorm))
  );
  return partial ?? null;
}
