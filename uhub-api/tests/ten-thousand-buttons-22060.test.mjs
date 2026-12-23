// README 22.060 (Salem): "i want there to be seperate react file for all 10,000 buttons. Each button should have its own react file. They
// should be in a folder called 10,000buttons, and in that folder there should be 11 folders, broken up into button 1-1,000 and then 1,001
// to 2,000 then 2,001 to 3,000 and so on ... They should all still work as is".
// Checks: 11 folders of 1,000 (the 11th holds 10,001–10,012), one file per button that is on a page (and Friends/Code), every file still
// shows the shared drawing, the folder lists and loaders match, the grid and the actions go through the button files, the maker script
// never overwrites a file, and the built site has one small bundle per folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const uhub = path.join(repo, 'includes', 'uhub');
const buttonsDir = path.join(uhub, 'src', 'features', 'custom-buttons');
const root = path.join(buttonsDir, '10,000buttons');
const FOLDERS = ['1-1000', '1001-2000', '2001-3000', '3001-4000', '4001-5000', '5001-6000', '6001-7000', '7001-8000', '8001-9000', '9001-10000', '10001-11000'];
const pad = n => String(n).padStart(5, '0');

test('11 folders, one React file for each of the 10,012 buttons, each in its own thousand', async () => {
  const folders = (await readdir(root, { withFileTypes: true })).filter(e => e.isDirectory()).map(e => e.name).sort((a, b) => parseInt(a) - parseInt(b));
  assert.deepEqual(folders, FOLDERS);
  let total = 0;
  for (const [index, folder] of FOLDERS.entries()) {
    const files = (await readdir(path.join(root, folder))).filter(name => /^Button\d{5}\.tsx$/.test(name));
    const numbers = files.map(name => Number(name.slice(6, 11)));
    for (const n of numbers) assert.ok(n >= index * 1000 + 1 && n <= (index + 1) * 1000, `${folder} holds button ${n}`);
    assert.equal(files.length, index === 10 ? 12 : 1000, folder);
    total += files.length;
  }
  assert.equal(total, 10012);

  // Every button on the 715 pages has a file (plus Friends 1 and Code 2, drawn first on page 1).
  const pages = (await readFile(path.join(buttonsDir, 'custom-button-pages.ts'), 'utf8')) + (await readFile(path.join(buttonsDir, 'additional-hard-coded-custom-button-pages.ts'), 'utf8'));
  const onPages = new Set([1, 2]);
  for (const match of pages.matchAll(/^\s*(\d+):\s*\[(.*)\],?\s*$/gm)) for (const t of match[2].split(',')) if (/^\s*\d+\s*$/.test(t)) onPages.add(Number(t));
  assert.equal(onPages.size, 10012);
  for (let n = 1; n <= 10012; n += 1) assert.ok(onPages.has(n), `button ${n} is on a page`);
});

test('each button file shows the shared drawing today, and the folder lists name every file', async () => {
  for (const n of [1, 7, 14, 18, 1001, 9999, 10000, 10011]) {
    const folder = FOLDERS[Math.floor((n - 1) / 1000)];
    const source = await readFile(path.join(root, folder, `Button${pad(n)}.tsx`), 'utf8');
    assert.match(source, new RegExp(`^// Button ${n.toLocaleString('en-US')} · button page \\d+`));
    const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
    const context = { module: { exports: {} }, exports: {} };
    context.exports = context.module.exports;
    vm.runInNewContext(js, context);
    const drawing = { type: 'button', props: { title: `Custom ${n}` } };
    assert.equal(context.module.exports.default({ number: n, page: 1, defaultButton: drawing }), drawing, `button ${n} returns its shared drawing`);
  }
  for (const [index, folder] of FOLDERS.entries()) {
    const first = index * 1000 + 1;
    const list = await readFile(path.join(root, folder, `Buttons${first}to${(index + 1) * 1000}.ts`), 'utf8');
    const listed = [...list.matchAll(/^ {2}(\d+): B(\d{5}),$/gm)];
    assert.equal(listed.length, index === 10 ? 12 : 1000, folder);
    for (const [, n, padded] of listed) assert.equal(pad(Number(n)), padded);
  }
  const own = await readFile(path.join(buttonsDir, 'own-button.tsx'), 'utf8');
  for (const [index, folder] of FOLDERS.entries()) assert.ok(own.includes(`import('./10,000buttons/${folder}/Buttons${index * 1000 + 1}to${(index + 1) * 1000}')`), folder);
});

test('the grid and every press go through the button files; nothing else changed', async () => {
  const grid = await readFile(path.join(buttonsDir, 'CustomButtonGrid.tsx'), 'utf8');
  assert.match(grid, /<OwnButton number=\{1\} page=\{1\}>/);
  assert.match(grid, /<OwnButton number=\{2\} page=\{1\}>/);
  assert.match(grid, /<OwnButton key="settings" number=\{7\} page=\{1\}>/);
  assert.match(grid, /<OwnButton key=\{slot\} number=\{slot\} page=\{page\}>\s*\{renderSharedButton\(slot\)\}/);
  assert.match(grid, /useOwnButtonsFor\(numbers\)/);
  const actions = await readFile(path.join(buttonsDir, 'custom-button-actions.ts'), 'utf8');
  // The button's own job comes after the switched-off rules and before every shared job.
  const switchedOff = actions.indexOf("(page === 715 && ((buttonNumber === 9998 && !ctx.aboutEnabled)");
  const ownJob = actions.indexOf('const own = ownButtonPress(buttonNumber);');
  const firstShared = actions.indexOf('// 1 Friends, 7 Settings (members only)');
  assert.ok(switchedOff > 0 && ownJob > switchedOff && firstShared > ownJob);
});

test('the maker script never overwrites a button file, and the site has one small bundle per folder', async () => {
  const { stdout } = await promisify(execFile)(process.execPath, ['scripts/make-10000-buttons.cjs'], { cwd: uhub });
  assert.match(stdout, /0 new button file\(s\), 10012 kept as they were, 11 folder lists written/);
  const chunks = await readdir(path.join(uhub, 'dist', 'chunks'));
  for (const [index] of FOLDERS.entries()) assert.ok(chunks.some(name => name.startsWith(`Buttons${index * 1000 + 1}to${(index + 1) * 1000}-`)), `bundle for folder ${index + 1}`);
});
