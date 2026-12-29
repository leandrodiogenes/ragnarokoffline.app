// Mapas do jogo (nativos) no editor (#1053). Nosso, fora do projeto original: com `serve --nativos <patches/mapas>`, salvar muda o
// próprio mapa do jogo em vez de criar um mod.
//
//   <nativos>/<mapa>/mapa.json              nome e título (o que o instalador do servidor lê)
//   <nativos>/<mapa>/data/...               o mapa de agora (.gat, .gnd, .rsw e o minimapa)
//   <nativos>/<mapa>/original/...           como era antes do primeiro salvar: nunca é trocado nem apagado por aqui
//   <nativos>/<mapa>/editor/...             NPC, portal, spawn, céu e música feitos no editor: guardados, ainda sem efeito no jogo
//   <copias>/<mapa>/<AAAAMMDD-HHMMSS>/...   as versões anteriores (as MAX_COPIAS mais novas)
//   <copias>/<mapa>/instalado.json          a versão que está no jogo
//   <copias>/removidos-do-jogo/<mapa>-<AAAAMMDD-HHMMSS>/{mapa,versoes}/   mapa removido (#1054): inteiro, para poder voltar
//   <nativos>/removidos.json                os nomes removidos, para o apply-mapas-server.py tirar da imagem do servidor
//
// No editor o "projeto" de um mapa do jogo chama-se jogo:<mapa> (os dois-pontos não cabem em nome de mod).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';

export const PREFIXO = 'jogo:';
export const NOME_MAPA = /^[a-z0-9_-]{1,11}$/;
const MAPA = NOME_MAPA;
const MAX_COPIAS = 30;
/** Mapas que outras partes do jogo usam pelo nome: podem ser editados e trocados, nunca removidos. */
export const FIXOS = { arpg_hub: 'a cidade ARPG Hub e o Campo de Treino usam', cell_game: 'a Arena de MVPs das Caçadas usa', hw_town: 'o evento de Halloween usa', demonspace: 'a dungeon Ashen Throne usa',
	dg_frost: 'a dungeon Frozen Requiem usa', dg_clock: 'a dungeon Clockwork Verdict usa', dg_twins: 'a dungeon Dawn and Dusk usa',
	dg_grove: 'a dungeon Heart of the Grove usa', dg_chess: 'a dungeon Bone Gambit usa', dg_core: 'a dungeon The Drowned Core usa',
	dg_lantern: 'a dungeon The Last Lantern usa', dg_nine: 'a dungeon Nine Masks usa', dg_vein: 'a dungeon The Hollow Vein usa', dg_storm: 'a dungeon Vigil of Storms usa', dg_stage: 'a dungeon The Final Act usa',
	dg_star: 'a dungeon Edge of the Fallen Star usa', dg_sand: 'a dungeon The Unspent Hour usa', dg_ember: 'a dungeon The Ember Front usa', dg_ferry: 'a dungeon The Ferryman\'s Toll usa', dg_prism: 'a dungeon The Fourfold Crown usa' };

/** O mapa de um projeto jogo:<mapa>, ou null se é um mod. */
export function mapaDe(mod) {
	if (!String(mod || '').startsWith(PREFIXO)) return null;
	const map = mod.slice(PREFIXO.length);
	if (!MAPA.test(map)) throw new Error(`"${map}" não serve como nome de mapa: até 11 letras minúsculas, números, _ e -.`);
	return map;
}

const arquivos = map => [`${map}.gat`, `${map}.gnd`, `${map}.rsw`, `texture/ui/map/${map}.bmp`];
const existe = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };

/**
 * @param {object} o
 *   dir                      patches/mapas do projeto
 *   copias                   onde ficam as versões anteriores
 *   doCliente(rel)           -> Promise<Buffer|null>, o arquivo que o jogo usa hoje (para guardar o original de um mapa oficial)
 *   comandos(map)            -> [[exe, args]...], os passos que instalam no jogo (passo repetido entre mapas roda uma vez só)
 *   comandosRemover(map, pasta)  -> [[exe, args]...], os passos que tiram do jogo (pasta: o mapa removido)
 *   quemEsta(map)            -> Promise<[nome]>, personagens que estão ou salvaram no mapa
 *   oficial(map)             -> bool, o mapa existe no jogo sem nós
 *   log(text), agora()       (agora: só para teste)
 */
export function createNativos({ dir, copias, doCliente = async () => null, comandos = () => [], comandosRemover = () => [], quemEsta = async () => [], oficial = () => false, log = () => {}, agora = () => new Date() }) {
	const raiz = map => path.join(dir, map);
	const dados = map => path.join(raiz(map), 'data');
	const original = map => path.join(raiz(map), 'original');
	const pastaCopias = map => path.join(copias, map);
	const temMapa = map => existe(path.join(dados(map), `${map}.gnd`));
	let instalando = false;
	const pastaRemovidos = path.join(copias, 'removidos-do-jogo'), listaRemovidos = path.join(dir, 'removidos.json');
	const REMOVIDO = /^([a-z0-9_-]{1,11})-(\d{8}-\d{6})$/;
	function nomesRemovidos() { try { return JSON.parse(fs.readFileSync(listaRemovidos, 'utf8')); } catch { return []; } }
	const gravaRemovidos = nomes => (nomes.length ? grava(listaRemovidos, Buffer.from(`${JSON.stringify([...new Set(nomes)].sort())}\n`)) : fs.rmSync(listaRemovidos, { force: true }));
	/** Move uma pasta, se ela existir. */
	function move(de, para) { if (!fs.existsSync(de)) return; fs.mkdirSync(path.dirname(para), { recursive: true }); fs.renameSync(de, para); }
	/** O carimbo AAAAMMDD-HHMMSS de agora. */
	function carimbo() {
		const d = agora(), dd = n => String(n).padStart(2, '0');
		return `${d.getFullYear()}${dd(d.getMonth() + 1)}${dd(d.getDate())}-${dd(d.getHours())}${dd(d.getMinutes())}${dd(d.getSeconds())}`;
	}
	/** Uma instalação ou remoção por vez. */
	async function soUma(fn) {
		if (instalando) throw new Error('Já tem uma instalação em andamento. Espere ela terminar.');
		instalando = true;
		try { return await fn(); } finally { instalando = false; }
	}
	/** Roda os passos em ordem; passo repetido roda uma vez só. */
	async function roda(passos, oque) {
		for (const [exe, args] of new Map(passos.map(c => [JSON.stringify(c), c])).values()) {
			await new Promise((ok, falha) => execFile(exe, args, { timeout: 600000, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (e, out, err) => {
				log(`mapas do jogo: ${path.basename(args.find(a => /\.py$/.test(a)) || exe)}: ${e ? 'falhou' : 'ok'}`);
				if (e) falha(new Error(`${oque} falhou: ${(String(err).trim() || String(out).trim() || e.message).split('\n').pop().slice(0, 300)}`)); else ok();
			}));
		}
	}

	function grava(file, bytes) {
		fs.mkdirSync(path.dirname(file), { recursive: true });
		const tmp = `${file}.tmp-${process.pid}`;
		fs.writeFileSync(tmp, bytes);
		fs.renameSync(tmp, file);
	}
	function copia(de, para, map) {
		for (const rel of arquivos(map)) if (existe(path.join(de, rel))) grava(path.join(para, rel), fs.readFileSync(path.join(de, rel)));
	}
	/** Impressão do terreno (.gat, .gnd, .rsw); o minimapa é desenhado de novo a cada salvar e não conta. "" = não há mapa. */
	function marca(pasta, map) {
		const h = crypto.createHash('sha256');
		for (const rel of arquivos(map).slice(0, 3)) {
			if (!existe(path.join(pasta, rel))) return '';
			h.update(fs.readFileSync(path.join(pasta, rel))).update('\0');
		}
		return h.digest('hex');
	}
	function ids(map) {
		try { return fs.readdirSync(pastaCopias(map)).filter(n => /^\d{8}-\d{6}(-\d+)?$/.test(n)).sort().reverse(); } catch { return []; }
	}
	/** Guarda a versão de agora, se ela ainda não estiver guardada (na original ou na cópia mais nova). */
	function guardaAtual(map) {
		const m = marca(dados(map), map);
		if (!m || m === marca(original(map), map)) return null;
		const [ultima] = ids(map);
		if (ultima && marca(path.join(pastaCopias(map), ultima), map) === m) return null;
		const base = carimbo();
		let id = base;
		for (let i = 2; fs.existsSync(path.join(pastaCopias(map), id)); i++) id = `${base}-${i}`;
		copia(dados(map), path.join(pastaCopias(map), id), map);
		for (const velha of ids(map).slice(MAX_COPIAS)) fs.rmSync(path.join(pastaCopias(map), velha), { recursive: true, force: true });
		return id;
	}
	/** A original existe antes de qualquer mudança: a do projeto, ou a do client quando é um mapa oficial. */
	async function guardaOriginal(map) {
		if (marca(original(map), map)) return;
		if (temMapa(map)) { copia(dados(map), original(map), map); return; }
		if (nomesRemovidos().includes(map) && !oficial(map)) return;   // removido há pouco: o jogo ainda mostra o antigo até reiniciar
		const achados = [];
		for (const rel of arquivos(map)) {
			const bytes = await doCliente(`data/${rel}`);
			if (bytes) achados.push([rel, bytes]);
		}
		if (achados.filter(([rel]) => !rel.endsWith('.bmp')).length === 3) for (const [rel, bytes] of achados) grava(path.join(original(map), rel), bytes);
	}

	return {
		raiz, temMapa,
		editor: map => path.join(raiz(map), 'editor'),
		lista() {
			let nomes = [];
			try { nomes = fs.readdirSync(dir).filter(n => MAPA.test(n) && temMapa(n)); } catch { /* pasta ainda vazia */ }
			return nomes.map(map => {
				let titulo = '';
				try { titulo = JSON.parse(fs.readFileSync(path.join(raiz(map), 'mapa.json'), 'utf8')).titulo || ''; } catch { /* sem mapa.json */ }
				return { mod: PREFIXO + map, maps: [map], description: titulo, version: '' };
			});
		},
		/** `files`: caminho -> Buffer. Terreno e minimapa vão para o mapa; o resto fica guardado em editor/. */
		async salva(map, files, { titulo = '' } = {}) {
			const doMapa = new Map(arquivos(map).map(rel => [`data/${rel}`, rel]));
			const terreno = Object.entries(files).filter(([rel]) => doMapa.has(rel));
			for (const ext of ['gat', 'gnd', 'rsw']) if (!terreno.some(([rel]) => rel === `data/${map}.${ext}`)) throw new Error(`Faltou o ${map}.${ext}: nada foi salvo.`);
			await guardaOriginal(map);
			const copiaFeita = guardaAtual(map);
			for (const [rel, bytes] of terreno) grava(path.join(dados(map), doMapa.get(rel)), bytes);
			if (!marca(original(map), map)) copia(dados(map), original(map), map);   // mapa novo: o primeiro salvar é a original
			if (!existe(path.join(raiz(map), 'mapa.json'))) grava(path.join(raiz(map), 'mapa.json'), Buffer.from(`${JSON.stringify({ nome: map, titulo: titulo || map }, null, 2)}\n`));
			const extras = [];
			for (const [rel, bytes] of Object.entries(files)) {
				if (doMapa.has(rel)) continue;
				if (rel === 'mod.json') {   // só interessa se houver céu, clima ou música deste mapa
					const look = JSON.parse(bytes.toString('utf8')).maps?.[map];
					if (!(look && Object.keys(look).length) && !existe(path.join(raiz(map), 'editor/mod.json'))) continue;
				}
				// roteiro só com comentários (o editor sempre escreve o bloco dele): nada para guardar
				if (/\.txt$/.test(rel) && !existe(path.join(raiz(map), 'editor', rel)) && !bytes.toString('utf8').split('\n').some(l => l.trim() && !l.trim().startsWith('//'))) continue;
				grava(path.join(raiz(map), 'editor', rel), bytes);
				extras.push(rel);
			}
			log(`mapas do jogo: ${map} salvo${copiaFeita ? `; versão anterior em ${copiaFeita}` : ''}`);
			return { dir: raiz(map), written: terreno.map(([rel]) => rel).concat(extras), copia: copiaFeita, extras };
		},
		/** Um arquivo próprio (texture/, model/, wav/) já trazido por algum mapa do jogo: { bytes, mapas: [quem tem] }, ou null. */
		recurso(rel) {
			const mapas = this.lista().map(p => p.maps[0]).filter(map => existe(path.join(dados(map), rel)));
			return mapas.length ? { bytes: fs.readFileSync(path.join(dados(mapas[0]), rel)), mapas } : null;
		},
		/** Mapa importado (#1054): salva como qualquer outro (nome novo: a importada é a Original) e leva junto os arquivos próprios dele. */
		async importa(map, files, proprios, { titulo = '', origem = '' } = {}) {
			if (!MAPA.test(map)) throw new Error(`"${map}" não serve como nome de mapa.`);
			const substituiu = temMapa(map), destinos = Object.entries(proprios).map(([rel, bytes]) => [path.resolve(dados(map), rel), bytes]);
			if (destinos.some(([f]) => !f.startsWith(path.resolve(dados(map)) + path.sep))) throw new Error('O pacote tem um arquivo com caminho inválido: nada foi salvo.');
			for (const [f, bytes] of destinos) grava(f, bytes);   // antes do terreno: o mapa nunca aponta para arquivo que ainda não chegou
			const r = await this.salva(map, files, { titulo });
			const ficha = path.join(raiz(map), 'mapa.json');
			grava(ficha, Buffer.from(`${JSON.stringify({ ...JSON.parse(fs.readFileSync(ficha, 'utf8')), nome: map, titulo: titulo || map, origem }, null, 2)}\n`));
			return { ...r, substituiu };
		},
		/** A original primeiro, depois as cópias da mais nova para a mais velha. `atual` = é igual ao mapa de agora. */
		versoes(map) {
			const agoraM = marca(dados(map), map);
			let noJogo = '';
			try { noJogo = JSON.parse(fs.readFileSync(path.join(pastaCopias(map), 'instalado.json'), 'utf8')).marca; } catch { /* nunca instalado por aqui */ }
			const item = (id, pasta) => {
				const m = marca(pasta, map);
				return m ? [{ id, original: id === 'original', em: fs.statSync(path.join(pasta, `${map}.gnd`)).mtimeMs, atual: m === agoraM, noJogo: m === noJogo }] : [];
			};
			return { map, existe: !!agoraM, noJogo: !!agoraM && agoraM === noJogo, em: agoraM ? fs.statSync(path.join(dados(map), `${map}.gnd`)).mtimeMs : 0, instalado: !!noJogo,
				versoes: [...item('original', original(map)), ...ids(map).flatMap(id => item(id, path.join(pastaCopias(map), id)))] };
		},
		/** Troca o mapa de agora pela versão pedida; a de agora fica guardada antes. */
		volta(map, id) {
			const pasta = id === 'original' ? original(map) : ids(map).includes(id) ? path.join(pastaCopias(map), id) : null;
			if (!pasta || !marca(pasta, map)) throw new Error('Essa versão não existe mais.');
			const nova = new Map(arquivos(map).filter(rel => existe(path.join(pasta, rel))).map(rel => [rel, fs.readFileSync(path.join(pasta, rel))]));
			const copiaFeita = guardaAtual(map);   // lida antes: guardar pode tirar a cópia mais velha
			for (const [rel, bytes] of nova) grava(path.join(dados(map), rel), bytes);
			log(`mapas do jogo: ${map} voltou para ${id}`);
			return { map, id, copia: copiaFeita };
		},
		/** Um mapa ou uma lista. */
		async instala(pedido) {
			const mapas = [pedido].flat();
			if (!mapas.length || mapas.some(map => !MAPA.test(map) || !temMapa(map))) throw new Error('Salve o mapa antes de instalar.');
			return soUma(async () => {
				const marcas = mapas.map(map => marca(dados(map), map));
				await roda(mapas.flatMap(map => comandos(map)), 'A instalação');
				mapas.forEach((map, i) => grava(path.join(pastaCopias(map), 'instalado.json'), Buffer.from(JSON.stringify({ marca: marcas[i], em: agora().toISOString() }))));
				return { map: mapas[0], mapas, message: `${mapas.join(', ')} ${mapas.length > 1 ? 'instalados' : 'instalado'}. Para valer: Desligar e Ligar o servidor no launcher e abrir o jogo de novo.` };
			});
		},
		/** Tira o mapa do jogo. Nada é apagado: o mapa, a Original e as versões vão para removidos-do-jogo. Falhou um passo, volta tudo. */
		async remove(map) {
			if (!MAPA.test(map) || !temMapa(map)) throw new Error('Este mapa não está mais na lista.');
			if (FIXOS[map]) throw new Error(`${map} não pode ser removido: ${FIXOS[map]} este mapa.`);
			return soUma(async () => {
				if (!oficial(map)) {
					let gente;
					try { gente = await quemEsta(map); } catch (e) { log(`mapas do jogo: ${e.message}`); throw new Error('Não consegui conferir se há personagem neste mapa. Ligue o servidor no launcher e tente de novo.'); }
					if (gente.length) throw new Error(`Há personagem neste mapa ou com o ponto de retorno nele: ${gente.slice(0, 8).join(', ')}${gente.length > 8 ? ` e mais ${gente.length - 8}` : ''}. Leve para uma cidade, salve lá e tente de novo.`);
				}
				const id = `${map}-${carimbo()}`, pasta = path.join(pastaRemovidos, id), antes = nomesRemovidos();
				const desfaz = () => { move(path.join(pasta, 'mapa'), raiz(map)); move(path.join(pasta, 'versoes'), pastaCopias(map)); fs.rmSync(pasta, { recursive: true, force: true }); gravaRemovidos(antes); };
				if (fs.existsSync(pasta)) throw new Error('Espere um segundo e tente de novo.');
				try {
					move(raiz(map), path.join(pasta, 'mapa'));
					move(pastaCopias(map), path.join(pasta, 'versoes'));
					gravaRemovidos([...antes, map]);
					await roda(comandosRemover(map, path.join(pasta, 'mapa')), 'A remoção');
				} catch (e) {
					desfaz();
					fs.rmSync(path.join(pastaCopias(map), 'instalado.json'), { force: true });   // um passo pode ter dado certo: precisa instalar de novo
					throw new Error(/falhou/.test(e.message) ? e.message : 'O Windows não deixou mover a pasta do mapa. Feche o que estiver usando ela e tente de novo.');
				}
				log(`mapas do jogo: ${map} removido (${id})`);
				return { map, id, oficial: oficial(map) };
			});
		},
		/** Os mapas removidos, do mais novo para o mais velho; `pasta` tem o mapa inteiro. */
		removidos() {
			let nomes = [];
			try { nomes = fs.readdirSync(pastaRemovidos).filter(n => REMOVIDO.test(n) && existe(path.join(pastaRemovidos, n, 'mapa', 'mapa.json'))); } catch { /* nenhum */ }
			return nomes.map(id => { const [, map, em] = REMOVIDO.exec(id); return { id, map, em, pasta: path.join(pastaRemovidos, id, 'mapa') }; }).sort((x, y) => y.em.localeCompare(x.em));
		},
		/** O mapa removido volta para o projeto; instalar é outro passo. */
		traz(id) {
			const r = this.removidos().find(x => x.id === id);
			if (!r) throw new Error('Este mapa não está mais nos removidos.');
			if (fs.existsSync(raiz(r.map))) throw new Error(`Já existe um mapa do jogo chamado ${r.map}. Remova ele primeiro.`);
			if (instalando) throw new Error('Já tem uma instalação em andamento. Espere ela terminar.');
			move(path.join(pastaRemovidos, id, 'mapa'), raiz(r.map));
			if (!fs.existsSync(pastaCopias(r.map))) move(path.join(pastaRemovidos, id, 'versoes'), pastaCopias(r.map));
			fs.rmSync(path.join(pastaCopias(r.map), 'instalado.json'), { force: true });
			if (!fs.existsSync(path.join(pastaRemovidos, id, 'versoes'))) fs.rmSync(path.join(pastaRemovidos, id), { recursive: true, force: true });   // versões que não couberam ficam lá
			gravaRemovidos(nomesRemovidos().filter(n => n !== r.map));
			return { map: r.map };
		},
		/** O jogo ainda mostra este arquivo, ou este mapa, só porque ele era de um mapa removido? */
		sobrou(rel) { return !this.recurso(rel) && this.removidos().some(r => existe(path.join(r.pasta, 'data', rel))); },
		saiu(map) { return nomesRemovidos().includes(map) && !temMapa(map) && !oficial(map); },
	};
}
