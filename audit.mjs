import { string } from './core.mjs';
function relative(path, target) {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/|#|\?)/i.test(target)) return null;
  const stack = path.split('/').slice(0, -1);
  let decoded;
  try {
    decoded = decodeURIComponent(target.split(/[?#]/)[0]);
  } catch {
    return target;
  }
  for (const part of decoded.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (stack.length === 1) return target;
      stack.pop();
    } else stack.push(part);
  }
  return stack.join('/');
}
function* prose(text) {
  let fence = '';
  const lines = text.split(/\r\n?|\n/);
  for (const [index, line] of lines.entries()) {
    const prefix = line.trimStart().match(/^(\x60{3,}|~{3,})/)?.[1];
    if (prefix) {
      if (!fence) fence = prefix;
      else if (prefix.startsWith(fence)) fence = '';
      continue;
    }
    if (fence || /^(?:    |\t)/.test(line)) continue;
    yield { line: index + 1, text: line.replace(/\x60+.*?\x60+/g, '') };
  }
}
const executable =
  /(?:^|\/)scripts\/|\.(?:py[wc]?|[cm]?js|tsx?|jsx|sh|zsh|bash|ps1|rb|bat|cmd|exe|dll|so|dylib|pl|php|lua|vbs|wasm)$/i;
export function isScript(path, data) {
  return executable.test(path) || (data?.[0] === 35 && data?.[1] === 33);
}
// Examine the selected result. Nothing here resolves a network address or runs a script.
export function audit(rows) {
  const active = rows.filter((r) => r.choice && r[r.choice]);
  const names = new Set(active.map((r) => r.path)),
    dirs = new Set(),
    facts = new Map(),
    notes = [];
  for (const p of names) {
    const bits = p.split('/');
    while (bits.length > 1) {
      bits.pop();
      dirs.add(bits.join('/'));
    }
  }
  for (const r of active) {
    const bytes = r[r.choice],
      path = r.path;
    if (
      isScript(path, bytes) &&
      (!r.local || bytes.length !== r.local.length || !bytes.every((x, i) => x === r.local[i]))
    ) {
      notes.push({ kind: 'script', path, message: r.local ? 'Changed script' : 'New script' });
    }
    if (!/\.(?:md|mdx|markdown|txt)$/i.test(path)) continue;
    const content = string(bytes);
    if (content === null) {
      notes.push({ kind: 'skipped', path, message: 'Text too large or binary. Check manually.' });
      continue;
    }
    for (const { text, line } of prose(content)) {
      const add = (field, value) => {
        const key = r.name + '\0' + field;
        const val = value.trim().toLowerCase().replace(/\s+/g, ' ');
        const prev = facts.get(key);
        if (!prev) facts.set(key, { val, path, line });
        else if (prev.val !== val)
          notes.push({
            kind: 'conflict',
            path,
            line,
            otherPath: prev.path,
            otherLine: prev.line,
            message:
              'Check ' +
              (field.startsWith('opposing instructions') ? 'opposing instructions' : field) +
              ' against ' +
              prev.path +
              ' · line ' +
              prev.line,
          });
      };
      for (const m of text.matchAll(
        /\]\(\s*(?:<([^>\n]+)>|([^\s)]+))(?:\s+["'][^)]*["'])?\s*\)/g,
      )) {
        const target = relative(path, m[1] || m[2]);
        if (target && !names.has(target) && !dirs.has(target))
          notes.push({
            kind: 'reference',
            path,
            line,
            target,
            message: 'Missing file · ' + target,
          });
      }
      for (const m of text.matchAll(/\b(?:HH:)?MM:SS\b/gi)) add('timestamp format', m[0]);
      const field = text.match(
        /^\s*(?:[-*]\s*)?(language|title(?: limit| length)?|output format|format|tone|sprache|titel|ausgabeformat)\s*:\s*(.{1,120})$/i,
      );
      if (field) add(field[1].toLowerCase(), field[2]);
      const order = text.match(
        /^\s*(?:[-*]\s*)?(always|never|must not|must|do not|immer|niemals)\s+([^.!?]{2,130})[.!?]?\s*$/i,
      );
      if (order)
        add(
          'opposing instructions for “' + order[2].trim().toLowerCase() + '”',
          /never|not|niemals/i.test(order[1]) ? 'no' : 'yes',
        );
    }
  }
  return notes;
}
