/**
 * UI/Components/KafraOrganizar/KafraOrganizar.js — organizar a Kafra pelas casas dos depósitos.
 *
 *  - Aba "Casas" (#244): o que mora em cada depósito (categorias e nome do equipamento)
 *    e os itens fixados (#245, menu do item → "Sempre guardar em"). Salva na hora, por conta.
 *  - Aba "Organizar" (#246): monta a prévia (este depósito, todos ou a mochila) ou "Juntar repetidos"
 *    (#243); tudo vem desmarcado (#369): marque o grupo (clique na linha) ou o item (clique no ícone).
 *    Com os marcados: Executar move, "Fixar marcados onde estão" faz eles morarem onde estão (saem da
 *    lista). A setinha abre e fecha o grupo. Executar e Desfazer
 *    usam o mesmo caminho do mover em lote (KafraLote → third-party/inventario/lote.cpp).
 *
 * Mochila: travado e lixo (marcas do client) saem da prévia.
 * Servidor: @kafraui (protocolo em third-party/inventario/.../casas.cpp). Pedidos curtos pelo chat
 * (nome em hex, no máximo 40 bytes); a lista de recusados vai no pacote do lote.
 * Precisa da Kafra aberta. Instalado por scripts/mochila/kafra_organizar.py. Doc: ro-source/KAFRA-PROJECT.md.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import KafraLote from 'UI/Components/KafraLote/KafraLote.js';
import css from './KafraOrganizar.css?raw';

/** Categorias na ordem dos bits do servidor (e_casa em casas.hpp). */
const CATS = [
	['T1', 'Equipamento de nível 1 a 30 e a caixa T1'], ['T2', 'Equipamento de nível 31 a 60 e a caixa T2'],
	['T3', 'Equipamento de nível 61 a 99 e a caixa T3'], ['T4', 'Equipamento de nível 100 a 150 e a caixa T4'],
	['T5', 'Equipamento de nível 151 a 199 e a caixa T5'], ['T6', 'Equipamento de nível 200 ou mais e a caixa T6'],
	['Sombra', 'Shadow gear'], ['Visual', 'Costume'], ['Consumíveis', 'Cura, uso e cash'], ['Munição', ''], ['Cartas', ''],
	['Pets', 'Ovos, equipamentos de pet e domadores'], ['Etc com preço', 'Etc que o NPC compra'], ['Etc sem preço', 'Etc que o NPC não compra'],
];
const PETS = 11;
/** Nome curto de cada casa (índice = e_casa do servidor); o Auto Store usa na sugestão de depósito (#359). */
export const CASA_NOMES = CATS.map(c => c[0]);
const bit = i => (1 << i) >>> 0;

const win = new GUIComponent('KafraOrganizar', css);
win.render = () => `<div id="KafraOrganizar">
	<div class="ko-title"><b>Organizar a Kafra</b><div class="ko-tabs"><button data-tab="plan">Organizar</button><button data-tab="homes">Casas</button></div><button class="ko-x" title="Fechar (Esc)">✕</button></div>
	<div class="ko-page" data-page="plan">
		<div class="ko-bar">
			<button class="ko-btn" data-scope="tudo" title="Manda os itens de todos os depósitos para as casas deles">Todos os depósitos</button>
			<button class="ko-btn" data-scope="aberto" title="Só o depósito aberto na Kafra">Este depósito</button>
			<button class="ko-btn" data-scope="mochila" title="Guarda os itens da mochila nas casas deles">Mochila</button>
			<i class="ko-sep"></i>
			<button class="ko-btn" data-scope="juntar" title="Junta os itens iguais espalhados em vários depósitos">Juntar repetidos</button>
			<span class="grow"></span>
			<button class="ko-btn ko-all" title="Marca todos os grupos da prévia">Marcar tudo</button>
			<button class="ko-btn ko-none" title="Desmarca todos os grupos da prévia">Desmarcar tudo</button>
		</div>
		<div class="ko-body ko-plan"></div>
	</div>
	<div class="ko-page" data-page="homes">
		<div class="ko-bar"><span>Marque o que mora em cada depósito. Salva na hora.</span><span class="grow"></span><button class="ko-btn ko-suggest" title="Preenche olhando o que já está em cada depósito">Sugerir pelo conteúdo</button></div>
		<div class="ko-body ko-homes"></div>
	</div>
	<div class="ko-foot"><span class="ko-msg" role="status"></span><button class="ko-btn ko-keep" title="Os itens marcados passam a morar no depósito em que estão e saem da lista (Sempre guardar em)">Fixar marcados onde estão</button><button class="ko-btn ko-undo">Desfazer</button><button class="ko-btn main ko-go" disabled>Executar</button></div>
	<div class="ko-grip" title="Redimensionar"></div>
</div>`;

const prefs = Preferences.get('KafraOrganizar', { x: 260, y: 120, w: 720, h: 520 }, 1.0);
let ask = null;
let homes = null;        // { pages: Map(página -> {cats, name}), pins: Map(item -> página) }
let plan = null;         // { token, scope, groups: [{src,dst,cat,rows:[{seq,id,n,refine,index,off}],open}], sem, cheio }
let busy = false, tab = 'plan', armed = 0;

const $ = sel => win.getRoot().querySelector(sel);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const kafra = () => { const st = UIManager.getComponent('Storage'); return st?.__active ? st : null; };
const pages = () => UIManager.getComponent('Storage')?.stPages?.()?.list || [];
const pageName = id => id === 0 ? 'Mochila' : UIManager.getComponent('Storage')?.stPageName?.(id) || `Storage ${id}`;
const say = (t, err) => ChatBox.addText(t, err ? ChatBox.TYPE.ERROR : ChatBox.TYPE.INFO, ChatBox.FILTER.PUBLIC_LOG);
const toHex = s => Array.from(new TextEncoder().encode(s), b => b.toString(16).padStart(2, '0')).join('');
const fromHex = h => new TextDecoder().decode(Uint8Array.from(h.match(/../g) || [], x => parseInt(x, 16)));
/** Rodapé e, com tom (`true`/'bad' = falhou, 'warn', 'ok'), resultado de ação: também no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function message(text, tone = false) {
	if (!win.__active) return;
	const m = $('.ko-msg');
	m.textContent = text || '';
	m.classList.toggle('err', tone === true || tone === 'bad');
	UiTheme.winResult(win, text, tone === true ? 'bad' : tone);
}

// ---------------------------------------------------------------------------
// Servidor
// ---------------------------------------------------------------------------
async function request(line, timeout = 15000) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask('kafraui', line, timeout)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1));
}
function takeHomes(data) {
	homes = { pages: new Map(), pins: new Map(data.p || []) };
	for (const [page, cats, name] of data.h || []) homes.pages.set(page, { cats, name: fromHex(name) });
	return homes;
}
const loadHomes = async () => takeHomes(await request('casas'));
const homeOf = page => homes?.pages.get(page) || { cats: 0, name: '' };
const hasHomes = () => !!homes && [...homes.pages.values()].some(h => h.cats || h.name);
async function saveHome(page, h) {
	takeHomes(await request(`casa ${page} ${h.cats >>> 0} ${h.name ? toHex(h.name) : '-'}`));
}

/** Um trabalho por vez; erro vai para o rodapé. */
async function work(fn) {
	if (busy) return;
	busy = true;
	sync();
	try { await fn(); } catch (e) { message(e.message, true); }
	busy = false;
	sync();
}

// ---------------------------------------------------------------------------
// Organizar
// ---------------------------------------------------------------------------
const itemOf = (g, r) => {
	const live = g.src === 0 ? Inventory.getItemByIndex?.(r.index) : g.src === kafra()?.stCurrentPage?.() ? kafra()?.getItemByIndex?.(r.index) : null;
	return live?.ITID === r.id ? live : { ITID: r.id, IsIdentified: 1, count: r.n, RefiningLevel: r.refine };
};
const picked = () => (plan ? plan.groups.reduce((n, g) => n + g.rows.filter(r => !r.off).length, 0) : 0);

async function preview(scope) {
	if (!kafra()) { message('Abra a Kafra antes.', true); return; }
	await work(async () => {
		plan = null;
		drawPlan();
		message('Lendo os depósitos…');
		if (!homes) await loadHomes();
		if (scope !== 'juntar' && !hasHomes()) { message('Primeiro diga o que mora em cada depósito.'); show('homes'); return; }
		const d = await request(scope === 'juntar' ? 'plano juntar' : `plano organizar ${scope}`, 60000);
		const marks = globalThis.__itemMarks;
		plan = { token: d.t, scope, sem: d.sem, cheio: d.cheio, hidden: [], groups: [] };
		for (const [src, dst, cat, rows] of d.g) {
			const g = { src, dst, cat, open: true, rows: [] };
			for (const [seq, id, n, refine, index] of rows) {
				const r = { seq, id, n, refine, index, off: true };  // tudo começa desmarcado (#369)
				// travado ou lixo: nem aparece (e vai como recusado)
				if (src === 0 && marks?.get?.(Inventory.getItemByIndex?.(index))) { plan.hidden.push(seq); continue; }
				g.rows.push(r);
			}
			if (g.rows.length) plan.groups.push(g);
		}
		plan.groups.sort((a, b) => b.rows.length - a.rows.length);
		const extra = [];
		if (d.sem) extra.push(`${d.sem} sem casa`);
		if (d.cheio) extra.push(`${d.cheio} com a casa cheia`);
		message(plan.groups.length ? `Marque o que quer mover e clique em Executar.${extra.length ? ` Ficam: ${extra.join(', ')}.` : ''}`
			: `Nada para mover.${extra.length ? ` Ficam: ${extra.join(', ')}.` : ' Está tudo no lugar.'}`);
	});
	drawPlan();
}

function drawPlan() {
	if (!win.__active) return;
	const body = $('.ko-plan');
	ItemTooltip.hide();
	body.replaceChildren();
	if (!plan) {
		body.append(el('div', 'ko-empty', busy ? 'Lendo os depósitos…'
			: 'Escolha acima o que organizar. Antes de mover, aparece aqui a lista do que vai para onde, e você desmarca o que não quiser.'));
		sync();
		return;
	}
	for (const g of plan.groups) {
		const box = el('div', 'ko-g'), head = el('div', 'ko-gh'), check = el('input'), arrow = el('span', 'ar'), count = el('span', 'n');
		check.type = 'checkbox';
		const items = el('div', 'ko-items');
		const paint = () => {
			const on = g.rows.filter(r => !r.off).length;
			check.checked = on > 0;
			check.indeterminate = on > 0 && on < g.rows.length;
			count.textContent = on === g.rows.length ? plural(on, 'item', 'itens') : `${on} de ${plural(g.rows.length, 'item', 'itens')}`;
			box.classList.toggle('off', !on);
			arrow.textContent = g.open ? '▾' : '▸';
			sync();
		};
		const fill = () => {
			items.remove();
			if (!g.open) return;
			items.replaceChildren(...g.rows.map(r => {
				const slot = ItemSlot.create(itemOf(g, r), { light: true, count: r.n, note: () => (r.off ? 'Desmarcado: fica onde está (clique para marcar)' : 'Marcado (clique para desmarcar)') });
				slot.classList.toggle('off', r.off);
				slot.addEventListener('click', () => { r.off = !r.off; slot.classList.toggle('off', r.off); paint(); });
				return slot;
			}));
			box.append(items);
		};
		// a linha inteira marca e desmarca; só a setinha abre e fecha o grupo (#369)
		const mark = on => { for (const r of g.rows) r.off = !on; fill(); paint(); };
		check.addEventListener('click', e => e.stopPropagation());
		check.addEventListener('change', () => mark(check.checked));
		head.addEventListener('click', () => mark(g.rows.some(r => r.off)));
		arrow.title = 'Abrir ou fechar o grupo';
		arrow.addEventListener('click', e => { e.stopPropagation(); g.open = !g.open; fill(); paint(); });
		head.append(check, arrow, el('span', 'way', `${pageName(g.src)} → ${pageName(g.dst)}`), el('span', 'cat', CATS[g.cat]?.[0] || ''), count);
		box.append(head);
		body.append(box);
		paint();
		fill();
	}
	if (!plan.groups.length) body.append(el('div', 'ko-empty', 'Nada para mover.'));
	sync();
}

async function execute() {
	if (!plan || !picked()) return;
	const p = plan;
	await work(async () => {
		const off = [...p.hidden];
		for (const g of p.groups) for (const r of g.rows) if (r.off) off.push(r.seq);
		const n = picked();
		plan = null;
		drawPlan();
		message(`Movendo ${plural(n, 'item', 'itens')}…`);
		const text = await KafraLote.runPlan(p.token, off, n);
		message(text, 'ok');
	});
	drawPlan();
}
async function undo() {
	await work(async () => {
		message('Desfazendo…');
		const text = await KafraLote.undoLast();
		plan = null;
		message(text, 'ok');
	});
	drawPlan();
}

// ---------------------------------------------------------------------------
// Casas
// ---------------------------------------------------------------------------
let highlight = 0;
function drawHomes() {
	if (!win.__active) return;
	const body = $('.ko-homes');
	const top = body.scrollTop;
	body.replaceChildren();
	if (!homes) { body.append(el('div', 'ko-empty', 'Carregando…')); return; }
	body.append(el('p', 'ko-tip', 'Nome: equipamento com essa palavra no nome (em inglês, ex.: lava) mora aqui, antes do tier.'));
	for (const { id } of pages()) {
		const h = { ...homeOf(id) };
		const row = el('div', 'ko-h' + (id === highlight ? ' hl' : '')), name = el('div', 'nm', pageName(id)), chips = el('div', 'ko-chips');
		name.title = pageName(id);
		const save = () => work(async () => { await saveHome(id, h); message(`${pageName(id)}: salvo.`, 'ok'); plan = null; drawPlan(); });
		CATS.forEach(([label, hint], i) => {
			const chip = el('button', 'ko-chip' + (h.cats & bit(i) ? ' on' : ''), label);
			chip.title = hint || label;
			chip.addEventListener('click', () => {
				if (busy) return;
				h.cats = (h.cats ^ bit(i)) >>> 0;
				chip.classList.toggle('on', !!(h.cats & bit(i)));
				save();
			});
			chips.append(chip);
		});
		const word = el('input');
		word.type = 'text'; word.maxLength = 30; word.placeholder = 'Nome…'; word.value = h.name;
		for (const t of ['keydown', 'keyup', 'keypress']) word.addEventListener(t, e => {
			e.stopPropagation();
			if (t === 'keydown' && (e.key === 'Enter' || e.key === 'Escape')) { if (e.key === 'Escape') word.value = h.name; word.blur(); }
		});
		word.addEventListener('change', () => {
			const v = word.value.trim().toLowerCase();
			if (v === h.name) return;
			if (new TextEncoder().encode(v).length > 40) { message('Nome grande demais.', true); return; }
			h.name = v;
			save();
		});
		row.append(name, chips, word);
		body.append(row);
	}
	body.append(el('div', 'ko-sub', 'Itens fixados'));
	if (!homes.pins.size) body.append(el('p', 'ko-tip', 'Nenhum. Clique com o botão direito num item e escolha "Sempre guardar em".'));
	const list = el('div', 'ko-pins');
	for (const [id, page] of homes.pins) {
		const pin = el('div', 'ko-pin'), x = el('button', '', '✕');
		x.title = 'Tirar';
		x.addEventListener('click', () => setPin(id, 0));
		pin.append(ItemSlot.create(id, { light: true }), el('span', '', `${itemName(id)} → ${pageName(page)}`), x);
		list.append(pin);
	}
	body.append(list);
	body.scrollTop = top;
	const hl = body.querySelector('.ko-h.hl');
	if (hl) { hl.scrollIntoView({ block: 'nearest' }); highlight = 0; }
}

/** Fixa (page 0 = tira) uma lista; pelo chat em pedaços de 180 letras (254 bytes), pela ponte por pacote (#776) de uma vez. */
async function pinAll(ids, page) {
	const left = [...new Set(ids)];
	const limit = globalThis.__ponte?.limit?.('kafraui') ?? 0;
	const max = limit > 4000 ? limit - 32 : 180;
	while (left.length) {
		let part = String(left.shift());
		while (left.length && part.length + String(left[0]).length < max) part += `,${left.shift()}`;
		takeHomes(await request(`fixar ${page} ${part}`));
	}
}
/** Os marcados da prévia (que estão num depósito) passam a morar onde estão e saem da lista. */
const pinnable = () => (plan ? plan.groups.reduce((sum, g) => sum + (g.src ? g.rows.filter(r => !r.off).length : 0), 0) : 0);
async function keepPicked() {
	if (!plan) return;
	const p = plan, by = new Map();
	for (const g of p.groups) if (g.src) for (const r of g.rows) if (!r.off) by.set(g.src, [...(by.get(g.src) || []), r.id]);
	const n = [...by.values()].reduce((sum, l) => sum + new Set(l).size, 0);
	if (!n) return;
	await work(async () => {
		for (const [page, ids] of by) await pinAll(ids, page);
		for (const g of p.groups) if (g.src) {
			p.hidden.push(...g.rows.filter(r => !r.off).map(r => r.seq));
			g.rows = g.rows.filter(r => r.off);
		}
		p.groups = p.groups.filter(g => g.rows.length);
		message(`${plural(n, 'item fixado', 'itens fixados')} onde ${n === 1 ? 'está' : 'estão'}. Para desfazer: aba Casas.`, 'ok');
	});
	drawPlan();
}

/** Fixa os itens (ids) num depósito (0 = tira) e devolve o texto do resultado; erro = exceção. */
win.pin = async function (ids, page) {
	const what = ids.length === 1 ? itemName(ids[0]) : `${ids.length} itens`;
	try {
		await pinAll(ids, page);
		const many = ids.length > 1;
		const text = page ? `${what}: sempre em ${pageName(page)}.` : `${what}: não ${many ? 'estão mais fixados' : 'está mais fixado'}.`;
		say(`Kafra: ${text}`);
		message(text, 'ok');
		return text;
	} catch (e) {
		say(`Kafra: ${e.message}`, true);
		message(e.message, true);
		throw e;
	} finally {
		plan = null;
		drawHomes(); drawPlan();
	}
};
const setPin = (id, page) => win.pin([id], page).catch(() => {});
/** Entradas do menu: os depósitos (✓ onde todos já estão fixados) e "Não fixar". */
win.pinEntries = function (ids, choose) {
	if (!homes && ask) loadHomes().catch(() => {});   // a marca aparece na próxima vez
	const now = homes ? ids.map(id => homes.pins.get(id) || 0) : [];
	return [
		...pages().map(p => ({ label: p.name, checked: now.length > 0 && now.every(x => x === p.id), action: () => choose(p.id) })),
		'-', { label: 'Não fixar', disabled: !!homes && now.every(x => !x), action: () => choose(0) },
	];
};

/** Casas sugeridas pelo que já está em cada depósito: { página: {cats, name} }. */
export function suggest(rows, visible) {
	const out = new Map();
	const list = rows.map(([page, total, counts, word, many]) => ({ page, total, counts, word: fromHex(word), many })).filter(r => visible.includes(r.page));
	const set = page => { if (!out.has(page)) out.set(page, { cats: 0, name: '' }); return out.get(page); };
	// conjunto por nome: quase tudo no depósito começa com a mesma palavra
	for (const r of list) if (r.total >= 10 && r.many >= r.total * 0.9 && r.word.length > 2) set(r.page).name = r.word;
	const named = new Set(out.keys());
	const taken = new Set(named);
	CATS.forEach((_c, i) => {
		const best = list.filter(r => r.counts[i] > 0 && !named.has(r.page)).sort((a, b) => b.counts[i] - a.counts[i])[0];
		if (best) { set(best.page).cats |= bit(i); taken.add(best.page); }
	});
	// pets misturados com outra coisa: um depósito vazio é melhor
	for (const r of list) {
		const h = out.get(r.page), empty = list.find(x => !x.total && !taken.has(x.page));
		if (h && empty && (h.cats & bit(PETS)) && r.counts[PETS] < r.total / 2) {
			h.cats = (h.cats & ~bit(PETS)) >>> 0;
			set(empty.page).cats |= bit(PETS);
			taken.add(empty.page);
		}
	}
	return out;
}
function askSuggest() {
	const b = $('.ko-suggest');
	if (hasHomes() && !armed) {
		b.textContent = 'Confirmar: trocar as casas atuais';
		armed = setTimeout(() => { armed = 0; b.textContent = 'Sugerir pelo conteúdo'; }, 5000);
		return;
	}
	clearTimeout(armed);
	armed = 0;
	b.textContent = 'Sugerir pelo conteúdo';
	if (!kafra()) { message('Abra a Kafra antes.', true); return; }
	work(async () => {
		message('Lendo os depósitos…');
		const visible = pages().map(p => p.id);
		const want = suggest((await request('conteudo', 60000)).c, visible);
		for (const id of visible) {
			const h = want.get(id) || { cats: 0, name: '' }, now = homeOf(id);
			if (h.cats !== now.cats || h.name !== now.name) await saveHome(id, h);
		}
		plan = null;
		message('Casas preenchidas. Confira e ajuste o que quiser.', 'ok');
	}).then(() => { drawHomes(); drawPlan(); });
}

// ---------------------------------------------------------------------------
// Janela
// ---------------------------------------------------------------------------
function sync() {
	if (!win.__active) return;
	const n = picked();
	const go = $('.ko-go');
	go.disabled = busy || !n;
	go.textContent = n ? `Executar (${n})` : 'Executar';
	go.style.display = tab === 'plan' ? '' : 'none';
	const back = $('.ko-undo');
	back.style.display = go.style.display;
	const keep = $('.ko-keep');
	const pin = pinnable();
	keep.style.display = tab === 'plan' && pin ? '' : 'none';
	keep.disabled = busy;
	keep.textContent = `Fixar marcados onde estão (${pin})`;
	for (const b of [$('.ko-all'), $('.ko-none')]) {
		b.style.display = plan?.groups.length ? '' : 'none';
		b.disabled = busy;
	}
	back.disabled = busy || !KafraLote.canUndo();
	win.getRoot().querySelectorAll('[data-scope]').forEach(b => { b.disabled = busy; b.classList.toggle('sel', plan?.scope === b.dataset.scope); });
	$('.ko-suggest').disabled = busy;
}
function show(next) {
	tab = next;
	const root = win.getRoot();
	root.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
	root.querySelectorAll('[data-page]').forEach(b => b.classList.toggle('on', b.dataset.page === tab));
	if (tab === 'homes') drawHomes(); else drawPlan();
	sync();
}

/** Abre a janela. `page` = destaca esse depósito na aba Casas; `scope` = já monta a prévia. */
win.open = async function ({ tab: want = 'plan', page = 0, scope = '' } = {}) {
	if (!this.__active) this.append();
	this.focus?.();
	highlight = page;
	show(want);
	message('');
	try { await loadHomes(); } catch (e) { message(e.message, true); return; }
	if (want === 'plan' && !hasHomes() && scope !== 'juntar') { show('homes'); message('Comece por "Sugerir pelo conteúdo", ou marque o que mora em cada depósito.'); return; }
	if (tab === 'homes') drawHomes();
	if (scope) preview(scope);
};
win.close = function () { ItemTooltip.hide(); this.remove(); };
win.setTransport = fn => { ask = fn; };

/** Menu do item (#245): "Sempre guardar em ▸". */
win.menuEntry = function (item) {
	if (!item?.ITID || !pages().length) return null;
	return {
		label: 'Sempre guardar em', icon: '📌', hint: 'O Organizar manda este item para o depósito escolhido',
		submenu: win.pinEntries([item.ITID], page => setPin(item.ITID, page)),
	};
};

win.init = function () {
	this._host.style.left = `${prefs.x}px`;
	this._host.style.top = `${prefs.y}px`;
	this.draggable('.ko-title');
	const root = this.getRoot();
	mountResize($('.ko-grip'));
	root.querySelectorAll('.ko-title button').forEach(b => b.addEventListener('mousedown', e => e.stopPropagation()));
	root.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { message(''); show(b.dataset.tab); }));
	root.querySelectorAll('[data-scope]').forEach(b => b.addEventListener('click', () => preview(b.dataset.scope)));
	$('.ko-x').addEventListener('click', () => this.close());
	$('.ko-go').addEventListener('click', execute);
	$('.ko-keep').addEventListener('click', keepPicked);
	const markAll = on => { if (!plan || busy) return; for (const g of plan.groups) for (const r of g.rows) r.off = !on; drawPlan(); };
	$('.ko-all').addEventListener('click', () => markAll(true));
	$('.ko-none').addEventListener('click', () => markAll(false));
	$('.ko-undo').addEventListener('click', undo);
	$('.ko-suggest').addEventListener('click', askSuggest);
	root.querySelectorAll('.ko-body').forEach(b => b.addEventListener('wheel', e => e.stopPropagation()));
};
const MIN_W = 520, MIN_H = 320;
function applySize() {
	const box = $('#KafraOrganizar'), s = win.scale || 1;
	prefs.w = Math.round(Math.max(MIN_W, Math.min(prefs.w || 720, window.innerWidth / s)));
	prefs.h = Math.round(Math.max(MIN_H, Math.min(prefs.h || 520, window.innerHeight / s)));
	box.style.width = `${prefs.w}px`;
	box.style.height = `${prefs.h}px`;
}
/** Canto de baixo à direita: arrasta para redimensionar; o tamanho fica salvo. */
function mountResize(grip) {
	let from = null;
	grip.addEventListener('mousedown', e => e.stopPropagation());
	grip.addEventListener('pointerdown', e => {
		if (e.button !== 0) return;
		e.preventDefault(); e.stopPropagation();
		from = { x: e.clientX, y: e.clientY, w: prefs.w, h: prefs.h, s: win.scale || 1 };
		try { grip.setPointerCapture(e.pointerId); } catch (_e) { /* sem captura */ }
	});
	grip.addEventListener('pointermove', e => {
		if (!from) return;
		prefs.w = from.w + (e.clientX - from.x) / from.s;
		prefs.h = from.h + (e.clientY - from.y) / from.s;
		applySize();
	});
	const end = () => { if (from) { from = null; prefs.save?.(); } };
	grip.addEventListener('pointerup', end);
	grip.addEventListener('pointercancel', end);
}
win.onAppend = function () {
	applySize();
	const r = this._host.getBoundingClientRect();
	this._host.style.left = `${Math.max(0, Math.min(prefs.x, window.innerWidth - r.width))}px`;
	this._host.style.top = `${Math.max(0, Math.min(prefs.y, window.innerHeight - r.height))}px`;
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	this.close();
	return false;
};
win.onRemove = function () {
	ItemTooltip.hide();
	plan = null;
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop;
	prefs.save?.();
};

globalThis.__kafraOrganizar = win;
export default UIManager.addComponent(win);
