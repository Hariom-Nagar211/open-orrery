/* =====================================================================
   PER-FRAME UPDATE
   ===================================================================== */
import * as THREE from 'three';
import { bodyKm, heliocentric, lunarOrientation, moonVector, poleAt, toTDB } from '../astro/orbits.js';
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
import { poleFrame } from '../render/frames.js';
import { bloom, camera } from '../render/renderer.js';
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
function spinAngle(pole, d) {
  const W =
    pole.W0 + pole.Wd * d + (pole.nut ? pole.nut[4] * Math.sin((pole.nut[0] + (pole.nut[1] * d) / 36525) * DEG) : 0);
  return (((W % 360) + 360) % 360) * DEG;
}

export function updateSystem(utc) {
  const d = toTDB(utc);
  // --- Sun ---
  const rs = displayRadius(app.sun);
  app.sun.tilt.scale.setScalar(rs);
  app.sun.mesh.rotation.y = spinAngle(app.sun.pole, d);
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
    b.mesh.rotation.y = spinAngle(b.pole, b.pole.ut ? utc : d); // Earth's spin follows UT, not TDB
    if (b.clouds) b.clouds.rotation.y = b.id === 'venus' ? -((d / 4.0) % 1) * TAU : b.mesh.rotation.y + d * 0.9 * DEG;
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
    if (m.halo) m.halo.scale.setScalar(m.R * (1 + def.atmo.H * 6));
    m.group.position.copy(m.pos);
    if (def.special === 'luna') {
      const o = lunarOrientation(d); // real librations, not just "face the Earth"
      m.group.quaternion.copy(poleFrame(o[0], o[1]).quat);
      m.mesh.rotation.y = (o[2] % 360) * DEG;
    } else {
      if (def.pole) m.spin ||= poleFrame(...def.pole).P;
      m.group.up.copy(m.spin || p.frame.P);
      m.group.lookAt(p.pos);
    }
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
function mayShade(o, b) {
  const r = b.trueAU.length(),
    off = _v.copy(o.trueAU).sub(b.trueAU),
    along = -off.dot(_sunward.copy(b.trueAU).divideScalar(r));
  if (along <= 0) return false;
  const miss = off.addScaledVector(_sunward, along).length() * AU_KM;
  return miss < 1.1 * (b.radius + o.radius + (along * R_SUN_KM) / r);
}
function setOccluders(u, b, list) {
  let n = 0;
  for (const o of list) {
    if (n >= 4) break;
    if (!mayShade(o, b)) continue;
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
export function updateUniforms(t) {
  const cam = camera.position;
  app.sun.mat.uniforms.uTime.value = t;
  app.sun.mat.uniforms.uCamRel.value.copy(cam).sub(app.sun.pos);
  // Corona quad: faces the camera; grows to a minimum on-screen size when far away.
  const camDist = cam.distanceTo(app.sun.pos);
  const size = Math.max(app.sun.R * 9, (camDist * 0.05 * Math.tan((camera.fov * DEG) / 2)) / 0.4142);
  app.sun.corona.position.copy(app.sun.pos);
  app.sun.corona.quaternion.copy(camera.quaternion);
  app.sun.corona.scale.setScalar(size);
  app.sun.corona.material.uniforms.uTime.value = t;
  app.sun.corona.material.uniforms.uDisk.value = (2 * app.sun.R) / size;
  // Ease the bloom off as the Sun fills the view, so the photosphere detail is not washed out.
  bloom.strength = 0.85 - 0.6 * smooth(40, 260, pixelRadius(app.sun));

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
    if (b.clouds) {
      const cu = b.clouds.material.uniforms;
      cu.uSunRel.value.copy(u.uSunRel.value);
      cu.uCamRel.value.copy(u.uCamRel.value);
      cu.uSunAng.value = u.uSunAng.value;
      setOccluders(cu, b, b.moons);
    }
    if (b.halo) {
      const hu = b.halo.material.uniforms;
      if (b.frame) {
        hu.uPole.value.copy(b.frame.P);
        hu.uSquash.value = 1 - b.flattening;
      }
      hu.uCamRel.value.copy(u.uCamRel.value);
      hu.uSunRel.value.copy(u.uSunRel.value);
      hu.uR.value = b.R;
      hu.uH.value = b.atmo.H * b.R;
    }
    if (b.rings) {
      const ru = b.rings.material.uniforms;
      ru.uSunRel.value.copy(u.uSunRel.value);
      ru.uCamRel.value.copy(u.uCamRel.value);
      ru.uRingN.value.copy(b.frame.P);
      ru.uPR.value = b.R;
      ru.uSunAng.value = u.uSunAng.value;
      if (u.uRingN) {
        u.uRingN.value.copy(b.frame.P);
        u.uRingR.value.set(b.ringDef.inner * b.R, b.ringDef.outer * b.R);
      }
    }
  }
  if (app.belts) {
    for (const p of [app.belts.main, app.belts.neo, app.belts.trojans, app.belts.kuiper]) {
      p.material.uniforms.uDays.value = state.days - p.userData.epoch;
      p.material.uniforms.uScaleT.value = state.scaleT;
    }
  }
  if (sky) sky.position.copy(cam);
}
