/* =====================================================================
   PER-FRAME UPDATE
   ===================================================================== */
import * as THREE from 'three';
import {
  bodyKm,
  heliocentric,
  lunarOrientation,
  moonAxes,
  moonVector,
  poleAt,
  spinAngle,
  toTDB,
} from '../astro/orbits.js';
import {
  AU_KM,
  AU_TRUE,
  CHARON_MASS_FRACTION,
  COMP_K,
  C_KM_S,
  DEG,
  KM_TRUE,
  MOON_MASS_FRACTION,
  R_SUN_KM,
  TAU,
  eclToThree,
  geo,
  smooth,
} from '../core/constants.js';
import { app, bodies, byId, state } from '../core/state.js';
import { MOON_DEFS, PLANET_DEFS } from '../data/bodies.js';
import { inSky } from '../ground/state.js';
import { liftBodies } from '../ground/view.js';
import { axesFrame, poleFrame } from '../render/frames.js';
import { LOOKS, topOf } from '../render/looks.js';
import { bloom, camera, renderer } from '../render/renderer.js';
import { turnRings } from '../render/rings.js';
import { sunEye, updateSpots } from '../render/sun.js';
import { updateMagnet } from '../sun/magnet.js';
import { updateAsteroids } from '../scene/asteroid.js';
import { updateBelts } from '../scene/belts.js';
import { rebuildMoonOrbit, rebuildPlanetOrbit } from '../scene/bodies.js';
import { updateCrafts, updateTrails } from '../scene/spacecraft.js';
import { sky } from '../scene/stars.js';
import { pixelRadius } from './labels.js';
import { lightDelay } from './telescope.js';

export const _v = new THREE.Vector3(),
  _v2 = new THREE.Vector3(),
  _q = new THREE.Quaternion();

export function displayRadius(b) {
  return geo(b.rC, b.rT, state.scaleT);
}
export function planetDistScale(a) {
  return geo(COMP_K / Math.sqrt(a), AU_TRUE, state.scaleT);
}
function moonDistance(m, aKm) {
  const p = m.parentBody;
  const dC = p.rC * (1.8 + 0.9 * Math.log(m.a / p.radius)) * (aKm / m.a);
  return geo(dC, aKm * KM_TRUE, state.scaleT);
}
// Turns a body to the side it showed at time d (TDB).
export function turnBody(b, d) {
  if (b.kind !== 'moon') {
    // Earth's spin follows UT, not TDB.
    b.mesh.rotation.y = spinAngle(b.pole, b.pole.ut ? state.days + d - toTDB(state.days) : d);
    // The clouds of Venus race around in four days, the ground below takes eight months.
    if (b.id === 'venus') b.mat.uniforms.uDrift.value = state.show.clouds ? ((d / 4) % 1) + b.mesh.rotation.y / TAU : 0;
  } else if (b.id === 'moon') {
    const o = lunarOrientation(d); // with its real librations
    b.group.quaternion.copy(poleFrame(o[0], o[1]).quat);
    b.mesh.rotation.y = (o[2] % 360) * DEG;
  } else {
    const { N, X } = moonAxes(b.id, d);
    axesFrame(X, N, b.group.quaternion);
  }
}

export function updateSystem(utc) {
  const d = toTDB(utc);
  updateAsteroids(d);
  // --- Sun ---
  const rs = displayRadius(app.sun);
  app.sun.tilt.scale.setScalar(rs);
  turnBody(app.sun, d);
  app.sun.R = rs;

  // --- Planets ---
  for (const def of PLANET_DEFS) {
    const b = byId[def.id];
    const h = heliocentric(b.id, b.el, d);
    eclToThree(h.x, h.y, h.z, b.trueAU);
    b.semiMajor = h.a;
    const s = planetDistScale(h.a);
    b.pos.copy(b.trueAU).multiplyScalar(s);
    b.distScale = s;
    b.R = displayRadius(b);
    b.tilt.scale.setScalar(b.R);
    if (Math.abs(d - b.frameAt) > 180) {
      b.frame = poleFrame(...poleAt(b.pole, d));
      b.frameAt = d;
      b.tilt.quaternion.copy(b.frame.quat);
    }
    turnBody(b, d);
    b.orbitLine.scale.setScalar(s);
    if (Math.abs(d - b.orbitBuiltAt) > b.P * 0.2) rebuildPlanetOrbit(b, d);
    b.orbitLine.material.uniforms.uCur.value = 0.5 + (d - b.orbitBuiltAt) / b.P;
  }

  // --- Moons. Earth and Pluto also swing around the barycenter they share with their big moon. ---
  for (const def of MOON_DEFS) {
    const m = byId[def.id],
      p = m.parentBody;
    const km = moonVector(def.id, d),
      rKm = Math.hypot(km[0], km[1], km[2]);
    const off = eclToThree(km[0], km[1], km[2], _v),
      dir = _v2.copy(off).divideScalar(rKm);
    const f = def.id === 'moon' ? MOON_MASS_FRACTION : def.id === 'charon' ? CHARON_MASS_FRACTION : 0;
    const dist = moonDistance(m, rKm);
    if (f) {
      p.pos.addScaledVector(dir, -dist * f);
      p.trueAU.addScaledVector(off, -f / AU_KM);
    }
    m.pos.copy(p.pos).addScaledVector(dir, dist);
    m.trueAU.copy(p.trueAU).addScaledVector(off, 1 / AU_KM);
    m.distKm = rKm;
    m.R = displayRadius(m);
    m.mesh.scale.setScalar(m.R);
    m.group.position.copy(m.pos);
    turnBody(m, d);
    if (Math.abs(d - m.orbitBuiltAt) > m.P * 0.2 && m.orbitLine.visible) rebuildMoonOrbit(m, d);
    m.orbitPivot.position.copy(p.pos);
    m.orbitPivot.scale.setScalar(moonDistance(m, m.a));
    m.orbitLine.material.uniforms.uCur.value = 0.5 + (d - m.orbitBuiltAt) / m.P;
  }
  for (const b of bodies) if (b.kind !== 'moon' && b.group) b.group.position.copy(b.pos);
  // Moon extents for label / orbit-line visibility
  for (const def of PLANET_DEFS) {
    const b = byId[def.id];
    let ext = 0;
    for (const m of b.moons) ext = Math.max(ext, m.pos.distanceTo(b.pos));
    b.moonExtent = ext;
  }
  // Light takes 1.3 s from the Moon, and Earth moves 38 km meanwhile: enough to shift an eclipse by most of a minute.
  const luna = byId.moon,
    e0 = bodyKm('earth', d),
    e1 = bodyKm('earth', d - luna.distKm / C_KM_S / 86400);
  eclToThree(e1[0] - e0[0], e1[1] - e0[1], e1[2] - e0[2], (luna.lag ||= new THREE.Vector3())).multiplyScalar(
    state.scaleT === 1 ? KM_TRUE : 0,
  );
  updateCrafts(d);
  updateTrails(d);
  if (app.scope) lightDelay(d);
  if (inSky()) liftBodies();
}

// Per-body shader uniforms (positions relative to each body's center).
// Only four can cast a shadow at once, so leave out those that are not between b and the Sun.
const _sunward = new THREE.Vector3();
// Seen through a telescope or from the ground, everything is where it was when its light left, shadows too.
function fromSun(x, out) {
  if (!app.scope) return out.copy(x.trueAU);
  return out
    .copy(x.real || x.pos)
    .sub(app.sun.real || app.sun.pos)
    .divideScalar(AU_TRUE);
}
function mayShade(o, b, radius) {
  const at = fromSun(b, _sunward),
    r = at.length(),
    off = fromSun(o, _v).sub(at),
    along = -off.dot(at.divideScalar(r));
  if (along <= 0) return false;
  const miss = off.addScaledVector(_sunward, along).length() * AU_KM;
  return miss < 1.1 * (radius + o.radius + (along * R_SUN_KM) / r);
}
// `radius` (km): how far from its center the body, or its rings, can catch a shadow.
function setOccluders(u, b, list, radius = b.radius) {
  let n = 0;
  for (const o of list) {
    if (n >= 4) break;
    if (!mayShade(o, b, radius)) continue;
    const p = o.real || o.pos,
      c = b.real || b.pos,
      q = u.uOcc.value[n];
    if (app.scope) q.set(p.x - c.x, p.y - c.y, p.z - c.z, o.R);
    else {
      // In the compressed view bodies are drawn too large and too close together, which would cast false shadows.
      // Shadows always use the true layout, measured in radii of the body they fall on.
      const k = (AU_TRUE * b.R) / b.rT;
      q.set(o.trueAU.x - b.trueAU.x, o.trueAU.y - b.trueAU.y, o.trueAU.z - b.trueAU.z, 0).multiplyScalar(k);
      q.w = (o.rT * b.R) / b.rT;
    }
    // Shadows travel at the speed of light too: the Moon's on the Earth, and the Earth's on the Moon.
    const lag = o.lag && !app.scope ? o.lag : b.lag && o.id === 'earth' ? b.lag : null,
      k = lag === b.lag && app.scope ? 2 : 1;
    if (lag) {
      q.x += k * lag.x;
      q.y += k * lag.y;
      q.z += k * lag.z;
    }
    n++;
  }
  u.uOccN.value = n;
}
// Sunlight sent back by the planet onto its moons: Jupiter fills a good part of Io's sky.
function planetshine(u, m) {
  const p = m.parentBody,
    size = p.radius / m.distKm;
  // Close together in the compressed view, but the true layout gives the true direction.
  if (app.scope) _shine.copy(p.real || p.pos).sub(m.real || m.pos);
  else _shine.copy(p.trueAU).sub(m.trueAU);
  _shine.normalize();
  u.uShine.value.set(LOOKS[m.id]?.shine ?? 0.004 + 0.5 * size * size, _shine.x, _shine.y, _shine.z);
}
const _shine = new THREE.Vector3();
function updateAir(b, u) {
  const { air } = b.halo.userData,
    hu = b.halo.material.uniforms;
  if (b.frame) {
    u.uPole.value.copy(b.frame.P);
    u.uSquash.value = 1 - b.flattening;
  }
  // Drawn at least a pixel deep, and thinner by as much, or a distant edge would sparkle.
  const far = hu.uCamRel.value.length() / b.R,
    pixel = (2 * far * Math.tan((camera.fov * DEG) / 2)) / renderer.domElement.height,
    H = Math.hypot(air.H, 0.5 * pixel),
    top = topOf(air, H);
  hu.uR.value = b.R;
  hu.uAir.value.set(H, top, air.H / H);
  b.halo.scale.setScalar((b.kind === 'moon' ? b.R : 1) * (1.001 + top));
  if (b.flattening) b.halo.scale.y *= 1 - b.flattening;
  // Without clouds and haze, Venus and Titan show their ground through clear skies.
  if (b.veil) b.halo.visible = state.show.clouds;
  if (b.veil) u.uHaze.value.fromArray(air.haze).multiplyScalar(state.show.clouds ? 1 : 0);
}
export function updateUniforms(t) {
  const cam = camera.position;
  app.sun.mat.uniforms.uTime.value = t;
  app.sun.mat.uniforms.uCamRel.value.copy(cam).sub(app.sun.pos);
  // Corona quad: faces the camera; grows to a minimum on-screen size when far away.
  const camDist = cam.distanceTo(app.sun.pos);
  const size = Math.max(app.sun.R * 9, (camDist * 0.05 * Math.tan((camera.fov * DEG) / 2)) / 0.4142);
  // Far out in space the glow shrinks to that of a star, and deep/stars.js draws the Sun from then on.
  const lone = smooth(2, 3.5, Math.log10(camDist / AU_TRUE));
  app.sun.corona.visible = lone < 1;
  app.sun.corona.position.copy(app.sun.pos);
  app.sun.corona.quaternion.copy(camera.quaternion);
  app.sun.corona.scale.setScalar(size * (1 - 0.8 * lone));
  app.sun.corona.material.uniforms.uTime.value = t;
  app.sun.corona.material.uniforms.uDisk.value = (2 * app.sun.R) / size;
  // Ease the bloom off as the Sun fills the view, so the photosphere detail is not washed out.
  const close = smooth(10, 50, pixelRadius(app.sun));
  bloom.strength = 0.85 - 0.6 * close;
  app.sun.mat.uniforms.uGlow.value = 1.9 - 1.15 * close;
  const near = pixelRadius(app.sun) > 30;
  updateSpots(app.selected === app.sun || near);
  updateMagnet(
    t,
    near,
    app.sun.mat.uniforms.uEyes.value,
    sunEye(),
    (2 * Math.tan((camera.fov * DEG) / 2)) / renderer.domElement.height,
  );

  for (const b of bodies) {
    if (b.kind === 'star') continue;
    const u = b.mat.uniforms;
    u.uSunRel.value.copy(app.sun.real || app.sun.pos).sub(b.real || b.pos);
    u.uCamRel.value.copy(cam).sub(b.pos);
    const host = b.kind === 'moon' ? b.parentBody : b;
    const rKm = host.trueAU.length() * AU_KM;
    u.uSunAng.value = Math.asin(Math.min(1, R_SUN_KM / rKm));
    if (b.kind === 'moon') setOccluders(u, b, [b.parentBody, ...b.parentBody.moons.filter((m) => m !== b)]);
    else setOccluders(u, b, b.moons);
    if (b.kind === 'moon') planetshine(u, b);
    if (u.uCloudy) u.uCloudy.value = state.show.clouds ? 1 : 0;
    if (b.halo) updateAir(b, u);
    if (b.rings) {
      const ru = b.rings.material.uniforms;
      ru.uSunRel.value.copy(u.uSunRel.value);
      ru.uCamRel.value.copy(u.uCamRel.value);
      ru.uRingN.value.copy(b.frame.P);
      ru.uPR.value = b.R;
      ru.uSunAng.value = u.uSunAng.value;
      ru.uSquash.value = 1 - b.flattening;
      setOccluders(ru, b, b.moons, 2.4 * b.radius);
      turnRings(b, toTDB(state.days));
      if (u.uRingN) {
        u.uRingN.value.copy(b.frame.P);
        u.uRingKm.value = b.radius / b.R;
      }
    }
  }
  if (app.belts) updateBelts(app.belts);
  if (sky) sky.position.copy(cam);
}
