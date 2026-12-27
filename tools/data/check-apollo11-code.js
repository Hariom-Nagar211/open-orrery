// Compares the lines of the original program in site/js/data/apollo11.js with the program itself, and their line numbers.
// Usage: node tools/data/check-apollo11-code.js path/to/Luminary099 (from https://github.com/chrislgarry/Apollo-11)
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CODE } from '../../site/js/data/apollo11.js';

let wrong = 0;
for (const c of CODE) {
  const all = (await readFile(join(process.argv[2], `${c.file}.agc`), 'utf8')).split(/\r?\n/);
  c.lines.forEach((line, i) => {
    if (all[c.line - 1 + i] === line) return;
    wrong++;
    console.log(`${c.file}:${c.line + i}\n  here  ${line}\n  there ${all[c.line - 1 + i]}`);
  });
}
console.log(wrong ? `${wrong} lines differ` : 'every line is the same');
process.exitCode = wrong ? 1 : 0;
