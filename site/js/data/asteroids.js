/* =====================================================================
   ASTEROIDS WORTH A FEW WORDS, by number. Everything else about them comes from JPL's database.
   ===================================================================== */
export const STORIES = {
  2: 'The third largest object in the belt and the second to be found, by Heinrich Olbers in 1802. Its path is tilted by 35°, so it swings far above and below all the others.',
  3: 'The third asteroid ever found, by Karl Harding in 1804.',
  6: 'Its ground looks like the most common kind of meteorite on Earth, so some of those may be pieces of it.',
  7: 'One of the brightest asteroids in our sky, because its ground reflects so much light.',
  8: 'The largest member of a big family of asteroids that share its name and nearly its path: pieces from an old collision.',
  10: 'The fourth largest object in the belt, and nearly as round as a planet. A giant impact probably broke it apart, and the pieces fell back together.',
  15: 'The largest of all stony asteroids.',
  16: 'Richer in metal than almost any other. NASA’s Psyche spacecraft, launched in 2023, is on its way to orbit it from 2029.',
  21: 'The spacecraft Rosetta flew past it on 10 July 2010, on the way to its comet. The shape shown here is older and comes from telescopes.',
  22: 'It has a moon, Linus, about 28 km across.',
  24: 'Water ice was found on its ground in 2010, the first time on any asteroid.',
  31: 'A dark world far from the plane of the planets, with a small moon found in 2019.',
  41: 'It has a tiny moon, Peneius, that goes around it in little more than a day.',
  45: 'Its moon Petit-Prince, found in 1998, was the first moon of an asteroid discovered from Earth. A second one followed.',
  52: 'It shares its name with the moon of Jupiter, but has nothing to do with it.',
  87: 'The first asteroid known to have two moons, Romulus and Remus.',
  89: 'Telescopes on Earth can make out a large crater on it, about 75 km wide, that gave birth to a family of small asteroids.',
  121: 'Two lobes leaning on each other, with a moon of their own.',
  130: 'It has three moons, more than any other asteroid we know of.',
  216: 'Shaped like a bone: two lobes joined by a thick neck, more than twice as long as it is wide, with two small moons.',
  243: 'The spacecraft Galileo flew past it in 1993 and found the first moon of an asteroid, little Dactyl.',
  253: 'The spacecraft NEAR flew past it in 1997. It is as dark as coal, with craters almost as wide as itself.',
  511: 'One of the largest asteroids, dark and rich in carbon.',
  704: 'Among the largest in the belt, and almost as round as the dwarf planets.',
  951: 'The first asteroid seen up close, by the spacecraft Galileo in 1991.',
  2867: 'The spacecraft Rosetta flew past it in 2008. Its shape reminded people of a cut diamond.',
};
// Photographed by spacecraft, so their shapes are known better than we can show here.
export const PHOTOGRAPHED = new Set([243, 253, 951, 2867]);

export const TYPE_TEXT = {
  C: 'C: dark, rich in carbon',
  S: 'S: stony',
  X: 'X: make-up uncertain',
  B: 'B: dark and slightly blue, rich in carbon',
  D: 'D: very dark and reddish',
  V: 'V: old lava, like Vesta',
  E: 'E: very bright stone',
  M: 'M: probably rich in metal',
  P: 'P: very dark and reddish',
  A: 'A: rich in the green mineral olivine',
  other: 'Uncommon type',
};
// Red, green and blue of the ground compared with gray: weak, as in reality.
export const TINTS = {
  S: [1.1, 1, 0.86],
  A: [1.14, 1, 0.8],
  V: [1.08, 1, 0.88],
  D: [1.1, 0.99, 0.88],
  P: [1.05, 1, 0.94],
  M: [1.05, 1, 0.94],
  B: [0.97, 1, 1.04],
};
