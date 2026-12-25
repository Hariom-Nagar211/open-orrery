// Towns near a point or a clock, worked out from the list of places that comes with the page. Nothing is asked of anyone.
import { loadPlaces, placeAt } from './places.js';

const official = (zone) => {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone; // Asia/Calcutta and Asia/Kolkata are one
  } catch {
    return null;
  }
};
// The biggest town that keeps this time, or null.
export async function cityOfClock(zone) {
  const goal = official(zone),
    same = new Map();
  if (!goal) return null;
  const town = (await loadPlaces()).find((p) => {
    if (!same.has(p.tz)) same.set(p.tz, official(p.tz) === goal);
    return same.get(p.tz);
  });
  return town ? placeAt(town.lat, town.lon) : null;
}
// Where to say a place is, for others to read: the town, never the exact spot a visitor stood on.
export async function townAt({ name, lat, lon }) {
  const near = (await loadPlaces()).filter(
    (p) => p.name === name && Math.abs(p.lat - lat) < 1 && Math.abs(p.lon - lon) < 1,
  );
  const off = (p) => Math.hypot(p.lat - lat, p.lon - lon);
  const town = near.sort((a, b) => off(a) - off(b))[0];
  return town ? [town.lat, town.lon] : rounded({ lat, lon });
}
export const rounded = ({ lat, lon }) => [Math.round(lat * 10) / 10, Math.round(lon * 10) / 10];
