/**
 * Utilitaires de compression et conversion d'images côté client.
 * Les scans d'actes d'archive ne sont jamais compressés afin de conserver leur pleine lisibilité.
 */

export async function compressImageToBlob(
  file: File,
  maxSize = 800,
  quality = 0.85
): Promise<Blob> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Veuillez sélectionner un fichier image valide (JPG, PNG, WebP…).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Impossible de lire ce fichier image.'));
      element.src = objectUrl;
    });

    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;
    if (!naturalWidth || !naturalHeight) {
      throw new Error('Dimensions de l’image invalides.');
    }

    const scale = Math.min(1, maxSize / Math.max(naturalWidth, naturalHeight));
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Impossible d’initialiser le canvas de compression.');
    }

    // Fond papier chaud pour préserver un rendu propre sur les PNG transparents
    ctx.fillStyle = '#FAF8F5';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/jpeg', quality);
    });
    if (!blob) {
      throw new Error("Échec de l'encodage JPEG de l'image.");
    }
    return blob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function compressImageFile(
  file: File,
  maxSize = 800,
  quality = 0.85
): Promise<string> {
  const blob = await compressImageToBlob(file, maxSize, quality);
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Conversion DataURL impossible.'));
      }
    };
    reader.onerror = () => reject(new Error('Erreur de lecture du fichier compressé.'));
    reader.readAsDataURL(blob);
  });
}

function extensionFromMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  if (lower.includes('png')) return 'png';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('svg')) return 'svg';
  if (lower.includes('pdf')) return 'pdf';
  if (lower.includes('mp4')) return 'mp4';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('m4a') || lower.includes('mp4a')) return 'm4a';
  return 'bin';
}

export function dataUrlToBlob(dataUrl: string): {
  blob: Blob;
  mimeType: string;
  extension: string;
} {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('DataURL invalide.');
  }

  const header = dataUrl.slice(5, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const isBase64 = header.includes(';base64');
  const mimeType = header.split(';')[0] || 'application/octet-stream';

  let bytes: Uint8Array<ArrayBuffer>;
  if (isBase64) {
    const binary = atob(payload);
    const buffer = new ArrayBuffer(binary.length);
    bytes = new Uint8Array(buffer);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
  } else {
    const decoded = decodeURIComponent(payload);
    const encoded = new TextEncoder().encode(decoded);
    const buffer = new ArrayBuffer(encoded.byteLength);
    bytes = new Uint8Array(buffer);
    bytes.set(encoded);
  }

  return {
    blob: new Blob([bytes], { type: mimeType }),
    mimeType,
    extension: extensionFromMime(mimeType),
  };
}
