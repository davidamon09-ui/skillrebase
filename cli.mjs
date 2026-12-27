import path from 'node:path';
import fs from 'node:fs';
import { catalog, plan, allowed, summary } from './core.mjs';
import { audit } from './audit.mjs';
function read(root) {
  if (fs.lstatSync(root).isSymbolicLink()) throw Error('Choose a directory, not a symlink.');
  const data = [],
    skipped = [];
  let size = 0;
  function walk(dir, prefix = '') {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = prefix + item.name,
        full = path.join(dir, item.name);
      if (!allowed(p) || item.isSymbolicLink()) {
        skipped.push(p);
        continue;
      }
      if (item.isDirectory()) walk(full, p + '/');
      else if (item.isFile()) {
        if ((size += fs.statSync(full).size) > 32e6 || data.length >= 2500)
          throw Error('Folder is too large.');
        data.push([p, fs.readFileSync(full)]);
      }
    }
  }
  walk(root);
  const c = catalog(data);
  return { ...c, ignored: c.ignored.concat(skipped) };
}
try {
  const args = process.argv.slice(2);
  if (args.length < 2 || args.length > 3) throw Error('node cli.mjs LOCAL INCOMING [BASE]');
  const cats = args.map(read);
  const rows = plan(...cats),
    findings = audit(rows);
  console.log(
    JSON.stringify(
      {
        sources: cats.map((c) => ({
          skills: c.skills.size,
          warnings: c.warnings,
          ignored: c.ignored,
        })),
        files: summary(rows),
        findings,
      },
      null,
      2,
    ),
  );
  if (
    findings.length ||
    rows.some((r) => !r.choice) ||
    cats.some((c) => c.warnings.length || c.ignored.length)
  )
    process.exitCode = 1;
} catch (e) {
  console.error(e.message);
  process.exitCode = 2;
}
