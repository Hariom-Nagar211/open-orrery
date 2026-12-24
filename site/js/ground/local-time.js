import { DAY_MS, J2000_MS } from '../core/constants.js';
import { MON } from '../core/format.js';
import { mySky } from './state.js';

// ---------- Local time ----------
const _fmt = new Map();
export function wallClock(days) {
  // the place's calendar and clock, as if they were UTC (ms)
  const ms = J2000_MS + days * DAY_MS,
    z = mySky.place;
  if (!z.tz) return ms + Math.round(z.lon / 15) * 3600000;
  try {
    if (!_fmt.has(z.tz))
      _fmt.set(
        z.tz,
        new Intl.DateTimeFormat('en-US', {
          timeZone: z.tz,
          hourCycle: 'h23',
          year: 'numeric',
          month: 'numeric',
          day: 'numeric',
          hour: 'numeric',
          minute: 'numeric',
          second: 'numeric',
        }),
      );
    const p = {};
    for (const x of _fmt.get(z.tz).formatToParts(ms)) p[x.type] = +x.value;
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  } catch {
    return ms + Math.round(z.lon / 15) * 3600000;
  }
}
export function fromWall(ms) {
  let d = (ms - J2000_MS) / DAY_MS;
  const goal = d;
  for (let i = 0; i < 3; i++) d += goal - (wallClock(d) - J2000_MS) / DAY_MS;
  return d;
}
const two = (n) => String(n).padStart(2, '0');
export const clockAt = (d) => {
  if (d === undefined) return '\u2014';
  const t = new Date(wallClock(d + 0.5 / 1440));
  return `${two(t.getUTCHours())}:${two(t.getUTCMinutes())}`;
};
export const dateAt = (d, year = true) => {
  const t = new Date(wallClock(d));
  return `${t.getUTCDate()} ${MON[t.getUTCMonth()]}${year ? ' ' + t.getUTCFullYear() : ''}`;
};
export const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const toward = (az) => POINTS[Math.round(az / 45) % 8];
export const whereIn = (p) =>
  p.alt > 75 ? 'almost overhead' : `${p.alt < 15 ? 'low' : p.alt > 50 ? 'high' : 'halfway up'} in the ${toward(p.az)}`;
