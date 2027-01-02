// Página de teste da barra de buffs (BuffBar, #1428 e #1645): os componentes DE VERDADE, com o servidor de mentira do entry.js.
// Uso, na pasta do app: node scripts/buffs-harness/build.mjs   e abrir scripts/buffs-harness/index.html por um servidor HTTP.
// Precisa do vendor/roBrowserLegacy com os patches (o build.sh deixa assim). O BuffBar, o PopupMenu e o HoverCard de patches/ entram no lugar do de lá, sem copiar nada.
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), APP = path.resolve(H, '../..'), RB = path.join(APP, 'vendor/roBrowserLegacy');
const { build } = await import(pathToFileURL(path.join(RB, 'node_modules/vite/dist/node/index.js')).href);
const { dirs } = JSON.parse(fs.readFileSync(path.join(RB, 'aliases.json'), 'utf8'));
const local = { name: 'patches', enforce: 'pre', load(id) {
	const [file, query] = id.split('?'), m = /(?:StatusIcons|PopupMenu|Tooltips|UI)[\\/]((?:BuffBar|PopupMenu|HoverCard|WidgetSize)\.(?:js|css))$/.exec(file);
	if (!m) return null;
	const text = fs.readFileSync(path.join(APP, 'patches', m[1]), 'utf8');
	return query === 'raw' ? `export default ${JSON.stringify(text)}` : text;
} };
await build({ configFile: false, logLevel: 'error', root: H, base: './', worker: { format: 'es' }, plugins: [local],
	resolve: { alias: dirs.map(d => ({ find: d, replacement: path.join(RB, 'src', d) })) },
	build: { outDir: path.join(H, 'dist'), emptyOutDir: true, minify: false, target: 'esnext', lib: { entry: path.join(H, 'entry.js'), formats: ['es'], fileName: () => 'harness.js' }, rollupOptions: { output: { inlineDynamicImports: true } } } });
console.log('built');
