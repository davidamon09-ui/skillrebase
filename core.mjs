import { parse as yaml } from 'yaml';
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
export const encode = (s) => new TextEncoder().encode(s);
export function string(bytes) {
  if (!bytes || bytes.length > 500_000 || bytes.includes(0)) return null;
  try {
    return decoder.decode(bytes);
  } catch {
    return null;
  }
}
function same(a, b) {
  return a === b || !!(a && b && a.length === b.length && a.every((v, i) => v === b[i]));
}
const key = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');
const fold = (s) => s.normalize('NFKC').toLowerCase();
export function allowed(p) {
  return p
    .split('/')
    .every(
      (bit) =>
        bit &&
        !bit.startsWith('.') &&
        !/[. ]$|[\\:"*?<>|\x00-\x1f]/.test(bit) &&
        !/^(?:node_modules|__pycache__|__MACOSX|con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(bit) &&
        !/\.(?:pem|key|p12|pfx|pyc)$/i.test(bit) &&
        !/^(?:credentials\.json|id_rsa|id_ed25519|__proto__|constructor|prototype)$/i.test(bit),
    );
}
function meta(bytes) {
  const front = string(bytes)?.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  if (!front) throw Error('Invalid SKILL.md front matter.');
  const info = yaml(front[1], { schema: 'core', maxAliasCount: 0, logLevel: 'error' });
  if (typeof info?.name !== 'string' || !key(info.name))
    throw Error('Missing name in front matter.');
  return info;
}
export function catalog(entries) {
  const files = new Map(),
    ignored = [],
    skills = new Map(),
    warnings = [];
  let size = 0;
  for (const [p, bytes] of entries) {
    if (!allowed(p)) {
      ignored.push(p);
      continue;
    }
    if (files.has(p)) throw Error('Duplicate file – ' + p);
    if ((size += bytes.length) > 32_000_000 || files.size >= 2500)
      throw Error('Maximum 32 MB and 2,500 files per folder.');
    files.set(p, bytes);
  }
  const roots = [...files.keys()]
    .filter((p) => p.endsWith('/SKILL.md') || p === 'SKILL.md')
    .map((p) => p.slice(0, -8));
  if (!roots.length) throw Error('No SKILL.md found in this folder.');
  for (const root of roots) {
    const path = root + 'SKILL.md';
    let m;
    try {
      m = meta(files.get(path));
    } catch (e) {
      throw Error(path + ' · ' + e.message);
    }
    const id = key(m.name);
    if (skills.has(id))
      throw Error(
        'Name collision “' +
          id +
          '” in ' +
          skills.get(id).path +
          ' and ' +
          path +
          '. Check the folders separately.',
      );
    if (id !== m.name || id.length > 64 || !allowed(id))
      throw Error(path + ' · Invalid skill name “' + m.name + '”.');
    if (root && root.split('/').at(-2) !== m.name)
      warnings.push(path + ' · Export directory will be “' + id + '”.');
    if (typeof m.description !== 'string' || !m.description.trim())
      warnings.push(path + ' · Missing description.');
    skills.set(id, { path, root, files: new Map() });
  }
  const byLength = [...skills.values()].sort((a, b) => b.root.length - a.root.length);
  for (const [p, bytes] of files) {
    const owner = byLength.find((s) => p.startsWith(s.root));
    if (!owner) {
      ignored.push(p);
      continue;
    }
    if (byLength.some((s) => s !== owner && p.startsWith(s.root)))
      throw Error('Nested skill – ' + p + ' must be checked separately.');
    owner.files.set(p.slice(owner.root.length), bytes);
  }
  return { skills, ignored, warnings };
}
function lines(s) {
  return s.match(/[^\r\n]*(?:\r\n|\n|\r)|[^\r\n]+$/g) || [];
}
// Stable LCS hunks. Decline large comparisons rather than guessing alignment.
export function hunks(a, b) {
  const n = a.length,
    m = b.length;
  if ((n + 1) * (m + 1) > 1_500_000 || Math.max(n, m) > 4000) return null;
  const d = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      d[i][j] = a[i] === b[j] ? 1 + d[i + 1][j + 1] : Math.max(d[i + 1][j], d[i][j + 1]);
  const out = [];
  let i = 0,
    j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    const start = i,
      y = j;
    while ((i < n || j < m) && !(i < n && j < m && a[i] === b[j])) {
      if (j === m || (i < n && d[i + 1][j] >= d[i][j + 1])) i++;
      else j++;
    }
    out.push({ start, end: i, add: b.slice(y, j) });
  }
  return out;
}
export function mergeText(base, local, incoming) {
  if ([base, local, incoming].includes(null)) return null;
  const a = lines(base),
    left = hunks(a, lines(local)),
    right = hunks(a, lines(incoming));
  if (!left || !right) return null;
  let p = 0,
    prev;
  const result = [];
  for (const h of [...left, ...right].sort((a, b) => a.start - b.start || a.end - b.end)) {
    if (prev && h.start <= prev.end) {
      if (h.start === prev.start && h.end === prev.end && h.add.join('') === prev.add.join(''))
        continue;
      // Insertions at an edit boundary can change meaning. Ask for review.
      if (h.start < prev.end || h.start === h.end || prev.start === prev.end) return null;
    }
    result.push(...a.slice(p, h.start), ...h.add);
    p = h.end;
    prev = h;
  }
  return result.concat(a.slice(p)).join('');
}
export function plan(local, incoming, base) {
  const list = [];
  const names = new Set([
    ...local.skills.keys(),
    ...incoming.skills.keys(),
    ...(base?.skills.keys() || []),
  ]);
  for (const name of names) {
    const [l, r, b] = [local, incoming, base].map((s) => s?.skills.get(name)?.files || new Map());
    const all = new Set([...l.keys(), ...r.keys(), ...b.keys()]);
    const folded = new Set();
    for (const file of [...all].sort()) {
      if (folded.has(fold(file)))
        throw Error('Case-insensitive path collision – ' + name + '/' + file);
      folded.add(fold(file));
      const L = l.get(file),
        R = r.get(file),
        B = b.get(file);
      if (!L && !R) continue;
      let status, choice, merged;
      if (same(L, R)) {
        status = 'same';
        choice = 'local';
      } else if (base && B && (!L || !R)) status = 'remove';
      else if (!R || (base && same(B, R))) {
        status = 'local';
        choice = 'local';
      } else if (!L || (base && same(B, L))) {
        status = 'update';
        choice = 'incoming';
      } else {
        const joined = B ? mergeText(string(B), string(L), string(R)) : null;
        if (joined !== null) {
          merged = encode(joined);
          status = 'merged';
          choice = 'merged';
        } else status = 'conflict';
      }
      list.push({
        name,
        file,
        path: name + '/' + file,
        local: L,
        incoming: R,
        base: B,
        merged,
        status,
        choice,
      });
    }
  }
  return list;
}
export function resolved(rows) {
  const result = new Map(),
    folded = new Set();
  for (const r of rows) {
    if (!['local', 'incoming', 'merged', 'manual'].includes(r.choice))
      throw Error('Unresolved file – ' + r.path);
    const bytes = r[r.choice];
    if (!bytes && !['local', 'incoming'].includes(r.choice)) throw Error('Missing draft.');
    if (!bytes) continue;
    if (!allowed(r.path) || folded.has(fold(r.path)))
      throw Error('Invalid export path – ' + r.path);
    if (r.file === 'SKILL.md' && meta(bytes).name !== r.name)
      throw Error('Skill name mismatch – ' + r.path);
    result.set(r.path, bytes);
    folded.add(fold(r.path));
  }
  if (!result.size) throw Error('The selection contains no skill.');
  for (const path of result.keys()) {
    const bits = path.split('/');
    if (!result.has(bits[0] + '/SKILL.md')) throw Error('SKILL.md for ' + bits[0] + ' is missing.');
    while (bits.length > 1) {
      bits.pop();
      if (folded.has(fold(bits.join('/')))) throw Error('File and directory collision – ' + path);
    }
  }
  return result;
}
export const summary = (rows) =>
  rows.map((r) => ({
    path: r.path,
    status: r.status,
    choice: r.choice || null,
    localBytes: r.local?.length ?? null,
    incomingBytes: r.incoming?.length ?? null,
  }));
