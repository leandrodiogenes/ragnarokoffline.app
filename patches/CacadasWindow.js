/**
 * UI/Components/CacadasWindow/CacadasWindow.js — a janela de Caçadas.
 *
 * O servidor (mod `cacadas`, npc/cacadas.txt) é a autoridade: sorteia o quadro
 * do dia, conta os abates e paga. Esta janela só mostra e pede, pela mesma
 * ponte dos mods (`@cacadasui <id> <op>` → `@@reply`), e escuta os avisos
 * `@@event cacadas ...` que o ExtensionBridge encaminha para `serverEvent`.
 *
 * Duas peças, como a BountyWindow:
 *   - CacadasIcon: botão flutuante fixo na HUD (canto superior direito, à
 *     esquerda do botão do Bounty Marker), com selo de caçadas prontas;
 *   - CacadasWindow: quadro do dia + caçadas ativas, lista à esquerda e
 *     detalhe à direita (sprite animado do monstro, minimapa, recompensas).
 *
 * Ciclo de vida no teleporte: ver CLAUDE.md ("Teleporte desmonta todas as
 * janelas") — keepOpen guarda a intenção do jogador e o ícone reabre a janela.
 *
 * Instalado por scripts/mochila/cacadas.py.
 */
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import Preferences from 'Core/Preferences.js';
import Renderer from 'Renderer/Renderer.js';
import Entity from 'Renderer/Entity/Entity.js';
import SpriteRenderer from 'Renderer/SpriteRenderer.js';
import Camera from 'Renderer/Camera.js';
import DB from 'DB/DBManager.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { item as clientItem } from 'Plugins/Ragnarok/PluginWindows.mjs';
import { fmt, el, mobName, mapName, parseHunt, huntTitle, minimap, itemIconImg, showItemInfo, RACES, SIZES, elementName, elementWeak } from './CacadasShared.js';
import CacadasAdmin from './CacadasAdmin.js';
import html from './CacadasWindow.html?raw';
import css from './CacadasWindow.css?raw';

const CMD = 'cacadasui';
const CacadasWindow = new GUIComponent('CacadasWindow', css);
CacadasWindow.render = () => html;
// Posição e tamanho (largura da janela, altura da área das colunas), lembrados.
const position = Preferences.get('CacadasWindow', { x: 260, y: 110, w: 880, h: 610 }, 1.0);
const SIZE = { minW: 720, maxW: 2600, minH: 360, maxH: 1600, defW: 880, defH: 610 };

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
let ask = null;            // (command, text, timeout) => Promise<string>
let keepOpen = false;      // intenção do jogador (sobrevive ao teleporte)
let tab = 'board';         // 'board' | 'active'
let state = { day: 0, qrate: 100, maxAct: 3, left: 0, done: 0, board: [], active: [], tp: false, tpCost: 0, rr: 0, rrDay: 0, admin: false, nextBase: 0, nextJob: 0, level: 0 };
let selected = { tab: 'board', index: -1 };
let spriteMob = 0;         // monstro mostrado no detalhe (0 = nenhum)
let sprite = new Entity();
let statusSeq = 0;
let leftAt = 0;            // Date.now() da última resposta (contagem regressiva)
let clock = null;
// Semanal (por personagem) e fragmentos de MVP (por conta) — pedido "wstatus".
let week = { key: 0, left: 0, n: 3, need: 5, entries: [], frags: [], rr: 0, rrWeek: 0 };
let weekAt = 0;
const WSTATE = ['Disponível', 'Em andamento', 'Chefe no mapa', 'Pronta!', 'Entregue'];

function parseStatus(text) {
	const before = selectedHunt()?.raw;  // a caçada do detalhe antes de atualizar
	const p = String(text).split('|');
	if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida do servidor.');
	state = {
		day: +p[1] || 0, qrate: +p[2] || 100, maxAct: +p[3] || 3, left: +p[4] || 0, done: +p[5] || 0,
		board: (() => {
			const b = (p[6] || '').split('~').map(parseHunt);
			// seção "Caçadas de MVP": posições 10..14 (o servidor aceita esses índices)
			(p[15] || '').split('~').forEach((t, k) => { const h = parseHunt(t); if (h) b[10 + k] = h; });
			return b;
		})(),
		active: (p[7] || '').split('~').map(t => {
			const h = parseHunt(t);
			if (h) h.astate = +(t.split('@')[2] || 0);  // chefe: 0 ainda não, 2 invocado, 3 derrotado
			return h;
		}),
		tp: p[8] === '1', tpCost: +p[9] || 0, rr: +p[10] || 0, rrDay: +p[11] || 0, admin: p[12] === '1',
		nextBase: +p[13] || 0, nextJob: +p[14] || 0, level: +p[16] || 0
	};
	leftAt = Date.now();
	syncSelection(before);
	CacadasIcon.update();
	CacadasTracker.update();
	draw();
}

// ---------------------------------------------------------------------------
// Textos
// ---------------------------------------------------------------------------
function totalGoal(h) { return h.objectives.reduce((s, o) => s + o.goal, 0); }
function totalDone(h) { return h.objectives.reduce((s, o) => s + Math.min(o.done, o.goal), 0); }
// O getexp do servidor aplica o quest_exp_rate: mostra o valor que cai na barra.
function finalExp(raw) { return Math.floor(raw * state.qrate / 100); }
/** Número curto: 1,5 mi / 24,3 mil. */
function compact(n) {
	n = Number(n || 0);
	const f = (v, u) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: v < 10 ? 1 : 0 })} ${u}`;
	if (n >= 1e9) return f(n / 1e9, 'bi');
	if (n >= 1e6) return f(n / 1e6, 'mi');
	if (n >= 1e4) return f(n / 1e3, 'mil');
	return fmt(n);
}
/** Só o nome do mapa (o id fica no tooltip). */
function mapLabel(map) {
	const full = mapName(map);
	return full.replace(/ \([^)]*\)$/, '') || map;
}
/** Recompensas do cartão como etiquetas. */
function rewardChips(h) {
	const r = h.rewards;
	const row = el('div', 'cw-chips');
	const chip = (cls, label, value, title) => {
		const c = el('span', `cw-chip ${cls}`);
		c.append(el('i', '', label), el('b', '', value));
		if (title) c.title = title;
		row.append(c);
	};
	if (r.base) chip('exp', 'EXP', `${compact(finalExp(r.base))}${levelPct(finalExp(r.base)) ? ` (${levelPct(finalExp(r.base))})` : ''}`, `${fmt(finalExp(r.base))} de EXP base${levelPct(finalExp(r.base)) ? ` = ${levelPct(finalExp(r.base))} do seu nível atual` : ''}`);
	if (r.job) chip('job', 'Classe', `${compact(finalExp(r.job))}${levelPct(finalExp(r.job), true) ? ` (${levelPct(finalExp(r.job), true)})` : ''}`, `${fmt(finalExp(r.job))} de EXP de classe${levelPct(finalExp(r.job), true) ? ` = ${levelPct(finalExp(r.job), true)} do seu nível de classe` : ''}`);
	if (r.zeny) chip('zeny', 'Zeny', compact(r.zeny), `${fmt(r.zeny)} zeny`);
	if (r.items.length) chip('item', 'Itens', String(r.items.reduce((s2, it) => s2 + 1, 0)), r.items.map(it => `${clientItem(it.id)?.name || `Item #${it.id}`} ×${it.qty}`).join('\n'));
	if (r.buffs.length) chip('buff', '✦', r.buffs.length > 1 ? `${r.buffs.length} bônus` : 'bônus', r.buffs.map(b => b.label).join('\n'));
	return row;
}
/** "(7,4%)" do próximo nível do personagem (base ou classe), ou "". */
function levelPct(exp, job) {
	const next = job ? state.nextJob : state.nextBase;
	if (!next || !exp) return '';
	const pct = exp * 100 / next;
	return `${pct.toLocaleString('pt-BR', { maximumFractionDigits: pct < 10 ? 1 : 0 })}%`;
}
function rewardLine(h) {
	const r = h.rewards, parts = [];
	if (r.base) parts.push(`${fmt(finalExp(r.base))} EXP`);
	if (r.zeny) parts.push(`${fmt(r.zeny)}z`);
	if (r.items.length) parts.push(`${r.items.length} item`);
	if (r.buffs.length) parts.push('bônus');
	return parts.join(' · ');
}
function countdown() {
	const left = Math.max(0, state.left - Math.floor((Date.now() - leftAt) / 1000));
	const h = Math.floor(left / 3600), m = Math.floor(left % 3600 / 60);
	return h ? `${h}h ${String(m).padStart(2, '0')}min` : `${m}min`;
}

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------
function root() { return CacadasWindow.getRoot(); }
function $(sel) { return root().querySelector(sel); }
function message(text, kind = '') {
	const m = $('.cw-message');
	if (!m) return;
	m.textContent = text || '';
	m.dataset.kind = kind;
}
function bar(done, goal) {
	const b = el('div', 'cw-bar');
	const fill = el('i');
	fill.style.width = `${goal ? Math.min(100, done * 100 / goal) : 0}%`;
	if (goal && done >= goal) b.classList.add('full');
	b.append(fill);
	return b;
}
// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------
function listOf(t) {
	if (t === 'board') return state.board;
	if (t === 'active') return state.active;
	if (t === 'week') return week.entries;
	if (t === 'frag') return week.frags;
	return [];
}
function currentList() { return listOf(tab); }

function parseWeek(text) {
	const beforeW = selectedHunt()?.raw;
	const p = String(text).split('|');
	if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida do servidor.');
	week = {
		key: +p[1] || 0, left: +p[2] || 0, n: +p[3] || 3, need: +p[4] || 5,
		entries: (p[5] || '').split('~').map(t => {
			if (!t || t === '-') return null;
			const [rec, st, prog = ''] = t.split('#');
			const h = parseHunt(prog ? `${rec}@${prog}` : rec);
			if (h) h.wstate = +st || 0;
			return h;
		}),
		frags: (p[6] || '').split(',').filter(Boolean).map(t => { const [mob, n] = t.split(':').map(Number); return { mob, n }; }),
		rr: +p[7] || 0, rrWeek: +p[8] || 0  // trocas das semanais: restantes / por semana
	};
	weekAt = Date.now();
	syncSelection(beforeW);
	CacadasIcon.update();
	CacadasTracker.update();
	draw();
}
async function refreshWeek({ quiet = true } = {}) {
	if (!ask) return;
	try { parseWeek(await ask(CMD, 'wstatus', 8000)); }
	catch (error) { if (!quiet) message(error.message, 'error'); }
}
/**
 * Depois de um reset (manual, virada, subir de nível) a posição selecionada pode
 * ter OUTRA caçada (ou nenhuma): sincroniza o detalhe (sprite/rótulo) com ela.
 */
function syncSelection(beforeRaw) {
	if (selected.tab !== tab || tab === 'frag') return;
	let h = selectedHunt();
	if (!h) {  // a posição esvaziou: vai para a primeira da lista
		const first = currentList().findIndex(Boolean);
		selected = { tab, index: first };
		h = selectedHunt();
	}
	if (h?.raw === beforeRaw) return;
	setSprite(defaultSprite(h));
}

function weekCountdown() {
	const left = Math.max(0, week.left - Math.floor((Date.now() - weekAt) / 1000));
	const d = Math.floor(left / 86400), h = Math.floor(left % 86400 / 3600);
	return d ? `${d}d ${h}h` : `${h}h ${Math.floor(left % 3600 / 60)}min`;
}
/** "Nv 148–152" (+ chefe). */
function levelText(h) {
	const lo = h.lvLo, hi = h.lvHi;
	let t = hi ? (lo && lo !== hi ? `Nv ${lo}–${hi}` : `Nv ${hi}`) : '';
	if (h.bossLv) t += `${t ? ' · ' : ''}chefe Nv ${h.bossLv}`;
	return t;
}
const DIFF = [
	{ key: 'easy', label: 'Fácil' }, { key: 'normal', label: 'Normal' },
	{ key: 'hard', label: 'Difícil' }, { key: 'nightmare', label: 'Pesadelo' }
];
/**
 * Dificuldade (só visual): pela diferença entre o mais forte da caçada (monstros ou
 * chefe) e o nível do personagem — até 6 abaixo Fácil, até 3 acima Normal, até 10
 * acima Difícil, mais que isso Pesadelo — e sobe um degrau com chefe final e outro
 * com desafio sem morrer.
 */
function difficulty(h) {
	if (!state.level) return null;
	const top = Math.max(h.lvHi || 0, h.bossLv || 0, ...h.objectives.map(o => o.level || 0));
	if (!top) return null;
	const d = top - state.level;
	let score = d <= -6 ? 0 : d <= 3 ? 1 : d <= 10 ? 2 : 3;
	const why = [`mais forte Nv ${top} (${d >= 0 ? '+' : ''}${d} do seu nível)`];
	if (h.boss) { score++; why.push(h.boss.kind === 'm' ? 'chefe MVP' : 'chefe campeão'); }
	if (h.noDeath) { score++; why.push('desafio sem morrer'); }
	return { ...DIFF[Math.min(3, score)], why: why.join(' · ') };
}
function diffBadge(h, extra = '') {
	const d = difficulty(h);
	if (!d) return null;
	const b = el('span', `cw-diff ${d.key} ${extra}`.trim(), d.label);
	b.title = `Dificuldade: ${d.label} — ${d.why}`;
	return b;
}

/** Ativa diária com chefe: abates completos e chefe ainda não derrotado. */
function dailyNeedsBoss(h) { return h && h.boss && h.complete && h.astate !== 3; }
/** Pronta para entregar (diária). */
function dailyReady(h) { return h && h.complete && (!h.boss || h.astate === 3); }
/** Onde começa a seção de MVP na lista da aba. */
function mvpSplit(t) { return t === 'board' ? 10 : t === 'week' ? 5 : Infinity; }
/** Uma semanal precisa invocar o chefe agora? */
function needsBoss(h) { return h && h.boss && h.wstate === 1 && h.complete; }
function bossLabel(h) {
	if (!h?.boss) return '';
	return h.boss.kind === 'm' ? `MVP ${mobName(h.boss.mob)}` : 'Campeão (versão forte do monstro mais forte)';
}

function draw() {
	if (!CacadasWindow.__active) return;
	const activeCount = state.active.filter(Boolean).length;
	const ready = state.active.filter(h => dailyReady(h) || dailyNeedsBoss(h)).length;
	$('.cw-tab[data-tab="board"] .count').textContent = String(state.board.filter(Boolean).length);
	$('.cw-tab[data-tab="active"] .count').textContent = `${activeCount}/${state.maxAct}`;
	$('.cw-tab[data-tab="active"]').classList.toggle('alert', ready > 0);
	const wk = week.entries.filter(Boolean);
	const wReady = wk.filter(h => h.wstate === 3 || needsBoss(h)).length;
	$('.cw-tab[data-tab="week"] .count').textContent = `${wk.filter(h => h.wstate === 4).length}/${wk.length}`;
	$('.cw-tab[data-tab="week"]').classList.toggle('alert', wReady > 0);
	const canTrade = week.frags.filter(f => f.n >= week.need).length;
	$('.cw-tab[data-tab="frag"] .count').textContent = String(week.frags.length);
	$('.cw-tab[data-tab="frag"]').classList.toggle('alert', canTrade > 0);
	root().querySelectorAll('.cw-tab').forEach(t => t.classList.toggle('selected', t.dataset.tab === tab));
	$('.cw-done').textContent = `Concluídas: ${fmt(state.done)}`;
	$('.cw-admin').style.display = state.admin ? '' : 'none';
	drawClock();
	drawTrackToggle();
	drawList();
	drawDetail();
}

function drawClock() {
	const c = $('.cw-clock');
	if (!c) return;
	if (tab === 'week' || tab === 'frag') c.textContent = week.key ? `Nova semana em ${weekCountdown()}` : '';
	else c.textContent = state.day ? `Novo quadro em ${countdown()}` : '';
}

function drawList() {
	const list = $('.cw-list');
	list.replaceChildren();
	thumbs = [];  // as miniaturas são recriadas junto com os cartões
	if (tab === 'frag') { drawFragList(list); return; }
	const items = currentList();
	let shown = 0;
	const split = mvpSplit(tab);
	// MVP primeiro (se houver), depois as comuns
	const order = [];
	items.forEach((h, index) => { if (h && index >= split) order.push(index); });
	const hasMvp = order.length > 0;
	items.forEach((h, index) => { if (h && index < split) order.push(index); });
	let section = '';
	order.forEach(index => {
		const h = items[index];
		const sec = index >= split ? 'mvp' : 'common';
		if (sec !== section && hasMvp) {
			section = sec;
			const head = el('div', 'cw-section' + (sec === 'mvp' ? '' : ' common'));
			if (sec === 'mvp') head.append(el('span', '', tab === 'week' ? 'Semanais de MVP' : 'Caçadas de MVP'),
				el('small', '', tab === 'week' ? 'chefe final é um MVP · dá fragmentos' : 'aparecem com chance · chefe final é um MVP · dão fragmento'));
			else head.append(el('span', '', tab === 'week' ? 'Semanais' : 'Caçadas'));
			list.append(head);
		}
		shown++;
		const card = el('button', 'cw-card');
		if (selected.tab === tab && selected.index === index) card.classList.add('selected');
		if (tab === 'week' ? (h.wstate === 3 || needsBoss(h)) : tab === 'active' ? (dailyReady(h) || dailyNeedsBoss(h)) : false) card.classList.add('ready');
		if (index >= split || h.boss?.kind === 'm') card.classList.add('mvp');
		if (tab === 'week' && h.wstate === 4) card.classList.add('done');
		// caçada de MVP: o próprio MVP animado no lugar do minimapa
		card.append(h.boss?.kind === 'm' ? mvpThumb(h.boss.mob) : minimap(h.map, 'cw-card-map'));
		const body = el('div', 'cw-card-body');
		body.append(el('div', 'cw-card-title', huntTitle(h)));
		const where = el('div', 'cw-card-where');
		where.title = mapName(h.map);
		const dif = diffBadge(h);
		if (dif) where.append(dif);
		const lv = levelText(h);
		if (lv) where.append(el('span', 'cw-lv', lv));
		where.append(el('span', 'cw-mapname', mapLabel(h.map)));
		body.append(where);
		body.append(rewardChips(h));
		if (tab === 'active') {
			const row = el('div', 'cw-card-prog');
			const lbl = dailyNeedsBoss(h) ? (h.astate === 2 ? 'Chefe no mapa' : 'Invocar chefe') : h.complete ? 'Pronta!' : `${totalDone(h)}/${totalGoal(h)}`;
			row.append(bar(totalDone(h), totalGoal(h)), el('span', '', lbl));
			body.append(row);
		}
		if (tab === 'week' && h.wstate >= 1 && h.wstate <= 3) {
			const row = el('div', 'cw-card-prog');
			const label = h.wstate === 3 ? 'Pronta!' : h.wstate === 2 ? 'Chefe no mapa' : needsBoss(h) ? 'Invocar chefe' : `${totalDone(h)}/${totalGoal(h)}`;
			row.append(bar(totalDone(h), totalGoal(h)), el('span', '', label));
			body.append(row);
		}
		card.append(body);
		const kind = el('span', 'cw-kind', h.type === 2 ? 'Mapa' : (h.objectives.length > 1 ? 'Mista' : 'Alvo'));
		if (h.fromCatalog) {
			const cat = el('span', 'cw-kind cat', 'Catálogo');
			cat.title = 'Caçada do catálogo (criada no Painel Admin)';
			card.append(cat);
		}
		card.append(kind);
		if (tab === 'week') {
			const st = el('span', 'cw-kind wk s' + (h.wstate || 0), h.boss ? (h.boss.kind === 'm' ? 'MVP' : 'Campeão') : 'Semanal');
			st.title = `${WSTATE[h.wstate || 0]}${h.boss ? ` · Chefe: ${bossLabel(h)}` : ''}`;
			card.insertBefore(st, kind);
		}
		if (h.noDeath) {
			const chal = el('span', 'cw-chal', '☠');
			chal.title = 'Desafio: sem morrer';
			card.insertBefore(chal, kind);
		}
		if (state.tp) {
			const go = el('span', 'cw-card-go', '➜');
			go.title = `Ir caçar em ${mapName(h.map)}${state.tpCost ? ` (${fmt(state.tpCost)}z)` : ''}`;
			go.addEventListener('click', event => { event.stopPropagation(); doWarp(tab, index, h); });
			card.append(go);
		}
		card.addEventListener('click', () => select(tab, index));
		list.append(card);
	});
	if (!shown) {
		const empty = el('div', 'cw-empty');
		empty.textContent = tab === 'board'
			? 'Você já aceitou todas as caçadas desta rodada. Um novo quadro chega em breve.'
			: tab === 'week' ? 'Sem caçadas semanais agora.'
			: 'Nenhuma caçada ativa. Escolha uma no Quadro do dia.';
		list.append(empty);
	}
}

function selectedHunt() {
	if (selected.tab !== tab || tab === 'frag') return null;
	return listOf(tab)[selected.index] || null;
}

function select(whichTab, index) {
	selected = { tab: whichTab, index };
	if (whichTab === 'frag') {
		setSprite(week.frags[index]?.mob || 0);
		drawList();
		drawDetail();
		return;
	}
	const h = selectedHunt();
	setSprite(defaultSprite(h));
	drawList();
	drawDetail();
}

function drawDetail() {
	if (tab === 'frag') { drawFragDetail(); return; }
	const box = $('.cw-detail');
	const h = selectedHunt();
	box.classList.toggle('empty', !h);
	const body = $('.cw-detail-body');
	body.replaceChildren();
	$('.cw-detail-actions').replaceChildren();
	if (!h) {
		$('.cw-stage-label').textContent = 'Escolha uma caçada na lista.';
		$('.cw-stage-map').replaceChildren();
		setSprite(0);
		return;
	}
	// Palco: sprite do monstro (ou minimapa, no tipo "qualquer monstro do mapa").
	hideMobTip();
	$('.cw-stage-label').textContent = h.type === 2 && !spriteMob
		? mapName(h.map)
		: `${mobName(spriteMob)}${levelOf(h, spriteMob) ? ` · Nv ${levelOf(h, spriteMob)}` : ''}`;
	const stageMap = $('.cw-stage-map');
	stageMap.replaceChildren(minimap(h.map, 'cw-stage-minimap'));
	$('.cw-stage').classList.toggle('map-only', h.type === 2 && spriteMob === 0);
	if (spriteMob && h.boss && spriteMob === bossMob(h)) $('.cw-stage-label').textContent = h.boss.kind === 'm' ? `MVP ${mobName(spriteMob)}` : `Campeão ${mobName(spriteMob)}`;

	body.append(el('div', 'cw-detail-title', huntTitle(h)));
	body.append(el('div', 'cw-detail-where', `Onde: ${mapName(h.map)}`));
	{
		const meta = el('div', 'cw-detail-meta');
		const dif = diffBadge(h, 'big');
		if (dif) meta.append(dif);
		const lv = levelText(h);
		if (lv) meta.append(el('span', 'cw-lv', lv));
		if (meta.childElementCount) body.append(meta);
	}
	if (h.noDeath) body.append(el('div', 'cw-warn', '☠ Desafio: se você morrer com esta caçada ativa, ela falha e some. Em troca, a recompensa é maior.'));

	// Objetivos (sem ordem: cada um conta em paralelo)
	body.append(el('div', 'cw-heading', h.objectives.length > 1 ? 'Objetivos (em qualquer ordem)' : 'Objetivo'));
	const objs = el('div', 'cw-objectives');
	for (const o of h.objectives) {
		const row = el('button', 'cw-obj');
		if (!o.map && o.id === spriteMob) row.classList.add('selected');
		const label = o.map ? `Qualquer monstro de ${h.map}` : `${mobName(o.id)}${o.level ? ` (Nv ${o.level})` : ''}`;
		row.append(el('span', 'cw-obj-name', label));
		const showProg = tab === 'active' || (tab === 'week' && h.wstate >= 1);
		row.append(bar(showProg ? o.done : 0, o.goal));
		row.append(el('span', 'cw-obj-count', showProg ? `${Math.min(o.done, o.goal)}/${o.goal}` : `${o.goal}×`));
		if (!o.map) {
			row.addEventListener('click', () => { hideMobTip(); setSprite(o.id); drawDetail(); });
			mobTip(row, o.id);
		}
		objs.append(row);
	}
	body.append(objs);
	loadMobs(h.objectives.filter(o => !o.map).map(o => o.id));  // pré-carrega o tooltip
	// "Qualquer monstro do mapa": lista os inimigos (passe o mouse para ver a ficha)
	if (h.objectives.some(o => o.map)) {
		body.append(el('div', 'cw-heading', `Inimigos de ${h.map}`));
		body.append(mapEnemies(h));
	}

	// Chefe final (semanais): campeão ou MVP
	if (h.boss) {
		body.append(el('div', 'cw-heading', 'Chefe final'));
		const bossRow = el('button', 'cw-obj boss');
		const bm = bossMob(h);
		if (bm && bm === spriteMob) bossRow.classList.add('selected');
		const bst = tab === 'week' ? (h.wstate >= 3 ? 3 : h.wstate === 2 ? 2 : 0) : (h.astate || 0);
		bossRow.append(el('span', 'cw-obj-name', h.boss.kind === 'm' ? `MVP ${mobName(h.boss.mob)}` : `Campeão ${bm ? mobName(bm) : ''}`.trim()),
			el('span', 'cw-obj-count', bst === 3 ? 'derrotado' : bst === 2 ? 'no mapa' : 'depois dos abates'));
		if (bm) bossRow.addEventListener('click', () => { setSprite(bm); drawDetail(); });
		body.append(bossRow);
		if (bm) body.append(bossStats(bm, h.boss.kind === 'm' ? 'm' : 'c'));
		body.append(el('div', 'cw-note', h.boss.kind === 'm'
			? `Ao completar os abates, invoque o MVP no mapa ${h.map} e derrote-o. Recompensa extra: ${h.boss.frags} fragmento(s) de ${mobName(h.boss.mob)} (${week.need || 5} = 1 card).`
			: `Ao completar os abates, invoque o campeão no mapa ${h.map}: uma versão bem mais forte do monstro. Derrote-o para entregar.`));
	}

	// Requisitos (só aparecem se a caçada tiver)
	const req = [];
	if (h.minLv) req.push(`nível ${h.minLv}+`);
	if (h.maxLv) req.push(`até o nível ${h.maxLv}`);
	if (h.classes) req.push('classes específicas');
	if (req.length) body.append(el('div', 'cw-req', `Requisitos: ${req.join(', ')}`));

	// Recompensas
	body.append(el('div', 'cw-heading', 'Recompensas'));
	const rw = el('div', 'cw-rewards');
	const r = h.rewards;
	if (r.base) rw.append(rewardChip('EXP base', `${fmt(finalExp(r.base))}${levelPct(finalExp(r.base)) ? ` (${levelPct(finalExp(r.base))} do nível)` : ''}`));
	if (r.job) rw.append(rewardChip('EXP classe', `${fmt(finalExp(r.job))}${levelPct(finalExp(r.job), true) ? ` (${levelPct(finalExp(r.job), true)} do nível)` : ''}`));
	if (r.zeny) rw.append(rewardChip('Zeny', fmt(r.zeny)));
	for (const it of r.items) {
		const chip = el('div', 'cw-reward item');
		chip.append(itemIconImg(it.id));
		chip.append(el('span', 'cw-reward-name', clientItem(it.id)?.name || `Item #${it.id}`));
		chip.append(el('b', '', `×${it.qty}`));
		ItemTooltip.attach(chip, it.id);
		chip.addEventListener('contextmenu', event => showItemInfo(it.id, event));
		rw.append(chip);
	}
	for (const b of r.buffs) {
		const chip = el('div', 'cw-reward buff');
		chip.append(el('span', 'cw-buff-icon', '✦'), el('span', 'cw-reward-name', b.label));
		chip.title = b.sec ? `Dura ${Math.round(b.sec / 60)} min` : '';
		rw.append(chip);
	}
	body.append(rw);

	// Ações
	const actions = $('.cw-detail-actions');
	if (state.tp) {
		const go = el('button', 'cw-btn go', state.tpCost ? `Ir caçar (${fmt(state.tpCost)}z)` : 'Ir caçar');
		go.title = `Teleporta para ${mapName(h.map)}`;
		go.addEventListener('click', () => doWarp(selected.tab, selected.index, h));
		actions.append(go);
	}
	if (selected.tab === 'week') {
		const i = selected.index;
		if (h.wstate === 0) {
			if (week.rrWeek > 0) {
				const rr = button2(`Trocar (${week.rr})`, 'cw-btn', () => wsend('wreroll', i, 'Semanal trocada.'));
				rr.title = `Troca esta semanal por outra sorteada. Restam ${week.rr} de ${week.rrWeek} trocas nesta semana (contador separado do quadro do dia).`;
				rr.disabled = week.rr < 1;
				actions.append(rr);
			}
			actions.append(button2('Aceitar semanal', 'cw-btn primary', () => wsend('waccept', i, 'Semanal aceita! Ela não ocupa vaga das caçadas diárias.')));
		} else if (h.wstate === 1 || h.wstate === 2) {
			actions.append(abandonButton(() => wsend('wabandon', i, 'Semanal abandonada (volta para disponível, sem progresso).'), h));
			if (needsBoss(h) || h.wstate === 2) {
				const b = button2(h.wstate === 2 ? 'Invocar de novo' : 'Invocar chefe', 'cw-btn primary glow', () => wsend('wsummon', i, 'O chefe apareceu! Derrote-o.'));
				b.title = `Precisa estar no mapa ${h.map}`;
				actions.append(b);
			} else {
				const wait = button2(`Faltam ${totalGoal(h) - totalDone(h)}`, 'cw-btn primary', null);
				wait.disabled = true;
				actions.append(wait);
			}
		} else if (h.wstate === 3) {
			actions.append(button2('Entregar', 'cw-btn primary glow', () => wsend('wclaim', i, 'Semanal entregue! Recompensas recebidas.')));
		} else {
			const done = button2('Entregue ✓', 'cw-btn', null);
			done.disabled = true;
			actions.append(done);
		}
		return;
	}
	if (selected.tab === 'board') {
		const free = state.active.filter(Boolean).length < state.maxAct;
		const accept = el('button', 'cw-btn primary', 'Aceitar caçada');
		accept.disabled = !free;
		if (!free) actions.prepend(el('span', 'cw-hint', `Você já tem ${state.maxAct} caçadas ativas.`));
		accept.addEventListener('click', () => doAccept(selected.index));
		if (state.rrDay > 0) {  // MVP (10+) também troca, com o mesmo contador
			const reroll = el('button', 'cw-btn', `Trocar (${state.rr})`);
			reroll.title = `Troca esta caçada por outra sorteada. Restam ${state.rr} de ${state.rrDay} trocas hoje.`;
			reroll.disabled = state.rr < 1;
			reroll.addEventListener('click', () => doReroll(selected.index));
			actions.append(reroll);
		}
		actions.append(accept);
	} else {
		const abandon = el('button', 'cw-btn danger', 'Abandonar');
		// Confirmação no próprio botão: o 1º clique arma, o 2º (em até 4 s) abandona.
		let armed = null;
		abandon.addEventListener('click', () => {
			if (armed) { clearTimeout(armed); armed = null; doAbandon(selected.index, h); return; }
			abandon.textContent = 'Clique de novo para abandonar';
			abandon.classList.add('armed');
			message(`Abandonar perde o progresso (${totalDone(h)}/${totalGoal(h)}) e a caçada não volta para o quadro.`, 'error');
			armed = setTimeout(() => { armed = null; abandon.textContent = 'Abandonar'; abandon.classList.remove('armed'); message(''); }, 4000);
		});
		if (dailyNeedsBoss(h)) {
			const slot = selected.index;
			const sum = el('button', 'cw-btn primary glow', h.astate === 2 ? 'Invocar de novo' : 'Invocar chefe');
			sum.title = `Precisa estar no mapa ${h.map}`;
			sum.addEventListener('click', async () => {
				try { parseStatus(await ask(CMD, `asummon ${slot}`, 8000)); message('O chefe apareceu! Derrote-o.', 'ok'); }
				catch (error) { message(error.message, 'error'); }
			});
			actions.append(abandon, sum);
		} else {
			const claim = el('button', 'cw-btn primary', h.complete ? 'Entregar' : `Faltam ${totalGoal(h) - totalDone(h)}`);
			claim.disabled = !h.complete;
			if (h.complete) claim.classList.add('glow');
			claim.addEventListener('click', () => doClaim(selected.index));
			actions.append(abandon, claim);
		}
	}
}

function levelOf(h, id) { return h.objectives.find(o => o.id === id)?.level || mobCache.get(mobKey(id))?.lv || 0; }

function rewardChip(label, value) {
	const chip = el('div', 'cw-reward');
	chip.append(el('span', 'cw-reward-name', label), el('b', '', value));
	return chip;
}

// ---------------------------------------------------------------------------
// Sprite (como a BountyWindow/Stylist: desenha virado para a janela)
// ---------------------------------------------------------------------------
function setSprite(id) {
	spriteMob = id || 0;
	const canvas = $('.cw-sprite');
	canvas?.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
	if (!spriteMob) return;
	sprite = new Entity();
	sprite.set({ GID: `cacadas_${spriteMob}`, objecttype: Entity.TYPE_MOB, job: spriteMob, action: 0, direction: 0, hideShadow: true });
}
/** Monstro que o detalhe mostra ao abrir: o MVP (se for o chefe), senão o 1º alvo. */
function defaultSprite(h) {
	if (!h) return 0;
	if (h.boss?.kind === 'm') return h.boss.mob;
	return h.type !== 2 ? h.objectives[0].id : 0;
}

// Miniaturas animadas (cartões de caçada de MVP): cada uma tem uma Entity; o
// desenho vai num canvas maior e é reduzido para o cartão (MVPs são grandes).
let thumbs = [];          // [{ canvas, entity }]
let thumbSeq = 0;
const thumbBuf = document.createElement('canvas');
thumbBuf.width = 200;
thumbBuf.height = 200;
function mvpThumb(mob) {
	const canvas = el('canvas', 'cw-card-map cw-thumb');
	canvas.width = 104;   // 2x o tamanho na tela (52px), mais nítido
	canvas.height = 104;
	const entity = new Entity();
	entity.set({ GID: `cacadas_t${++thumbSeq}`, objecttype: Entity.TYPE_MOB, job: mob, action: 0, direction: 0, hideShadow: true });
	thumbs.push({ canvas, entity });
	canvas.title = mobName(mob);
	return canvas;
}
function renderThumbs() {
	if (!thumbs.length) return;
	thumbs = thumbs.filter(t => t.canvas.isConnected);
	const bctx = thumbBuf.getContext('2d');
	const cameraDirection = Camera.direction;
	Camera.direction = 0;
	try {
		for (const t of thumbs) {
			bctx.clearRect(0, 0, thumbBuf.width, thumbBuf.height);
			SpriteRenderer.bind2DContext(bctx, thumbBuf.width / 2, thumbBuf.height - 8);
			t.entity.renderEntity(bctx);
			const ctx = t.canvas.getContext('2d');
			ctx.clearRect(0, 0, t.canvas.width, t.canvas.height);
			ctx.drawImage(thumbBuf, 0, 0, thumbBuf.width, thumbBuf.height, 0, 0, t.canvas.width, t.canvas.height);
		}
	} finally { Camera.direction = cameraDirection; }
}

function renderSprite() {
	if (!CacadasWindow.__active) return;
	renderThumbs();
	if (!spriteMob) return;
	const canvas = $('.cw-sprite');
	if (!canvas) return;
	const ctx = canvas.getContext('2d');
	ctx.clearRect(0, 0, canvas.width, canvas.height);
	const cameraDirection = Camera.direction;
	Camera.direction = 0;
	try {
		SpriteRenderer.bind2DContext(ctx, canvas.width / 2, canvas.height - 10);
		sprite.renderEntity(ctx);
	} finally { Camera.direction = cameraDirection; }
}

// ---------------------------------------------------------------------------
// Pedidos ao servidor
// ---------------------------------------------------------------------------
async function refresh({ quiet = false } = {}) {
	if (!ask) { if (!quiet) message('Servidor indisponível.', 'error'); return; }
	const token = ++statusSeq;
	let text;
	try { text = await ask(CMD, 'status', 8000); }
	catch (error) {
		// Só o pedido mais novo e visível reclama; um pedido de fundo perdido no
		// carregamento do mapa não diz nada sobre o servidor agora.
		if (!quiet && token === statusSeq) message('Sem resposta do servidor. Tente de novo em instantes.', 'error');
		return;
	}
	try { parseStatus(text); if (!quiet && token === statusSeq) message(''); }
	catch (error) { message(error.message, 'error'); }
}

async function send(op, okText) {
	if (!ask) { message('Servidor indisponível.', 'error'); return false; }
	try {
		parseStatus(await ask(CMD, op, 8000));
		if (okText) message(okText, 'ok');
		return true;
	} catch (error) { message(error.message, 'error'); return false; }
}

async function doAccept(index) {
	const h = state.board[index];
	if (!h) return;
	message('Aceitando...');
	if (await send(`accept ${index}`, 'Caçada aceita! O progresso conta a cada abate.')) {
		// Vai para a aba Ativas com a caçada nova selecionada.
		const slot = state.active.findIndex(a => a && huntTitle(a) === huntTitle(h) && a.map === h.map);
		tab = 'active';
		selected = { tab: 'active', index: slot };
		const sel = selectedHunt();
		setSprite(sel && sel.type !== 2 ? sel.objectives[0].id : 0);
		draw();
	}
}

async function doAbandon(slot, h) {
	if (await send(`abandon ${slot}`, 'Caçada abandonada.')) { selected = { tab: 'active', index: -1 }; draw(); }
}

async function doReroll(index) {
	message('Trocando...');
	if (await send(`reroll ${index}`, 'Caçada trocada.')) {
		const h = state.board[index];
		setSprite(defaultSprite(h));
		draw();
	}
}

function button2(text, className, onClick) {
	const b = el('button', className, text);
	if (onClick) b.addEventListener('click', onClick);
	return b;
}
function abandonButton(onConfirm, h) {
	const b = el('button', 'cw-btn danger', 'Abandonar');
	let armed = null;
	b.addEventListener('click', () => {
		if (armed) { clearTimeout(armed); armed = null; onConfirm(); return; }
		b.textContent = 'Clique de novo para abandonar';
		b.classList.add('armed');
		message(`Abandonar perde o progresso (${totalDone(h)}/${totalGoal(h)}).`, 'error');
		armed = setTimeout(() => { armed = null; b.textContent = 'Abandonar'; b.classList.remove('armed'); message(''); }, 4000);
	});
	return b;
}
function bossMob(h) {
	if (!h?.boss) return 0;
	if (h.boss.kind === 'm') return h.boss.mob;
	// campeão = o monstro mais forte dos objetivos (no tipo mapa o servidor escolhe)
	const objs = h.objectives.filter(o => !o.map);
	if (!objs.length) return 0;
	return objs.reduce((a, b) => (b.level > a.level ? b : a)).id;
}
// ---- Ficha dos monstros (nível, HP, EXP, raça, elemento, fraqueza, tamanho) ----
// Cache por "id:tipo" ('' = monstro normal; m/c = chefe, HP com o % da caçada).
const mobCache = new Map();
const mobLoading = new Map(); // "ids:tipo" -> Promise
function mobKey(id, kind = '') { return `${id}:${kind}`; }
/** Busca no servidor as fichas que faltam (em lotes de 30). */
function loadMobs(ids, kind = '') {
	const missing = [...new Set(ids.filter(id => id > 0 && !mobCache.has(mobKey(id, kind))))];
	if (!missing.length || !ask) return Promise.resolve();
	const jobs = [];
	for (let i = 0; i < missing.length; i += 30) {
		const chunk = missing.slice(i, i + 30);
		const lk = `${chunk.join(',')}:${kind}`;
		if (!mobLoading.has(lk)) {
			mobLoading.set(lk, Promise.resolve(ask(CMD, `mobinfo ${chunk.join(',')}${kind ? ` ${kind}` : ''}`, 8000))
				.then(text => {
					const r = String(text).split('|');
					if (r[0] !== 'ok') return;
					for (const t of (r[1] || '').split('~').filter(Boolean)) {
						const [id, lv, hp, bexp, jexp, race, ele, size] = t.split(':').map(Number);
						mobCache.set(mobKey(id, kind), { id, lv, hp, bexp, jexp, race, ele, size });
					}
				})
				.catch(() => {})
				.finally(() => mobLoading.delete(lk)));
		}
		jobs.push(mobLoading.get(lk));
	}
	return Promise.all(jobs);
}
function mobStatsGrid(m) {
	const stats = el('div', 'cw-stats');
	const stat = (k, v, cls) => stats.append(el('span', 'k', k), el('span', 'v' + (cls ? ' ' + cls : ''), v));
	stat('Nível', String(m.lv));
	stat('HP', fmt(m.hp));
	stat('EXP base', fmt(m.bexp));
	stat('EXP classe', fmt(m.jexp));
	stat('Raça', RACES[m.race] || String(m.race));
	stat('Elemento', elementName(m.ele));
	const weak = elementWeak(m.ele);
	stat('Fraco a', weak.length ? weak.map(w => `${w.name} (${w.pct}%)`).join(', ') : 'nenhum elemento', 'weak');
	stat('Tamanho', SIZES[m.size] || String(m.size));
	return stats;
}
/** Ficha fixa no detalhe (usada no chefe). */
function bossStats(mob, kind) {
	const box = el('div', 'cw-boss-stats');
	box.append(el('div', 'cw-note', 'Lendo os dados do chefe...'));
	loadMobs([mob], kind).then(() => {
		const m = mobCache.get(mobKey(mob, kind));
		if (!m) { box.remove(); return; }
		box.replaceChildren(mobStatsGrid(m), el('div', 'cw-note', 'HP já com o ajuste da caçada. EXP por abate, já com o rate do servidor.'));
	});
	return box;
}
// Tooltip ao passar o mouse num monstro (objetivos e inimigos do mapa).
let tipFor = null;
function mobTip(target, id) {
	target.addEventListener('mouseenter', () => showMobTip(target, id));
	target.addEventListener('mouseleave', () => { if (tipFor === target) hideMobTip(); });
}
function hideMobTip() {
	tipFor = null;
	const t = $('.cw-mobtip');
	if (t) t.remove();
}
function showMobTip(target, id) {
	tipFor = target;
	const win = $('#CacadasWindow');
	if (!win) return;
	let tip = $('.cw-mobtip');
	if (!tip) { tip = el('div', 'cw-mobtip'); win.append(tip); }
	const fill = () => {
		if (tipFor !== target) return;
		const m = mobCache.get(mobKey(id));
		const lvl = m ? ` · Nv ${m.lv}` : '';
		tip.replaceChildren(el('div', 'cw-mobtip-title', `${mobName(id)}${lvl}`),
			m ? mobStatsGrid(m) : el('div', 'cw-note', 'Lendo os dados...'));
		// posição: ao lado do item, dentro da janela (a janela pode estar escalada)
		const wr = win.getBoundingClientRect(), tr = target.getBoundingClientRect();
		const scale = (wr.width / win.offsetWidth) || 1;
		const tw = tip.offsetWidth, th = tip.offsetHeight;
		let x = (tr.left - wr.left) / scale - tw - 8;
		if (x < 4) x = (tr.right - wr.left) / scale + 8;
		x = Math.max(4, Math.min(x, win.offsetWidth - tw - 4));
		let y = (tr.top - wr.top) / scale;
		y = Math.max(4, Math.min(y, win.offsetHeight - th - 4));
		tip.style.left = `${x}px`;
		tip.style.top = `${y}px`;
	};
	fill();
	if (!mobCache.has(mobKey(id))) loadMobs([id]).then(fill);
}
// Inimigos de um mapa (caçada "qualquer monstro do mapa"): "id:qtd:nv".
const mapMobCache = new Map(); // mapa -> Promise<[{id, qty, lv}]>
function loadMapMobs(map) {
	if (!mapMobCache.has(map)) {
		const p = (ask ? Promise.resolve(ask(CMD, `mapmobs ${map}`, 8000)) : Promise.reject(Error('sem servidor')))
			.then(text => {
				const r = String(text).split('|');
				if (r[0] !== 'ok') return [];
				return (r[2] || '').split(',').filter(Boolean).map(t => {
					const [id, qty, lv] = t.split(':').map(Number);
					return { id, qty, lv };
				}).sort((a, b) => a.lv - b.lv || b.qty - a.qty);
			})
			.catch(() => { mapMobCache.delete(map); return []; });
		mapMobCache.set(map, p);
	}
	return mapMobCache.get(map);
}
function mapEnemies(h) {
	const box = el('div', 'cw-map-mobs');
	box.append(el('div', 'cw-note', 'Lendo os monstros do mapa...'));
	loadMapMobs(h.map).then(list => {
		if (!list.length) { box.replaceChildren(el('div', 'cw-note', 'Não achei a lista de monstros deste mapa.')); return; }
		loadMobs(list.map(m => m.id));  // pré-carrega as fichas do tooltip
		box.replaceChildren();
		for (const m of list) {
			const row = el('button', 'cw-map-mob');
			if (m.id === spriteMob) row.classList.add('selected');
			row.append(el('span', 'cw-obj-name', mobName(m.id)), el('span', 'cw-lv', `Nv ${m.lv}`), el('span', 'cw-obj-count', `${m.qty}×`));
			row.title = '';
			row.addEventListener('click', () => { hideMobTip(); setSprite(m.id); drawDetail(); });
			mobTip(row, m.id);
			box.append(row);
		}
	});
	return box;
}
async function wsend(op, index, okText) {
	if (!ask) { message('Servidor indisponível.', 'error'); return; }
	try {
		parseWeek(await ask(CMD, `${op} ${index}`, 8000));
		if (okText) message(okText, 'ok');
		refresh({ quiet: true });
	} catch (error) { message(error.message, 'error'); }
}

// ---- Fragmentos de MVP (por conta) ----
function drawFragList(list) {
	if (!week.frags.length) {
		list.append(el('div', 'cw-empty', `Nenhum fragmento ainda. Semanais com MVP como chefe dão fragmentos dele; ${week.need} fragmentos trocam pelo card do MVP.`));
		return;
	}
	week.frags.forEach((f, index) => {
		const card = el('button', 'cw-card frag' + (selected.tab === 'frag' && selected.index === index ? ' selected' : '') + (f.n >= week.need ? ' ready' : ''));
		const body = el('div', 'cw-card-body');
		body.append(el('div', 'cw-card-title', mobName(f.mob)));
		const row = el('div', 'cw-card-prog');
		row.append(bar(Math.min(f.n, week.need), week.need), el('span', '', `${f.n}/${week.need}`));
		body.append(row);
		card.append(body);
		if (f.n >= week.need) card.append(el('span', 'cw-kind wk s3', 'Trocar'));
		card.addEventListener('click', () => select('frag', index));
		list.append(card);
	});
}
function drawFragDetail() {
	const box = $('.cw-detail');
	const f = selected.tab === 'frag' ? week.frags[selected.index] : null;
	box.classList.toggle('empty', !f);
	const body = $('.cw-detail-body');
	body.replaceChildren();
	const actions = $('.cw-detail-actions');
	actions.replaceChildren();
	$('.cw-stage-map').replaceChildren();
	$('.cw-stage').classList.remove('map-only');
	if (!f) { $('.cw-stage-label').textContent = 'Escolha um MVP na lista.'; setSprite(0); return; }
	$('.cw-stage-label').textContent = `MVP ${mobName(f.mob)}`;
	body.append(el('div', 'cw-detail-title', `Fragmentos de ${mobName(f.mob)}`));
	body.append(el('div', 'cw-detail-where', 'Guardados na conta: valem para todos os seus personagens.'));
	const row = el('div', 'cw-card-prog');
	row.append(bar(Math.min(f.n, week.need), week.need), el('span', '', `${f.n}/${week.need}`));
	body.append(row);
	body.append(el('div', 'cw-note', `${week.need} fragmentos trocam pelo card que este MVP dropa.`));
	const trade = button2(f.n >= week.need ? 'Trocar pelo card' : `Faltam ${week.need - f.n}`, 'cw-btn primary' + (f.n >= week.need ? ' glow' : ''), async () => {
		try {
			parseWeek(await ask(CMD, `fragtrade ${f.mob}`, 8000));
			message('Card recebido!', 'ok');
		} catch (error) { message(error.message, 'error'); }
	});
	trade.disabled = f.n < week.need;
	actions.append(trade);
}

async function doWarp(whichTab, index, h) {
	if (!ask) { message('Servidor indisponível.', 'error'); return; }
	message('Teleportando...');
	try {
		const p = String(await ask(CMD, `warp ${whichTab === 'board' ? 'b' : whichTab === 'week' ? 'w' : 'a'} ${index}`, 8000)).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Não foi possível teleportar.');
		// A janela fica aberta (keepOpen) e volta sozinha quando o mapa carregar.
		message(`Boa caçada em ${mapName(h.map)}!`, 'ok');
	} catch (error) { message(error.message, 'error'); }
}

async function doClaim(slot) {
	message('Entregando...');
	if (await send(`claim ${slot}`, 'Caçada entregue! Recompensas recebidas.')) { selected = { tab: 'active', index: -1 }; setSprite(0); draw(); }
}

// ---------------------------------------------------------------------------
// Componente
// ---------------------------------------------------------------------------
CacadasWindow.setTransport = fn => { ask = fn; CacadasAdmin.setTransport(fn); };
// O painel avisa quando o catálogo muda: o quadro do jogador pode mudar no próximo sorteio.
CacadasAdmin.onCatalogChange = () => refresh({ quiet: true });

/** Avisos do servidor: `open`, `prog <slot> <obj> <n> <meta>`, `ready <slot>`. */
CacadasWindow.serverEvent = function (text) {
	const p = String(text).split(' ');
	if (p[0] === 'open') { this.open(); return; }
	if (p[0] === 'admin') { CacadasAdmin.open(); return; }
	if (p[0] === 'refresh') { refresh({ quiet: !this.__active }); refreshWeek(); return; }
	if (p[0] === 'wprog') {
		const h = week.entries[+p[1]], o = h?.objectives[+p[2]];
		if (o) { o.done = +p[3]; h.complete = h.objectives.every(x => x.done >= x.goal); CacadasTracker.update(); draw(); }
		else refreshWeek();
		return;
	}
	if (p[0] === 'prog') {
		const h = state.active[+p[1]], o = h?.objectives[+p[2]];
		if (o) {
			o.done = +p[3];
			h.complete = h.objectives.every(x => x.done >= x.goal);
			CacadasIcon.update();
			CacadasTracker.update();
			draw();
		} else {
			refresh({ quiet: true });  // não temos o estado ainda: pergunta
		}
		return;
	}
	if (p[0] === 'fail') {
		if (selected.tab === 'active' && selected.index === +p[1]) selected = { tab: 'active', index: -1 };
		if (state.active[+p[1]]) state.active[+p[1]] = null;
		CacadasIcon.update();
		CacadasTracker.update();
		if (this.__active) { message('Caçada falhou: você morreu durante um desafio.', 'error'); draw(); }
		return;
	}
	if (p[0] === 'ready') {
		CacadasIcon.update();
		CacadasTracker.update();
		if (this.__active) { message('Caçada concluída! Entregue na aba Ativas.', 'ok'); draw(); }
	}
};

CacadasWindow.open = function () {
	keepOpen = true;
	if (!this.__active) this.append();
	refresh();
	refreshWeek();
};
CacadasWindow.close = function () { keepOpen = false; this.remove(); };
CacadasWindow.toggle = function () { if (this.__active) this.close(); else this.open(); };

function applySize(w, h) {
	const host = CacadasWindow._host;
	const cols = $('.cw-columns');
	if (!host || !cols) return;
	const cw = Math.round(Math.min(SIZE.maxW, Math.max(SIZE.minW, Number(w) || SIZE.defW)));
	const ch = Math.round(Math.min(SIZE.maxH, Math.max(SIZE.minH, Number(h) || SIZE.defH)));
	host.style.width = `${cw}px`;
	cols.style.height = `${ch}px`;
}

CacadasWindow.init = function () {
	this._host.style.left = `${position.x}px`;
	this._host.style.top = `${position.y}px`;
	applySize(position.w, position.h);
	this.draggable('.cw-titlebar');
	// Alça do canto: a lista cresce na largura; o detalhe só acompanha a altura.
	$('.cw-resize').addEventListener('mousedown', event => {
		event.preventDefault();
		event.stopImmediatePropagation();
		const host = this._host;
		const cols = $('.cw-columns');
		// com a escala da HUD (UIScale), o mouse anda em px de tela: converte
		const scale = (host.getBoundingClientRect().width / host.offsetWidth) || 1;
		const sx = event.clientX, sy = event.clientY, sw = host.offsetWidth, sh = cols.offsetHeight;
		const move = ev => applySize(sw + (ev.clientX - sx) / scale, sh + (ev.clientY - sy) / scale);
		const up = () => {
			document.removeEventListener('mousemove', move, true);
			document.removeEventListener('mouseup', up, true);
			position.w = host.offsetWidth;
			position.h = cols.offsetHeight;
			position.save?.();
		};
		document.addEventListener('mousemove', move, true);
		document.addEventListener('mouseup', up, true);
	});
	$('.cw-resize').addEventListener('dblclick', () => {
		applySize(SIZE.defW, SIZE.defH);
		position.w = SIZE.defW; position.h = SIZE.defH; position.save?.();
	});
	$('.cw-close').addEventListener('click', () => this.close());
	$('.cw-refresh').addEventListener('click', () => refresh());
	$('.cw-track').addEventListener('click', () => CacadasTracker.setHidden(!CacadasTracker.isHidden()));
	$('.cw-admin').addEventListener('click', () => CacadasAdmin.open());
	root().querySelectorAll('.cw-tab').forEach(t => t.addEventListener('click', () => {
		tab = t.dataset.tab;
		if (tab === 'week' || tab === 'frag') refreshWeek();
		select(tab, currentList().findIndex(Boolean));
		draw();
	}));
};

CacadasWindow.onAppend = function () {
	// Renderer.stop() limpa os callbacks no teleporte: registra de novo.
	Renderer.render(renderSprite);
	clearInterval(clock);
	clock = setInterval(drawClock, 30000);
	if (selected.index < 0) {
		const first = currentList().findIndex(Boolean);
		if (first >= 0) selected = { tab, index: first };
	}
	const h = selectedHunt();
	setSprite(h && (spriteMob === bossMob(h) || h.objectives.some(o => o.id === spriteMob)) ? spriteMob : defaultSprite(h));
	draw();
};

CacadasWindow.onKeyDown = function (event) {
	if (event.key === 'Escape') { this.close(); return false; }
	return true;
};

CacadasWindow.onRemove = function () {
	Renderer.stop(renderSprite);
	clearInterval(clock);
	ItemTooltip.hide();
	position.x = this._host.offsetLeft;
	position.y = this._host.offsetTop;
	const cols = $('.cw-columns');
	if (cols?.offsetHeight) { position.w = this._host.offsetWidth; position.h = cols.offsetHeight; }
	position.save?.();
};

// ---------------------------------------------------------------------------
// Botão flutuante da HUD
// ---------------------------------------------------------------------------
// Fica à esquerda do Cash Shop (145px) e do botão do Bounty Marker (195px).
const iconCss = `:host{right:247px;top:17px;width:48px;height:48px;z-index:60}
#CacadasIcon{position:relative;width:48px;height:48px}
#CacadasIcon button{width:43px;height:43px;padding:0;border:1px solid #b89149;border-radius:8px;background:linear-gradient(#5a3b2c,#22262d);cursor:pointer;box-shadow:0 2px 6px #0008;display:flex;align-items:center;justify-content:center}
#CacadasIcon button:hover{border-color:#ffe1a0;background:linear-gradient(#78513b,#2b3038)}
#CacadasIcon svg{width:30px;height:30px;pointer-events:none;filter:drop-shadow(0 1px 1px #000)}
#CacadasIcon small{position:absolute;right:0;bottom:0;min-width:18px;padding:1px 4px;border-radius:10px;background:#172b32;color:#fff;font:bold 10px Arial;text-align:center;pointer-events:none;display:none}
#CacadasIcon small.on{display:block}
#CacadasIcon small.ready{background:#2f8a3e;box-shadow:0 0 6px #5fe07a}`;
// Arte própria: mira dourada com ponta de flecha.
const ICON_SVG = '<svg viewBox="0 0 32 32" aria-hidden="true">'
	+ '<circle cx="16" cy="16" r="11" fill="none" stroke="#f2c96b" stroke-width="2.4"/>'
	+ '<circle cx="16" cy="16" r="5.5" fill="none" stroke="#f2c96b" stroke-width="2"/>'
	+ '<circle cx="16" cy="16" r="1.8" fill="#ffe7a8"/>'
	+ '<path d="M16 1.5v6M16 24.5v6M1.5 16h6M24.5 16h6" stroke="#ffe7a8" stroke-width="2.2" stroke-linecap="round"/>'
	+ '</svg>';
const CacadasIcon = new GUIComponent('CacadasIcon', iconCss);
CacadasIcon.render = () => `<div id="CacadasIcon"><button title="Caçadas">${ICON_SVG}</button><small></small></div>`;
CacadasIcon.needFocus = false;
CacadasIcon.mouseMode = GUIComponent.MouseMode.CROSS;
let iconTimer = null;
CacadasIcon.init = function () {
	const button = this.getRoot().querySelector('button');
	button.addEventListener('mousedown', event => event.stopImmediatePropagation());
	button.addEventListener('click', () => CacadasWindow.toggle());
};
CacadasIcon.update = function () {
	const badge = this.getRoot?.()?.querySelector('small');
	if (!badge) return;
	const active = state.active.filter(Boolean);
	const ready = active.filter(h => dailyReady(h) || dailyNeedsBoss(h)).length;
	badge.textContent = ready ? String(ready) : (active.length ? `${active.length}` : '');
	badge.classList.toggle('on', active.length > 0);
	badge.classList.toggle('ready', ready > 0);
	const button = this.getRoot().querySelector('button');
	button.title = ready ? `Caçadas: ${ready} pronta(s) para entregar` : (active.length ? `Caçadas: ${active.length} ativa(s)` : 'Caçadas');
};
// O ícone volta a cada mapa pronto: reabre a janela se o jogador a deixou
// aberta, e pede o estado um pouco depois (o servidor ainda está no warp).
CacadasIcon.onAppend = function () {
	this.update();
	if (keepOpen && !CacadasWindow.__active) CacadasWindow.append();
	CacadasAdmin.restore?.();  // o painel também volta depois do teleporte
	clearTimeout(iconTimer);
	iconTimer = setTimeout(() => { refresh({ quiet: true }); refreshWeek(); }, 2500);
};


// ---------------------------------------------------------------------------
// Rastreador na tela (HUD): as caçadas ativas com o progresso, sempre à vista.
// Some sozinho sem caçada ativa; o jogador pode recolher (só títulos) ou
// esconder (volta pelo botão "Rastreador" da janela). Posição lembrada.
// ---------------------------------------------------------------------------
const trackerPrefs = Preferences.get('CacadasTracker', { x: 12, y: 230, hidden: false, collapsed: false }, 1.0);
const trackerCss = `:host{width:250px}
#CacadasTracker{font:11px Arial,sans-serif;color:#e9e2d2;background:#1b1f26e6;border:1px solid #8f7748;border-radius:7px;box-shadow:0 4px 14px #0009;overflow:hidden}
#CacadasTracker *{box-sizing:border-box}
#CacadasTracker .ct-head{display:flex;align-items:center;gap:6px;height:26px;padding:0 6px 0 9px;cursor:move;background:linear-gradient(#3a3428,#24221e);border-bottom:1px solid #6e5c39}
#CacadasTracker .ct-title{flex:1;font:bold 12px Georgia,serif;color:#ffe3a3;text-shadow:0 1px 2px #000}
#CacadasTracker .ct-head button{width:18px;height:18px;padding:0;border-radius:4px;border:1px solid #6e5c39;background:#2b2a27;color:#f3e5c5;font:bold 12px/14px Arial;cursor:pointer}
#CacadasTracker .ct-head button:hover{background:#4a4031}
#CacadasTracker .ct-body{padding:6px;display:flex;flex-direction:column;gap:5px;max-height:420px;overflow-y:auto}
#CacadasTracker.collapsed .ct-obj{display:none}
#CacadasTracker .ct-hunt{padding:6px 7px;border-radius:5px;background:#262b33;border:1px solid #3d4048;border-left:3px solid #c99232;cursor:pointer}
#CacadasTracker .ct-hunt:hover{background:#2d333c}
#CacadasTracker .ct-hunt.ready{border-left-color:#5fe07a;border-color:#4fae5f}
#CacadasTracker .ct-name{font-weight:bold;color:#f3ead6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#CacadasTracker .ct-name .chal{color:#ff9b8a;margin-right:4px}
#CacadasTracker .ct-ready{color:#7ee08f;font-weight:bold;margin-top:3px}
#CacadasTracker .ct-obj{display:grid;grid-template-columns:minmax(0,1fr) 44px;align-items:center;gap:2px 6px;margin-top:3px}
#CacadasTracker .ct-obj span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#c9c0ad}
#CacadasTracker .ct-obj b{text-align:right;font-weight:normal;color:#d8d0bf}
#CacadasTracker .ct-obj.full span,#CacadasTracker .ct-obj.full b{color:#7ee08f}
#CacadasTracker .ct-bar{grid-column:1/3;height:4px;background:#10141a;border-radius:3px;overflow:hidden}
#CacadasTracker .ct-bar i{display:block;height:100%;background:linear-gradient(90deg,#c99232,#f2c96b)}
#CacadasTracker .ct-obj.full .ct-bar i{background:linear-gradient(90deg,#2f8a3e,#6fdc80)}
#CacadasTracker .ct-empty{padding:6px 4px;color:#8f877a;text-align:center}
#CacadasTracker .ct-open{display:flex;align-items:center;justify-content:space-between;gap:8px;width:calc(100% - 12px);margin:0 6px 6px;padding:6px 9px;border-radius:5px;cursor:pointer;border:1px solid #ffe39a;background:linear-gradient(#f6cf6a,#d9a23a);color:#3a2606;font:bold 11px Arial,sans-serif}
#CacadasTracker .ct-open:hover{background:linear-gradient(#ffd97a,#e3ad45)}
#CacadasTracker .ct-open b{padding:1px 7px;border-radius:9px;background:#3a260626;font-size:10px}
#CacadasTracker .ct-open.ready{box-shadow:0 0 8px #5fe07a}
#CacadasTracker.collapsed .ct-empty{display:none}
#CacadasTracker .ct-hunt.week{border-left-color:#ffcf6e}
#CacadasTracker .ct-name .wk{color:#ffcf6e}
#CacadasTracker .ct-ready.boss{color:#ffcf6e}`;
const CacadasTracker = new GUIComponent('CacadasTracker', trackerCss);
CacadasTracker.render = () => '<div id="CacadasTracker"><div class="ct-head"><span class="ct-title">Caçadas</span>'
	+ '<button class="ct-min" title="Recolher">−</button><button class="ct-hide" title="Esconder (volta pelo botão Rastreador da janela)">×</button></div>'
	+ '<div class="ct-body"></div><button class="ct-open">Abrir Caçadas</button></div>';
CacadasTracker.needFocus = false;
CacadasTracker.init = function () {
	this._host.style.left = `${trackerPrefs.x}px`;
	this._host.style.top = `${trackerPrefs.y}px`;
	this.draggable('.ct-head');
	const r = this.getRoot();
	r.querySelector('.ct-min').addEventListener('click', () => {
		trackerPrefs.collapsed = !trackerPrefs.collapsed;
		trackerPrefs.save?.();
		this.update();
	});
	r.querySelector('.ct-hide').addEventListener('click', () => CacadasTracker.setHidden(true));
	r.querySelector('.ct-open').addEventListener('click', () => CacadasWindow.open());
};
CacadasTracker.setHidden = function (hidden) {
	trackerPrefs.hidden = !!hidden;
	trackerPrefs.save?.();
	this.update();
	if (CacadasWindow.__active) drawTrackToggle();
};
CacadasTracker.isHidden = () => trackerPrefs.hidden;
CacadasTracker.update = function () {
	let r = null;
	try { r = this.getRoot?.(); } catch (e) { return; }  // ainda não preparado
	if (!r || !this._host) return;
	const active = state.active.map((h, slot) => h && { h, slot }).filter(Boolean);
	const weekly = week.entries.map((h, slot) => h && h.wstate >= 1 && h.wstate <= 3 && { h, slot }).filter(Boolean);
	this._host.style.display = trackerPrefs.hidden ? 'none' : '';
	const box = r.querySelector('#CacadasTracker');
	if (!box) return;
	box.classList.toggle('collapsed', !!trackerPrefs.collapsed);
	r.querySelector('.ct-min').textContent = trackerPrefs.collapsed ? '+' : '−';
	r.querySelector('.ct-title').textContent = `Caçadas ${active.length}/${state.maxAct}`;
	const body = r.querySelector('.ct-body');
	body.replaceChildren();
	for (const { h, slot } of active) {
		const card = el('div', 'ct-hunt' + (h.complete ? ' ready' : ''));
		const name = el('div', 'ct-name');
		if (h.noDeath) name.append(el('span', 'chal', '☠'));
		name.append(document.createTextNode(huntTitle(h)));
		card.append(name);
		if (dailyNeedsBoss(h)) card.append(el('div', 'ct-ready boss', h.astate === 2 ? 'Chefe no mapa: derrote-o!' : `Abates completos: invoque o chefe em ${h.map}`));
		else if (h.complete) card.append(el('div', 'ct-ready', 'Pronta! Clique para entregar'));
		for (const o of h.objectives) {
			const row = el('div', 'ct-obj' + (o.done >= o.goal ? ' full' : ''));
			row.append(el('span', '', o.map ? `Monstros de ${h.map}` : mobName(o.id)), el('b', '', `${Math.min(o.done, o.goal)}/${o.goal}`));
			const b = el('div', 'ct-bar');
			const i = el('i');
			i.style.width = `${o.goal ? Math.min(100, o.done * 100 / o.goal) : 0}%`;
			b.append(i);
			row.append(b);
			card.append(row);
		}
		card.addEventListener('click', () => CacadasWindow.openSlot(slot));
		body.append(card);
	}
	for (const { h, slot } of weekly) {
		const ready = h.wstate === 3 || needsBoss(h);
		const card = el('div', 'ct-hunt week' + (ready ? ' ready' : ''));
		const name = el('div', 'ct-name');
		name.append(el('span', 'wk', 'Semanal · '), document.createTextNode(huntTitle(h)));
		card.append(name);
		if (h.wstate === 3) card.append(el('div', 'ct-ready', 'Pronta! Clique para entregar'));
		else if (h.wstate === 2) card.append(el('div', 'ct-ready boss', 'Chefe no mapa: derrote-o!'));
		else if (needsBoss(h)) card.append(el('div', 'ct-ready boss', `Abates completos: invoque o chefe em ${h.map}`));
		else for (const o of h.objectives) {
			const row = el('div', 'ct-obj' + (o.done >= o.goal ? ' full' : ''));
			row.append(el('span', '', o.map ? `Monstros de ${h.map}` : mobName(o.id)), el('b', '', `${Math.min(o.done, o.goal)}/${o.goal}`));
			const b = el('div', 'ct-bar');
			const i = el('i');
			i.style.width = `${o.goal ? Math.min(100, o.done * 100 / o.goal) : 0}%`;
			b.append(i);
			row.append(b);
			card.append(row);
		}
		card.addEventListener('click', () => CacadasWindow.openWeek(slot));
		body.append(card);
	}
	if (!active.length && !weekly.length) body.append(el('div', 'ct-empty', state.day ? 'Nenhuma caçada ativa.' : 'Carregando caçadas...'));
	const avail = state.board.filter(Boolean).length;
	const ready = active.filter(a => a.h.complete).length;
	const open = r.querySelector('.ct-open');
	open.replaceChildren(el('span', '', 'Abrir Caçadas'));
	if (state.day) open.append(el('b', '', avail === 1 ? '1 disponível' : `${avail} disponíveis`));
	open.classList.toggle('ready', ready > 0);
	open.title = ready ? `${ready} caçada(s) pronta(s) para entregar` : 'Abrir a janela de Caçadas';
};
CacadasTracker.onAppend = function () { this.update(); };
CacadasTracker.onRemove = function () {
	trackerPrefs.x = this._host.offsetLeft;
	trackerPrefs.y = this._host.offsetTop;
	trackerPrefs.save?.();
};

/** Abre a janela na semanal do slot (clique no rastreador). */
CacadasWindow.openWeek = function (slot) {
	tab = 'week';
	selected = { tab: 'week', index: slot };
	const h = week.entries[slot];
	setSprite(defaultSprite(h));
	this.open();
	draw();
};

/** Abre a janela já na caçada ativa do slot (clique no rastreador). */
CacadasWindow.openSlot = function (slot) {
	tab = 'active';
	selected = { tab: 'active', index: slot };
	const h = state.active[slot];
	setSprite(defaultSprite(h));
	this.open();
	draw();
};

function drawTrackToggle() {
	const t = $('.cw-track');
	if (!t) return;
	t.classList.toggle('on', !CacadasTracker.isHidden());
	t.title = CacadasTracker.isHidden() ? 'Mostrar o rastreador na tela' : 'Esconder o rastreador da tela';
}

export default UIManager.addComponent(CacadasWindow);
export const cacadasIcon = UIManager.addComponent(CacadasIcon);
export const cacadasTracker = UIManager.addComponent(CacadasTracker);
export { CacadasAdmin as cacadasAdmin };
