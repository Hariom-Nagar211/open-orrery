/* =====================================================================
   THE STATIONS OF THE JOURNEY OUTWARD
   Each has a distance from Earth on the day shown and, apart from the shell of radio waves, a direction. Plain numbers
   only: kilometers and unit vectors in ecliptic J2000. To add a station, add an entry to STATIONS.
   ===================================================================== */
import { LY_KM, OLDEST_LIGHT, PC_KM } from '../astro/cosmos.js';
import { galacticPlace } from '../astro/galaxy.js';
import { bodyKm, craftKm } from '../astro/orbits.js';
import { DEG, J2000_MS, DAY_MS, eqToEcl } from '../core/constants.js';
import { NEAR_GALAXIES, VIRGO } from '../data/galaxies.js';

const FIRST_BROADCAST = (Date.UTC(1920, 10, 2) - J2000_MS) / DAY_MS;

const fromEarth = (p, d) => {
  const e = bodyKm('earth', d);
  return p && [p[0] - e[0], p[1] - e[1], p[2] - e[2]];
};
const star = (raHours, dec, ly) => {
  const a = raHours * 15 * DEG,
    d = dec * DEG;
  return eqToEcl([Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]).map((x) => x * ly * LY_KM);
};

const galaxy = ({ ra, dec, mpc }) => star(ra / 15, dec, (mpc * 1e6 * PC_KM) / LY_KM);

/* at(days): place seen from Earth in km, or null when it did not exist yet; or radius(days) for a shell around home.
   slow: fastest time at which it stays in the picture, as an index into SPEEDS.
   reached: heading of its text, instead of "Past ...".
   whole: the picture has to be complete, so narrow screens go farther out.
   aside: how far to the side of home it appears, in degrees, instead of the usual 10.
   needs: the part of `journey` that has to be loaded before it is worth flying there by itself.
   view: how far the camera goes, in distances of the station. above: degrees above the plane of the planets. */
const STATIONS = [
  {
    id: 'moon',
    name: 'The Moon',
    at: (d) => fromEarth(bodyKm('moon', d), d),
    slow: 1,
    view: 1.15,
    text: 'The farthest any human has traveled. Fewer than thirty people have ever been this far. Everyone else who ever lived stayed on or close to the small world behind it.',
  },
  {
    id: 'sun',
    name: 'The Sun',
    at: (d) => fromEarth([0, 0, 0], d),
    slow: 2,
    view: 1.15,
    text: 'You never see the Sun as it is, only as it was about eight minutes ago.',
  },
  {
    id: 'neptune',
    name: 'Neptune',
    at: (d) => fromEarth(bodyKm('neptune', d), d),
    view: 3.2,
    above: 40, // from its own plane the planetary system would be a line
    text: 'The outermost planet. From here the Sun is 900 times fainter than on Earth, and Earth is lost in its glare.',
  },
  {
    id: 'voyager1',
    name: 'Voyager 1',
    at: (d) => fromEarth(craftKm('voyager1', d), d),
    view: 1.02,
    text: 'The farthest thing people have made, since it overtook Pioneer 10 in February 1998. It left in 1977 and travels 17 kilometers every second. At that speed the nearest star is more than 70,000 years away.',
  },
  {
    id: 'proxima',
    name: 'Proxima Centauri',
    at: () => star(14.49526, -62.6795, 4.2465),
    view: 1.05,
    text: 'The nearest star, a red dwarf too faint to see from Earth without a telescope. From here the Sun is just one star among the others.',
  },
  {
    id: 'sirius',
    name: 'Sirius',
    // Hipparcos parallax 379.21 mas (van Leeuwen 2007); J2000 position from Fabricius et al. 2002
    at: () => star(6.752477, -16.71612, 8.6),
    view: 1.05,
    text: 'The brightest star in our night sky, and a close neighbor. The light that leaves it tonight reaches home in under nine years. From here the Sun is just one star among the others.',
  },
  {
    id: 'radio',
    name: 'Our first broadcasts',
    radius: (d) => ((d - FIRST_BROADCAST) / 365.25) * LY_KM,
    view: 3.3,
    text: 'Regular radio broadcasts began in 1920. The faint bubble shows how far they have spread since, at the speed of light. By now they are far too weak for receivers like ours. Nearly all of our galaxy lies outside. And from more than 70 light-years away, the Sun is too faint to see.',
  },
  {
    id: 'milkyway',
    name: 'The Milky Way',
    // North of its plane and turned so that the disk lies level in the picture, although it is tilted by 60 degrees
    // against the orbits of the planets.
    at: () => galacticPlace(276.4, 40, 1e5 * LY_KM),
    whole: true,
    reached: 'Outside the Milky Way',
    view: 1.35,
    text: 'Our home galaxy: a disk of more than a hundred billion stars, some 100,000 light-years across, that thins out without a sharp edge. The Sun is one of them. No spacecraft has ever been out here, so nobody has seen this view. It is a reconstruction.',
  },
  {
    id: 'andromeda',
    name: 'Andromeda',
    at: () => galaxy(NEAR_GALAXIES.find((g) => g.name === 'Andromeda')),
    view: 1.13,
    aside: 14,
    needs: 'galaxies',
    text: 'The nearest large galaxy, and the farthest thing most people can see with their own eyes. The light that reaches us from it tonight set out long before our species existed. Behind it, small and faint: our own galaxy, with everyone who ever lived.',
  },
  {
    id: 'virgo',
    name: 'The Virgo Cluster',
    at: () => galaxy(VIRGO),
    view: 1.12,
    needs: 'galaxies',
    text: 'More than a thousand galaxies, held together by their own gravity. Around it, every point of light is a whole galaxy, at its measured distance or our best estimate of it.',
  },
  {
    id: 'web',
    name: 'The web of galaxies',
    radius: () => 2.5e9 * LY_KM,
    reached: 'The web of galaxies',
    needs: 'galaxies',
    view: 1.05,
    text: 'Galaxies are not scattered evenly. They gather in threads and walls around great empty spaces. The sharp edges are not real: that is where our maps end. In the dark wedges our own galaxy hides the view, or these surveys have not looked yet.',
  },
  {
    id: 'edge',
    name: 'The oldest light',
    radius: () => OLDEST_LIGHT * 1e6 * PC_KM,
    whole: true,
    reached: 'The edge of what can be seen',
    view: 2.9,
    needs: 'edge',
    text: 'The oldest light there is. Before it set out, the universe was a glowing fog that no light could cross, so this is as far as anyone can look from home. The universe goes on beyond it. Nobody knows how far.',
  },
];

// Those that exist on this day, nearest first: { id, name, text, view, km, dir }
export const stationsAt = (days) =>
  STATIONS.map((s) => {
    const p = s.at?.(days),
      km = p ? Math.hypot(...p) : (s.radius?.(days) ?? 0);
    return { ...s, km, dir: p ? p.map((x) => x / km) : null };
  })
    .filter((s) => s.km > 0)
    .sort((a, b) => a.km - b.km);

export const lastPassed = (list, km) => list.findLast((s) => s.km <= km) ?? null;

// Where the camera stands, seen from Earth: just behind the station and a little to the side, so that looking back
// shows it next to home, `aside` degrees apart.
export function viewpoint({ dir, km, view, above, ...station }, aside = 10) {
  if (station.aside) aside *= station.aside / 10;
  if (above) {
    const flat = Math.cos(above * DEG) / Math.hypot(dir[0], dir[1]);
    return { dir: [dir[0] * flat, dir[1] * flat, Math.sin(above * DEG)], km: km * view };
  }
  const side = [dir[1], -dir[0], 0],
    n = Math.hypot(...side) || 1,
    v = dir.map((x, i) => x + (side[i] / n) * (view - 1) * Math.tan(aside * DEG)),
    r = Math.hypot(...v);
  return { dir: v.map((x) => x / r), km: km * view };
}
