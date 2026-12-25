// Makes site/data/surface-names.json: named craters, mountains, seas and so on, the famous ones first.
// Input: a folder with one subfolder per world (MERCURY, VENUS, MOON, ...) holding the unpacked "center points"
// shapefile from https://planetarynames.wr.usgs.gov/GIS_Downloads (IAU / USGS, public domain; planetocentric
// latitude, longitude east from 0 to 360), and a subfolder EARTH with these unpacked Natural Earth 1:10m files
// (public domain) from https://www.naturalearthdata.com/downloads/10m-physical-vectors/ : ne_10m_lakes,
// ne_10m_geography_regions_polys, _points and _elevation_points, ne_10m_geography_marine_polys.
// Usage: node tools/data/pack-names.js path/to/folder
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LANDMARKS } from '../../site/js/data/landmarks.js';

const folder = process.argv[2];

// How many names each world gets beyond the famous ones, and how those are split: craters, then everything else.
const LIMITS = { moon: [170, 100], mars: [150, 130], venus: [70, 130], mercury: [120, 50] };
const OTHERS = [55, 45];

// The gazetteer's Latin types: what to call them, and how the name is drawn.
const KINDS = {
  Crater: ['Crater', 'crater'],
  Mare: ['Sea', 'sea'],
  Oceanus: ['Ocean', 'sea'],
  Lacus: ['Lake', 'sea'],
  Sinus: ['Bay', 'sea'],
  Palus: ['Marsh', 'sea'],
  Fretum: ['Strait', 'sea'],
  Flumen: ['River', 'relief'],
  Insula: ['Island', 'relief'],
  Planitia: ['Plain', 'region'],
  Vastitas: ['Wide plain', 'region'],
  Planum: ['High plain', 'region'],
  Regio: ['Region', 'region'],
  Terra: ['Highland', 'region'],
  Tessera: ['Wrinkled highland', 'region'],
  Corona: ['Corona, a ring of ridges and cracks', 'region'],
  'Albedo Feature': ['Bright or dark area', 'region'],
  'Large ringed feature': ['Impact rings', 'region'],
  Labyrinthus: ['Maze of valleys', 'region'],
  Chaos: ['Broken ground', 'region'],
  Undae: ['Dunes', 'region'],
  Unda: ['Dunes', 'region'],
  Macula: ['Dark spot', 'relief'],
  Facula: ['Bright spot', 'relief'],
  Virga: ['Streaks', 'relief'],
  Lacuna: ['Dry lake bed', 'relief'],
  Mons: ['Mountain', 'relief'],
  Tholus: ['Dome', 'relief'],
  Collis: ['Hills', 'relief'],
  Mensa: ['Table mountain', 'relief'],
  Patera: ['Volcanic crater', 'relief'],
  'Eruptive center': ['Active volcano', 'relief'],
  Plume: ['Geyser', 'relief'],
  Vallis: ['Valley', 'relief'],
  Chasma: ['Canyon', 'relief'],
  Fossa: ['Trough', 'relief'],
  Rima: ['Narrow valley', 'relief'],
  Rupes: ['Cliff', 'relief'],
  Scopulus: ['Cliff', 'relief'],
  Dorsum: ['Ridge', 'relief'],
  Sulcus: ['Grooves', 'relief'],
  Linea: ['Long line', 'relief'],
  Flexus: ['Curved ridge', 'relief'],
  Catena: ['Chain of craters', 'relief'],
  Cavus: ['Hollow', 'relief'],
  Fluctus: ['Lava flow', 'relief'],
  Farrum: ['Pancake dome', 'relief'],
  Labes: ['Landslide', 'relief'],
  Serpens: ['Winding ridge', 'relief'],
  Arcus: ['Arc', 'relief'],
  Promontorium: ['Cape', 'relief'],
};
const SKIP = /^(Satellite Feature|Astronaut|Statio|Lingula)/;
const PLURAL = { Mons: 'Mountains', Vallis: 'Valleys', Chasma: 'Canyons', Fossa: 'Troughs', Rupes: 'Cliffs', Dorsum: 'Ridges', Linea: 'Long lines', Macula: 'Dark spots', Facula: 'Bright spots', Catena: 'Chains of craters', Rima: 'Narrow valleys', Patera: 'Volcanic craters', Tholus: 'Domes', Mensa: 'Table mountains', Cavus: 'Hollows', Labes: 'Landslides' }; // prettier-ignore

// The gazetteer has no size for these, or only that of a part. Widths in km from the descriptions in landmarks.js.
const SIZES = {
  moon: { 'Mare Orientale': 930 },
  mars: { 'Planum Boreum': 1100 },
  io: { Pele: 1200 },
  rhea: { Tirawa: 360 },
  triton: { 'Leviathan Patera': 80 },
};

async function table(path) {
  const b = await readFile(`${path}.dbf`),
    start = b.readUInt16LE(8),
    size = b.readUInt16LE(10),
    fields = [];
  for (let p = 32, at = 1; b[p] !== 13; p += 32) {
    fields.push([
      b
        .toString('latin1', p, p + 11)
        .split('\0')[0]
        .toLowerCase(),
      at,
      b[p + 16],
    ]);
    at += b[p + 16];
  }
  return Array.from({ length: b.readUInt32LE(4) }, (_, i) =>
    Object.fromEntries(
      fields.map(([name, at, n]) => {
        const from = start + i * size + at;
        return [
          name,
          b
            .toString('utf8', from, from + n)
            .replace(/\0/g, '')
            .trim(),
        ];
      }),
    ),
  );
}
// The middle and the longer side of every shape in a polygon shapefile.
async function boxes(path) {
  const b = await readFile(`${path}.shp`),
    out = [];
  for (let p = 100; p < b.length; p += 8 + 2 * b.readInt32BE(p + 4)) {
    const [w, s, e, n] = [12, 20, 28, 36].map((k) => b.readDoubleLE(p + k));
    const lat = (s + n) / 2;
    out.push({ lat, lon: (w + e) / 2, km: Math.max(n - s, (e - w) * Math.cos((lat * Math.PI) / 180)) * 111.2 });
  }
  return out;
}

const kinds = [];
const kindOf = (word, style) => {
  const i = kinds.findIndex((k) => k[0] === word && k[1] === style);
  return i < 0 ? kinds.push([word, style]) - 1 : i;
};
const line = (name, lat, lon, km, kind, origin) => {
  const digits = km && km < 10 ? 3 : 2;
  const size = km >= 10 ? Math.round(km) : Math.round(km * 10) / 10;
  const text = origin.replace(/[\s|]+/g, ' ').trim();
  return [name, +lat.toFixed(digits), +((lon + 360) % 360).toFixed(digits), size, kind, text].join('|');
};

// People are listed by their given names ("Walter F.; Australian astronomer (1865-1945)."), so add the surname.
const TERMS = /\b(Rup\S+|Dors\S+|Montes|Mons|Vallis|Regio|Fossae)\b/;
const fullOrigin = ({ name, origin }) => {
  const surname = name.replace(TERMS, '').trim(),
    person = /^[^;,()]{1,40}; .*\([^)]*\d\d/.test(origin) && !/^(Origin|Mexican|Japanese|Italian|Ash-)/.test(origin);
  return person && !origin.includes(surname) ? `${surname}, ${origin}` : origin.replace(/^Origin: /, '');
};

async function gazetteer(id) {
  const W = id.toUpperCase();
  const famous = Object.keys(LANDMARKS[id]);
  const rows = (await table(join(folder, W, `${W}_nomenclature_center_pts`)))
    .filter((r) => !SKIP.test(r.type) && !(r.type === 'Albedo Feature' && ['mercury', 'mars'].includes(id)))
    .map((r) => ({ ...r, km: SIZES[id]?.[r.name] ?? +r.diameter, crater: r.type.startsWith('Crater') }))
    .sort((a, b) => b.km - a.km)
    .filter((r, i, all) => all.findIndex((x) => x.name === r.name) === i); // some lie on two map sheets and are listed twice
  const first = famous.map((name) => {
    const r = rows.find((x) => x.name === name);
    if (!r) throw new Error(`${id}: the gazetteer has no ${name}`);
    return r;
  });
  const [craters, others] = LIMITS[id] || OTHERS;
  const rest = rows.filter((r) => !first.includes(r));
  const more = [
    ...rest.filter((r) => r.crater).slice(0, craters),
    ...rest.filter((r) => !r.crater).slice(0, others),
  ].sort((a, b) => b.km - a.km);
  return [...first, ...more].map((r) => {
    const latin = r.type.split(',')[0];
    if (!KINDS[latin]) throw new Error(`${id}: unknown type ${r.type}`);
    const many = PLURAL[latin] && !new RegExp(`\\b${latin}\\b`).test(r.clean_name) && / /.test(r.name);
    const kind = kindOf(many ? PLURAL[latin] : KINDS[latin][0], KINDS[latin][1]);
    return line(r.name, +r.center_lat, +r.center_lon, r.km, kind, fullOrigin(r));
  });
}

async function naturalEarth() {
  const at = (name) => join(folder, 'EARTH', name);
  const found = {};
  for (const name of ['geography_regions_elevation_points', 'geography_regions_points'])
    for (const r of await table(at(`ne_10m_${name}`)))
      found[r.name] ??= { lat: +r.lat_y, lon: +r.long_x, km: 0, type: r.featurecla };
  for (const name of ['geography_regions_polys', 'lakes', 'geography_marine_polys']) {
    const box = await boxes(at(`ne_10m_${name}`));
    (await table(at(`ne_10m_${name}`))).forEach((r, i) => (found[r.name] ??= { ...box[i], type: r.featurecla }));
  }
  const kind = {
    mountain: ['Mountain', 'relief'],
    'range/mtn': ['Mountains', 'region'],
    waterfall: ['Waterfall', 'relief'],
    desert: ['Desert', 'region'],
    basin: ['River basin', 'region'],
    gorge: ['Canyon', 'relief'],
    reef: ['Reef', 'sea'],
    lake: ['Lake', 'sea'],
    'alkaline lake': ['Salt lake', 'sea'],
    reservoir: ['Lake', 'sea'],
    sea: ['Sea', 'sea'],
    island: ['Island', 'region'],
    peninsula: ['Peninsula', 'region'],
  };
  return Object.keys(LANDMARKS.earth).map((name) => {
    const f = found[name] || found[name.toUpperCase()];
    if (!f) throw new Error(`Natural Earth has no ${name}`);
    return line(name, f.lat, f.lon, f.km, kindOf(...kind[f.type.toLowerCase()]), '');
  });
}

const places = {};
for (const id of Object.keys(LANDMARKS)) {
  places[id] = id === 'earth' ? await naturalEarth() : await gazetteer(id);
  console.log(`${id}: ${places[id].length}`);
}
const text = JSON.stringify({ kinds, places });
await writeFile(new URL('../../site/data/surface-names.json', import.meta.url), text + '\n');
console.log(`${Math.round(Buffer.byteLength(text) / 1024)} KB`);
