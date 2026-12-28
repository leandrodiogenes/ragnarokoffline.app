// Janela do Álbum de verdade, fora do jogo (#1496): empacota patches/AlbumWindow.* e o kit do tema; o jogo e o servidor são de mentira.
//   node scripts/album-harness/build.mjs     -> ro-source/docs/album/previa/janela.html  (fora do Git)
// Dados: ro-source/docs/album/previa/dados.js (docs/album/gerar_previa.py). Abrir pelo servidor docs-previas: /album/previa/janela.html
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const app = path.resolve(import.meta.dirname, '../..'), rb = process.env.ROBROWSER || path.join(app, 'vendor/roBrowserLegacy'), out = process.env.SAIDA || path.join(app, '../docs/album/previa');
const require = createRequire(path.join(rb, 'package.json'));
const { rolldown } = await import(pathToFileURL(require.resolve('rolldown')));
const kit = 'UI/Components/UiTheme/';
const dicas = /^UI\/Components\/Tooltips\/((?:HoverCard|HoverPlace)\.js)$/;   // a caixa das dicas é a de verdade (#1587)
const plugin = {
	name: 'album',
	resolveId(id, from) {
		if (id.startsWith(kit)) return path.join(app, 'patches/theme', id.slice(kit.length));
		if (dicas.test(id)) return path.join(app, 'patches', dicas.exec(id)[1]);
		if (id.endsWith('?raw')) return path.join(path.dirname(from), id.slice(0, -4)) + '?raw';
		if (id.startsWith('.')) { const p = path.join(path.dirname(from), id); return fs.existsSync(p) ? p : null; }
		if (/^(UI|Core|DB|Plugins|Utils|Renderer)\//.test(id)) return path.join(import.meta.dirname, 'jogo.mjs') + `?m=${id}`;
		return null;
	},
	load(id) {
		if (id.endsWith('?raw')) return `export default ${JSON.stringify(fs.readFileSync(id.slice(0, -4), 'utf8'))};`;
		const m = /jogo\.mjs\?m=(.+)$/.exec(id);
		if (!m) return null;
		// cada módulo do jogo vira um pedaço do jogo.mjs: o default é o nome do arquivo, os nomes exportados vêm do mesmo lugar
		const name = path.basename(m[1]).replace(/\.\w+$/, ''), real = JSON.stringify(path.join(import.meta.dirname, 'jogo.mjs'));
		return `export * from ${real}; import * as j from ${real}; export default j.modulos[${JSON.stringify(name)}] ?? j.nada;`;
	},
};
const bundle = await rolldown({ input: path.join(import.meta.dirname, 'pagina.mjs'), plugins: [plugin], platform: 'browser' });
const { output } = await bundle.generate({ format: 'esm', codeSplitting: false });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'janela.js'), output[0].code);
fs.copyFileSync(path.join(rb, 'src/UI/Common.css'), path.join(out, 'Common.css'));
fs.writeFileSync(path.join(out, 'janela.html'), '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Álbum (janela de verdade)</title><style>body{margin:0;background:#20242c}</style><script src="dados.js"></script><script type="module" src="janela.js"></script></html>\n');
console.log('ok', (output[0].code.length / 1000).toFixed(0), 'KB');
