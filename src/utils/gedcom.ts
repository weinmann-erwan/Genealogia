import type {
  GedcomParseResult,
  Gender,
  GenealogyData,
  Person,
  Union,
  UnionType,
} from '../types/genealogy';
import { extractYearFromText, generateId, getDisplayName } from './formatters';
import { sanitizeGenealogyData } from './genealogyGraph';

/**
 * Parseur et générateur GEDCOM 5.5.1 natifs en TypeScript (UTF-8, accents français).
 */

const GEDCOM_MONTHS_TO_FR: Record<string, string> = {
  JAN: 'janvier',
  FEB: 'février',
  MAR: 'mars',
  APR: 'avril',
  MAY: 'mai',
  JUN: 'juin',
  JUL: 'juillet',
  AUG: 'août',
  SEP: 'septembre',
  OCT: 'octobre',
  NOV: 'novembre',
  DEC: 'décembre',
};

const FR_MONTHS_TO_GEDCOM: Record<string, string> = {
  janvier: 'JAN',
  fevrier: 'FEB',
  mars: 'MAR',
  avril: 'APR',
  mai: 'MAY',
  juin: 'JUN',
  juillet: 'JUL',
  aout: 'AUG',
  septembre: 'SEP',
  octobre: 'OCT',
  novembre: 'NOV',
  decembre: 'DEC',
  jan: 'JAN',
  feb: 'FEB',
  mar: 'MAR',
  apr: 'APR',
  may: 'MAY',
  jun: 'JUN',
  jul: 'JUL',
  aug: 'AUG',
  sep: 'SEP',
  sept: 'SEP',
  oct: 'OCT',
  nov: 'NOV',
  dec: 'DEC',
};

function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function parseGedcomDate(raw?: string): { text?: string; year?: number } {
  if (!raw?.trim()) return {};
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  const year = extractYearFromText(trimmed);

  // Remplacements de qualificateurs GEDCOM vers français naturel
  let text = trimmed
    .replace(/^ABT\s+/i, 'vers ')
    .replace(/^EST\s+/i, 'vers ')
    .replace(/^CAL\s+/i, 'calculé ')
    .replace(/^BEF\s+/i, 'avant ')
    .replace(/^AFT\s+/i, 'après ')
    .replace(/^BET\s+(.+)\s+AND\s+(.+)$/i, 'entre $1 et $2');

  // Convertit les mois anglais 3 lettres en français
  text = text.replace(/\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\b/gi, (match) => {
    return GEDCOM_MONTHS_TO_FR[match.toUpperCase()] ?? match;
  });

  return { text: text.trim(), year };
}

export function formatGedcomDate(text?: string, year?: number): string | undefined {
  if (!text?.trim()) {
    return year ? String(year) : undefined;
  }

  let normalized = stripAccents(text.trim().replace(/\s+/g, ' '));
  let prefix = '';

  if (/^vers\s+/i.test(normalized)) {
    prefix = 'ABT ';
    normalized = normalized.replace(/^vers\s+/i, '');
  } else if (/^avant\s+/i.test(normalized)) {
    prefix = 'BEF ';
    normalized = normalized.replace(/^avant\s+/i, '');
  } else if (/^apres\s+/i.test(normalized)) {
    prefix = 'AFT ';
    normalized = normalized.replace(/^apres\s+/i, '');
  } else {
    const betMatch = normalized.match(/^entre\s+(.+)\s+et\s+(.+)$/i);
    if (betMatch) {
      const d1 = formatGedcomDate(betMatch[1]);
      const d2 = formatGedcomDate(betMatch[2]);
      if (d1 && d2) return `BET ${d1} AND ${d2}`;
    }
  }

  // Remplace les mois français par les codes 3 lettres GEDCOM
  normalized = normalized.replace(
    /\b(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|sept|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/gi,
    (match) => FR_MONTHS_TO_GEDCOM[match.toLowerCase()] ?? match.toUpperCase()
  );

  // Format JJ/MM/AAAA éventuel
  const slashMatch = normalized.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const mIdx = Number.parseInt(slashMatch[2], 10) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      normalized = `${Number.parseInt(slashMatch[1], 10)} ${months[mIdx]} ${slashMatch[3]}`;
    }
  }

  return `${prefix}${normalized.toUpperCase()}`.trim();
}

function splitLongNote(level: number, tag: string, value: string): string[] {
  const lines: string[] = [];
  const paragraphs = value.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const maxChunk = 200;

  paragraphs.forEach((paragraph, pIdx) => {
    const currentLevel = pIdx === 0 ? level : level + 1;
    const currentTag = pIdx === 0 ? tag : 'CONT';

    if (paragraph.length <= maxChunk) {
      lines.push(`${currentLevel} ${currentTag}${paragraph ? ` ${paragraph}` : ''}`);
      return;
    }

    lines.push(`${currentLevel} ${currentTag} ${paragraph.slice(0, maxChunk)}`);
    for (let offset = maxChunk; offset < paragraph.length; offset += maxChunk) {
      lines.push(`${level + 1} CONC ${paragraph.slice(offset, offset + maxChunk)}`);
    }
  });

  return lines;
}

/**
 * Génère un fichier GEDCOM 5.5.1 UTF-8 valide à partir des données de « Lignées ».
 */
export function generateGedcom(data: GenealogyData): string {
  const lines: string[] = [];
  const now = new Date();
  const gedDate = formatGedcomDate(
    `${now.getDate()} ${Object.values(GEDCOM_MONTHS_TO_FR)[now.getMonth()]} ${now.getFullYear()}`
  );

  // En-tête GEDCOM 5.5.1
  lines.push('0 HEAD');
  lines.push('1 SOUR LIGNEES');
  lines.push('2 NAME Lignées — Archive généalogique familiale');
  lines.push('2 VERS 3.0');
  lines.push('1 DEST ANY');
  if (gedDate) lines.push(`1 DATE ${gedDate}`);
  lines.push('1 GEDC');
  lines.push('2 VERS 5.5.1');
  lines.push('2 FORM LINEAGE-LINKED');
  lines.push('1 CHAR UTF-8');
  lines.push('1 LANG French');

  const indiRefById = new Map<string, string>();
  const famRefById = new Map<string, string>();

  data.people.forEach((person, idx) => {
    indiRefById.set(person.id, `@I${idx + 1}@`);
  });
  data.unions.forEach((union, idx) => {
    famRefById.set(union.id, `@F${idx + 1}@`);
  });

  // Relations inverses FAMS / FAMC par personne
  const famsByPerson = new Map<string, string[]>();
  const famcByPerson = new Map<string, string[]>();

  for (const union of data.unions) {
    const famRef = famRefById.get(union.id);
    if (!famRef) continue;
    for (const pId of [union.partner1Id, union.partner2Id]) {
      if (!pId) continue;
      const list = famsByPerson.get(pId) ?? [];
      list.push(famRef);
      famsByPerson.set(pId, list);
    }
    for (const childId of union.childrenIds) {
      const list = famcByPerson.get(childId) ?? [];
      list.push(famRef);
      famcByPerson.set(childId, list);
    }
  }

  // Blocs INDI
  for (const person of data.people) {
    const indiRef = indiRefById.get(person.id)!;
    const given = [person.firstName, person.middleNames].filter(Boolean).join(' ').trim();
    const surname = person.lastName.trim();

    lines.push(`0 ${indiRef} INDI`);
    lines.push(`1 NAME ${given} /${surname}/`);
    if (given) lines.push(`2 GIVN ${given}`);
    if (surname) lines.push(`2 SURN ${surname}`);

    if (person.maidenName?.trim() && person.maidenName.trim() !== surname) {
      lines.push(`1 NAME ${given} /${person.maidenName.trim()}/`);
      lines.push('2 TYPE birth');
      if (given) lines.push(`2 GIVN ${given}`);
      lines.push(`2 SURN ${person.maidenName.trim()}`);
    }

    lines.push(`1 SEX ${person.gender}`);

    if (
      person.birthDateText ||
      person.birthYear ||
      person.birthPlace ||
      (person.birthLat !== undefined && person.birthLng !== undefined)
    ) {
      lines.push('1 BIRT');
      const bDate = formatGedcomDate(person.birthDateText, person.birthYear);
      if (bDate) lines.push(`2 DATE ${bDate}`);
      if (person.birthPlace) {
        lines.push(`2 PLAC ${person.birthPlace}`);
        if (person.birthLat !== undefined && person.birthLng !== undefined) {
          lines.push('3 MAP');
          lines.push(`4 LATI ${person.birthLat >= 0 ? `N${person.birthLat}` : `S${Math.abs(person.birthLat)}`}`);
          lines.push(`4 LONG ${person.birthLng >= 0 ? `E${person.birthLng}` : `W${Math.abs(person.birthLng)}`}`);
        }
      }
    }

    if (!person.isLiving) {
      lines.push('1 DEAT Y');
      const dDate = formatGedcomDate(person.deathDateText, person.deathYear);
      if (dDate) lines.push(`2 DATE ${dDate}`);
      if (person.deathPlace) lines.push(`2 PLAC ${person.deathPlace}`);
    }

    if (person.occupation?.trim()) {
      lines.push(`1 OCCU ${person.occupation.trim()}`);
    }

    if (person.bio?.trim()) {
      lines.push(...splitLongNote(1, 'NOTE', person.bio.trim()));
    }

    for (const famRef of famsByPerson.get(person.id) ?? []) {
      lines.push(`1 FAMS ${famRef}`);
    }
    for (const famRef of famcByPerson.get(person.id) ?? []) {
      lines.push(`1 FAMC ${famRef}`);
    }
  }

  // Blocs FAM
  const peopleById = new Map(data.people.map((p) => [p.id, p]));
  for (const union of data.unions) {
    const famRef = famRefById.get(union.id)!;
    lines.push(`0 ${famRef} FAM`);

    const p1 = union.partner1Id ? peopleById.get(union.partner1Id) : undefined;
    const p2 = union.partner2Id ? peopleById.get(union.partner2Id) : undefined;

    // Assigne HUSB/WIFE proprement selon le genre quand possible
    let husb: Person | undefined;
    let wife: Person | undefined;
    if (p1 && p2) {
      if (p1.gender === 'F' && p2.gender === 'M') {
        husb = p2;
        wife = p1;
      } else {
        husb = p1;
        wife = p2;
      }
    } else if (p1) {
      if (p1.gender === 'F') wife = p1;
      else husb = p1;
    } else if (p2) {
      if (p2.gender === 'F') wife = p2;
      else husb = p2;
    }

    if (husb) lines.push(`1 HUSB ${indiRefById.get(husb.id)}`);
    if (wife) lines.push(`1 WIFE ${indiRefById.get(wife.id)}`);

    for (const childId of union.childrenIds) {
      const childRef = indiRefById.get(childId);
      if (childRef) lines.push(`1 CHIL ${childRef}`);
    }

    if (
      union.unionType === 'marriage' ||
      union.unionType === 'pacs' ||
      union.unionType === 'partnership' ||
      union.startDateText ||
      union.startPlace
    ) {
      lines.push('1 MARR');
      const mDate = formatGedcomDate(union.startDateText, union.startYear);
      if (mDate) lines.push(`2 DATE ${mDate}`);
      if (union.startPlace) lines.push(`2 PLAC ${union.startPlace}`);
    }

    if (union.unionType === 'divorced') {
      lines.push('1 DIV Y');
      if (union.endDateText) {
        const eDate = formatGedcomDate(union.endDateText);
        if (eDate) lines.push(`2 DATE ${eDate}`);
      }
    }
  }

  lines.push('0 TRLR');
  return `${lines.join('\r\n')}\r\n`;
}

interface GedcomLine {
  level: number;
  xref?: string;
  tag: string;
  value: string;
}

function parseLine(rawLine: string): GedcomLine | null {
  const line = rawLine.trim();
  if (!line) return null;
  const match = line.match(/^(\d+)\s+(?:(@[^@]+@)\s+)?([A-Za-z0-9_]+)(?:\s(.*))?$/);
  if (!match) return null;
  return {
    level: Number.parseInt(match[1], 10),
    xref: match[2],
    tag: match[3].toUpperCase(),
    value: (match[4] ?? '').trim(),
  };
}

function parseCoord(raw: string): number | undefined {
  const match = raw.trim().match(/^([NSEW])?\s*(-?\d+(?:\.\d+)?)$/i);
  if (!match) return undefined;
  const num = Number.parseFloat(match[2]);
  if (!Number.isFinite(num)) return undefined;
  const dir = match[1]?.toUpperCase();
  if (dir === 'S' || dir === 'W') return -num;
  return num;
}

function parseGedcomName(raw: string): {
  firstName: string;
  middleNames?: string;
  lastName: string;
} {
  let givenPart = '';
  let surnamePart = '';

  const slashMatch = raw.match(/^(.*?)\/([^/]*)\/(.*)$/);
  if (slashMatch) {
    givenPart = `${slashMatch[1]} ${slashMatch[3]}`.trim();
    surnamePart = slashMatch[2].trim();
  } else {
    const tokens = raw.trim().split(/\s+/).filter(Boolean);
    if (tokens.length > 1) {
      surnamePart = tokens.pop()!;
      givenPart = tokens.join(' ');
    } else {
      givenPart = tokens[0] ?? '';
    }
  }

  const givenTokens = givenPart.split(/\s+/).filter(Boolean);
  const firstName = givenTokens[0] ?? '';
  const middleNames = givenTokens.length > 1 ? givenTokens.slice(1).join(' ') : undefined;

  return {
    firstName: firstName || 'Inconnu',
    middleNames,
    lastName: surnamePart || 'Inconnu',
  };
}

/**
 * Lit un fichier GEDCOM en UTF-8 strict avec repli automatique en Windows-1252
 * si le fichier provient d'un logiciel généalogique Windows ancien.
 */
export async function readGedcomFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

/**
 * Parse un contenu GEDCOM 5.5.1 et convertit les identifiants (@I1@, @F1@)
 * en UUID v4 valides prêts pour Supabase.
 */
export function parseGedcom(content: string): GedcomParseResult {
  const cleanContent = content.replace(/^\uFEFF/, '');
  const rawLines = cleanContent.split(/\r\n|\n|\r/);
  const warnings: string[] = [];

  // Regroupe les enregistrements de niveau 0
  const records: GedcomLine[][] = [];
  let currentRecord: GedcomLine[] | null = null;

  for (const rawLine of rawLines) {
    const parsed = parseLine(rawLine);
    if (!parsed) continue;
    if (parsed.level === 0) {
      if (currentRecord && currentRecord.length > 0) {
        records.push(currentRecord);
      }
      currentRecord = [parsed];
    } else if (currentRecord) {
      currentRecord.push(parsed);
    }
  }
  if (currentRecord && currentRecord.length > 0) {
    records.push(currentRecord);
  }

  if (records.length === 0) {
    throw new Error('Le fichier ne contient aucun enregistrement GEDCOM valide.');
  }

  // Première passe : notes globales (@N1@ NOTE)
  const noteRecords = new Map<string, string>();
  for (const rec of records) {
    const head = rec[0];
    if (head.tag === 'NOTE' && head.xref) {
      let text = head.value;
      for (let i = 1; i < rec.length; i += 1) {
        if (rec[i].tag === 'CONT') text += `\n${rec[i].value}`;
        else if (rec[i].tag === 'CONC') text += rec[i].value;
      }
      noteRecords.set(head.xref, text.trim());
    }
  }

  const indiUuidMap = new Map<string, string>();
  const explicitDeathIds = new Set<string>();
  const people: Person[] = [];
  const unions: Union[] = [];

  // Deuxième passe : enregistrements INDI
  for (const rec of records) {
    const head = rec[0];
    if (head.tag !== 'INDI' || !head.xref) continue;

    const personId = generateId();
    indiUuidMap.set(head.xref, personId);

    let firstName = 'Inconnu';
    let middleNames: string | undefined;
    let lastName = 'Inconnu';
    let maidenName: string | undefined;
    let nameCount = 0;
    let gender: Gender = 'U';
    let birthDateText: string | undefined;
    let birthYear: number | undefined;
    let birthPlace: string | undefined;
    let birthLat: number | undefined;
    let birthLng: number | undefined;
    let hasDeath = false;
    let deathDateText: string | undefined;
    let deathYear: number | undefined;
    let deathPlace: string | undefined;
    let occupation: string | undefined;
    const notes: string[] = [];

    let section: 'none' | 'BIRT' | 'DEAT' | 'NAME' | 'NOTE' = 'none';
    let currentNameRaw = '';
    let currentNameType = '';
    let currentNoteIndex = -1;

    for (let i = 1; i < rec.length; i += 1) {
      const line = rec[i];
      if (line.level === 1) {
        if (line.tag === 'NAME') {
          section = 'NAME';
          currentNameRaw = line.value;
          currentNameType = '';
          const parsed = parseGedcomName(line.value);
          if (nameCount === 0) {
            firstName = parsed.firstName;
            middleNames = parsed.middleNames;
            lastName = parsed.lastName;
          }
          nameCount += 1;
        } else if (line.tag === 'SEX') {
          section = 'none';
          const sx = line.value.toUpperCase();
          gender = sx === 'M' ? 'M' : sx === 'F' ? 'F' : sx === 'X' ? 'X' : 'U';
        } else if (line.tag === 'BIRT') {
          section = 'BIRT';
        } else if (line.tag === 'DEAT') {
          section = 'DEAT';
          hasDeath = true;
        } else if (line.tag === 'OCCU') {
          section = 'none';
          if (line.value && !occupation) occupation = line.value;
        } else if (line.tag === 'NOTE') {
          section = 'NOTE';
          if (line.value.startsWith('@') && line.value.endsWith('@')) {
            const resolved = noteRecords.get(line.value);
            if (resolved) {
              notes.push(resolved);
              currentNoteIndex = notes.length - 1;
            } else {
              currentNoteIndex = -1;
            }
          } else {
            notes.push(line.value);
            currentNoteIndex = notes.length - 1;
          }
        } else {
          section = 'none';
        }
      } else if (line.level === 2) {
        if (section === 'BIRT') {
          if (line.tag === 'DATE') {
            const d = parseGedcomDate(line.value);
            birthDateText = d.text;
            birthYear = d.year;
          } else if (line.tag === 'PLAC' && line.value) {
            birthPlace = line.value;
          }
        } else if (section === 'DEAT') {
          if (line.tag === 'DATE') {
            const d = parseGedcomDate(line.value);
            deathDateText = d.text;
            deathYear = d.year;
          } else if (line.tag === 'PLAC' && line.value) {
            deathPlace = line.value;
          }
        } else if (section === 'NAME') {
          if (line.tag === 'TYPE') {
            currentNameType = line.value.toLowerCase();
            if (currentNameType === 'birth' || currentNameType === 'maiden') {
              const parsed = parseGedcomName(currentNameRaw);
              if (parsed.lastName && parsed.lastName !== 'Inconnu') {
                maidenName = parsed.lastName;
              }
            }
          } else if (line.tag === 'GIVN' && nameCount === 1 && line.value) {
            const tokens = line.value.split(/\s+/).filter(Boolean);
            firstName = tokens[0] ?? firstName;
            middleNames = tokens.length > 1 ? tokens.slice(1).join(' ') : middleNames;
          } else if (line.tag === 'SURN' && line.value) {
            if (nameCount === 1) lastName = line.value;
            else if (currentNameType === 'birth' || currentNameType === 'maiden') {
              maidenName = line.value;
            }
          }
        } else if (section === 'NOTE' && currentNoteIndex >= 0) {
          if (line.tag === 'CONT') notes[currentNoteIndex] += `\n${line.value}`;
          else if (line.tag === 'CONC') notes[currentNoteIndex] += line.value;
        }
      } else if (line.level === 4 && section === 'BIRT') {
        if (line.tag === 'LATI') birthLat = parseCoord(line.value);
        else if (line.tag === 'LONG') birthLng = parseCoord(line.value);
      }
    }

    if (hasDeath) {
      explicitDeathIds.add(personId);
    }
    const isLiving = !hasDeath;
    people.push({
      id: personId,
      firstName,
      middleNames,
      lastName,
      maidenName: maidenName && maidenName !== lastName ? maidenName : undefined,
      gender,
      birthDateText,
      birthYear,
      birthPlace,
      birthLat,
      birthLng,
      deathDateText: isLiving ? undefined : deathDateText,
      deathYear: isLiving ? undefined : deathYear,
      deathPlace: isLiving ? undefined : deathPlace,
      isLiving,
      occupation,
      bio: notes.filter(Boolean).join('\n\n') || undefined,
    });
  }

  // Troisième passe : enregistrements FAM
  for (const rec of records) {
    const head = rec[0];
    if (head.tag !== 'FAM') continue;

    let partner1Id: string | undefined;
    let partner2Id: string | undefined;
    const childrenIds: string[] = [];
    let hasMarriage = false;
    let hasDivorce = false;
    let startDateText: string | undefined;
    let startYear: number | undefined;
    let startPlace: string | undefined;
    let endDateText: string | undefined;
    let section: 'none' | 'MARR' | 'DIV' = 'none';

    for (let i = 1; i < rec.length; i += 1) {
      const line = rec[i];
      if (line.level === 1) {
        if (line.tag === 'HUSB') {
          section = 'none';
          const resolved = indiUuidMap.get(line.value);
          if (resolved) {
            if (!partner1Id) partner1Id = resolved;
            else if (!partner2Id && partner1Id !== resolved) partner2Id = resolved;
          }
        } else if (line.tag === 'WIFE') {
          section = 'none';
          const resolved = indiUuidMap.get(line.value);
          if (resolved) {
            if (!partner2Id && partner1Id !== resolved) partner2Id = resolved;
            else if (!partner1Id && partner2Id !== resolved) partner1Id = resolved;
          }
        } else if (line.tag === 'CHIL') {
          section = 'none';
          const resolved = indiUuidMap.get(line.value);
          if (resolved && !childrenIds.includes(resolved)) childrenIds.push(resolved);
        } else if (line.tag === 'MARR') {
          section = 'MARR';
          hasMarriage = true;
        } else if (line.tag === 'DIV') {
          section = 'DIV';
          hasDivorce = true;
        } else {
          section = 'none';
        }
      } else if (line.level === 2) {
        if (section === 'MARR') {
          if (line.tag === 'DATE') {
            const d = parseGedcomDate(line.value);
            startDateText = d.text;
            startYear = d.year;
          } else if (line.tag === 'PLAC' && line.value) {
            startPlace = line.value;
          }
        } else if (section === 'DIV') {
          if (line.tag === 'DATE') {
            const d = parseGedcomDate(line.value);
            endDateText = d.text;
          }
        }
      }
    }

    const unionType: UnionType = hasDivorce
      ? 'divorced'
      : hasMarriage
        ? 'marriage'
        : 'unknown';

    unions.push({
      id: generateId(),
      partner1Id,
      partner2Id,
      unionType,
      startDateText,
      startYear,
      startPlace,
      endDateText,
      childrenIds,
    });
  }

  if (people.length === 0) {
    throw new Error('Aucun individu (bloc INDI) trouvé dans ce fichier GEDCOM.');
  }

  // Quatrième passe : heuristique réaliste pour isLiving
  const currentYear = new Date().getFullYear();
  const peopleById = new Map(people.map((p) => [p.id, p]));
  const childrenByParent = new Map<string, string[]>();
  for (const union of unions) {
    for (const parentId of [union.partner1Id, union.partner2Id]) {
      if (!parentId) continue;
      const list = childrenByParent.get(parentId) ?? [];
      for (const childId of union.childrenIds) {
        if (!list.includes(childId)) list.push(childId);
      }
      childrenByParent.set(parentId, list);
    }
  }

  const maxBirthMemo = new Map<string, number | undefined>();
  const visitingBirth = new Set<string>();
  function estimatedMaxBirthYear(personId: string): number | undefined {
    if (maxBirthMemo.has(personId)) return maxBirthMemo.get(personId);
    if (visitingBirth.has(personId)) return undefined;
    visitingBirth.add(personId);

    const p = peopleById.get(personId);
    let best: number | undefined = p?.birthYear;
    for (const childId of childrenByParent.get(personId) ?? []) {
      const childBirth = estimatedMaxBirthYear(childId);
      if (childBirth !== undefined) {
        const candidate = childBirth - 18;
        best = best === undefined ? candidate : Math.min(best, candidate);
      }
    }

    visitingBirth.delete(personId);
    maxBirthMemo.set(personId, best);
    return best;
  }

  const oldDescMemo = new Map<string, boolean>();
  const visitingOld = new Set<string>();
  function hasDeceasedOrOldDescendant(personId: string): boolean {
    if (oldDescMemo.has(personId)) return oldDescMemo.get(personId)!;
    if (visitingOld.has(personId)) return false;
    visitingOld.add(personId);

    let found = false;
    for (const childId of childrenByParent.get(personId) ?? []) {
      const child = peopleById.get(childId);
      if (!child) continue;
      const childDeceased =
        explicitDeathIds.has(child.id) ||
        child.deathYear !== undefined ||
        Boolean(child.deathDateText);
      const childOld = child.birthYear !== undefined && child.birthYear <= currentYear - 80;
      if (childDeceased || childOld || hasDeceasedOrOldDescendant(childId)) {
        found = true;
        break;
      }
    }

    visitingOld.delete(personId);
    oldDescMemo.set(personId, found);
    return found;
  }

  for (const person of people) {
    const hasExplicitDeath =
      explicitDeathIds.has(person.id) ||
      person.deathYear !== undefined ||
      Boolean(person.deathDateText);

    let computedLiving: boolean;
    if (hasExplicitDeath) {
      computedLiving = false;
    } else if (person.birthYear !== undefined) {
      computedLiving = currentYear - person.birthYear < 100;
    } else {
      const estMax = estimatedMaxBirthYear(person.id);
      if (hasDeceasedOrOldDescendant(person.id) || (estMax !== undefined && currentYear - estMax >= 100)) {
        computedLiving = false;
      } else {
        const hasRecentLivingChild = (childrenByParent.get(person.id) ?? []).some((cid) => {
          const child = peopleById.get(cid);
          if (!child) return false;
          const childDeceased =
            explicitDeathIds.has(cid) || child.deathYear !== undefined || Boolean(child.deathDateText);
          return !childDeceased && child.birthYear !== undefined && currentYear - child.birthYear < 70;
        });
        computedLiving = hasRecentLivingChild;
      }
    }

    person.isLiving = computedLiving;
    if (computedLiving) {
      person.deathDateText = undefined;
      person.deathYear = undefined;
      person.deathPlace = undefined;
    }
  }

  const sanitized = sanitizeGenealogyData({
    version: 2,
    people,
    unions,
    media: [],
  });

  const sampleNames = sanitized.people.slice(0, 5).map((p) => {
    const label = getDisplayName(p, false);
    return p.birthYear ? `${label} (${p.birthYear})` : label;
  });

  if (sanitized.unions.length < unions.length) {
    warnings.push(
      `${unions.length - sanitized.unions.length} bloc(s) FAM vide(s) ou orphelin(s) ignoré(s).`
    );
  }

  return {
    data: sanitized,
    stats: {
      peopleCount: sanitized.people.length,
      unionsCount: sanitized.unions.length,
      sampleNames,
    },
    warnings,
  };
}
