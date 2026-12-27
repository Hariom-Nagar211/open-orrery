/* =====================================================================
   SHAPES OF RING PIECES. Nobody has ever seen one: this is a drawing. What is known is that they are nearly pure ice, and
   light for their size, so loosely packed. Here each is a pile of smaller lumps, pressed together.
   ===================================================================== */
import * as THREE from 'three';

function ball(levels) {
  const t = (1 + Math.sqrt(5)) / 2,
    at = [],
    known = new Map();
  let faces = [];
  const add = (x, y, z) => {
    const l = Math.hypot(x, y, z);
    return at.push([x / l, y / l, z / l]) - 1;
  };
  for (const [a, b] of [
    [-1, t],
    [1, t],
    [-1, -t],
    [1, -t],
  ])
    add(a, b, 0);
  for (const [a, b] of [
    [-1, t],
    [1, t],
    [-1, -t],
    [1, -t],
  ])
    add(0, a, b);
  for (const [a, b] of [
    [t, -1],
    [t, 1],
    [-t, -1],
    [-t, 1],
  ])
    add(a, 0, b);
  // prettier-ignore
  faces = [[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
           [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
  const middle = (a, b) => {
    const key = a < b ? a * 1e6 + b : b * 1e6 + a;
    if (!known.has(key)) known.set(key, add(...at[a].map((x, i) => x + at[b][i])));
    return known.get(key);
  };
  for (let k = 0; k < levels; k++)
    faces = faces.flatMap(([a, b, c]) => {
      const d = middle(a, b),
        e = middle(b, c),
        f = middle(c, a);
      return [
        [a, d, f],
        [b, e, d],
        [c, f, e],
        [d, e, f],
      ];
    });
  return { at, faces };
}

// Smooth random lumps, 16 across, as a block that repeats on all sides: slopes in red, green and blue, height in alpha.
export function roughness() {
  const N = 64,
    lattice = 16,
    data = new Uint8Array(4 * N ** 3),
    high = new Float32Array(N ** 3),
    corner = Float32Array.from({ length: lattice ** 3 }, () => Math.random() * 2 - 1),
    at = (x, y, z) => corner[((z % lattice) * lattice + (y % lattice)) * lattice + (x % lattice)],
    ease = (f) => f * f * f * (f * (6 * f - 15) + 10),
    mix = (a, b, f) => a + (b - a) * f,
    put = (v) => Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1, v)));
  const each = (f) => {
    for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i++) f(x, y, z, i);
  };
  each((x, y, z, i) => {
    const [X, Y, Z] = [x, y, z].map((v) => (v * lattice) / N),
      [a, b, c] = [X, Y, Z].map(Math.floor),
      [u, v, w] = [ease(X - a), ease(Y - b), ease(Z - c)],
      row = (dy, dz) => mix(at(a, b + dy, c + dz), at(a + 1, b + dy, c + dz), u);
    high[i] = mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w);
  });
  const near = (x, y, z) => high[((((z + N) % N) * N + ((y + N) % N)) * N + ((x + N) % N)) | 0],
    per = lattice / N; // lumps per step
  each((x, y, z, i) => {
    // Slopes up to 2.4 per lump fit into a byte.
    data[4 * i] = put((near(x + 1, y, z) - near(x - 1, y, z)) / (2 * per) / 2.4);
    data[4 * i + 1] = put((near(x, y + 1, z) - near(x, y - 1, z)) / (2 * per) / 2.4);
    data[4 * i + 2] = put((near(x, y, z + 1) - near(x, y, z - 1)) / (2 * per) / 2.4);
    data[4 * i + 3] = put(high[i]);
  });
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// One shape with several amounts of detail, from fine to coarse, each as large as a ball of radius 1.
export function pieceShapes(seed, levels) {
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 9; i++) random();
  const lumps = Array.from({ length: 16 }, () => {
      const z = 2 * random() - 1,
        a = 2 * Math.PI * random(),
        far = 0.5 + 0.24 * random(),
        c = Math.sqrt(1 - z * z) * far;
      return [c * Math.cos(a), c * Math.sin(a), z * far, 0.36 + 0.22 * random()];
    }),
    wide = [1 + 0.22 * random(), 1, 1 - 0.16 * random()],
    waves = Array.from({ length: 5 }, (_, i) => [3 + 2 * i, random() * 6, random() * 6, random() * 6]);
  const reach = ([x, y, z]) => {
    let far = 0.8;
    for (const [a, b, c, r] of lumps) {
      const along = a * x + b * y + c * z,
        under = r * r - (a * a + b * b + c * c) + along * along;
      if (under > 0) {
        const d = along + Math.sqrt(under), // softly the larger of the two
          h = Math.max(0, 1 - Math.abs(d - far) / 0.09);
        far = Math.max(d, far) + h * h * 0.0225;
      }
    }
    for (const [f, a, b, c] of waves)
      far += (0.035 / f) * 3 * Math.sin(f * x + a) * Math.sin(f * y + b) * Math.sin(f * z + c);
    return far;
  };
  let size = 0;
  return levels.map((level) => {
    const { at, faces } = ball(level),
      far = at.map(reach);
    size ||= Math.cbrt(far.reduce((s, r) => s + r ** 3, 0) / far.length);
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        at.flatMap((p, i) => p.map((x, c) => (x * far[i] * wide[c]) / size)),
        3,
      ),
    );
    g.setIndex(faces.flat());
    g.computeVertexNormals();
    return g;
  });
}
