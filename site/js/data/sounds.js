/* =====================================================================
   SOUNDS
   Real recordings only. Space is silent: microphones have worked on Mars, and
   everything else here is a radio or plasma signal made audible (`signal`).
   A world without a recording stays silent.
     at    the world or spacecraft that has to be in view
     from  loudest at this height above the ground (in radii of the drawn world)
     to    silent from this height on
     site  heard only close above this landing site
   Clips of one place follow each other. The files are made by tools/data/pack-sounds.js.
   ===================================================================== */
const NASA_MARS = 'NASA / JPL-Caltech / LANL / CNES / CNRS / ISAE-Supaéro',
  IOWA = 'NASA / University of Iowa, CC BY 4.0';

export const SOUNDS = [
  {
    id: 'mars-wind',
    at: 'mars',
    from: 1,
    to: 8,
    title: 'Wind on Mars',
    who: 'Perseverance, 2021',
    text: 'Wind in Jezero crater, recorded by a microphone on the mast of Perseverance on its first day, 19 February 2021.',
    credit: NASA_MARS,
    link: 'https://science.nasa.gov/resource/first-audio-recording-of-sounds-on-mars/',
  },
  {
    id: 'mars-wheels',
    at: 'mars',
    site: 'Perseverance',
    title: 'Perseverance driving',
    who: 'Perseverance, 2021',
    text: 'Its metal wheels rolling over rock on 7 March 2021. NASA filtered out some of the noise.',
    credit: 'NASA / JPL-Caltech',
    link: 'https://science.nasa.gov/resource/sounds-of-perseverance-mars-rover-driving-sol-16-90-second-highlights/',
  },
  {
    id: 'mars-helicopter',
    at: 'mars',
    site: 'Perseverance',
    title: 'Ingenuity flying, in the wind',
    who: 'Perseverance, 2021',
    text: 'The hum of the helicopter’s blades from more than 80 m away, on 30 April 2021. It is very deep, and NASA made it louder than the wind around it, so headphones help.',
    credit: NASA_MARS,
    link: 'https://science.nasa.gov/resource/listen-to-nasas-ingenuity-mars-helicopter-in-flight-2/',
  },
  {
    id: 'earth-chorus',
    at: 'earth',
    from: 3,
    to: 9,
    signal: true,
    title: 'Earth’s “dawn chorus”',
    who: 'Injun 3',
    text: 'Plasma waves made by electrons in the radiation belts, picked up by the satellite Injun 3. Their frequencies happen to be ones that we can hear.',
    credit: IOWA,
    link: 'https://space.physics.uiowa.edu/plasma-wave/space-audio/sounds/EarthChorus/EarthChorus.html',
  },
  {
    id: 'earth-whistlers',
    at: 'earth',
    from: 3,
    to: 9,
    signal: true,
    title: 'Whistlers from lightning',
    who: 'Injun 3',
    text: 'Radio waves from lightning, drawn out into falling whistles on their way through space, picked up by the satellite Injun 3.',
    credit: IOWA,
    link: 'https://space.physics.uiowa.edu/plasma-wave/space-audio/sounds/EarthWhistlers/EarthWhistlers.html',
  },
  {
    id: 'jupiter',
    at: 'jupiter',
    from: 3,
    to: 9,
    signal: true,
    title: 'Plasma waves at Jupiter',
    who: 'Voyager 1, 1979',
    text: '“Chorus” from Jupiter’s radiation belts, recorded as Voyager 1 flew past on 5 March 1979. Slowed down four times.',
    credit: IOWA,
    link: 'https://space.physics.uiowa.edu/plasma-wave/space-audio/sounds/JupiterChorus/JovianChorus.html',
  },
  {
    id: 'saturn',
    at: 'saturn',
    from: 4,
    to: 11,
    signal: true,
    title: 'Radio waves from Saturn’s auroras',
    who: 'Cassini, 2003',
    text: 'Radio waves from Saturn’s auroras, received by Cassini on 20 November 2003. They are far too high to hear, so they were shifted down 44 times, and 27 minutes play in 73 seconds.',
    credit: IOWA,
    link: 'https://space.physics.uiowa.edu/space-audio/cassini/SKR1/',
  },
  {
    id: 'voyager',
    at: 'voyager1',
    signal: true,
    title: 'Radio waves from the edge of the Sun’s realm',
    who: 'Voyager 1, 1982–2003',
    text: 'Storms from the Sun set off radio waves where its wind meets the gas between the stars. Voyager 1 received them for 22 years, which play here in 72 seconds.',
    credit: IOWA,
    link: 'https://space.physics.uiowa.edu/plasma-wave/space-audio/vgr-helio.html',
  },
];
export const kindOf = (s) => (s.signal ? 'Signal made audible' : 'Real sound');
export const soundsAt = (id) => SOUNDS.filter((s) => s.at === id);

// What to play, and how loud from 0 to 1. `height` is in radii above the ground, `site` the landing site just below.
export function heard({ id, height = 0, site = null }) {
  const all = soundsAt(id),
    here = site ? all.filter((s) => s.site === site) : [];
  if (here.length) return { clips: here, level: 1 };
  const clips = all.filter((s) => !s.site);
  if (!clips.length) return null;
  const { from, to } = clips[0];
  if (to === undefined) return { clips, level: 1 };
  const t = Math.min(1, Math.max(0, (to - height) / (to - from)));
  return t > 0 ? { clips, level: t * t * (3 - 2 * t) } : null;
}
