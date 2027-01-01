import fs from 'node:fs';
import { build } from 'esbuild';
const read = (p) => fs.readFileSync(p, 'utf8');
const bundle = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  write: false,
  format: 'iife',
  minify: true,
  target: 'safari16',
  legalComments: 'none',
});
let css = read('src/style.css'),
  notes = '';
for (const [face, pkg, weight] of [
  ['Tall', 'anton', 400],
  ['Wide', 'archivo-black', 400],
  ['Grotesk', 'space-grotesk', 500],
  ['Grotesk', 'space-grotesk', 700],
  ['Mono', 'ibm-plex-mono', 600],
]) {
  const dir = 'node_modules/@fontsource/' + pkg + '/';
  const file = dir + 'files/' + pkg + '-latin-' + weight + '-normal.woff2';
  css +=
    '@font-face{font-family:' +
    face +
    ';font-weight:' +
    weight +
    ';src:url(data:font/woff2;base64,' +
    fs.readFileSync(file).toString('base64') +
    ') format("woff2")}';
  if (!notes.includes('Font: ' + pkg + '\n'))
    notes += 'Font: ' + pkg + '\n' + read(dir + 'LICENSE') + '\n\n';
}
notes += 'Three.js\n' + read('node_modules/three/LICENSE');
notes += '\n\nRapier 3D 0.21.0 (Apache-2.0)\n' + read('node_modules/@dimforge/rapier3d-compat/LICENSE');
notes += '\n\nBe the Ball 8 · game source and iOS port\n' + read('LICENSE');
const content = read('src/shell.html')
  .replace('/* STYLE */', () => css)
  .replace('/* SCRIPT */', () => bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));
fs.mkdirSync('Ball8/Game', { recursive: true });
fs.writeFileSync(
  'Ball8/Game/index.html',
  content.replace(
    '</body>',
    () =>
      '<template id="thirdParty">' +
      notes.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
      '</template></body>',
  ),
);
fs.writeFileSync('NOTICES.txt', notes);
