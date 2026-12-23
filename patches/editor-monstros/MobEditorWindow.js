/**
 * UI/Components/MobEditor/MobEditorWindow.js — Editor de monstros no jogo, fase 1 (épico 66, #1046). Só GM 99.
 * Plano: ro-source/docs/editor-monstros/PLANO.md. Servidor: módulo Midgard `mobedit` (@mobedui, mobedit.hpp).
 *
 * - Lista de todos os monstros do servidor com filtros; abas dos abertos (DocTabs); Ficha (só leitura), Drops e Histórico.
 * - Atributos (#1047): MobAttrPane, no mesmo Salvar, Desfazer e Histórico dos drops; o rascunho de cada aba são dois textos, `draft` (drops) e `draftA`.
 * - Drops: o mesmo cadastro da aba Onde cai do Editor de itens. Salvar aqui avisa o outro (evento `ro-drops`) e vice-versa; mudança ainda não
 *   salva fica por cima do que o outro gravou (DropRate.rebase).
 * - Abrir de fora: `globalThis.__mobEditor.open(id, 'ficha' | 'drops' | 'hist')`; clique no monstro em Onde cai, cartão no Esc, atalho (sem tecla).
 * Instalado por scripts/mochila/editor_monstros.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import DocTabs from 'UI/Components/UiTheme/DocTabs.js';
import ScrollTop from 'UI/Components/UiTheme/ScrollTop.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import ItemEditLive from 'UI/Components/ItemEditor/ItemEditLive.js';
import DropRate from 'UI/Components/ItemEditor/DropRate.js';
import MobPicker, { lower } from 'UI/Components/ItemEditor/MobPicker.js';
import MobTooltip, { mapDisplay } from 'UI/Components/Tooltips/MobTooltip.js';
import { RACES, ELEMENTS } from 'UI/Components/CacadasWindow/CacadasShared.js';
import MobFichaPane from './MobFichaPane.js';
import MobDropsPane from './MobDropsPane.js';
import MobAttrPane from './MobAttrPane.js';

const prefs = Preferences.get('MobEditorWindow', { w: 0, h: 0, tab: 'drops', chip: 'all', sort: 'lv', desc: false, any: false, dropUnit: 'one', farm: 100, open: [], openAct: 0 }, 1.0);
const SIZE = { minW: 1040, minH: 640, defW: 1240, defH: 760 };
const STEP = 200;   // linhas da lista por vez; o resto entra ao rolar
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = n => Number(n).toLocaleString('pt-BR');
const opt = (list, all) => `<option value="">${all}</option>${list.map((t, i) => `<option value="${i}">${t}</option>`).join('')}`;

const CSS = `
:host{--ui-mod:#b0525a}
#MobEditorWindow{position:relative;width:${SIZE.defW}px;height:${SIZE.defH}px;max-width:calc(100vw - 10px);max-height:calc(100vh - 10px);display:flex;flex-direction:column}
.me-title{touch-action:none}
.me-title small{color:var(--ui-tx-3);font-weight:400;margin-left:6px}
#MobEditorWindow .ui-win-body{flex:1;min-height:0;padding:0;gap:0;display:flex;flex-direction:row;overflow:hidden}
.me-side{width:clamp(296px,25%,340px);flex:none;display:flex;flex-direction:column;border-right:1px solid var(--ui-line)}
.me-flt{padding:var(--ui-pad);display:flex;flex-direction:column;gap:6px;flex:none}
.me-flt .ui-search{width:100%}
.me-chips{display:flex;gap:4px}
.me-chips .ui-chip{padding-left:8px;padding-right:8px}
.me-chips .n{color:var(--ui-tx-3);display:inline-block;min-width:2ch;font-variant-numeric:tabular-nums}
.me-r{display:flex;gap:6px;align-items:center}
.me-r .ui-select{flex:1;min-width:0}.me-r .ui-select select{width:100%}
.me-r label{display:flex;gap:5px;align-items:center;color:var(--ui-tx-2);white-space:nowrap}
.me-r .lv{width:46px}
.me-tot{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.me-r .me-dir{flex:none;width:30px;padding:0}
.me-lw{flex:1;min-height:0;position:relative;display:flex}
.me-list{flex:1;min-width:0;min-height:0;overflow:auto;padding-bottom:40px}   /* folga: o botão do topo não cobre o fim da lista */
.me-li{position:relative;display:flex;align-items:center;gap:8px;height:48px;box-sizing:border-box;padding:2px 10px;cursor:pointer;border-bottom:1px solid var(--ui-line);content-visibility:auto;contain-intrinsic-size:auto 48px}
.me-li:hover{background:var(--ui-tile-h)}
.me-li.sel{background:var(--ui-sel);box-shadow:inset 3px 0 0 var(--ui-ac)}
.me-li canvas{width:40px;height:40px;flex:none}
.me-li .t{flex:1;min-width:0}
.me-li b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.me-li small{display:block;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.me-li .ui-tag{flex:none}
.me-li .ed{position:absolute;left:5px;top:6px;width:8px;height:8px;border-radius:50%;background:var(--ui-ac);visibility:hidden}
.me-li.chg .ed{visibility:visible}
.me-main{flex:1;min-width:0;display:flex;flex-direction:column}
.me-head{display:flex;align-items:center;gap:10px;height:64px;box-sizing:border-box;padding:6px var(--ui-pad);border-bottom:1px solid var(--ui-line);flex:none}
.me-head canvas{width:50px;height:50px;flex:none}
.me-head .who{flex:1;min-width:0}
.me-head h3{margin:0;display:flex;align-items:center;gap:8px;font-size:calc(var(--ui-fs) + 2px);min-width:0}
.me-head h3 span:first-child{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.me-head .ui-tag{flex:none}
.me-head .sub{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.me-tabs{margin:6px var(--ui-pad) 0;flex:none}
.me-tabs .c{display:inline-block;min-width:2ch;text-align:center}
.me-panes{flex:1;min-height:0;position:relative}
.pane{position:absolute;inset:0;display:flex;padding:var(--ui-pad);overflow:hidden}
.pane[hidden]{display:none}
.col{display:flex;flex-direction:column;gap:var(--ui-gap);min-width:0;min-height:0;flex:1}
.hint{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
.me-hist{flex:1;min-height:0;overflow:auto}
.me-hist td{vertical-align:top}
.me-hist .nw{white-space:nowrap}
.me-foot .st{flex:1;min-width:80px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.me-foot .ui-btn{min-width:100px}
.me-foot .me-reset{min-width:150px}.me-foot .me-save{min-width:130px}
.ui-dialog{z-index:110}
.ui-dialog[hidden]{display:none}
.ui-dialog .box{width:min(760px,90%);max-height:86%;display:flex;flex-direction:column;gap:8px;overflow:hidden}
.ui-dialog .box>:not(h3):not(p):not(.acts){margin:0 14px}
.ui-dialog .box>.acts{display:flex;flex-direction:row;align-items:center;flex-wrap:nowrap}
.ui-dialog .acts .grow{flex:1}
.ui-dialog .box.sm{width:min(480px,90%)}
.ui-dialog .box.wide{width:min(900px,94%);height:86%}
`;

const win = new GUIComponent('MobEditorWindow', CSS + MobPicker.CSS + DropRate.CSS + MobFichaPane.CSS + MobDropsPane.CSS + MobAttrPane.CSS);
win.render = () => `<div id="MobEditorWindow" class="ui-win ui-scope">
<div class="me-title ui-win-title"><span class="ui-title-text">Editor de monstros<small>só GM · muda na hora, sem reiniciar</small></span>
	<button class="ui-titlebtn me-help" title="Como funciona">?</button><button class="ui-titlebtn ui-x me-close" title="Fechar (Esc)">×</button></div>
<div class="ui-win-body">
	<div class="me-side"><div class="me-flt">
		<input class="me-q" data-ui-search placeholder="Nome ou ID"><input class="me-qm" data-ui-search placeholder="Mapa onde nasce (nome ou código)">
		<div class="me-chips"><button class="ui-chip" data-c="all">Todos</button><button class="ui-chip" data-c="ed" title="Monstros com drop ou atributo mudado">Mudados <span class="n">0</span></button><button class="ui-chip" data-c="1">Chefes</button><button class="ui-chip" data-c="2">MVPs</button></div>
		<div class="me-r"><span class="ui-select"><select class="me-race" title="Raça">${opt(RACES, 'Toda raça')}</select></span><span class="ui-select"><select class="me-ele" title="Elemento">${opt(ELEMENTS, 'Todo elemento')}</select></span></div>
		<div class="me-r"><label>Nível <input class="ui-input lv me-lo" inputmode="numeric" placeholder="de"> a <input class="ui-input lv me-hi" inputmode="numeric" placeholder="até"></label>
			<span class="ui-select"><select class="me-sort" title="Ordem da lista"><option value="lv">Por nível</option><option value="name">Por nome</option><option value="id">Por ID</option></select></span><button class="ui-iconbtn me-dir"></button></div>
		<div class="me-r"><span class="hint me-tot">&nbsp;</span><label class="ui-switch" title="Desligado: mostra também os de evento, invocados e de instância"><input type="checkbox" class="me-only"><i></i>Só quem nasce em mapa</label></div>
	</div><div class="me-lw"><div class="me-list"></div></div></div>
	<div class="me-main">
		<div class="me-open" title="Monstros abertos: clique troca; botão do meio ou Ctrl+W fecha; Ctrl+Tab passa"></div>
		<div class="me-head"><span class="me-pic"></span><div class="who"><h3><span class="me-name">Escolha um monstro na lista</span><span class="me-tag"></span></h3><div class="sub me-sub">&nbsp;</div></div>
			<button class="ui-btn me-best" disabled title="Abre o Bestiário neste monstro">Ver no Bestiário</button></div>
		<div class="ui-tabs me-tabs"><button data-p="ficha">Ficha</button><button data-p="attr">Atributos <span class="c me-an">0</span></button><button data-p="drops">Drops <span class="c me-dn">0</span></button><button data-p="hist">Histórico <span class="c me-hn">0</span></button></div>
		<div class="me-panes">${MobFichaPane.HTML}${MobAttrPane.HTML}${MobDropsPane.HTML}
			<div class="pane" data-p="hist" hidden><div class="col"><div class="hint">Cada salvamento guarda como era antes, de atributos e de drops, inclusive o que foi mudado neste monstro pela aba Onde cai do Editor de itens.</div>
				<div class="ui-panel me-hist"><table class="ui-table"><thead><tr><th>Quando</th><th>Quem</th><th>O que mudou</th><th></th></tr></thead><tbody class="me-hb"></tbody></table></div></div></div></div>
	</div>
</div>
<div class="ui-win-foot me-foot"><span class="st me-st">&nbsp;</span>
	<button class="ui-btn ghost me-undo" disabled title="Volta ao que era antes do último salvamento">Desfazer</button>
	<button class="ui-btn ghost danger me-reset" disabled title="Tira todas as mudanças: atributos e drops voltam a ser os do jogo (2 cliques)">Voltar ao original</button>
	<button class="ui-btn ghost me-discard" disabled title="Descarta o que não foi salvo">Descartar</button>
	<button class="ui-btn pri me-save" disabled>Salvar</button></div>
<div class="ui-dialog me-dlg" hidden><div class="box"></div></div>
</div>`;
win.needFocus = true;
win.keepOpen = false;

const $ = sel => win.getRoot()?.querySelector(sel);
const $$ = sel => [...(win.getRoot()?.querySelectorAll(sel) || [])];
const toast = (text, kind = 'ok') => UiTheme.winToast(win, text, kind);

// ---------------------------------------------------------------- servidor
let ask = null;
async function call(line, timeout = 10000) {
	if (!ask) throw new Error('Servidor indisponível.');
	const text = String(await ask('mobedui', line, timeout)), bar = text.indexOf('|'), body = bar < 0 ? '' : text.slice(bar + 1);
	if (text.slice(0, bar) !== 'ok') throw new Error(body || 'Resposta inesperada do servidor.');
	return body;
}

/** Campo de Treino (@treinoui): o teste do rascunho. */
async function training(line) {
	if (!ask) throw new Error('Servidor indisponível.');
	const text = String(await ask('treinoui', line, 15000));
	if (!text.startsWith('ok')) throw new Error(text.slice(text.indexOf('|') + 1) || 'O Campo de Treino não respondeu.');
}

// ---------------------------------------------------------------- estado
let cat = null;                 // Map id → monstro (MobPicker)
let edited = new Set();         // monstros com drop editado
let openTabs = [], act = null;  // { id, saved, draft, savedA, draftA, ficha, temp }; texto das edições de drops e de atributos (A)
let busy = false, docTabs = null, fichaPane = null, dropsPane = null, attrPane = null, resizer = null;
const nameOf = id => MobPicker.nameOf(id);
const dirty = t => !!t && (t.draft !== t.saved || t.draftA !== t.savedA);
const visible = tab => win.__active && prefs.tab === tab;

// ---------------------------------------------------------------- lista
let hits = [], shown = 0, timer = 0;
const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
const lineOf = m => `#${m.id} · nv ${m.lv} · ${RACES[m.race] || '?'} · ${ELEMENTS[m.ele] || '?'} ${m.eleLv}`;
const liHtml = m => `<div class="me-li${m.id === act?.id ? ' sel' : ''}${edited.has(m.id) ? ' chg' : ''}" data-id="${m.id}">${MobPicker.canvasHtml(m.id)}<div class="t"><b title="${esc(m.name)}">${esc(m.name)}</b><small>${lineOf(m)}</small></div>${MobPicker.tag(m)}<span class="ed" title="Mudado no editor"></span></div>`;
function more() {
	const part = hits.slice(shown, shown + STEP), box = $('.me-list');
	box.insertAdjacentHTML('beforeend', part.map(liHtml).join(''));
	shown += part.length;
	MobPicker.watch(box);
}
/** Botão do topo: ficam só as primeiras linhas; as outras voltam ao rolar. */
function trim() {
	const box = $('.me-list');
	box.replaceChildren(...[...box.children].slice(0, STEP));
	shown = Math.min(shown, STEP);
}
/** Seta da ordem: diz para que lado está; o clique inverte. */
function paintDir() {
	const b = $('.me-dir'), d = !!prefs.desc;
	b.textContent = d ? '↓' : '↑';
	b.title = `${{ lv: d ? 'Do maior nível para o menor' : 'Do menor nível para o maior', name: d ? 'De Z a A' : 'De A a Z', id: d ? 'Do maior ID para o menor' : 'Do menor ID para o maior' }[prefs.sort] || ''} (clique inverte)`;
}
function paintList() {
	const box = $('.me-list');
	if (!box || !cat) return;
	const q = lower($('.me-q').value.trim()), qm = lower($('.me-qm').value.trim()), byId = /^\d+$/.test(q), lo = Number($('.me-lo').value) || 0, hi = Number($('.me-hi').value) || Infinity;
	const race = $('.me-race').value, ele = $('.me-ele').value, only = !prefs.any, chip = prefs.chip, sort = prefs.sort, dir = prefs.desc ? -1 : 1;
	hits = [...cat.values()].filter(m => (chip === 'all' || (chip === 'ed' ? edited.has(m.id) : m.boss === Number(chip))) && m.lv >= lo && m.lv <= hi && (!race || m.race === +race) && (!ele || m.ele === +ele)
		&& (!only || m.maps.length || chip === 'ed') && (!q || (byId ? String(m.id).startsWith(q) : lower(m.name).includes(q) || lower(m.en).includes(q)))
		&& (!qm || m.maps.some(([x]) => x.includes(qm) || lower(mapDisplay(x)).includes(qm))))
		.sort((a, b) => (sort === 'name' ? collator.compare(a.name, b.name) : sort === 'id' ? a.id - b.id : a.lv - b.lv) * dir || a.id - b.id);
	shown = 0;
	box.replaceChildren();
	box.scrollTop = 0;
	if (hits.length) more();
	else box.innerHTML = `<div class="ui-empty">${chip === 'ed' && !edited.size ? 'Nenhum monstro mudado ainda.' : 'Nenhum monstro com esse filtro.'}</div>`;
	$('.me-tot').textContent = `${num(hits.length)} ${hits.length === 1 ? 'monstro' : 'monstros'}`;
	marks();
}
/** Contagem, bolinha de mudado e linha escolhida, sem refazer a lista. */
function marks() {
	$('.me-chips .n').textContent = String(edited.size);
	$$('.me-chips .ui-chip').forEach(b => b.classList.toggle('on', b.dataset.c === prefs.chip));
	for (const li of $$('.me-li')) { const id = Number(li.dataset.id); li.classList.toggle('sel', id === act?.id); li.classList.toggle('chg', edited.has(id)); }
}
async function loadEdited() {
	try { edited = new Set(JSON.parse(await call('lista')).d); if (win.__active) { if (prefs.chip === 'ed') paintList(); else marks(); } } catch { /* sem a lista: só o filtro Mudados fica vazio */ }
}

// ---------------------------------------------------------------- abas dos monstros abertos
function saveOpen() { prefs.open = openTabs.map(t => t.id); prefs.openAct = act?.id || 0; prefs.save?.(); }
function icon(id) {
	const c = document.createElement('canvas');
	c.width = c.height = 40;
	c.className = 'ic';
	c.dataset.id = id;
	return c;
}
function paintTabs() {
	docTabs?.set(openTabs.map(t => ({ key: t.id, label: nameOf(t.id), sub: `#${t.id}`, dirty: dirty(t), temp: t.temp, icon: icon(t.id),
		title: `${nameOf(t.id)} #${t.id}${t.temp ? '\nAba provisória: a próxima escolha na lista entra no lugar dela (clique duplo fixa)' : ''}` })), act?.id);
	MobPicker.watch($('.me-open'));
}
function select(id, { tab = '', keep = false } = {}) {
	id = Number(id);
	let t = openTabs.find(x => x.id === id);
	if (!t) {
		t = { id, saved: '', draft: '', savedA: '', draftA: '', ficha: null, temp: !keep };
		const reuse = keep ? -1 : openTabs.findIndex(x => x.temp && !dirty(x));
		if (reuse >= 0) openTabs[reuse] = t;
		else openTabs.splice(act ? openTabs.indexOf(act) + 1 : openTabs.length, 0, t);
	} else if (keep) t.temp = false;
	act = t;
	saveOpen();
	setTab(tab || prefs.tab);
	paintTabs();
	marks();
	return load(t);
}
/** Relê a ficha. Rascunho aberto fica por cima do que está no jogo agora. */
async function load(t) {
	try {
		const f = JSON.parse(await call(`get ${t.id}`));
		if (openTabs.includes(t)) take(t, f);
	} catch (error) { if (t === act) toast(error.message || String(error), 'bad'); }
}
function take(t, f, clean = false) {
	t.draft = clean || t.draft === t.saved ? f.dr : DropRate.rebase(t.saved, t.draft, f.dr);
	t.draftA = clean || t.draftA === t.savedA ? f.at : MobAttrPane.rebase(t.savedA, t.draftA, f.at);
	t.saved = f.dr;
	t.savedA = f.at;
	t.ficha = f;
	const on = !!(f.dr || f.at);
	if (edited.has(t.id) !== on) { if (on) edited.add(t.id); else edited.delete(t.id); marks(); }
	// a lista e o alto da ficha mostram nível, raça e elemento: acompanham a mudança
	if (MobPicker.update(t.id, { lv: f.lv, race: f.race, ele: f.ele, eleLv: f.elv, size: f.size })) for (const li of $$('.me-li')) if (Number(li.dataset.id) === t.id) li.querySelector('small').textContent = lineOf(cat.get(t.id));
	if (t === act) paint();
	docTabs?.mark(t.id, { dirty: dirty(t) });
}
async function closeTab(t) {
	if (!t) return;
	if (dirty(t) && !(await confirmDialog('Fechar sem salvar?', `As mudanças em ${esc(nameOf(t.id))} se perdem.`, 'Fechar'))) return;
	const i = openTabs.indexOf(t);
	if (i < 0) return;
	openTabs.splice(i, 1);
	if (t !== act) { paintTabs(); saveOpen(); return; }
	act = null;
	const next = openTabs[i] || openTabs[i - 1];
	if (next) { select(next.id, { keep: !next.temp }); return; }
	paintTabs();
	marks();
	paint();
	saveOpen();
}
function cycle(dir) { const k = act && docTabs?.next(act.id, dir); if (k) { const t = openTabs.find(x => x.id === Number(k)); select(t.id, { keep: !t.temp }); } }

// ---------------------------------------------------------------- ficha à direita
function paint() {
	const id = act?.id || 0, m = id ? MobPicker.mobOf(id) : null, pic = $('.me-pic');
	if (!pic) return;
	if (pic.dataset.id !== String(id)) { pic.dataset.id = id; pic.innerHTML = id ? MobPicker.canvasHtml(id) : '<canvas width="80" height="80"></canvas>'; MobPicker.watch(pic); }
	$('.me-name').textContent = id ? nameOf(id) : 'Escolha um monstro na lista';
	$('.me-tag').innerHTML = m ? MobPicker.tag(m) : '';
	$('.me-sub').textContent = m ? `${MobPicker.line(m)}${act.ficha ? ` · ${act.ficha.aegis}` : ''}` : '\u00a0';
	$('.me-best').disabled = !id;
	fichaPane?.paint();
	attrPane?.paint();
	dropsPane?.paint();
	if (prefs.tab === 'hist') loadHist();
	foot();
}
function foot() {
	const d = dirty(act), f = act?.ficha, n = act ? DropRate.parseEdits(act.saved).size + Object.keys(MobAttrPane.parse(act.savedA)).length : 0, reset = $('.me-reset');
	$('.me-dn').textContent = String(dropsPane?.count() || 0);
	$('.me-an').textContent = String(attrPane?.count() || 0);
	$('.me-hn').textContent = String(f?.dh || 0);
	$('.me-save').disabled = $('.me-discard').disabled = !d || busy;
	$('.me-undo').disabled = busy || !f?.dh;
	reset.disabled = busy || !(act?.saved || act?.savedA);
	if (reset.disabled) reset.classList.remove('armed');
	$('.me-st').textContent = !act ? '\u00a0' : busy ? 'Gravando…' : !f ? 'Lendo o servidor…' : d ? 'Mudanças não salvas' : n ? `${n} ${n === 1 ? 'mudança' : 'mudanças'} · igual ao que está no jogo` : 'Como no jogo';
	if (act?.temp && d) act.temp = false;
	if (act) docTabs?.mark(act.id, { dirty: d, temp: act.temp });
}
function setTab(tab) {
	prefs.tab = ['ficha', 'attr', 'drops', 'hist'].includes(tab) ? tab : 'drops';
	prefs.save?.();
	$$('.me-tabs > button').forEach(b => b.classList.toggle('on', b.dataset.p === prefs.tab));
	$$('.me-panes > .pane').forEach(p => (p.hidden = p.dataset.p !== prefs.tab));
	paint();
}

// ---------------------------------------------------------------- salvar, desfazer, histórico
/** `resort`: a lista volta à ordem de chance (depois de Desfazer, Voltar...); ao Salvar ela fica como está, sem pular. */
async function step(line, okText, resort = true) {
	if (busy || !act) return false;
	const t = act;
	busy = true;
	paint();
	try {
		const f = JSON.parse(await call(line, 15000));
		busy = false;
		if (resort) dropsPane.forget();
		take(t, f, true);
		if (okText) toast(okText, 'ok');
		return true;
	} catch (error) {
		toast(error.message || String(error), 'bad');
		return false;
	} finally {
		busy = false;
		paint();
	}
}
function save() {
	if (!dirty(act)) return false;
	const dr = act.draft !== act.saved, at = act.draftA !== act.savedA;
	return step(`set ${act.id}${dr ? ` dr=${act.draft}` : ''}${at ? ` at=${act.draftA}` : ''}`, at ? 'Salvo. Quem já está no mapa mudou na hora.' : 'Salvo. O monstro já dropa assim, sem reiniciar.', false);
}
async function loadHist() {
	const body = $('.me-hb'), t = act;
	if (!t) { body.replaceChildren(); return; }
	try {
		const got = JSON.parse(await call(`hist ${t.id}`)), ops = new Map();   // drops e atributos salvos juntos são uma linha só
		for (const [op, at, por, rows] of got.dr || []) ops.set(op, [op, at, por, rows.map(x => MobDropsPane.opText(x))]);
		for (const [op, at, por, x0, x1] of got.at || []) { const o = ops.get(op) || [op, at, por, []]; o[3] = [...MobAttrPane.histLines(x0, x1, t.ficha?.o || {}), ...o[3]]; ops.set(op, o); }
		const list = [...ops.values()].sort((a, b) => b[0] - a[0]);
		if (t !== act || prefs.tab !== 'hist') return;
		const who = s => { try { return decodeURIComponent(s); } catch { return s; } };
		body.innerHTML = list.map(([op, at, por, rows]) => `<tr><td class="nw">${esc(at)} UTC</td><td>${esc(who(por)) || '-'}</td><td>${rows.slice(0, 12).map(esc).join('<br>')}${rows.length > 12 ? `<div class="hint">e mais ${rows.length - 12}</div>` : ''}</td>
			<td class="r nw"><button class="ui-btn sm" data-op="${op}" title="Tudo volta ao que era antes deste salvamento">Voltar a antes disto</button></td></tr>`).join('') || '<tr><td colspan="4" class="ui-muted">Nenhuma mudança salva neste monstro.</td></tr>';
	} catch (error) { body.innerHTML = `<tr><td colspan="4" class="ui-muted">${esc(error.message || error)}</td></tr>`; }
}

// ---------------------------------------------------------------- diálogos
let dialogDone = null, dialogLeave = null;
function dialog(html, cls = '', leave = null) {
	const dlg = $('.me-dlg'), prev = dlg.querySelector('.box'), box = prev.cloneNode(false);   // caixa nova: sem os ouvintes do diálogo anterior
	prev.replaceWith(box);
	box.className = `box ${cls}`;
	box.innerHTML = html;
	UiTheme.searchAll?.(box);
	dialogLeave = leave;
	dlg.hidden = false;
	return box;
}
function closeDialog() {
	const dlg = $('.me-dlg');
	if (!dlg || dlg.hidden) return false;
	dlg.hidden = true;
	dialogLeave?.();
	dialogLeave = null;
	dlg.querySelector('.box').replaceChildren();
	dialogDone?.(false);
	dialogDone = null;
	return true;
}
function confirmDialog(title, text, ok) {
	return new Promise(resolve => {
		const box = dialog(`<h3>${title}</h3><p>${text}</p><div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn danger" data-a="ok">${ok}</button></div>`, 'sm');
		dialogDone = resolve;
		box.addEventListener('click', e => { const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return; dialogDone = null; closeDialog(); resolve(a === 'ok'); });
	});
}
const help = () => dialog(`<h3>Editor de monstros</h3>
	<p>Muda a força e o que cada monstro solta, <b>sem reiniciar</b> nada. Vale na hora para todos, até para os monstros que já estão no mapa. Nenhum arquivo do jogo é editado: dá sempre para voltar ao original.</p>
	<p><b>Atributos:</b> embaixo de cada número aparece o que ele faz com o <b>seu</b> personagem. Em <b>Desafio</b> você diz o que quer (durar 60 s, tirar 20% do seu HP) e a janela acha os números. <b>Testar no Campo de Treino</b> põe o monstro na sua frente sem salvar nada; lá não cai loot. Bestiário, Álbum e Arsenal contam sempre pelo monstro original.</p>
	<p><b>Chance:</b> é a que vale no jogo e não muda com as taxas do servidor. Equipamento cai no máximo 1 por abate, parte das vezes com afixos.</p>
	<p><b>Prêmio de MVP:</b> cada morte sorteia um prêmio, em ordem embaralhada. Em <b>Sorteios por morte</b> você escolhe mais de um para aquele MVP; o mesmo prêmio não sai duas vezes.</p>
	<p><b>A cada N abates:</b> quantos itens caem em média, quanto valem no NPC e o zeny que o próprio monstro dá. Escolha o N.</p>
	<p>É o mesmo cadastro da aba <b>Onde cai</b> do Editor de itens: o que você muda num aparece no outro. O Mercado Central não enxerga estas mudanças.</p>
	<div class="acts"><span class="grow"></span><button class="ui-btn" data-a="no">Fechar</button></div>`, 'sm').addEventListener('click', e => { if (e.target.closest('[data-a]')) closeDialog(); });

// ---------------------------------------------------------------- abrir, fechar, Esc
win.setTransport = fn => { ask = fn; };
/** MapEngine, a cada mapa pronto: o teleporte desmonta tudo; a janela volta se estava aberta. */
win.mapReady = function () { if (this.keepOpen && !this.__active && ItemEditLive.isGM()) this.append(); };
win.open = function (id, tab) {
	if (!ItemEditLive.isGM()) { NotifyCenter.aviso({ title: 'Editor de monstros', text: 'Só GM 99 usa o editor de monstros.' }); return; }
	this.keepOpen = true;
	if (!this.__active) this.append(); else this.focus?.();
	if (id) start.then(() => select(id, { tab, keep: true }));
	else if (act) load(act);   // os atributos do seu personagem podem ter mudado
};
win.close = function () { this.keepOpen = false; if (this.__active) this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!closeDialog()) this.close();
	return false;
};
win.onRemove = function () { fichaPane?.stop(); };
let start = Promise.resolve();   // a lista de monstros chegou (nomes e filtros)
win.onAppend = function () {
	resizer?.apply();
	setTab(prefs.tab);
	const box = $('.me-list');
	if (!cat) box.innerHTML = '<div class="me-li"><span class="ui-sk" style="flex:1;height:14px"></span></div>'.repeat(12);
	start = MobPicker.load((line, ms) => ItemEditLive.call(line, ms)).then(c => {
		cat = c.mobs;
		paintList();
		if (!openTabs.length) {
			for (const id of prefs.open || []) if (cat.has(Number(id))) openTabs.push({ id: Number(id), saved: '', draft: '', savedA: '', draftA: '', ficha: null, temp: false });
			act = openTabs.find(t => t.id === Number(prefs.openAct)) || openTabs[0] || null;
		}
		paintTabs();
		paint();
		if (act && !act.ficha) load(act);
	}).catch(error => { box.innerHTML = '<div class="ui-empty">Não consegui ler a lista de monstros.</div>'; toast(error.message || String(error), 'bad'); });
	loadEdited();
};
win.init = function () {
	this._host.style.left = `${Math.max(0, (window.innerWidth - SIZE.defW) / 2)}px`;
	this._host.style.top = '50px';
	this.draggable('.me-title');
	resizer = WinResize.attach(this, { box: () => $('#MobEditorWindow'), prefs, min: { w: SIZE.minW, h: SIZE.minH } });
	const ctx = { $, $$, prefs, toast, esc, call, dialog, closeDialog, nameOf, visible, root: () => win.getRoot(), busy: () => busy, sel: () => act?.id || 0, ficha: () => act?.ficha || null, draft: () => act?.draft || '',
		write: text => { if (act) { act.draft = text; foot(); } }, attrs: () => act?.draftA || '', writeAttrs: text => { if (act) { act.draftA = text; foot(); } }, training, mobs: () => [...(cat?.values() || [])], open: id => select(id, { keep: true }) };
	fichaPane = MobFichaPane.create(ctx);
	dropsPane = MobDropsPane.create(ctx);
	attrPane = MobAttrPane.create(ctx);
	docTabs = DocTabs.attach($('.me-open'), {
		empty: 'Nenhum monstro aberto: escolha um na lista.',
		onSelect: k => { const t = openTabs.find(x => x.id === Number(k)); select(t.id, { keep: !t.temp }); },
		onClose: k => closeTab(openTabs.find(x => x.id === Number(k))),
		onPin: k => { const t = openTabs.find(x => x.id === Number(k)); if (t?.temp) { t.temp = false; paintTabs(); } },
	});
	$('.me-close').addEventListener('click', () => this.close());
	$('.me-help').addEventListener('click', help);
	$('.me-tabs').addEventListener('click', e => { const b = e.target.closest('button[data-p]'); if (b) setTab(b.dataset.p); });
	$('.me-best').addEventListener('click', () => { if (act) UIManager.components.BestiarioWindow?.showMob?.(act.id); });
	const later = () => { clearTimeout(timer); timer = setTimeout(paintList, 150); };
	for (const c of ['.me-q', '.me-qm', '.me-lo', '.me-hi']) $(c).addEventListener('input', later);
	for (const c of ['.me-race', '.me-ele']) $(c).addEventListener('change', paintList);
	$('.me-sort').value = prefs.sort;
	$('.me-sort').addEventListener('change', e => { prefs.sort = e.target.value; prefs.save?.(); paintDir(); paintList(); });
	$('.me-dir').addEventListener('click', () => { prefs.desc = !prefs.desc; prefs.save?.(); paintDir(); paintList(); });
	paintDir();
	$('.me-only').checked = !prefs.any;
	$('.me-only').addEventListener('change', e => { prefs.any = !e.target.checked; prefs.save?.(); paintList(); });
	$('.me-chips').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) { prefs.chip = b.dataset.c; prefs.save?.(); paintList(); } });
	const list = $('.me-list');
	ScrollTop.attach(list, { onTop: trim });
	list.addEventListener('scroll', () => { if (shown < hits.length && list.scrollTop + list.clientHeight > list.scrollHeight - 400) more(); });
	list.addEventListener('click', e => { const li = e.target.closest('.me-li[data-id]'); if (li) select(Number(li.dataset.id)); });
	list.addEventListener('dblclick', e => { const li = e.target.closest('.me-li[data-id]'); if (li) select(Number(li.dataset.id), { keep: true }); });
	MobTooltip.delegate(list, '.me-li canvas', el => Number(el.dataset.id));
	$('.me-save').addEventListener('click', save);
	$('.me-discard').addEventListener('click', () => { if (act) { act.draft = act.saved; act.draftA = act.savedA; dropsPane.forget(); paint(); } });
	$('.me-undo').addEventListener('click', async () => {
		if (dirty(act) && !(await confirmDialog('Desfazer o último salvamento?', 'As mudanças que você ainda não salvou neste monstro se perdem.', 'Desfazer'))) return;
		step(`undo ${act.id}`, 'Voltou ao que era antes do último salvamento.');
	});
	$('.me-reset').addEventListener('click', e => {
		const b = e.currentTarget;
		if (!b.classList.contains('armed')) { b.classList.add('armed'); setTimeout(() => b.classList.remove('armed'), 3000); return; }
		b.classList.remove('armed');
		step(`reset ${act.id}`, 'O monstro voltou a ser o do jogo.');
	});
	$('.me-hb').addEventListener('click', async e => {
		const op = e.target.closest('[data-op]')?.dataset.op;
		if (!op || (dirty(act) && !(await confirmDialog('Voltar a esta versão?', 'As mudanças que você ainda não salvou neste monstro se perdem.', 'Voltar')))) return;
		step(`drestore ${act.id} ${op}`, 'Voltou. O que valia até agora ficou no histórico.');
	});
};

// Drops mudados pelo Editor de itens ou por outro GM: a aba à vista relê; as outras releem quando forem abertas (select chama load)
window.addEventListener('ro-drops', () => {
	if (!win.__active || busy) return;
	loadEdited();
	if (act) load(act);
});

// ---------------------------------------------------------------- atalhos (HotkeyHub) e cartão no Esc
const dlgOpen = () => !!$('.me-dlg') && !$('.me-dlg').hidden;
for (const [id, label, key, run] of [
	['mobedit.tabclose', 'Editor de monstros: fechar a aba do monstro', { code: 'KeyW', ctrl: true }, () => closeTab(act)],
	['mobedit.tabnext', 'Editor de monstros: próxima aba', { code: 'Tab', ctrl: true }, () => cycle(1)],
	['mobedit.tabprev', 'Editor de monstros: aba anterior', { code: 'Tab', ctrl: true, shift: true }, () => cycle(-1)],
]) Hotkeys.register({ id, label, module: 'Editor de monstros', group: 'itens', default: key, scope: 'window:MobEditorWindow', typing: true, priority: 10, run: () => { if (!dlgOpen()) run(); return true; } });
Hotkeys.register({ id: 'mobedit.open', label: 'Abrir o Editor de monstros (só GM)', module: 'Editor de monstros', group: 'itens', default: null, when: () => ItemEditLive.isGM(), run: () => { win.toggle(); return true; } });
(globalThis.__escTiles = globalThis.__escTiles || []).push(() => (ItemEditLive.isGM()
	? { id: 'mobedit', c: 'hunt', l: 'Editor de monstros', i: 'skull', kw: 'editor monstro mob drop mvp premio chance gm', note: 'Só GM', run: () => win.open() }
	: null));

globalThis.__mobEditor = { open: (id, tab) => win.open(id, tab) };
export default UIManager.addComponent(win);
