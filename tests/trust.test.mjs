import test from 'node:test';
import assert from 'node:assert/strict';
import { letIn, letInAs, sameOwner, someMissing } from '../tools/trust.mjs';

test('a repository that turns up by itself waits until it is let in', () => {
  const found = [{ repo: 'Known/App' }, { repo: 'stranger/new-app' }];
  const { listed, waiting } = letIn(found, { approved: ['known/app'] });
  assert.deepEqual(listed.map((s) => s.repo), ['Known/App']);
  assert.deepEqual(waiting.map((s) => s.repo), ['stranger/new-app']);
  assert.equal(letIn(found, {}).listed.length, 0);
});

test('one let in stays in when it is found under a name it had before', () => {
  const trust = { approved: ['abhi245y/dcord'], owners: { 'abhi245y/dcord': 30886770 } };
  const found = [{ repo: 'abhi245y/ps5-discord', now: { name: 'abhi245y/dcord', id: 1425363066, owner: 30886770 } }];
  assert.equal(letIn(found, trust).listed.length, 1);
  found[0].now.owner = 7;
  assert.equal(letIn(found, trust).waiting.length, 1, 'the name it was let in under, another account');
  delete found[0].now;
  assert.equal(letIn(found, trust).waiting.length, 1, 'GitHub not asked, or it is gone');
});

test('one renamed after it was let in is known by its number and its owner\'s, both', () => {
  const trust = { approved: ['Maker/App'], owners: { 'maker/app': 1001 }, ids: { 'maker/app': 55 } };
  assert.equal(letInAs({ name: 'maker/app-two', id: 55, owner: 1001 }, trust), 'maker/app');
  assert.equal(letInAs({ name: 'NewMaker/app', id: 55, owner: 1001 }, trust), 'maker/app', 'the account renamed itself');
  assert.equal(letInAs({ name: 'other/app', id: 55, owner: 2002 }, trust), null, 'handed over');
  assert.equal(letInAs({ name: 'maker/other', id: 56, owner: 1001 }, trust), null, 'another of theirs');
  assert.equal(letInAs({ name: 'x/y', id: undefined, owner: 1001 }, { ...trust, ids: {} }), null);
});

test('names are asked about only while one let in was not found under its own', () => {
  assert.equal(someMissing([{ repo: 'A/b' }, { repo: 'c/d' }], { approved: ['a/B'] }), false);
  assert.equal(someMissing([{ repo: 'c/d' }], { approved: ['a/B'] }), true);
});

test('a repository whose account changed hands is held back', () => {
  const trust = { owners: { 'maker/app': 1001 } };
  assert.ok(sameOwner(trust, 'Maker/App', 1001));
  assert.ok(!sameOwner(trust, 'maker/app', 2002), 'the same name, another account');
  assert.equal(trust.owners['maker/app'], 1001, 'and the note of whose it was stays');
  assert.ok(sameOwner(trust, 'maker/second', 1001));
  assert.ok(!sameOwner(trust, 'maker/second', 7));
  assert.ok(!sameOwner(trust, 'maker/third', undefined));
});

test('a repository is held to every name it goes by, and noted under each', () => {
  const trust = { owners: { 'maker/app': 1001 } };
  assert.ok(!sameOwner(trust, ['found/under', 'Maker/App'], 2002, 55), 'the name it has now was somebody else\'s');
  assert.deepEqual(trust, { owners: { 'maker/app': 1001 } });
  assert.ok(sameOwner(trust, ['maker/old-name', 'Maker/App'], 1001, 55));
  assert.deepEqual(trust, { owners: { 'maker/app': 1001, 'maker/old-name': 1001 }, ids: { 'maker/app': 55, 'maker/old-name': 55 } });
});
