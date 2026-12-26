// The journey outward, as a visitor makes it. Part of browser.js, on a page that has not loaded the stars yet.
const helpers = (run) =>
  run(`Object.assign(window, {
    J: {
      far: () => orrery.camera.position.distanceTo(orrery.controls.target),
      card: () => !document.getElementById('journey').hidden,
      settle: async (check, ms = 12000) => {
        for (const end = performance.now() + ms; performance.now() < end; await pause(50)) if (check()) return true;
        return false;
      },
      still: () => orrery.controls.enabled,
      key: (key) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })),
      wheel: async (steps, way = 1) => {
        for (let i = 0; i < steps; i++) {
          orrery.renderer.domElement.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 * way, bubbles: true, cancelable: true }));
          await pause(20);
        }
      },
      ring: () => {
        const e = document.querySelector('.home-mark');
        return !!e && e.style.display !== 'none';
      },
    },
  }); 1`);

// `cut(on)` makes every request for the stars fail, or lets them through again.
export async function checkJourney({ run, expect, cut, forgive, offline }) {
  await helpers(run);

  // Without the stars there is a message, and one comes back to the planets.
  if (!offline) {
    await cut(true);
    const lost = await run(`(async () => {
      orrery.travelTo('voyager1');
      const told = await J.settle(() => /stars could not be loaded/.test(document.querySelector('#toast.show')?.textContent ?? ''));
      await pause(300);
      await J.settle(J.still);
      return { told, far: J.far(), stars: !!orrery.journey.stars };
    })()`);
    expect(lost.told && !lost.stars && lost.far < 3e6, `without the stars: ${JSON.stringify(lost)}`);
    await cut(false);
    forgive(/deep-stars|ERR_BLOCKED|Failed to fetch|Failed to load/);
  }

  // Trying again over a slow connection: the flight goes on, without a stop or a jump.
  if (!offline) {
    const slow = await run(`(async () => {
      const real = window.fetch;
      window.fetch = async (...a) => {
        if (/deep-stars/.test(a[0])) await pause(9000);
        return real(...a);
      };
      orrery.travelTo('proxima');
      let last = null, jump = 1;
      for (const end = performance.now() + 14000; performance.now() < end && !orrery.journey.stars; ) {
        await new Promise(requestAnimationFrame);
        if (last) jump = Math.max(jump, orrery.journey.km / last);
        last = orrery.journey.km;
      }
      window.fetch = real;
      return { jump, ly: orrery.journey.km / 9.4607e12, stars: !!orrery.journey.stars };
    })()`);
    expect(slow.stars && slow.ly > 4 && slow.jump < 1.6, `over a slow connection: ${JSON.stringify(slow)}`);
  }

  // From the start view by wheel alone, all the way out and back.
  const out = await run(`(async () => {
    J.key('Escape');
    orrery.setScaleMode(false);
    await pause(2600);
    await J.settle(J.still);
    const scale = [orrery.state.scaleTo];
    await J.wheel(40);
    await pause(2600);
    scale.push(orrery.state.scaleT);
    await J.settle(() => (J.wheel(1), orrery.journey.km > 3.74e18), 20000);
    await J.settle(() => orrery.journey.shown === 1, 5000);
    const r = { scale, ly: orrery.journey.km / 9.4607e12, shown: orrery.journey.shown, card: J.card(), ring: J.ring(), near: orrery.camera.near };
    await J.settle(() => (J.wheel(3), orrery.journey.km > 3.75e24), 25000);
    await pause(1500);
    r.end = orrery.journey.km / 9.4607e12;
    J.key('Escape');
    await pause(100);
    await J.settle(J.still);
    await pause(700);
    return { ...r, after: { card: J.card(), ring: J.ring(), shown: orrery.journey.shown, far: J.far(), near: orrery.camera.near } };
  })()`);
  expect(out.scale[0] === 0 && out.scale[1] === 1, `zooming out left the scale at ${out.scale}`);
  expect(
    out.ly > 390000 && out.end > 3.9e11 && out.end < 4.001e11 && out.shown === 1 && out.card && out.ring,
    `at the far end: ${JSON.stringify(out)}`,
  );
  const { after } = out;
  expect(
    !after.card && !after.ring && !after.shown && after.far < 3e6 && after.near === 1e-5,
    `Esc from the stars leaves ${JSON.stringify(after)}`,
  );

  // Every station: the camera stands where it should, and home and the station are both in the picture.
  const seen = await run(`(async () => {
    const out = {};
    for (const id of ['moon', 'neptune', 'voyager1', 'proxima', 'sirius', 'radio', 'milkyway']) {
      orrery.travelTo(id);
      await pause(100);
      await J.settle(J.still);
      await pause(400);
      const now = document.querySelector('#journey [aria-current]')?.dataset.station;
      out[id] = { now, ring: J.ring(), card: J.card(), title: document.getElementById('journey-far').textContent };
    }
    return out;
  })()`);
  for (const [id, s] of Object.entries(seen))
    expect(
      s.now === id && s.card && s.ring === !['moon', 'neptune'].includes(id),
      `station ${id}: ${JSON.stringify(s)}`,
    );
}

// The second half, which can run in a page of its own.
export async function checkLeaving({ run, expect }) {
  await helpers(run);

  // Leaving toward a world, a telescope event, the city sky and a stop each ends the journey.
  const left = await run(`(async () => {
    const out = {}, clean = () => !J.card() && !J.ring() && !orrery.journey.shown;
    const from = async (name, go, there) => {
      orrery.travelTo('proxima');
      await pause(100);
      await J.settle(J.still);
      go();
      const arrived = await J.settle(there);
      await pause(900);
      out[name] = [arrived, clean(), getComputedStyle(document.getElementById('info')).display !== 'none'];
    };
    await from('mars', () => orrery.focusOn(orrery.bodies.mars), () => J.still());
    await from('event', () => orrery.playEvent(orrery.events.find((e) => e.scope)), () => orrery.scope);
    await from('stop', () => orrery.enterStand('apollo17'), () => orrery.scope?.stand);
    J.key('Escape');
    await pause(100);
    await J.settle(J.still);
    out.back = [orrery.camera.fov, orrery.scope, document.getElementById('view').classList.contains('collapsed')];
    return out;
  })()`);
  for (const id of ['mars', 'event', 'stop']) expect(left[id].every(Boolean), `leaving for ${id}: ${left[id]}`);
  expect(left.back[0] === 45 && !left.back[1] && !left.back[2], `after the journey: ${JSON.stringify(left.back)}`);

  // A link opens the same place among the stars.
  const link = await run(`(async () => {
    orrery.travelTo('proxima');
    await pause(100);
    await J.settle(J.still);
    const link = orrery.viewLink(), a = orrery.camera.position.clone().sub(orrery.bodies.earth.pos);
    J.key('Escape');
    await pause(100);
    await J.settle(J.still);
    location.hash = link.slice(link.indexOf('#'));
    const there = await J.settle(() => orrery.journey.km > 3e13);
    await J.settle(() => orrery.journey.shown === 1);
    const b = orrery.camera.position.clone().sub(orrery.bodies.earth.pos), r = { there, turn: (a.angleTo(b) * 180) / Math.PI, far: b.length() / a.length(), card: J.card() };
    J.key('Escape');
    await pause(100);
    await J.settle(J.still);
    return r;
  })()`);
  expect(
    link.there && link.card && link.turn < 0.05 && Math.abs(link.far - 1) < 1e-4,
    `the link leads to ${JSON.stringify(link)}`,
  );

  // By keyboard: J opens and closes, and the stations are buttons.
  const keys = await run(`(async () => {
    J.key('j');
    await pause(200);
    const open = J.card();
    await J.settle(J.still);
    const b = [...document.querySelectorAll('#journey button')].every((x) => x.textContent.trim() || x.ariaLabel);
    J.key('j');
    await pause(200);
    const closed = !J.card();
    J.key('Escape');
    await pause(100);
    await J.settle(J.still);
    orrery.setScaleMode(false);
    await pause(2600);
    return { open, closed, named: b };
  })()`);
  expect(keys.open && keys.closed && keys.named, `by keyboard: ${JSON.stringify(keys)}`);
}

// The stars in three dimensions take over from the flat sky without anyone noticing: the same light from the same places.
export async function checkSky({ run, expect }) {
  await helpers(run);
  const sky = await run(`(async () => {
    orrery.state.days = 9855; // late in 2026: earlier checks may leave a date before Voyager 1
    orrery.travelTo('voyager1');
    await J.settle(() => orrery.journey.stars);
    await J.settle(J.still);
    const s = orrery.state, before = { ...s.show }, c = orrery.camera, e = orrery.bodies.earth.pos;
    for (const key of ['sky', 'orbits', 'belt', 'kuiper', 'craft', 'labels']) s.show[key] = false;
    s.playing = false;
    const worlds = Object.values(orrery.bodies).map((b) => b.group).filter((x) => x?.visible);
    for (const w of worlds) w.visible = false;
    const dir = c.position.clone().sub(e).normalize(), W = 480, H = 270;
    const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    Object.assign(g.canvas, { width: W, height: H });
    // The light in each of 12 x 7 tiles, without the planets in the middle.
    const look = async (au) => {
      c.position.copy(e).addScaledVector(dir, au * 14959.787);
      await pause(700); // longer than the fade
      orrery.tick();
      g.drawImage(orrery.renderer.domElement, 0, 0, W, H);
      const d = g.getImageData(0, 0, W, H).data, tiles = new Array(84).fill(0);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
        if (Math.hypot(x - W / 2, y - H / 2) > 60) tiles[12 * Math.floor((7 * y) / H) + Math.floor((12 * x) / W)] += d[4 * (W * y + x) + 1];
      return { tiles, all: tiles.reduce((p, q) => p + q, 0), shown: orrery.journey.shown };
    };
    const flat = await look(95), half = await look(200), deep = await look(400);
    Object.assign(s.show, before);
    s.playing = true;
    for (const w of worlds) w.visible = true;
    J.key('Escape');
    await pause(100);
    await J.settle(J.still);
    const alike = (p, q) => {
      const n = (t) => Math.sqrt(t.reduce((x, y) => x + y * y, 0));
      return p.tiles.reduce((x, y, i) => x + y * q.tiles[i], 0) / n(p.tiles) / n(q.tiles);
    };
    return { shown: [flat.shown, half.shown, deep.shown], light: [half.all / flat.all, deep.all / flat.all], alike: alike(flat, deep) };
  })()`);
  expect(
    sky.shown[0] === 0 && sky.shown[1] > 0 && sky.shown[1] < 1 && sky.shown[2] === 1,
    `the stars take over at ${sky.shown}`,
  );
  // Two pictures of the same flat sky differ by 1% in light and match to 0.96, as stars fall between the pixels.
  // The shrinking glow of the Sun takes a few percent more with it.
  expect(
    sky.light.every((x) => Math.abs(x - 1) < 0.08),
    `the sky changes its light by ${sky.light}`,
  );
  expect(sky.alike > 0.95, `the sky changes its pattern: ${sky.alike}`);
  return sky;
}

// The reconstruction of the Milky Way takes over from the photographed band, and is gone again at home.
export async function checkMilkyWay({ run, expect }) {
  await helpers(run);
  const r = await run(`(async () => {
    const o = orrery, out = {}, j = o.journey, c = o.camera, e = o.bodies.earth.pos, LY = 9.4607e8;
    const names = () => [...document.querySelectorAll('.star-name.region')].filter((x) => x.style.display !== 'none').map((x) => x.textContent);
    const about = () => !document.getElementById('journey-about').hidden;
    o.travelTo('proxima');
    await pause(100);
    await J.settle(J.still);
    out.near = [j.outside, about()];
    o.travelTo('milkyway');
    await pause(100);
    await J.settle(J.still);
    await J.settle(() => j.outside === 1);
    await pause(400);
    out.there = [j.outside, about(), J.ring()];
    out.names = names();
    o.state.show.labels = false;
    await pause(400);
    out.unnamed = names().length;
    o.state.show.labels = true;

    // Nothing trembles, although the numbers are as large as 1e14.
    const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    Object.assign(g.canvas, { width: 320, height: 180 });
    const look = () => {
      o.tick();
      g.drawImage(o.renderer.domElement, 0, 0, 320, 180);
      return g.getImageData(0, 0, 320, 180).data;
    };
    const light = (d) => d.reduce((x, y, i) => (i % 4 === 1 ? x + y : x), 0) / (d.length / 4);
    const speed = o.state.playing;
    o.state.playing = false;
    await pause(1500);
    const a = look();
    await pause(200);
    const b = look();
    out.still = a.reduce((x, y, i) => x + Math.abs(y - b[i]), 0) / a.length;
    out.bright = light(b);

    // On the way back there is no jump in brightness anywhere.
    const dir = c.position.clone().sub(e).normalize();
    out.jump = 0;
    let last = null;
    for (let ly = 60000; ly > 500; ly /= 1.12) {
      c.position.copy(e).addScaledVector(dir, ly * LY);
      await pause(120);
      const now = light(look());
      if (last !== null) out.jump = Math.max(out.jump, Math.abs(now - last));
      last = now;
    }
    o.state.playing = speed;
    await J.settle(() => j.outside === 0, 2000);
    out.inside = [j.outside, about()];

    // With the Milky Way switched off, there is still a galaxy to be seen from outside.
    o.state.show.sky = false;
    o.travelTo('milkyway');
    await pause(100);
    await J.settle(J.still);
    await pause(700);
    out.off = light(look());
    o.state.show.sky = true;

    // Through the telescope there is a sky, also when one comes from out there.
    const sky = j.galaxy.root.parent.userData;
    o.playEvent(o.events.find((x) => x.scope));
    await J.settle(() => o.scope);
    await pause(500);
    out.scope = [sky.stars.visible, sky.mw.material.color.r, j.outside];
    J.key('Escape');
    await pause(100);
    await J.settle(J.still);
    await pause(300);
    o.travelTo('milkyway');
    await pause(100);
    await J.settle(J.still);
    await pause(700);

    // A link leads to the same place.
    const link = o.viewLink(), p = c.position.clone().sub(e);
    J.key('Escape');
    await pause(100);
    await J.settle(J.still);
    await pause(300);
    out.home = [j.outside, J.card(), names().length];
    location.hash = link.slice(link.indexOf('#'));
    await J.settle(() => j.outside === 1);
    await J.settle(J.still);
    const q = c.position.clone().sub(e);
    out.link = [(p.angleTo(q) * 180) / Math.PI, q.length() / p.length()];
    J.key('Escape');
    await pause(100);
    await J.settle(J.still);
    return out;
  })()`);
  const same = (list, ...want) => JSON.stringify(list) === JSON.stringify(want);
  expect(same(r.near, 0, false), `among the stars the reconstruction shows: ${r.near}`);
  expect(same(r.there, 1, true, true), `outside: galaxy, sources, ring ${r.there}`);
  expect(same(r.scope, true, 0.5, 0), `through the telescope: stars, band, galaxy ${r.scope}`);
  expect(
    r.names.includes('Galactic center') && r.names.length > 3 && !r.unnamed,
    `names: ${r.names}, off ${r.unnamed}`,
  );
  expect(r.bright > 4 && r.off > 4, `the galaxy is dark: ${r.bright}, ${r.off}`);
  expect(r.still < 0.3, `the picture trembles by ${r.still}`);
  expect(r.jump < 8, `the brightness jumps by ${r.jump}`);
  expect(same(r.inside, 0, false) && same(r.home, 0, false, 0), `back: ${r.inside}, home: ${r.home}`);
  expect(r.link[0] < 0.05 && Math.abs(r.link[1] - 1) < 1e-4, `the link leads elsewhere: ${r.link}`);
  return r;
}

// The sources can be read to the end on every screen, and opened by keyboard.
export async function checkSources({ run, send, expect }) {
  await helpers(run);
  for (const [station, width, height] of [
    ['milkyway', 1366, 650],
    ['milkyway', 844, 390],
    ['milkyway', 390, 844],
    ['web', 390, 844],
    ['web', 844, 390],
    ['edge', 1366, 650],
    ['edge', 390, 844],
  ]) {
    await run(`(async () => {
      orrery.travelTo('${station}');
      await pause(100);
      await J.settle(J.still);
      await J.settle(() => orrery.journey[{ milkyway: 'outside', web: 'beyond', edge: 'oldest' }['${station}']] === 1);
      await pause(300);
    })()`);
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 1000 });
    const r = await run(`(async () => {
      const panel = document.getElementById('journey'), about = document.getElementById('journey-about');
      const box = (e) => e.getBoundingClientRect(), hit = (e) => {
        const b = box(e), x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2;
        const top = document.elementFromPoint(x, y);
        return e.contains(top) || top?.contains(e) || 'covered by ' + (top?.closest('[id]')?.id ?? 'nothing');
      };
      document.getElementById('bodies').classList.remove('show'); // open from the start on tablets, not on phones
      await pause(500);
      about.open = true;
      await pause(500);
      const out = { top: box(panel).top >= 0, bottom: box(panel).bottom <= innerHeight };
      const end = about.querySelector('div:not([hidden])').lastElementChild;
      end.scrollIntoView({ block: 'nearest' });
      await pause(100);
      out.end = hit(end);
      out.close = hit(document.getElementById('journey-close'));
      about.firstElementChild.scrollIntoView({ block: 'nearest' });
      await pause(100);
      out.fold = hit(about.firstElementChild);
      about.open = false;
      return out;
    })()`);
    expect(
      Object.values(r).every((x) => x === true),
      `sources of ${station} at ${width}x${height}: ${JSON.stringify(r)}`,
    );
  }
  await send('Emulation.clearDeviceMetricsOverride');
  await run(`(async () => {
    J.key('Escape');
    await pause(100);
    await J.settle(J.still);
  })()`);
}

// Space belongs to the sources while they have the focus. A real key press also starts the music, so this comes after
// the checks of the sound.
export async function checkSourcesKey({ run, send, expect }) {
  await helpers(run);
  const before = await run(`(async () => {
    orrery.travelTo('milkyway');
    await pause(100);
    await J.settle(J.still);
    await J.settle(() => !document.getElementById('journey-about').hidden);
    document.querySelector('#journey-about summary').focus();
    return orrery.state.playing;
  })()`);
  const press = (type, extra) =>
    send('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32, ...extra });
  await press('keyDown', { text: ' ' });
  await press('keyUp');
  const r = await run(`(async () => {
    await pause(200);
    const about = document.getElementById('journey-about'), open = about.open, playing = orrery.state.playing;
    about.open = false;
    J.key('Escape');
    await pause(100);
    await J.settle(J.still);
    return { open, playing };
  })()`);
  expect(r.open && r.playing === before, `Space on the sources: ${JSON.stringify(r)}`);
}

// Whatever ends the journey puts scale, speed and cards back. Starts in the compressed scale at one day per second.
export async function checkReturns({ run, expect }) {
  await helpers(run);
  const r = await run(`(async () => {
    const o = orrery, s = o.state, out = {}, $ = (id) => document.getElementById(id);
    const shows = (id) => getComputedStyle($(id)).display !== 'none' && $(id).classList.contains('open');
    const arrive = async () => {
      await pause(100);
      await J.settle(J.still);
      await pause(150);
    };
    const home = async () => {
      J.key('Escape');
      await arrive();
      await J.settle(() => s.scaleAnimStart < 0);
      o.setScaleMode(false);
      await J.settle(() => s.scaleT === 0);
    };
    const go = async (id) => {
      o.travelTo(id);
      await arrive();
      await J.settle(() => s.scaleT === 1);
    };
    const belts = () => o.belts().map((p) => p.material.uniforms.uOpacity.value);
    await home();
    const usual = s.speedIdx;

    // An old card does not come back, and Esc brings back the scale and the speed.
    o.focusOn(o.bodies.mars);
    await arrive();
    await go('moon');
    const slow = s.speedIdx;
    $('journey-close').click();
    await pause(200);
    out.oldCard = shows('info');
    J.key('Escape');
    await arrive();
    await J.settle(() => s.scaleT === 0, 4000);
    out.esc = [s.scaleT, slow < usual, s.speedIdx === usual];

    // At later stations time runs as before.
    await go('moon');
    await go('neptune');
    out.later = s.speedIdx === usual;

    // The other scale ends it.
    J.key('t');
    await J.settle(() => s.scaleT === 0, 4000);
    await pause(300);
    out.scale = [J.card(), ...belts()];

    // Earth and an event at Earth show their own cards.
    await go('voyager1');
    o.focusOn(o.bodies.earth);
    await arrive();
    await pause(200);
    out.earth = [J.card(), shows('info')];
    await go('voyager1');
    o.playEvent(o.events.find((e) => e.id === 'webb-launch'));
    await J.settle(() => $('info').textContent.includes('Webb'));
    await pause(500);
    out.event = [J.card(), shows('info'), ...belts()];
    await home();

    // The Sun stays in view at its station.
    await go('sun');
    await pause(7000);
    const p = o.bodies.sun.pos.clone().project(o.camera);
    out.sun = Math.abs(p.x) < 0.7 && Math.abs(p.y) < 0.7 && p.z < 1;

    // Closed during the flight it stays closed.
    o.travelTo('voyager1');
    await pause(500);
    $('journey-close').click();
    await arrive();
    out.closed = J.card();

    // Home stays in the middle: no panning out here.
    J.key('Escape');
    await arrive();
    o.travelTo('voyager1');
    await arrive();
    o.focusNothing();
    o.controls.enablePan = true; // as in the overview
    await pause(200);
    out.pan = o.controls.enablePan;
    await home();

    // To the other scale and back, the overview is where it was.
    o.setScaleMode(true);
    await J.settle(() => s.scaleT === 1);
    o.camera.position.setLength(40 * 14959.787);
    await pause(200);
    o.setScaleMode(false);
    await J.settle(() => s.scaleT === 0);
    o.setScaleMode(true);
    await J.settle(() => s.scaleT === 1);
    await pause(100);
    out.backAndForth = J.far() / 14959.787;
    // It also stays in the compressed scale until one zooms out further.
    o.setScaleMode(false);
    await pause(3500);
    out.stays = s.scaleTo === 0;
    await J.wheel(3);
    await pause(500);
    out.goesOn = s.scaleTo === 1;
    await pause(2500);
    await home();

    // Ten turns of the wheel at once.
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < 14; k++) o.renderer.domElement.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }));
      await pause(50);
    }
    out.fast = s.scaleTo;
    await pause(2500);
    await home();
    return out;
  })()`);
  const all = (list, ...want) => list.length === want.length && want.every((x, i) => Math.abs(list[i] - x) < 1e-6);
  expect(!r.oldCard, 'the card of Mars comes back after the journey');
  expect(all(r.esc, 0, true, true), `Esc leaves scale, slowed, speed at ${r.esc}`);
  expect(r.later, 'time stays slow after the Moon');
  expect(all(r.scale, false, 1, 1, 1, 1), `in the compressed scale: panel, belts ${r.scale}`);
  expect(all(r.earth, false, true), `at Earth: panel, card ${r.earth}`);
  expect(all(r.event, false, true, 1, 1, 1, 1), `during an event: panel, card, belts ${r.event}`);
  expect(r.sun, 'the Sun leaves the picture at its station');
  expect(!r.closed, 'the closed panel opens again');
  expect(!r.pan, 'the view can be moved away from home among the stars');
  expect(Math.abs(r.backAndForth - 40) < 0.5, `40 AU become ${r.backAndForth}`);
  expect(r.stays && r.goesOn, `a wide view after changing back: stays ${r.stays}, goes on ${r.goesOn}`);
  expect(r.fast === 1, 'a fast wheel does not lead to true scale');
}

// On a phone held upright, and for people who want less motion.
export async function checkSmall({ run, send, expect }) {
  await helpers(run);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const r = await run(`(async () => {
    const o = orrery, out = {}, $ = (id) => document.getElementById(id);
    await pause(400);
    $('btn-more').click();
    await pause(300);
    $('btn-journey').click();
    await pause(400);
    out.drawer = $('view').classList.contains('show');
    await J.settle(J.still);
    await pause(300);
    const now = () => document.querySelector('#journey [aria-current]');
    out.first = now()?.dataset.station;
    const row = document.querySelector('.journey-line'), inside = (e) => {
      const a = e.getBoundingClientRect(), b = $('journey').getBoundingClientRect();
      return a.left >= b.left && a.right <= b.right;
    };
    row.scrollLeft = 0;
    out.home = inside($('journey-home'));
    row.scrollLeft = 5000;
    out.last = inside(document.querySelector('[data-station=edge]'));
    row.scrollLeft = 0;
    o.travelTo('proxima');
    await pause(100);
    await J.settle(J.still);
    await pause(600);
    out.current = now()?.dataset.station === 'proxima' && inside(now());
    // The star just passed is close to home in a narrow picture, but there is room for both names.
    const named = (star) =>
      [...document.querySelectorAll('.star-name')].some((x) => x.style.display !== 'none' && x.textContent === star);
    out.names = [named('Proxima Centauri')];
    o.travelTo('sirius');
    await pause(100);
    await J.settle(J.still);
    await pause(600);
    out.names.push(named('Sirius'));
    $('btn-more').click();
    await pause(300);
    $('btn-journey').click();
    await pause(300);
    out.again = $('view').classList.contains('show');
    J.key('Escape');
    await pause(100);
    await J.settle(J.still);
    return out;
  })()`);
  await send('Emulation.clearDeviceMetricsOverride');
  expect(r.names.every(Boolean), `names of the nearest stars on a phone: ${r.names}`);
  expect(!r.drawer && !r.again, 'the drawer stays open over the journey');
  expect(r.first === 'neptune', `on a phone the first station is ${r.first}`);
  expect(r.home && r.last && r.current, `the row of stations does not scroll: ${JSON.stringify(r)}`);

  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const calm = await run(`(async () => {
    const o = orrery, out = {};
    await pause(300);
    await J.settle(() => o.state.scaleAnimStart < 0); // the scale from before the journey is on its way back
    const before = o.camera.position.length();
    o.travelTo('radio');
    await pause(80);
    out.waits = Math.abs(o.camera.position.length() / before - 1) < 0.05;
    o.focusOn(o.bodies.mars);
    await pause(900);
    await J.settle(J.still);
    out.mars = o.journey.km < 5e8;
    o.travelTo('proxima');
    await J.settle(() => o.journey.km > 3e13);
    out.there = o.journey.km > 3e13 && J.card();
    J.key('Escape');
    await pause(100);
    await J.settle(J.still);
    return out;
  })()`);
  await send('Emulation.setEmulatedMedia', { features: [] });
  expect(calm.waits && calm.mars && calm.there, `with less motion: ${JSON.stringify(calm)}`);

  // From a stop, the way out leads through black.
  const stop = await run(`(async () => {
    const o = orrery;
    o.enterStand('apollo17');
    await J.settle(() => o.scope?.stand);
    await pause(500);
    J.key('j');
    await pause(60);
    const waits = !!o.scope && document.getElementById('fade').classList.contains('on');
    await J.settle(() => !o.scope);
    await pause(100);
    await J.settle(J.still);
    const card = J.card();
    J.key('Escape');
    await pause(100);
    await J.settle(J.still);
    return { waits, card };
  })()`);
  expect(stop.waits && stop.card, `from a stop: ${JSON.stringify(stop)}`);
}
