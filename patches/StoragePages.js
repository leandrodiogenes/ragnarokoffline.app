/**
 * UI/Components/Storage/StoragePages.js — barra lateral de páginas da Kafra (StorageV3).
 *
 * Página 1 = depósito normal (openstorage); página n = openstorage2 ID n-1 (mod storage-pages,
 * que declara as páginas no inter_server.yml e cria o @kafrapage). Nomes, ícones, cores, ordem
 * e quais páginas aparecem são do CLIENT (Preferences 'StoragePages'), então renomear não pede
 * reiniciar o servidor.
 *
 * Qual página está aberta: decidida no INÍCIO da lista de cada depósito (SPLIT_SEND_ITEMLIST_SET
 * invType 2, "Storage" = 1, "Storage N" = N), que o servidor manda logo antes dos itens e da
 * contagem — assim a contagem nunca cai na página errada. Se a janela ainda está aberta nesse
 * momento, o engine fecha antes (não mistura itens). Sem esse pacote, ao abrir: página pedida
 * pelo clique, senão 1. Eventos recentes ficam em globalThis.__storagePagesLog (memória).
 *
 * Aba lembrada por página (#232): `meta[página].tab` = última aba CLICADA nela; nunca clicada =
 * Itens (0). Passar pela página sem clicar (índice, mover itens) não muda nada.
 *
 * Última página aberta: `pref.last` (as idas e vindas da fila não contam); o atalho de teclado
 * do storage abre nela (`stLastPage`).
 *
 * Arrastar para o botão de uma página (#60): item da Kafra vai para aquela página (retira →
 * troca → guarda → volta); item da Mochila é guardado nela (troca → guarda → volta). Pilha
 * inteira; Shift ao soltar pede a quantidade. Os pedidos entram numa fila (`enqueue`), então
 * dá para arrastar vários seguidos. A fila também serve ao "Guardar repetidos" (#174).
 *
 * Arrastar a própria página (#239) muda a ordem da lista (`pref.list`); a linha azul mostra
 * onde ela vai cair. Soltar fora da lista ou Esc não muda nada.
 *
 * Índice das páginas (#174): a cada contagem da página aberta, guarda {ITID: qtd} dela em
 * Preferences 'StoragePagesIndex' (por conta). `stIndex()` devolve o índice e
 * `stReindex()` visita as páginas visíveis em sequência para atualizar tudo.
 *
 * Ligado pelo scripts/mochila/storage.py (StorageCommon.js + Engine/MapEngine/Storage.js).
 */
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import Preferences from 'Core/Preferences.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import { searchItems } from 'Plugins/Ragnarok/PluginWindows.mjs';
import AutoStoreWindow from 'UI/Components/AutoSellWindow/AutoStoreWindow.js';
import { runNow } from 'UI/Components/AutoSellWindow/AutoStorePane.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import InputBox from 'UI/Components/InputBox/InputBox.js';
import Session from 'Engine/SessionStorage.js';
import ClientData from 'Plugins/Ragnarok/ClientData.mjs';

export const MAX_PAGES = 20;
const MIN_SLOTS = 100, MAX_SLOTS = 5000; // limites do @kafraslots (servidor: inventario/kafra.cpp e MAX_STORAGE)
const COLORS = ['#2f66c8', '#2e9b6a', '#c8792f', '#a24fc4', '#c83f5b', '#3a9fb0', '#7d8a2e', '#6b7385'];

// Um só para todas as versões da janela (a V0 e a V3 são criadas juntas).
const pref = Preferences.get('StoragePages', { list: [1, 2, 3, 4], meta: {}, folded: false }, 1.0);
if (!Array.isArray(pref.list) || !pref.list.length) pref.list = [1];
if (!pref.meta || typeof pref.meta !== 'object') pref.meta = {};
if (pref.list.indexOf(1) === -1) pref.list.unshift(1);
const views = [];   // redesenho de cada janela
const watchers = new Set();
/**
 * Nome, ícone, cor e ordem dos depósitos, como o jogador escolheu na Kafra, para qualquer janela (épico 97). Sem import: `globalThis.__paginasKafra`.
 *   Paginas.order()   Paginas.name(id, reserva)   Paginas.icon(id) = id de item ou 0   Paginas.color(id)   const parar = Paginas.watch(fn)
 */
export const Paginas = {
	order: () => pref.list.slice(),
	name: (id, fallback) => pref.meta[id]?.name || fallback || `Storage ${id}`,
	icon: id => Number(pref.meta[id]?.icon) || 0,
	color: id => pref.meta[id]?.color || COLORS[(id - 1) % COLORS.length],
	watch: fn => { watchers.add(fn); return () => watchers.delete(fn); },
};
globalThis.__paginasKafra = Paginas;
const changed = () => watchers.forEach(fn => { try { fn(); } catch (e) { console.error('[StoragePages]', e); } });

// #280: as páginas no banco, por conta. Vagas usadas, última página e barra recolhida ficam locais.
// Chaves: list = ordem; p<N>.name|icon|color|tab.
const FIELDS = ['name', 'icon', 'color', 'tab'];
ClientData.bind('pages', {
	owner: () => Number(Session.AID) || 0,
	read() {
		const out = {};
		for (const id of Object.keys(pref.meta)) for (const f of FIELDS) {
			const v = pref.meta[id]?.[f];
			if (v === undefined || v === null || v === '') continue;
			const text = ClientData.pack(v);
			if (text.length <= 190) out[`p${id}.${f}`] = text;
		}
		const order = pref.list.join(',');
		if (Object.keys(out).length || order !== '1,2,3,4') out.list = order;   // nunca mexeu: nada a guardar
		return out;
	},
	apply(data) {
		const ids = String(data.list || '').split(',').map(Number).filter((n, i, all) => n >= 1 && n <= MAX_PAGES && all.indexOf(n) === i);
		if (ids.length) pref.list.splice(0, pref.list.length, ...(ids.includes(1) ? ids : [1, ...ids]));
		for (const id of Object.keys(pref.meta)) for (const f of FIELDS) delete pref.meta[id][f];
		for (const key of Object.keys(data)) {
			const m = /^p(\d+)\.(name|icon|color|tab)$/.exec(key);
			if (!m) continue;
			const text = ClientData.unpack(data[key]), page = pref.meta[m[1]] || (pref.meta[m[1]] = {});
			page[m[2]] = m[2] === 'icon' || m[2] === 'tab' ? Number(text) || 0 : text;
		}
		try { pref.save(); } catch (_e) { /* cheio */ }
		views.forEach(draw => { try { draw(); } catch (_e) { /* janela ainda não montada */ } });
		changed();
	},
});

export function installPages(Component) {
	let root = null, side = null, list = null, menu = null, picker = null;
	let cur = 1, pending = 0, listName = null, switchAt = 0, editing = 0, saveT = 0;
	const iconCache = {};

	const meta = id => pref.meta[id] || (pref.meta[id] = {});
	const nameOf = id => meta(id).name || `Storage ${id}`;
	const colorOf = id => meta(id).color || COLORS[(id - 1) % COLORS.length];
	const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { pref.save(); ClientData.touch('pages'); } catch (_e) {} changed(); }, 300); };
	const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
	const scale = () => Component.scale || 1;
	// teclado digitado aqui nao pode virar atalho do jogo; clique nao pode arrastar a janela
	const guard = node => {
		['keydown', 'keyup', 'keypress'].forEach(t => node.addEventListener(t, e => e.stopPropagation()));
		node.addEventListener('mousedown', e => e.stopImmediatePropagation());
	};

	function setTitle() {
		const t = root && root.querySelector('.titlebar .text');
		if (t) t.textContent = nameOf(cur);
	}

	function loadIcon(id, img) {
		if (iconCache[id]) { img.src = iconCache[id]; return; }
		const info = DB.getItemInfo(id);
		if (!info || !info.identifiedResourceName) return;
		Client.loadFile(`${DB.INTERFACE_PATH}item/${info.identifiedResourceName}.bmp`, url => {
			if (url) { iconCache[id] = url; img.src = url; }
		});
	}

	function badge(id) {
		const b = el('span', 'sp-n');
		const ic = meta(id).icon;
		if (ic) {
			b.classList.add('ic');
			b.style.borderColor = colorOf(id);
			const img = el('img'); img.alt = ''; img.draggable = false;  // arrasta a página, não a figura
			loadIcon(ic, img);
			b.appendChild(img);
		} else {
			b.style.background = colorOf(id);
			b.textContent = id;
		}
		return b;
	}

	function render() {
		if (!list) return;
		globalThis.__kafraLote?.sync?.();  // #241: nomes e ordem dos destinos
		side.classList.toggle('folded', !!pref.folded);
		side.querySelector('.sp-fold').textContent = pref.folded ? '»' : '«';
		side.querySelector('.sp-fold').title = pref.folded ? 'Expandir' : 'Recolher';
		list.textContent = '';
		for (const id of pref.list) {
			const row = el('div', 'sp-pg' + (id === cur ? ' on' : ''));
			row.dataset.id = id;
			row.draggable = editing !== id;  // #239
			row.title = pref.folded ? nameOf(id) : '';
			row.appendChild(badge(id));
			const t = el('div', 'sp-t');
			if (editing === id) {
				const inp = el('input', 'sp-edit');
				inp.value = nameOf(id); inp.maxLength = 24;
				guard(inp);
				inp.addEventListener('keydown', e => {
					if (e.key === 'Enter') commitName(id, inp.value);
					else if (e.key === 'Escape') { editing = 0; render(); }
				});
				inp.addEventListener('blur', () => { if (editing === id) commitName(id, inp.value); });
				t.appendChild(inp);
				setTimeout(() => { inp.focus(); inp.select(); }, 0);
			} else {
				t.appendChild(el('div', 'sp-name', nameOf(id)));
			}
			const m = meta(id);
			const mt = el('div', 'sp-meta');
			const bar = el('div', 'sp-bar'), fill = el('i');
			const pct = m.max ? Math.min(100, Math.round((m.used || 0) / m.max * 100)) : 0;
			fill.style.width = pct + '%';
			if (pct > 90) fill.classList.add('full');
			bar.appendChild(fill);
			mt.appendChild(bar);
			mt.appendChild(el('small', '', m.max ? String(m.used || 0) : '–'));
			t.appendChild(mt);
			row.appendChild(t);
			list.appendChild(row);
		}
		const add = side.querySelector('.sp-add');
		add.style.display = pref.list.length < MAX_PAGES ? '' : 'none';
	}

	function commitName(id, value) {
		const v = String(value || '').trim();
		if (v) meta(id).name = v.slice(0, 24); else delete meta(id).name;
		editing = 0; save(); render(); setTitle();
	}

	function goPage(n) {
		if (!n || n === cur || editing) return;
		const now = Date.now();
		if (now - switchAt < 700) return;
		switchAt = now;
		pending = n;
		trace('go', n);
		if (typeof Component.onClosePressed === 'function') Component.onClosePressed();
		ChatBox.onRequestTalk('', '@kafrapage ' + n, ChatBox.TYPE.PUBLIC);
	}

	function addPage() {
		for (let id = 2; id <= MAX_PAGES; id++) {
			if (pref.list.indexOf(id) === -1) {
				pref.list.push(id); save(); render(); goPage(id);
				return;
			}
		}
	}

	function closeMenus() {
		if (menu) { menu.remove(); menu = null; }
		if (picker) { picker.remove(); picker = null; }
	}

	// posicao local (px da janela, sem a escala da UI) a partir de um ponto da tela
	function place(node, clientX, clientY) {
		const S = root.querySelector('#Storage');
		const r = S.getBoundingClientRect();
		const s = scale();
		node.style.left = Math.max(4, (clientX - r.left) / s) + 'px';
		node.style.top = Math.max(4, (clientY - r.top) / s) + 'px';
		S.appendChild(node);
		// nao deixa sair pela direita/baixo da janela
		const w = S.offsetWidth, h = S.offsetHeight;
		if (node.offsetLeft + node.offsetWidth > w - 4) node.style.left = Math.max(4, w - node.offsetWidth - 4) + 'px';
		if (node.offsetTop + node.offsetHeight > h - 4) node.style.top = Math.max(4, h - node.offsetHeight - 4) + 'px';
	}

	function openMenu(id, e) {
		closeMenus();
		menu = el('div', 'sp-menu');
		guard(menu);
		const item = (label, fn, off) => {
			const d = el('div', 'sp-mi' + (off ? ' off' : ''), label);
			if (!off) d.addEventListener('click', () => { closeMenus(); fn(); });
			menu.appendChild(d);
		};
		item('Renomear', () => { editing = id; render(); });
		item('Escolher ícone…', () => openPicker(id, e));
		if (meta(id).icon) item('Remover ícone', () => { delete meta(id).icon; save(); render(); });
		const sw = el('div', 'sp-sw');
		COLORS.forEach(c => {
			const i = el('i'); i.style.background = c;
			if (c === colorOf(id)) i.classList.add('on');
			i.addEventListener('click', () => { meta(id).color = c; save(); closeMenus(); render(); });
			sw.appendChild(i);
		});
		menu.appendChild(sw);
		menu.appendChild(el('hr'));
		const ix = pref.list.indexOf(id);
		item('↑ Mover para cima', () => { pref.list.splice(ix, 1); pref.list.splice(ix - 1, 0, id); save(); render(); }, ix <= 0);
		item('↓ Mover para baixo', () => { pref.list.splice(ix, 1); pref.list.splice(ix + 1, 0, id); save(); render(); }, ix >= pref.list.length - 1);
		menu.appendChild(el('hr'));
		item('O que mora aqui…', () => globalThis.__kafraOrganizar?.open({ tab: 'homes', page: id }));  // #244
		item('Slots por depósito…', () => openSlots(e));
		item('Ocultar página', () => { pref.list.splice(pref.list.indexOf(id), 1); save(); render(); }, id === 1 || id === cur);
		place(menu, e.clientX, e.clientY);
	}

	/** Limite de itens de TODAS as páginas (servidor: @kafraslots, só GM; responde no chat e reenvia a contagem). */
	function openSlots(e) {
		closeMenus();
		picker = el('div', 'sp-picker');
		guard(picker);
		picker.appendChild(el('div', 'sp-ph', `Slots por depósito (${MIN_SLOTS} a ${MAX_SLOTS})`));
		const inp = el('input', 'sp-ps');
		inp.type = 'number'; inp.min = MIN_SLOTS; inp.max = MAX_SLOTS;
		inp.value = meta(cur).max || 2000;
		picker.appendChild(inp);
		const hint = el('div', 'sp-pe', 'Vale para todos. Enter salva.');
		picker.appendChild(hint);
		inp.addEventListener('keydown', ev => {
			if (ev.key === 'Escape') { closeMenus(); return; }
			if (ev.key !== 'Enter') return;
			const n = Number(inp.value);
			if (!Number.isInteger(n) || n < MIN_SLOTS || n > MAX_SLOTS) { hint.textContent = `Use de ${MIN_SLOTS} a ${MAX_SLOTS}.`; return; }
			closeMenus();
			ChatBox.onRequestTalk('', '@kafraslots ' + n, ChatBox.TYPE.PUBLIC);
		});
		place(picker, e.clientX, e.clientY);
		setTimeout(() => { inp.focus(); inp.select(); }, 0);
	}

	function openPicker(id, e) {
		closeMenus();
		picker = el('div', 'sp-picker');
		guard(picker);
		picker.appendChild(el('div', 'sp-ph', 'Ícone de "' + nameOf(id) + '"'));
		const inp = el('input', 'sp-ps');
		inp.placeholder = 'Nome ou ID do item...';
		inp.maxLength = 40;
		const res = el('div', 'sp-pr');
		picker.appendChild(inp);
		picker.appendChild(res);
		let t = 0;
		const run = () => {
			res.textContent = '';
			const found = searchItems(inp.value, 40);
			if (!found.length) { res.appendChild(el('div', 'sp-pe', inp.value.trim() ? 'Nada encontrado' : 'Digite pra buscar')); return; }
			for (const it of found) {
				const row = el('div', 'sp-po');
				const img = el('img'); img.alt = '';
				loadIcon(it.id, img);
				row.appendChild(img);
				row.appendChild(el('span', '', it.name || ('Item #' + it.id)));
				row.appendChild(el('small', '', '#' + it.id));
				row.addEventListener('click', () => { meta(id).icon = it.id; save(); closeMenus(); render(); });
				res.appendChild(row);
			}
		};
		inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 150); });
		inp.addEventListener('keydown', ev => { if (ev.key === 'Escape') closeMenus(); });
		run();
		place(picker, e.clientX, e.clientY);
		setTimeout(() => inp.focus(), 0);
	}

	/** Monta a barra lateral e embrulha toolbar+painel numa coluna (chamado no init). */
	Component.stInit = function stInit(r) {
		root = r;
		const S = r.querySelector('#Storage');
		const tb = r.querySelector('.st-toolbar');
		const panel = r.querySelector('.panel');
		if (!S || !tb || !panel) return;
		const body = el('div', 'sp-body');
		side = el('div', 'sp-side');
		const main = el('div', 'sp-main');
		S.insertBefore(body, tb);
		body.appendChild(side);
		body.appendChild(main);
		main.appendChild(tb);
		main.appendChild(panel);

		// Barra de titulo: Executar (Auto Store agora), Auto Store (janela de regras) e X (fechar).
		const tbar = r.querySelector('.titlebar');
		if (tbar) {
			const tb = el('div', 'sp-tb');
			const msg = el('span', 'sp-tbmsg');
			const run = el('button', 'sp-tbb', '▶ Executar');
			run.title = 'Guardar e repor agora pelas regras do Auto Store';
			const cfg = el('button', 'sp-tbb', 'Auto Store');
			cfg.title = 'Abrir as regras do Auto Store';
			const x = el('button', 'sp-x', '✕');
			x.title = 'Fechar';
			let msgT = 0;
			const say = text => { msg.textContent = text; clearTimeout(msgT); msgT = setTimeout(() => { msg.textContent = ''; }, 5000); };
			run.addEventListener('click', async () => {
				if (run.disabled) return;
				run.disabled = true;
				say('Executando…');
				try { say(await runNow()); } catch (e) { say(e?.message || 'Falhou.'); } finally { run.disabled = false; }
			});
			cfg.addEventListener('click', () => AutoStoreWindow.toggle());
			x.addEventListener('click', () => { if (typeof Component.onClosePressed === 'function') Component.onClosePressed(); });
			tb.append(msg, run, cfg, x);
			guard(tb);
			tbar.appendChild(tb);
		}

		const head = el('div', 'sp-head');
		head.appendChild(el('span', '', 'Depósitos'));
		const fold = el('button', 'sp-fold');
		head.appendChild(fold);
		side.appendChild(head);
		list = el('div', 'sp-list');
		side.appendChild(list);
		const add = el('button', 'sp-add');
		add.appendChild(el('b', '', '+'));
		add.appendChild(el('span', 'lbl', ' Nova página'));
		add.title = 'Mostrar mais uma página do depósito';
		side.appendChild(add);
		guard(side);

		fold.addEventListener('click', () => { pref.folded = !pref.folded; save(); render(); });
		add.addEventListener('click', addPage);
		list.addEventListener('click', e => {
			const row = e.target.closest('.sp-pg');
			if (row && !e.target.closest('input')) goPage(+row.dataset.id);
		});
		// #239: arrastar a página muda a ordem. O tipo próprio no dataTransfer separa do arrastar item
		const PAGE = 'application/x-ro-storage-page';
		const isPage = e => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes(PAGE);
		const clearMarks = () => list.querySelectorAll('.sp-pg').forEach(n => n.classList.remove('drop', 'ins-before', 'ins-after', 'dragging'));
		/** Onde cai, pela altura do mouse: { row, after } (vale também entre as linhas e abaixo da última). */
		const slotAt = y => {
			const rows = Array.from(list.querySelectorAll('.sp-pg'));
			for (const row of rows) {
				const r = row.getBoundingClientRect();
				if (y < r.top + r.height / 2) return { row, after: false };
			}
			return { row: rows[rows.length - 1], after: true };
		};
		list.addEventListener('dragstart', e => {
			const row = e.target.closest?.('.sp-pg');
			if (!row || editing) { e.preventDefault(); return; }
			e.stopPropagation();
			closeMenus();
			e.dataTransfer.setData(PAGE, row.dataset.id);
			e.dataTransfer.effectAllowed = 'move';
			row.classList.add('dragging');
		});
		list.addEventListener('dragend', clearMarks);
		list.addEventListener('dragover', e => {
			if (!isPage(e)) return;
			e.preventDefault(); e.stopImmediatePropagation();
			e.dataTransfer.dropEffect = 'move';
			const { row, after } = slotAt(e.clientY);
			list.querySelectorAll('.sp-pg').forEach(n => {
				n.classList.toggle('ins-before', n === row && !after);
				n.classList.toggle('ins-after', n === row && after);
			});
		});
		list.addEventListener('dragleave', e => {
			if (isPage(e) && !list.contains(e.relatedTarget)) list.querySelectorAll('.sp-pg').forEach(n => n.classList.remove('ins-before', 'ins-after'));
		});
		list.addEventListener('drop', e => {
			if (!isPage(e)) return;
			e.preventDefault(); e.stopImmediatePropagation();
			const id = Number(e.dataTransfer.getData(PAGE)), from = pref.list.indexOf(id);
			const { row, after } = slotAt(e.clientY);
			clearMarks();
			if (from === -1 || !row) return;
			let to = pref.list.indexOf(+row.dataset.id) + (after ? 1 : 0);
			if (to > from) to--;   // tirar a página antes desloca o resto
			if (to === from) return;
			pref.list.splice(from, 1);
			pref.list.splice(to, 0, id);
			save(); render();
		});
		// #60: soltar item no botão da página
		const rowOf = e => e.target.closest?.('.sp-pg');
		list.addEventListener('dragover', e => {
			const row = rowOf(e);
			if (!row) return;
			e.preventDefault(); e.stopImmediatePropagation();
			list.querySelectorAll('.sp-pg.drop').forEach(n => { if (n !== row) n.classList.remove('drop'); });
			row.classList.add('drop');
		});
		list.addEventListener('dragleave', e => {
			const row = rowOf(e);
			if (row && !row.contains(e.relatedTarget)) row.classList.remove('drop');
		});
		list.addEventListener('drop', e => {
			const row = rowOf(e);
			list.querySelectorAll('.sp-pg.drop').forEach(n => n.classList.remove('drop'));
			if (!row) return;
			e.preventDefault(); e.stopImmediatePropagation();
			let data = null;
			try { data = JSON.parse(e.dataTransfer.getData('Text')); } catch (_e) { return; }
			const item = data?.data || null;
			if (data?.type !== 'item' || !item || (data.from !== 'Storage' && data.from !== 'Inventory')) return;
			dropOnPage(+row.dataset.id, data.from, item, e.shiftKey);
		});
		list.addEventListener('dblclick', e => {
			const row = e.target.closest('.sp-pg');
			if (row && !pref.folded) { editing = +row.dataset.id; render(); }
		});
		side.addEventListener('contextmenu', e => {
			e.preventDefault(); e.stopPropagation();
			const row = e.target.closest('.sp-pg');
			if (row) openMenu(+row.dataset.id, e);
		});
		// clique fora do menu/seletor fecha
		S.addEventListener('mousedown', e => {
			if ((menu && menu.contains(e.target)) || (picker && picker.contains(e.target))) return;
			closeMenus();
		}, true);
		render();
	};

	views.push(() => { render(); setTitle(); });

	// Diagnostico: ultimos eventos em globalThis.__storagePagesLog (so na memoria; #281).
	const dbg = globalThis.__storagePagesLog = [];
	function trace(ev, extra) {
		try {
			dbg.push([Date.now() % 1e7, ev, cur, pending, listName, extra === undefined ? '' : extra]);
			if (dbg.length > 120) dbg.splice(0, dbg.length - 120);
		} catch (_e) {}
	}
	Component.stTrace = trace;

	function setPage(page, why) {
		cur = Math.min(Math.max(1, page || 1), MAX_PAGES);
		if (pref.list.indexOf(cur) === -1) { pref.list.push(cur); save(); }  // aberta por @kafrapage digitado
		if (!queued && pref.last !== cur) { pref.last = cur; save(); }  // última aberta pelo jogador
		editing = 0;
		Component.stSetTab?.(Number(meta(cur).tab) || 0);  // #232: antes de os itens chegarem
		trace('page', why);
		render();
		setTitle();
		globalThis.__kafraLote?.pageChanged?.();  // #241: as marcas são da página
		globalThis.__kafraOrganizar?.itensMudaram?.('page');  // #1026: "Este depósito" é a página aberta
		pageChanged = true;  // a venda da Kafra relista quando a contagem da página chegar
		globalThis.__inventarioPlus?.syncControls?.('st');
	}

	/** Última página aberta (se foi ocultada da lista, a 1). */
	Component.stLastPage = () => (pref.list.indexOf(pref.last) !== -1 ? pref.last : 1);

	/** #232: o jogador clicou numa aba: é a desta página. */
	Component.stTabPicked = function stTabPicked(idx) {
		meta(cur).tab = idx;
		save();
	};

	/**
	 * Início da lista de um depósito (SPLIT_SEND_ITEMLIST_SET invType 2): é o servidor dizendo
	 * QUAL depósito vem a seguir, logo antes dos itens e da contagem dele. A página é decidida
	 * AQUI, então a contagem que vem depois é sempre atribuída à página certa.
	 */
	Component.stOnListName = function stOnListName(name) {
		listName = String(name || '');
		const m = /(\d+)\s*$/.exec(listName);
		pending = 0;
		setPage(m ? +m[1] : 1, 'name');
	};

	/** Janela abriu (1º COUNTINFO com ela fechada). Sem nome do servidor: página pedida ou 1. */
	Component.stOnOpen = function stOnOpen() {
		trace('open');
		if (listName === null) setPage(pending || 1, 'fallback');
		pending = 0;
		render();
		setTitle();
	};

	/** Contagem do depósito aberto (abertura e a cada item guardado/retirado). */
	Component.stOnCount = function stOnCount(used, max) {
		trace('count', used);
		countSeen++;
		snapshotSoon();
		if (pageChanged) { pageChanged = false; globalThis.__lojaWindow?.onStoragePage?.(); }
		const m = meta(cur);
		if (m.used === used && m.max === max) return;
		m.used = used; m.max = max;
		save(); render();
	};

	// ---- Menu do item (ItemMenu): páginas e "Mover para a página" ----
	let countSeen = 0, queue = Promise.resolve(), queued = 0, pageChanged = false;
	/** Fila de operações entre páginas: uma por vez, na ordem pedida. */
	function enqueue(fn) {
		queued++;
		const run = queue.then(fn).finally(() => { queued--; });
		queue = run.catch(() => {});
		return run;
	}
	Component.stEnqueue = enqueue;
	Component.stBusy = () => queued > 0;
	const sleep = ms => new Promise(r => setTimeout(r, ms));
	async function waitFor(fn, ms) {
		const t0 = Date.now();
		while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await sleep(50); }
		return null;
	}
	const isOpen = () => !!(Component._host && Component._host.isConnected && Component._host.style.display !== 'none');
	const sigOf = it => globalThis.__itemMarks?.signature?.(it) || String(it.ITID);

	Component.stPages = () => ({ cur, list: pref.list.map(id => ({ id, name: nameOf(id) })) });

	// ---- Índice das páginas (#174) ----
	const index = Preferences.get('StoragePagesIndex', { byAccount: {} }, 1.0);
	if (!index.byAccount || typeof index.byAccount !== 'object') index.byAccount = {};
	const accountIndex = () => {
		const aid = String(Session.AID || 0);
		return index.byAccount[aid] || (index.byAccount[aid] = {});
	};
	let snapT = 0, idxSaveT = 0;
	function snapshot() {
		if (!isOpen() || typeof Component.stList !== 'function') return;
		const counts = {};
		for (const it of Component.stList()) if (it) counts[it.ITID] = (counts[it.ITID] || 0) + (it.count || 1);
		accountIndex()[cur] = { at: Date.now(), items: counts };
		clearTimeout(idxSaveT);
		idxSaveT = setTimeout(() => { try { index.save(); } catch (_e) {} }, 500);
	}
	function snapshotSoon() { clearTimeout(snapT); snapT = setTimeout(snapshot, 300); }
	/** { página: { at, items: { ITID: qtd } } } da conta logada (página aberta = ao vivo). */
	Component.stIndex = () => { snapshot(); return accountIndex(); };
	/** Vagas ocupadas numa página que não está aberta (o servidor avisa depois de um lote). */
	Component.stSetUsed = (page, used) => {
		if (page === cur && isOpen()) return;
		meta(page).used = used;
		save(); render();
	};
	/** #240: um lote pôs `items` ({ITID: qtd}) na página. */
	Component.stIndexAdd = (page, items) => {
		const entry = accountIndex()[page];
		if (entry?.items) for (const [id, n] of Object.entries(items)) entry.items[id] = (entry.items[id] || 0) + n;
		clearTimeout(idxSaveT);
		idxSaveT = setTimeout(() => { try { index.save(); } catch (_e) {} }, 500);
	};
	/** Visita as páginas visíveis para atualizar o índice; volta para a página de origem. */
	Component.stReindex = () => enqueue(async () => {
		if (!isOpen()) { say('Abra a Kafra para atualizar o índice.', true); return; }
		const from = cur;
		for (const id of pref.list) {
			if (!await openPage(id)) { say(`Índice: a página ${nameOf(id)} não abriu.`, true); continue; }
			await sleep(150);
			snapshot();
		}
		await openPage(from);
		say(`Índice da Kafra atualizado (${pref.list.length} páginas).`);
	});

	/**
	 * Move o item (pilha inteira) do depósito aberto para a página `target`:
	 * retira para a mochila → troca de página → guarda → volta para a página de origem.
	 * Não existe mover direto entre depósitos no servidor; se algo falhar no meio, o
	 * item fica na mochila (nunca some) e o chat avisa.
	 */
	const say = (t, err) => ChatBox.addText(t, err ? ChatBox.TYPE.ERROR : ChatBox.TYPE.INFO, ChatBox.FILTER.PUBLIC_LOG);
	function labelOf(item) {
		try { const d = document.createElement('div'); d.innerHTML = DB.getItemName(item); return d.textContent; } catch (_e) { return `#${item.ITID}`; }
	}
	/** Abre a página `target` (se não é a atual) e espera a lista dela chegar. */
	async function openPage(target) {
		if (cur === target && isOpen()) return true;
		const seen = countSeen;
		switchAt = 0; goPage(target);
		if (!await waitFor(() => cur === target && countSeen > seen && isOpen(), 8000)) return false;
		await sleep(250);
		return true;
	}
	Component.stOpenPage = openPage;
	Component.stCurrentPage = () => cur;
	Component.stPageName = id => nameOf(id);

	/**
	 * Guarda `count` do item da MOCHILA na página `target` e volta para a página de origem
	 * (`back` = false fica na página). Retorna true se a página aceitou. Use dentro do enqueue.
	 */
	async function storeToPage(invItem, target, count, back = true) {
		if (!isOpen()) throw new Error('a Kafra fechou');
		const from = cur, sig = sigOf(invItem);
		const inv = (Inventory.list || []).find(i => i && i.index === invItem.index && sigOf(i) === sig)
			|| (Inventory.list || []).find(i => i && sigOf(i) === sig);
		if (!inv) throw new Error('o item não está mais na mochila');
		const n = Math.min(count || inv.count || 1, inv.count || 1);
		if (!await openPage(target)) throw new Error(`a página ${nameOf(target)} não abriu`);
		// confirmação = o item saiu (ou diminuiu) na mochila: empilhar na Kafra não manda contagem de vagas
		const before = inv.count || 1;
		Component.reqAddItem(inv.index, n);
		const ok = !!await waitFor(() => { const now = Inventory.getItemByIndex(inv.index); return !now || sigOf(now) !== sig || (now.count || 1) < before; }, 3000);
		if (back && from !== target) { await sleep(300); await openPage(from); }
		if (!ok) throw new Error(`${nameOf(target)} não aceitou (cheia ou item que não vai para a Kafra?)`);
		return true;
	}
	Component.stStoreToPage = storeToPage;

	/** #60: item solto no botão de uma página. */
	function dropOnPage(target, from, item, askQty) {
		if (globalThis.__kafraLote?.drop?.(from, item, target)) return;  // #241: item marcado leva o lote
		const run = count => {
			if (from === 'Storage') {
				if (target === cur) return;
				Component.stMoveToPage(item, target, count);
				return;
			}
			const label = labelOf(item);
			enqueue(async () => {
				try {
					await storeToPage(item, target, count);
					say(`${label} guardado em ${nameOf(target)}.`);
				} catch (e) { say(`Guardar ${label}: ${e.message}`, true); }
			});
		};
		if (askQty && (item.count || 1) > 1) {
			InputBox.append();
			InputBox.setType('number', false, item.count);
			InputBox.onSubmitRequest = value => { InputBox.remove(); const n = parseInt(value, 10); if (n > 0) run(n); };
			return;
		}
		run(item.count || 1);
	}

	Component.stMoveToPage = function stMoveToPage(item, target, amount) {
		if (!item || !target || target === cur) return Promise.resolve();
		const label = labelOf(item);
		if (queued) say(`${label}: na fila (${queued} antes).`);
		return enqueue(() => moveToPage(item, target, amount, label));
	};
	async function moveToPage(item0, target, amount, label) {
		if (!isOpen()) { say(`Mover ${label}: a Kafra fechou.`, true); return; }
		// a fila pode ter trocado de página: acha o item de novo na página aberta
		const sig0 = sigOf(item0);
		const item = (Component.getItemByIndex?.(item0.index)?.ITID === item0.ITID ? Component.getItemByIndex(item0.index) : null);
		if (!item || sigOf(item) !== sig0) { say(`Mover ${label}: o item não está mais nesta página.`, true); return; }
		if (target === cur) return;
		const from = cur, count = Math.min(amount || item.count || 1, item.count || 1), sig = sig0;
		try {
			const before = new Map((Inventory.list || []).filter(Boolean).map(i => [i.index, i.count || 1]));
			Component.reqRemoveItem(item.index, count);
			const inv = await waitFor(() => (Inventory.list || []).find(i => i && sigOf(i) === sig &&
				(!before.has(i.index) || (i.count || 1) >= before.get(i.index) + count)), 4000);
			if (!inv) throw new Error('o item não chegou na mochila (mochila cheia ou pesada?)');
			const seen = countSeen;
			switchAt = 0; goPage(target);
			if (!await waitFor(() => cur === target && countSeen > seen && isOpen(), 8000)) {
				throw new Error(`a página ${nameOf(target)} não abriu; o item ficou na mochila`);
			}
			await sleep(250);
			const had = inv.count || 1;
			Component.reqAddItem(inv.index, count);
			if (!await waitFor(() => { const now = Inventory.getItemByIndex(inv.index); return !now || sigOf(now) !== sig || (now.count || 1) < had; }, 3000)) throw new Error('a página não aceitou o item (cheia?); confira a mochila');
			say(`${label} movido para ${nameOf(target)}.`);
			await sleep(300);
			await openPage(from);
		} catch (e) {
			say(`Mover ${label}: ${e.message}`, true);
		}
	}

	Component.stOnAppend = function stOnAppend() { render(); setTitle(); globalThis.__kafraOrganizar?.kafraAberta?.(); };   // #1029
	Component.stOnRemove = function stOnRemove() {
		trace('remove');
		closeMenus(); editing = 0;
		globalThis.__kafraLote?.closed?.();
		listName = null;  // o proximo deposito precisa mandar o nome de novo
	};
}
