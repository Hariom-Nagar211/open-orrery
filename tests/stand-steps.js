// Standing at the stops on the Moon and Mars, as a visitor does it. Part of browser.js.
// `cut(on)` makes every request for the ground fail, or lets them through again.
export async function checkStops({ run, wait, expect, cut, forgive, offline }) {
  await run(`Object.assign(window, {
    at: () => orrery.scope?.stand?.id ?? null,
    till: async (check, ms = 9000) => {
      for (const end = performance.now() + ms; performance.now() < end; await pause(60)) if (check()) return true;
      return false;
    },
    press: (key) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })),
    toastText: () => document.querySelector('#toast.show')?.textContent ?? '',
  }); 1`);

  // The switches of the city sky belong to it alone.
  expect(
    await run(`[...document.querySelectorAll('.v-sky')].every((e) => getComputedStyle(e).display === 'none')`),
    'switches of the city sky show in space',
  );

  // From the card of a landing site.
  const enter = await run(`(async () => {
    const out = {};
    for (const [world, name] of [['mars', 'Perseverance'], ['moon', 'Apollo 17']]) {
      orrery.focusOn(orrery.bodies[world], { fly: false });
      await till(() => document.querySelector('#spots button'));
      [...document.querySelectorAll('#spots button')].find((b) => b.innerText.includes(name))?.click();
      await till(() => document.getElementById('place-stand'));
      const button = document.getElementById('place-stand');
      if (button) {
        button.focus();
        button.click();
      }
      await till(() => at());
      await pause(500);
      out[world] = at();
      out.focus = document.activeElement?.className;
    }
    return out;
  })()`);
  expect(enter.mars === 'perseverance' && enter.moon === 'apollo17', `"Stand here" leads to ${JSON.stringify(enter)}`);

  expect(enter.focus === 'info-name', `after "Stand here" the keyboard is at ${enter.focus}`);

  // All six, each with a picture that is neither black nor white, and ground in its lower half.
  const stops = ['apollo17', 'shorty', 'north-massif', 'perseverance', 'delta', 'lookout-hill'];
  const seen = await run(`(async () => {
    const out = [], c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    c.canvas.width = c.canvas.height = 40;
    for (const id of ${JSON.stringify(stops)}) {
      const t0 = performance.now();
      orrery.enterStand(id, { days: orrery.utcDays({ apollo17: '1972-12-11T19:55', shorty: '1972-12-13T04:30', 'north-massif': '1972-12-14T00:20', perseverance: '2021-02-18T20:55', delta: '2022-04-13T21:00', 'lookout-hill': '2024-12-10T21:00' }[id]) });
      await till(() => at() === id);
      const ms = Math.round(performance.now() - t0);
      await pause(500);
      orrery.stand.alt = 0;
      orrery.tick();
      c.drawImage(orrery.renderer.domElement, 0, 0, 40, 40);
      const mean = (y0, y1) => {
        const d = c.getImageData(0, y0, 40, y1 - y0).data;
        let s = 0;
        for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
        return Math.round((s / d.length) * (4 / 3));
      };
      const low = mean(26, 40), high = mean(0, 8), { fov } = orrery.scope;
      // Down to your feet, there is ground everywhere.
      Object.assign(orrery.stand, { alt: -35 });
      orrery.scope.fov = 100;
      orrery.tick();
      c.drawImage(orrery.renderer.domElement, 0, 0, 40, 40);
      const feet = Math.min(...[34, 35, 36, 37, 38, 39].map((y) => c.getImageData(20, y, 1, 1).data[0]));
      orrery.scope.fov = fov;
      out.push({ id, at: at(), ms, low, high, feet, sun: Math.round(orrery.stand.sunAlt) });
    }
    return out;
  })()`);
  for (const s of seen) {
    console.log(`${s.id}: there after ${s.ms} ms, Sun ${s.sun}° high, ground ${s.low} and sky ${s.high} of 255`);
    expect(s.at === s.id, `${s.id} does not come up`);
    expect(s.sun > 5, `it is not day at ${s.id}`);
    expect(s.low > 25 && s.low < 235, `the ground at ${s.id} is too dark or too bright: ${s.low}`);
    expect(s.feet > 25, `there is a hole in the ground at ${s.id}: ${s.feet}`);
    const moon = stops.indexOf(s.id) < 3;
    expect(moon ? s.high < 12 : s.high > 40 && s.high < 245, `the sky at ${s.id} is wrong: ${s.high}`);
  }

  // Looking around and zooming, moments, sound.
  const use = await run(`(async () => {
    const out = {}, { stand } = orrery;
    const az = stand.az, canvas = orrery.renderer.domElement,
      point = (type, x) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: x, clientY: 400, button: 0, buttons: 1, bubbles: true }));
    point('pointerdown', 600); point('pointermove', 640); point('pointermove', 700); point('pointerup', 700);
    out.turned = Math.abs(stand.az - az) > 1;
    for (let i = 0; i < 80; i++) canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 400, cancelable: true }));
    out.wide = orrery.scope.fov;
    for (let i = 0; i < 5; i++) canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -500, cancelable: true }));
    out.near = orrery.scope.fov;
    out.moments = {};
    for (const key of ['sunset', 'phobos', 'sunrise']) {
      out.moments[key] = orrery.goToMoment(key);
      await pause(key === 'phobos' ? 100 : 60);
      if (key === 'phobos') {
        orrery.state.days += 28 / 86400;
        await pause(200);
        out.cover = stand.cover;
      }
      if (key === 'sunset') {
        orrery.state.days += 12 / 1440;
        await pause(200);
        out.set = stand.ground.behind(stand.sunAlt, stand.az);
      }
    }
    orrery.enterStand('delta', { days: orrery.utcDays('2022-04-13T21:00'), look: [100, 10], fov: 50 });
    await till(() => at() === 'delta');
    await pause(300);
    document.getElementById('btn-play').click();
    await pause(100);
    const link = orrery.viewLink().split('#')[1];
    orrery.playEvent(orrery.events[0]);
    await till(() => !at());
    location.hash = link;
    await till(() => at() === 'delta');
    await pause(500);
    out.link = [link, orrery.viewLink().split('#')[1]];
    return out;
  })()`);
  expect(use.turned, 'a drag does not turn the view at a stop');
  expect(use.wide === 100 && use.near < 20, `zoom at a stop goes from ${use.wide} to ${use.near}`);
  expect(use.set && use.cover > 0.02, `the moments show nothing: ${JSON.stringify(use)}`);
  expect(use.link[0] === use.link[1] && use.link[0].startsWith('1/stand/delta?'), `a stop's link: ${use.link}`);

  // The last choice wins, however long each takes. Going anywhere else puts everything back.
  const leave = await run(`(async () => {
    const out = {}, whole = () => !orrery.scope && !document.body.classList.contains('at-stop') && orrery.bodies.mars.group.visible && orrery.bodies.moon.group.visible && Math.abs(orrery.camera.fov - 45) < 0.01 && !orrery.stand.ground && orrery.controls.enabled;
    orrery.enterStand('shorty');
    orrery.enterStand('lookout-hill');
    await till(() => at() !== 'delta'); // where the last step ended
    await pause(1500); // long enough for the other one to push in
    out.last = at();
    orrery.enterStand('shorty');
    await till(() => document.getElementById('fade').classList.contains('on'));
    await pause(200);
    orrery.enterStand('delta');
    await till(() => at() === 'delta');
    await pause(1500);
    out.fading = at();
    orrery.enterStand('delta');
    orrery.focusOn(orrery.bodies.saturn, { fly: false });
    await pause(2500);
    out.other = at() === null && whole();
    const ways = {
      'the Leave button': () => document.getElementById('scope-exit').click(),
      Escape: () => press('Escape'),
      'a planet in the list': () => orrery.bodies.jupiter.navBtn.click(),
      'the world itself': () => orrery.bodies.mars.navBtn.click(),
      'an event': () => orrery.playEvent(orrery.events.find((e) => !e.scope)),
      'a link': () => (location.hash = '1/venus?t=2027-01-01T00:00:00Z&x=' + Math.random()),
      'the tour': () => orrery.startTour(),
    };
    for (const [name, go] of Object.entries(ways)) {
      orrery.enterStand('perseverance');
      await till(() => at() === 'perseverance');
      await pause(450);
      go();
      await till(() => !at());
      await pause(700);
      if (at() || (name !== 'the tour' && !(await till(whole, 5000)))) (out.stuck ||= []).push(name);
      if (name === 'the tour') { press('Escape'); await till(() => at() === 'perseverance'); out.back = at(); out.card = document.getElementById('info').classList.contains('open'); }
    }
    document.getElementById('scope-exit').click();
    out.whole = await till(whole, 5000);
    return out;
  })()`);
  expect(leave.last === 'lookout-hill', `of two quick choices, ${leave.last} came up`);
  expect(leave.fading === 'delta', `a choice made while it is black is lost: ${leave.fading}`);
  expect(leave.other, 'a planet chosen while a stop loads does not win');
  expect(!leave.stuck, `something stays changed after leaving a stop by ${leave.stuck}`);
  expect(
    leave.back === 'perseverance' && leave.card && leave.whole,
    `the tour does not lead back to the stop: ${leave.back}`,
  );

  if (offline) return;
  await cut(true);
  const failed = await run(`(async () => {
    orrery.focusOn(orrery.bodies.venus, { fly: false });
    await pause(300);
    const before = orrery.viewLink().replace(/t=[^&]*/, '');
    orrery.enterStand('shorty');
    await till(() => toastText());
    await pause(400);
    const now = orrery.viewLink().replace(/t=[^&]*/, '');
    return [toastText(), before === now, before, now];
  })()`);
  await cut(false);
  forgive(/Failed to fetch|ERR_BLOCKED/); // that was the point
  expect(
    failed[0] === 'The ground could not be loaded. Check your connection and try again.' && failed[1],
    `without a connection: ${failed}`,
  );
  await wait(100);
}
