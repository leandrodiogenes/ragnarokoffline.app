// Importar mapa baixado da internet (#1054): recebe o pacote, confere cada mapa e grava como mapa do jogo. Página: importar.html.
//
//   POST api/importar/novo                      -> { id }, um pacote vazio (o anterior é descartado)
//   POST api/importar/arquivo?id=&nome=         corpo = os bytes de um arquivo (o pacote, ou cada arquivo da pasta)
//   POST api/importar/ler       { id }          -> a conferência de cada mapa (ver `le`)
//   POST api/importar/importar  { id, mapas: [{ mapa, nome, titulo, textura: 'chao'|'deixar', modelo: 'tirar'|'deixar' }] }
//   POST api/importar/ver       { id, chave, textura, modelo }   -> { id, map }, abre no editor sem gravar nada (#1391; ver `vista`)
//   POST api/importar/ver-pacote?nome=           corpo = um zip ou grf -> { id, map }, o mesmo de uma vez só, para o grf-explorer (#1392)
//   POST api/importar/instalar  { mapas: [nome] }
//   POST api/importar/meus                      -> { mapas, removidos }, a lista "Meus mapas"
//   POST api/importar/remover   { map }         tira do jogo (o mapa fica guardado em removidos)
//   POST api/importar/trazer    { id }          volta um removido
//
// Regras: arquivo que o jogo já tem nunca é trocado pelo do pacote (outros mapas usam o mesmo); só entram imagem, modelo e som que o mapa
// usa; nome que já existe só troca o mapa se for o mesmo nome digitado na tela, e o atual fica guardado (nativos.salva).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { lePacote } from './pacote.js';
import { NOME_MAPA, FIXOS } from './nativos.js';
import { openMap, renameMap, mapFiles } from '../lib/map.js';
import { cellKind } from '../lib/gat.js';
import { decodeName } from '../lib/cp949.js';
import { readRsm } from '../lib/rsm.js';
import { decodeImage, encodeBmp, encodePng, resizeImage } from '../lib/image.js';
import { renderMinimap, minimapTextures } from '../lib/minimap.js';

const barra = s => decodeName(String(s)).replace(/\\/g, '/').replace(/^\/+/, '').trim();
const chave = s => s.toLowerCase().replace(/^texture\/유저인터페이스\//, 'texture/ui/');
const PODE = /^(texture|model|wav)\/[^<>:"|?*\x00-\x1f]+\.(bmp|tga|jpg|jpeg|png|rsm|rsm2|wav)$/i;   // o que pode sair do pacote para o jogo
const DE_MAPA = /\.(gat|gnd|rsw|bmp|tga|jpg|jpeg|png|rsm|rsm2|wav|json)$/i;

/** Um nome aceito pelo jogo, a partir do nome do pacote. O @ é das instâncias: "1@eom_" vira "eom". */
export function sugere(nome, existe) {
	const base = nome.toLowerCase().replace(/^\d@/, '').replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 11).replace(/_+$/, '') || 'mapa';
	if (!existe(base)) return base;
	for (let i = 2; ; i++) { const n = `${base.slice(0, 11 - `_${i}`.length)}_${i}`; if (!existe(n)) return n; }
}

/** A imagem é de uma cor só? */
const liso = ({ data }) => { const c = new Uint32Array(data.buffer, data.byteOffset, data.length >> 2); return c.every(v => v === c[0]); };

/** Faz `fn` em cada item, 12 de cada vez. */
async function cada(itens, fn) {
	const fila = [...itens];
	await Promise.all(Array.from({ length: Math.min(12, fila.length) }, async () => { while (fila.length) await fn(fila.shift()); }));
}

/**
 * @param {object} o
 *   nativos              createNativos(...)
 *   doCliente(rel)       -> Promise<Buffer|null>, o arquivo que o jogo usa hoje
 *   mapas()              -> Promise<[{map}]>, os mapas que o jogo tem
 *   log(text)
 */
export function createImportar({ nativos, doCliente, mapas, log = () => {} }) {
	let atual = null, seq = 0;
	const larga = () => { if (atual) { try { fs.rmSync(atual.dir, { recursive: true, force: true }); } catch { /* arquivo em uso: a limpeza do Windows cuida */ } atual = null; } };
	process.on('exit', larga);
	// sobras de um servidor encerrado à força, com mais de um dia
	try {
		for (const n of fs.readdirSync(os.tmpdir())) {
			const f = path.join(os.tmpdir(), n);
			if (/^ragnarok-importar-\w{6}$/.test(n) && Date.now() - fs.statSync(f).mtimeMs > 86400000) fs.rmSync(f, { recursive: true, force: true });
		}
	} catch { /* tenta na próxima */ }
	const pega = id => { if (!atual || atual.id !== id) throw new Error('Este pacote não está mais aberto. Escolha o arquivo de novo.'); return atual; };

	/** Índice do pacote pelo caminho que o jogo usa ("texture/x/y.bmp"), venha ele em data/, numa pasta qualquer ou solto. */
	function indexa(entradas) {
		const porCaminho = new Map(), porFim = new Map();
		for (const e of entradas) {
			const m = /(?:^|\/)((?:texture|model|wav)\/.*)$/i.exec(e.nome);
			if (m && !porCaminho.has(chave(m[1]))) porCaminho.set(chave(m[1]), e);
			const partes = e.nome.toLowerCase().split('/');
			for (let i = 0; i < partes.length; i++) { const k = partes.slice(i).join('/'); if (!porFim.has(k)) porFim.set(k, e); }
		}
		return rel => porCaminho.get(chave(rel)) || porFim.get(rel.toLowerCase()) || porFim.get(rel.toLowerCase().replace(/^(texture|model|wav)\//, '')) || null;
	}

	/** O que o jogo tem num caminho: outro mapa do jogo (mesmo ainda não instalado) ou o client. Guardado por pacote. */
	function jogo(p, rel) {
		const k = chave(rel);
		if (/(^|\/)\.\.(\/|$)/.test(k)) return Promise.resolve(null);   // o nome vem do mapa: não sai da pasta do jogo
		if (!p.jogo.has(k)) p.jogo.set(k, (async () => { const n = nativos.recurso(rel); return n ? n.bytes : nativos.sobrou(rel) ? null : doCliente(`data/${rel}`); })());
		return p.jogo.get(k);
	}

	/** Um mapa do pacote: abre os três arquivos e diz de onde vem cada textura, modelo e som. */
	async function confere(p, mapa, grupo) {
		const out = { mapa, largura: 0, altura: 0, titulo: mapa, erro: '', texturas: null, modelos: null, sons: null, iguais: [], minimapa: '', imagem: '' };
		let doc;
		try {
			for (const ext of ['gat', 'gnd', 'rsw']) if (!grupo[ext]) throw new Error(`falta o ${mapa}.${ext} no pacote`);
			const b = Object.fromEntries(['gat', 'gnd', 'rsw'].map(ext => [ext, grupo[ext].le()]));
			try { doc = openMap({ name: 'mapa', gnd: b.gnd, rsw: b.rsw, gat: b.gat }); } catch (e) { throw new Error(`os arquivos não abrem neste jogo (${e.message})`); }
			if (doc.gat.width !== doc.gnd.width * 2 || doc.gat.height !== doc.gnd.height * 2) throw new Error('o terreno e as células têm tamanhos diferentes');
			if (doc.gnd.tiles.some(t => t.texture >= doc.gnd.textures.length)) throw new Error('o terreno pede uma textura que não existe na lista dele');
			if (!doc.gat.types.some(t => cellKind(t).walk)) throw new Error('não há nenhuma célula onde andar');
		} catch (e) { out.erro = e.message; return { out }; }
		out.largura = doc.gat.width; out.altura = doc.gat.height;

		const usados = { texture: new Map(), model: new Map(), wav: new Map() };   // caminho em minúsculas -> { rel, onde: 'pacote'|'jogo'|'' }
		const proprios = new Map();   // rel -> entrada do pacote que vai para o jogo
		const anota = (tipo, nome) => { const r = barra(nome); if (r && !usados[tipo].has(r.toLowerCase())) usados[tipo].set(r.toLowerCase(), { rel: `${tipo}/${r}`, onde: null }); };
		const acha = async u => {
			const doPacote = p.acha(u.rel), doJogo = await jogo(p, u.rel), igual = !!(doJogo && doPacote && doPacote.le().equals(doJogo));
			// o mesmo arquivo já trazido por outro mapa importado também vem: cada mapa tem os seus, e tirar um não estraga o outro
			u.onde = doPacote && PODE.test(u.rel) && (!doJogo || (igual && nativos.recurso(u.rel))) ? 'pacote' : doJogo ? 'jogo' : '';
			if (u.onde === 'pacote') proprios.set(u.rel, doPacote);
			else if (doJogo && doPacote && !igual) out.iguais.push(u.rel);
		};
		const emUso = new Set([...doc.gnd.up, ...doc.gnd.front, ...doc.gnd.right].filter(i => i >= 0).map(i => doc.gnd.tiles[i]?.texture));
		doc.gnd.textures.forEach((t, i) => { if (emUso.has(i)) anota('texture', t); });
		for (const o of doc.rsw.objects) { if (o.type === 1) anota('model', o.file); if (o.type === 3) anota('wav', o.file); }
		await cada([...usados.texture.values(), ...usados.model.values(), ...usados.wav.values()], acha);
		const doChao = new Set(usados.texture.keys());
		// textura que só está na lista, sem nenhum pedaço de chão: não aparece como falta, mas sai da lista para o jogo não ficar pedindo
		const sobra = new Set();
		await cada(doc.gnd.textures.map(barra).filter(t => !doChao.has(t.toLowerCase())), async t => { if (!t || (!(await jogo(p, `texture/${t}`)) && !p.acha(`texture/${t}`))) sobra.add(t.toLowerCase()); else if (!(await jogo(p, `texture/${t}`))) proprios.set(`texture/${t}`, p.acha(`texture/${t}`)); });
		// as texturas dos modelos que vêm no pacote (as dos modelos do jogo já são do jogo)
		for (const m of usados.model.values()) {
			if (m.onde !== 'pacote') continue;
			try {
				const r = readRsm(proprios.get(m.rel).le());
				for (const t of [...(r.textures || []), ...r.nodes.flatMap(n => n.textures || [])]) if (typeof t === 'string') anota('texture', t);
			} catch { m.onde = ''; proprios.delete(m.rel); }   // modelo que não abre é o mesmo que faltar
		}
		await cada([...usados.texture.values()].filter(u => u.onde === null), acha);
		const conta = (mapaDe, so = () => true) => {
			const l = [...mapaDe].filter(([k]) => so(k)).map(([, u]) => u), faltam = l.filter(u => !u.onde).map(u => u.rel.replace(/^\w+\//, ''));
			return { total: l.length, pacote: l.filter(u => u.onde === 'pacote').length, jogo: l.filter(u => u.onde === 'jogo').length, faltam };
		};
		out.texturas = conta(usados.texture, k => doChao.has(k));
		out.deModelos = conta(usados.texture, k => !doChao.has(k));
		out.modelos = conta(usados.model);
		out.sons = conta(usados.wav);

		// o minimapa do pacote, ou um desenhado aqui
		let bmp = null, img = null;
		const mini = p.acha(`texture/ui/map/${mapa}.bmp`) || grupo.bmp;
		if (mini) try { bmp = mini.le(); img = decodeImage(new Uint8Array(bmp), 'mini.bmp'); } catch { img = null; }
		const vazio = img && liso(img);   // alguns mapas trazem um minimapa em branco (o 1@eom_ é todo transparente)
		if (img && !vazio) out.minimapa = 'pacote';
		else { img = await desenha(p, doc); bmp = Buffer.from(encodeBmp(img)); img = decodeImage(new Uint8Array(bmp), 'mini.bmp'); out.minimapa = vazio ? 'vazio' : 'desenhado'; }
		const k = 256 / Math.max(img.width, img.height);
		out.imagem = `data:image/png;base64,${Buffer.from(encodePng(k < 1 ? resizeImage(img, Math.round(img.width * k), Math.round(img.height * k)) : img)).toString('base64')}`;
		return { out, grupo, proprios, bmp, sobra, faltaChao: new Set(out.texturas.faltam.map(t => t.toLowerCase())), faltaModelo: new Set(out.modelos.faltam.map(t => t.toLowerCase())) };
	}
	async function desenha(p, doc) {
		const imgs = new Map();
		await cada(minimapTextures(doc), async t => {
			const rel = t.path.replace(/^data\//, ''), b = (await jogo(p, rel)) || p.acha(rel)?.le();
			if (b) try { const i = decodeImage(new Uint8Array(b), t.path); if (i) imgs.set(t.name, i); } catch { /* fica a cor padrão */ }
		});
		const img = renderMinimap(doc, imgs), { data, width: size } = img, { width: w, height: h, types } = doc.gat;
		// chão todo preto (o cenário é só de modelos): o minimapa mostra onde dá para andar
		let claros = 0;
		for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] > 60 && !(data[i] === 255 && data[i + 2] === 255 && !data[i + 1])) claros++;
		if (claros < size * size * 0.02) {
			const k = Math.max(w, h) / size, ox = (size - w / k) / 2, oy = (size - h / k) / 2;
			for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
				const x = Math.floor((px + 0.5 - ox) * k), y = Math.floor(h - (py + 0.5 - oy) * k);
				if (x >= 0 && y >= 0 && x < w && y < h) data.set(cellKind(types[y * w + x]).walk ? [122, 132, 150, 255] : [22, 24, 30, 255], (py * size + px) * 4);
			}
		}
		return img;
	}

	async function existentes() { return new Set([...(await mapas()).map(m => m.map).filter(m => !nativos.saiu(m)), ...nativos.lista().flatMap(x => x.maps)]); }

	async function le(p) {
		if (!(await doCliente('data/mapnametable.txt'))) throw new Error('Ligue o servidor no launcher: preciso dos arquivos do jogo para conferir o pacote.');
		const tipos = new Set(), entradas = await lePacote(p.arquivos, p.dir, tipos);
		p.acha = indexa(entradas); p.jogo = new Map(); p.mapas = new Map();
		const grupos = new Map();   // pasta + nome -> { mapa, gat, gnd, rsw, bmp }
		for (const e of entradas) {
			const m = /^(?:(.*)\/)?([^/]+)\.(gat|gnd|rsw|bmp)$/i.exec(e.nome);
			if (!m) continue;
			const k = `${m[1] || ''}/${m[2]}`.toLowerCase();
			if (!grupos.has(k)) grupos.set(k, { mapa: m[2].toLowerCase() });
			grupos.get(k)[m[3].toLowerCase()] = e;
		}
		const lista = [...grupos.values()].filter(g => g.rsw || g.gnd);
		if (!lista.length) throw new Error('Não achei nenhum mapa aqui: precisa ter os arquivos .gat, .gnd e .rsw.');
		if (lista.length > 60) throw new Error(`Este pacote tem ${lista.length} mapas. Escolha um pacote menor (até 60 mapas) ou exporte só o mapa que você quer.`);
		// o grf-explorer escreve um mapa.json ao lado do mapa: { mapa, nome }
		let ficha = null;
		const f = entradas.find(e => /(^|\/)mapa\.json$/i.test(e.nome));
		if (f && f.tam < 1e6) try { ficha = JSON.parse(f.le().toString('utf8')); } catch { /* sem ficha */ }
		const ja = await existentes(), tomados = new Set(ja), mapasOut = [];
		for (const g of lista) {
			const r = await confere(p, g.mapa, g), nome = sugere(g.mapa, n => tomados.has(n));
			tomados.add(nome);
			if (ficha && String(ficha.mapa).toLowerCase() === g.mapa && String(ficha.nome || '').trim()) r.out.titulo = String(ficha.nome).trim().slice(0, 40);
			Object.assign(r.out, { chave: String(mapasOut.length), nome, jaExiste: ja.has(g.mapa) });
			p.mapas.set(r.out.chave, r);
			mapasOut.push(r.out);
		}
		return { tipos: [...tipos], arquivos: entradas.length, ignorados: entradas.filter(e => !DE_MAPA.test(e.nome)).map(e => e.nome.split('/').pop()).slice(0, 20),
			musica: entradas.some(e => /\.mp3$/i.test(e.nome)), mapas: mapasOut, existentes: [...ja] };
	}

	/** Os arquivos de um mapa conferido, com o nome novo e o que o usuário escolheu para o que falta. */
	function monta(r, { nome, textura = 'chao', modelo = 'tirar' }) {
		const b = Object.fromEntries(['gat', 'gnd', 'rsw'].map(ext => [ext, r.grupo[ext].le()]));
		const doc = openMap({ name: 'mapa', gnd: b.gnd, rsw: b.rsw, gat: b.gat }), g = doc.gnd;
		const nomeDe = i => barra(g.textures[i]).toLowerCase(), some = i => r.faltaChao.has(nomeDe(i)), sai = i => r.sobra.has(nomeDe(i)) || (textura === 'chao' && some(i));
		let trocadas = 0, tirados = 0, mudou = false;
		if (r.sobra.size || (textura === 'chao' && r.faltaChao.size)) {
			const uso = new Map();
			for (const i of g.up) if (i >= 0) { const t = g.tiles[i].texture; if (!some(t)) uso.set(t, (uso.get(t) || 0) + 1); }
			const melhor = [...uso].sort((a, c) => c[1] - a[1])[0]?.[0];
			if (melhor !== undefined) g.textures.forEach((_, i) => {
				if (!sai(i)) return;
				if (some(i)) trocadas++;
				g.textures[i] = g.textures[melhor]; if (g.textureFields) g.textureFields[i] = null; mudou = true;
			});
		}
		if (modelo === 'tirar' && r.faltaModelo.size) {
			const antes = doc.rsw.objects.length;
			doc.rsw.objects = doc.rsw.objects.filter(o => o.type !== 1 || !r.faltaModelo.has(barra(o.file).toLowerCase()));
			tirados = antes - doc.rsw.objects.length;
		}
		renameMap(doc, nome);
		const f = mapFiles(doc), files = Object.fromEntries(Object.entries(f).map(([k, v]) => [`data/${k}`, Buffer.from(v)]));
		if (!mudou) files[`data/${nome}.gnd`] = b.gnd;   // o que não mudou vai byte a byte
		files[`data/${nome}.gat`] = b.gat;
		return { files, doc, trocadas, tirados };
	}

	/** Tudo o que um mapa conferido leva: { r, m: { files, ... }, proprios: rel -> Buffer }. Serve para importar e para só ver. */
	async function prepara(p, q) {
		const r = p.mapas.get(String(q.chave)), m = monta(r, q), proprios = {};
		for (const [rel, e] of r.proprios) proprios[rel] = e.le();
		for (const rel of r.out.iguais) if (nativos.recurso(rel)?.mapas.join() === q.nome) proprios[rel] = p.acha(rel).le();   // só este mapa usa: pode atualizar
		m.files[`data/texture/ui/map/${q.nome}.bmp`] = m.trocadas && r.out.minimapa !== 'pacote' ? Buffer.from(encodeBmp(await desenha(p, m.doc))) : r.bmp;
		return { r, m, proprios };
	}

	/** Só ver (#1391): o mapa fica na memória (os 4 últimos), nada vai para o projeto nem para o jogo. O id é sorteado porque o navegador guarda os arquivos. */
	const vistas = new Map();
	async function ver(p, { chave: qual, textura, modelo }) {
		const r = p.mapas?.get(String(qual));
		if (!r || r.out.erro) throw new Error('Este mapa não pode ser aberto.');
		const nome = sugere(r.out.mapa, () => false), { m, proprios } = await prepara(p, { chave: qual, nome, textura, modelo }), arquivos = new Map();
		for (const [rel, b] of Object.entries(proprios)) arquivos.set(chave(rel), b);
		for (const [rel, b] of Object.entries(m.files)) arquivos.set(chave(rel.replace(/^data\//, '')), b);
		const v = crypto.randomBytes(6).toString('hex');
		vistas.set(v, arquivos);
		for (const velha of [...vistas.keys()].slice(0, -4)) vistas.delete(velha);
		log(`importar mapa: ${nome} de ${p.nome} aberto só para ver`);
		return { id: v, map: nome };
	}

	const pacote = nome => ({ id: String(++seq), dir: fs.mkdtempSync(path.join(os.tmpdir(), 'ragnarok-importar-')), nome: String(nome || 'pacote').slice(0, 120), arquivos: [] });
	/** Pacote de outro programa, só para ver: não toca no que está aberto na página Importar mapa. Abre o primeiro mapa que servir. */
	async function verPacote(nome, corpo) {
		if (!corpo.length) throw new Error('O pacote chegou vazio.');
		const p = pacote(nome), arquivo = path.join(p.dir, 'arquivo-0');
		try {
			p.arquivos.push({ nome: p.nome, arquivo });
			fs.writeFileSync(arquivo, corpo);
			const { mapas: l } = await le(p), m = l.find(x => !x.erro);
			if (!m) throw new Error(`O mapa ${l[0].mapa} não pode ser aberto: ${l[0].erro}.`);
			return await ver(p, { chave: m.chave });
		} finally { try { fs.rmSync(p.dir, { recursive: true, force: true }); } catch { /* arquivo em uso: a limpeza do próximo início cuida */ } }
	}

	async function importa({ id, mapas: pedidos = [] }) {
		const p = pega(id);
		if (!p.mapas) throw new Error('Confira o pacote antes de importar.');
		if (!pedidos.length) throw new Error('Marque pelo menos um mapa.');
		const nomes = new Set();
		for (const q of pedidos) {
			const r = p.mapas.get(String(q.chave));
			if (!r || r.out.erro) throw new Error(`O mapa ${r ? r.out.mapa : q.chave} não pode ser importado.`);
			if (!NOME_MAPA.test(q.nome || '')) throw new Error(`"${q.nome}" não serve como nome: até 11 letras minúsculas, números, _ ou -.`);
			if (nomes.has(q.nome)) throw new Error(`Dois mapas com o nome ${q.nome}.`);
			nomes.add(q.nome);
		}
		const feitos = [];
		for (const q of pedidos) {
			const { m, proprios, r } = await prepara(p, q);
			const s = await nativos.importa(q.nome, m.files, proprios, { titulo: String(q.titulo || '').trim().slice(0, 40) || q.nome, origem: `importado de ${p.nome}` });
			feitos.push({ nome: q.nome, substituiu: s.substituiu, copia: s.copia, proprios: Object.keys(proprios).length, trocadas: m.trocadas, tirados: m.tirados });
		}
		log(`importar mapa: ${feitos.map(f => f.nome).join(', ')} de ${p.nome}`);
		return { mapas: feitos };
	}

	/** A miniatura e a ficha de um mapa na pasta dele. */
	function ficha(map, pasta) {
		let f = {}, imagem = '';
		try { f = JSON.parse(fs.readFileSync(path.join(pasta, 'mapa.json'), 'utf8')); } catch { /* sem ficha */ }
		try {
			const img = decodeImage(new Uint8Array(fs.readFileSync(path.join(pasta, `data/texture/ui/map/${map}.bmp`))), 'mini.bmp'), k = 148 / Math.max(img.width, img.height);
			imagem = `data:image/png;base64,${Buffer.from(encodePng(k < 1 ? resizeImage(img, Math.round(img.width * k), Math.round(img.height * k)) : img)).toString('base64')}`;
		} catch { /* sem minimapa */ }
		return { map, titulo: f.titulo || map, origem: f.origem || '', imagem };
	}
	/** 'jogo' = é o que o jogo mostra agora; 'reiniciar' = instalado, falta Desligar e Ligar; 'instalar' = só no projeto. */
	async function situacao(map) {
		let igual = true;
		for (const ext of ['gnd', 'rsw', 'gat']) if (igual) { const b = await doCliente(`data/${map}.${ext}`), n = nativos.recurso(`${map}.${ext}`); igual = !!(b && n && b.equals(n.bytes)); }
		return igual ? 'jogo' : nativos.versoes(map).noJogo ? 'reiniciar' : 'instalar';
	}
	async function meus() {
		const lista = nativos.lista().map(x => x.maps[0]).sort(), out = lista.map(map => ({ ...ficha(map, nativos.raiz(map)), fixo: FIXOS[map] || '' }));
		await cada(out, async m => { m.situacao = await situacao(m.map); });
		return { mapas: out, removidos: nativos.removidos().map(r => ({ ...ficha(r.map, r.pasta), id: r.id, em: r.em, ocupado: lista.includes(r.map) })) };
	}

	return {
		/** Um arquivo de um mapa aberto só para ver: Buffer, null (não é dele: vale o do jogo) ou undefined (a visualização não existe mais). */
		vista(v, rel) { const a = vistas.get(v); return a && (a.get(chave(rel.replace(/^data\//i, ''))) || null); },
		async handle(rota, query, corpo) {
			if (rota === 'novo') {
				larga();
				const { nome } = JSON.parse(corpo.toString('utf8') || '{}');
				atual = pacote(nome);
				return { id: atual.id };
			}
			if (rota === 'arquivo') {
				const p = pega(query.get('id')), arquivo = path.join(p.dir, `arquivo-${p.arquivos.length}`);   // o nome do pacote nunca vira caminho
				p.arquivos.push({ nome: query.get('nome') || 'arquivo', arquivo });
				fs.writeFileSync(arquivo, corpo);
				return { ok: true };
			}
			if (rota === 'ver-pacote') return verPacote(query.get('nome'), corpo);
			const b = JSON.parse(corpo.toString('utf8') || '{}');
			if (rota === 'ler') return le(pega(b.id));
			if (rota === 'ver') return ver(pega(b.id), b);
			if (rota === 'importar') return importa(b);
			if (rota === 'instalar') return nativos.instala(b.mapas);
			if (rota === 'meus') return meus();
			if (rota === 'remover') return nativos.remove(String(b.map || ''));
			if (rota === 'trazer') return nativos.traz(String(b.id || ''));
			return null;
		},
	};
}
