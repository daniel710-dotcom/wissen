// Verkleinert hochgeladene Bilder im Browser (max. 1440 px, WebP/JPEG) – spart Speicher und lädt schneller.
export async function shrinkImage(file, maxW = 1440, maxH = 2160) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Format kann der Browser nicht dekodieren (z. B. HEIC außerhalb von Safari) -> Original speichern
    return file;
  }
  const scale = Math.min(1, maxW / bitmap.width, maxH / bitmap.height);
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.82));
  if (blob && blob.type === 'image/webp') return blob;
  return new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
}

export const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
  const fr = new FileReader();
  fr.onload = () => resolve(fr.result);
  fr.onerror = () => reject(fr.error);
  fr.readAsDataURL(blob);
});

export const dataUrlToBlob = async (url) => (await fetch(url)).blob();
