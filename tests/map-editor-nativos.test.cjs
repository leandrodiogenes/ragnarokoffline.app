'use strict';
// Editor de mapas salvando no próprio mapa do jogo (#1053): Original, versões, voltar e o que nunca pode se perder.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const mod = name => import(pathToFileURL(path.join(__dirname, '..', 'tools', 'map-editor', name)).href);

const files = (map, t) => ({ [`data/${map}.gat`]: Buffer.from(`gat ${t}`), [`data/${map}.gnd`]: Buffer.from(`gnd ${t}`), [`data/${map}.rsw`]: Buffer.from(`rsw ${t}`), [`data/texture/ui/map/${map}.bmp`]: Buffer.from(`bmp ${t}`) });
async function setup(extra = {}) {
	const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nativos-')), dir = path.join(base, 'mapas'), copias = path.join(base, 'copias');
	let t = Date.UTC(2026, 11, 24, 12);
	const { createNativos } = await mod('server/nativos.js');
	const n = createNativos({ dir, copias, agora: () => new Date(t += 60000), ...extra });
	const le = (map, rel) => fs.readFileSync(path.join(dir, map, rel), 'utf8');
	const poe = (map, txt) => { for (const [rel, b] of Object.entries(files(map, txt))) { const f = path.join(dir, map, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); } fs.writeFileSync(path.join(dir, map, 'mapa.json'), '{"nome":"' + map + '","titulo":"T"}'); };
	return { base, dir, copias, n, le, poe };
}

test('a original é a de antes do primeiro salvar e nunca muda; cada salvar guarda a anterior', async () => {
	const { n, le, poe } = await setup();
	poe('hub', 'zero');
	await n.salva('hub', files('hub', 'um'));
	await n.salva('hub', files('hub', 'dois'));
	await n.salva('hub', files('hub', 'dois'));   // igual: não cria cópia repetida
	await n.salva('hub', files('hub', 'tres'));
	assert.equal(le('hub', 'original/hub.gnd'), 'gnd zero');
	assert.equal(le('hub', 'original/texture/ui/map/hub.bmp'), 'bmp zero');
	assert.equal(le('hub', 'data/hub.gnd'), 'gnd tres');
	const v = n.versoes('hub');
	assert.deepEqual(v.versoes.map(x => x.original), [true, false, false]);
	assert.equal(v.versoes.filter(x => x.atual).length, 0);
	assert.equal(le('hub', 'mapa.json'), '{"nome":"hub","titulo":"T"}', 'o mapa.json do projeto fica como estava');
});

test('voltar para a original ou para uma versão guarda a de agora', async () => {
	const { n, le, poe } = await setup();
	poe('hub', 'zero');
	await n.salva('hub', files('hub', 'um'));
	const r = n.volta('hub', 'original');
	assert.ok(r.copia);
	assert.equal(le('hub', 'data/hub.gat'), 'gat zero');
	assert.equal(n.versoes('hub').versoes[0].atual, true);
	n.volta('hub', r.copia);
	assert.equal(le('hub', 'data/hub.gat'), 'gat um');
	assert.equal(le('hub', 'original/hub.gat'), 'gat zero');
	assert.throws(() => n.volta('hub', '../../x'), /não existe/);
});

test('mapa oficial: a original vem do client; mapa novo: é o primeiro salvar', async () => {
	const { n, le } = await setup({ doCliente: async rel => (/prontera/.test(rel) ? Buffer.from(`grf ${rel}`) : null) });
	await n.salva('prontera', files('prontera', 'meu'));
	assert.equal(le('prontera', 'original/prontera.rsw'), 'grf data/prontera.rsw');
	assert.equal(JSON.parse(le('prontera', 'mapa.json')).nome, 'prontera');
	await n.salva('novo', files('novo', 'a'), { titulo: 'Meu mapa' });
	await n.salva('novo', files('novo', 'b'));
	assert.equal(le('novo', 'original/novo.gnd'), 'gnd a');
	assert.equal(JSON.parse(le('novo', 'mapa.json')).titulo, 'Meu mapa');
	assert.deepEqual(n.lista().map(p => p.mod), ['jogo:novo', 'jogo:prontera']);
});

test('salvar pela metade não grava nada; no máximo 30 cópias, e a original fora da conta', async () => {
	const { n, le, poe } = await setup();
	poe('hub', 'zero');
	const meio = files('hub', 'x'); delete meio['data/hub.rsw'];
	await assert.rejects(n.salva('hub', meio), /Faltou o hub.rsw/);
	assert.equal(le('hub', 'data/hub.gnd'), 'gnd zero');
	for (let i = 0; i < 40; i++) await n.salva('hub', files('hub', `v${i}`));
	const v = n.versoes('hub').versoes;
	assert.equal(v.length, 31);
	assert.equal(v[0].original, true);
	assert.equal(le('hub', 'original/hub.gnd'), 'gnd zero');
});

test('NPC e céu ficam guardados em editor/, fora do que o jogo instala; instalar marca a versão', async () => {
	const feito = [];
	const { base, dir, n, poe } = await setup({ comandos: map => [[process.execPath, ['-e', `require('fs').appendFileSync(process.argv[1], 'x')`, path.join(os.tmpdir(), `nat-${process.pid}`)]]] });
	poe('hub', 'zero');
	const r = await n.salva('hub', { ...files('hub', 'um'), 'npc/hub.txt': Buffer.from('npc'), 'mod.json': Buffer.from('{"maps":{}}') });
	assert.deepEqual(r.extras, ['npc/hub.txt']);
	assert.ok(fs.existsSync(path.join(dir, 'hub/editor/npc/hub.txt')));
	assert.equal(n.versoes('hub').noJogo, false);
	assert.match((await n.instala('hub')).message, /Desligar e Ligar/);
	assert.equal(n.versoes('hub').noJogo, true);
	void base; void feito;
});

test('a ponte: jogo:<mapa> salva no projeto do jogo, um mod continua mod, e nada sai da pasta', async () => {
	const { base, dir, n, poe } = await setup();
	poe('hub', 'zero');
	const { createBridge } = await mod('server/bridge.js');
	const b = createBridge({ stateDir: () => path.join(base, 'state'), runtimeDir: () => null, repoDir: () => null, assetBase: () => 'http://127.0.0.1:1', fetch: async () => { throw Error('sem jogo'); }, stack: async () => '', log: () => {}, nativos: n });
	const chama = async (rota, body) => { const r = await b.handle({ method: 'POST', path: rota, query: new URLSearchParams(body?.q), body: Buffer.from(JSON.stringify(body || {})) }); return JSON.parse(Buffer.from(r.body).toString()); };
	const b64 = Object.fromEntries(Object.entries(files('hub', 'um')).map(([k, v]) => [k, v.toString('base64')]));
	assert.ok((await chama('api/save', { mod: 'jogo:hub', files: b64, notes: { maps: { hub: {} } } })).written.length >= 4);
	assert.equal(fs.readFileSync(path.join(dir, 'hub/data/hub.gnd'), 'utf8'), 'gnd um');
	assert.equal((await chama('api/project', { q: { mod: 'jogo:hub' } })).exists, true);
	assert.equal((await chama('api/jogo/versoes', { map: 'hub' })).versoes[0].original, true);
	assert.match((await chama('api/save', { mod: 'jogo:../x', files: b64 })).error, /nome de mapa/);
	assert.match((await chama('api/save', { mod: 'jogo:hub', files: { ...b64, 'data/../../../y': b64['data/hub.gnd'] } })).error, /does not write|bad path/);
	await chama('api/save', { mod: 'meu-mod', files: b64 });
	assert.ok(fs.existsSync(path.join(base, 'state/mods/meu-mod/data/hub.gnd')));
	assert.deepEqual((await chama('api/projects')).map(p => p.mod), ['jogo:hub', 'meu-mod'], 'o mapa do jogo vem antes de um mod com o mesmo mapa');
	const semNativos = createBridge({ stateDir: () => path.join(base, 'state'), runtimeDir: () => null, repoDir: () => null, assetBase: () => 'x', fetch: async () => null, stack: async () => '', log: () => {} });
	assert.throws(() => semNativos.save({ mod: 'jogo:hub', files: b64 }), /not a mod name/, 'no app, sem --nativos, nada muda');
});
