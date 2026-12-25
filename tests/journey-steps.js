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
    await J.settle(() => (J.wheel(1), orrery.journey.km > 9.4e15), 14000);
    await J.settle(() => orrery.journey.shown === 1, 5000);
    const r = { scale, ly: orrery.journey.km / 9.4607e12, shown: orrery.journey.shown, card: J.card(), ring: J.ring(), near: orrery.camera.near };
    J.key('Escape');
    await pause(100);
    await J.settle(J.still);
    await pause(700);
    return { ...r, after: { card: J.card(), ring: J.ring(), shown: orrery.journey.shown, far: J.far(), near: orrery.camera.near } };
  })()`);
  expect(out.scale[0] === 0 && out.scale[1] === 1, `zooming out left the scale at ${out.scale}`);
  expect(
    out.ly > 990 && out.ly < 1010 && out.shown === 1 && out.card && out.ring,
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
    for (const id of ['moon', 'neptune', 'voyager1', 'proxima', 'radio']) {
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
