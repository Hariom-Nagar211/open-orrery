// A fast Fourier transform in two directions, for maps whose sides are powers of two.
function fft(re, im, n, way) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) (([re[i], re[j]] = [re[j], re[i]]), ([im[i], im[j]] = [im[j], im[i]]));
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1,
      turn = (way * 2 * Math.PI) / len,
      c = new Float64Array(half),
      s = new Float64Array(half);
    for (let k = 0; k < half; k++) ((c[k] = Math.cos(turn * k)), (s[k] = Math.sin(turn * k)));
    for (let i = 0; i < n; i += len)
      for (let k = 0; k < half; k++) {
        const a = i + k,
          b = a + half,
          x = re[b] * c[k] - im[b] * s[k],
          y = re[b] * s[k] + im[b] * c[k];
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
  }
}
function both(re, im, n, m, way) {
  for (let j = 0; j < m; j++) fft(re.subarray(j * n, j * n + n), im.subarray(j * n, j * n + n), n, way);
  const a = new Float64Array(m),
    b = new Float64Array(m);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) ((a[j] = re[j * n + i]), (b[j] = im[j * n + i]));
    fft(a, b, m, way);
    for (let j = 0; j < m; j++) ((re[j * n + i] = a[j]), (im[j * n + i] = b[j]));
  }
}
// `values`: n to a row, m rows. Gives { re, im } in the same order, zero frequency first.
export function fft2(values, n, m) {
  const re = Float64Array.from(values),
    im = new Float64Array(n * m);
  both(re, im, n, m, -1);
  return { re, im };
}
fft2.back = ({ re, im }, n, m) => {
  both(re, im, n, m, 1);
  return Float32Array.from(re, (v) => v / (n * m));
};
// Only the waves between two lengths, in meters, with soft limits.
export function band(values, n, m, step, short, long) {
  const f = fft2(values, n, m);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const k = Math.hypot((i < n / 2 ? i : i - n) / (n * step), (j < m / 2 ? j : j - m) / (m * step)), // waves per meter
        keep = (1 / (1 + (k * short) ** 6)) * (long === Infinity ? 1 : k ? 1 / (1 + (1 / (k * long)) ** 6) : 0);
      f.re[j * n + i] *= keep;
      f.im[j * n + i] *= keep;
    }
  return fft2.back(f, n, m);
}
