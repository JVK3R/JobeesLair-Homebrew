// Projects sent in on jobees.org and approved (tools/submissions.mjs), through the real builder with GitHub and the API
// answered here (fake-github.mjs): approved ones come on, taken back ones go, one that changed hands is left out, and
// nothing done to one of them ever takes another app off the list.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { approval, notAsApproved, onlySubmissions, sourcesOf } from '../tools/submissions.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const PS4 = fs.existsSync(path.join(root, 'ps4/sources.json'));
const approved = (id, repo, extra = {}) => ({ id, repo, repoId: id * 100, ownerId: id * 1000, category: 'media', description: 'What they wrote', shots: [], ...extra });

// A copy of the builder with a list of one picked app and one kept out, and its own GitHub.
function place(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jl-sent-in-')), list = path.join(dir, PS4 ? 'ps4' : '.');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.join(root, 'tools'), path.join(dir, 'tools'), { recursive: true });
  fs.mkdirSync(list, { recursive: true });
  const { categories } = JSON.parse(fs.readFileSync(path.join(root, PS4 ? 'ps4/sources.json' : 'sources.json'), 'utf8'));
  fs.writeFileSync(path.join(list, 'sources.json'), JSON.stringify({ version: 1, categories, exclude: ['bad/store'], apps: [{ repo: 'maker/pick', category: 'games' }] }));
  const world = { approved: [], repos: { 'maker/pick': { id: 1, owner: 11 } } };
  const read = (file) => JSON.parse(fs.readFileSync(path.join(list, file), 'utf8'));
  const run = (...more) => {
    fs.writeFileSync(path.join(dir, 'world.json'), JSON.stringify(world));
    execFileSync(process.execPath, ['--import', pathToFileURL(path.join(root, 'tests/fake-github.mjs')).href, path.join(dir, 'tools/build-index.mjs'), ...(PS4 ? ['--ps4'] : []), ...more],
      { env: { ...process.env, GITHUB_TOKEN: '', GH_TOKEN: '', APPROVALS_KEY: 'test-key', FAKE_WORLD: path.join(dir, 'world.json'), SUBMISSIONS_REPORT: path.join(dir, 'report.json') }, stdio: 'pipe' });
    return { apps: read('index.json').apps, report: JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8')) };
  };
  // What a run writes over: the list's settings, who was let in, or the index as a run before left it.
  const write = (file, change) => fs.writeFileSync(path.join(list, file), JSON.stringify(change(fs.existsSync(path.join(list, file)) ? read(file) : null)));
  return { world, run, read, write };
}
const names = (apps) => apps.map((app) => app.repo);

test('an approved project is built into the list, and one taken back is gone, in quick runs and whole ones', (t) => {
  const { world, run } = place(t);
  assert.deepEqual(names(run().apps), ['maker/pick']);
  world.repos['new/app'] = { id: 700, owner: 7000 };
  world.approved = [approved(7, 'new/app', { worksOn: '9.00-11.00' })];
  for (const how of [['--submissions'], []]) {
    const { apps, report } = run(...how);
    assert.deepEqual(names(apps), ['maker/pick', 'new/app']);
    const app = apps[1];
    assert.equal(app.worksOn, '9.00-11.00');
    assert.match(PS4 ? app.about : app.note, PS4 ? /^Works on PS4 firmware 9\.00 to 11\.00, as given by the person who made it\.\n\n\S/ : /^Works on PS5 firmware 9\.00 to 11\.00, says its maker\./);
    assert.equal(apps[0].worksOn ?? apps[0].note, undefined);
    assert.equal(app.description, 'What they wrote');
    assert.equal(app.category, 'media');
    assert.equal(app.submitted, 7);
    assert.equal(app.files[0].name, 'app.pkg');
    assert.deepEqual(report, { console: PS4 ? 'ps4' : 'ps5', listed: [7], left: [] });
  }
  world.approved = [];
  assert.deepEqual(names(run('--submissions').apps), ['maker/pick']);
  assert.deepEqual(names(run().apps), ['maker/pick']);
});

test('one renamed by its owner stays on, under its new name', (t) => {
  const { world, run } = place(t);
  run();
  world.repos['a/first-name'] = { id: 200, owner: 2000 };
  world.approved = [approved(2, 'a/first-name')];
  assert.deepEqual(names(run('--submissions').apps), ['maker/pick', 'a/first-name']);
  world.repos['a/other-name'] = { id: 200, owner: 2000 };
  world.repos['a/first-name'].full = 'a/other-name';
  for (const how of [['--submissions'], []]) {
    const { apps, report } = run(...how);
    assert.deepEqual(names(apps), ['maker/pick', 'a/other-name']);
    assert.equal(apps[1].submitted, 2);
    assert.deepEqual(report.listed, [2]);
  }
  world.approved = [];
  assert.deepEqual(names(run('--submissions').apps), ['maker/pick']);
});

test('one handed over, made again or without a file for the console is left out, with why', (t) => {
  const { world, run, read } = place(t);
  run();
  world.repos['b/handed'] = { id: 300, owner: 9 };
  world.repos['c/again'] = { id: 4, owner: 4000 };
  world.repos['d/empty'] = { id: 500, owner: 5000, files: false };
  world.approved = [approved(3, 'b/handed'), approved(4, 'c/again'), approved(5, 'd/empty'), approved(6, 'bad/store')];
  const { apps, report } = run('--submissions');
  assert.deepEqual(names(apps), ['maker/pick']);
  assert.deepEqual(report.listed, []);
  assert.deepEqual(report.left.map((one) => one.id), [3, 4, 5, 6]);
  assert.match(report.left[0].why, /another account/);
  assert.match(report.left[1].why, /not the repository that was approved/);
  assert.match(report.left[2].why, /no release/);
  assert.match(report.left[3].why, /kept out/);
  assert.equal(read('trust.json').owners['b/handed'], undefined, 'whoever has it now is not noted as its owner');
});

test('with the API or GitHub not answering, what was approved stays on', (t) => {
  const { world, run, read } = place(t);
  run();
  world.repos['new/app'] = { id: 700, owner: 7000 };
  world.approved = [approved(7, 'new/app')];
  run('--submissions');
  assert.deepEqual(read('submissions.json').approved.map((one) => one.repo), ['new/app']);
  world.approved = null;
  assert.deepEqual(names(run('--submissions').apps), ['maker/pick', 'new/app']);
  world.approved = [approved(7, 'new/app')];
  world.repos['new/app'].down = true;
  assert.deepEqual(names(run('--submissions').apps), ['maker/pick', 'new/app']);
});

test('one on the list by itself too keeps its place whatever is approved or undone', (t) => {
  const { world, run, write } = place(t);
  write('sources.json', (sources) => ({ ...sources, apps: [{ repo: 'maker/pick', category: 'games' }, { repo: 'own/old-name', category: 'games', note: 'Ours' }] }));
  world.repos['own/app'] = { id: 800, owner: 8000 };
  world.repos['own/old-name'] = { id: 800, owner: 8000, full: 'own/app' };
  assert.deepEqual(names(run().apps), ['maker/pick', 'own/app']);
  world.repos['new/app'] = { id: 700, owner: 7000 };
  world.approved = [approved(8, 'own/app'), approved(7, 'new/app')];
  for (const how of [['--submissions'], [], ['--submissions']]) {
    const { apps, report } = run(...how);
    assert.deepEqual(names(apps), ['maker/pick', 'own/app', 'new/app']);
    assert.deepEqual([apps[1].submitted, apps[1].note, apps[2].submitted], [undefined, 'Ours', 7], 'as it was picked');
    assert.deepEqual(report.listed, [8, 7]);
  }
  world.approved = [];
  assert.deepEqual(names(run('--submissions').apps), ['maker/pick', 'own/app']);
  assert.deepEqual(names(run().apps), ['maker/pick', 'own/app']);
});

test('one let in by itself gets the approved words, and stays when that is undone', { skip: !PS4 && 'the PS5 list has none of these' }, (t) => {
  const { world, run, write } = place(t);
  write('trust.json', () => ({ approved: ['found/app'], owners: {} }));
  world.repos['found/app'] = { id: 900, owner: 9000 };
  assert.deepEqual(run().apps.map((app) => [app.repo, app.description]), [['maker/pick', 'from GitHub'], ['found/app', 'from GitHub']]);
  world.approved = [approved(9, 'found/app')];
  const { apps } = run();
  assert.deepEqual([apps[1].repo, apps[1].description, apps[1].category, apps[1].submitted], ['found/app', 'What they wrote', 'media', undefined]);
  world.approved = [];
  assert.deepEqual(names(run('--submissions').apps), ['maker/pick', 'found/app']);
  assert.equal(run().apps[1].description, 'from GitHub');
});

test('a quick run changes nothing but the approved ones, and is refused without a list to add to', (t) => {
  const { world, run, write, read } = place(t);
  assert.throws(() => run('--submissions'), /run the whole build first/);
  run();
  const many = Array.from({ length: 30 }, (_, n) => ({ id: `k/${n}`, repo: `k/${n}`, name: `K ${n}`, platform: 'ps4', extra: n }));
  write('index.json', (index) => ({ ...index, apps: many }));
  world.repos['new/app'] = { id: 700, owner: 7000 };
  world.approved = [approved(7, 'new/app')];
  assert.deepEqual(run('--submissions').apps.slice(0, 30), many);
  const { generated } = read('index.json');
  run('--submissions');
  assert.equal(read('index.json').generated, generated, 'nothing new, the same list');
  world.approved = [];
  assert.deepEqual(run('--submissions').apps, many);
  assert.ok(read('index.json').generated > generated);
  assert.deepEqual(onlySubmissions([{ id: 'a' }, { id: 'b', submitted: 1 }, { id: 'c', submitted: 2 }], [{ id: 'a', submitted: 3 }], [2]), [{ id: 'a' }, { id: 'c', submitted: 2 }]);
});

test('when many repositories can not be read, the index stays as it was', (t) => {
  const { world, run, write, read } = place(t);
  const picks = Array.from({ length: 12 }, (_, n) => `many/app${n}`);
  picks.forEach((repo, n) => { world.repos[repo] = { id: 1000 + n, owner: 5 }; });
  write('sources.json', (sources) => ({ ...sources, apps: picks.map((repo) => ({ repo, category: 'games' })) }));
  assert.equal(run().apps.length, 12);
  const before = read('index.json');
  for (const repo of picks.slice(0, 6)) world.repos[repo].down = true;
  assert.throws(() => run(), (error) => /left as it was/.test(String(error.stdout)));
  assert.deepEqual(read('index.json'), before);
});

test('"emptied" empties the list in quick runs too, approved ones with it, and only a whole run fills it again', { skip: !PS4 && 'the PS4 list has this' }, (t) => {
  const { world, run, write, read } = place(t);
  world.repos['new/app'] = { id: 700, owner: 7000 };
  world.approved = [approved(7, 'new/app')];
  assert.equal(run().apps.length, 2);
  const before = read('index.json').generated;
  write('sources.json', (sources) => ({ ...sources, emptied: true }));
  for (const how of [['--submissions'], [], ['--submissions']]) {
    const { apps, report } = run(...how);
    assert.deepEqual(apps, []);
    assert.equal(read('index.json').emptied, true);
    assert.match(report.left[0].why, /switched off/);
  }
  assert.ok(read('index.json').generated > before);
  write('sources.json', ({ emptied, ...sources }) => sources);
  assert.throws(() => run('--submissions'), /emptied one/);
  assert.equal(read('index.json').emptied, true);
  assert.equal(run().apps.length, 2);
  assert.equal(read('index.json').emptied, undefined);
});

test('the PS5 Repository List not answering leaves on what it gave last time', { skip: PS4 && 'the PS5 list has this' }, (t) => {
  const { world, run, write } = place(t);
  write('sources.json', (sources) => ({ ...sources, upstream: { name: 'The list', author: 'x', url: 'https://list.example', config: 'https://list.example/config.json', categories: { Games: 'games' } } }));
  write('trust.json', () => ({ approved: ['up/stream'], owners: {} }));
  world.repos['up/stream'] = { id: 600, owner: 6000 };
  world.upstream = { categories: [{ id: 1, name: 'Games' }], repos: [{ url: 'https://github.com/up/stream', categoryId: 1 }] };
  assert.deepEqual(names(run().apps), ['maker/pick', 'up/stream']);
  for (const answer of [undefined, { categories: [], repos: [] }]) {
    world.upstream = answer;
    assert.deepEqual(run().apps.map((app) => [app.repo, app.category]), [['maker/pick', 'games'], ['up/stream', 'games']]);
  }
});

test('the workflow builds on the list as it is when it starts', () => {
  const flow = fs.readFileSync(path.join(root, '.github/workflows', PS4 ? 'ps4-index.yml' : 'index.yml'), 'utf8').replace(/\r/g, '');
  assert.match(flow, /actions\/checkout@v4\n\s+with:\n\s+ref: main/, 'not the commit it was asked at: a run that waited would undo the one before it');
  assert.match(flow, /git reset --hard origin\/main/);
  assert.match(flow, /apt-get update -q && sudo apt-get install/);
});

test("a picked app stays as it was picked, a strange category is System, and what isn't an approval is dropped", () => {
  const rules = { picked: new Set(['maker/pick']), excluded: new Set(), categories: [{ id: 'media' }] };
  assert.deepEqual(sourcesOf([approved(1, 'Maker/Pick'), approved(2, 'x/y', { category: 'jobee' })], rules).map((one) => [one.repo, one.category]), [['x/y', 'system']]);
  for (const wrong of [null, {}, approved(1, '../../etc'), approved(1, 'a/b/c'), approved(1, 'a/b', { ownerId: 0 }), approved(1, 'a/b', { repoId: '5' })]) assert.equal(approval(wrong), null);
  assert.deepEqual(approval(approved(1, 'a/b', { shots: ['http://127.0.0.1/x.png', 'https://evil.example/x.png', 'https://raw.githubusercontent.com/a/b/main/x.png'] })).shots, ['https://raw.githubusercontent.com/a/b/main/x.png']);
  assert.equal(notAsApproved({ repo: 'a/b' }, { id: 1 }), null, 'only the ones sent in are held to it');
});
