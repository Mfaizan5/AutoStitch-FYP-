// Listing image ko device par save karta hai.
// Server CORS allow kare to file direct download hoti hai; warna image nayi tab mein khulti hai
// (wahan user right-click ya browser ke Save se save kar sakta hai).

const EXT_BY_TYPE = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const KNOWN_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif'];

export function fileSafeName(name) {
  const cleaned = (name || '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return cleaned || 'autostitch-image';
}

// Image ko Blob ki shakl mein laata hai. Fail hone par error throw karta hai.
export async function fetchImageBlob(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.blob();
}

function extensionFor(blob, url) {
  const urlExt = url.split('?')[0].split('.').pop().toLowerCase();
  return EXT_BY_TYPE[blob.type] || (KNOWN_EXT.includes(urlExt) ? urlExt : 'jpg');
}

// Blob ko device par file ke tor par download karta hai.
export function downloadBlob(blob, url, name) {
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = `${fileSafeName(name)}.${extensionFor(blob, url)}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export async function saveImage(url, name) {
  if (!url) return false;
  try {
    const blob = await fetchImageBlob(url);
    downloadBlob(blob, url, name);
    return true;
  } catch {
    window.open(url, '_blank', 'noopener');
    return false;
  }
}
