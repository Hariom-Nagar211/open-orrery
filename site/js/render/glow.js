/* =====================================================================
   A ROUND GLOW
   three.js blurs bright spots first sideways, then up and down, with a bell curve. It cuts that curve off where it is
   still at two thirds of its height, so a small bright spot, like a star, gets a square glow. Here the curve goes on
   until it has faded away. It is made narrower to match, so that the glow stays as wide as it was.
   ===================================================================== */

// Weights of a blur, from the middle outward. reach: how many three.js uses.
export function fullBell(reach) {
  let sum = 0,
    square = 0;
  for (let i = 1 - reach; i < reach; i++) {
    const w = Math.exp(-0.5 * (i / reach) ** 2);
    sum += w;
    square += w * i * i;
  }
  const sigma = Math.sqrt(square / sum); // the real width of the curve that was cut off
  return Array.from({ length: Math.ceil(3 * sigma) + 1 }, (_, i) => Math.exp(-0.5 * (i / sigma) ** 2));
}

// Call before the first frame. bloom: an UnrealBloomPass.
export function roundGlow(bloom) {
  for (const m of bloom.separableBlurMaterials) {
    const weights = fullBell(m.defines.KERNEL_RADIUS);
    m.defines.KERNEL_RADIUS = weights.length;
    m.uniforms.gaussianCoefficients.value = weights;
  }
}
