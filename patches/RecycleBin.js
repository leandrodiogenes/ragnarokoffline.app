/* Inventário: descarte recuperável, sem pacote de drop no mapa. */
import DB from 'DB/DBManager.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import ItemGrid from 'UI/Components/ItemGrid/ItemGrid.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import DragLote from 'UI/Components/UiTheme/DragLote.js';

const LIMIT = 100;
let ask = null;
let component = null;
let busy = false;
let open = false;
let entries = [];
let queue = Promise.resolve();
const $ = selector => component?.getRoot()?.querySelector(selector);

/** Linha de status do painel; com tom, resultado de ação: também no alto da Mochila (#782, UI-PADROES: "Aviso de resultado na janela"). */
function status(message, tone = '') {
	const el = $('.rb-status');
	if (el) el.textContent = message || '';
	if (component?.__active) UiTheme.winResult(component, message, tone);
}

/** Falha: aviso na Mochila; com a Mochila fechada, no chat. */
function fail(message) {
	status(message, 'error');
	if (!component?.__active) ChatBox.addText(message, ChatBox.TYPE.ERROR, ChatBox.FILTER.PUBLIC_LOG);
}

function request(line) {
	if (!ask) return Promise.reject(new Error('Servidor indisponível. Reabra o jogo depois de instalar o módulo de descarte.'));
	const next = queue.then(() => ask('reciclar', line, 15000));
	queue = next.catch(() => {});
	return next.then(String);
}

function parseItem(fields) {
	const [key, id, count, identify, refine, attr, c1, c2, c3, c4, grade, options] = fields;
	const opts = [];
	String(options || '').split('/').filter(Boolean).slice(0, 5).forEach((part, i) => {
		const [index, value, param] = part.split('.').map(Number);
		opts[i + 1] = { index, value, param };
	});
	return {
		key: Number(key), ITID: Number(id), count: Number(count), IsIdentified: Number(identify),
		RefiningLevel: Number(refine), attribute: Number(attr), enchantgrade: Number(grade),
		slot: { card1: Number(c1), card2: Number(c2), card3: Number(c3), card4: Number(c4) },
		Options: opts, type: DB.getItemInfo(Number(id))?.type
	};
}

function render() {
	const grid = $('.rb-grid');
	if (!grid) return;
	// #212: grade padrão (ItemGrid). "Ordem" = o mais recente primeiro.
	const q = ($('.rb-search')?.value || '').trim().toLowerCase();
	const list = entries.filter(item => !q || String(itemName(item) || '').toLowerCase().includes(q));
	ItemGrid.render('rb', grid, list, {
		itemOf: item => item,
		keyOf: item => item.key,
		cell: item => {
			const slot = ItemSlot.create(item, { light: true, note: 'Clique para recuperar na mochila' });
			slot.classList.add('rb-item');
			slot.title = 'Recuperar ' + (DB.getItemInfo(item.ITID)?.identifiedDisplayName || `item ${item.ITID}`);
			slot.addEventListener('click', () => recover(item.key));
			return slot;
		},
		empty: ({ total }) => !entries.length ? 'Nenhum item descartado.' : !total ? 'Nada com esse nome.' : 'Nenhum item passa nos filtros avançados.',
	});
	const count = $('.rb-count');
	if (count) count.textContent = `${entries.length} / ${LIMIT}`;
	if (!entries.length) status('Nenhum item descartado.');
}

async function refresh() {
	const reply = await request('listar');
	const [result, payload] = reply.split('|');
	if (result !== 'ok') throw new Error(payload || 'Não foi possível consultar os descartes.');
	entries = payload ? payload.split(';').filter(Boolean).map(row => parseItem(row.split(':'))).sort((a, b) => b.key - a.key) : [];
	render();
}

async function recover(key) {
	if (busy) return;
	busy = true;
	status('Recuperando...');
	try {
		const reply = await request(`recuperar ${key}`);
		if (!reply.startsWith('ok|')) throw new Error(reply.split('|')[1] || 'Falha ao recuperar.');
		await refresh();
		status('Item recuperado na mochila.', 'ok');
	} catch (error) { fail(error.message); }
	finally { busy = false; }
}

/** `confirmado`: o jogador disse sim no diálogo do menu do item (#1282): item com carta passa. */
async function discard(item, amount = item?.count || 1, confirmado = false) {
	if (!item || busy) return;
	if (globalThis.__itemMarks?.isLocked?.(item)) { fail('Item travado. Destrave antes de descartar.'); return; }
	const card = globalThis.__itemGuard?.cardLock?.(item);   // #1282
	if (card && !confirmado) { fail('Item com carta está protegido. Para descartar mesmo assim: clique direito nele → Descartar…'); return; }
	if (item.PlaceETCTab) { fail('Item favorito. Tire dos Favoritos antes de descartar.'); return; }
	if (item.WearState) { fail('Retire o equipamento antes de descartar.'); return; }
	busy = true;
	status('Descartando...');
	try {
		const reply = await request(`descartar ${item.index} ${amount}${confirmado ? ' 1' : ''}`);
		if (!reply.startsWith('ok|')) throw new Error(reply.split('|')[1] || 'Falha ao descartar.');
		if (open) await refresh();
		status('Item guardado em Descartes recuperáveis.', 'ok');
	} catch (error) { fail(error.message); }
	finally { busy = false; }
}

/** Vários itens (#1629), com uma confirmação só. `itens` do jogo; pilha vai inteira. */
async function discardMany(itens) {
	if (busy || !component) return;
	const fora = i => globalThis.__itemMarks?.isLocked?.(i) || globalThis.__itemGuard?.cardLock?.(i) || i.PlaceETCTab || i.WearState;
	const vai = itens.filter(i => !fora(i)), sobra = itens.length - vai.length;
	if (!vai.length) { fail('Nenhum desses itens pode ser descartado: travado, favorito, equipado ou com carta.'); return; }
	const n = (q, a, b) => `${q.toLocaleString('pt-BR')} ${q === 1 ? a : b}`, nomes = vai.slice(0, 6).map(i => `${itemName(i)}${(i.count || 1) > 1 ? ` ×${i.count.toLocaleString('pt-BR')}` : ''}`).join(', ');
	const sai = Math.max(0, entries.length + vai.length - LIMIT);
	if (!await UiTheme.winConfirm(component, { title: `Descartar ${n(vai.length, 'item', 'itens')}?`, ok: 'Descartar', danger: true, text: [
		`${nomes}${vai.length > 6 ? ` e mais ${vai.length - 6}` : ''}.`,
		`Vão para os Descartes recuperáveis, que guardam os últimos ${LIMIT}${vai.length > LIMIT || (open && sai) ? '. Passa do limite: os mais antigos são apagados de vez' : ''}.`,
		sobra ? `${n(sobra, 'fica', 'ficam')} de fora: travado, favorito, equipado ou com carta.` : '',
	] })) return;
	busy = true;
	let foi = 0, por = '';
	for (const i of vai) {
		status(`Descartando ${foi + 1} de ${vai.length}...`);
		try {
			const reply = await request(`descartar ${i.index} ${i.count || 1}`);
			if (reply.startsWith('ok|')) foi++; else por ||= reply.split('|')[1] || 'recusado';
		} catch (error) { por ||= error.message; break; }
	}
	busy = false;
	try { if (open) await refresh(); } catch (_e) { /* a lista fica para a próxima abertura */ }
	status(`${n(foi, 'item guardado', 'itens guardados')} em Descartes recuperáveis.${foi < vai.length ? ` ${n(vai.length - foi, 'ficou', 'ficaram')}: ${por}` : ''}`, foi < vai.length ? 'error' : 'ok');
}

function show(value) {
	open = value;
	const root = component?.getRoot();
	root?.querySelector('#InventoryV3')?.classList.toggle('rb-open', value);
	const button = $('.rb-toggle');
	button?.setAttribute('aria-pressed', String(value));
	if (value) { status('Carregando...'); refresh().catch(error => status(error.message)); }
}

function attach(inventory) {
	component = inventory;
	const root = inventory.getRoot();
	if (!root || root.querySelector('.rb-toggle')) return;
	const title = root.querySelector('#InventoryV3 .titlebar .right');
	const panel = root.querySelector('#InventoryV3 .panel');
	if (!title || !panel) return;
	const button = document.createElement('button');
	button.type = 'button';
	button.className = 'rb-toggle';
	button.textContent = '🗑';
	button.title = 'Descartes recuperáveis';
	button.setAttribute('aria-label', 'Abrir descartes recuperáveis');
	button.addEventListener('click', () => show(!open));
	title.insertBefore(button, title.querySelector('.mini'));
	DragLote.destino(button, { de: ['Inventory'], marca: e => button.classList.toggle('solta', !!e), soltar: l => discardMany(DragLote.vivos(l, i => inventory.getItemByIndex(i))) });
	const area = document.createElement('section');
	area.className = 'rb-area';
	area.innerHTML = '<div class="rb-head"><strong>Descartes recuperáveis</strong><span class="rb-count"></span></div><p class="rb-hint">Clique no item para recuperar. Ao descartar o 101º, o mais antigo é eliminado.</p><div class="rb-tools"><input data-ui-search class="rb-search" type="text" placeholder="Filtrar os descartes..." spellcheck="false"></div><div class="rb-grid"></div><div class="rb-status" role="status"></div>';
	panel.before(area);
	// #212: grade padrão (UI-PADROES.md → "Grade de itens")
	ItemGrid.register('rb', {
		label: 'Descartes recuperáveis',
		host: () => component?.getRoot()?.querySelector('#InventoryV3 .rb-area'),
		refresh: () => render(),
		items: () => entries,
	});
	const search = area.querySelector('.rb-search');
	globalThis.__uiTheme?.search(search); // campo de busca único (#555)
	for (const type of ['keydown', 'keyup', 'keypress']) search.addEventListener(type, event => event.stopPropagation());
	search.addEventListener('input', () => render());
	search.addEventListener('mousedown', event => event.stopPropagation());
	ItemGrid.controls('rb', area.querySelector('.rb-tools'), { sort: true });
	const style = document.createElement('style');
	style.textContent = `
#InventoryV3 .rb-toggle { width: 24px; height: 24px; padding: 0; border: 1px solid var(--ui-line-2); border-radius: min(5px, var(--ui-r-max, 99px)); background: var(--ui-panel); color: var(--ui-warn); font: calc(var(--ui-fs) + 3px) var(--ui-font); }
#InventoryV3 .rb-toggle:hover, #InventoryV3 .rb-toggle.solta, #InventoryV3 .rb-toggle[aria-pressed="true"] { background: var(--ui-bg); }
#InventoryV3 .rb-area { display: none; flex: 1; min-height: 0; background: var(--ui-bg); color: var(--ui-tx); font: calc(var(--ui-fs) - 2px) var(--ui-font); }
#InventoryV3.rb-open .rb-area { display: flex; flex-direction: column; }
#InventoryV3.rb-open .panel, #InventoryV3.rb-open .footer { display: none !important; }
#InventoryV3 .rb-head { display: flex; justify-content: space-between; padding: 9px 10px 5px; font-size: calc(var(--ui-fs) - 1px); color: var(--ui-zeny); }
#InventoryV3 .rb-hint { margin: 0; padding: 0 10px 7px; color: var(--ui-tx-2); }
#InventoryV3 .rb-grid { flex: 1; min-height: 160px; overflow: auto; display: grid; align-content: start; justify-content: start; grid-template-columns: repeat(auto-fill, 40px); grid-auto-rows: 40px; background-image: var(--ui-cell); }
#InventoryV3 .rb-area { position: relative; }
#InventoryV3 .rb-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 0 8px 6px; }
#InventoryV3 .rb-tools > .ui-search { flex: 1 1 100px; min-width: 80px; height: 24px; padding: 0 4px 0 7px; font: calc(var(--ui-fs) - 2px) var(--ui-font); }
#InventoryV3 .rb-item { width: 36px; height: 36px; margin: 2px; cursor: pointer; }
#InventoryV3 .rb-status { min-height: 24px; padding: 5px 9px; border-top: 1px solid var(--ui-line); color: var(--ui-tx-2); }
`;
	root.append(style);
	root.querySelector('#InventoryV3')?.classList.toggle('rb-open', open);
}

globalThis.__recycleBin = { attach, discard, discardMany, setTransport: fn => { ask = fn; } };
