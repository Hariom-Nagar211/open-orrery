// The panels: everything within reach, nothing in the way. Used by browser.js.

// On a wide window, with a real mouse and keyboard.
export async function checkPanels({ run, send, mouse, wait, expect }) {
  const key = (k) => run(`window.dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true })); 1`);
  const seen = (id) => run(`!!document.getElementById('${id}').offsetWidth`);
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 810, deviceScaleFactor: 1, mobile: false });
  await wait(300);
  await run(`document.getElementById('btn-overview').click(); document.getElementById('info-close').click(); 1`);
  await wait(300);

  // View and Help open above their buttons, one at a time, and the Escape key closes them before anything else.
  expect(!(await seen('view')) && !(await seen('help')), 'a settings panel is open from the start');
  await mouse('btn-more');
  expect(await seen('view'), 'the View button does not open its panel');
  await mouse('btn-help');
  expect((await seen('help')) && !(await seen('view')), 'Help does not take the place of View');
  await key('Escape');
  expect(!(await seen('help')), 'Escape does not close Help');
  await key('?');
  expect(await seen('help'), 'the ? key does not open Help');
  await key('?');

  // A switch answers to the mouse and to the keyboard.
  await mouse('btn-more');
  const orbits = () => run('orrery.state.show.orbits');
  const before = await orbits();
  await mouse('tg-orbits');
  expect((await orbits()) !== before, 'a click on a switch does nothing');
  await run(`document.getElementById('tg-orbits').focus(); 1`);
  for (const type of ['keyDown', 'keyUp'])
    await send('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', text: type === 'keyDown' ? ' ' : undefined });
  expect((await orbits()) === before, 'the Space key does not turn a switch');
  await mouse('btn-more');

  const r = await run(`(async () => {
    const $ = (id) => document.getElementById(id), out = {};
    const small = () => [...document.querySelectorAll('.panel :is(button, a.text-btn, summary, .toggle)')]
      .filter((e) => e.offsetWidth && Math.min(e.offsetWidth, e.offsetHeight) < 32)
      .map((e) => (e.id || e.textContent.trim()).slice(0, 20));
    // Every highlight is a button with a name, and leads to a place that exists.
    $('tab-highlights').click();
    out.highlights = [...$('list-highlights').children].filter((b) => b.offsetWidth).length;
    out.small = small();
    // The moons wait behind their planet and come out when one of them is chosen.
    $('tab-bodies').click();
    const row = (id) => orrery.bodies[id].navBtn;
    orrery.focusOn(orrery.bodies.mercury, { fly: false });
    out.folded = !row('titan').offsetWidth && !!row('saturn').offsetWidth;
    orrery.focusOn(orrery.bodies.titan, { fly: false });
    await new Promise((done) => setTimeout(done, 300));
    out.unfolded = !!row('titan').offsetWidth && !row('io').offsetWidth;
    out.small.push(...small());
    // The card opens its parts, and stays inside the window.
    const parts = [...document.querySelectorAll('#info .fold')];
    out.parts = parts.length > 1 && parts.every((p) => !p.open);
    for (const p of parts) p.querySelector('summary').click();
    await new Promise((done) => setTimeout(done, 100));
    out.fits = $('info').getBoundingClientRect().bottom <= innerHeight && parts.every((p) => p.open);
    $('btn-more').click();
    out.small.push(...small());
    const view = $('view').getBoundingClientRect();
    out.viewFits = view.top >= 0 && view.left >= 0 && view.right <= innerWidth && view.bottom <= $('timebar').getBoundingClientRect().top;
    $('btn-more').click();
    $('info-close').click();
    $('tab-highlights').click();
    $('btn-overview').click();
    return out;
  })()`);
  await send('Emulation.clearDeviceMetricsOverride');
  await wait(300);
  expect(r.highlights === 7, `${r.highlights} highlights instead of 7`);
  expect(!r.small.length, `too small to hit: ${r.small.join(', ')}`);
  expect(r.folded && r.unfolded, `the moons in the list: folded ${r.folded}, unfolded ${r.unfolded}`);
  expect(r.parts && r.fits, `the parts of a card: closed ${r.parts}, open and inside ${r.fits}`);
  expect(r.viewFits, 'the View panel does not fit above the time bar');
}

// The buttons of the highlights lead where they say.
export async function checkHighlights({ run, expect }) {
  const r = await run(`(async () => {
    const out = {}, pause = (ms) => new Promise((done) => setTimeout(done, ms));
    const until = async (ok) => {
      for (const end = Date.now() + 20000; !ok() && Date.now() < end; ) await pause(100);
      return !!ok();
    };
    const press = (what) => document.querySelector('#list-highlights ' + what).click();
    for (const id of ['apollo17', 'perseverance']) {
      press('[data-stand=' + id + ']');
      out[id] = await until(() => orrery.scope?.stand?.id === id);
      await pause(400);
    }
    press('[data-dive]');
    out.rings = await until(() => document.body.classList.contains('in-rings'));
    await pause(400);
    document.getElementById('scope-exit').click();
    out.back = await until(() => !orrery.scope);
    await pause(400);
    return out;
  })()`);
  for (const [what, fine] of Object.entries(r)) expect(fine, `highlight, ${what}: it did not get there`);
}
