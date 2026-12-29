// Página de teste dos números de dano (#1691): o DanoNumeros e a janela DE VERDADE, com um mapa e golpes de mentira (entry.js).
// Uso, na pasta do app: node scripts/dano-harness/build.mjs   e abrir scripts/dano-harness/index.html por um servidor HTTP.
// Precisa do vendor/roBrowserLegacy com os patches (o build.sh deixa assim). O DanoNumeros e o DanoWindow de patches/ entram no lugar dos de lá.
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), APP = path.resolve(H, '../..'), RB = path.join(APP, 'vendor/roBrowserLegacy');
const { build } = await import(pathToFileURL(path.join(RB, 'node_modules/vite/dist/node/index.js')).href);
const { dirs } = JSON.parse(fs.readFileSync(path.join(RB, 'aliases.json'), 'utf8'));
const local = { name: 'patches', enforce: 'pre', load(id) {
	const m = /(?:Effects|DanoWindow)[\\/]((?:DanoNumeros|DanoWindow)\.js)$/.exec(id.split('?')[0]);
	return m ? fs.readFileSync(path.join(APP, 'patches/dano', m[1]), 'utf8') : null;
} };
await build({ configFile: false, logLevel: 'error', root: H, base: './', worker: { format: 'es' }, plugins: [local],
	resolve: { alias: dirs.map(d => ({ find: d, replacement: path.join(RB, 'src', d) })) },
	build: { outDir: path.join(H, 'dist'), emptyOutDir: true, minify: false, target: 'esnext', lib: { entry: path.join(H, 'entry.js'), formats: ['es'], fileName: () => 'harness.js' }, rollupOptions: { output: { inlineDynamicImports: true } } } });
console.log('built');
