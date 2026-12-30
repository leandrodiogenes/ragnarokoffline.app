// Página de teste do montador de cartas (#1697): o CartaMonta e o CartaArte DE VERDADE, com diálogo e lista de monstros de mentira (entry.js).
// Uso, na pasta do app: node scripts/carta-harness/build.mjs   e abrir scripts/carta-harness/index.html por um servidor HTTP.
// Precisa do vendor/roBrowserLegacy com os patches (o build.sh deixa assim). Os arquivos do editor de itens vêm de patches/
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), APP = path.resolve(H, '../..'), RB = path.join(APP, 'vendor/roBrowserLegacy');
const { build } = await import(pathToFileURL(path.join(RB, 'node_modules/vite/dist/node/index.js')).href);
const { dirs } = JSON.parse(fs.readFileSync(path.join(RB, 'aliases.json'), 'utf8'));
const ED = path.join(RB, 'src/UI/Components/ItemEditor');
const local = { name: 'patches', enforce: 'pre', resolveId(id, from) {   // os arquivos novos ainda podem não estar no vendor
	const n = /^(?:\.\/|UI\/Components\/ItemEditor\/)((?:Carta\w+|MobNames|ColarImagem|ItemImage|MobPicker|ItemUpload|DadosPane)\.js)$/.exec(id);
	return n && (id.startsWith('UI/') || /ItemEditor[\\/]/.test(from || '')) ? path.join(ED, n[1]) : null;
}, load(id) {
	const n = /ItemEditor[\\/]((?:Carta\w+|MobNames|ColarImagem|ItemImage|MobPicker|ItemUpload|DadosPane)\.js)$/.exec(id.split('?')[0])?.[1];
	if (n === 'MobNames.js') return "export default { 30960: 'Nerissa, the Drowned Siren', 30940: 'Brandr, the Burning Warlord' };";
	return n ? fs.readFileSync(path.join(APP, 'patches/editor-itens', n), 'utf8') : null;
} };
// a CSS do diálogo sai da própria janela do editor; dados/ também leva mob.spr, mob.act (um monstro qualquer) e artes/*.png, postos à mão
fs.mkdirSync(path.join(H, 'dados'), { recursive: true });
fs.writeFileSync(path.join(H, 'dados/dialogo.css'), fs.readFileSync(path.join(APP, 'patches/editor-itens/ItemEditorWindow.js'), 'utf8').split('\n').filter(l => /^\.(ui-dialog|hint)/.test(l)).join('\n'));
await build({ configFile: false, logLevel: 'error', root: H, base: './', worker: { format: 'es' }, plugins: [local],
	resolve: { alias: dirs.map(d => ({ find: d, replacement: path.join(RB, 'src', d) })) },
	build: { outDir: path.join(H, 'dist'), emptyOutDir: true, minify: false, target: 'esnext', lib: { entry: path.join(H, 'entry.js'), formats: ['es'], fileName: () => 'harness.js' }, rollupOptions: { output: { inlineDynamicImports: true } } } });
console.log('built');
