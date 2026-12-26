// Packs the whole site, with Three.js, every map and every data file, into dist/open-orrery.html.
// The result opens with a double-click and needs no internet connection.
import { build } from 'esbuild';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';

const site = new URL('../site/', import.meta.url);
const read = (path) => readFile(new URL(path, site), 'utf8');

const bundle = await build({
  entryPoints: [new URL('js/main.js', site).pathname.replace(/^\/(?=[A-Za-z]:)/, '')],
  bundle: true,
  write: false,
  format: 'esm',
  target: 'es2022',
  minifySyntax: true,
  minifyWhitespace: true,
  legalComments: 'inline',
  charset: 'utf8',
  external: ['node:*'],
});
const code = bundle.outputFiles[0].text.replace(/<\/script/g, '<\\/script');

const tags = [];
for (const name of (await readdir(new URL('data/', site))).sort()) {
  const text = (await read(`data/${name}`)).trim().replace(/<(?=\/script|!--)/gi, '\\u003c');
  tags.push(`<script type="text/plain" data-file="data/${name}">${text}</script>`);
}
for (const folder of ['maps/small/', 'maps/'])
  for (const name of (await readdir(new URL(folder, site))).filter((f) => f.endsWith('.jpg')).sort()) {
    const base64 = await readFile(new URL(folder + name, site), 'base64');
    tags.push(`<script type="text/plain" data-file="${folder}${name}">${base64}</script>`);
  }
for (const name of (await readdir(new URL('ground/', site))).sort())
  tags.push(
    `<script type="text/plain" data-file="ground/${name}">${await readFile(new URL(`ground/${name}`, site), 'base64')}</script>`,
  );
for (const name of (await readdir(new URL('sounds/', site))).sort())
  tags.push(
    `<script type="text/plain" data-file="sounds/${name}">${await readFile(new URL(`sounds/${name}`, site), 'base64')}</script>`,
  );

// Every copy has to carry the licenses of what is inside it.
const repo = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const licenses = [
  await repo('LICENSE'),
  await repo('CREDITS.md'),
  '# Three.js license',
  await repo('node_modules/three/LICENSE'),
];
tags.unshift(`<script type="text/plain" data-file="licenses">\n${licenses.join('\n')}\n</script>`);

const swap = (text, from, to) => {
  if (text.split(from).length !== 2) throw new Error(`Expected exactly one: ${from}`);
  return text.replace(from, () => to);
};
let page = await read('index.html');
for (const [tag, path] of [...page.matchAll(/<link rel="stylesheet" href="(css\/[\w-]+\.css)">/g)])
  page = swap(page, tag, `<style>\n${await read(path)}</style>`);
page = page.replace(/<!-- only on the website -->[\s\S]*?<!-- \/only on the website -->\n/, '');
page = page.replace(/<script type="importmap">[\s\S]*?<\/script>\n/, '');
page = swap(
  page,
  '<script type="module" src="js/main.js"></script>',
  `${tags.join('\n')}\n<script type="module">${code}</script>`,
);

const icon = encodeURIComponent(await read('icon.svg'));
page = swap(page, 'href="icon.svg"', `href="data:image/svg+xml,${icon}"`);

const { license, version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const note = `<!-- Open Orrery ${version} (${license}). Includes Three.js (MIT). Licenses and credits are in the "licenses" block below. -->`;
page = swap(page, '<!DOCTYPE html>', `<!DOCTYPE html>\n${note}`);

const dist = new URL('../dist/', import.meta.url);
await mkdir(dist, { recursive: true });
await writeFile(new URL('open-orrery.html', dist), page);
console.log(`dist/open-orrery.html  ${(Buffer.byteLength(page) / 1048576).toFixed(1)} MB`);
