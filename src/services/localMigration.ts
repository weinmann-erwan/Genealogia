import type { GenealogyData } from '../types/genealogy';
import { remapDataToUuids } from '../utils/genealogyGraph';
import {
  attachSignedUrls,
  isValidGenealogyData,
  normalizeImportedShape,
  syncGenealogyDiff,
  uploadEmbeddedDataUrls,
} from './dataService';

const CANDIDATE_KEYS = ['lignees_genealogy_v2', 'lignees_genealogy_v1'] as const;

export interface LocalBackupDetection {
  keys: string[];
  data: GenealogyData;
}

export function detectLocalBackup(): LocalBackupDetection | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;

  const foundKeys: string[] = [];
  let chosenData: GenealogyData | null = null;

  for (const key of CANDIDATE_KEYS) {
    const raw = window.localStorage.getItem(key);
    if (raw === null) continue;
    foundKeys.push(key);
    if (chosenData) continue;

    try {
      const normalized = normalizeImportedShape(JSON.parse(raw));
      if (isValidGenealogyData(normalized) && normalized.people.length > 0) {
        chosenData = normalized;
      }
    } catch {
      // Ignore les entrées corrompues
    }
  }

  if (!chosenData) return null;
  return { keys: foundKeys, data: chosenData };
}

export async function migrateLocalBackupToSupabase(
  localData: GenealogyData,
  keysToClean: string[],
  onProgress?: (label: string) => void
): Promise<GenealogyData> {
  onProgress?.('Conversion des identifiants en UUID…');
  const remapped = remapDataToUuids(localData);

  const withStorage = await uploadEmbeddedDataUrls(remapped, onProgress);

  onProgress?.('Insertion des données dans PostgreSQL…');
  await syncGenealogyDiff(
    { version: 2, people: [], unions: [], media: [] },
    withStorage,
    { deleteRemovedFiles: false }
  );

  onProgress?.('Génération des liens sécurisés…');
  const resolved = await attachSignedUrls(withStorage);

  // Nettoyage de l'ancien localStorage uniquement une fois l'insertion confirmée
  for (const key of keysToClean) {
    window.localStorage.removeItem(key);
  }
  for (const key of CANDIDATE_KEYS) {
    window.localStorage.removeItem(key);
  }

  return resolved;
}
