/* =====================================================================
   DRAWING THE PIECES of a patch of rings, in a small scene of its own with the camera in the middle. Lengths in meters:
   x away from Saturn, y ahead, z north. The patch repeats on all sides.
   ===================================================================== */
import * as THREE from 'three';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { HEAVY, LIGHT, PLACES, countIn, depthIn } from '../astro/ring-patch.js';
import { START, levelStart } from '../astro/ringlight.js';
import { clamp } from '../core/constants.js';
import { loadJSON } from '../core/files.js';
import { touch } from '../core/layout.js';
import { DOTS_FS, DOTS_VS, GRAINS_VS, PIECE_FS, PIECE_VS, SHADOW_FS, SHADOW_VS } from '../render/dive-shaders.js';
import { TEX } from '../render/maps.js';
import { camera, composer, renderer } from '../render/renderer.js';
import { NEAR_SHEET_VS } from '../render/shaders.js';
import { Motion } from './motion.js';
import { pieceShapes, roughness } from './shapes.js';

const small = touch(),
  FAR = small ? 450 : 750, // no pieces beyond, only the sheet
  LIGHT_FAR = small ? 120 : 220,
  TILE = 40, // the grains repeat after so many meters
  FINEST = 0.05, // radius of the smallest grains drawn
  SHADOW = small ? 1024 : 2048,
  LEVELS = [
    [small ? 160 : 260, 5, 6], // from this radius in pixels on: this much detail, for so many pieces of each shape
    [80, 4, 24],
    [28, 3, 90],
    [0, 2, 400],
  ],
  SHAPES = 5;
export const SHEET_END = 50000; // up to here the sheet is drawn in this scene

let shapes = null,
  rough = null,
  pass = null;
export const near = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(60, 1, 0.15, 2 * SHEET_END) };
const wrap = (v, L) => v - L * Math.round(v / L);

export async function buildPieces(id) {
  const stored = (await loadJSON('ring-patches.json'))[id],
    P = PLACES[id],
    motion = new Motion(P, stored),
    { s, from, to } = motion,
    { n, heavy, L } = s,
    root = new THREE.Group();
  shapes ||= Array.from({ length: SHAPES }, (_, i) =>
    pieceShapes(
      1000 + 77 * i,
      LEVELS.map((l) => l[1]),
    ),
  );

  rough ||= roughness();

  // The color of the ring there, averaged over 64 km.
  const texel = 4 * (levelStart(6) + ((P.km - START) >> 6)),
    ice = [0, 1, 2].map((c) => TEX.ringProfile.image.data[texel + c] / 255);
  const shadowMap = new THREE.WebGLRenderTarget(SHADOW, SHADOW, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthTexture: new THREE.DepthTexture(SHADOW, SHADOW, THREE.UnsignedIntType),
  });
  const light = {
      uSun: { value: new THREE.Vector3(0, 0, 1) },
      uShine: { value: 1 },
      uIce: { value: new THREE.Vector3(...ice) },
      uSaturn: { value: new THREE.Vector3() },
      uAbove: { value: 0 },
      uLayer: { value: new THREE.Vector3(stored.depth, stored.depth - depthIn(P, stored.depth, LIGHT, P.most), 4) },
      uShadow: { value: shadowMap.depthTexture },
      uToShadow: { value: [new THREE.Matrix4(), new THREE.Matrix4()] },
      uRough: { value: rough },
      uPx: { value: 1000 },
      uBack: { value: new THREE.Matrix3() },
    },
    glide = { uMix: { value: 0 } },
    meshFrom = { value: 12 };
  let zz = 0,
    m = 0;
  for (let i = 0; i < heavy; i++) ((zz += s.m[i] * s.z[i] ** 2), (m += s.m[i]));
  light.uLayer.value.z = Math.sqrt(zz / m);

  // ---------- Dots: the simulated pieces and their copies ----------
  const A = {
    aFrom: new THREE.BufferAttribute(from, 4).setUsage(THREE.DynamicDrawUsage),
    aTo: new THREE.BufferAttribute(to, 3).setUsage(THREE.DynamicDrawUsage),
  };
  function copies(most, start, count) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', A.aTo); // three.js counts the points by it
    for (const key in A) g.setAttribute(key, A[key]);
    g.setAttribute(
      'aCopy',
      new THREE.InstancedBufferAttribute(new Float32Array(3 * most), 3).setUsage(THREE.DynamicDrawUsage),
    );
    g.setDrawRange(start, count);
    g.instanceCount = 0;
    return g;
  }
  const add = (geometry, vertexShader, fragmentShader, uniforms, parent = root) => {
    const o = new THREE.Points(geometry, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms }));
    o.frustumCulled = false;
    parent.add(o);
    return o;
  };
  const many = (far) => Math.ceil((2 * far) / L + 2) ** 2,
    big = add(copies(many(FAR), 0, heavy), DOTS_VS, DOTS_FS, {
      ...light,
      ...glide,
      uMesh: meshFrom,
      uFar: { value: FAR },
    }),
    lesser = add(copies(many(LIGHT_FAR), heavy, n - heavy), DOTS_VS, DOTS_FS, {
      ...light,
      ...glide,
      uMesh: meshFrom,
      uFar: { value: LIGHT_FAR },
    });

  // ---------- Grains ----------
  const grains = Math.round(TILE * TILE * countIn(P, stored.depth, FINEST, LIGHT)),
    dust = new THREE.InstancedBufferGeometry(),
    place = new Float32Array(4 * grains),
    phase = new Float32Array(2 * grains),
    p = 1 - P.q;
  for (let i = 0; i < grains; i++) {
    const u = Math.random(),
      a = 2 * Math.PI * Math.random();
    place[4 * i] = TILE * (Math.random() - 0.5);
    place[4 * i + 1] = TILE * (Math.random() - 0.5);
    // Together a bell curve as wide as that of the large pieces: the height of each swing is spread like this.
    place[4 * i + 2] = light.uLayer.value.z * Math.sqrt(-2 * Math.log(1 - Math.random()));
    place[4 * i + 3] = (FINEST ** p + u * (LIGHT ** p - FINEST ** p)) ** (1 / p);
    phase.set([Math.cos(a), Math.sin(a)], 2 * i);
  }
  dust.setAttribute('position', new THREE.BufferAttribute(place, 4));
  dust.setAttribute('aGrain', dust.attributes.position);
  dust.setAttribute('aPhase', new THREE.BufferAttribute(phase, 2));
  const tiles = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => [x, y]));
  dust.setAttribute('aTile', new THREE.InstancedBufferAttribute(new Float32Array(tiles.flat()), 2));
  dust.instanceCount = tiles.length;
  const eyeAt = { value: new THREE.Vector3() },
    drifted = { value: new THREE.Vector4(TILE, 0, 0, 1) };
  add(dust, GRAINS_VS, DOTS_FS, { ...light, uEye: eyeAt, uDrift: drifted });

  // ---------- Meshes: pieces close by ----------
  const turns = new Float32Array(4 * n);
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [Math.random(), 2 * Math.PI * Math.random(), 2 * Math.PI * Math.random()];
    turns.set(
      [
        Math.sqrt(1 - a) * Math.sin(b),
        Math.sqrt(1 - a) * Math.cos(b),
        Math.sqrt(a) * Math.sin(c),
        Math.sqrt(a) * Math.cos(c),
      ],
      4 * i,
    );
  }
  const pieceMaterial = new THREE.ShaderMaterial({ vertexShader: PIECE_VS, fragmentShader: PIECE_FS, uniforms: light }),
    pools = LEVELS.map(([from, , most], level) => ({
      from,
      most,
      of: shapes.map((s) => {
        const g = new THREE.InstancedBufferGeometry();
        g.index = s[level].index;
        g.attributes = { ...s[level].attributes };
        for (const key of ['aPlace', 'aTurn'])
          g.setAttribute(
            key,
            new THREE.InstancedBufferAttribute(new Float32Array(4 * most), 4).setUsage(THREE.DynamicDrawUsage),
          );
        g.instanceCount = 0;
        const mesh = new THREE.Mesh(g, pieceMaterial);
        mesh.renderOrder = level - 10; // the nearest first: what they hide costs nothing
        mesh.frustumCulled = false;
        root.add(mesh);
        return g;
      }),
    }));

  // ---------- The sheet beyond ----------
  const sheetUniforms = {
    ...THREE.UniformsUtils.clone({
      uLeft: {
        value: new THREE.Vector4(60, 0.6 * FAR, 1 - depthIn(P, stored.depth, HEAVY, P.most) / stored.depth, FAR),
      },
      uEnd: { value: SHEET_END },
      uSpotRel: { value: new THREE.Vector3() },
      uSpotOut: { value: new THREE.Vector3() },
      uSpotAhead: { value: new THREE.Vector3() },
      uUnit: { value: 1e-7 },
      uKm: { value: P.km },
      uAbove: { value: 1 },
    }),
  };
  let sheet = null;
  // It shares color, sunlight and shadows with the usual rings.
  function withRings(rings) {
    const u = rings.material.uniforms;
    sheet = new THREE.Mesh(
      new THREE.CircleGeometry(SHEET_END * 1.12, 96),
      new THREE.ShaderMaterial({
        vertexShader: NEAR_SHEET_VS,
        fragmentShader: rings.material.fragmentShader,
        defines: { ...rings.material.defines, NEAR_SHEET: '' },
        uniforms: { ...u, ...sheetUniforms },
        side: THREE.DoubleSide,
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
      }),
    );
    sheet.frustumCulled = false;
    root.add(sheet);
    near.scene.add(root); // not earlier: another place may still be on screen
  }

  // ---------- Shadows ----------
  const shadowScene = new THREE.Scene(),
    shadowCam = new THREE.Camera(),
    casters = copies(80, 0, n),
    sunView = { value: new THREE.Matrix4() },
    texels = { value: 10 };
  add(casters, SHADOW_VS, SHADOW_FS, { ...glide, uSunView: sunView, uTexels: texels }, shadowScene);
  const _w = new THREE.Vector3(),
    _h = new THREE.Vector3(),
    _m = new THREE.Matrix4(),
    HALF = new THREE.Matrix4().makeScale(0.5, 0.5, 0.5).setPosition(0.5, 0.5, 0.5);
  // Two pictures from the direction of the Sun: one only close by, but sharp, one wider. They are drawn in turns, and in
  // between the older one is moved along with the camera.
  const drawnFor = [null, null],
    aimed = [new THREE.Matrix4(), new THREE.Matrix4()];
  let nextShadow = 0;
  function castShadows(eye, back) {
    const reaches = [small ? 10 : 14, Math.min(500, Math.max(small ? 60 : 110, 1.6 * Math.abs(eye.z)))],
      was = renderer.getRenderTarget();
    for (const i of [0, 1]) {
      if (i === nextShadow || !drawnFor[i] || drawnFor[i].distanceTo(eye) > 5) {
        shadowMap.viewport.set(0, (i * SHADOW) / 2, SHADOW, SHADOW / 2);
        shadowMap.scissor.copy(shadowMap.viewport);
        shadowMap.scissorTest = true;
        aimShadow(reaches[i], i, eye, back);
        renderer.setRenderTarget(shadowMap);
        renderer.clear();
        renderer.render(shadowScene, shadowCam);
        drawnFor[i] = eye.clone();
      }
      _w.copy(eye).sub(drawnFor[i]);
      light.uToShadow.value[i].multiplyMatrices(aimed[i], _m.makeTranslation(_w.x, _w.y, _w.z));
    }
    nextShadow = 1 - nextShadow;
    renderer.setRenderTarget(was);
  }
  function aimShadow(reach, i, eye, back) {
    const sun = light.uSun.value,
      thick = 3.5 * light.uLayer.value.z,
      slant = Math.max(0.05, Math.abs(sun.z)),
      // The near one follows the camera, the wide one lies in the ring.
      middle = i ? 0 : clamp(eye.z, -thick, thick),
      tall = i ? reach * slant + thick : reach * 0.5,
      perMeter = Math.min(SHADOW / (2 * reach), SHADOW / 2 / (2 * tall)),
      ahead = Math.min(500, (2 * thick) / slant) + reach; // casters stand up to so far toward the Sun
    _w.set(sun.y, -sun.x, 0).normalize();
    _h.crossVectors(sun, _w);
    // Rows: across, up, and away from the Sun.
    const a = (2 * perMeter) / SHADOW,
      b = (4 * perMeter) / SHADOW,
      c = 2 / (ahead + reach),
      z = eye.z - middle;
    // prettier-ignore
    sunView.value.set(
      a * _w.x, a * _w.y, a * _w.z, a * _w.z * z,
      b * _h.x, b * _h.y, b * _h.z, b * _h.z * z,
      -c * sun.x, -c * sun.y, -c * sun.z, -c * sun.z * z + 1 - c * reach,
      0, 0, 0, 1,
    );
    aimed[i].multiplyMatrices(HALF, sunView.value);
    texels.value = perMeter;
    const flat = _w.set(sun.x, sun.y, 0).normalize();
    placeCopies(casters, 80, eye, back, ahead + reach, (x, y) => {
      const along = x * flat.x + y * flat.y,
        side = Math.abs(x * flat.y - y * flat.x);
      return along < ahead + 0.75 * L && along > -reach - 0.75 * L && side < reach + 0.75 * L;
    });
  }
  // Which copies of the patch are worth drawing.
  function placeCopies(g, most, eye, back, far, wanted) {
    const at = g.attributes.aCopy,
      K = Math.ceil(far / L);
    let count = 0;
    for (let k = -K; k <= K; k++) {
      const x = k * L - eye.x,
        first = wrap(-k * back - eye.y, L);
      for (let j = -K - 1; j <= K + 1; j++) {
        const y = first + j * L;
        if (count < most && wanted(x, y)) at.setXYZ(count++, x, y, -eye.z);
      }
    }
    g.instanceCount = count;
    at.needsUpdate = true;
  }

  const look = new THREE.Vector3(),
    current = new Float32Array(3 * n);
  // Picks the pieces near enough to show their shape.
  function pick(eye, back, tan) {
    for (const pool of pools) for (const g of pool.of) g.instanceCount = 0;
    const px = light.uPx.value,
      reach = px / meshFrom.value, // times the radius: how far off a piece may be
      K = Math.min(6, Math.ceil((P.most * reach) / L));
    let full = false;
    seen.length = 0;
    for (let k = -K; k <= K; k++)
      for (let j = -K; j <= K; j++) {
        const cx = k * L - eye.x,
          cy = wrap(-k * back - eye.y, L) + j * L,
          gap = Math.max(0, Math.hypot(Math.max(0, Math.abs(cx) - L / 2), Math.max(0, Math.abs(cy) - L / 2)) - 5);
        for (let e = 0; e < n; e++) {
          const i = e < heavy ? e : n - 1 - (e - heavy), // from large to small
            r = s.r[i];
          if (r * reach < gap) break;
          const x = current[3 * i] + cx,
            y = current[3 * i + 1] + cy,
            z = current[3 * i + 2] - eye.z,
            d = Math.sqrt(x * x + y * y + z * z);
          if (d > r * reach) continue;
          const along = x * look.x + y * look.y + z * look.z,
            side = Math.sqrt(Math.max(0, d * d - along * along));
          if (along < -r || side > along * tan + 2.2 * r) continue;
          const size = (r * px) / d;
          let level = 0;
          while (size < pools[level].from) level++;
          let g = pools[level].of[i % SHAPES];
          while (g.instanceCount >= pools[level].most && level < pools.length - 1) g = pools[++level].of[i % SHAPES];
          if (g.instanceCount >= pools[level].most) {
            full = true;
            continue;
          }
          const c = g.instanceCount++;
          g.attributes.aPlace.setXYZW(c, x, y, z, r);
          g.attributes.aTurn.setXYZW(c, turns[4 * i], turns[4 * i + 1], turns[4 * i + 2], turns[4 * i + 3]);
          if (size > 14) seen.push([x, y, z, r]);
        }
      }
    for (const pool of pools)
      for (const g of pool.of)
        if (g.instanceCount) g.attributes.aPlace.needsUpdate = g.attributes.aTurn.needsUpdate = true;
    // Too many at once: from now on only larger ones, until it is calmer.
    meshFrom.value = full ? Math.min(60, meshFrom.value * 1.1) : Math.max(12, meshFrom.value * 0.995);
  }
  const seen = [];

  if (!pass) {
    pass = new RenderPass(near.scene, near.camera);
    pass.clear = false;
    pass.clearDepth = true;
    composer.insertPass(pass, 1);
  }
  return {
    id,
    P,
    motion,
    light,
    ice: new THREE.Vector3(...ice),
    seen,
    sheet: sheetUniforms,
    withRings,
    show(on) {
      pass.enabled = on;
      smoothEdges(on);
    },
    // Pushes a point out of every piece it is in. gap: how close it may come, in meters.
    keepOut(eye, gap) {
      const back = motion.back;
      for (let i = 0; i < n; i++) {
        const k = Math.round((eye.x - current[3 * i]) / L),
          x = eye.x - current[3 * i] - k * L,
          y = wrap(eye.y - current[3 * i + 1] + k * back, L),
          z = eye.z - current[3 * i + 2],
          min = 1.25 * s.r[i] + gap,
          d2 = x * x + y * y + z * z;
        if (d2 >= min * min || d2 === 0) continue;
        const f = min / Math.sqrt(d2) - 1;
        eye.x += x * f;
        eye.y += y * f;
        eye.z += z * f;
      }
    },
    glide() {
      if (motion.fresh) A.aFrom.needsUpdate = A.aTo.needsUpdate = true;
      motion.fresh = false;
      const e = (glide.uMix.value = motion.mix);
      for (let i = 0; i < n; i++)
        for (let c = 0; c < 3; c++) current[3 * i + c] = from[4 * i + c] + e * (to[3 * i + c] - from[4 * i + c]);
    },
    // eye: place in the patch; turn: from the camera to the ring's own directions
    update(eye, turn) {
      const back = motion.back,
        cam = near.camera,
        a = (s.W * motion.now) % (2 * Math.PI);
      cam.quaternion.copy(turn);
      cam.fov = camera.fov;
      cam.aspect = camera.aspect;
      cam.view = camera.view;
      cam.updateProjectionMatrix();
      look.set(0, 0, -1).applyQuaternion(turn);
      light.uBack.value.setFromMatrix4(_m.makeRotationFromQuaternion(turn));
      light.uAbove.value = eye.z;
      eyeAt.value.copy(eye);
      drifted.value.set(TILE, 1.5 * s.W * motion.now, Math.sin(a), Math.cos(a));
      const half = Math.tan((cam.fov * Math.PI) / 360),
        height = renderer.getDrawingBufferSize(size2).y,
        tan = half * Math.hypot(1, cam.aspect);
      light.uPx.value = height / 2 / half;
      const inView = (far) => (x, y) => {
        const d = Math.hypot(x, y);
        if (d > far + 0.71 * L) return false;
        if (d < 1.5 * L) return true;
        const along = x * look.x + y * look.y - eye.z * look.z;
        return Math.sqrt(Math.max(0, d * d + eye.z ** 2 - along * along)) < along * tan + 0.75 * L * (1 + tan);
      };
      placeCopies(big.geometry, many(FAR), eye, back, FAR, inView(FAR));
      placeCopies(lesser.geometry, many(LIGHT_FAR), eye, back, LIGHT_FAR, inView(LIGHT_FAR));
      pick(eye, back, tan);
      castShadows(eye, back);
    },
    count: () => ({
      dots: big.geometry.instanceCount * heavy + lesser.geometry.instanceCount * (n - heavy) + tiles.length * grains,
      meshes: pools.map((q) => q.of.reduce((t, g) => t + g.instanceCount, 0)),
      from: meshFrom.value,
    }),
    dispose() {
      pass.enabled = false;
      smoothEdges(false);
      root.removeFromParent();
      root.traverse((o) => {
        if (!o.geometry) return;
        o.geometry.dispose();
        o.material.dispose();
      });
      casters.dispose();
      shadowScene.children[0].material.dispose();
      shadowMap.depthTexture.dispose();
      shadowMap.dispose();
    },
  };
}
const size2 = new THREE.Vector2();
// So many edges flicker. Screens with fine pixels need this less, and phones can not spare the memory.
function smoothEdges(on) {
  const want = on && !small ? 4 : 0;
  for (const target of [composer.renderTarget1, composer.renderTarget2]) {
    if (target.samples === want) continue;
    target.samples = want;
    target.dispose(); // made again at the next picture
  }
}
