import { MEDIA_BUCKET, getSupabaseClient } from '../lib/supabase';
import { generateId, sanitizeStorageFilename } from '../utils/formatters';
import { compressImageToBlob, dataUrlToBlob } from '../utils/imageUtils';

const SIGNED_URL_TTL_SECONDS = 3600; // 1 heure
const RENEW_MARGIN_MS = 2 * 60 * 1000; // Renouvelle 2 min avant expiration

interface CacheEntry {
  url: string;
  expiresAt: number;
}

const signedUrlCache = new Map<string, CacheEntry>();

function getCachedUrl(path: string): string | undefined {
  const entry = signedUrlCache.get(path);
  if (!entry) return undefined;
  if (Date.now() + RENEW_MARGIN_MS >= entry.expiresAt) {
    signedUrlCache.delete(path);
    return undefined;
  }
  return entry.url;
}

function setCachedUrl(path: string, url: string): void {
  signedUrlCache.set(path, {
    url,
    expiresAt: Date.now() + SIGNED_URL_TTL_SECONDS * 1000,
  });
}

export function clearSignedUrlCache(): void {
  signedUrlCache.clear();
}

export async function getSignedUrl(path: string): Promise<string | undefined> {
  if (!path) return undefined;
  const cached = getCachedUrl(path);
  if (cached) return cached;

  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    return undefined;
  }

  setCachedUrl(path, data.signedUrl);
  return data.signedUrl;
}

export async function resolveSignedUrls(paths: string[]): Promise<Map<string, string>> {
  const uniquePaths = Array.from(new Set(paths.filter(Boolean)));
  const result = new Map<string, string>();
  const missing: string[] = [];

  for (const path of uniquePaths) {
    const cached = getCachedUrl(path);
    if (cached) {
      result.set(path, cached);
    } else {
      missing.push(path);
    }
  }

  if (missing.length === 0) return result;

  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .createSignedUrls(missing, SIGNED_URL_TTL_SECONDS);

  if (!error && Array.isArray(data)) {
    for (const item of data) {
      if (item.path && item.signedUrl) {
        setCachedUrl(item.path, item.signedUrl);
        result.set(item.path, item.signedUrl);
      }
    }
    return result;
  }

  // Fallback individuel pour éviter qu'un seul fichier manquant ne bloque toute la galerie
  await Promise.all(
    missing.map(async (path) => {
      const url = await getSignedUrl(path);
      if (url) result.set(path, url);
    })
  );
  return result;
}

/**
 * Compresse un avatar (max 800×800 px, JPEG qualité 0.85) puis l'envoie
 * dans le bucket privé `family-media` sous `avatars/{personId}/{uuid}.jpg`.
 */
export async function uploadAvatar(
  personId: string,
  file: File
): Promise<{ path: string; signedUrl: string }> {
  const blob = await compressImageToBlob(file, 800, 0.85);
  const path = `avatars/${personId}/${generateId()}.jpg`;

  const supabase = getSupabaseClient();
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, blob, {
    contentType: 'image/jpeg',
    upsert: false,
  });

  if (error) {
    throw new Error(`Échec de l’envoi de l’avatar : ${error.message}`);
  }

  const signedUrl = (await getSignedUrl(path)) ?? '';
  return { path, signedUrl };
}

/**
 * Envoie un média d'archive (image JPG/PNG/WebP, PDF, MP3/M4A, MP4)
 * SANS réduction de résolution afin de préserver la lisibilité des actes manuscrits.
 */
export async function uploadMediaFile(
  personId: string,
  file: File
): Promise<{ path: string; signedUrl: string }> {
  const safeName = sanitizeStorageFilename(file.name);
  const path = `media/${personId}/${generateId()}-${safeName}`;

  const supabase = getSupabaseClient();
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });

  if (error) {
    throw new Error(`Échec de l’envoi du fichier d’archive : ${error.message}`);
  }

  const signedUrl = (await getSignedUrl(path)) ?? '';
  return { path, signedUrl };
}

export async function uploadDataUrlAsAvatar(
  personId: string,
  dataUrl: string
): Promise<{ path: string; signedUrl: string }> {
  const { blob, mimeType, extension } = dataUrlToBlob(dataUrl);
  const path = `avatars/${personId}/${generateId()}.${extension}`;

  const supabase = getSupabaseClient();
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, blob, {
    contentType: mimeType,
    upsert: false,
  });

  if (error) {
    throw new Error(`Échec de la migration de l’avatar : ${error.message}`);
  }

  const signedUrl = (await getSignedUrl(path)) ?? '';
  return { path, signedUrl };
}

export async function uploadDataUrlAsMedia(
  personId: string,
  dataUrl: string,
  title: string
): Promise<{ path: string; signedUrl: string }> {
  const { blob, mimeType, extension } = dataUrlToBlob(dataUrl);
  const safeName = sanitizeStorageFilename(title);
  const path = `media/${personId}/${generateId()}-${safeName}.${extension}`;

  const supabase = getSupabaseClient();
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, blob, {
    contentType: mimeType,
    upsert: false,
  });

  if (error) {
    throw new Error(`Échec de la migration du média « ${title} » : ${error.message}`);
  }

  const signedUrl = (await getSignedUrl(path)) ?? '';
  return { path, signedUrl };
}

export async function deleteStorageFiles(paths: string[]): Promise<void> {
  const uniquePaths = Array.from(new Set(paths.filter(Boolean)));
  if (uniquePaths.length === 0) return;

  for (const path of uniquePaths) {
    signedUrlCache.delete(path);
  }

  const supabase = getSupabaseClient();
  const { error } = await supabase.storage.from(MEDIA_BUCKET).remove(uniquePaths);
  if (error) {
    // On journalise sans bloquer la transaction principale si un objet n'existait déjà plus
    console.warn('Impossible de supprimer certains fichiers Storage :', error.message);
  }
}
