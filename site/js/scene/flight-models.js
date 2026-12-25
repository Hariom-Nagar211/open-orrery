/* =====================================================================
   MODELS OF THE LATER MISSIONS
   Simplified shapes in the right proportions, from published dimensions (the number in each first line turns
   meters into model units; the longest side is about 2). The front, +Z, faces Earth or the Sun.
   ===================================================================== */
import * as THREE from 'three';

const CELLS = 0x24386e;

export const MODELS = {
  // a 109 m beam across the direction of flight (+Y), 74 m of rooms along it, eight wings of 35 by 12 m
  station({ add, box, cyl, rod, cells, white, gray, gold }) {
    const m = 0.0184;
    rod([-54 * m, 0, 0], [54 * m, 0, 0], 1.7 * m, gray);
    add(cyl(2.1 * m, 2.1 * m, 60 * m, 16), white, 0, -4 * m, 4 * m);
    for (const [x, y, l] of [
      [0, 22, 24],
      [0, 2, 14],
    ])
      add(cyl(2.2 * m, 2.2 * m, l * m, 16), white, x * m, y * m, 4 * m).rotation.z = Math.PI / 2;
    rod([-15 * m, -30 * m, 4 * m], [15 * m, -30 * m, 4 * m], 1 * m, gold);
    for (const s of [-1, 1]) {
      for (const x of [34, 49])
        for (const y of [-1, 1]) cells(11.6 * m, 34 * m, s * x * m, y * 19.5 * m, 0).material.color.set(0x7a4a2a);
      for (const y of [-1]) add(box(10 * m, 22 * m, 0.4 * m), white, s * 13 * m, y * 13 * m, -2 * m);
    }
  },
  // dish 2.74 m, two arms of 3 m with the generators, a 6.6 m arm for the magnetometer
  pioneer({ add, box, cyl, rod, dish, flat, gray, gold, dark }) {
    const m = 0.25;
    dish(1.37 * m, 0.46 * m, 0);
    flat(add(cyl(0.71 * m, 0.71 * m, 0.36 * m, 6), gold, 0, 0, -0.25 * m));
    add(box(0.5 * m, 0.4 * m, 0.34 * m), dark, 0, 0.75 * m, -0.25 * m);
    for (const a of [0.52, 2.62]) {
      const c = Math.cos(a - Math.PI / 2 - 1.05),
        s = Math.sin(a - Math.PI / 2 - 1.05);
      rod([c * 0.6 * m, s * 0.6 * m, -0.3 * m], [c * 3 * m, s * 3 * m, -0.4 * m], 0.008, gray);
      for (const at of [2.9, 3.4])
        rod([c * at * m, s * at * m, -0.62 * m], [c * at * m, s * at * m, -0.12 * m], 0.16 * m, dark);
    }
    rod([0, 0.9 * m, -0.3 * m], [0, 6.6 * m, -0.5 * m], 0.005, gray);
    add(box(0.05, 0.05, 0.05), gray, 0, 6.6 * m, -0.5 * m);
  },
  // The 4.8 m antenna stayed folded like an umbrella, as here. The probe sits at the back.
  galileo({ add, box, cyl, rod, flat, white, gray, gold, dark }) {
    const m = 0.15;
    flat(add(cyl(0.12 * m, 0.42 * m, 2.2 * m, 18), gold, 0, 0, 2.2 * m));
    flat(add(cyl(0.05 * m, 0.05 * m, 0.7 * m, 8), white, 0, 0, 3.6 * m));
    flat(add(cyl(1.1 * m, 1.1 * m, 0.08 * m, 40), dark, 0, 0, 1.05 * m));
    flat(add(cyl(0.95 * m, 0.95 * m, 0.6 * m, 8), dark, 0, 0, 0.65 * m));
    flat(add(cyl(0.6 * m, 0.6 * m, 1 * m, 24), gold, 0, 0, -0.1 * m));
    flat(add(cyl(0.63 * m, 0.25 * m, 0.45 * m, 32), white, 0, 0, -0.85 * m));
    for (const s of [-1, 1]) {
      rod([s * 0.8 * m, 0, 0.6 * m], [s * 4.4 * m, 0, 0.4 * m], 0.01, gray);
      rod([s * 4.4 * m, 0, 0.4 * m], [s * 5.5 * m, 0, 0.35 * m], 0.2 * m, dark);
    }
    rod([0, 0.8 * m, 0.6 * m], [0, 11 * m, 0.4 * m], 0.008, gray);
    add(box(0.4 * m, 0.5 * m, 0.6 * m), gray, 0, -0.9 * m, -0.4 * m);
  },
  // sunshade 2.5 by 2.1 m toward the Sun, two panels of 1.5 by 1.65 m, a 3.6 m arm
  messenger({ add, box, cyl, rod, mat, cells, gray, gold, dark }) {
    const m = 0.33;
    // the curved sunshade, open at the back
    add(cyl(1.3 * m, 1.3 * m, 2.5 * m, 32, 1, true, -0.95, 1.9), mat(0xf2efe6, 0.8, 0, 2), 0, 0, -0.35 * m);
    add(box(1.4 * m, 1.8 * m, 1 * m), gold, 0, 0, -0.1 * m);
    add(cyl(0.3 * m, 0.4 * m, 0.4 * m, 20), dark, 0, -1.1 * m, -0.1 * m);
    for (const s of [-1, 1]) {
      rod([s * 0.7 * m, 0, 0], [s * 1.6 * m, 0, 0], 0.012, gray);
      cells(1.5 * m, 1.65 * m, s * 2.3 * m, 0, 0);
    }
    rod([0, 0, -0.6 * m], [0, 0, -4.2 * m], 0.007, gray);
  },
  // two wings of 8.3 by 2.3 m, 19.7 m from tip to tip
  dawn({ add, box, cyl, dish, flat, cells, gray, gold }) {
    const m = 0.1015;
    add(box(1.3 * m, 1.7 * m, 1.6 * m), gold);
    dish(0.75 * m, 0.25 * m, 0.85 * m);
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) cells(1.58 * m, 2.3 * m, s * (2.35 + i * 1.66) * m, 0, 0);
    for (const x of [-0.4, 0, 0.4]) flat(add(cyl(0.18 * m, 0.14 * m, 0.2 * m), gray, x * m, 0, -0.9 * m));
  },
  // body 2.8 by 2.1 by 2 m, two wings of 14 m, dish 2.2 m
  rosetta({ add, box, rod, dish, cells, gray, dark, gold }) {
    const m = 0.0625;
    add(box(2 * m, 2.8 * m, 2.1 * m), dark);
    add(box(1 * m, 1 * m, 0.7 * m), gold, 0, -0.4 * m, -1.35 * m);
    dish(1.1 * m, 0.3 * m, 1.3 * m);
    for (const s of [-1, 1]) {
      rod([s * m, 0, 0], [s * 2.1 * m, 0, 0], 0.006, gray);
      for (let i = 0; i < 5; i++) cells(2.64 * m, 2.25 * m, s * (3.4 + i * 2.74) * m, 0, 0);
    }
  },
  // shield 2.3 m across and 11 cm thick, body 1 m, 3 m tall
  parker({ add, box, cyl, rod, flat, white, cells, gray, gold, dark }) {
    const m = 0.62;
    flat(add(cyl(1.15 * m, 1.15 * m, 0.115 * m, 6), white, 0, 0, 1.4 * m));
    flat(add(cyl(1.12 * m, 1.12 * m, 0.02 * m, 6), dark, 0, 0, 1.33 * m));
    for (let i = 0; i < 6; i++) {
      const c = Math.cos((i * Math.PI) / 3),
        s = Math.sin((i * Math.PI) / 3);
      rod([c * 0.75 * m, s * 0.75 * m, 1.3 * m], [c * 0.5 * m, s * 0.5 * m, 0.7 * m], 0.012, gray);
    }
    flat(add(cyl(0.62 * m, 0.55 * m, 0.25 * m, 24), dark, 0, 0, 0.75 * m)); // its radiators
    flat(add(cyl(0.5 * m, 0.5 * m, 1.3 * m, 6), gold, 0, 0, -0.05 * m));
    for (const s of [-1, 1]) {
      const wing = cells(0.69 * m, 1.12 * m, 0, s * 0.95 * m, -0.1 * m);
      wing.rotation.x = s * 1.05; // folded back into the shade
    }
    for (const [x, y] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ])
      rod([x * 0.75 * m, y * 0.75 * m, 1.2 * m], [x * 1.9 * m, y * 1.9 * m, 1.05 * m], 0.008, gray);
    rod([0, 0, -0.7 * m], [0, 0, -2.2 * m], 0.01, gray);
    add(box(0.2 * m, 0.3 * m, 0.3 * m), gray, 0.55 * m, 0, 0.1 * m);
  },
  // The stack as it flew to Mercury. The part with the engines and its two wings of 14 m, and Japan's orbiter
  // inside its shield, disappear on the days they were let go.
  bepicolombo({ add, box, cyl, rod, dish, flat, until, white, cells, gray, gold }) {
    const m = 0.065;
    add(box(2.4 * m, 2.2 * m, 1.7 * m), white);
    dish(0.5 * m, 0.15 * m, 1 * m).position.x = 0;
    rod([0, 1.1 * m, 0], [0, 2 * m, 0], 0.006, gray);
    for (let i = 0; i < 3; i++) cells(1.7 * m, 2.4 * m, 0, (3.2 + i * 2.45) * m, 0);
    until('2026-12-09T22:47', () => {
      flat(add(cyl(1.6 * m, 1.1 * m, 1.8 * m, 24, 1, true), white, 0, 0, 1.75 * m));
      flat(add(cyl(0.9 * m, 0.9 * m, 0.9 * m, 8), gold, 0, 0, 1.6 * m));
    });
    until('2026-09-03T00:00', () => {
      add(box(2.6 * m, 2.6 * m, 2.2 * m), gold, 0, 0, -2 * m);
      for (const [x, y] of [
        [-0.6, -0.6],
        [0.6, -0.6],
        [-0.6, 0.6],
        [0.6, 0.6],
      ])
        flat(add(cyl(0.3 * m, 0.24 * m, 0.4 * m), gray, x * m, y * m, -3.3 * m));
      for (const s of [-1, 1]) for (let i = 0; i < 5; i++) cells(2.6 * m, 1.8 * m, s * (3 + i * 2.72) * m, 0, -2 * m);
    });
  },
  // ten panels in two crosses, 27 m from tip to tip, dish 2.5 m, a 16 m antenna for the ice radar
  juice({ add, box, cyl, rod, dish, flat, cells, gray, gold, dark }) {
    const m = 0.074;
    add(box(2.4 * m, 4 * m, 2.6 * m), dark);
    dish(1.25 * m, 0.35 * m, 1.35 * m);
    flat(add(cyl(0.3 * m, 0.5 * m, 0.6 * m), gold, 0, 0, -1.6 * m));
    crosses(cells, 13.4 * m, 3.5 * m, 2.45 * m);
    rod([-8 * m, 2.1 * m, -1.2 * m], [8 * m, 2.1 * m, -1.2 * m], 0.005, gray);
    rod([0, -2 * m, 0], [0, -10.6 * m, -2 * m], 0.005, gray);
  },
  // two wings of 14.2 by 4.1 m, 30.5 m from tip to tip, dish 3 m
  clipper({ add, box, cyl, rod, dish, flat, cells, gray, gold, white }) {
    const m = 0.0655;
    add(box(2.6 * m, 4.7 * m, 2.6 * m), gold);
    flat(add(cyl(0.9 * m, 0.9 * m, 0.4 * m, 24), white, 0, 0, -1.5 * m));
    dish(1.5 * m, 0.45 * m, 1.35 * m);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) cells(2.72 * m, 4.1 * m, s * (2.4 + i * 2.84) * m, 0, 0);
      rod([s * 6 * m, -8.8 * m, -0.4 * m], [s * 6 * m, 8.8 * m, -0.4 * m], 0.004, gray); // radar
      for (const x of [4.5, 11]) rod([s * x * m, 0, 0], [s * x * m, 0, -1.4 * m], 0.004, gray);
    }
  },
  // two round panels 7.3 m across, dish 2 m
  lucy({ add, box, cyl, rod, dish, flat, mat, gray, gold }) {
    const m = 0.13,
      blue = mat(CELLS, 0.35, 0.3);
    add(box(1.6 * m, 2 * m, 1.4 * m), gold);
    dish(1 * m, 0.3 * m, 0.75 * m);
    for (const s of [-1, 1]) {
      rod([s * 0.8 * m, 0, 0], [s * 1.1 * m, 0, 0], 0.012, gray);
      flat(add(cyl(3.65 * m, 3.65 * m, 0.05 * m, 10), blue, s * 4.6 * m, 0, 0));
      for (let i = 0; i < 5; i++) {
        const c = 3.6 * m * Math.cos((i * Math.PI) / 5),
          y = 3.6 * m * Math.sin((i * Math.PI) / 5);
        rod([s * 4.6 * m - c, -y, 0.03 * m], [s * 4.6 * m + c, y, 0.03 * m], 0.004, gray);
      }
    }
  },
  // ten panels in two crosses, 24.8 by 7.3 m, dish 2 m
  psyche({ add, box, cyl, rod, dish, flat, cells, gray, gold, dark }) {
    const m = 0.08;
    add(box(2.2 * m, 3.1 * m, 2.4 * m), dark);
    dish(1 * m, 0.3 * m, 1.25 * m);
    crosses(cells, 12.4 * m, 3 * m, 2.35 * m);
    rod([0, 1.5 * m, 0], [0, 3.6 * m, -0.6 * m], 0.006, gray);
    for (const x of [-0.6, 0.6]) flat(add(cyl(0.2 * m, 0.16 * m, 0.25 * m), gold, x * m, -0.9 * m, -1.35 * m));
    add(box(0.5 * m, 0.4 * m, 0.4 * m), gray, 0.8 * m, 1.6 * m, 0.4 * m);
  },
};
// Three panels in a row on each side, and one more above and below the middle one.
function crosses(cells, tip, long, wide) {
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) cells(long * 0.97, wide * 0.97, s * (tip - long * (i + 0.5)), 0, 0);
    for (const y of [-1, 1]) cells(long * 0.97, wide * 0.97, s * (tip - long * 1.5), y * wide, 0);
  }
}
