// Página de teste da Tudo que eu tenho e do slot de 48 (ItemTile): a janela e os componentes de item DE VERDADE, com o servidor de mentira do entry.js
// e os itens do dados.py. Uso, na pasta do app: node scripts/tudo-harness/build.mjs [pasta do roBrowser com os patches]
// Sem a pasta, usa vendor/roBrowserLegacy, que o build.sh deixa com os patches. Os arquivos de SYNC são copiados de patches/ antes: dá para ver a
// mudança na página sem instalar nada. Não rode junto com o build.sh.
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), APP = path.resolve(H, '../..'), RB = path.resolve(process.argv[2] || path.join(APP, 'vendor/roBrowserLegacy'));
const SYNC = { TudoWindow: ['tudo/Tudo.js', 'tudo/TudoUso.js', 'tudo/TudoWindow.js', 'tudo/TudoWindow.html', 'tudo/TudoWindow.css'],
	ItemTile: ['ItemTile.js'], ItemSlot: ['ItemSlot.js'], ItemBadges: ['ItemBadges.js'], ItemMarks: ['ItemMarks.js'], UiTheme: ['theme/VirtualList.js', 'theme/UiTheme.js'] };
for (const [dir, files] of Object.entries(SYNC)) for (const f of files) fs.copyFileSync(path.join(APP, 'patches', f), path.join(RB, 'src/UI/Components', dir, path.basename(f)));
const { build } = await import(pathToFileURL(path.join(RB, 'node_modules/vite/dist/node/index.js')).href);
const { dirs } = JSON.parse(fs.readFileSync(path.join(RB, 'aliases.json'), 'utf8'));
await build({ configFile: false, logLevel: 'error', root: H, base: './', worker: { format: 'es' },
	resolve: { alias: dirs.map(d => ({ find: d, replacement: path.join(RB, 'src', d) })) },
	build: { outDir: path.join(H, 'dist/js'), emptyOutDir: true, minify: false, target: 'esnext', lib: { entry: path.join(H, 'entry.js'), formats: ['es'], fileName: () => 'harness.js' }, rollupOptions: { output: { inlineDynamicImports: true } } } });
console.log('built');
