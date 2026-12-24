/* =====================================================================
   DATA FILES
   On the website, data and maps are separate files next to the page. In the
   one-file download they are embedded in the page as base64 or JSON text, in
   <script type="text/plain" data-file="..."> tags. Tests read them from disk.
   ===================================================================== */
const inPage = typeof document !== 'undefined';
const embedded = (path) => (inPage ? document.querySelector(`script[data-file="${path}"]`) : null);

async function fetchFile(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Could not load ${path} (${res.status}).`);
  return res;
}

export async function loadText(name) {
  const path = `data/${name}`;
  if (!inPage) {
    const { readFile } = await import('node:fs/promises');
    return (await readFile(new URL(`../../${path}`, import.meta.url), 'utf8')).trim();
  }
  const tag = embedded(path);
  return (tag ? tag.textContent : await (await fetchFile(path)).text()).trim();
}
export const loadJSON = async (name) => JSON.parse(await loadText(name));

// A map as { blob, width }. The width is read from the JPEG header, so big maps can be shrunk while decoding.
export async function loadImage(id) {
  const path = `maps/${id}.jpg`,
    tag = embedded(path);
  let blob;
  if (tag) {
    const text = atob(tag.textContent.trim());
    blob = new Blob([Uint8Array.from(text, (c) => c.charCodeAt(0))], { type: 'image/jpeg' });
    tag.remove(); // the text is no longer needed
  } else blob = await (await fetchFile(path)).blob();
  return { blob, width: jpegWidth(new DataView(await blob.slice(0, 65536).arrayBuffer())) };
}
function jpegWidth(v) {
  for (let i = 2; i + 9 < v.byteLength; i += 2 + v.getUint16(i + 2)) {
    const marker = v.getUint8(i + 1);
    if (marker >= 0xc0 && marker <= 0xc3) return v.getUint16(i + 7);
  }
  throw new Error('Not a JPEG file.');
}
