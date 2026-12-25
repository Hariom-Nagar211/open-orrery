/* =====================================================================
   DATA FILES
   On the website, data, maps and sounds are separate files next to the page. In the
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

// The address of a sound, for an audio element or fetch().
const heardBefore = {};
export function soundURL(id) {
  const path = `sounds/${id}.mp3`,
    tag = embedded(path);
  if (tag) {
    heardBefore[id] = URL.createObjectURL(new Blob([bytes(tag.textContent)], { type: 'audio/mpeg' }));
    tag.remove(); // the text is no longer needed
  }
  return heardBefore[id] || path;
}
const bytes = (base64) => Uint8Array.from(atob(base64.trim()), (c) => c.charCodeAt(0));

// The ground around a stop: its heights, still packed, and a picture of how bright it is.
export async function loadGround(id) {
  const part = async (name, type) => {
    const path = `ground/${name}`,
      tag = embedded(path);
    return tag ? new Blob([bytes(tag.textContent)], { type }) : (await fetchFile(path)).blob();
  };
  const [heights, picture] = await Promise.all([part(`${id}.bin`, ''), part(`${id}.jpg`, 'image/jpeg')]);
  return { heights: new Uint8Array(await heights.arrayBuffer()), picture };
}

// A map as { blob, width }. The width is read from the JPEG header, so big maps can be shrunk while decoding.
export async function loadImage(id) {
  const path = `maps/${id}.jpg`,
    tag = embedded(path);
  let blob;
  if (tag) {
    blob = new Blob([bytes(tag.textContent)], { type: 'image/jpeg' });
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
