/* =====================================================================
   APOLLO 11'S LANDING: what was said and the code that was running
   Times are minutes and seconds of hour 102 of the mission. 43:20 is 20:15:20 UTC.
   Words: NASA's raw transcript of 1969 (GOSS NET 1, no copyright), with its spelling eased. "…": not understood.
   Alarms: NASA SP-4029. Code: Luminary 099, the program of the lunar module, public domain; line for line as in
   https://github.com/chrislgarry/Apollo-11 (tools/data/check-apollo11-code.js compares).
   ===================================================================== */
export const secondsOf = (clock) => {
  const [m, s] = clock.split(':').map(Number);
  return (m - 43) * 60 + s - 20;
};
const A = 'Aldrin',
  N = 'Armstrong',
  H = 'Houston';
// [time, who, words, what it means]
export const WORDS = [
  ['42:10', H, 'Eagle, Houston. You’re GO for landing.'],
  ['42:17', A, 'Roger. Understand. GO for landing. 3000 feet. PROGRAM ALARM.'],
  ['42:22', A, '1201.'],
  [
    '42:25',
    H,
    'Roger. 1201 alarm. We’re GO. Same type. We’re GO.',
    'The same kind of alarm had come before. It is safe to go on.',
  ],
  [
    '42:31',
    A,
    '2000 feet. 2000 feet. Into the AGS, 47 degrees.',
    'Marks on the window show where the computer is heading: look 47 degrees down.',
  ],
  ['42:41', H, 'Eagle, looking great. You’re GO.'],
  ['42:58', H, 'Roger. 1202. We copy it.'],
  ['43:01', A, '35 degrees. 35 degrees. 750. Coming down to 23.', '750 feet high, sinking 23 feet per second.'],
  ['43:07', A, '700 feet, 21 down, 33 degrees.'],
  ['43:11', A, '600 feet, down at 19.'],
  ['43:15', A, '540 feet, down at 30. Down at 15.'],
  ['43:26', A, 'At 400 feet, down at 9.'],
  ['43:32', A, '350 feet, down at 4.'],
  ['43:42', A, 'We’re pegged on horizontal velocity.', 'Faster forward than the instrument can show.'],
  ['43:46', A, '300 feet, down 3 1/2, 47 forward.'],
  ['43:52', A, '… 1 1/2 down.'],
  ['44:04', A, 'Watch your shadow out there.'],
  ['44:07', A, '50, down at 2 1/2, 19 forward.', 'He gives only the end of the height: about 250 feet.'],
  ['44:13', A, 'Altitude-velocity light.', 'The radar has lost the ground for a moment.'],
  ['44:16', A, '3 1/2 down, 220 feet, 13 forward.'],
  ['44:23', A, '11 forward. Coming down nicely.'],
  ['44:27', A, '200 feet, 4 1/2 down. 5 1/2 down.'],
  ['44:31', A, '160, 6 1/2 down.'],
  ['44:35', A, '5 1/2 down, 9 forward. That’s good.'],
  ['44:40', A, '120 feet.'],
  ['44:45', A, '100 feet, 3 1/2 down, 9 forward. Five percent.', 'Five percent of the fuel is left.'],
  ['44:54', A, 'Okay. 75 feet. There’s looking good. Down a half, 6 forward.'],
  ['45:02', H, '60 seconds.', 'So long until they must land or turn back.'],
  ['45:04', A, 'Lights on. …'],
  ['45:08', A, 'Down 2 1/2. Forward. Forward. Good.'],
  [
    '45:17',
    A,
    '40 feet, down 2 1/2. Kicking up some dust.',
    'The flight record has them lower here, at about 20 feet.',
  ],
  ['45:21', A, '30 feet, 2 1/2 down. Faint shadow.'],
  ['45:25', A, '4 forward. 4 forward. Drifting to the right a little. Okay. Down a half.'],
  ['45:31', H, '30 seconds.', 'So long until they must land or turn back.'],
  ['45:34', N, 'Forward drift?'],
  ['45:36', A, 'Yes. Okay.'],
  ['45:40', A, 'CONTACT LIGHT.', 'A probe under a foot of the lander has touched the Moon.'],
  ['45:43', A, 'Okay. ENGINE STOP.'],
  ['45:47', A, 'MODE CONTROL, both AUTO. DESCENT ENGINE COMMAND OVERRIDE, OFF. ENGINE ARM, OFF.'],
  ['45:57', H, 'We copy you down, Eagle.'],
  ['45:59', N, 'Houston, Tranquility Base here.'],
  ['46:04', N, 'THE EAGLE HAS LANDED.'],
  [
    '46:07',
    H,
    'Roger, Tranquility. We copy you on the ground. You got a bunch of guys about to turn blue. We’re breathing again. Thanks a lot.',
  ],
  ['46:16', N, 'Thank you.'],
].map(([clock, who, said, means]) => ({ t: secondsOf(clock), who, said, means }));
export const WORDS_END = secondsOf('46:23');

// The computer's own numbers. "PROG" lights up with an alarm.
export const ALARMS = [
  ['42:18', '1201'],
  ['42:43', '1202'],
  ['42:58', '1202'],
].map(([clock, code]) => ({ t: secondsOf(clock), code }));
export const PROGRAMS = [
  ['41:32', 'P64', 'steering toward the landing point'],
  ['43:22', 'P66', 'Armstrong steers, the computer holds the speed of sinking'],
].map(([clock, name, does]) => ({ t: secondsOf(clock), name, does }));

const TOO_MUCH =
  'Too much to do at once. The computer starts again within moments, keeps the work that matters most, and goes on landing.';
export const CODE = [
  {
    at: '42:10',
    file: 'LUNAR_LANDING_GUIDANCE_EQUATIONS',
    line: 260,
    lines: ['STARTP64	TC	NEWMODEX', '		DEC	64', '		CA	DELTTFAP	# AUGMENT TTF/8'],
    says: 'Program 64 is flying. It has tipped the lander forward, so that the crew can see where it is taking them.',
  },
  {
    at: '42:18',
    file: 'EXECUTIVE',
    line: 146,
    lines: ['		TC	BAILOUT1', '		OCT	1201		# NO VAC AREAS.'],
    says: TOO_MUCH,
  },
  {
    at: '42:31',
    file: 'LUNAR_LANDING_GUIDANCE_EQUATIONS',
    line: 534,
    lines: [
      '#		              ___   __       ___   __',
      '#		___   ___   6(VDG + VG)   12(RDG - RG)',
      '#		ACG = ADG + ----------- + ------------',
      '#		                TTF        (TTF)(TTF)',
    ],
    says: 'The heart of the landing: from place (R), speed (V) and the time to go (TTF) follows how hard to push, and which way.',
  },
  {
    at: '42:43',
    file: 'EXECUTIVE',
    line: 207,
    lines: ['		TC	BAILOUT1	# NO CORE SETS AVAILABLE.', '		OCT	1202'],
    says: TOO_MUCH,
  },
  {
    at: '43:22',
    file: 'LUNAR_LANDING_GUIDANCE_EQUATIONS',
    line: 143,
    lines: [
      'STARTP66	TC	FASTCHNG	# YES',
      '		TC	NEWMODEX',
      'DEC66		DEC	66',
      '		EXTEND',
      '		DCA	HDOTDISP	# SET DESIRED ALTITUDE RATE = CURRENT',
      '		DXCH	VDGVERT		# 	ALTITUDE RATE.',
    ],
    says: 'A crater full of boulders lies ahead. Armstrong takes over, and the computer holds the speed of sinking he asks for.',
  },
  {
    at: '44:04',
    file: 'LUNAR_LANDING_GUIDANCE_EQUATIONS',
    line: 179,
    lines: ['		TC	BANKCALL	# TEMPORARY, I HOPE HOPE HOPE', '		CADR	STOPRATE	# TEMPORARY, I HOPE HOPE HOPE'],
    says: 'Also part of program 66. The programmers’ note was never taken out, and flew to the Moon.',
  },
  {
    at: '45:59',
    file: 'THE_LUNAR_LANDING',
    line: 277,
    lines: ['#	P68: LANDING CONFIRMATION'],
    says: 'After touchdown comes program 68. It works out and remembers where on the Moon they are.',
  },
].map((c) => ({ ...c, t: secondsOf(c.at) }));
export const CODE_URL = (c) =>
  `https://github.com/chrislgarry/Apollo-11/blob/master/Luminary099/${c.file}.agc#L${c.line}`;

// The last entry of a list whose time has come.
export const nowIn = (list, t) => list.findLast((x) => x.t <= t) ?? null;
