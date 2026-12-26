/* =====================================================================
   WHERE ROVERS DROVE: what the lines in data/rover-tracks.json are and where they come from
   Days in the file count from `landed` (UTC). `joined` marks measured stops with straight lines between them.
   `km` is the total distance where the file has none by day: NASA's mission pages for Spirit and Opportunity,
   https://nssdc.gsfc.nasa.gov/planetary/lunar/apollo_lrv.html for Apollo, the paper for Lunokhod 2.
   ===================================================================== */
const rover = {
  how: 'From NASA’s archive of its drives, which is updated a few times a year. The distance is measured along this line and can differ a little from NASA’s own count.',
};
const twin = {
  how: 'Worked out from the turns of its wheels, then corrected with pictures from orbit where possible.',
  source: {
    text: 'NASA PDS Geosciences Node, positions by Tim Parker, JPL',
    url: 'https://an.rsl.wustl.edu/mera/AN/pages/mer/mer_traverse.htm',
  },
};
const apollo = {
  joined: true,
  how: 'From the bearing and distance that the crew read out while driving, joined by straight lines. It can be a few hundred meters off.',
  source: { text: 'Smith and Mastin 1973, NASA TN D-7469', url: 'https://ntrs.nasa.gov/citations/19740003321' },
};
export const TRACKS = {
  Curiosity: {
    landed: '2012-08-06T05:17',
    ...rover,
    source: {
      text: 'NASA Planetary Data System, PLACES archive of Curiosity',
      url: 'https://planetarydata.jpl.nasa.gov/img/data/msl/msl_places/',
    },
  },
  Perseverance: {
    landed: '2021-02-18T20:55',
    how: `${rover.how} The blue line shows the 72 flights of Ingenuity, from a NASA / JPL-Caltech map.`,
    source: {
      text: 'NASA Planetary Data System, PLACES archive of Perseverance',
      url: 'https://pds-geosciences.wustl.edu/missions/mars2020/places.htm',
    },
  },
  Opportunity: { landed: '2004-01-25T05:05', km: 45.2, ...twin },
  Spirit: { landed: '2004-01-04T04:35', km: 7.7, ...twin },
  'Apollo 15': { landed: '1971-07-30T00:00', km: 27.8, ...apollo },
  'Apollo 16': { landed: '1972-04-21T00:00', km: 26.7, ...apollo },
  'Apollo 17': { landed: '1972-12-11T00:00', km: 35.9, ...apollo },
  'Lunokhod 2': {
    landed: '1973-01-15T00:00',
    km: 39.1,
    joined: true,
    how: 'Places measured in pictures of its wheel tracks from orbit, joined by straight lines. The real track winds much more.',
    source: {
      text: 'Karachevtseva et al. 2017, Icarus 283, 104',
      url: 'https://doi.org/10.1016/j.icarus.2016.05.021',
    },
  },
};
// Rovers that went far enough to draw, but whose path we found only as pictures of a map.
export const UNDRAWN = ['Lunokhod 1', 'Zhurong', 'Chang’e 4'];
