// Janela de Caçadas de verdade, fora do jogo (épico 96): empacota patches/Cacadas*.js e o kit do tema; o jogo e o servidor são de mentira.
//   node scripts/cacadas-harness/build.mjs   -> scripts/cacadas-harness/dist/index.html (fora do Git). Abrir por um servidor http.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const here = import.meta.dirname, app = path.resolve(here, '../..'), rb = path.join(app, 'vendor/roBrowserLegacy'), out = path.join(here, 'dist');
const { rolldown } = await import(pathToFileURL(createRequire(path.join(rb, 'package.json')).resolve('rolldown')));
const kit = 'UI/Components/UiTheme/', REAL = { 'UI/Components/BestiarioWindow/MvpLugares.js': 'MvpLugares.js', 'UI/Components/CartaTile/CartaTile.js': 'CartaTile.js' };
const plugin = {
	name: 'cacadas',
	resolveId(id, from) {
		if (id.startsWith(kit)) return path.join(app, 'patches/theme', id.slice(kit.length));
		if (REAL[id]) return path.join(app, 'patches', REAL[id]);
		if (id.endsWith('?raw')) return path.join(path.dirname(from), id.slice(0, -4)) + '?raw';
		if (id.startsWith('.')) { const p = path.join(path.dirname(from), id); return fs.existsSync(p) ? p : null; }
		if (/^(UI|Core|DB|Plugins|Utils|Renderer|Network|Engine)\//.test(id)) return path.join(here, 'jogo.mjs') + `?m=${id}`;
		return null;
	},
	load(id) {
		if (id.endsWith('?raw')) return `export default ${JSON.stringify(fs.readFileSync(id.slice(0, -4), 'utf8'))};`;
		const m = /jogo\.mjs\?m=(.+)$/.exec(id);
		if (!m) return null;
		const name = path.basename(m[1]).replace(/\.\w+$/, ''), real = JSON.stringify(path.join(here, 'jogo.mjs'));
		return `export * from ${real}; import * as j from ${real}; export default j.modulos[${JSON.stringify(name)}] ?? j.nada;`;
	}
};
// nomes dos monstros, do mob_db
const nomes = {};
for (const x of fs.readFileSync(path.join(app, 'vendor/rathena/db/re/mob_db.yml'), 'utf8').split(/^ {2}- Id: /m).slice(1)) nomes[parseInt(x)] = /^ {4}Name: (.+)$/m.exec(x)?.[1].trim();
for (const id of [20260, 20520]) delete nomes[id];   // a tabela do client não tem estes dois: o nome vem do servidor
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'nomes.js'), `globalThis.NOMES=${JSON.stringify(nomes)};`);
const bundle = await rolldown({ input: path.join(here, 'pagina.mjs'), plugins: [plugin], platform: 'browser' });
const { output } = await bundle.generate({ format: 'esm', codeSplitting: false });
fs.writeFileSync(path.join(out, 'janela.js'), output[0].code);
fs.copyFileSync(path.join(rb, 'src/UI/Common.css'), path.join(out, 'Common.css'));
fs.writeFileSync(path.join(out, 'index.html'), `<!doctype html><html lang="pt-BR" data-ui-theme="dark"><meta charset="utf-8"><title>Caçadas (janela de verdade)</title><style>body{margin:0;height:100vh;overflow:hidden;background:linear-gradient(160deg,#33404c,#12181c 70%)}</style><script src="nomes.js"></script><script type="module" src="janela.js?${Date.now()}"></script></html>`);
console.log('ok', (output[0].code.length / 1000).toFixed(0), 'KB');
