/**
 * UI/Components/BancoWindow/BancoIncluir.js — "Incluir no servidor" (#1854): de onde um item, ou uma lista, passa a vir. Só GM.
 *
 *   const inc = montar(win, { info, nome, fill, toast, feito, mem, grava });   // feito(ids que entraram)
 *   inc.abrir(ids, { umPorVisual })   inc.fechar()   inc.aberto()
 *
 * As escolhas ficam lembradas (#1864): `mem` é o objeto salvo nas preferências da janela e `grava()` o salva. Só clique do jogador muda `mem`; quando o destino ou a caixa
 * lembrados não aceitam os itens, vale o sugerido só naquela vez.
 *
 * Cada destino usa o pedido de admin que já existe: Ferreiro (@ferui incluir), Tecelão (@tecui incluir), baú das dungeons (@dungui pcfgset it_<id>), caixas (@caixasui add),
 * loja de cash (@caixasui aadd); monstro, NPC e caixa nova abrem o editor. Destino novo = uma entrada em DESTINOS e um caso em `manda`.
 * "Tirar da loja de cash" vai junto (@caixasui fora, #1855): a loja vai acabar, e o item que ganhou outra origem não precisa mais dela.
 */
import CaixasApi from 'UI/Components/CaixasWindow/CaixasApi.js';
import { NOSSAS } from 'UI/Components/DungeonWindow/DungeonNossas.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import Banco from './Banco.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const conta = (n, um, varios) => `${fmt(n)} ${n === 1 ? um : varios}`;
const PECA = new Set(['weapon', 'armor']), CABECA = ['Head_Top', 'Head_Mid', 'Head_Low', 'Garment'];
const efeito = (id, i) => i.type === 'card' && !!ItemMeta.hatEffect(id);
const visual = (id, i) => i.cost || efeito(id, i);
const peca = (id, i) => PECA.has(i.type) && !i.cost;
/** k, nome, uma linha, o que aceita (i = info da janela) e o porquê quando não aceita. `um` = só com um item. */
const DESTINOS = [
	{ k: 'fer', t: 'Ferreiro', s: 'O jogador faz a peça com lingotes', ok: peca, no: 'só armas, armaduras e acessórios' },
	{ k: 'tec', t: 'Tecelão', s: 'O jogador faz o visual com tecidos', ok: (id, i) => visual(id, i) || (i.type === 'armor' && CABECA.some(l => i.locs.has(l))), no: 'só o que aparece no personagem' },
	{ k: 'dun', t: 'Baú de dungeon', s: 'Sai ao vencer uma das nossas', ok: (id, i) => peca(id, i) || i.cost || (i.type === 'card' && !efeito(id, i)), no: 'só equipamento, costume ou carta' },
	{ k: 'box', t: 'Caixa', s: 'Relicário, Arsenal, Baús T1 a T6 e outras', ok: () => true },
	{ k: 'mob', t: 'Monstro', s: 'Abre o Editor de itens, em Onde cai', ok: () => true, um: true },
	{ k: 'npc', t: 'Loja de um NPC', s: 'Abre o Editor de NPCs', ok: () => true },
	{ k: 'new', t: 'Caixa nova', s: 'Abre o Editor de itens para criar', ok: () => true },
	{ k: 'cash', t: 'Loja de cash', s: 'Comprado com pontos', ok: () => true },
];
const ABRE = new Set(['mob', 'npc', 'new']);
const FAIXAS = [['1', 'Médio', 'Lingotes comuns: horas de jogo.'], ['2', 'Forte', 'Lingotes mais difíceis: dias de jogo.'], ['3', 'Apelão', 'Pede também o raro do Pesadelo.']];
const RAROS = [['0', 'Comum', 'Pede um dos três tecidos.'], ['1', 'Raro', 'Pede os três tecidos.'], ['2', 'Lendário', 'Pede o Eclipse Brocade, da Dawn and Dusk.']];
const DIF_PECA = [['0', 'Normal'], ['1', 'Difícil'], ['2', 'Pesadelo']], DIF_CARTA = [['1', 'Difícil'], ['2', 'Pesadelo']];
const seg = (nome, l, v) => `<span class="ui-seg" data-seg="${nome}">${l.map(([k, t]) => `<button data-v="${k}" class="${k === v ? 'on' : ''}">${t}</button>`).join('')}</span>`;
const campo = (t, h) => `<div class="bp-campo"><span class="k">${t}</span><div>${h}</div></div>`;

export const CSS = `
.bp-box.box{width:min(820px,94%);overflow:hidden}
.bp-quem{height:46px;display:flex;align-items:center;gap:10px;padding:0 14px}
.bp-quem .bi-slot{flex:none}.bp-quem b{font-size:calc(var(--ui-fs) + 2px)}.bp-quem>span:last-child{min-width:0}
.bp-quem .bp-n{flex:none;width:236px}.bp-quem .bp-fila{display:flex;gap:6px;align-items:center;overflow:hidden}
.bp-duas{display:grid;grid-template-columns:290px minmax(0,1fr);height:388px;border-top:1px solid var(--ui-line)}
.bp-dst{border-right:1px solid var(--ui-line);overflow-y:auto}
.bp-dst button{all:unset;box-sizing:border-box;display:block;width:100%;height:48px;padding:6px 14px;border-bottom:1px solid var(--ui-line);cursor:pointer;position:relative}
.bp-dst button:hover{background:var(--ui-tile-h)}.bp-dst button.on{background:var(--ui-sel)}
.bp-dst button.on::before{content:"";position:absolute;left:0;top:4px;bottom:4px;width:3px;background:var(--ui-ac)}
.bp-dst button:focus-visible{outline:2px solid var(--ui-ac);outline-offset:-2px}
.bp-dst button:disabled{cursor:default;background:none}.bp-dst button:disabled b{color:var(--ui-tx-3)}
.bp-dst b,.bp-dst small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.bp-dst small{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.bp-op{display:flex;flex-direction:column;gap:14px;padding:16px 18px;min-width:0;overflow-y:auto;color:var(--ui-tx-2);line-height:1.45}
.bp-campo{display:grid;gap:6px}.bp-campo .k{color:var(--ui-tx);font-weight:600}.bp-campo small{display:block;color:var(--ui-tx-3);margin-top:5px;min-height:1.45em}
.bp-op .ui-select{width:100%;max-width:340px}.bp-op .ui-seg button{min-width:92px}.bp-op .bp-preco{width:96px;margin-right:8px}
.bp-op .ui-check{align-items:flex-start;line-height:1.35}
.bp-pe{height:62px;display:grid;align-content:center;gap:2px;padding:0 14px;border-top:1px solid var(--ui-line)}
.bp-pe small{color:var(--ui-tx-3)}`;

export function montar(win, { info, nome, fill, toast, feito, mem = {}, grava = () => {} }) {
	const box = document.createElement('div');
	box.className = 'ui-dialog bp-dialog';
	box.hidden = true;
	box.innerHTML = `<div class="box bp-box"><h3>Incluir no servidor</h3><div class="bp-quem"></div><div class="bp-duas"><div class="bp-dst" role="listbox" aria-label="Destino"></div><div class="bp-op"></div></div>
<div class="bp-pe"><label class="ui-check"><input type="checkbox" class="bp-tira"><i></i><span>Tirar da loja de cash e dos pacotes dela</span></label><small class="bp-nota"></small></div>
<div class="acts"><button class="ui-btn ghost" data-x="no">Cancelar</button><button class="ui-btn pri" data-x="ok" style="min-width:150px">Incluir</button></div></div>`;
	win.getRoot().querySelector('.ui-win').append(box);
	const $ = s => box.querySelector(s);
	let ids = [], onde = '', ocupado = false, tira = true, umPor = false, vez = 0;
	let caixas = null, abas = null, baus = null, erro = '';   // lidos do servidor ao abrir; null = esperando
	const PADRAO = { faixa: '1', so: false, raro: '0', dung: 0, dif: '0', box: '', cat: '0', preco: '100' }, op = { ...PADRAO };
	/** Destino e caixa são lembrados por tipo: quem põe peça no Relicário e costume no Tecelão volta a cada um sem trocar à mão. */
	const tipo = () => { const n = {}; for (const id of ids) { const i = info(id), k = visual(id, i) ? 'vis' : peca(id, i) ? 'eq' : i.type === 'card' ? 'ca' : 'etc'; n[k] = (n[k] || 0) + 1; } return Object.keys(n).sort((a, b) => n[b] - n[a])[0]; };
	const chave = k => (k === 'onde' || k === 'box' ? `${k}_${tipo()}` : k), lembra = (k, v) => { mem[chave(k)] = v; grava(); };

	const dest = () => DESTINOS.find(d => d.k === onde);
	const pode = k => { const d = DESTINOS.find(x => x.k === k); return !!d && !(d.um && ids.length > 1) && ids.some(id => d.ok(id, info(id))); };
	const entra = (d = dest()) => ids.filter(id => d.ok(id, info(id)) && !(d.k === 'box' && op.box && CaixasApi.refuses(caixa() || {}, id)));
	const caixa = () => CaixasApi.boxes().find(b => b.k === op.box);
	const naLoja = () => ids.filter(id => Banco.loja(id));
	/** Em que lista do baú os itens caem: peça, carta ou visual. Lista misturada vai cada um para a sua. */
	const listaDe = id => { const i = info(id); return i.cost ? 'vis' : i.type === 'card' ? 'ca' : 'eq'; };
	const nomeDung = id => NOSSAS.find(n => n.id === id)?.n || `Dungeon ${id}`;

	const ESPERA = '<span class="ui-sk" style="width:70%"></span>';
	const OPCOES = {
		fer: () => campo('Faixa da receita', `${seg('faixa', FAIXAS, op.faixa)}<small>${FAIXAS.find(f => f[0] === op.faixa)[2]}</small>`)
			+ `<label class="ui-check"><input type="checkbox" data-op="so" ${op.so ? 'checked' : ''}><i></i><span>Só no Ferreiro: sai do Relicário e do Arsenal</span></label><span>A faixa decide os lingotes. Para trocar material ou nível, ou juntar num set, use o Administrar do Ferreiro.</span>`,
		tec: () => campo('Raridade do visual', `${seg('raro', RAROS, op.raro)}<small>${RAROS.find(f => f[0] === op.raro)[2]}</small>`) + '<span>O visual feito entra direto no Armário, como os outros do Tecelão.</span>',
		dun: () => {
			const l = new Set(entra().map(listaDe)), b = baus?.it[op.dung];
			const tem = b && [l.has('eq') && conta(b.eq[+op.dif].length, 'peça', 'peças'), l.has('ca') && op.dif !== '0' && conta(b.ca[+op.dif - 1].length, 'carta', 'cartas'), l.has('vis') && conta(b.vis.length, 'visual', 'visuais')].filter(Boolean).join(' e ');
			return campo('Dungeon', baus ? `<span class="ui-select"><select data-op="dung">${baus.d.map(d => `<option value="${d[0]}" ${d[0] === op.dung ? 'selected' : ''}>${esc(nomeDung(d[0]))}</option>`).join('')}</select></span>` : ESPERA)
				+ (l.has('eq') || l.has('ca') ? campo('Sai no baú do', seg('dif', l.has('ca') && !l.has('eq') ? DIF_CARTA : DIF_PECA, op.dif)) : '')
				+ `<span>${tem ? `Este baú já sorteia entre ${tem}.` : ''} A chance de sair peça, carta ou visual é da dungeon e não muda.${l.has('vis') ? ' O visual vale nas três dificuldades.' : ''}${l.has('ca') && op.dif === '0' ? ' Carta não sai no Normal: ela fica de fora.' : ''}</span>`;
		},
		box: () => {
			const g = [...new Set(CaixasApi.boxes().map(b => b.g))], b = caixa(), n = caixas?.[op.box]?.[1];
			return campo('Qual caixa', caixas ? `<span class="ui-select"><select data-op="box">${g.map(x => `<optgroup label="${esc(x)}">${CaixasApi.boxes().filter(c => c.g === x).map(c => `<option value="${esc(c.k)}" ${c.k === op.box ? 'selected' : ''}>${esc(c.t)}</option>`).join('')}</optgroup>`).join('')}</select></span>` : ESPERA)
				+ `<span>${b?.rule ? 'Sorteia só o que a classe e o nível de quem abre podem usar.' : n ? `Hoje sorteia entre ${conta(n, 'item', 'itens')}. Com mais ${fmt(entra().length)}, a chance de cada um dos outros cai ${Math.round(entra().length / (n + entra().length) * 100) || 'menos de 1'}%.` : ''}</span>`;
		},
		mob: () => '<span>Você escolhe o monstro e a chance na aba Onde cai. Nada muda até salvar lá.</span>',
		npc: () => '<span>No Editor de NPCs, crie um vendedor ou abra um que já existe e ponha o item na loja dele: por zeny, pontos ou troca.</span>',
		new: () => '<span>Crie a caixa no Editor de itens. Depois volte aqui: ela aparece em Caixa, para receber os itens.</span>',
		cash: () => campo('Aba da loja', abas ? `<span class="ui-select"><select data-op="cat"><option value="0">Sem aba</option>${abas.map(([id, n]) => `<option value="${id}" ${String(id) === op.cat ? 'selected' : ''}>${esc(decodeURIComponent(n))}</option>`).join('')}</select></span>` : ESPERA)
			+ campo('Preço de cada um', `<input class="ui-input bp-preco" data-op="preco" inputmode="numeric" value="${esc(op.preco)}">pontos`) + '<span>A ideia é aposentar esta loja. Prefira um dos destinos de cima.</span>',
	};
	function pe() {   // o rodapé não muda de tamanho: o que não vale fica desligado
		const d = dest(), loja = naLoja().length, dentro = entra().length, fora = ids.length - dentro, abre = ABRE.has(onde), c = $('.bp-tira');
		c.disabled = !loja || abre || onde === 'cash';
		c.checked = tira && !c.disabled;
		const porque = d.no || (onde === 'box' && caixa()?.rule ? 'só equipamento' : '');
		$('.bp-nota').textContent = erro || (fora && dentro ? `${conta(dentro, 'item entra', 'itens entram')}; ${conta(fora, 'fica', 'ficam')} de fora: ${porque}.`
			: abre && loja ? 'Depois de salvar lá, tire da loja pela ficha do item.' : !loja ? (ids.length === 1 ? 'Este item não está na loja.' : 'Nenhum deles está na loja.') : onde === 'cash' ? '' : umPor ? 'Entra um item de cada visual da lista.' : 'Os pacotes que você já tem também deixam de dar o que sair.');
		const ok = $('[data-x=ok]'), lendo = (onde === 'box' && !caixas) || (onde === 'dun' && !baus) || (onde === 'cash' && !abas);
		ok.disabled = ocupado || !dentro || lendo;
		ok.textContent = ocupado ? 'Incluindo…' : onde === 'npc' ? 'Abrir o editor' : abre ? 'Abrir o editor' : dentro > 1 ? `Incluir ${fmt(dentro)}` : 'Incluir';
	}
	function desenha() {
		$('.bp-dst').innerHTML = DESTINOS.map(d => { const n = ids.filter(id => d.ok(id, info(id))).length, nao = !n ? d.no : d.um && ids.length > 1 ? 'um item por vez' : ''; return `<button role="option" aria-selected="${d.k === onde}" data-d="${d.k}" class="${d.k === onde ? 'on' : ''}" ${nao ? 'disabled' : ''}><b>${d.t}</b><small>${nao || d.s}</small></button>`; }).join('');
		opcoes();
	}
	function opcoes() {
		$('.bp-op').innerHTML = OPCOES[onde]();
		const p = $('.bp-preco');
		if (p) UiTheme.numMask(p, { min: 1, max: 1000000 });
		pe();
	}
	/** O destino que mais combina com a lista. */
	function sugere() {
		const n = f => ids.filter(id => f(id, info(id))).length, meio = ids.length / 2;
		if (n(visual) > meio) return 'tec';
		if (n(peca) > meio) return 'fer';
		return ids.some(id => info(id).type === 'card') && ids.every(id => DESTINOS[2].ok(id, info(id))) ? 'dun' : 'box';
	}
	async function le() {
		const eu = ++vez, sou = f => r => { if (eu === vez && !box.hidden) { f(r); opcoes(); } }, falhou = e => { if (eu === vez && !box.hidden) { erro = e.message; pe(); } };
		CaixasApi.load().then(() => CaixasApi.call('stats')).then(sou(r => { caixas = r; if (!caixa()) op.box = caixaDe(); }), falhou);
		CaixasApi.call('loja 0').then(sou(r => { abas = r.cat || []; if (!abas.some(a => String(a[0]) === op.cat)) op.cat = '0'; }), falhou);
		Banco.ask('pcfg', 20000, 'dungui').then(sou(r => { baus = r; if (!r.it[op.dung]) op.dung = r.d[0][0]; }), falhou);
	}
	/** A caixa que mais combina com os itens, quando não há uma lembrada que sirva. */
	const caixaDe = () => (ids.every(id => info(id).cost) ? 'cos_raro' : ids.every(id => info(id).type === 'shadowgear') ? 'shadow' : ids.every(id => ItemMeta.isEquip(id)) ? 'relicario' : 't6');
	function abrir(lista, { umPorVisual = false } = {}) {
		ids = [...new Set(lista)]; umPor = umPorVisual; tira = mem.tira !== false; erro = ''; ocupado = false;
		for (const k of Object.keys(PADRAO)) op[k] = mem[chave(k)] ?? PADRAO[k];
		caixas = abas = baus = null;
		const um = ids.length === 1, l = naLoja().length;
		const ja = mem[chave('onde')];
		onde = pode(ja) ? ja : sugere();
		if (!op.box || ids.every(id => CaixasApi.refuses(caixa() || {}, id))) op.box = caixaDe();
		if (op.dif === '0' && !ids.some(id => listaDe(id) === 'eq')) op.dif = '1';   // carta não sai no Normal
		$('.bp-quem').innerHTML = um ? `<span class="bi-slot" data-slot="${ids[0]}"></span><span><b class="cut">${esc(nome(ids[0]))}</b><small class="cut sm">#${ids[0]} · ${esc(Banco.line(ids[0]).filter(Boolean).join(', '))}</small></span>`
			: `<span class="bp-n"><b>${fmt(ids.length)} itens</b><small class="cut sm">${l ? `${fmt(l)} ${l === 1 ? 'está' : 'estão'} na loja de cash` : 'nenhum na loja de cash'}</small></span><span class="bp-fila">${ids.slice(0, 12).map(id => `<span class="bi-slot" data-slot="${id}"></span>`).join('')}${ids.length > 12 ? `<small class="sm">+${fmt(ids.length - 12)}</small>` : ''}</span>`;
		fill($('.bp-quem'));
		box.hidden = false;
		desenha();
		le();
	}

	// ------------------------------------------------------------ gravar. Devolve quantos entraram
	const lotes = (l, n = 400) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, (i + 1) * n).join(','));
	async function manda(l) {
		let n = 0;
		if (onde === 'fer') for (const x of lotes(l)) n += await Banco.ask(`incluir ${op.faixa} ${op.so ? 1 : 0} 0 - ${x}`, 30000, 'ferui');
		else if (onde === 'tec') for (const x of lotes(l)) n += await Banco.ask(`incluir ${op.raro} ${x}`, 30000, 'tecui');
		else if (onde === 'box') for (const x of lotes(l)) n += (await CaixasApi.call(`add ${op.box} ${x}`, 30000)).n || 0;
		else if (onde === 'cash') for (const x of lotes(l)) n += (await CaixasApi.call(`aadd ${Number(op.preco.replace(/\D/g, '')) || 0} ${op.cat} ${x}`, 30000)).n || 0;
		else if (onde === 'dun') {
			const r = await Banco.ask('pcfg', 20000, 'dungui'), b = r.it[op.dung], d = +op.dif;   // lido de novo: outro GM pode ter mudado
			for (const id of l) {
				const k = listaDe(id), t = k === 'vis' ? b.vis : k === 'eq' ? b.eq[d] : d ? b.ca[d - 1] : null;
				if (t && !t.includes(id)) { t.push(id); n++; }
			}
			if ([...b.eq, ...b.ca, b.vis].some(t => t.length > 40)) throw Error('Cada lista do baú aceita até 40 itens.');
			if (n) await Banco.ask(`pcfgset it_${op.dung}=eq0=${b.eq[0]};eq1=${b.eq[1]};eq2=${b.eq[2]};ca0=${b.ca[0]};ca1=${b.ca[1]};vis=${b.vis};raro=${b.raro || ''}`, 20000, 'dungui');
		}
		return n;
	}
	const lugar = () => ({ fer: 'no Ferreiro', tec: 'no Tecelão', dun: `no baú de ${nomeDung(op.dung)}`, box: `em ${caixa()?.t}`, cash: 'na loja de cash' })[onde];
	async function vai() {
		const l = entra();
		if (ocupado || !l.length) return;
		if (ABRE.has(onde)) {
			const ed = onde === 'npc' ? globalThis.__npcEditor : globalThis.__itemEditor;
			box.hidden = true;
			if (!ed) toast('Esse editor não está disponível.', 'bad');
			else if (onde === 'mob') ed.open(ids[0], 'drops'); else if (onde === 'new') ed.newBox(); else ed.open();
			return;
		}
		if (onde === 'cash' && !(Number(op.preco.replace(/\D/g, '')) >= 1)) { toast('Escolha um preço em pontos.', 'warn'); return; }
		if (l.length > 100 && !await UiTheme.winConfirm(win, { title: `Incluir ${fmt(l.length)} itens ${lugar()}?`, text: onde === 'box' ? 'Com tantos itens, a chance de cada um que já está na caixa cai bastante.' : 'Todos entram com as mesmas opções.', ok: 'Incluir' })) return;
		const sair = $('.bp-tira').checked ? l.filter(id => Banco.loja(id)) : [];
		ocupado = true;
		pe();
		try {
			const n = await manda(l), t = [n ? `${conta(n, 'item incluído', 'itens incluídos')} ${lugar()}` : `Já ${l.length === 1 ? 'estava' : 'estavam'} ${lugar()}`];
			let ruim = false;
			if (sair.length) try { const r = await CaixasApi.fora(sair); t.push(r.n === sair.length ? 'e fora da loja' : `${conta(r.n, 'saiu', 'saíram')} da loja`); ruim = r.nao.length > 0; if (ruim) t.push(`não consegui mudar ${conta(r.nao.length, 'pacote', 'pacotes')}`); }
				catch (e) { ruim = true; t.push(`mas não saiu da loja: ${e.message}`); }
			box.hidden = true;
			toast(`${t.join(', ')}.`, ruim || (!n && !sair.length) ? 'warn' : 'ok');
			CaixasApi.changed('banco');
			await feito(l);
		} catch (e) { toast(e.message, 'bad'); } finally { ocupado = false; if (!box.hidden) pe(); }
	}

	box.addEventListener('click', event => {
		event.stopPropagation();
		const b = event.target.closest('button');
		if (event.target === box && !ocupado) { box.hidden = true; return; }
		if (!b || b.disabled) return;
		if (b.dataset.d) { onde = b.dataset.d; lembra('onde', onde); erro = ''; for (const x of box.querySelectorAll('[data-d]')) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); } opcoes(); }
		else if (b.parentElement.dataset.seg) { const k = b.parentElement.dataset.seg; op[k] = b.dataset.v; lembra(k, op[k]); opcoes(); }
		else if (b.dataset.x === 'no') { if (!ocupado) box.hidden = true; }
		else if (b.dataset.x === 'ok') vai();
	});
	box.addEventListener('change', ({ target: t }) => {
		if (t.classList.contains('bp-tira')) { tira = t.checked; lembra('tira', tira); return; }
		const k = t.dataset.op;
		if (!k) return;
		op[k] = k === 'so' ? t.checked : k === 'dung' ? +t.value : t.value;
		lembra(k, op[k]);
		if (k !== 'so' && k !== 'preco') opcoes();
	});
	box.addEventListener('input', ({ target: t }) => { if (t.dataset.op === 'preco') op.preco = t.value; });
	return { abrir, fechar: () => { if (!ocupado) box.hidden = true; }, aberto: () => !box.hidden };
}
