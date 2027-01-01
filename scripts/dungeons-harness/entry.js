// Página de teste da janela de Dungeons: a janela, o painel da luta e o chão DE VERDADE (patches/dungeons), com o servidor de mentira daqui e os dados do dados.py.
//   py -3 scripts/dungeons-harness/dados.py        lê os textos, prêmios, itens e monstros do código (rode de novo quando mudarem)
//   node vendor/roBrowserLegacy/node_modules/vite/bin/vite.js --config scripts/dungeons-harness/vite.config.mjs        em http://127.0.0.1:8979, com o app aberto (3338)
// O vendor/roBrowserLegacy precisa estar com os patches (o build.sh deixa assim). No console: T.win, T.luta, T.fim, T.root(), T.folha(['90018.1', ...]) e T.chao(...).
import Client from 'Core/Client.js';
import SPR from 'Loaders/Sprite.js';
import ACT from 'Loaders/Action.js';
import GAT from 'Loaders/Altitude.js';
const enc = p => '/' + p.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/');
const cache = new Map();
async function get(path) {
	const r = await fetch(enc(path)); if (!r.ok) throw Error(path);
	const buf = await r.arrayBuffer();
	if (/\.spr$/i.test(path)) return new SPR(buf).compile();
	if (/\.act$/i.test(path)) return new ACT(buf).compile();
	if (/\.gat$/i.test(path)) { const g = new GAT(buf); return g.compile ? g.compile() : g; }
	if (/\.(bmp|jpg|png)$/i.test(path)) {
		const img = await createImageBitmap(new Blob([buf])), c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
		const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height);
		for (let i = 0; i < d.data.length; i += 4) if (d.data[i] > 230 && d.data[i + 1] < 20 && d.data[i + 2] > 230) d.data[i + 3] = 0;
		x.putImageData(d, 0, 0); return c.toDataURL();
	}
	return buf;
}
Client.loadFile = (path, ok, fail) => { if (!cache.has(path)) cache.set(path, get(path)); cache.get(path).then(ok, e => fail?.(String(e))); };
const T = { S: { lv: 273, jb: 60, cls: 4332, wd: 6, pt: [1, 1], q: [], v: {}, i: {}, in: null }, log: [], delay: 60, fail: false, N: { l: [90001, 90002, 90003, 90004, 90005, 90006, 90007].map(i => [i]), g: [['Dearlord', 273], ['Emperor', 265], ['TiffaCura', 257], ['Feiticeira', 254]], in: 0, ab: { ate: 2, vida: Array.from({ length: 10 }, (_x, i) => Math.round(1800 * 1.18 ** i)), tempo: 40, cica: 10, bot: [600, 40], dupla: 3, rev: 5, arc: [1, 1, 5, 1, 2] } } };
globalThis.T = T;
const dup = (a, b = a, c = a) => [a, b, c, a, b, c];
T.sets = []; T.C = { g: { vida_pct: [100, 100], dano_pct: [100, 100], bot_ms: [600, 600], ab_vida: [180, 180], ab_sobe: [18, 18], ab_tempo: [40, 40], ab_reviver: [5, 5], ab_cica: [10, 10], ab_dupla: [3, 3], ab_bot: [40, 40], ab_arcano: [1, 1] }, k: { ab_vida: [50, 1000], ab_sobe: [0, 100], ab_tempo: [10, 200], ab_reviver: [0, 10], ab_cica: [0, 30], ab_dupla: [1, 11], ab_bot: [0, 300], ab_arcano: [1, 11], vida_pct: [10, 1000], dano_pct: [10, 500], bot_ms: [0, 5000], vida: [1000, 5000000], tempo: [60, 3600], reviver: [0, 20], coracao_vida: [1, 99], reacao: [800, 5000], golpe: [1, 60], calor: [1, 60], dano: [10, 500], ondas_vida: [10, 1000], ondas_qtd: [25, 300], guarda: [10, 1000], prazo: [60, 300] },
	l: [['Ashen Throne', 110], ['Frozen Requiem', 100], ['Clockwork Verdict', 105], ['Dawn and Dusk', 110], ['Heart of the Grove', 110], ['Bone Gambit', 100], ['The Drowned Core', 100]].map(([n, v], i) => [90001 + i, n, 0, { vida: dup(v * 1000, v * 1650, v * 2400), tempo: dup(900, 1200, 1500), reviver: dup(3, 3, 1), ...(i === 4 ? { coracao_vida: dup(12, 10, 8) } : {}), reacao: dup(2600, 2100, 1700), golpe: dup(12, 18, 24), calor: dup(15, 20, 25), dano: dup(100), ondas_vida: dup(100), ondas_qtd: dup(100), guarda: dup(100), prazo: dup(100) }]) };
const { default: MT } = await import('DB/Monsters/MonsterTable.js');
T.PV = [];
T.premios = line => {
	const [v, a, b] = line.split(' ');
	if (v === 'premios') return T.semPremios ? 'err|Pedido desconhecido.' : `ok|${JSON.stringify(T.P)}`;
	if (v === 'pcfg') return `ok|${JSON.stringify(T.PC)}`;
	if (v === 'pcfgset') { T.sets.push(line); return T.recusa ? 'err|O banco não gravou; veja o log do servidor.' : 'ok|1'; }
	if (v === 'bau') { const x = T.P.d.find(d => d[0] === +a); if (x) x[5] = 0; return `ok|${JSON.stringify({ it: [[59871, 4, 0], [59878, 4, 0], [59870, 1, 1], [9896, 2, 0], [7621, 3, 0], [470306, 1, 2], [31979, 1, 2, 'reg'], [59970, 1, 2]], cheio: T.cheio || 0 })}`; }
	if (v === 'carta') { T.P.bar.f.shift(); return `ok|${JSON.stringify({ item: +a, n: 1, bar: T.P.bar })}`; }
	if (v === 'compra') { T.P.seals -= 30; return `ok|{"item":${a},"reg":1}`; }
	if (v === 'semana') { T.P.sem.pego = 1; return `ok|{"item":${a},"n":1}`; }
	return '';
};
T.views = {};
T.nomes = {};
const { default: DD } = await import('./dados.js'); Object.assign(MT, DD.mobs); T.P = DD.P; T.PC = DD.PC; T.PV = DD.PV; T.N.l = DD.L.map(x => [x[0]]);
T.C.l = DD.L.map(([id, n, v, r, t]) => [id, n, 0, { vida: dup(...v.map(x => x * 1000)), tempo: dup(...t.map(x => x * 60)), reviver: dup(...r), reacao: dup(2600, 2100, 1700), golpe: dup(12, 18, 24), calor: dup(15, 20, 25), dano: dup(100), ondas_vida: dup(100), ondas_qtd: dup(100), guarda: dup(100), prazo: dup(100) }]);
for (const [i, [n, a, w]] of Object.entries(DD.nome)) { T.nomes[i] = [n, a]; T.views[i] = w; }
{ const old = T.premios; T.premios = line => { if (line.startsWith('rank ')) { const r = T.semRank ? { q: [], l: [], n: 0 } : DD.R[line.split(' ')[1] === 'lista' ? line.split(' ')[2] : line.split(' ')[1]]; return `ok|${JSON.stringify(r)}`; } return old(line); }; }
{ const { default: IT } = await import('DB/Items/ItemTable.js'); for (const [i, [n, a]] of Object.entries(T.nomes)) IT[i] = { ...IT[i], ClassNum: T.views[i] || 0, identifiedDisplayName: n, unidentifiedDisplayName: n, identifiedResourceName: a, unidentifiedResourceName: a, identifiedDescriptionName: [n], unidentifiedDescriptionName: [n], slotCount: 0 }; }
const { default: win, dungeonIcon, dungeonTrack, dungeonLuta, dungeonFim } = await import('UI/Components/DungeonWindow/DungeonWindow.js');
const { default: WorldData } = await import('UI/Components/Tooltips/WorldData.js');
const { default: UiTheme } = await import('UI/Components/UiTheme/UiTheme.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
win.setTransport(async (cmd, line) => {
	if (cmd === 'questui') return T.questui(line);
	T.log.push(`${cmd} ${line.slice(0, 60)}`); await wait(T.delay);
	if (T.fail) throw Error('Sem resposta do servidor.');
	if (line.startsWith('estado')) return `ok|${JSON.stringify({ now: Math.floor(Date.now() / 1000), ...T.S })}`;
	if (line === 'virar') { T.N.ab.arc = [T.N.ab.arc[0] % 18 + 1, 0, 5, 1, 2]; return `ok|${T.N.ab.arc[0]}`; }
	if (line.startsWith('ir ')) return T.recusa ? 'err|Feche loja, troca ou conversa com NPC antes de viajar.' : 'ok|1';
	if (line === 'nossas') return `ok|${JSON.stringify({ ...T.N, pv: T.PV || [], gm: T.gm ?? 1, off: T.C.l.filter(d => d[2]).map(d => d[0]), l: T.C.l.filter(d => !d[2]).map(d => [d[0], d[1], '', 250, 6, d[3].vida.slice(3), d[3].reviver.slice(3), d[3].tempo.slice(3)]) })}`;
	if (T.premios) { const r = T.premios(line); if (r) return r; }
	if (line === 'cfg') return `ok|${JSON.stringify(T.C)}`;
	if (line.startsWith('cfgset')) { T.sets.push(line); if (T.recusa) return 'err|O banco não gravou; veja o log do servidor.';
		const [, id, txt = ''] = line.split(' ');
		if (id === '0') for (const x of txt.split(';')) { const [k, v] = x.split('='); T.C.g[k][1] = +v; }
		else { const d = T.C.l.find(x => x[0] === +id); d[2] = 0; for (const v of Object.values(d[3])) for (const i of [0, 1, 2]) v[i + 3] = v[i];
			for (const x of txt.split(';').filter(Boolean)) { const [k, v] = x.split('='); if (k === 'off') d[2] = 1; else d[3][k.slice(2)][+k[0] + 3] = +v; } }
		return 'ok|1'; }
	if (/^(entrar|sair|repetir)/.test(line)) return T.recusa ? 'err|Feiticeira precisa do nível 250.' : 'ok|1';
	if (line === 'encerrar') { T.S.in = null; return 'ok|1'; }
	return 'err|?';
});
WorldData.setTransport(async (cmd, line) => {
	T.log.push(`${cmd} ${line}`); await wait(400);
	const id = +line.split(' ')[1];
	return `ok|${JSON.stringify({ hp: 4290000, atk: [1200, 2900], matk: [900, 1800], def: 354, mdef: 145, range: 2, hit: 500, flee: 300, drops: [[4601, 1, 0, 3], [1186, 250, 0, 750], [616, 1000, 0, 3000], [7228, 5000, 0, 15000], [985, 1000, 0, 3000], [2541, 500, 0, 1500], [969, 9000, 0, 27000]], mvp: [[616, 5500, 0, 5500], [617, 5000, 0, 5000]], extra: [], maps: [] })}`;
});
for (const c of [win, dungeonIcon, dungeonTrack, dungeonLuta, dungeonFim]) c.prepare();
dungeonIcon.append(); dungeonTrack.append();
Object.assign(T, { win, luta: dungeonLuta, fim: dungeonFim, track: dungeonTrack, icon: dungeonIcon, UiTheme, root: () => win.getRoot() });
win.open();
document.title = 'pronto';
const pause = ms => new Promise(k => setTimeout(k, ms));
T.folha = async (list, W = 330) => {   // list: ['19.4', ...]
	const r = T.root(); r.querySelector('#sheet')?.remove();
	const box = document.createElement('div'); box.id = 'sheet';
	box.style.cssText = 'position:fixed;left:0;top:0;width:1700px;height:1000px;background:#111;z-index:999;display:flex;flex-wrap:wrap;gap:8px;align-content:flex-start;padding:4px;overflow:auto';
	for (const k of list) {
		const [id, n] = k.split('.').map(Number); T.win.openAt(id); r.querySelector('[data-page=f]').click(); await pause(200);
		r.querySelectorAll('[data-step]')[n - 1].click(); await pause(80);
		const m = r.querySelector('.dg-map'); for (let i = 0; i < 30 && !m.style.backgroundImage; i++) await pause(150);
		const c = m.cloneNode(true); c.style.width = W + 'px'; c.style.flex = 'none'; box.append(c);
	}
	r.querySelector('#DungeonWindow').append(box); const b = box.getBoundingClientRect(); box.style.left = -b.x + 'px'; box.style.top = -b.y + 'px'; return box.children.length;
};
/** Desenha o chão da dungeon visto de cima com o DungeonAreas de verdade. */
T.chao = async (mapa, [x0, y0, w], list, marca, espera = 0, W = 620) => {
	const { default: Altitude } = await import('Renderer/Map/Altitude.js'), { default: Hooks } = await import('Renderer/MapHooks.js'), { default: WebGL } = await import('Utils/WebGL.js');
	const Areas = await import('../../patches/dungeons/DungeonAreas.js');
	Altitude.init(await new Promise((ok, no) => Client.loadFile(`data/${mapa}.gat`, ok, no)));
	const c = document.getElementById('gl') || document.createElement('canvas'); c.id = 'gl'; c.width = c.height = W; c.style.cssText = 'position:fixed;left:0;top:0;z-index:99999'; document.body.append(c);
	const gl = c.getContext('webgl2', { preserveDrawingBuffer: true });
	gl.viewport(0, 0, W, W); gl.clearColor(.13, .1, .1, 1); gl.clear(gl.COLOR_BUFFER_BIT);
	const P = new Float32Array([2 / w, 0, 0, 0, 0, 0, 0, 0, 0, 2 / w, 0, 0, -1 - 2 * x0 / w, -1 - 2 * y0 / w, 0, 1]), I = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
	const ctx = { gl, modelView: I, projection: P, createProgram: (v, f) => WebGL.createShaderProgram(gl, v, f) };
	Areas.show(list); Areas.follow(marca ? () => marca : null);
	Hooks.mapReady(gl, {}); Hooks.stage('models', ctx);
	if (espera) { await pause(espera); gl.clear(gl.COLOR_BUFFER_BIT); Hooks.stage('models', ctx); }
	return gl.getError();
};
{ const { default: Sess } = await import('Engine/SessionStorage.js'); T.sess = Sess; Sess.Entity = { job: 4257, _job: 4257, sex: 1, head: 3, headpalette: 0, bodypalette: 0, position: [0, 0, 0] }; }
T.iv = (await import('UI/Components/ItemVisual/ItemVisual.js')).default;
{ const { default: IM } = await import('UI/Components/ItemMeta/ItemMeta.js'); const g = IM.get?.bind(IM); IM.get = id => T.views[id] ? { ...(g?.(id) || {}), type: 'Armor', loc: ['Costume_Head_Top'] } : g?.(id); IM.view = id => T.views[id] || 0; }
// Guia de Quests (#1427): T.historia({ ep13_ryu: 5 }, [[7862, 1]]) põe o personagem num ponto da história, nas duas janelas
{
	const G = await import('UI/Components/GuiaQuestsWindow/GuiaQuestsWindow.js'), guia = G.default;
	T.questui = async line => { T.log.push(`questui ${line}`); await wait(T.delay); return line === 'get' ? `ok|${JSON.stringify({ lv: T.S.lv, vars: T.S.v, quests: T.S.q.map(q => q.slice(0, 2)) })}` : 'ok|1'; };
	T.historia = (v = {}, q = []) => { T.S.v = v; T.S.q = q.map(x => [...x, 0]); guia.serverEvent(); };
	guia.setTransport((cmd, line) => T.questui(line));
	for (const c of [guia, G.guiaQuestsWidget, G.guiaQuestsIcon]) c.prepare();
	G.guiaQuestsWidget.append();
	Object.assign(T, { guia, quadro: G.guiaQuestsWidget, gr: () => guia.getRoot() });
}
document.title = 'pronto2';
