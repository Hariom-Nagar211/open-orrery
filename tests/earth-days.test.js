// Which satellite pictures show the Earth on a date.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILT_IN,
  GRID,
  isoDay,
  moonShadow,
  pictureDay,
  pictureURL,
  satellitesOn,
} from '../site/js/data/earth-days.js';

const at = (utc) => (Date.parse(utc + 'Z') - Date.UTC(2000, 0, 1, 12)) / 864e5;
const NOW = at('2026-12-25T12:00');
const dayAt = (utc, now = NOW) => {
  const n = pictureDay(at(utc), now);
  return n === null ? null : isoDay(n);
};
const names = (utc) => satellitesOn(pictureDay(at(utc), NOW)).map((s) => s.name);

test('a moment is shown with the picture of its own calendar day', () => {
  assert.equal(isoDay(BUILT_IN), '2025-09-25');
  for (const time of ['00:00', '11:59', '12:01', '23:59']) assert.equal(dayAt(`2024-04-08T${time}`), '2024-04-08');
});
test('the day still going on is shown by the last complete one, and the future by none', () => {
  assert.equal(dayAt('2026-12-25T11:00'), '2026-12-24');
  assert.equal(dayAt('2026-12-25T03:00', at('2026-12-25T03:00')), '2026-12-23'); // yesterday's last strips are still coming in
  assert.equal(dayAt('2026-12-26T01:00'), null);
  assert.equal(dayAt('2100-01-01T00:00'), null);
});
test('there are no pictures before the first of Terra', () => {
  assert.equal(dayAt('2000-02-23T12:00'), null);
  assert.equal(dayAt('2000-02-24T12:00'), '2000-02-24');
  assert.equal(dayAt('1969-07-20T20:17'), null);
});
test('satellites are asked only for days they worked', () => {
  assert.deepEqual(names('2001-09-11T12:00'), ['Terra']);
  assert.deepEqual(names('2010-05-01T12:00'), ['Aqua', 'Terra']);
  assert.deepEqual(names('2016-05-01T12:00'), ['Suomi NPP', 'Aqua', 'Terra']);
  assert.deepEqual(names('2024-04-08T12:00').slice(0, 2), ['NOAA-20', 'NOAA-21']);
  assert.ok(!names('2026-12-24T12:00').includes('Suomi NPP'));
});
test('a request names the layer, the day and the piece, and nothing else', () => {
  const url = new URL(
    pictureURL('VIIRS_NOAA20', pictureDay(at('2024-04-08T18:00'), NOW), 256, 2048, [157.5, -90, 180, 90]),
  );
  assert.equal(url.host, 'gibs.earthdata.nasa.gov');
  const q = url.searchParams;
  assert.equal(q.get('TIME'), '2024-04-08');
  assert.equal(q.get('BBOX'), '-90,157.5,90,180');
  assert.equal(q.get('LAYERS'), 'VIIRS_NOAA20_CorrectedReflectance_TrueColor');
  assert.deepEqual([...q.keys()].sort().join(), 'BBOX,CRS,FORMAT,HEIGHT,LAYERS,REQUEST,SERVICE,TIME,VERSION,WIDTH');
});
test("the Moon's shadow lies in the pictures of 8 April 2024 where the satellites met it", () => {
  const day = pictureDay(at('2024-04-08T12:00'), NOW),
    cell = (map, lat, lon) => map[Math.floor((lat + 90) / 10) * GRID[0] + Math.floor((lon + 180) / 10)] / 255;
  const noon = moonShadow(day, 13.5),
    morning = moonShadow(day, 10.5);
  assert.ok(cell(noon, 35, -85) > 0.7, 'early afternoon: dark over Tennessee');
  assert.ok(cell(morning, 35, -80) < 0.3, 'morning: light there');
  assert.ok(cell(morning, 10, -115) > 0.6, 'morning: dark over the Pacific');
  assert.equal(cell(noon, 25, 15), 0);
  assert.equal(moonShadow(day - 3, 13.5), null);
  assert.equal(moonShadow(pictureDay(at('2024-05-08T12:00'), NOW), 13.5), null); // a new moon without an eclipse
});
