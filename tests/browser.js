// Opens the site in a real browser and uses it: every event, the sky from three cities, and back. Then once more as a phone.
//   npm run test:browser                       the website in site/
//   npm run test:browser -- dist/open-orrery.html   the one-file version, straight from disk
// Set BROWSER to the path of Chrome, Edge or Chromium if it is not found.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  checkJourney,
  checkLeaving,
  checkMilkyWay,
  checkReturns,
  checkSky,
  checkSmall,
  checkSources,
  checkSourcesKey,
} from './journey-steps.js';
import { checkBelt } from './belt-steps.js';
import { checkDive } from './dive-steps.js';
import { checkLanding } from './landing-steps.js';
import { checkHighlights, checkPanels } from './panel-steps.js';
import { checkStops } from './stand-steps.js';
import { checkRide, checkRideStarts, checkUniverse } from './universe-steps.js';

const [target, screenshot] = process.argv.slice(2);
const exe = [
  process.env.BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && existsSync(p));
if (!exe) throw new Error('No browser found. Set BROWSER to the path of Chrome, Edge or Chromium.');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, check, limit = 60000) => {
  for (const end = Date.now() + limit; Date.now() < end; await wait(150)) {
    const value = await check().catch(() => null);
    if (value) return value;
  }
  throw new Error(`Gave up waiting for ${what}.`);
};

const profile = await mkdtemp(join(tmpdir(), 'open-orrery-'));
let server, url;
if (target && target !== 'site') url = pathToFileURL(resolve(target)).href;
else {
  const script = fileURLToPath(new URL('../tools/serve.js', import.meta.url));
  // Any free port, so that several runs at the same time do not share a server.
  server = spawn(process.execPath, [script], {
    env: { ...process.env, PORT: 0 },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let said = '';
  server.stdout.on('data', (text) => (said += text));
  url = `${await until('the web server', async () => said.match(/http:\S+(?=\s)/)?.[0], 10000)}/`;
  await until('the web server', async () => (await fetch(url)).ok, 10000);
}
const flags = ['--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--remote-debugging-port=0'];
if (process.env.CI) flags.push('--enable-unsafe-swiftshader', '--no-sandbox');
const browser = spawn(exe, [...flags, '--window-size=1200,800', 'about:blank'], { stdio: 'ignore' });

const problems = [];
try {
  const port = await until(
    'the browser',
    async () => (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0],
  );
  const page = await until('a tab', async () =>
    (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'),
  );
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (socket.onopen = r));
  const replies = new Map();
  let lastId = 0;
  socket.onmessage = ({ data }) => {
    const { id, method, params, result } = JSON.parse(data);
    if (id) replies.get(id)?.(result);
    else if (method === 'Runtime.exceptionThrown')
      problems.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
    else if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type))
      problems.push(params.args.map((a) => a.value || a.description).join(' '));
    else if (method === 'Network.responseReceived' && params.response.status >= 400)
      problems.push(`${params.response.status} ${params.response.url}`);
  };
  const send = (method, params = {}) =>
    new Promise((r) => {
      replies.set(++lastId, r);
      socket.send(JSON.stringify({ id: lastId, method, params }));
    });
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Network.enable');

  const start = Date.now();
  await send('Page.navigate', { url });
  await until('the scene', () => run('!!window.orrery'));
  console.log(`ready after ${((Date.now() - start) / 1000).toFixed(1)} s`);
  await run('window.pause = (ms) => new Promise((r) => setTimeout(r, ms)); 1');
  if (!(await run(`!!document.querySelector('#visit.offer')`)))
    problems.push('the tour is not offered on a first visit');

  const events = await run(`(async () => {
    const bad = [];
    for (const e of orrery.events) {
      orrery.playEvent(e);
      await pause(480);
      const { x, y, z } = orrery.camera.position;
      if (![x, y, z].every(Number.isFinite) || !document.getElementById('info').classList.contains('open')) bad.push(e.id);
    }
    return { total: orrery.events.length, bad };
  })()`);
  console.log(`${events.total - events.bad.length} of ${events.total} events play`);
  for (const id of events.bad) problems.push(`event does not play: ${id}`);

  // Come close to Mars and wait for sharper pieces of its map. Without a connection this is only reported.
  const tiles = await run(`(async () => {
    const mars = orrery.bodies.mars, u = mars.mat.uniforms;
    orrery.focusOn(mars, { fly: false });
    await pause(200);
    const sun = orrery.bodies.sun.pos.clone().sub(mars.pos).normalize();
    orrery.camera.position.copy(mars.pos).addScaledVector(sun, mars.R * 1.3);
    for (let i = 0; i < 60; i++) {
      await pause(200);
      const ready = u.uReady2.value.image.data.filter((v, k) => k % 4 === 0 && v === 255).length;
      if (ready > 20) return ready;
    }
    return 0;
  })()`);
  console.log(tiles ? `${tiles} sharper map tiles on Mars` : 'no sharper maps: is there a connection?');

  // Visit two places from the list: each has to end up in the middle of the picture, in daylight, with its story.
  for (const [world, name] of [
    ['moon', 'Apollo 11'],
    ['moon', 'Tycho'],
  ]) {
    const seen = await run(`(async () => {
      const text = (el) => el?.querySelector('.two').firstChild.textContent;
      orrery.focusOn(orrery.bodies.${world}, { fly: false });
      for (let i = 0; i < 40 && !document.getElementById('spots-more'); i++) await pause(100);
      document.getElementById('spots-more').click();
      [...document.querySelectorAll('#spots button')].find((el) => text(el) === '${name}').click();
      await pause(4500);
      const label = [...document.querySelectorAll('.place')].find((el) => el.textContent === '${name}'),
        box = label?.getBoundingClientRect(),
        // Panels may push the picture aside, so its middle is where the center of the world is drawn.
        middle = orrery.bodies.${world}.pos.clone().project(orrery.camera);
      return {
        off: box ? Math.hypot(box.x + (label.classList.contains('site') ? 5 : box.width / 2) - ((1 + middle.x) / 2) * innerWidth,
          box.y + box.height / 2 - ((1 - middle.y) / 2) * innerHeight) : Infinity,
        opacity: label ? +label.style.opacity : 0,
        title: document.getElementById('place-name')?.textContent,
        story: document.querySelector('#info-content .info-desc')?.innerText.length,
      };
    })()`);
    console.log(`${name}: ${seen.off.toFixed(1)} px from the middle, a story of ${seen.story} letters`);
    if (seen.off > 8 || seen.opacity < 0.9 || seen.title !== name || !(seen.story > 40))
      problems.push(`visiting ${name} does not work: ${JSON.stringify(seen)}`);
  }

  // The Sun on the day of the X4.5 flare of October 2014: its field, its card, the flare, and the view of eyes.
  const sun = await run(`(async () => {
    const { state, bodies } = orrery, u = bodies.sun.mat.uniforms, before = [state.days, state.playing];
    const day = (t) => (Date.parse(t) - Date.UTC(2000, 0, 1, 12)) / 864e5, text = (id) => document.getElementById(id)?.textContent;
    state.playing = false;
    state.days = day('2014-10-24T21:42Z');
    orrery.focusOn(bodies.sun, { fly: false });
    orrery.camera.position.copy(bodies.sun.pos).add(bodies.earth.pos.clone().sub(bodies.sun.pos).setLength(3 * bodies.sun.R));
    for (let i = 0; i < 100 && !(text('lv-field') === 'measured (NASA)' && u.uFlare.value[0].w > 0.3); i++) await pause(100);
    const seen = { field: text('lv-field'), flare: text('lv-flare'), light: u.uFlare.value[0].w,
      loops: bodies.sun.mesh.children.filter((g) => g.isGroup && g.visible).length };
    document.getElementById('info-eyes').click();
    await pause(1500);
    seen.eyes = u.uEyes.value;
    document.getElementById('info-eyes').click();
    [state.days, state.playing] = before;
    return seen;
  })()`);
  console.log(`the Sun: field ${sun.field}, flare ${sun.flare}`);
  if (
    sun.field !== 'measured (NASA)' ||
    !/^X4\.5, peak 21:41/.test(sun.flare) ||
    !(sun.light > 0.3) ||
    !sun.loops ||
    sun.eyes !== 1
  )
    problems.push(`the Sun does not follow its records: ${JSON.stringify(sun)}`);

  const nights = [
    ['nairobi', '2027-01-01T18:00'],
    ['sydney', '2028-07-22T04:00'],
    ['oslo', '2027-06-21T22:30'],
  ];
  for (const [city, date] of nights) {
    const seen = await run(`(async () => {
      orrery.mySky.place = (await orrery.findPlaces('${city}'))[0];
      await orrery.enterSky({ days: orrery.utcDays('${date}') });
      await pause(2600);
      return {
        fps: document.getElementById('fps').textContent,
        sun: orrery.mySky.sunAlt,
        eclipses: document.querySelectorAll('#sky-ecl [data-e]').length,
        card: document.getElementById('sky-night').innerText.length,
      };
    })()`);
    console.log(`${city}: sun at ${seen.sun.toFixed(1)}°, ${seen.eclipses} eclipses listed, ${seen.fps} fps`);
    if (!seen.eclipses || seen.card < 40) problems.push(`the sky card is empty in ${city}`);
  }
  const left = await run(`(async () => {
    document.getElementById('scope-exit').click();
    await pause(2600);
    return !orrery.scope;
  })()`);
  if (!left) problems.push('leaving the sky view does not work');

  // The tour: every stop has its caption, and leaving puts everything back.
  const tour = await run(`(async () => {
    if (orrery.state.playing) document.getElementById('btn-play').click();
    document.getElementById('tg-kuiper').click();
    await pause(100);
    const now = () => JSON.stringify([orrery.viewLink(), orrery.mySky.place, orrery.mySky.lights, orrery.state.show]);
    const before = now(), captions = new Set();
    orrery.startTour();
    const { stops } = orrery.tourState();
    for (let i = 0; i < stops; i++) {
      orrery.goTo(i);
      await pause(900);
      captions.add(document.getElementById('tour-text').textContent.trim());
    }
    captions.delete('');
    const sky = !!orrery.scope?.sky;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await pause(900);
    return { stops, captions: captions.size, sky, before, after: now(), gone: !document.getElementById('visit') };
  })()`);
  console.log(`tour: ${tour.captions} of ${tour.stops} stops`);
  if (tour.captions !== tour.stops || !tour.sky) problems.push('a stop of the tour does not come up');
  if (tour.before !== tour.after || !tour.gone)
    problems.push(`the tour leaves something changed: ${tour.before} ${tour.after}`);

  // A link brings back the same place on the ground of Mars. One that makes no sense changes nothing.
  const link = await run(`(async () => {
    const mars = orrery.bodies.mars, place = () => orrery.viewLink().split('#')[1];
    orrery.focusOn(mars, { fly: false });
    await pause(100);
    const sun = orrery.bodies.sun.pos.clone().sub(mars.pos).normalize();
    orrery.camera.position.copy(mars.pos).addScaledVector(sun, mars.R * 1.2);
    await pause(300);
    const shared = place();
    orrery.playEvent(orrery.events[0]);
    await pause(500);
    location.hash = shared;
    await pause(700);
    const opened = place();
    location.hash = '1/nowhere?view=<img src=x>';
    await pause(300);
    return { shared, opened, after: place() };
  })()`);
  console.log(`link: #${link.shared}`);
  if (!link.shared.includes('over=') || link.opened !== link.shared || link.after !== link.shared)
    problems.push(`a link opens another view: ${JSON.stringify(link)}`);

  // Time slowed down at a place, and clouds switched off there, come back whatever happens in between.
  const after = await run(`(async () => {
    const { state } = orrery, out = {}, speed = document.getElementById('speed'),
      escape = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })),
      visit = async () => {
        orrery.focusOn(orrery.bodies.titan, { fly: false });
        for (let i = 0; i < 40 && !document.querySelector('#info-places button'); i++) await pause(100);
        document.querySelector('#info-places button').click();
        await pause(3500);
      },
      now = () => state.speedIdx + (state.show.clouds ? ' clouds' : ' clear');
    orrery.setScaleMode(false);
    state.show.clouds = true;
    speed.value = 5;
    speed.dispatchEvent(new Event('input'));
    await visit();
    out.there = now();
    const link = orrery.viewLink().split('#')[1];
    orrery.playEvent(orrery.events.find((e) => e.id === 'eclipse-2026'));
    await pause(900);
    escape();
    await pause(600);
    out.telescope = now();
    location.hash = link;
    await pause(900);
    out.link = now();
    orrery.startTour();
    await pause(1200);
    orrery.goTo(2);
    await pause(1500);
    escape();
    await pause(1200);
    out.tour = now();
    escape();
    await pause(2300);
    out.gone = now();
    // A comet with its tail stays in the picture after the scale has changed.
    state.days = orrery.utcDays('2020-07-10T00:00');
    orrery.updateSystem(state.days);
    orrery.setScaleMode(true);
    await pause(2500);
    const comet = orrery.crafts.find((c) => c.id === 'neowise'),
      far = () => orrery.camera.position.distanceTo(comet.pos) / 1000;
    orrery.focusOn(comet);
    await pause(3000);
    out.comet = Math.round(far());
    location.hash = orrery.viewLink().split('#')[1];
    await pause(900);
    out.cometLink = Math.round(far());
    escape();
    orrery.setScaleMode(false);
    await pause(2500);
    return out;
  })()`);
  console.log('afterwards:', JSON.stringify(after));
  if (
    after.there !== '1 clear' ||
    after.telescope !== '5 clouds' ||
    after.link !== '1 clear' ||
    after.tour !== '1 clear'
  )
    problems.push('speed or clouds are not put back after a visit');
  if (after.gone !== '5 clouds') problems.push('speed or clouds stay changed after leaving the ground');
  if (after.comet < 5 || after.comet > 60 || after.comet !== after.cometLink)
    problems.push('a comet is shown from the wrong distance');

  // SKIP_JOURNEY=1 leaves this part out, to run it at the same time elsewhere.
  if (!process.env.SKIP_JOURNEY) {
    await checkJourney({
      run,
      send,
      expect: (fine, text) => fine || problems.push(text),
      cut: (on) => send('Network.setBlockedURLs', { urls: on ? ['*/deep-stars*'] : [] }),
      forgive: (what) => problems.splice(0, problems.length, ...problems.filter((p) => !what.test(p))),
      offline: !!target && target !== 'site',
    });
    const expect = (fine, text) => fine || problems.push(text);
    await checkLeaving({ run, expect });
    await checkSky({ run, expect });
    await checkMilkyWay({ run, expect });
    await checkSources({ run, send, expect });
    await checkReturns({ run, expect });
    await checkSmall({ run, send, expect });
  }

  // SKIP_UNIVERSE=1 leaves this part out, to run it at the same time elsewhere.
  if (!process.env.SKIP_UNIVERSE) {
    const expect = (fine, text) => fine || problems.push(text);
    await checkUniverse({
      run,
      expect,
      forgive: (what) => problems.splice(0, problems.length, ...problems.filter((p) => !what.test(p))),
      offline: !!target && target !== 'site',
    });
  }

  // SKIP_DIVE=1 leaves this part out, to run it at the same time elsewhere.
  if (!process.env.SKIP_DIVE) await checkDive({ run, expect: (fine, text) => fine || problems.push(text) });

  // SKIP_STOPS=1 leaves this part out, to run it at the same time elsewhere.
  if (!process.env.SKIP_STOPS) await checkLanding({ run, expect: (fine, text) => fine || problems.push(text) });
  if (!process.env.SKIP_STOPS)
    await checkStops({
      run,
      wait,
      expect: (fine, text) => fine || problems.push(text),
      cut: (on) => send('Network.setBlockedURLs', { urls: on ? ['*/ground/*'] : [] }),
      forgive: (what) => problems.splice(0, problems.length, ...problems.filter((p) => !what.test(p))),
      offline: !!target && target !== 'site', // everything is in the one file
    });

  // Sound: none before the first click, then music. A recording near Jupiter, wind on Mars, only music at Venus.
  const mouse = async (id) => {
    const [x, y] = await run(`(() => {
      const r = document.getElementById('${id}').getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    })()`);
    for (const type of ['mousePressed', 'mouseReleased'])
      await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  };
  const listen = (id) =>
    run(`(async () => {
      if ('${id}') orrery.focusOn(orrery.bodies['${id}'], { fly: true });
      await pause(5000);
      const { running, tune, clip, mixer } = orrery.soundNow();
      if (!mixer) return 'silent';
      const ear = mixer.ctx.createAnalyser(), wave = new Float32Array(ear.fftSize = 16384);
      mixer.master.connect(ear);
      await pause(600);
      ear.getFloatTimeDomainData(wave);
      return [running && wave.some((v) => Math.abs(v) > 1e-3) ? 'heard' : 'silent', tune && 'music', clip].filter(Boolean).join(' ');
    })()`);
  const heard = { before: await listen('') };
  await mouse('btn-overview');
  heard.overview = await listen('');
  for (const id of ['jupiter', 'venus', 'mars']) heard[id] = await listen(id);
  await mouse('btn-music');
  await mouse('btn-more');
  await mouse('tg-sounds');
  await mouse('btn-more');
  heard.off = await listen('');
  console.log('sound:', JSON.stringify(heard));
  const right = {
    before: 'silent',
    overview: 'heard music',
    jupiter: 'heard music jupiter',
    venus: 'heard music',
    mars: 'heard music mars-wind',
    off: 'silent',
  };
  for (const [when, what] of Object.entries(right))
    if (heard[when] !== what) problems.push(`sound, ${when}: ${heard[when]} instead of ${what}`);
  // Real presses start the music, so these come after the sound.
  await checkPanels({ run, send, mouse, wait, expect: (fine, text) => fine || problems.push(text) });
  if (!process.env.SKIP_STOPS) await checkHighlights({ run, expect: (fine, text) => fine || problems.push(text) });
  await checkBelt({ run, send, wait, expect: (fine, text) => fine || problems.push(text) });
  if (!process.env.SKIP_UNIVERSE)
    for (const check of [checkRide, checkRideStarts])
      await check({ run, send, expect: (fine, text) => fine || problems.push(text) });
  await checkSourcesKey({ run, send, expect: (fine, text) => fine || problems.push(text) });

  // The same page on a phone, used with emulated fingers.
  const phoneStart = Date.now();
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await run('delete window.orrery');
  await send('Page.navigate', { url });
  await until('the scene on a phone', () => run('!!window.orrery'));
  const fingers = (type, points) =>
    send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const swipe = async (from, to) => {
    await fingers('touchStart', from);
    for (let i = 1; i <= 12; i++) {
      await fingers(
        'touchMove',
        from.map(([x, y], k) => [x + ((to[k][0] - x) * i) / 12, y + ((to[k][1] - y) * i) / 12]),
      );
      await wait(16);
    }
    await fingers('touchEnd', []);
  };
  const tapAt = async (x, y) => {
    await fingers('touchStart', [[x, y]]);
    await fingers('touchEnd', []);
  };
  const middle = (id) =>
    run(`(() => {
      const r = document.getElementById('${id}').getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    })()`);
  const press = async (id) => tapAt(...(await middle(id)));
  const sheet = () =>
    run(`['open', 'peek'].filter((c) => document.getElementById('info').classList.contains(c)).join()`);
  const height = () => run(`document.getElementById('info').getBoundingClientRect().height`);
  const expect = (ok, what) => ok || problems.push(`phone: ${what}`);
  const fits = async (where) => {
    const out = await run(`(() => {
      const bad = document.documentElement.scrollWidth > innerWidth ? ['the page scrolls sideways'] : [];
      for (const id of ['topbar', 'timebar', 'btn-bodies', 'btn-play', 'speed', 'btn-overview', 'btn-more', 'scope', 'info']) {
        const el = document.getElementById(id), r = el.getBoundingClientRect();
        if (!r.width || getComputedStyle(el).opacity === '0') continue;
        if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) bad.push('#' + id + ' is cut off');
        if (el.tagName === 'BUTTON' && Math.min(r.width, r.height) < 44) bad.push('#' + id + ' is too small to tap');
      }
      return bad;
    })()`);
    for (const what of out) expect(false, `${what} (${where})`);
  };
  await wait(700);
  await fits('overview');
  await press('btn-bodies');
  await wait(200);
  const rows = await run(`[...document.querySelectorAll('#list-highlights button')].map((b) => b.offsetHeight)`);
  expect(rows.length && Math.min(...rows) >= 44, `Explore shows highlights of these heights: ${rows}`);
  await press('btn-bodies');
  await press('btn-more');
  await wait(200);
  const wide = await run(
    `['view', 'help'].map((id) => document.getElementById(id)).every((e) => e.offsetWidth && e.scrollWidth <= e.clientWidth)`,
  );
  expect(wide, 'the View drawer or its help is missing or too wide');
  await press('btn-more');
  const name = `document.querySelector('.info-name')?.textContent`;
  const [vx, vy] = await run(`(() => {
    const o = orrery, v = o.bodies.venus.pos.clone().project(o.camera);
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  })()`);
  await tapAt(vx + 12, vy + 10); // beside it, as fingers do
  await wait(2300);
  expect((await run(name)) === 'Venus', `a tap beside Venus chose ${await run(name)}`);
  expect((await sheet()) === 'open,peek', 'the info sheet does not open as a peek');
  await fits('a world');

  const low = await height();
  await press('info-grab');
  await wait(450);
  expect((await sheet()) === 'open' && (await height()) > low * 1.8, 'a tap does not expand the sheet');
  await fits('sheet open');
  const [gx, gy] = await middle('info-grab');
  await swipe([[gx, gy]], [[gx, gy + low * 1.6]]);
  await wait(450);
  expect((await sheet()) === 'open,peek', 'a drag down does not shrink the sheet');
  await press('info-close');
  await wait(350);
  expect((await sheet()) === '', 'the sheet does not close');

  const far = () => run('orrery.camera.position.distanceTo(orrery.bodies.venus.pos) / orrery.bodies.venus.R');
  const before = await far();
  const [[lx, ly], [rx, ry]] = [[150, 400], [240, 400]]; // prettier-ignore
  await swipe([[lx, ly], [rx, ry]], [[lx - 45, ly], [rx + 45, ry]]); // prettier-ignore
  await wait(200);
  expect((await far()) < before * 0.7, 'a pinch does not zoom in');
  expect((await sheet()) === '', 'a pinch counts as a tap');

  await run(`(async () => {
    orrery.mySky.place = (await orrery.findPlaces('nairobi'))[0];
    await orrery.enterSky({ days: orrery.utcDays('2027-01-01T18:00') });
  })()`);
  await wait(1300);
  await fits('sky');
  const az = await run('orrery.mySky.az');
  await swipe([[250, 400]], [[150, 400]]);
  expect((await run('orrery.mySky.az')) !== az, 'a drag does not turn the sky');
  await press('sky-tonight');
  // A busy computer may need longer than a moment, but a tap must never get lost.
  let card = await sheet();
  for (const end = Date.now() + 5000; card !== 'open' && Date.now() < end; card = await sheet()) await wait(100);
  expect(card === 'open', `Tonight does not open the card (${card || 'closed'})`);
  await press('scope-exit');
  await wait(1200);
  expect(await run('!orrery.scope'), 'the sky does not close');
  console.log(
    `phone: used for ${((Date.now() - phoneStart) / 1000).toFixed(0)} s, ${await run('document.getElementById("fps").textContent')} fps`,
  );
  if (screenshot) {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(screenshot, Buffer.from(data, 'base64'));
  }
  await send('Browser.close').catch(() => {});
} catch (err) {
  problems.push(String(err));
} finally {
  await wait(500);
  browser.kill();
  server?.kill();
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
}
console.log(problems.length ? `${problems.length} problems:\n${problems.slice(0, 10).join('\n')}` : 'no problems');
process.exit(problems.length ? 1 : 0);
