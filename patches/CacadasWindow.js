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
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import Renderer from 'Renderer/Renderer.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import DB from 'DB/DBManager.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import DropChance from 'UI/Components/DropChance/DropChance.js';
import { item as clientItem } from 'Plugins/Ragnarok/PluginWindows.mjs';
import { fmt, el, mobName, serverMobNames, nextLevelExp, mapName, parseHunt, huntTitle, bossList, minimap, itemIconImg, showItemInfo, cardArt, RACES, SIZES, elementName, elementWeak, screenToast } from './CacadasShared.js';
import { MVP_PLACE } from 'UI/Components/BestiarioWindow/MvpLugares.js';
import { bounds, drawMob, loadMob } from 'UI/Components/BestiarioWindow/MobSprite.js';
import BestiarioWindow from 'UI/Components/BestiarioWindow/BestiarioWindow.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import GuiaQuestsWindow from 'UI/Components/GuiaQuestsWindow/GuiaQuestsWindow.js';
import CacadasAdmin from './CacadasAdmin.js';
import CacadasArena from './CacadasArena.js';
import CacadasAbates, { AB, AB_MOBS, abData, loadAbates, abAoMudar, abEvento, abState, abTotal, abPct, abTipo, abOrdem, abChefe, durFaixa, abCartas } from './CacadasAbates.js';   // épico 96
import Notify from 'UI/Components/NotifyCenter/NotifyCenter.js';
import { createCartaTile, cartaTileCss, lazyArt } from 'UI/Components/CartaTile/CartaTile.js';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';   // #1016: bordas e cantos
import { grupoEstado, aoMudar, jobName, corDe, INTERVALOS, intervalo, setIntervalo } from 'UI/Components/GrupoWidget/GrupoWidget.js';
import html from './CacadasWindow.html?raw';
import css from './CacadasWindow.css?raw';

const CMD = 'cacadasui';
const CacadasWindow = new GUIComponent('CacadasWindow', css + cartaTileCss);
CacadasWindow.render = () => html;
// Posição e tamanho (largura da janela, altura da área das colunas), lembrados.
const position = Preferences.get('CacadasWindow', { x: 260, y: 110 }, 1.0);
let keyControl = null;
// Tamanho (WinResize, #1016): `w`/`bh` = largura e altura da janela (0 = padrão do CSS: 880 x colunas de 610 + o resto).
// Antes do #1016, `h` era a altura só das colunas (lista + detalhe): vira `bh` no primeiro onAppend (`rs` = já convertido).
const SIZE = { minW: 720, minH: 360, defW: 880, defH: 610 };
const MIN = { w: SIZE.minW, h: SIZE.minH };   // h ganha a altura de título, barra e rodapé no onAppend
let resizer = null;

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
let ask = null;            // (command, text, timeout) => Promise<string>
let keepOpen = false;      // intenção do jogador (sobrevive ao teleporte)
let tab = 'board';         // 'board' | 'active'
let state = { day: 0, qrate: 100, maxAct: 3, left: 0, done: 0, board: [], active: [], doneToday: [], tp: false, tpCost: 0, rr: 0, rrDay: 0, admin: false, nextBase: 0, nextJob: 0, level: 0 };
let selected = { tab: 'board', index: -1 };
const selectedBoard = new Set();
let spriteMob = 0;         // monstro mostrado no detalhe (0 = nenhum)
let statusSeq = 0;
let statusFails = 0, statusErr = false, statusLater = 0;   // #947: o rastreador não fica preso em "Carregando caçadas..."
let leftAt = 0;            // Date.now() da última resposta (contagem regressiva)
let clock = null;
// Semanal (por personagem) e fragmentos de MVP (por conta) — pedido "wstatus".
let week = { key: 0, left: 0, n: 3, need: 5, entries: [], frags: [], stones: new Map(), rr: 0, rrWeek: 0 };
let weekAt = 0;
const WSTATE = ['Disponível', 'Em andamento', 'Chefe no mapa', 'Pronta!', 'Entregue'];

function parseStatus(text) {
	const before = selectedHunt()?.raw;  // a caçada do detalhe antes de atualizar
	const p = String(text).split('|');
	if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida do servidor.');
	if (state.day && +p[1] !== state.day) selectedBoard.clear();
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
			if (h) {
				const at = t.split('@');
				h.astate = +(at[2] || 0);  // chefe: 0 ainda não, 2 invocado, 3 derrotado
				h.bmask = +(at[3] || 0);   // vários MVPs: bit k = k-ésimo já derrotado
			}
			return h;
		}),
		doneToday: (p[17] || '').split('~').map(parseHunt).filter(Boolean).map(h => {
			h.complete = true;
			h.objectives.forEach(o => { o.done = o.goal; });
			return h;
		}),
		tp: p[8] === '1', tpCost: +p[9] || 0, rr: +p[10] || 0, rrDay: +p[11] || 0, admin: p[12] === '1',
		nextBase: +p[13] || 0, nextJob: +p[14] || 0, level: +p[16] || 0
	};
	for (const i of selectedBoard) if (!state.board[i]) selectedBoard.delete(i);
	leftAt = Date.now();
	if (visaoGrupo && CacadasWindow.__active) avisoDeMembro(-1, '');   // #831: aceitou/entregou pelo detalhe na visão do grupo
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
	const next = nextLevelExp(job ? state.nextJob : state.nextBase, job);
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
	UiTheme.winResult(CacadasWindow, text, kind);   // resultado de ação também no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela")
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
	if (t === 'active') return Array.from({ length: 50 }, (_, i) => state.active[i] || null)
		.concat(Array.from({ length: 10 }, (_, i) => week.entries[i]?.wstate >= 1 ? week.entries[i] : null), state.doneToday);
	if (t === 'week') return week.entries;
	if (t === 'frag') return fragEntries();
	if (t === 'mvp') return mvpData.list;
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
			const [rec, st, prog = '', mask = ''] = t.split('#');
			const h = parseHunt(prog ? `${rec}@${prog}` : rec);
			if (h) { h.wstate = +st || 0; h.bmask = +mask || 0; }
			return h;
		}),
		frags: (p[6] || '').split(',').filter(Boolean).map(t => { const [mob, n] = t.split(':').map(Number); return { mob, n }; }),
		rr: +p[7] || 0, rrWeek: +p[8] || 0,  // trocas das semanais: restantes / por semana
		stones: new Map((p[9] || '').split(',').filter(Boolean).map(t => t.split(':').map(Number)))   // épico 57: Pedras da Alma da conta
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
	if (selected.tab !== tab || tab === 'frag' || tab === 'mvp') return;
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

/** Épico 57: só o campeão é chefe final; a caçada de MVP termina nos abates e dá Pedra da Alma. */
function champBoss(h) { return !!(h && h.boss && h.boss.kind !== 'm'); }
/** Ativa diária com chefe: abates completos e chefe ainda não derrotado. */
function dailyNeedsBoss(h) { return champBoss(h) && h.complete && h.astate !== 3; }
/** Pronta para entregar (diária). */
function dailyReady(h) { return h && h.complete && (!champBoss(h) || h.astate === 3); }
/** Onde começa a seção de MVP na lista da aba. */
function mvpSplit(t) { return t === 'board' ? 10 : t === 'week' ? 5 : Infinity; }
/** Uma semanal precisa invocar o chefe agora? */
function needsBoss(h) { return champBoss(h) && h.wstate === 1 && h.complete; }
/** Semanal de MVP com os abates completos: pronta (o servidor marca 3 no próximo status). */
function weekMvpReady(h) { return !!(h && h.boss && !champBoss(h) && (h.wstate === 1 || h.wstate === 2) && h.complete); }
function bossLabel(h) {
	if (!h?.boss) return '';
	const list = bossList(h);
	if (list.length > 1) return `${list.length} MVPs juntos: ${list.map(b => mobName(b.mob)).join(', ')}`;
	return h.boss.kind === 'm' ? `MVP ${mobName(h.boss.mob)}` : 'Campeão (versão forte do monstro mais forte)';
}
/** Quantos MVPs do chefe ainda faltam (vários MVPs: pela máscara do servidor). */
function bossLeft(h) {
	const list = bossList(h);
	return list.filter((b, k) => !((h.bmask || 0) & (1 << k))).length;
}

/** `changed`: caçada cujo progresso andou (aviso de abate, #707). O detalhe só é refeito se for ela que está aberta. */
function draw(changed = null) {
	if (!CacadasWindow.__active) return;
	const activeCount = state.active.filter(Boolean).length;
	const weeklyActive = week.entries.filter(h => h && h.wstate >= 1 && h.wstate <= 3).length;
	const ready = state.active.filter(h => dailyReady(h) || dailyNeedsBoss(h)).length;
	$('.cw-tab[data-tab="board"] .count').textContent = String(state.board.filter(Boolean).length);
	$('.cw-tab[data-tab="active"] .count').textContent = `${activeCount}/${state.maxAct}${weeklyActive ? ` +${weeklyActive}` : ''}`;
	$('.cw-tab[data-tab="active"]').classList.toggle('alert', ready > 0 || week.entries.some(h => h && (h.wstate === 3 || needsBoss(h) || weekMvpReady(h))));
	const wk = week.entries.filter(Boolean);
	const wReady = wk.filter(h => h.wstate === 3 || needsBoss(h) || weekMvpReady(h)).length;
	$('.cw-tab[data-tab="week"] .count').textContent = `${wk.filter(h => h.wstate === 4).length}/${wk.length}`;
	$('.cw-tab[data-tab="week"]').classList.toggle('alert', wReady > 0);
	const canTrade = week.frags.filter(f => f.n >= week.need).length;
	drawQuem();   // #831
	if (visaoGrupo && grupo.loaded) {   // #831: na visão do grupo, os números são do grupo todo
		const soma = f => grupo.chars.reduce((n, c) => n + f(c), 0);
		$('.cw-tab[data-tab="board"] .count').textContent = String(soma(c => (c.st?.board || []).filter(Boolean).length));
		$('.cw-tab[data-tab="active"] .count').textContent = String(soma(c => (c.st?.active || []).filter(Boolean).length + (c.wk?.entries || []).filter(h => h && h.wstate >= 1 && h.wstate <= 3).length));
		$('.cw-tab[data-tab="active"]').classList.toggle('alert', grupo.chars.some(c => prontasDe(c).n > 0));
		$('.cw-tab[data-tab="week"] .count').textContent = `${soma(c => (c.wk?.entries || []).filter(h => h?.wstate === 4).length)}/${soma(c => (c.wk?.entries || []).filter(Boolean).length)}`;
	}
	$('.cw-tab[data-tab="frag"] .count').textContent = String(week.frags.length);
	$('.cw-tab[data-tab="frag"]').classList.toggle('alert', canTrade > 0);
	drawBossCount();
	root().querySelectorAll('.cw-tab').forEach(t => t.classList.toggle('selected', t.dataset.tab === tab));
	$('.cw-done').textContent = `Concluídas: ${fmt(state.done)}`;
	$('.cw-admin').style.display = state.admin ? '' : 'none';
	drawClock();
	drawTrackToggle();
	if (!changed || !refreshProgress(changed)) drawList();
	if (!changed || (selectedHunt() === changed && !refreshDetailProgress(changed))) drawDetail();
	askUnknownNames();
}

/** Estado do detalhe que muda as ações e os selos (pronta, chefe no mapa, MVPs derrotados): se mudou, redesenha tudo. */
const detailSig = h => `${h.complete ? 1 : 0}:${h.wstate || 0}:${h.astate || 0}:${h.bmask || 0}`;
/**
 * #836: um abate na caçada aberta só anda as barras dos objetivos. Antes o detalhe inteiro era refeito e a foto do mapa e
 * o sprite piscavam a cada abate. false = precisa redesenhar (outra caçada, ficou pronta, chefe mudou).
 */
function refreshDetailProgress(h) {
	const body = $('.cw-detail-body');
	if (!body || body._sig !== detailSig(h) || body._hunt !== h) return false;
	const showProg = abaDet() === 'active' || (abaDet() === 'week' && h.wstate >= 1);
	for (const row of body.querySelectorAll('.cw-objectives .cw-obj')) {
		const o = row._o;
		if (!o) return false;
		const b = row.querySelector('.cw-bar'), fill = b?.firstElementChild, cnt = row.querySelector('.cw-obj-count');
		if (!fill || !cnt) return false;
		const done = showProg ? o.done : 0;
		const w = `${o.goal ? Math.min(100, done * 100 / o.goal) : 0}%`;
		if (fill.style.width !== w) fill.style.width = w;
		b.classList.toggle('full', !!o.goal && done >= o.goal);
		const txt = showProg ? `${Math.min(o.done, o.goal)}/${o.goal}` : `${o.goal}×`;
		if (cnt.textContent !== txt) cnt.textContent = txt;
	}
	return true;
}

/** Rótulo do progresso e se o cartão fica "pronto" (mesma regra na montagem e no abate). */
function progView(h, weekly) {
	const n = `${totalDone(h)}/${totalGoal(h)}`;
	// !!: needsBoss/dailyNeedsBoss devolvem undefined em caçada sem chefe, e o refreshProgress compara com ===
	if (weekly) return { ready: !!(h.wstate === 3 || needsBoss(h) || weekMvpReady(h)), label: h.wstate === 3 || weekMvpReady(h) ? 'Pronta!' : h.wstate === 2 && champBoss(h) ? 'Chefe no mapa' : needsBoss(h) ? 'Invocar chefe' : n };
	return { ready: !!(dailyReady(h) || dailyNeedsBoss(h)), label: dailyNeedsBoss(h) ? (h.astate === 2 ? 'Chefe no mapa' : 'Invocar chefe') : h.complete ? 'Pronta!' : n };
}

const levelKey = () => `${nextLevelExp(state.nextBase)}/${nextLevelExp(state.nextJob, true)}`;
let drawnLevel = '';  // EXP do nível quando a lista foi montada: o "% do seu nível" dos prêmios muda ao subir de nível

/**
 * #717: um abate só anda o progresso de uma caçada. A barra e o rótulo do cartão dela mudam no lugar; o Quadro do dia não
 * mostra progresso e fica como está. Antes a lista inteira era recriada a cada abate e as miniaturas piscavam.
 * false = precisa da lista inteira (caçada ficou pronta: muda ordem e selos; subiu de nível: muda o % dos prêmios;
 * cartão que não sabe se atualizar).
 */
function refreshProgress(changed) {
	if (drawnTab !== tab || tab === 'mvp' || tab === 'frag' || drawnLevel !== levelKey()) return false;
	if (tab === 'board') return true;
	for (const card of $('.cw-list').querySelectorAll('.cw-card')) {
		if (card._h !== changed) continue;
		const pr = card._prog;
		if (!pr) return false;
		const v = progView(changed, pr.weekly);
		if (v.ready !== card.classList.contains('ready')) return false;
		const done = totalDone(changed), goal = totalGoal(changed);
		const b = pr.row.firstElementChild, fill = b.firstElementChild, lbl = pr.row.lastElementChild;
		const w = `${goal ? Math.min(100, done * 100 / goal) : 0}%`;
		if (fill.style.width !== w) fill.style.width = w;
		b.classList.toggle('full', !!goal && done >= goal);
		if (lbl.textContent !== v.label) lbl.textContent = v.label;
	}
	return true;
}

/**
 * Monstro que a tabela do client não conhece aparece como "Monstro #22220" (#403). O catálogo do Atlas
 * traz o nome do servidor (como no Observatório, #402): pede uma vez e redesenha quando chegar.
 */
function askUnknownNames() {
	const hunts = [...state.board, ...state.active, ...state.doneToday, ...week.entries].filter(Boolean);
	if (hunts.some(h => h.objectives.some(o => o.id && mobName(o.id).startsWith('Monstro #')))) WorldData.cat();
}
WorldData.onChange(what => {
	if (what !== 'cat') return;
	if (CacadasWindow.__active) draw();
	CacadasTracker.update?.();
});

function drawClock() {
	const c = $('.cw-clock');
	if (!c) return;
	if (tab === 'mvp') c.textContent = '';
	else if (tab === 'week' || tab === 'frag') c.textContent = week.key ? `Nova semana em ${weekCountdown()}` : '';
	else c.textContent = state.day ? `Novo quadro em ${countdown()}` : '';
}

// ---------------------------------------------------------------------------
// Fila do bot (F9b-3 do Auto Caça): as caçadas ativas marcadas são feitas em ordem; ao completar uma, o bot
// entrega (se pedido) e vai para a próxima. O servidor guarda a fila (@botui fila / fila-set / fila-opt / fila-iniciar).
// ---------------------------------------------------------------------------
const fila = { slots: [], ent: 1, modo: 2, loaded: false };

function parseFila(text) {
	const p = String(text).split('|');
	if (p[0] !== 'ok') throw Error(p[1] || 'o bot não respondeu');
	fila.slots = (p[1] || '').split(',').filter(Boolean).map(Number);
	fila.ent = Number(p[2] ?? 1);
	fila.modo = Number(p[3] ?? 2);
	fila.loaded = true;
}

async function filaAsk(line) {
	if (!ask) return;
	try {
		parseFila(await ask('botui', line, 6000));
	} catch (error) {
		message(`Fila do bot: ${error.message}`, 'error');
	}
	if (tab === 'active') drawList();
}

async function refreshFila() {
	if (!ask) return;
	try { parseFila(await ask('botui', 'fila', 6000)); }
	catch (error) { fila.loaded = false; }
	if (tab === 'active') drawList();
}

function drawFilaBar(list) {
	const any = state.active.some(Boolean) || week.entries.some(h => h && h.wstate >= 1 && h.wstate <= 3);
	if (!any) return;
	const bar = el('div', 'cw-fila');
	const title = el('span', 'cw-fila-t', `Fila do bot: ${fila.slots.length ? fila.slots.map(sl => `#${fila.slots.indexOf(sl) + 1} ${mapName((sl >= 50 ? week.entries[sl - 50] : state.active[sl])?.map || '?').split(' (')[0]}`).join(' → ') : 'nenhuma (marque 🤖 nas caçadas)'}`);
	const ent = el('label', 'cw-fila-ent');
	const cb = el('input');
	cb.type = 'checkbox';
	cb.checked = !!fila.ent;
	cb.addEventListener('change', () => filaAsk(`fila-opt ${cb.checked ? 1 : 0} ${fila.modo}`));
	ent.append(cb, ' Entregar ao completar');
	const modo = el('select', 'cw-fila-modo');
	modo.append(new Option('Bot apenas alvos', '2'), new Option('Bot automático', '1'));
	modo.value = String(fila.modo);
	modo.addEventListener('change', () => filaAsk(`fila-opt ${fila.ent} ${modo.value}`));
	modo.addEventListener('keydown', e => e.stopPropagation());
	const go = el('button', 'cw-btn go cw-fila-go', '▶ Fazer a fila com o bot');
	const all = el('button', 'cw-btn', 'Adicionar todas à fila');
	all.title = 'Adiciona as caçadas ativas que ainda não estão na fila, preservando a ordem atual.';
	all.addEventListener('click', () => filaAsk('fila-all'));
	go.disabled = !fila.slots.length;
	go.title = 'Teleporta para a primeira caçada da fila que ainda está em andamento e liga o bot. Quando a fila acabar, o bot para.';
	go.addEventListener('click', async () => {
		if (!ask) return;
		try {
			const r = String(await ask('botui', 'fila-iniciar', 8000));
			if (!r.startsWith('ok')) throw Error(r.split('|')[1] || 'não foi possível começar');
			parseFila(r);
			message('Fila do bot começou.', 'ok');
		} catch (error) { message(`Fila do bot: ${error.message}`, 'error'); }
	});
	const soMvp = el('button', 'cw-btn', 'Só as de MVP na fila');
	soMvp.title = 'Adiciona à fila só as caçadas ativas de MVP (diárias e semanais) que ainda não estão nela.';
	soMvp.addEventListener('click', async () => {
		const slots = state.active.map((h, i) => (h && ehMvp(h) ? i : -1))
			.concat(week.entries.map((h, k) => (h && h.wstate >= 1 && h.wstate <= 3 && (ehMvp(h) || k >= mvpSplit('week')) ? 50 + k : -1)))
			.filter(i => i >= 0 && !fila.slots.includes(i));
		if (!slots.length) { message('Nenhuma caçada de MVP ativa fora da fila.'); return; }
		for (const sl of slots) await filaAsk(`fila-set ${sl} 1`);
		message(`${slots.length} caçada(s) de MVP na fila.`, 'ok');
	});
	bar.append(title, all, soMvp, ent, modo, go);
	list.append(bar);
}

// #841: aba Ativas separada como a Semanal (Semanais de MVP, Semanais, Diárias de MVP, Diárias) e com filtro.
const ativasPrefs = Preferences.get('CacadasAtivas', { filtro: 'all' }, 1.0);
const FILTROS = [['all', 'Todas'], ['mvp', 'MVP'], ['week', 'Semanais'], ['daily', 'Diárias']];
const SEC_FILTRO = { wmvp: ['mvp', 'week'], week: ['week'], dmvp: ['mvp', 'daily'], common: ['daily'], done: [] };
/** A seção da aba Ativas passa no filtro escolhido? (Entregues só em "Todas".) */
const passaFiltro = sec => ativasPrefs.filtro === 'all' || (SEC_FILTRO[sec] || []).includes(ativasPrefs.filtro);
const semanalMvp = (h, k) => k >= mvpSplit('week') || h?.boss?.kind === 'm';
/** Barra do filtro: `conta(sec)` = quantas caçadas há em cada seção (para o número de cada botão). */
function filtroAtivas(list, conta) {
	const n = f => ['wmvp', 'week', 'dmvp', 'common'].filter(sec => f === 'all' || SEC_FILTRO[sec].includes(f)).reduce((t, sec) => t + conta(sec), 0);
	const bar = el('div', 'cw-filtro');
	const seg = el('div', 'ui-seg');
	for (const [f, nome] of FILTROS) {
		const b = el('button', ativasPrefs.filtro === f ? 'on' : '', `${nome} ${n(f)}`);
		b.title = f === 'all' ? 'Todas as caçadas ativas' : f === 'mvp' ? 'Só as caçadas de MVP (diárias e semanais)'
			: f === 'week' ? 'Só as semanais' : 'Só as diárias';
		b.addEventListener('click', () => {
			if (ativasPrefs.filtro === f) return;
			ativasPrefs.filtro = f;
			ativasPrefs.save?.();
			drawList();
		});
		seg.append(b);
	}
	bar.append(el('span', 'cw-filtro-t', 'Mostrar'), seg);
	list.append(bar);
}

let drawnTab = '';  // aba que está desenhada na lista
function drawList() {
	const list = $('.cw-list');
	// Aba Chefões: respawn (a cada 20-30 s), abates e cliques só mudam estado. Com a mesma estrutura (cartões, ordem,
	// filtros, marcações) atualiza os selos no lugar, sem recriar cartões e sprites.
	if (tab === 'mvp' && drawnTab === 'mvp' && bossDrawnSig && list.querySelector('.cw-boss-rows') && bossDrawnSig === bossSignature()) {
		refreshBossCells(list);
		return;
	}
	const scroll = drawnTab === tab ? list.scrollTop : 0;  // antes de esvaziar: lista vazia devolve 0
	list.replaceChildren();
	drawnLevel = levelKey();
	if (drawnTab !== tab) { drawnTab = tab; list.scrollTop = 0; }  // aba nova começa do topo
	thumbs = [];  // as miniaturas são recriadas junto com os cartões
	if (tab === 'frag') { drawFragList(list); return; }
	if (tab === 'active') list.append(faixaColeta());   // #1186: sempre no lugar, na sua visão e na do grupo
	if (emGrupo()) { drawGrupoAba(list); list.scrollTop = scroll; return; }   // #831: visão do grupo
	if (tab === 'mvp') { drawMvpList(list); list.scrollTop = scroll; return; }
	if (tab === 'active') {
		if (!fila.loaded && ask) { fila.loaded = true; filaAsk('fila'); }
		if (alvo) faixaFila(list);   // #834: com um membro escolhido, a fila é a do grupo (a do bot é de quem você controla)
		else drawFilaBar(list);
	}
	if (tab === 'board' && state.board.some(Boolean)) {
		const bulk = el('div', 'cw-fila');
		const count = el('span', 'cw-fila-t', `${selectedBoard.size} caçada(s) selecionada(s)`);
		const all = el('button', 'cw-btn', 'Selecionar disponíveis');
		all.addEventListener('click', () => { state.board.forEach((h, i) => { if (h) selectedBoard.add(i); }); drawList(); });
		const clear = el('button', 'cw-btn', 'Limpar seleção');
		clear.addEventListener('click', () => { selectedBoard.clear(); drawList(); });
		const accept = el('button', 'cw-btn primary', 'Aceitar selecionadas');
		accept.disabled = !selectedBoard.size;
		accept.addEventListener('click', () => doAcceptMany());
		bulk.append(count, all, clear, accept);
		list.append(bulk);
	}
	const items = currentList();
	let shown = 0;
	const split = mvpSplit(tab);
	// MVP primeiro (se houver), depois as comuns
	const order = [];
	items.forEach((h, index) => { if (h && index >= split) order.push(index); });
	const hasMvp = order.length > 0;
	items.forEach((h, index) => { if (h && index < split) order.push(index); });
	// agrupa por mapa dentro de cada seção: mapas com mais caçadas primeiro
	// Ativas: semanais de MVP, semanais, diárias de MVP, diárias e, no fim, as entregues (#841: como na aba Semanal)
	const secOf = i => (tab !== 'active' ? (i >= split ? 'mvp' : 'common')
		: i >= 60 || items[i].wstate === 4 ? 'done' : i >= 50 ? (semanalMvp(items[i], i - 50) ? 'wmvp' : 'week')
		: items[i].boss?.kind === 'm' ? 'dmvp' : 'common');
	const SEC_RANK = { mvp: 0, wmvp: 0, week: 1, dmvp: 2, common: 3, done: 4 };
	if (tab === 'active') {   // #841: filtro
		const conta = {};
		order.forEach(i => { const k = secOf(i); conta[k] = (conta[k] || 0) + 1; });
		if (order.length) filtroAtivas(list, k => conta[k] || 0);
		for (let k = order.length - 1; k >= 0; k--) if (!passaFiltro(secOf(order[k]))) order.splice(k, 1);
	}
	const heads = hasMvp || order.some(i => secOf(i) !== 'common');
	// semanais de MVP primeiro (pelo mapa inteiro, para não partir o grupo do mapa)
	const mvpMaps = new Set(order.filter(i => items[i].boss?.kind === 'm').map(i => `${secOf(i)}|${items[i].map}`));
	const bossRank = i => (secOf(i) === 'week' && !mvpMaps.has(`week|${items[i].map}`) ? 1
		: tab === 'active' && secOf(i) === 'common' && !mvpMaps.has(`common|${items[i].map}`) ? 1 : 0);   // diárias de MVP no topo também
	const mapCount = {};
	order.forEach(i => { const k = secOf(i) + '|' + items[i].map; mapCount[k] = (mapCount[k] || 0) + 1; });
	const firstSeen = {};
	order.forEach((i, pos) => { const k = secOf(i) + '|' + items[i].map; if (!(k in firstSeen)) firstSeen[k] = pos; });
	order.sort((a, b) => {
		const ka = secOf(a) + '|' + items[a].map, kb = secOf(b) + '|' + items[b].map;
		return (SEC_RANK[secOf(a)] - SEC_RANK[secOf(b)])
			|| (bossRank(a) - bossRank(b))
			|| (mapCount[kb] - mapCount[ka])
			|| (firstSeen[ka] - firstSeen[kb])
			|| (a - b);
	});
	// caçadas no mesmo mapa na outra aba (quadro ↔ ativas)
	const other = tab === 'board' ? state.active : tab === 'active' ? state.board : null;
	const otherOn = {};
	(other || []).forEach(o => { if (o) otherOn[o.map] = (otherOn[o.map] || 0) + 1; });
	// Ativas: diária e semanal no mesmo mapa ficam em seções separadas; o selo avisa
	const crossChip = (sec, map) => {
		if (tab !== 'active' || sec === 'done') return null;
		const semanal = sec === 'week' || sec === 'wmvp';
		const n = (semanal ? ['common', 'dmvp'] : ['week', 'wmvp']).reduce((t, k) => t + (mapCount[`${k}|${map}`] || 0), 0);
		if (!n) return null;
		const c = el('span', 'cw-samemap', `+${n} ${semanal ? (n > 1 ? 'diárias' : 'diária') : (n > 1 ? 'semanais' : 'semanal')} aqui`);
		c.title = 'Você tem outra caçada ativa neste mapa: dá para fazer as duas no mesmo lugar';
		return c;
	};
	const otherLabel = n => (tab === 'board' ? `${n} já ativa${n > 1 ? 's' : ''} aqui` : `+${n} no quadro`);
	const otherTitle = tab === 'board'
		? 'Você já tem caçada(s) ativa(s) neste mapa: aceitar esta rende mais no mesmo lugar'
		: 'O Quadro do dia tem mais caçada(s) neste mapa';
	let section = '';
	let groupKey = '';
	let target = list;
	order.forEach(index => {
		const h = items[index];
		const activeWeekly = tab === 'active' && index >= 50 && index < 60;
		const delivered = tab === 'active' && secOf(index) === 'done';
		const sec = secOf(index);
		const gk = sec + '|' + h.map;
		if (sec !== section) { groupKey = ''; target = list; }
		if (gk !== groupKey) {
			groupKey = gk;
			target = list;
			if (mapCount[gk] > 1) {
				const grp = el('div', 'cw-mapgroup');
				const gh = el('div', 'cw-mapgroup-head');
				gh.title = mapName(h.map);
				gh.append(el('span', 'cw-mapgroup-name', `📍 ${mapLabel(h.map)}`), el('span', 'cw-mapgroup-n', `${mapCount[gk]} caçadas`));
				if (otherOn[h.map]) {
					const o = el('span', 'cw-samemap', otherLabel(otherOn[h.map]));
					o.title = otherTitle;
					gh.append(o);
				}
				const cross = crossChip(sec, h.map);
				if (cross) gh.append(cross);
				grp.append(gh);
				target = grp;
			}
		}
		if (sec !== section && heads) {
			const head = el('div', 'cw-section' + (sec === 'mvp' || sec === 'week' || sec === 'wmvp' || sec === 'dmvp' ? '' : ' common'));
			if (sec === 'wmvp') head.append(el('span', '', 'Semanais de MVP'), el('small', '', 'chefe final é um MVP · dá fragmentos'));
			else if (sec === 'dmvp') head.append(el('span', '', 'Diárias de MVP'), el('small', '', 'chefe final é um MVP · dão fragmento'));
			else if (sec === 'mvp') head.append(el('span', '', tab === 'week' ? 'Semanais de MVP' : 'Caçadas de MVP'),
				el('small', '', tab === 'week' ? 'chefe final é um MVP · dá fragmentos' : 'aparecem com chance · chefe final é um MVP · dão fragmento'));
			else if (sec === 'week') head.append(el('span', '', 'Semanais'), el('small', '', 'não ocupam vaga das diárias'));
			else if (sec === 'done') head.append(el('span', '', 'Entregues'), el('small', '', 'diárias de hoje e semanais desta semana'));
			else head.append(el('span', '', tab === 'week' ? 'Semanais' : tab === 'active' ? 'Diárias' : 'Caçadas'));
			list.append(head);
		}
		section = sec;
		if (target !== list && !target.isConnected) list.append(target);
		shown++;
		const card = el('button', 'cw-card');
		if (selected.tab === tab && selected.index === index) card.classList.add('selected');
		card._h = h;
		if (tab === 'week' || activeWeekly ? progView(h, true).ready : tab === 'active' && !delivered ? progView(h, false).ready : false) card.classList.add('ready');
		if (index >= split || h.boss?.kind === 'm') card.classList.add('mvp');
		if ((tab === 'week' && h.wstate === 4) || delivered) card.classList.add('done');
		// caçada de MVP: o próprio MVP animado no lugar do minimapa
		card.append(h.boss?.kind === 'm' ? mvpThumb(h.boss.mob) : minimap(h.map, 'cw-card-map'));
		if (bossList(h).length > 1) {
			const mx = el('span', 'cw-mvpx', `×${bossList(h).length}`);
			mx.title = bossLabel(h);
			card.append(mx);
		}
		const body = el('div', 'cw-card-body');
		body.append(el('div', 'cw-card-title', huntTitle(h)));
		const where = el('div', 'cw-card-where');
		where.title = mapName(h.map);
		const dif = diffBadge(h);
		if (dif) where.append(dif);
		const lv = levelText(h);
		if (lv) where.append(el('span', 'cw-lv', lv));
		const mapEl = el('span', 'cw-mapname', mapLabel(h.map));
		mapEl.dataset.map = h.map;   // tooltip de mapa (#375)
		where.append(mapEl);
		if (mapCount[gk] === 1 && otherOn[h.map]) {
			const o = el('span', 'cw-samemap', otherLabel(otherOn[h.map]));
			o.title = otherTitle;
			where.append(o);
		}
		const cross = mapCount[gk] === 1 && crossChip(sec, h.map);
		if (cross) where.append(cross);
		body.append(where);
		body.append(rewardChips(h));
		if (tab === 'active' && !delivered) {
			const row = el('div', 'cw-card-prog');
			row.append(bar(totalDone(h), totalGoal(h)), el('span', '', progView(h, activeWeekly).label));
			card._prog = { row, weekly: activeWeekly };
			body.append(row);
		}
		if (delivered) body.append(el('div', 'cw-card-prog', 'Entregue ✓'));
		if (tab === 'week' && h.wstate >= 1 && h.wstate <= 3) {
			const row = el('div', 'cw-card-prog');
			row.append(bar(totalDone(h), totalGoal(h)), el('span', '', progView(h, true).label));
			card._prog = { row, weekly: true };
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
		if (tab === 'board') {
			const mark = el('span', `cw-q${selectedBoard.has(index) ? ' on' : ''}`, selectedBoard.has(index) ? '✓' : '+');
			mark.title = selectedBoard.has(index) ? 'Tirar da seleção' : 'Selecionar para aceitar junto';
			mark.addEventListener('click', event => { event.stopPropagation(); selectedBoard.has(index) ? selectedBoard.delete(index) : selectedBoard.add(index); drawList(); });
			card.append(mark);
		}
		if (tab === 'week' || activeWeekly) {
			const st = el('span', 'cw-kind wk s' + (h.wstate || 0), h.boss ? (h.boss.kind === 'm' ? (bossList(h).length > 1 ? `${bossList(h).length} MVPs` : 'MVP') : 'Campeão') : 'Semanal');
			st.title = `${WSTATE[h.wstate || 0]}${h.boss ? ` · Chefe: ${bossLabel(h)}` : ''}`;
			card.insertBefore(st, kind);
		}
		if (h.noDeath) {
			const chal = el('span', 'cw-chal', '☠');
			chal.title = 'Desafio: sem morrer';
			card.insertBefore(chal, kind);
		}
		if (tab === 'active' && !delivered && alvo) {   // #834: membro escolhido: fila do grupo
			const k = `${alvo}:${index}`, gpos = gfila.ordem.indexOf(k);
			const q = el('span', `cw-q${gpos >= 0 ? ' on' : ''}`, gpos >= 0 ? `🤖${gpos + 1}` : '🤖');
			q.title = gpos >= 0 ? 'Na fila do grupo. Clique para tirar.' : 'Pôr na fila do grupo';
			q.addEventListener('click', event => { event.stopPropagation(); gfilaAsk(`gfila-set ${alvo} ${index} ${gpos >= 0 ? 0 : 1}`); });
			card.append(q);
		} else if (tab === 'active' && !delivered) {
			const pos = fila.slots.indexOf(index);
			const q = el('span', `cw-q${pos >= 0 ? ' on' : ''}`, pos >= 0 ? `🤖${pos + 1}` : '🤖');
			q.title = pos >= 0 ? `Na fila do bot (${pos + 1}º). Clique para tirar.` : 'Pôr na fila do bot';
			q.addEventListener('click', event => { event.stopPropagation(); filaAsk(`fila-set ${index} ${pos >= 0 ? 0 : 1}`); });
			card.append(q);
		}
		if (state.tp) {
			const go = el('span', 'cw-card-go', '➜');
			go.title = `Ir caçar em ${mapName(h.map)}${state.tpCost ? ` (${fmt(state.tpCost)}z)` : ''}`;
			go.addEventListener('click', event => { event.stopPropagation(); doWarp(tab, index, h); });
			card.append(go);
		}
		card.addEventListener('click', () => select(tab, index));
		target.append(card);
	});
	if (!shown) {
		const empty = el('div', 'cw-empty');
		empty.textContent = tab === 'board'
			? 'Você já aceitou todas as caçadas desta rodada. Um novo quadro chega em breve.'
			: tab === 'week' ? 'Sem caçadas semanais agora.'
			: ativasPrefs.filtro !== 'all' && listOf('active').some(Boolean) ? 'Nenhuma caçada ativa neste filtro.'
			: 'Nenhuma caçada ativa. Escolha uma no Quadro do dia.';
		list.append(empty);
	}
}

/** Aba da caçada do detalhe: na aba Grupo (#831) é a da caçada clicada (ativas, quadro ou semanal) do personagem escolhido. */
function abaDet() { return tab; }
const ABAS_GRUPO = ['board', 'week', 'active'];
const emGrupo = () => visaoGrupo && ABAS_GRUPO.includes(tab);
function selectedHunt() {
	const t = abaDet();
	if (selected.tab !== t || t === 'frag' || t === 'mvp' || t === 'grupo') return null;
	return listOf(t)[selected.index] || null;
}

function select(whichTab, index) {
	// aba Chefões: `index` é a chave do cartão ("m<mob>" MVP, "c<mob>" chefe)
	selected = whichTab === 'mvp' ? { tab: 'mvp', index: -1, key: index } : { tab: whichTab, index };
	if (whichTab === 'frag' || whichTab === 'mvp') {
		setSprite(whichTab === 'frag' ? (index > 0 ? index : 0) : bossOf(index)?.m?.mob || 0);
		drawList();
		drawDetail();
		return;
	}
	const h = selectedHunt();
	setSprite(defaultSprite(h));
	drawList();
	drawDetail();
}

// #707: redesenhar a mesma caçada (progresso de abate) mantém a rolagem do detalhe; outra caçada começa do topo.
let detailShown = '';
function drawDetail() {
	const body = $('.cw-detail-body'), h = selectedHunt();
	const key = h ? `${tab}:${selected.index}:${h.map}:${h.objectives.map(o => o.id).join(',')}` : '';
	const top = key && key === detailShown && body ? body.scrollTop : 0;
	drawDetailNow();
	detailShown = key;
	if (top && body) body.scrollTop = top;
}
function drawDetailNow() {
	setCardArt(0);
	$('.cw-detail-actions')?.classList.toggle('boss', tab === 'mvp');
	if (tab !== 'mvp') bossDetailSig = '';
	if (tab === 'frag') { drawFragDetail(); return; }
	if (emGrupo() && !selectedHunt()) { drawGrupoDetail(); return; }   // #831: sem caçada escolhida, as ações do grupo
	if (tab === 'mvp') { drawMvpDetail(); return; }
	const box = $('.cw-detail');
	const h = selectedHunt();
	box.classList.toggle('empty', !h);
	const body = $('.cw-detail-body');
	body.replaceChildren();
	body._hunt = h; body._sig = h ? detailSig(h) : '';   // #836: refreshDetailProgress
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
	// #836: mesmo mapa, mesma foto (recriar a imagem a cada redesenho fazia ela piscar)
	if (stageMap.firstElementChild?.dataset.map !== h.map) {
		const mm = minimap(h.map, 'cw-stage-minimap');
		mm.dataset.map = h.map;
		stageMap.replaceChildren(mm);
	}
	$('.cw-stage').classList.toggle('map-only', h.type === 2 && spriteMob === 0);
	if (spriteMob && h.boss && (spriteMob === bossMob(h) || bossList(h).some(b => b.mob === spriteMob))) $('.cw-stage-label').textContent = h.boss.kind === 'm' ? `MVP ${mobName(spriteMob)}` : `Campeão ${mobName(spriteMob)}`;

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
	// #1095: a diária só falha no mapa dela (a semanal ficou como estava, por decisão do usuário)
	if (h.noDeath) body.append(el('div', 'cw-warn', h.wstate === undefined
		? `☠ Desafio: se você morrer no mapa desta caçada${champBoss(h) ? ', ou lutando com o campeão dela em outro mapa' : ''}, ela falha e some. Morrer em outro lugar não conta. Em troca, a recompensa é maior.`
		: '☠ Desafio: se você morrer com esta caçada ativa, ela falha e some. Em troca, a recompensa é maior.'));

	// Objetivos (sem ordem: cada um conta em paralelo)
	body.append(el('div', 'cw-heading', h.objectives.length > 1 ? 'Objetivos (em qualquer ordem)' : 'Objetivo'));
	const objs = el('div', 'cw-objectives');
	for (const o of h.objectives) {
		const row = el('button', 'cw-obj');
		row._o = o;   // #836: refreshDetailProgress
		if (!o.map && o.id === spriteMob) row.classList.add('selected');
		const label = o.map ? `Qualquer monstro de ${h.map}` : `${mobName(o.id)}${o.level ? ` (Nv ${o.level})` : ''}`;
		row.append(el('span', 'cw-obj-name', label));
		const showProg = abaDet() === 'active' || (abaDet() === 'week' && h.wstate >= 1);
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

	// Épico 57: caçada de MVP não tem chefe no fim; a entrega dá Pedra(s) da Alma
	if (h.boss && !champBoss(h)) {
		const list = bossList(h);
		body.append(el('div', 'cw-heading', 'Recompensa: Pedra da Alma'));
		for (const b of list) {
			const row = el('button', 'cw-obj boss');
			if (b.mob === spriteMob) row.classList.add('selected');
			row.append(el('span', 'cw-obj-name', `MVP ${mobName(b.mob)}`), el('span', 'cw-obj-count', `${b.frags} pedra${b.frags > 1 ? 's' : ''}`));
			row.addEventListener('click', () => { setSprite(b.mob); drawDetail(); });
			mobTip(row, b.mob);
			body.append(row);
		}
		loadMobs(list.map(b => b.mob));
		const statMob = list.some(b => b.mob === spriteMob) ? spriteMob : list[0]?.mob;
		if (statMob) body.append(bossStats(statMob, 'm'));
		const need = week.need || 5;
		body.append(el('div', 'cw-note', `Ao completar os abates, entregue: cada pedra invoca 1 MVP quando você quiser (aba Fragmentos ou Arena de MVPs), em qualquer mapa fora de cidade. Cada MVP invocado e derrotado dá 1 fragmento (${need} = 1 card). As pedras são da conta.`));
	}
	// Chefe final: campeão (versão forte do monstro mais forte)
	if (champBoss(h)) {
		const list = bossList(h);
		const multi = list.length > 1;
		body.append(el('div', 'cw-heading', multi ? `Chefe final: ${list.length} MVPs juntos` : 'Chefe final'));
		const bm = bossMob(h);
		const bst = abaDet() === 'week' || (abaDet() === 'active' && selected.index >= 50 && selected.index < 60)
			? (h.wstate >= 3 ? 3 : h.wstate === 2 ? 2 : 0) : (h.astate || 0);
		const rows = multi ? list.map((b, k) => ({ mob: b.mob, dead: bst === 3 || ((h.bmask || 0) & (1 << k)) }))
			: [{ mob: bm, dead: bst === 3 }];
		for (const r of rows) {
			const bossRow = el('button', 'cw-obj boss' + (r.dead ? ' dead' : ''));
			if (r.mob && r.mob === spriteMob) bossRow.classList.add('selected');
			bossRow.append(el('span', 'cw-obj-name', h.boss.kind === 'm' ? `MVP ${mobName(r.mob)}` : `Campeão ${r.mob ? mobName(r.mob) : ''}`.trim()),
				el('span', 'cw-obj-count', r.dead ? 'derrotado' : bst === 2 ? 'no mapa' : 'depois dos abates'));
			if (r.mob) {
				bossRow.addEventListener('click', () => { setSprite(r.mob); drawDetail(); });
				mobTip(bossRow, r.mob);
			}
			body.append(bossRow);
		}
		loadMobs(rows.map(r => r.mob));  // ficha no tooltip de cada MVP
		const statMob = rows.some(r => r.mob === spriteMob) ? spriteMob : bm;
		if (statMob) body.append(bossStats(statMob, h.boss.kind === 'm' ? 'm' : 'c'));
		const need = week.need || 5;
		body.append(el('div', 'cw-note', multi
			? `Ao completar os abates, invoque os ${list.length} MVPs juntos no mapa ${h.map} e derrote todos (cada um tem menos HP que o normal). Recompensa extra: ${list.map(b => `${b.frags} fragmento(s) de ${mobName(b.mob)}`).join(', ')} (${need} = 1 card). Se sair do mapa, invoque de novo: voltam só os que faltam.`
			: h.boss.kind === 'm'
				? `Ao completar os abates, invoque o MVP no mapa ${h.map} e derrote-o. Recompensa extra: ${h.boss.frags} fragmento(s) de ${mobName(h.boss.mob)} (${need} = 1 card).`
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
	if (selected.tab === 'week' || (selected.tab === 'active' && selected.index >= 50 && selected.index < 60)) {
		const i = selected.tab === 'week' ? selected.index : selected.index - 50;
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
			if (weekMvpReady(h)) {
				actions.append(button2('Entregar', 'cw-btn primary glow', () => wsend('wclaim', i, 'Semanal entregue! Pedra(s) da Alma recebida(s).')));
			} else if (needsBoss(h) || (h.wstate === 2 && champBoss(h))) {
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
	} else if (selected.index >= 60) {
		const done = button2('Entregue ✓', 'cw-btn', null);
		done.disabled = true;
		actions.append(done);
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
// #711: sprite do detalhe e miniaturas pelo MobSprite (o do Favoritos/Atlas): mais barato que o Entity (buffer 200x200 +
// redução) e ajusta o monstro ao quadro. Continuam animando a 20 quadros/s com a janela aberta (spriteDue).
let spriteData = null;    // { mob, box } do monstro do detalhe
function setSprite(id) {
	spriteMob = id || 0;
	spriteData = null;
	const canvas = $('.cw-sprite');
	canvas?.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
	if (!spriteMob) return;
	const want = spriteMob;
	loadMob(want).then(mob => { if (mob && spriteMob === want) spriteData = { mob, box: bounds(mob, 0) }; }).catch(() => {});
}
/** Monstro que o detalhe mostra ao abrir: o MVP (se for o chefe), senão o 1º alvo. */
function defaultSprite(h) {
	if (!h) return 0;
	if (h.boss?.kind === 'm') return h.boss.mob;
	return h.type !== 2 ? h.objectives[0].id : 0;
}

// Miniaturas animadas (cartões de caçada de MVP): MobSprite direto no canvas do cartão (#711).
let thumbs = [];          // [{ canvas, mob, box }]
// #470: sprites de cartão, rastreador e detalhe a no máximo ~20 quadros por segundo. Eram desenhados a cada quadro do
// jogo (120 por segundo num monitor de 120 Hz) para uma animação que troca de quadro a cada 50-200 ms.
const SPRITE_MS = 50;
const spriteDue = (() => { const last = new Map(); return key => { const now = performance.now(); if (now - (last.get(key) || 0) < SPRITE_MS) return false; last.set(key, now); return true; }; })();
function mvpThumb(mob) {
	const canvas = el('canvas', 'cw-card-map cw-thumb');
	canvas.dataset.mob = mob;   // tooltip de monstro (#371)
	canvas.width = 104;   // 2x o tamanho na tela (52px), mais nítido
	canvas.height = 104;
	const t = { canvas, mob: null, box: null };
	thumbs.push(t);
	loadMob(mob).then(data => { if (data) { t.mob = data; t.box = bounds(data, 0); } }).catch(() => {});
	canvas.title = mobName(mob);
	return canvas;
}
function renderThumbs() {
	if (!thumbs.length) return;
	thumbs = thumbs.filter(t => t.canvas.isConnected);
	const now = Date.now();
	for (const t of thumbs) if (t.mob) drawMob(t.canvas, t.mob, { box: t.box, time: now });
}

function renderSprite() {
	if (!CacadasWindow.__active || !spriteDue('cw')) return;
	renderThumbs();
	if (tab === 'mvp') animateBossSprites();
	if (!spriteMob || !spriteData) return;
	const canvas = $('.cw-sprite');
	if (canvas) drawMob(canvas, spriteData.mob, { box: spriteData.box, time: Date.now() });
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
		// Ainda sem estado nenhum (#947): tenta de novo em 4 s, 3 vezes; depois o rastreador diz e deixa clicar.
		if (!state.day && token === statusSeq) {
			clearTimeout(statusLater);
			if (++statusFails <= 3) statusLater = setTimeout(() => refresh({ quiet: true }), 4000);
			else { statusErr = true; CacadasTracker.update?.(true); }
		}
		return;
	}
	statusFails = 0;
	if (statusErr) { statusErr = false; }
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

async function doAcceptMany() {
	const ids = [...selectedBoard].filter(i => state.board[i]);
	if (!ids.length) return;
	message('Aceitando caçadas...');
	if (await send(`accept-many ${ids.join(',')}`)) {
		const accepted = ids.filter(i => !state.board[i]).length;
		selectedBoard.clear();
		tab = 'active';
		selected = { tab, index: state.active.findIndex(Boolean) };
		draw();
		message(`${accepted} caçada(s) aceita(s).${accepted < ids.length ? ' As demais não tinham vaga ou não cumpriam os requisitos.' : ''}`, 'ok');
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
	let asked = false;   // #1193: o pedido já voltou (com ou sem dado): não fica em "Lendo os dados..." para sempre
	const fill = () => {
		if (tipFor !== target) return;
		const m = mobCache.get(mobKey(id));
		const lvl = m ? ` · Nv ${m.lv}` : '';
		tip.replaceChildren(el('div', 'cw-mobtip-title', `${mobName(id)}${lvl}`),
			m ? mobStatsGrid(m) : el('div', 'cw-note', asked ? 'Sem dados deste monstro agora.' : 'Lendo os dados...'));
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
	if (!mobCache.has(mobKey(id))) loadMobs([id]).catch(() => {}).then(() => { asked = true; fill(); });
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
		if (op === 'wclaim' || op === 'wabandon') refreshFila();
	} catch (error) { message(error.message, 'error'); }
}

// ---- Fragmentos de MVP (por conta) ----
// ---------------------------------------------------------------------------
// Aba Fragmentos (épico 57, #859): cartões com a ilustração da carta (CartaTile), fragmentos e Pedras da Alma da conta.
// Desempenho: a grade é montada uma vez e guardada; filtro, busca e ordem só mostram/escondem e reordenam o que mudou;
// fragmento ou pedra nova muda só aquele cartão (refreshFragTiles).
// ---------------------------------------------------------------------------
const fragPrefs = Preferences.get('CacadasFragmentos', { show: 'frag', ord: 'near' }, 1.0);
let fragQuery = '';
let fragUi = null;   // { top, grid, io, tiles: Map(mob -> tile), order }
const fragCollator = new Intl.Collator('pt-BR');
const fragNorm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const fragHay = new Map();   // mob -> texto da busca (nome, carta, mapas), feito uma vez
function stonesOf(mob) { return week.stones.get(mob) || 0; }
/** MVPs da aba: todos os com carta (lista da aba Chefões) e quem tem fragmento ou pedra. */
function fragEntries() {
	const mobs = new Set([...week.frags.map(f => f.mob), ...week.stones.keys()]);
	for (const m of mvpData.list) if (m.card) mobs.add(m.mob);
	const out = [];
	for (const mob of mobs) {
		const card = mvpCard(mob), n = fragsOf(mob), p = stonesOf(mob);
		if (!card && !n && !p) continue;
		out.push({ mob, n, p, card, lv: mvpData.byMob.get(mob)?.lv || 0 });
	}
	return out;
}
function fragShown(e, q) {
	const show = fragPrefs.show;
	if (show === 'frag' ? e.n <= 0 : show === 'stone' ? e.p <= 0 : show === 'ready' ? e.n < week.need : !e.card) return false;
	if (!q) return true;
	if (!fragHay.has(e.mob)) {
		const m = mvpData.byMob.get(e.mob);
		fragHay.set(e.mob, fragNorm(`${mobName(e.mob)} ${e.card ? DB.getItemInfo(e.card)?.identifiedDisplayName || '' : ''} ${(m?.maps || []).map(x => `${x.map} ${mapName(x.map)}`).join(' ')}`));
	}
	return fragHay.get(e.mob).includes(q);
}
function fragSort(list) {
	const need = week.need || 5, o = fragPrefs.ord;
	return list.sort(o === 'stone' ? (a, b) => b.p - a.p || b.n - a.n || a.lv - b.lv
		: o === 'lv' ? (a, b) => a.lv - b.lv || a.mob - b.mob
			: o === 'name' ? (a, b) => fragCollator.compare(mobName(a.mob), mobName(b.mob))
				: (a, b) => Math.min(b.n, need) / need - Math.min(a.n, need) / need || b.p - a.p || a.lv - b.lv);
}
function fragTileState(e) {
	const need = week.need || 5;
	return {
		state: e.n >= need ? 'ready' : e.n > 0 ? 'part' : 'zero',
		selected: selected.tab === 'frag' && selected.index === e.mob,
		corner: e.p > 0 ? String(e.p) : '',
		progress: Math.min(1, e.n / need),
		count: e.n >= need ? `✓ ${e.n} de ${need}: trocar` : `${e.n} de ${need}`,
		star: isFav(e.mob),
	};
}
function buildFragUi(list) {
	const top = el('div', 'cw-fr-top');
	const filters = el('div', 'cw-fr-filters');
	const q = el('input');
	q.placeholder = 'Buscar MVP, carta ou mapa...';
	q.value = fragQuery;
	let timer = 0;
	q.addEventListener('input', e => { const v = e.target.value; clearTimeout(timer); timer = setTimeout(() => { fragQuery = v; refreshFragTiles(); }, 150); });
	q.addEventListener('keydown', e => e.stopPropagation());
	const seg = el('div', 'ui-seg');
	for (const [v, label] of [['frag', 'Com fragmentos'], ['stone', 'Com pedras'], ['ready', 'Prontos'], ['all', 'Todos com carta']]) {
		const b = el('button', fragPrefs.show === v ? 'on' : '', label);
		b.dataset.v = v;
		b.addEventListener('click', () => {
			fragPrefs.show = v; fragPrefs.save?.();
			for (const x of seg.children) x.classList.toggle('on', x === b);
			refreshFragTiles();
		});
		seg.append(b);
	}
	const ordWrap = el('span', 'ui-select'), ord = el('select');
	for (const [v, label] of [['near', 'Mais perto da carta'], ['stone', 'Mais pedras'], ['lv', 'Nível'], ['name', 'Nome']]) ord.append(new Option(label, v));
	ord.value = fragPrefs.ord;
	ord.addEventListener('change', () => { fragPrefs.ord = ord.value; fragPrefs.save?.(); refreshFragTiles(); });
	ord.addEventListener('keydown', e => e.stopPropagation());
	ordWrap.append(ord);
	filters.append(UiTheme.search(q), seg, ordWrap);
	const sum = el('div', 'cw-fr-sum');
	const stat = (label, cls) => { const d = el('div', 'ui-stat'), b = el('b', cls, '0'); d.append(el('span', '', label), b); sum.append(d); return b; };
	const sStone = stat('Pedras da Alma', 'gold'), sFrag = stat('Fragmentos', ''), sReady = stat('Prontos para trocar', 'ok');
	const go = el('div', 'cw-fr-go'), goBtn = el('button', 'ui-btn pri', '⬢ Ir para a Arena');
	goBtn.title = 'Leva você (e o grupo) para a Arena de MVPs, no centro do quadrado de invocação. Lá aparece o widget de invocação.';
	goBtn.addEventListener('click', goArena);
	go.append(goBtn, el('small', '', 'cell_game · invoque lá com o widget'));
	sum.append(go);
	top.append(filters, sum);
	const grid = el('div', 'cw-fr-grid');
	fragUi = { top, grid, io: null, tiles: new Map(), order: '', sStone, sFrag, sReady, list };
	fragUi.io = lazyArt(list);
	return fragUi;
}
function drawFragList(list) {
	if (!mvpData.loaded) loadMvps();
	if (!fragUi || fragUi.list !== list) buildFragUi(list);
	list.append(fragUi.top, fragUi.grid);
	refreshFragTiles();
}
/** Cria os cartões que faltam, atualiza os que mudaram, mostra/esconde pelo filtro e corrige a ordem só se mudou. */
function refreshFragTiles() {
	if (!fragUi || tab !== 'frag') return;
	const entries = fragEntries(), q = fragNorm(fragQuery.trim());
	const set = (b, v) => { if (b.textContent !== String(v)) b.textContent = v; };
	set(fragUi.sStone, entries.reduce((n, e) => n + e.p, 0));
	set(fragUi.sFrag, entries.reduce((n, e) => n + e.n, 0));
	set(fragUi.sReady, entries.filter(e => e.n >= week.need).length);
	const grid = fragUi.grid;
	for (const e of entries) {
		let t = fragUi.tiles.get(e.mob);
		if (!t) {
			t = createCartaTile({ tier: 'MVP', name: mobName(e.mob), art: () => (e.card ? cardArt(e.card) : null), io: fragUi.io,
				onClick: () => select('frag', e.mob), title: `Nv ${e.lv}` });
			t.node.addEventListener('contextmenu', ev => { ev.preventDefault(); if (e.card) showItemInfo(e.card, ev); });
			fragUi.tiles.set(e.mob, t);
		}
		t.set(fragTileState(e));
		const vis = fragShown(e, q);
		if (t.node.hidden === vis) t.node.hidden = !vis;
	}
	const sorted = fragSort(entries.slice());
	const sig = sorted.map(e => e.mob).join(',');
	if (sig !== fragUi.order) {
		fragUi.order = sig;
		let prev = null;
		for (const e of sorted) {
			const n = fragUi.tiles.get(e.mob).node;
			const want = prev ? prev.nextSibling : grid.firstChild;
			if (want !== n) grid.insertBefore(n, want);
			prev = n;
		}
	}
	const shown = sorted.some(e => !fragUi.tiles.get(e.mob).node.hidden);
	let empty = grid.querySelector('.cw-fr-empty');
	if (!shown && !empty) {
		empty = el('div', 'ui-empty cw-fr-empty', !mvpData.loaded ? 'Lendo os MVPs...'
			: fragPrefs.show === 'stone' ? 'Nenhuma Pedra da Alma ainda. Entregue caçadas de MVP para ganhar pedras.'
				: fragPrefs.show === 'frag' ? `Nenhum fragmento ainda. Invoque um MVP com a Pedra da Alma e derrote-o: cada um dá 1 fragmento (${week.need} = 1 card).`
					: 'Nenhum MVP com esse filtro.');
		grid.append(empty);
	} else if (shown && empty) empty.remove();
}
/** Pedras e fragmentos chegaram (widget da Arena, aviso do servidor ou pedido "stones"): atualiza no lugar. */
function applyStones(d) {
	week.stones = new Map([...d.stones].filter(([, s]) => s.p > 0).map(([mob, s]) => [mob, s.p]));
	const fr = new Map(week.frags.map(f => [f.mob, f.n]));
	for (const [mob, s] of d.stones) fr.set(mob, s.f);
	week.frags = [...fr].filter(([, n]) => n > 0).map(([mob, n]) => ({ mob, n }));
	if (!CacadasWindow.__active) return;
	refreshFragTiles();
	if (tab === 'frag') drawDetail();
	CacadasTracker.update();
}
globalThis.__cacadasStones = applyStones;
// ---- #868: aviso no topo ao ganhar Pedra da Alma (Central de notificações), com o sprite do MVP animado ----
// O sprite anima a 10 quadros/s só enquanto o cartão está na tela (para sozinho quando ele sai) e não pesa no Renderer.
let stoneRefresh = 0;
const PEDRA_CSS = `.cpa-tx{display:flex;flex-direction:column;min-width:0}
.cpa-tx b{color:var(--ui-gold)}
.cpa-tx .tot{color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 2px)}
.nc-t .ic canvas.cpa-sp{width:56px;height:56px;image-rendering:pixelated}`;
function avisoPedra(mob, n, total) {
	if (!(mob > 0)) return;
	const cv = el('canvas', 'cpa-sp');
	cv.width = 56; cv.height = 56;
	const t0 = performance.now();
	loadMob(mob).then(m => {
		if (!m) return;
		const box = bounds(m, 0, [0]);
		let seen = false, last = 0;
		const step = now => {
			if (cv.isConnected) seen = true;
			else if (seen || now - t0 > 60000) return;   // o cartão saiu (ou nunca entrou): para
			if (now - last >= 100) { last = now; drawMob(cv, m, { time: now - t0, box }); }
			requestAnimationFrame(step);
		};
		drawMob(cv, m, { time: 0, box });
		requestAnimationFrame(step);
	});
	Notify.addStyle(PEDRA_CSS);
	const body = el('div', 'cpa-tx');
	body.append(el('b', '', `Pedra da Alma de ${mobName(mob)}${n > 1 ? ` ×${n}` : ''}`),
		el('span', 'tot', total > 0 ? `Você tem ${total} · invoque na aba Fragmentos ou na Arena` : 'Invoque na aba Fragmentos ou na Arena'));
	Notify.aviso({ icon: cv, cls: 'fav', body, secs: 7, click: () => CacadasWindow.openFrag(mob) });
}
async function refreshStones() {
	if (!rawAsk) return;
	if (quandoAssentar('stones', refreshStones)) return;   // #906
	try {
		const p = String(await rawAsk(CMD, 'stones', 8000)).split('|');
		if (p[0] !== 'ok') return;
		const stones = new Map();
		for (const t of (p[5] || '').split(',').filter(Boolean)) { const [mob, pd, f] = t.split(':').map(Number); if (mob) stones.set(mob, { p: pd || 0, f: f || 0 }); }
		applyStones({ stones });
	} catch { /* o próximo aviso refaz */ }
}
async function goArena() {
	if (!rawAsk) { message('Servidor indisponível.', 'error'); return; }
	try {
		const p = String(await rawAsk(CMD, 'arena', 8000)).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Não foi possível ir para a Arena.');
		UiTheme.winToast(CacadasWindow, 'Indo para a Arena de MVPs...', 'ok');
	} catch (error) { UiTheme.winToast(CacadasWindow, error.message, 'bad'); }
}
async function summonHere(mob, n) {
	if (!rawAsk) return;
	try {
		const p = String(await rawAsk(CMD, `summon ${mob}:${n}`, 8000)).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Não foi possível invocar.');
		const stones = new Map();
		for (const t of (p[5] || '').split(',').filter(Boolean)) { const [m2, pd, f] = t.split(':').map(Number); if (m2) stones.set(m2, { p: pd || 0, f: f || 0 }); }
		applyStones({ stones });
		CacadasArena.serverEvent(['summon']);
		UiTheme.winToast(CacadasWindow, n > 1 ? `${n} ${mobName(mob)} apareceram!` : `${mobName(mob)} apareceu!`, 'ok');
	} catch (error) { UiTheme.winToast(CacadasWindow, error.message, 'bad'); }
}
function drawFragDetail() {
	const box = $('.cw-detail');
	const mob = selected.tab === 'frag' ? selected.index : 0;
	const e = mob > 0 ? fragEntries().find(x => x.mob === mob) : null;
	box.classList.toggle('empty', !e);
	const body = $('.cw-detail-body');
	const keep = body._fragMob === mob ? body.scrollTop : 0;
	body._fragMob = mob;
	body.replaceChildren();
	const actions = $('.cw-detail-actions');
	actions.replaceChildren();
	$('.cw-stage-map').replaceChildren();
	$('.cw-stage').classList.remove('map-only');
	hideMobTip();
	if (!e) { $('.cw-stage-label').textContent = mvpData.loaded ? 'Escolha um MVP na grade.' : 'Lendo os MVPs...'; setSprite(0); return; }
	const need = week.need || 5;
	const m = mvpData.byMob.get(mob);
	$('.cw-stage-label').textContent = `MVP ${mobName(mob)}${e.lv ? ` · Nv ${e.lv}` : ''}`;
	setCardArt(e.card);
	{
		const t = el('div', 'cw-detail-title');
		t.append(starButton(mob), document.createTextNode(mobName(mob)));
		body.append(t);
	}
	body.append(el('div', 'cw-detail-where', m?.maps.length ? `Nasce em ${m.maps.length} mapa(s)` : 'Só invocado'));
	// Coleção da conta: fragmentos, pedras e invocar
	body.append(el('div', 'cw-heading', 'Coleção da conta'));
	const own = el('div', 'cw-fr-own');
	const r1 = el('div', 'row'), pb = el('div', 'ui-progress' + (e.n >= need ? ' ok' : ''));
	pb.style.setProperty('--v', `${Math.min(100, e.n / need * 100)}%`);
	pb.append(el('i'));
	r1.append(el('span', 'lab', 'Fragmentos'), pb, el('span', 'val', `${e.n}/${need}`));
	const r2 = el('div', 'row');
	r2.append(el('span', 'lab', 'Pedras da Alma'), el('small', '', 'cada uma invoca 1; matar dá 1 fragmento'), el('span', 'val gold', String(e.p)));
	const acts = el('div', 'acts');
	const num = el('span', 'ui-num'), mi = el('button', '', '−'), out = el('output', '', e.p ? '1' : '0'), pl = el('button', '', '+');
	num.append(mi, out, pl);
	const setQ = v => { out.textContent = String(Math.max(e.p ? 1 : 0, Math.min(e.p, v | 0))); };
	mi.addEventListener('click', () => setQ(+out.textContent - 1));
	pl.addEventListener('click', () => setQ(+out.textContent + 1));
	const inv = el('button', 'ui-btn pri sm', 'Invocar aqui');
	inv.disabled = !e.p;
	inv.title = 'Nasce em volta de quem você controla, em qualquer mapa fora de cidade, PvP, GvG e Battleground. Na Arena, espalhado pelo quadrado.';
	inv.addEventListener('click', () => summonHere(mob, +out.textContent || 1));
	const ga = el('button', 'ui-btn sm', 'Ir para a Arena');
	ga.addEventListener('click', goArena);
	acts.append(num, inv, ga);
	own.append(r1, r2, acts, el('small', '', 'Guardados na conta: valem para todos os seus personagens e para o grupo.'));
	body.append(own);
	if (m) {
		const mapSel = m.maps.find(x => x.map === mvpMapSel.get(m.mob)) || m.maps[0] || null;
		mvpBlocks(m, body, mapSel, MVP_PLACE.get(m.mob));
	} else if (e.card) {
		body.append(el('div', 'cw-heading', 'Carta'), cardLine(e.card));
	}
	if (keep) body.scrollTop = keep;
	const see = el('button', 'cw-btn go', 'Ver na aba Chefões');
	see.addEventListener('click', () => openMvp(mob));
	const trade = button2(e.n >= need ? 'Trocar pelo card' : `Faltam ${need - e.n}`, 'cw-btn primary' + (e.n >= need ? ' glow' : ''), async () => {
		try {
			parseWeek(await ask(CMD, `fragtrade ${mob}`, 8000));
			UiTheme.winToast(CacadasWindow, 'Card recebido!', 'ok');
		} catch (error) { UiTheme.winToast(CacadasWindow, error.message, 'bad'); }
	});
	trade.disabled = e.n < need;
	actions.append(see, trade);
}

// ---------------------------------------------------------------------------
// Carta do MVP: ícone (tooltip + clique direito) e ilustração no palco
// ---------------------------------------------------------------------------
function cardIcon(id, className = 'cw-frag-card') {
	const box = el('span', className + (id ? '' : ' none'));
	if (!id) { box.title = 'Este MVP não tem carta'; return box; }
	box.append(itemIconImg(id, 'cw-frag-card-img'));
	ItemTooltip.attach(box, id);
	box.addEventListener('contextmenu', event => { ItemTooltip.hide(); showItemInfo(id, event); });
	return box;
}
function cardLine(id) {
	const line = el('div', 'cw-card-line');
	line.append(cardIcon(id), el('span', '', DB.getItemInfo(id)?.identifiedDisplayName || `Item #${id}`),
		el('small', '', 'passe o mouse: efeito · clique direito: descrição'));
	return line;
}
let cardArtId = 0;
function setCardArt(id) {
	cardArtId = id || 0;
	const img = $('.cw-card-art');
	const stage = $('.cw-stage');
	if (!img || !stage) return;
	stage.classList.toggle('card', !!id);
	img.removeAttribute('src');
	img.oncontextmenu = id ? event => showItemInfo(id, event) : null;
	if (!id) return;
	cardArt(id).then(url => { if (cardArtId === id && url) img.src = url; });
}

// ---------------------------------------------------------------------------
// Aba MVPs: todos os MVPs, onde nascem, ficha, drops, carta e teleporte
// ---------------------------------------------------------------------------
let mvpData = { loaded: false, need: 5, tp: false, cost: 0, list: [], byMob: new Map() };
let mvpLoading = null;
let mvpQuery = '';
/**
 * Pedido automático da aba Chefões (#422): logo depois de entrar no jogo (mapa carregando) a resposta pode se perder e a
 * janela ficava os 15 s esperando. Espera menos, tenta de novo uma vez sozinha e só mostra o erro se a 2ª também falhar.
 */
async function askRetry(command, text, timeout) {
	try {
		return await ask(command, text, timeout);
	} catch (error) {
		if (!/no answer/.test(String(error?.message))) throw error;
		await new Promise(resolve => setTimeout(resolve, 1000));
		try {
			return await ask(command, text, timeout * 2);
		} catch (again) {
			throw /no answer/.test(String(again?.message)) ? Error('O servidor não respondeu a tempo. Use ⟳ para tentar de novo.') : again;
		}
	}
}
const mvpMapSel = new Map();   // mob -> mapa escolhido no detalhe
function loadMvps() {
	if (mvpData.loaded || mvpLoading || !ask) return mvpLoading || Promise.resolve();
	mvpLoading = askRetry(CMD, 'mvps', 7000).then(text => {
		const p = String(text).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida do servidor.');
		const list = (p[4] || '').split('~').filter(Boolean).map(t => {
			const [mob, lv, card, sp = '', nm = ''] = t.split(':');
			if (nm) serverMobNames.set(+mob, nm);
			const maps = sp.split(';').filter(Boolean).map(x => { const [map, qty] = x.split('='); return { map, qty: +qty || 1 }; });
			return { mob: +mob, lv: +lv, card: +card, maps };
		}).sort((a, b) => (b.maps.length > 0) - (a.maps.length > 0) || a.lv - b.lv || mobName(a.mob).localeCompare(mobName(b.mob)));
		mvpData = { loaded: true, need: +p[1] || 5, tp: p[2] === '1', cost: +p[3] || 0, list, byMob: new Map(list.map(m => [m.mob, m])) };
		if (CacadasWindow.__active) {
			draw();
		}
	}).catch(error => { if (tab === 'mvp') message(error.message, 'error'); })
		.finally(() => { mvpLoading = null; });
	return mvpLoading;
}
// Respawn (npc/cacadas_mvp.txt): estado de cada spawn de MVP, relógio do servidor.
let mvpState = { at: 0, offset: 0, rows: [] };   // offset = agora do servidor - agora local (s)
let mvpStateLoading = null;
function loadMvpState(force = false) {
	if (!ask || mvpStateLoading) return mvpStateLoading || Promise.resolve();
	if (!force && Date.now() - mvpState.at < 20000) return Promise.resolve();
	mvpStateLoading = askRetry(CMD, 'mvpstate', 6000).then(text => {
		const p = String(text).split('|');
		if (p[0] !== 'ok') return;
		const rows = (p[2] || '').split('~').filter(Boolean).map(t => {
			const f = t.split(':');
			return { i: +f[0], mob: +f[1], map: f[2], st: +f[3], next: +f[4], death: +f[5], kills: +f[6], killer: f[7] || '', born: +f[8], dmin: +f[9] || 0, dmax: +f[10] || 0 };
		});
		mvpState = { at: Date.now(), offset: (+p[1] || 0) - Date.now() / 1000, rows };
		WorldData.emit('mvp');
		if (CacadasWindow.__active && tab === 'mvp') { drawList(); drawDetail(); }
		CacadasMvpTracker.update();
	}).catch(() => {}).finally(() => { mvpStateLoading = null; });
	return mvpStateLoading;
}
function serverNow() { return Date.now() / 1000 + mvpState.offset; }
function dur(sec) {
	sec = Math.max(0, Math.round(sec));
	if (sec < 60) return `${sec} s`;
	const m = Math.floor(sec / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
	if (d) return `${d}d ${h % 24}h`;
	if (h) return `${h}h ${String(m % 60).padStart(2, '0')}min`;
	return `${m} min`;
}
function spawnsOf(mob, map) {
	const ab = AB_MOBS.get(mob);   // por abates: o estado vem do @abatesui (contagem, espera e chefe vivo)
	if (ab) {
		const d = abData.maps.get(ab);
		if (!d || (map && map !== ab)) return [];
		const old = mvpState.rows.find(r => r.mob === mob && r.map === ab);
		return [{ i: old?.i ?? -1, mob, map: ab, st: d.b ? (d.b[0] === mob ? 1 : 4) : 5, next: d.f, death: old ? old.death : d.u, kills: old ? old.kills : d.z, killer: old?.killer || '', born: old?.born || 0, dmin: 0, dmax: 0, ab: d }];
	}
	return mvpState.rows.filter(r => r.mob === mob && (!map || r.map === map));
}
/** Tempo total de respawn (#1591): "a cada 60 min"; '' se não há. */
function respawnTotal(rows) {
	const ab = rows.find(r => r.ab);
	if (ab) return abTotal(ab.ab);
	const l = rows.filter(r => r.dmax > 0);
	return l.length ? `a cada ${durFaixa(Math.min(...l.map(r => r.dmin)), Math.max(...l.map(r => r.dmax)))}` : '';
}
function chefeTotal(maps) {
	const l = maps.filter(x => x.dmax > 0);
	return l.length ? `a cada ${durFaixa(Math.min(...l.map(x => x.dmin)), Math.max(...l.map(x => x.dmax)))}` : '';
}
/** Resumo de um conjunto de spawns: {cls, text}. */
function respawnBadge(rows) {
	if (!rows.length) return null;
	const alive = rows.filter(r => r.st === 1).length;
	if (alive) return { cls: 'alive', text: rows.length > 1 ? `Vivo ${alive}/${rows.length}` : 'Vivo' };
	const waiting = rows.filter(r => r.st === 0), other = rows.find(r => r.st === 4), kills = rows.find(r => r.st === 5);
	// um só vivo por grupo (lhz_dun03, lhz_dun04, lhz_dun_n): quem está no lugar dele
	if (!waiting.length && other) return { cls: 'dead', text: `Vivo: ${mobName(other.ab?.b?.[0] || mvpState.rows.find(r => r.map === other.map && r.st === 1)?.mob || 0)}` };
	if (!waiting.length && kills) return kills.ab ? abState(kills.ab) : { cls: 'dead', text: `${fmt(kills.next)} abates` };
	if (!waiting.length) return { cls: 'off', text: 'Desligado' };
	const left = Math.min(...waiting.map(r => r.next)) - serverNow();
	return left <= 15 ? { cls: 'soon', text: 'Nascendo...' } : { cls: 'dead', text: `Nasce em ${dur(left)}` };
}
function respawnInfo(rows) {
	const box = el('div', 'cw-respawn');
	if (!rows.length) { box.append(el('div', 'cw-note', mvpState.at ? 'Este spawn não é controlado pelo mod.' : 'Lendo o respawn...')); return box; }
	const now = serverNow();
	for (const r of rows) {
		const line = el('div', 'cw-respawn-row');
		const b = respawnBadge([r]);
		line.append(el('span', 'cw-rs ' + b.cls, b.text));
		const info = [];
		if (r.st === 1 && r.born) info.push(`nasceu há ${dur(now - r.born)}`);
		if (r.death) info.push(`última morte há ${dur(now - r.death)}${r.killer ? ` (por ${r.killer})` : ''}`);
		const total = respawnTotal([r]);
		if (total) info.push(r.ab ? total : `renasce ${durFaixa(r.dmin, r.dmax)} depois de morto`);
		info.push(`${fmt(r.kills)} abate(s)`);
		line.append(el('span', 'cw-respawn-txt', info.join(' · ')));
		box.append(line);
	}
	return box;
}
// ---- Favoritos (por conta do jogo neste PC), aviso e rastreador ----
const mvpPrefs = Preferences.get('CacadasMvp', { fav: [], notify: 'all', trackHidden: false, collapsed: false, x: 12, y: 430, h: 0, hr: 0 }, 1.0);
if (!Array.isArray(mvpPrefs.fav)) mvpPrefs.fav = [];
function isFav(mob) { return mvpPrefs.fav.includes(mob); }
function toggleFav(mob) {
	if (isFav(mob) && mvpPrefs.fav.length === 1) saveMtPosition();
	mvpPrefs.fav = isFav(mob) ? mvpPrefs.fav.filter(x => x !== mob) : [...mvpPrefs.fav, mob];
	mvpPrefs.save?.();
	CacadasMvpTracker.update();
	if (CacadasWindow.__active && tab === 'mvp') { drawList(); drawDetail(); }
}
function starButton(mob) {
	const b = el('span', 'cw-star' + (isFav(mob) ? ' on' : ''), isFav(mob) ? '★' : '☆');
	b.title = isFav(mob) ? 'Tirar dos favoritos' : 'Favoritar: fica no topo e no rastreador de favoritos';
	b.addEventListener('click', event => { event.stopPropagation(); toggleFav(mob); });
	return b;
}
/** Abre a janela na aba MVPs, no MVP pedido (clique no rastreador). */
CacadasWindow.openMvp = function (mob) {
	this.open();
	openMvp(mob);
};

/** Ícone do aviso "MVP nasceu" (#511): o MVP animado parado; ☠/★ enquanto carrega ou se ele não tem sprite. */
function mvpToastIcon(mob, fav) {
	const wrap = el('span');
	wrap.style.cssText = 'position:relative;display:grid;place-items:center;min-width:56px;min-height:56px';
	wrap.textContent = fav ? '★' : '☠';
	loadMob(mob).then(data => {
		if (!data) return;
		const canvas = el('canvas');
		canvas.width = canvas.height = 112;   // 2x os 56 px da tela
		const box = bounds(data, 0);
		drawMob(canvas, data, { box, time: 0 });
		wrap.textContent = '';
		wrap.append(canvas);
		if (fav) {
			const star = el('i', '', '★');
			star.style.cssText = 'position:absolute;right:-4px;top:-6px;font-size:15px;font-style:normal;color:var(--ui-gold);text-shadow:0 0 3px #000';
			wrap.append(star);
		}
		let seen = false;
		const born = Date.now();
		const frame = () => {
			if (canvas.isConnected) { seen = true; drawMob(canvas, data, { box, time: Date.now() }); }
			else if (seen || Date.now() - born > 600000) return;   // aviso fechou (ou nunca saiu da fila)
			requestAnimationFrame(frame);
		};
		requestAnimationFrame(frame);
	}).catch(() => {});
	return wrap;
}
function mvpToast(mob, map) {
	const fav = isFav(mob);
	screenToast({ icon: mvpToastIcon(mob, fav), title: `${mobName(mob)} nasceu!`, text: `${mapName(map)} · clique para ver`, cls: fav ? 'fav' : '', click: () => CacadasWindow.openMvp(mob) });
}
/** Aviso do servidor: "mob:mapa,mob:mapa". */
function onMvpSpawned(text) {
	const list = String(text || '').split(',').filter(Boolean).map(x => { const [mob, map] = x.split(':'); return { mob: +mob, map }; });
	const now = serverNow();
	for (const { mob, map } of list) {
		for (const r of mvpState.rows) if (r.mob === mob && r.map === map && r.st === 0) { r.st = 1; r.born = now; }
		if (mvpPrefs.notify !== 'fav' || isFav(mob)) mvpToast(mob, map);
	}
	CacadasMvpTracker.update();
	if (CacadasWindow.__active && tab === 'mvp') { drawList(); drawDetail(); }
	setTimeout(() => loadMvpState(true), 1500);
}

function mvpCard(mob) { return mvpData.byMob.get(mob)?.card || 0; }
function fragsOf(mob) { return week.frags.find(f => f.mob === mob)?.n || 0; }
function mvpMatches(m, q) {
	if (!q) return true;
	q = q.toLowerCase();
	if (mobName(m.mob).toLowerCase().includes(q) || String(m.mob) === q || String(m.lv) === q) return true;
	return m.maps.some(x => x.map.toLowerCase().includes(q) || mapName(x.map).toLowerCase().includes(q)) || !!MVP_PLACE.get(m.mob)?.text.toLowerCase().includes(q);
}
/** Abre a aba MVPs já no MVP pedido (vindo dos Fragmentos). */
function openMvp(mob) {
	tab = 'mvp';
	mvpQuery = '';
	Promise.all([loadMvps(), loadChefes(), loadAbates()]).then(() => {
		const ab = AB_MOBS.get(mob), kind = ab ? 'abates' : chefeData.byMob.has(mob) && !mvpData.byMob.has(mob) ? 'chefe' : 'mvp';
		if (bossPrefs.view !== 'all') bossPrefs.view = kind;
		select('mvp', ab ? `a${ab}` : `${kind === 'chefe' ? 'c' : 'm'}${mob}`);
		draw();
	});
	draw();
}
// ---------------------------------------------------------------------------
// Caça com o bot (F9b-5, #1592): três caças separadas, cada uma com a sua seleção (🤖 no cartão), limite de mortes e modo:
// 1 MVPs, 2 Chefes, 3 Por abates (aqui o id é o mapa). Só uma roda por vez em cada personagem: ligar uma desliga a outra.
// Sem nenhum disponível, o bot grinda no mapa de fallback (janela do bot) ou espera.
// ---------------------------------------------------------------------------
const HUNTS = {
	mvp: { k: 1, um: 'MVP', varios: 'MVPs', nome: 'Caça de MVPs' },
	chefe: { k: 2, um: 'chefe', varios: 'chefes', nome: 'Caça de chefes' },
	abates: { k: 3, um: 'mapa', varios: 'mapas', nome: 'Caça por abates' }
};
const huntOf = k => Object.keys(HUNTS).find(kind => HUNTS[kind].k === k);
const mvph = { on: 0, so: '', mvp: { ids: [], max: 3, modo: 2 }, chefe: { ids: [], max: 3, modo: 2 }, abates: { ids: [], max: 3, modo: 120 }, loaded: false };
/** Id do cartão na caça dele: o monstro, ou o mapa nos por abates. */
const botId = e => (e.kind === 'abates' ? e.m.map : e.m.mob);
const botHas = e => mvph[e.kind].ids.includes(botId(e));

/** ok|ligada|mapa só|MVPs|max|modo|chefes|max|modo|mapas|max|minutos para voltar a mapa sem espera */
function parseMvph(text) {
	const p = String(text).split('|');
	if (p[0] !== 'ok') throw Error(p[1] || 'o bot não respondeu');
	mvph.on = Number(p[1]) || 0;
	mvph.so = p[2] || '';
	const nums = t => (t || '').split(',').filter(Boolean).map(Number);
	mvph.mvp = { ids: nums(p[3]), max: Number(p[4] ?? 3), modo: +p[5] === 1 ? 1 : 2 };
	mvph.chefe = { ids: nums(p[6]), max: Number(p[7] ?? 3), modo: +p[8] === 1 ? 1 : 2 };
	mvph.abates = { ids: (p[9] || '').split(',').filter(Boolean), max: Number(p[10] ?? 3), modo: Number(p[11] ?? 120) };
	mvph.loaded = true;
}

async function mvphAsk(line, okText) {
	if (!ask) return;
	try {
		parseMvph(await ask('botui', line, 6000));
		if (okText) message(okText, 'ok');
	} catch (error) {
		message(`Caça com o bot: ${error.message}`, 'error');
	}
	if (tab === 'mvp') { drawList(); drawDetail(); }
}
/**
 * As três listas de alvos do bot para quem está de fora (missões do Grupo, #1564): { 1: [...], 2: [...], 3: [...], marcados: { 1, 2, 3 } }, com
 * cada alvo { id, mob, lv, maps, vivo, texto }; id = o monstro, ou o mapa nos por abates. Só o que o bot sabe alcançar.
 */
CacadasWindow.alvosDoBot = async () => {
	if (!ask) return null;
	await Promise.all([loadMvps(), loadChefes(), loadMvpState(), loadAbates()]);
	if (!mvph.loaded || !mvph.mvp.ids.length) { try { parseMvph(await rawAsk('botui', 'mvph', 6000)); } catch { /* sem as listas: nenhum marcado */ } }
	const fora = { mvp: [], chefe: [], abates: [] };
	const antes = bossPrefs.view;
	bossPrefs.view = 'all';
	try { for (const e of bossEntries()) if (canBot(e)) fora[e.kind].push(e); } finally { bossPrefs.view = antes; }
	const est = e => { if (e.kind === 'chefe') { const b = chefeBadge(e.m); return [e.m.maps.some(x => chefeAlive(x) > 0), b.text]; } if (e.kind === 'abates') { const d = abData.maps.get(e.m.map); return [!!d?.b, d ? abState(d).text : '']; } const r = spawnsOf(e.m.mob); return [r.some(x => x.st === 1), respawnBadge(r)?.text || '']; };
	const lista = v => v.map(e => { const [vivo, texto] = est(e); return { id: String(botId(e)), mob: e.m.mob, lv: e.m.lv || 0, falta: e.kind === 'abates' && !vivo ? Math.max(0, (abData.maps.get(e.m.map)?.n || 0) - (abData.maps.get(e.m.map)?.f || 0)) : 0, maps: e.kind === 'abates' ? [e.m.map] : e.m.maps.filter(x => x.warp !== false).map(x => x.map), vivo, texto }; });
	return { 1: lista(fora.mvp), 2: lista(fora.chefe), 3: lista(fora.abates), marcados: { 1: mvph.mvp.ids.map(String), 2: mvph.chefe.ids.map(String), 3: [...mvph.abates.ids] } };
};
function botToggle(e) {
	const on = botHas(e), h = HUNTS[e.kind];
	return mvphAsk(`mvph-set ${h.k} ${botId(e)} ${on ? 0 : 1}`);
}
const quantos = (kind, n) => `${n} ${n === 1 ? HUNTS[kind].um : HUNTS[kind].varios}`;
function huntGo(kind) {
	const h = HUNTS[kind], on = mvph.on === h.k, n = mvph[kind].ids.length;
	const go = el('button', `cw-btn go cw-fila-go${on ? ' on' : ''}`, on ? '■ Desligar' : '▶ Caçar com o bot');
	go.disabled = !on && !n;
	const outra = !on && mvph.on ? ` Agora está ligada a ${HUNTS[huntOf(mvph.on)].nome.toLowerCase()}: esta toma o lugar dela.` : '';
	go.title = (kind === 'mvp' ? 'Vai atrás do MVP marcado que estiver vivo ou nascendo em 30 s; sem nenhum, grinda no mapa de fallback ou espera.'
		: kind === 'chefe' ? 'Vai atrás dos chefes marcados que estiverem vivos, na ordem em que você marcou; sem nenhum, grinda no mapa de fallback ou espera.'
			: 'Vai ao mapa marcado com o chefe vivo; sem nenhum, ao que está mais perto de completar. Lá, mata só o que falta, depois o chefe, e segue para o próximo. Mapa em espera fica para depois.') + outra;
	go.addEventListener('click', async () => { if (!on) await irComo('mvp'); mvphAsk(on ? 'mvph-parar' : `mvph-iniciar ${h.k}`, on ? `${h.nome} desligada.` : `${h.nome} ligada.`); });
	if (doGrupo().length < 2) return go;
	// #1564: a mesma caça, com a mesma lista, feita por um membro ou uma equipe longe de você
	const wrap = el('span', 'cw-hunt-go'), eq = el('button', 'cw-btn small', bossPrefs.view === 'all' ? '⚔ Equipe…' : '⚔ Mandar equipe…');
	eq.disabled = !n;
	eq.title = `Manda um personagem ou uma equipe do grupo atrás ${kind === 'abates' ? 'dos mapas marcados' : `dos ${h.varios} marcados`}, sem você`;
	eq.addEventListener('click', () => UIManager.getComponent('GrupoWindow')?.mandarCacar?.({ tipo: h.k, alvos: mvph[kind].ids.map(String) }));
	wrap.append(go, eq);
	return wrap;
}
function drawMvphBar(list) {
	if (!mvph.loaded && ask) { mvph.loaded = true; mvphAsk('mvph'); }
	const bar = el('div', 'cw-fila');
	markBtns = null;
	if (bossPrefs.view === 'all') {   // as três, uma por linha; seleção e opções ficam na aba de cada uma
		bar.classList.add('todas');
		for (const kind of Object.keys(HUNTS)) {
			const row = el('div', 'cw-fila-l'), on = mvph.on === HUNTS[kind].k, n = mvph[kind].ids.length;
			row.append(el('b', on ? 'on' : '', HUNTS[kind].nome), el('span', '', `${n ? `${quantos(kind, n)} marcado${n === 1 ? '' : 's'}` : 'nenhum marcado'}${on ? ' · ligada' : ''}`), huntGo(kind));
			bar.append(row);
		}
		list.append(bar);
		return;
	}
	const kind = bossPrefs.view, h = HUNTS[kind], cfg = mvph[kind], n = cfg.ids.length, on = mvph.on === h.k;
	const title = el('span', 'cw-fila-t', `${h.nome}${on ? ' (ligada)' : ''}: ${n ? `${quantos(kind, n)} marcado${n === 1 ? '' : 's'}` : 'nenhum marcado (use 🤖 nos cartões)'}`);
	if (n) title.title = cfg.ids.map(id => (kind === 'abates' ? mapName(id) : mobName(id))).join(', ');
	bar.append(title);
	const num = (cls, value, max, run) => {
		const i = el('input', cls);
		i.type = 'number'; i.min = '0'; i.max = String(max); i.value = String(value);
		i.addEventListener('keydown', e => e.stopPropagation());
		i.addEventListener('change', () => run(Math.max(0, Math.min(max, Math.round(Number(i.value) || 0)))));
		return i;
	};
	const lim = el('label', 'cw-fila-ent');
	lim.append('Parar depois de ', num('cw-mvph-max', cfg.max, 50, v => mvphAsk(`mvph-opt ${h.k} ${v} ${mvph[kind].modo}`)), ' morte(s) a mais');
	lim.title = 'Quantas mortes esta caça aguenta (cada uma passa pelo preparo, se ligado). Passou: para, ou vai ao mapa de fallback se "Depois do limite de mortes" estiver ligado na janela do bot.';
	if (kind === 'abates') {
		const volta = el('label', 'cw-fila-ent');
		volta.append('Voltar à Moonlight depois de ', num('cw-mvph-max larga', cfg.modo, 10000, v => mvphAsk(`mvph-opt 3 ${mvph.abates.max} ${v}`)), ' min');
		volta.title = 'O mapa da Angry Moonlight Flower não tem espera no jogo, e o bot ficaria sempre nele. Este tempo vale só para o bot.';
		bar.append(volta);
	} else {
		const modo = el('select', 'cw-fila-modo');
		modo.append(new Option('Bot apenas o alvo', '2'), new Option('Bot automático (alvo + monstros marcados)', '1'));
		modo.value = String(cfg.modo);
		modo.title = 'Apenas o alvo: o bot caça só ele. Automático: caça o alvo e os outros monstros marcados desse mapa. A sua lista do mapa não muda.';
		modo.addEventListener('keydown', e => e.stopPropagation());
		modo.addEventListener('change', () => mvphAsk(`mvph-opt ${h.k} ${mvph[kind].max} ${modo.value}`));
		bar.append(modo);
	}
	bar.append(lim, huntGo(kind));
	// #430: "Marcar" respeita a busca, os filtros e as seções abertas: marca só os cartões que a lista mostra
	const all = el('button', 'cw-btn small');
	all.addEventListener('click', () => mvphMarkMany(kind));
	const clear = el('button', 'cw-btn small', 'Desmarcar todos');
	clear.disabled = !n;
	clear.addEventListener('click', () => mvphAsk(`mvph-limpar ${h.k}`, `${h.nome}: nenhum marcado.`));
	bar.append(all, clear);
	markBtns = { kind, b: all };
	refreshMarkButtons();
	list.append(bar);
}
/** Botão "Marcar" da barra do bot, trocado a cada drawList; a busca só o atualiza (refreshMarkButtons). */
let markBtns = null;
let mvphMarking = false;
const BOSS_FOLDS = new Set(['inst', 'bando', 'fora']);
/** O bot pode ir a este cartão? MVP com spawn, chefe com teleporte, mapa por abates em que o personagem já entra. */
const canBot = e => (e.kind === 'mvp' ? e.m.maps.length > 0 : e.kind === 'chefe' ? e.m.maps.some(x => x.warp) : !e.m.ab.a);
/** O que a lista mostra agora e pode ir para o bot. */
function bossMarkTargets(kind) {
	const q = mvpQuery.trim();
	return bossVisibleEntries().filter(e => {
		if (e.kind !== kind || !bossMatches(e, q)) return false;
		const sec = entryFav(e) ? 'fav' : e.sec;
		if (BOSS_FOLDS.has(sec) && !bossPrefs[sec] && !q) return false;
		return canBot(e);
	}).map(botId);
}
function refreshMarkButtons() {
	if (!markBtns) return;
	const { kind, b } = markBtns, h = HUNTS[kind];
	const filtered = !!mvpQuery.trim() || bossPrefs.alive || bossPrefs.fav || bossPrefs.card || bossPrefs.withCard;
	const ids = bossMarkTargets(kind), fresh = ids.filter(id => !mvph[kind].ids.includes(id));
	b.disabled = mvphMarking || !fresh.length;
	b.textContent = mvphMarking ? 'Marcando...' : !ids.length ? `Nenhum ${h.um} na lista` : !fresh.length ? `${h.varios[0].toUpperCase()}${h.varios.slice(1)} da lista já marcados`
		: `Marcar ${fresh.length === ids.length && !filtered ? 'todos os ' : ''}${quantos(kind, fresh.length)}${filtered ? ' da lista' : ''}`;
	b.title = `Marca para o bot os ${h.varios} que a lista mostra agora: respeita a busca, os filtros (Só vivos, Favoritos, Carta faltando, Com carta) e as seções abertas.`
		+ (kind === 'mvp' ? ' MVPs sem spawn (instância) ficam de fora.' : kind === 'chefe' ? ' Chefes sem teleporte ficam de fora; os "em bando" só entram com a seção aberta.' : ' Mapas em que o personagem ainda não entra ficam de fora.');
}
/** Marca em lote, 30 por pedido: cabe também no comando de chat, se a ponte por pacote estiver desligada (#196). */
async function mvphMarkMany(kind) {
	if (!ask || mvphMarking) return;
	const ids = bossMarkTargets(kind).filter(id => !mvph[kind].ids.includes(id));
	if (!ids.length) return;
	mvphMarking = true;
	refreshMarkButtons();
	let error = null, n = 0;
	for (let i = 0; i < ids.length && !error; i += 30) {
		const lote = ids.slice(i, i + 30);
		try { parseMvph(await ask('botui', `mvph-set ${HUNTS[kind].k} ${lote.join(',')} 1`, 8000)); n += lote.length; }
		catch (e) { error = e; }
	}
	mvphMarking = false;
	if (error) message(`Caça com o bot: ${n} de ${ids.length} marcados; ${error.message}`, 'error');
	else message(`${quantos(kind, n)} marcado${n === 1 ? '' : 's'}.`, 'ok');
	if (tab === 'mvp') { drawList(); drawDetail(); }
}

// ---------------------------------------------------------------------------
// Aba Chefões (#404, #406): MVPs e chefes numa grade com sprite. Seletor Todos | MVPs | Chefes, filtros (busca, Só vivos,
// Favoritos, Carta faltando) e ordem. Os chefes vêm do servidor (@bestui chefes: base única com o Álbum, #405) com o estado
// do spawn nativo; os MVPs, do relógio das Caçadas (mvpstate). A seleção da aba é uma chave: "m<mob>" (MVP) ou "c<mob>" (chefe).
// ---------------------------------------------------------------------------
const bossPrefs = Preferences.get('CacadasChefoes', { view: 'all', alive: false, fav: false, card: false, withCard: false, sort: 'lv', inst: false, bando: false, fora: false }, 1.0);
// Os filtros começam desligados a cada vez que o jogo abre: um "Só com carta" esquecido escondia mapas sem o jogador saber (#1600).
const BOSS_FILTERS = [['alive', 'Só vivos'], ['fav', 'Favoritos'], ['withCard', 'Só com carta'], ['card', 'Carta faltando']];
for (const [k] of BOSS_FILTERS) bossPrefs[k] = false;
let chefeData = { loaded: false, at: 0, list: [], byMob: new Map(), miss: new Set(), add: new Set(), del: new Set() };
let chefeLoading = null;
function loadChefes(force = false) {
	if (!ask || chefeLoading) return chefeLoading || Promise.resolve();
	if (!force && chefeData.loaded && Date.now() - chefeData.at < 20000) return Promise.resolve();
	chefeLoading = askRetry('bestui', 'chefes', 7000).then(text => {
		const d = JSON.parse(parseReply(text));
		const list = (d.list || []).map(([mob, name, lv, card, grp, maps]) => {
			if (name) serverMobNames.set(mob, name);
			return { mob, lv, card, grp, maps: (maps || []).map(([map, total, dead, next, warp, dmin = 0, dmax = 0]) => ({ map, total, dead, next, warp: !!warp, dmin, dmax })) };
		}).sort((a, b) => a.lv - b.lv || mobName(a.mob).localeCompare(mobName(b.mob)));
		chefeData = { loaded: true, at: Date.now(), list, byMob: new Map(list.map(c => [c.mob, c])), miss: new Set(d.miss || []), add: new Set(d.add || []), del: new Set(d.del || []) };
		if (CacadasWindow.__active && tab === 'mvp') { drawList(); drawDetail(); }
		CacadasMvpTracker.update();
	}).catch(error => { if (tab === 'mvp' && !chefeData.loaded) message(`Chefes: ${error.message}`, 'error'); })
		.finally(() => { chefeLoading = null; });
	return chefeLoading;
}
// MVP ou chefe criado no Editor de monstros (#1139): as listas guardadas não valem mais.
window.addEventListener('ro-mobcriado', () => {
	mvpData.loaded = false;
	chefeData.at = mvpState.at = 0;
	if (CacadasWindow.__active && tab === 'mvp') { loadMvps(); loadChefes(true); loadMvpState(true); }
});
const chefeAlive = x => Math.max(0, x.total - x.dead);
/** Segundos até o próximo chefe do mapa nascer (0 = ninguém esperando). */
function chefeLeft(x) { return x.dead && x.next ? Math.max(0, x.next - (Date.now() - chefeData.at) / 1000) : 0; }
function chefeBadge(c, maps = c.maps) {
	const alive = maps.filter(x => chefeAlive(x) > 0);
	if (alive.length) return { cls: 'alive', text: maps.length === 1 ? `Vivo ${chefeAlive(maps[0])}/${maps[0].total}` : `Vivo em ${alive.length}/${maps.length} mapas` };
	const waits = maps.map(chefeLeft).filter(s => s > 0);
	if (!waits.length) return { cls: 'soon', text: 'Nascendo...' };
	const left = Math.min(...waits);
	return left <= 15 ? { cls: 'soon', text: 'Nascendo...' } : { cls: 'dead', text: `Nasce em ${dur(left)}` };
}
function bossEntries() {
	const out = [], view = bossPrefs.view;
	if (view === 'all' || view === 'mvp') mvpData.list.forEach(m => { if (!AB_MOBS.has(m.mob) && mvpListed(m)) out.push({ kind: 'mvp', key: `m${m.mob}`, m, sec: m.maps.length ? 'main' : 'inst' }); });
	if (view === 'all' || view === 'chefe') chefeData.list.forEach(c => { if (!AB_MOBS.has(c.mob)) out.push({ kind: 'chefe', key: `c${c.mob}`, m: c, sec: c.grp === 1 ? 'bando' : c.grp === 2 ? 'fora' : 'main' }); });
	if (view === 'all' || view === 'abates') Object.keys(AB).forEach(map => { const e = abEntry(map); if (e) out.push(e); });
	return out;
}
/** Cartão de um mapa por abates (#1590): um por mapa, porque no lhz_dun_n o MVP é sorteado entre 13. */
function abEntry(map) {
	const ab = abData.maps.get(map);
	if (!ab || !AB[map]) return null;
	const mob = abChefe(ab), rosto = mob || ab.bs[0];
	const cartas = (mob ? [mob] : ab.bs).map(id => abCartas.get(id) || mvpData.byMob.get(id)?.card || 0).filter(Boolean);   // sorteado entre vários: as de todos
	return { kind: 'abates', key: `a${map}`, sec: 'abates', m: { mob: rosto, map, lv: AB[map].lv, card: mob ? cartas[0] || 0 : 0, cartas, varios: !mob, maps: [{ map, qty: 1 }], ab } };
}
/** Favorito do cartão: no sorteio entre vários não há um monstro só para favoritar. */
const canFav = e => e.kind !== 'abates' || AB[e.m.map].mobs.length === 1;
const entryFav = e => canFav(e) && isFav(e.m.mob);
const entryName = e => (e.m.varios ? `1 de ${e.m.ab.bs.length} MVPs` : mobName(e.m.mob));
function bossOf(key) {
	if (typeof key !== 'string' || !key) return null;
	if (key[0] === 'a') return abEntry(key.slice(1));
	const mob = Number(key.slice(1));
	const m = key[0] === 'c' ? chefeData.byMob.get(mob) : mvpData.byMob.get(mob);
	return m ? { kind: key[0] === 'c' ? 'chefe' : 'mvp', key, m } : null;
}
function bossAlive(e) { return e.kind === 'abates' ? !!e.m.ab.b : e.kind === 'mvp' ? spawnsOf(e.m.mob).some(r => r.st === 1) : e.m.maps.some(x => chefeAlive(x) > 0); }
function bossTotal(e) { return e.kind === 'abates' ? abTotal(e.m.ab) : e.kind === 'mvp' ? respawnTotal(spawnsOf(e.m.mob)) : chefeTotal(e.m.maps); }
function bossBadge(e) { return e.kind === 'abates' ? abState(e.m.ab) : e.kind === 'mvp' ? respawnBadge(spawnsOf(e.m.mob)) : chefeBadge(e.m); }
/** Segundos até alguém nascer (-1 = vivo, Infinity = sem relógio). Ordem "vivos e quem nasce antes". */
function bossWait(e) {
	if (bossAlive(e)) return -1;
	if (e.kind === 'abates') return e.m.ab.e ? Math.max(0, e.m.ab.e - serverNow()) : 1e9 - abPct(e.m.ab);   // contando: depois de quem tem hora, o mais adiantado antes
	const w = e.kind === 'chefe' ? e.m.maps.map(chefeLeft).filter(s => s > 0) : spawnsOf(e.m.mob).filter(r => r.st === 0).map(r => r.next - serverNow());
	return w.length ? Math.min(...w) : Infinity;
}
const bossCards = e => e.m.cartas || (e.m.card ? [e.m.card] : []);
function bossMissing(e) { return bossCards(e).some(c => chefeData.miss.has(c)); }
function bossMatches(e, q) {
	if (!q) return true;
	if (e.kind === 'mvp') return mvpMatches(e.m, q);
	if (e.kind === 'abates' && AB[e.m.map].mobs.some(id => mobName(id).toLowerCase().includes(q.toLowerCase()) || String(id) === q)) return true;
	q = q.toLowerCase();
	return mobName(e.m.mob).toLowerCase().includes(q) || String(e.m.mob) === q || String(e.m.lv) === q
		|| e.m.maps.some(x => x.map.toLowerCase().includes(q) || mapName(x.map).toLowerCase().includes(q));
}
/** Número da aba Chefões: quantos estão vivos agora. */
function drawBossCount() {
	const { nM, nC, nA } = aliveCounts();
	const count = $('.cw-tab[data-tab="mvp"] .count');
	count.textContent = mvpData.loaded || chefeData.loaded ? String(nM + nC + nA) : '·';
	count.title = `${nM} MVP(s), ${nC} chefe(s) e ${nA} por abates vivos agora`;
}
function aliveCounts() {
	const nM = mvpData.list.filter(m => m.maps.length && !AB_MOBS.has(m.mob) && spawnsOf(m.mob).some(r => r.st === 1)).length;
	const nC = chefeData.list.filter(c => c.grp === 0 && !AB_MOBS.has(c.mob) && c.maps.some(x => chefeAlive(x) > 0)).length;
	const nA = [...abData.maps.values()].filter(d => d.b).length;
	return { nM, nC, nA };
}

// Sprites da grade (MobSprite do Bestiário, como a Bossnia): carregam quando aparecem; parados, animam com o mouse em cima.
let bossSprites = [];   // [{ canvas, data, box, moving }]
const bossLazy = new WeakMap();
const bossSeen = typeof IntersectionObserver === 'function' ? new IntersectionObserver(list => {
	for (const e of list) if (e.isIntersecting) { bossSeen.unobserve(e.target); bossLazy.get(e.target)?.(); }
}) : null;
function bossSprite(mob) {
	const canvas = el('canvas', 'cw-boss-sprite');
	canvas.width = 168;   // 2x o tamanho na tela
	canvas.height = 152;
	canvas.dataset.mob = mob;   // tooltip de monstro (#371)
	const start = () => loadMob(mob).then(data => {
		if (!data) { canvas.title = 'Sem imagem'; return; }
		const s = { canvas, data, box: bounds(data, 0), moving: false };
		drawMob(canvas, data, { box: s.box, time: 0 });
		bossSprites.push(s);
	});
	if (bossSeen) { bossLazy.set(canvas, start); bossSeen.observe(canvas); } else start();
	return canvas;
}
function animateBossSprites() {
	if (!bossSprites.length) return;
	bossSprites = bossSprites.filter(s => s.canvas.isConnected);
	const now = Date.now();
	// #470: o que está com o mouse em cima, uma consulta só (não um :hover por cartão)
	const hot = new Set(root().querySelectorAll(':hover'));
	for (const s of bossSprites) {
		const hover = hot.has(s.canvas.parentElement);
		if (hover) { drawMob(s.canvas, s.data, { box: s.box, time: now }); s.moving = true; }
		else if (s.moving) { drawMob(s.canvas, s.data, { box: s.box, time: 0 }); s.moving = false; }
	}
}

function bossCell(e) {
	const m = e.m, b = bossBadge(e), up = bossAlive(e) || b?.cls === 'soon';
	const cell = el('button', `cw-boss ${e.kind}${selected.tab === 'mvp' && selected.key === e.key ? ' selected' : ''}${up ? '' : ' dead'}`);
	cell.dataset.key = e.key;
	if (canFav(e)) cell.append(starButton(m.mob));
	cell.append(bossSprite(m.mob));
	const name = el('b', 'cw-boss-name', entryName(e));
	if (!m.varios) name.dataset.mob = m.mob;
	cell.append(name);
	const where = e.kind === 'abates' ? mapLabel(m.map) : e.kind === 'mvp'
		? (m.maps.length === 1 ? mapLabel(m.maps[0].map) : m.maps.length ? `${m.maps.length} mapas` : (MVP_PLACE.get(m.mob)?.text.split(/[:.(,]/)[0] || 'não aparece no jogo'))
		: (m.maps.length === 1 ? mapLabel(m.maps[0].map) : `${m.maps.length} mapas`);
	cell.append(el('span', 'cw-boss-where', `Nv ${m.lv} · ${where}`));
	if (b) cell.append(el('span', `cw-rs cw-boss-rs ${b.cls}`, b.text), el('span', 'cw-boss-total', bossTotal(e) || '\u00a0'));   // o lugar do tempo fica reservado
	if (e.kind === 'abates') {
		const pb = el('div', `ui-progress cw-boss-pb${bossAlive(e) ? ' ok' : ''}`);
		pb.style.setProperty('--v', `${abPct(m.ab)}%`);
		pb.append(el('i'));
		cell.append(pb);
	}
	if (m.card) {
		const card = cardIcon(m.card, `cw-frag-card cw-boss-card${bossMissing(e) ? ' miss' : ''}`);
		if (bossMissing(e)) card.dataset.miss = '1';
		cell.append(card);
	}
	if (e.kind === 'mvp') {
		const fr = fragsOf(m.mob);
		if (fr) cell.append(el('span', 'cw-boss-frag' + (fr >= week.need ? ' s3' : ''), `${fr}/${week.need}`));
	}
	// rodapé: robô à esquerda, selo MVP/CHEFE à direita (nada por cima do selo de estado)
	const foot = el('div', 'cw-boss-foot');
	if (canBot(e)) {
		const on = botHas(e);
		const q = el('span', `cw-q cw-boss-bot${on ? ' on' : ''}`, '🤖');
		q.title = on ? 'Na caça com o bot. Clique para tirar.' : 'Pôr na caça com o bot';
		q.addEventListener('click', event => { event.stopPropagation(); botToggle(e); });
		foot.append(q);
	} else foot.append(el('span'));
	if (e.kind === 'chefe') {
		const k = el('span', 'cw-boss-kind chefe', chefeData.add.has(m.mob) ? 'CHEFE ✎' : 'CHEFE');
		if (chefeData.add.has(m.mob)) k.title = 'Indicado por você como chefe';
		foot.append(k);
	} else if (bossPrefs.view === 'all') foot.append(el('span', `cw-boss-kind ${e.kind}`, e.kind === 'abates' ? 'ABATES' : 'MVP'));
	cell.append(foot);
	cell.addEventListener('click', () => select('mvp', e.key));
	cell.addEventListener('dblclick', () => goBoss(e));
	cell.addEventListener('contextmenu', event => bossMenu(event, e));
	cell._boss = e;
	return cell;
}
function bossMenu(event, e) {
	event.preventDefault();
	event.stopPropagation();
	const fav = entryFav(e);
	const items = [{ title: entryName(e) }];
	if (canFav(e)) items.push({ label: fav ? 'Desfavoritar' : 'Favoritar', icon: fav ? '☆' : '★', action: () => toggleFav(e.m.mob) });
	if (!e.m.varios) items.push({ label: 'Ver no Bestiário', icon: '📖', action: () => BestiarioWindow.showMob(e.m.mob) });
	if (canBot(e)) items.push({ label: 'Ir caçar', icon: '➜', action: () => goBoss(e) });
	PopupMenu.open(event.clientX, event.clientY, items);
}
/** Duplo clique / "Ir caçar" da grade: o mapa escolhido no detalhe, senão o primeiro com o monstro vivo. */
function goBoss(e) {
	if (e.kind === 'abates') { abWarp(e.m); return; }
	if (e.kind === 'mvp') {
		const map = e.m.maps.find(x => x.map === mvpMapSel.get(e.m.mob))?.map || e.m.maps[0]?.map;
		if (map) mvpWarp(e.m, map);
		return;
	}
	const maps = e.m.maps.filter(x => x.warp);
	const x = maps.find(y => y.map === chefeMapSel.get(e.m.mob)) || maps.find(y => chefeAlive(y) > 0) || maps[0];
	if (x) chefeWarp(e.m, x.map);
}

// ---- Indicar e tirar chefes (#411): a lista do jogador entra na base única do servidor (Álbum, Atlas, aba, bot) ----
let chefeManageOpen = false;
let chefeManageQuery = '';
let chefeManageFocus = false;   // a lista é redesenhada a cada 30 s: o campo de busca volta a ter o foco
let bestCat = null;   // Promise<[{ id, name, lv, mvp }]> — catálogo do Bestiário (monstros que nascem em mapa)
function loadBestCat() {
	if (!bestCat) {
		bestCat = (ask ? Promise.resolve(ask('bestui', 'cat', 15000)) : Promise.reject(Error('sem servidor')))
			.then(text => JSON.parse(parseReply(text)).map(([id, name, lv, , , , , mvp]) => { if (name) serverMobNames.set(id, name); return { id, name, lv, mvp: !!mvp }; }))
			.catch(error => { bestCat = null; throw error; });
	}
	return bestCat;
}
async function chefeSet(mob, mode, okText) {
	if (!ask) { message('Servidor indisponível.', 'error'); return; }
	try {
		const d = JSON.parse(parseReply(await ask('bestui', `chefe-set ${mob} ${mode}`, 8000)));
		chefeData.add = new Set(d.add || []);
		chefeData.del = new Set(d.del || []);
		// #418: uma leitura que já estava a caminho traz a lista de antes da mudança; espera ela e lê de novo
		if (chefeLoading) await chefeLoading.catch(() => {});
		await loadChefes(true);
		WorldData.emit?.('chefes');
		const key = `c${mob}`;
		if (mode === 1 && chefeData.byMob.has(mob)) {
			if (bossPrefs.view === 'mvp') { bossPrefs.view = 'all'; bossPrefs.save?.(); }
			const shown = bossVisibleEntries().some(e => e.key === key);
			const sec = chefeData.byMob.get(mob).grp === 2 ? ' Ele fica em "Chefes sem teleporte".' : '';
			message(shown ? `${okText}${sec}` : `${okText} Ele está escondido pelos filtros (Só vivos, Só com carta, Carta faltando ou Favoritos).`, 'ok');
			select('mvp', key);   // abre o chefe novo no detalhe
		} else if (mode === 1) {
			message(`${okText} Ele não nasce em nenhum mapa do servidor, então não aparece na grade.`, 'ok');
		} else message(okText, 'ok');
	} catch (error) { message(`Chefes: ${error.message}`, 'error'); }
	if (tab === 'mvp') { drawList(); drawDetail(); }
}
/** Botão de duas etapas (sem confirm nativo): o 1º clique pede confirmação no próprio botão. */
function confirmButton(label, confirmLabel, cls, action) {
	const b = el('button', cls, label);
	let armed = null;
	b.addEventListener('click', event => {
		event.stopPropagation();
		if (!armed) {
			b.textContent = confirmLabel;
			b.classList.add('armed');
			armed = setTimeout(() => { armed = null; b.textContent = label; b.classList.remove('armed'); }, 4000);
			return;
		}
		clearTimeout(armed);
		armed = null;
		action();
	});
	return b;
}
function drawChefeManage(list) {
	const box = el('div', 'cw-chefe-manage');
	const head = el('div', 'cw-chefe-manage-head');
	head.append(el('b', '', 'Indicar chefes'), el('small', '', 'O monstro indicado vira chefe em tudo: aba Chefões, Álbum (a carta pede as cópias de carta de chefe), Atlas e "Priorizar chefes" do Auto Caça. Tirar faz o contrário e pode descompletar uma carta no Álbum.'));
	box.append(head);
	const search = el('input', 'cw-search');
	search.placeholder = 'Nome ou número do monstro para indicar como chefe...';
	search.value = chefeManageQuery;
	const results = el('div', 'cw-chefe-results');
	const fill = () => {
		const q = chefeManageQuery.trim().toLowerCase();
		if (q.length < 2) { results.replaceChildren(el('div', 'cw-note', 'Digite pelo menos 2 letras.')); return; }
		results.replaceChildren(el('div', 'cw-note', 'Lendo os monstros...'));
		loadBestCat().then(cat => {
			const found = cat.filter(m => !m.mvp && (String(m.id) === q || mobName(m.id).toLowerCase().includes(q) || m.name.toLowerCase().includes(q))).slice(0, 24);
			results.replaceChildren();
			if (!found.length) { results.append(el('div', 'cw-note', 'Nenhum monstro (que não seja MVP) com esse nome.')); return; }
			for (const m of found) {
				const row = el('div', 'cw-chefe-row');
				const name = el('span', 'cw-obj-name', mobName(m.id));
				name.dataset.mob = m.id;
				row.append(name, el('span', 'cw-lv', `Nv ${m.lv}`));
				if (chefeData.byMob.has(m.id) || chefeData.add.has(m.id)) row.append(el('span', 'cw-rs small alive', 'já é chefe'));
				else {
					const add = el('button', 'cw-btn small go', '+ Indicar como chefe');
					add.addEventListener('click', () => chefeSet(m.id, 1, `${mobName(m.id)} agora é chefe.`));
					row.append(add);
				}
				results.append(row);
			}
		}).catch(error => results.replaceChildren(el('div', 'cw-note', `Não consegui ler os monstros: ${error.message}`)));
	};
	search.addEventListener('input', () => { chefeManageQuery = search.value; fill(); });
	search.addEventListener('keydown', event => event.stopPropagation());
	search.addEventListener('focus', () => { chefeManageFocus = true; });
	search.addEventListener('blur', () => { if (search.isConnected) chefeManageFocus = false; });
	box.append(UiTheme.search(search), results);
	const chips = (title, ids, label, hint) => {
		const row = el('div', 'cw-chefe-chips');
		row.append(el('span', 'cw-chefe-chips-t', title));
		if (!ids.size) row.append(el('small', '', 'nenhum'));
		for (const id of ids) {
			const chip = el('span', 'cw-chefe-chip');
			const name = el('span', '', mobName(id));
			name.dataset.mob = id;
			const back = el('button', 'cw-chefe-chip-x', label);
			back.title = hint;
			back.addEventListener('click', () => chefeSet(id, 0, `${mobName(id)} voltou ao padrão.`));
			chip.append(name, back);
			row.append(chip);
		}
		return row;
	};
	box.append(chips('Indicados por você:', chefeData.add, '×', 'Tirar a indicação (volta a ser monstro comum)'),
		chips('Tirados dos chefes:', chefeData.del, '↺', 'Voltar a ser chefe'));
	list.append(box);
	fill();
	if (chefeManageFocus) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
}

/** Cartões visíveis da aba (filtros e ordem), na ordem em que aparecem. */
function bossVisibleEntries() {
	const entries = bossEntries().filter(e => (!bossPrefs.alive || bossAlive(e)) && (!bossPrefs.fav || entryFav(e))
		&& (!bossPrefs.card || bossMissing(e)) && (!bossPrefs.withCard || bossCards(e).length > 0));
	const cmp = {
		lv: (a, b) => a.m.lv - b.m.lv || mobName(a.m.mob).localeCompare(mobName(b.m.mob)),
		due: (a, b) => bossWait(a) - bossWait(b) || a.m.lv - b.m.lv,
		name: (a, b) => mobName(a.m.mob).localeCompare(mobName(b.m.mob))
	}[bossPrefs.sort] || ((a, b) => a.m.lv - b.m.lv);
	return entries.sort(cmp);
}
/** O que muda a estrutura da grade. Estado vivo/morto e seleção ficam de fora: refreshBossCells cuida deles. */
let bossDrawnSig = '';
function bossSignature() {
	return JSON.stringify([bossPrefs.view, bossPrefs.alive, bossPrefs.fav, bossPrefs.card, bossPrefs.withCard, bossPrefs.sort, bossPrefs.inst, bossPrefs.bando, bossPrefs.fora,
		chefeManageOpen, !!mvpQuery.trim(), mvpData.loaded, chefeData.loaded, abData.at > 0, abData.erro, mvph, CacadasAbates.isOff(),
		mvpPrefs.fav.join(','), mvpPrefs.notify, mvpPrefs.trackHidden, [...chefeData.add].join(','), [...chefeData.del].join(','), week.need,
		bossVisibleEntries().map(e => `${e.key}${entryFav(e) ? '*' : ''}${e.sec}${e.kind === 'abates' ? `${e.m.mob}${e.m.varios}${!!e.m.ab.a}` : ''}${bossCards(e).length ? 'c' : ''}${bossMissing(e) ? '!' : ''}${e.kind === 'mvp' ? fragsOf(e.m.mob) : ''}`).join(',')]);
}
function segCount(v, { nM, nC, nA }) {
	const n = v === 'all' ? nM + nC + nA : v === 'mvp' ? nM : v === 'chefe' ? nC : nA;
	const ok = v === 'all' ? mvpData.loaded && chefeData.loaded : v === 'mvp' ? mvpData.loaded : v === 'chefe' ? chefeData.loaded : abData.at > 0;
	return ok ? `${fmt(n)} vivo${n === 1 ? '' : 's'}` : '...';
}
/** Atualiza no lugar: selos de estado, cinza de morto, seleção e contagens do seletor. */
function refreshBossCells(list) {
	const vivos = aliveCounts();
	for (const b of list.querySelectorAll('.cw-seg-b')) {
		const small = b.querySelector('small');
		if (small) small.textContent = segCount(b.dataset.view, vivos);
	}
	for (const cell of list.querySelectorAll('.cw-boss')) {
		const e = bossOf(cell.dataset.key);
		if (!e) continue;
		cell._boss = e;   // os dados são trocados a cada leitura do servidor
		const b = bossBadge(e);
		cell.classList.toggle('dead', !(bossAlive(e) || b?.cls === 'soon'));
		cell.classList.toggle('selected', selected.tab === 'mvp' && selected.key === e.key);
		const rs = cell.querySelector('.cw-boss-rs');
		if (rs && b) { rs.className = `cw-rs cw-boss-rs ${b.cls}`; rs.textContent = b.text; }
		const total = cell.querySelector('.cw-boss-total');
		if (total) total.textContent = bossTotal(e) || '\u00a0';
		const pb = cell.querySelector('.cw-boss-pb');
		if (pb) { pb.classList.toggle('ok', bossAlive(e)); pb.style.setProperty('--v', `${abPct(e.m.ab)}%`); }
	}
}
/** Detalhe: o mesmo cartão com a mesma escolha só troca os selos (sem recriar minimapa, drops e ficha). */
let bossDetailSig = '';
function bossDetailSignature() {
	const e = bossOf(selected.key), mob = e?.m.mob;
	if (e?.kind === 'abates') return JSON.stringify([selected.key, spriteMob, mob, e.m.varios, isFav(mob), botHas(e), e.m.ab.a, !!e.m.ab.b, e.m.ab.z, e.m.ab.t.map(t => t[0]), abData.gm, mvpData.tp, mvpData.cost, mvpData.loaded]);
	return JSON.stringify([selected.key, spriteMob, e?.kind === 'chefe' ? chefeMapSel.get(mob) : mvpMapSel.get(mob), mob && isFav(mob), e && botHas(e),
		[...chefeData.add].join(','), mob && e.m.card && chefeData.miss.has(e.m.card), mvpData.tp, mvpData.cost, mvpData.loaded, chefeData.loaded, week.need, mob && fragsOf(mob), e?.m.maps.length]);
}
function refreshBossDetail() {
	const e = bossOf(selected.key);
	if (!e) return;
	if (e.kind === 'abates') { refreshAbDetail(e.m.ab); return; }
	for (const s of $('.cw-detail-body').querySelectorAll('[data-bk]')) {
		const map = s.dataset.bk.startsWith('map:') ? s.dataset.bk.slice(4) : null;
		const b = e.kind === 'chefe' ? chefeBadge(e.m, map ? e.m.maps.filter(x => x.map === map) : e.m.maps) : respawnBadge(spawnsOf(e.m.mob, map || undefined));
		if (!b) continue;
		s.className = `cw-rs small ${b.cls}`;
		s.textContent = b.text;
	}
}
let bossRefocus = false;   // a busca começou ou sumiu: a lista é redesenhada e o campo volta a ter o foco
const BOSS_SORTS = [['lv', 'Ordem: nível'], ['due', 'Ordem: vivos e quem nasce antes'], ['name', 'Ordem: nome']];
function drawMvpList(list) {
	loadMvpState();
	loadChefes();
	loadAbates();
	if (!mvpData.loaded) loadMvps();
	if (!mvpData.loaded && !chefeData.loaded) {
		bossDrawnSig = '';
		list.append(el('div', 'cw-empty', ask ? 'Lendo os MVPs e chefes...' : 'Servidor indisponível.'));
		return;
	}
	const view = bossPrefs.view;
	// seletor Todos | MVPs | Chefes | Por abates
	const vivos = aliveCounts();
	const seg = el('div', 'cw-seg');
	for (const [v, label] of [['all', 'Todos'], ['mvp', 'MVPs'], ['chefe', 'Chefes'], ['abates', 'Por abates']]) {
		const b = el('button', `cw-seg-b ${v}${view === v ? ' on' : ''}`);
		b.dataset.view = v;
		b.append(el('span', '', label), el('small', '', segCount(v, vivos)));
		if (v === 'abates') b.title = 'MVPs que só aparecem depois de matar monstros no mapa';
		b.addEventListener('click', () => { if (bossPrefs.view === v) return; bossPrefs.view = v; bossPrefs.save?.();
			if (v !== 'all' && bossOf(selected.key)?.kind !== v) { selected = { tab: 'mvp', index: -1, key: null }; setSprite(0); }   // o detalhe acompanha a categoria
			drawList(); drawDetail(); });
		seg.append(b);
	}
	// filtros
	const bar = el('div', 'cw-boss-filters');
	const search = el('input', 'cw-search');
	search.placeholder = view === 'chefe' ? 'Buscar chefe, mapa ou nível...' : view === 'mvp' ? 'Buscar MVP, mapa ou nível...' : view === 'abates' ? 'Buscar chefe ou mapa...' : 'Buscar MVP ou chefe, mapa ou nível...';
	search.value = mvpQuery;
	const chip = (key, label, title) => {
		const c = el('button', `cw-fchip ${key}${bossPrefs[key] ? ' on' : ''}`, label);
		c.prepend(el('i', '', bossPrefs[key] ? '✓' : ''));   // lugar fixo: ligar não muda a largura
		c.title = `${title}${bossPrefs[key] ? '. Ligado: clique para desligar' : ''}`;
		c.addEventListener('click', () => { bossPrefs[key] = !bossPrefs[key]; bossPrefs.save?.(); drawList(); });
		return c;
	};
	const sort = el('select', 'cw-fila-modo cw-boss-sort');
	for (const [v, label] of BOSS_SORTS) sort.append(new Option(label, v));
	sort.value = bossPrefs.sort;
	sort.addEventListener('keydown', event => event.stopPropagation());
	sort.addEventListener('change', () => { bossPrefs.sort = sort.value; bossPrefs.save?.(); drawList(); });
	const manage = el('button', `cw-fchip manage${chefeManageOpen ? ' on' : ''}`, '✎ Indicar chefes');
	manage.title = 'Indicar monstros como chefe (ou tirar): vale para a aba, o Álbum, o Atlas e o Auto Caça';
	manage.addEventListener('click', () => { chefeManageOpen = !chefeManageOpen; drawList(); });
	bar.append(UiTheme.search(search), el('span', 'cw-flab', 'Filtros'), chip('alive', '● Só vivos', 'Mostra só quem está vivo agora (com o mapa vazio, o chefe nasce assim que alguém entra)'),
		chip('fav', '★ Favoritos', 'Só os favoritos (estrela no cartão)'), chip('withCard', 'Só com carta', 'Esconde quem não tem carta'),
		chip('card', 'Carta faltando', 'Só quem tem carta que ainda falta completar no Álbum'), sort);
	if (view === 'all' || view === 'chefe') bar.append(manage);
	// aviso de nascimento e rastreador
	const opts = el('div', 'cw-mvp-opts');
	const onlyFav = el('input');
	onlyFav.type = 'checkbox';
	onlyFav.checked = mvpPrefs.notify === 'fav';
	onlyFav.addEventListener('change', () => { mvpPrefs.notify = onlyFav.checked ? 'fav' : 'all'; mvpPrefs.save?.(); });
	const lab = el('label', 'cw-mvp-check');
	lab.title = 'Quando um MVP nasce aparece um aviso no topo da tela. Marcado: só dos favoritos.';
	lab.append(onlyFav, el('span', '', 'Avisar nascimento de MVP só dos favoritos'));
	const trk = el('button', 'cw-btn small' + (mvpPrefs.trackHidden ? '' : ' on'), 'Rastreador de favoritos');
	trk.title = 'Janela flutuante com o respawn dos MVPs e chefes favoritos';
	trk.addEventListener('click', () => { CacadasMvpTracker.setHidden(!mvpPrefs.trackHidden); drawList(); });
	const wid = el('button', 'cw-btn small' + (CacadasAbates.isOff() ? '' : ' on'), 'Contagem no mapa');
	wid.title = 'Quadro que aparece ao entrar num mapa por abates, com o que falta matar';
	wid.addEventListener('click', () => { CacadasAbates.setOff(!CacadasAbates.isOff()); drawList(); });
	opts.append(lab, trk, wid);
	list.append(seg, bar);
	if (chefeManageOpen && (view === 'all' || view === 'chefe')) drawChefeManage(list);
	drawMvphBar(list);
	list.append(opts);

	// cartões
	const entries = bossVisibleEntries();
	// quantos os filtros esconderam: linha sempre no lugar, senão falta gente na lista e ninguém sabe por quê
	const total = bossEntries().length, somem = total - entries.length, ligados = BOSS_FILTERS.filter(([k]) => bossPrefs[k]);
	const cont = el('div', 'cw-boss-cont');
	const limpa = el('button', 'cw-btn small', 'Limpar filtros');
	limpa.disabled = !ligados.length;
	limpa.addEventListener('click', () => { for (const [k] of ligados) bossPrefs[k] = false; bossPrefs.save?.(); drawList(); });
	cont.append(el('span', somem ? 'on' : '', somem ? `Mostrando ${entries.length} de ${total}: ${ligados.length > 1 ? 'os filtros' : 'o filtro'} ${ligados.map(x => `“${x[1]}”`).join(', ')} ${ligados.length > 1 ? 'esconderam' : 'escondeu'} ${somem}.` : `Mostrando todos: ${total}.`), limpa);
	list.append(cont);
	const mainTitle = view === 'chefe' ? 'Chefes' : view === 'mvp' ? 'Nascem em mapas' : 'MVPs e chefes';
	if (view === 'abates' && !abData.at) list.append(el('div', 'cw-empty', abData.erro || 'Lendo as contagens...'));
	const ordText = BOSS_SORTS.find(s => s[0] === bossPrefs.sort)?.[1].replace('Ordem: ', 'ordem: ') || '';
	const SECTIONS = [
		['fav', '★ Favoritos', 'no topo e no rastreador', 'fav', false],
		['main', mainTitle, view === 'all' ? `${ordText} · selo MVP ou CHEFE em cada um` : ordText, '', false],
		['abates', 'Por abates', 'aparecem depois de matar monstros no mapa; a contagem fica guardada', '', false],
		['inst', 'MVPs de instância e condições especiais', 'clique para ver como encontrar', 'common', true],
		['bando', 'Chefes em bando', 'classe Boss que nasce em grupo de 6 ou mais por mapa', 'common', true],
		['fora', 'Chefes sem teleporte', 'castelo, calabouço de guilda ou quest', 'common', true]
	];
	const rows = el('div', 'cw-boss-rows');
	for (const [key, title, sub, cls, fold] of SECTIONS) {
		const items = entries.filter(e => (entryFav(e) ? 'fav' : e.sec) === key);
		if (!items.length) continue;
		const head = el('div', 'cw-section' + (cls ? ' ' + cls : '') + (fold ? ' fold' : ''));
		head.dataset.section = key;
		const open = !fold || bossPrefs[key] || !!mvpQuery.trim();
		head.append(el('span', '', `${fold ? (open ? '▾ ' : '▸ ') : ''}${title}`), el('small', '', fold ? `${items.length} · ${sub}` : sub));
		if (fold) head.addEventListener('click', () => { bossPrefs[key] = !bossPrefs[key]; bossPrefs.save?.(); drawList(); });
		rows.append(head);
		if (!open) continue;
		const grid = el('div', 'cw-boss-grid');
		grid.dataset.section = key;
		for (const e of items) grid.append(bossCell(e));
		rows.append(grid);
	}
	const empty = el('div', 'cw-empty', bossPrefs.alive || bossPrefs.fav || bossPrefs.card || bossPrefs.withCard
		? `Nenhum ${view === 'chefe' ? 'chefe' : view === 'mvp' ? 'MVP' : view === 'abates' ? 'mapa' : 'MVP ou chefe'} com esses filtros.` : view === 'abates' && !abData.at ? '' : 'Nada encontrado.');
	const filter = () => {
		const q = mvpQuery.trim();
		let n = 0;
		for (const grid of rows.querySelectorAll('.cw-boss-grid')) {
			let seen = 0;
			for (const c of grid.children) {
				const ok = bossMatches(c._boss, q);
				c.style.display = ok ? '' : 'none';
				seen += ok ? 1 : 0;
			}
			grid.style.display = seen ? '' : 'none';
			const head = rows.querySelector(`.cw-section[data-section="${grid.dataset.section}"]`);
			if (head) head.style.display = seen ? '' : 'none';
			n += seen;
		}
		for (const head of rows.querySelectorAll('.cw-section.fold')) if (!rows.querySelector(`.cw-boss-grid[data-section="${head.dataset.section}"]`)) head.style.display = q ? 'none' : '';
		empty.style.display = n || rows.querySelector('.cw-section.fold:not([style*="none"])') ? 'none' : '';
		refreshMarkButtons();
	};
	search.addEventListener('input', () => {
		const was = !!mvpQuery.trim();
		mvpQuery = search.value;
		// com busca as seções recolhidas abrem: redesenha quando a busca começa ou some
		if (was !== !!mvpQuery.trim()) { bossRefocus = true; drawList(); return; }
		filter();
	});
	list.append(rows, empty);
	filter();
	if (bossRefocus) { bossRefocus = false; search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
	bossDrawnSig = bossSignature();
	// nada escolhido (ou o escolhido sumiu da lista): o primeiro visível
	if (selected.tab === 'mvp' && !bossOf(selected.key) && entries.length) {
		const first = rows.querySelector('.cw-boss:not([style*="none"])')?._boss || entries[0];
		selected = { tab: 'mvp', index: -1, key: first.key };
		setSprite(first.m.mob);
		rows.querySelector(`.cw-boss[data-key="${first.key}"]`)?.classList.add('selected');
		drawDetail();
	}
}
// Drops do MVP com a chance do servidor e a com os bônus do personagem (#167), em 0,001%.
// Vêm do Bestiário (@bestui get, a mesma conta do @mobinfo); sem ele, do NPC das Caçadas (mobdrops, só a do servidor).
const dropCache = new Map();
window.addEventListener('ro-drops', () => dropCache.clear());   // drops editados no jogo (#942)
function parseReply(text) {
	const s = String(text), cut = s.indexOf('|');
	if (s.slice(0, cut) !== 'ok') throw Error(s.slice(cut + 1));
	return s.slice(cut + 1);
}
function loadDrops(mob) {
	if (!dropCache.has(mob)) {
		const p = (ask ? Promise.resolve(ask('bestui', `get ${mob}`, 8000)) : Promise.reject(Error('sem servidor')))
			.then(text => JSON.parse(parseReply(text)).drops.map(([id, rate, , mine = rate]) => ({ id, rate, mine })))
			.catch(() => Promise.resolve(ask(CMD, `mobdrops ${mob}`, 8000)).then(text => {
				const r = String(text).split('|');
				if (r[0] !== 'ok') return [];
				return (r[2] || '').split(',').filter(Boolean).map(t => { const [id, rate] = t.split(':').map(Number); return { id, rate: rate * 10, mine: rate * 10 }; });
			}))
			.catch(() => { dropCache.delete(mob); return []; });
		dropCache.set(mob, p);
	}
	return dropCache.get(mob);
}
function mvpDrops(m) {
	const box = el('div', 'cw-drops');
	box.append(el('div', 'cw-note', 'Lendo os drops...'));
	loadDrops(m.mob).then(list => {
		if (!list.length) { box.replaceChildren(el('div', 'cw-note', 'Sem drops.')); return; }
		box.replaceChildren();
		for (const d of list) {
			const chip = el('span', 'cw-drop' + (d.id === m.card ? ' card' : ''));
			chip.append(itemIconImg(d.id), el('span', 'cw-drop-name', DB.getItemInfo(d.id)?.identifiedDisplayName || `#${d.id}`), el('b', '', DropChance.text(d.rate, d.mine, 'm')));
			ItemTooltip.attach(chip, d.id);
			chip.addEventListener('contextmenu', event => { ItemTooltip.hide(); showItemInfo(d.id, event); });
			box.append(chip);
		}
	});
	return box;
}
function mapInfo(map, mvp) {
	const box = el('div', 'cw-mapinfo');
	box.append(el('div', 'cw-note', 'Lendo os dados do mapa...'));
	loadMapMobs(map).then(list => {
		box.replaceChildren();
		const head = el('div', 'cw-detail-meta');
		if (list.length) {
			const lo = Math.min(...list.map(m => m.lv)), hi = Math.max(...list.map(m => m.lv));
			head.append(el('span', 'cw-lv', lo === hi ? `Monstros Nv ${lo}` : `Monstros Nv ${lo}–${hi}`),
				el('span', 'cw-lv', `${fmt(list.reduce((s, m) => s + m.qty, 0))} no mapa`));
		}
		head.append(el('span', 'cw-lv mvpq', `${mvp.qty}× ${mobName(mvp.mob)}`));
		box.append(head);
		if (!list.length) { box.append(el('div', 'cw-note', 'Sem lista de monstros comuns para este mapa (só o MVP e poucos lacaios).')); return; }
		loadMobs(list.map(m => m.id));
		const grid = el('div', 'cw-map-mobs');
		for (const m of list) {
			const row = el('button', 'cw-map-mob');
			if (m.id === spriteMob) row.classList.add('selected');
			row.append(el('span', 'cw-obj-name', mobName(m.id)), el('span', 'cw-lv', `Nv ${m.lv}`), el('span', 'cw-obj-count', `${m.qty}×`));
			row.addEventListener('click', () => { hideMobTip(); setSprite(m.id); drawDetail(); });
			mobTip(row, m.id);
			grid.append(row);
		}
		box.append(grid);
	});
	return box;
}
// ---- Detalhe e teleporte do chefe (#404) ----
const chefeMapSel = new Map();   // chefe -> mapa escolhido no detalhe
function drawChefeDetail(c) {
	const body = $('.cw-detail-body'), actions = $('.cw-detail-actions');
	const warpMaps = c.maps.filter(x => x.warp);
	const mapSel = c.maps.find(x => x.map === chefeMapSel.get(c.mob)) || warpMaps.find(x => chefeAlive(x) > 0) || warpMaps[0] || c.maps[0] || null;
	$('.cw-stage-label').textContent = spriteMob && spriteMob !== c.mob
		? `${mobName(spriteMob)}${mobCache.get(mobKey(spriteMob))?.lv ? ` · Nv ${mobCache.get(mobKey(spriteMob)).lv}` : ''}`
		: `Chefe ${mobName(c.mob)} · Nv ${c.lv}`;
	if (mapSel) $('.cw-stage-map').append(minimap(mapSel.map, 'cw-stage-minimap'));
	{
		const t = el('div', 'cw-detail-title');
		t.append(starButton(c.mob), document.createTextNode(mobName(c.mob)));
		body.append(t);
	}
	const b = chefeBadge(c);
	const where = el('div', 'cw-detail-where', `Chefe${chefeData.add.has(c.mob) ? ' indicado por você' : ''} · nasce em ${c.maps.length} mapa${c.maps.length === 1 ? '' : 's'}${c.grp === 1 ? ' · em bando' : c.grp === 2 ? ' · sem teleporte' : ''} `);
	const wb = el('span', 'cw-rs small ' + b.cls, b.text);
	wb.dataset.bk = 'all';
	where.append(wb);
	body.append(where);
	if (spriteMob !== c.mob) {
		const back = el('button', 'cw-btn small', `◂ Voltar ao ${mobName(c.mob)}`);
		back.addEventListener('click', () => { setSprite(c.mob); drawDetail(); });
		body.append(back);
	}
	body.append(el('div', 'cw-heading', 'Ficha'));
	body.append(bossStats(c.mob, ''));
	if (c.card) {
		body.append(el('div', 'cw-heading', 'Carta'));
		const line = cardLine(c.card);
		if (chefeData.miss.has(c.card)) line.append(el('span', 'cw-kind wk', 'Falta no Álbum'));
		body.append(line);
	}
	body.append(el('div', 'cw-heading', 'Onde nasce'));
	const maps = el('div', 'cw-mvp-maps');
	for (const x of c.maps) {
		const row = el('button', 'cw-mvp-map' + (x === mapSel ? ' selected' : ''));
		const name = el('span', 'cw-obj-name');
		name.append(el('span', '', mapName(x.map)));
		const xb = chefeBadge(c, [x]);
		const xs = el('span', 'cw-rs small ' + xb.cls, xb.text);
		xs.dataset.bk = `map:${x.map}`;
		name.append(xs, el('small', 'cw-map-total', chefeTotal([x])));
		if (!x.warp) name.append(el('span', 'cw-rs small off', 'sem teleporte'));
		const mini = minimap(x.map, 'cw-mvp-map-mini');
		mini.dataset.map = x.map;
		row.append(mini, name, el('span', 'cw-obj-count', `${x.total}×`));
		row.addEventListener('click', () => { chefeMapSel.set(c.mob, x.map); drawDetail(); });
		row.addEventListener('dblclick', () => chefeWarp(c, x.map));
		maps.append(row);
	}
	body.append(maps);
	if (mapSel) {
		body.append(el('div', 'cw-note', 'O respawn dos chefes é o do jogo: ao reiniciar o servidor todos voltam vivos. Mapa sem ninguém conta como vivo, porque o chefe nasce quando alguém entra.'));
		body.append(el('div', 'cw-heading', `Mapa ${mapSel.map}`));
		body.append(mapInfo(mapSel.map, { mob: c.mob, qty: mapSel.total }));
	}
	body.append(el('div', 'cw-heading', 'Drops'));
	body.append(mvpDrops(c));
	if (mapSel) {
		const go = el('button', 'cw-btn go', `➜ Ir caçar em ${mapSel.map}${mvpData.cost ? ` (${compact(mvpData.cost)} z)` : ''}`);
		go.disabled = !mvpData.tp || !mapSel.warp;
		go.title = !mvpData.tp ? 'O teleporte das caçadas está desligado nas configurações do mod.' : !mapSel.warp ? 'Esse mapa não aceita teleporte (castelo, guilda ou quest).' : mapName(mapSel.map);
		go.addEventListener('click', () => chefeWarp(c, mapSel.map));
		actions.append(go);
	}
	if (warpMaps.length) {
		const on = mvph.chefe.ids.includes(c.mob);
		const bot = el('button', 'cw-btn', on ? '🤖 Tirar do bot' : '🤖 Caçar com o bot');
		bot.title = on ? 'Tirar da caça com o bot' : 'Pôr na caça com o bot (botão ▶ na barra do bot)';
		bot.addEventListener('click', () => mvphAsk(`mvph-set 2 ${c.mob} ${on ? 0 : 1}`).then(() => drawDetail()));
		actions.append(bot);
	}
	const best = el('button', 'cw-btn', '📖 Bestiário');
	best.addEventListener('click', () => BestiarioWindow.showMob(c.mob));
	actions.append(best);
	// #411: tirar da base (2 cliques). O indicado volta a monstro comum; o de classe Boss sai da lista de chefes.
	const mine = chefeData.add.has(c.mob);
	const out = confirmButton(mine ? 'Tirar a indicação' : 'Não é chefe', mine ? 'Clique de novo para tirar' : 'Clique de novo: deixa de ser chefe', 'cw-btn danger',
		() => chefeSet(c.mob, mine ? 0 : 2, `${mobName(c.mob)} não é mais chefe. Volta pelo "✎ Indicar chefes".`));
	out.title = 'Deixa de ser chefe em tudo (aba, Álbum, Atlas e Auto Caça). A carta dele pode passar a pedir mais cópias no Álbum.';
	actions.append(out);
}
async function chefeWarp(c, map) {
	if (!ask) { message('Servidor indisponível.', 'error'); return; }
	if (!mvpData.tp) { message('O teleporte das caçadas está desligado nas configurações do mod.', 'error'); return; }
	const x = c.maps.find(y => y.map === map);
	if (!x?.warp) { message('Esse mapa não aceita teleporte (castelo, guilda ou quest).', 'error'); return; }
	const mode = await askGoMode({ map, type: 1, objectives: [{ id: c.mob }] }, -1, {
		chefe: true,
		dead: chefeAlive(x) === 0,
		note: ` ${chefeBadge(c, [x]).text}. O bot não para sozinho depois de matar o chefe.${mvph.on ? ' Ir com o bot desliga a "Caça com o bot".' : ''}`
	});
	if (!mode) return;
	if (mode !== 'manual') {
		try {
			if (mvph.on) { parseMvph(await ask('botui', 'mvph-parar', 6000)); drawList(); }
			const r = String(await ask('botui', `cacada ${mode === 'alvos' ? 2 : 1} ${map} -1 ${c.mob}`, 6000));
			if (!r.startsWith('ok')) throw Error(r.split('|')[1] || 'o bot não aceitou o pedido');
		} catch (error) { message(`Auto Caça: ${error.message}`, 'error'); return; }
	}
	message('Teleportando...');
	try {
		const p = String(await ask(CMD, `chfwarp ${c.mob} ${map}`, 8000)).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Não foi possível teleportar.');
		message(`Boa caçada! ${mobName(c.mob)} em ${mapName(map)}.`, 'ok');
	} catch (error) { message(error.message, 'error'); }
}
/** Ficha, Como encontrar, Carta, Onde nasce, Respawn, Mapa e Drops de um MVP (aba Chefões e aba Fragmentos, épico 57). */
function mvpBlocks(m, body, mapSel, place) {
	body.append(el('div', 'cw-heading', 'Ficha'));
	body.append(bossStats(m.mob, ''));
	if (place) body.append(el('div', 'cw-heading', 'Como encontrar'), el('div', 'cw-note', place.text));
	if (m.card) {
		body.append(el('div', 'cw-heading', 'Carta'));
		const line = cardLine(m.card);
		const fr = fragsOf(m.mob);
		line.append(el('span', 'cw-kind wk' + (fr >= week.need ? ' s3' : ''), `Fragmentos ${fr}/${week.need}`));
		body.append(line);
	}
	if (m.maps.length) {
		body.append(el('div', 'cw-heading', 'Onde nasce'));
		const maps = el('div', 'cw-mvp-maps');
		for (const x of m.maps) {
			const b = el('button', 'cw-mvp-map' + (x === mapSel ? ' selected' : ''));
			const name = el('span', 'cw-obj-name');
			name.append(el('span', '', mapName(x.map)));
			const xb = respawnBadge(spawnsOf(m.mob, x.map));
			if (xb) {
				const xs = el('span', 'cw-rs small ' + xb.cls, xb.text);
				xs.dataset.bk = `map:${x.map}`;
				name.append(xs, el('small', 'cw-map-total', respawnTotal(spawnsOf(m.mob, x.map))));
			}
			b.append(minimap(x.map, 'cw-mvp-map-mini'), name, el('span', 'cw-obj-count', `${x.qty}×`));
			b.addEventListener('click', () => { mvpMapSel.set(m.mob, x.map); drawDetail(); });
			b.addEventListener('dblclick', () => mvpWarp(m, x.map));
			maps.append(b);
		}
		body.append(maps);
		body.append(el('div', 'cw-heading', `Respawn em ${mapSel.map}`));
		body.append(respawnInfo(spawnsOf(m.mob, mapSel.map)));
		body.append(el('div', 'cw-heading', `Mapa ${mapSel.map}`));
		body.append(mapInfo(mapSel.map, { mob: m.mob, qty: mapSel.qty }));
	}
	body.append(el('div', 'cw-heading', 'Drops'));
	body.append(mvpDrops(m));
}
function drawMvpDetail() {
	const box = $('.cw-detail');
	const boss = selected.tab === 'mvp' ? bossOf(selected.key) : null;
	const m = boss?.kind === 'mvp' ? boss.m : null;
	const sig = bossDetailSignature();
	if (boss && sig === bossDetailSig && $('.cw-detail-body').childElementCount) { refreshBossDetail(); return; }
	bossDetailSig = boss ? sig : '';
	box.classList.toggle('empty', !boss);
	const body = $('.cw-detail-body');
	body.replaceChildren();
	const actions = $('.cw-detail-actions');
	actions.replaceChildren();
	$('.cw-stage-map').replaceChildren();
	$('.cw-stage').classList.remove('map-only');
	hideMobTip();
	if (boss?.kind === 'chefe') { drawChefeDetail(boss.m); return; }
	if (boss?.kind === 'abates') { drawAbDetail(boss); return; }
	if (!m) { $('.cw-stage-label').textContent = mvpData.loaded || chefeData.loaded ? 'Escolha um MVP ou chefe na grade.' : 'Lendo os MVPs e chefes...'; setSprite(0); return; }
	const mapSel = m.maps.find(x => x.map === mvpMapSel.get(m.mob)) || m.maps[0] || null, place = MVP_PLACE.get(m.mob);
	$('.cw-stage-label').textContent = spriteMob && spriteMob !== m.mob
		? `${mobName(spriteMob)}${mobCache.get(mobKey(spriteMob))?.lv ? ` · Nv ${mobCache.get(mobKey(spriteMob)).lv}` : ''}`
		: `MVP ${mobName(m.mob)} · Nv ${m.lv}`;
	if (mapSel) $('.cw-stage-map').append(minimap(mapSel.map, 'cw-stage-minimap'));

	{
		const t = el('div', 'cw-detail-title');
		t.append(starButton(m.mob), document.createTextNode(mobName(m.mob)));
		body.append(t);
	}
	body.append(el('div', 'cw-detail-where', m.maps.length ? `Nasce em ${m.maps.length} mapa(s)` : MVP_PLACE.has(m.mob) ? 'Instância ou condição especial' : 'Nenhum lugar do jogo cria este MVP.'));
	if (spriteMob !== m.mob) {
		const back = el('button', 'cw-btn small', `◂ Voltar ao ${mobName(m.mob)}`);
		back.addEventListener('click', () => { setSprite(m.mob); drawDetail(); });
		body.append(back);
	}
	mvpBlocks(m, body, mapSel, place);

	if (mapSel) {
		const go = el('button', 'cw-btn go', `Ir caçar em ${mapSel.map}${mvpData.cost ? ` (${compact(mvpData.cost)} z)` : ''}`);
		go.disabled = !mvpData.tp;
		go.title = mvpData.tp ? mapName(mapSel.map) : 'O teleporte das caçadas está desligado nas configurações do mod.';
		go.addEventListener('click', () => mvpWarp(m, mapSel.map));
		actions.append(go);
	}
	if (place?.go) {
		const go = el('button', 'cw-btn go', 'Ir até a entrada');
		go.title = mapName(place.go[0]);
		go.addEventListener('click', async () => {
			try {
				const r = String(await ask('questui', `go ${place.go.join(' ')}`, 8000)).split('|');
				if (r[0] !== 'ok') throw Error(r[1] || 'Não foi possível teleportar.');
				message(`Boa caçada! ${mobName(m.mob)}.`, 'ok');
			} catch (error) { message(error.message, 'error'); }
		});
		actions.append(go);
	}
	if (place?.guide) {
		const guide = el('button', 'cw-btn', 'Guia de Quests');
		guide.addEventListener('click', () => GuiaQuestsWindow.open());
		actions.append(guide);
	}
}
// ---- Detalhe e teleporte de um mapa por abates (#1590) ----
/** Textos que mudam a cada abate: trocados no lugar (refreshAbDetail). */
function refreshAbDetail(d) {
	const body = $('.cw-detail-body'), poe = (s, t) => { const n = body.querySelector(s); if (n && n.textContent !== t) n.textContent = t; };
	const st = abState(d), rs = body.querySelector('.cw-ab-rs');
	if (rs) { rs.className = `cw-rs small cw-ab-rs ${st.cls}`; rs.textContent = st.text; }
	const pb = body.querySelector('.cw-ab-total');
	if (pb) { pb.style.setProperty('--v', `${abPct(d)}%`); pb.classList.toggle('ok', !!d.b || d.f >= d.n); }
	poe('.cw-ab-total span', `${fmt(d.f)} / ${fmt(d.n)}`);
	if (d.c) for (const raw of d.t) {
		const t = abTipo(d, raw), row = body.querySelector(`.cw-ab-row[data-id="${t.id}"]`);
		if (!row) continue;
		row.classList.toggle('ok', t.pronto);
		const ct = row.querySelector('.cw-obj-count'), txt = `${t.mini ? '⚔ mini-chefe vivo · ' : ''}${t.text}`;
		if (ct.textContent !== txt) ct.textContent = txt;
		const p = row.querySelector('.ui-progress');
		p.style.setProperty('--v', `${t.pct}%`);
		p.classList.toggle('ok', t.pronto);
	}
}
function drawAbDetail(e) {
	const { m } = e, d = m.ab, body = $('.cw-detail-body'), actions = $('.cw-detail-actions');
	const place = MVP_PLACE.get(AB[m.map].mobs[0]);
	$('.cw-stage-label').textContent = spriteMob && spriteMob !== m.mob ? mobName(spriteMob) : `${entryName(e)} · Nv ${m.lv}`;
	$('.cw-stage-map').append(minimap(m.map, 'cw-stage-minimap'));
	const t = el('div', 'cw-detail-title');
	if (canFav(e)) t.append(starButton(m.mob));
	t.append(document.createTextNode(entryName(e)));
	body.append(t);
	const where = el('div', 'cw-detail-where', `${mapName(m.map)} `);
	where.append(el('span', 'cw-rs small cw-ab-rs'));
	body.append(where);
	if (d.a) body.append(el('div', 'cw-note', `Este personagem ainda não entra neste mapa. Falta: ${d.a}.`));
	body.append(el('div', 'cw-heading', 'Contagem'));
	const total = el('div', 'ui-progress lg cw-ab-total');
	total.append(el('i'), el('span'));
	body.append(total);
	if (d.c) {
		for (const x of abOrdem(d)) {
			const row = el('div', 'cw-ab-row'), nm = el('span', 'cw-obj-name', mobName(x.id)), pb = el('div', 'ui-progress');
			row.dataset.id = x.id;
			pb.append(el('i'));
			row.append(nm, el('span', 'cw-obj-count'), pb);
			mobTip(nm, x.id);
			body.append(row);
		}
	} else body.append(el('div', 'cw-note', `Contam: ${d.t.map(x => mobName(x[0])).join(', ')}.`));
	const regra = [d.rod > 1 ? `Cada ${d.meta} abates de um tipo soltam o mini-chefe dele, que também precisa morrer. São ${d.rod} rodadas de cada.`
		: d.c ? `Mate ${d.meta} de cada um. O que passar da meta num tipo não vale para outro.` : `Mate ${fmt(d.meta)} no total.`,
	d.ch ? `Com a contagem completa, cada abate tem ${d.ch}% de chance de chamar o chefe.` : 'Com a contagem completa, o chefe nasce onde caiu o último monstro.',
	d.em ? `Depois que ele morre, a ${abTotal(d)} começa; os abates nesse tempo já contam para o próximo.` : 'Não há espera depois que ele morre.',
	'A contagem e o chefe vivo continuam mesmo reiniciando o servidor.'];
	body.append(el('div', 'cw-note', regra.join(' ')));
	if (d.u) body.append(el('div', 'cw-note', `Derrotado ${fmt(d.z)} vez(es); a última há ${dur(serverNow() - d.u)}.`));
	if (AB[m.map].mobs.length > 1) {
		body.append(el('div', 'cw-heading', d.bs.length > 1 ? 'Quem pode nascer' : 'Chefes, um de cada vez'));
		const quem = el('div', 'cw-ab-quem');
		for (const id of AB[m.map].mobs) {
			const b = el('button', `cw-btn small${d.b?.[0] === id || (!d.b && d.bs.length === 1 && d.bs[0] === id) ? ' on' : ''}`, mobName(id));
			b.addEventListener('click', () => { hideMobTip(); setSprite(id); drawDetail(); });
			mobTip(b, id);
			quem.append(b);
		}
		body.append(quem);
	}
	if (place) body.append(el('div', 'cw-heading', 'Como chegar'), el('div', 'cw-note', place.text));
	const foco = spriteMob && AB[m.map].mobs.includes(spriteMob) ? spriteMob : m.varios ? 0 : m.mob;
	if (foco) {
		const info = mvpData.byMob.get(foco) || { mob: foco, card: 0 };
		body.append(el('div', 'cw-heading', m.varios || foco !== m.mob ? `Ficha: ${mobName(foco)}` : 'Ficha'), bossStats(foco, ''));
		if (info.card) body.append(el('div', 'cw-heading', 'Carta'), cardLine(info.card));
		body.append(el('div', 'cw-heading', 'Drops'), mvpDrops(info));
	}
	refreshAbDetail(d);

	const go = el('button', 'cw-btn go', `➜ Ir caçar em ${m.map}${mvpData.cost ? ` (${compact(mvpData.cost)} z)` : ''}`);
	go.disabled = !mvpData.tp || !!d.a;
	go.title = d.a ? `Falta: ${d.a}` : mvpData.tp ? mapName(m.map) : 'O teleporte das caçadas está desligado nas configurações do mod.';
	go.addEventListener('click', () => abWarp(m));
	actions.append(go);
	const on = botHas(e), bot = el('button', 'cw-btn', on ? '🤖 Tirar do bot' : '🤖 Caçar com o bot');
	bot.disabled = !on && !canBot(e);
	bot.title = on ? 'Tirar da caça por abates' : 'Pôr na caça por abates (botão ▶ na barra do bot)';
	bot.addEventListener('click', () => botToggle(e).then(() => drawDetail()));
	actions.append(bot);
	if (d.a && place?.go) {
		const ent = el('button', 'cw-btn go', 'Ir até a entrada');
		ent.title = mapName(place.go[0]);
		ent.addEventListener('click', async () => {
			try {
				const r = String(await ask('questui', `go ${place.go.join(' ')}`, 8000)).split('|');
				if (r[0] !== 'ok') throw Error(r[1] || 'Não foi possível teleportar.');
				message(`Indo para ${mapName(place.go[0])}.`, 'ok');
			} catch (error) { message(error.message, 'error'); }
		});
		actions.append(ent);
	}
	if (foco) {
		const best = el('button', 'cw-btn', '📖 Bestiário');
		best.addEventListener('click', () => BestiarioWindow.showMob(foco));
		actions.append(best);
	}
}
async function abWarp(m) {
	const d = abData.maps.get(m.map);
	if (!ask || !d) { message('Servidor indisponível.', 'error'); return; }
	if (d.a) { message(`Este personagem ainda não entra em ${mapName(m.map)}. Falta: ${d.a}.`, 'error'); return; }
	if (!mvpData.tp) { message('O teleporte das caçadas está desligado nas configurações do mod.', 'error'); return; }
	const mode = await askGoMode({ map: m.map, type: 1, objectives: [] }, -1, { abates: true, note: ` ${abState(d).text} · ${abTotal(d)}.` });
	if (!mode) return;
	if (mode === 'contagem') {   // o servidor leva e o bot para sozinho quando o chefe cair
		await mvphAsk(`mvph-iniciar 3 ${m.map}`, `Bot a caminho de ${mapName(m.map)}. Ele para quando o chefe cair.`);
		return;
	}
	if (mvph.on) await mvphAsk('mvph-parar');   // a caça ligada levaria o personagem para outro mapa
	message('Teleportando...');
	try {
		const p = String(await ask(CMD, `abwarp ${m.map}`, 8000)).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Não foi possível teleportar.');
		message(`Boa caçada em ${mapName(m.map)}!`, 'ok');
	} catch (error) { message(error.message, 'error'); }
}
/** Sem mapa nem lugar são cópias de evento que nenhum script cria: só aparecem se forem favoritas ou tiverem fragmentos. */
function mvpListed(m) { return m.maps.length > 0 || MVP_PLACE.has(m.mob) || isFav(m.mob) || fragsOf(m.mob) > 0; }
async function mvpWarp(m, map) {
	if (!ask) { message('Servidor indisponível.', 'error'); return; }
	if (!mvpData.tp) { message('O teleporte das caçadas está desligado nas configurações do mod.', 'error'); return; }
	const rows = spawnsOf(m.mob, map), badge = respawnBadge(rows);
	const mode = await askGoMode({ map, type: 1, objectives: [{ id: m.mob }] }, -1, {
		dead: rows.length > 0 && !rows.some(r => r.st === 1),
		note: `${badge ? ` ${badge.text}.` : ''} O bot não para sozinho depois de matar o MVP.${mvph.on ? ' Ir com o bot desliga a "Caça com o bot".' : ''}`
	});
	if (!mode) return;
	if (mode !== 'manual') {
		try {
			// a caça de MVPs ligada levaria o personagem para outro mapa
			if (mvph.on) { parseMvph(await ask('botui', 'mvph-parar', 6000)); drawList(); }
			const r = String(await ask('botui', `cacada ${mode === 'alvos' ? 2 : 1} ${map} -1 ${m.mob}`, 6000));
			if (!r.startsWith('ok')) throw Error(r.split('|')[1] || 'o bot não aceitou o pedido');
		} catch (error) { message(`Auto Caça: ${error.message}`, 'error'); return; }
	}
	message('Teleportando...');
	try {
		const p = String(await ask(CMD, `mvpwarp ${m.mob} ${map}`, 8000)).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Não foi possível teleportar.');
		message(`Boa caçada! ${mobName(m.mob)} em ${mapName(map)}.`, 'ok');
	} catch (error) { message(error.message, 'error'); }
}

// ---------------------------------------------------------------------------
// "Ir caçar": escolher como (F9b-1 do Auto Caça)
//   Manual            — só teleporta;
//   Bot automático    — teleporta e liga o bot nos monstros da caçada e nos marcados do mapa;
//   Bot apenas alvos  — idem, só nos monstros da caçada. Nenhum dos dois muda a lista salva do mapa (#1626).
// O pedido vai antes para o bot (@botui cacada ...): o servidor guarda e liga o bot quando o teleporte chegar.
// ---------------------------------------------------------------------------
const GO_MODES = [
	['manual', 'Manual', 'Só teleporta para lá. O bot fica como está.'],
	['auto', 'Bot automático', 'Teleporta e já chega com o bot ligado. Caça os monstros da caçada e os marcados na lista do bot para esse mapa.'],
	['alvos', 'Bot apenas alvos', 'Teleporta e liga o bot SÓ nos monstros da caçada. A sua lista de monstros do mapa não muda.']
];
const MVP_GO_MODES = [
	GO_MODES[0],
	['auto', 'Bot automático', 'Teleporta e já chega com o bot ligado. Caça o MVP e os outros monstros marcados na lista do bot para esse mapa.'],
	['alvos', 'Bot apenas o MVP', 'Teleporta e liga o bot SÓ no MVP. A sua lista de monstros do mapa não muda.']
];

const CHEFE_GO_MODES = [
	GO_MODES[0],
	['auto', 'Bot automático', 'Teleporta e já chega com o bot ligado. Caça o chefe e os outros monstros marcados na lista do bot para esse mapa.'],
	['alvos', 'Bot apenas o chefe', 'Teleporta e liga o bot SÓ no chefe. A sua lista de monstros do mapa não muda.']
];

const AB_GO_MODES = [
	GO_MODES[0],
	['contagem', 'Bot completa a contagem', 'O bot vai para lá, mata só os monstros que faltam e depois o chefe. Quando o chefe cair, ele para. A sua lista de monstros do mapa não muda.']
];

/** Quem está no jogo no grupo de personagens (a barra do Grupo guarda o estado). */
const doGrupo = () => UIManager.getComponent('GrupoWidget')?.estado?.()?.g || [];
/** #1552: cada aba lembra se o teleporte dela é sozinho; Chefões começa sozinho só se você escolher. */
const vaiSozinho = aba => !!position.goSo?.[aba];
async function irComo(aba) {
	if (!vaiSozinho(aba) || !doGrupo().some(m => m[0] !== UIManager.getComponent('GrupoWidget')?.estado?.()?.me && (m[22] === 0 || m[22] === 3))) return;
	try { await rawAsk('grupoui', 'sozinho', 6000); } catch { /* sem resposta: vai com quem estiver */ }
}
/** `mvp` (aba Chefões): { note, dead, chefe, abates } — com ele morto, "apenas alvos" não teria o que caçar. */
function askGoMode(h, slot, mvp = null) {
	return new Promise(resolve => {
		const host = $('#CacadasWindow');
		host.querySelector('.cw-go-dialog')?.remove();
		const shade = el('div', 'cw-go-dialog');
		const box = el('div', 'cw-go-box');
		box.append(el('h4', '', `Ir caçar em ${mapName(h.map)}`));
		const mobs = h.type === 2 ? 'qualquer monstro do mapa' : h.objectives.map(o => mobName(o.id)).join(', ');
		box.append(el('p', 'cw-go-sub', mvp?.abates ? mvp.note.trim() : mvp ? `Alvo: ${mobs}.${mvp.note}` : `Alvos: ${mobs}.${slot >= 0 ? ' Com o bot, ele para quando a caçada completar.' : ' O bot não para sozinho nesta caçada.'}`));
		const done = async value => { shade.remove(); if (value) await irComo(tab); resolve(value); };
		if (doGrupo().length > 1 && !UIManager.getComponent('GrupoWidget')?.estado?.()?.v) {   // #1552; com um morador (#1605) você vai sempre sozinho: sozinho ou com o grupo, lembrado por aba
			const quem = el('div', 'cw-go-quem'), seg = el('span', 'ui-seg');
			quem.append(el('span', '', 'Quem vai'), seg);
			for (const [v, t, d] of [['grupo', 'Com o grupo', 'Quem está com você vai junto'], ['so', 'Sozinho', 'Quem está com você vai descansar. Chamar todos, na barra do Grupo, traz de volta']]) {
				const b = el('button', vaiSozinho(tab) === (v === 'so') ? 'on' : '', t);
				b.title = d;
				b.addEventListener('click', () => { (position.goSo ||= {})[tab] = v === 'so'; position.save?.(); seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
				seg.append(b);
			}
			box.append(quem);
		}
		for (const [key, label, hint] of mvp ? (mvp.abates ? AB_GO_MODES : mvp.chefe ? CHEFE_GO_MODES : MVP_GO_MODES) : GO_MODES) {
			const b = el('button', `cw-go-opt${key === position.goMode ? ' last' : ''}`);
			b.append(el('b', '', label), el('small', '', hint));
			if (mvp?.dead && key === 'alvos') { b.disabled = true; b.title = mvp.chefe ? 'O chefe está morto neste mapa' : 'O MVP está morto'; }
			b.addEventListener('click', () => { position.goMode = key; position.save?.(); done(key); });
			box.append(b);
		}
		const cancel = el('button', 'cw-btn cw-go-cancel', 'Cancelar');
		cancel.addEventListener('click', () => done(null));
		box.append(cancel);
		shade.addEventListener('mousedown', e => { if (e.target === shade) done(null); });
		shade.append(box);
		host.append(shade);
	});
}

async function doWarp(whichTab, index, h) {
	if (!ask) { message('Servidor indisponível.', 'error'); return; }
	const weeklyActive = whichTab === 'active' && index >= 50 && index < 60;
	const completedDaily = whichTab === 'active' && index >= 60;
	const slot = whichTab === 'active' && !completedDaily && h.wstate !== 4 ? index : whichTab === 'week' && h.wstate >= 1 && h.wstate <= 3 ? 50 + index : -1;
	const mode = await askGoMode(h, slot);
	if (!mode) return;
	if (mode !== 'manual') {
		const mobs = h.type === 2 ? '0' : h.objectives.map(o => o.id).filter(Boolean).join(',') || '0';
		try {
			const r = String(await ask('botui', `cacada ${mode === 'alvos' ? 2 : 1} ${h.map} ${slot} ${mobs}`, 6000));
			if (!r.startsWith('ok')) throw Error(r.split('|')[1] || 'o bot não aceitou o pedido');
		} catch (error) {
			message(`Auto Caça: ${error.message}`, 'error');
			return;
		}
	}
	message('Teleportando...');
	try {
		const where = whichTab === 'board' ? 'b' : whichTab === 'week' || weeklyActive ? 'w' : completedDaily ? 'd' : 'a';
		const warpIndex = weeklyActive ? index - 50 : completedDaily ? index - 60 : index;
		const p = String(await ask(CMD, `warp ${where} ${warpIndex}`, 8000)).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Não foi possível teleportar.');
		// A janela fica aberta (keepOpen) e volta sozinha quando o mapa carregar.
		message(`Boa caçada em ${mapName(h.map)}!`, 'ok');
	} catch (error) { message(error.message, 'error'); }
}

async function doClaim(slot) {
	message('Entregando...');
	if (await send(`claim ${slot}`, 'Caçada entregue! Recompensas recebidas.')) { selected = { tab: 'active', index: -1 }; setSprite(0); draw(); await refreshFila(); }
}

// ---------------------------------------------------------------------------
// Componente
// ---------------------------------------------------------------------------
CacadasWindow.setTransport = fn => {
	rawAsk = fn;
	// #831: com um membro escolhido, os pedidos das Caçadas vão como `para <char_id>` (o Painel Admin não)
	ask = (command, text, timeout) => fn(command, command === CMD && alvo && !/^adm_/.test(String(text)) ? `para ${alvo} ${text}` : text, timeout);
	CacadasAdmin.setTransport(fn);
	CacadasAbates.setTransport(fn);
	CacadasArena.setTransport(fn);   // épico 57: pedras são da conta; sempre de quem tem a conexão
};
// ---------------------------------------------------------------------------
// Caçadas do grupo de personagens (épico 56, #831). Prévia: docs/cacadas/grupo-preview.html.
// O seletor "Personagem" troca de quem são as caçadas da janela inteira (pedidos `para <char_id>` no servidor, #830); a aba
// "Grupo" mostra todos de uma vez e faz as ações em lote. Os pedidos do Auto Caça (fila, botui) são sempre de quem você controla.
// ---------------------------------------------------------------------------
let alvo = 0;              // char_id do membro escolhido; 0 = você
let visaoGrupo = false;    // "Grupo" no seletor: Quadro, Semanal e Ativas mostram todos, separados por personagem
let rawAsk = null;         // transporte sem o `para`
const grupo = { loaded: false, loading: null, chars: [] };   // [{ cid, nome, job, eu, st, wk, erro }]
function membros() {
	const g = grupoEstado();
	return g?.g?.length >= 2 && !g.v ? g.g.map(m => ({ cid: m[0], nome: m[1], job: m[2], eu: m[0] === g.me })) : [];
}
function alvoNome() { return membros().find(m => m.cid === alvo)?.nome || ''; }
/** Linha do seletor e a aba Grupo: só com grupo. Quem saiu do grupo deixa de ser o escolhido. */
function drawQuem() {
	const lista = membros(), q = $('.cw-quem'), sel = $('.cw-quem-sel');
	if (!q || !sel) return;
	if (alvo && !lista.some(m => m.cid === alvo)) escolherAlvo(0);
	q.hidden = !lista.length;
	if (!lista.length && visaoGrupo) visaoGrupo = false;
	q.classList.toggle('outro', !!alvo || visaoGrupo);
	const html = (lista.length ? `<option value="g"${visaoGrupo ? ' selected' : ''}>Grupo (todos)</option>` : '')
		+ lista.map(m => `<option value="${m.eu ? 0 : m.cid}"${!visaoGrupo && (m.eu ? 0 : m.cid) === alvo ? ' selected' : ''}>${m.nome.replace(/[<&]/g, '')}${m.eu ? ' (você)' : ''}</option>`).join('');
	if (sel.innerHTML !== html) sel.innerHTML = html;
}
function escolherAlvo(cid, ficarNoGrupo = false) {
	if (cid === alvo) return Promise.resolve();
	alvo = cid;
	selectedBoard.clear();
	selected = { tab, index: -1 };
	state = { ...state, board: [], active: [], doneToday: [] };
	week = { ...week, entries: [] };
	drawQuem();
	if (!ficarNoGrupo) message(cid ? `Caçadas de ${alvoNome()}: o que você fizer aqui vale para ele (a recompensa também).` : '');
	draw();
	return Promise.all([refresh({ quiet: true }), refreshWeek()]);
}
// ---- #906: pedido automático espera o mapa assentar ----
// Pedido feito no meio da troca de mapa se perde (timeout de 8-9 s). O rastreador sai no início do warp (removeComponents) e
// volta com o mapa pronto (MapEngine): a partir daí espera 2,5 s, como a barra do Grupo. Quem pede antes é guardado (por chave,
// o último vale) e roda uma vez quando o mapa assentar.
let mapaEm = 0, emWarp = false, aposTimer = 0;
const aposMapa = new Map();
const mapaAssentado = () => !emWarp;   // #1191: sem os 2,5 s depois do mapa; a ponte segura o pedido feito na troca
function quandoAssentar(chave, fn) {
	if (mapaAssentado()) return false;
	aposMapa.set(chave, fn);
	agendarAposMapa();
	return true;
}
function agendarAposMapa() {
	if (emWarp || !aposMapa.size) return;
	clearTimeout(aposTimer);
	aposTimer = setTimeout(() => {
		if (!mapaAssentado()) { agendarAposMapa(); return; }
		const fs = [...aposMapa.values()];
		aposMapa.clear();
		for (const fn of fs) { try { fn(); } catch (error) { console.error('[Caçadas]', error); } }
	}, 50);
}
/** Status e semanal de cada personagem do grupo (pedidos em paralelo; respostas pelo transporte sem o `para` automático). */
function lerGrupo(force = false) {
	if (!rawAsk || (grupo.loading && !force)) return grupo.loading || Promise.resolve();
	if (quandoAssentar('grupo', () => lerGrupo(true))) return grupo.loading || Promise.resolve();   // #906: no meio do warp, depois
	const lista = membros();
	// #837: logo depois de trocar de mapa os pedidos podem se perder ou falhar. Antes o personagem que falhou ficava sem
	// caçadas e a janela dizia "Ninguém do grupo tem caçada ativa." até trocar de aba. Agora fica com o que já se sabia
	// dele e a leitura é tentada de novo sozinha.
	const antes = new Map(grupo.chars.map(c => [c.cid, c]));
	if (!lista.length && grupo.chars.length) return Promise.resolve();   // estado do grupo recarregando: não esvazia a janela
	grupo.loading = Promise.all(lista.map(async m => {
		const pre = m.eu ? '' : `para ${m.cid} `;
		const c = { ...m, st: null, wk: null, erro: '' };
		try {
			const [s, w] = await Promise.all([rawAsk(CMD, `${pre}status`, 9000), rawAsk(CMD, `${pre}wstatus`, 9000)]);
			c.st = lerStatus(s);
			c.wk = lerSemana(w);
		} catch (error) {
			const v = antes.get(m.cid);
			if (v && !v.erro && v.st) { c.st = v.st; c.wk = v.wk; c.velho = true; }
			else c.erro = String(error?.message || error);
		}
		return c;
	})).then(chars => {
		grupo.chars = chars; grupo.loaded = true; gfila.loaded = false;
		const falhou = chars.some(c => c.velho || c.erro);
		grupo.tentativas = falhou ? (grupo.tentativas || 0) + 1 : 0;
		if (falhou && grupo.tentativas <= 3) {   // de novo em 3 s, até 3 vezes
			clearTimeout(grupoTimer);
			grupoTimer = setTimeout(() => lerGrupo(true), 3000);
		}
	}).finally(() => { grupo.loading = null; if (emGrupo()) draw(); CacadasTracker.update(); });
	return grupo.loading;
}
/** As mesmas contas do parseStatus/parseWeek, sem mexer no estado da janela. */
function lerStatus(text) {
	const p = String(text).split('|');
	if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida do servidor.');
	const board = (p[6] || '').split('~').map(parseHunt);
	(p[15] || '').split('~').forEach((t, k) => { const h = parseHunt(t); if (h) board[10 + k] = h; });
	const active = (p[7] || '').split('~').map(t => {
		const h = parseHunt(t);
		if (h) { const at = t.split('@'); h.astate = +(at[2] || 0); h.bmask = +(at[3] || 0); }
		return h;
	});
	return { maxAct: +p[3] || 3, left: +p[4] || 0, board, active };
}
function lerSemana(text) {
	const p = String(text).split('|');
	if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida do servidor.');
	const entries = (p[5] || '').split('~').map(t => {
		if (!t || t === '-') return null;
		const [rec, st, prog = '', mask = ''] = t.split('#');
		const h = parseHunt(prog ? `${rec}@${prog}` : rec);
		if (h) { h.wstate = +st || 0; h.bmask = +mask || 0; }
		return h;
	});
	return { n: +p[3] || 3, entries };
}
function prontasDe(c) {
	const d = (c.st?.active || []).map((h, i) => (dailyReady(h) ? i : -1)).filter(i => i >= 0);
	const w = (c.wk?.entries || []).map((h, i) => (h?.wstate === 3 || weekMvpReady(h) ? i : -1)).filter(i => i >= 0);
	return { d, w, n: d.length + w.length };
}
const escolhaGrupo = new Set();   // "cid:índice" do quadro (ou "cid:wK" da semanal) marcados para aceitar
/** Fila do grupo (#834): caçadas de qualquer personagem, uma parada por mapa; o bot de quem você controla faz. */
const gfila = { loaded: false, set: new Set(), ordem: [], ent: 1, modo: 2, paradas: [], rodando: false };
function lerGfila(text) {
	const p = String(text).split('|');
	if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida do servidor.');
	gfila.ordem = (p[1] || '').split(',').filter(Boolean);
	gfila.set = new Set(gfila.ordem);
	gfila.ent = +p[2]; gfila.modo = +p[3] || 2;
	gfila.paradas = (p[4] || '').split(',').filter(Boolean).map(t => { const [m, n] = t.split(':'); return [m, +n]; });
	gfila.rodando = p[5] === '1';
	gfila.loaded = true;
}
async function gfilaAsk(linha) {
	if (linha === 'gfila' && quandoAssentar('gfila', () => gfilaAsk('gfila'))) return;   // #906: leitura automática espera o mapa
	const acao = linha !== 'gfila';   // pôr/tirar/limpar a fila pela janela
	let ok = false;
	try { lerGfila(await rawAsk('botui', linha, 8000)); ok = true; } catch (error) { message(error.message, 'error'); }
	if (CacadasWindow.__active && (emGrupo() || tab === 'active')) draw();
	// #908: o rastreador começa na visão Fila quando há algo na fila (1ª leitura da sessão) e vai para ela quando você põe ou
	// tira caçadas da fila pela janela (fila vazia depois disso: volta para Todas).
	if (ok && (acao || !ctGrupo.inicioVisto)) {
		const antes = ctGrupo.filtro;
		if (gfila.ordem.length) ctGrupo.filtro = 'fila';
		else if (acao && ctGrupo.filtro === 'fila') ctGrupo.filtro = 'todas';
		ctGrupo.inicioVisto = true;
		if (ctGrupo.filtro !== antes) { CacadasTracker.update(true); return; }
	}
	if (ctGrupo.filtro === 'fila') CacadasTracker.update();   // #905
}
function faixaFila(list) {
	if (!gfila.loaded) { gfila.loaded = true; gfilaAsk('gfila'); }
	const bar = el('div', 'cw-fila gp-fila');
	const n = gfila.set.size, np = gfila.paradas.length;
	const rota = gfila.paradas.map(([m, k]) => `${mapLabel(m)}${k > 1 ? ` (${k})` : ''}`).join(' → ');
	bar.append(el('span', 'cw-fila-t', n ? `Fila do grupo: ${n} caçada${n > 1 ? 's' : ''} · ${np} parada${np === 1 ? '' : 's'}${rota ? `: ${rota}` : ''}`
		: 'Fila do grupo: vazia (marque 🤖 nas ativas ou ponha todas)'));
	const ent = el('label', 'cw-fila-ent');
	const cb = el('input');
	cb.type = 'checkbox'; cb.checked = !!gfila.ent;
	cb.addEventListener('change', async () => {   // a opção é a mesma da fila de sempre (cc.ent de quem você controla)
		try { await rawAsk('botui', `fila-opt ${cb.checked ? 1 : 0} ${gfila.modo}`, 8000); } catch { /* relê abaixo */ }
		gfilaAsk('gfila');
	});
	ent.append(cb, document.createTextNode(' Entregar ao completar (para o dono)'));
	const todas = el('button', 'cw-btn', 'Pôr todas as ativas');
	todas.title = 'Todas as caçadas ativas (diárias e semanais em andamento) de todos do grupo';
	todas.addEventListener('click', () => gfilaAsk('gfila-all'));
	const limpar = el('button', 'cw-btn', 'Limpar');
	limpar.disabled = !n;
	limpar.addEventListener('click', () => gfilaAsk('gfila-limpar'));
	const go = el('button', 'cw-btn go cw-fila-go', gfila.rodando ? '▶ Fila do grupo em andamento' : '▶ Fazer a fila do grupo');
	go.disabled = !np;
	go.title = 'O seu Auto Caça vai de mapa em mapa com o grupo junto; os abates contam para todos no mesmo mapa';
	go.addEventListener('click', async () => {
		try {
			const r = String(await rawAsk('botui', 'gfila-iniciar', 8000));
			if (!r.startsWith('ok')) throw Error(r.split('|')[1] || 'Não deu para começar.');
			lerGfila(r);
			message('Fila do grupo começou: o bot vai para a primeira parada.', 'ok');
		} catch (error) { message(error.message, 'error'); }
		draw();
	});
	const soMvp = el('button', 'cw-btn', 'Só as de MVP');
	soMvp.title = 'Põe na fila do grupo só as caçadas ativas de MVP (diárias e semanais) de todos';
	soMvp.addEventListener('click', async () => {
		if (!grupo.loaded) await lerGrupo(true);
		const novas = [];
		for (const c of grupo.chars) {
			(c.st?.active || []).forEach((h, i) => { if (h && ehMvp(h)) novas.push(`${c.cid} ${i}`); });
			(c.wk?.entries || []).forEach((h, k) => { if (h && h.wstate >= 1 && h.wstate <= 3 && (ehMvp(h) || k >= mvpSplit('week'))) novas.push(`${c.cid} ${50 + k}`); });
		}
		const fora = novas.filter(x => !gfila.set.has(x.replace(' ', ':')));
		if (!fora.length) { message('Nenhuma caçada de MVP ativa fora da fila do grupo.'); return; }
		for (const x of fora) await gfilaAsk(`gfila-set ${x} 1`);
		message(`${fora.length} caçada(s) de MVP na fila do grupo.`, 'ok');
	});
	bar.append(ent, todas, soMvp, limpar, go);
	list.append(bar);
}
const fechadosGrupo = new Set();  // personagens recolhidos na aba Grupo
const ehMvp = h => h?.boss?.kind === 'm';
/** Abre o detalhe de uma caçada de um personagem sem sair da aba Grupo (o detalhe de sempre: aceitar, entregar, trocar...). */
async function abrirNoGrupo(c, aba, index) {
	const cid = c.eu ? 0 : c.cid;
	selected = { tab: aba, index };
	if (cid !== alvo) { message(`Lendo as caçadas de ${c.nome}...`); await escolherAlvo(cid, true); message(''); }
	selected = { tab: aba, index };
	const h = selectedHunt();
	setSprite(h ? defaultSprite(h) : 0);
	draw();
}
function cartaoGrupo(c, h, aba, index) {
	const pronta = aba === 'active' ? (index < 50 ? dailyReady(h) : h.wstate === 3) : aba === 'week' ? h.wstate === 3 : false;
	const escolhido = (c.eu ? 0 : c.cid) === alvo && selected.tab === aba && selected.index === index;
	const card = el('button', 'cw-card' + (pronta ? ' ready' : '') + (ehMvp(h) ? ' mvp' : '') + (escolhido ? ' selected' : ''));
	card.append(ehMvp(h) ? mvpThumb(h.boss.mob) : minimap(h.map, 'cw-card-map'));
	const body = el('div', 'cw-card-body');
	body.append(el('div', 'cw-card-title', huntTitle(h)));
	const where = el('div', 'cw-card-where');
	const lv = levelText(h);
	if (lv) where.append(el('span', 'cw-lv', lv));
	const mp = el('span', 'cw-mapname', mapLabel(h.map));
	mp.dataset.map = h.map;
	where.append(mp);
	body.append(where);
	card._g = { cid: c.cid, aba, index, pronta };   // aviso de progresso atualiza no lugar (aplicaNoGrupo), sem redesenhar
	if (aba === 'active' || (aba === 'week' && h.wstate >= 1)) {
		const row = el('div', 'cw-card-prog');
		row.append(bar(totalDone(h), totalGoal(h)), el('span', '', pronta ? 'Pronta para entregar' : aba === 'week' && h.wstate === 4 ? 'Entregue ✓'
			: aba === 'week' && h.wstate === 2 ? WSTATE[2] : `${totalDone(h)}/${totalGoal(h)}`));
		body.append(row);
		card._g.row = row;
	} else {
		body.append(rewardChips(h));
	}
	card.append(body);
	card.append(el('span', 'cw-kind', h.type === 2 ? 'Mapa' : (h.objectives.length > 1 ? 'Mista' : 'Alvo')));
	if (aba === 'active') {
		const k = `${c.cid}:${index}`, pos = gfila.ordem.indexOf(k), on = pos >= 0;
		const q = el('span', `cw-q${on ? ' on' : ''}`, on ? `🤖${pos + 1}` : '🤖');
		q.title = on ? 'Tirar da fila do grupo' : 'Pôr na fila do grupo';
		q.addEventListener('click', event => { event.stopPropagation(); gfilaAsk(`gfila-set ${c.cid} ${index} ${on ? 0 : 1}`); });
		card.append(q);
	}
	if (aba === 'board' || (aba === 'week' && h.wstate === 0)) {
		const k = aba === 'week' ? `${c.cid}:w${index}` : `${c.cid}:${index}`, on = escolhaGrupo.has(k);
		const mark = el('span', `cw-q${on ? ' on' : ''}`, on ? '✓' : '+');
		mark.title = on ? 'Tirar da seleção' : 'Selecionar para aceitar';
		mark.addEventListener('click', event => { event.stopPropagation(); on ? escolhaGrupo.delete(k) : escolhaGrupo.add(k); draw(); });
		card.append(mark);
	}
	card.title = `${c.nome}: clique para ver o detalhe`;
	card.addEventListener('click', () => abrirNoGrupo(c, aba, index));
	return card;
}
/** Cabeçalho de seção igual ao das outras abas (Semanais de MVP, Semanais, Caçadas de MVP, Diárias...). */
function secaoGrupo(list, tipo, titulo, nota, n) {
	const head = el('div', 'cw-section gp-sec' + (tipo === 'mvp' || tipo === 'week' || tipo === 'wmvp' || tipo === 'dmvp' ? '' : ' common'));
	head.append(el('span', '', `${titulo} (${n})`));
	if (nota) head.append(el('small', '', nota));
	list.append(head);
}
/**
 * Visão do grupo (#831, pedido do usuário): a aba de sempre (Quadro do dia, Semanal ou Ativas) com as seções de sempre e, dentro
 * de cada seção, um bloco recolhível por personagem com as caçadas dele.
 */
function drawGrupoAba(list) {
	if (!grupo.loaded && !grupo.loading) lerGrupo();
	if (!grupo.loaded && !grupo.chars.length) {   // #906: relendo com dados de antes, mostra os de antes (não esvazia)
		list.append(el('div', 'cw-empty', 'Lendo as caçadas do grupo...'));
		return;
	}
	const semMvp = (h, k) => k >= mvpSplit('week') || ehMvp(h);
	const quadroMvp = (h, i) => i >= mvpSplit('board') || ehMvp(h);
	const porMapa = (a, b) => (ehMvp(b[0]) - ehMvp(a[0])) || String(a[0].map).localeCompare(String(b[0].map));
	const vagasDe = c => Math.max(0, (c.st?.maxAct || 3) - (c.st?.active || []).filter(Boolean).length);
	let secoes;
	if (tab === 'board') {
		secoes = [
			['mvp', 'Caçadas de MVP', 'aparecem com chance · chefe final é um MVP · dão fragmento',
				c => (c.st?.board || []).map((h, i) => [h, i]).filter(([h, i]) => h && quadroMvp(h, i))],
			['common', 'Caçadas', '', c => (c.st?.board || []).map((h, i) => [h, i]).filter(([h, i]) => h && !quadroMvp(h, i)).sort(porMapa)],
		];
	} else if (tab === 'week') {
		secoes = [
			['mvp', 'Semanais de MVP', 'chefe final é um MVP · dá fragmentos', c => (c.wk?.entries || []).map((h, k) => [h, k]).filter(([h, k]) => h && semMvp(h, k))],
			['week', 'Semanais', 'não ocupam vaga das diárias', c => (c.wk?.entries || []).map((h, k) => [h, k]).filter(([h, k]) => h && !semMvp(h, k))],
		];
	} else {
		// #841: como na aba Semanal, MVP separado das comuns; e o filtro
		const sem = c => (c.wk?.entries || []).map((h, k) => [h, 50 + k]).filter(([h]) => h && h.wstate >= 1 && h.wstate <= 3);
		const dia = c => (c.st?.active || []).map((h, i) => [h, i]).filter(([h]) => h);
		secoes = [
			['wmvp', 'Semanais de MVP', 'chefe final é um MVP · dá fragmentos', c => sem(c).filter(([h, i]) => semMvp(h, i - 50)).sort(porMapa)],
			['week', 'Semanais', 'não ocupam vaga das diárias', c => sem(c).filter(([h, i]) => !semMvp(h, i - 50)).sort(porMapa)],
			['dmvp', 'Diárias de MVP', 'chefe final é um MVP · dão fragmento', c => dia(c).filter(([h]) => ehMvp(h)).sort(porMapa)],
			['common', 'Diárias', '', c => dia(c).filter(([h]) => !ehMvp(h)).sort(porMapa)],
		];
	}
	if (tab === 'active') {
		faixaFila(list);   // #834: fila do grupo
		const total = {};
		for (const [sec, , , pega] of secoes) total[sec] = grupo.chars.reduce((t, c) => t + (c.erro ? 0 : pega(c).length), 0);
		if (Object.values(total).some(Boolean)) filtroAtivas(list, k => total[k] || 0);   // #841
		secoes = secoes.filter(([sec]) => passaFiltro(sec));
	}
	else {   // marcar para aceitar
		const bulk = el('div', 'cw-fila');
		bulk.append(el('span', 'cw-fila-t', `${escolhaGrupo.size} caçada(s) selecionada(s) no grupo · marque com + e aceite`));
		const limpar = el('button', 'cw-btn', 'Limpar seleção');
		limpar.disabled = !escolhaGrupo.size;
		limpar.addEventListener('click', () => { escolhaGrupo.clear(); draw(); });
		const aceitar = el('button', 'cw-btn primary', 'Aceitar selecionadas');
		aceitar.disabled = !escolhaGrupo.size;
		aceitar.addEventListener('click', () => aceitarEmLote());
		bulk.append(limpar, aceitar);
		list.append(bulk);
	}
	let algum = false;
	for (const [sec, titulo, nota, pega] of secoes) {
		const blocos = grupo.chars.map(c => [c, c.erro ? [] : pega(c)]).filter(([, l]) => l.length);
		const n = blocos.reduce((t, [, l]) => t + l.length, 0);
		if (!n) continue;
		algum = true;
		secaoGrupo(list, sec, titulo, nota, n);
		for (const [c, lista] of blocos) {
			const chave = `${tab}:${sec}:${c.cid}`, fechado = fechadosGrupo.has(chave), pr = prontasDe(c);
			const who = el('div', 'gp-who' + (fechado ? ' fechado' : ''));
			who.style.setProperty('--c', corDe(c.job));
			who.title = fechado ? 'Mostrar' : 'Recolher';
			const tags = [];
			if (tab === 'active' && pr.n) tags.push(`<span class="gp-tag ok">${pr.n} pronta${pr.n > 1 ? 's' : ''}</span>`);
			if (tab === 'board' || (tab === 'active' && sec === 'common')) {
				const v = vagasDe(c);
				tags.push(`<span class="gp-tag${v ? '' : ' warn'}" title="Vagas de diárias livres">${v ? `${v} vaga${v > 1 ? 's' : ''}` : 'sem vagas'}</span>`);
			}
			tags.push(`<span class="gp-tag">${lista.length}</span>`);
			who.innerHTML = `<span class="gp-seta">${fechado ? '▸' : '▾'}</span><b>${c.nome.replace(/[<&]/g, '')}</b><span class="gp-cls">${jobName(c.job)}${c.eu ? ' · você' : ''}</span><span class="gp-tags">${tags.join('')}</span>`;
			who.addEventListener('click', () => { fechado ? fechadosGrupo.delete(chave) : fechadosGrupo.add(chave); draw(); });
			list.append(who);
			if (!fechado) for (const [h, i] of lista) list.append(cartaoGrupo(c, h, tab, i));
		}
	}
	if (!algum) list.append(el('div', 'cw-empty', tab === 'active' && ativasPrefs.filtro !== 'all' ? 'Nenhuma caçada do grupo neste filtro.'
		: tab === 'active' ? 'Ninguém do grupo tem caçada ativa.' : 'Nada para mostrar aqui.'));
}

function drawGrupoDetail() {
	const box = $('.cw-detail');
	box.classList.remove('empty');
	const acts = $('.cw-detail-actions');
	acts.replaceChildren();
	$('.cw-detail-body').innerHTML = `<div class="gp-acts"><h4>Caçadas do grupo</h4>
		<p>Esta aba mostra as caçadas de todos, separadas como sempre e, dentro de cada seção, por personagem (clique no nome para
		recolher). Clique numa caçada para ver o detalhe dela aqui (aceitar, entregar, trocar, ir caçar): vale para o dono, e a
		recompensa também.</p>
		<p><b>Quadro do dia</b> e <b>Semanal</b>: marque com <b>+</b> e use <b>Aceitar selecionadas</b>. <b>Ativas</b>: a fila do grupo
		no topo (🤖 em cada caçada, <b>Pôr todas</b> ou <b>Só as de MVP</b>, e <b>▶ Fazer a fila do grupo</b>) e <b>Coletar do grupo todo</b>.</p>
		<p>Para ver um personagem só, escolha o nome dele em <b>Personagem</b>.</p></div>`;
	const aceitar = el('button', 'cw-btn primary', `Aceitar selecionadas (${escolhaGrupo.size})`);
	aceitar.disabled = !escolhaGrupo.size;
	aceitar.addEventListener('click', () => aceitarEmLote());
	const reler = el('button', 'cw-btn', '⟳ Atualizar');
	reler.addEventListener('click', () => { grupo.loaded = false; lerGrupo(true); draw(); });
	acts.append(aceitar, reler);
	$('.cw-stage-label').textContent = 'Caçadas do grupo';
	setSprite(0);
}
async function aceitarEmLote() {
	let feitas = 0, erros = 0;
	message('Aceitando as selecionadas...');
	for (const c of grupo.chars) {
		const pre = c.eu ? '' : `para ${c.cid} `;
		try {
			const meus = [...escolhaGrupo].filter(k => k.startsWith(`${c.cid}:`)).map(k => k.split(':')[1]);
			const ids = meus.filter(x => !x.startsWith('w')), sem = meus.filter(x => x.startsWith('w')).map(x => x.slice(1));
			if (ids.length) {
				const r = String(await rawAsk(CMD, `${pre}accept-many ${ids.join(',')}`, 9000));
				if (r.startsWith('ok')) feitas += ids.length; else erros++;
			}
			for (const k of sem) {
				const r = String(await rawAsk(CMD, `${pre}waccept ${k}`, 9000));
				if (r.startsWith('ok')) feitas++; else erros++;
			}
		} catch { erros++; }
	}
	escolhaGrupo.clear();
	message(`${feitas} caçada(s) aceita(s)${erros ? ` · ${erros} sem sucesso (vagas ou requisitos)` : ''}.`, erros && !feitas ? 'error' : 'ok');
	grupo.loaded = false;
	await lerGrupo(true);
	refresh({ quiet: true });
	refreshWeek();
}
// ---------------------------------------------------------------------------
// Coletar tudo (#1186): entrega de uma vez as caçadas prontas (diárias e semanais) de um personagem ou do grupo inteiro.
// O servidor (`claim-all`) decide o que está pronto e responde caçada por caçada: entregue, ou o motivo de ter ficado. Um pedido
// por personagem; cada um recebe a sua recompensa. A faixa e o botão do rastreador ficam sempre no lugar (só ligam e desligam).
// ---------------------------------------------------------------------------
let coletando = false, coletaBar = null;
let coletaResultado = null;   // [{ nome, erro, linhas: [{ h, porque }] }] da última coleta (o aviso do rastreador abre)
/** Prontas da janela: { um: de quem está escolhido, nome, grupo: de todos, temGrupo }. */
function contaColeta() {
	const lista = membros(), eu = grupo.chars.find(c => c.eu);
	const doGrupo = grupo.loaded ? grupo.chars.reduce((n, c) => n + prontasDe(c).n, 0) : 0;
	const um = visaoGrupo ? (eu ? prontasDe(eu).n : 0)
		: state.active.filter(h => dailyReady(h)).length + week.entries.filter(h => h && (h.wstate === 3 || weekMvpReady(h))).length;
	return { um, nome: !visaoGrupo && alvo ? alvoNome() : 'você', grupo: doGrupo, temGrupo: lista.length > 0 };
}
function faixaColeta() {
	if (!coletaBar) {
		coletaBar = el('div', 'cw-coleta');
		const um = button2('Coletar tudo', 'cw-btn primary', () => coletar(false));
		const todos = button2('Coletar do grupo todo', 'cw-btn primary', () => coletar(true));
		coletaBar.append(el('span', 'cw-coleta-t'), um, todos);
	}
	refreshColeta();
	return coletaBar;
}
/** Só muda texto e liga/desliga: nada sai do lugar. */
function refreshColeta() {
	const c = contaColeta();
	if (coletaBar) {
		const [t, um, todos] = coletaBar.children;
		t.textContent = coletando ? 'Coletando...' : `Prontas: ${c.nome} ${c.um}${c.temGrupo ? ` · grupo ${c.grupo}` : ''}`;
		t.title = t.textContent;
		um.disabled = coletando || !c.um;
		um.title = `Entrega todas as caçadas prontas de ${c.nome}, diárias e semanais`;
		todos.disabled = coletando || !c.grupo;
		todos.title = c.temGrupo ? 'Entrega as caçadas prontas de todos do grupo; cada um recebe a sua recompensa' : 'Só com um grupo de personagens';
	}
	let b = null;
	try { b = CacadasTracker.getRoot?.()?.querySelector('.ct-coletar'); } catch { /* ainda não preparado */ }
	if (!b) return;
	const n = c.temGrupo ? c.grupo : c.um;
	b.disabled = coletando || !n;
	b.firstElementChild.textContent = c.temGrupo ? 'Coletar do grupo todo' : 'Coletar tudo';
	b.lastElementChild.textContent = String(n);
	b.title = n ? `Entrega ${n} caçada(s) pronta(s)${c.temGrupo ? ' do grupo; cada um recebe a sua recompensa' : ''}` : 'Nenhuma caçada pronta para coletar';
}
function lerColeta(texto) {
	const p = String(texto).split('|');
	if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida do servidor.');
	return (p[2] || '').split('~').filter(Boolean).map(t => {
		const [tipo, , porque, exp, ...rec] = t.split('@'), h = parseHunt(rec.join('@'));
		// EXP que entrou de verdade, com o bônus do personagem; sem a contagem do servidor, a da regra geral
		const [base, job] = exp ? exp.split(',').map(Number) : [finalExp(h?.rewards.base || 0), finalExp(h?.rewards.job || 0)];
		return { semanal: tipo === 'w', porque, h, base, job };
	}).filter(x => x.h);
}
/** `todos` = o grupo inteiro; `fora` = clicado no rastreador (o resultado sai na Central de notificações, não na janela). */
async function coletar(todos, fora = false) {
	if (coletando || !rawAsk) return;
	const lista = membros(), cid = visaoGrupo || fora ? 0 : alvo;
	const quem = todos && lista.length ? lista.map(m => ({ cid: m.eu ? 0 : m.cid, nome: m.nome }))
		: [{ cid, nome: (cid ? alvoNome() : lista.find(m => m.eu)?.nome) || 'Você' }];
	coletando = true;
	refreshColeta();
	const out = [];
	for (const q of quem) {
		try { out.push({ nome: q.nome, linhas: lerColeta(await rawAsk(CMD, `${q.cid ? `para ${q.cid} ` : ''}claim-all`, 15000)) }); }
		catch (error) {
			out.push({ nome: q.nome, linhas: [], erro: /no answer/.test(String(error?.message)) ? 'O servidor não respondeu. Confira a lista antes de tentar de novo.' : error.message });
		}
	}
	coletando = false;
	coletaResultado = out.filter(q => q.erro || q.linhas.length);
	const feitas = out.reduce((n, q) => n + q.linhas.filter(x => !x.porque).length, 0);
	const faltou = out.reduce((n, q) => n + q.linhas.filter(x => x.porque).length + (q.erro ? 1 : 0), 0);
	if (!fora && CacadasWindow.__active) {
		if (coletaResultado.length) mostraColeta();
		else message('Nenhuma caçada pronta para coletar.', 'warn');
	} else {
		screenToast({ icon: '🎁', title: feitas ? `${feitas} caçada(s) coletada(s)` : faltou ? 'Nada foi coletado' : 'Nenhuma caçada pronta para coletar',
			text: coletaResultado.length ? `${faltou ? `${faltou} ficou para depois. ` : ''}Clique para ver.` : '',
			click: coletaResultado.length ? () => { CacadasWindow.open(); mostraColeta(); } : undefined });
	}
	if (membros().length) { grupo.loaded = false; await lerGrupo(true); }
	refresh({ quiet: true });
	refreshWeek();
	refreshFila();
	CacadasTracker.update(true);
}
/** EXP recebida; quando difere da regra geral, diz quanto (bônus do personagem) ou por que veio menos. */
function chipExp(nome, veio, regra) {
	const pct = Math.round(veio * 100 / regra) - 100;
	const chip = rewardChip(nome, `${fmt(veio)}${pct > 0 ? ` (+${pct}% de bônus)` : ''}`);
	chip.title = pct > 0 ? `Sem o bônus de EXP deste personagem seriam ${fmt(regra)}` : pct < 0 ? `A caçada valia ${fmt(regra)}; nível máximo ou taxa do clã reduziu` : '';
	return chip;
}
/** Quadro do resultado: por personagem, o que recebeu (somado) e o que ficou, com o motivo. */
function mostraColeta() {
	const dlg = $('.cw-coleta-dlg'), corpo = $('.cw-coleta-corpo');
	if (!dlg || !coletaResultado) return;
	corpo.replaceChildren();
	for (const q of coletaResultado) {
		const pagas = q.linhas.filter(x => !x.porque), ficou = q.linhas.filter(x => x.porque);
		const sec = el('div', 'cw-coleta-de');
		sec.append(el('h4', '', `${q.nome} · ${pagas.length} caçada${pagas.length === 1 ? '' : 's'}`));
		if (pagas.length) {
			const soma = { base: 0, job: 0, zeny: 0, base0: 0, job0: 0 }, itens = new Map(), pedras = new Map(), bonus = new Set();
			for (const { h, base, job } of pagas) {
				soma.base += base; soma.job += job; soma.zeny += h.rewards.zeny;
				soma.base0 += finalExp(h.rewards.base); soma.job0 += finalExp(h.rewards.job);
				for (const it of h.rewards.items) itens.set(it.id, (itens.get(it.id) || 0) + it.qty);
				for (const b of h.rewards.buffs) bonus.add(b.label);
				if (h.boss && !champBoss(h)) for (const b of bossList(h)) if (!mvpData.list.length || mvpCard(b.mob)) pedras.set(b.mob, (pedras.get(b.mob) || 0) + b.frags);
			}
			const rw = el('div', 'cw-rewards');
			if (soma.base0) rw.append(chipExp('EXP base', soma.base, soma.base0));
			if (soma.job0) rw.append(chipExp('EXP classe', soma.job, soma.job0));
			if (soma.zeny) rw.append(rewardChip('Zeny', fmt(soma.zeny)));
			for (const [mob, n] of pedras) rw.append(rewardChip(`Pedra da Alma de ${mobName(mob)}`, `×${n}`));
			for (const [id, n] of itens) {
				const chip = el('div', 'cw-reward item');
				chip.append(ItemSlot.create(id, { count: 0 }), el('span', 'cw-reward-name', clientItem(id)?.name || `Item #${id}`), el('b', '', `×${n}`));
				rw.append(chip);
			}
			for (const b of bonus) rw.append(rewardChip('✦', b));
			sec.append(rw);
		}
		if (q.erro) sec.append(el('div', 'cw-warn', q.erro));
		for (const { h, porque } of ficou) sec.append(el('div', 'cw-warn', `Ficou para depois: ${huntTitle(h)} (${mapLabel(h.map)}). ${porque}`));
		corpo.append(sec);
	}
	corpo.scrollTop = 0;
	dlg.style.display = '';
}
function fechaColeta() {
	const dlg = $('.cw-coleta-dlg');
	if (!dlg || dlg.style.display === 'none') return false;
	dlg.style.display = 'none';
	ItemTooltip.hide();
	return true;
}

let grupoTimer = 0;
/** #832: aplica um aviso (`prog`, `wprog`, `ready`...) aos dados do grupo do personagem `cid`, sem pedir nada ao servidor. */
function aplicaNoGrupo(cid, texto) {
	const c = grupo.loaded && grupo.chars.find(x => x.cid === cid);
	if (!c) return;
	const p = String(texto).split(' ');
	if (p[0] === 'prog' || p[0] === 'wprog') {
		const h = p[0] === 'prog' ? c.st?.active?.[+p[1]] : c.wk?.entries?.[+p[1]], o = h?.objectives?.[+p[2]];
		if (o) { o.done = +p[3]; h.complete = h.objectives.every(x => x.done >= x.goal); }
		CacadasTracker.update();
		if (!h || !emGrupo() || !CacadasWindow.__active) return;
		// #836: só a linha de progresso dos cartões dessa caçada (sprites e minimapas ficam como estão)
		const alvos = p[0] === 'prog' ? [['active', +p[1]]] : [['active', 50 + +p[1]], ['week', +p[1]]];
		let virou = false;
		for (const card of $('.cw-list').querySelectorAll('.cw-card')) {
			const g = card._g;
			if (!g || g.cid !== cid || !alvos.some(([a, i]) => a === g.aba && i === g.index) || !g.row) continue;
			const pronta = p[0] === 'prog' ? dailyReady(h) : h.wstate === 3;
			if (pronta !== g.pronta) { virou = true; break; }
			const done = totalDone(h), goal = totalGoal(h);
			const b = g.row.firstElementChild, fill = b.firstElementChild, lbl = g.row.lastElementChild;
			const w = `${goal ? Math.min(100, done * 100 / goal) : 0}%`;
			if (fill.style.width !== w) fill.style.width = w;
			b.classList.toggle('full', !!goal && done >= goal);
			const txt = `${done}/${goal}`;
			if (lbl.textContent !== txt) lbl.textContent = txt;
		}
		if (virou) draw();
		return;
	} else {
		clearTimeout(grupoTimer);   // pronta, falhou, entregue: relê (uma vez para vários avisos seguidos)
		grupoTimer = setTimeout(() => { grupo.loaded = false; lerGrupo(true); }, 1500);
	}
	CacadasTracker.update();
	if (emGrupo() && CacadasWindow.__active) draw();
}
/** Aviso de caçada de um membro (`m <char_id> <aviso>`, #830): na janela dele vale como o aviso normal. */
function avisoDeMembro(cid, resto) {
	if (cid > 0) aplicaNoGrupo(cid, resto);   // #832: rastreador e visão do grupo (progresso no lugar; pronta/entregue relê)
	if (alvo && cid === alvo) { CacadasWindow.serverEvent(resto, true); return; }
	if (cid <= 0) relerGrupo();   // ação feita pela janela (aceitar, entregar...): relê uma vez
}
/** Relê as caçadas do grupo uma vez para vários pedidos seguidos (#836: nunca a cada abate). */
function relerGrupo() {
	if (!visaoGrupo || !CacadasWindow.__active) return;
	clearTimeout(grupoTimer);
	grupoTimer = setTimeout(() => { grupo.loaded = false; lerGrupo(true); }, 1500);
}
aoMudar(() => {
	if (CacadasWindow.__active) drawQuem();
	const n = membros().length;   // #832: o grupo mudou (entrou ou saiu alguém): o rastreador relê
	if (n !== ctGrupo.n) { ctGrupo.n = n; grupo.loaded = false; CacadasTracker.update(); return; }
	// #903: mudou o seu mapa (fila do bot foi para a próxima caçada): com "Este mapa" ligado, refiltra
	const aqui = String(MapRenderer.currentMap || '').replace(/\.(gat|rsw)$/i, '');
	if (ctGrupo.filtro === 'mapa' && n && aqui && aqui !== ctGrupo.mapa) CacadasTracker.update();
});
/** #832: clique numa caçada de um personagem no rastreador: a janela na visão do grupo, com o detalhe dela. */
CacadasWindow.abrirDoGrupo = function (c, slot) {
	keepOpen = true;
	if (!this.__active) this.append();
	visaoGrupo = true;
	tab = 'active';
	drawQuem();
	abrirNoGrupo(c, 'active', slot);
};

// O painel avisa quando o catálogo muda: o quadro do jogador pode mudar no próximo sorteio.
CacadasAdmin.onCatalogChange = () => refresh({ quiet: true });

/** Avisos do servidor: `open`, `prog <slot> <obj> <n> <meta>`, `ready <slot>`. */
CacadasWindow.serverEvent = function (text, doMembro = false) {
	const p = String(text).split(' ');
	if (p[0] === 'm' && p[2] === 'arena') { this.serverEvent(p.slice(2).join(' ')); return; }   // #868: pedras são da conta
	if (p[0] === 'm') { avisoDeMembro(+p[1], p.slice(2).join(' ')); return; }   // #830: caçada de um membro do grupo
	if (!doMembro && ['prog', 'wprog', 'ready', 'fail', 'refresh'].includes(p[0]) && grupoEstado()?.me) aplicaNoGrupo(grupoEstado().me, text);   // #832: as suas
	// #834; #837: relê com folga (a parada nova costuma vir junto da troca de mapa, quando o pedido se perde)
	if (p[0] === 'gfila') {
		gfila.loaded = false;
		if (visaoGrupo) relerGrupo(); else if (tab === 'active') drawList();
		if (ctGrupo.filtro === 'fila') { gfila.loaded = true; gfilaAsk('gfila'); }   // #905: a fila andou (entregou, foi para a próxima)
		return;
	}
	if (alvo && !doMembro && ['prog', 'wprog', 'ready', 'fail'].includes(p[0])) {
		// as suas caçadas mudaram, mas a janela mostra as de um membro: só o rastreador e o ícone (F3) ligam para isso agora
		if (visaoGrupo) avisoDeMembro(-1, '');
		return;
	}
	if (p[0] === 'open') { this.open(); return; }
	if (p[0] === 'admin') { CacadasAdmin.open(); return; }
	if (p[0] === 'mvp') { onMvpSpawned(p.slice(1).join(' ')); return; }
	if (p[0] === 'abates') { abEvento(String(text).slice(7)); return; }   // épico 96: a contagem do mapa onde você está
	if (p[0] === 'abaviso') {   // "abaviso quase|nasceu <mapa> <chefe>", para todos
		const mob = +p[3], fav = isFav(mob);
		if (mvpPrefs.notify !== 'fav' || fav) screenToast({ icon: mvpToastIcon(mob, fav), title: p[1] === 'nasceu' ? `${mobName(mob)} nasceu!` : `Falta pouco para ${mobName(mob)}`,
			text: `${mapName(p[2])}${p[1] === 'nasceu' ? ' · fica lá até alguém matar' : ' · 90% dos abates'} · clique para ver`, cls: fav ? 'fav' : '', click: () => this.openMvp(mob) });
		loadAbates(true);
		return;
	}
	if (p[0] === 'arena') {   // épico 57: pedras novas ou MVP invocado morto
		if (p[1] === 'stone') {   // #868: "arena stone <mob> <ganhou> <total>", uma por MVP (semanal com vários vem junto)
			avisoPedra(+p[2], +p[3] || 1, +p[4] || 0);
			clearTimeout(stoneRefresh);
			stoneRefresh = setTimeout(() => { refreshStones(); CacadasArena.serverEvent([]); }, 400);   // um pedido para todas
			return;
		}
		CacadasArena.serverEvent(p.slice(1));
		if (p[1] !== 'dead' || !CacadasArena.__active) refreshStones();
		return;
	}
	if (p[0] === 'refresh') { fila.loaded = false; mvph.loaded = false; refresh({ quiet: !this.__active }); refreshWeek(); if (visaoGrupo) avisoDeMembro(-1, ''); return; }
	if (p[0] === 'wprog') {
		const h = week.entries[+p[1]], o = h?.objectives[+p[2]];
		if (o) { o.done = +p[3]; h.complete = h.objectives.every(x => x.done >= x.goal); CacadasTracker.update(); draw(h); }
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
			draw(h);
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
	refreshFila();
	loadMvps();  // traz também os nomes dos MVPs que o client não conhece
};
CacadasWindow.close = function () { keepOpen = false; this.remove(); };
CacadasWindow.toggle = function () { if (this.__active) this.close(); else this.open(); };
// Atalho: fechada abre; aberta atrás de outra janela vem para frente; já na frente fecha.
function onTop(comp) {
	const mine = parseInt(comp._host?.style.zIndex, 10) || 50;
	const all = UIManager.components || {};
	return !Object.values(all).some(o => o !== comp && o?.__active && o.needFocus
		&& (parseInt(o._host ? o._host.style.zIndex : o.ui?.css?.('zIndex'), 10) || 0) > mine);
}

/** Mínimo com título, barra e rodapé; converte o tamanho salvo antes do #1016 (h = altura das colunas). Só CSS: nada é redesenhado. */
function applySize() {
	const box = $('#CacadasWindow');
	const cols = $('.cw-columns');
	if (!box || !cols || !cols.offsetHeight) { resizer?.apply(); return; }
	const chrome = box.offsetHeight - cols.offsetHeight;   // o que não é coluna (vale com ou sem altura posta)
	MIN.h = SIZE.minH + chrome;
	if (!position.rs) {
		position.rs = 1;
		const w = Number(position.w) || 0, h = Number(position.h) || 0;
		position.w = w && w !== SIZE.defW ? Math.max(SIZE.minW, Math.round(w)) : 0;
		position.bh = h && h !== SIZE.defH ? Math.round(Math.max(SIZE.minH, h) + chrome) : 0;
		delete position.h;
		position.save?.();
	}
	resizer?.apply();
}

CacadasWindow.init = function () {
	// tooltips de monstro e de mapa (#371, #375) em toda a janela: cartões, MVPs, mapas
	MobTooltip.delegate(this.getRoot(), '[data-mob]', n => +n.dataset.mob);
	MapTooltip.delegate(this.getRoot(), '[data-map]', n => n.dataset.map);
	this._host.style.left = `${position.x}px`;
	this._host.style.top = `${position.y}px`;
	this.draggable('.cw-titlebar');
	// bordas e cantos (#1016): a lista cresce na largura; o detalhe só acompanha a altura (tudo pelo CSS, sem redesenhar)
	resizer = WinResize.attach(this, { box: () => $('#CacadasWindow'), prefs: position, min: MIN, keyH: 'bh' });
	$('.cw-close').addEventListener('click', () => this.close());
	$('.cw-coleta-ok').addEventListener('click', () => fechaColeta());
	$('.cw-refresh').addEventListener('click', () => {
		refresh();
		// aba Chefões: relê MVPs (se faltaram), respawn e chefes (#422)
		if (tab === 'mvp') { loadMvps(); loadMvpState(true); loadChefes(true); loadAbates(true); }
	});
	$('.cw-track').addEventListener('click', () => CacadasTracker.setHidden(!CacadasTracker.isHidden()));
	$('.cw-admin').addEventListener('click', () => CacadasAdmin.open());
	keyControl = mountHotkeyControl({
		root: root(), record: $('.cw-key'), clear: $('.cw-key-clear'), theme: 'dark',
		get: hotkey.key, set: hotkey.set
	});
	$('.cw-quem-sel').addEventListener('change', e => {   // #831: "Grupo (todos)" ou um personagem
		if (e.target.value === 'g') {
			visaoGrupo = true;
			selected = { tab, index: -1 };
			grupo.loaded = false;
			lerGrupo(true);
			message('Visão do grupo: as caçadas de todos, separadas por personagem. Clique numa para ver o detalhe dela.');
			draw();
			return;
		}
		visaoGrupo = false;
		const cid = Number(e.target.value) || 0;
		if (cid === alvo) { selected = { tab, index: currentList().findIndex(Boolean) }; draw(); return; }
		escolherAlvo(cid);
	});
	root().querySelectorAll('.cw-tab').forEach(t => t.addEventListener('click', () => {
		tab = t.dataset.tab;
		if (emGrupo()) { grupo.loaded = false; lerGrupo(true); selected = { tab, index: -1 }; draw(); return; }   // #831: sempre o estado de agora
		if (tab === 'week' || tab === 'frag' || tab === 'active') refreshWeek();
		if (tab === 'frag' || tab === 'mvp') loadMvps();
		if (tab === 'mvp') { loadMvpState(true); loadChefes(true); loadAbates(true); }
		// aba Chefões: mantém o cartão escolhido (chave); a grade escolhe o primeiro se não houver
		if (tab === 'frag') { refreshStones(); loadMvpState(); }
		select(tab, tab === 'mvp' ? (selected.tab === 'mvp' ? selected.key : null) : tab === 'frag' ? (selected.tab === 'frag' && selected.index > 0 ? selected.index : fragSort(fragEntries().filter(x => x.n > 0 || x.p > 0))[0]?.mob || -1) : currentList().findIndex(Boolean));
		draw();
	}));
};

CacadasWindow.onAppend = function () {
	applySize();
	// Renderer.stop() limpa os callbacks no teleporte: registra de novo.
	Renderer.render(renderSprite);
	clearInterval(clock);
	clock = setInterval(() => {
		drawClock();
		if (tab === 'mvp' && CacadasWindow.__active) { loadMvpState(true); loadChefes(true); loadAbates(true); }
	}, 30000);
	if (selected.index < 0 && tab !== 'mvp') {
		const first = currentList().findIndex(Boolean);
		if (first >= 0) selected = { tab, index: first };
	}
	if (tab === 'frag' || tab === 'mvp') {
		if (tab === 'mvp') { loadMvps(); loadChefes(true); loadAbates(true); }
		setSprite(tab === 'mvp' ? bossOf(selected.key)?.m?.mob || 0 : selected.index > 0 ? selected.index : 0);
		draw();
		return;
	}
	const h = selectedHunt();
	setSprite(h && (spriteMob === bossMob(h) || h.objectives.some(o => o.id === spriteMob)) ? spriteMob : defaultSprite(h));
	draw();
};

CacadasWindow.onKeyDown = function (event) {
	if (event.key === 'Escape') { if (!fechaColeta()) this.close(); return false; }
	return true;
};

CacadasWindow.onRemove = function () {
	keyControl?.cancel?.();
	Renderer.stop(renderSprite);
	clearInterval(clock);
	ItemTooltip.hide();
	position.x = this._host.offsetLeft;
	position.y = this._host.offsetTop;
	position.save?.();   // o tamanho o WinResize já grava ao soltar a pega
};

// ---------------------------------------------------------------------------
// Botão flutuante da HUD
// ---------------------------------------------------------------------------
// Fica à esquerda do Cash Shop (145px) e do botão do Bounty Marker (195px).
const iconCss = `:host{--ui-mod:#c96a5c;right:247px;top:17px;width:48px;height:48px;z-index:60}
#CacadasIcon{position:relative;width:48px;height:48px}
#CacadasIcon button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}
#CacadasIcon svg{width:30px;height:30px;pointer-events:none;filter:drop-shadow(0 1px 1px #000)}
#CacadasIcon small{position:absolute;right:0;bottom:0;min-width:18px;padding:1px 4px;border-radius:10px;background:var(--ui-ac);color:var(--ui-on-ac);font:bold calc(var(--ui-fs) - 3px) var(--ui-font);text-align:center;pointer-events:none;display:none}
#CacadasIcon small.on{display:block}
#CacadasIcon small.ready{background:var(--ui-ok);color:var(--ui-on-mod);box-shadow:0 0 6px var(--ui-ok)}`;
// Arte própria: mira dourada com ponta de flecha.
const ICON_SVG = '<svg viewBox="0 0 32 32" aria-hidden="true">'
	+ '<circle cx="16" cy="16" r="11" fill="none" style="stroke:var(--ui-gold)" stroke-width="2.4"/>'
	+ '<circle cx="16" cy="16" r="5.5" fill="none" style="stroke:var(--ui-gold)" stroke-width="2"/>'
	+ '<circle cx="16" cy="16" r="1.8" fill="var(--ui-gold)"/>'
	+ '<path d="M16 1.5v6M16 24.5v6M1.5 16h6M24.5 16h6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'
	+ '</svg>';
const CacadasIcon = new GUIComponent('CacadasIcon', iconCss);
CacadasIcon.render = () => `<div id="CacadasIcon"><button class="ui-hudbtn" title="Caçadas">${ICON_SVG}</button><small></small></div>`;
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
	// na hora: a ponte segura o pedido feito no meio da troca de mapa (#947); antes esperava 2,5 s a cada mapa
	statusFails = 0;
	clearTimeout(statusLater);
	iconTimer = setTimeout(() => { refresh({ quiet: true }); refreshWeek(); }, 0);
};


// ---------------------------------------------------------------------------
// Rastreador na tela (HUD): as caçadas ativas com o progresso, sempre à vista.
// Some sozinho sem caçada ativa; o jogador pode recolher (só títulos) ou
// esconder (volta pelo botão "Rastreador" da janela). Posição lembrada.
// ---------------------------------------------------------------------------
const trackerPrefs = Preferences.get('CacadasTracker', { x: 12, y: 230, hidden: false, collapsed: false, h: 0, hr: 0 }, 1.0);
const trackerCss = `:host{width:250px}
#CacadasTracker{--ui-mod:#c96a5c;font:calc(var(--ui-fs) - 2px) var(--ui-font);color:var(--ui-tx);background:color-mix(in srgb,var(--ui-bg) 92%,transparent);border:1px solid var(--ui-win-line);border-radius:var(--ui-r-lg);box-shadow:var(--ui-shadow-sm),inset 0 var(--ui-strip) 0 var(--ui-mod,transparent);overflow:hidden}
#CacadasTracker *{box-sizing:border-box}
#CacadasTracker .ct-head{display:flex;align-items:center;gap:6px;height:26px;padding:0 6px 0 9px;cursor:move;background:var(--ui-title-bg);border-bottom:1px solid var(--ui-line-2)}
#CacadasTracker .ct-title{flex:1;font:bold calc(var(--ui-fs) - 1px) var(--ui-font);color:var(--ui-gold);text-shadow:var(--ui-tx-shadow)}
#CacadasTracker .ct-head button{width:18px;height:18px;padding:0;border-radius:min(4px, var(--ui-r-max, 99px));border:1px solid var(--ui-line-2);background:var(--ui-tile);color:var(--ui-gold);font:bold calc(var(--ui-fs) - 1px)/14px var(--ui-font);cursor:pointer}
#CacadasTracker .ct-head button:hover{background:var(--ui-sel)}
#CacadasTracker .ct-head button.on{background:var(--ui-sel);border-color:var(--ui-ac)}
#CacadasTracker .ct-cfgbox{display:flex;flex-direction:column;gap:6px;padding:7px 8px;border-bottom:1px solid var(--ui-line-2);background:var(--ui-bg)}
#CacadasTracker .ct-cfgbox[hidden]{display:none}
#CacadasTracker .ct-cfg-h{display:flex;align-items:center;justify-content:space-between;color:var(--ui-gold)}
#CacadasTracker .ct-cfg-x{width:18px;height:18px;padding:0;border-radius:min(4px, var(--ui-r-max, 99px));border:1px solid var(--ui-line-2);background:var(--ui-tile);color:var(--ui-tx-2);cursor:pointer}
#CacadasTracker .ct-cfgbox .ui-seg{display:flex}
#CacadasTracker .ct-cfgbox .ui-seg button{flex:1;padding:0 4px}
#CacadasTracker .ct-cfgbox small{color:var(--ui-tx-3);line-height:1.3}
#CacadasTracker .ct-body{padding:6px;display:flex;flex-direction:column;gap:5px;max-height:420px;overflow-y:auto}
#CacadasTracker.collapsed .ct-obj{display:none}
#CacadasTracker .ct-hunt{padding:6px 7px;border-radius:min(5px, var(--ui-r-max, 99px));background:var(--ui-field);border:1px solid var(--ui-line);border-left:3px solid var(--ui-line-2);cursor:pointer}
#CacadasTracker .ct-hunt:hover{ filter: var(--ui-hov-f);background:var(--ui-field)}
#CacadasTracker .ct-hunt.ready{border-left-color:var(--ui-line-2);border-color:var(--ui-line-2)}
#CacadasTracker .ct-name{font-weight:bold;color:var(--ui-tx);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#CacadasTracker .ct-name .chal{color:var(--ui-bad);margin-right:4px}
#CacadasTracker .ct-ready{color:var(--ui-ok);font-weight:bold;margin-top:3px}
#CacadasTracker .ct-obj{display:grid;grid-template-columns:minmax(0,1fr) 44px;align-items:center;gap:2px 6px;margin-top:3px}
#CacadasTracker .ct-obj span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ui-tx-2)}
#CacadasTracker .ct-obj b{text-align:right;font-weight:normal;color:var(--ui-tx)}
#CacadasTracker .ct-obj.full span,#CacadasTracker .ct-obj.full b{color:var(--ui-ok)}
#CacadasTracker .ct-bar{grid-column:1/3;height:4px;background:var(--ui-well);border-radius:3px;overflow:hidden}
#CacadasTracker .ct-bar i{display:block;height:100%;background:var(--ui-ac)}
#CacadasTracker .ct-obj.full .ct-bar i{background:var(--ui-ok)}
#CacadasTracker .ct-empty{padding:6px 4px;color:var(--ui-tx-3);text-align:center}
#CacadasTracker .ct-open{display:flex;align-items:center;justify-content:space-between;gap:8px;width:calc(100% - 12px);margin:0 6px 6px;padding:6px 9px;border-radius:min(5px, var(--ui-r-max, 99px));cursor:pointer;border:1px solid var(--ui-ac);background:var(--ui-ac);color:var(--ui-on-ac);font:bold calc(var(--ui-fs) - 2px) var(--ui-font)}
#CacadasTracker .ct-coletar{display:flex;align-items:center;justify-content:space-between;gap:8px;width:calc(100% - 12px);margin:0 6px 6px;padding:6px 9px;border-radius:min(5px, var(--ui-r-max, 99px));cursor:pointer;border:1px solid var(--ui-ok);background:color-mix(in srgb,var(--ui-ok) 14%,var(--ui-tile));color:var(--ui-tx);font:bold calc(var(--ui-fs) - 2px) var(--ui-font)}
#CacadasTracker .ct-coletar b{min-width:2ch;text-align:right;font-variant-numeric:tabular-nums}
#CacadasTracker .ct-coletar:hover:enabled{filter:var(--ui-hov-f)}
#CacadasTracker .ct-coletar:disabled{border-color:var(--ui-line-2);background:var(--ui-tile);color:var(--ui-tx-3);cursor:default}
#CacadasTracker .ct-open:hover{ filter: var(--ui-hov-f);background:var(--ui-ac)}
#CacadasTracker .ct-open b{padding:1px 7px;border-radius:9px;background:color-mix(in srgb,var(--ui-warn) 15%,transparent);font-size:calc(var(--ui-fs) - 3px)}
#CacadasTracker .ct-open.ready{box-shadow:0 0 8px var(--ui-ok)}
#CacadasTracker.collapsed .ct-empty{display:none}
#CacadasTracker .ct-hunt.week{border-left-color:var(--ui-line-2)}
#CacadasTracker .ct-name .wk{color:var(--ui-gold)}
#CacadasTracker .ct-ready.boss{color:var(--ui-gold)}
#CacadasTracker .ct-gain{margin-top:2px;color:var(--ui-gold);font-size:calc(var(--ui-fs) - 3px)}
#CacadasTracker .ct-who{display:flex;align-items:center;gap:6px;margin-top:2px;padding:3px 4px;cursor:pointer;color:var(--ui-tx-2);font-weight:600}
#CacadasTracker .ct-who::before{content:"\\25BE";font-size:9px;color:var(--ui-tx-3)}
#CacadasTracker .ct-who.fechado::before{content:"\\25B8"}
#CacadasTracker .ct-who i{width:8px;height:8px;border-radius:50%;background:var(--c)}
#CacadasTracker .ct-feitas{margin-top:6px;color:var(--ui-ok)}
#CacadasTracker .ct-dono{font-weight:normal;color:var(--ui-tx-2)}
#CacadasTracker .ct-who .eu{padding:0 5px;border-radius:min(7px, var(--ui-r-max, 99px));background:var(--ui-ac);color:var(--ui-on-ac);font-size:9px}
#CacadasTracker .ct-who .cont{color:var(--ui-tx-3);font-weight:400}
#CacadasTracker .ct-who .pr{margin-left:auto;color:var(--ui-ok);font-weight:700}
#CacadasTracker .ct-hunt.de{border-left-color:var(--c)}
#CacadasTracker .ct-filtro{display:flex;gap:4px}
#CacadasTracker .ct-filtro button{flex:1;padding:2px 4px;border-radius:min(4px, var(--ui-r-max, 99px));border:1px solid var(--ui-line-2);background:var(--ui-tile);color:var(--ui-tx-2);font:inherit;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#CacadasTracker{position:relative}
#CacadasTracker.ui-fixh .ct-cfgbox:not([hidden]){flex:0 1 auto;min-height:0;overflow-y:auto}
#CacadasTracker .ct-head button{position:relative;z-index:9}
#CacadasTracker .ct-fila-fixo{position:sticky;top:-6px;z-index:2;padding:5px 0 0;margin-top:-5px;background:var(--ui-bg)}
#CacadasTracker .ct-fila-go{display:block;width:100%;padding:5px 8px;border-radius:min(5px, var(--ui-r-max, 99px));cursor:pointer;border:1px solid var(--ui-ac);background:var(--ui-ac);color:var(--ui-on-ac);font:bold calc(var(--ui-fs) - 2px) var(--ui-font)}
#CacadasTracker .ct-fila-go:hover:enabled{filter:var(--ui-hov-f)}
#CacadasTracker .ct-filtro .n{margin-left:4px;font-variant-numeric:tabular-nums;opacity:.85}
#CacadasTracker .ct-fila-go.on{background:var(--ui-bad);border-color:var(--ui-bad)}
#CacadasTracker .ct-fila-go:disabled{opacity:.5;cursor:default}
#CacadasTracker .ct-filtro button.on{border-color:var(--ui-ac);color:var(--ui-ac);background:var(--ui-ac-soft)}`;
/** Texto do rastreador com o chefe invocado ("faltam N" com vários MVPs). */
function bossOnMap(h) {
	if (bossList(h).length < 2) return 'Chefe no mapa: derrote-o!';
	const left = bossLeft(h);
	return `MVPs no mapa: falta${left > 1 ? 'm' : ''} ${left} de ${bossList(h).length}`;
}
const CacadasTracker = new GUIComponent('CacadasTracker', trackerCss);
CacadasTracker.render = () => '<div id="CacadasTracker"><div class="ct-head"><span class="ct-title">Caçadas</span>'
	+ '<button class="ct-cfg" title="Configurar">⚙</button><button class="ct-min" title="Recolher">−</button><button class="ct-hide" title="Esconder (volta pelo botão Rastreador da janela)">×</button></div>'
	+ '<div class="ct-cfgbox" hidden></div><div class="ct-body"></div><button class="ct-coletar" disabled><span>Coletar tudo</span><b>0</b></button><button class="ct-open">Abrir Caçadas</button></div>';
CacadasTracker.needFocus = false;
// #1511: altura escolhida nas pegas de cima e de baixo; aberto (h) e recolhido (hr) têm cada um a sua
const alturas = { keys: ['h', 'hr'] };
let ctAltura = null, mtAltura = null;
CacadasTracker.init = function () {
	this._host.style.left = `${trackerPrefs.x}px`;
	this._host.style.top = `${trackerPrefs.y}px`;
	this.draggable('.ct-head');
	const r = this.getRoot();
	r.querySelector('.ct-min').addEventListener('click', () => {
		trackerPrefs.collapsed = !trackerPrefs.collapsed;
		trackerPrefs.save?.();
		this.update(true);   // #903: clique do jogador redesenha na hora
	});
	r.querySelector('.ct-hide').addEventListener('click', () => CacadasTracker.setHidden(true));
	r.querySelector('.ct-open').addEventListener('click', () => CacadasWindow.open());
	r.querySelector('.ct-coletar').addEventListener('click', () => coletar(membros().length > 0, true));   // #1186
	r.querySelector('.ct-cfg').addEventListener('click', event => { event.stopPropagation(); ctConfig(r); });
	ctAltura = WinResize.height(this, {
		...alturas, box: () => r.querySelector('#CacadasTracker'), body: () => r.querySelector('.ct-body'), min: 170,
		prefs: trackerPrefs, key: () => (trackerPrefs.collapsed ? 'hr' : 'h'),
	});
};
/** #904: caixinha de configuração do rastreador (engrenagem do cabeçalho): intervalo de atualização do grupo. */
function ctConfig(r) {
	const box = r.querySelector('.ct-cfgbox'), btn = r.querySelector('.ct-cfg');
	if (!box.hidden) { box.hidden = true; btn.classList.remove('on'); return; }
	box.replaceChildren();
	const head = el('div', 'ct-cfg-h'), x = el('button', 'ct-cfg-x', '×');
	x.title = 'Fechar';
	x.addEventListener('click', () => { box.hidden = true; btn.classList.remove('on'); });
	head.append(el('b', '', 'Atualização do grupo'), x);
	const seg = el('div', 'ui-seg');
	for (const ms of INTERVALOS) {
		const b = el('button', ms === intervalo() ? 'on' : '', `${String(ms / 1000).replace('.', ',')} s`);
		b.addEventListener('click', () => {
			setIntervalo(ms);
			for (const o of seg.children) o.classList.toggle('on', o === b);
		});
		seg.append(b);
	}
	box.append(head, seg, el('small', '', 'De quanto em quanto tempo o estado do grupo (vida, mapa, o que cada um faz) é pedido ao servidor. Vale para a barra do Grupo e para este rastreador. Menor = mais rápido e mais pedidos.'));
	box.hidden = false;
	btn.classList.add('on');
}
CacadasTracker.setHidden = function (hidden) {
	trackerPrefs.hidden = !!hidden;
	trackerPrefs.save?.();
	this.update(true);   // #903: esconder pelo × não espera o mouse sair
	if (CacadasWindow.__active) drawTrackToggle();
};
CacadasTracker.isHidden = () => trackerPrefs.hidden;
/** Cartões do rastreador: diárias (`act`) e semanais em andamento (`wk`) de um personagem. */
function ctCartoes(body, act, wk, abrirDiaria, abrirSemanal, cor = '') {
	for (const { h, slot } of act) {
		const card = el('div', 'ct-hunt' + (h.complete ? ' ready' : '') + (cor ? ' de' : ''));
		if (cor) card.style.setProperty('--c', cor);
		const name = el('div', 'ct-name');
		if (h.noDeath) name.append(el('span', 'chal', '☠'));
		name.append(document.createTextNode(huntTitle(h)));
		card.append(name);
		if (dailyNeedsBoss(h)) card.append(el('div', 'ct-ready boss', h.astate === 2 ? bossOnMap(h) : `Abates completos: invoque o chefe em ${h.map}`));
		else if (h.complete) card.append(el('div', 'ct-ready', 'Pronta! Clique para entregar'));
		if (h.complete && h.boss && !champBoss(h)) card.append(ctGain(h));   // épico 57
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
		card.addEventListener('click', () => abrirDiaria(slot));
		body.append(card);
	}
	for (const { h, slot } of wk) {
		const ready = h.wstate === 3 || needsBoss(h) || weekMvpReady(h);
		const card = el('div', 'ct-hunt week' + (ready ? ' ready' : '') + (cor ? ' de' : ''));
		if (cor) card.style.setProperty('--c', cor);
		const name = el('div', 'ct-name');
		name.append(el('span', 'wk', 'Semanal · '), document.createTextNode(huntTitle(h)));
		card.append(name);
		if (h.wstate === 3 || weekMvpReady(h)) {
			card.append(el('div', 'ct-ready', 'Pronta! Clique para entregar'));
			if (h.boss && !champBoss(h)) card.append(ctGain(h));   // épico 57
		} else if (h.wstate === 2 && champBoss(h)) card.append(el('div', 'ct-ready boss', bossOnMap(h)));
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
		card.addEventListener('click', () => abrirSemanal(slot));
		body.append(card);
	}
}
/** Épico 57: o que a caçada de MVP dá ao entregar ("+1 Pedra da Alma de X"). */
function ctGain(h) {
	return el('div', 'ct-gain', bossList(h).map(b => `+${b.frags} Pedra${b.frags > 1 ? 's' : ''} da Alma de ${mobName(b.mob)}`).join(' · '));
}
/**
 * #905: Iniciar/Parar a fila do grupo, no topo da lista na visão Fila (fica preso no alto ao rolar). Iniciar = o mesmo
 * `gfila-iniciar` da janela; Parar = desliga o seu bot (`off`) e o servidor pausa a fila (a lista fica guardada). O resultado vai
 * para a Central de notificações (topo da tela), não para dentro do rastreador (pedido do usuário).
 */
// Progresso da rodada da fila (#905): o servidor tira da lista a caçada entregue, então o client lembra tudo o que passou pela
// fila nesta rodada (chaves "cid:slot") e conta como finalizada a que saiu entregue (a caçada sumiu do personagem) ou está
// pronta. Tirada da fila sem fazer (a caçada continua ativa e incompleta) sai do total. Zera quando a fila esvazia.
const RUN_KEY = 'cacadas.gfilaRun';
const gfilaRun = (() => {
	try { const o = JSON.parse(sessionStorage.getItem(RUN_KEY) || '{}'); return { total: new Set(o.total || []), feitas: new Set(o.feitas || []) }; }
	catch { return { total: new Set(), feitas: new Set() }; }
})();
function huntDaFila(k) {
	const [cid, slot] = k.split(':').map(Number), c = grupo.chars.find(x => x.cid === cid);
	if (!c) return undefined;   // fora do grupo agora: não dá para saber
	return slot >= 50 ? c.wk?.entries?.[slot - 50] || null : c.st?.active?.[slot] || null;
}
const prontaNaFila = (h, k) => !!h && (+k.split(':')[1] >= 50 ? h.wstate === 3 || weekMvpReady(h) : dailyReady(h));
function gfilaProgresso() {
	const atual = new Set(gfila.ordem);
	if (!gfila.loaded) return { feitas: 0, total: 0 };   // fila ainda não lida: não zera a rodada guardada
	if (!atual.size && !gfila.rodando) { gfilaRun.total.clear(); gfilaRun.feitas.clear(); }
	for (const k of atual) gfilaRun.total.add(k);
	for (const k of [...gfilaRun.total]) {
		if (atual.has(k)) continue;
		const h = huntDaFila(k);
		if (h === undefined || gfilaRun.feitas.has(k)) continue;
		if (h && !h.complete && !(h.wstate >= 3)) gfilaRun.total.delete(k);   // tirada da fila sem fazer
		else gfilaRun.feitas.add(k);                                          // entregue (sumiu) ou pronta
	}
	let prontas = 0;
	for (const k of atual) if (prontaNaFila(huntDaFila(k), k)) prontas++;
	try { sessionStorage.setItem(RUN_KEY, JSON.stringify({ total: [...gfilaRun.total], feitas: [...gfilaRun.feitas] })); } catch { /* sem armazenamento */ }
	return { feitas: gfilaRun.feitas.size + prontas, total: gfilaRun.total.size };
}
function ctBotaoFila() {
	const rodando = !!gfila.rodando, b = el('button', 'ct-fila-go' + (rodando ? ' on' : ''), rodando ? '■ Parar a fila' : '▶ Iniciar a fila');
	b.disabled = !gfila.loaded || (!rodando && !gfila.paradas.length);
	b.title = rodando ? 'Desliga o seu Auto Caça e pausa a fila do grupo (a lista continua)'
		: gfila.paradas.length ? `O seu Auto Caça vai de mapa em mapa com o grupo: ${gfila.paradas.length} parada(s)` : 'A fila do grupo está vazia';
	b.addEventListener('click', async event => {
		event.stopPropagation();
		if (!rawAsk) return;
		b.disabled = true;
		try {
			if (rodando) {
				await rawAsk('botui', 'off', 8000);
				gfila.rodando = false;
				screenToast({ icon: '■', title: 'Fila do grupo parada', text: 'O bot desligou; a lista da fila continua guardada.' });
				gfilaAsk('gfila');
			} else {
				const r = String(await rawAsk('botui', 'gfila-iniciar', 8000));
				if (!r.startsWith('ok')) throw Error(r.split('|')[1] || 'Não deu para começar.');
				lerGfila(r);
				screenToast({ icon: '▶', title: 'Fila do grupo começou', text: 'O bot vai para a primeira parada.', cls: 'rank' });
			}
		} catch (error) { screenToast({ icon: '!', title: 'Fila do grupo', text: error.message }); }
		CacadasTracker.update(true);
	});
	return b;
}
/**
 * #907 (decisão do usuário): a visão Fila é sequencial, então mostra uma lista só, na ordem da fila, sem os blocos por
 * personagem; cada cartão leva a cor e o nome do dono. As concluídas (prontas e ainda na fila) vão para uma lista à parte no
 * fim; as entregues saem da fila no servidor e contam só no "finalizadas/total" do seletor Fila.
 */
function ctFilaSequencia(body) {
	const porCid = new Map(grupo.chars.map(c => [c.cid, c]));
	const vez = [], feitas = [];
	for (const k of gfila.ordem) {
		const [cid, slot] = k.split(':').map(Number), c = porCid.get(cid);
		if (!c) continue;
		const semanal = slot >= 50, h = semanal ? c.wk?.entries?.[slot - 50] : c.st?.active?.[slot];
		if (!h || (semanal && !(h.wstate >= 1 && h.wstate <= 3))) continue;
		(prontaNaFila(h, k) ? feitas : vez).push({ c, h, slot, semanal });
	}
	const cartao = ({ c, h, slot, semanal }) => {
		const antes = body.lastElementChild;
		ctCartoes(body, semanal ? [] : [{ h, slot }], semanal ? [{ h, slot: slot - 50 }] : [],
			s2 => CacadasWindow.abrirDoGrupo(c, s2), k2 => CacadasWindow.abrirDoGrupo(c, 50 + k2), corDe(c.job));
		const card = body.lastElementChild;
		if (card && card !== antes) card.querySelector('.ct-name')?.prepend(el('span', 'ct-dono', `${c.nome} · `));
	};
	for (const e of vez) cartao(e);
	if (!vez.length && !feitas.length)
		body.append(el('div', 'ct-empty', gfila.loaded ? 'Nenhuma caçada do grupo na fila.' : 'Lendo a fila do grupo...'));
	else if (!vez.length) body.append(el('div', 'ct-empty', 'Todas as caçadas da fila estão prontas.'));
	if (feitas.length) {
		const fechado = ctGrupo.fechados.has('fila-feitas');
		const who = el('div', 'ct-who ct-feitas' + (fechado ? ' fechado' : ''));
		who.innerHTML = `Concluídas<span class="cont">${feitas.length}</span>`;
		who.title = fechado ? 'Mostrar as concluídas' : 'Recolher';
		who.addEventListener('click', () => { fechado ? ctGrupo.fechados.delete('fila-feitas') : ctGrupo.fechados.add('fila-feitas'); CacadasTracker.update(true); });
		body.append(who);
		if (!fechado) for (const e of feitas) cartao(e);
	}
	return { ativas: vez.length + feitas.length, prontas: feitas.length };
}
/** #832: rastreador do grupo. Uma seção por personagem (você primeiro), recolhível; filtro "Todas / Este mapa". */
const ctGrupo = { filtro: 'todas', fechados: new Set() };   // filtro: 'todas' | 'mapa' | 'fila' (#905)
function ctDesenhaGrupo(r, body) {
	// #903: "Este mapa" é o mapa do client (certo assim que o mapa carrega); o da barra do Grupo chega até 3 s depois do warp.
	const g = grupoEstado(), meu = g?.g?.find(m => m[0] === g.me);
	const mapa = String(MapRenderer.currentMap || '').replace(/\.(gat|rsw)$/i, '') || meu?.[9] || '';
	ctGrupo.mapa = mapa;
	if (!grupo.loaded && !grupo.loading) lerGrupo();
	if (!grupo.loaded && !grupo.chars.length) {   // #906: relendo com dados de antes, mostra os de antes (não esvazia)
		body.append(el('div', 'ct-empty', 'Lendo as caçadas do grupo...'));
		return { ativas: 0, prontas: 0 };
	}
	// Contadores (#905): Todas e Mapa = prontas/total das ativas; Fila = finalizadas/total da rodada da fila.
	const conta = { todas: [0, 0], mapa: [0, 0] };
	for (const c of grupo.chars) {
		const ativas = [...(c.st?.active || []).filter(Boolean).map(h => [h, dailyReady(h)]),
			...(c.wk?.entries || []).filter(h => h && h.wstate >= 1 && h.wstate <= 3).map(h => [h, h.wstate === 3 || weekMvpReady(h)])];
		for (const [h, pronta] of ativas) {
			conta.todas[1]++; if (pronta) conta.todas[0]++;
			if (h.map === mapa) { conta.mapa[1]++; if (pronta) conta.mapa[0]++; }
		}
	}
	const pg = gfilaProgresso();
	conta.fila = [pg.feitas, pg.total];
	const filtro = el('div', 'ct-filtro');
	for (const [v, nome, dica] of [['todas', 'Todas', 'Todas as caçadas ativas do grupo (prontas/total)'],
		['mapa', 'Mapa', `Só as caçadas deste mapa${mapa ? ` (${mapLabel(mapa)})` : ''} (prontas/total)`],
		['fila', 'Fila', 'Só as caçadas que estão na fila do grupo do bot, na ordem da fila (finalizadas/total desta rodada)']]) {
		const b = el('button', ctGrupo.filtro === v ? 'on' : '', nome);
		if (conta[v][1]) b.append(el('span', 'n', `${conta[v][0]}/${conta[v][1]}`));
		b.title = dica;
		b.addEventListener('click', event => {
			event.stopPropagation();
			ctGrupo.filtro = v;
			if (v === 'fila' && !gfila.loaded) { gfila.loaded = true; gfilaAsk('gfila'); }   // #905: a fila chega e redesenha
			CacadasTracker.update(true);   // #903: na hora
		});
		filtro.append(b);
	}
	body.append(filtro);
	if ((ctGrupo.filtro === 'fila' || !ctGrupo.inicioVisto) && !gfila.loaded) { gfila.loaded = true; gfilaAsk('gfila'); }   // #905; #908: 1ª leitura escolhe a visão
	if (ctGrupo.filtro === 'fila') {
		const fixo = el('div', 'ct-fila-fixo');   // fundo próprio: tapa os cartões ao rolar sem cobrir os seletores
		fixo.append(ctBotaoFila());
		body.append(fixo);
		return ctFilaSequencia(body);   // #907: lista única na ordem da fila, concluídas no fim
	}
	let ativas = 0, prontas = 0;
	const chars = [...grupo.chars].sort((a, b) => b.eu - a.eu);
	for (const c of chars) {
		// #905: Fila = as que estão na fila do grupo (chave "cid:slot"; semanal = 50 + k), na ordem da fila
		const pos = slot => gfila.ordem.indexOf(`${c.cid}:${slot}`);
		const ok = (h, slot) => ctGrupo.filtro === 'mapa' ? h.map === mapa : ctGrupo.filtro === 'fila' ? pos(slot) >= 0 : true;
		const porFila = (a, b) => pos(a.fila) - pos(b.fila);
		const act = (c.st?.active || []).map((h, slot) => h && ok(h, slot) && { h, slot, fila: slot }).filter(Boolean)
			.sort(ctGrupo.filtro === 'fila' ? porFila : (a, b) => ehMvp(b.h) - ehMvp(a.h));
		const wk = (c.wk?.entries || []).map((h, slot) => h && h.wstate >= 1 && h.wstate <= 3 && ok(h, 50 + slot) && { h, slot, fila: 50 + slot }).filter(Boolean);
		if (ctGrupo.filtro === 'fila') wk.sort(porFila);
		if (!act.length && !wk.length) continue;
		const pr = act.filter(a => dailyReady(a.h)).length + wk.filter(w => w.h.wstate === 3).length;
		ativas += act.length + wk.length;
		prontas += pr;
		const fechado = ctGrupo.fechados.has(c.cid);
		const who = el('div', 'ct-who' + (fechado ? ' fechado' : ''));
		who.innerHTML = `<i style="--c:${corDe(c.job)}"></i>${c.nome.replace(/[<&]/g, '')}${c.eu ? '<span class="eu">você</span>' : ''}`
			+ `<span class="cont">${act.length + wk.length}</span>${pr ? `<span class="pr">${pr} ✓</span>` : ''}`;
		who.title = fechado ? 'Mostrar as caçadas' : 'Recolher';
		who.addEventListener('click', () => { fechado ? ctGrupo.fechados.delete(c.cid) : ctGrupo.fechados.add(c.cid); CacadasTracker.update(true); });
		body.append(who);
		if (!fechado)
			ctCartoes(body, act, wk, slot => CacadasWindow.abrirDoGrupo(c, slot), k => CacadasWindow.abrirDoGrupo(c, 50 + k), corDe(c.job));
	}
	if (!ativas) body.append(el('div', 'ct-empty', ctGrupo.filtro === 'mapa' ? 'Nenhuma caçada do grupo neste mapa.'
		: ctGrupo.filtro === 'fila' ? (gfila.loaded ? 'Nenhuma caçada do grupo na fila.' : 'Lendo a fila do grupo...') : 'Ninguém do grupo tem caçada ativa.'));
	return { ativas, prontas };
}
/** `force` = ação do próprio jogador no rastreador (filtro, recolher): redesenha na hora mesmo com o mouse em cima (#903). */
CacadasTracker.update = function (force = false) {
	refreshColeta();   // #1186: números dos botões de coletar (aqui e na janela), mesmo com o mouse em cima
	let r = null;
	try { r = this.getRoot?.(); } catch (e) { return; }  // ainda não preparado
	if (!r || !this._host) return;
	// #836: abates seguidos redesenhavam o rastreador sob o mouse e o clique numa caçada se perdia. Com o mouse em cima,
	// espera ele sair (o progresso aparece logo depois).
	if (!force && this._host.matches(':hover') && r.querySelector('.ct-body')?.childElementCount) {
		if (!this._esperaMouse) {
			this._esperaMouse = true;
			this._host.addEventListener('mouseleave', () => { this._esperaMouse = false; this.update(); }, { once: true });
		}
		return;
	}
	this._host.style.display = trackerPrefs.hidden ? 'none' : '';
	const box = r.querySelector('#CacadasTracker');
	if (!box) return;
	box.classList.toggle('collapsed', !!trackerPrefs.collapsed);
	r.querySelector('.ct-min').textContent = trackerPrefs.collapsed ? '+' : '−';
	ctAltura?.apply();
	const body = r.querySelector('.ct-body');
	body.replaceChildren();
	const open = r.querySelector('.ct-open');
	open.replaceChildren(el('span', '', 'Abrir Caçadas'));
	if (membros().length) {   // #832: com grupo, as caçadas de todos (os seus dados, não os do personagem escolhido na janela)
		const { ativas, prontas } = ctDesenhaGrupo(r, body);
		r.querySelector('.ct-title').textContent = `Caçadas · grupo ${ativas}`;
		if (prontas) open.append(el('b', '', `${prontas} pronta${prontas > 1 ? 's' : ''}`));
		open.classList.toggle('ready', prontas > 0);
		open.title = prontas ? `${prontas} caçada(s) do grupo pronta(s) para entregar` : 'Abrir a janela de Caçadas';
		return;
	}
	const active = state.active.map((h, slot) => h && { h, slot }).filter(Boolean);
	const weekly = week.entries.map((h, slot) => h && h.wstate >= 1 && h.wstate <= 3 && { h, slot }).filter(Boolean);
	r.querySelector('.ct-title').textContent = `Caçadas ${active.length}/${state.maxAct}`;
	ctCartoes(body, active, weekly, slot => CacadasWindow.openSlot(slot), slot => CacadasWindow.openWeek(slot));
	if (!active.length && !weekly.length) {
		const vazio = el('div', 'ct-empty', state.day ? 'Nenhuma caçada ativa.' : statusErr ? 'Sem resposta do servidor. Clique aqui para tentar de novo ↻' : 'Carregando caçadas...');
		if (!state.day && statusErr) {
			vazio.style.cursor = 'pointer';
			vazio.addEventListener('click', event => { event.stopPropagation(); statusErr = false; statusFails = 0; CacadasTracker.update(true); refresh({ quiet: true }); });
		}
		body.append(vazio);
	}
	const avail = state.board.filter(Boolean).length;
	const ready = active.filter(a => a.h.complete).length;
	if (state.day) open.append(el('b', '', avail === 1 ? '1 disponível' : `${avail} disponíveis`));
	open.classList.toggle('ready', ready > 0);
	open.title = ready ? `${ready} caçada(s) pronta(s) para entregar` : 'Abrir a janela de Caçadas';
};
CacadasTracker.onAppend = function () {
	emWarp = false; mapaEm = Date.now(); agendarAposMapa();   // #906: mapa pronto; os pedidos guardados saem em seguida (#1191)
	this.update();
};
CacadasTracker.onRemove = function () {
	emWarp = true;   // #906: começou a troca de mapa (ou a ida à seleção): pedido automático espera o próximo mapa
	trackerPrefs.x = this._host.offsetLeft;
	trackerPrefs.y = this._host.offsetTop;
	trackerPrefs.save?.();
};

// ---------------------------------------------------------------------------
// Rastreador de MVPs (HUD): os favoritos com o respawn, sempre à vista.
// Mesmo jeito do rastreador das caçadas; posição lembrada em CacadasMvp.
// ---------------------------------------------------------------------------
const mvpTrackerCss = `:host{width:250px}
#CacadasMvpTracker{font:calc(var(--ui-fs) - 2px) var(--ui-font);color:var(--ui-tx);background:color-mix(in srgb,var(--ui-bg) 92%,transparent);border:1px solid var(--ui-win-line);border-radius:var(--ui-r-lg);box-shadow:var(--ui-shadow-sm);overflow:hidden}
#CacadasMvpTracker *{box-sizing:border-box}
#CacadasMvpTracker{position:relative}
#CacadasMvpTracker .mt-head button{position:relative;z-index:9}
#CacadasMvpTracker.ui-fixh .mt-msg{position:absolute;left:0;right:0;bottom:0;background:var(--ui-bg)}
#CacadasMvpTracker .mt-head{display:flex;align-items:center;gap:6px;height:26px;padding:0 6px 0 9px;cursor:move;background:var(--ui-field);border-bottom:1px solid var(--ui-line-2)}
#CacadasMvpTracker .mt-title{flex:1;font:bold calc(var(--ui-fs) - 1px) var(--ui-font);color:var(--ui-tx);text-shadow:var(--ui-tx-shadow)}
#CacadasMvpTracker .mt-head button{width:18px;height:18px;padding:0;border-radius:min(4px, var(--ui-r-max, 99px));border:1px solid var(--ui-line-2);background:var(--ui-tile);color:var(--ui-tx);font:bold calc(var(--ui-fs) - 1px)/14px var(--ui-font);cursor:pointer}
#CacadasMvpTracker .mt-head button:hover{background:var(--ui-sel)}
#CacadasMvpTracker .mt-body{padding:6px;display:flex;flex-direction:column;gap:4px;max-height:420px;overflow-y:auto}
#CacadasMvpTracker .mt-mvp{padding:5px 7px;border-radius:min(5px, var(--ui-r-max, 99px));background:var(--ui-field);border:1px solid var(--ui-line);border-left:3px solid var(--ui-line-2);cursor:pointer}
#CacadasMvpTracker .mt-mvp:hover{ filter: var(--ui-hov-f);background:var(--ui-field)}
#CacadasMvpTracker .mt-mvp.alive{border-left-color:var(--ui-line-2)}
#CacadasMvpTracker .mt-mvp.off{border-left-color:var(--ui-line);opacity:.7}
#CacadasMvpTracker .mt-top{display:flex;align-items:center;gap:7px}
#CacadasMvpTracker .mt-sprite{flex:none;width:40px;height:40px;border-radius:min(5px, var(--ui-r-max, 99px));background:radial-gradient(circle at 50% 70%,var(--ui-field) 0%,var(--ui-panel) 75%);border:1px solid var(--ui-line-2)}
#CacadasMvpTracker.collapsed .mt-sprite{width:26px;height:26px}
#CacadasMvpTracker .mt-info{flex:1;min-width:0}
#CacadasMvpTracker .mt-name{display:flex;align-items:center;gap:6px;font-weight:bold;color:var(--ui-tx)}
#CacadasMvpTracker .mt-name span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#CacadasMvpTracker .mt-rs{flex:none;font-size:calc(var(--ui-fs) - 3px);font-weight:bold;padding:0 6px;border-radius:min(8px, var(--ui-r-max, 99px));border:1px solid}
#CacadasMvpTracker .mt-rs.alive{color:var(--ui-ok);border-color:var(--ui-line-2);background:var(--ui-tile)}
#CacadasMvpTracker .mt-rs.dead{color:var(--ui-warn);border-color:var(--ui-line-2);background:var(--ui-tile)}
#CacadasMvpTracker .mt-rs.soon{color:var(--ui-tx);border-color:var(--ui-line-2);background:var(--ui-tile)}
#CacadasMvpTracker .mt-rs.off{color:var(--ui-tx-3);border-color:var(--ui-line);background:var(--ui-tile)}
#CacadasMvpTracker .mt-map{display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:2px;color:var(--ui-tx-2);min-height:17px;border-radius:min(3px, var(--ui-r-max, 99px));padding:0 2px}
#CacadasMvpTracker .mt-map:hover{background:var(--ui-tile-h)}
#CacadasMvpTracker .mt-go{display:none;flex:none;height:16px;padding:0 7px;border-radius:min(4px, var(--ui-r-max, 99px));border:1px solid var(--ui-ac);background:var(--ui-ac);color:var(--ui-on-ac);font:bold calc(var(--ui-fs) - 3px)/14px var(--ui-font);cursor:pointer}
#CacadasMvpTracker .mt-go:hover{background:var(--ui-ac);filter:var(--ui-hov-f)}
#CacadasMvpTracker .mt-map:hover .mt-go{display:block}
#CacadasMvpTracker .mt-map:hover b{display:none}
#CacadasMvpTracker .mt-msg{padding:4px 8px 6px;color:var(--ui-warn);font-size:calc(var(--ui-fs) - 3px);text-align:center}
#CacadasMvpTracker .mt-msg:empty{display:none}
#CacadasMvpTracker .mt-msg.ok{color:var(--ui-ok)}
#CacadasMvpTracker .mt-map span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#CacadasMvpTracker .mt-map b{flex:none;font-weight:normal;color:var(--ui-tx)}
#CacadasMvpTracker .mt-map.alive b{color:var(--ui-ok)}
#CacadasMvpTracker.collapsed .mt-map{display:none}
#CacadasMvpTracker .mt-empty{padding:6px 4px;color:var(--ui-tx-3);text-align:center;line-height:1.4}`;
const CacadasMvpTracker = new GUIComponent('CacadasMvpTracker', mvpTrackerCss);
CacadasMvpTracker.render = () => '<div id="CacadasMvpTracker"><div class="mt-head"><span class="mt-title">Favoritos</span>'
	+ '<button class="mt-min" title="Recolher">−</button><button class="mt-hide" title="Esconder (volta pelo botão Rastreador de favoritos, na aba Chefões)">×</button></div>'
	+ '<div class="mt-body"></div><div class="mt-msg"></div></div>';
CacadasMvpTracker.needFocus = false;
let mtClock = null;
let mtPoll = null;
let mtHover = false;
// Um canvas por MVP, reaproveitado a cada redesenho (só o DOM em volta muda). #709: desenhado pelo MobSprite (o do Atlas e
// do Bestiário), que ajusta o monstro ao quadro (o Entity desenhava em escala fixa: Doppelganger ficava minúsculo), e parado:
// só o cartão com o mouse em cima anima, a 10 quadros/s. Antes eram redesenhados a cada quadro do jogo (~570 ms a cada 20 s).
const mtSprites = new Map();  // mob -> { canvas, data, box }
function mtSprite(mob) {
	let t = mtSprites.get(mob);
	if (!t) {
		const canvas = el('canvas', 'mt-sprite');
		canvas.dataset.mob = mob;   // tooltip de monstro (#371)
		canvas.width = 80;   // 2x o tamanho na tela
		canvas.height = 80;
		t = { canvas, data: null, box: null, loading: false };
		mtSprites.set(mob, t);
	}
	// carrega (ou tenta de novo: falha passageira com o mapa carregando) a cada redesenho do corpo até dar certo
	if (!t.data && !t.loading) {
		t.loading = true;
		loadMob(mob).then(data => {
			t.loading = false;
			if (!data) return;
			t.data = data;
			t.box = bounds(data, 0);
			drawMob(t.canvas, data, { box: t.box, time: 0 });
		}, () => { t.loading = false; });
	}
	return t.canvas;
}
let mtHot = null, mtAnim = 0;
function mtDraw(card, time) {
	for (const c of card.querySelectorAll('canvas.mt-sprite')) {
		const t = mtSprites.get(+c.dataset.mob);
		if (t?.data) drawMob(c, t.data, { box: t.box, time });
	}
}
function mtRest() {
	clearInterval(mtAnim);
	mtAnim = 0;
	if (mtHot?.isConnected) mtDraw(mtHot, 0);
	mtHot = null;
}
function mtHoverCard(card) {
	if (card === mtHot) return;
	mtRest();
	if (!card) return;
	mtHot = card;
	mtAnim = setInterval(() => { if (mtHot?.isConnected && mtVisible()) mtDraw(mtHot, Date.now()); else mtRest(); }, 100);
}
let mtMsgTimer = null;
function mtMessage(text, kind = '') {
	let r = null;
	try { r = CacadasMvpTracker.getRoot?.(); } catch (e) { return; }
	const m = r?.querySelector('.mt-msg');
	if (!m) return;
	m.textContent = text || '';
	m.className = 'mt-msg' + (kind ? ' ' + kind : '');
	clearTimeout(mtMsgTimer);
	if (text) mtMsgTimer = setTimeout(() => { m.textContent = ''; }, 5000);
}
async function mtWarp(mob, map) {
	if (!ask) { mtMessage('Servidor indisponível.'); return; }
	mtMessage('Teleportando...');
	try {
		const p = String(await ask(CMD, AB_MOBS.has(mob) ? `abwarp ${map}` : `${isChefeFav(mob) ? 'chfwarp' : 'mvpwarp'} ${mob} ${map}`, 8000)).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Não foi possível teleportar.');
		mtMessage(`Indo para ${map}...`, 'ok');
	} catch (error) { mtMessage(error.message); }
}
CacadasMvpTracker.init = function () {
	this._host.style.left = `${mvpPrefs.x}px`;
	this._host.style.top = `${mvpPrefs.y}px`;
	this.draggable('.mt-head');
	const r = this.getRoot();
	r.querySelector('.mt-min').addEventListener('click', () => {
		mvpPrefs.collapsed = !mvpPrefs.collapsed;
		mvpPrefs.save?.();
		this.update();
	});
	r.querySelector('.mt-hide').addEventListener('click', () => CacadasMvpTracker.setHidden(true));
	const box = r.querySelector('#CacadasMvpTracker');
	// tooltips de monstro e de mapa (#371, #375): o MVP (sprite e nome) e cada linha de mapa
	MobTooltip.delegate(box, '[data-mob]', n => +n.dataset.mob, { foot: ['Clique: aba Chefões das Caçadas'] });
	MapTooltip.delegate(box, '.mt-map[data-map]', n => n.dataset.map, { foot: ['Ir ➜: teleportar'] });
	box.addEventListener('mouseenter', () => { mtHover = true; });
	box.addEventListener('mouseleave', () => { mtHover = false; mtHoverCard(null); this.update(); });
	box.addEventListener('pointerover', event => mtHoverCard(event.target.closest?.('.mt-mvp') || null));
	mtAltura = WinResize.height(this, {
		...alturas, box: () => box, body: () => r.querySelector('.mt-body'), min: 90,
		prefs: mvpPrefs, key: () => (mvpPrefs.collapsed ? 'hr' : 'h'),
	});
};
function saveMtPosition() {
	const host = CacadasMvpTracker._host;
	if (!host || host.style.display === 'none') return;
	const x = parseFloat(host.style.left), y = parseFloat(host.style.top);
	if (!Number.isFinite(x) || !Number.isFinite(y)) return;
	mvpPrefs.x = x;
	mvpPrefs.y = y;
	mvpPrefs.save?.();
}
CacadasMvpTracker.onDragStop = (_event, { moved, cancelled }) => { if (moved && !cancelled) saveMtPosition(); };
CacadasMvpTracker.setHidden = function (hidden) {
	if (hidden) saveMtPosition();
	mvpPrefs.trackHidden = !!hidden;
	mvpPrefs.save?.();
	this.update();
};
function mtVisible() { return !mvpPrefs.trackHidden && mvpPrefs.fav.length > 0; }
CacadasMvpTracker.update = function () {
	let r = null;
	try { r = this.getRoot?.(); } catch (e) { return; }
	if (!r || !this._host) return;
	this._host.style.display = mtVisible() ? '' : 'none';
	if (!mtVisible()) return;
	if (!mvpData.loaded) loadMvps();
	if (!mvpState.at) loadMvpState();
	if (!chefeData.loaded) loadChefes();
	if (!abData.at && mvpPrefs.fav.some(mob => AB_MOBS.has(mob))) loadAbates();
	const box = r.querySelector('#CacadasMvpTracker');
	if (!box) return;
	box.classList.toggle('collapsed', !!mvpPrefs.collapsed);
	r.querySelector('.mt-min').textContent = mvpPrefs.collapsed ? '+' : '−';
	mtAltura?.apply();
	const favs = mvpPrefs.fav.slice();
	const aliveN = favs.filter(mob => (isChefeFav(mob) ? chefeData.byMob.get(mob).maps.some(x => chefeAlive(x) > 0) : spawnsOf(mob).some(x => x.st === 1))).length;
	r.querySelector('.mt-title').textContent = `Favoritos ${aliveN}/${favs.length}`;
	const body = r.querySelector('.mt-body');
	// #470: a cada segundo só os tempos mudam; o corpo é refeito quando a lista, um estado ou um nome muda
	const shape = mtShape(favs);
	if (shape === mtShapeNow && body.childElementCount) { for (const f of mtLive) f(); return; }
	mtShapeNow = shape;
	mtLive = [];
	body.replaceChildren();
	for (const mob of favs) {
		if (isChefeFav(mob)) { body.append(mtChefe(chefeData.byMob.get(mob))); continue; }
		const rows = spawnsOf(mob);
		const badge = respawnBadge(rows);
		const card = el('div', 'mt-mvp ' + (badge?.cls || ''));
		const top = el('div', 'mt-top');
		const info = el('div', 'mt-info');
		top.append(mtSprite(mob), info);
		card.append(top);
		const name = el('div', 'mt-name');
		const nameEl = el('span', '', mobName(mob));
		nameEl.dataset.mob = mob;
		name.append(nameEl);
		if (badge) { const i = el('i', 'mt-rs ' + badge.cls, badge.text); name.append(i); mtLive.push(() => mtText(i, respawnBadge(spawnsOf(mob))?.text || '')); }
		info.append(name);
		if (!rows.length) info.append(el('div', 'mt-map', mvpState.at ? 'Respawn não controlado pelo mod' : 'Lendo...'));
		rows.forEach((x, n) => {
			const line = el('div', 'mt-map' + (x.st === 1 ? ' alive' : ''));
			line.dataset.map = x.map;
			const b = el('b');
			const tick = () => {
				const cur = spawnsOf(mob)[n] || x, now = serverNow();
				mtText(b, mtMapText(cur, now));
				const tip = cur.death ? `Última morte há ${dur(now - cur.death)}${cur.killer ? ` por ${cur.killer}` : ''} · ${cur.kills} abate(s)` : '';
				if (line.title !== tip) line.title = tip;
			};
			tick();
			mtLive.push(tick);
			line.append(el('span', '', x.map), b);
			const go = el('button', 'mt-go', 'Ir ➜');
			go.title = `Teleportar para ${mapName(x.map)}${mvpData.cost ? ` (${fmt(mvpData.cost)} zeny)` : ''}`;
			go.addEventListener('click', event => { event.stopPropagation(); mtWarp(mob, x.map); });
			line.append(go);
			info.append(line);
		});
		card.addEventListener('click', () => CacadasWindow.openMvp(mob));
		body.append(card);
	}
};
let mtShapeNow = '';
let mtLive = [];   // atualizadores dos textos de tempo do corpo atual
const mtText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
function mtMapText(x, now) {
	return x.st === 1 ? (x.born ? `vivo há ${dur(now - x.born)}` : 'vivo')
		: x.st === 0 ? (x.next - now <= 15 ? 'nascendo...' : `em ${dur(x.next - now)}`)
		: x.st === 2 ? 'desligado' : x.st === 3 ? 'sem mapa' : respawnBadge([x]).text;
}
/** O que muda a estrutura do rastreador (classes, linhas, botões, nomes); os tempos ficam de fora. */
function mtShape(favs) {
	const now = serverNow();
	return JSON.stringify([mvpState.at ? 1 : 0, mvpData.cost, favs.map(mob => {
		if (isChefeFav(mob)) {
			const c = chefeData.byMob.get(mob);
			return ['c', mob, mobName(mob), chefeBadge(c).cls, c.maps.map(x => [x.map, chefeAlive(x) > 0, x.warp])];
		}
		const rows = spawnsOf(mob);
		return ['m', mob, mobName(mob), respawnBadge(rows)?.cls ?? '-', rows.map(x => [x.map, x.st, x.st === 0 && x.next - now <= 15])];
	})]);
}
/** Favorito que é chefe (os ids de chefe e de MVP não se cruzam). */
function isChefeFav(mob) { return chefeData.byMob.has(mob) && !mvpData.byMob.has(mob); }
/** Cartão do rastreador para um chefe favorito (#408): estado de cada mapa pelo spawn nativo. */
function mtChefe(c) {
	const badge = chefeBadge(c);
	const card = el('div', 'mt-mvp ' + badge.cls);
	const top = el('div', 'mt-top');
	const info = el('div', 'mt-info');
	top.append(mtSprite(c.mob), info);
	card.append(top);
	const name = el('div', 'mt-name');
	const nameEl = el('span', '', mobName(c.mob));
	nameEl.dataset.mob = c.mob;
	const tag = el('i', 'mt-rs ' + badge.cls, badge.text);
	name.append(nameEl, tag);
	info.append(name);
	mtLive.push(() => { const cur = chefeData.byMob.get(c.mob); if (cur) mtText(tag, chefeBadge(cur).text); });
	c.maps.forEach((x, n) => {
		const alive = chefeAlive(x) > 0;
		const line = el('div', 'mt-map' + (alive ? ' alive' : ''));
		line.dataset.map = x.map;
		const b = el('b');
		const tick = () => {
			const cur = chefeData.byMob.get(c.mob)?.maps[n] || x, left = chefeLeft(cur);
			mtText(b, chefeAlive(cur) > 0 ? `vivo ${chefeAlive(cur)}/${cur.total}` : left > 15 ? `em ${dur(left)}` : 'nascendo...');
		};
		tick();
		mtLive.push(tick);
		line.append(el('span', '', x.map), b);
		if (x.warp) {
			const go = el('button', 'mt-go', 'Ir ➜');
			go.title = `Teleportar para ${mapName(x.map)}${mvpData.cost ? ` (${fmt(mvpData.cost)} zeny)` : ''}`;
			go.addEventListener('click', event => { event.stopPropagation(); mtWarp(c.mob, x.map); });
			line.append(go);
		}
		info.append(line);
	});
	card.addEventListener('click', () => CacadasWindow.openMvp(c.mob));
	return card;
}
CacadasMvpTracker.onAppend = function () {
	clearInterval(mtClock);
	clearInterval(mtPoll);
	// contagem a cada segundo (só redesenha); relê o servidor a cada 30 s
	mtClock = setInterval(() => { if (mtVisible() && !mtHover) this.update(); }, 1000);
	mtPoll = setInterval(() => { if (mtVisible()) { loadMvpState(true); if (mvpPrefs.fav.some(isChefeFav)) loadChefes(true); } }, 30000);
	// no mapa novo a resposta pode se perder: pede um pouco depois
	setTimeout(() => { if (mtVisible()) { loadMvps(); loadMvpState(true); } }, 2500);
	this.update();
};
CacadasMvpTracker.onRemove = function () {
	mtRest();
	clearInterval(mtClock);
	clearInterval(mtPoll);
	saveMtPosition();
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
/** #868: abre a aba Fragmentos já no MVP (clique no aviso da Pedra da Alma). */
CacadasWindow.openFrag = function (mob) {
	tab = 'frag';
	this.open();
	refreshStones();
	loadMvps();
	select('frag', mob);
	draw();
};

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

// ---------------------------------------------------------------------------
// Tooltips de monstro e de mapa (#371, #375): MVP vivo/morto, MVP favorito e caçadas em andamento.
// ---------------------------------------------------------------------------
WorldData.setMvpState((mob, map) => {
	if (!mvpState.at) { if (!ask) return undefined; loadMvpState(); return null; }   // null: lendo (o tooltip mostra o lugar)
	const now = serverNow();
	return spawnsOf(mob, map).map(r => {
		const b = respawnBadge([r]);
		const text = r.st === 1 ? (r.born ? `vivo há ${dur(now - r.born)}` : 'vivo')
			: r.st === 0 ? (r.next - now <= 15 ? 'nascendo...' : `nasce em ${dur(r.next - now)}`) : b?.text || '';
		return { map: r.map, alive: r.st === 1, soon: b?.cls === 'soon', text };
	});
});
/** Caçadas em andamento (diárias e semanais) que pedem este monstro ou este mapa. */
function huntsNow() {
	return [...state.active.filter(Boolean).map(h => ['Caçada', h]), ...week.entries.filter(h => h && h.wstate !== 4).map(h => ['Semanal', h])];
}
MobTooltip.addChip({ id: 'mvpfav', order: 30, label: 'Favorito (MVP ou chefe)', provider: 'Caçadas', render: id => (mvpPrefs.fav.includes(Number(id)) ? [[isChefeFav(Number(id)) ? '★ Chefe favorito' : '★ MVP favorito', 'hunt']] : null) });
MobTooltip.addChip({ id: 'hunt', order: 50, label: 'Caçada em andamento', provider: 'Caçadas', render(id) {
	const out = [];
	for (const [kind, h] of huntsNow()) {
		const o = h.objectives.find(x => x.id === Number(id));
		if (o) out.push([`${kind}: ${Math.min(o.done, o.goal)}/${o.goal}`, 'hunt']);
		else if (bossList(h).some(b => b.mob === Number(id))) out.push([`${kind}: chefe final`, 'hunt']);
	}
	return out.slice(0, 2);
} });
MapTooltip.addChip({ id: 'hunt', order: 70, label: 'Caçada em andamento', provider: 'Caçadas', render(id) {
	return huntsNow().filter(([, h]) => h.map === id).slice(0, 2).map(([kind, h]) => [`${kind}: ${huntTitle(h)} ${totalDone(h)}/${totalGoal(h)}`, 'hunt']);
} });

/**
 * Troca de personagem do grupo (#801): as caçadas ativas, o quadro e as semanais são do personagem. Limpa na hora (o
 * rastreador e o ícone não mostram mais as do anterior) e pede as do novo sem esperar os 2,5 s do mapa.
 */
CacadasIcon.onTrocaPersonagem = function () {
	clearTimeout(iconTimer);
	state = { ...state, board: [], active: [], doneToday: [], left: 0, done: 0, level: 0, nextBase: 0, nextJob: 0 };
	week = { ...week, entries: [], frags: [] };
	selectedBoard.clear();
	selected = { tab, index: -1 };
	CacadasIcon.update();
	CacadasTracker.update?.();
	if (CacadasWindow.__active) draw();
	refresh({ quiet: true });
	refreshWeek();
	if (mtVisible()) { loadMvps(); loadMvpState(true); }
};
export default UIManager.addComponent(CacadasWindow);
export const cacadasIcon = UIManager.addComponent(CacadasIcon);
// Atalho pelo hub (#568): abre; se outra janela está na frente, traz para frente; na frente, fecha. position.hotkey segue como cópia.
const hotkey = Hotkeys.register({
	id: 'cacadas.open', label: 'Abrir as Caçadas', module: 'Caçadas', group: 'caca', icon: cacadasIcon,
	legacy: { prefs: position, field: 'hotkey' }, when: () => CacadasIcon.__active,
	run: () => {
		if (!CacadasWindow.__active) CacadasWindow.open();
		else if (!onTop(CacadasWindow)) CacadasWindow.focus();
		else CacadasWindow.close();
	},
});
export const cacadasTracker = UIManager.addComponent(CacadasTracker);
export const cacadasMvpTracker = UIManager.addComponent(CacadasMvpTracker);
export { CacadasArena as cacadasArena };
export { CacadasAbates as cacadasAbates };
// Contagem, espera ou chefe por abates mudou: a aba Chefões e o rastreador de favoritos acompanham (no lugar, sem recriar a grade).
abAoMudar(() => {
	CacadasMvpTracker.update();
	if (!CacadasWindow.__active) return;
	drawBossCount();
	if (tab === 'mvp') { drawList(); drawDetail(); }
});
export { CacadasAdmin as cacadasAdmin };
