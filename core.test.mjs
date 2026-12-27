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
import { audit, isScript } from './audit.mjs';
import { repository, fetchUpdate } from './github.mjs';
test('confirmed deletion warns about a missing reference until restored', () => {
  const source = head + 'Read [style](references/style.md#sizes)\n';
  const l = make(source, { 'references/style.md': 'Hello' });
  const rows = plan(l, make(source), l);
  const deleted = rows.find((r) => r.file === 'references/style.md');
  deleted.choice = 'incoming';
  const [warning] = audit(rows);
  assert.equal(warning.line, 5);
  assert.equal(warning.target, 'text-team/references/style.md');
  deleted.choice = 'local';
  assert.deepEqual(audit(rows), []);
});
test('relative assets, code blocks, fragments and external links', () => {
  const sample = make(
    head +
      '[a](#heading) [test](https://example.test/) [m](notes/read.md) \n~~~md\n[x](fake.html)\n~~~\n`[y](also-fake)`\n',
    { 'notes/read.md': '[go](../assets/a%20b.txt)', 'assets/a b.txt': 'present' },
  );
  assert.deepEqual(audit(plan(sample, sample)), []);
});
test('conflicting time formats, explicit language and opposing directives point at both files', () => {
  const a = make(head + 'Format MM:SS\nLanguage: English\nNever upload files.\n', {
    'references/next.md': 'HH:MM:SS\nLanguage: German\nAlways upload files.',
  });
  const hits = audit(plan(a, a));
  assert.equal(hits.length, 3);
  assert.ok(hits.every((x) => x.otherPath === 'text-team/SKILL.md' && x.line));
});
test('check both new scripts and revised executable bytes, ignoring retained local scripts', () => {
  const l = make(base, { 'scripts/one': 'draft' });
  const r = make(base, { 'scripts/one': 'revised', 'two.py': 'pass' });
  const rows = plan(l, r, l);
  assert.equal(audit(rows).length, 2);
  rows.find((r) => r.file === 'scripts/one').choice = 'local';
  assert.equal(audit(rows).length, 1);
  assert.ok(isScript('runner', encode('#!/bin/sh\n')));
});
const hash = 'f'.repeat(40);
function repoFixture(paths, flags = {}) {
  const calls = [];
  const tree = Object.entries(paths).map(([path, data]) => ({
    type: 'blob',
    mode: path.endsWith('link') ? '120000' : '100644',
    path,
    size: encode(data).length,
    sha: hash,
  }));
  const request = async (url, opts) => {
    calls.push(url);
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.redirect, 'error');
    if (url.includes('/trees/')) return Response.json({ tree, sha: hash, ...flags });
    return new Response(encode(base));
  };
  return { calls, request };
}
test('GitHub import stays in one repository and fetches immutable selected blobs', async () => {
  const { calls, request } = repoFixture({
    'skills/text-team/SKILL.md': base,
    'skills/text-team/link': 'no',
    'other/SKILL.md': 'no',
    'skills/text-team/.env': 'no',
  });
  const result = await fetchUpdate(
    'https://github.com/editor/review',
    'skills/text-team',
    'main',
    request,
  );
  assert.equal(result.skills.size, 1);
  assert.equal(result.ignored.length, 2);
  assert.deepEqual(calls, [
    'https://api.github.com/repos/editor/review/git/trees/main?recursive=1',
    'https://api.github.com/repos/editor/review/git/blobs/' + hash,
  ]);
});
test('refuse invalid GitHub paths, truncated trees, large imports and API failures', async () => {
  for (const bad of [
    'a/..',
    'https://example.test/a/b',
    'user:token@github.com/a/b',
    'a/b?token',
    'a/b/tree/main',
  ])
    assert.throws(() => repository(bad));
  const paths = { 'SKILL.md': base };
  await assert.rejects(fetchUpdate('a/b', '../secrets', 'main', repoFixture(paths).request));
  await assert.rejects(
    fetchUpdate('a/b', '', 'main', repoFixture(paths, { truncated: true }).request),
    /Incomplete/,
  );
  await assert.rejects(
    fetchUpdate('a/b', '', 'main', async () => new Response('', { status: 403 })),
    /403/,
  );
  for (let i = 0; i < 40; i++) paths['r' + i] = base;
  await assert.rejects(fetchUpdate('a/b', '', 'main', repoFixture(paths).request), /40 files/);
});
