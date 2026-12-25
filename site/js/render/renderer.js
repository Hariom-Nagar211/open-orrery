/* =====================================================================
   RENDERER, CAMERA, CONTROLS, POST-PROCESSING
   ===================================================================== */
import * as THREE from 'three';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { touch } from '../core/layout.js';

const container = document.getElementById('scene');
function start() {
  try {
    // The effects draw into their own buffers, so smoothing the edges of the page's canvas would only cost memory.
    return new THREE.WebGLRenderer({
      antialias: false,
      logarithmicDepthBuffer: true,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    document.getElementById('ld-status').textContent =
      'This page needs WebGL 2, and this browser did not provide it. Try a newer browser, or restart this one.';
    throw err;
  }
}
export const renderer = start();
export const MAX_RATIO = Math.min(window.devicePixelRatio, 2); // quality.js may go lower
renderer.setPixelRatio(MAX_RATIO);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

export const labelRenderer = new CSS2DRenderer({ element: document.getElementById('labels') });
labelRenderer.setSize(window.innerWidth, window.innerHeight);

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1e-5, 1e8);
camera.position.set(-30, 85, 165);

export const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.rotateSpeed = 0.6;
controls.zoomSpeed = 1.1;
controls.minDistance = 0.001;
controls.maxDistance = 4000;

export const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
export const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.85, 0.55, 1.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());
// The glow spreads over a fixed number of pixels of its own small buffers. Tying those to the page instead of to
// the picture keeps the glow the same width when quality.js changes the resolution. Phones use fewer.
const glowRatio = touch() ? 1 : MAX_RATIO,
  resizeGlow = bloom.setSize.bind(bloom);
bloom.setSize = () => resizeGlow(window.innerWidth * glowRatio, window.innerHeight * glowRatio);
bloom.setSize();

// A phone takes the graphics memory back when it runs short or sleeps for long. Nothing on it can be saved, so say so.
renderer.domElement.addEventListener('webglcontextlost', () => {
  renderer.setAnimationLoop(null);
  document.getElementById('lost').hidden = false;
});
document.getElementById('lost-reload').addEventListener('click', () => location.reload());
