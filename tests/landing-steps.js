// Landing with Apollo 11, as a visitor does it. Part of browser.js.
export async function checkLanding({ run, expect }) {
  const seen = await run(`(async () => {
    const out = { texts: {} }, el = (id) => document.getElementById(id), shows = (id) => el(id).getClientRects().length > 0;
    const till = async (check, ms = 20000) => {
      for (const end = performance.now() + ms; performance.now() < end; await pause(60)) if (check()) return true;
      return false;
    };
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    c.canvas.width = c.canvas.height = 40;
    // Brightness of the lower part, and how much it varies.
    const look = () => {
      orrery.tick();
      c.drawImage(orrery.renderer.domElement, 0, 0, 40, 40);
      const d = c.getImageData(0, 16, 40, 12).data, v = [];
      for (let i = 0; i < d.length; i += 4) v.push(d[i]);
      return [Math.min(...v), Math.round(v.reduce((a, b) => a + b) / v.length)];
    };
    const event = orrery.events.find((e) => e.stand);
    orrery.playEvent(event);
    await till(() => el('ev-stand'));
    const t0 = performance.now();
    el('ev-stand')?.click();
    out.there = await till(() => orrery.scope?.stand?.id === 'apollo11' && shows('landing'));
    out.ms = Math.round(performance.now() - t0);
    out.lists = shows('bodies') || shows('view');
    const at = async (clock) => {
      orrery.state.days = orrery.utcDays('1969-07-20T' + clock);
      await pause(250);
      out.texts[clock] = [el('ld-height').textContent, el('ld-program').textContent, el('ld-alarm').textContent, el('ld-said').textContent, el('ld-code').textContent];
      return look();
    };
    out.early = await at('20:14:20');
    out.shadow = await at('20:16:06');
    out.low = await at('20:17:20');
    const { stand } = orrery;
    out.rides = !!stand.ride;
    const link = orrery.viewLink().split('#')[1];
    stand.az = 200;
    await pause(150);
    out.free = !stand.ride && shows('ld-ahead');
    el('ld-ahead').click();
    await pause(150);
    out.again = !!stand.ride && Math.round(stand.az) === 270;
    // The code is open at first only where there is room.
    const open = shows('landing-code');
    el('ld-show-code').click();
    await pause(150);
    out.hidden = shows('landing-code') !== open;
    el('ld-show-code').click();
    await at('20:18:45');
    out.after = [shows('landing'), shows('bodies'), Math.round(stand.at.eye * 10) / 10, Math.round(stand.alt)];
    out.wide = Math.round(orrery.scope.fov);
    orrery.scope.fov = 30;
    await pause(200);
    out.zoomed = Math.round(orrery.scope.fov);
    el('stand-about').click();
    await pause(300);
    out.card = el('info-content').textContent.includes('Luminary 099');
    document.getElementById('scope-exit').click();
    await till(() => !orrery.scope);
    await pause(300);
    out.left = !document.body.classList.contains('landing') && !shows('landing') && shows('bodies');
    location.hash = link;
    out.link = await till(() => orrery.scope?.stand?.id === 'apollo11' && shows('landing')) && Math.abs(stand.at.t - 120) < 8 && !!stand.ride;
    document.getElementById('scope-exit').click();
    await till(() => !orrery.scope);
    return out;
  })()`);
  const say = JSON.stringify(seen);
  console.log(`Apollo 11: there after ${seen.ms} ms`);
  const [early, shadow, low] = ['20:14:20', '20:16:06', '20:17:20'].map((k) => seen.texts[k]);
  expect(seen.there && !seen.lists, `"Land with them" does not lead into the lander: ${say}`);
  expect(early[1] === 'P64' && early[2] === 'Alarm 1201' && /1201/.test(early[4]), `the first alarm: ${early}`);
  expect(
    Math.abs(parseFloat(shadow[0]) - 75) < 3 &&
      shadow[1] === 'P66' &&
      /shadow/.test(shadow[3]) &&
      /HOPE/.test(shadow[4]),
    `over the plain: ${shadow}`,
  );
  expect(/dust/.test(low[3]), `near the ground: ${low}`);
  for (const k of ['early', 'shadow', 'low'])
    expect(seen[k][1] > 60 && seen[k][1] < 235, `the ground looks wrong (${k}): ${seen[k]}`);
  expect(seen.rides && seen.free && seen.again && seen.hidden, `looking around in the lander: ${say}`);
  expect(
    !seen.after[0] && seen.after[1] && seen.after[2] === 1.6 && seen.after[3] > 30,
    `after the landing: ${seen.after}`,
  );
  expect(
    seen.wide >= 76 && seen.zoomed === 30,
    `the last look at Earth: ${seen.wide}° tall, zoomed to ${seen.zoomed}°`,
  );
  expect(seen.card && seen.left && seen.link, `card, leaving or link of the landing: ${say}`);
}
