/**
 * UI/Components/StatusIcons/BuffBar.js — a barra de buffs do jogo, à direita da tela, com duas melhorias (épico 87):
 *
 * 1. Seis espaços fixos no alto, de Cozinha e Alquimia (#1428): o vazio também aparece, e cada um mostra quanto falta. Clicar abre os itens da
 *    mochila que servem naquele espaço, para usar dali. O estado vem do CozinhaMesa, não dos ícones; os ícones nossos saem do meio dos outros.
 * 2. Tooltip que explica (#1429): nome, tempo, quanto o efeito muda em você agora (medido pelo servidor, `@statui efeito`) e o que ele faz, na
 *    descrição em português da habilidade e no nível ativo. O efeito ruim tem moldura vermelha.
 *
 * O StatusIcons continua sendo o do jogo: o instalador (scripts/mochila/buffs.py) só lhe dá o `reserved` (altura guardada no alto da primeira
 * coluna) e o número do ícone em cada elemento. Caixa do tooltip: HoverCard. Contas: AtributosConta (as mesmas da comparação de presets).
 */
import DB from 'DB/DBManager.js';
import StatusTable from 'DB/Status/StatusInfo.js';
import Renderer from 'Renderer/Renderer.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { addCss, createTip, footer, section, sk } from 'UI/Components/Tooltips/HoverCard.js';
import { colorNodes, ink, reflow, textOf } from 'UI/Components/Tooltips/SkillTooltip.js';
import { BASE, TRAITS, build, compareTabs } from 'UI/Components/AtributosWindow/AtributosConta.js';
import Mesa, { SLOT, SLOTS } from 'UI/Components/CozinhaWindow/CozinhaMesa.js';
import { EFFECT as COZINHA } from 'UI/Components/CozinhaWindow/CozinhaDados.js';
import { EFFECT as ALQUIMIA } from 'UI/Components/AlquimiaWindow/AlquimiaDados.js';
import StatusIcons from './StatusIcons.js';
import css from './BuffBar.css?raw';

const ORDER = [1, 2, 3, 5, 6, 4], STEP = 36, GAP = 10;
const FIRST = 22911, LAST = 22916;   // ícones dos espaços no servidor (mesa.cpp)
const LOW = 5 * 60000;               // falta pouco: a cor muda
/** Figura do espaço vazio. */
const DRAW = {
	1: '<path d="M4 14h16a8 5 0 0 1-16 0zM7 10c0-2 2-2 2-4M12 10c0-2 2-2 2-4"/>',
	2: '<path d="M7 5h10l-1.5 14h-7zM8 10h8M14 5l2-3"/>',
	3: '<path d="M5 12h14l-2 8H7zM6 12a6 6 0 0 1 12 0M12 6V3"/>',
	4: '<path d="M10 3h4M11 3v6l-5 9a2 2 0 0 0 2 3h8a2 2 0 0 0 2-3l-5-9V3M8 15h8"/>',
	5: '<path d="M4 10c0-7 16-7 16 0zM4 14h16M5 14v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/>',
	6: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',
};
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const figure = slot => { const t = el('template'); t.innerHTML = `<svg viewBox="0 0 24 24">${DRAW[slot]}</svg>`; return t.content.firstChild; };
const plain = id => ({ ITID: id, IsIdentified: 1 });
const nameOf = id => itemName(plain(id));
const effectOf = id => (ALQUIMIA[id] || COZINHA[id] || '').replace(/ por 60 min$/, '');
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
/** Rótulo de quatro letras no máximo: cabe no ícone. */
const short = ms => ms >= 60000 ? `${Math.ceil(ms / 60000)}m` : `${Math.max(1, Math.ceil(ms / 1000))}s`;
const long = ms => { const s = Math.max(0, Math.round(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : m ? `${m} min ${s % 60} s` : `${s} s`; };
const alchemy = slot => slot === 4 || slot === 6;
const place = slot => alchemy(slot) ? 'Alquimia' : 'Cozinha';
const openWindow = slot => (alchemy(slot) ? globalThis.__alquimiaWindow : globalThis.__cozinhaWindow)?.open();

// ---------------------------------------------------------------- espaços fixos
let box = null, clock = 0, liveTime = null;   // liveTime = { node, text() } do tooltip aberto
const seats = new Map();   // espaço -> { root, art, time, pie, item }
function mount() {
	const root = StatusIcons.getRoot();
	if (!box) {
		root.append(Object.assign(document.createElement('style'), { textContent: css }));
		box = el('div', 'bb');
		ORDER.forEach((slot, k) => {
			const b = el('button', 'bb-seat'), art = el('span', 'art'), pie = el('span', 'bb-pie'), time = el('span', 'time');
			b.dataset.seat = slot;
			b.style.top = `${k * STEP}px`;
			b.append(art, pie, time);
			box.append(b);
			seats.set(slot, { root: b, art, pie, time, item: -1 });
			b.addEventListener('click', () => { b.blur(); menu(slot, b.getBoundingClientRect()); });   // sem foco: Espaço e Enter continuam do jogo
		});
		const line = el('i', 'bb-line');
		line.style.top = `${ORDER.length * STEP}px`;
		box.append(line);
		// O clique no ícone é da interface: o personagem não anda.
		for (const name of ['mousedown', 'mouseup']) box.addEventListener(name, event => event.stopImmediatePropagation());
		StatusIcons._host?.setAttribute('data-ui-touch', '');
		tip.delegate(root, '[data-seat], .state[data-icon]', n => n.dataset.seat ? `seat:${n.dataset.seat}` : Number(n.dataset.icon));
	}
	if (box.parentNode !== root) root.append(box);
	draw();
}
function draw() {
	if (!box) return;
	for (const [slot, s] of seats) {
		const now = Mesa.active(slot), item = now?.item || 0;
		if (s.item !== item) {
			s.item = item;
			s.root.classList.toggle('on', !!item);
			if (item) { const img = ItemSlot.img(plain(item)); s.art.replaceChildren(img); } else s.art.replaceChildren(figure(slot));
		}
		const left = now ? now.end - Date.now() : 0, text = now ? short(left) : '';
		if (s.time.textContent !== text) s.time.textContent = text;
		s.root.classList.toggle('low', !!now && left < LOW);
		const deg = now ? Math.round((1 - Math.min(1, left / now.total)) * 64) * 360 / 64 : 0;
		if (s.deg !== deg) { s.deg = deg; s.pie.style.setProperty('--deg', `${deg}deg`); }
	}
	if (liveTime?.node.isConnected) liveTime.node.textContent = liveTime.text();
}

/** O que há na mochila para este espaço: [{ item, count }], o que já está ativo primeiro. */
function ready(slot) {
	const sum = new Map(), now = Mesa.active(slot)?.item;
	for (const it of Inventory.getUI?.()?.list || []) if (SLOT[it.ITID] === slot) { const s = sum.get(it.ITID) || { item: it, count: 0 }; s.count += it.count || 1; sum.set(it.ITID, s); }
	return [...sum.values()].sort((a, b) => (b.item.ITID === now) - (a.item.ITID === now) || nameOf(a.item.ITID).localeCompare(nameOf(b.item.ITID)));
}
function menu(slot, rect) {
	tip.hide();
	const now = Mesa.active(slot), list = ready(slot), ui = Inventory.getUI?.();
	PopupMenu.open(rect.left - 330, rect.top, [
		{ title: now ? `${SLOTS[slot]}: ${nameOf(now.item)}, faltam ${long(now.end - Date.now())}` : `${SLOTS[slot]}: espaço livre` },
		...list.map(({ item, count }) => ({ label: `${now ? item.ITID === now.item ? 'Renovar' : 'Trocar por' : 'Usar'} ${nameOf(item.ITID)}`, item: item.ITID, detail: effectOf(item.ITID), note: `×${fmt(count)}`, action: () => ui.useItem(item) })),
		!list.length && { label: 'Nada na mochila para este espaço', disabled: true },
		'-',
		{ label: `Abrir a ${place(slot)}`, icon: alchemy(slot) ? '⚗' : '🍲', action: () => openWindow(slot) },
		{ label: 'Avisar quando um efeito acabar', checked: !!Mesa.prefs.warn, action: () => { Mesa.prefs.warn = !Mesa.prefs.warn; Mesa.prefs.save?.(); } },
	], { wide: true });
}

// ---------------------------------------------------------------- ícones do jogo
/** Cor do título na tabela do jogo: vermelho = efeito ruim. O servidor confirma quando o tooltip abre. */
const bad = new Map();   // ícone -> 0 | 1, dito pelo servidor
function harmful(icon) {
	if (bad.has(icon)) return !!bad.get(icon);
	const m = /(\d+)\D+(\d+)\D+(\d+)/.exec(StatusTable[icon]?.descript?.[0]?.[1] || '');
	return !!m && +m[1] > +m[2] + 60 && +m[1] > +m[3] + 60;
}
const mark = icon => StatusIcons.look?.(icon)?.element?.classList.toggle('debuff', harmful(icon));
const update = StatusIcons.update, onAppend = StatusIcons.onAppend, onRemove = StatusIcons.onRemove;
StatusIcons.update = function (icon, ...rest) {
	if (icon >= FIRST && icon <= LAST) return undefined;   // tem lugar fixo
	const out = update.call(this, icon, ...rest);
	mark(icon);
	return out;
};
StatusIcons.reserved = ORDER.length * STEP + GAP;
StatusIcons.onAppend = function (...args) { onAppend?.apply(this, args); mount(); clearInterval(clock); clock = setInterval(draw, 1000); };
StatusIcons.onRemove = function (...args) { clearInterval(clock); tip.hide(); return onRemove?.apply(this, args); };
Mesa.onChange(draw);

// ---------------------------------------------------------------- quanto muda, pelo servidor
let ask = null;
StatusIcons.setTransport = fn => { ask = fn; };
const known = new Map();   // ícone -> { start, at, data | error }
const skillOf = new Map(); // ícone -> { skill, lv }: não muda enquanto o efeito é o mesmo
let wanted = 0, waiting = 0;
const skillName = id => (textOf(id).name || DB.getSkillName?.(id) || `Habilidade #${id}`);
/** A medida de agora deste efeito, ou nulo enquanto não chegou. */
const current = icon => { const hit = known.get(icon); return hit && hit.start === StatusIcons.look?.(icon)?.start ? hit : null; };
const silent = got => !ask || (!!got?.error && /desconhecido/i.test(got.error));   // servidor sem esta medida
function measure(icon) {
	const look = StatusIcons.look?.(icon), hit = known.get(icon);
	if (!ask || !look || (hit && hit.start === look.start && Date.now() - hit.at < 30000)) return hit;
	wanted = icon;
	if (!waiting) waiting = setTimeout(fetchWanted, 160);   // só quem parou o mouse no ícone
	return hit?.start === look.start ? hit : null;
}
async function fetchWanted() {
	const icon = wanted, look = StatusIcons.look?.(icon);
	if (look && tip.showing(icon)) {
		const got = { start: look.start, at: Date.now() };
		try {
			const text = String(await ask('statui', `efeito ${icon}`, 8000)), cut = text.indexOf('|');
			if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1));
			got.data = JSON.parse(text.slice(cut + 1));
			got.rows = rowsOf(got.data);
			skillOf.set(icon, { skill: got.data.skill, lv: got.data.lv });
			bad.set(icon, got.data.deb);
			mark(icon);
		} catch (error) { got.error = error.message || 'Sem resposta.'; }
		known.set(icon, got);
		if (tip.showing(icon)) tip.redraw(icon);
	}
	waiting = 0;
	if (wanted !== icon && tip.showing(wanted)) measure(wanted);
}
/** [{ label, value, good }]: atributos, movimento e as linhas da janela Atributos que mudam. */
export function rowsOf({ st, speed, s }) {
	const out = [];
	[...BASE, ...TRAITS].forEach((stat, i) => { const d = st[1][i] - st[0][i]; if (d) out.push({ label: stat.name, value: `${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}`, good: d > 0 }); });
	if (speed[0] !== speed[1] && speed[0] > 0 && speed[1] > 0) { const p = Math.round((speed[0] / speed[1] - 1) * 100); if (p) out.push({ label: 'Velocidade de movimento', value: `${p > 0 ? '+' : '−'}${Math.abs(p)}%`, good: p > 0 }); }
	const tabs = s.map(x => build(x.v, x.data, skillName, id => `Monstro #${id}`)), diff = compareTabs(tabs[0], tabs[1]), seen = new Set();
	for (const row of [...diff.better, ...diff.worse, ...diff.added, ...diff.removed]) {
		if (seen.has(row.label)) continue;
		seen.add(row.label);
		out.push({ label: row.label, value: row.delta || row.b, good: row.good || (!row.delta && row.b !== '—') });
	}
	return out;
}

// ---------------------------------------------------------------- tooltip
const tip = createTip('buff', { selector: '[data-tip-buff]', idOf: n => Number(n.dataset.tipBuff) });
const seatOf = id => String(id).startsWith('seat:') ? Number(String(id).slice(5)) : 0;
const lines = icon => (StatusTable[icon]?.descript || []).map(l => String(l[0] || '').trim()).filter(t => t && !t.includes('%s'));
const skillFor = icon => skillOf.get(icon)?.skill || 0;
/** Título próprio do status; sem ele (só o efeito escrito), o nome da habilidade. */
const titleOf = icon => { const l = lines(icon), first = String(StatusTable[icon]?.descript?.[0]?.[0] || ''); return skillFor(icon) ? skillName(skillFor(icon)) : first && !first.includes('%s') ? l[0] : l[0] || `Efeito #${icon}`; };
function head(art, name, second, third) {
	const h = el('div', 'h'), pic = el('div', 'bf-ico'), n = el('div', 'n');
	if (art) pic.append(art);
	n.append(el('b', '', name), el('div', 'l1', second));
	if (third !== undefined) { const t = el('div', 'l2', third()); n.append(t); liveTime = { node: t, text: third }; }
	h.append(pic, n);
	return h;
}
tip.addSection({ id: 'head', order: 0, label: 'Ícone, nome e tempo', render(id) {
	const slot = seatOf(id);
	if (slot) {
		const now = Mesa.active(slot), group = Mesa.GRUPO.has(slot);
		if (!now) { liveTime = null; return head(figure(slot), `${SLOTS[slot]}: livre`, `Espaço da ${place(slot)}`); }
		return head(ItemSlot.img(plain(now.item)), nameOf(now.item), `${SLOTS[slot]} · ${group ? 'vale para os seus personagens no mapa' : 'só para este personagem'}`,
			() => { const x = Mesa.active(slot); return x ? `Faltam ${long(x.end - Date.now())}` : 'Acabou'; });
	}
	const look = StatusIcons.look?.(id), lv = skillOf.get(id)?.lv;
	if (!look) return null;
	let art = null;
	if (look.img) { art = el('canvas'); art.width = art.height = 32; art.getContext('2d').drawImage(look.img, 0, 0); }
	return head(art, titleOf(id), `${harmful(id) ? 'Efeito ruim' : 'Efeito bom'}${lv ? ` · nível ${lv}` : ''}`,
		() => { const x = StatusIcons.look?.(id); return !x ? 'Acabou' : x.end === Infinity ? 'Sem tempo para acabar' : `Faltam ${long(x.end - Renderer.tick)}`; });
} });
const ROWS = 8;
tip.addSection({ id: 'now', order: 10, label: 'Muda em você agora', render(id, ctx) {
	const slot = seatOf(id);
	if (slot) {
		const now = Mesa.active(slot);
		if (now) { const s = section('O que está dando'); s.append(el('div', 'desc', effectOf(now.item))); return s; }
		const list = ready(slot), s = section('Na mochila', list.length ? '' : 'nada para este espaço');
		for (const { item, count } of list.slice(0, 5)) { const r = el('div', 'bf-row'); r.append(el('span', '', nameOf(item.ITID)), el('b', '', `×${fmt(count)}`)); s.append(r); }
		if (list.length > 5) s.append(el('div', 'more', `e mais ${list.length - 5}`));
		return s;
	}
	const got = measure(id), s = section('Muda em você agora'), grid = el('div', 'bf-now');
	if (silent(got)) return null;
	if (!got) for (const w of [120, 90, 105]) { const r = el('div', 'bf-row'); r.append(sk(w), sk(34)); grid.append(r); }
	else if (got.error) grid.append(el('div', 'wait', got.error));
	else if (!got.rows.length) grid.append(el('div', 'bf-none', 'Nenhum atributo. O efeito é outro: veja abaixo.'));
	else {
		const list = ctx.full ? got.rows : got.rows.slice(0, ROWS);
		for (const row of list) { const r = el('div', 'bf-row'); r.append(el('span', '', row.label), el('b', row.good ? 'ok' : 'bad', row.value)); grid.append(r); }
		if (list.length < got.rows.length) grid.append(el('div', 'more', `e mais ${got.rows.length - list.length} (Shift mostra)`));
	}
	s.append(grid);
	return s;
} });
tip.addSection({ id: 'what', order: 20, label: 'O que faz', render(id) {
	if (seatOf(id)) return null;
	const skill = skillFor(id), text = skill ? textOf(skill) : null, s = section('O que faz'), d = el('div', 'desc');
	// Os números entram em cima: até eles chegarem, aqui fica o lugar do texto, e nada que já se lia sai do lugar.
	if (!silent(current(id)) && !current(id)) { for (const w of ['92%', '78%', '40%']) { const r = el('div', 'bf-row'); r.append(sk(w)); d.append(r); } s.append(d); return s; }
	if (text?.desc.length) d.append(colorNodes(reflow(text.desc), ink));
	else { const l = lines(id), own = l.length > 1 ? l.slice(1) : l; if (!own.length) return null; d.append(own.join('. ')); }
	s.append(d);
	const lv = skillOf.get(id)?.lv, row = lv && text?.levels.find(r => r.lv === lv);
	if (row) { const r = el('div', 'bf-lv'), t = el('span'); t.append(colorNodes(row.text, ink)); r.append(el('b', '', `Nv ${lv}`), t); s.append(r); }
	return s;
} });
tip.addSection({ id: 'foot', order: 99, label: 'Linha de atalhos', render: id => seatOf(id) ? footer('buff', ['Clique: usar, renovar ou trocar']) : footer('buff') });
addCss(`
.bf-ico{flex:none;width:44px;height:44px;border-radius:6px;background:var(--ui-slot-bg);border:1px solid var(--ui-slot-line);display:flex;align-items:center;justify-content:center}
.bf-ico img,.bf-ico canvas{width:32px;height:32px;object-fit:contain;image-rendering:pixelated}
.bf-ico svg{width:26px;height:26px;fill:none;stroke:var(--ui-tx-2);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.bf-row{display:flex;justify-content:space-between;gap:12px;min-height:18px;font-size:calc(var(--ui-fs) - 1px)}
.bf-row span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ui-tx-2)}
.bf-row b{flex:none;font-variant-numeric:tabular-nums;color:var(--ui-tx)}
.bf-now{min-height:54px}
.bf-none{color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1px)}
.bf-lv{display:flex;gap:8px;margin-top:5px;padding:4px 7px;border-radius:4px;background:var(--ui-sel);font-size:calc(var(--ui-fs) - 1px)}
.bf-lv>b{flex:none;color:var(--ui-ac)}
`);

globalThis.__buffBar = { draw, tip };
export default { mount, draw };
