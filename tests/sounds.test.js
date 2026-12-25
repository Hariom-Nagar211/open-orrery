// The recordings: every one has its file, its source and its credit, and is heard where it belongs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { SOUNDS, heard, kindOf, soundsAt } from '../site/js/data/sounds.js';
import { LANDINGS } from '../site/js/data/landings.js';

const folder = new URL('../site/sounds/', import.meta.url);

test('every sound has its file, and there are no others', async () => {
  const files = (await readdir(folder)).sort();
  assert.deepEqual(files, [...SOUNDS.map((s) => s.id), 'music'].map((id) => `${id}.mp3`).sort());
  let total = 0;
  for (const name of files) {
    const head = await readFile(new URL(name, folder));
    assert.ok(head.subarray(0, 3).toString() === 'ID3' || head[0] === 0xff, `${name} is not an MP3 file`);
    total += (await stat(new URL(name, folder))).size;
  }
  assert.ok(total < 6 * 1048576, `${(total / 1048576).toFixed(1)} MB is too much to load`);
});

test('every sound says what it is, who recorded it and where it comes from', async () => {
  const credits = await readFile(new URL('../CREDITS.md', import.meta.url), 'utf8');
  for (const s of SOUNDS) {
    for (const key of ['title', 'who', 'text', 'credit']) assert.ok(s[key], `${s.id} has no ${key}`);
    assert.ok(credits.includes(s.link), `${s.id} is not in CREDITS.md`);
    assert.ok(credits.includes(`\`${s.id}.mp3\``), `${s.id}.mp3 is not in CREDITS.md`);
  }
  assert.ok(credits.includes('`music.mp3`'));
});

test('only Mars has real sound, all others are signals', () => {
  for (const s of SOUNDS) assert.equal(kindOf(s), s.at === 'mars' ? 'Real sound' : 'Signal made audible', s.id);
});

test('a world is heard as the camera comes close, and only then', () => {
  for (const id of ['mars', 'earth', 'jupiter', 'saturn']) {
    const { from, to } = soundsAt(id)[0];
    assert.equal(heard({ id, height: from }).level, 1);
    assert.equal(heard({ id, height: to }), null);
    let before = 1;
    for (let h = from; h < to; h += 0.1) {
      const { level } = heard({ id, height: h });
      assert.ok(level <= before && level >= 0, `${id} gets louder farther away`);
      before = level;
    }
  }
  for (const id of ['venus', 'titan', 'moon', 'sun', 'voyager2']) assert.equal(heard({ id }), null);
  assert.equal(heard({ id: 'voyager1' }).level, 1);
});

test('wheels and helicopter are heard only at Perseverance, the wind everywhere else on Mars', () => {
  const ids = (found) => found.clips.map((s) => s.id);
  assert.deepEqual(ids(heard({ id: 'mars', height: 0.01, site: 'Perseverance' })), ['mars-wheels', 'mars-helicopter']);
  assert.deepEqual(ids(heard({ id: 'mars', height: 0.01, site: null })), ['mars-wind']);
  for (const s of SOUNDS.filter((x) => x.site)) assert.ok(LANDINGS[s.at].some((l) => l.name === s.site));
});
