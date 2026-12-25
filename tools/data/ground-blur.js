// Mean over a box that is equally wide on the ground at every latitude, three times over for a soft edge.
// `a` holds a map of a whole world, W × H values, and is changed in place; `reach` is in degrees.
export function blur(a, W, H, reach) {
  const tall = Math.round((reach / 180) * H * 0.6),
    b = new Float32Array(a.length),
    sum = new Float64Array(3 * W + 1);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < H; y++) {
      const wide = Math.min(W - 1, Math.round(tall / Math.max(0.03, Math.cos((0.5 - (y + 0.5) / H) * Math.PI))));
      for (let x = 0; x < 3 * W; x++) sum[x + 1] = sum[x] + a[y * W + (x % W)];
      for (let x = 0; x < W; x++) b[y * W + x] = (sum[x + W + wide + 1] - sum[x + W - wide]) / (2 * wide + 1);
    }
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < H; y++) sum[y + 1] = sum[y] + b[y * W + x];
      for (let y = 0; y < H; y++) {
        const top = Math.max(0, y - tall),
          end = Math.min(H, y + tall + 1);
        a[y * W + x] = (sum[end] - sum[top]) / (end - top);
      }
    }
  }
  return a;
}
