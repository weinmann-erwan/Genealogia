import type { MediaItem, Person } from '../types/genealogy';
import { getDisplayName } from './formatters';

export const SERVICE_PUBLIC_DEATH_ACT_URL =
  'https://www.service-public.fr/particuliers/vosdroits/R1406';

export function buildGeneanetUrl(person: Person): string {
  const params = new URLSearchParams();
  params.set('nom', person.maidenName || person.lastName);
  if (person.firstName && !person.firstName.startsWith('[')) {
    params.set('prenom', person.firstName);
  }
  if (person.birthPlace) {
    const city = person.birthPlace.replace(/\([^)]*\)/g, '').trim();
    if (city) params.set('place__0__', city);
  }
  params.set('go', '1');
  return `https://www.geneanet.org/fonds/individus/?${params.toString()}`;
}

export function buildGallicaUrl(person: Person): string {
  const terms: string[] = [];
  if (person.firstName && !person.firstName.startsWith('[')) {
    terms.push(person.firstName);
  }
  if (person.lastName && !person.lastName.startsWith('[')) {
    terms.push(person.maidenName || person.lastName);
  }
  if (person.birthPlace) {
    const city = person.birthPlace.replace(/\([^)]*\)/g, '').trim();
    if (city) terms.push(city);
  }
  const query = encodeURIComponent(terms.join(' '));
  return `https://www.retronews.fr/search#allTerms=${query}&sort=score&publishedBounds=from&indexedBounds=from&page=1&searchIn=all`;
}

export function buildMemoireDesHommesUrl(person: Person): string {
  const query = encodeURIComponent(
    [
      person.firstName && !person.firstName.startsWith('[') ? person.firstName : '',
      person.maidenName || (!person.lastName.startsWith('[') ? person.lastName : ''),
    ]
      .filter(Boolean)
      .join(' ')
  );
  return `https://www.memoiredeshommes.sga.defense.gouv.fr/fr/arkotheque/client/mdh/base_morts_pour_la_france_premiere_guerre/index.php?fulltext=${query}`;
}

export function extractCertificateIdFromMedia(media: MediaItem[]): string | undefined {
  for (const item of media) {
    const source = `${item.archiveRef ?? ''} ${item.transcription ?? ''}`;
    const match = source.match(/n°\s*([A-Za-z0-9\-/]+)/i);
    if (match?.[1]) return match[1];
  }
  return undefined;
}

export function buildMairieRequestLetter(person: Person, certificateId?: string): string {
  const fullName = getDisplayName(person, true);
  const targetCity =
    person.deathPlace?.replace(/\([^)]*\)/g, '').trim() ||
    person.birthPlace?.replace(/\([^)]*\)/g, '').trim() ||
    '[Commune]';
  const today = new Date().toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const isDeathAct = !person.isLiving;
  const actType = isDeathAct
    ? "copie intégrale d'acte de décès"
    : "copie intégrale d'acte de naissance avec filiation";

  const lines: string[] = [
    `Objet : Demande de ${actType}`,
    `Mairie de ${targetCity} — Service de l'État civil`,
    `Date : ${today}`,
    '',
    'Madame, Monsieur,',
    '',
    `Dans le cadre de mes recherches généalogiques familiales, je sollicite par la présente la délivrance gratuite d'une ${actType} concernant :`,
    '',
    `• Nom complet : ${fullName}${person.maidenName ? ` (né${person.gender === 'F' ? 'e' : ''} ${person.maidenName})` : ''}`,
    `• Naissance : ${person.birthDateText || '[date inconnue]'}${person.birthPlace ? ` à ${person.birthPlace}` : ''}`,
  ];

  if (isDeathAct) {
    lines.push(
      `• Décès : ${person.deathDateText || '[date inconnue]'}${person.deathPlace ? ` à ${person.deathPlace}` : ''}`
    );
  }
  if (certificateId) {
    lines.push(`• Référence d'acte (INSEE) : n° ${certificateId}`);
  }

  lines.push(
    '',
    'Cette copie intégrale doit mentionner, le cas échéant, les noms et prénoms des parents ainsi que les mentions marginales.',
    '',
    'Je vous remercie par avance de votre aide et vous prie d’agréer, Madame, Monsieur, l’expression de mes salutations distinguées.',
    '',
    '[Votre prénom et nom]',
    '[Votre adresse postale complète]'
  );

  return lines.join('\n');
}
