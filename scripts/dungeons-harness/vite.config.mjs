import fs from 'node:fs';
import path from 'node:path';
const APP = path.resolve(import.meta.dirname, '../..').replace(/\\/g, '/'), RB = `${APP}/vendor/roBrowserLegacy`, P = `${APP}/patches`;
const MAPAS = fs.readdirSync(`${P}/mapas`);   // o mapa novo aparece aqui sem instalar
const A = JSON.parse(fs.readFileSync(`${RB}/aliases.json`, 'utf8'));
const dirs = A.dirs || [], packs = Object.entries(A.packages || {});
export default {
	root: import.meta.dirname, appType: 'mpa',
	server: { port: 8979, strictPort: true, host: '127.0.0.1', fs: { strict: false }, proxy: { '/data': 'http://127.0.0.1:3338' } },
	resolve: { alias: [
		{ find: 'UI/Components/DungeonWindow/DungeonWindow.js', replacement: `${P}/dungeons/DungeonWindow.js` },
		{ find: 'UI/Components/DungeonWindow/DungeonDados.js', replacement: `${P}/dungeons/DungeonDados.js` },
		{ find: 'UI/Components/EncantadorWindow/EncantadorDados.js', replacement: `${P}/encantador/EncantadorDados.js` },
		{ find: 'UI/Components/GuiaQuestsWindow/GuiaQuestsDados.js', replacement: `${P}/GuiaQuestsDados.js` },
		{ find: 'UI/Components/GuiaQuestsWindow/GuiaQuestsWindow.js', replacement: `${P}/GuiaQuestsWindow.js` },
		{ find: 'UI/Components/CacadasWindow/CacadasShared.js', replacement: `${P}/CacadasShared.js` },
		...packs.map(([k, v]) => ({ find: k, replacement: `${RB}/${v}` })),
		...dirs.map(d => ({ find: new RegExp(`^${d}/`), replacement: `${RB}/src/${d}/` })),
	] },
	plugins: [{ name: 'local', configureServer(server) { server.middlewares.use((req, res, next) => {
		const u = decodeURIComponent((req.url || '').split('?')[0]);
		if (!u.startsWith('/data/')) return next();
		for (const f of [...MAPAS.map(m => `${P}/mapas/${m}${u}`), `${P}/dungeons/client-data${u.slice(5).replace(/sprite\/[^/]+\/dg_/, 'sprite/monster/dg_')}`]) if (fs.existsSync(f)) return res.end(fs.readFileSync(f));
		next();
	}); } }],
	worker: { format: 'es' }, optimizeDeps: { noDiscovery: true, include: [] },
};
