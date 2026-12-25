// The sums behind phones and tablets: taps, the sheet, the free part of the screen, and automatic quality.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Taps, centerOffset, roomFactor, settle } from '../site/js/core/layout.js';
import { Governor } from '../site/js/render/governor.js';

test('a finger may slip a little, a drag or a pinch is not a tap', () => {
  const t = new Taps();
  t.press(1, 100, 100, 0, true);
  t.move(1, 108, 104);
  assert.deepEqual(t.lift(1, 200), { x: 100, y: 100 });

  t.press(1, 100, 100, 0, true); // out and back again
  t.move(1, 160, 100);
  t.move(1, 101, 100);
  assert.equal(t.lift(1, 200), null);

  t.press(1, 100, 100, 0, true); // two fingers that hardly move
  t.press(2, 200, 100, 10, true);
  assert.equal(t.lift(1, 100), null);
  assert.equal(t.lift(2, 110), null);

  t.press(1, 100, 100, 0, true); // a long press
  assert.equal(t.lift(1, 800), null);

  t.press(1, 100, 100, 0); // the mouse is held to a stricter limit
  t.move(1, 106, 100);
  assert.equal(t.lift(1, 100), null);
});

test('a sheet settles where it was pushed', () => {
  const at = (height, speed) => settle({ height, speed, peek: 150, full: 480 });
  assert.equal(at(170, 0), 'peek');
  assert.equal(at(400, 0), 'full');
  assert.equal(at(200, 1.5), 'full');
  assert.equal(at(470, -1.5), 'peek');
  assert.equal(at(150, -1), 'closed');
  assert.equal(at(60, 0), 'closed');
});

test('the picture moves to the middle of the free part', () => {
  assert.deepEqual(centerOffset({ left: 0, top: 0, right: 400, bottom: 800 }, 400, 800), [0, 0]);
  assert.deepEqual(centerOffset({ left: 0, top: 60, right: 400, bottom: 340 }, 400, 800), [0, 200]); // up
  assert.deepEqual(centerOffset({ left: 0, top: 0, right: 500, bottom: 400 }, 800, 400), [150, 0]); // to the left
  assert.equal(roomFactor(1400, 700, 800, 0.75), 1); // a wide screen keeps its distances
  assert.ok(roomFactor(390, 560, 844, 0.75) > 1.5);
});

// Runs a made-up device for some seconds. `cost` is the time one frame takes at each level, in ms.
function play(governor, cost, seconds, from = 0) {
  const seen = [governor.level];
  let now = from;
  while (now < from + seconds * 1000) {
    now += Math.max(1000 / 60, cost(governor.level));
    const level = governor.frame(now);
    if (level !== seen.at(-1)) seen.push(level);
  }
  return { seen, now };
}

test('quality: a quick device climbs to the best level and stays', () => {
  const { seen } = play(new Governor({ levels: 6, level: 2 }), () => 5, 120);
  assert.deepEqual(seen, [2, 1, 0]);
});

test('quality: a slow device goes down and settles', () => {
  const g = new Governor({ levels: 6 }),
    cost = [40, 32, 26, 15, 12, 10];
  const { seen, now } = play(g, (l) => cost[l], 10);
  assert.deepEqual(seen, [0, 1, 2, 3]);
  // It may look again whether more is possible, but ever more rarely.
  const later = play(g, (l) => cost[l], 1800, now);
  assert.ok(later.seen.length <= 17, `${later.seen.length - 1} changes in half an hour`);
  assert.ok(later.seen.every((l) => l === 3 || l === 2));
  assert.ok(play(g, (l) => cost[l], 240, later.now).seen.length <= 3);
});

test('quality: a frame rate held down by something else does not cost sharpness', () => {
  const g = new Governor({ levels: 6 });
  play(g, () => 33.3, 30); // a battery saver: 30 frames per second whatever is drawn
  assert.equal(g.level, 0);
});

test('quality: hitches and a hidden page change nothing', () => {
  const g = new Governor({ levels: 6 });
  let now = 0;
  for (let i = 0; i < 1200; i++) {
    now += i % 12 === 0 ? 90 : 16.7;
    if (i % 300 === 299) now += 60000;
    assert.equal(g.frame(now), 0);
  }
});
