// Opens the site in a real browser and uses it: every event, the sky from three cities, and back.
//   npm run test:browser                       the website in site/
//   npm run test:browser -- dist/open-orrery.html   the one-file version, straight from disk
// Set BROWSER to the path of Chrome, Edge or Chromium if it is not found.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
  const port = 8790;
  const script = fileURLToPath(new URL('../tools/serve.js', import.meta.url));
  server = spawn(process.execPath, [script], { env: { ...process.env, PORT: port }, stdio: 'ignore' });
  url = `http://localhost:${port}/`;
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
        box = label?.getBoundingClientRect();
      return {
        off: box ? Math.hypot(box.x + (label.classList.contains('site') ? 5 : box.width / 2) - innerWidth / 2,
          box.y + box.height / 2 - innerHeight / 2) : Infinity,
        opacity: label ? +label.style.opacity : 0,
        title: document.getElementById('place-name')?.textContent,
        story: document.querySelector('#info-content .info-desc')?.innerText.length,
      };
    })()`);
    console.log(`${name}: ${seen.off.toFixed(1)} px from the middle, a story of ${seen.story} letters`);
    if (seen.off > 8 || seen.opacity < 0.9 || seen.title !== name || !(seen.story > 40))
      problems.push(`visiting ${name} does not work: ${JSON.stringify(seen)}`);
  }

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
