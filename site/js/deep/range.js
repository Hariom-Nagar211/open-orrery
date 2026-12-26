// How far the camera may go, in units of the scene. Kept apart from journey.js so that the camera can use it.
import { LY_KM } from '../astro/cosmos.js';
import { AU_TRUE, KM_TRUE, smooth } from '../core/constants.js';

export const LY = LY_KM * KM_TRUE;
export const PLANETS_END = 3e6; // 200 AU: as far as one gets without the stars around the Sun
export const SWITCH = 1200; // in the compressed scale: from here on, zooming out changes to true scale
export const SHRUNK = 1000; // how far away one is when changing back from among the stars
export const PLANETS_VIEW = 3900; // the farthest view left when changing back from among the planets
const LIMIT = 4e11 * LY; // room for all that can be seen, also on an upright phone

export const range = { open: true }; // false after the stars could not be loaded
export const farthest = () => (range.open ? LIMIT : PLANETS_END);
// The space between the stars is so wide that each step of the wheel has to go farther.
export const zoomPace = (dist) => 1 + 2.5 * smooth(2, 4, Math.log10(dist / AU_TRUE));
