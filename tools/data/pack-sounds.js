// Makes the clips in site/sounds/ from the original recordings: cuts them, evens out how loud they are and saves
// them as small MP3 files. Short peaks are softened; nothing else is changed. Needs ffmpeg.
// Usage: node tools/data/pack-sounds.js <folder with the originals, named as below>
import { execFile } from 'node:child_process';
import { mkdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const NASA = 'https://assets.science.nasa.gov/content/dam/science/psd/mars/downloadable_items/4/',
  IOWA = 'https://space.physics.uiowa.edu/';
// from, to: seconds in the original. loud: LUFS. Hissing signals are kept quieter than wind and wheels.
// The Earth and Jupiter originals begin with a voice that reads out the title, and end in silence.
const CLIPS = {
  'mars-wind': { file: 'mars-wind.wav', loud: -21, kbps: 64, url: `${NASA}5/45824_SCAM_MIC_SOL001_RUN001.wav` },
  'mars-wheels': {
    file: 'mars-wheels.mp3',
    from: 0,
    to: 60,
    loud: -22,
    kbps: 64,
    url: `${NASA}5/45857_FILTERED_HIGHLIGHTS_-_Sol16RoverDriveHighlights.mp3`,
  },
  // The half minute in which the hum of the blades, at 84 Hz, is strongest.
  'mars-helicopter': {
    file: 'mars-helicopter.mp3',
    from: 99,
    to: 133,
    loud: -19,
    kbps: 64,
    url: `${NASA}46087_20210507_HelicopterFliesOnMars.mp3`,
  },
  'earth-chorus': {
    file: 'earth-chorus.mp3',
    from: 2.9,
    to: 16.3,
    loud: -26,
    kbps: 48,
    url: `${IOWA}plasma-wave/space-audio/sounds/EarthChorus/earchor.mp3`,
  },
  'earth-whistlers': {
    file: 'earth-whistlers.mp3',
    from: 2.1,
    to: 20.3,
    loud: -26,
    kbps: 48,
    url: `${IOWA}plasma-wave/space-audio/sounds/EarthWhistlers/ewhist.mp3`,
  },
  jupiter: {
    file: 'jupiter.mp3',
    from: 7,
    to: 54.4,
    loud: -26,
    kbps: 48,
    url: `${IOWA}plasma-wave/space-audio/sounds/JupiterChorus/jov-chor.mp3`,
  },
  saturn: { file: 'saturn.wav', loud: -25, kbps: 40, url: `${IOWA}space-audio/cassini/SKR1/SKR-03-324.wav` },
  voyager: { file: 'voyager.wav', loud: -25, kbps: 40, url: `${IOWA}plasma-wave/space-audio/vger8204-darker-3.wav` },
  // By yd, CC0. It repeats, so it begins and ends softly.
  music: {
    file: 'music.ogg',
    loud: -21,
    kbps: 112,
    stereo: true,
    fade: [2, 5],
    url: 'https://opengameart.org/content/space-music-out-there',
  },
};

const folder = process.argv[2];
if (!folder) {
  for (const { file, url } of Object.values(CLIPS)) console.log(`${file.padEnd(20)} ${url}`);
  process.exit();
}
const run = promisify(execFile);
const ffmpeg = async (...args) => (await run('ffmpeg', ['-hide_banner', '-nostats', '-y', ...args])).stderr;
const loudness = async (args) =>
  Number((await ffmpeg(...args, '-af', 'ebur128', '-f', 'null', '-')).match(/I:\s+(-?[\d.]+) LUFS(?![\s\S]*I:)/)[1]);

const out = fileURLToPath(new URL('../../site/sounds/', import.meta.url));
await mkdir(out, { recursive: true });
const sizes = await Promise.all(
  Object.entries(CLIPS).map(async ([id, c]) => {
    const input = [...(c.to ? ['-ss', c.from, '-to', c.to] : []), '-i', join(folder, c.file)].map(String),
      gain = c.loud - (await loudness(input)),
      filters = [`volume=${gain.toFixed(2)}dB`, 'alimiter=limit=0.6:level=false'],
      rate = c.kbps > 48 ? 44100 : 22050,
      target = `${out}${id}.mp3`;
    if (c.fade) {
      const { stdout } = await run('ffprobe', [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'csv=p=0',
        join(folder, c.file),
      ]);
      filters.push(`afade=t=in:d=${c.fade[0]}`, `afade=t=out:st=${Number(stdout) - c.fade[1]}:d=${c.fade[1]}`);
    }
    await ffmpeg(
      ...input,
      ...['-af', filters.join(','), '-ac', c.stereo ? '2' : '1', '-ar', String(rate), '-map_metadata', '-1', '-vn'],
      ...['-c:a', 'libmp3lame', '-b:a', `${c.kbps}k`, target],
    );
    const { size } = await stat(target);
    console.log(`${id.padEnd(16)} ${String(Math.round(size / 1024)).padStart(5)} KB  ${gain.toFixed(1)} dB`);
    return size;
  }),
);
console.log(`${(sizes.reduce((a, b) => a + b) / 1048576).toFixed(2)} MB in total`);
