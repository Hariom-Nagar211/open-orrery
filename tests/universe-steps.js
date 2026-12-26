// The journey beyond the Milky Way: the other galaxies, the oldest light, and the ride there and back. Part of browser.js.
const helpers = (run) =>
  run(`Object.assign(window, {
    U: {
      $: (id) => document.getElementById(id),
      settle: async (check, ms = 15000) => {
        for (const end = performance.now() + ms; performance.now() < end; await pause(50)) if (check()) return true;
        return false;
      },
      still: () => orrery.controls.enabled,
      go: async (id) => {
        orrery.travelTo(id);
        await pause(100);
        await U.settle(U.still);
        await pause(700);
      },
      home: async () => {
        orrery.focusOn(orrery.bodies.earth);
        await pause(100);
        await U.settle(U.still);
        await U.settle(() => orrery.state.scaleAnimStart < 0);
      },
      names: () => [...document.querySelectorAll('.star-name')].filter((e) => e.style.display !== 'none').map((e) => e.textContent),
      settings: () => JSON.stringify([orrery.state.scaleTo, orrery.state.speedIdx, orrery.state.playing]),
    },
  }); 1`);

export async function checkUniverse({ run, expect, forgive, offline }) {
  await helpers(run);

  // Without the galaxies there is a message, and the journey goes on. They come as soon as the connection is back.
  if (!offline) {
    const lost = await run(`(async () => {
      const real = window.fetch, out = {};
      window.fetch = async (...a) => { if (/deep-galaxies/.test(a[0])) throw new Error('No galaxies today'); return real(...a); };
      const had = orrery.journey.galaxies;
      await U.go('andromeda');
      out.told = had ? 'loaded before' : U.$('toast').textContent;
      out.there = orrery.journey.km > 2e19;
      window.fetch = real;
      out.back = await U.settle(() => orrery.journey.galaxies);
      return out;
    })()`);
    expect(
      /galaxies could not be loaded|loaded before/.test(lost.told) && lost.there && lost.back,
      `without the galaxies: ${JSON.stringify(lost)}`,
    );
    forgive(/No galaxies today/);
  }

  // Every station: its layer is there, the card speaks of it, and distance and light time part ways.
  const seen = await run(`(async () => {
    const out = {}, note = (id) => {
      const about = U.$('journey-about');
      out[id] = {
        far: U.$('journey-far').textContent, then: U.$('journey-then').textContent, names: U.names(),
        about: about.hidden ? '' : [...about.querySelectorAll('div')].filter((d) => !d.hidden).map((d) => d.dataset.about).join(),
        shown: [orrery.journey.beyond, orrery.journey.oldest, orrery.journey.outside].map((x) => +x.toFixed(2)),
        here: document.querySelector('#journey [aria-current]')?.dataset.station,
      };
    };
    for (const id of ['andromeda', 'virgo', 'web', 'edge']) {
      await U.go(id);
      // The Milky Way is drawn on the way there too, and may take a few seconds longer than the galaxies.
      await U.settle(() => orrery.journey.galaxy && orrery.journey[id === 'edge' ? 'edge' : 'galaxies'], 15000);
      await pause(900);
      note(id);
    }
    return out;
  })()`);
  const { andromeda, virgo, web, edge } = seen,
    all = JSON.stringify(seen);
  expect(
    andromeda.names.includes('Andromeda') && /^2\.\d+ million light-years/.test(andromeda.far),
    `Andromeda: ${all}`,
  );
  expect(andromeda.shown[2] > 0.9 && virgo.shown[2] === 0, `the Milky Way at Andromeda and at Virgo: ${all}`);
  expect(virgo.names.includes('Virgo Cluster'), `names at the Virgo Cluster: ${virgo.names}`);
  expect(web.names.includes('Coma Cluster') && /stretched/.test(web.then), `the web: ${JSON.stringify(web)}`);
  expect(
    /billion light-years/.test(edge.far) && /has not had the time/.test(edge.then) && edge.shown[1] === 1,
    `the edge: ${JSON.stringify(edge)}`,
  );
  expect(web.about === 'galaxies' && edge.about === 'edge', `how we know this: ${web.about}, ${edge.about}`);
  for (const id in seen) {
    expect(seen[id].here === id, `at ${id} the card is at ${seen[id].here}`);
    expect(!/Infinity|∞|NaN|undefined/.test(JSON.stringify(seen[id])), `${id}: ${JSON.stringify(seen[id])}`);
  }

  // As far out as it goes, nothing trembles, and turning the view moves the ring exactly with home.
  const steady = await run(`(async () => {
    const at = () => { const r = document.querySelector('.home-mark').getBoundingClientRect(); return [r.x + r.width / 2, r.y]; },
      o = orrery, first = at();
    let most = 0;
    for (let i = 0; i < 40; i++) {
      o.camera.position.applyAxisAngle(o.camera.up, 0.013);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const p = at();
      most = Math.max(most, Math.hypot(p[0] - first[0], p[1] - first[1]));
    }
    return most;
  })()`);
  expect(steady < 1, `home moves by ${steady.toFixed(1)} pixels while turning around it at the edge`);

  // A link brings back the same view.
  const link = await run(`(async () => {
    const far = orrery.journey.km, link = orrery.viewLink();
    await U.home();
    location.hash = link.slice(link.indexOf('#'));
    await U.settle(() => orrery.journey.km > far / 2);
    await pause(600);
    return { share: orrery.journey.km / far, link };
  })()`);
  expect(Math.abs(link.share - 1) < 0.01, `a link to the edge: ${JSON.stringify(link)}`);

  await run('U.home()');
}

export async function checkRide({ run, send, expect }) {
  await helpers(run);
  const press = async (type, more) => {
    await send('Input.dispatchMouseEvent', { type, x: 420, y: 300, ...more });
    await run('pause(120)');
  };

  // Every station in order, the fall home, and the settings from before.
  await run('U.home()');
  const ride = await run(`(async () => {
    const o = orrery, before = U.settings(), seen = [];
    let shrunk = false;
    o.ride.pace = 9;
    o.openJourney();
    await pause(100);
    await U.settle(U.still);
    U.$('journey-play').click();
    const label = (await pause(300), U.$('journey-play').textContent);
    await U.settle(() => {
      const s = document.querySelector('#journey [aria-current]')?.dataset.station;
      if (s && s !== seen.at(-1)) seen.push(s);
      if (o.ride.on && o.ride.home && o.state.scaleTo !== 1) shrunk = true;
      return !o.ride.on;
    }, 40000);
    await U.settle(() => o.state.scaleAnimStart < 0 && U.settings() === before, 6000);
    return { label, shrunk, seen: seen.join(), home: o.journey.km < 1e6, same: U.settings() === before, on: document.body.classList.contains('on-ride'), card: !U.$('journey').hidden };
  })()`);
  expect(
    ride.label === 'Stop' && !ride.shrunk && ride.home && ride.same && !ride.on && !ride.card,
    `the ride: ${JSON.stringify(ride)}`,
  );
  expect(
    /voyager1,proxima,sirius,radio,milkyway,andromeda,virgo,web,edge/.test(ride.seen) &&
      /edge,web.*milkyway.*moon/.test(ride.seen),
    `stations of the ride: ${ride.seen}`,
  );

  // Any touch hands over the controls right where one is, on the way out and while falling. Hiding the interface does not.
  const start = (from) =>
    run(`(async () => {
      orrery.ride.pace = 3;
      await U.go('${from}');
      U.$('journey-play').click();
      await pause(900);
      return orrery.ride.on && !orrery.controls.enabled;
    })()`);
  const state = () =>
    run(`(async () => {
      const a = orrery.journey.km;
      await pause(250);
      return { on: orrery.ride.on, still: orrery.controls.enabled, stays: Math.abs(orrery.journey.km / a - 1) < 0.01, km: a, card: !U.$('journey').hidden };
    })()`);
  const free = (s) => !s.on && s.still && s.stays && s.card && s.km > 1e16;
  for (const [how, from, act] of [
    [
      'a press',
      'radio',
      () =>
        press('mousePressed', { button: 'left', clickCount: 1 }).then(() =>
          press('mouseReleased', { button: 'left', clickCount: 1 }),
        ),
    ],
    ['Escape while falling', 'edge', () => send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape' })],
  ]) {
    const rode = await start(from);
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'h' });
    const hidden = await run(`[orrery.ride.on, document.body.classList.contains('ui-hidden')].join()`);
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'h' });
    await act();
    const s = await state();
    expect(rode && hidden === 'true,true' && free(s), `${how}: ${rode} ${hidden} ${JSON.stringify(s)}`);
  }
  // The wheel stops it too.
  await start('virgo');
  await press('mouseWheel', { deltaX: 0, deltaY: 100 });
  expect(!(await run('orrery.ride.on')), 'the wheel does not end the ride');

  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const calm = await run(`(async () => {
    const o = orrery;
    await U.go('milkyway');
    o.ride.pace = 6;
    U.$('journey-play').click();
    let flew = 0;
    const done = await U.settle(() => { if (o.ride.on && !o.controls.enabled && !o.ride.home) flew++; return !o.ride.on; }, 25000);
    await pause(400);
    return { done, flew, home: o.journey.km < 1e6 };
  })()`);
  await send('Emulation.setEmulatedMedia', { features: [] });
  expect(calm.done && calm.home && !calm.flew, `the ride with less motion: ${JSON.stringify(calm)}`);
  await run('orrery.ride.pace = 1; U.home()');
}

// How the ride begins, what may interrupt it, and what it does without its data.
export async function checkRideStarts({ run, send, expect }) {
  await helpers(run);
  // Pressed while the way to the first station is still being flown, it rides on from there. While staying at a station, home
  // and the names stay with the view. A link takes over, and the ride does not pull the camera away from there.
  const began = await run(`(async () => {
    const o = orrery, out = {};
    o.ride.pace = 1;
    o.openJourney();
    await pause(400);
    U.$('journey-play').click();
    await pause(500);
    out.on = o.ride.on;
    U.$('journey-play').click();
    for (const id of ['radio', 'andromeda']) {
      await U.go(id);
      const ring = () => { const r = document.querySelector('.home-mark').getBoundingClientRect(); return [r.x + r.width / 2 - innerWidth / 2, r.y + r.height / 2 - innerHeight / 2]; };
      const first = ring();
      o.ride.pace = 1;
      U.$('journey-play').click();
      o.ride.flight = {}; // as if it had just arrived here
      o.ride.stay = 9;
      let most = 0;
      for (let i = 0; i < 40; i++) {
        await new Promise(requestAnimationFrame);
        const p = ring();
        most = Math.max(most, Math.hypot(p[0] - first[0], p[1] - first[1]));
      }
      out[id] = [o.ride.on, +most.toFixed(1), document.querySelector('.home-mark').style.display !== 'none'].join();
      U.$('journey-play').click();
    }
    U.$('journey-play').click();
    location.hash = '#1/mars';
    await pause(1500);
    out.link = [o.ride.on, document.body.classList.contains('on-ride')].join();
    await U.settle(U.still);
    await U.home();
    return out;
  })()`);
  expect(began.on, 'Play does nothing while the first flight is under way');
  for (const id of ['radio', 'andromeda']) {
    const [on, moved, there] = began[id].split(',');
    expect(on === 'true' && moved < 2 && there === 'true', `home while staying at ${id}: ${began[id]}`);
  }
  expect(began.link === 'false,false', `the ride goes on after a link: ${began.link}`);

  // Clicked with a real mouse, the button does not keep the keys: Escape ends the ride and nothing else.
  const [x, y] = await run(`(async () => {
    await U.go('radio');
    orrery.ride.pace = 1;
    const r = U.$('journey-play').getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  })()`);
  for (const type of ['mousePressed', 'mouseReleased'])
    await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  await run('pause(600)');
  const rode = await run(`[orrery.ride.on, U.$('bodies').inert].join()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'F11' });
  const still = await run('orrery.ride.on');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape' });
  const after = await run(`(async () => {
    await pause(500);
    return [orrery.ride.on, U.$('bodies').inert, orrery.controls.enabled, orrery.journey.km > 9e14, !U.$('journey').hidden].join();
  })()`);
  expect(
    rode === 'true,true' && still && after === 'false,false,true,true,true',
    `clicked, then Escape: ${rode} ${still} ${after}`,
  );

  // Without the galaxies it says so and goes home, instead of showing an empty place.
  const bare = await run(`(async () => {
    const o = orrery, { galaxies } = o.journey, real = window.fetch;
    await U.go('milkyway');
    o.journey.galaxies = null;
    o.ride.pace = 9;
    U.$('journey-play').click();
    const told = await U.settle(() => /could not be loaded/.test(U.$('toast').textContent), 9000), far = o.journey.km;
    await U.settle(() => !o.ride.on, 9000);
    o.journey.galaxies = galaxies;
    o.ride.pace = 1;
    return { told, stayed: far < 2e19, home: o.journey.km < 1e6 };
  })()`);
  expect(bare.told && bare.stayed && bare.home, `the ride without galaxies: ${JSON.stringify(bare)}`);
}
