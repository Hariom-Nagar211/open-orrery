// The map of the oldest light, and the way it is put on the sky.
import assert from 'node:assert/strict';
import test from 'node:test';
import { EDGE_FS } from '../site/js/render/universe-shaders.js';

// Maps are turned over when they are loaded: v = 0 is the south pole (see render/maps.js).
test('the south of the oldest light is in the south', () => {
  const v = EDGE_FS.match(/textureLod\(uMap, vec2\(fract\(lon\), ([^)]*)\)/)?.[1];
  assert.equal(v, '0.5 + lat');
});
