/* =====================================================================
   SPACECRAFT: real missions, their paths and simple models
   ===================================================================== */
import * as THREE from 'three';
import {
  CRAFT,
  bodyKm,
  craftSpan,
  legAt,
  legPosition,
  loadFlight,
  moonVector,
  planetKm,
  toTDB,
} from '../astro/orbits.js';
import { loadStation } from '../astro/station.js';
import { daysPerAngle, ellipseAt } from '../astro/turns.js';
import {
  AU_KM,
  COMP_K,
  DAY_MS,
  J2000_MS,
  KM_TRUE,
  TAU,
  clamp,
  eclToThree,
  geo,
  mulberry32,
  smooth,
} from '../core/constants.js';
import { app, bodies, byId, state } from '../core/state.js';
import { PLANET_DEFS } from '../data/bodies.js';
import { COMET_DEFS } from '../data/comets.js';
import { FLIGHT_DEFS, STATION_DEF } from '../data/flights.js';
import { camera, renderer, scene } from '../render/renderer.js';
import { DOT_FS, DOT_VS, TRAIL_FS, TRAIL_VS } from '../render/shaders.js';
import { compRadius, makeLabel } from './bodies.js';
import { buildTail, updateTail } from './comet.js';
import { MODELS } from './flight-models.js';
import { pixelRadius } from '../view/labels.js';

const CRAFT_R = 0.002; // drawn size (about 20 km in True scale); the real ones are only meters across
export const crafts = []; // spacecraft, comets and a few rocks: everything with a path of its own
const CRAFT_DEFS = [
  {
    id: 'voyager1',
    name: 'Voyager 1',
    color: '#ffd27a',
    model: 'voyager',
    type: 'NASA probe · launched 1977',
    jump: '1979-03-05T02:00',
    desc: 'The most distant human-made object. It flew past Jupiter and Saturn, then kept going, and in 2012 became the first spacecraft to enter interstellar space.',
    stats: [
      ['Launched', '5 Sep 1977'],
      ['Visited', 'Jupiter 1979, Saturn 1980'],
      ['Interstellar space', 'since 25 Aug 2012'],
      ['Power', 'Plutonium generators'],
    ],
    facts: [
      'It discovered active volcanoes on Io, the first seen beyond Earth.',
      'It carries the Golden Record, with sounds and pictures of Earth.',
      'Its steep path out of the planets\u2019 plane came from passing close to Titan.',
    ],
  },
  {
    id: 'voyager2',
    name: 'Voyager 2',
    color: '#a8e08c',
    model: 'voyager',
    type: 'NASA probe · launched 1977',
    jump: '1989-08-24T20:00',
    desc: 'The only spacecraft ever to visit Uranus and Neptune. One rare planetary line-up let it swing from Jupiter to Saturn, Uranus and Neptune in twelve years.',
    stats: [
      ['Launched', '20 Aug 1977'],
      ['Visited', 'Jupiter 1979, Saturn 1981, Uranus 1986, Neptune 1989'],
      ['Interstellar space', 'since 5 Nov 2018'],
      ['Power', 'Plutonium generators'],
    ],
    facts: [
      'It launched 16 days before Voyager 1.',
      'It found geysers on Neptune\u2019s frozen moon Triton.',
      'Passing over Neptune\u2019s north pole bent its path sharply south, toward Triton.',
    ],
  },
  {
    id: 'cassini',
    name: 'Cassini',
    color: '#ffb27d',
    model: 'cassini',
    done: true,
    type: 'NASA / ESA / ASI orbiter · 1997–2017',
    jump: '2004-06-30T20:00',
    desc: 'It orbited Saturn for 13 years, dropped the Huygens probe onto Titan, and found an ocean venting into space from Enceladus.',
    stats: [
      ['Launched', '15 Oct 1997'],
      ['At Saturn', '1 Jul 2004 to 15 Sep 2017'],
      ['On the way', 'Venus twice, Earth, Jupiter'],
      ['Power', 'Plutonium generators'],
    ],
    facts: [
      'Huygens made the most distant landing so far, on Titan in 2005.',
      'In 2017 it dived 22 times between Saturn and its rings.',
      'It was steered into Saturn so it could never contaminate Enceladus or Titan.',
    ],
  },
  {
    id: 'newhorizons',
    name: 'New Horizons',
    color: '#d9b3ff',
    model: 'newhorizons',
    type: 'NASA probe · launched 2006',
    jump: '2015-07-14T10:50',
    desc: 'The first spacecraft to visit Pluto. After nine and a half years of flight it passed about 12,500 km above the surface, then went on to the Kuiper belt.',
    stats: [
      ['Launched', '19 Jan 2006'],
      ['Visited', 'Jupiter 2007, Pluto 2015, Arrokoth 2019'],
      ['Mass', '478 kg at launch'],
      ['Power', 'Plutonium generator'],
    ],
    facts: [
      'It carries some of the ashes of Clyde Tombaugh, who discovered Pluto.',
      'Arrokoth, visited on 1 Jan 2019, is the most distant object ever seen up close.',
      'It left Earth faster than any spacecraft before it.',
    ],
  },
  {
    id: 'juno',
    name: 'Juno',
    color: '#8fd3ff',
    model: 'juno',
    type: 'NASA Jupiter orbiter · launched 2011',
    jump: '2023-12-30T07:40',
    desc: 'A solar-powered orbiter that loops over Jupiter\u2019s poles, skimming a few thousand kilometers above the clouds to map what lies beneath them.',
    stats: [
      ['Launched', '5 Aug 2011'],
      ['Arrived', '5 Jul 2016 (UTC)'],
      ['Flew past', 'Ganymede 2021, Europa 2022, Io 2023 and 2024'],
      ['Power', 'Three 9 m solar panels'],
    ],
    facts: [
      'It swung past Earth in 2013 to pick up speed.',
      'It showed that Jupiter\u2019s core is spread out rather than solid and compact.',
      'It carries three LEGO figures: Jupiter, Juno and Galileo.',
    ],
  },
  {
    id: 'webb',
    name: 'Webb telescope',
    color: '#ffe08a',
    model: 'webb',
    faces: 'sun',
    type: 'NASA / ESA / CSA telescope · launched 2021',
    jump: '2022-07-12T00:00',
    desc: 'The largest telescope ever put in space. It circles a balance point called L2, about 1.5 million km from Earth on the side away from the Sun.',
    stats: [
      ['Launched', '25 Dec 2021'],
      ['Reached L2', '24 Jan 2022'],
      ['Mirror', '6.5 m, in 18 segments'],
      ['Sunshield', 'About 21 by 14 m'],
    ],
    facts: [
      'It sees infrared light, so it has to stay extremely cold.',
      'Its sunshield always faces the Sun, Earth and Moon.',
      'It loops around L2 about once every six months.',
    ],
  },
  {
    id: 'perseverance',
    name: 'Perseverance',
    color: '#ffa98a',
    model: 'aeroshell',
    done: true,
    type: 'NASA Mars rover · launched 2020',
    jump: '2021-02-18T06:00',
    desc: 'The rover that is looking for signs of ancient life in Jezero crater, once a lake with a river delta. It is shown here on its way to Mars, folded up inside its heat shield.',
    stats: [
      ['Launched', '30 Jul 2020'],
      ['Landed', '18 Feb 2021, in Jezero crater'],
      ['Mass of the rover', '1,025 kg'],
      ['Power', 'Plutonium generator'],
    ],
    facts: [
      'It carried Ingenuity, the first helicopter to fly on another planet.',
      'It drills out cores of rock and stores them in tubes, so that they could be brought to Earth one day.',
      'It carries the first microphones that have worked on Mars.',
    ],
  },
  {
    id: 'artemis2',
    name: 'Artemis II',
    color: '#f2f2ea',
    model: 'orion',
    faces: 'sun',
    done: true,
    type: 'NASA crewed flight · April 2026',
    jump: '2026-04-06T20:00',
    desc: 'The first people to travel to the Moon since 1972. Four astronauts flew around its far side in the Orion spacecraft Integrity and came straight home, without landing.',
    stats: [
      ['Launched', '1 Apr 2026'],
      ['Closest to the Moon', '6 Apr 2026, about 6,500 km up'],
      ['Farthest from Earth', '413,000 km from its center'],
      ['Splashdown', '11 Apr 2026 (UTC)'],
      ['Crew', 'Reid Wiseman, Victor Glover, Christina Koch, Jeremy Hansen'],
    ],
    facts: [
      'The crew went farther from Earth than anyone before, beyond the record that Apollo 13 set in 1970.',
      'The path is a “free return”: the Moon’s gravity turns the ship around and sends it home without a big engine burn.',
      'Orion flies with its tail toward the Sun, to keep its solar panels lit and its temperature even.',
    ],
  },
  {
    id: 'apophis',
    name: 'Apophis',
    color: '#d8c7b0',
    model: 'rock',
    hidden: true,
    type: 'Near-Earth asteroid',
    jump: '2029-04-13T18:00',
    desc: 'An asteroid about 340 m across. On 13 April 2029 it passes closer to Earth than the satellites that broadcast TV. It will not hit us.',
    stats: [
      ['Size', 'About 340 m'],
      ['Closest approach', '13 Apr 2029, 21:45 UTC'],
      ['Height above Earth', 'About 32,000 km'],
      ['Seen from', 'Europe, Africa and western Asia, without a telescope'],
    ],
    facts: [
      'It was discovered in 2004.',
      'Earth\u2019s gravity will bend its path and may change its spin.',
      'JPL has ruled out an impact for at least 100 years.',
    ],
  },
  {
    id: 'shoemaker',
    name: 'Shoemaker–Levy 9, piece G',
    color: '#d8c7b0',
    model: 'rock',
    hidden: true,
    type: 'Piece of a comet · 1994',
    jump: '1994-07-18T02:00',
    desc: 'One of the largest of more than 20 pieces of a comet that Jupiter had captured and torn apart. They hit the planet one after another in July 1994. Only this piece is shown.',
    stats: [
      ['Discovered', 'March 1993, already in pieces'],
      ['Torn apart', 'July 1992, on a close pass'],
      ['Impact', '18 Jul 1994, about 06:50 UTC'],
      ['Speed at impact', '60 km/s'],
    ],
    facts: [
      'It was found by Carolyn and Gene Shoemaker and David Levy.',
      'It was the first time people saw two bodies of the solar system collide.',
      'The dark scars it left on the clouds were visible in small telescopes for months.',
    ],
  },
];
export const utcDays = (s) => (Date.parse(s + (s.length < 17 ? ':00Z' : 'Z')) - J2000_MS) / DAY_MS;

// ---------- Models: simplified shapes, long side about 2 units, dish facing +Z ----------
function craftModel(kind) {
  const g = new THREE.Group();
  const mat = (color, rough = 0.6, metal = 0.15, side = THREE.FrontSide) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, side });
  const white = mat(0xe8e6df, 0.55, 0, THREE.DoubleSide),
    gold = mat(0xd09a3c, 0.4, 0.35),
    dark = mat(0x3a3d44, 0.7),
    gray = mat(0x9a9ea6, 0.5);
  const add = (geo3, m, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo3, m);
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d),
    cyl = (a, b, h, n = 24, ...open) => new THREE.CylinderGeometry(a, b, h, n, ...open);
  const rod = (from, to, r, m) => {
    const a = new THREE.Vector3(...from),
      b = new THREE.Vector3(...to),
      o = add(cyl(r, r, a.distanceTo(b), 6), m);
    o.position.copy(a).add(b).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
    return o;
  };
  const dish = (r, depth, z) => {
    const p = [];
    for (let i = 0; i <= 16; i++) {
      const x = i / 16;
      p.push(new THREE.Vector2(Math.max(1e-4, x * r), x * x * depth));
    }
    const o = add(new THREE.LatheGeometry(p, 48), white, 0, 0, z);
    o.rotation.x = Math.PI / 2;
    rod([0, 0, z], [0, 0, z + depth * 1.9], r * 0.04, gray);
    add(cyl(r * 0.13, r * 0.09, r * 0.06), gray, 0, 0, z + depth * 1.9).rotation.x = Math.PI / 2;
    return o;
  };
  const flat = (o) => {
    o.rotation.x = Math.PI / 2;
    return o;
  };
  const cells = (w, h, x, y, z) => {
    const p = add(box(w, h, 0.01), mat(0x24386e, 0.35, 0.3), x, y, z);
    p.add(new THREE.Mesh(box(w * 1.03, h * 1.03, 0.006), gray));
    p.children[0].position.z = -0.004;
    return p;
  };
  // Parts that were dropped on the way: what `build` adds disappears at that time.
  const until = (utc, build) => {
    const n = g.children.length;
    build();
    for (const o of g.children.slice(n)) o.userData.until = utcDays(utc);
  };
  if (MODELS[kind]) MODELS[kind]({ add, box, cyl, rod, dish, flat, mat, cells, until, white, gold, dark, gray });
  else if (kind === 'voyager') {
    dish(0.55, 0.16, 0.05);
    flat(add(cyl(0.27, 0.27, 0.14, 10), dark, 0, 0, -0.06));
    flat(add(cyl(0.12, 0.12, 0.01), gold, 0.16, 0.225, -0.06)).rotation.z = 0.6;
    rod([0.2, 0, -0.08], [0.75, 0.05, -0.12], 0.018, gray);
    add(box(0.2, 0.12, 0.12), dark, 0.82, 0.06, -0.12);
    rod([-0.2, 0, -0.08], [-0.6, -0.1, -0.12], 0.018, gray);
    for (let i = 0; i < 3; i++)
      add(cyl(0.065, 0.065, 0.13, 12), gray, -0.62 - i * 0.1, -0.11 - i * 0.03, -0.12).rotation.z = 1.3;
    rod([0, 0.2, -0.1], [0.35, 1.7, -0.3], 0.008, gray);
    rod([0.05, -0.2, -0.1], [0.9, -0.95, -0.2], 0.006, gray);
    rod([-0.05, -0.2, -0.1], [-0.9, -0.95, -0.2], 0.006, gray);
  } else if (kind === 'cassini') {
    dish(0.5, 0.15, 0.55);
    flat(add(cyl(0.24, 0.24, 0.3, 12), gold, 0, 0, 0.36));
    flat(add(cyl(0.2, 0.2, 0.75, 16), gold, 0, 0, -0.15));
    flat(add(cyl(0.26, 0.2, 0.2, 12), dark, 0, 0, -0.6));
    for (const x of [-0.07, 0.07]) flat(add(cyl(0.05, 0.08, 0.16, 16), gray, x, 0, -0.76));
    add(cyl(0.3, 0.22, 0.12, 24), gold, 0, 0.27, -0.05);
    add(box(0.2, 0.26, 0.24), dark, 0.28, 0, 0.3);
    for (const a of [0, 2.1, 4.2]) {
      const c = Math.cos(a),
        s = Math.sin(a);
      rod([c * 0.2, s * 0.2, -0.55], [c * 0.42, s * 0.42, -0.62], 0.045, gray);
    }
    rod([-0.2, 0, 0.35], [-1.7, 0.1, 0.35], 0.012, gray);
    for (const v of [
      [0.7, 0.7, 0],
      [-0.7, 0.7, 0],
      [0, 0.9, 0.5],
    ])
      rod([0, 0.15, 0.2], [v[0] * 1.3, 0.15 + v[1], 0.2 + v[2]], 0.006, gray);
  } else if (kind === 'newhorizons') {
    dish(0.42, 0.12, 0.2);
    const body = add(cyl(0.52, 0.52, 0.22, 3), gold, 0, 0, 0.02);
    body.rotation.x = Math.PI / 2;
    rod([0, -0.3, 0], [0, -0.55, 0], 0.03, gray);
    add(cyl(0.09, 0.09, 0.5, 12), dark, 0, -0.78, 0);
    add(box(0.16, 0.12, 0.2), gray, 0.32, 0.12, 0.02);
    add(cyl(0.05, 0.05, 0.3), dark, -0.34, 0.12, 0.02);
  } else if (kind === 'juno') {
    dish(0.17, 0.05, 0.16);
    flat(add(cyl(0.2, 0.2, 0.22, 6), gold, 0, 0, 0));
    add(box(0.16, 0.16, 0.08), gray, 0, 0, 0.13);
    const cells = mat(0x1c2f63, 0.35, 0.3, THREE.DoubleSide);
    for (let i = 0; i < 3; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i * TAU) / 3;
      g.add(arm);
      for (let k = 0; k < 4; k++) {
        const p = new THREE.Mesh(box(0.23, 0.26, 0.012), cells),
          e = new THREE.Mesh(box(0.245, 0.275, 0.008), gray);
        p.position.set(0.35 + k * 0.255, 0, 0);
        e.position.set(0.35 + k * 0.255, 0, -0.002);
        arm.add(p, e);
      }
    }
    rod([1.2, 0, 0], [1.42, 0, 0], 0.012, gray);
  } else if (kind === 'webb') {
    const shield = new THREE.Shape(
      [
        [-1.05, 0],
        [-0.55, 0.62],
        [0.55, 0.62],
        [1.05, 0],
        [0.55, -0.62],
        [-0.55, -0.62],
      ].map((p) => new THREE.Vector2(...p)),
    );
    const tint = [0xc9b8c4, 0xd6cbd6, 0xdfd7e0, 0xe6dfe8, 0xece7ee];
    for (let i = 0; i < 5; i++) {
      const s = add(new THREE.ShapeGeometry(shield), mat(tint[i], 0.35, 0.2, THREE.DoubleSide), 0, 0, -i * 0.03);
      s.scale.setScalar(1 - i * 0.03);
    }
    add(box(0.3, 0.3, 0.14), dark, 0, 0, 0.09);
    rod([0, 0, -0.1], [0, -0.05, -0.3], 0.05, gray);
    const mirror = new THREE.MeshStandardMaterial({
      color: 0xffc64a,
      roughness: 0.3,
      metalness: 0.25,
      emissive: 0x3a2604,
      side: THREE.DoubleSide,
    });
    for (let q = -2; q <= 2; q++)
      for (let r = -2; r <= 2; r++) {
        if (Math.abs(q + r) > 2 || (!q && !r)) continue;
        const h = add(cyl(0.098, 0.098, 0.02, 6), mirror, (q + r / 2) * 0.176, -0.05, -0.62 + r * 0.153);
        h.rotation.y = 0;
      }
    for (const x of [-0.25, 0.25]) rod([x, -0.05, -0.55], [0, 0.62, -0.62], 0.01, gray);
    rod([0, -0.05, -0.98], [0, 0.62, -0.62], 0.01, gray);
    add(cyl(0.06, 0.06, 0.03, 16), gray, 0, 0.62, -0.62);
  } else if (kind === 'orion') {
    // the crew's cone in front, the service module with four solar panels behind, its engine toward +Z
    flat(add(cyl(0.34, 0.1, 0.36, 40), gray, 0, 0, -0.42));
    flat(add(cyl(0.1, 0.09, 0.06, 24), dark, 0, 0, -0.63));
    flat(add(cyl(0.35, 0.35, 0.05, 40), dark, 0, 0, -0.215));
    flat(add(cyl(0.29, 0.32, 0.42, 32), white, 0, 0, 0.02));
    flat(add(cyl(0.13, 0.07, 0.2, 24, 1), dark, 0, 0, 0.33));
    const cells = mat(0x27407c, 0.35, 0.3, THREE.DoubleSide);
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = TAU / 8 + (i * TAU) / 4;
      g.add(arm);
      for (let k = 0; k < 3; k++) {
        const p = new THREE.Mesh(box(0.3, 0.27, 0.012), cells);
        p.position.set(0.52 + k * 0.32, 0, 0.12);
        arm.add(p);
      }
    }
  } else if (kind === 'aeroshell') {
    // the ring that steered it to Mars, then the shell with the rover inside, heat shield toward -Z
    flat(add(cyl(0.5, 0.5, 0.1, 40), mat(0x27407c, 0.4, 0.3), 0, 0, 0.5));
    flat(add(cyl(0.2, 0.2, 0.08, 32), white, 0, 0, 0.58));
    flat(add(cyl(0.3, 0.82, 0.62, 48), white, 0, 0, 0.13));
    flat(add(cyl(0.85, 0.85, 0.05, 48), dark, 0, 0, -0.2));
    flat(add(cyl(0.84, 0.16, 0.27, 48), mat(0x8d5b3c, 0.8), 0, 0, -0.36));
  } else {
    const r = new THREE.SphereGeometry(0.8, 96, 64),
      p = r.attributes.position,
      v = new THREE.Vector3();
    const peanut = kind === 'peanut',
      duck = kind === 'duck',
      shard = kind === 'shard',
      comet = kind === 'comet' || duck,
      rnd = mulberry32(duck ? 67 : shard ? 2017 : comet ? 1986 : 99942),
      waves = Array.from({ length: 40 }, (_, i) => {
        const f = 1.6 * Math.pow(1.075, i),
          z = 2 * rnd() - 1,
          a = TAU * rnd(),
          q = Math.sqrt(1 - z * z);
        return [f * q * Math.cos(a), f * q * Math.sin(a), f * z, TAU * rnd(), 0.11 / Math.pow(f, 1.15)];
      });
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      let n = 1;
      for (const [kx, ky, kz, ph, am] of waves) n += am * Math.sin(kx * v.x + ky * v.y + kz * v.z + ph);
      if (duck) {
        // two round lobes grown together at the neck
        const lobe = (x, l) => x * v.x + Math.sqrt(Math.max(0, l * l - x * x * (1 - v.x * v.x)));
        const l = Math.max(lobe(-0.42, 0.62), lobe(0.42, 0.47)) * n;
        p.setXYZ(i, v.x * l, v.y * l, v.z * l * 0.85);
        continue;
      }
      if (peanut) {
        // two long lobes that touch
        const lobe = (x, l) => x * v.x + Math.sqrt(Math.max(0, l * l - x * x * (1 - v.x * v.x)));
        const l = Math.max(lobe(-0.47, 0.5), lobe(0.5, 0.53)) * n;
        p.setXYZ(i, v.x * l, v.y * l * 0.85, v.z * l * 0.75);
        continue;
      }
      if (shard) {
        p.setXYZ(i, v.x * n, v.y * n * 0.3, v.z * n * 0.13);
        continue;
      }
      const w = 1 - (comet ? 0.3 : 0.2) * Math.exp(-((v.x - 0.15) ** 2) * (comet ? 9 : 14)),
        t = comet ? 0.53 : 0.85;
      p.setXYZ(i, v.x * n * (comet ? 1 : 1.25), v.y * n * w * t, v.z * n * w * t);
    }
    r.computeVertexNormals();
    add(
      r,
      new THREE.MeshStandardMaterial({
        color: shard ? 0x8a5a48 : comet ? 0x5a514a : 0x9a8b7a,
        roughness: 1,
        metalness: 0,
      }),
    );
  }
  return g;
}

// ---------- Placing a spacecraft in the Viewable scale ----------
// Planets keep their exaggerated size there, so a path has to bend around them. Near a body, height above it
// follows the same logarithmic rule as its moons; far from all of them, distance from the Sun follows the planets' rule.
export const vlen = (v) => Math.hypot(v[0], v[1], v[2]);
export const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const softMax = (a, b) => Math.pow(a ** 4 + b ** 4, 0.25);
const softMin = (a, b) => Math.pow(a ** -8 + b ** -8, -0.125);
const heightRule = (x) => softMin(x, 1.8 + 0.9 * Math.log(Math.max(x, 1))); // body radii → drawn body radii
const sunRule = (km) => {
  const k = COMP_K / Math.sqrt(vlen(km) / AU_KM) / AU_KM;
  return [km[0] * k, km[1] * k, km[2] * k];
};
function bendDir(D, dl, rel, dist, w) {
  const v = [0, 1, 2].map((i) => (D[i] / Math.max(dl, 1e-12)) * (1 - w) + (rel[i] / dist) * w),
    n = vlen(v) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
}
function planetFrames(d, c) {
  return PLANET_DEFS.filter((def) => !def.minor || c.stops?.has(def.id)).map((def) => {
    const { T, a } = planetKm(def, d),
      k = COMP_K / Math.sqrt(a) / AU_KM;
    return { def, T, C: [T[0] * k, T[1] * k, T[2] * k], S: sunRule(T), r: vlen(T), rC: compRadius(def.radius) };
  });
}
// Around a planet: offset from it (km) → drawn offset, keeping clear of its enlarged moons.
function nearPlanet(def, rC, rel, d) {
  const r = vlen(rel),
    k = (rC * heightRule(r / def.radius)) / r;
  let off = [rel[0] * k, rel[1] * k, rel[2] * k];
  for (const m of byId[def.id].moons) {
    const mv = moonVector(m.id, d),
      ml = vlen(mv),
      dC = (rC * (1.8 + 0.9 * Math.log(m.a / def.radius))) / m.a;
    const D = [off[0] - mv[0] * dC, off[1] - mv[1] * dC, off[2] - mv[2] * dC],
      dl = vlen(D);
    const n = nearLegTo(m.id),
      rm = n ? n : vsub(rel, mv),
      dist = vlen(rm),
      reach = m.rC * softMin(dist / m.radius, 2.6) * (1 - smooth(150, 500, dist / m.radius));
    if (dl > reach * 12 || !ml) continue;
    const w = 1 / (1 + (dl / reach) ** 4),
      u = bendDir(D, dl, rm, dist, w),
      l = softMax(dl, reach);
    off = [mv[0] * dC + u[0] * l, mv[1] * dC + u[1] * l, mv[2] * dC + u[2] * l];
  }
  return off;
}
let _nearLeg = null; // { id, rel } while the current leg is measured from a moon
const nearLegTo = (id) => (_nearLeg && _nearLeg.id === id ? _nearLeg.rel : null);
function drawnFromSun(km, frames) {
  const P = sunRule(km),
    W = frames.map((f) => {
      const rel = vsub(km, f.T),
        dist = Math.max(vlen(rel), 1),
        D = vsub(P, f.S),
        dl = vlen(D),
        reach = f.rC * heightRule(dist / f.def.radius);
      const w = 1 / (1 + (dl / reach) ** 4),
        ws = 1 / (1 + (dist / (0.25 * f.r)) ** 4),
        u = bendDir(D, dl, rel, dist, w),
        l = softMax(dl, reach);
      return { w, add: [0, 1, 2].map((i) => ws * (f.C[i] - f.S[i]) + u[i] * l - D[i]) };
    });
  const out = P.slice();
  W.forEach((a, i) => {
    let k = 1;
    W.forEach((b, j) => {
      if (j !== i) k *= 1 - b.w;
    });
    for (let q = 0; q < 3; q++) out[q] += a.add[q] * k;
  });
  return out;
}
function mixScale(c, t, s, out) {
  if (s <= 0) return eclToThree(c[0], c[1], c[2], out);
  if (s >= 1) return eclToThree(t[0], t[1], t[2], out);
  const a = vlen(c),
    b = vlen(t),
    l = geo(a, b, s);
  eclToThree(
    (c[0] / a) * (1 - s) + (t[0] / b) * s,
    (c[1] / a) * (1 - s) + (t[1] / b) * s,
    (c[2] / a) * (1 - s) + (t[2] / b) * s,
    out,
  );
  return out.normalize().multiplyScalar(l);
}
const toUnits = (v) => [v[0] * KM_TRUE, v[1] * KM_TRUE, v[2] * KM_TRUE];

// ---------- Paths ----------
function makeTrail(color) {
  const m = new THREE.ShaderMaterial({
    vertexShader: TRAIL_VS,
    fragmentShader: TRAIL_FS,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uScale: { value: 0 },
      uNow: { value: 0 },
      uSkip: { value: -9 },
      uCraft: { value: new THREE.Vector3() },
      uHide: { value: 0.05 },
    },
  });
  const l = new THREE.Line(new THREE.BufferGeometry(), m);
  l.frustumCulled = false;
  l.renderOrder = -1;
  l.visible = false;
  scene.add(l);
  return l;
}
function fillTrail(line, pts, t0) {
  // pts: [compressed, true, time, leg]
  const n = pts.length,
    T = new Float32Array(3 * n),
    C = new Float32Array(3 * n),
    t = new Float32Array(n),
    L = new Float32Array(n);
  pts.forEach(([c, r, d, leg], i) => {
    T.set([r[0], r[2], -r[1]], 3 * i);
    C.set([c[0], c[2], -c[1]], 3 * i);
    t[i] = d - t0;
    L[i] = leg;
  });
  const g = line.geometry;
  g.dispose();
  g.setAttribute('position', new THREE.BufferAttribute(T, 3));
  g.setAttribute('aComp', new THREE.BufferAttribute(C, 3));
  g.setAttribute('aTime', new THREE.BufferAttribute(t, 1));
  g.setAttribute('aLeg', new THREE.BufferAttribute(L, 1));
  line.userData.t0 = t0;
}
function legTimes(leg, sub, a = leg.t0, b = leg.t1) {
  const out = [];
  if (leg.mu) {
    // turns kept as ellipses: a point every few degrees
    let i = 0;
    for (let t = Math.max(a, leg.t0); t < Math.min(b, leg.t1);) {
      while (i < leg.n - 2 && leg.t[i + 1] <= t) i++;
      out.push(t);
      t += daysPerAngle(ellipseAt(leg.v, i, i + 1, leg.t[i], leg.t[i + 1], t, leg.mu), leg.mu, 0.06);
    }
  } else
    for (let i = 0; i < leg.n - 1; i++) {
      if (leg.t[i + 1] < a || leg.t[i] > b) continue;
      for (let k = 0; k < sub; k++) out.push(leg.t[i] + ((leg.t[i + 1] - leg.t[i]) * k) / sub);
    }
  out.push(Math.min(b, leg.t1));
  return out;
}
// Whole journey around the Sun. While orbiting a planet, a spacecraft simply travels with it.
function buildCruise(c, now) {
  const pts = [];
  if (c.comet) {
    // one trip around the Sun, centered on the current date
    const leg = CRAFT[c.id].legs[0],
      a = Math.max(leg.t0, now - c.trip),
      b = Math.min(leg.t1, now + c.trip);
    for (const d of legTimes(leg, 10, a, b))
      if (d >= a) {
        const km = legPosition(leg, d);
        pts.push([sunRule(km), toUnits(km), d, 0]);
      }
    c.cruise ||= makeTrail(c.color);
    c.cruiseAt = now;
    fillTrail(c.cruise, pts, pts[0][2]);
    return;
  }
  const from = c.trip ? now - c.trip : -Infinity,
    to = c.trip ? now + c.trip : Infinity;
  CRAFT[c.id].legs.forEach((leg, i) => {
    if (leg.orbit || leg.t1 < from || leg.t0 > to) return;
    for (const d of legTimes(leg, leg.c === 'sun' ? 14 : 5, Math.max(leg.t0, from), Math.min(leg.t1, to))) {
      if (d < from) continue;
      const p = legPosition(leg, d),
        o = bodyKm(leg.c, d),
        km = [p[0] + o[0], p[1] + o[1], p[2] + o[2]];
      pts.push([drawnFromSun(km, planetFrames(d, c)), toUnits(km), d, i]);
    }
  });
  c.cruise ||= makeTrail(c.color);
  c.cruiseAt = now;
  c.cruise.userData.empty = !pts.length;
  if (pts.length) fillTrail(c.cruise, pts, pts[0][2]);
}
// Webb's path turns with the line from the Sun to Earth, which is what makes its loop around L2 visible.
const earthAngle = (d) => {
  const e = bodyKm('earth', d);
  return Math.atan2(e[1], e[0]);
};
const turnZ = (v, q) => [v[0] * Math.cos(q) - v[1] * Math.sin(q), v[0] * Math.sin(q) + v[1] * Math.cos(q), v[2]];
// Path relative to the planet it is visiting now.
const ORBIT_WINDOW = { cassini: 24, juno: 32, webb: 130 };
// How many days of an orbit to draw on either side of the date: about one turn.
function orbitWindow(c, leg, d) {
  if (!leg.orbit) return 1e9;
  if (!leg.mu) return ORBIT_WINDOW[c.id] || c.window || 3;
  const i = clamp(leg.t.findIndex((t) => t > d) - 1, 0, leg.n - 2),
    a = leg.v[7 * i + 1];
  return clamp((0.65 * TAU * Math.sqrt(a ** 3 / leg.mu)) / 86400, 0.2, 30);
}
function buildLocal(c, leg, d) {
  const w = orbitWindow(c, leg, d),
    host = byId[leg.c],
    all = CRAFT[c.id].legs;
  // The path around one world may be cut into several legs, one right after the other.
  let first = all.indexOf(leg),
    last = first;
  const joined = (p, q) => p && q && p.c === q.c && q.t0 - p.t1 < 0.001;
  if (leg.orbit) {
    while (joined(all[first - 1], all[first])) first--;
    while (joined(all[last], all[last + 1])) last++;
  }
  const a = Math.max(all[first].t0, d - w),
    b = Math.min(all[last].t1, d + w);
  let times = [];
  for (const l of all.slice(first, last + 1)) {
    const from = Math.max(l.t0, a),
      to = Math.min(l.t1, b);
    if (to < from) continue;
    const few = l.mu ? 0 : legTimes(l, 2, from, to).length;
    times.push(...legTimes(l, few && clamp(Math.round((1400 / few) * 2), 3, 24), from, to));
  }
  const near = CRAFT[c.id].near.filter((n) => n.t1 > a && n.t0 < b);
  for (const n of near) times = times.filter((t) => t < n.t0 || t > n.t1).concat(legTimes(n, 10));
  if (near.length) times.sort((x, y) => x - y);
  const pts = times.map((t) => {
    const n = near.find((x) => t >= x.t0 && t <= x.t1),
      p = legPosition(n || all.slice(first, last + 1).find((l) => t <= l.t1) || leg, t);
    let rel = p;
    _nearLeg = null;
    if (n) {
      const m = moonVector(n.c, t);
      rel = [p[0] + m[0], p[1] + m[1], p[2] + m[2]];
      _nearLeg = { id: n.c, rel: p };
    }
    // around a comet or an asteroid everything keeps its real size in both scales
    const out = [host.kind === 'craft' ? toUnits(rel) : nearPlanet(host, host.rC, rel, t), toUnits(rel), t, 0];
    if (c.id === 'webb') {
      const q = -earthAngle(t);
      out[0] = turnZ(out[0], q);
      out[1] = turnZ(out[1], q);
    }
    return out;
  });
  _nearLeg = null;
  fillTrail(c.local, pts, a);
  c.localFor = leg;
  c.localAt = d;
  c.localWindow = w;
  c.localBuilt = performance.now();
}

// ---------- Build and update ----------
let craftLight = null,
  fillLight = null,
  dots = null;
let placing = []; // comets and rocks first, since a spacecraft may be measured from one
export function buildCrafts() {
  const comets = COMET_DEFS.map((def) => ({ model: 'comet', comet: true, hidden: true, trip: 13900, ...def }));
  const flights = [STATION_DEF, ...FLIGHT_DEFS].map((def) => ({ ...def, flight: def.guestOf || def.id }));
  for (const def of [...CRAFT_DEFS, ...flights, ...comets]) {
    const [a, b] = def.flight ? [NaN, NaN] : craftSpan(def.id); // unknown until its file is loaded
    const c = {
      ...def,
      kind: 'craft',
      rC: CRAFT_R,
      rT: CRAFT_R,
      R: CRAFT_R,
      viewFactor: 9,
      t0: a,
      t1: b,
      alive: false,
      near: null,
      pos: new THREE.Vector3(),
      rel: [0, 0, 0],
      km: [0, 0, 0],
    };
    if (c.size)
      c.rC = c.rT = c.R = (c.radius = c.size) * KM_TRUE; // the nucleus is drawn at its real size
    else if (c.comet) c.rC = c.rT = c.R = CRAFT_R / 3;
    c.group = c.flight ? new THREE.Group() : craftModel(def.model); // the others are built with their path
    c.group.scale.setScalar(c.R);
    if (c.comet) buildTail(c);
    c.group.visible = false;
    scene.add(c.group);
    c.local = makeTrail(def.color);
    makeLabel(c);
    crafts.push(c);
    byId[c.id] = c;
  }
  placing = [...crafts].sort((a, b) => !!b.size - !!a.size);
  craftLight = new THREE.DirectionalLight(0xffffff, 3.6);
  fillLight = new THREE.DirectionalLight(0xbfd0f0, 0.9); // weak, from the camera, so that a shaded side is not plain black
  scene.add(fillLight, fillLight.target, craftLight, craftLight.target, new THREE.AmbientLight(0x9fb4d8, 0.28));
  // Points of light for planets and spacecraft too small to show as disks.
  const list = [...bodies.filter((b) => b.kind !== 'star'), ...crafts],
    g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * list.length), 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(4 * list.length), 4));
  dots = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      vertexShader: DOT_VS,
      fragmentShader: DOT_FS,
      transparent: true,
      depthWrite: false,
      uniforms: { uSize: { value: 5 } },
    }),
  );
  dots.frustumCulled = false;
  dots.renderOrder = 4;
  dots.userData.list = list;
  list.forEach((b, i) => {
    const k = new THREE.Color(b.color);
    g.attributes.aColor.setXYZW(i, k.r, k.g, k.b, 1);
  });
  scene.add(dots);
}
// Runs `then` once the paths of these spacecraft are there: at once, or after loading them. A newer request, or
// going somewhere else in the meantime (forgetWait), cancels it.
let wait = 0;
export const forgetWait = () => void wait++;
// For whatever else a visitor may have to wait for: returns a function that tells if they still want it.
export function startWait() {
  const turn = ++wait;
  return () => turn === wait;
}
export function whenLoaded(ids, then, failed) {
  const files = new Set(
      ids
        .map((id) => byId[id])
        .filter((c) => c?.flight && !CRAFT[c.id])
        .map((c) => c.flight),
    ),
    turn = ++wait;
  if (!files.size) return then();
  Promise.all([...files].map((id) => (id === 'iss' ? loadStation() : loadFlight(id)))).then(
    ([known]) => {
      for (const c of crafts)
        if (files.has(c.flight)) {
          [c.t0, c.t1] = craftSpan(c.id);
          if (!c.group.children.length) c.group.add(...craftModel(c.model).children);
          c.stops = new Set(CRAFT[c.id].legs.map((l) => l.c));
          if (c.station) {
            c.elements = known;
            c.jump = new Date().toISOString().slice(0, 16);
          }
        }
      if (turn === wait) then();
    },
    (error) => turn === wait && failed?.(error),
  );
}
// Most missions are far from anything else, and too many to show at once: they appear when they are chosen.
const chosen = (id) => app.selected?.id === id || app.focus?.id === id || app.scope?.from === id;
const present = (c) => !c.flight || (CRAFT[c.id] && (chosen(c.id) || (c.guestOf && chosen(c.guestOf))));
export function updateCrafts(d) {
  let frames = null;
  for (const c of placing) {
    const leg = present(c) ? legAt(c.id, d) : null;
    c.alive = !!leg;
    c.leg = leg;
    if (!leg) {
      c.near = null;
      continue;
    }
    const p = legPosition(leg, d),
      o = bodyKm(leg.c, d),
      km = [p[0] + o[0], p[1] + o[1], p[2] + o[2]];
    c.km = km;
    c.rel = p;
    c.near = leg.c === 'sun' ? null : byId[leg.c];
    const host = c.near ? (c.near.kind === 'moon' ? c.near.parentBody : c.near) : null;
    c.host = host;
    if (!c.size && !c.comet) {
      // beside a comet a few kilometers across, the model has to shrink
      const R = host?.kind === 'craft' ? Math.min(CRAFT_R, 0.012 * vlen(p) * KM_TRUE) : CRAFT_R;
      if (R !== c.R) c.group.scale.setScalar((c.rC = c.rT = c.R = R));
    }
    if (host?.kind === 'craft') {
      const u = toUnits(p);
      eclToThree(u[0], u[1], u[2], c.pos).add(host.pos);
    } else if (host) {
      let rel = p;
      _nearLeg = null;
      if (host !== c.near) {
        const m = moonVector(c.near.id, d);
        rel = [p[0] + m[0], p[1] + m[1], p[2] + m[2]];
        _nearLeg = { id: c.near.id, rel: p };
      }
      mixScale(state.scaleT < 1 ? nearPlanet(host, host.rC, rel, d) : rel, toUnits(rel), state.scaleT, c.pos).add(
        host.pos,
      );
      _nearLeg = null;
    } else {
      mixScale(
        state.scaleT < 1
          ? c.comet || c.size
            ? sunRule(km)
            : drawnFromSun(km, c.flight ? planetFrames(d, c) : (frames ||= planetFrames(d, c)))
          : km,
        toUnits(km),
        state.scaleT,
        c.pos,
      );
    }
    if (c.comet)
      c.shown = c.always || c === app.selected || c === app.focus || c === app.focus?.near || vlen(km) < 3 * AU_KM; // far away, others only clutter
    c.group.position.copy(c.pos);
  }
}
export function updateTrails(d) {
  for (const c of crafts) {
    const on = c.alive && c === app.selected && state.show.orbits && !app.scope;
    const leg = c.host && CRAFT[c.id].legs.find((l) => d <= l.t1), // the one around the world it is visiting
      i = leg ? CRAFT[c.id].legs.indexOf(leg) : -9;
    if (on && (!c.cruise || (c.trip && Math.abs(d - c.cruiseAt) > c.trip / 9))) buildCruise(c, d);
    if (c.cruise) {
      c.cruise.visible = on && !c.cruise.userData.empty;
      const u = c.cruise.material.uniforms;
      u.uScale.value = state.scaleT;
      u.uNow.value = d - (c.cruise.userData.t0 || 0);
      u.uSkip.value = i;
      u.uCraft.value.copy(c.pos);
      u.uHide.value = Math.max(c.R * 25, c.pos.length() * 3e-6, c.comet ? camera.position.distanceTo(c.pos) * 0.02 : 0);
    }
    c.local.visible = on && !!leg;
    if (!c.local.visible) continue;
    if (
      c.localFor !== leg ||
      (leg.orbit && Math.abs(d - c.localAt) > c.localWindow * 0.25 && performance.now() - c.localBuilt > 200)
    )
      buildLocal(c, leg, d);
    c.local.position.copy(c.host.pos);
    const u = c.local.material.uniforms;
    u.uScale.value = state.scaleT;
    u.uNow.value = d - c.local.userData.t0;
    u.uCraft.value.copy(c.pos).sub(c.host.pos);
    u.uHide.value = c.R * 25;
    if (c.id === 'webb') {
      const q = earthAngle(d);
      c.local.rotation.y = q;
      u.uCraft.value.applyAxisAngle(c.local.up, -q);
    }
  }
}
export function updateCraftLook(cam) {
  const earth = byId.earth;
  for (const c of crafts) {
    if (c.comet) updateTail(c, cam);
    c.group.visible =
      c.alive && (c.comet ? c.shown : state.show.craft || c === app.focus) && !app.scope && pixelRadius(c) > 0.4;
    if (!c.group.visible) continue;
    if (c.comet) c.group.rotation.set(0.4, (((state.days * 24) / (c.spin || 24)) * TAU) % TAU, 0.9);
    else if (c.model === 'rock' || c.model === 'peanut')
      c.group.rotation.set(0.5, (((state.days * 24) / 30.6) * TAU) % TAU, 0); // turns about once in 30.6 h
    else if (c.station) {
      // flies belly down, its long beam across the direction of flight
      const v = vsub(legPosition(c.leg, toTDB(state.days) + 0.0005), c.rel);
      eclToThree(v[0], v[1], v[2], c.group.up).normalize();
      c.group.lookAt(earth.pos);
    } else c.group.lookAt(c.faces === 'sun' ? app.sun.pos : earth.pos);
    for (const o of c.group.children) if (o.userData.until) o.visible = state.days < o.userData.until;
  }
  if (app.focus && app.focus.kind === 'craft') {
    craftLight.target.position.copy(app.focus.pos);
    fillLight.target.position.copy(app.focus.pos);
    fillLight.position.copy(cam);
    craftLight.position.copy(app.sun.pos).sub(app.focus.pos).normalize().add(app.focus.pos);
  }
  const g = dots.geometry,
    col = g.attributes.aColor;
  dots.position.copy(cam);
  dots.userData.list.forEach((b, i) => {
    const px = pixelRadius(b),
      show =
        b.kind === 'craft'
          ? b.alive && b.label.visible && !app.scope
          : app.scope && (app.scope.sky || (app.scope.stand && !['phobos', 'deimos'].includes(b.id)))
            ? app.scope.fov < 1.5 && b.kind === 'moon' && ['jupiter', 'saturn'].includes(b.parentBody.id)
            : b.kind === 'moon'
              ? !!(app.scope && app.scope.moons)
              : !(app.scope && app.scope.hide.includes(b.id));
    g.attributes.position.setXYZ(i, b.pos.x - cam.x, b.pos.y - cam.y, b.pos.z - cam.z);
    col.setW(i, show ? 1 - smooth(1, 2.4, px) : 0);
  });
  g.attributes.position.needsUpdate = col.needsUpdate = true;
  dots.material.uniforms.uSize.value = 5.5 * renderer.getPixelRatio();
}
// Far out among the stars the dots of the planets fade away, for this frame.
export function fadeDots(share) {
  const col = dots.geometry.attributes.aColor;
  for (let i = 0; i < col.count; i++) col.setW(i, col.getW(i) * share);
}
