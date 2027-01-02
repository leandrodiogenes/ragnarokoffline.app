/**
 * Janela de Dungeons (épico 86, #1413), no lugar da Memorial Dungeon do jogo. Prévia: ro-source/docs/dungeons/preview.html; plano: PLANO.md.
 *
 * - DungeonDados.js: a tabela das instâncias oficiais (gerada). DungeonEstado.js: a conta de "Pronta". DungeonGuias.js: os guias escritos.
 * - O servidor (@dungui, dungeon.hpp) só informa nível, quests, variáveis, itens, grupo e a instância aberta, e leva até a entrada.
 * - O quadro na tela (DungeonTrack, do EventKit) mostra o prazo para entrar ou o tempo que falta. Quem avisa que algo mudou é o pacote do
 *   jogo que abria a Memorial Dungeon (dungeons.py desvia para `memorialChanged`); sem dungeon aberta, nada é pedido na troca de mapa.
 * - Aba Nossas (#1415): DungeonNossas.js (ficha e guia), DungeonLuta.js (painel, resultado e áreas no chão); o motor é o dungeon_motor.hpp.
 * - Ranking (#1647): DungeonRank.js, também no lugar da ficha (`lado` = 'rank').
 * - Prêmios das nossas (#1418), loja, baú da semana e Provações (#1533): DungeonPremios.js; a ficha da direita dá lugar à loja e ao baú da semana (`lado`).
 * - Configurar (#1486, só GM): DungeonConfig.js. Vida, reviver e tempo da ficha vêm do servidor (`nossas`), já com o que foi configurado.
 * - Guia de Quests (#1427): o requisito de história que falta mostra onde o personagem está nela e abre o Guia (`help`, em DungeonEstado.js); o caminho é o `pathTo` do
 *   GuiaQuestsDados.js, com o progresso que o próprio Guia leu. Cada janela relê junto com a outra, para as duas dizerem a mesma coisa.
 * - Ficha com cabeçalho, abas e rodapé de altura fixa: trocar de aba ou de dungeon não move nada em volta.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { albumOf } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import DropChance from 'UI/Components/DropChance/DropChance.js';
import Armario from 'UI/Components/ArmarioWindow/Armario.js';
import MobTooltip, { ELE_C, WorldData, mapDisplay, mobLabel, weakChips } from 'UI/Components/Tooltips/MobTooltip.js';
import { ELEMENTS, RACES, SIZES, mapPicture } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { bounds, drawMob, loadMob } from 'UI/Components/BestiarioWindow/MobSprite.js';
import { createTracker, portrait } from 'UI/Components/EventKit/EventKit.js';
import { acao, grupoEstado } from 'UI/Components/GrupoWidget/GrupoWidget.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import WinMax from 'UI/Components/UiTheme/WinMax.js';
import loadRetry, { RETRY_TEXT } from 'UI/Components/UiTheme/LoadRetry.js';
import { EPISODES, pathText, pathTo } from 'UI/Components/GuiaQuestsWindow/GuiaQuestsDados.js';
import OFICIAIS from './DungeonDados.js';
import GUIAS_OFICIAIS from './DungeonGuias.js';
import { DIFS, GUIAS, NOSSAS, situacaoNossa, ROMANOS, nomeDif, arcano } from './DungeonNossas.js';
import * as Luta from './DungeonLuta.js';
import * as Premios from './DungeonPremios.js';
import { montar as montarConfig } from './DungeonConfig.js';
import { montar as montarPremios } from './DungeonPremiosConfig.js';
import { montar as montarBaralho } from './DungeonBaralho.js';
import { montar as montarVeio } from './DungeonBau.js';
import WinGuide from 'UI/Components/UiTheme/WinGuide.js';
import { topics } from './DungeonAjuda.js';
import { montar as montarRank } from './DungeonRank.js';
import { asks, clock, situation } from './DungeonEstado.js';
import html from './DungeonWindow.html?raw';
import css from './DungeonWindow.css?raw';
import bauCss from './DungeonBau.css?raw';

const DATA = [...NOSSAS, ...OFICIAIS], GUIDES = { ...GUIAS_OFICIAIS, ...GUIAS };
const win = new GUIComponent('DungeonWindow', css + bauCss);
win.render = () => html;
const icon = new GUIComponent('DungeonIcon', ':host{--ui-mod:#9a6fd0;right:3px;top:221px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px}');
icon.render = () => '<button class="ui-hudbtn" title="Dungeons"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 21V9l3-2V4h3v2h6V4h3v3l3 2v12"/><path d="M8.5 21v-6a3.5 3.5 0 0 1 7 0v6M12 12v9M3 21h18"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('DungeonWindow', { x: 180, y: 60, w: 0, h: 0, max: false, hotkey: null, tab: 'o', sort: 'st', sel: 12, page: 'v', fav: [], dif: 0, ab: 1, grau: 0, mao: false, falta: false, posso: false, aba: 'vit', rank: { aba: 'q', d: 0, k: -1, o: 'tempo' } }, 1.0);
prefs.rank ||= { aba: 'q', d: 0, k: -1, o: 'tempo' };   // preferência gravada antes do ranking
const save = () => prefs.save?.();
const TABS = [['n', 'Nossas'], ['o', 'Oficiais'], ['h', 'História'], ['f', '★']], PAGES = [['v', 'Visão geral'], ['f', 'Como fazer'], ['c', 'Chefes'], ['p', 'Prêmios']];
const ASK = asks(OFICIAIS), byId = new Map(DATA.map(d => [d.id, d]));
const DOOR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 21h16M6 21V9a6 6 0 0 1 12 0v12M12 13v.01"/></svg>';

let lado = '';   // '' a ficha | 'loja' | 'sem' (baú da semana) | 'rank'
let nossas = null, config = null, premiosCfg = null;   // resposta do @dungui nossas; tela Configurar
let ask = null, state = null, failed = '', keepOpen = false, resizer = null, maxer = null, keyControl = null, busy = false;
let q = '', ready = false, step = 0, boss = 0;

const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const $$ = s => [...root().querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
const dec = n => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const toast = (text, kind = 'ok') => UiTheme.winToast(win, text, kind);
const itemName = id => DB.getItemName?.({ ITID: id, IsIdentified: 1 }, { showItemRefine: false, showItemSlots: false, showItemGrade: false, showItemOptions: false }) || DB.getItemInfo(id)?.identifiedDisplayName || `Item #${id}`;
/** 1.234.567.890 -> "1,2 bilhão". */
function big(n) {
	const [v, one, many] = n >= 1e9 ? [n / 1e9, 'bilhão', 'bilhões'] : n >= 1e6 ? [n / 1e6, 'milhão', 'milhões'] : [n / 1e3, 'mil', 'mil'], r = Number(v.toFixed(v < 100 ? 1 : 0));
	return n < 1000 ? String(n) : `${r.toLocaleString('pt-BR')} ${r < 2 ? one : many}`;
}
const M = ([id, name, lv, hp, taken, ele, eleLv, race, size, mvp]) => ({ id, name, lv, hp, taken, ele, eleLv, race, size, mvp, real: hp * 100 / Math.max(1, taken) });
/** A vida do chefe nosso é a da dificuldade escolhida. */
const nivel = d => (d.prova ? prefs.grau : Math.min(prefs.dif, 2)), noAbismo = d => d.k === 'n' && !d.prova && prefs.dif > 2;
/** Vida do chefe no Abismo `n` (1 a 10), em bilhões: a do Pesadelo x o do servidor. */
const vidaAbismo = (d, n) => d.vida[2] * (nossas?.ab?.vida[n - 1] || 1000) / 1000, vidaDe = d => (noAbismo(d) ? d.vida.map(() => vidaAbismo(d, prefs.ab)) : d.prova && prefs.mao && d.vidaMao ? d.vidaMao : d.vida);
/** Vários chefes em sequência: cada um tem a parte dele (`partes`, em milésimos). */
const hpOf = (d, b, i) => { const hp = d.partes && d.vida ? vidaDe(d)[nivel(d)] * 1e6 * (d.partes[d.b.findIndex(x => x[0] === b.id)] || 0) : d.vida && i <= (d.duas || 0) ? vidaDe(d)[nivel(d)] * 1e9 / (d.duas ? 2 : 1) : 0; return hp ? { ...b, hp, real: hp } : b; };   // duas: gêmeas, metade para cada
const bossName = b => { const n = mobLabel(b.id); return /^Monstro #/.test(n) ? b.name : n; };
const top = d => (d.b.length ? d.b.map(M).reduce((a, b) => (b.real > a.real ? b : a)) : null);
/** A janela do Guia de Quests. Pedida na hora: uma importa os dados da outra, nunca a janela. */
const guide = () => { try { return UIManager.getComponent('GuiaQuestsWindow'); } catch { return null; } };
const way = d => { const s = guide()?.progress?.(); if (!s) return null; const path = pathTo(d.id, s); return { path, text: path ? pathText(path) : '' }; };
/** No passo da história que é esta dungeon, quem abre pode ser outro NPC: o passo, ou null. */
const storyStep = d => { const p = d.k === 'n' ? null : way(d)?.path, s = p && EPISODES[p.now.episode]?.steps?.[p.now.step]; return s?.npc && s.dg === d.id ? s : null; };
/** Por que não dá para entrar neste nível do Abismo ('' = dá). Só dungeon vencida no Pesadelo, e um nível por vez, em qualquer uma. */
function travaAbismo(d, n) {
	if (!nossas?.ab) return 'O Abismo chega quando o servidor for reiniciado';
	if (!Premios.linha(d.id)?.[4].slice(2).some(Boolean)) return `Vença ${d.n} no Pesadelo para abrir o Abismo aqui`;
	return n > nossas.ab.ate + 1 ? `Vença antes o Abismo ${ROMANOS[nossas.ab.ate]}, em qualquer dungeon` : '';
}
/** A situação na ficha: a da lista e, no Abismo, a trava do nível (a lista não muda com o nível escolhido, senão as linhas trocariam de lugar). */
function sitFicha(d) {
	const s = sit(d), por = noAbismo(d) && s.ready ? travaAbismo(d, prefs.ab) : '';
	return por ? { ...s, tone: 'warn', label: `Abismo ${ROMANOS[prefs.ab - 1]}`, why: por, ready: false } : s;
}
const sit = d => (d.k === 'n' ? situacaoNossa(d, state, nossas, Premios) : state ? situation(d, state, performance.now()) : { tone: '', label: failed ? '?' : '…', why: failed || 'Lendo do servidor', ready: false, reqs: [] });
const dur = t => (t >= 3600 ? `até ${t / 3600} hora${t > 3600 ? 's' : ''}` : `até ${t / 60} min`);

// ---------------------------------------------------------------- servidor
async function call(line, timeout = 10000) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask('dungui', line, timeout)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1));
}
let reading = null;
const read = (story = win.__active) => (reading ||= readNow(story).finally(() => { reading = null; }));
async function readNow(story) {
	const [s, own] = await Promise.all([call(`estado ${ASK}`), call('nossas').catch(() => null), Premios.ler(call), story && guide()?.reread?.()]);   // servidor antigo não tem as nossas
	nossas = own || { l: [], g: [], in: 0 };
	for (const [id, , , , , vida, reviver, tempo] of nossas.l) if (vida) Object.assign(byId.get(id) || {}, { vida: vida.map(n => n / 1000), reviver, tempo: tempo.map(n => n / 60) });
	for (const [id, , , , , vida, reviver, tempo, vidaMao, tempoMao] of nossas.pv || []) Object.assign(byId.get(id) || {}, { vida: vida.map(n => n / 1000), reviver, tempo: tempo.map(n => n / 60), vidaMao: vidaMao.map(n => n / 1000), tempoMao: tempoMao.map(n => n / 60) });
	s.at = performance.now();
	state = s;
	failed = '';
	drawTrack();
	if (win.__active) refresh();
	guide()?.redraw?.();
}
const reload = () => loadRetry(async () => { await read(); return true; }, { alive: () => win.__active || !state, onFail: error => { failed = error.message; if (win.__active) refresh(); } });
let later = 0;
/** O jogo avisou que a instância mudou (criada, prazo novo, encerrada). Vários pacotes seguidos viram um pedido. */
export function memorialChanged() { clearTimeout(later); later = setTimeout(() => read().catch(() => {}), 400); }
globalThis.__dungeons = { memorialChanged, fail: why => { win.openAt(Luta.inside() || prefs.sel); toast(why, 'bad'); }, open: id => win.openAt(id),
	/** Abre uma dungeon nossa já no nível `n` do Abismo (o Encantador, pelos materiais). */
	/** As três cartas da última vitória no Abismo (o resultado da luta). */
	cartas: async () => { win.openAt(Luta.inside() || prefs.sel); try { await Premios.ler(call); } catch { /* a janela já avisa */ } baralho.abrir(); },
	abismo: n => { prefs.dif = 3; prefs.ab = n; const d = byId.get(prefs.sel); win.openAt(d?.k === 'n' && !d.prova ? d.id : 90001, 'v'); }, toggle: () => win.toggle() };

async function go(id, n = 0) {
	if (busy) return;
	busy = true;
	try { await call(`ir ${id} ${n}`); toast(n ? 'Você está perto de quem resolve isso.' : 'Você está perto da entrada.'); } catch (error) { toast(error.message, 'bad'); } finally { busy = false; }
}
/** Vai a um ponto pelo servidor do Guia de Quests (qualquer mapa). */
async function travel([name, map, x, y]) {
	if (busy) return;
	busy = true;
	try {
		if (!ask) throw Error('Servidor indisponível.');
		const text = String(await ask('questui', `go ${map} ${x} ${y}`, 10000));
		if (!text.startsWith('ok|')) throw Error(text.split('|')[1] || 'Resposta inválida do servidor.');
		toast(`Você está perto de ${name}.`);
	} catch (error) { toast(error.message, 'bad'); } finally { busy = false; }
}
/** Entrar direto (#1423): o servidor abre a oficial e entra. */
async function straight(d) {
	if (busy) return;
	busy = true;
	try { await call(`direto ${d.id}`, 15000); win.close(); } catch (error) { toast(error.message, 'bad'); read().catch(() => {}); } finally { busy = false; }
}
/** Entra com o grupo na dungeon nossa escolhida, ou sai dela. */
async function enter(d) {
	if (busy) return;
	busy = true;
	try {
		if (nossas?.in === d.id) await call('sair');
		else {
			const passe = !d.prova && Premios.pr && !Premios.aberta(d.id);
			if (passe && !await UiTheme.winConfirm(win, { title: `Entrar em ${d.n} hoje?`, text: `Ela está fechada e abre ${Premios.quando(d.id)}. Entrar agora gasta 1 Dungeon Pass.`, ok: 'Usar o passe' })) return;
			await call(`entrar ${d.id} ${noAbismo(d) ? 10 + prefs.ab : nivel(d)}${passe ? ' passe' : ''}${d.prova && prefs.mao ? ' mao' : ''}`, 15000);
			win.close();
		}
	} catch (error) { toast(error.message, 'bad'); read().catch(() => {}); } finally { busy = false; }
}
win.serverEvent = text => { try { if (Luta.event(text)) { ranking.solta(); if (win.__active) read().catch(() => {}); } } catch (error) { console.error('[Dungeons]', error); } };
async function end() {
	const d = byId.get(state?.in?.id);
	if (!d) return;
	if (!win.__active) win.openAt(d.id);
	if (!await UiTheme.winConfirm(win, { title: `Encerrar ${d.n}?`, text: 'A dungeon fecha agora e quem estiver dentro sai dela. A espera para repetir continua valendo.', ok: 'Encerrar', danger: true })) return;
	try { await call('encerrar'); toast('Dungeon encerrada.'); } catch (error) { toast(error.message, 'bad'); }
	read().catch(() => {});
}

// ---------------------------------------------------------------- quadro na tela
const track = createTracker('DungeonTrack', { mod: '#9a6fd0', width: 340 });   // tema: dado (cor do módulo)
let ticking = 0;
const left = () => { const i = state?.in; return i ? Math.max(0, (i.in || !i.idle ? i.keep : i.idle) - (performance.now() - state.at) / 1000) : 0; };
function drawTrack() {
	clearInterval(ticking);
	const i = state?.in, d = i && byId.get(i.id);
	if (!d) { track.hide(); return; }
	const others = (grupoEstado()?.g?.length || 0) > 1 && !grupoEstado().v;
	track.show({
		head: d.n, time: i.wait ? '' : clock(left()),
		goal: i.wait ? 'Abrindo a dungeon…' : i.in ? 'Tempo que falta' : i.idle ? 'Entre antes que ela feche' : 'Aberta: tem gente dentro',
		sub: i.in ? '' : `Fale com ${d.e[3]} para entrar.`,
		buttons: [
			i.in ? { text: 'Chamar o grupo', pri: true, title: others ? 'Traz para o seu lado os seus personagens que estão sem client' : 'Nenhum outro personagem no seu Grupo agora', click: callGroup } : { text: 'Ir até a entrada', pri: true, click: () => fromTrack(d.id) },
			{ text: 'Ver a ficha', click: () => win.openAt(d.id) },
			...(i.end ? [{ text: 'Encerrar', title: 'Fecha a dungeon para o grupo todo', click: end }] : []),
		],
	});
	if (!i.wait) ticking = setInterval(() => {
		const node = track.getRoot?.()?.querySelector('.hd .t'), s = left(), text = clock(s);
		if (node && node.textContent !== text) node.textContent = text;
		if (s <= 0) { clearInterval(ticking); memorialChanged(); }
	}, 500);
}
async function fromTrack(id) { try { await call(`ir ${id} 0`); } catch (error) { win.openAt(id); toast(error.message, 'bad'); } }
async function callGroup() {
	const r = await acao('chamar');
	if (!UIManager.getComponent('GrupoWidget')?.__active || !r.ok) { win.openAt(state?.in?.id); toast(r.texto, r.ok ? 'ok' : 'bad'); }
}

// ---------------------------------------------------------------- lista
const inTab = (d, t) => (t === 'f' ? prefs.fav.includes(d.id) : t === 'h' ? d.k === 'h' || d.k === 'c' : d.k === t);
/** Na ordem "Prontas primeiro": aberta, pronta, em espera, falta algo, não dá mais. */
const rank = d => { const s = sit(d); return state?.in?.id === d.id ? 0 : { ok: 1, info: 2, warn: 3, bad: 4 }[s.tone] || 5; };
const SORT = { st: (a, b) => rank(a) - rank(b) || SORT.lv(a, b), lv: (a, b) => (a.lv || 0) - (b.lv || 0) || a.id - b.id, hp: (a, b) => (top(b)?.real || 0) - (top(a)?.real || 0), n: (a, b) => a.n.localeCompare(b.n, 'pt-BR') };
const sub = d => (d.prova ? `Só ${d.prova}, solo` : d.job ? `Prova de ${d.job}` : top(d) ? bossName(top(d)) : d.k === 'h' ? 'Só história' : 'Sem chefe');
const level = d => (d.lv ? `Nv ${d.lv}${d.max ? ` a ${d.max}` : '+'}` : 'Qualquer nível') + (d.gp ? `, grupo de ${d.gp}` : '');
function shown() {   // com texto na busca, vale para todas as abas
	return DATA.filter(d => (q || inTab(d, prefs.tab)) && (!q || fold(`${d.n} ${d.srv || ''} ${d.b.map(b => `${b[1]} ${bossName(M(b))}`).join(' ')}`).includes(q)) && (!ready || sit(d).ready)).sort(SORT[prefs.sort] || SORT.st);
}
function drawList(keep = true) {
	const box = $('.dg-list'), y = box.scrollTop;
	$('.dg-tabs').innerHTML = TABS.map(([k, n]) => `<button data-tab="${k}" title="${k === 'f' ? 'Favoritas' : k === 'h' ? 'Da história e das provas de classe: não se repetem' : k === 'n' ? 'Feitas para este servidor, para o fim de jogo' : 'As que dá para repetir'}" class="${prefs.tab === k ? 'on' : ''}">${n} <span class="c">${DATA.filter(d => inTab(d, k)).length}</span></button>`).join('');
	$('.dg-ready').classList.toggle('on', ready);
	const rows = shown(), own = prefs.tab === 'n' && !q;
	if (own) rows.sort((a, b) => !!a.prova - !!b.prova);   // em grupo, depois as Provações
	const itens = q.length > 1 && !ready ? Premios.procura(n => fold(n).includes(q), nomes) : [], LIMITE = 40;
	const achados = itens.length ? `<div class="dg-cab">Prêmios${itens.length > LIMITE ? `, ${LIMITE} de ${itens.length}: escreva mais do nome` : ''}</div>${itens.slice(0, LIMITE).map(x => `<div class="dg-row dg-achado" data-achado="${x.dg}.${x.k}.${x.ab}" title="Abrir os prêmios"><span class="dg-slot" data-slot="${x.id}"></span><span class="tx"><b class="two">${esc(itemName(x.id))}</b><span class="cut sm">${esc(x.onde)}</span></span></div>`).join('')}` : '';
	const cab = (d, i) => (own && (!i || !!rows[i - 1].prova !== !!d.prova) ? `<div class="dg-cab">${d.prova ? 'Provações, solo e por classe' : 'Em grupo'}</div>` : '');
	box.innerHTML = (failed && !state ? `<div class="ui-empty dg-retry">${esc(RETRY_TEXT)}</div>` : '') + (rows.map((d, i) => {
		const s = sit(d), fav = prefs.fav.includes(d.id), b = top(d);
		return `${cab(d, i)}<div class="dg-row ${d.id === prefs.sel ? 'on' : ''}" data-id="${d.id}"><span class="dg-face" ${b ? `data-mob="${b.id}"` : ''}>${b ? '' : DOOR}</span><span class="tx"><b class="cut" title="${esc(d.n)}">${esc(d.n)}</b><span class="cut sm">${esc(sub(d))}</span>${d.k === 'n' && !d.prova && Premios.pr ? Premios.diasHtml(d.id) : `<span class="cut sm">${esc(level(d))}</span>`}</span>
			<span class="ui-tag ${s.tone}" title="${esc(s.why)}">${esc(s.label)}</span><button class="dg-star ${fav ? 'on' : ''}" data-fav="${d.id}" title="${fav ? 'Tirar das favoritas' : 'Favorita'}">${fav ? '★' : '☆'}</button></div>`;
	}).join('') + achados || `<div class="ui-empty">${prefs.tab === 'f' && !q && !ready ? 'Marque a estrela de uma dungeon para ela aparecer aqui.' : q ? 'Nenhuma dungeon, chefe ou prêmio com esse nome.' : 'Nenhuma dungeon com esse filtro.'}</div>`);
	fillSlots(box);
	box.scrollTop = keep ? y : 0;
	const pr = Premios.pr, n = pr ? Math.min(pr.sem.n, pr.sem.v.length) : 0;
	for (const b of $$('.dg-lado')) { b.disabled = !pr; b.classList.toggle('on', lado === b.dataset.lado); b.textContent = b.dataset.lado === 'rank' ? 'Ranking' : b.dataset.lado === 'loja' ? `Loja: ${pr?.seals ?? 0}` : pr?.sem.pego ? 'Baú da semana: já pego' : pr && n >= pr.sem.n ? 'Baú da semana: escolha' : `Baú da semana: ${n} de ${pr?.sem.n ?? 4}`; }
	const sem = $('.dg-lado[data-lado=sem]'), pronto = !!pr && !pr.sem.pego && n >= pr.sem.n;
	sem.classList.toggle('pronto', pronto);
	sem.title = pr?.sem.pego ? 'Você já escolheu o prêmio desta semana. O próximo baú começa na segunda' : pronto ? 'Você venceu dungeons diferentes o bastante: clique e escolha um prêmio' : `Vença ${pr?.sem.n ?? 4} dungeons diferentes até domingo e escolha um prêmio`;
	faces();
}
/** Só o texto da situação, sem refazer as linhas (o relógio anda com a janela aberta). */
function tick() {
	if (!win.__active || !state) return;
	for (const row of $$('.dg-row')) { const s = sit(byId.get(+row.dataset.id)), t = row.querySelector('.ui-tag'); if (t.textContent !== s.label) { t.textContent = s.label; t.title = s.why; t.className = `ui-tag ${s.tone}`; } }
}
const still = new Map();   // monstro -> sprite lido (null = não tem desenho)
/** Retratos: só os que estão à vista carregam. */
function faces() {
	const box = $('.dg-list').getBoundingClientRect();
	for (const f of $$('.dg-face[data-mob]')) {
		if (f.firstChild) continue;
		const r = f.getBoundingClientRect();
		if (r.bottom < box.top - 80 || r.top > box.bottom + 80) continue;
		f.append(sprite(+f.dataset.mob, 56));
	}
}
/** Canvas com o monstro parado. */
function sprite(id, size) {
	const c = document.createElement('canvas');
	c.width = c.height = size * 2;
	c.style.width = c.style.height = `${size}px`;
	const paint = mob => { if (mob) drawMob(c, mob, { box: bounds(mob, 0), time: 0 }); };
	if (still.has(id)) paint(still.get(id));
	else loadMob(id).then(mob => { still.set(id, mob); paint(mob); }).catch(() => {});
	return c;
}

// ---------------------------------------------------------------- ficha
const cur = () => byId.get(prefs.sel) || DATA[0];
const slot = id => `<span class="dg-slot" data-slot="${id}"></span>`;
function fillSlots(box) { for (const s of box.querySelectorAll('[data-slot]')) if (!s.__filled) { s.__filled = true; ItemSlot.fill(s, +s.dataset.slot, { count: 0, badges: false }); } }
/** Falta no Álbum ou no Armário: o motivo para ir atrás do item. */
function miss(id) {
	const a = albumOf(id);
	if (a && !a.done) return `<span class="ui-tag warn" title="Você tem ${a.have} de ${a.need} no Álbum de Cartas">Falta no Álbum</span>`;
	return Armario.data && Armario.state(id) === 'novo' ? '<span class="ui-tag warn" title="O visual ainda não está no Armário da conta">Falta no Armário</span>' : '';
}
const reqLine = ([tone, text, more, ir, act], d) => `<div class="dg-req ${tone}"><i>${{ ok: '✓', bad: '×', warn: '!', info: 'i' }[tone]}</i><span>${esc(text)}${more ? `<small>${esc(more)}</small>` : ''}</span>${ir ? `<button class="ui-btn sm" data-ir="${d.id}.${ir}">Ir</button>` : act ? `<button class="ui-btn sm" data-${act[0]}="${act[1]}" title="${esc(act[3])}">${esc(act[2])}</button>` : ''}</div>`;
const facts = b => [`Nv ${b.lv}`, `${big(b.hp)} de HP`, ...(b.taken !== 100 ? [`recebe ${b.taken}% do dano: vale ${big(b.real)}`] : []), RACES[b.race], `${ELEMENTS[b.ele]} ${b.eleLv}`, SIZES[b.size]];
/** Chefes da ficha: os do guia, na ordem em que aparecem, com os números da tabela. */
function bosses(d) {
	const g = GUIDES[d.id], all = new Map(d.b.map(b => [b[0], M(b)]));
	return (g?.chefes ? [...g.chefes].map(([id, x]) => ({ ...all.get(id), ...x })).filter(b => b.id) : [...all.values()]).map((b, i) => hpOf(d, b, i));
}
/** Quadro da etapa: o mapa inteiro ou o pedaço dele que interessa (formato em DungeonGuias.js). */
const zoom = ([, , side, x = 0, y = 0, w = side, under = 0, left = 0]) => (w === side ? '' : `background-size:${side / w * 100}%;background-position:${(x + left) / (side - w) * 100}% ${100 - (y + under) / (side - w) * 100}%`);
const pin = (p, [, , side, x = 0, y = 0, w = side]) => { const at = (p[0] - x) / w; return `<span class="dg-pin ${p[3]} ${p[4] || (at > .62 ? 'r' : '')}" style="left:${at * 100}%;top:${(1 - (p[1] - y) / w) * 100}%"><i></i><span>${esc(p[2])}</span></span>`; };
/** Lugar final de cada rótulo: dentro do mapa e no lado mais livre do pino. O lado escrito no guia vale enquanto não cobrir outro rótulo nem outro pino. */
function fitPins() {
	const map = $('.dg-map'), box = map?.getBoundingClientRect();
	if (!box?.width) return;
	const k = map.offsetWidth / box.width, tags = $$('.dg-map .dg-pin > span');   // k: interface ampliada, a medida vem na escala da tela
	for (const t of tags) t.style.translate = '';
	const W = box.width, H = box.height, R = 9 / k, far = 14 / k, keep = (v, size, max) => Math.max(3, Math.min(v, max - size - 3));
	const L = tags.map(t => {
		const r = t.getBoundingClientRect(), o = t.parentNode.getBoundingClientRect(), x = o.left - box.left, y = o.top - box.top, w = r.width, h = r.height;
		const at = [[r.left - box.left, r.top - box.top], [x + far, y - h / 2], [x - far - w, y - h / 2], [x - w / 2, y - far - h], [x - w / 2, y + far], [x + R, y - far - h], [x - R - w, y - far - h], [x + R, y + far], [x - R - w, y + far]]
			.map(([l, u]) => ({ l: keep(l, w, W), u: keep(u, h, H), w, h }));
		return { x, y, r, at, now: at[0] };
	});
	const over = (a, l, u, w, h) => Math.max(0, Math.min(a.l + a.w, l + w) - Math.max(a.l, l)) * Math.max(0, Math.min(a.u + a.h, u + h) - Math.max(a.u, u));
	const cost = (a, me) => L.reduce((n, o) => n + (o === me ? 0 : over(a, o.now.l, o.now.u, o.now.w, o.now.h)) + over(a, o.x - R, o.y - R, 2 * R, 2 * R), 0);
	for (let turn = 0, moved = true; moved && turn < 4; turn++) {
		moved = false;
		for (const o of L) {
			let low = cost(o.now, o);
			for (const a of low > 12 ? o.at : []) { const c = cost(a, o); if (c < low - 12) { low = c; o.now = a; moved = true; } }
		}
	}
	L.forEach((o, i) => { tags[i].style.translate = `${(o.now.l - (o.r.left - box.left)) * k}px ${(o.now.u - (o.r.top - box.top)) * k}px`; });
}
/** As três dificuldades da dungeon nossa: escolher aqui vale para o Entrar. */
const difs = d => (d.prova ? Premios.graus(d, prefs) : `<h4>Dificuldade</h4><div class="dg-difs">${DIFS.map((n, i) => `<button class="dg-dif ${i === prefs.dif ? 'on' : ''}" data-dif="${i}"><b>${n}</b><span>${dec(d.vida[i])} bilhões de HP, ${dec(d.tempo[i])} min</span><span>${d.reviver[i] ? `${d.reviver[i]} ${d.reviver[i] > 1 ? 'chances' : 'chance'} de levantar` : 'Quem cai não levanta'}</span></button>`).join('')}</div>${abismoHtml(d)}`);
/** Minutos da luta no Abismo. */
const tempoAbismo = d => d.tempo[2] * (nossas?.ab?.tempo || 40) / 100 + (nossas?.ab?.mais?.find(x => x[0] === d.id)?.[1] || 0) / 60;
/** O Abismo: o nível e o que muda. Tudo com lugar fixo: trocar de nível só troca os textos. */
function abismoHtml(d) {
	const ab = nossas?.ab, n = prefs.ab, on = prefs.dif > 2, por = travaAbismo(d, n), mais = Premios.doAbismo(n);
	if (!ab) return '';
	const [qual, pode, , desde] = ab.arc || [0, 0, 0, 11], arc = n >= desde ? arcano(qual, n) : null;
	return `<div class="dg-ab ${on ? 'on' : ''}"><div class="dg-ab-h"><b>Abismo ${ROMANOS[n - 1]}</b><span>${dec(Math.round(vidaAbismo(d, n)))} bilhões de HP, ${dec(tempoAbismo(d))} min</span></div>
		<div class="dg-ab-n">${ROMANOS.map((r, i) => `<button data-ab="${i + 1}" class="${i + 1 === n ? 'on' : ''} ${travaAbismo(d, i + 1) ? 'off' : ''} ${i < ab.ate ? 'ok' : ''}" title="${esc(i < ab.ate ? `Abismo ${r}: você já venceu` : travaAbismo(d, i + 1) || `Abismo ${r}: o próximo`)}">${r}</button>`).join('')}</div>
		<div class="dg-arc-t">Arcano: a regra extra da próxima luta <button class="dg-oque" data-guiar="arcano" title="O que é o Arcano e para que serve o Trocar">o que é?</button></div><div class="dg-arc">${arc ? `<span class="dg-slot" data-slot="${arc.id}"></span><span class="tx"><b class="cut">${arc.n}</b><small title="${esc(`${arc.regra} ${arc.dica}`)}">${esc(arc.regra)}</small></span><button class="ui-btn sm" data-virar ${pode ? '' : 'disabled'} title="${pode ? 'Não gostou da regra? Sorteia outro Arcano na hora, de graça, uma vez por dia' : 'Você já trocou hoje. Dá para trocar de novo amanhã; vencer com baú também muda o Arcano'}">${pode ? 'Trocar' : 'Já trocou'}</button>` : '<span class="ui-muted nada">Sem Arcano neste nível.</span>'}</div>
		<ul><li>${por ? `<em>${esc(por)}.</em>` : `Cada erro tira ${ab.cica}% da vida máxima até o fim da luta.`}</li><li>${n <= ab.rev ? 'Uma chance de levantar.' : 'Quem cai não levanta.'}</li><li>${n >= ab.dupla ? 'Duas mecânicas ao mesmo tempo.' : 'Uma mecânica por vez.'}</li><li>O Auto Caça desvia ${dec((ab.bot[0] + ab.bot[1] * n) / 1000)} s depois do aviso.</li></ul>
		<div class="dg-ab-p"><span>No baú, a mais:</span>${mais.map(([id, q]) => `<span class="dg-slot" data-slot="${id}"><b class="dgp-q">${q}</b></span>`).join('')}<span class="grow"></span><button class="ui-btn sm" data-baralho ${Premios.pr?.bar?.f.length ? '' : 'disabled'} title="${Premios.pr?.bar?.f.length ? 'Três cartas na mesa: fique com uma' : 'Cada vitória no Abismo com baú põe três cartas na mesa'}">Cartas: ${Premios.pr?.bar?.f.length || 0}</button></div></div>`;
}
const VIEW = {
	v(d, g) {
		const s = d.k !== 'n' && state ? situation(d, state, performance.now(), way(d)) : sit(d), list = bosses(d), now = storyStep(d), e = now ? [now.map, now.x, now.y, now.npc] : d.e;
		return `<div class="dg-cols" style="grid-template-columns:minmax(0,1fr) 336px"><div class="scroll">
			${g ? `<h4>A história</h4>${g.historia.map(p => `<p class="story">${esc(p)}</p>`).join('')}` : '<h4>O guia</h4><div class="ui-note">Guia ainda não escrito. O que está aqui vem do servidor.</div>'}
			<h4 class="gap">O que você enfrenta</h4>${list.length ? `<div class="dg-foes">${list.map((b, i) => `<button class="dg-foe" data-boss="${i}" data-tip-mob="${b.id}"><span class="dg-face" data-mob="${b.id}"></span><span class="tx"><b class="cut">${esc(bossName(b))}</b><span class="cut sm">Nv ${b.lv}, ${big(b.real)}${b.taken !== 100 ? ' de vida efetiva' : ' de HP'}</span></span></button>`).join('')}</div>` : '<p class="story">Nenhum chefe achado no script desta.</p>'}</div>
			<div class="scroll">${d.k === 'n' ? `${difs(d)}<div class="dgp-sep"></div>` : ''}<h4>Para entrar</h4><div class="dg-reqs">${state ? [...s.reqs, ...(g?.antes || [])].map(r => reqLine(r, d)).join('') : '<span class="ui-sk" style="width:70%"></span><span class="ui-sk" style="width:55%"></span><span class="ui-sk" style="width:80%"></span>'}</div>
			${d.k === 'n' ? '' : `<h4>Onde começa</h4><div class="dg-from"><span class="dg-mini" data-map="${e[0]}">${DOOR}</span><span><b>${esc(e[3])}</b><small class="sm">${esc(mapDisplay(e[0]))}</small><small class="sm">${e[0]} ${e[1]},${e[2]}</small></span></div>`}</div></div>`;
	},
	f(d, g) {
		if (!g) return '<div class="ui-empty dg-fill">O passo a passo desta ainda não foi escrito.<br>Só entra aqui o que foi lido do script do servidor.</div>';
		const s = g.etapas[step] || g.etapas[0], m = g.mapas[s.m];
		return `<div class="dg-cols dg-how"><div class="scroll dg-steps">${g.etapas.map((e, i) => `<div class="dg-st ${i === step ? 'on' : ''} ${e.boss ? 'b' : ''}" data-step="${i}"><span class="n">${i + 1}</span><span><b>${esc(e.t)}</b><p>${esc(e.d)}</p><p class="tip">${esc(e.dica)}</p></span></div>`).join('')}</div>
			<div class="dg-side"><div class="dg-map" data-map="${m[0]}" style="${zoom(m)}">${s.p.map(p => pin(p, m)).join('')}</div><div class="cut sm">${esc(m[1])}, etapa ${step + 1}: ${esc(s.t)}</div></div></div>`;
	},
	c(d) {
		const list = bosses(d), b = list[boss] || list[0];
		if (!b) return '<div class="ui-empty dg-fill">Nenhum chefe achado no script desta.</div>';
		const det = WorldData.mobDetail(b.id, () => win.__active && prefs.page === 'c'), n = (k, v) => `<div class="ui-stat"><span>${k}</span><b>${det ? v() : '…'}</b></div>`;
		return `<div class="dg-cols" style="grid-template-columns:228px minmax(0,1fr)"><div class="scroll dg-bl">${list.map((x, i) => `<button class="dg-foe ${x === b ? 'on' : ''}" data-boss="${i}"><span class="dg-face" data-mob="${x.id}"></span><span class="tx"><b class="two">${esc(bossName(x))}</b><span class="cut sm">${esc(x.papel || (x.mvp ? 'MVP' : `Nv ${x.lv}`))}</span></span></button>`).join('')}</div>
			<div class="scroll"><div class="dg-bh"><div class="dg-stage"><canvas class="dg-anim" data-anim="${b.id}" width="380" height="316"></canvas></div><div><h3>${esc(bossName(b))}</h3><div class="tags">${facts(b).map(t => `<span class="ui-tag">${esc(t)}</span>`).join('')}</div><p>${esc(b.resumo || '')}</p><div class="dg-weak"><span class="sm">Bata com</span></div></div></div>
			<div class="dg-nums">${n('ATK', () => `${fmt(det.atk?.[0])} a ${fmt(det.atk?.[1])}`)}${n('MATK', () => `${fmt(det.matk?.[0])} a ${fmt(det.matk?.[1])}`)}${n('DEF', () => fmt(det.def))}${n('MDEF', () => fmt(det.mdef))}</div>
			${b.fases?.length ? `<div class="dg-hp">${b.fases.map(f => `<i style="left:${f}%"><span>${f}%</span></i>`).join('')}</div>` : ''}
			${b.golpes ? `<div class="dg-gh"><span></span><span>O que ele faz</span><span>O que você faz</span></div>${b.golpes.map(([t, ele, eu, grave]) => `<div class="dg-g g${grave}"><span class="sig">${['Ajuda', 'Atrapalha', 'Pode matar'][grave]}</span><span><b>${esc(t)}</b>${esc(ele)}</span><strong>${esc(eu)}</strong></div>`).join('')}` : '<div class="ui-note dg-note">Os ataques dele e como responder entram junto com o guia.</div>'}</div></div>`;
	},
	p(d, g) {
		if (d.k === 'n') return d.prova ? Premios.pecas(d) : Premios.pagina(d, prefs.dif, prefs);
		const list = bosses(d), line = (id, small, right = '') => `<div class="dg-pi">${slot(id)}<span class="tx"><span class="cut">${esc(itemName(id))}</span><span class="cut sm">${small}</span></span>${miss(id)}${right}</div>`;
		const drops = list.map(b => {
			const det = WorldData.mobDetail(b.id, () => win.__active && prefs.page === 'p', true);
			const rows = det ? [...(det.mvp || []).map(x => [...x, 1]), ...(det.drops || [])] : null;
			return `<h4 class="gap">${esc(bossName(b))}</h4><div class="dg-pz">${rows ? rows.map(([id, rate, , mine = rate, mvp]) => line(id, mvp === 1 ? 'prêmio de MVP' : 'drop', `<b class="pc">${DropChance.percent(mine, 'm')}</b>`)).join('') || '<span class="sm">Não deixa nada.</span>' : '<span class="ui-sk" style="height:36px"></span>'.repeat(4)}</div>`;
		}).join('');
		return `<div class="dg-cols ${g?.troca ? 'dg-withside' : ''}"><div class="scroll">${g?.premios ? g.premios.map(([t, l]) => `<h4 class="gap">${esc(t)}</h4><div class="dg-pz">${l.map(([id, from]) => line(id, esc(from))).join('')}</div>`).join('') : '<div class="ui-note">O prêmio que o NPC dá no fim ainda não foi lido do script. Abaixo, o que os chefes deixam, com os seus bônus de drop.</div>'}
			${drops || '<div class="ui-empty">Nenhum chefe achado no script desta.</div>'}</div>
			${g?.troca ? `<div><div class="ui-card"><div class="ui-card-body"><h4>${esc(g.troca[0])}</h4><p class="story">${esc(g.troca[1])}</p><div class="dg-swap">${g.troca[2].map(slot).join('')}</div></div></div></div>` : ''}</div>`;
	},
};
const PAIR = new WeakMap();   // caixa -> mapa que ela mostra
async function putMap(box) {
	const map = box.dataset.map;
	PAIR.set(box, map);
	const url = await mapPicture(map);
	if (PAIR.get(box) !== map || !url) return;   // interior sem miniatura: fica o desenho da porta
	box.style.backgroundImage = `url("${url}")`;
	box.querySelector(':scope > svg')?.remove();
}
function drawHero(d, g) {
	const hero = $('.dg-hero'), b = top(d), box = $('.dg-card');
	box.style.setProperty('--c', b ? ELE_C[b.ele] : '#7b86a8');   // tema: dado (cor do elemento do chefe)
	hero.innerHTML = `<div class="bg" data-map="${d.maps[0]}"></div>${g?.art ? '<img class="art" alt="">' : b ? `<canvas class="dg-anim" data-anim="${b.id}" width="520" height="372"></canvas>` : ''}
		<div class="tx"><h2>${esc(d.n)}</h2><p>${esc(g?.frase || (d.job ? `Prova para virar ${d.job}.` : b ? `Chefe: ${bossName(b)}.` : 'Instância da história.'))}</p><div class="tags"><span class="ui-tag">${esc(level(d))}</span><span class="ui-tag">${dur(d.t)}</span><span class="ui-tag">${d.maps.length} mapa${d.maps.length > 1 ? 's' : ''}</span>${d.rep ? `<span class="ui-tag">Repete ${esc(d.rep)}</span>` : ''}</div></div>`;
	putMap(hero.querySelector('.bg'));
	if (g?.art) portrait(g.art).then(url => { const img = hero.querySelector('.art'); if (img && url) img.src = url; });
}
let heroOf = 0;
const nomes = id => byId.get(id)?.n || '';
/** A loja ou o baú da semana no lugar da ficha. */
function drawLado(box) {
	const qual = `${lado}${lado === 'rank' ? prefs.rank.aba : prefs.aba}`, y = box.__lado === qual ? box.querySelector('.scroll')?.scrollTop || 0 : 0;
	if (box.__lado !== qual) box.innerHTML = '';
	box.__lado = qual;
	clearInterval(anim);
	heroOf = 0;
	const antes = [...box.querySelectorAll('.scroll')].map(x => x.scrollTop);
	box.innerHTML = lado === 'loja' ? Premios.loja(prefs, nomes) : lado === 'rank' ? ranking.html() : Premios.semana(prefs, nomes);
	if (y || lado === 'rank') box.querySelectorAll('.scroll').forEach((x, i) => { x.scrollTop = lado === 'rank' ? antes[i] || 0 : i ? 0 : y; });
	for (const f of box.querySelectorAll('[data-rosto]')) f.append(sprite(top(byId.get(+f.dataset.rosto)).id, 34));
	fillSlots(box);
	Premios.desenha(box);
}
function drawCard() {
	const d = cur(), g = GUIDES[d.id], s = sitFicha(d), box = $('.dg-card');
	if (lado && !Premios.pr) lado = '';
	if (lado) { drawLado(box); return; }
	if (box.__lado) { box.__lado = ''; box.innerHTML = ''; }
	if (!box.firstChild) box.innerHTML = `<div class="dg-hero"></div><div class="ui-tabs dg-pages">${PAGES.map(([k, n]) => `<button data-page="${k}">${n}</button>`).join('')}</div><div class="dg-pane"></div>
		<div class="dg-foot"><span class="ui-tag dg-now"></span><span class="cut dg-why"></span><button class="ui-btn dg-end" title="Fecha a dungeon para o grupo todo">Encerrar</button><button class="ui-btn lg dg-dir" title="Abre a dungeon e entra, sem falar com o NPC">Entrar direto</button><button class="ui-btn pri lg dg-go">Ir até a entrada</button></div>`;
	if (heroOf !== d.id) { heroOf = d.id; drawHero(d, g); }
	$$('[data-page]').forEach(b => b.classList.toggle('on', b.dataset.page === prefs.page));
	const pane = $('.dg-pane'), key = `${d.id}${prefs.page}`, keep = pane.__key === key ? [...pane.querySelectorAll('.scroll')].map(x => x.scrollTop) : [];
	pane.__key = key;
	pane.innerHTML = VIEW[prefs.page](d, g);
	pane.querySelectorAll('.scroll').forEach((x, i) => { x.scrollTop = keep[i] || 0; });
	pane.querySelectorAll('[data-map]').forEach(putMap);
	pane.querySelectorAll('.dg-face[data-mob]').forEach(f => f.append(sprite(+f.dataset.mob, 52)));
	const weak = pane.querySelector('.dg-weak');
	if (weak) { const b = bosses(d)[boss] || bosses(d)[0], chips = weakChips(b.ele, b.eleLv, 4); weak.append(...(chips.length ? chips : ['qualquer elemento: nenhum fere mais'])); }
	fillSlots(pane);
	Premios.desenha(pane);
	fitPins();
	const now = $('.dg-now'), here = state?.in?.id === d.id;
	now.textContent = s.label; now.className = `ui-tag dg-now ${s.tone}`;
	$('.dg-why').textContent = s.why; $('.dg-why').title = s.why;
	const direct = $('.dg-dir');
	direct.disabled = !d.dir || !s.ready || !state?.pt[1];
	direct.title = !d.dir ? 'Esta só abre pelo NPC da entrada' : !state?.pt[1] ? 'Quem abre a dungeon é o líder do grupo' : 'Abre a dungeon e entra com o seu grupo, sem falar com o NPC. A espera para repetir continua valendo.';
	const own = d.k === 'n', went = own && nossas?.in === d.id;
	$('.dg-go').textContent = !own ? 'Ir até a entrada' : went ? 'Sair da dungeon' : d.prova ? `Entrar, Grau ${Premios.GRAUS[prefs.grau]}` : `Entrar no ${nomeDif(prefs.dif > 2 ? 10 + prefs.ab : prefs.dif)}`;
	$('.dg-go').disabled = own ? !(s.ready || went) : !state || (here && !!state.in.in);
	$('.dg-end').disabled = !(here && state.in.end);
	direct.textContent = own ? 'Abrir baú' : 'Entrar direto';   // nas nossas, o mesmo botão entrega o baú que ficou guardado
	if (own) { direct.disabled = !Premios.guardado(d.id); direct.title = direct.disabled ? 'Nenhum baú guardado desta dungeon' : 'Você venceu e ainda não abriu este baú'; }
	animate();
}
function refresh() { drawList(); drawCard(); $('.dg-admin').disabled = !nossas?.gm; }
const ranking = montarRank({ call: line => call(line), prefs, save, redesenha: () => { if (win.__active && lado === 'rank') drawCard(); }, dungeons: NOSSAS, tempoAbismo, recorde: id => Premios.linha(id)?.[4] || Premios.prova(id)?.[6] || [] });
function pick(id) { prefs.sel = id; lado = ''; step = boss = 0; const p = Premios.prova(id); if (p) prefs.grau = Math.min(prefs.grau, p[5], 4); save(); refresh(); }
let guia = null;      // o "Como funciona" (DungeonAjuda, no WinGuide)
let baralho = null;   // DungeonBaralho, montado com a janela
let veio = null;      // DungeonBau: o que saiu do baú aberto por aqui
/** Compra, escolha da semana ou baú guardado: pede, avisa e relê. */
let senha = 0;
async function pede(line, texto) {
	if (busy) return;
	busy = true;
	try { const r = await call(`${line} ${Date.now().toString(36)}${senha++}`, 15000); const t = texto(r); if (t) toast(t); } catch (error) { toast(error.message, 'bad'); } finally { busy = false; }
	read().catch(() => {});
}

// ---------------------------------------------------------------- monstro animado (capa e aba Chefes)
let anim = 0;
function animate() {
	clearInterval(anim);
	const list = $$('.dg-anim').map(c => ({ c, id: +c.dataset.anim, mob: null, box: null }));
	for (const x of list) loadMob(x.id).then(mob => { x.mob = mob; x.box = mob && bounds(mob, 0); paint(x); }).catch(() => {});
	const paint = x => { if (x.mob) drawMob(x.c, x.mob, { box: x.box, time: Date.now(), max: 4 }); };
	if (list.length) anim = setInterval(() => { if (!document.hidden) for (const x of list) if (x.c.isConnected) paint(x); }, 100);
}

// ---------------------------------------------------------------- janela
win.setTransport = fn => { ask = fn; Luta.setCall(fn); };
win.open = function () { keepOpen = true; if (!this.__active) this.append(); else this.focus?.(); reload(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
/** Para o Guia de Quests: { n, tone, label, why, how: tem o passo a passo escrito } de uma dungeon oficial. */
win.summary = id => { const d = byId.get(id), { tone, label, why } = sit(d); return { n: d.n, tone, label, why, how: !!GUIDES[id] }; };
/** A história andou, ou o Guia de Quests está mostrando uma dungeon: relê só daqui (quem chama já releu o dele). */
win.storyChanged = () => { read(false).catch(() => {}); };
/** Abre na ficha de uma instância (id do servidor), na página pedida ('f' = Como fazer, ou a Visão geral se o guia dela ainda não foi escrito). */
win.openAt = function (id, page = '') {
	const d = byId.get(Number(id));
	if (d) { if (page) prefs.page = page === 'f' && !GUIDES[d.id] ? 'v' : page; prefs.sel = d.id; lado = ''; step = boss = 0; if (!inTab(d, prefs.tab)) prefs.tab = d.k === 'c' ? 'h' : d.k; }
	this.open();
	if (d) { refresh(); const on = $('.dg-row.on'), box = $('.dg-list'); if (on) box.scrollTop += on.getBoundingClientRect().top - box.getBoundingClientRect().top - 120; faces(); }
};
function onClick(event) {
	const t = s => event.target.closest(s);
	let x;
	if (t('[data-close]') || event.target.classList.contains('ui-dialog')) { t('.ui-dialog').hidden = true; return; }
	if ((x = t('[data-fav]'))) { const id = +x.dataset.fav; prefs.fav = prefs.fav.includes(id) ? prefs.fav.filter(i => i !== id) : [...prefs.fav, id]; save(); drawList(); }
	else if ((x = t('[data-tab]'))) { prefs.tab = x.dataset.tab; save(); drawList(false); }
	else if ((x = t('[data-page]'))) { prefs.page = x.dataset.page; save(); drawCard(); }
	else if ((x = t('[data-step]'))) { step = +x.dataset.step; drawCard(); }
	else if ((x = t('[data-boss]'))) { boss = +x.dataset.boss; prefs.page = 'c'; save(); drawCard(); }
	else if ((x = t('[data-guia]'))) guide()?.follow(+x.dataset.guia);
	else if ((x = t('[data-ver]'))) win.openAt(+x.dataset.ver);
	else if ((x = t('[data-quem]'))) { const who = way(byId.get(+x.dataset.quem))?.path?.who; if (who) travel(who); }
	else if ((x = t('[data-ir]'))) go(...x.dataset.ir.split('.').map(Number));
	else if ((x = t('[data-achado]'))) abreAchado(...x.dataset.achado.split('.').map(Number));
	else if ((x = t('.dg-row'))) pick(+x.dataset.id);
	else if (t('.dg-ready')) { ready = !ready; drawList(false); }
	else if (t('.dg-retry')) { failed = ''; drawList(); reload(); }
	else if (lado === 'rank' && ranking.clique(event.target)) return;
	else if ((x = t('[data-lado]'))) { lado = lado === x.dataset.lado ? '' : x.dataset.lado; if (lado === 'rank') ranking.solta(); if (lado && prefs.tab !== 'n') prefs.tab = 'n'; save(); refresh(); }
	else if ((x = t('[data-aba]'))) { prefs.aba = x.dataset.aba; save(); drawCard(); }
	else if (t('.dgp-posso')) { prefs.posso = !prefs.posso; save(); drawCard(); }
	else if (t('.dgp-falta')) { prefs.falta = !prefs.falta; save(); drawCard(); }
	else if ((x = t('[data-compra]'))) pede(`compra ${x.dataset.compra}`, r => `Comprou ${r.n > 1 ? `${r.n} ` : ''}${itemName(r.item)}${r.reg ? ', e o visual entrou no Armário' : ''}.`);
	else if ((x = t('[data-escolhe]'))) escolhe(+x.dataset.escolhe);
	else if ((x = t('[data-grau]'))) { prefs.grau = +x.dataset.grau; save(); drawCard(); }
	else if ((x = t('[data-guiar]'))) guia.open(x.dataset.guiar);
	else if (t('[data-virar]')) virar();
	else if (t('[data-baralho]')) baralho.abrir();
	else if ((x = t('[data-ab]')) || (x = t('.dg-ab'))) { if (x.dataset.ab) prefs.ab = +x.dataset.ab; prefs.dif = 3; save(); drawCard(); }
	else if ((x = t('[data-dif]'))) { prefs.dif = +x.dataset.dif; save(); drawCard(); }
	else if (t('.dg-go')) { const d = cur(), now = storyStep(d); if (d.k === 'n') enter(d); else if (now) travel([now.npc, now.map, now.x, now.y]); else go(d.id); }
	else if (t('.dg-dir')) { const d = cur(); if (d.k === 'n') abreBau(d.id); else straight(d); }
	else if (t('.dg-end')) end();
	else if (t('.dg-admin')) config.abrir(cur().k === 'n' ? cur().id : 0);
	else if (t('.dg-help')) guia.open();
	else if (t('.dg-close')) win.close();
}
/** Baralho: fica com uma das três cartas da mesa. true = entregou. */
async function ficaCom(id) {
	try { const r = await call(`carta ${id} ${Date.now().toString(36)}${senha++}`, 15000); if (Premios.pr) Premios.pr.bar = r.bar; toast(`${itemName(id)} é sua.`); drawCard(); return true; } catch (error) { toast(error.message, 'bad'); return false; }
}
/** Botões do guia: loja, baú da semana, ranking, prêmios, dificuldades ou a caixa do Abismo. */
function vaiPara(onde) {
	if (onde === 'ach') { globalThis.__encantadorWindow?.achados?.(); return; }
	if (['loja', 'sem', 'rank'].includes(onde)) { lado = onde; prefs.tab = 'n'; save(); refresh(); return; }
	const d = cur();
	if (onde === 'ab') prefs.dif = 3;
	prefs.page = onde === 'p' ? 'p' : 'v';
	pick(d.k === 'n' && !d.prova ? d.id : 90001);
}
/** Resultado da busca por prêmio: abre a aba Prêmios na dungeon e na dificuldade dele. Sem dungeon (Baralho, Arcano), vale a que estiver aberta. */
function abreAchado(id, k, ab) {
	if (ab) prefs.ab = ab;
	const d = byId.get(id) || cur(), dona = d.k === 'n' && (id || !d.prova) ? d.id : 90001;
	if (!byId.get(dona).prova) prefs.dif = k;
	prefs.page = 'p';
	pick(dona);
}
/** Troca o Arcano da próxima luta (uma vez por dia). */
async function virar() {
	if (busy) return;
	busy = true;
	try { const n = await call('virar'); if (nossas?.ab?.arc) { nossas.ab.arc[0] = n; nossas.ab.arc[1] = 0; } toast(`Saiu ${arcano(n, prefs.ab)?.n || 'outra carta'}.`); } catch (error) { toast(error.message, 'bad'); } finally { busy = false; }
	drawCard();
}
async function escolhe(id) {
	if (!await UiTheme.winConfirm(win, { title: 'Escolher este prêmio?', text: `${itemName(id)}. O baú da semana dá um prêmio só; o próximo abre na segunda.`, ok: 'Escolher' })) return;
	pede(`semana ${id}`, r => `Escolhido: ${r.n > 1 ? `${r.n} ` : ''}${itemName(r.item)}, e 1 Dungeon Pass.`);
}
/** Baú que ficou guardado (mochila cheia, ou o resultado foi fechado sem abrir). */
function abreBau(id) {
	pede(`bau ${id}`, r => { veio.abrir(byId.get(id)?.n || 'Dungeon', r, baralho.quantas() > 0); Luta.abriu(id, r); });   // fica na tela até fechar (#1883)
}
let clockTimer = 0;
win.init = function () {
	const r = this.getRoot();
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.dg-title');
	r.addEventListener('click', onClick);
	r.addEventListener('keydown', event => { if (event.target.matches('input, select') && event.key !== 'Escape') event.stopPropagation(); });
	config = montarConfig(this, { call, salvo: () => read().catch(() => {}), premios: () => premiosCfg.abrir() });
	baralho = montarBaralho(this, { dados: () => Premios.pr?.bar, escolhe: ficaCom });
	veio = montarVeio(this, { carta: () => baralho.abrir() });
	premiosCfg = montarPremios(this, { call, nomes, salvo: () => read().catch(() => {}) });
	r.addEventListener('change', event => { if (event.target.matches('[data-rank]')) ranking.muda(event.target); else if (event.target.matches('[data-mao]')) { prefs.mao = event.target.checked; save(); drawCard(); } });
	let typing = 0;
	r.querySelector('.dg-q').addEventListener('input', event => { const v = event.target.value; clearTimeout(typing); typing = setTimeout(() => { q = fold(v.trim()); if (win.__active) drawList(false); }, 160); });
	const sort = r.querySelector('.dg-sort');
	sort.value = prefs.sort;
	sort.addEventListener('change', () => { prefs.sort = sort.value; save(); drawList(false); });
	let raf = 0;
	r.querySelector('.dg-list').addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (win.__active) faces(); }); });
	MobTooltip.delegate(r, '[data-tip-mob]', el => +el.dataset.tipMob);
	const frame = () => r.querySelector('#DungeonWindow');
	resizer = WinResize.attach(this, { box: frame, prefs, min: { w: 1160, h: 640 }, onResize: () => { if (win.__active) { faces(); fitPins(); } } });
	maxer = WinMax.attach(this, { box: frame, prefs, restore: () => resizer.apply(), onChange: () => { if (win.__active) { faces(); fitPins(); } } });
	const linhaTecla = r.querySelector('.dg-keyrow');   // mora no assunto "Tecla e atalhos" do guia
	guia = WinGuide.attach(this, { title: 'Como funcionam as Dungeons', topics: () => topics({ Premios, ab: () => nossas?.ab, nome: itemName }), paint: b => { b.querySelector('.dg-tecla')?.append(linhaTecla); fillSlots(b); }, go: vaiPara });
	keyControl = mountHotkeyControl({ root: r, record: r.querySelector('.dg-key'), clear: r.querySelector('.dg-key-clear'), theme: 'dark', get: hotkey.key, set: hotkey.set });
};
win.onAppend = function () {
	resizer?.apply(); maxer?.apply();
	heroOf = 0;
	refresh();
	if (!Armario.data) Armario.load?.().then(() => { if (win.__active && (lado || prefs.page === 'p')) drawCard(); }).catch(() => {});
	clearInterval(clockTimer);
	clockTimer = setInterval(tick, 20000);
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (guia.isOpen()) { guia.close(); return false; }
	if (baralho.aberto()) baralho.fechar(); else if (veio.aberto()) veio.fechar(); else if (premiosCfg.aberto()) premiosCfg.fechar(); else if (config.aberto()) config.fechar(); else if (lado) { lado = ''; refresh(); } else this.close();
	return false;
};
win.onRemove = function () {
	clearInterval(clockTimer); clearInterval(anim);
	keyControl?.cancel?.();
	guia.close();
	if (!keepOpen) { config.some(); premiosCfg.some(); baralho.fechar(); veio.fechar(); lado = ''; }   // na troca de mapa, o que foi digitado continua lá
	if (!maxer?.on()) { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; }
	save();
};
// ficha de monstro que chegou (números e drops). O catálogo do Atlas não muda nada aqui.
let soon = 0;
WorldData.onChange((what, key) => { if (what === 'mob' && win.__active && /[cp]/.test(prefs.page) && cur().b.some(b => b[0] === Number(key))) { clearTimeout(soon); soon = setTimeout(() => { if (win.__active) drawCard(); }, 60); } });

icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
/** Roda a cada mapa pronto. Sem dungeon aberta e com a janela fechada, não pede nada (Asa de Mosca chama isto muitas vezes). */
icon.onAppend = function () {
	if (keepOpen && !win.__active) win.open();
	else if (!state || state.in) read().catch(() => {});
	Luta.volta();
	if (baralho?.aberto() || veio?.aberto()) win.focus?.();   // estava escolhendo a carta: ela continua na frente
};
export const dungeonIcon = UIManager.addComponent(icon);
export const dungeonTrack = track;
Luta.aoAbrir(() => read().catch(() => {}));
export const { dungeonLuta, dungeonFim } = Luta;
const hotkey = Hotkeys.register({
	id: 'dungeon.open', label: 'Abrir as Dungeons', module: 'Dungeons', group: 'midgard', icon: dungeonIcon,
	legacy: { prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});

export default UIManager.addComponent(win);
