/* =====================================================================
   PLACES IN SATURN'S RINGS where you can dive in. Their measured numbers are in astro/ring-patch.js.
   ===================================================================== */
export const DIVES = [
  {
    id: 'c',
    name: 'C ring',
    short: 'thin',
    text: 'The faint inner ring. The pieces are far apart, and Saturn reaches almost halfway up the sky.',
    clumps: false,
  },
  {
    id: 'b',
    name: 'B ring',
    short: 'dense',
    text: 'The brightest and heaviest ring. Up here it looks like a floor of ice. Below it hardly any sunlight gets through.',
    clumps: true,
    unsure:
      'The mass of this ring, and how large its largest pieces are. We took 500 kg per square meter and 3 m in radius, because then clumps form as Cassini saw them. With 5 m they hardly do.',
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
    unsure: 'How large the largest pieces of this ring are. We took 5 m in radius.',
  },
];
export const diveById = (id) => DIVES.find((d) => d.id === id) ?? null;
