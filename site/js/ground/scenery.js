import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { DEG, eclToThree, eqToEcl } from '../core/constants.js';
import { loadJSON } from '../core/files.js';
import { byId } from '../core/state.js';
import { POINTS } from './local-time.js';
import { mySky } from './state.js';
import { renderer, scene } from '../render/renderer.js';
import {
  DAYLIGHT_FS,
  DAYLIGHT_VS,
  GROUND_LINE_FS,
  GROUND_LINE_VS,
  GROUND_STAR_VS,
  GROUND_VS,
  POINT_FS,
  SKYLIGHT_FS,
  THROUGH_AIR_FS,
} from '../render/shaders.js';
import { sky } from '../scene/stars.js';

// Stars or planets as points of light. `lift`: raised by air near the horizon, as on Earth.
export function starPoints(geom, lift, up) {
  const p = new THREE.Points(
    geom,
    new THREE.ShaderMaterial({
      vertexShader: GROUND_STAR_VS,
      fragmentShader: POINT_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uUp: up,
        uPR: { value: renderer.getPixelRatio() },
        uLimit: { value: 6.5 },
        uLift: { value: lift },
        uSize: { value: 1 },
        uOpacity: { value: 1 },
      },
    }),
  );
  p.frustumCulled = false;
  return p;
}

// ---------- Building the scenery (once, on first use) ----------
export let ground = null;
export async function buildGround() {
  const F = await loadJSON('figures.json'),
    g = {},
    dir = (ra, dec) => {
      const e = eqToEcl([
        Math.cos(dec * DEG) * Math.cos(ra * DEG),
        Math.cos(dec * DEG) * Math.sin(ra * DEG),
        Math.sin(dec * DEG),
      ]);
      return eclToThree(...e, new THREE.Vector3());
    };
  const up = { value: mySky.up };
  g.root = new THREE.Group();
  g.root.visible = false;
  scene.add(g.root);
  g.target = new THREE.WebGLRenderTarget(128, 128, { type: THREE.HalfFloatType, depthBuffer: false });
  g.day = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: DAYLIGHT_VS,
      fragmentShader: DAYLIGHT_FS,
      uniforms: { uSunAlt: { value: 0 } },
      depthTest: false,
      depthWrite: false,
    }),
  );
  g.day.frustumCulled = false;
  g.dayScene = new THREE.Scene();
  g.dayScene.add(g.day);
  g.dayCam = new THREE.Camera();
  g.dayFor = 99;
  const dome = new THREE.SphereGeometry(100, 48, 32),
    over = { side: THREE.BackSide, depthTest: false, depthWrite: false, transparent: true, toneMapped: false };
  g.air = new THREE.Mesh(
    dome,
    new THREE.ShaderMaterial({
      ...over,
      vertexShader: GROUND_VS,
      fragmentShader: THROUGH_AIR_FS,
      uniforms: { uUp: up },
      blending: THREE.MultiplyBlending,
    }),
  );
  g.light = new THREE.Mesh(
    dome,
    new THREE.ShaderMaterial({
      ...over,
      vertexShader: GROUND_VS,
      fragmentShader: SKYLIGHT_FS,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms: {
        uUp: up,
        uSun: { value: new THREE.Vector3() },
        uMoon: { value: new THREE.Vector3() },
        uDay: { value: g.target.texture },
        uGain: { value: 1 },
        uCity: { value: 0 },
        uMoonlight: { value: 0 },
        uTotality: { value: 0 },
        uBlueHour: { value: 0 },
        uSunGlare: { value: new THREE.Vector4() },
        uMoonGlare: { value: new THREE.Vector4() },
      },
    }),
  );
  g.air.renderOrder = 30;
  g.light.renderOrder = 31;
  // Constellation figures (stick lines between stars)
  const P = [];
  for (const fig of F.lines)
    for (const s of fig)
      for (let i = 1; i < s.length; i++) for (const [ra, dec] of [s[i - 1], s[i]]) P.push(...dir(ra, dec).toArray());
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.lines = new THREE.LineSegments(
    lg,
    new THREE.ShaderMaterial({
      vertexShader: GROUND_LINE_VS,
      fragmentShader: GROUND_LINE_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uUp: up, uColor: { value: new THREE.Vector4() } },
    }),
  );
  g.lines.renderOrder = -8;
  const star = (geom, lift) => starPoints(geom, lift, up);
  g.stars = star(sky.userData.stars.geometry, 1);
  g.stars.renderOrder = -9;
  // Planets as points of light, each as bright as it really is
  g.wander = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'].map((id) => byId[id]);
  const pg = new THREE.BufferGeometry(),
    n = g.wander.length,
    tint = [];
  for (const b of g.wander) {
    const c = new THREE.Color(b.color).lerp(new THREE.Color(1, 1, 1), 0.45);
    tint.push(c.r, c.g, c.b);
  }
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * n), 3));
  pg.setAttribute('aMag', new THREE.BufferAttribute(new Float32Array(n), 1));
  pg.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 3));
  g.planets = star(pg, 0);
  g.planets.renderOrder = 5;
  for (const m of [g.air, g.light, g.lines]) m.frustumCulled = false;
  g.root.add(g.lines, g.stars, g.planets, g.air, g.light);
  // Names and compass points
  g.tags = [];
  const tag = (cls, text, d, extra) => {
    const el = document.createElement('div');
    el.className = `sky-tag ${cls}`;
    el.textContent = text;
    const o = new CSS2DObject(el);
    o.visible = false;
    g.root.add(o);
    g.tags.push({ o, el, dir: d, cls, ...extra });
  };
  for (const [name, ra, dec, rank] of F.con) tag('con', name, dir(ra, dec), { rank });
  for (const [name, ra, dec, mag] of F.stars) tag('star', name, dir(ra, dec), { mag });
  POINTS.forEach((p, i) =>
    tag(
      'compass' + (i % 2 ? ' minor' : ''),
      i % 2
        ? p
            .split('-')
            .map((x) => x[0])
            .join('')
            .toUpperCase()
        : p[0].toUpperCase() + p.slice(1),
      null,
      { az: i * 45 },
    ),
  );
  ground = g;
}
