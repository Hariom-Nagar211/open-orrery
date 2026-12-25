/* =====================================================================
   HOW EACH WORLD MEETS THE LIGHT
   Lengths are in radii of the world. `air` is what surrounds it:
     H       scale height, the climb that thins the air 2.7 times
     clear   optical thickness of clear air, looking straight up, for red, green and blue
     haze    the same for haze or dust, with the share of light it gives back (white) and how strongly
             it throws light forward (aim), both per color
     layer   a thin separate layer of haze: height, optical thickness
   `lunar`: 1 = rough dark ground, evenly bright from middle to edge when seen with the Sun behind you, as on the
   Moon; 0 = plain diffuse. `gain` sets the exposure, since pictures of Venus and Pluto are not taken alike.
   Heights and thicknesses are measured values, rounded; the brightness of very thin hazes is raised a little.
   ===================================================================== */
export const LOOKS = {
  venus: {
    gain: 1.05,
    air: { H: 0.0009, clear: [0.01, 0.02, 0.05], haze: [0.8, 0.8, 0.8], white: [1, 0.95, 0.82], aim: [0.7, 0.7, 0.7] },
  },
  earth: {
    air: { H: 0.00133, clear: [0.045, 0.105, 0.255], haze: [0.05, 0.05, 0.05], white: [1, 1, 1], aim: [0.7, 0.7, 0.7] },
  },
  mars: {
    air: {
      H: 0.0033,
      clear: [0, 0.001, 0.003],
      haze: [0.05, 0.05, 0.055],
      white: [0.97, 0.9, 0.82],
      aim: [0.5, 0.62, 0.8],
    },
  },
  jupiter: {
    gain: 1,
    air: {
      H: 0.0004,
      clear: [0.005, 0.012, 0.03],
      haze: [0.03, 0.03, 0.03],
      white: [0.95, 0.88, 0.75],
      aim: [0.6, 0.6, 0.6],
    },
  },
  saturn: {
    gain: 0.95,
    air: {
      H: 0.001,
      clear: [0.008, 0.018, 0.04],
      haze: [0.06, 0.06, 0.06],
      white: [0.97, 0.88, 0.68],
      aim: [0.6, 0.6, 0.6],
    },
  },
  uranus: {
    gain: 0.62,
    air: { H: 0.0011, clear: [0.03, 0.1, 0.16], haze: [0.1, 0.1, 0.1], white: [0.7, 0.95, 1], aim: [0.5, 0.5, 0.5] },
  },
  neptune: {
    gain: 0.72,
    air: { H: 0.0009, clear: [0.03, 0.1, 0.2], haze: [0.1, 0.1, 0.1], white: [0.6, 0.85, 1], aim: [0.5, 0.5, 0.5] },
  },
  titan: {
    air: {
      H: 0.0175,
      clear: [0.02, 0.05, 0.12],
      haze: [3.2, 4.2, 5.6],
      white: [0.985, 0.74, 0.3],
      aim: [0.6, 0.6, 0.6],
      layer: [0.19, 0.09],
    },
  },
  pluto: {
    lunar: 0.6,
    air: { H: 0.042, clear: [0, 0, 0], haze: [0.006, 0.01, 0.017], white: [1, 1, 1], aim: [0.68, 0.7, 0.72] },
  },
  triton: {
    lunar: 0.4,
    air: { H: 0.01, clear: [0, 0, 0], haze: [0.004, 0.006, 0.009], white: [1, 1, 1], aim: [0.6, 0.62, 0.65] },
  },
  mercury: { lunar: 1 },
  moon: { lunar: 1, shine: 0.04 },
  ceres: { lunar: 1 },
  vesta: { lunar: 0.8 },
  phobos: { lunar: 1 },
  deimos: { lunar: 1 },
  io: { lunar: 0.6 },
  europa: { lunar: 0.35, gain: 0.95 },
  ganymede: { lunar: 0.8 },
  callisto: { lunar: 1 },
  rhea: { lunar: 0.5 },
  enceladus: { lunar: 0.25, gain: 0.9 },
  miranda: { lunar: 0.8 },
  titania: { lunar: 0.8 },
  oberon: { lunar: 0.8 },
  charon: { lunar: 0.7 },
  eris: { lunar: 0.3 },
};
export const topOf = (air, H = air.H) => Math.max(7 * H, air.layer ? air.layer[0] + 2.5 * H : 0);
