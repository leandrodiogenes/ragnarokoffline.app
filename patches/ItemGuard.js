/**
 * ItemGuard — proteções de item contra a reciclagem automática e o Auto Sell (#284, #285, #288).
 *
 * Quem decide é o servidor (third-party/midgard/.../item_guard.hpp, ponte @guardui). Aqui ficam a cópia
 * das proteções da conta, para a janela avisar e o slot mostrar a marca laranja (ItemBadges, #287), e o
 * painel que edita as proteções (Central de Reciclagem e Auto Sell abrem o mesmo).
 *
 *   import ItemGuard, { RECYCLE, SELL } from 'UI/Components/ItemGuard/ItemGuard.js';
 *   ItemGuard.reasons(item, RECYCLE)   // [{ code: 'kafra' | 'card' | 'affix' | 'perfect' | 'refine', text }]
 *   ItemGuard.guarded(item)            // algum motivo, em qualquer módulo
 *   ItemGuard.openPanel(hostEl)        // diálogo de proteções por cima de `hostEl` (position relativa)
 *   ItemGuard.onChange(fn)
 *
 * Motivos:
 *  - kafra: equipamento da mochila que já saiu da Kafra ou foi marcado à mão no menu do item (#290); o servidor diz
 *    quais posições; liga/desliga por módulo;
 *  - affix: afixo da lista da conta, com valor mínimo opcional, nos módulos marcados;
 *  - perfect: algum afixo no teto (AffixRarity.isPerfect, a bolinha laranja), nos módulos marcados (#319);
 *  - refine: refinado (+1 ou mais). A automática e o Auto Sell por ID já não tocavam nele; aqui só aparece.
 *  - card: equipamento com carta, encantamento ou Selo (#1282). Uma chave só para a conta, ligada de fábrica, e a única que vale
 *    também para a ação À MÃO: vender no NPC, Mercado, descartar, chão e extrair afixos. Janela que faz o item sair do jogador
 *    pergunta por `ItemGuard.cardLock(item)` ('' ou o texto do aviso); o servidor recusa de novo.
 * A marca da Kafra vale para o objeto da Mochila e para o item vestido (getWorn, scripts/mochila/cartas.py).
 * A transport vem da ReciclagemWindow (setTransport). Instalado por scripts/mochila/item_slot.py.
 */
import Inventory from 'UI/Components/Inventory/Inventory.js';
import Equipment from 'UI/Components/Equipment/Equipment.js';
import Session from 'Engine/SessionStorage.js';
import ItemBadges from 'UI/Components/ItemBadges/ItemBadges.js';
import { affixesOf, tierOf, isPerfect, META } from 'UI/Components/AffixRarity/AffixRarity.js';
import { affixName } from 'UI/Components/ItemGrid/ItemGrid.js';

import UiTheme from 'UI/Components/UiTheme/UiTheme.js'; // campo de busca único (#555)
export const RECYCLE = 1, SELL = 2, BOTH = 3;
/** Filtro de Loot (épico 48): afixo protegido e afixo perfeito passam pelo filtro. A marca da Kafra não vale nele. */
export const LOOT = 4, ALL = 7;
const INDEX = 2;                    // índice do client = servidor + 2
const GEAR = new Set([4, 5, 12]);   // armadura, arma, shadow
const COLOR = '#ff8a1f';            // marca laranja do slot (#287)

let ask = null, gid = 0, busy = false, off = false, invTimer = 0, hooked = null;
const state = { kafra: BOTH, perfect: 0, card: true, affix: new Map(), inv: new Set() };
const listeners = new Set();

function changed() {
	ItemBadges.refreshFlags();
	for (const fn of listeners) try { fn(); } catch (e) { console.error('[ItemGuard]', e); }
}
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function setTransport(fn) { ask = fn; }

async function request(line) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask('guardui', line, 10000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1));
}
function take(raw) {
	state.kafra = Number(raw.kafra) & BOTH;
	state.perfect = Number(raw.perfect) & ALL;   // servidor sem #319 não manda: 0
	state.card = raw.card === undefined || !!Number(raw.card);   // servidor sem #1282 não manda: ligada, só o client segura
	state.affix = new Map((raw.affix || []).map(([opt, min, mods]) => [opt, { min, mods }]));
	state.inv = new Set((raw.inv || []).map(i => i + INDEX));
	changed();
}
export async function load() {
	const mine = Session.GID;
	try {
		const raw = await request('get');
		if (mine !== Session.GID) return;
		gid = mine;
		take(raw);
	} catch (error) {
		// Servidor sem @guardui (build antigo): para de perguntar. Outra falha (troca de mapa) tenta de novo.
		if (/desconhecid|unknown/i.test(error.message)) { off = true; gid = mine; }
		throw error;
	}
}
async function readInv() {
	if (!ask || off || !gid || gid !== Session.GID) return;
	try {
		const list = await request('inv');
		if (gid !== Session.GID) return;
		state.inv = new Set(list.map(i => i + INDEX));
		changed();
	} catch (_e) { /* troca de mapa: a próxima mudança da mochila pergunta de novo */ }
}
/** Relê as posições marcadas logo depois de entrar equipamento; 200 ms ainda juntam uma retirada em lote numa leitura. */
function soon(ms = 200) { clearTimeout(invTimer); invTimer = setTimeout(readInv, ms); }

/**
 * O mesmo objeto que a mochila guarda nessa posição, ou o item vestido (a janela de Equipamento tem a lista dela,
 * mas o índice é o mesmo da mochila no servidor). A Kafra e o carrinho têm os seus objetos: ali a marca da Kafra não vale.
 */
function inBag(item) {
	if (!item) return false;
	try { if (Inventory.getItemByIndex(item.index) === item) return true; } catch (_e) { /* mochila ainda não montada */ }
	try { return Equipment.getUI().getWorn(item.index) === item; } catch (_e) { return false; }
}
const isGear = item => GEAR.has(Number(item?.type));

/** Valor mínimo e máximo conhecidos de um afixo (forja e chests); null sem dado. */
export function rangeOf(opt) {
	const m = META?.[opt];
	if (!m) return null;
	let lo = Infinity, hi = -Infinity;
	if (Array.isArray(m.forge)) { lo = Math.min(lo, m.forge[1]); hi = Math.max(hi, m.forge[2]); }
	for (const [k, v] of Object.entries(m)) if (/^T\d$/.test(k) && Array.isArray(v)) { lo = Math.min(lo, v[0]); hi = Math.max(hi, v[1]); }
	return Number.isFinite(lo) && Number.isFinite(hi) ? { lo, hi } : null;
}
const optText = (opt, value) => affixName(opt).replace(/\bN\b/, String(value));

const SPECIAL = new Set([0x00ff, 0x00fe, 0xff00]);   // forjado, criado e pet: a posição guarda outra coisa, não carta
/** Tem carta, encantamento ou Selo em alguma das quatro posições? */
export function hasCard(item) {
	const s = item?.slot;
	return !!s && !SPECIAL.has(Number(s.card1)) && ['card1', 'card2', 'card3', 'card4'].some(k => Number(s[k]) > 0);
}
/** #1282: '' = pode sair do jogador; senão, o aviso para mostrar. Vale para qualquer origem (mochila, Kafra, Armazém do Mercado). */
export const cardLock = item => state.card && isGear(item) && hasCard(item)
	? 'Item com carta está protegido: tire a carta ou desligue em Proteções (janela Reciclagem ou Auto Sell).' : '';
export const cardOn = () => state.card;
export async function setCard(on) {
	try { take(await request(`card ${on ? 1 : 0}`)); }
	catch (error) { throw /desconhecid/i.test(error.message) ? Error('O servidor ainda não tem esta opção: ele precisa ser atualizado.') : error; }
}

/** Por que o módulo (RECYCLE, SELL ou BOTH = qualquer um) não mexe sozinho neste item. */
export function reasons(item, module = BOTH) {
	const out = [];
	if (!item || !isGear(item)) return out;
	if ((state.kafra & module) && inBag(item) && state.inv.has(item.index)) out.push({ code: 'kafra', text: 'marcado (saiu da Kafra ou à mão)' });
	if ((module & BOTH) && cardLock(item)) out.push({ code: 'card', text: 'tem carta equipada' });
	for (const o of affixesOf(item)) {
		const rule = state.affix.get(Number(o.index));
		if (rule && (rule.mods & module) && Number(o.value) >= rule.min) out.push({ code: 'affix', opt: Number(o.index), text: `afixo protegido: ${optText(o.index, o.value)}` });
	}
	const top = (state.perfect & module) && affixesOf(item).find(isPerfect);
	if (top) out.push({ code: 'perfect', opt: Number(top.index), text: `afixo perfeito: ${optText(top.index, top.value)}` });
	const refine = Number(item.RefiningLevel) || 0;
	if (refine > 0) out.push({ code: 'refine', text: `refinado +${refine}` });
	return out;
}
export const guarded = (item, module = BOTH) => reasons(item, module).length > 0;
export const describe = (item, module = BOTH) => reasons(item, module).map(r => r.text).join('; ');
export const kafraBits = () => state.kafra;
export const affixRules = () => [...state.affix].map(([opt, r]) => ({ opt, ...r }));

export async function setAffix(opt, min, mods) { take(await request(`set ${opt} ${Math.max(0, Math.floor(min) || 0)} ${mods & ALL}`)); }
export async function setKafra(bits) { take(await request(`kafra ${bits & BOTH}`)); }
export const perfectBits = () => state.perfect;
export async function setPerfect(bits) {
	try { take(await request(`perfect ${bits & ALL}`)); }
	catch (error) { throw /desconhecid/i.test(error.message) ? Error('O servidor ainda não tem esta opção: ele precisa ser atualizado.') : error; }
}

/** Menu do item (#290): equipamento da Mochila ou vestido pode receber ou perder a marca à mão. */
export const canMark = item => !!item && isGear(item) && inBag(item);
export const isMarked = item => canMark(item) && state.inv.has(item.index);
export async function setMark(item, on) {
	if (!canMark(item)) throw Error('Só equipamento da mochila ou vestido.');
	const list = await request(`mark ${item.index - INDEX} ${on ? 1 : 0}`);
	state.inv = new Set(list.map(i => i + INDEX));
	changed();
}

// ---------------------------------------------------------------- mochila e personagem
function hook() {
	const ui = Inventory.getUI?.();
	if (!ui || ui === hooked) return;
	// Só a entrada de equipamento relê do servidor. A saída não mexe na marca: equipar também tira o item da lista
	// da Mochila do client, e a posição no servidor continua a mesma (apagar aqui sumia com a marca ao equipar).
	// Posição que ficou vaga e recebeu outra coisa não confunde: só equipamento ganha a marca, e equipamento novo relê.
	for (const key of ['addItem', 'setItems']) {
		const original = ui[key];
		if (typeof original !== 'function') continue;
		ui[key] = function (...args) {
			const result = original.apply(this, args);
			if (key === 'setItems' || isGear(args[0])) soon();
			return result;
		};
	}
	hooked = ui;
}
setInterval(() => {
	hook();
	if (!ask || busy || !Session.Entity || !Session.GID || Session.GID === gid) return;
	if (off && gid === Session.GID) return;
	busy = true;
	load().catch(() => {}).finally(() => { busy = false; });
}, 1500);

ItemBadges.addFlag('guard', { color: COLOR, rank: 10, label: 'Protegido da venda e da reciclagem automáticas (com carta: também à mão)', test: item => guarded(item) });

// ---------------------------------------------------------------- painel de proteções
const CSS = `
.ig-over { position: absolute; inset: 0; z-index: 110; display: flex; align-items: center; justify-content: center; padding: 14px; background: var(--ui-scrim); }
.ig-box { width: min(560px, 100%); max-height: 100%; overflow: auto; box-sizing: border-box; padding: 14px 16px; border: 1px solid var(--ui-line-2); border-radius: min(8px, var(--ui-r-max, 99px));
	background: var(--ui-bg); color: var(--ui-tx); font: calc(var(--ui-fs) - 1px) var(--ui-font); line-height: 1.45; }
.ig-box * { box-sizing: border-box; }
.ig-box h3 { margin: 0 0 6px; color: var(--ui-tx); font: bold calc(var(--ui-fs) + 4px) var(--ui-font); }
.ig-box h4 { margin: 14px 0 4px; color: var(--ui-tx); font-size: var(--ui-fs); }
.ig-box p { margin: 0 0 8px; color: var(--ui-tx-2); }
.ig-box button, .ig-box input, .ig-box select { font: inherit; color: var(--ui-tx); background: var(--ui-bg); border: 1px solid var(--ui-line-2); border-radius: min(5px, var(--ui-r-max, 99px)); padding: 4px 8px; }
.ig-box button { cursor: pointer; } .ig-box button:hover:enabled { background: var(--ui-bg); border-color: var(--ui-ac); } .ig-box button:disabled { opacity: .5; cursor: default; }
.ig-box input[type=checkbox] { width: 15px; height: 15px; margin: 0; padding: 0; accent-color: var(--ui-ac); }
.ig-kafra { display: flex; gap: 18px; flex-wrap: wrap; }
.ig-kafra label, .ig-mod { display: inline-flex; gap: 6px; align-items: center; cursor: pointer; white-space: nowrap; }
.ig-swatch { display: inline-block; width: 11px; height: 11px; vertical-align: -1px; margin-right: 4px; background: ${COLOR}; clip-path: polygon(0 0, 100% 0, 100% 100%); }
.ig-list { border: 1px solid var(--ui-line); border-radius: min(6px, var(--ui-r-max, 99px)); background: var(--ui-panel); max-height: 210px; overflow: auto; }
.ig-row { display: flex; align-items: center; gap: 10px; padding: 5px 8px; border-top: 1px solid var(--ui-line); }
.ig-row:first-child { border-top: 0; }
.ig-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ig-name small { display: block; color: var(--ui-tx-2); }
.ig-dot { flex: none; width: 9px; height: 9px; border-radius: 50%; border: 1px solid var(--ui-line); }
h4 > .ig-perfect { display: inline-block; margin-right: 6px; vertical-align: 0; background: var(--affix-perfect); box-shadow: 0 0 3px var(--affix-perfect); }
.ig-min { width: 84px; text-align: right; }
.ig-add { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-top: 8px; }
.ig-add input[type=search] { flex: 1 1 160px; min-width: 0; }
.ig-add select { flex: 1 1 200px; min-width: 0; }
.ig-empty { padding: 12px; color: var(--ui-tx-2); text-align: center; }
.ig-msg { min-height: 18px; margin-top: 8px; color: var(--ui-tx-2); } .ig-msg.error { color: var(--ui-bad); } .ig-msg.good { color: var(--ui-ok); }
.ig-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
.ig-done { background: var(--ui-ac) !important; border-color: var(--ui-ac) !important; color: var(--ui-on-ac) !important; }
`;
function el(tag, cls, text) {
	const n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined) n.textContent = text;
	return n;
}
function ensureStyle(host) {
	const root = host.getRootNode?.();
	const target = root instanceof ShadowRoot ? root : document.head;
	if (target.querySelector?.('style[data-item-guard]')) return;
	const style = el('style');
	style.dataset.itemGuard = '1';
	style.textContent = CSS;
	target.append(style);
}
const stop = node => ['keydown', 'keyup', 'keypress'].forEach(t => node.addEventListener(t, e => { if (e.key !== 'Escape') e.stopPropagation(); }));
let panel = null;   // { over, close }
export const panelOpen = () => !!panel?.over.isConnected;
export function closePanel() { panel?.close(); }

/** Diálogo das proteções por cima de `host` (a janela; precisa de position relativa/absoluta). Esc: a janela chama closePanel(). */
export function openPanel(host) {
	closePanel();
	ensureStyle(host);
	const over = el('div', 'ig-over'), box = el('div', 'ig-box'), msg = el('p', 'ig-msg');
	over.append(box);
	box.setAttribute('role', 'dialog');
	const say = (text, tone = '') => { msg.textContent = text; msg.className = `ig-msg ${tone}`; };
	const run = async (job, done) => { try { await job(); say(done, 'good'); } catch (error) { say(error.message, 'error'); } draw(); };

	const kafraBox = el('div', 'ig-kafra'), perfectBox = el('div', 'ig-kafra'), cardBox = el('div', 'ig-kafra'), list = el('div', 'ig-list');
	const search = el('input'), pick = el('select'), min = el('input', 'ig-min'), add = el('button', '', 'Proteger');
	search.type = 'search'; search.placeholder = 'Buscar afixo';
	min.type = 'number'; min.min = 0; min.placeholder = 'mín.'; min.title = 'Valor mínimo (vazio ou 0 = qualquer valor)';
	[search, min].forEach(stop);
	const known = Object.keys(META || {}).map(Number).filter(n => n > 0)
		.map(opt => ({ opt, name: affixName(opt), tier: tierOf(opt) })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
	const fillPick = () => {
		const low = search.value.trim().toLowerCase(), had = pick.value;
		pick.replaceChildren(...known.filter(k => !state.affix.has(k.opt) && (!low || k.name.toLowerCase().includes(low))).map(k => {
			const o = el('option', '', k.name);
			o.value = String(k.opt);
			o.style.color = `var(--affix-t${k.tier})`;
			return o;
		}));
		if ([...pick.options].some(o => o.value === had)) pick.value = had;
		syncMin();
	};
	const syncMin = () => {
		const r = rangeOf(Number(pick.value));
		min.hidden = !!r && r.lo === r.hi;
		min.placeholder = r ? `mín. ${r.lo}–${r.hi}` : 'mín.';
		min.title = r ? `Valor mínimo (faixa conhecida ${r.lo} a ${r.hi}; vazio = qualquer valor)` : 'Valor mínimo (vazio = qualquer valor)';
	};
	search.addEventListener('input', fillPick);
	pick.addEventListener('change', syncMin);
	add.addEventListener('click', () => {
		const opt = Number(pick.value);
		if (!opt) { say('Escolha um afixo.', 'error'); return; }
		run(() => setAffix(opt, min.hidden ? 0 : Number(min.value) || 0, ALL), `${affixName(opt)} protegido.`).then(() => { min.value = ''; fillPick(); });
	});

	function modBox(text, on, change) {
		const label = el('label', 'ig-mod'), box = el('input');
		box.type = 'checkbox'; box.checked = on;
		box.addEventListener('change', () => change(box.checked));
		label.append(box, text);
		return label;
	}
	function draw() {
		kafraBox.replaceChildren(
			modBox('Não reciclar sozinho', !!(state.kafra & RECYCLE), on => run(() => setKafra(on ? state.kafra | RECYCLE : state.kafra & ~RECYCLE), 'Ajuste salvo.')),
			modBox('Não vender sozinho (Auto Sell)', !!(state.kafra & SELL), on => run(() => setKafra(on ? state.kafra | SELL : state.kafra & ~SELL), 'Ajuste salvo.')));
		perfectBox.replaceChildren(
			modBox('Não reciclar sozinho', !!(state.perfect & RECYCLE), on => run(() => setPerfect(on ? state.perfect | RECYCLE : state.perfect & ~RECYCLE), 'Ajuste salvo.')),
			modBox('Não vender sozinho (Auto Sell)', !!(state.perfect & SELL), on => run(() => setPerfect(on ? state.perfect | SELL : state.perfect & ~SELL), 'Ajuste salvo.')),
			modBox('Passa pelo Filtro de Loot', !!(state.perfect & LOOT), on => run(() => setPerfect(on ? state.perfect | LOOT : state.perfect & ~LOOT), 'Ajuste salvo.')));
		cardBox.replaceChildren(modBox('Não deixar sair, nem à mão', state.card, on => run(() => setCard(on), 'Ajuste salvo.')));
		const rules = affixRules().sort((a, b) => affixName(a.opt).localeCompare(affixName(b.opt), 'pt-BR'));
		list.replaceChildren(...(rules.length ? rules.map(r => {
			const row = el('div', 'ig-row'), dot = el('i', 'ig-dot'), name = el('div', 'ig-name', affixName(r.opt)), range = rangeOf(r.opt);
			dot.style.background = `var(--affix-t${tierOf(r.opt)})`;
			name.append(el('small', '', r.min > 0 ? `Valor ${r.min} ou mais` : 'Qualquer valor'));
			const value = el('input', 'ig-min');
			value.type = 'number'; value.min = 0; value.value = r.min || ''; value.placeholder = 'qualquer';
			value.title = range ? `Valor mínimo (faixa conhecida ${range.lo} a ${range.hi})` : 'Valor mínimo';
			value.hidden = !!range && range.lo === range.hi;
			stop(value);
			value.addEventListener('change', () => run(() => setAffix(r.opt, Number(value.value) || 0, r.mods), 'Valor salvo.'));
			const remove = el('button', '', 'Remover');
			remove.addEventListener('click', () => run(() => setAffix(r.opt, 0, 0), `${affixName(r.opt)} saiu da lista.`).then(fillPick));
			row.append(dot, name, value,
				modBox('Reciclagem', !!(r.mods & RECYCLE), on => run(() => setAffix(r.opt, r.min, on ? r.mods | RECYCLE : r.mods & ~RECYCLE), 'Ajuste salvo.')),
				modBox('Auto Sell', !!(r.mods & SELL), on => run(() => setAffix(r.opt, r.min, on ? r.mods | SELL : r.mods & ~SELL), 'Ajuste salvo.')),
				modBox('Filtro de Loot', !!(r.mods & LOOT), on => run(() => setAffix(r.opt, r.min, on ? r.mods | LOOT : r.mods & ~LOOT), 'Ajuste salvo.')),
				remove);
			return row;
		}) : [el('div', 'ig-empty', 'Nenhum afixo protegido.')]));
	}

	const swatch = el('p');
	swatch.append(el('span', 'ig-swatch'), 'Itens protegidos ganham esta marca no canto do ícone. A reciclagem manual continua liberada, com aviso.');
	const perfectTitle = el('h4');   // #319
	perfectTitle.append(el('i', 'ig-dot ig-perfect'), 'Afixo perfeito');
	const done = el('button', 'ig-done', 'Fechar'), actions = el('div', 'ig-actions');
	actions.append(done);
	box.append(el('h3', '', 'Proteções'),
		el('p', '', 'Valem para a conta inteira. Item protegido nunca é reciclado nem vendido sozinho, mesmo que a regra dele mande. Refinados (+1 ou mais) já ficam de fora.'),
		swatch, el('h4', '', 'Carta equipada'), cardBox,
		el('p', '', 'Equipamento com carta, encantamento ou Selo não pode ser vendido no NPC, anunciado no Mercado, descartado, jogado no chão nem ter os afixos extraídos. A reciclagem nunca aceita item com carta, mesmo com esta opção desligada.'),
		el('h4', '', 'Equipamento marcado (saiu da Kafra ou marcado no menu do item)'), kafraBox,
		el('p', '', 'O item ganha a marca quando sai da Kafra (a partir de agora). Pelo clique direito no equipamento dá para pôr ou tirar a marca à mão.'),
		perfectTitle, perfectBox,
		el('p', '', 'Item com qualquer afixo no valor máximo, de qualquer raridade (a bolinha laranja no slot). Afixos de efeito fixo não contam.'),
		el('h4', '', 'Afixos protegidos'),
		el('p', '', 'O valor mínimo é o número do afixo, sem o sinal. Em afixos de redução (Variable Casting Time -9%, After Skill Delay -N%) o 9 vale como 9: número maior é sempre melhor.'),
		list);
	const addRow = el('div', 'ig-add');
	addRow.append(UiTheme.search(search), pick, min, add);
	box.append(addRow, msg, actions);
	const close = () => { over.remove(); off2(); if (panel?.over === over) panel = null; };
	const off2 = onChange(() => { if (over.isConnected) draw(); });
	done.addEventListener('click', close);
	over.addEventListener('mousedown', event => { event.stopPropagation(); if (event.target === over) close(); });
	panel = { over, close };
	draw();
	fillPick();
	host.append(over);
	if (!off && Session.GID) load().catch(error => say(error.message, 'error'));
	return over;
}

const ItemGuard = { RECYCLE, SELL, BOTH, LOOT, ALL, reasons, guarded, describe, kafraBits, affixRules, rangeOf, setAffix, setKafra, perfectBits, setPerfect, hasCard, cardLock, cardOn, setCard, canMark, isMarked, setMark, load, setTransport, onChange, openPanel, closePanel, panelOpen };
globalThis.__itemGuard = ItemGuard;
export default ItemGuard;
