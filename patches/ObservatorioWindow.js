/**
 * Observatório do Midgard: mostra o que o servidor mediu (zeny, cash, EXP, abates, mapas).
 * Só leitura. Dados: @obsui <pedido> get <desde> <a|m|t> <char>, JSON montado em
 * third-party/midgard/files/src/map/midgard/observatory.cpp.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import { el, mapName, mobName } from 'UI/Components/CacadasWindow/CacadasShared.js';
import DB from 'DB/DBManager.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { diagnose } from './ObservatorioDiag.js';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import html from './ObservatorioWindow.html?raw';
import css from './ObservatorioWindow.css?raw';
/** Nome de mapa e de monstro com o tooltip deles (#371, #375). */
const mapCell = map => { const s = el('span', 'tip-map', mapName(map)); s.dataset.map = map; return s; };
const mobCell = (id, text = mobName(id)) => { const s = el('span', 'tip-mob', text); s.dataset.mob = id; return s; };

const CMD = 'obsui';
const SMALL_SAMPLE = 10;   // minutos
const KINDS = {
	monster: 'Zeny dos monstros', npc_shop: 'Lojas de NPC', script: 'NPC', vending: 'Lojas de jogadores', buying_store: 'Lojas de compra',
	trade: 'Trocas', consume: 'Uso de itens e habilidades', cash_shop: 'Cash Shop', gm: 'Comandos de GM', mail: 'Correio', auction: 'Leilão',
	quest: 'Missões', barter: 'Lojas de troca', craft: 'Fabricação', steal: 'Roubo', mvp: 'Prêmios de MVP', other: 'Outros'
};

// Nome interno do NPC no servidor -> nome para o jogador; os demais aparecem como são.
const NPCS = { CompanionLife: 'Serviços de companion', CashPointRewards: 'Recompensas de cash', cacadas_ctrl: 'Caçadas', AffixWorkshopController: 'Oficina de Afixos', SeloIndestrutivel: 'Selo de Indestrutibilidade', mercado_ctrl: 'Mercado Central', MidgardKit39: 'Kit de teste',
	'forge:refine': 'Forja: refino', 'forge:grade': 'Forja: grade', 'forge:enchant': 'Forja: encantamento', 'forge:official': 'Forja: encantamento oficial', 'forge:buy': 'Forja: compra de materiais' };
// Oficinas: origem do Dust e da Essence, e operações da Forja.
const WORK = { recycle: 'Reciclagem manual', recycle_auto: 'Reciclagem automática', bestiary: 'Bestiário', legacy: 'Legado de classes', arsenal: 'Arsenal', refine: 'Refino', grade: 'Grade', enchant: 'Encantamento', official: 'Encantamento oficial', cards: 'Oficina de Cartas', buy: 'Trocas na aba Materiais' };
const GRADE = ['', 'D', 'C', 'B', 'A'];

const win = new GUIComponent('ObservatorioWindow', css);
win.render = () => html;
const icon = new GUIComponent('ObservatorioIcon', ':host{--ui-mod:#8fb7d8;right:195px;top:121px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Observatório"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 21h18M6 17v-5M11 17V8M16 17v-7"/><path style="stroke:var(--ui-gold)" d="M4 7l6-4 5 3 5-4"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('ObservatorioWindow', { x: 220, y: 90, days: 0, mode: 't', tab: 'maps', sort: 'exp', hotkey: null }, 1.0);
let ask = null, keepOpen = false, warpTimer = null, keyControl = null;
let data = null, chr = 0, epoch = 0, loading = false;
let diag = null, diagError = '', diagLoading = false;

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
/** 1.234.567 -> "1,23 mi": os cartões e a tabela não têm largura para o número inteiro. */
function short(n) {
	const abs = Math.abs(n = Number(n) || 0);
	for (const [size, unit] of [[1e12, 'tri'], [1e9, 'bi'], [1e6, 'mi'], [1e4, 'mil']]) {
		if (abs < size) continue;
		const v = n / (unit === 'mil' ? 1e3 : size);
		return `${v.toLocaleString('pt-BR', { maximumFractionDigits: Math.abs(v) < 100 ? 2 : 0 })} ${unit}`;
	}
	return fmt(n);
}
function time(min) { return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`; }
/** Rodapé; erro de uma ação (`result`) também vira aviso no alto da janela (#782). Estado da tela (medição desligada) fica só no rodapé. */
function setMessage(text, error = false, result = error) { const box = $('.ob-message'); box.textContent = text; box.classList.toggle('error', error); if (result) UiTheme.winResult(win, text, 'bad'); }

/** Começo do período no relógio do jogador; o servidor guarda por hora, em UTC. */
function since(days = prefs.days) {
	const d = new Date();
	d.setHours(0, 0, 0, 0);
	if (days > 0) d.setDate(d.getDate() - days + 1);
	return Math.floor(d.getTime() / 1000);
}
function parse(text) {
	const cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1));
}
function shape(raw) {
	return {
		on: raw.on,
		chars: raw.chars.map(([name, id]) => ({ name, id })),
		maps: raw.maps.map(([map, auto, manual, kills, mvps, exp, job, zeny, loot, deaths]) => ({ map, min: auto + manual, auto, manual, kills, mvps, exp, job, gain: zeny + loot, deaths })),
		money: raw.money.map(([metric, kind, detail, qty, gain, spent]) => ({ metric, kind, detail, qty, gain, spent })),
		work: raw.work.map(([metric, kind, detail, qty, gain, spent]) => ({ metric, kind, detail, qty, gain, spent })),
		mobs: raw.mobs.map(([kind, id, qty]) => ({ kind, id, qty }))
	};
}
/** Sempre a conta inteira, 7 dias, automático e manual: não depende dos filtros. */
async function refreshDiag() {
	if (!ask || diagLoading) return;
	diagLoading = true; diagError = '';
	try {
		const week = shape(parse(String(await ask(CMD, `get ${since(7)} t 0`, 12000))));
		const raw = parse(String(await ask(CMD, `diag ${since(7)} ${-new Date().getTimezoneOffset() * 60}`, 12000)));
		const days = raw.days.map(([, gain, spent, cashIn, cashOut, min]) => ({ gain, spent, cashIn, cashOut, min }));
		diag = diagnose({ days, maps: week.maps.map(m => ({ ...m, map: mapName(m.map) })), money: week.money, cfg: raw.cfg });
	} catch (error) { diagError = error.message; }
	diagLoading = false;
	if (win.__active && prefs.tab === 'diag') drawBody();
}
async function refresh(quiet = false) {
	if (prefs.tab === 'diag') refreshDiag();
	if (!ask) { if (!quiet) setMessage('Servidor indisponível.', true); return; }
	const mine = ++epoch;
	loading = true;
	if (!quiet) setMessage('Carregando…');
	try {
		const text = String(await ask(CMD, `get ${since()} ${prefs.mode} ${chr}`, 12000));
		if (mine !== epoch) return;
		data = shape(parse(text));
		loading = false;
		if (win.__active) { setMessage(data.on ? '' : 'A medição está desligada. Ligue com @midgard enable observatory.', !data.on, false); draw(); }
	} catch (error) {
		if (mine !== epoch) return;
		loading = false;
		if (!quiet && win.__active) { setMessage(error.message, true); draw(); }
	}
}

const total = (list, key) => list.reduce((sum, row) => sum + row[key], 0);
function card(label, value, note = '', tone = '', title = '') {
	const box = el('div', 'ob-card');
	box.append(el('span', '', label), el('b', tone, value), el('small', '', note));
	box.title = title;
	return box;
}
function drawCards() {
	const { maps, money } = data, zeny = money.filter(m => m.metric === 'zeny'), cash = money.filter(m => m.metric === 'cash');
	const min = total(maps, 'min'), exp = total(maps, 'exp'), gain = total(zeny, 'gain'), spent = total(zeny, 'spent');
	const net = gain - spent, mvps = total(maps, 'mvps');
	$('.ob-cards').replaceChildren(
		card('Tempo online', time(min), `${time(total(maps, 'auto'))} de Auto Caça`),
		card('Saldo de zeny', `${net > 0 ? '+' : ''}${short(net)}`, `+${short(gain)} / −${short(spent)}`, net < 0 ? 'bad' : 'good', `Entrou ${fmt(gain)}, saiu ${fmt(spent)}`),
		card('EXP de base', short(exp), `classe: ${short(total(maps, 'job'))}`, '', `${fmt(exp)} de base`),
		card('Abates', fmt(total(maps, 'kills')), mvps ? `${fmt(mvps)} MVP` : 'nenhum MVP'),
		card('Mortes', fmt(total(maps, 'deaths')), min ? `em ${time(min)}` : ''),
		card('Cash', `+${fmt(total(cash, 'gain'))}`, `gasto: ${fmt(total(cash, 'spent'))}`)
	);
}
function table(head, rows) {
	const t = el('table'), tr = el('tr');
	for (const h of head) {
		const th = el('th', h.sort ? `sort${prefs.sort === h.sort ? ' on' : ''}` : '', `${h.label}${h.sort && prefs.sort === h.sort ? ' ▾' : ''}`);
		if (h.sort) { th.title = 'Ordenar'; th.addEventListener('click', () => { prefs.sort = h.sort; prefs.save?.(); drawBody(); }); }
		tr.append(th);
	}
	t.append(tr, ...rows);
	return t;
}
function row(cells, small = false) {
	const tr = el('tr', small ? 'small' : '');
	for (const c of cells) { const td = el('td'); td.append(...[].concat(c)); tr.append(td); }
	return tr;
}
function drawMaps() {
	const keys = { time: m => m.min, exp: m => m.perHour.exp, kills: m => m.perHour.kills, gain: m => m.perHour.gain };
	const key = keys[prefs.sort] || keys.exp;
	// Mapa sem abate (cidade) não tem rendimento de caça; menos de 1 minuto não dá taxa.
	const maps = data.maps.filter(m => m.kills > 0 && m.min > 0)
		.map(m => ({ ...m, perHour: { exp: m.exp * 60 / m.min, kills: m.kills * 60 / m.min, gain: m.gain * 60 / m.min } }))
		.sort((a, b) => (a.min < SMALL_SAMPLE) - (b.min < SMALL_SAMPLE) || key(b) - key(a));
	if (!maps.length) return empty('Nenhum mapa com abates neste período.');
	return table([{ label: 'Mapa' }, { label: 'Tempo', sort: 'time' }, { label: 'EXP/h', sort: 'exp' }, { label: 'Abates/h', sort: 'kills' }, { label: 'Zeny + loot/h', sort: 'gain' }, { label: 'Mortes' }],
		maps.map(m => row([m.min < SMALL_SAMPLE ? [mapCell(m.map), el('small', '', 'amostra pequena')] : mapCell(m.map), time(m.min), short(m.perHour.exp), fmt(m.perHour.kills), short(m.perHour.gain), fmt(m.deaths)], m.min < SMALL_SAMPLE)));
}
function sourceName(m) {
	if (m.detail.startsWith('item:')) return `Uso de ${DB.getItemInfo(+m.detail.slice(5))?.identifiedDisplayName || `item #${m.detail.slice(5)}`}`;
	if (m.metric === 'dust' || m.metric === 'essence') return WORK[m.kind] || m.kind;
	if (m.metric === 'material') return DB.getItemInfo(+m.detail)?.identifiedDisplayName || `Item #${m.detail}`;
	return NPCS[m.detail] || m.detail || KINDS[m.kind] || m.kind;
}
function flows(title, list, key) {
	const box = el('div'), sum = total(list, key), head = el('h4', key === 'gain' ? 'good' : 'bad');
	head.append(el('span', '', title), el('span', '', fmt(sum)));
	box.append(head);
	const rows = list.filter(m => m[key] > 0).sort((a, b) => b[key] - a[key]);
	for (const m of rows) {
		const line = el('div', `ob-flow${key === 'spent' ? ' out' : ''}`), bar = el('i');
		bar.style.width = `${m[key] / rows[0][key] * 100}%`;
		line.append(bar, el('span', '', sourceName(m)), el('b', '', fmt(m[key])));
		line.title = `${fmt(m.qty)} transações, ${Math.round(m[key] / sum * 100)}% do total`;
		box.append(line);
	}
	if (!rows.length) box.append(el('small', '', 'Nada neste período.'));
	return box;
}
function drawMoney(metric) {
	const list = data.money.filter(m => m.metric === metric), box = el('div', 'ob-flows');
	if (!list.length) return empty(`Nenhum movimento de ${metric} neste período.`);
	box.append(flows('Entrou', list, 'gain'), flows('Saiu', list, 'spent'));
	return box;
}
function drawWork() {
	const pick = (metric, kind) => data.work.filter(m => m.metric === metric && (!kind || m.kind === kind));
	if (!data.work.length) return empty('Nenhuma operação nas oficinas neste período.');
	const box = el('div', 'ob-work'), title = text => el('h4', '', text), percent = (hit, n) => `${fmt(hit)} (${Math.round(hit / n * 100)}%)`;
	const ops = ['refine', 'grade', 'enchant', 'official'].map(kind => ({ kind, rows: pick('workshop', kind) })).filter(o => o.rows.length);
	if (ops.length) {
		const zeny = kind => total(data.money.filter(m => m.metric === 'zeny' && m.detail === `forge:${kind}`), 'spent');
		box.append(title('Forja'), table([{ label: 'Operação' }, { label: 'Tentativas' }, { label: 'Sucessos' }, { label: 'Essence Dust' }, { label: 'Zeny' }],
			ops.map(({ kind, rows }) => row([WORK[kind], fmt(total(rows, 'qty')), percent(total(rows, 'gain'), total(rows, 'qty')), fmt(total(pick('dust', kind), 'spent')), fmt(zeny(kind))]))));
		const details = el('details'), name = (kind, n) => !n ? WORK[kind] : kind === 'refine' ? `Refino para +${n}` : kind === 'grade' ? `Grade ${GRADE[n] || n}` : `Encantamento nível ${n}`;
		details.open = !!root().querySelector('.ob-work details')?.open;
		details.append(el('summary', '', 'Sucessos por nível'), table([{ label: 'Alvo' }, { label: 'Tentativas' }, { label: 'Sucessos' }],
			ops.flatMap(o => [...o.rows].sort((a, b) => a.detail - b.detail).map(r => row([name(o.kind, +r.detail), fmt(r.qty), percent(r.gain, r.qty)])))));
		box.append(details);
	}
	const recycled = total(pick('workshop', 'recycle'), 'qty');
	for (const [metric, label] of [['dust', 'Essence Dust'], ['essence', 'Card Essence']]) {
		const list = pick(metric), pair = el('div', 'ob-flows');
		if (!list.length) continue;
		pair.append(flows('Entrou', list, 'gain'), flows('Saiu', list, 'spent'));
		box.append(title(metric === 'dust' && recycled ? `${label} · ${fmt(recycled)} itens reciclados` : label), pair);
	}
	const used = ['refine', 'grade', 'official', 'buy'].map(kind => [kind, pick('material', kind)]).filter(([, list]) => list.length);
	if (used.length) {
		const pair = el('div', 'ob-flows');
		pair.append(...used.map(([kind, list]) => flows(WORK[kind], list, 'spent')));
		box.append(title('Materiais gastos'), pair);
	}
	return box;
}
function drawMobs() {
	if (!data.mobs.length) return empty('Nenhum abate neste período.');
	// nome que a tabela do client não tem vem do catálogo do Atlas; pede e redesenha quando chegar
	if (data.mobs.some(m => mobName(m.id).startsWith('Monstro #'))) WorldData.cat();
	const all = total(data.maps, 'kills') || 1;
	const tag = { mvp: 'MVP', mvp_summon: 'MVP invocado', summon: 'invocado' };
	return table([{ label: 'Monstro' }, { label: 'Abates' }, { label: '% do total' }],
		data.mobs.map(m => row([tag[m.kind] ? [mobCell(m.id), el('small', '', tag[m.kind])] : mobCell(m.id), fmt(m.qty), `${(m.qty / all * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`])));
}
function drawDiag() {
	if (!diag) return empty(diagError || 'Analisando…');
	const box = el('div'), label = { alert: 'Atenção', ok: 'Normal', unknown: 'Dados insuficientes' };
	for (const r of diag) {
		const item = el('div', 'ob-diag');
		item.append(el('em', r.status, label[r.status]), el('b', '', r.title), el('div', '', r.value));
		if (r.advice) item.append(el('div', '', r.advice));
		item.append(el('small', '', `${r.limit} Base: ${r.sample}.`));
		box.append(item);
	}
	return box;
}
function empty(text) { return el('div', 'ob-empty', text); }
function drawBody() {
	root().querySelectorAll('.ob-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === prefs.tab));
	const body = $('.ob-body');
	if (!data) { body.replaceChildren(empty(loading ? 'Carregando…' : 'Sem dados. Clique em ↻ para tentar de novo.')); return; }
	body.replaceChildren(prefs.tab === 'zeny' || prefs.tab === 'cash' ? drawMoney(prefs.tab) : prefs.tab === 'work' ? drawWork() : prefs.tab === 'mobs' ? drawMobs() : prefs.tab === 'diag' ? drawDiag() : drawMaps());
	$('.ob-note').textContent = prefs.tab === 'maps' ? 'Loot = valor de venda no NPC, vendido ou não. Gastos não descontados.'
		: prefs.tab === 'diag' ? 'Últimos 7 dias, conta inteira. Só informa; nada é alterado no jogo.'
		: prefs.tab === 'work' ? 'Forja, Reciclagem e Oficina de Cartas. Afixos e Selo aparecem na aba Zeny.'
		: prefs.tab === 'mobs' ? 'Até 100 monstros mais abatidos.' : 'Passe o mouse numa linha para ver o número de transações.';
}
function draw() {
	if (!win.__active) return;
	root().querySelectorAll('.ob-seg').forEach(g => g.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.value === String(prefs[g.dataset.group]))));
	if (data) {
		const select = $('.ob-char');
		select.replaceChildren(...[{ id: 0, name: 'Todos os personagens' }, ...data.chars].map(c => { const o = el('option', '', c.name); o.value = c.id; return o; }));
		select.value = String(chr);
		drawCards();
	}
	drawBody();
}

win.setTransport = fn => { ask = fn; };
win.open = function () { keepOpen = true; if (!this.__active) this.append(); draw(); refresh(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.init = function () {
	// tooltips de monstro e de mapa (#371, #375)
	MobTooltip.delegate(this.getRoot(), '[data-mob]', n => +n.dataset.mob);
	MapTooltip.delegate(this.getRoot(), '[data-map]', n => n.dataset.map);
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.ob-title');
	$('.ob-close').addEventListener('click', () => this.close());
	$('.ob-refresh').addEventListener('click', () => refresh());
	$('.ob-help').addEventListener('click', () => { $('.ob-help-back').hidden = false; });
	$('.ob-help-done').addEventListener('click', () => { $('.ob-help-back').hidden = true; });
	$('.ob-char').addEventListener('change', event => { chr = Number(event.target.value) || 0; refresh(); });
	root().querySelectorAll('.ob-seg button').forEach(b => b.addEventListener('click', () => {
		const group = b.parentNode.dataset.group;
		prefs[group] = group === 'days' ? Number(b.dataset.value) : b.dataset.value;
		prefs.save?.(); draw(); refresh();
	}));
	root().querySelectorAll('.ob-tabs button').forEach(b => b.addEventListener('click', () => { prefs.tab = b.dataset.tab; prefs.save?.(); $('.ob-body').scrollTop = 0; drawBody(); if (prefs.tab === 'diag') refreshDiag(); }));
	keyControl = mountHotkeyControl({
		root: root(), record: $('.ob-key'), clear: $('.ob-key-clear'), theme: 'dark',
		get: hotkey.key, set: hotkey.set
	});
};
win.onAppend = function () { draw(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!$('.ob-help-back').hidden) $('.ob-help-back').hidden = true;
	else this.close();
	return false;
};
win.onRemove = function () {
	keyControl?.cancel?.();
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.();
};
// Só vale dentro do mapa: o ícone está montado.
icon.init = function () {
	const button = this.getRoot().querySelector('button');
	button.addEventListener('mousedown', event => event.stopImmediatePropagation());
	button.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () {
	if (keepOpen && !win.__active) win.append();
	clearTimeout(warpTimer);
	warpTimer = setTimeout(() => { if (keepOpen) refresh(true); }, 2500);
};
export const observatorioIcon = UIManager.addComponent(icon);
// Atalho pelo hub (épico 40): abre/fecha no mapa; a HUD lê a tecla do hub (icon.hotkey). prefs.hotkey segue como cópia.
const hotkey = Hotkeys.register({
	id: 'observatorio.open', label: 'Abrir o Observatório', module: 'Observatório', group: 'midgard', icon: observatorioIcon,
	legacy: { prefs: prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});
WorldData.onChange(what => { if (what === 'cat' && win.__active && data) draw(); });

export default UIManager.addComponent(win);
