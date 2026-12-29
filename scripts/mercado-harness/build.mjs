// Página de teste das ordens de compra do Mercado Central (#1628): a janela DE VERDADE, com servidor e loot de mentira (entry.js).
// Uso, na pasta do app: node scripts/mercado-harness/build.mjs [pasta do roBrowser com os patches]   (sem a pasta: vendor/roBrowserLegacy)
// Os arquivos de SYNC são copiados de patches/ antes. Não rode junto com o build.sh. Testes: teste.js (precisa do mouse de verdade, ver o topo).
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), APP = path.resolve(H, '../..'), RB = path.resolve(process.argv[2] || path.join(APP, 'vendor/roBrowserLegacy'));
const SYNC = { MercadoWindow: ['MercadoWindow.js', 'MercadoWindow.html', 'MercadoWindow.css', 'MercadoOfertas.js'], UiTheme: ['theme/SteadyList.js', 'theme/NameSort.js'] };
for (const [dir, files] of Object.entries(SYNC)) for (const f of files) fs.copyFileSync(path.join(APP, 'patches', f), path.join(RB, 'src/UI/Components', dir, path.basename(f)));
const { build } = await import(pathToFileURL(path.join(RB, 'node_modules/vite/dist/node/index.js')).href);
const { dirs } = JSON.parse(fs.readFileSync(path.join(RB, 'aliases.json'), 'utf8'));
await build({ configFile: false, logLevel: 'error', root: H, base: './', worker: { format: 'es' },
	resolve: { alias: dirs.map(d => ({ find: d, replacement: path.join(RB, 'src', d) })) },
	build: { outDir: path.join(H, 'dist/js'), emptyOutDir: false, minify: false, target: 'esnext', lib: { entry: path.join(H, 'entry.js'), formats: ['es'], fileName: () => 'harness.js' }, rollupOptions: { output: { inlineDynamicImports: true } } } });
console.log('built');
