/* =====================================================================
   PLACES IN SATURN'S RINGS where you can dive in. Their measured numbers are in astro/ring-patch.js.
   ===================================================================== */
export const DIVES = [
  {
    id: 'c',
    name: 'C ring',
    short: 'thin',
    text: 'The faint inner ring. The pieces are far apart, and Saturn covers half of the sky.',
    clumps: false,
  },
  {
    id: 'b',
    name: 'B ring',
    short: 'dense',
    text: 'The brightest and heaviest ring. Up here it looks like a floor of ice. Below it hardly any sunlight gets through.',
    clumps: true,
  },
  {
    id: 'division',
    name: 'Cassini Division',
    short: 'nearly empty',
    text: 'From Earth it looks like a dark gap. It is a ring too, only a very thin one.',
    clumps: false,
  },
  {
    id: 'a',
    name: 'A ring',
    short: 'clumps',
    text: 'The outer bright ring. Its pieces pull on each other, gather in long clumps and are torn apart again within hours.',
    clumps: true,
  },
];
export const diveById = (id) => DIVES.find((d) => d.id === id) ?? null;
