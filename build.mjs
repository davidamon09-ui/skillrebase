import fs from 'node:fs';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
const read = (p) => fs.readFileSync(p, 'utf8');
fs.mkdirSync('release', { recursive: true });
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const libs = [
  '@fontsource-variable/geist',
  '@radix-ui/react-icons',
  'fflate',
  'framer-motion',
  'motion-dom',
  'motion-utils',
  'tslib',
  'react',
  'react-dom',
  'scheduler',
  'yaml',
];
function license(name) {
  const dir = 'node_modules/' + name + '/';
  const p = fs.readdirSync(dir).find((s) => /^license(\.(md|txt))?$/i.test(s));
  if (!p) throw Error('License missing for ' + name);
  return name + ' ' + JSON.parse(read(dir + 'package.json')).version + '\n' + read(dir + p);
}
const font = fs
  .readFileSync('node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2')
  .toString('base64');
const name = 'SkillRebase';
const dir = 'skillrebase';
const js = await build({
  entryPoints: ['app.jsx'],
  bundle: true,
  write: false,
  jsx: 'automatic',
  minify: true,
  target: ['es2022'],
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'inline',
});
const css = (
  await postcss([tailwind({ content: ['ui.jsx', 'app.jsx'] })]).process(read('base.css'), {
    from: undefined,
  })
).css.replace('GEIST64', font);
const notices = [
  read('LICENSE'),
  ...libs.filter((l) => l !== 'yaml' || dir === 'skillrebase').map(license),
].join('\n\n');
const html =
  '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src https://api.github.com; object-src 'none'; media-src blob:; base-uri 'none'; form-action 'none'\">" +
  '<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' +
  name +
  '</title><style>' +
  css +
  '</style></head>' +
  '<body class="' +
  dir +
  '"><main id="root"></main><template id="licenses">' +
  escape(notices) +
  '</template>' +
  '<script>' +
  js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>';
fs.writeFileSync('release/' + name + '.html', html);
fs.writeFileSync('release/index.html', html);
const dest = 'release/skills/' + dir;
fs.mkdirSync(dest + '/scripts', { recursive: true });
fs.copyFileSync('skill.md.txt', dest + '/SKILL.md');
fs.writeFileSync(
  dest + '/LICENSE',
  read('LICENSE') + (dir === 'skillrebase' ? '\n' + license('yaml') : ''),
);
await build({
  entryPoints: ['cli.mjs'],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node22',
  outfile: dest + '/scripts/run.cjs',
  legalComments: 'inline',
});
console.log(name, Buffer.byteLength(html), 'bytes');

import { zipSync } from 'fflate';
const archive = {};
for (const file of ['scripts/run.cjs', 'SKILL.md', 'LICENSE']) {
  archive[dir + '/' + file] = fs.readFileSync(dest + '/' + file);
}
fs.writeFileSync(
  'release/' + name + '-Skill.zip',
  zipSync(archive, { level: 9, mtime: new Date(2026, 11, 26, 12) }),
);
