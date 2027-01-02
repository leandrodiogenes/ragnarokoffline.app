// Página de teste do Ambiente (#1907) e do Modo descanso (#1915): o desenho de mapa DE VERDADE do client, sem servidor e sem o jogo.
//   node vendor/roBrowserLegacy/node_modules/vite/bin/vite.js --config scripts/ambiente-harness/vite.config.mjs      em http://127.0.0.1:8983, com o app aberto (3338)
// Usa o client com os patches: vendor/roBrowserLegacy (o build.sh deixa assim) ou a cópia em RAGNAROK_ROBROWSER_DIR. patches/ambiente e patches/descanso vêm direto da pasta deles.
import path from 'node:path';
import fs from 'node:fs';
const APP = path.resolve(import.meta.dirname, '../..').replace(/\\/g, '/'), VENDOR = `${APP}/vendor/roBrowserLegacy`, RB = (process.env.RAGNAROK_ROBROWSER_DIR || VENDOR).replace(/\\/g, '/');
const A = JSON.parse(fs.readFileSync(`${RB}/aliases.json`, 'utf8')), alvo = 'http://127.0.0.1:3338';
export default {
	root: import.meta.dirname, appType: 'mpa', cacheDir: `${process.env.TEMP}/vite-ambiente`,
	server: { port: 8983, strictPort: true, host: '127.0.0.1', fs: { strict: false }, hmr: false, proxy: { '/data': alvo, '/BGM': alvo, '/AI': alvo, '/System': alvo } },
	resolve: { alias: [
		{ find: /^UI\/Components\/Descanso\//, replacement: `${APP}/patches/descanso/` },
		{ find: /^UI\/Components\/Ambiente\//, replacement: `${APP}/patches/ambiente/` },
		{ find: 'UI/Components/MapaMonstros/AreasNoChao.js', replacement: `${APP}/patches/mapa-monstros/AreasNoChao.js` },
		{ find: 'Renderer/Ritmo.js', replacement: `${APP}/patches/descanso/Ritmo.js` },
		{ find: /^Renderer\/Ambiente\//, replacement: `${APP}/patches/ambiente/` },
		...Object.entries(A.packages || {}).map(([k, v]) => ({ find: k, replacement: `${VENDOR}/${v}` })),
		...(A.dirs || []).map(d => ({ find: new RegExp(`^${d}/`), replacement: `${RB}/src/${d}/` })),
	] },
	worker: { format: 'es' }, optimizeDeps: { noDiscovery: true, include: [] },
};
