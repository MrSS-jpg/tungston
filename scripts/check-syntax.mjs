#!/usr/bin/env node
// Per-file syntax validation. `node --check a.js b.js` only checks the first file,
// so every bundle/source file is validated individually.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const files = [
  '_worker.js',
  'dist/_worker.js',
  '_reaper.js',
  'worker.entry.mjs',
  'script.js',
  'forgery.js',
  'api/_lib/pool.mjs',
  'api/playground/generate.mjs',
  'api/account/delete.mjs',
  'scripts/build-cf-worker.mjs',
  'scripts/local-dev.mjs',
  'scripts/reaper-worker.mjs',
];

// Include every top-level api handler.
import { readdirSync } from 'node:fs';
for (const name of readdirSync('api')) {
  if (name.endsWith('.mjs')) files.push(`api/${name}`);
}

let failed = 0;
for (const file of files) {
  if (!existsSync(file)) continue;
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    failed++;
    console.error(`Syntax error in ${file}`);
    if (err.stderr) console.error(String(err.stderr));
  }
}

if (failed) {
  console.error(`\n${failed} file(s) failed syntax validation.`);
  process.exit(1);
}
console.log(`Syntax OK across ${files.length} files.`);
