/**
 * UI/Components/BancoWindow/BancoOnde.js — pôr um item num lugar do servidor e tirar de onde ele está (#1854, #1865). Só GM. Sem tela: o menu e a janela Incluir usam daqui.
 *
 *   const onde = montar({ info, nome, toast, pergunta, feito, mem, grava, abrir });  // abrir(ids, destino) = a janela Incluir; pergunta = winConfirm da janela
 *   await onde.le()                          // em que lugares nossos cada item está; barato quando nada mudou
 *   await onde.inclui(k, op, ids, sair)      // põe, tira da loja de cash os `sair`, avisa e oferece Desfazer -> true se gravou
 *   await onde.tira(lugares, ids)            // tira dos lugares, avisa e oferece Desfazer
 *   onde.menu(ids, { toast, pergunta })      // "Origem do item ▸ Adicionar em ▸ | Remover de ▸" no menu de todo item do jogo (#1865). O segundo argumento é onde avisar e
 *                                            // perguntar quando o item não está no Banco. Os dados só são lidos quando o submenu abre.
 *
 * Destino novo = uma entrada em DESTINOS, um caso em `poe` e, se der para tirar, um lugar em `lugares` e um caso em `tiraDe` (que devolve como desfazer).
 */
import CaixasApi from 'UI/Components/CaixasWindow/CaixasApi.js';
import { NOSSAS } from 'UI/Components/DungeonWindow/DungeonNossas.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import Banco from './Banco.js';

export const fmt = n => Number(n || 0).toLocaleString('pt-BR');
export const conta = (n, um, varios) => `${fmt(n)} ${n === 1 ? um : varios}`;
const PECA = new Set(['weapon', 'armor']), CABECA = ['Head_Top', 'Head_Mid', 'Head_Low', 'Garment'];
export const efeito = (id, i) => i.type === 'card' && !!ItemMeta.hatEffect(id);
export const visual = (id, i) => i.cost || efeito(id, i);
export const peca = (id, i) => PECA.has(i.type) && !i.cost;
/** k, nome, uma linha, o que aceita (i = info da janela) e o porquê quando não aceita. `um` = só com um item. */
export const DESTINOS = [
	{ k: 'fer', t: 'Ferreiro', s: 'O jogador faz a peça com lingotes', ok: peca, no: 'só armas, armaduras e acessórios' },
	{ k: 'tec', t: 'Tecelão', s: 'O jogador faz o visual com tecidos', ok: (id, i) => visual(id, i) || (i.type === 'armor' && CABECA.some(l => i.locs.has(l))), no: 'só o que aparece no personagem' },
	{ k: 'dun', t: 'Baú de dungeon', s: 'Sai ao vencer uma das nossas', ok: (id, i) => peca(id, i) || i.cost || (i.type === 'card' && !efeito(id, i)), no: 'só equipamento, costume ou carta' },
	{ k: 'box', t: 'Caixa', s: 'Relicário, Arsenal, Baús T1 a T6 e outras', ok: () => true },
	{ k: 'mob', t: 'Monstro', s: 'Abre o Editor de itens, em Onde cai', ok: () => true, um: true },
	{ k: 'npc', t: 'Loja de um NPC', s: 'Abre o Editor de NPCs', ok: () => true },
	{ k: 'new', t: 'Caixa nova', s: 'Abre o Editor de itens para criar', ok: () => true },
	{ k: 'cash', t: 'Loja de cash', s: 'Comprado com pontos', ok: () => true },
];
export const FAIXAS = [['1', 'Médio', 'Lingotes comuns: horas de jogo.'], ['2', 'Forte', 'Lingotes mais difíceis: dias de jogo.'], ['3', 'Apelão', 'Pede também o raro do Pesadelo.']];
export const RAROS = [['0', 'Comum', 'Pede um dos três tecidos.'], ['1', 'Raro', 'Pede os três tecidos.'], ['2', 'Lendário', 'Pede o Eclipse Brocade, da Dawn and Dusk.']];
export const nomeDung = id => NOSSAS.find(n => n.id === Number(id))?.n || `Dungeon ${id}`;
/** Em que lista do baú o item cai: peça, carta ou visual. */
export const listaDe = i => (i.cost ? 'vis' : i.type === 'card' ? 'ca' : 'eq');
const nomeCaixa = k => CaixasApi.boxes().find(b => b.k === String(k))?.t || `Caixa ${k}`;
const lotes = (l, n = 400) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, (i + 1) * n).join(','));
const lerBaus = () => Banco.ask('pcfg', 20000, 'dungui');
function gravaBau(id, b) {
	if ([...b.eq, ...b.ca, b.vis].some(t => t.length > 40)) throw Error('Cada lista do baú aceita até 40 itens.');
	return Banco.ask(`pcfgset it_${id}=eq0=${b.eq[0]};eq1=${b.eq[1]};eq2=${b.eq[2]};ca0=${b.ca[0]};ca1=${b.ca[1]};vis=${b.vis};raro=${b.raro || ''}`, 20000, 'dungui');
}
/** As listas do baú, com nome: para tirar de todas em que o item está e devolver às mesmas. */
const listas = b => [...b.eq, ...b.ca, b.vis];
const MAX_VOLTA = 60;   // acima disto não leio o peso de cada um: sem Desfazer, com pergunta antes

export function montar({ info, nome, feito, mem, grava, abrir, ...aqui }) {   // aqui = { toast, pergunta } da janela do Banco
	let dados = null, lendo = null, sujo = false, ocupado = false;

	/** Lê o que está no Ferreiro, no Tecelão, nas caixas e nos baús. */
	function le() {
		if (!Banco.isGM()) return Promise.resolve();
		if (lendo) return lendo;
		if (dados && !sujo && dados.v === Banco.data?.v) return Promise.resolve();
		sujo = false;
		const v = Banco.data?.v, nada = () => null;
		return lendo = Promise.all([
			CaixasApi.load().then(() => CaixasApi.origins()).catch(nada), Banco.ask('catalogo', 20000, 'ferui').catch(nada), Banco.ask('catalogo', 20000, 'tecui').catch(nada), lerBaus().catch(nada),
		]).then(([cx, f, t, b]) => { dados = { v, cx, fer: f && new Map(f.i.map(r => [r[0], r])), tec: t && new Map(t.i.map(r => [r[0], r])), baus: b }; })
			.finally(() => { lendo = null; if (sujo) le(); });
	}
	/** Tudo o que o menu precisa, sem a janela do Banco aberta. */
	async function prepara() { await Banco.load(); await Banco.loadBoxes().catch(() => {}); await le(); }
	const pronto = () => !!dados && !sujo && !lendo && dados.v === Banco.data?.v && Banco.boxesReady();
	const mudou = () => { sujo = true; CaixasApi.changed('banco'); };
	/** Os lugares de um item: [{ k: 'fer' | 'tec' | 'box' | 'dun' | 'cash', a: caixa ou dungeon, t: nome }]. */
	function lugares(id) {
		const out = [], d = dados;
		if (d?.fer?.has(id)) out.push({ k: 'fer', a: '', t: 'Ferreiro' });
		if (d?.tec?.has(id)) out.push({ k: 'tec', a: '', t: 'Tecelão' });
		for (const b of d?.cx?.own(id) || []) out.push({ k: 'box', a: b, t: nomeCaixa(b) });
		for (const [q, b] of Object.entries(d?.baus?.it || {})) if (listas(b).some(l => l.includes(id))) out.push({ k: 'dun', a: q, t: `Baú: ${nomeDung(q)}` });
		if (Banco.vendido(id)) out.push({ k: 'cash', a: '', t: 'Loja de cash e pacotes dela' });
		return out;
	}
	const esta = (id, k, a = '') => lugares(id).some(l => l.k === k && (k === 'fer' || k === 'tec' || l.a === String(a)));
	const noLugar = (k, op) => ({ fer: 'no Ferreiro', tec: 'no Tecelão', dun: `no baú de ${nomeDung(op.dung)}`, box: `em ${nomeCaixa(op.box)}`, cash: 'na loja de cash' })[k];

	// ------------------------------------------------------------ pôr
	/** Grava no destino. Devolve quantos entraram. */
	async function poe(k, op, l) {
		let n = 0;
		if (k === 'fer') for (const x of lotes(l)) n += await Banco.ask(`incluir ${op.faixa} ${op.so ? 1 : 0} 0 - ${x}`, 30000, 'ferui');
		else if (k === 'tec') for (const x of lotes(l)) n += await Banco.ask(`incluir ${op.raro} ${x}`, 30000, 'tecui');
		else if (k === 'box') for (const x of lotes(l)) n += (await CaixasApi.call(`add ${op.box} ${x}`, 30000)).n || 0;
		else if (k === 'cash') for (const x of lotes(l)) n += (await CaixasApi.call(`aadd ${Number(op.preco.replace(/\D/g, '')) || 0} ${op.cat} ${x}`, 30000)).n || 0;
		else if (k === 'dun') {
			const r = await lerBaus(), b = r.it[op.dung], d = +op.dif;   // lido de novo: outro GM pode ter mudado
			for (const id of l) {
				const c = listaDe(info(id)), t = c === 'vis' ? b.vis : c === 'eq' ? b.eq[d] : d ? b.ca[d - 1] : null;
				if (t && !t.includes(id)) { t.push(id); n++; }
			}
			if (n) await gravaBau(op.dung, b);
		}
		return n;
	}
	async function inclui(k, op, l, sair = [], { toast, pergunta } = aqui) {
		if (ocupado || !l.length) return false;
		if (l.length > 100 && !await pergunta({ title: `Incluir ${fmt(l.length)} itens ${noLugar(k, op)}?`, text: k === 'box' ? 'Com tantos itens, a chance de cada um que já está na caixa cai bastante.' : 'Todos entram com as mesmas opções.', ok: 'Incluir' })) return false;
		ocupado = true;
		const lugar = noLugar(k, op), novos = dados && k !== 'cash' && k !== 'dun' ? l.filter(id => !esta(id, k, op.box)) : null;
		try {
			const n = await poe(k, op, l), t = [n ? `${conta(n, 'item incluído', 'itens incluídos')} ${lugar}` : `Já ${l.length === 1 ? 'estava' : 'estavam'} ${lugar}`];
			let ruim = false, saiu = 0;
			if (sair.length) try { const r = await CaixasApi.fora(sair); saiu = r.n; t.push(r.n === sair.length ? 'e fora da loja' : `${conta(r.n, 'saiu', 'saíram')} da loja`); ruim = r.nao.length > 0; if (ruim) t.push(`não consegui mudar ${conta(r.nao.length, 'pacote', 'pacotes')}`); }
				catch (e) { ruim = true; t.push(`mas não saiu da loja: ${e.message}`); }
			const volta = n && novos?.length === n && async function () {
				for (const x of lotes(novos)) await (k === 'box' ? CaixasApi.call(`del ${op.box} ${x}`, 30000) : Banco.ask(`tira ${x}`, 30000, k === 'fer' ? 'ferui' : 'tecui'));
				if (saiu) await CaixasApi.fora(sair, true);
			};
			mudou();
			toast(`${t.join(', ')}.`, ruim || (!n && !saiu) ? 'warn' : 'ok', desfazer(volta, toast));
			feito(l);
			return true;
		} catch (e) { mudou(); toast(e.message, 'bad'); return false; } finally { ocupado = false; }
	}
	const desfazer = (volta, toast) => (volta ? { label: 'Desfazer', run: async () => {
		try { await volta(); toast('Desfeito.'); } catch (e) { toast(`Não consegui desfazer: ${e.message}`, 'bad'); }
		mudou();
		feito([]);
	} } : null);

	// ------------------------------------------------------------ tirar
	/** Junta os ids que tinham os mesmos valores: um pedido por grupo ao desfazer. */
	const grupos = (l, chave) => { const g = new Map(); for (const id of l) { const c = chave(id); if (c === null) continue; if (!g.has(c)) g.set(c, []); g.get(c).push(id); } return [...g]; };
	/** Tira de um lugar. Devolve { n, volta }: `volta` põe de novo com os mesmos valores (faixa, peso, quantidade, desligado). */
	async function tiraDe({ k, a }, l) {
		if (k === 'cash') { const r = await CaixasApi.fora(l); if (r.nao.length && !r.n) throw Error(r.nao[0][1]); return { n: r.n, volta: () => CaixasApi.fora(l, true) }; }
		if (k === 'fer' || k === 'tec') {
			const cmd = k === 'fer' ? 'ferui' : 'tecui', linhas = new Map((await Banco.ask('catalogo', 20000, cmd)).i.map(r => [r[0], r]));
			let n = 0;
			for (const x of lotes(l)) n += await Banco.ask(`tira ${x}`, 30000, cmd);
			return { n, volta: async () => {
				for (const [c, ids] of grupos(l, id => (linhas.has(id) ? JSON.stringify(linhas.get(id).slice(1)) : null))) for (const x of lotes(ids)) {
					if (k === 'tec') { const [raro, on] = JSON.parse(c); await Banco.ask(`incluir ${raro} ${x}`, 30000, cmd); if (!on) await Banco.ask(`muda on 0 ${x}`, 30000, cmd); continue; }
					const [faixa, on, so, dung, grupo, dungq, nivel, ling, merc] = JSON.parse(c);
					await Banco.ask(`incluir ${faixa} ${so} ${dung} ${grupo || '-'} ${x}`, 30000, cmd);
					for (const [campo, v] of [['dungq', dungq], ['nivel', nivel], ['ling', ling], ['merc', merc]]) if (v) await Banco.ask(`muda ${campo} ${v} ${x}`, 30000, cmd);
					if (!on) await Banco.ask(`muda on 0 ${x}`, 30000, cmd);
				}
			} };
		}
		if (k === 'box') {
			const era = new Map();   // id -> peso, ligado, quantidade
			if (l.length <= MAX_VOLTA) for (const id of l) { const r = (await CaixasApi.call(`de ${id}`)).b?.find(x => x[0] === a); if (r) era.set(id, r.slice(1, 5).join(' ')); }
			let n = 0;
			for (const x of lotes(l)) n += (await CaixasApi.call(`del ${a} ${x}`, 30000)).n || 0;
			return { n, volta: era.size === l.length && (async () => {
				for (const [c, ids] of grupos(l, id => era.get(id))) {
					const [peso, on, lo, hi] = c.split(' ').map(Number), x = ids.join(',');
					await CaixasApi.call(`add ${a} ${x}`, 30000);
					await CaixasApi.call(`w ${a} ${peso} ${x}`, 30000);
					if (lo !== 1 || hi !== 1) await CaixasApi.call(`q ${a} ${lo} ${hi} ${x}`, 30000);
					if (!on) await CaixasApi.call(`on ${a} 0 ${x}`, 30000);
				}
			}) };
		}
		const b = (await lerBaus()).it[a], de = listas(b).map(t => t.filter(id => l.includes(id))), saem = new Set(de.flat());
		for (const t of listas(b)) t.splice(0, t.length, ...t.filter(id => !saem.has(id)));
		await gravaBau(a, b);
		return { n: saem.size, volta: async () => { const c = (await lerBaus()).it[a]; listas(c).forEach((t, i) => { for (const id of de[i]) if (!t.includes(id)) t.push(id); }); await gravaBau(a, c); } };
	}
	async function tira(lugs, ids, { toast, pergunta } = aqui) {
		if (ocupado) return;
		const muitos = ids.length > MAX_VOLTA, todos = lugs.length > 1, onde = todos ? `de ${lugs.length} lugares` : `de ${lugs[0].t}`, tinha = ids.filter(id => Banco.state(id) === 0);
		if (muitos && !await pergunta({ title: `Tirar ${fmt(ids.length)} itens ${onde}?`, text: lugs.some(x => x.k === 'box') ? 'Com tantos itens não dá para desfazer pelas caixas: o peso de cada um se perde.' : 'Eles deixam de sair de lá.', ok: 'Tirar' })) return;
		ocupado = true;
		const voltas = [], foi = new Set();
		let erro = '';
		try {
			for (const x of lugs) {
				const l = ids.filter(id => lugares(id).some(y => y.k === x.k && y.a === x.a));
				if (!l.length) continue;
				const r = await tiraDe(x, l);
				if (r.n) { l.forEach(id => foi.add(id)); voltas.push(r.volta); }
			}
		} catch (e) { erro = e.message; } finally { ocupado = false; }
		const volta = desfazer(voltas.length && voltas.every(Boolean) && (async () => { for (const v of voltas.reverse()) await v(); }), toast);
		const texto = foi.size ? `${foi.size === 1 ? nome([...foi][0]) : `${fmt(foi.size)} itens`} ${foi.size === 1 ? 'saiu' : 'saíram'} ${onde}` : 'Nada mudou';
		mudou();
		toast(erro ? `${foi.size ? `${texto}, mas: ` : ''}${erro}` : `${texto}.`, erro ? 'bad' : foi.size ? 'ok' : 'warn', volta);
		await feito([]);
		const sem = tinha.filter(id => Banco.state(id) > 0).length;
		if (foi.size && !erro && sem) toast(`${texto}. ${sem === 1 && ids.length === 1 ? 'Agora não há outro jeito de conseguir.' : `${conta(sem, 'ficou', 'ficaram')} sem outro jeito de conseguir.`}`, 'warn', volta);
	}

	// ------------------------------------------------------------ menu
	function entradas(ids, onde = aqui) {
		const um = ids.length === 1, li = pronto(), espera = { disabled: true, hint: 'Lendo do servidor…' }, daLoja = ids.filter(id => Banco.vendido(id));
		/** Uma opção de pôr: quem aceita e ainda não está lá; `faz` recebe esses ids. */
		const op = (label, serve, k, a, resto, no) => {
			const l = ids.filter(serve), novos = l.filter(id => !esta(id, k, a));
			return { label, ...(novos.length ? { note: novos.length < ids.length ? `${fmt(novos.length)} de ${fmt(ids.length)}` : '', ...resto(novos) } : { disabled: true, checked: l.length > 0, hint: l.length ? 'Já está lá' : no }) };
		};
		const vai = (k, o, l) => () => inclui(k, { so: false, ...o }, l, mem.tira === false ? [] : l.filter(id => Banco.vendido(id)), onde);
		const d = k => DESTINOS.find(x => x.k === k), ok = k => id => d(k).ok(id, info(id));
		const por = () => [
			op('Ferreiro', ok('fer'), 'fer', '', l => ({ submenu: FAIXAS.map(([v, t, h]) => ({ label: t, hint: h, action: vai('fer', { faixa: v }, l) })) }), d('fer').no),
			op('Tecelão', ok('tec'), 'tec', '', l => ({ submenu: RAROS.map(([v, t, h]) => ({ label: t, hint: h, action: vai('tec', { raro: v }, l) })) }), d('tec').no),
			'-',
			...CaixasApi.boxes().map(b => op(b.t, id => !CaixasApi.refuses(b, id), 'box', b.k, l => ({ action: vai('box', { box: b.k }, l) }), 'só equipamento')),
			'-',
			{ label: 'Baú de dungeon…', disabled: !ids.some(ok('dun')), hint: ids.some(ok('dun')) ? 'Abre a janela para escolher a dungeon e a dificuldade' : d('dun').no, action: () => abrir(ids, 'dun') },
			{ label: 'Outros lugares e opções…', hint: 'Monstro, loja de NPC, caixa nova e loja de cash', action: () => abrir(ids) },
			'-',
			{ label: 'Tirar da loja de cash junto', checked: mem.tira !== false, stay: true, hint: daLoja.length ? `${conta(daLoja.length, 'está', 'estão')} na loja` : um ? 'Este item não está na loja' : 'Nenhum está na loja', action: () => { mem.tira = mem.tira === false; grava(); } },
		];
		const acha = new Map();
		for (const id of ids) for (const l of lugares(id)) { const c = `${l.k}:${l.a}`; if (!acha.has(c)) acha.set(c, { l, n: 0 }); acha.get(c).n++; }
		const lugs = [...acha.values()], mob = um && Banco.from(ids[0], 'mob');
		const tirar = [
			...lugs.map(({ l, n }) => ({ label: l.t, note: um ? '' : fmt(n), action: () => tira([l], ids.filter(id => lugares(id).some(y => y.k === l.k && y.a === l.a)), onde) })),
			lugs.length > 1 && '-',
			lugs.length > 1 && { label: `Todos os ${fmt(lugs.length)} lugares`, action: () => tira(lugs.map(x => x.l), ids, onde) },
			mob && '-',
			mob && { label: 'Queda de monstro…', hint: 'Abre o Editor de itens, em Onde cai', action: () => globalThis.__itemEditor?.open(ids[0], 'drops') },
		].filter(Boolean);
		return [
			{ label: 'Adicionar em', icon: '＋', ...(li ? { submenu: por } : espera) },
			{ label: 'Remover de', icon: '－', ...(!li ? espera : tirar.length ? { submenu: tirar } : { disabled: true, hint: 'Não está no Ferreiro, no Tecelão, nas nossas caixas, nos baús nem na loja de cash' }) },
		];
	}
	/** A linha do menu. Aberto antes de os dados chegarem, o submenu mostra as mesmas duas linhas desligadas e se refaz quando chegam. */
	const menu = (ids, onde) => {
		let pediu = false;   // uma leitura por menu aberto: se ela falhar, refazer o submenu não pede de novo sem parar
		return [{ label: 'Origem do item', icon: '📍', hint: 'Põe o item no Ferreiro, no Tecelão ou numa caixa, ou tira de onde ele está (GM)', submenu: () => {
			if (!pronto() && !pediu) {
				pediu = true;
				const falhou = texto => { PopupMenu.close(); (onde || aqui).toast(texto, 'bad'); };
				prepara().then(() => (pronto() ? PopupMenu.refaz() : falhou('Não consegui ler do servidor onde o item está.')), e => falhou(e.message));
			}
			return entradas(ids, onde);
		} }];
	};
	return { le, inclui, tira, menu, lugares };
}
