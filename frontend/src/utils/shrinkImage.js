// Upload se pehle image ko chhota karta hai (bade phone photos server ki 5MB limit se upar ho jaati hain).
// Chhoti JPEG files waisi hi wapas ho jaati hain.
export const shrinkImage = async (file, maxSide = 1600, quality = 0.85) => {
  if (!file || !file.type.startsWith('image/')) return file;
  if (file.type === 'image/jpeg' && file.size <= 2 * 1024 * 1024) return file;

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);

  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) return file;

  const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
  return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
};
