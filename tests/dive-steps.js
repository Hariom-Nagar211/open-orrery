// Into Saturn's rings and out again: the flight, moving by keys and wheel, the moments, links, leaving. Part of browser.js.
export async function checkDive({ run, expect }) {
  await run(`Object.assign(window, {
    until: async (check, ms = 9000) => {
      for (const end = performance.now() + ms; performance.now() < end; await pause(60)) if (check()) return true;
      return false;
    },
    key: (code, type = 'keydown') =>
      document.body.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true })),
    hold: async (code, ms = 500) => { key(code); await pause(ms); key(code, 'keyup'); await pause(150); },
  }); orrery.setScaleMode(false); orrery.focusOn(orrery.bodies.saturn, { fly: false }); 1`);
  const o = await run(`(async () => {
    const d = orrery.dive, out = {}, before = { speed: orrery.state.speedIdx, scale: orrery.state.scaleMode };
    await pause(300);
    document.querySelector('#info-content [data-dive="a"]').click();
    out.falls = await until(() => d.fall);
    const heights = [], s = orrery.bodies.saturn;
    out.wide = [45, orrery.camera.fov];
    const far = () => orrery.camera.position.distanceTo(s.pos) / s.R;
    heights.push(far());
    key('KeyW');
    out.lands = await until(() => (heights.push(far()), !d.fall), 14000);
    out.ring = far(); // in radii of Saturn
    out.jump = Math.max(...heights.slice(1).map((h, i) => Math.abs(Math.log(h / heights[i]))));
    out.keptStill = d.speed.length() === 0;
    out.pieces = d.pieces.count();
    out.text = document.getElementById('scope-text').textContent;
    out.hint = getComputedStyle(document.querySelector('#help .v-space')).display;
    // Moving: forward goes where you look, E up, and nobody can move into a piece.
    d.az = 0; d.alt = 0;
    const x = d.eye.x, z = d.eye.z;
    await hold('KeyW');
    out.inward = d.eye.x - x;
    await hold('KeyE');
    out.up = (d.eye.z - z) * d.up;
    const back = d.eye.x;
    document.getElementById('scene').querySelector('canvas').dispatchEvent(
      new WheelEvent('wheel', { deltaY: -240, clientX: 600, clientY: 300, bubbles: true, cancelable: true }));
    await pause(700);
    out.wheel = d.eye.x - back;
    const piece = [...d.pieces.seen].sort((p, q) => q[3] - p[3])[0];
    d.eye.x += piece[0]; d.eye.y += piece[1]; d.eye.z += piece[2];
    await pause(200);
    out.outside = Math.min(...[...d.pieces.seen].map((p) => Math.hypot(p[0], p[1], p[2]) - p[3]));
    // A name in the sky leads the eye there, not out of the rings.
    orrery.bodies.titan.labelEl.click();
    await pause(150);
    out.follows = d.track === orrery.bodies.titan && !!orrery.scope?.dive;
    d.track = null;
    // The letters keep their meaning after the speed slider was used, and the panel can still be read with the arrows.
    const slider = document.querySelector('#speed');
    slider.focus();
    const press = (code, k, at) => at.dispatchEvent(new KeyboardEvent('keydown', { code, key: k, bubbles: true, cancelable: true }));
    press('KeyS', 's', slider);
    await pause(150);
    key('KeyS', 'keyup');
    out.slider = !!orrery.scope?.dive;
    out.arrows = press('ArrowRight', 'ArrowRight', slider);
    slider.blur();
    // A link opens at the same spot, here from the dark side, looking up at the ring.
    d.eye.set(3, 4, d.up * -25); d.az = 30; d.alt = 20;
    orrery.state.playing && document.getElementById('btn-play').click();
    await pause(100);
    const link = orrery.viewLink().split('#')[1];
    orrery.focusOn(orrery.bodies.mars, { fly: false });
    await pause(300);
    out.left = !orrery.scope && !d.pieces && !document.body.classList.contains('in-rings');
    out.put = orrery.state.speedIdx === before.speed && orrery.state.scaleMode === before.scale;
    location.hash = link;
    const up = d.up;
    out.opens = await until(() => d.pieces && !d.fall);
    await pause(600);
    out.sameSide = d.up === up && document.getElementById('scope-text').textContent.endsWith('below');
    out.link = [link, orrery.viewLink().split('#')[1]];
    // Ten minutes a second
    document.getElementById('dive-about').click();
    await pause(200);
    document.getElementById('dive-clumps').click();
    const t = d.pieces.motion.time ?? 0, days = orrery.state.days;
    await pause(1500);
    out.runs = (orrery.state.days - days) * 1440; // minutes
    document.getElementById('dive-about').click();
    await pause(200);
    document.getElementById('dive-shadow').click();
    out.dark = await until(() => d.shine < 0.01, 20000);
    // Another place, then out with Escape.
    document.getElementById('dive-about').click();
    await pause(200);
    document.querySelector('#info-content [data-dive="c"]').click();
    out.other = await until(() => orrery.scope?.dive?.id === 'c' && d.pieces?.P.km < 90000);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    out.out = await until(() => !orrery.scope && !d.pieces);
    await pause(1500);
    out.back = far();
    // From the night side the flight goes around Saturn, not through it.
    const night = s.pos.clone().sub(orrery.bodies.sun.pos).normalize();
    orrery.controls.target.copy(s.pos);
    orrery.camera.position.copy(s.pos).addScaledVector(night, 3 * s.R);
    await pause(100);
    orrery.enterDive('c');
    await until(() => d.fall);
    out.nearest = 9;
    await until(() => ((out.nearest = Math.min(out.nearest, far())), !d.fall), 14000);
    document.getElementById('scope-exit').click();
    await until(() => !orrery.scope && !d.pieces);
    const u = s.rings.material.uniforms;
    out.rings = [u.uHole.value, u.uAbove.value, u.uGain.value].join();
    await until(() => document.querySelector('#info.open .info-name')?.textContent === 'Saturn');
    out.focus = document.querySelector('#info.open .info-name')?.textContent ?? null;
    return out;
  })()`);
  console.log('dive:', JSON.stringify(o));
  expect(o.falls && o.lands && o.jump < 1, `the flight into the rings fails: ${JSON.stringify(o)}`);
  expect(Math.abs(o.wide[1] - o.wide[0]) < 6, `the flight begins with a jump of the view: ${o.wide}`);
  expect(o.nearest > 1.05 && o.nearest < 2, `the flight from the night side comes within ${o.nearest} radii of Saturn`);
  expect(o.back > 2.5, `leaving ends ${o.back} radii from Saturn`);
  expect(o.follows, 'a click on a name leaves the rings');
  expect(o.slider && o.arrows, `keys after the speed slider: ${o.slider}, ${o.arrows}`);
  expect(o.sameSide, 'a link from below the ring opens upside down');
  expect(o.ring > 2.0 && o.ring < 2.35, `the flight ends ${o.ring} radii from Saturn, not in the A ring`);
  expect(o.keptStill, 'keys move the camera during the flight');
  expect(
    o.pieces.dots > 20000 && /above|inside/.test(o.text),
    `few pieces are drawn: ${JSON.stringify(o.pieces)}, ${o.text}`,
  );
  expect(o.hint === 'none', 'the keys of the solar system are listed inside the rings');
  expect(o.inward < -1 && o.up > 1 && o.wheel < -1, `keys or wheel do not move: ${o.inward}, ${o.up}, ${o.wheel}`);
  expect(o.outside > 0, `the camera is ${-o.outside} m inside a piece`);
  expect(o.left && o.put, 'leaving the rings does not put everything back');
  expect(o.opens && o.link[0] === o.link[1] && o.link[0].startsWith('1/rings/a?'), `a link into the rings: ${o.link}`);
  expect(o.runs > 8 && o.runs < 25, `ten minutes a second ran ${o.runs} minutes in 1.5 seconds`);
  expect(o.dark, 'Saturn’s shadow does not come');
  expect(
    o.other && o.out && o.rings === '0,0,1' && o.focus === 'Saturn',
    `another place or leaving fails: ${o.other}, ${o.out}, ${o.rings}, ${o.focus}`,
  );
}
