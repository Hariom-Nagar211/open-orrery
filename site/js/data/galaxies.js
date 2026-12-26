/* =====================================================================
   THE GALAXIES NEXT DOOR: those bright enough for a shape of their own
   Position, size, tilt, turn, type and color are measured. The arms and clumps drawn into them are not.
     Distance, tilt and brightness: Updated Nearby Galaxy Catalog, Karachentsev et al. 2013, AJ 145, 101.
     Size, axes, turn, type and color: Third Reference Catalogue of Bright Galaxies, de Vaucouleurs et al. 1991.
   Both as kept by NASA's archive HEASARC (tables neargalcat and rc3). Exceptions:
     The Magellanic Clouds: 49.59 kpc (Pietrzyński et al. 2019) and 62.44 kpc (Graczyk et al. 2020).
     M32: the first catalog has it at 0.49 Mpc, in front of Andromeda. Other measurements put it next to Andromeda, where
     its pull on that galaxy shows: 0.763 Mpc (Jensen et al. 2003, Karachentsev et al. 2004).
     Whirlpool: from above it looks longer than it is, because a companion pulls at it. Its turn and tilt come from the
     motion of its gas (Colombo et al. 2014, ApJ 784, 4).
     Sombrero: its wide halo of stars hides how flat the disk is. We see the disk from six degrees beside its plane
     (NASA, https://science.nasa.gov/asset/hubble/the-majestic-sombrero-galaxy-m104/).
     Members of the Virgo cluster: all at its middle distance, 16.5 Mpc (Mei et al. 2007, ApJ 655, 144); their brightness
     follows from it, their tilt from their axes.
   To add a galaxy, add a line. Its entry in the web of galaxies then has to go: run tools/data/pack-galaxies.js.
   ===================================================================== */

/* name, right ascension and declination (degrees, J2000), distance (Mpc), diameter (arc minutes, to 25 mag per square
   arc second), short axis / long axis, turn of the long axis (degrees from north through east, null: too round to tell),
   tilt (0: seen from above, 90: from the side), type (-6 to -4 elliptical, -3 to 0 lenticular, 1 to 9 spiral from tightly
   to loosely wound, 10 irregular), color B-V without dust in front (null: not measured), absolute magnitude in blue */
const LIST = [
  ['Large Magellanic Cloud', 80.8946, -69.7561, 0.0496, 645.7, 0.85, 170, 35, 9, 0.44, -17.9],
  ['Small Magellanic Cloud', 13.1587, -72.8003, 0.0624, 316.2, 0.59, 45, 58, 9, 0.41, -16.5],
  ['NGC 6822', 296.2412, -14.8031, 0.5, 15.5, 0.87, null, 33, 10, null, -15.2],
  ['NGC 185', 9.7417, 48.3383, 0.61, 11.7, 0.85, 35, 39, -5, 0.73, -14.7],
  ['IC 1613', 16.2017, 2.1194, 0.73, 16.2, 0.89, 50, 29, 10, 0.67, -14.5],
  ['M32', 10.6746, 40.8653, 0.763, 8.7, 0.74, 170, 53, -6, 0.88, -15.4],
  ['Andromeda', 10.685, 41.2689, 0.77, 190.5, 0.32, 35, 78, 3, 0.68, -21.4],
  ['M110', 10.0938, 41.6864, 0.82, 21.9, 0.5, 170, 64, -5, 0.82, -16.1],
  ['Triangulum', 23.4621, 30.6603, 0.85, 70.8, 0.59, 23, 54, 6, 0.47, -18.8],
  ['NGC 55', 3.7854, -39.2203, 2.13, 32.4, 0.17, 108, 84, 9, 0.54, -18.4],
  ['NGC 300', 13.7242, -37.6825, 2.15, 21.9, 0.71, 111, 45, 7, 0.58, -17.9],
  ['NGC 4214', 183.9146, 36.3275, 2.94, 8.5, 0.78, null, 39, 10, 0.46, -17.2],
  ['NGC 2403', 114.2271, 65.5994, 3.18, 21.9, 0.56, 127, 57, 6, 0.39, -19.2],
  ['IC 342', 56.7071, 68.0958, 3.28, 21.4, 0.98, null, 25, 6, null, -20.7],
  ['NGC 5102', 200.4908, -36.6297, 3.4, 8.7, 0.32, 48, 90, -3, 0.66, -18.1],
  ['M82', 148.975, 69.6825, 3.53, 11.2, 0.38, 65, 69, 10, null, -19.6],
  ['M81', 148.8896, 69.0667, 3.63, 26.9, 0.52, 157, 62, 2, 0.82, -20.9],
  ['NGC 247', 11.7863, -20.7606, 3.65, 21.4, 0.32, 174, 74, 7, 0.54, -18.5],
  ['Centaurus A', 201.3708, -43.0167, 3.75, 25.7, 0.78, 35, 45, -2, 0.88, -20.8],
  ['NGC 4945', 196.3592, -49.4708, 3.8, 20, 0.19, 43, 86, 6, null, -20.5],
  ['NGC 7793', 359.4563, -32.59, 3.91, 9.3, 0.68, 98, 48, 7, null, -18.5],
  ['Sculptor Galaxy', 11.8879, -25.2883, 3.94, 27.5, 0.25, 52, 85, 5, null, -21.3],
  ['NGC 1313', 49.5646, -66.4975, 4.07, 9.1, 0.76, null, 37, 7, 0.48, -19],
  ['NGC 4449', 187.0475, 44.0944, 4.21, 6.2, 0.71, 45, 45, 10, 0.41, -18.3],
  ['M64', 194.1846, 21.6847, 4.37, 10, 0.54, 115, 63, 2, 0.71, -19.5],
  ['NGC 4236', 184.1808, 69.4656, 4.45, 21.9, 0.33, 162, 73, 8, 0.41, -18.6],
  ['M94', 192.7233, 41.1194, 4.66, 11.2, 0.81, 105, 38, 2, 0.72, -19.9],
  ['M83', 204.2512, -29.8678, 4.92, 12.9, 0.89, null, 28, 5, 0.61, -20.6],
  ['NGC 4490', 187.6529, 41.6397, 5.8, 6.3, 0.49, 125, 62, 7, 0.43, -19.4],
  ['NGC 6946', 308.7167, 60.1542, 5.89, 11.5, 0.85, null, 32, 6, 0.4, -20.8],
  ['NGC 3621', 169.57, -32.8136, 6.7, 12.3, 0.58, 159, 65, 7, 0.52, -19.8],
  ['M74', 24.1737, 15.7833, 7.31, 10.5, 0.91, 25, 20, 5, 0.51, -19.8],
  ['Pinwheel Galaxy', 210.8021, 54.3486, 7.38, 28.8, 0.93, null, 22, 6, 0.44, -21.1],
  ['NGC 4631', 190.5321, 32.5411, 7.38, 15.5, 0.17, 86, 86, 7, 0.55, -20.3],
  ['M106', 184.7413, 47.3044, 7.83, 18.6, 0.39, 150, 71, 4, 0.55, -21.2],
  ['NGC 6744', 287.4392, -63.8561, 8.3, 20, 0.65, 15, 51, 4, null, -21],
  ['Whirlpool Galaxy', 202.4721, 47.1967, 8.4, 11.2, 0.62, 173, 22, 4, 0.53, -21.4],
  ['NGC 1291', 49.3233, -41.1078, 8.8, 9.8, 0.83, null, 25, 0, 0.91, -20.4],
  ['NGC 2903', 143.0404, 21.5006, 8.87, 12.6, 0.48, 17, 64, 4, 0.55, -20.9],
  ['Sunflower Galaxy', 198.9554, 42.035, 8.99, 12.6, 0.58, 105, 58, 4, 0.64, -21],
  ['Sombrero Galaxy', 189.9975, -11.6228, 9.3, 8.7, 0.41, 90, 84, 1, 0.84, -21.8],
  ['NGC 3115', 151.3088, -7.7186, 9.68, 7.2, 0.34, 40, 90, -3, 0.94, -20.8],
  ['M66', 170.0625, 12.9914, 10.28, 9.1, 0.46, 173, 66, 3, 0.6, -21.1],
  ['M96', 161.6883, 11.8211, 10.42, 7.6, 0.69, 5, 49, 2, 0.79, -20.4],
  ['NGC 3521', 166.4538, -0.0375, 10.7, 11, 0.47, 163, 66, 4, 0.68, -21.2],
  ['M105', 161.9579, 12.5825, 11.12, 5.4, 0.89, null, 33, -5, 0.94, -20.1],
  ['M49', 187.4437, 7.9994, 16.5, 10.2, 0.81, 155, 36, -5, 0.95, -21.7],
  ['M87', 187.7071, 12.39, 16.5, 8.3, 0.79, null, 38, -4, 0.93, -21.5],
  ['M60', 190.9179, 11.5494, 16.5, 7.4, 0.81, 105, 36, -5, 0.95, -21.3],
  ['M86', 186.5492, 12.9469, 16.5, 8.9, 0.65, 130, 51, -5, 0.9, -21.3],
  ['M85', 186.3529, 18.1908, 16.5, 7.1, 0.78, null, 40, -1, 0.88, -21.1],
  ['M84', 186.2654, 12.8875, 16.5, 6.5, 0.87, 135, 30, -5, 0.94, -21],
  ['M100', 185.73, 15.8231, 16.5, 7.4, 0.85, 30, 32, 4, 0.65, -21],
  ['M61', 185.4779, 4.4722, 16.5, 6.5, 0.89, null, 28, 4, 0.5, -20.9],
  ['M90', 189.2088, 13.1633, 16.5, 9.5, 0.46, 23, 65, 2, 0.59, -20.8],
  ['M88', 187.9983, 14.4214, 16.5, 6.9, 0.54, 140, 59, 3, 0.6, -20.7],
];
export const NEAR_GALAXIES = LIST.map(([name, ra, dec, mpc, size, axes, turn, tilt, type, color, mag]) => ({
  name,
  ra,
  dec,
  mpc,
  size,
  axes,
  turn: turn ?? 0,
  tilt,
  type,
  color,
  mag,
}));

// The nearest large cluster of galaxies, around M87. Galaxies this close to its middle and slower than this (km/s, seen
// from the Local Group) count as members.
export const VIRGO = { ra: 187.7071, dec: 12.39, mpc: 16.5, degrees: 6, below: 3000 };

// Other landmarks of the web: clusters of galaxies, with the redshift of their middle (Abell, Corwin & Olowin 1989 and NED).
export const CLUSTERS = [
  { name: 'Virgo Cluster', ra: 187.7071, dec: 12.39, mpc: 16.5 },
  { name: 'Fornax Cluster', ra: 54.62, dec: -35.45, mpc: 20 }, // Blakeslee et al. 2009, ApJ 694, 556
  { name: 'Centaurus Cluster', ra: 192.2, dec: -41.31, z: 0.0114 },
  { name: 'Perseus Cluster', ra: 49.95, dec: 41.51, z: 0.0179 },
  { name: 'Coma Cluster', ra: 194.95, dec: 27.98, z: 0.0231 },
  { name: 'Hercules Cluster', ra: 241.3, dec: 17.75, z: 0.0366 },
  { name: 'Shapley Supercluster', ra: 201.99, dec: -31.5, z: 0.048 },
];
