// Visiting an asteroid in every way there is: search, click on a dot, link, neighbor. Part of browser.js.
export async function checkBelt({ run, send, wait, expect }) {
  await run(`Object.assign(window, {
    until: async (check, ms = 9000) => {
      for (const end = performance.now() + ms; performance.now() < end; await pause(60)) if (check()) return true;
      return false;
    },
    title: () => document.querySelector('#info.open .info-name')?.textContent ?? null,
    row: (id) => document.getElementById('lv-' + id)?.textContent ?? '',
    find: (text) => {
      const q = document.getElementById('world-q');
      q.value = text;
      q.dispatchEvent(new Event('input'));
      return [...document.querySelectorAll('#world-found button')].map((b) => b.querySelector('.two').firstChild.data);
    },
    dotTag: () => {
      const tag = document.querySelector('.dot-name');
      return tag && tag.style.display !== 'none' ? tag.textContent : null;
    },
  }); orrery.setScaleMode(false); if (orrery.state.playing) document.getElementById('btn-play').click(); 1`);
  // Neighbors are only known near 2026, and earlier checks may leave any date.
  console.log(
    'belt: starts on day',
    await run(`(() => { const was = orrery.state.days; orrery.state.days = 9857; return Math.round(was); })()`),
  );

  const visit = await run(`(async () => {
    const out = { first: find('kleo')[0], number: find('216')[0], planet: find('satur')[0], none: find('qqqq').length };
    find('kleopatra');
    document.getElementById('world-q').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    out.shown = await until(() => title() === 'Kleopatra');
    const rock = orrery.asteroid(216);
    out.shape = await until(() => rock.measured && document.querySelector('#info-content .badge.real')?.textContent === 'Real shape');
    out.flown = await until(() => !orrery.camAnim && orrery.camera.position.distanceTo(rock.pos) < 12 * rock.R);
    out.neighbor = await until(() => row('apart').endsWith('km') && !document.getElementById('info-near').disabled);
    orrery.state.days = -20000; // 1945
    out.far = await until(() => row('near') === 'only known near 2026');
    orrery.state.days = 9857;
    out.again = await until(() => row('apart').endsWith('km'));
    const near = row('near');
    document.getElementById('info-near').click();
    out.next = await until(() => title() === near);
    out.plain = document.querySelector('#info-content .badge.painted')?.textContent;
    find('');
    return out;
  })()`);
  expect(
    visit.first === 'Kleopatra' && visit.number === 'Kleopatra' && visit.planet === 'Saturn' && visit.none === 0,
    `the search finds ${JSON.stringify(visit)}`,
  );
  for (const [step, text] of Object.entries({
    shown: 'Enter in the search does not lead to Kleopatra',
    shape: "Kleopatra's shape does not arrive",
    flown: 'the camera does not reach Kleopatra',
    neighbor: 'the nearest neighbor of Kleopatra is not found',
    far: 'far from 2026 the panel still names a neighbor',
    again: 'back in 2026 the neighbor is not found again',
    next: 'the button does not fly to the neighbor',
  }))
    expect(visit[step], text);
  expect(visit.plain === 'Plain ball', `an asteroid without a measured shape is called ${visit.plain}`);

  // A link that opens at an asteroid, and one with a number that does not exist.
  const link = await run(`(async () => {
    const rock = orrery.asteroid(16);
    orrery.focusOn(rock, { fly: false });
    await pause(300);
    const address = orrery.viewLink();
    orrery.focusOn(orrery.bodies.earth, { fly: false });
    await pause(300);
    location.hash = new URL(address).hash;
    const out = { hash: location.hash, back: await until(() => title() === 'Psyche') };
    location.hash = '#1/asteroid-999999999';
    await pause(500);
    out.still = title();
    history.replaceState(null, '', location.pathname);
    return out;
  })()`);
  expect(link.hash.includes('asteroid-16') && link.back, `the link of Psyche fails: ${JSON.stringify(link)}`);
  expect(link.still !== null, 'a link to an asteroid that does not exist closes the view');

  // Real mouse: the name of a dot shows, a click flies there.
  const spot = await run(`(async () => {
    orrery.focusOn(orrery.bodies.ceres, { fly: false });
    document.getElementById('info-release')?.click();
    orrery.controls.target.copy(orrery.bodies.sun.pos);
    orrery.camera.position.set(0, 90, 150);
    await pause(600);
    return [innerWidth, innerHeight];
  })()`);
  let named = null;
  for (const [x, y] of [
    [0.5, 0.62],
    [0.42, 0.6],
    [0.6, 0.58],
    [0.35, 0.5],
    [0.65, 0.3],
  ]) {
    const at = { x: Math.round(x * spot[0]), y: Math.round(y * spot[1]) };
    for (const dx of [-3, -2, -1, 0])
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x + dx, y: at.y });
    await wait(500);
    named = await run('dotTag()');
    if (!named) continue;
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, button: 'left', clickCount: 1 });
    const there = await run(`until(() => title() && ${JSON.stringify(named)}.startsWith(title() + ' · '))`);
    expect(there, `a click on the dot of ${named} leads to ${await run('title()')}`);
    break;
  }
  expect(named, 'the mouse shows no name of an asteroid');

  // Leaving again: nothing of the visit stays behind.
  const left = await run(`(async () => {
    orrery.focusOn(orrery.bodies.earth, { fly: false });
    await pause(400);
    return { title: title(), tag: dotTag(), rocks: Object.values(orrery.bodies).filter((b) => b.rock !== undefined).length };
  })()`);
  expect(left.title === 'Earth' && !left.tag, `after leaving the asteroid: ${JSON.stringify(left)}`);
}
