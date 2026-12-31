// Página de teste da barra do Grupo (#1749): a barra, a configuração, o menu de comida e os retratos DE VERDADE, com o servidor de mentira do entry.js.
// Uso, na pasta do app: node scripts/barra-grupo-harness/build.mjs   e depois   node scripts/barra-grupo-harness/servidor.mjs   (http://127.0.0.1:8957)
// Precisa do vendor/roBrowserLegacy com os patches (o build.sh deixa assim). Os sprites vêm do servidor de arquivos do jogo aberto (porta 3338), só leitura.
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), APP = path.resolve(H, '../..'), RB = path.join(APP, 'vendor/roBrowserLegacy');
const { build } = await import(pathToFileURL(path.join(RB, 'node_modules/vite/dist/node/index.js')).href);
const { dirs } = JSON.parse(fs.readFileSync(path.join(RB, 'aliases.json'), 'utf8'));
const P = path.join(APP, 'patches'), NOSSOS = new Set(['GrupoWidget.js', 'GrupoWidget.css', 'GrupoWidgetCard.js', 'GrupoDesenhos.js', 'GrupoDesenhos.css', 'GrupoMesa.js', 'GrupoBarraConfig.js', 'MissaoParadas.js', 'CharRetrato.js', 'BuffBar.js', 'PopupMenu.js', 'WindowPlace.js']);
const PASTA = { 'CharRetrato.js': 'CharRetrato' };
const nossos = { name: 'patches', enforce: 'pre',
	// os arquivos de patches/ entram no lugar dos do vendor (os novos ainda nem estão lá)
	resolveId(id, de) {
		const [arq, q] = id.split('?'), nome = path.basename(arq);
		if (!NOSSOS.has(nome) || !(/^UI\//.test(arq) || (arq.startsWith('./') && de))) return null;
		return path.join(RB, 'src/UI/Components', nome === 'WindowPlace.js' ? '..' : PASTA[nome] || { 'BuffBar.js': 'StatusIcons', 'PopupMenu.js': 'PopupMenu' }[nome] || 'GrupoWidget', nome).replace(/\\/g, '/') + (q ? `?${q}` : '');
	},
	load(id) {
		const [arq, q] = id.split('?'), nome = path.basename(arq);
		if (!NOSSOS.has(nome)) return null;
		const t = fs.readFileSync(path.join(P, nome), 'utf8');
		return q === 'raw' ? `export default ${JSON.stringify(t)}` : t;
	} };
await build({ configFile: false, logLevel: 'error', root: H, base: './', worker: { format: 'es' }, plugins: [nossos],
	resolve: { alias: dirs.map(d => ({ find: d, replacement: path.join(RB, 'src', d) })) },
	build: { outDir: path.join(H, 'dist'), emptyOutDir: true, minify: false, target: 'esnext', lib: { entry: path.join(H, 'entry.js'), formats: ['es'], fileName: () => 'harness.js' }, rollupOptions: { output: { inlineDynamicImports: true } } } });
console.log('built');
