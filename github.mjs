import { allowed, catalog } from './core.mjs';
const sha = /^[a-f0-9]{40}$/;
export function repository(input) {
  const value = input
    .trim()
    .replace(/^https:\/\/github\.com\//i, '')
    .replace(/\/$/, '')
    .replace(/\.git$/, '');
  if (!/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i.test(value) || /\/\.{1,2}$/.test(value))
    throw Error('Use owner/repo or a public https://github.com/owner/repo URL.');
  return value;
}
export async function fetchUpdate(input, folder = '', ref = '', request = fetch) {
  const repo = repository(input);
  const root = folder.trim().replace(/^\/|\/$/g, '');
  const branch = ref.trim() || 'HEAD';
  if (
    !/^[a-z0-9._/-]{1,200}$/i.test(branch) ||
    branch.split('/').some((s) => !s || s === '.' || s === '..')
  )
    throw Error('Invalid branch or commit.');
  if (root && root.split('/').some((s) => !s || s === '.' || s === '..' || /[\\?#:\0]/.test(s)))
    throw Error('Use a folder relative to the repository.');
  const prefix = root ? root + '/' : '';
  const get = async (part, raw = false) => {
    const response = await request('https://api.github.com/repos/' + repo + '/git/' + part, {
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(25000),
      headers: { Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' },
    });
    if (!response.ok)
      throw Error(
        'GitHub returned ' +
          response.status +
          '. ' +
          ([403, 429].includes(response.status)
            ? 'Rate limit or access restriction. Use a downloaded folder or try later.'
            : 'Check the public repository and branch.'),
      );
    return raw ? new Uint8Array(await response.arrayBuffer()) : response.json();
  };
  const tree = await get('trees/' + encodeURIComponent(branch) + '?recursive=1');
  if (tree.truncated || !Array.isArray(tree.tree) || !sha.test(tree.sha))
    throw Error('Incomplete GitHub file tree. Choose a local folder.');
  const paths = tree.tree
    .filter((x) => x.type !== 'tree' && x.path.startsWith(prefix))
    .map((x) => ({ ...x, path: x.path.slice(prefix.length) }));
  const regular = (x) => x.type === 'blob' && /^100(644|755)$/.test(x.mode) && allowed(x.path);
  const roots = paths
    .filter((x) => regular(x) && /(^|\/)SKILL\.md$/.test(x.path))
    .map((x) => x.path.slice(0, -8));
  if (!roots.length) throw Error('No SKILL.md in this folder. Check the path and branch.');
  if (roots.length > 40) throw Error('Choose a more specific skill folder.');
  const selected = paths.filter((x) => regular(x) && roots.some((r) => x.path.startsWith(r)));
  if (
    selected.length > 40 ||
    selected.some((x) => !sha.test(x.sha) || !Number.isSafeInteger(x.size) || x.size < 0) ||
    selected.reduce((n, x) => n + x.size, 0) > 32e6
  )
    throw Error(
      'Choose a narrower folder or use a local copy. Imports support 40 files and 32 MB.',
    );
  const entries = [];
  for (const x of selected) {
    const bytes = await get('blobs/' + x.sha, true);
    if (bytes.byteLength !== x.size) throw Error('Incomplete file · ' + x.path);
    entries.push([x.path, bytes]);
  }
  const result = catalog(entries);
  result.ignored.push(
    ...paths
      .filter((x) => !regular(x) && roots.some((r) => x.path.startsWith(r)))
      .map((x) => x.path),
  );
  return {
    ...result,
    folder: repo + (root ? '/' + root : '') + ' · ' + tree.sha.slice(0, 8),
    source: { repo, folder: root, ref: branch, tree: tree.sha },
  };
}
