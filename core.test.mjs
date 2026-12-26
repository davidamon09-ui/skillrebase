import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, encode, string, plan, mergeText, resolved, summary, allowed } from './core.mjs';
const head = '---\nname: text-team\ndescription: Tests.\n---\n';
const base = head + 'First\nMiddle\nLast\n';
const make = (s = base, other = {}) =>
  catalog(
    Object.entries({ 'SKILL.md': s, ...other }).map(([k, v]) => [
      k,
      typeof v === 'string' ? encode(v) : v,
    ]),
  );
test('identical installation', () => {
  const r = plan(make(), make());
  assert.equal(r[0].status, 'same');
  assert.equal(string(resolved(r).get('text-team/SKILL.md')), base);
});
test('two-way edits require review; no contents in summary', () => {
  const r = plan(make(), make(base + 'ABC'));
  assert.equal(r[0].status, 'conflict');
  assert.throws(() => resolved(r));
  assert.ok(!JSON.stringify(summary(r)).includes('ABC'));
});
test('only upstream changed', () => {
  const r = plan(make(), make(base + 'update'), make());
  assert.equal(r[0].choice, 'incoming');
});
test('only local changed', () => {
  const r = plan(make(base + 'local'), make(), make());
  assert.equal(r[0].choice, 'local');
});
test('combine independent edits in one file', () => {
  const r = plan(make(base.replace('First', 'One')), make(base.replace('Last', 'Three')), make());
  assert.equal(r[0].status, 'merged');
  assert.equal(string(r[0].merged), head + 'One\nMiddle\nThree\n');
});
test('different edits on same line or simultaneous insertions require review', () => {
  assert.equal(mergeText('A\nB\n', 'A\nX\n', 'A\nY\n'), null);
  assert.equal(mergeText('Z', 'a\nZ', 'b\nZ'), null);
});
test('sidecars are compared and deletions require a choice', () => {
  const c = make(base, { 'scripts/a.py': 'print(123)' });
  const r = plan(c, make(), c);
  assert.equal(r[1].status, 'remove');
  assert.throws(() => resolved(r));
  r[1].choice = 'incoming';
  assert.equal(resolved(r).size, 1);
});
test('binary file conflict stays byte-exact', () => {
  const a = new Uint8Array([0, 5, 255]),
    b = new Uint8Array([0, 1, 77]);
  const rows = plan(make(base, { 'assets/a.png': a }), make(base, { 'assets/a.png': b }));
  assert.equal(rows[1].status, 'conflict');
  rows[1].choice = 'local';
  assert.deepEqual(resolved(rows).get('text-team/assets/a.png'), a);
});
test('blocks collisions within a collection and case collisions across files', () => {
  assert.throws(() =>
    catalog([
      ['aa/SKILL.md', encode(head)],
      ['bb/SKILL.md', encode(head)],
    ]),
  );
  assert.throws(() => plan(make(base, { 'a.txt': 'one' }), make(base, { 'A.txt': 'two' })));
});
test('non-skill files and hidden paths are ignored', () => {
  const c = catalog([
    ['s/text-team/SKILL.md', encode(head)],
    ['s/.env', encode('x')],
    ['s/text-team/.git/x', encode('x')],
    ['s/test', encode('x')],
  ]);
  assert.equal(c.ignored.length, 3);
  assert.equal(c.skills.size, 1);
  for (const p of [
    '../foo',
    'a/b/.env',
    'a/credentials.json',
    '/tmp/no',
    'a/b.pem',
    'a\\b',
    'con.txt',
    'a/__proto__',
  ])
    assert.equal(allowed(p), false);
});
test('invalid frontmatter, nested packs and missing entrypoint rejected', () => {
  assert.throws(() => make('not a skill'));
  assert.throws(() => make(base, { 'child/SKILL.md': head.replace('text-team', 'child') }));
  const r = plan(make(), make());
  r[0].choice = 'manual';
  r[0].manual = encode(head.replace('text-team', 'other'));
  assert.throws(() => resolved(r));
});
test('CRLF, repeated identical changes and adjacent edits', () => {
  assert.equal(mergeText('a\r\nb\r\n', 'A\r\nb\r\n', 'a\r\nB\r\n'), 'A\r\nB\r\n');
  assert.equal(mergeText('x\nz', 'y\nz', 'y\nz'), 'y\nz');
});
test('file/folder conflicts block export', () => {
  assert.throws(() => resolved(plan(make(base, { logs: 'a' }), make(base, { 'logs/1': 'x' }))));
});
