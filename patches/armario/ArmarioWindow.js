/**
 * Janela Armário de visuais (épico 69, #1288, #1289, #1292, #1293). Prévia aprovada: ro-source/docs/armario/preview.html.
 * A coleção e o que as outras telas usam ficam no Armario.js; as regras e o protocolo, no servidor (armario.hpp).
 *
 * - Vestir: provar é só na janela; "Usar este visual" grava no servidor e todos veem. Vale para qualquer personagem da conta, sem trocar para ele.
 * - Conjuntos e troca sozinha (cidade e caça) são do servidor: os membros do grupo trocam sem client.
 * - Camadas (#1296, prévia docs/armario/camadas.html): o painel do meio é a pilha, da frente para trás; o + de um visual empilha. Desenho: Camadas.js.
 * - Conjunto aberto (#1306): o seletor da aba Vestir. "Salvar conjunto" grava nele sem pedir nome; só "Salvar como novo" e o ✎ pedem.
 * - De quem é o conjunto (#1307, #1721): novo nasce só do personagem que está sendo vestido; o botão com os donos no cartão troca depois. A aba Conjuntos
 *   é de um personagem por vez. "De outros" (loans) é o que dá para experimentar ou copiar: conjuntos que ele não usa e o visual de cada um agora.
 * - Onde conseguir (#1308): grupo e texto vêm do Banco de itens (Banco.js); o botão abre o Banco no visual, com todos os itens daquele desenho.
 * - Novo (#1470): visual registrado fica com o selo até o primeiro clique (Armario.markSeen); "Registrar…" mostra num quadro o que entrou.
 * - Efeito e Pegada (#1719, prévia docs/efeitos-pegadas/preview.html): `cur.fx` = [efeito, pegada], um de cada, fora da pilha. Com pegada o personagem do palco anda sempre. Desenho: EfeitoTela.js.
 * - As miniaturas são o personagem do jogo (ItemVisual.thumb), desenhadas quando o cartão aparece; os cartões entram de 90 em 90.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import EfeitoTela from 'UI/Components/ItemVisual/EfeitoTela.js';
import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';
import Banco, { DOT_CSS } from 'UI/Components/BancoWindow/Banco.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { drawChar, loadChar, makeChar } from 'UI/Components/LegadoWindow/CharSprite.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import Armario, { EFFECT, HIDDEN, ONLY_GEAR, PLACES, PRINT, enc, isFx } from './Armario.js';
import html from './ArmarioWindow.html?raw';
import css from './ArmarioWindow.css?raw';

const win = new GUIComponent('ArmarioWindow', css + DOT_CSS);
win.render = () => html;

const HANGER = '<path d="M12 9V7.5a2 2 0 1 1 1.5-1.9M12 9l9 6.5a1.4 1.4 0 0 1-.8 2.5H3.8a1.4 1.4 0 0 1-.8-2.5z"/>';
const icon = new GUIComponent('ArmarioIcon', ':host{--ui-mod:#b98ad6;right:3px;top:173px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => `<button class="ui-hudbtn" title="Armário de visuais"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${HANGER}</svg></button>`;
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('ArmarioWindow', { x: 220, y: 80, w: 0, h: 0, hotkey: null, order: 'date', dirs: {}, only: false, scope: 'on', base: {} }, 1.0);
const save = () => prefs.save?.();

const PAGE = 90, FRAME = 120;
/** Sentido de cada ordem até o jogador trocar: 1 = crescente, -1 = decrescente. */
const DIR = { date: -1, name: 1, own: -1 };
const wayUp = () => prefs.dirs?.[prefs.order] ?? DIR[prefs.order];
const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 22 12a13 13 0 0 1-2.6 3.4M6.6 6.6A13 13 0 0 0 2 12a10.6 10.6 0 0 0 14.2 5"/></svg>';
const NONE = [0, 0, 0, 0], NO_FX = [0, 0];

// O que está sendo provado: o visual de cada lugar (`look`, como no servidor) e a pilha (`rows`, da frente para trás; formato em armario.hpp).
// Linha: { u, mark: 'h' | 'b' } = cabelo e corpo | { u, p } = o visual do lugar | { u, p, v, hid, x: true } = camada a mais
const GAME = '2,0,1,h,b,3';   // a ordem do jogo, que o servidor guarda vazia
let uid = 1;
function rowOf(t) {
	if (t === 'h' || t === 'b') return { u: uid++, mark: t };
	if (t.length === 1) return { u: uid++, p: +t };
	const hid = t[0] === '-', [p, v] = (hid ? t.slice(1) : t).split('.').map(Number);
	return { u: uid++, p, v, hid, x: true };
}
// `bare` = chave "Esconder equipamento", do conjunto: lugar sem visual escolhido fica escondido em vez de mostrar o equipamento. Não tem campo no
// servidor: é o mesmo que todo lugar vazio gravado como escondido, e é assim que ela volta ligada.
const model = (look, pile, fx = NO_FX) => ({ look: [...look], fx: [...fx], fxWas: [0, 0], bare: look.includes(HIDDEN) && !look.includes(0), rows: (pile || GAME).split(',').map(rowOf) });
const empty = () => (cur.bare ? HIDDEN : 0);
const copy = m => ({ look: [...m.look], fx: [...m.fx], fxWas: [...m.fxWas], bare: m.bare, rows: m.rows.map(r => ({ ...r })) });
const pileText = m => m.rows.map(r => r.mark || (r.x ? `${r.hid ? '-' : ''}${r.p}.${r.v}` : r.p)).join(',');
const pileOf = m => { const t = pileText(m); return t === GAME ? '' : t; };
const extras = m => m.rows.filter(r => r.x);
const countPile = pile => (pile || '').split(',').filter(t => t.includes('.')).length;
/** Visuais do Armário que esta prova usa. */
const usable = (s, cid) => !s.who?.length || s.who.includes(cid);   // da conta, ou com este personagem marcado (#1307)
const visuals = m => [...m.look.map((v, p) => (v > 0 ? `${p}.${v}` : '')), ...extras(m).map(r => `${r.p}.${r.v}`), ...m.fx.map((v, i) => (v > 0 ? `${EFFECT + i}.${v}` : ''))].filter(Boolean);
/** Fim dos pedidos `vestir` e `salvar`: a pilha, os donos (só no salvar) e o efeito e a pegada. */
const tail = (pile, fx, owners = '') => `${pile || '-'} ${owners ? `${owners} ` : ''}${fx.join(' ')}`;

let keepOpen = false, keyControl = null, resizer = null, epoch = 0, busy = false;
let people = [];             // personagens da conta: { cid, name, job, lv, on: 0 fora | 1 no jogo | 2 você, sex, hair, hc, cc, body, eq[4], look[4], set, auto, city, hunt, where }
let mine = null;             // o que a conta tem agora: chave -> { n, extra, id }; null = ainda lendo
let cat = null;              // visuais com desenho no client
let tab = 'vestir', place = 0, show = 'have', way = -1, query = '', setQuery = '', sel = null, editing = 0, dir = 0;
let who = 0, cur = model(NONE), saved = model(NONE);   // personagem sendo vestido; o que está provando e o que está gravado
let start = model(NONE);     // ver "o conjunto aberto na aba Vestir"
let loan = null;             // visual de outro personagem que está sendo experimentado (um dos loans()); nunca junto com um conjunto aberto
let setView = 'mine';        // aba Conjuntos: 'mine' = os que o personagem usa, 'others' = loans()
let layer = 0, hot = 0;      // linha das Camadas escolhida (o clique num visual troca ela) e a que está com o mouse em cima
let wanted = null;           // pedido de "Provar" que chegou antes de a janela ter os dados
let failed = '';
const fresh = new Set();     // o que o filtro Novos mostra: o clique tira o selo, não o cartão; recomeça ao abrir o filtro

const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const $$ = s => [...root().querySelectorAll(s)];
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const collator = new Intl.Collator('pt-BR', { numeric: true });
const sameLook = (a, b) => a.every((v, i) => v === b[i]);
const same = (a, b) => sameLook(a.look, b.look) && sameLook(a.fx, b.fx) && pileText(a) === pileText(b);
const wears = (p, s) => sameLook(p.look, s.look) && sameLook(p.fx, s.fx) && (p.pile || '') === (s.pile || '');
const keyOf = (p, v) => `${p}.${v}`;
const D = () => Armario.data;
const has = key => !!D()?.have.has(key);
const isNew = key => !!D()?.unseen.has(key);
const person = cid => people.find(p => p.cid === cid);
const me = () => people.find(p => p.on === 2);
const target = () => person(who) || me();
const jobName = job => String(MonsterTable[job] || `Classe ${job}`);
const setById = id => (id === ONLY_GEAR ? { id: ONLY_GEAR, name: 'Só o equipamento', look: NONE, pile: '', fx: NO_FX, who: [] } : D()?.sets.find(s => s.id === id));
/** Item que dá nome e ícone ao visual: o registrado, o que a conta tem, o desejado, ou o primeiro com aquele desenho. */
const itemOf = key => D()?.have.get(key) || mine?.get(key)?.id || D()?.wish.get(key) || cat?.get(key)?.ids[0] || 0;
const label = id => { const n = itemName(id); return n && !/^(unknown item|undefined)$/i.test(n) ? n : `Item #${id}`; };   // item que o client não tem no itemInfo
const nameOf = key => { const id = itemOf(key); return id ? label(id) : 'Visual sem item'; };
const toast = (text, kind = 'ok') => UiTheme.winToast(win, text, kind);
const set = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
const put = (node, markup) => { if (node.__markup !== markup) { node.__markup = markup; node.innerHTML = markup; } };

// ---------------------------------------------------------------- dados
const row = r => ({ cid: r[0], name: r[1], job: r[2], lv: r[3], on: r[4], sex: r[5], hair: r[6], hc: r[7], cc: r[8], body: r[9], eq: r[10], look: r[11], set: r[12], auto: !!r[13], city: r[14], hunt: r[15], where: r[16], pile: r[17] || '', eqFx: r[21] || NO_FX, fx: r[22] || NO_FX, form: { opt: r[18] || 0, mado: r[19] || 0, ride: r[20] || 0, shape: 0 } });
async function loadPeople() {
	people = (await Armario.ask('grupo')).g.map(row);
	if (!person(who)) who = me()?.cid || 0;
	const p = target(), clean = same(cur, saved);
	saved = p ? model(p.look, p.pile, p.fx) : model(NONE);
	if (clean && !same(cur, saved)) { cur = copy(saved); layer = 0; }   // igual: fica a linha escolhida e o visual que está escondido
	if (clean) { start = copy(cur); editing = baseOf(p); loan = null; }
}
async function refresh() {
	const mineNow = ++epoch;
	failed = '';
	try {
		await Armario.load();
		cat = await Armario.catalog();
		if (D().on) await loadPeople();
	} catch (error) { if (mineNow === epoch) failed = error.message; }
	if (mineNow !== epoch) return;
	if (wanted && D()?.on && !failed) { const w = wanted; wanted = null; pick(w.key, w.id); }
	draw();
	if (failed || !D()?.on) return;
	loadBank();
	try { mine = await Armario.owned(); } catch (error) { if (mineNow === epoch) toast(error.message, 'bad'); }
	if (mineNow === epoch) { drawGrid(); drawFoot(); }
}
/** Visuais que a conta tem em algum item e ainda não registrou. */
const pending = () => (mine && cat ? [...mine.keys()].filter(k => cat.has(k) && !has(k)) : []);
async function act(fn, done) {
	if (busy) return false;
	busy = true;
	try { await fn(); if (done) toast(done); return true; } catch (error) { toast(error.message, 'bad'); return false; } finally { busy = false; }
}
async function afterWear() { await loadPeople(); draw(true); }

// ---------------------------------------------------------------- desenho dos personagens (o Entity do jogo, como na janela do Grupo)
const bodies = new Map();    // aparência -> { entity, ready, loading, retryAt, used }
const figures = new Map();   // canvas -> { p, opts }
let made = 0, lastFrame = 0, raf = 0;
/** Montaria, Mado, suit, montaria comprada e transformação. A sua vem do personagem na tela (muda na hora); a dos outros, do servidor. */
const BODY_OPTIONS = 0x3FED9020;   // os mesmos bits do OPTION_CORPO no armario.cpp
function formOf(p) {
	const e = p.on === 2 && Session.Entity;
	return e ? { opt: e._effectState & BODY_OPTIONS, mado: e._madogearType | 0, ride: e._allRidingState ? 1 : 0, shape: e._job_transform || 0 } : p.form;
}
let myForm = '';
const lookOf = (p, look, pile) => ({ form: formOf(p), pile: pile || '', job: p.job, sex: p.sex, head: p.hair, headpalette: p.hc, bodypalette: p.cc, body: p.body, accessory2: look[0], accessory3: look[1], accessory: look[2], robe: look[3] });
/** Efeito e pegada que aparecem, para o desenho (`cena` do drawChar). */
const seenFx = (p, fx) => { const [e, f] = fx.map((v, i) => (v === HIDDEN ? 0 : v || p.eqFx[i])); return e || f ? { fx: e, pe: f } : null; };
const cenaNow = p => seenFx(p, $('.am-gear').checked ? NO_FX : cur.fx);
/** O que aparece: escolha por cima do equipamento; escondido = nada. */
const seen = (p, look) => look.map((v, i) => (v === HIDDEN ? 0 : v || p.eq[i]));
function body(look) {
	const key = JSON.stringify(look);
	let b = bodies.get(key);
	if (!b) {
		if (bodies.size > 60) {   // muitas provas seguidas: solta as que não estão na tela
			const live = new Set([...figures.values()].map(f => f.p));
			for (const [k, x] of bodies) if (!live.has(x)) { bodies.delete(k); if (bodies.size <= 40) break; }
		}
		bodies.set(key, b = { entity: makeChar(look, `armario${made++}`), ready: false, loading: false, retryAt: 0 });
		loadBody(b);
	}
	return b;
}
function loadBody(b) {
	b.loading = true;
	loadChar(b.entity).then(ok => { b.ready = ok; b.retryAt = ok ? 0 : Date.now() + 2000; }).catch(() => { b.retryAt = Date.now() + 2000; }).finally(() => { b.loading = false; });
}
function animate() {
	raf = 0;
	if (!win.__active) return;
	const now = Date.now();
	if (now - lastFrame >= FRAME) {
		lastFrame = now;
		const mine = me(), form = mine ? JSON.stringify(formOf(mine)) : '';
		if (form !== myForm) { myForm = form; draw(true); }   // montou, desmontou ou trocou de Mado com a janela aberta
		for (const [canvas, f] of figures) {
			if (!canvas.isConnected) { figures.delete(canvas); continue; }
			if (f.p.ready && f.fast?.()) continue;   // desenhado abaixo, a cada quadro
			if (!canvas.offsetParent) continue;   // aba escondida
			if (f.p.ready) paintFigure(canvas, f, now);
			else if (!f.p.loading && now >= f.p.retryAt) loadBody(f.p);
		}
	}
	for (const [canvas, f] of figures) if (f.fast?.() && f.p.ready && canvas.offsetParent) paintFigure(canvas, f, now);   // efeito e chão correndo pedem a tela toda
	raf = requestAnimationFrame(animate);
}
const paintFigure = (canvas, f, now) => { f.p.entity._pileHot = f.hot?.() ?? -1; drawChar(canvas, f.p.entity, { action: 0, time: now, max: 2, ...f.opts?.(f.p.entity, now) }); };
function figure(canvas, p, look, pile, opts) {
	const f = figures.get(canvas), b = body(lookOf(p, look, pile));
	if (f?.p !== b || f?.opts?.sig !== opts?.sig) figures.set(canvas, { p: b, opts, hot: opts?.hot, fast: opts?.fast });
	if (!raf && win.__active) raf = requestAnimationFrame(animate);
}

// ---------------------------------------------------------------- Vestir
const DIRS = [[0, 'Frente'], [2, 'Lado'], [4, 'Costas'], [6, 'Lado']];
// Recorte fixo, com os pés sempre no mesmo ponto: empilhar uma asa grande não muda o tamanho nem o lugar do personagem.
const footBox = (c, s) => { const w = (c.width - 8) / s, h = (c.height - 8) / s; return { x1: -w / 2, x2: w / 2, y1: -h * .8, y2: h * .2 }; };
// Montaria é mais larga e mais alta: recorte por tipo (medido em todas), sem mudar com o visual escolhido.
const FRAMES = { pe: [2, 56, -118, 8], mado: [2, 56, -138, 4], montaria: [1.7, 86, -146, 8], larga: [1.3, 111, -150, 8] };
const WIDE = new Set([4280, 4281]), PARTY = new Set([22, 26, 27]);   // Dragon Knight e Imperial Guard montados; roupas de festa
const frameOf = e => FRAMES[!e.costume || PARTY.has(e.costume) ? 'pe' : e._effectState & 0x400000 ? 'mado' : WIDE.has(e.costume) ? 'larga' : 'montaria'];
const born = Date.now();
/** Relógio do efeito: recomeça quando a cena muda, para a pegada nascer do primeiro passo. */
let stageCena = { key: '', at: 0 };
function stageScene(now) {
	const p = target(), c = p && cenaNow(p), key = c ? `${c.fx}.${c.pe}` : '';
	if (stageCena.key !== key) stageCena = { key, at: now };
	return c && { ...c, t: now - stageCena.at };
}
const stageOpts = Object.assign((e, now = Date.now()) => ({ direction: dir, box: footBox($('.am-me'), frameOf(e)[0]), cena: stageScene(now) }), {
	fast: () => tab === 'vestir' && !!target() && !!cenaNow(target()), hot: () => (hot && !$('.am-gear').checked ? cur.rows.findIndex(r => r.u === hot) : -1) });
const dirOpts = DIRS.map(([d]) => (e, now = Date.now()) => { const [, w, y1, y2] = frameOf(e), c = target() && cenaNow(target()); return { direction: d, box: { x1: -w, x2: w, y1, y2 }, cena: c?.fx ? { fx: c.fx, t: now - born } : null }; });
function drawMe() {
	const p = target();
	if (!p) return;
	const gear = $('.am-gear').checked, look = gear ? p.eq : seen(p, cur.look), pile = gear ? '' : pileText(cur);
	figure($('.am-me'), p, look, pile, stageOpts);
	put($('.am-dirs'), DIRS.map(([d, t]) => `<button data-dir="${d}"><canvas width="68" height="72"></canvas><span>${t}</span></button>`).join(''));
	$$('.am-dirs canvas').forEach((c, i) => figure(c, p, look, pile, dirOpts[i]));
	markDir();
}
const markDir = () => $$('.am-dirs button').forEach(b => b.classList.toggle('on', +b.dataset.dir === dir));
function slotHtml(id) { return `<span class="am-ico">${id ? `<span class="islot" data-slot="${id}"></span>` : ''}</span>`; }
const fillSlots = box => box.querySelectorAll('[data-slot]').forEach(s => { if (!s.__done) { s.__done = true; ItemSlot.fill(s, { ITID: +s.dataset.slot, IsIdentified: 1 }, { count: 0 }); } });
function drawLeft() {
	const p = target();
	for (const s of $$('.am-who select')) {   // o mesmo personagem nas abas Vestir e Conjuntos
		put(s, people.map(x => `<option value="${x.cid}">${esc(x.name)}${x.on === 2 ? ' (você)' : ''} · ${esc(jobName(x.job))} ${x.lv}</option>`).join(''));
		s.value = String(p?.cid || '');
	}
	drawSetRow();
	drawLayers();
	const dirty = !same(cur, saved), miss = visuals(cur).some(k => !has(k));
	set($('.am-state'), dirty ? 'Provando' : 'Em uso');
	$('.am-state').className = `ui-tag am-state ${dirty ? 'warn' : 'ok'}`;
	$('.am-use').disabled = !p || !dirty || miss;
	$('.am-use').title = miss ? 'Você está provando um visual que ainda não está no Armário' : 'Todos passam a ver assim';
	$('.am-undo').disabled = !dirty && same(cur, start);
	const s = openSet(), differs = setDiffers();
	$('.am-keep').disabled = !p || miss || !differs;
	$('.am-keep').title = miss ? 'Você está provando um visual que ainda não está no Armário' : loan ? 'Este visual é de outro personagem. Salvar como novo faz um conjunto para este' : !s ? 'Escolha um conjunto acima, ou use Salvar como novo' : differs ? `Grava as mudanças em "${s.name}"` : `"${s.name}" já está assim`;
	$('.am-keepnew').disabled = !p || miss;
	drawMe();
}

// ---------------------------------------------------------------- Camadas (#1296)
// O Corpo fica sempre na mesma altura: a frente cresce para cima e o fundo para baixo, então empilhar não tira nenhuma linha do lugar.
const viewAt = r => (r.x ? r.v : cur.look[r.p] > 0 ? cur.look[r.p] : (cur.look[r.p] === HIDDEN && r.was) || target()?.eq[r.p] || 0);   // o desenho da linha, mesmo escondida
const hiddenRow = r => (r.x ? r.hid : cur.look[r.p] === HIDDEN);
const inList = r => !!r.mark || !!r.x || cur.look[r.p] > 0 || (cur.look[r.p] === HIDDEN ? !cur.bare || r.was > 0 : viewAt(r) > 0);
const gearAt = p => (cur.bare ? 0 : target()?.eq[p] || 0);   // equipamento que aparece se o lugar ficar sem visual
const limit = () => D()?.camadas || 0;
const layerRow = () => cur.rows.find(r => r.u === layer);
function rowHtml(r, all) {
	const i = all.indexOf(r), v = viewAt(r), key = keyOf(r.p, v), hid = hiddenRow(r), gear = !r.x && cur.look[r.p] <= 0 && !hid, eq = gearAt(r.p), name = v ? nameOf(key) : 'Nada equipado';
	const small = `${PLACES[r.p].short}${hid ? ' · escondido' : r.x ? ' · empilhado' : gear ? ' · do equipamento' : ''}`;
	return `<div class="am-layer ${layer === r.u ? 'on' : ''} ${hid ? 'hid' : ''}" data-layer="${r.u}"><span class="grip" title="Arraste para mudar a ordem">⠿</span>${slotHtml(v ? itemOf(key) : 0)}<span class="tx"><span title="${esc(name)}">${esc(name)}</span><small>${small}</small></span>
<span class="ud"><button data-mv="-1" title="Mais para a frente" ${i ? '' : 'disabled'}>▲</button><button data-mv="1" title="Mais para trás" ${i < all.length - 1 ? '' : 'disabled'}>▼</button></span>
<button class="ui-iconbtn ${hid ? 'on' : ''}" data-hide title="${hid ? 'Mostrar' : 'Esconder'}">${EYE}</button>${r.x || !eq ? '<button class="ui-iconbtn" data-off title="Tirar esta camada">×</button>' : `<button class="ui-iconbtn" data-off title="Voltar a mostrar o equipamento" ${cur.look[r.p] ? '' : 'disabled'}>↺</button>`}</div>`;
}
function drawLayers(reveal = false) {
	const all = target() ? cur.rows.filter(inList) : cur.rows.filter(r => r.mark), n = all.findIndex(r => r.mark === 'b'), front = $('.am-front'), back = $('.am-back');
	const html = rows => rows.map(r => (r.mark ? '<div class="am-mark" title="O que fica abaixo do cabelo aparece atrás dele">Cabelo</div>' : rowHtml(r, all))).join('');
	const low = front.scrollHeight - front.scrollTop, markup = html(all.slice(0, n));
	if (front.__markup !== markup) { put(front, markup); front.scrollTop = front.scrollHeight - low; }   // a rolagem conta a partir do Corpo
	put(back, html(all.slice(n + 1)));
	fillSlots(front); fillSlots(back);
	const e = extras(cur).length;
	set($('.am-count'), `${e} de ${limit()} a mais`);
	$('.am-count').classList.toggle('full', e >= limit());
	$('.am-bare').checked = cur.bare;
	drawFx();
	if (!reveal) return;
	const row = $('.am-layer.on'), zone = row?.parentNode;   // rola só o painel, nunca scrollIntoView
	if (!zone) return;
	const x = row.getBoundingClientRect(), z = zone.getBoundingClientRect(), k = z.height / zone.offsetHeight || 1;
	if (x.bottom > z.bottom) zone.scrollTop += (x.bottom - z.bottom) / k + 4; else if (x.top < z.top) zone.scrollTop -= (z.top - x.top) / k + 4;
}
// ---- efeito e pegada (#1719): dois lugares fixos embaixo das camadas
const fxKey = i => { const v = cur.fx[i] === HIDDEN ? cur.fxWas[i] || (!cur.bare && target()?.eqFx[i]) : cur.fx[i] || target()?.eqFx[i]; return v > 0 ? keyOf(EFFECT + i, v) : ''; };
function drawFx() {
	const box = $('.am-two');
	put(box, `<div class="am-mark">Efeito e pegada</div>${[0, 1].map(i => {
		const key = fxKey(i), hid = cur.fx[i] === HIDDEN && (!cur.bare || cur.fxWas[i] > 0), gear = !cur.fx[i] && !!key, eq = !cur.bare && target()?.eqFx[i] > 0, name = key ? nameOf(key) : 'Nenhum';
		return `<div class="am-layer ${place === EFFECT + i ? 'on' : ''} ${hid ? 'hid' : ''}" data-fxrow="${i}"><span class="am-ico">${key ? `<canvas width="60" height="60" data-fxico="${key}"></canvas>` : ''}</span><span class="tx"><span title="${esc(name)}">${esc(name)}</span><small>${PLACES[EFFECT + i].short}${hid ? ' · escondido' : gear ? ' · do equipamento' : ''}</small></span>
<button class="ui-iconbtn ${hid ? 'on' : ''}" data-fxhide="${i}" title="${hid ? 'Mostrar' : 'Esconder'}" ${key || hid ? '' : 'disabled'}>${EYE}</button><button class="ui-iconbtn" data-fxoff="${i}" title="${eq ? 'Voltar ao do equipamento' : 'Tirar'}" ${cur.fx[i] > 0 || hid ? '' : 'disabled'}>${eq ? '↺' : '×'}</button></div>`;
	}).join('')}`);
	fillFx(box);
}
/** Miniaturas de efeito que ainda não foram desenhadas. */
const fillFx = box => box.querySelectorAll('[data-fxico]').forEach(c => { if (!c.__done) { c.__done = true; ItemVisual.thumb(0, c, { fx: +c.dataset.fxico.split('.')[1], who: thumbWho() }); } });
const icoHtml = key => (isFx(key.split('.')[0]) ? `<span class="am-ico"><canvas width="60" height="60" data-fxico="${key}"></canvas></span>` : slotHtml(itemOf(key)));
/** Clique num efeito ou numa pegada: escolhe; clicar no que já está escolhido tira. */
function setFx(p, v) { const i = p - EFFECT; cur.fx[i] = cur.fx[i] === v ? empty() : v; cur.fxWas[i] = 0; changed(); }
function hideFx(i) { if (cur.fx[i] === HIDDEN) cur.fx[i] = cur.fxWas[i] || (cur.bare ? HIDDEN : 0); else { cur.fxWas[i] = cur.fx[i]; cur.fx[i] = HIDDEN; } changed(); }
/** O efeito do item que dá nome a este desenho, se der para usar junto: já registrado, ou os dois ainda só em prova. */
const fxOf = key => { const l = isFx(key.split('.')[0]) ? null : Armario.looks(itemOf(key)).find(x => isFx(x.p)); return l && cat?.has(l.key) && (has(l.key) || !has(key)) ? l : null; };
function withFx(key) {
	const l = fxOf(key), i = l && l.p - EFFECT;
	if (!l || cur.fx[i] === l.v) return false;
	cur.fx[i] = l.v; cur.fxWas[i] = 0;
	toast(`${l.p === PRINT ? 'A pegada' : 'O efeito'} de ${nameOf(key)} entrou junto. Dá para desligar embaixo.`, 'info');
	return true;
}
/** Linha nova na ponta: chapéu na frente de tudo, capa por fora das outras. Nenhuma linha que já existe sai do lugar. */
function toEdge(r) { cur.rows = cur.rows.filter(x => x !== r); if (r.p === CAPE) cur.rows.push(r); else cur.rows.unshift(r); layer = r.u; }
const CAPE = 3;
/** Todo clique nas Camadas ou num visual termina aqui. */
function changed(reveal = false) { drawLeft(); if (reveal) drawLayers(true); markGrid(); }
const inPile = (p, v) => cur.rows.find(r => (r.x ? r.v === v : cur.look[p] === v) && r.p === p);
/** Clique num visual: troca a linha escolhida daquele lugar, ou o visual do lugar. */
function swap(p, v) {
	const base = cur.rows.find(r => !r.x && r.p === p), at = layerRow(), r = at?.p === p ? at : base, twin = inPile(p, v);
	if (twin && twin !== r) { layer = twin.u; toast('Esse visual já está nas camadas.', 'warn'); return changed(true); }
	if (r.x) { r.v = v; r.hid = false; } else { if (!inList(r)) toEdge(r); cur.look[p] = twin ? empty() : v; r.was = 0; }
	layer = r.u;
	changed(true);
}
function stack(p, v) {
	const base = cur.rows.find(r => !r.x && r.p === p);
	if (inPile(p, v)) return;
	if (!inList(base)) { cur.look[p] = v; toEdge(base); return changed(true); }   // lugar vazio: não gasta camada
	if (extras(cur).length >= limit()) { toast(limit() ? `O limite é de ${limit()} camadas a mais. Tire uma para empilhar outra.` : 'As camadas estão desligadas neste servidor.', 'warn'); return; }
	toEdge({ u: uid++, p, v, hid: false, x: true });
	changed(true);
}
/** Chave "Esconder equipamento": vale para os lugares sem visual escolhido. */
function setBare(on) {
	cur.bare = on;
	for (const r of cur.rows) if (!r.mark && !r.x && !(r.was > 0) && cur.look[r.p] === (on ? 0 : HIDDEN)) cur.look[r.p] = empty();
	cur.fx.forEach((v, i) => { if (!cur.fxWas[i] && v === (on ? 0 : HIDDEN)) cur.fx[i] = empty(); });
	if (layerRow() && !inList(layerRow())) layer = 0;
	changed();
}
function hideRow(r) { if (r.x) r.hid = !r.hid; else if (cur.look[r.p] === HIDDEN) cur.look[r.p] = r.was || empty(); else { r.was = cur.look[r.p]; cur.look[r.p] = HIDDEN; } changed(); }
function dropRow(r) {
	if (r.x) cur.rows.splice(cur.rows.indexOf(r), 1);
	else {
		cur.look[r.p] = empty(); r.was = 0;
		const next = !gearAt(r.p) && extras(cur).find(x => x.p === r.p && !x.hid);
		if (next) { cur.look[r.p] = next.v; cur.rows.splice(cur.rows.indexOf(r), 1); cur.rows[cur.rows.indexOf(next)] = r; }   // lugar vazio: uma camada vira o visual dele
	}
	if (layer === r.u && (r.x || !inList(r))) layer = 0;
	changed();
}
/** Põe a linha antes de `before` (null = no fim). */
function putRow(r, before) { cur.rows.splice(cur.rows.indexOf(r), 1); cur.rows.splice(before ? cur.rows.indexOf(before) : cur.rows.length, 0, r); layer = r.u; changed(true); }
function moveRow(r, d) {
	const all = cur.rows.filter(inList), i = all.indexOf(r), next = all[i + d];
	if (next) putRow(r, d < 0 ? next : all[i + 2] || null);
}
/** Arrastar pela alça: as linhas ficam paradas e só a marca mostra onde a camada vai cair. */
function dragLayers() {
	const box = $('.am-lay'), line = $('.am-line');
	let drag = null;
	const end = ok => {
		if (!drag) return;
		const { r, row, to } = drag;
		drag = null; line.style.visibility = 'hidden'; row.classList.remove('drag');
		if (ok && to !== undefined) putRow(r, to);
	};
	box.addEventListener('pointerdown', event => {
		const grip = event.target.closest('.grip'), r = grip && cur.rows.find(x => x.u === +grip.parentNode.dataset.layer);
		if (!r || event.button) return;
		event.preventDefault(); event.stopPropagation();
		drag = { r, row: grip.parentNode, to: undefined };
		drag.row.classList.add('drag');
		box.setPointerCapture(event.pointerId);
	});
	box.addEventListener('pointermove', event => {
		if (!drag) return;
		const nodes = [...$('.am-front').children, $('.am-body-mark'), ...$('.am-back').children], all = cur.rows.filter(inList), from = all.indexOf(drag.r);
		let gap = nodes.findIndex(n => { const q = n.getBoundingClientRect(); return event.clientY < q.top + q.height / 2; });
		if (gap < 0) gap = nodes.length;
		const still = gap === from || gap === from + 1, host = box.getBoundingClientRect(), k = host.height / box.offsetHeight || 1;
		const y = gap < nodes.length ? nodes[gap].getBoundingClientRect().top - 2 * k : nodes[gap - 1].getBoundingClientRect().bottom + 2 * k;
		drag.to = still ? undefined : all[gap] || null;
		line.style.top = `${Math.min(Math.max((y - host.top) / k, 54), box.clientHeight - 56)}px`;
		line.style.visibility = still ? 'hidden' : 'visible';
	});
	box.addEventListener('pointerup', () => end(true));
	box.addEventListener('pointercancel', () => end(false));
	// o mouse numa linha destaca só ela no personagem
	box.addEventListener('mouseover', event => { hot = drag ? 0 : +event.target.closest('.am-layer')?.dataset.layer || 0; });
	box.addEventListener('mouseleave', () => { hot = 0; });
	cancelDrag = () => { const on = !!drag; end(false); return on; };
}
let cancelDrag = () => false;

// grade: a lista do filtro é montada uma vez; os cartões entram de PAGE em PAGE e só mudam de classe depois
let list = [], shown = 0, watcher = null, stopPlay = null;
const names = new Map();     // chave -> nomes normalizados de todos os itens com aquele desenho (busca)
const namesOf = key => { let n = names.get(key); if (!n) names.set(key, n = norm((cat?.get(key)?.ids || [itemOf(key)]).map(id => itemName(id)).join('|'))); return n; };
function rows() {
	const here = key => +key.split('.')[0] === place, d = D();
	if (show === 'new') for (const k of d.unseen) fresh.add(k);
	const keys = show === 'new' ? [...fresh].filter(k => here(k) && has(k)) : show === 'have' ? [...d.have.keys()].filter(here) : show === 'wish' ? [...d.wish.keys()].filter(here) : [...(cat?.values() || [])].filter(g => g.p === place && !d.have.has(g.key)).map(g => g.key);
	const q = norm(query.trim()), out = (q ? keys.filter(k => namesOf(k).includes(q)) : keys).filter(k => way < 0 || wayOf(k) === way).map(k => ({ key: k, name: nameOf(k), n: mine?.get(k)?.n || 0 }));
	const byName = (a, b) => collator.compare(a.name, b.name), up = wayUp(), when = k => d.when.get(k) || 0;
	const by = { date: (a, b) => up * (when(a.key) - when(b.key)) || byName(a, b), own: (a, b) => up * (a.n - b.n) || byName(a, b), name: (a, b) => up * byName(a, b) }[prefs.order];
	// em "Faltam", o que você já tem e pode registrar vem primeiro; sem data de registro (Faltam e Desejos), vale o nome
	return out.sort(show === 'miss' ? (a, b) => (b.n > 0) - (a.n > 0) || by(a, b) : by);
}
function card({ key, name }) {
	const c = document.createElement('div');
	c.dataset.key = key;
	c.title = name;
	c.innerHTML = `<canvas width="108" height="108"></canvas><span class="nm">${esc(name)}</span><span class="ui-tag mk"></span><span class="am-way"></span><button class="am-heart" data-wish="${key}"></button><button class="ui-btn am-plus" data-stack="${key}" title="Empilhar: soma uma camada e mantém o que já está">+</button>${!isFx(key.split('.')[0]) && Armario.looks(itemOf(key)).length > 1 ? '<span class="ui-tag am-fxm" title="Este item também tem efeito">+ efeito</span>' : ''}`;
	paintCard(c);
	return c;
}
function paintCard(c) {
	const key = c.dataset.key, [p, v] = key.split('.').map(Number), have = has(key), using = visuals(saved).includes(key), on = isFx(p) ? cur.fx[p - EFFECT] === v : !!inPile(p, v), wished = D().wish.has(key), own = mine?.has(key);
	c.className = `am-card ${have || own ? '' : 'miss'} ${on ? 'sel' : ''} ${isFx(p) ? 'fx' : ''}`;
	const mark = c.querySelector('.mk'), heart = c.querySelector('.am-heart'), plus = c.querySelector('.am-plus');
	set(mark, using ? 'Em uso' : on && have ? 'Provando' : isNew(key) ? 'Novo' : !have && own ? 'Registrar' : '');
	mark.className = mark.textContent === 'Novo' ? 'ui-badge mk' : `ui-tag mk ${using ? 'ok' : 'ac'}`;
	heart.hidden = have;
	const w = have ? -1 : wayOf(key);
	put(c.querySelector('.am-way'), w < 0 ? '' : Banco.dot(w));
	plus.hidden = !have || isFx(p);
	plus.disabled = on || !limit();
	set(heart, wished ? '♥' : '♡');
	heart.classList.toggle('on', wished);
	heart.title = wished ? 'Tirar dos desejos' : 'Pôr nos desejos';
}
const thumbWho = () => { const p = target(); return p ? { job: p.job, sex: p.sex, head: p.hair, headpalette: p.hc, bodypalette: p.cc } : null; };
/** Miniatura do visual desta chave: o desenho do item ou, em Efeito e Pegada, o efeito. */
const thumbOpts = key => { const [p, v] = key.split('.').map(Number); return isFx(p) ? { fx: v } : { only: prefs.only, view: v, focus: true }; };
function more() {
	const grid = $('.am-grid'), next = list.slice(shown, shown + PAGE), box = document.createDocumentFragment();
	shown += next.length;
	const cards = next.map(card);
	box.append(...cards);
	grid.append(box);
	cards.forEach(c => watcher.observe(c));
}
function drawGrid(keep = false) {
	const d = D(), grid = $('.am-grid'), top = keep ? grid.scrollTop : 0, none = $('.am-none');
	stopPlay?.(); stopPlay = null;
	watcher?.disconnect();
	grid.replaceChildren();
	list = []; shown = 0;
	$('.am-sort').value = prefs.order;
	markDirBtn();
	$('.am-wayf').value = String(way);
	$('.am-only').checked = prefs.only;
	$$('.am-show button').forEach(b => b.classList.toggle('on', b.dataset.show === show));
	const count = PLACES.map(() => 0);
	for (const key of d?.have.keys() || []) count[+key.split('.')[0]]++;
	put($('.am-seg'), PLACES.map(p => `<button data-place="${p.id}">${p.short}<span class="c">${d ? count[p.id] : ''}</span></button>`).join(''));
	$$('.am-seg button').forEach(b => b.classList.toggle('on', +b.dataset.place === place));
	markPlaces();
	const todo = pending().length;
	$('.am-reg').disabled = !todo;
	$('.am-reg').title = !mine ? 'Lendo a Mochila e a Kafra…' : todo ? `${todo} ${todo === 1 ? 'visual novo' : 'visuais novos'} na Mochila, no carrinho e na Kafra` : 'Tudo o que você tem já está registrado';
	if (failed || !d || !d.on) {
		put(none, failed ? `<b class="big">Não consegui abrir o Armário</b><span>${esc(failed)}</span><button class="ui-btn" data-act="retry">Tentar de novo</button>` : !d ? '<span class="ui-spinner"></span><span>Lendo o Armário…</span>' : '<b class="big">O Armário está desligado</b><span>Um GM liga em Opções.</span>');
		drawInfo();
		return;
	}
	if (!d.have.size && show === 'have') {
		put(none, !mine ? '<span class="ui-spinner"></span><span>Procurando visuais na Mochila e na Kafra…</span>'
			: todo ? `<b class="big">Seu armário está vazio</b><span>Encontrei ${todo} ${todo === 1 ? 'visual' : 'visuais'} nas peças da conta.<br>Registrar não gasta nem move nenhum item.</span><button class="ui-btn pri lg" data-act="reg">Registrar todos</button>`
				: '<b class="big">Seu armário está vazio</b><span>Consiga um chapéu ou uma capa e volte aqui para registrar o visual.</span>');
	} else {
		list = rows();
		put(none, list.length ? '' : `<span>${query.trim() ? 'Nenhum visual com esse nome.' : way >= 0 ? (Banco.ready() ? `Nenhum visual deste lugar em "${WAYS[way]}".` : bankFailed ? 'O Banco de itens não respondeu. Escolha "Todos os caminhos" para ver a lista.' : 'Lendo onde conseguir…') : show === 'wish' ? 'Marque ♡ num visual em Faltam para ele aparecer aqui.' : show === 'new' ? `Nenhum visual novo ${D().unseen.size ? 'neste lugar. O ponto mostra onde há.' : 'para ver.'}` : show === 'have' ? 'Nenhum visual registrado neste lugar.' : 'Você já tem todos deste lugar!'}</span>`);
	}
	const whoNow = thumbWho();
	watcher = new IntersectionObserver(entries => {
		for (const e of entries) {
			if (!e.isIntersecting) continue;
			watcher.unobserve(e.target);
			const key = e.target.dataset.key;
			ItemVisual.thumb(itemOf(key), e.target.firstChild, { ...thumbOpts(key), max: 2, who: whoNow });
			if (e.target === grid.lastElementChild && shown < list.length) more();
		}
	}, { root: grid, rootMargin: '250px' });
	if (list.length) { more(); while (top && shown < list.length && grid.scrollHeight < top + grid.clientHeight) more(); }
	grid.scrollTop = top;
	drawInfo();
}
const markGrid = () => { $$('.am-card').forEach(paintCard); markPlaces(); };
/** O sentido da ordem: a seta e a dica mudam, o botão não. */
const DIR_TEXT = { date: ['Mais antigos primeiro', 'Mais recentes primeiro'], name: ['De A a Z', 'De Z a A'], own: ['Menos cópias primeiro', 'Mais cópias primeiro'] };
function markDirBtn() {
	const b = $('.am-dir'), up = wayUp() > 0;
	set(b, up ? '↑' : '↓');
	b.title = `${up ? 'Crescente' : 'Decrescente'}: ${DIR_TEXT[prefs.order][up ? 0 : 1]}. Clique para inverter`;
}
/** Ponto no lugar que tem visual novo, e quantos são no filtro Novos. */
function markPlaces() {
	const n = PLACES.map(() => 0);
	for (const key of D()?.unseen || []) n[+key.split('.')[0]]++;
	set($('.am-newn'), String(D()?.unseen.size || 0));
	$$('.am-seg button').forEach(b => { const x = n[+b.dataset.place]; b.classList.toggle('new', x > 0); b.title = x ? `${x} ${x === 1 ? 'visual novo' : 'visuais novos'}` : ''; });
}

// onde conseguir (#1308): a conta é do Banco de itens. Visual = o melhor caminho entre os itens que têm aquele desenho.
const WAYS = ['Dá para conseguir', 'Quest ou evento', 'Sem caminho hoje'];
function wayId(key) {
	const ids = cat?.get(key)?.ids || [];
	let best = ids[0] || itemOf(key), s = Banco.state(best);
	for (const id of ids) { const x = Banco.state(id); if (x >= 0 && (s < 0 || x < s)) { s = x; best = id; } }
	return best;
}
const wayOf = key => Banco.state(wayId(key));   // 0, 1, 2 como no Banco; -1 = ainda não lido
let bankFailed = false;
function bankChanged() {
	if (!win.__active || !D()?.on) return;
	if (way >= 0) drawGrid(true); else { markGrid(); drawInfo(); }
	drawCollection();
}
/** Logo depois de o servidor subir, o Banco ainda está lendo os NPCs: tenta de novo sozinho por um minuto. */
function loadBank(left = 12) {
	Banco.load().then(() => { bankFailed = false; }, () => { bankFailed = true; if (left && win.__active) setTimeout(() => { if (win.__active) loadBank(left - 1); }, 5000); }).finally(bankChanged);
}
function source(key) {
	const id = wayId(key), s = Banco.state(id);
	return s < 0 ? (bankFailed ? 'O Banco de itens não respondeu agora' : 'Lendo onde conseguir…') : `${WAYS[s]}: ${Banco.line(id).filter(Boolean).join(', ')}`;
}
function drawInfo() {
	const box = $('.am-info'), key = sel;
	if (!key || !D()?.on) { put(box, `${slotHtml(0)}<div class="tx"><span class="ui-muted">Clique num visual para trocar; o + empilha e mantém os outros.</span><small>Com uma camada escolhida na lista, o clique troca ela.</small><small>Só você vê a prova. Os outros veem depois de "Usar este visual".</small></div><span></span>`); return; }
	const id = itemOf(key), own = mine?.get(key), ids = cat?.get(key)?.ids || [], others = ids.filter(x => x !== id);
	const line = own ? `${fmt(own.n)} ${own.n > 1 ? 'cópias suas' : 'cópia sua'}${own.extra ? `, ${fmt(own.extra)} com refino, carta ou afixo` : ''}` : source(key);
	const fx = isFx(key.split('.')[0]), l = fxOf(key), what = fx ? (key[0] === String(PRINT) ? 'esta pegada' : 'este efeito') : 'este desenho', kind = fx && EfeitoTela.info(+key.split('.')[1])?.tipo;
	put(box, `${icoHtml(key)}<div class="tx"><span>${esc(nameOf(key))}${kind === 'motor' ? ' <small style="display:inline">(desenho aproximado)</small>' : kind === '' ? ' <small style="display:inline">(só aparece no mapa)</small>' : ''}</span><small>${others.length ? `${fx ? (key[0] === String(PRINT) ? 'Mesma pegada' : 'Mesmo efeito') : 'Mesmo desenho'} de ${others.length} ${others.length > 1 ? 'outros itens' : 'outro item'}: ${esc([...new Set(others.map(label))].slice(0, 5).join(', '))}` : `Só este item tem ${what}`}</small><small title="${esc(line)}">${esc(line)}</small></div>
<div class="bt"><button class="ui-btn sm" data-bank="${key}" title="Todos os itens com ${what} e de onde vem cada um">Onde conseguir</button><button class="ui-btn sm" data-market="${id}">Mercado</button>${l && has(key) ? `<label class="ui-switch wide" title="Liga também ${l.p === PRINT ? 'a pegada' : 'o efeito'} deste item"><input type="checkbox" data-with="${l.key}"><i></i>Com ${l.p === PRINT ? 'a pegada' : 'o efeito'} dele</label>` : has(key) ? '<button class="ui-btn sm wide" disabled>No Armário</button>' : own ? `<button class="ui-btn sm wide pri" data-one="${key}">Registrar</button>` : `<button class="ui-btn sm wide" data-wish="${key}">${D().wish.has(key) ? 'Tirar dos desejos' : 'Pôr nos desejos'}</button>`}</div>`);
	fillSlots(box); fillFx(box);
	const on = box.querySelector('[data-with]');
	if (on) on.checked = cur.fx[l.p - EFFECT] === l.v;
}
function drawFoot() {
	const have = D()?.have.size || 0, total = cat?.size || 0;
	set($('.am-total'), total ? `${fmt(have)} de ${fmt(total)} visuais` : '');
	$('.am-totbar').style.setProperty('--v', `${total ? Math.max(have ? 1 : 0, have / total * 100) : 0}%`);
}
/** Prova um visual no personagem escolhido (clique no cartão, "Provar" dos desejos e do menu do item). */
function pick(key, id = 0) {
	const [p, v] = key.split('.').map(Number);
	if (!cat?.has(key) && !has(key)) { toast('Este item não tem desenho no jogo.', 'warn'); return; }
	if (id && !itemOf(key)) return;
	tab = 'vestir'; place = p; sel = key; layer = 0;
	Armario.markSeen([key]);
	if (isFx(p)) { cur.fx[p - EFFECT] = v; cur.fxWas[p - EFFECT] = 0; }
	else if (!inPile(p, v)) { const r = cur.rows.find(x => !x.x && x.p === p); if (!inList(r)) toEdge(r); cur.look[p] = v; withFx(key); }
	show = has(key) ? 'have' : 'miss'; way = -1; query = ''; $('.am-search').value = '';
}

// ---------------------------------------------------------------- Conjuntos
/** Conjuntos que este personagem pode usar; cid 0 = só os da conta (uniforme). */
const options = (value, first, cid) => [...first, ...(D()?.sets || []).filter(s => usable(s, cid)).map(s => [s.id, s.name])].map(([v, t]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${esc(t)}</option>`).join('');
const autoOptions = (value, cid) => options(value, [[0, 'Não trocar'], [ONLY_GEAR, 'Só o equipamento']], cid);
const ownersOf = s => (s.who.length ? `Só ${s.who.map(c => person(c)?.name || 'personagem excluído').join(', ')}` : 'Da conta');
const namesOfOwners = s => (s.who.length > 2 ? `${s.who.length} personagens` : s.who.map(c => person(c)?.name || 'excluído').join(' e '));
const byName = (a, b) => collator.compare(a.name, b.name);
/** Aparência completa de um personagem, para outro vestir: escolha por cima do equipamento, e lugar sem nada fica escondido. Peça do equipamento sem registro não entra. */
const wornBy = x => x.look.map((v, i) => (v || (x.eq[i] > 0 && has(keyOf(i, x.eq[i])) ? x.eq[i] : HIDDEN)));
const leftOut = x => x.look.filter((v, i) => !v && x.eq[i] > 0 && !has(keyOf(i, x.eq[i]))).length;
const fxBy = x => x.fx.map((v, i) => v || (x.eqFx[i] > 0 && has(keyOf(EFFECT + i, x.eqFx[i])) ? x.eqFx[i] : HIDDEN));
/** O que o personagem pode pegar dos outros (#1721): os conjuntos que ele não usa e o visual de cada um agora (se não for um conjunto, que já está na lista). */
function loans() {
	const p = target(), d = D();
	if (!p || !d) return [];
	const now = people.filter(x => x !== p && !d.sets.some(s => s.id === x.set)).map(x => ({ key: `p${x.cid}`, id: 0, name: `${x.name} agora`, base: x.name, from: 'Visual em uso', look: wornBy(x), fx: fxBy(x), pile: x.pile, by: x, lost: leftOut(x) }));
	return [...d.sets.filter(s => !usable(s, p.cid)).sort(byName).map(s => ({ key: `s${s.id}`, id: s.id, name: s.name, base: s.name, from: ownersOf(s), look: s.look, fx: s.fx, pile: s.pile, by: s.who.map(person).find(Boolean) || p, lost: 0 })),
		...now.filter(l => l.look.some(v => v > 0) || l.fx.some(v => v > 0) || countPile(l.pile)).sort(byName)];
}
const setCards = new Map();   // 'm<id>' = conjunto do personagem, 's<id>' e 'p<cid>' = de outros (chave do loan) -> { node, control, sig }
function setCard(key, s, sig, markup) {
	let c = setCards.get(key);
	if (c?.sig === sig) return c;
	c?.control?.cancel?.();
	const node = document.createElement('div');
	node.className = 'ui-card am-set';
	node.innerHTML = markup();
	const h = key[0] === 'm' && keysOf.get(s.id);
	c = { node, sig, control: h ? mountHotkeyControl({ root: root(), record: node.querySelector('.am-setkey'), clear: node.querySelector('.am-setkeyclear'), theme: 'dark', get: h.key, set: h.set, emptyLabel: 'sem tecla' }) : null };
	setCards.set(key, c);
	return c;
}
const cardTop = (s, owner) => `<canvas width="150" height="150"></canvas><b title="${esc(s.name)}">${esc(s.name)}</b>${owner}`;
const layersOf = s => { const n = countPile(s.pile); return n ? `+${n} · ` : ''; };
/** O botão com os donos: abre nome e personagens do conjunto. */
const ownerButton = (s, text) => `<button class="ui-btn sm am-owner" data-own="${s.id}" title="${esc(text)}. Clique para mudar o nome ou de quem ele é"><span>${esc(layersOf(s) + text)}</span><i>▾</i></button>`;
function mineCard(s) {
	const owners = ownersOf(s);
	return setCard(`m${s.id}`, s, `${s.name}|${s.look}|${s.pile}|${s.fx}|${owners}`, () => `${cardTop(s, ownerButton(s, owners))}<div class="r"><button class="am-setkey wide" title="Tecla para vestir este conjunto"></button><button class="am-setkeyclear">Limpar</button></div>
<div class="r"><button class="ui-btn wide" data-wear="${s.id}"></button><button class="ui-iconbtn" data-edit="${s.id}" title="Mudar as peças na aba Vestir">✎</button><button class="ui-iconbtn" data-del="${s.id}" title="Excluir">×</button></div>`);
}
function loanCard(l, p) {
	const lost = l.lost ? `${l.lost === 1 ? '1 peça do equipamento não está' : `${l.lost} peças do equipamento não estão`} no Armário e não vem junto` : 'O visual que aparece agora';
	return setCard(l.key, l, `${l.name}|${l.look}|${l.pile}|${l.fx}|${l.from}|${l.lost}|${p.name}`, () => `${cardTop(l, l.id ? ownerButton(l, l.from) : `<small class="ui-muted am-owner" title="${lost}"><span>${esc(layersOf(l) + l.from)}${l.lost ? ` (falta ${l.lost})` : ''}</span></small>`)}
<div class="r"><button class="ui-btn wide" data-copy="${l.key}" title="Faz um conjunto igual, só de ${esc(p.name)}. O original não muda">Copiar para ${esc(p.name)}</button></div>
<div class="r"><button class="ui-btn wide pri" data-loan="${l.key}" title="Prova em ${esc(p.name)}, na aba Vestir; só você vê">Experimentar</button>${l.id ? `<button class="ui-iconbtn" data-del="${l.id}" title="Excluir">×</button>` : ''}</div>`);
}
function drawSets() {
	const d = D(), p = target(), box = $('.am-sets'), mineView = setView === 'mine';
	if (!d) return;
	$('.am-on').checked = !!p?.auto;
	$('.am-on').disabled = !p;
	for (const [name, field, where] of [['city', 'city', 1], ['hunt', 'hunt', 2]]) {
		const s = $(`[data-auto="${name}"]`);
		put(s, autoOptions(0, p?.cid)); s.value = String(p?.[field] || 0); s.disabled = !p;
		$(`[data-now="${where}"]`).classList.toggle('on', !!p?.auto && p.where === where);
	}
	const own = p ? d.sets.filter(s => usable(s, p.cid)).sort(byName) : [], other = loans(), q = norm(setQuery.trim());
	$$('.am-setview button').forEach(b => { b.classList.toggle('on', b.dataset.view === setView); set(b.querySelector('.c'), String((b.dataset.view === 'mine' ? own : other).length)); });
	const all = mineView ? own.map(s => ({ s, c: mineCard(s), text: `${s.name} ${ownersOf(s)}` })) : other.map(l => ({ s: l, c: loanCard(l, p), text: `${l.name} ${l.from}` }));
	const live = new Set(all.map(x => x.c));
	for (const [key, c] of setCards) if (!live.has(c)) { c.control?.cancel?.(); setCards.delete(key); }
	const nodes = [];
	for (const { s, c, text } of all) {
		if (q && !norm(text).includes(q)) continue;
		nodes.push(c.node);
		if (mineView) {
			const using = wears(p, s), wear = c.node.querySelector('[data-wear]');
			set(wear, using ? 'Em uso' : 'Usar');
			wear.disabled = using;
			wear.classList.toggle('pri', !using);
		}
		const by = mineView ? p : s.by;   // o dos outros aparece em quem é o dono
		figure(c.node.querySelector('canvas'), by, seen(by, s.look), s.pile, fxOpts(by, s.fx));
	}
	if (!addCard) {
		addCard = document.createElement('div');
		addCard.className = 'ui-card am-set add';
		addCard.innerHTML = '<span></span><button class="ui-btn" data-act="vestir">Ir para Vestir</button>';
	}
	addCard.lastChild.hidden = !mineView;
	put(addCard.firstChild, q && !nodes.length ? 'Nenhum conjunto com esse nome.' : mineView ? 'Monte um visual na aba Vestir<br>e salve como conjunto.' : 'Nenhum outro personagem tem<br>um visual para pegar.');
	if (mineView || !nodes.length) nodes.push(addCard);
	if (nodes.length !== box.children.length || nodes.some((n, i) => box.children[i] !== n)) box.replaceChildren(...nodes);
}
let addCard = null;
/** Cartão de conjunto e do grupo: o efeito aparece junto; a pegada não, senão todos andariam ao mesmo tempo. */
function fxOpts(p, fx) { const n = seenFx(p, fx)?.fx || 0; return Object.assign((_e, now) => (n ? { cena: { fx: n, t: now - born } } : {}), { sig: n }); }

// uma tecla por conjunto, no hub de atalhos; vale com a janela fechada
const keysOf = new Map();   // id do conjunto -> handle do HotkeyHub
function syncKeys() {
	const sets = D()?.on ? D().sets : [];
	for (const [id, h] of keysOf) if (!sets.some(s => s.id === id)) { Hotkeys.unregister(h.id); keysOf.delete(id); }
	for (const s of sets) {
		if (keysOf.has(s.id)) continue;
		keysOf.set(s.id, Hotkeys.register({
			id: `armario.conjunto.${s.id}`, replace: true, module: 'Armário', group: 'personagem', label: () => `Vestir "${setById(s.id)?.name || 'conjunto'}"`,
			when: () => icon.__active && !!setById(s.id), run: () => wearByKey(s.id),
		}));
	}
}
async function wearByKey(id) {
	const s = setById(id);
	if (s && !usable(s, Number(Session.GID))) { NotifyCenter.aviso({ icon: '👒', title: 'Armário', text: `O conjunto "${s.name}" não é deste personagem.` }); return; }
	try { await Armario.ask(`vestir ${Session.GID} conj ${id}`); if (win.__active) afterWear().catch(() => {}); } catch (error) { UiTheme.winToast(win, error.message, 'bad'); }
}

// ---------------------------------------------------------------- Grupo
const members = () => people.filter(p => prefs.scope === 'all' || p.on);
const teamCards = new Map();
function memberCard(p) {
	let node = teamCards.get(p.cid);
	if (!node) {
		node = document.createElement('div');
		node.className = 'ui-card am-mem';
		node.innerHTML = `<canvas width="190" height="180"></canvas><div class="hd"><b></b><small></small></div>
<label class="f">Visual<span class="ui-select"><select data-m="set"></select></span></label><label class="ui-switch"><input type="checkbox" data-m="auto"><i></i>Trocar sozinho</label>
<label class="f">Cidade<span class="ui-select"><select data-m="city"></select></span></label><label class="f">Caça<span class="ui-select"><select data-m="hunt"></select></span></label>`;
		node.dataset.cid = p.cid;
		teamCards.set(p.cid, node);
	}
	const q = s => node.querySelector(s), custom = !setById(p.set) && (p.look.some(Boolean) || p.fx.some(Boolean) || !!p.pile);
	set(q('.hd b'), p.name);
	set(q('.hd small'), `${jobName(p.job)} ${p.lv} · ${p.on === 2 ? 'você' : p.on ? 'no jogo' : 'fora do jogo'}`);
	const s = q('[data-m="set"]');
	put(s, options(0, [...(custom ? [[-1, 'Escolhido à mão']] : []), [ONLY_GEAR, 'Só o equipamento']], p.cid));
	s.value = String(custom ? -1 : p.set || ONLY_GEAR);
	q('[data-m="auto"]').checked = p.auto;
	for (const f of ['city', 'hunt']) { put(q(`[data-m="${f}"]`), autoOptions(0, p.cid)); q(`[data-m="${f}"]`).value = String(p[f] || 0); }
	figure(q('canvas'), p, seen(p, p.look), p.pile, fxOpts(p, p.fx));
	return node;
}
function drawTeam() {
	if (!D()) return;
	$$('.am-scope button').forEach(b => b.classList.toggle('on', b.dataset.scope === prefs.scope));
	const s = $('.am-uniform'), was = s.value;
	put(s, [[ONLY_GEAR, 'Só o equipamento'], ...[...D().sets].sort(byName).map(x => [x.id, x.who.length ? `${x.name} (${namesOfOwners(x)})` : x.name])].map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join(''));
	s.value = [...s.options].some(o => o.value === was) ? was : String(D().sets.find(x => !x.who.length)?.id || ONLY_GEAR);
	const box = $('.am-team'), nodes = members().map(memberCard);
	$('.am-dress').disabled = $('.am-copy').disabled = !nodes.length;
	if (nodes.length !== box.children.length || nodes.some((n, i) => box.children[i] !== n)) box.replaceChildren(...nodes);
}

// ---------------------------------------------------------------- Coleção
function drawCollection() {
	const d = D();
	if (!d) return;
	const count = PLACES.map(() => 0), total = PLACES.map(() => 0);
	for (const key of d.have.keys()) count[+key.split('.')[0]]++;
	for (const g of cat?.values() || []) total[g.p]++;
	put($('.am-bars'), PLACES.map(p => `<div class="t">${p.name}<span>${fmt(count[p.id])} de ${fmt(total[p.id])}</span></div><div class="ui-progress" style="--v:${total[p.id] ? count[p.id] / total[p.id] * 100 : 0}%"><i></i></div>`).join(''));
	// o que falta, por caminho; o lugar dos números já está reservado enquanto o Banco responde
	const miss = [0, 0, 0], ready = Banco.ready();
	if (ready) for (const key of cat?.keys() || []) if (!d.have.has(key)) miss[wayOf(key)]++;
	put($('.am-ways'), WAYS.map((t, i) => `<div class="w">${Banco.dot(i)}<span>${t}</span><b>${ready ? fmt(miss[i]) : '…'}</b><button class="ui-btn sm" data-way="${i}">Ver</button></div>`).join(''));
	$('.am-wishon').checked = Armario.prefs.wish;
	const box = $('.am-wishes'), keys = [...d.wish.keys()].sort((a, b) => collator.compare(nameOf(a), nameOf(b)));
	const sig = keys.join();
	if (box.__sig !== sig) {
		box.__sig = sig;
		box.innerHTML = keys.length ? keys.map(k => `<div class="am-wish" data-row="${k}"><canvas width="58" height="58"></canvas><div class="tx" style="min-width:0"><span>${esc(nameOf(k))}</span><small></small></div><div class="bt"><button class="ui-btn sm" data-try="${k}">Provar</button><button class="ui-btn sm" data-bank="${k}">Onde conseguir</button><button class="ui-btn sm" data-market="${itemOf(k)}">Mercado</button><button class="ui-btn sm" data-wish="${k}">Tirar</button></div></div>`).join('')
			: '<div class="ui-empty">Marque ♡ num visual em Vestir → Faltam.</div>';
		box.querySelectorAll('.am-wish').forEach(r => { const k = r.dataset.row; r.__drawn = false; r.key = k; });
	}
	if (tab !== 'colecao') return;
	box.querySelectorAll('.am-wish').forEach(r => {
		const k = r.key;
		if (!r.__drawn) { r.__drawn = true; ItemVisual.thumb(itemOf(k), r.firstChild, { ...thumbOpts(k), only: false, max: 1 }); }
		set(r.querySelector('small'), `${PLACES[+k.split('.')[0]].name} · ${source(k)}`);
	});
}

// ---------------------------------------------------------------- tudo
function draw(keep = false) {
	if (!win.__active) return;
	$$('.am-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
	$$('.am-pane').forEach(p => p.classList.toggle('on', p.dataset.pane === tab));
	$('.am-onlybox').classList.toggle('off', tab !== 'vestir');
	drawLeft();
	if (keep && list.length && shown) { markGrid(); drawInfo(); } else drawGrid(keep);
	drawFoot(); drawSets(); drawTeam(); drawCollection();
}
function goTab(t) { tab = t; draw(true); }

// ---------------------------------------------------------------- ações
async function registerAll() {
	const keys = pending(), n = keys.length;
	if (!n || busy) return;
	const items = keys.reduce((a, k) => a + mine.get(k).n, 0), cost = (D().preco || 0) * n;
	if (!await UiTheme.winConfirm(win, { title: `Registrar ${fmt(n)} ${n === 1 ? 'visual' : 'visuais'}?`, ok: 'Registrar',
		text: [`Eles vêm de ${fmt(items)} ${items === 1 ? 'peça' : 'peças'} da Mochila, do carrinho e da Kafra. Os itens continuam onde estão, com refino, cartas e afixos.`, `Custo: ${cost ? `${fmt(cost)} z` : 'grátis'}`] })) return;
	let got = [];
	if (!await act(async () => { got = (await Armario.register(keys)).keys; })) return;
	show = 'have'; way = -1; query = ''; $('.am-search').value = '';
	if (got.length && !got.some(k => +k.split('.')[0] === place)) { place = Math.min(...got.map(k => +k.split('.')[0])); if (layerRow()?.p !== place) layer = 0; }
	draw();
	showGot(got);
}
/** O que acabou de entrar (#1470): miniatura, nome e lugar. Clicar prova. */
let gotWatcher = null;
function showGot(keys) {
	if (!keys.length || !win.__active) return;
	const box = $('.am-gotgrid'), who = thumbWho(), all = keys.map(key => ({ key, p: +key.split('.')[0], name: nameOf(key) })).sort((a, b) => a.p - b.p || collator.compare(a.name, b.name));
	set($('.am-gotbox h3'), `${fmt(all.length)} ${all.length === 1 ? 'visual registrado' : 'visuais registrados'}`);
	box.innerHTML = all.map(g => `<button class="am-got" data-try="${g.key}" title="${esc(g.name)}"><canvas width="108" height="108"></canvas><span class="nm">${esc(g.name)}</span><small>${PLACES[g.p].short}</small></button>`).join('');
	box.scrollTop = 0;
	$('.am-gotbox').hidden = false;
	gotWatcher?.disconnect();
	gotWatcher = new IntersectionObserver(entries => {
		for (const e of entries) {
			if (!e.isIntersecting) continue;
			gotWatcher.unobserve(e.target);
			const key = e.target.dataset.try;
			ItemVisual.thumb(itemOf(key), e.target.firstChild, { ...thumbOpts(key), max: 2, who });
		}
	}, { root: box, rootMargin: '150px' });
	box.querySelectorAll('.am-got').forEach(b => gotWatcher.observe(b));
}
async function registerOne(key) {
	const cost = D().preco || 0;
	if (cost && !await UiTheme.winConfirm(win, { title: 'Registrar este visual?', text: [nameOf(key), `Custo: ${fmt(cost)} z`], ok: 'Registrar' })) return;
	if (await act(() => Armario.register([key]), `${nameOf(key)}: visual registrado. O item continua com você.`)) draw(show !== 'miss' && show !== 'wish');
}
async function toggleWish(key) {
	const on = !D().wish.has(key);
	if (await act(() => Armario.wish(key, itemOf(key), on))) { if (show === 'wish') drawGrid(true); else markGrid(); drawInfo(); drawCollection(); }
}
async function use() {
	const p = target();
	const s = openSet(), whole = s && !setDiffers();   // igual ao conjunto: veste o conjunto, e o que mudar nele chega aqui
	if (!p || !await act(() => Armario.ask(`vestir ${p.cid} ${whole ? `conj ${s.id}` : `${cur.look.join(' ')} ${tail(pileOf(cur), cur.fx)}`}`))) return;
	saved = copy(cur); start = copy(cur);
	keepBase(p, editing);
	await afterWear().catch(() => {});
	toast(`${p.on === 2 ? 'Pronto. Todos já veem você assim.' : `Pronto. ${p.name} já aparece assim${p.on ? '' : ' quando entrar no jogo'}.`}${s && !whole ? ` O conjunto "${s.name}" não mudou.` : ''}`);
}
/** Conjunto num ou mais personagens; `cids` = lista. */
async function wearSet(id, cids, text) {
	if (cids.length && await act(() => Armario.ask(`vestir ${cids.join(',')} conj ${id}`), text)) await afterWear().catch(() => {});
}
/** Uniforme: quem pode usar passa a acompanhar o conjunto; os outros recebem só a aparência. */
async function dressAll(id) {
	const s = setById(id), all = members(), own = all.filter(p => usable(s, p.cid)).map(p => p.cid), rest = all.filter(p => !usable(s, p.cid)).map(p => p.cid);
	if (!s || !all.length) return;
	if (await act(async () => {
		if (own.length) await Armario.ask(`vestir ${own.join(',')} conj ${id}`);
		if (rest.length) await Armario.ask(`vestir ${rest.join(',')} ${s.look.join(' ')} ${tail(s.pile, s.fx)}`);
	}, `Todos com "${s.name}".${rest.length ? ' Quem não é dono do conjunto não acompanha as mudanças dele.' : ''}`)) await afterWear().catch(() => {});
}
async function setAuto(cids, p, text) {
	if (cids.length && await act(() => Armario.ask(`auto ${cids.join(',')} ${p.auto ? 1 : 0} ${p.city || 0} ${p.hunt || 0}`), text)) await afterWear().catch(() => {});
	else drawSets(), drawTeam();
}
// ---- o conjunto aberto na aba Vestir (#1306): `editing` é o do seletor; `start` é como o visual estava quando foi aberto (Desfazer volta para ele)
/** Conjunto com este nome e exatamente os mesmos donos: só ele é trocado. O de mesmo nome da conta, ou de outro personagem, não é tocado (#1721). */
const existing = (name, who) => D().sets.find(s => norm(s.name) === norm(name.trim()) && s.who.length === who.length && who.every(c => s.who.includes(c)));
const openSet = () => (editing ? D()?.sets.find(s => s.id === editing) : null);
/** O que está sendo provado é diferente do conjunto aberto? */
const setDiffers = () => { const s = openSet(); return !!s && !same(cur, model(s.look, s.pile, s.fx)); };
/** Conjunto deste personagem: o que ele usa ou, se mudou à mão depois, o último de onde partiu. */
function baseOf(p) {
	const real = id => (D()?.sets.some(s => s.id === id && usable(s, p.cid)) ? id : 0);
	return p ? real(p.set) || (!p.set && real(prefs.base?.[p.cid])) || 0 : 0;
}
function keepBase(p, id) { prefs.base = { ...prefs.base, [p.cid]: id }; if (!id) delete prefs.base[p.cid]; save(); }
/** Volta a mostrar o que o personagem usa. */
function showWorn() { const p = target(); saved = p ? model(p.look, p.pile, p.fx) : model(NONE); cur = copy(saved); start = copy(cur); layer = 0; editing = baseOf(p); loan = null; }
/** Vai abrir outro conjunto ou visual: pergunta antes de perder o que mudou no que está aberto. */
async function leaveSet() {
	const s = openSet();
	if (!s || !setDiffers() || same(cur, start) || await UiTheme.winConfirm(win, { title: `Descartar o que você mudou em "${s.name}"?`, text: 'As mudanças ainda não foram salvas no conjunto.', ok: 'Descartar' })) return true;
	drawLeft();
	return false;
}
/** Experimenta no personagem escolhido o visual de outro (#1721). Não abre o conjunto do outro: nada aqui muda o original. */
async function borrow(key) {
	const l = loans().find(x => x.key === key), p = target();
	if (!l || !await leaveSet()) return;
	loan = l; editing = 0; cur = model(l.look, l.pile, l.fx); start = copy(cur); layer = 0; tab = 'vestir';
	draw(true);
	toast(`Provando em ${p.name}. Só você vê.${l.lost ? ` ${l.lost === 1 ? '1 peça do equipamento ficou' : `${l.lost} peças do equipamento ficaram`} de fora: não está no Armário.` : ''}`, l.lost ? 'warn' : 'info');
}
/** Faz um conjunto igual, só do personagem escolhido. */
async function copyLoan(key) {
	const l = loans().find(x => x.key === key), p = target();
	if (!l) return;
	const used = new Set(D().sets.filter(s => usable(s, p.cid)).map(s => norm(s.name))), base = l.base.slice(0, 21).trim();
	let name = base;
	for (let i = 2; used.has(norm(name)); i++) name = `${base} ${i}`;
	if (!await act(() => Armario.ask(`salvar 0 ${enc(name)} ${l.look.join(' ')} ${tail(l.pile, l.fx, p.cid)}`), `"${name}" agora também é um conjunto de ${p.name}. O original não muda.`)) return;
	await Armario.load().catch(() => {});
	draw(true);
}
/** Salvar conjunto: se mais alguém usa, avisa quem muda junto. */
async function keepSet() {
	const s = openSet(), p = target();
	if (!s) return;
	const others = people.filter(x => x !== p && (x.set === s.id || (x.auto && (x.city === s.id || x.hunt === s.id)))).map(x => x.name);
	if (others.length && !await UiTheme.winConfirm(win, { title: `Mudar "${s.name}" para todos que usam?`, text: [`${others.join(', ')} ${others.length === 1 ? 'também usa este conjunto e muda' : 'também usam este conjunto e mudam'} junto.`, `Para mudar só ${p.name}, cancele e use Salvar como novo.`], ok: 'Mudar para todos' })) return;
	writeSet(s.id, s.name);
}
/** Escolher no seletor só prova; "Usar este visual" aplica. */
async function pickSet(id) {
	if (!await leaveSet()) return false;
	loan = null;
	const next = D()?.sets.find(x => x.id === id), p = target();
	editing = next ? id : 0;
	if (next) { cur = model(next.look, next.pile, next.fx); start = copy(cur); layer = 0; } else if (p && !p.set) keepBase(p, 0);
	draw(true);
	return true;
}
function drawSetRow() {
	const s = $('.am-setsel select'), sets = [...(D()?.sets || [])].sort((a, b) => collator.compare(a.name, b.name));
	const p = target(), group = (title, list) => (list.length ? `<optgroup label="${title}">${list.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</optgroup>` : '');
	const mineSets = sets.filter(x => p && usable(x, p.cid)), other = loans();
	const names = (list, f) => list.map(x => ({ id: x.id, name: f(x) }));
	const lent = other.length ? `<optgroup label="Experimentar de outros">${other.map(l => `<option value="${l.key}">${esc(l.id ? `${l.name} (${namesOfOwners(setById(l.id))})` : l.name)}</option>`).join('')}</optgroup>` : '';
	put(s, `<option value="0">Nenhum conjunto</option>${group('Deste personagem', names(mineSets.filter(x => x.who.length), x => (x.who.length > 1 ? `${x.name} · ${x.who.length} personagens` : x.name)))}${group('De toda a conta', names(mineSets.filter(x => !x.who.length), x => `${x.name} · da conta`))}${lent}`);
	if (editing && !mineSets.some(x => x.id === editing)) editing = 0;
	if (loan && !other.some(l => l.key === loan.key)) loan = null;
	s.value = loan ? loan.key : String(editing);
	s.disabled = !target();
	$('.am-changed').classList.toggle('on', setDiffers());
	$('.am-rename').disabled = !editing;
}
let renaming = 0;            // conjunto do quadro de nome e personagens: o aberto na aba Vestir ou o do cartão
let naming = 'new';          // para que o quadro está aberto: conjunto novo, ou nome e personagens do que está aberto
let scope = 'all';           // 'all' = toda a conta, 'some' = os marcados
const owners = new Set();    // cid marcado
const scopeLine = () => (scope === 'all' ? '0' : [...owners].join(','));
function saveNote() {
	const name = $('.am-name').value, old = existing(name, scope === 'all' ? [] : [...owners]), rename = naming === 'rename', taken = rename && old && old.id !== renaming, none = scope === 'some' && !owners.size;
	const id = rename ? renaming : old?.id, left = id && scope === 'some' ? people.filter(p => [p.set, p.city, p.hunt].includes(id) && !owners.has(p.cid)) : [];
	$$('[data-for]').forEach(b => b.classList.toggle('on', b.dataset.for === scope));
	$('.am-owners').classList.toggle('off', scope === 'all');
	$$('.am-owners input').forEach(i => { i.disabled = scope === 'all'; i.checked = owners.has(+i.value); });
	set($('.am-savenote'), taken ? `Já existe um conjunto "${old.name}" ${scope === 'all' ? 'da conta' : 'destes personagens'}. Escolha outro nome.` : none ? 'Marque pelo menos um personagem.'
		: left.length ? `${left.length === 1 ? `${left[0].name} usa e vai parar` : `${left.length} personagens usam e vão parar`} de acompanhar. A aparência não muda.`
			: rename ? 'As peças continuam como estão salvas.' : old ? `Já existe um conjunto "${old.name}": ele será trocado por este.` : `Cria um conjunto ${scope === 'all' ? 'que todos os personagens usam' : `só de ${owners.size > 2 ? `${owners.size} personagens` : [...owners].map(c => person(c)?.name).join(' e ')}`}. Dá para mudar depois.`);
	$('.am-save').disabled = !name.trim() || !!taken || none;
}
function openName(mode, id = editing) {
	naming = mode; renaming = id;
	set($('.am-savebox h3'), mode === 'rename' ? 'Nome e personagens do conjunto' : 'Salvar como conjunto novo');
	const s = mode === 'rename' ? setById(id) : null, p = target();
	scope = s && !s.who.length ? 'all' : 'some';   // novo nasce só do personagem que está sendo vestido (#1721)
	owners.clear();
	for (const c of s?.who.length ? s.who : [p?.cid]) if (person(c)) owners.add(c);
	put($('.am-owners'), people.map(x => `<label class="ui-check"><input type="checkbox" value="${x.cid}"><i></i><span>${esc(x.name)}</span><small>${esc(jobName(x.job))} ${x.lv}</small></label>`).join(''));
	$('.am-owners').scrollTop = 0;
	$('.am-name').value = s?.name || (loan ? loan.base.slice(0, 24) : '');
	$('.am-savebox').hidden = false;
	saveNote();
	$('.am-name').focus({ preventScroll: true });
}
/** Grava as peças de agora no conjunto `id` (0 = novo) e deixa ele aberto. `who`: '0' = da conta, 'cid,cid' = marcados, '' = como já era. */
async function writeSet(id, name, who = '') {
	let made = id;
	if (!await act(async () => { made = (await Armario.ask(`salvar ${id} ${enc(name)} ${cur.look.join(' ')} ${tail(pileOf(cur), cur.fx, who || setById(id)?.who.join(',') || '0')}`)).id; })) return;
	const p = target();
	// o personagem já aparece assim, mas tinha sido vestido à mão: passa a usar o conjunto, para a próxima mudança chegar nele
	if (p && p.set !== made && same(cur, saved) && (who === '' || who === '0' || owners.has(p.cid))) await Armario.ask(`vestir ${p.cid} conj ${made}`).catch(() => {});
	editing = made; loan = null;
	start = copy(cur);
	$('.am-savebox').hidden = true;
	await Armario.load().catch(() => {});
	await loadPeople().catch(() => {});
	editing = made;
	draw(true);
	const n = people.filter(x => x.set === made).length;
	toast(`Conjunto "${name}" salvo. ${n ? 'Quem está usando já mudou.' : 'Para vestir, clique em Usar este visual.'}`);
}
async function saveName() {
	const name = $('.am-name').value.trim(), s = setById(renaming);
	if (!name) return;
	if (naming === 'new') return writeSet(existing(name, scope === 'all' ? [] : [...owners])?.id || 0, name, scopeLine());
	if (!s || !await act(() => Armario.ask(`salvar ${s.id} ${enc(name)} ${s.look.join(' ')} ${tail(s.pile, s.fx, scopeLine())}`), `Conjunto "${name}": ${scope === 'all' ? 'vale para toda a conta' : owners.size === 1 ? `só de ${person([...owners][0])?.name}` : `de ${owners.size} personagens`}.`)) return;
	$('.am-savebox').hidden = true;
	await Armario.load().catch(() => {});
	await afterWear().catch(() => {});
}
async function delSet(id) {
	const s = setById(id);
	if (!s || !await UiTheme.winConfirm(win, { title: `Excluir "${s.name}"?`, text: 'Os visuais continuam no Armário, e quem está usando continua com a mesma aparência.', ok: 'Excluir', danger: true })) return;
	if (await act(() => Armario.ask(`excluir ${id}`), 'Conjunto excluído.')) { keysOf.get(id)?.set(null); if (editing === id) editing = 0; await Armario.load().catch(() => {}); await afterWear().catch(() => {}); }
}
function openOptions() {
	const d = D();
	$('.am-badge').checked = Armario.prefs.badge;
	$('.am-gm').hidden = !d?.gm;
	$('.am-autoreg').checked = !!d?.auto;
	$('.am-autoreg').disabled = !d?.on || (!!d.preco && !d.auto);
	$('.am-autonote').textContent = d?.preco ? 'Parado enquanto o registro custa zeny: ele nunca gasta sem perguntar' : 'Vale para a conta. Entra quando o item cai ou é identificado; o item continua seu';
	$('.am-enabled').checked = !!d?.on;
	$('.am-price').value = String(d?.preco || 0);
	$('.am-price').dispatchEvent(new Event('input', { bubbles: true }));
	$('.am-max').value = String(limit());
	drawUnseen();
	$('.am-optbox').hidden = false;
}
function drawUnseen() {
	const n = D()?.unseen.size || 0;
	set($('.am-newnote'), n ? `${fmt(n)} ${n === 1 ? 'visual ainda não clicado' : 'visuais ainda não clicados'}` : 'Você já clicou em todos');
	$('.am-seenall').disabled = !n;
}
async function saveOptions() {
	const d = D(), on = $('.am-enabled').checked, price = Number($('.am-price').value.replace(/\D/g, '')) || 0, max = Math.min(12, Number($('.am-max').value) || 0);
	const auto = $('.am-autoreg').checked;
	let got = [];
	Armario.setPref('badge', $('.am-badge').checked);
	const ok = await act(async () => {
		if (d?.gm && on !== d.on) await Armario.ask(`ligar ${on ? 1 : 0}`);
		if (d?.gm && price !== d.preco) await Armario.ask(`preco ${price}`);
		if (d?.gm && max !== d.camadas) await Armario.ask(`camadas ${max}`);
		if (d && auto !== d.auto) got = await Armario.setAuto(auto);
	});
	if (!ok) return;
	toast('Opções salvas.');
	$('.am-optbox').hidden = true;
	showGot(got);
	if (d?.gm || (d && auto !== d.auto)) refresh();
}

/** Escolhe a linha: a grade vai para o lugar dela e o próximo clique num visual troca ela. */
function pickRow(r) {
	const was = place, v = viewAt(r);
	layer = layer === r.u ? 0 : r.u;
	place = r.p;
	if (v) sel = keyOf(r.p, v);
	drawLayers();
	if (was === place) { markGrid(); drawInfo(); } else drawGrid();
}
function onClick(event) {
	const b = event.target.closest('button, [data-key], .am-layer');
	if (!b || b.disabled) return;
	const d = b.dataset, line = b.closest('.am-layer'), r = line && cur.rows.find(x => x.u === +line.dataset.layer);
	if (d.tab) goTab(d.tab);
	else if (d.act === 'vestir') goTab('vestir');
	else if (d.act === 'retry') { failed = ''; drawGrid(); refresh(); }
	else if (d.act === 'reg' || b.classList.contains('am-reg')) registerAll();
	else if (d.dir) { dir = +d.dir; markDir(); }
	else if (r && d.mv) moveRow(r, +d.mv);
	else if (r && d.hide !== undefined) hideRow(r);
	else if (r && d.off !== undefined) dropRow(r);
	else if (r) pickRow(r);
	else if (d.fxhide) hideFx(+d.fxhide);
	else if (d.fxoff) { const i = +d.fxoff; cur.fx[i] = empty(); cur.fxWas[i] = 0; changed(); drawInfo(); }
	else if (line?.dataset.fxrow) { const i = +line.dataset.fxrow; place = EFFECT + i; layer = 0; sel = fxKey(i) || sel; drawLayers(); drawGrid(); }
	else if (d.stack) { const [p, v] = d.stack.split('.').map(Number); sel = d.stack; Armario.markSeen([d.stack]); stack(p, v); markGrid(); drawInfo(); }
	else if (d.place) { place = +d.place; if (layerRow()?.p !== place) layer = 0; drawLayers(); drawGrid(); }
	else if (d.show) {
		show = d.show;
		if (show === 'new') {   // abre num lugar que tenha
			fresh.clear();
			const at = [...D()?.unseen || []].map(k => +k.split('.')[0]);
			if (at.length && !at.includes(place)) { place = Math.min(...at); if (layerRow()?.p !== place) layer = 0; drawLayers(); }
		}
		drawGrid();
	}
	else if (b.classList.contains('am-dir')) { prefs.dirs = { ...prefs.dirs, [prefs.order]: -wayUp() }; save(); drawGrid(); }
	else if (d.wish) toggleWish(d.wish);
	else if (d.one) registerOne(d.one);
	else if (d.bank) Banco.open({ look: d.bank });
	else if (d.way) { way = +d.way; show = 'miss'; query = ''; $('.am-search').value = ''; tab = 'vestir'; draw(); }
	else if (d.market) globalThis.__mercadoRapido?.openFor?.(+d.market);
	else if (d.try) { $('.am-gotbox').hidden = true; pick(d.try); draw(); }
	else if (d.key) { const [p, v] = d.key.split('.').map(Number); sel = d.key; Armario.markSeen([d.key]); if (isFx(p)) setFx(p, v); else { const fresh = !inPile(p, v); swap(p, v); if (fresh && withFx(d.key)) changed(); } drawInfo(); }
	else if (d.wear) { const s = setById(+d.wear), p = target(); if (s && p) wearSet(s.id, [p.cid], p.on === 2 ? `Usando "${s.name}".` : `${p.name}: "${s.name}".`); }
	else if (d.for) { scope = d.for; saveNote(); }
	else if (d.own) openName('rename', +d.own);
	else if (d.view) { setView = d.view; drawSets(); $('.am-sets').scrollTop = 0; }
	else if (d.loan) borrow(d.loan);
	else if (d.copy) copyLoan(d.copy);
	else if (d.edit) { const s = setById(+d.edit); if (s) { tab = 'vestir'; draw(true); pickSet(s.id).then(ok => { if (ok) toast(`Mude as peças de "${s.name}" e clique em Salvar conjunto.`, 'info'); }); } }
	else if (d.del) delSet(+d.del);
	else if (d.scope) { prefs.scope = d.scope; save(); drawTeam(); }
	else if (d.close !== undefined) b.closest('.ui-dialog').hidden = true;
	else if (b.classList.contains('am-use')) use();
	else if (b.classList.contains('am-undo')) { if (same(cur, start)) showWorn(); else { cur = copy(start); layer = 0; } drawLeft(); markGrid(); }
	else if (b.classList.contains('am-keep')) keepSet();
	else if (b.classList.contains('am-keepnew')) openName('new');
	else if (b.classList.contains('am-rename')) openName('rename');
	else if (b.classList.contains('am-save')) saveName();
	else if (b.classList.contains('am-opts')) openOptions();
	else if (b.classList.contains('am-optsave')) saveOptions();
	else if (b.classList.contains('am-seenall')) { Armario.markSeen(); drawUnseen(); markGrid(); }
	else if (b.classList.contains('am-help')) $('.am-helpbox').hidden = false;
	else if (b.classList.contains('am-close')) win.close();
	else if (b.classList.contains('am-dress')) dressAll(+$('.am-uniform').value);
	else if (b.classList.contains('am-copy')) { const p = me(), own = p && [p.city, p.hunt].map(setById).find(s => s && members().some(x => !usable(s, x.cid))); if (own) toast(`"${own.name}" não vale para todos os mostrados. Marque eles no botão dos donos, na aba Conjuntos.`, 'warn'); else if (p) setAuto(members().map(x => x.cid), { auto: true, city: p.city, hunt: p.hunt }, 'Todos trocam sozinhos como você.'); }
}
function onChange(event) {
	const n = event.target, p = target();
	if (n.closest('.am-who')) { who = +n.value; showWorn(); draw(); }
	else if (n.closest('.am-setsel')) { if (/^[sp]/.test(n.value)) borrow(n.value); else pickSet(+n.value); }
	else if (n.closest('.am-owners')) { if (n.checked) owners.add(+n.value); else owners.delete(+n.value); saveNote(); }
	else if (n.dataset.with) { const [q, v] = n.dataset.with.split('.').map(Number), i = q - EFFECT; cur.fx[i] = n.checked ? v : empty(); cur.fxWas[i] = 0; changed(); }
	else if (n.classList.contains('am-gear')) drawMe();
	else if (n.classList.contains('am-bare')) setBare(n.checked);
	else if (n.classList.contains('am-wayf')) { way = +n.value; drawGrid(); }
	else if (n.classList.contains('am-sort')) { prefs.order = n.value; save(); drawGrid(); }
	else if (n.classList.contains('am-only')) { prefs.only = n.checked; save(); drawGrid(true); }
	else if (n.classList.contains('am-wishon')) Armario.setPref('wish', n.checked);
	else if ((n.classList.contains('am-on') || n.dataset.auto) && p) setAuto([p.cid], { auto: $('.am-on').checked, city: +$('[data-auto="city"]').value, hunt: +$('[data-auto="hunt"]').value });
	else if (n.dataset.m) {
		const box = n.closest('.am-mem'), x = person(+box.dataset.cid), q = f => box.querySelector(`[data-m="${f}"]`);
		if (!x) return;
		if (n.dataset.m === 'set') { if (+n.value > 0) wearSet(+n.value, [x.cid], `${x.name}: "${setById(+n.value)?.name}".`); }
		else setAuto([x.cid], { auto: q('auto').checked, city: +q('city').value, hunt: +q('hunt').value });
	}
}

// ---------------------------------------------------------------- janela
win.setTransport = Armario.setTransport;
win.open = function () { keepOpen = true; if (!this.__active) this.append(); else this.focus?.(); refresh(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
/** "Provar" do menu do item e dos avisos: abre já com o visual no personagem. */
win.tryLook = function (key, id) {
	if (!key) return;
	if (this.__active && cat && D()?.on && people.length) { pick(key, id); draw(); this.focus?.(); return; }
	wanted = { key, id };
	this.open();
};
/** ExtensionBridge: "@@event armario mudou <cid>" (troca sozinha) e os avisos dos desejos. */
let later = null;
win.serverEvent = text => {
	Armario.serverEvent(text);
	if (!text.startsWith('mudou') || !win.__active) return;
	clearTimeout(later);
	later = setTimeout(() => { if (win.__active && !busy) loadPeople().then(() => draw(true)).catch(() => {}); }, 400);
};
win.init = function () {
	const r = this.getRoot();
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.am-title');
	r.addEventListener('click', onClick);
	r.addEventListener('change', onChange);
	r.addEventListener('keydown', event => {
		if (!event.target.matches('input, select') || event.key === 'Escape') return;
		event.stopPropagation();
		if (event.key === 'Enter' && event.target.classList.contains('am-name') && !$('.am-save').disabled) saveName();
	});
	let typing = null;
	$('.am-search').addEventListener('input', event => { query = event.target.value; clearTimeout(typing); typing = setTimeout(() => { if (win.__active) drawGrid(); }, 150); });
	$('.am-setsearch').addEventListener('input', event => { setQuery = event.target.value; drawSets(); });
	$('.am-name').addEventListener('input', saveNote);
	UiTheme.numMask($('.am-price'), { min: 0, max: 1000000000 });
	dragLayers();
	// girar arrastando
	const stage = $('.am-stage');
	let drag = null;
	stage.addEventListener('pointerdown', event => { { drag = { x: event.clientX, d: dir }; stage.setPointerCapture(event.pointerId); } });
	stage.addEventListener('pointermove', event => { if (drag) dir = ((drag.d - Math.round((event.clientX - drag.x) / 34)) % 8 + 8) % 8; if (drag) markDir(); });
	for (const end of ['pointerup', 'pointercancel']) stage.addEventListener(end, () => { drag = null; });
	// chapéus e capas animados se mexem com o mouse em cima
	const grid = $('.am-grid');
	let over = null;
	grid.addEventListener('mouseover', event => {
		const c = event.target.closest('.am-card');
		if (c === over) return;
		over = c; stopPlay?.(); stopPlay = c ? ItemVisual.thumbPlay(c.firstChild) : null;
	});
	grid.addEventListener('mouseleave', () => { over = null; stopPlay?.(); stopPlay = null; });
	resizer = WinResize.attach(win, { box: () => $('#ArmarioWindow'), prefs, min: { w: 1120, h: 680 }, onResize: fitStage });
	keyControl = mountHotkeyControl({ root: r, record: $('.am-key'), clear: $('.am-key-clear'), theme: 'dark', get: hotkey.key, set: hotkey.set });
};
function fitStage() {
	const stage = $('.am-stage'), canvas = $('.am-me');
	if (!stage?.clientWidth || (canvas.width === stage.clientWidth && canvas.height === stage.clientHeight)) return;
	canvas.width = stage.clientWidth; canvas.height = stage.clientHeight;
}
win.onAppend = function () { resizer?.apply(); draw(); fitStage(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (cancelDrag()) return false;
	const open = $$('.ui-dialog').find(d => !d.hidden);
	if (open) open.hidden = true; else this.close();
	return false;
};
win.onRemove = function () {
	stopPlay?.(); stopPlay = null;
	watcher?.disconnect();
	gotWatcher?.disconnect();
	fresh.clear();
	if (raf) cancelAnimationFrame(raf);
	raf = 0; hot = 0;
	cancelDrag();
	keyControl?.cancel?.();
	$$('.ui-dialog').forEach(d => { d.hidden = true; });
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; save();
};
/** Troca de personagem do grupo (#801): a coleção é a mesma; muda quem é "você". */
win.onTrocaPersonagem = function () { who = 0; cur = model(NONE); saved = model(NONE); start = model(NONE); layer = 0; editing = 0; loan = null; if (this.__active) refresh(); };

icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () { Armario.start(); if (keepOpen && !win.__active) win.append(); };
Armario.onChange(syncKeys);
Armario.onChange(why => { if (why === 'auto' && win.__active && people.length) draw(true); });   // registrado sozinho (#1386): marca na hora, sem mexer na lista
Banco.onChange(bankChanged);
Armario.onChange(() => {   // item editado no jogo: o visual pode ter mudado de lugar
	if (!cat || !Armario.visuals || Armario.visuals === cat) return;
	cat = Armario.visuals;
	names.clear();
	if (sel && !cat.has(sel) && !has(sel)) sel = null;
	if (!win.__active || !people.length) return;
	draw(true); drawGrid(true);
	loadPeople().then(() => { if (win.__active) draw(true); }).catch(() => {});   // sprite trocado (#1329): o que cada um usa seguiu o item, também quem está fora
	const now = epoch;   // o que a conta tem também é por lugar: lê de novo, com o de antes na tela até chegar
	Armario.owned().then(m => { if (now === epoch) { mine = m; drawGrid(true); drawFoot(); } }).catch(() => {});
});
window.addEventListener('ro-itemedit', () => {
	names.clear();   // nome editado: a busca
	bodies.clear();   // sprite trocado (#1329): os bonecos da janela carregam o arquivo novo; o de antes fica na tela até chegar
	if (win.__active && people.length) draw(true);
});
globalThis.__armarioWindow = win;
export const armarioIcon = UIManager.addComponent(icon);
const hotkey = Hotkeys.register({
	id: 'armario.open', label: 'Abrir o Armário de visuais', module: 'Armário', group: 'midgard', icon: armarioIcon,
	legacy: { prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});

export default UIManager.addComponent(win);
