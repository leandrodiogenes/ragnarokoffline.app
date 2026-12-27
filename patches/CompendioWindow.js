/**
 * Compêndio de Midgard (DEC-24): resumo dos sistemas, soma dos bônus por origem e próximos passos.
 * Só a soma dos bônus é do servidor (@compui, compendium.hpp); o resto vem dos pedidos das próprias janelas.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { ELEMENTS, RACES, el, fmt, mapName, mobName } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import BestiarioWindow from 'UI/Components/BestiarioWindow/BestiarioWindow.js';
import { MARKS, RANKS, rankOf } from 'UI/Components/BestiarioWindow/BestiarioConta.js';
import LegadoWindow, { PATHS } from 'UI/Components/LegadoWindow/LegadoWindow.js';
import { POWERS } from 'UI/Components/LegadoWindow/LegadoPoderes.js';
import { decode } from 'UI/Components/LegadoWindow/LegadoTabuleiro.js';
import ArsenalWindow, { markText } from 'UI/Components/ArsenalWindow/ArsenalWindow.js';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import MobLook from 'DB/Monsters/MobLook.js';
import html from './CompendioWindow.html?raw';
import css from './CompendioWindow.css?raw';
/** Nome de mapa e de monstro com o tooltip deles (#371, #375). */
const withMob = (node, id) => { node.dataset.mob = id; return node; };
const mapCell = map => { const s = el('span', 'tip-map', mapName(map)); s.dataset.map = map; return s; };
const mobCell = (id, text = mobName(id)) => { const s = el('span', 'tip-mob', text); s.dataset.mob = id; return s; };

const ROWS = 6;                    // linhas por assunto nos próximos passos
const ABOVE = 15, BELOW = 60;      // "perto do meu nível", como no Bestiário
const STARS = [[1, 'Veloz'], [2, 'Sem cair'], [4, 'Na mão']], CLASS_RANKS = ['D', 'C', 'B', 'A', 'S'];
const SOURCES = { forge: 'Grade da Forja', bestiary: 'Bestiário', mvp: 'MVPs', legacy: 'Legado', board: 'Tabuleiro', arsenal: 'Arsenal', album: 'Álbum de Cartas', power: 'Poderes do Legado' };
const CLASSES = { 0: 'monstros comuns', 1: 'chefes', 6: 'qualquer monstro' };   // e_classAE do rAthena

/** Atributo -> [grupo, texto(sub), sufixo, sinal]. Ordem da tela. */
const STATS = {
	str: ['Atributos', 'STR'], agi: ['Atributos', 'AGI'], vit: ['Atributos', 'VIT'], int: ['Atributos', 'INT'], dex: ['Atributos', 'DEX'], luk: ['Atributos', 'LUK'],
	atk: ['Ataque', 'ATK'], matk: ['Ataque', 'MATK'], atkrate: ['Ataque', 'ATK', '%'], matkrate: ['Ataque', 'MATK', '%'], crit: ['Ataque', 'CRIT'], hit: ['Ataque', 'HIT'], aspd: ['Ataque', 'Velocidade de ataque', '%'],
	cast: ['Ataque', 'Conjuração variável', '%'], longatk: ['Ataque', 'Dano à distância', '%'], critatk: ['Ataque', 'Dano crítico', '%'], shortatk: ['Ataque', 'Dano corpo a corpo', '%'], size: ['Ataque', 'Dano em todos os tamanhos', '%'], magicele: ['Ataque', 'Dano mágico', '%'],
	igndef: ['Ataque', 'Ignora DEF', '%'], ignmdef: ['Ataque', 'Ignora MDEF', '%'], delay: ['Ataque', 'Pós-conjuração', '%'], spcost: ['Ataque', 'Custo de SP', '%'], class: ['Ataque', s => `Dano físico contra ${CLASSES[s] || 'outra classe'}`, '%'], magicclass: ['Ataque', s => `Dano mágico contra ${CLASSES[s] || 'outra classe'}`, '%'],
	race: ['Contra raças', s => `Dano físico: ${RACES[s] || 'todas'}`, '%'], magicrace: ['Contra raças', s => `Dano mágico: ${RACES[s] || 'todas'}`, '%'],
	hp: ['Defesa', 'HP máximo'], hprate: ['Defesa', 'HP máximo', '%'], sprate: ['Defesa', 'SP máximo', '%'], def: ['Defesa', 'DEF'], mdef: ['Defesa', 'MDEF'], flee: ['Defesa', 'FLEE'], heal: ['Defesa', 'Cura', '%'],
	neardef: ['Defesa', 'Dano corpo a corpo recebido', '%', -1], longdef: ['Defesa', 'Dano à distância recebido', '%', -1], magicdef: ['Defesa', 'Dano mágico recebido', '%', -1],
	subclass: ['Defesa', s => `Dano recebido de ${CLASSES[s] || 'outra classe'}`, '%', -1], subele: ['Defesa', s => `Dano elemental recebido: ${ELEMENTS[s] || 'todos'}`, '%', -1],
	executa: ['Ataque', 'Dano em monstro com menos de 35% da vida', '%'], dia_atk: ['Ataque', 'ATK e MATK de dia', '%'], area: ['Ataque', 'Células em volta no ataque básico'], meteoro: ['Ataque', 'Meteor Storm no ataque básico (0,1%)'],
	noite_hp: ['Defesa', 'HP máximo à noite', '%'], noite_chefe: ['Defesa', 'Dano recebido de chefes à noite', '%', -1], fatal: ['Defesa', 'Minutos entre salvamentos do golpe fatal'], abate: ['Defesa', 'HP e SP máximos por abate (0,1%)'],
	dust: ['Ganhos', 'Chance de Dust no MVP', '%'], caixas: ['Ganhos', 'Caixas raras', '%'], mvp: ['Ganhos', 'Drops de MVP', '%'], carta: ['Ganhos', 'Chance de carta', '%'], etel: ['Ganhos', 'Etel Dust por monstro (0,01%)'],
	peso: ['Ganhos', 'Peso máximo'], poupa: ['Ganhos', 'Receita sem gastar material', '%'], recicla: ['Ganhos', 'Dust da Reciclagem', '%'],
	hpkill: ['Ganhos', 'HP por abate'], spkill: ['Ganhos', 'SP por abate'], speed: ['Ganhos', 'Velocidade de movimento', '%'],
	exp: ['Ganhos', 'EXP de monstros', '%'], drop: ['Ganhos', 'Chance de drop', '%'], recycle: ['Ganhos', 'Dust da Reciclagem', '%']
};
const SIX = ['str', 'agi', 'vit', 'int', 'dex', 'luk'];
/** Soma as linhas do servidor por atributo, guardando quanto veio de cada origem. "Todos os atributos" vira os seis. */
export function sumBonus(rows) {
	const out = new Map();
	for (const [source, name, sub, value] of rows) if (source !== 'power') for (const stat of name === 'all' ? SIX : [name]) {
		const key = `${stat}:${sub}`, row = out.get(key) || { stat, sub, total: 0, from: new Map() };
		row.total += value;
		row.from.set(source, (row.from.get(source) || 0) + value);
		out.set(key, row);
	}
	const order = Object.keys(STATS);
	return [...out.values()].sort((a, b) => order.indexOf(a.stat) - order.indexOf(b.stat) || a.sub - b.sub);
}

const win = new GUIComponent('CompendioWindow', css);
win.render = () => html;
const icon = new GUIComponent('CompendioIcon', ':host{--ui-mod:#7fb0c9;right:3px;top:277px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Compêndio de Midgard"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M5 4h12a2 2 0 012 2v14H7a2 2 0 01-2-2z"/><path d="M5 18a2 2 0 012-2h12"/><path style="stroke:var(--ui-gold)" d="M12 7l1 2 2 .3-1.500 1.400.4 2.100L12 11.800l-1.900 1 .4-2.100L9 9.300l2-.3z"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('CompendioWindow', { x: 240, y: 80, hotkey: null, tab: 'sum' }, 1.0);
let ask = null, keepOpen = false, keyControl = null, busy = false, epoch = 0;
let now = null, fixed = null;   // respostas do momento; catálogos, que não mudam

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
/** Rodapé e, se for resultado de ação (tom), aviso no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function setMessage(text, tone = '') { const box = $('.cp-message'); box.textContent = text; box.className = `cp-message ${tone}`; UiTheme.winResult(win, text, tone); }
function btn(text, click, cls = '') { const b = el('button', cls, text); b.addEventListener('click', click); return b; }
async function request(cmd, line) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask(cmd, line, 15000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '0');
}
/** Sistema desligado ou com erro vira null: os outros continuam aparecendo. */
const soft = (cmd, line) => request(cmd, line).catch(() => null);
async function refresh(quiet = false) {
	const mine = ++epoch;
	if (!quiet) setMessage('Carregando…');
	try {
		// #1192: tudo junto (antes era um pedido por vez; um módulo mudo custava 15 s por pedido, em fila).
		const next = prefs.tab === 'next';
		const [bonus, best, legacy, board, ars, got, alive] = await Promise.all([
			request('compui', 'bonus'), soft('bestui', 'list'), soft('legui', 'list'), soft('legui', 'board'), soft('arsui', 'list'),
			next && !fixed ? Promise.all([soft('bestui', 'cat'), soft('bestui', 'maps'), soft('arsui', 'cat'), soft('arsui', 'maps')]).then(([cat, maps, items, sets]) => ({ cat, maps, items, sets })) : null,
			next ? ask('cacadasui', 'mvpstate', 8000).then(String, () => '') : null,
		]);
		// Só guarda quando tudo chegou: numa falha passageira, tenta de novo na próxima.
		if (got && Object.values(got).every(Boolean)) fixed = got;
		if (mine !== epoch) return;
		now = { bonus, best, legacy, board, ars, alive };
		if (!quiet) setMessage('');
	} catch (error) { if (mine === epoch && win.__active) setMessage(error.message, 'error'); return; }
	draw();
}
async function act(work) {
	if (busy) return;
	busy = true;
	try { await work(); } catch (error) { setMessage(error.message, 'error'); }
	busy = false;
}
const claims = () => [['bestui', now?.best?.dust], ['legui', now?.legacy?.owed], ['arsui', now?.ars?.dust]].filter(c => c[1] > 0);
const claimAll = () => act(async () => {
	let got = 0;
	try { for (const [cmd] of claims()) got += await request(cmd, 'claim'); } finally { if (got) setMessage(`Você recebeu ${fmt(got)} de Essence Dust.`, 'good'); await refresh(true); }
});
/** Teleporta; com alvos, o Auto Caça liga ao chegar (os outros monstros do mapa ficam como estavam). */
async function travel(map, targets = null) {
	if (targets?.length) {
		const r = String(await ask('botui', `cacada 1 ${map} -1 ${targets.slice(0, 25).join(',')}`, 6000));
		if (!r.startsWith('ok')) throw Error(`Auto Caça: ${r.split('|')[1] || 'pedido recusado'}`);
	}
	await request('forgeui', `go ${map}`);
	setMessage(`Boa caçada em ${mapName(map)}!`, 'good');
}
/** Monstros que derrubam os itens naquele mapa. Drop de "qualquer monstro" não vira alvo. */
async function droppers(map, items) {
	const mobs = new Set();
	for (const info of await Promise.all(items.map(id => request('arsui', `get ${id}`)))) {   // #1192: juntos
		for (const [mob, , mvp, , , where] of info.mobs) if (!mvp && where.some(w => w[0] === map)) mobs.add(mob);
		for (const [place, , , list] of info.extra) if (place === map) list.forEach(mob => mobs.add(mob));
	}
	return [...mobs];
}

// ---------------------------------------------------------------- contas
const near = level => level <= now.best.level + ABOVE && level >= now.best.level - BELOW;
const hiddenMap = map => Preferences.get('BestiarioWindow', {}, 1.0).noBossnia && /^bossnia/.test(map);
const nextOf = (steps, n) => steps.find(s => n < s);
/** Peças com rank que não estão no tabuleiro deste personagem, ou que podem crescer. */
const loosePieces = b => { const placed = decode(b.saved[b.me] || '-'); return b.ranks.filter((rank, path) => rank && (placed.find(p => p.path === path)?.size || 0) < rank).length; };

// ---------------------------------------------------------------- desenho
function grid(rows) {
	const t = el('table');
	t.append(...rows.map(cells => { const r = el('tr'); r.append(...cells.map(c => { const td = el('td'); td.append(...[].concat(c)); return td; })); return r; }));
	return t;
}
function card(title, lines, part, buttons) {
	const c = el('div', 'cp-card'), bar = el('div', 'cp-bar'), fill = el('i'), foot = el('div', 'cp-foot');
	fill.style.width = `${Math.max(0, Math.min(1, part)) * 100}%`;
	bar.append(fill);
	foot.append(...buttons);
	c.append(el('h3', '', title), el('b', '', lines[0]), bar, ...lines.slice(1).map(t => el('div', '', t)), foot);
	return c;
}
/** Monstros criados no Editor de monstros que estão no Bestiário (#1150); nenhum = sem cartão. Os pontos deles já entram no cartão do Bestiário. */
function madeCard(best) {
	const all = MobLook.counts('b'), kills = new Map(best.kills), mvps = new Map(best.mvps.map(m => [m[0], m]));
	if (!all.length) return null;
	const hunted = all.filter(id => kills.get(id) > 0), stars = all.reduce((n, id) => n + STARS.filter(([bit]) => mvps.get(id)?.[1] & bit).length, 0);
	const fast = all.map(id => mvps.get(id)).filter(m => m?.[2] > 0).sort((a, b) => a[2] - b[2])[0];
	return card('Monstros próprios', [`${fmt(hunted.length)} de ${fmt(all.length)} já caçados`, `${fmt(hunted.reduce((n, id) => n + kills.get(id), 0))} abates, ${fmt(stars)} ${stars === 1 ? 'estrela' : 'estrelas'} de MVP`,
		fast ? `Luta mais rápida: ${mobName(fast[0])}, ${(fast[2] / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s` : 'Nenhum MVP próprio vencido ainda'], hunted.length / all.length, [btn('Abrir', () => BestiarioWindow.openTab('mobs', hunted[0] || all[0]))]);
}
function drawSum() {
	const { best, legacy, board, ars } = now, out = [], part = (steps, n) => { const next = nextOf(steps, n); if (!next) return 1; const from = steps[steps.indexOf(next) - 1] || 0; return (n - from) / (next - from); };
	const line = (steps, n, text) => { const next = nextOf(steps, n); return next ? `Faltam ${fmt(next - n)} para ${text(steps.indexOf(next))}` : 'Todos os marcos alcançados'; };
	if (best) {
		out.push(card('Bestiário', [`${fmt(best.total)} pontos`, `${fmt(best.kills.length)} monstros diferentes caçados`, line(best.gt, best.total, i => MARKS[i])], part(best.gt, best.total), [btn('Monstros', () => BestiarioWindow.openTab('mobs')), btn('Mapas', () => BestiarioWindow.openTab('maps'))]));
		out.push(card('MVPs', [`${fmt(best.stars)} estrelas`, `${fmt(best.variety)} MVPs diferentes`, line(best.st, best.stars, i => `dano contra chefes +${i + 1}%`)], part(best.st, best.stars), [btn('Abrir', () => BestiarioWindow.openTab('mvps'))]));
	}
	if (best && madeCard(best)) out.push(madeCard(best));
	if (ars) out.push(card('Arsenal', [`${fmt(ars.points)} pontos`, `${fmt(ars.have.length)} equipamentos no álbum`, line(ars.marks, ars.points, i => markText(ars, i + 1))], part(ars.marks, ars.points), [btn('Equipamentos', () => ArsenalWindow.openTab('items')), btn('Mapas', () => ArsenalWindow.openTab('maps'))]));
	if (legacy) out.push(card('Legado de classes', [`${fmt(legacy.ranks)} ranks`, `${fmt(legacy.paths.filter(p => p[0] >= legacy.lv[0]).length)} classes com rank`, legacy.now ? `EXP +${legacy.now}% neste personagem` : 'EXP extra para os personagens menores'], legacy.ranks / (PATHS.length * legacy.lv.length), [btn('Abrir', () => LegadoWindow.openTab('list'))]));
	if (board) {
		const used = board.now.cells.reduce((a, b) => a + b, 0), all = board.ranks.reduce((a, b) => a + b, 0), loose = loosePieces(board);
		out.push(card('Tabuleiro deste personagem', [`${fmt(used)} de ${fmt(all)} casas em uso`, loose ? `${loose} ${loose > 1 ? 'peças podem' : 'peça pode'} entrar ou crescer` : 'Todas as peças no lugar', `${board.now.pairs.length} ${board.now.pairs.length === 1 ? 'dupla formada' : 'duplas formadas'}`], all ? used / all : 0, [btn('Abrir', () => LegadoWindow.openTab('board'))]));
	}
	const cards = el('div', 'cp-cards');
	cards.append(...out);
	return [cards];
}
function drawBonus() {
	const rows = sumBonus(now.bonus.rows), groups = new Map(), powers = now.bonus.rows.filter(r => r[0] === 'power').map(([, name, , value]) => [Number(name.slice(2)), value]);
	if (!rows.length && !powers.length) return [el('div', 'cp-empty', 'Este personagem ainda não tem bônus do Midgard.')];
	for (const r of rows) {
		const [group, label, unit = '', sign = 1] = STATS[r.stat] || ['Outros', r.stat], value = n => `${n * sign > 0 ? '+' : ''}${fmt(n * sign)}${unit}`;
		if (!groups.has(group)) groups.set(group, []);
		groups.get(group).push([typeof label === 'function' ? label(r.sub) : label, el('b', 'cp-have', value(r.total)), [...r.from].map(([source, n]) => `${SOURCES[source] || source} ${value(n)}`).join(', ')]);
	}
	if (powers.length) groups.set(SOURCES.power, powers.map(([i, value]) => [POWERS[i][0], el('span', 'cp-have', POWERS[i][1](value)), PATHS[POWERS[i][6]][0]]));
	return [...[...groups].flatMap(([name, list]) => [el('h4', '', name), grid(list)]), el('p', '', 'Só os bônus do Midgard neste personagem. Equipamentos, cartas, afixos e álbum de cartas não entram nesta conta.')];
}
function drawNext() {
	const { best, legacy, board, ars, alive } = now, out = [], section = (title, rows, empty) => out.push(el('h4', '', title), rows.length ? grid(rows) : el('div', 'cp-none', empty));
	if (board && loosePieces(board)) section('Tabuleiro', [['Há peças que podem entrar ou crescer no tabuleiro deste personagem', btn('Abrir', () => LegadoWindow.openTab('board'))]]);
	if (!fixed || !best || !ars) return [...out, el('div', 'cp-empty', 'Não consegui ler o Bestiário ou o Arsenal. Clique em ↻ para tentar de novo.')];
	const mobs = new Map(fixed.cat.map(([id, name, level, , , , , mvp]) => [id, { id, name, level, mvp }])), nameOf = m => { const own = mobName(m.id); return own.startsWith('Monstro #') ? m.name || own : own; };
	const where = new Map();   // monstro -> [{ map, qty }], só onde dá para ir
	for (const [map, warp, list] of fixed.maps) if (warp && !hiddenMap(map)) for (const [id, qty] of list) where.set(id, [...(where.get(id) || []), { map, qty }]);

	section('Monstros quase subindo de rank', best.kills.map(([id, kills]) => ({ ...mobs.get(id), kills, rank: rankOf(kills, best.c), next: nextOf(best.c, kills) })).filter(m => m.id && !m.mvp && m.next && near(m.level) && where.has(m.id))
		.map(m => ({ ...m, left: m.next - m.kills, place: where.get(m.id).reduce((a, b) => b.qty > a.qty ? b : a) })).sort((a, b) => a.left - b.left || b.level - a.level).slice(0, ROWS)
		.map(m => [withMob(btn(nameOf(m), () => BestiarioWindow.openTab('mobs', m.id), 'cp-link'), m.id), `${m.left === 1 ? 'Falta 1 abate' : `Faltam ${fmt(m.left)} abates`} para o rank ${RANKS[m.rank + 1]}`, mapCell(m.place.map), btn('Auto Caça', () => act(() => travel(m.place.map, [m.id])), 'cp-hunt')]), 'Nenhum monstro perto do seu nível com rank pela metade.');

	const items = new Map(fixed.items.map(([id, tier, rate, level]) => [id, { id, rate, level }])), have = new Set(ars.have);
	section('Mapas do Arsenal quase completos', fixed.sets.filter(([map, warp]) => warp && !hiddenMap(map)).map(([map, , list]) => ({ map, missing: list.filter(id => !have.has(id)).map(id => items.get(id)) }))
		.filter(m => m.missing.length > 0 && m.missing.length <= 2 && m.missing.every(i => near(i.level))).map(m => ({ ...m, rate: Math.min(...m.missing.map(i => i.rate)) })).sort((a, b) => b.rate - a.rate).slice(0, ROWS)
		.map(m => [mapCell(m.map), m.missing.flatMap((i, n) => [...(n ? [' '] : []), btn(`${itemName({ ITID: i.id, IsIdentified: 1 })} (${(i.rate / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%)`, () => ArsenalWindow.openTab('items', i.id), 'cp-link')]),
			btn('Auto Caça', () => act(async () => travel(m.map, await droppers(m.map, m.missing.map(i => i.id)))), 'cp-hunt')]), 'Nenhum mapa perto do seu nível faltando só 1 ou 2 itens.');

	const done = new Map(best.mvps.map(([id, stars]) => [id, stars])), live = new Map();
	for (const row of (alive || '').split('|')[2]?.split('~') || []) { const [, mob, map, state] = row.split(':'); if (+state === 1 && !hiddenMap(map)) live.set(+mob, map); }
	section('MVPs vivos com estrela faltando', [...live].map(([id, map]) => ({ ...mobs.get(id), map, missing: STARS.filter(([bit]) => !((done.get(id) || 0) & bit)) })).filter(m => m.id && m.missing.length && m.level <= best.level + ABOVE).sort((a, b) => a.level - b.level).slice(0, ROWS)
		.map(m => [withMob(btn(nameOf(m), () => BestiarioWindow.openTab('mobs', m.id), 'cp-link'), m.id), `Nível ${m.level}. Falta: ${m.missing.map(s => s[1]).join(', ')}`, mapCell(m.map), [btn('Ir', () => act(() => travel(m.map))), btn('Auto Caça', () => act(() => travel(m.map, [m.id])), 'cp-hunt')]]), 'Nenhum MVP vivo agora com estrela faltando no seu nível.');

	if (legacy) section('Classes perto do próximo rank', legacy.paths.map(([level, who], i) => ({ i, level, who, next: nextOf(legacy.lv, level) })).filter(p => p.level && p.next).sort((a, b) => (a.next - a.level) - (b.next - b.level)).slice(0, ROWS)
		.map(p => [PATHS[p.i][0], `${p.who}, nível ${p.level}: ${p.next - p.level === 1 ? 'falta 1 nível' : `faltam ${p.next - p.level} níveis`} para o rank ${CLASS_RANKS[legacy.lv.indexOf(p.next)]}`]), 'Nenhuma classe em andamento.');
	return out;
}
function draw() {
	if (!win.__active) return;
	root().querySelectorAll('.cp-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === prefs.tab));
	if (!now) return;
	const owed = claims().reduce((s, c) => s + c[1], 0), box = $('.cp-main'), top = box.dataset.tab === prefs.tab ? box.scrollTop : 0;
	$('.cp-dust').textContent = fmt(now.bonus.dust);
	$('.cp-claim').textContent = owed ? `Receber tudo: ${fmt(owed)} Dust` : 'Nada a receber';
	$('.cp-claim').disabled = !owed;
	box.replaceChildren(...(prefs.tab === 'bonus' ? drawBonus() : prefs.tab === 'next' ? now.alive === null ? [el('div', 'cp-empty', 'Procurando o que está mais perto…')] : drawNext() : drawSum()));
	box.dataset.tab = prefs.tab;
	box.scrollTop = top;
}

window.addEventListener('ro-mobcriado', () => { fixed = null; if (win.__active) refresh(true); });
win.setTransport = fn => { ask = fn; };
win.open = function () { keepOpen = true; if (!this.__active) this.append(); refresh(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.init = function () {
	// tooltips de monstro e de mapa (#371, #375)
	MobTooltip.delegate(this.getRoot(), '[data-mob]', n => +n.dataset.mob);
	MapTooltip.delegate(this.getRoot(), '[data-map]', n => n.dataset.map);
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.cp-title');
	$('.cp-claim').addEventListener('click', claimAll);
	$('.cp-refresh').addEventListener('click', () => refresh());
	$('.cp-close').addEventListener('click', () => this.close());
	root().querySelectorAll('.cp-tabs button').forEach(b => b.addEventListener('click', () => { prefs.tab = b.dataset.tab; prefs.save?.(); draw(); refresh(); }));
	keyControl = mountHotkeyControl({
		root: root(), record: $('.cp-key'), clear: $('.cp-key-clear'), theme: 'dark',
		get: hotkey.key, set: hotkey.set
	});
};
win.onAppend = draw;
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	this.close();
	return false;
};
win.onRemove = function () {
	keyControl?.cancel?.();
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.();
};
// Só vale dentro do mapa: o ícone está montado.
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
// Ao voltar de uma troca de mapa ou de personagem, espera ele entrar.
icon.onAppend = function () { if (keepOpen && !win.__active) { win.append(); setTimeout(() => { if (win.__active) refresh(true); }, 2500); } };
export const compendioIcon = UIManager.addComponent(icon);
// Atalho pelo hub (épico 40): abre/fecha no mapa; a HUD lê a tecla do hub (icon.hotkey). prefs.hotkey segue como cópia.
const hotkey = Hotkeys.register({
	id: 'compendio.open', label: 'Abrir o Compêndio', module: 'Compêndio', group: 'midgard', icon: compendioIcon,
	legacy: { prefs: prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});
export default UIManager.addComponent(win);
