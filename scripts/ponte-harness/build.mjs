// Página de teste da ponte de imagens (#1838): a PonteRascunho e o Editor de itens DE VERDADE (patches/editor-itens), com o servidor do jogo de
// mentira (entry.js) e as rotas do launcher de verdade em outra porta, numa pasta temporária (servidor.py). Não toca no jogo nem no launcher abertos.
// Uso, na pasta do app: node scripts/ponte-harness/build.mjs && py -3 scripts/ponte-harness/servidor.py   e abrir http://127.0.0.1:8971
// Precisa do vendor/roBrowserLegacy com os patches (o build.sh deixa assim).
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), APP = path.resolve(H, '../..'), RB = path.join(APP, 'vendor/roBrowserLegacy');
const { build } = await import(pathToFileURL(path.join(RB, 'node_modules/vite/dist/node/index.js')).href);
const { dirs } = JSON.parse(fs.readFileSync(path.join(RB, 'aliases.json'), 'utf8'));
const local = { name: 'patches', enforce: 'pre', load(id) {   // o que está em patches/ vale por cima do vendor
	const n = /ItemEditor[\\/](\w+\.js)$/.exec(id.split('?')[0])?.[1], file = n && path.join(APP, 'patches/editor-itens', n);
	return file && fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
} };
await build({ configFile: false, logLevel: 'error', root: H, base: './', worker: { format: 'es' }, plugins: [local],
	resolve: { alias: dirs.map(d => ({ find: d, replacement: path.join(RB, 'src', d) })) },
	build: { outDir: path.join(H, 'dist'), emptyOutDir: true, minify: false, target: 'esnext', lib: { entry: path.join(H, 'entry.js'), formats: ['es'], fileName: () => 'harness.js' }, rollupOptions: { output: { inlineDynamicImports: true } } } });
console.log('built');
