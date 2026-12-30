// Página de teste da Viagem: janela, pílula, roda e teclas DE VERDADE (patches/viagem), com o servidor de mentira do entry.js e os mapas reais da prévia
// (docs/viagem/dados.js). Uso, na pasta do app: node scripts/viagem-harness/build.mjs. Precisa do vendor/roBrowserLegacy com os patches (o build.sh deixa).
// Os arquivos de patches/viagem entram no lugar dos do vendor, sem copiar nada. Abrir pelo servidor docs-preview (porta 8987):
// http://127.0.0.1:8987/ragnarokoffline.app/scripts/viagem-harness/index.html
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), APP = path.resolve(H, '../..'), RB = path.join(APP, 'vendor/roBrowserLegacy');
const own = new Map([...fs.readdirSync(path.join(APP, 'patches/viagem')).map(f => [`UI/Components/ViagemWindow/${f}`, path.join(APP, 'patches/viagem', f)]),
	['UI/Components/UiTheme/DragSort.js', path.join(APP, 'patches/theme/DragSort.js')],
	['UI/Components/UiTheme/UiTheme.js', path.join(APP, 'patches/theme/UiTheme.js')], ['Plugins/Ragnarok/HotkeyControl.mjs', path.join(APP, 'patches/client/HotkeyControl.mjs')]]);
const local = { name: 'patches', enforce: 'pre', load(id) {
	const [file, query] = id.replaceAll('\\', '/').split('?'), at = own.get(file.split('/src/').pop());
	if (!at) return null;
	const text = fs.readFileSync(at, 'utf8');
	return query === 'raw' ? `export default ${JSON.stringify(text)}` : text;
} };
const { build } = await import(pathToFileURL(path.join(RB, 'node_modules/vite/dist/node/index.js')).href);
const { dirs } = JSON.parse(fs.readFileSync(path.join(RB, 'aliases.json'), 'utf8'));
await build({ configFile: false, logLevel: 'error', root: H, base: './', worker: { format: 'es' }, plugins: [local],
	resolve: { alias: dirs.map(d => ({ find: d, replacement: path.join(RB, 'src', d) })) },
	build: { outDir: path.join(H, 'dist'), emptyOutDir: true, minify: false, target: 'esnext', lib: { entry: path.join(H, 'entry.js'), formats: ['es'], fileName: () => 'harness.js' }, rollupOptions: { output: { inlineDynamicImports: true } } } });
console.log('built');
