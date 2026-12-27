/* =====================================================================
   THE GROUND APOLLO 11 FLEW OVER: one round net of triangles under the eye, which takes its heights from the sheets of
   astro/sheets.js wherever it is. It offers the same as the ground of the other stops (stand/scenery.js).
   ===================================================================== */
import * as THREE from 'three';
import { ENGINE_OFF, STEP_OUT, descent, secondsAt } from '../astro/descent.js';
import { SHEETS, readSheets, sunlit } from '../astro/sheets.js';
import { DEG, smooth } from '../core/constants.js';
import { loadGround, loadJSON } from '../core/files.js';
import { LAND_FS, LAND_VS } from '../render/land-shaders.js';
import { SAVE_MEMORY } from '../render/maps.js';
import { nightSky } from '../stand/scenery.js';

const half = THREE.DataUtils.toHalfFloat,
  REACH = 120000, // meters: beyond the horizon as seen from 900 m
  SPOKES = SAVE_MEMORY ? 720 : 1440,
  RINGS = SAVE_MEMORY ? 260 : 480,
  MOON = 1735473;

// Every second value both ways, for phones.
function fewer(h, S) {
  const n = S.n / 2,
    m = S.m / 2;
  return {
    h: Float32Array.from({ length: n * m }, (_, q) => h[2 * Math.floor(q / n) * S.n + 2 * (q % n)]),
    S: { ...S, n, m, step: 2 * S.step },
  };
}
function sheetTexture(data, S, format, type, wrap) {
  const t = new THREE.DataTexture(data, S.n, S.m, format, type);
  t.wrapS = t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.unpackAlignment = 1;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
const heightTexture = (h, S, wrap) =>
  sheetTexture(Uint16Array.from(h, half), S, THREE.RedFormat, THREE.HalfFloatType, wrap);
// How steeply the ground rises toward the east and the north.
function slopeTexture(h, S, wrap) {
  const { n, m, step } = S,
    out = new Uint16Array(2 * n * m),
    at = wrap ? (i, k) => (i + k) % k : (i, k) => Math.max(0, Math.min(k - 1, i));
  for (let j = 0; j < m; j++) {
    const up = at(j - 1, m) * n,
      down = at(j + 1, m) * n;
    for (let i = 0; i < n; i++) {
      const q = 2 * (j * n + i);
      out[q] = half((h[j * n + at(i + 1, n)] - h[j * n + at(i - 1, n)]) / (2 * step));
      out[q + 1] = half((h[up + i] - h[down + i]) / (2 * step));
    }
  }
  return sheetTexture(out, S, THREE.RGFormat, THREE.HalfFloatType, wrap);
}
// The corner of the first value and the size, so that a value lies in the middle of its pixel.
const spread = (S) => new THREE.Vector4(S.west - S.step / 2, S.north + S.step / 2, S.n * S.step, S.m * S.step);

function net() {
  const at = new Float32Array(3 * ((SPOKES + 1) * RINGS + SPOKES)),
    index = new Uint32Array(6 * SPOKES * (RINGS - 1) + 3 * SPOKES);
  let k = 0;
  for (let j = 0; j < RINGS; j++)
    for (let i = 0; i <= SPOKES; i++, k += 3) at.set([(i / SPOKES) * 2 * Math.PI, j / (RINGS - 1), 0], k);
  for (let i = 0; i < SPOKES; i++, k += 3) at.set([0, -1, 0], k); // right under the eye
  k = 0;
  // From far to near: nearer land covers what is behind it.
  for (let j = RINGS - 2; j >= 0; j--)
    for (let i = 0; i < SPOKES; i++, k += 6) {
      const a = j * (SPOKES + 1) + i,
        b = a + SPOKES + 1;
      index.set([b, b + 1, a, a, b + 1, a + 1], k);
    }
  for (let i = 0; i < SPOKES; i++, k += 3) index.set([i, i + 1, (SPOKES + 1) * RINGS + i], k);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

export async function buildLand(stop) {
  const [{ heights: packed, picture }, path] = await Promise.all([
      loadGround(stop.id),
      loadJSON('apollo11-descent.json'),
    ]),
    [heights, image] = await Promise.all([readSheets(packed), createImageBitmap(picture)]),
    sheets = Object.fromEntries(
      Object.entries(SHEETS).map(([k, S]) => [
        k,
        SAVE_MEMORY && k === 'mid' ? fewer(heights[k], S) : { h: heights[k], S },
      ]),
    ),
    shaded = ['near', 'mid', 'tile'],
    tone = new THREE.Texture(image);
  tone.flipY = false;
  tone.minFilter = THREE.LinearMipmapLinearFilter;
  tone.needsUpdate = true;
  const uniforms = {
    uTone: { value: tone },
    uTile: { value: SHEETS.tile.n * SHEETS.tile.step },
    uEye: { value: new THREE.Vector3() },
    uFirst: { value: 1 },
    uGrow: { value: 1 },
    uApart: { value: (2 * Math.PI) / SPOKES },
    uFine: { value: 1 },
    uCraft: { value: new THREE.Vector4() },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uSunLight: { value: new THREE.Color() },
    uFill: { value: new THREE.Color() },
    uSoil: { value: new THREE.Color(0.125, 0.115, 0.1) },
    uLamp: { value: new THREE.Vector3(0, 1, 0) },
    uLampLight: { value: new THREE.Color() },
  };
  for (const [k, { h, S }] of Object.entries(sheets)) {
    const name = `u${k[0].toUpperCase()}${k.slice(1)}`,
      wrap = k === 'tile';
    if (!wrap) uniforms[`${name}At`] = { value: spread(S) };
    uniforms[`${name}H`] = { value: heightTexture(h, S, wrap) };
    uniforms[`${name}S`] = { value: slopeTexture(h, S, wrap) };
    if (shaded.includes(k))
      uniforms[`${name}L`] = {
        value: sheetTexture(new Uint8Array(S.n * S.m).fill(255), S, THREE.RedFormat, THREE.UnsignedByteType, wrap),
      };
  }
  const root = new THREE.Group(),
    land = new THREE.Group(), // turned so that x is east, y up, z south
    ground = new THREE.Mesh(
      net(),
      new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        transparent: true, // drawn after the sky
        toneMapped: false,
        side: THREE.DoubleSide,
        blending: THREE.NoBlending,
        vertexShader: LAND_VS,
        fragmentShader: LAND_FS,
        uniforms,
      }),
    );
  ground.renderOrder = 40;
  ground.frustumCulled = false;
  land.add(ground);
  root.add(land);
  const { stars, planets, wander } = nightSky(stop, root),
    at = descent(path);
  let dip = 0,
    shadeFor = null,
    shadeWhen = 0;
  return {
    stop,
    root,
    stars,
    planets,
    wander,
    // The land is a plain: its edge lies as low as the height of the eye makes it.
    skyline: new Float32Array(2048),
    behind: (alt) => alt < dip,
    // Where the lander is at this time. The net follows.
    fly(days) {
      const p = at(secondsAt(days)),
        first = Math.max(0.25, 0.12 * p.eye);
      dip = -Math.acos(MOON / (MOON + p.eye)) / DEG;
      uniforms.uEye.value.set(p.east, p.eye, 0);
      uniforms.uFirst.value = first;
      uniforms.uGrow.value = Math.log(REACH / first);
      // Dust was first seen at 102:44:35, 33 m up (NASA SP-4029), and stopped with the engine: no air holds it.
      uniforms.uCraft.value.set(
        p.t < STEP_OUT[0] ? 1 : 0,
        p.height,
        smooth(75, 125, p.t) * (1 - smooth(ENGINE_OFF, ENGINE_OFF + 1.6, p.t)),
        p.t,
      );
      return p;
    },
    turn(north, east, up) {
      land.matrixAutoUpdate = false;
      land.matrix.makeBasis(east, up, north.clone().negate());
    },
    light({ s, alt, wide, share, lamp, lampLight }) {
      uniforms.uSun.value.copy(s);
      const now = performance.now();
      // The shadows move slowly. When time runs fast they are worked out again a few times a second.
      if (!shadeFor || (shadeFor.angleTo(s) > (0.05 + 0.02 * Math.abs(alt)) * DEG && now - shadeWhen > 500)) {
        shadeFor = s.clone();
        shadeWhen = now;
        const az = Math.atan2(s.x, s.z) / DEG;
        for (const k of shaded) {
          const t = uniforms[`u${k[0].toUpperCase()}${k.slice(1)}L`].value,
            { h, S } = sheets[k];
          t.image.data.set(sunlit(h, S, alt, az, wide / DEG, k === 'tile'));
          t.needsUpdate = true;
        }
      }
      // Light from the Sun; during an eclipse only the red ring of Earth's air is left. The eye gets used to the dark.
      const open = 1 - share;
      uniforms.uSunLight.value.setRGB(open + 0.02, open + 0.006, open + 0.0025).multiplyScalar(alt > -0.3 ? 2.6 : 0);
      uniforms.uFill.value.setScalar(alt > -1 ? 0.03 * open + 0.004 : 0.05);
      uniforms.uLamp.value.copy(lamp);
      uniforms.uLampLight.value.setRGB(0.8, 0.92, 1.15).multiplyScalar(alt > -1 ? 0 : lampLight * 0.9);
    },
    dispose() {
      for (const o of [ground, stars, planets]) {
        if (o !== stars) o.geometry.dispose();
        o.material.dispose();
      }
      for (const u of Object.values(uniforms)) if (u.value?.isTexture) u.value.dispose();
      image.close();
      root.removeFromParent();
    },
  };
}
