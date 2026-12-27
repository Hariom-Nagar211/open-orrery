/* =====================================================================
   UI: info panel, navigator, time controls, toggles, keyboard
   ===================================================================== */
export const $ = (id) => document.getElementById(id);
const fmtInt = (x) => Math.round(x).toLocaleString('en-US');
export function fmtKm(km) {
  if (km >= 1e9) return (km / 1e9).toFixed(3) + ' billion km';
  if (km >= 1e6) return (km / 1e6).toFixed(2) + ' million km';
  return fmtInt(km) + ' km';
}
export function fmtLight(sec) {
  if (sec < 60) return sec.toFixed(1) + ' s';
  if (sec < 3600) return Math.floor(sec / 60) + ' min ' + Math.round(sec % 60) + ' s';
  return Math.floor(sec / 3600) + ' h ' + Math.round((sec % 3600) / 60) + ' min';
}

export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Part of a card that opens when its title is pressed.
export const folded = (title, html) => `<details class="fold"><summary>${title}</summary>${html}</details>`;

// A row of a card: what it is and its value, or nothing if there is none.
export const fact = (what, value) =>
  value ? `<div class="stat"><div class="k">${what}</div><div class="v">${value}</div></div>` : '';
