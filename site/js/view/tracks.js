/* =====================================================================
   PATHS OF ROVERS ON THE GROUND
   Fine lines where rovers drove, seen only from low above their landing sites and only as far as the rover had
   come on the date shown. The file is loaded when such a site first comes near. Lines are ribbons of constant
   width on the screen, a dark one below a bright one, fixed to the ground of their world.
   ===================================================================== */
import * as THREE from 'three';
import { onSphere } from '../astro/places.js';
import { reached, readTrack } from '../astro/tracks.js';
import { DAY_MS, DEG, J2000_MS, smooth } from '../core/constants.js';
import { loadJSON } from '../core/files.js';
import { app, state } from '../core/state.js';
import { LANDINGS } from '../data/landings.js';
import { TRACKS } from '../data/tracks.js';
import { camera, renderer } from '../render/renderer.js';

const FROM = 0.3, // height in radii from which a path starts to show
  WIDTH = 2.2; // of the bright line, in CSS pixels

// The middle of a path on the unit sphere, and how far it reaches across, in radii.
function measure(parts) {
  const span = (key) => {
    const all = parts.flatMap((t) => [...t[key]]);
    return [Math.min(...all), Math.max(...all)];
  };
  const [s, n] = span('lat'),
    [w, e] = span('lon');
  const wide = Math.max(n - s, (e - w) * Math.cos(s * DEG)) * DEG;
  return { parts, wide, middle: new THREE.Vector3(...onSphere((s + n) / 2, (w + e) / 2)) };
}
let retryAt = 0; // after a failure, wait a minute
let file = null,
  tracks = null; // name → its lines (`parts`), once loaded
export const trackOf = (name) => tracks?.[name];
export const loadTracks = () =>
  (file ||= loadJSON('rover-tracks.json').then(
    (data) => {
      tracks = {};
      for (const [name, parts] of Object.entries(data.tracks))
        tracks[name] = measure(parts.map((p) => ({ ...p, ...readTrack(p, data.unit) })));
    },
    (err) => {
      file = null; // offline for a moment: try again next time
      throw err;
    },
  ));
// Days since the landing on the date shown.
export const dayOf = (name) => state.days - (Date.parse(`${TRACKS[name].landed}Z`) - J2000_MS) / DAY_MS;

const VS = /* glsl */ `
attribute vec3 a, b;
attribute vec2 along;
uniform vec2 uScreen;
uniform float uWide;
varying float vAlong;
varying float vSide;
void main() {
  vec4 p = projectionMatrix * modelViewMatrix * vec4(a, 1.0), q = projectionMatrix * modelViewMatrix * vec4(b, 1.0);
  vec2 dir = (q.xy / q.w - p.xy / p.w) * uScreen;
  dir = dot(dir, dir) < 1e-9 ? vec2(1.0, 0.0) : normalize(dir);
  // position.x: 0 at the start and 1 at the end; position.y: which side. Ends overlap a little to close the bends.
  vec2 off = vec2(-dir.y, dir.x) * position.y + dir * (position.x - 0.5) * 0.7;
  gl_Position = mix(p, q, position.x);
  gl_Position.xy += off * uWide / uScreen * gl_Position.w;
  vAlong = mix(along.x, along.y, position.x);
  vSide = position.y;
}`;
const FS = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha, uDash;
varying float vAlong;
varying float vSide;
void main() {
  if (uDash > 0.0 && fract(vAlong / uDash) > 0.62) discard;
  gl_FragColor = vec4(uColor, uAlpha * smoothstep(1.0, 0.45, abs(vSide)));
}`;
const quad = new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]);

const COLOR = { drive: new THREE.Color(0xffa22e), flight: new THREE.Color(0x5fb8ff), rim: new THREE.Color(0x000000) };
const groups = {}; // site name → { group, ribbons }
function build(name, b, home) {
  const group = new THREE.Group(),
    at = new THREE.Vector3(...onSphere(home.lat, home.lon)),
    ribbons = [];
  group.position.copy(at);
  for (const track of tracks[name].parts) {
    const n = track.lat.length - 1,
      ends = new Float32Array(6 * n),
      along = new Float32Array(2 * n);
    const p = new THREE.Vector3(),
      last = new THREE.Vector3();
    let sum = 0;
    for (let i = 0; i <= n; i++) {
      p.set(...onSphere(track.lat[i], track.lon[i])).sub(at);
      if (i) {
        last.toArray(ends, 6 * i - 6);
        p.toArray(ends, 6 * i - 3);
        along[2 * i - 2] = sum;
        along[2 * i - 1] = sum += p.distanceTo(last);
      }
      last.copy(p);
    }
    const g = new THREE.InstancedBufferGeometry(),
      pair = new THREE.InstancedInterleavedBuffer(ends, 6),
      runs = new THREE.InstancedInterleavedBuffer(along, 2);
    g.setAttribute('position', new THREE.BufferAttribute(quad, 3));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    g.setAttribute('a', new THREE.InterleavedBufferAttribute(pair, 3, 0));
    g.setAttribute('b', new THREE.InterleavedBufferAttribute(pair, 3, 3));
    g.setAttribute('along', new THREE.InterleavedBufferAttribute(runs, 2, 0));
    const ribbon = { track, g, looks: [] };
    for (const [color, wide, alpha] of [
      [COLOR.rim, WIDTH * 2.6, 0.8],
      [track.flight ? COLOR.flight : COLOR.drive, WIDTH, 1],
    ]) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: VS,
        fragmentShader: FS,
        uniforms: {
          uScreen: { value: new THREE.Vector2(1, 1) },
          uWide: { value: 1 },
          uColor: { value: color },
          uAlpha: { value: 0 },
          uDash: { value: 0 },
        },
        transparent: true,
        depthTest: false, // drawn over the ground it lies on; only shown when nothing can be in front
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 5 + ribbon.looks.length;
      ribbon.looks.push({ mat, wide, alpha });
      group.add(mesh);
    }
    ribbons.push(ribbon);
  }
  b.mesh.add(group);
  return (groups[name] = { group, ribbons });
}

// Sites of the world the camera is at, with the angle between each site and the point below the camera.
const down = new THREE.Vector3(),
  _p = new THREE.Vector3();
const sites = {}; // body id → landing sites that have a path
let near = 1; // 0 right above a path, 1 far from any
// Above a path the camera may come closer than the map is sharp, because the line is.
export const reach = () => 0.5 + 0.5 * near;
export function updateTracks() {
  near = 1;
  for (const { group } of Object.values(groups)) group.visible = false;
  const b = app.focus;
  if (!b?.mesh || app.scope || !state.show.places) return;
  const list = (sites[b.id] ||= (LANDINGS[b.id] || []).filter((s) => s.name in TRACKS));
  if (!list.length) return;
  const height = camera.position.distanceTo(b.pos) / b.R - 1;
  if (height > FROM) return;
  b.mesh.worldToLocal(down.copy(camera.position)).normalize();
  for (const s of list) {
    const angle = down.angleTo(_p.set(...onSphere(s.lat, s.lon)));
    near = Math.min(near, smooth(0.04, 0.25, angle));
    if (angle > 0.5) continue;
    if (!tracks) {
      if (performance.now() > retryAt) loadTracks().catch(() => (retryAt = performance.now() + 60000));
      return;
    }
    const { group, ribbons } = groups[s.name] || build(s.name, b, s),
      day = dayOf(s.name),
      alpha = smooth(FROM, FROM * 0.6, height) * smooth(0.5, 0.35, angle);
    group.visible = alpha > 0;
    // Dashes of about 9 pixels, in steps so that they do not crawl while the height changes.
    const pixel = (height * 2 * Math.tan((camera.fov * DEG) / 2)) / window.innerHeight,
      dash = 2 ** Math.round(Math.log2(9 * pixel));
    for (const { track, g, looks } of ribbons) {
      g.instanceCount = Math.max(0, reached(track, day) - 1);
      for (const { mat, wide, alpha: most } of looks) {
        const u = mat.uniforms;
        renderer.getDrawingBufferSize(u.uScreen.value);
        u.uWide.value = wide * renderer.getPixelRatio();
        u.uAlpha.value = most * alpha;
        u.uDash.value = TRACKS[s.name].joined ? dash : 0;
      }
    }
  }
}
