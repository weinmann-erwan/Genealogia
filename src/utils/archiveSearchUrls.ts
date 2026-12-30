import type { Person, Union } from '../types/genealogy';
import { extractYearFromText, normalizeForSearch } from './formatters';
import { estimateBirthYearRange } from '../services/matchIdService';

export interface FrenchDepartment {
  code: string;
  name: string;
  url: string;
}

/**
 * Dictionnaire complet des 101 départements français (métropole + outre-mer)
 * avec l'URL officielle de leur portail d'Archives départementales.
 */
export const FRENCH_DEPARTMENTS: FrenchDepartment[] = [
  { code: '01', name: 'Ain', url: 'https://archives.ain.fr/' },
  { code: '02', name: 'Aisne', url: 'https://archives.aisne.fr/' },
  { code: '03', name: 'Allier', url: 'https://archives.allier.fr/' },
  { code: '04', name: 'Alpes-de-Haute-Provence', url: 'https://www.archives04.fr/' },
  { code: '05', name: 'Hautes-Alpes', url: 'https://archives.hautes-alpes.fr/' },
  { code: '06', name: 'Alpes-Maritimes', url: 'https://archives06.fr/' },
  { code: '07', name: 'Ardèche', url: 'https://archives.ardeche.fr/' },
  { code: '08', name: 'Ardennes', url: 'https://archives.cd08.fr/' },
  { code: '09', name: 'Ariège', url: 'https://archives.ariege.fr/' },
  { code: '10', name: 'Aube', url: 'https://www.archives-aube.fr/' },
  { code: '11', name: 'Aude', url: 'https://archivesdepartementales.aude.fr/' },
  { code: '12', name: 'Aveyron', url: 'https://archives.aveyron.fr/' },
  { code: '13', name: 'Bouches-du-Rhône', url: 'https://www.archives13.fr/' },
  { code: '14', name: 'Calvados', url: 'https://archives.calvados.fr/' },
  { code: '15', name: 'Cantal', url: 'https://archives.cantal.fr/' },
  { code: '16', name: 'Charente', url: 'https://archives.lacharente.fr/' },
  { code: '17', name: 'Charente-Maritime', url: 'https://archives.charente-maritime.fr/' },
  { code: '18', name: 'Cher', url: 'https://www.archives18.fr/' },
  { code: '19', name: 'Corrèze', url: 'https://www.archives.correze.fr/' },
  { code: '2A', name: 'Corse-du-Sud', url: 'https://archives.isula.corsica/' },
  { code: '2B', name: 'Haute-Corse', url: 'https://archives.isula.corsica/' },
  { code: '21', name: "Côte-d'Or", url: 'https://archives.cotedor.fr/' },
  { code: '22', name: "Côtes-d'Armor", url: 'https://archives.cotesdarmor.fr/' },
  { code: '23', name: 'Creuse', url: 'https://archives.creuse.fr/' },
  { code: '24', name: 'Dordogne', url: 'https://archives.dordogne.fr/' },
  { code: '25', name: 'Doubs', url: 'https://archives.doubs.fr/' },
  { code: '26', name: 'Drôme', url: 'https://archives.ladrome.fr/' },
  { code: '27', name: 'Eure', url: 'https://archives.eure.fr/' },
  { code: '28', name: 'Eure-et-Loir', url: 'https://archives28.fr/' },
  { code: '29', name: 'Finistère', url: 'https://archives.finistere.fr/' },
  { code: '30', name: 'Gard', url: 'https://archives.gard.fr/' },
  { code: '31', name: 'Haute-Garonne', url: 'https://archives.haute-garonne.fr/' },
  { code: '32', name: 'Gers', url: 'https://www.archives32.fr/' },
  { code: '33', name: 'Gironde', url: 'https://archives.gironde.fr/' },
  { code: '34', name: 'Hérault', url: 'https://archives-pierresvives.herault.fr/' },
  { code: '35', name: 'Ille-et-Vilaine', url: 'https://archives.ille-et-vilaine.fr/' },
  { code: '36', name: 'Indre', url: 'https://www.archives36.fr/' },
  { code: '37', name: 'Indre-et-Loire', url: 'https://archives.touraine.fr/' },
  { code: '38', name: 'Isère', url: 'https://archives.isere.fr/' },
  { code: '39', name: 'Jura', url: 'https://archives39.fr/' },
  { code: '40', name: 'Landes', url: 'https://archives.landes.fr/' },
  { code: '41', name: 'Loir-et-Cher', url: 'https://culture41.fr/' },
  { code: '42', name: 'Loire', url: 'https://archives.loire.fr/' },
  { code: '43', name: 'Haute-Loire', url: 'https://www.archives43.fr/' },
  { code: '44', name: 'Loire-Atlantique', url: 'https://archives-numerisees.loire-atlantique.fr/' },
  { code: '45', name: 'Loiret', url: 'https://www.archives-loiret.fr/' },
  { code: '46', name: 'Lot', url: 'https://archives.lot.fr/' },
  { code: '47', name: 'Lot-et-Garonne', url: 'https://www.cg47.org/archives/' },
  { code: '48', name: 'Lozère', url: 'https://archives.lozere.fr/' },
  { code: '49', name: 'Maine-et-Loire', url: 'https://archives.maine-et-loire.fr/' },
  { code: '50', name: 'Manche', url: 'https://www.archives-manche.fr/' },
  { code: '51', name: 'Marne', url: 'https://archives.marne.fr/' },
  { code: '52', name: 'Haute-Marne', url: 'https://archives.haute-marne.fr/' },
  { code: '53', name: 'Mayenne', url: 'https://archives.lamayenne.fr/' },
  { code: '54', name: 'Meurthe-et-Moselle', url: 'https://archivesenligne.archives.cg54.fr/' },
  { code: '55', name: 'Meuse', url: 'https://archives.meuse.fr/' },
  { code: '56', name: 'Morbihan', url: 'https://rechercher.patrimoines-archives.morbihan.fr/' },
  { code: '57', name: 'Moselle', url: 'https://archives57.com/' },
  { code: '58', name: 'Nièvre', url: 'https://archives.nievre.fr/' },
  { code: '59', name: 'Nord', url: 'https://archivesdepartementales.lenord.fr/' },
  { code: '60', name: 'Oise', url: 'https://archives.oise.fr/' },
  { code: '61', name: 'Orne', url: 'https://archives.orne.fr/' },
  { code: '62', name: 'Pas-de-Calais', url: 'https://www.archivespasdecalais.fr/' },
  { code: '63', name: 'Puy-de-Dôme', url: 'https://www.archivesdepartementales.puy-de-dome.fr/' },
  { code: '64', name: 'Pyrénées-Atlantiques', url: 'https://archives.le64.fr/' },
  { code: '65', name: 'Hautes-Pyrénées', url: 'https://archivesenligne65.fr/' },
  { code: '66', name: 'Pyrénées-Orientales', url: 'https://www.archives66.fr/' },
  { code: '67', name: 'Bas-Rhin', url: 'https://archives.bas-rhin.fr/' },
  { code: '68', name: 'Haut-Rhin', url: 'https://archives.haut-rhin.fr/' },
  { code: '69', name: 'Rhône', url: 'https://archives.rhone.fr/' },
  { code: '70', name: 'Haute-Saône', url: 'https://archives.haute-saone.fr/' },
  { code: '71', name: 'Saône-et-Loire', url: 'https://www.archives71.fr/' },
  { code: '72', name: 'Sarthe', url: 'https://archives.sarthe.fr/' },
  { code: '73', name: 'Savoie', url: 'https://archives.savoie.fr/' },
  { code: '74', name: 'Haute-Savoie', url: 'https://archives.hautesavoie.fr/' },
  { code: '75', name: 'Paris', url: 'https://archives.paris.fr/' },
  { code: '76', name: 'Seine-Maritime', url: 'https://www.archivesdepartementales76.net/' },
  { code: '77', name: 'Seine-et-Marne', url: 'https://archives.seine-et-marne.fr/' },
  { code: '78', name: 'Yvelines', url: 'https://archives.yvelines.fr/' },
  { code: '79', name: 'Deux-Sèvres', url: 'https://archives-deux-sevres-vienne.fr/' },
  { code: '80', name: 'Somme', url: 'https://archives.somme.fr/' },
  { code: '81', name: 'Tarn', url: 'https://archives.tarn.fr/' },
  { code: '82', name: 'Tarn-et-Garonne', url: 'https://archives82.fr/' },
  { code: '83', name: 'Var', url: 'https://archives.var.fr/' },
  { code: '84', name: 'Vaucluse', url: 'https://archives.vaucluse.fr/' },
  { code: '85', name: 'Vendée', url: 'https://archives.vendee.fr/' },
  { code: '86', name: 'Vienne', url: 'https://archives-deux-sevres-vienne.fr/' },
  { code: '87', name: 'Haute-Vienne', url: 'https://archives.haute-vienne.fr/' },
  { code: '88', name: 'Vosges', url: 'https://recherche-archives.vosges.fr/' },
  { code: '89', name: 'Yonne', url: 'https://archives.yonne.fr/' },
  { code: '90', name: 'Territoire de Belfort', url: 'https://archives.belfort.fr/' },
  { code: '91', name: 'Essonne', url: 'https://archives.essonne.fr/' },
  { code: '92', name: 'Hauts-de-Seine', url: 'https://archives.hauts-de-seine.fr/' },
  { code: '93', name: 'Seine-Saint-Denis', url: 'https://archives.seinesaintdenis.fr/' },
  { code: '94', name: 'Val-de-Marne', url: 'https://archives.valdemarne.fr/' },
  { code: '95', name: "Val-d'Oise", url: 'https://archives.valdoise.fr/' },
  { code: '971', name: 'Guadeloupe', url: 'https://archives.guadeloupe.fr/' },
  { code: '972', name: 'Martinique', url: 'https://www.patrimoines-martinique.org/' },
  { code: '973', name: 'Guyane', url: 'https://archives.ctguyane.fr/' },
  { code: '974', name: 'La Réunion', url: 'https://www.departement974.fr/archives/' },
  { code: '976', name: 'Mayotte', url: 'https://cg976.fr/' },
];

const DEPT_BY_CODE = new Map(FRENCH_DEPARTMENTS.map((d) => [d.code.toUpperCase(), d]));

const CITY_TO_DEPT: Record<string, string> = {
  metz: '57',
  thionville: '57',
  sarreguemines: '57',
  forbach: '57',
  sarrebourg: '57',
  'saint avold': '57',
  phalsbourg: '57',
  bitche: '57',
  strasbourg: '67',
  bouxwiller: '67',
  haguenau: '67',
  saverne: '67',
  wissembourg: '67',
  selestat: '67',
  obernai: '67',
  molsheim: '67',
  brumath: '67',
  bischwiller: '67',
  ingwiller: '67',
  colmar: '68',
  mulhouse: '68',
  guebwiller: '68',
  thann: '68',
  altkirch: '68',
  nancy: '54',
  toul: '54',
  luneville: '54',
  verdun: '55',
  'bar le duc': '55',
  epinal: '88',
  paris: '75',
  lyon: '69',
  marseille: '13',
  bordeaux: '33',
  toulouse: '31',
  lille: '59',
  nantes: '44',
  rennes: '35',
  nice: '06',
  montpellier: '34',
  dijon: '21',
  besancon: '25',
  reims: '51',
  rouen: '76',
  grenoble: '38',
  tours: '37',
  angers: '49',
  clermont: '63',
  belfort: '90',
  limoges: '87',
  poitiers: '86',
  caen: '14',
  brest: '29',
  orleans: '45',
  amiens: '80',
  troyes: '10',
  avignon: '84',
  nimes: '30',
  toulon: '83',
  perpignan: '66',
  bayonne: '64',
  pau: '64',
  biarritz: '64',
  annecy: '74',
  chambery: '73',
  ajaccio: '2A',
  bastia: '2B',
};

export function getDepartmentByCode(code?: string): FrenchDepartment | null {
  if (!code) return null;
  return DEPT_BY_CODE.get(code.trim().toUpperCase()) ?? null;
}

export function detectDepartmentFromText(rawPlace?: string): FrenchDepartment | null {
  if (!rawPlace?.trim()) return null;
  const trimmed = rawPlace.trim();

  // 1. Code entre parenthèses : (67), (2A), (974)
  const parenMatch = trimmed.match(/\(\s*(\d{2,3}|2[abAB])\s*\)/);
  if (parenMatch) {
    const dept = getDepartmentByCode(parenMatch[1]);
    if (dept) return dept;
  }

  // 2. Code postal 5 chiffres : 67330 -> 67, 201xx -> 2A, 202xx -> 2B, 97xxx -> 97x
  const postalMatch = trimmed.match(/\b(\d{5})\b/);
  if (postalMatch) {
    const cp = postalMatch[1];
    if (cp.startsWith('97')) {
      const dom = getDepartmentByCode(cp.slice(0, 3));
      if (dom) return dom;
    } else if (cp.startsWith('20')) {
      const num = Number.parseInt(cp, 10);
      return getDepartmentByCode(num < 20200 ? '2A' : '2B');
    } else {
      const dept = getDepartmentByCode(cp.slice(0, 2));
      if (dept) return dept;
    }
  }

  const norm = normalizeForSearch(trimmed).replace(/[-_'’]+/g, ' ').replace(/\s+/g, ' ');

  // 3. Nom exact de département présent dans la chaîne (plus longs d'abord pour éviter Eure vs Eure-et-Loir)
  const sortedByLen = [...FRENCH_DEPARTMENTS].sort((a, b) => b.name.length - a.name.length);
  for (const dept of sortedByLen) {
    const deptNorm = normalizeForSearch(dept.name).replace(/[-_'’]+/g, ' ').replace(/\s+/g, ' ');
    if (norm.includes(deptNorm)) return dept;
  }

  // 4. Villes françaises connues
  for (const [cityKey, code] of Object.entries(CITY_TO_DEPT)) {
    const regex = new RegExp(`\\b${cityKey}\\b`, 'i');
    if (regex.test(norm)) {
      return getDepartmentByCode(code);
    }
  }

  return null;
}

export function detectDepartmentForPerson(
  person: Person,
  people: Person[],
  unions: Union[]
): { department: FrenchDepartment; source: 'person' | 'family' } | null {
  const fromBirth = detectDepartmentFromText(person.birthPlace);
  if (fromBirth) return { department: fromBirth, source: 'person' };

  const fromDeath = detectDepartmentFromText(person.deathPlace);
  if (fromDeath) return { department: fromDeath, source: 'person' };

  const byId = new Map(people.map((p) => [p.id, p]));
  for (const union of unions) {
    if (union.childrenIds.includes(person.id)) {
      for (const pid of [union.partner1Id, union.partner2Id]) {
        const parent = pid ? byId.get(pid) : undefined;
        const found =
          detectDepartmentFromText(parent?.birthPlace) ??
          detectDepartmentFromText(parent?.deathPlace);
        if (found) return { department: found, source: 'family' };
      }
    }
    if (union.partner1Id === person.id || union.partner2Id === person.id) {
      for (const cid of union.childrenIds) {
        const child = byId.get(cid);
        const found = detectDepartmentFromText(child?.birthPlace);
        if (found) return { department: found, source: 'family' };
      }
    }
  }

  return null;
}

export function isAlsaceMoselleGermanPeriod(deptCode?: string, year?: number): boolean {
  if (!deptCode || typeof year !== 'number') return false;
  const code = deptCode.toUpperCase();
  if (code !== '57' && code !== '67' && code !== '68') return false;
  return year >= 1871 && year <= 1918;
}

export interface ArchiveSearchLink {
  id: string;
  label: string;
  subtitle: string;
  url: string;
}

function cleanNameToken(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  return trimmed.startsWith('[') ? '' : trimmed;
}

export function buildArchiveSearchLinks(
  person: Person,
  people: Person[],
  unions: Union[]
): ArchiveSearchLink[] {
  const firstName = cleanNameToken(person.firstName);
  const lastName = cleanNameToken(person.maidenName || person.lastName);
  const city = person.birthPlace
    ? person.birthPlace.replace(/\([^)]*\)/g, '').split(',')[0].trim()
    : person.deathPlace
      ? person.deathPlace.replace(/\([^)]*\)/g, '').split(',')[0].trim()
      : '';

  const yearRange = estimateBirthYearRange(person, people, unions);
  const centerYear = person.birthYear ?? extractYearFromText(person.birthDateText) ?? yearRange.estimatedYear;
  const fromYear = typeof centerYear === 'number' ? centerYear - 5 : undefined;
  const toYear = typeof centerYear === 'number' ? centerYear + 5 : undefined;

  const links: ArchiveSearchLink[] = [];

  // 1. Geneanet
  const geneanetParams = new URLSearchParams();
  geneanetParams.set('go', '1');
  if (lastName) geneanetParams.set('nom', lastName);
  if (firstName) geneanetParams.set('prenom', firstName);
  if (city) geneanetParams.set('place__0__', city);
  if (fromYear && toYear) {
    geneanetParams.set('periode_type', 'between');
    geneanetParams.set('from', String(fromYear));
    geneanetParams.set('to', String(toYear));
  }
  links.push({
    id: 'geneanet',
    label: 'Geneanet',
    subtitle: 'Arbres & relevés',
    url: `https://www.geneanet.org/fonds/individus/?${geneanetParams.toString()}`,
  });

  // 2. FamilySearch
  const fsParams = new URLSearchParams();
  if (firstName) fsParams.set('q.givenName', firstName);
  if (lastName) fsParams.set('q.surname', lastName);
  if (city) fsParams.set('q.birthLikePlace', `${city}, France`);
  if (fromYear) fsParams.set('q.birthLikeDate.from', String(fromYear));
  if (toYear) fsParams.set('q.birthLikeDate.to', String(toYear));
  links.push({
    id: 'familysearch',
    label: 'FamilySearch',
    subtitle: 'Registres mondiaux',
    url: `https://www.familysearch.org/search/record/results?${fsParams.toString()}`,
  });

  // 3. FranceArchives (Base de noms)
  const faQuery = [lastName, firstName].filter(Boolean).join(' ');
  links.push({
    id: 'francearchives',
    label: 'FranceArchives',
    subtitle: 'Base nationale des noms',
    url: `https://francearchives.gouv.fr/fr/basedenoms?q=${encodeURIComponent(faQuery)}`,
  });

  // 4. MatchID (site web)
  const midQuery = [firstName, lastName, city].filter(Boolean).join(' ');
  links.push({
    id: 'matchid-web',
    label: 'MatchID (site web)',
    subtitle: 'Fichier INSEE depuis 1970',
    url: `https://deces.matchid.io/search?q=${encodeURIComponent(midQuery)}`,
  });

  // 5. Mémoire des Hommes (uniquement si homme né entre 1865 et 1902)
  const isMaleOrUnknown = person.gender === 'M' || person.gender === 'U';
  const eligible1418 =
    isMaleOrUnknown &&
    typeof centerYear === 'number' &&
    centerYear >= 1865 &&
    centerYear <= 1902;

  if (eligible1418) {
    const mdhQuery = [firstName, lastName].filter(Boolean).join(' ');
    links.push({
      id: 'memoire-hommes',
      label: 'Mémoire des Hommes',
      subtitle: 'Fiches 14–18 / matricules',
      url: `https://www.memoiredeshommes.sga.defense.gouv.fr/fr/arkotheque/client/mdh/base_morts_pour_la_france_premiere_guerre/index.php?fulltext=${encodeURIComponent(mdhQuery)}`,
    });
  }

  return links;
}
