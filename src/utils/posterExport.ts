/**
 * Utilitaires d'export vectoriel (SVG) et haute définition (PNG 300 DPI)
 * pour l'Atelier d'Affiches de Lignées.
 */

export function slugifyPosterFilename(title: string): string {
  const base = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return base ? `affiche-${base}` : 'affiche-lignees';
}

export async function imageUrlToDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:')) return url;

  try {
    const response = await fetch(url, { mode: 'cors' });
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve(typeof reader.result === 'string' ? reader.result : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export function serializePosterSvg(
  svgEl: SVGSVGElement,
  width: number,
  height: number
): string {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));

  const serializer = new XMLSerializer();
  const markup = serializer.serializeToString(clone);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${markup}`;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportPosterAsSvg(
  svgEl: SVGSVGElement,
  width: number,
  height: number,
  filenameBase: string
): void {
  const svgString = serializePosterSvg(svgEl, width, height);
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownload(blob, `${filenameBase}.svg`);
}

export async function exportPosterAsPngHd(
  svgEl: SVGSVGElement,
  targetWidth: number,
  targetHeight: number,
  filenameBase: string
): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Non bloquant
    }
  }

  const svgString = serializePosterSvg(svgEl, targetWidth, targetHeight);
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.decoding = 'sync';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Impossible de rasteriser l'affiche SVG."));
      el.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error("Contexte de rendu canvas indisponible.");
    }
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Échec de la génération du fichier PNG.'));
        },
        'image/png',
        1
      );
    });

    triggerDownload(pngBlob, `${filenameBase}.png`);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
