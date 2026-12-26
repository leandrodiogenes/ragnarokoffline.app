'use strict';
// Importar mapa baixado da internet (#1054): ler o pacote, conferir, nunca trocar arquivo do jogo e guardar o mapa que já existia.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { pathToFileURL } = require('node:url');
const mod = name => import(pathToFileURL(path.join(__dirname, '..', 'tools', 'map-editor', name)).href);

const crc = b => (zlib.crc32 ? zlib.crc32(b) : 0);
/** Um zip de verdade; `cp949`: nome em bytes coreanos, sem a marca de UTF-8, como nos pacotes antigos. */
function zip(files, { cp949 = {}, flags = 0 } = {}) {
	const loc = [], cen = [];
	let at = 0;
	for (const [nome, bytes] of Object.entries(files)) {
		const n = cp949[nome] ? Buffer.from(cp949[nome], 'latin1') : Buffer.from(nome), fl = flags | (cp949[nome] ? 0 : 0x800), d = zlib.deflateRawSync(bytes);
		const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(fl, 6); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc(bytes), 14); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(bytes.length, 22); h.writeUInt16LE(n.length, 26);
		const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(fl, 8); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc(bytes), 16); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(bytes.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
		loc.push(h, n, d); cen.push(c, n); at += 30 + n.length + d.length;
	}
	const cd = Buffer.concat(cen), e = Buffer.alloc(22), q = Object.keys(files).length;
	e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(q, 8); e.writeUInt16LE(q, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
	return Buffer.concat([...loc, cd, e]);
}
function grf(files) {
	const corpo = [], tab = [];
	let at = 0;
	for (const [nome, bytes] of Object.entries(files)) {
		const d = zlib.deflateSync(bytes), t = Buffer.alloc(17);
		t.writeUInt32LE(d.length, 0); t.writeUInt32LE(d.length, 4); t.writeUInt32LE(bytes.length, 8); t[12] = 1; t.writeUInt32LE(at, 13);
		tab.push(Buffer.from(`${nome}\0`, 'latin1'), t); corpo.push(d); at += d.length;
	}
	const t = Buffer.concat(tab), c = zlib.deflateSync(t), h = Buffer.alloc(46), n = Buffer.alloc(8);
	h.write('Master of Magic', 0, 'latin1'); h.writeUInt32LE(at, 30); h.writeUInt32LE(0x200, 42); n.writeUInt32LE(c.length, 0); n.writeUInt32LE(t.length, 4);
	return Buffer.concat([h, ...corpo, n, c]);
}
/** Os três arquivos de um mapa pequeno; `chao`: as texturas, a primeira cobre quase tudo e cada uma das outras um cubo. */
async function mapa(nome, { chao = ['GRAMA.BMP'], lista = [], modelos = [] } = {}) {
	const { createMap, mapFiles, newTile } = await mod('lib/map.js'), { encodeName } = await mod('lib/cp949.js');
	const doc = createMap({ name: 'mapa', width: 20, height: 20, texture: encodeName(chao[0]) });
	chao.slice(1).forEach((t, i) => { doc.gnd.textures.push(encodeName(t)); doc.gnd.textureFields?.push(null); doc.gnd.up[i + 11] = newTile(doc, doc.gnd.textures.length - 1); });
	for (const t of lista) { doc.gnd.textures.push(t); doc.gnd.textureFields?.push(null); }
	for (const file of modelos) doc.rsw.objects.push({ type: 1, name: 'm', animType: 0, animSpeed: 1, blockType: 0, file, node: '', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });
	const f = mapFiles(doc);
	return Object.fromEntries(Object.entries(f).map(([k, v]) => [k.replace(/^mapa/, nome), Buffer.from(v)]));
}
async function setup(jogo = {}) {
	const base = fs.mkdtempSync(path.join(os.tmpdir(), 'importar-')), dir = path.join(base, 'mapas');
	const cliente = { 'data/mapnametable.txt': 'x', 'data/texture/GRAMA.BMP': 'grama', ...jogo };
	const doCliente = async rel => { const k = Object.keys(cliente).find(x => x.toLowerCase() === rel.toLowerCase()); return k ? Buffer.from(cliente[k]) : null; };
	const { createNativos } = await mod('server/nativos.js'), { createImportar } = await mod('server/importar.js');
	const rodou = [];
	const nativos = createNativos({ dir, copias: path.join(base, 'copias'), doCliente, comandos: map => [[process.execPath, ['-e', '0']], [process.execPath, ['-e', `0 // ${map}`]]], log: t => rodou.push(t) });
	const imp = createImportar({ nativos, doCliente, mapas: async () => [{ map: 'prontera' }] });
	const pede = (rota, corpo, q = '') => imp.handle(rota, new URLSearchParams(q), Buffer.isBuffer(corpo) ? corpo : Buffer.from(JSON.stringify(corpo)));
	const abre = async arquivos => {
		const { id } = await pede('novo', { nome: 'pacote' });
		for (const [nome, b] of Object.entries(arquivos)) await pede('arquivo', b, `id=${id}&nome=${encodeURIComponent(nome)}`);
		return { id, ...(await pede('ler', { id })) };
	};
	const importa = (p, extra = {}) => pede('importar', { id: p.id, mapas: p.mapas.filter(m => !m.erro).map(m => ({ chave: m.chave, nome: m.nome, titulo: m.titulo, ...extra })) });
	const le = (map, rel) => fs.readFileSync(path.join(dir, map, rel));
	const doc = async map => { const { openMap } = await mod('lib/map.js'); return openMap({ name: map, gnd: le(map, `data/${map}.gnd`), rsw: le(map, `data/${map}.rsw`), gat: le(map, `data/${map}.gat`) }); };
	return { base, dir, nativos, pede, abre, importa, le, doc, rodou };
}

test('zip do grf-explorer: nome com @ vira um nome aceito, título vem da ficha, minimapa em pasta coreana', async () => {
	const { encodeBmp } = await mod('lib/image.js');
	const s = await setup(), f = await mapa('1@eom_'), bmp = Buffer.from(encodeBmp({ width: 8, height: 8, data: Uint8ClampedArray.from({ length: 256 }, (_, i) => (i % 4 === 3 ? 255 : i)) })), branco = Buffer.from(encodeBmp({ width: 8, height: 8, data: new Uint8ClampedArray(256) }));
	const p = await s.abre({ 'mapa-1@eom_.zip': zip({ 'data/1@eom_.rsw': f['1@eom_.rsw'], 'data/1@eom_.gnd': f['1@eom_.gnd'], 'data/1@eom_.gat': f['1@eom_.gat'], 'data/texture/유저인터페이스/map/1@eom_.bmp': bmp, 'mapa.json': Buffer.from('{"mapa":"1@eom_","nome":"Torre","completo":false}') }) });
	assert.equal(p.mapas.length, 1);
	const [m] = p.mapas;
	assert.deepEqual([m.nome, m.titulo, m.minimapa, m.erro], ['eom', 'Torre', 'pacote', '']);
	await s.importa(p);
	const d = await s.doc('eom');
	assert.equal(d.rsw.files.gnd, 'eom.gnd');
	assert.ok(s.le('eom', 'data/texture/ui/map/eom.bmp').equals(bmp));
	assert.ok(s.le('eom', 'data/eom.gat').equals(f['1@eom_.gat']) && s.le('eom', 'data/eom.gnd').equals(f['1@eom_.gnd']), 'o que não mudou vai byte a byte');
	assert.deepEqual(JSON.parse(s.le('eom', 'mapa.json')), { nome: 'eom', titulo: 'Torre', origem: 'importado de pacote' });
	assert.equal(s.nativos.versoes('eom').versoes[0].atual, true, 'a importada é a Original');
	const q = await s.abre({ 'v.zip': zip({ ...(await mapa('oco')), 'texture/ui/map/oco.bmp': branco }) });
	assert.equal(q.mapas[0].minimapa, 'vazio', 'minimapa em branco é desenhado de novo');
	await s.importa(q);
	assert.ok(!s.le('oco', 'data/texture/ui/map/oco.bmp').equals(branco));
});

test('arquivos próprios vêm; o que o jogo já tem nunca é trocado; nome coreano em zip antigo', async () => {
	const s = await setup({ 'data/texture/comum/a.bmp': 'do jogo' }), f = await mapa('novo', { chao: ['GRAMA.BMP', 'comum\\a.bmp', '워터\\b.bmp'] });
	const p = await s.abre({ 'x.zip': zip({ 'p/novo.gat': f['novo.gat'], 'p/novo.gnd': f['novo.gnd'], 'p/novo.rsw': f['novo.rsw'], 'p/texture/comum/a.bmp': Buffer.from('do pacote'), kr: Buffer.from('agua'), 'p/instala.exe': Buffer.from('MZ') }, { cp949: { kr: 'p/texture/\xbf\xf6\xc5\xcd/b.bmp' } }) });
	const [m] = p.mapas;
	assert.deepEqual([m.texturas.jogo, m.texturas.pacote, m.texturas.faltam], [2, 1, []]);
	assert.deepEqual(m.iguais, ['texture/comum/a.bmp']);
	assert.deepEqual(p.ignorados, ['instala.exe']);
	await s.importa(p);
	assert.equal(String(s.le('novo', 'data/texture/워터/b.bmp')), 'agua');
	assert.equal(fs.existsSync(path.join(s.dir, 'novo/data/texture/comum/a.bmp')), false);
});

test('textura que falta vira o chão mais usado, ou fica; modelo que falta sai; a que ninguém usa não conta', async () => {
	const s = await setup(), f = await mapa('furo', { chao: ['GRAMA.BMP', 'sumiu.bmp'], lista: ['semuso.bmp'], modelos: ['nada.rsm'] }), z = zip(f);
	let p = await s.abre({ 'f.zip': z });
	assert.deepEqual([p.mapas[0].texturas.faltam, p.mapas[0].modelos.faltam], [['sumiu.bmp'], ['nada.rsm']]);
	const r = await s.importa(p);
	assert.deepEqual([r.mapas[0].trocadas, r.mapas[0].tirados], [1, 1]);
	let d = await s.doc('furo');
	assert.deepEqual([...new Set(d.gnd.textures)], ['GRAMA.BMP']);
	assert.equal(d.rsw.objects.length, 0);
	p = await s.abre({ 'f.zip': z });
	assert.equal(p.mapas[0].nome, 'furo_2', 'já existe: sugere outro');
	await s.importa(p, { textura: 'deixar', modelo: 'deixar' });
	d = await s.doc('furo_2');
	assert.deepEqual(d.gnd.textures, ['GRAMA.BMP', 'sumiu.bmp', 'GRAMA.BMP']);
	assert.equal(d.rsw.objects.length, 1);
});

test('mesmo nome digitado: troca o mapa, guarda o atual e não mexe na Original', async () => {
	const s = await setup(), a = await mapa('hub'), b = await mapa('hub', { chao: ['GRAMA.BMP', 'GRAMA.BMP'] });
	await s.importa(await s.abre({ 'a.zip': zip(a) }));
	const original = s.le('hub', 'original/hub.gnd');
	const p = await s.abre({ 'b.zip': zip(b) });
	const r = await s.importa(p, { nome: 'hub' });
	assert.equal(r.mapas[0].substituiu, true);
	assert.ok(s.le('hub', 'original/hub.gnd').equals(original));
	s.nativos.volta('hub', 'original');
	assert.ok(s.le('hub', 'data/hub.gnd').equals(a['hub.gnd']));
});

test('grf, pasta solta e grf dentro de zip dão o mesmo mapa; caminho com .. não sai da pasta', async () => {
	const s = await setup(), f = await mapa('cova', { chao: ['GRAMA.BMP', 'x\\p.bmp'] });
	const g = grf({ ...Object.fromEntries(Object.entries(f).map(([k, v]) => [`data\\${k}`, v])), 'data\\texture\\x\\p.bmp': Buffer.from('p') });
	for (const pacote of [{ 'm.grf': g }, { 'z.zip': zip({ 'dentro/m.grf': g }) }, { ...Object.fromEntries(Object.entries(f).map(([k, v]) => [`Pasta/${k}`, v])), 'Pasta/texture/x/p.bmp': Buffer.from('p') }]) {
		const [m] = (await s.abre(pacote)).mapas;
		assert.deepEqual([m.mapa, m.erro, m.texturas.pacote, m.texturas.faltam], ['cova', '', 1, []]);
	}
	const { leZip } = await mod('server/pacote.js');
	assert.equal(leZip(zip({ '../../fora.bmp': Buffer.from('x') }))[0].nome, 'fora.bmp');
	await assert.rejects(s.nativos.importa('cova', f, { '../../../fora.txt': Buffer.from('x') }), /inválido/);
	assert.equal(fs.existsSync(path.join(s.base, 'fora.txt')), false);
	assert.throws(() => leZip(zip({ 'a.gat': Buffer.from('x') }, { flags: 1 }))[0].le(), /senha/);
});

test('o que não serve é recusado com o motivo, sem gravar nada', async () => {
	const s = await setup(), f = await mapa('bom');
	await assert.rejects(s.abre({ 'a.zip': zip({ 'leia.txt': Buffer.from('oi') }) }), /Não achei nenhum mapa/);
	let p = await s.abre({ 'a.zip': zip({ 'bom.gnd': f['bom.gnd'], 'bom.rsw': f['bom.rsw'] }) });
	assert.match(p.mapas[0].erro, /falta o bom\.gat/);
	p = await s.abre({ 'a.zip': zip({ ...f, 'bom.gnd': f['bom.gnd'].subarray(0, 90) }) });
	assert.match(p.mapas[0].erro, /não abrem/);
	p = await s.abre({ 'a.zip': zip(f) });
	await assert.rejects(s.importa(p, { nome: 'Nome Grande Demais' }), /não serve como nome/);
	await assert.rejects(s.pede('importar', { id: '999', mapas: [] }), /não está mais aberto/);
	assert.deepEqual(s.nativos.lista(), []);
});

test('instalar vários: o passo do servidor roda uma vez só', async () => {
	const s = await setup();
	await s.importa(await s.abre({ 'a.zip': zip({ ...(await mapa('um')), ...(await mapa('dois')) }) }));
	s.rodou.length = 0;
	const r = await s.pede('instalar', { mapas: ['um', 'dois'] });
	assert.equal(s.rodou.length, 3);
	assert.match(r.message, /instalados/);
	assert.equal(s.nativos.versoes('dois').noJogo, true);
	await assert.rejects(s.pede('instalar', { mapas: ['../x'] }), /Salve o mapa/);
});

test('remover guarda tudo e trazer de volta devolve igual; quem é usado por outras partes não sai', async () => {
	const s = await setup();
	await s.importa(await s.abre({ 'a.zip': zip(await mapa('sai')) }));
	await s.importa(await s.abre({ 'b.zip': zip(await mapa('sai', { chao: ['GRAMA.BMP', 'GRAMA.BMP'] })) }), { nome: 'sai' });
	const antes = s.le('sai', 'data/sai.gnd'), original = s.le('sai', 'original/sai.gnd'), versoes = s.nativos.versoes('sai').versoes.length;
	const r = await s.pede('remover', { map: 'sai' });
	assert.equal(fs.existsSync(path.join(s.dir, 'sai')), false);
	assert.deepEqual(JSON.parse(fs.readFileSync(path.join(s.dir, 'removidos.json'))), ['sai']);
	let m = await s.pede('meus', {});
	assert.deepEqual([m.mapas.length, m.removidos.length, m.removidos[0].map, !!m.removidos[0].imagem], [0, 1, 'sai', true]);
	await s.pede('trazer', { id: r.id });
	assert.ok(s.le('sai', 'data/sai.gnd').equals(antes) && s.le('sai', 'original/sai.gnd').equals(original));
	assert.equal(s.nativos.versoes('sai').versoes.length, versoes);
	assert.equal(fs.existsSync(path.join(s.dir, 'removidos.json')), false);
	m = await s.pede('meus', {});
	assert.deepEqual([m.mapas[0].situacao, m.removidos.length], ['instalar', 0]);
	await s.importa(await s.abre({ 'h.zip': zip(await mapa('hw_town')) }));
	await assert.rejects(s.pede('remover', { map: 'hw_town' }), /Halloween/);
	await assert.rejects(s.pede('remover', { map: '../x' }), /não está mais/);
});

test('remover com personagem dentro, sem servidor ou com falha no meio: nada muda', async () => {
	const { createNativos } = await mod('server/nativos.js'), base = fs.mkdtempSync(path.join(os.tmpdir(), 'importar-')), f = await mapa('casa');
	const faz = o => createNativos({ dir: path.join(base, 'mapas'), copias: path.join(base, 'copias'), ...o });
	const files = Object.fromEntries(Object.entries(f).map(([k, v]) => [`data/${k}`, v])), la = () => fs.existsSync(path.join(base, 'mapas/casa/original/casa.gnd'));
	await faz({}).salva('casa', files);
	await assert.rejects(faz({ quemEsta: async () => ['Fulano'] }).remove('casa'), /Fulano/);
	await assert.rejects(faz({ quemEsta: async () => { throw new Error('x'); } }).remove('casa'), /Ligue o servidor/);
	await assert.rejects(faz({ comandosRemover: () => [[process.execPath, ['-e', 'process.exit(1)']]] }).remove('casa'), /remoção falhou/);
	assert.ok(la());
	assert.equal(fs.existsSync(path.join(base, 'mapas/removidos.json')), false);
	const n = faz({}), a = await n.remove('casa');
	await n.salva('casa', files);
	assert.throws(() => n.traz(a.id), /Já existe/);
});

test('importar de novo antes de reiniciar: o que o jogo ainda mostra do mapa removido não conta como do jogo', async () => {
	const f = await mapa('volta', { chao: ['GRAMA.BMP', 'meu\\x.bmp'] }), z = zip({ ...f, 'texture/meu/x.bmp': Buffer.from('x') });
	const s = await setup();
	await s.importa(await s.abre({ 'v.zip': z }));
	await s.pede('remover', { map: 'volta' });
	assert.equal(s.nativos.sobrou('texture/meu/x.bmp'), true);
	assert.equal(s.nativos.saiu('volta'), true);
	const p = await s.abre({ 'v.zip': z });
	assert.deepEqual([p.mapas[0].nome, p.mapas[0].texturas.pacote], ['volta', 1]);
});

test('só ver: o editor recebe o mapa do pacote com os arquivos dele, e nada é gravado', async () => {
	const { createBridge } = await mod('server/bridge.js'), { createNativos } = await mod('server/nativos.js');
	const base = fs.mkdtempSync(path.join(os.tmpdir(), 'importar-')), dir = path.join(base, 'mapas');
	const cliente = { 'data/mapnametable.txt': 'x', 'data/texture/GRAMA.BMP': 'grama', 'data/arena.gnd': 'a do jogo' };
	const doCliente = async rel => (cliente[rel] ? Buffer.from(cliente[rel]) : null);
	const nativos = createNativos({ dir, copias: path.join(base, 'copias'), doCliente });
	const fetchFalso = async url => { const b = await doCliente(decodeURIComponent(new URL(url).pathname.slice(1))); return { ok: !!b, status: b ? 200 : 404, text: async () => '', arrayBuffer: async () => b }; };
	const bridge = createBridge({ stateDir: () => base, assetBase: () => 'http://x', fetch: fetchFalso, log: () => {}, nativos });
	const chama = async (rota, corpo = {}, q = '') => bridge.handle({ method: 'POST', path: rota, query: new URLSearchParams(q), body: Buffer.isBuffer(corpo) ? corpo : Buffer.from(JSON.stringify(corpo)) });
	const pede = async (...a) => JSON.parse(String((await chama(...a)).body));
	const f = await mapa('arena', { chao: ['GRAMA.BMP', '워터\\b.bmp'] });
	const { id } = await pede('api/importar/novo', { nome: 'a.zip' });
	await pede('api/importar/arquivo', zip({ ...f, 'texture/워터/b.bmp': Buffer.from('agua') }), `id=${id}&nome=a.zip`);
	const p = await pede('api/importar/ler', { id }), v = await pede('api/importar/ver', { id, chave: p.mapas[0].chave });
	assert.equal(v.map, 'arena', 'fica com o nome do pacote, mesmo que o jogo já tenha um igual');
	const arquivo = async (rel, q = `ver=${v.id}`) => { const r = await chama(`asset/${rel}`, {}, q); return r.status === 200 ? r.body : null; };
	assert.ok((await arquivo('data/arena.gnd')).equals(f['arena.gnd']));
	assert.equal(String(await arquivo('data/arena.gnd', '')), 'a do jogo', 'sem ?ver= continua o do jogo');
	assert.equal(String(await arquivo('data/texture/워터/B.bmp')), 'agua');
	assert.equal(String(await arquivo('data/texture/GRAMA.BMP')), 'grama', 'o que não é do pacote vem do jogo');
	assert.equal(await arquivo('data/texture/nada.bmp'), null);
	assert.equal((await pede('api/project', {}, `mod=ver:${v.id}`)).exists, true);
	assert.match((await pede('api/project', {}, 'mod=ver:velho')).error, /não está mais aberta/);
	assert.equal((await chama('api/save', { mod: `ver:${v.id}`, files: { 'mod.json': { text: '{}' } } })).status, 500, 'nem o servidor aceita salvar');
	// de uma vez só, pelo grf-explorer: não derruba o pacote aberto na página
	const g = await pede('api/importar/ver-pacote', zip(await mapa('outro')), 'nome=mapa-outro.zip');
	assert.equal(g.map, 'outro');
	assert.ok(await arquivo('data/outro.gnd', `ver=${g.id}`));
	assert.ok((await pede('api/importar/ver', { id, chave: p.mapas[0].chave })).id, 'o pacote da página continua aberto');
	assert.match((await pede('api/importar/ver-pacote', zip({ 'x.gnd': f['arena.gnd'] }), 'nome=x.zip')).error, /falta o x\.gat/);
	assert.equal(fs.existsSync(dir), false);
	assert.deepEqual(fs.readdirSync(base), []);
});
