/**
 * UI/Components/MobEditor/MobEditorWindow.js — Editor de monstros no jogo, fase 1 (épico 66, #1046). Só GM 99.
 * Plano: ro-source/docs/editor-monstros/PLANO.md. Servidor: módulo Midgard `mobedit` (@mobedui, mobedit.hpp).
 *
 * - Lista de todos os monstros do servidor com filtros; abas dos abertos (DocTabs); Ficha (só leitura), Drops e Histórico.
 * - Novo monstro (#1048): NovoMonstro (copiar ou do zero), aba Onde nasce (MobWherePane) e Desativar. Aparência (#1049): MobVisualPane.
 *   Nome, desenho, tamanho e mapas são o terceiro texto do rascunho, `draftE` (MobExtra); arquivo ainda não enviado fica em `art`.
 * - Sons (#1224): MobSoundPane. Moram no desenho, então contam como mudança de desenho (`s` do `draftE`); o número da aba vem do arquivo (MobArt).
 * - Rascunho (#1216, DEC-53): o monstro novo nasce fora do jogo (`nv` 3). Criar monstro… (`publicar`) põe; Descartar rascunho apaga de vez.
 * - PonteMonstro (#1090): outro programa manda o desenho pelo launcher e o rascunho aparece aqui.
 * - Habilidades (MobSkillPane) e Chefe e fases (MobBossPane) (#1050, #1051): o quarto texto do rascunho, `draftL` (MobLuta).
 * - MobLive: nome e desenho valem para todo jogador, não só o GM; quem pede e recebe é esta janela, mesmo fechada.
 * - Atributos (#1047): MobAttrPane, no mesmo Salvar, Desfazer e Histórico dos drops; o rascunho de cada aba são dois textos, `draft` (drops) e `draftA`.
 * - Drops: o mesmo cadastro da aba Onde cai do Editor de itens. Salvar aqui avisa o outro (evento `ro-drops`) e vice-versa; mudança ainda não
 *   salva fica por cima do que o outro gravou (DropRate.rebase).
 * - Abrir de fora: `globalThis.__mobEditor.open(id, 'ficha' | 'drops' | 'hist')`; clique no monstro em Onde cai, cartão no Esc, atalho (sem tecla).
 * - Sprite Studio (#1357): `MobStudio` envia o desenho; o que volta para um monstro que está no jogo entra por `offer` na aba Aparência e só vale
 *   depois do Salvar.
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
import MobLook from 'DB/Monsters/MobLook.js';
import MobTooltip, { mapDisplay } from 'UI/Components/Tooltips/MobTooltip.js';
import { RACES, ELEMENTS } from 'UI/Components/CacadasWindow/CacadasShared.js';
import MobFichaPane from './MobFichaPane.js';
import MobDropsPane from './MobDropsPane.js';
import MobAttrPane from './MobAttrPane.js';
import MobVisualPane from './MobVisualPane.js';
import MobSoundPane from './MobSoundPane.js';
import MobArt from './MobArt.js';
import MobWherePane from './MobWherePane.js';
import MobSkillPane from './MobSkillPane.js';
import MobBossPane from './MobBossPane.js';
import MobLuta from './MobLuta.js';
import MobExtra, { PENDING } from './MobExtra.js';
import MobLive from './MobLive.js';
import MobStudio from './MobStudio.js';
import StudioSend from 'UI/Components/ItemEditor/StudioSend.js';
import NovoMonstro from './NovoMonstro.js';
import './PonteMonstro.js';

const prefs = Preferences.get('MobEditorWindow', { w: 0, h: 0, tab: 'drops', chip: 'all', sort: 'lv', desc: false, any: false, dropUnit: 'one', farm: 100, open: [], openAct: 0 }, 1.0);
const SIZE = { minW: 1180, minH: 640, defW: 1240, defH: 760 };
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
.me-chips{display:flex;gap:3px;justify-content:space-between}
.me-chips .ui-chip{padding-left:4px;padding-right:4px;font-size:calc(var(--ui-fs) - 1px)}

.me-new{display:flex;gap:6px}.me-new .me-make{flex:1}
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
.me-tag{display:flex;gap:4px;flex:none}
.me-head .sub{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.me-tabs{margin:6px var(--ui-pad) 0;flex:none}
.me-tabs .c{display:inline-block;min-width:2ch;text-align:center}
.me-tabs>button{padding-left:7px;padding-right:7px}   /* as nove abas cabem no tamanho mínimo com a letra 14 */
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
.me-head .me-off{min-width:148px}.me-head .me-pub{min-width:118px}.me-pub.none{visibility:hidden}
.me-sum{display:grid;grid-template-columns:auto 1fr;gap:4px 14px}.me-sum>span:nth-child(odd){color:var(--ui-tx-3)}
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

const win = new GUIComponent('MobEditorWindow', CSS + MobPicker.CSS + DropRate.CSS + MobFichaPane.CSS + MobDropsPane.CSS + MobAttrPane.CSS + MobVisualPane.CSS + MobSoundPane.CSS + MobWherePane.CSS + NovoMonstro.CSS + MobSkillPane.CSS + MobBossPane.CSS);
win.render = () => `<div id="MobEditorWindow" class="ui-win ui-scope">
<div class="me-title ui-win-title"><span class="ui-title-text">Editor de monstros<small>só GM · muda na hora, sem reiniciar</small></span>
	<button class="ui-titlebtn me-help" title="Como funciona">?</button><button class="ui-titlebtn ui-x me-close" title="Fechar (Esc)">×</button></div>
<div class="ui-win-body">
	<div class="me-side"><div class="me-flt">
		<div class="me-new"><button class="ui-btn me-make" title="Cria um monstro seu, copiando outro ou do zero. Começa como rascunho; nada vai para o jogo até Criar monstro…">+ Novo monstro…</button><button class="ui-btn ghost me-copy" disabled title="Novo monstro igual ao que está aberto">Copiar este…</button></div>
		<input class="me-q" data-ui-search placeholder="Nome ou ID"><input class="me-qm" data-ui-search placeholder="Mapa onde nasce (nome ou código)">
		<div class="me-chips"><button class="ui-chip" data-c="all">Todos</button><button class="ui-chip" data-c="ed" title="Monstros com alguma coisa mudada, e os criados">Mudados <span class="n">0</span></button><button class="ui-chip" data-c="new" title="Criados aqui e rascunhos">Criados</button><button class="ui-chip" data-c="1">Chefes</button><button class="ui-chip" data-c="2">MVPs</button></div>
		<div class="me-r"><span class="ui-select"><select class="me-race" title="Raça">${opt(RACES, 'Toda raça')}</select></span><span class="ui-select"><select class="me-ele" title="Elemento">${opt(ELEMENTS, 'Todo elemento')}</select></span></div>
		<div class="me-r"><label>Nível <input class="ui-input lv me-lo" inputmode="numeric" placeholder="de"> a <input class="ui-input lv me-hi" inputmode="numeric" placeholder="até"></label>
			<span class="ui-select"><select class="me-sort" title="Ordem da lista"><option value="lv">Por nível</option><option value="name">Por nome</option><option value="id">Por ID</option></select></span><button class="ui-iconbtn me-dir"></button></div>
		<div class="me-r"><span class="hint me-tot">&nbsp;</span><label class="ui-switch" title="Desligado: mostra também os de evento, invocados e de instância"><input type="checkbox" class="me-only"><i></i>Só quem nasce em mapa</label></div>
	</div><div class="me-lw"><div class="me-list"></div></div></div>
	<div class="me-main">
		<div class="me-open" title="Monstros abertos: clique troca; botão do meio ou Ctrl+W fecha; Ctrl+Tab passa"></div>
		<div class="me-head"><span class="me-pic"></span><div class="who"><h3><span class="me-name">Escolha um monstro na lista</span><span class="me-tag"></span></h3><div class="sub me-sub">&nbsp;</div></div>
			<button class="ui-btn pri me-pub none" title="Mostra o resumo e põe o monstro no jogo">Criar monstro…</button><button class="ui-btn me-off" disabled>Desativar</button><button class="ui-btn me-studio" disabled>${StudioSend.LABEL}</button><button class="ui-btn me-best" disabled title="Abre o Bestiário neste monstro">Ver no Bestiário</button></div>
		<div class="ui-tabs me-tabs"><button data-p="ficha">Ficha</button><button data-p="attr">Atributos <span class="c me-an">0</span></button><button data-p="visual">Aparência <span class="c me-vn">0</span></button><button data-p="sons">Sons <span class="c me-son">0</span></button><button data-p="skills">Habilidades <span class="c me-sn">0</span></button><button data-p="boss">Chefe e fases <span class="c me-bn">0</span></button><button data-p="drops">Drops <span class="c me-dn">0</span></button><button data-p="mapas">Onde nasce <span class="c me-wn">0</span></button><button data-p="hist">Histórico <span class="c me-hn">0</span></button></div>
		<div class="me-panes">${MobFichaPane.HTML}${MobAttrPane.HTML}${MobVisualPane.HTML}${MobSoundPane.HTML}${MobSkillPane.HTML}${MobBossPane.HTML}${MobDropsPane.HTML}${MobWherePane.HTML}
			<div class="pane" data-p="hist" hidden><div class="col"><div class="hint">Cada salvamento guarda como era antes, de tudo, inclusive o que foi mudado neste monstro pela aba Onde cai do Editor de itens.</div>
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
const toast = (text, kind = 'ok', action = null) => UiTheme.winToast(win, text, kind, 0, action);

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
let openTabs = [], act = null;  // { id, saved, draft, savedA, draftA, savedE, draftE, art, ficha, temp }; textos das edições: drops, atributos (A), aparência e mapas (E), luta (L)
let paneCtx = null;   // o que as abas recebem da janela
let busy = false, docTabs = null, fichaPane = null, dropsPane = null, attrPane = null, visualPane = null, soundPane = null, wherePane = null, skillPane = null, bossPane = null, resizer = null;
const nameOf = id => MobPicker.nameOf(id);
const DRAFT = MobPicker.DRAFT;
const dirty = t => !!t && (t.draft !== t.saved || t.draftA !== t.savedA || t.draftE !== t.savedE || t.draftL !== t.savedL);
const blankTab = (id, temp) => ({ id, saved: '', draft: '', savedA: '', draftA: '', savedE: '', draftE: '', savedL: '', draftL: '', art: null, ficha: null, temp });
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
/** `stay`: a lista é refeita no mesmo lugar da rolagem. */
function paintList(stay = false) {
	const box = $('.me-list');
	if (!box || !cat) return;
	const q = lower($('.me-q').value.trim()), qm = lower($('.me-qm').value.trim()), byId = /^\d+$/.test(q), lo = Number($('.me-lo').value) || 0, hi = Number($('.me-hi').value) || Infinity;
	const race = $('.me-race').value, ele = $('.me-ele').value, only = !prefs.any, chip = prefs.chip, sort = prefs.sort, dir = prefs.desc ? -1 : 1;
	hits = [...cat.values()].filter(m => (chip === 'all' || (chip === 'ed' ? edited.has(m.id) : chip === 'new' ? m.made : m.boss === Number(chip))) && m.lv >= lo && m.lv <= hi && (!race || m.race === +race) && (!ele || m.ele === +ele)
		&& (!only || m.maps.length || m.made || chip === 'ed') && (!q || (byId ? String(m.id).startsWith(q) : lower(m.name).includes(q) || lower(m.en).includes(q)))
		&& (!qm || m.maps.some(([x]) => x.includes(qm) || lower(mapDisplay(x)).includes(qm))))
		.sort((a, b) => (sort === 'name' ? collator.compare(a.name, b.name) : sort === 'id' ? a.id - b.id : a.lv - b.lv) * dir || a.id - b.id);
	const top = stay === true ? box.scrollTop : 0, need = top ? shown : 0;
	shown = 0;
	box.replaceChildren();
	if (hits.length) do more(); while (shown < Math.min(need, hits.length));
	else box.innerHTML = `<div class="ui-empty">${chip === 'ed' && !edited.size ? 'Nenhum monstro mudado ainda.' : chip === 'new' ? 'Nenhum monstro criado com esse filtro.' : 'Nenhum monstro com esse filtro.'}</div>`;
	box.scrollTop = top;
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
		t = blankTab(id, !keep);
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
	t.draftE = clean || t.draftE === t.savedE ? f.ex : MobExtra.rebase(t.savedE, t.draftE, f.ex);
	if (MobExtra.parse(t.draftE).s !== PENDING) t.art = null;
	t.saved = f.dr;
	t.savedA = f.at;
	t.savedE = f.ex;
	t.draftL = clean || t.draftL === t.savedL ? f.lu : MobLuta.rebase(t.savedL, t.draftL, f.lu);
	t.savedL = f.lu;
	t.ficha = f;
	const on = !!(f.dr || f.at || f.ex || f.lu);
	if (edited.has(t.id) !== on) { if (on) edited.add(t.id); else edited.delete(t.id); marks(); }
	// a lista e o alto da ficha mostram nível, raça e elemento: acompanham a mudança
	const m = cat?.get(t.id), was = m && `${m.made}|${m.name}`;
	if (m) { m.maps = [...f.maps].sort((a, b) => b[1] - a[1]); if (f.nv) { m.made = f.nv; m.name = m.en = MobExtra.parse(f.ex).n; } if (was !== `${m.made}|${m.name}`) { paintList(true); paintTabs(); } }
	if (MobPicker.update(t.id, { lv: f.lv, race: f.race, ele: f.ele, eleLv: f.elv, size: f.size, boss: f.ch })) for (const li of $$('.me-li')) if (Number(li.dataset.id) === t.id) li.querySelector('small').textContent = lineOf(cat.get(t.id));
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
/** Desenho que voltou do Studio para um monstro que está no jogo (#1357): espera a ficha dele abrir. id → desenho (MobArt). */
const incoming = new Map();
function offer(id, art) {
	incoming.set(Number(id), art);
	if (win.__active) paint();
}
/** Entra no rascunho da aba Aparência, por cima só do desenho; o resto que ainda não foi salvo fica. true = entrou (e a janela foi repintada). */
function takeIncoming() {
	const art = !busy && act?.ficha ? incoming.get(act.id) : null;
	if (!art) return false;
	incoming.delete(act.id);
	act.art = art;
	act.draftE = MobExtra.text({ ...MobExtra.parse(act.draftE), s: PENDING });
	setTab('visual');
	toast('Desenho novo do Studio: confira a prévia e Salve para valer.', 'ok');
	return true;
}
function paint() {
	if (takeIncoming()) return;
	const id = act?.id || 0, m = id ? MobPicker.mobOf(id) : null, pic = $('.me-pic');
	if (!pic) return;
	if (pic.dataset.id !== String(id)) { pic.dataset.id = id; pic.innerHTML = id ? MobPicker.canvasHtml(id) : '<canvas width="80" height="80"></canvas>'; MobPicker.watch(pic); }
	$('.me-name').textContent = id ? nameOf(id) : 'Escolha um monstro na lista';
	$('.me-tag').innerHTML = m ? MobPicker.tag(m) : '';
	$('.me-sub').textContent = m ? `${MobPicker.line(m)}${act.ficha ? ` · ${act.ficha.aegis}` : ''}` : '\u00a0';
	const nv = act?.ficha?.nv || 0, off = $('.me-off'), pub = $('.me-pub');
	pub.classList.toggle('none', nv !== DRAFT);
	pub.disabled = busy;
	$('.me-best').disabled = !id || !!m?.made;
	const studio = MobStudio.reason(id);
	$('.me-studio').disabled = !!studio;
	$('.me-studio').title = studio || 'Envia uma cópia do desenho ao Sprite Studio, para editar lá (vai o que está salvo). Ele volta para este mesmo monstro.';
	$('.me-copy').disabled = !id;
	off.disabled = busy || !nv;
	off.textContent = nv === DRAFT ? 'Descartar rascunho' : nv === 2 ? 'Reativar' : 'Desativar';
	off.title = nv === DRAFT ? 'Apaga este rascunho de vez, com tudo o que você mudou nele' : nv === 2 ? 'Volta a valer, com os mesmos mapas' : nv ? 'Some do jogo na hora, sem apagar nada: dá para reativar' : 'Só monstro criado aqui pode ser desativado';
	fichaPane?.paint();
	attrPane?.paint();
	visualPane?.paint();
	soundPane?.paint();
	skillPane?.paint();
	bossPane?.paint();
	dropsPane?.paint();
	wherePane?.paint();
	if (prefs.tab === 'hist') loadHist();
	foot();
}
function foot() {
	const d = dirty(act), f = act?.ficha, n = act ? DropRate.parseEdits(act.saved).size + Object.keys(MobAttrPane.parse(act.savedA)).length + MobExtra.changes('', act.savedE, ['s', 'z', 'e', 'c', 'w']) + (f ? MobLuta.counts(act.savedL, f.lu0).skills + MobLuta.counts(act.savedL, f.lu0).boss : 0) : 0, reset = $('.me-reset');
	$('.me-dn').textContent = String(dropsPane?.count() || 0);
	$('.me-an').textContent = String(attrPane?.count() || 0);
	$('.me-vn').textContent = String(act ? MobExtra.changes('', act.draftE, ['s', 'z', 'e']) : 0);
	$('.me-son').textContent = String(act && f ? MobArt.countSounds(paneCtx, foot) : 0);
	const luta = act && f ? MobLuta.counts(act.draftL, f.lu0) : { all: 0, boss: 0 };
	$('.me-sn').textContent = String(luta.all);
	$('.me-bn').textContent = String(luta.boss);
	$('.me-wn').textContent = String(f ? (f.nv ? MobExtra.parse(act.draftE).w.length : f.maps.length) : 0);
	$('.me-hn').textContent = String(f?.dh || 0);
	$('.me-save').disabled = $('.me-discard').disabled = !d || busy;
	const key = Hotkeys.label(saveKey.key());
	$('.me-save').textContent = f?.nv === DRAFT ? 'Salvar rascunho' : 'Salvar';
	$('.me-save').title = `${f?.nv === DRAFT ? 'Guarda o rascunho no servidor (ainda não vai para o jogo)' : 'Salva o monstro aberto'}${key ? ` (${key})` : ''}`;
	$('.me-undo').disabled = busy || !f?.dh;
	reset.disabled = busy || !(act?.saved || act?.savedA || act?.savedL || MobExtra.changes('', act?.savedE, ['s', 'z', 'e']));
	reset.title = f?.nv ? 'Tira todas as mudanças: fica igual ao monstro que serviu de modelo. O nome e os mapas ficam (2 cliques)' : 'Tira todas as mudanças: atributos, desenho e drops voltam a ser os do jogo (2 cliques)';
	if (reset.disabled) reset.classList.remove('armed');
	$('.me-st').textContent = !act ? '\u00a0' : busy ? 'Gravando…' : !f ? 'Lendo o servidor…' : d ? 'Mudanças não salvas' : f.nv === DRAFT ? 'Rascunho salvo · falta Criar monstro… para existir no jogo' : n ? `${n} ${n === 1 ? 'mudança' : 'mudanças'} · igual ao que está no jogo` : f.nv ? 'Igual ao modelo' : 'Como no jogo';
	if (act?.temp && d) act.temp = false;
	if (act) docTabs?.mark(act.id, { dirty: d, temp: act.temp });
}
function setTab(tab) {
	prefs.tab = ['ficha', 'attr', 'visual', 'sons', 'skills', 'boss', 'drops', 'mapas', 'hist'].includes(tab) ? tab : 'drops';
	prefs.save?.();
	if (prefs.tab !== 'sons') soundPane?.stop();
	$$('.me-tabs > button').forEach(b => b.classList.toggle('on', b.dataset.p === prefs.tab));
	$$('.me-panes > .pane').forEach(p => (p.hidden = p.dataset.p !== prefs.tab));
	paint();
}

// ---------------------------------------------------------------- salvar, desfazer, histórico
/** `resort`: a lista volta à ordem de chance (depois de Desfazer, Voltar...); ao Salvar ela fica como está, sem pular. */
async function step(line, okText, resort = true, clean = true) {
	if (busy || !act) return false;
	const t = act;
	busy = true;
	paint();
	try {
		const f = JSON.parse(await call(line, 15000));
		busy = false;
		if (resort) dropsPane.forget();
		take(t, f, clean);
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
async function save() {
	if (busy || !dirty(act)) return false;
	const t = act, dr = t.draft !== t.saved, at = t.draftA !== t.savedA, ex = t.draftE !== t.savedE, lu = t.draftL !== t.savedL;
	if (MobExtra.parse(t.draftE).s === PENDING) {   // o arquivo vai primeiro ao launcher: o servidor só guarda o nome dele
		busy = true;
		paint();
		try {
			const file = await MobVisualPane.upload(t.id, t.art);
			if (t.art.mute) toast(MobVisualPane.MUTE, 'warn');
			t.draftE = MobExtra.text({ ...MobExtra.parse(t.draftE), s: file });
			t.art = null;
		} catch (error) { toast(error.message || String(error), 'bad'); return false; } finally { busy = false; paint(); }
		if (t !== act) { toast(`O desenho de ${nameOf(t.id)} foi enviado, mas falta salvar: volte à aba dele.`, 'warn'); return false; }
	}
	return step(`set ${t.id}${dr ? ` dr=${t.draft}` : ''}${at ? ` at=${t.draftA}` : ''}${ex ? ` ex=${t.draftE}` : ''}${lu ? ` lu=${t.draftL}` : ''}`, t.ficha?.nv === DRAFT ? 'Rascunho salvo. Ele ainda não existe no jogo: falta clicar em Criar monstro…' : at || ex || lu ? 'Salvo. Quem já está no mapa mudou na hora.' : 'Salvo. O monstro já dropa assim, sem reiniciar.', false);
}
/** Rascunho → no jogo, com um resumo do que está salvo. */
async function publish() {
	const t = act;
	if (busy || t?.ficha?.nv !== DRAFT || (dirty(t) && !(await save())) || t !== act || t.ficha?.nv !== DRAFT) return;
	const f = t.ficha, x = MobExtra.parse(t.savedE), on = [...x.c].map(k => MobExtra.WHERE[k][0]).join(', ');
	const lines = [['Monstro', `<b>${esc(nameOf(t.id))}</b> #${t.id}`], ['Nível', num(f.lv)], ['HP', num(f.hp)], ['Tipo', ['Comum', 'Chefe', 'MVP'][f.ch]], ['Partiu de', f.nb ? `${esc(nameOf(f.nb))} #${f.nb}` : 'do zero'],
		['Onde nasce', x.w.map(([m, q]) => `${esc(mapDisplay(m))} (${num(q)})`).join(', ') || 'em nenhum mapa ainda: só quando você invocar'], ['Onde conta', on || 'em lugar nenhum ainda']];
	if (!(await confirmDialog('Criar monstro', `<span class="me-sum">${lines.map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join('')}</span><br>Passa a existir no jogo na hora, para todos. Continua editável aqui; depois de criado ele se desativa, não se apaga.`, 'Criar monstro', 'pri')) || t !== act) return;
	step(`publicar ${t.id}`, x.w.length ? 'Monstro criado. Ele já nasce nos mapas escolhidos.' : 'Monstro criado. Ele ainda não nasce em nenhum mapa: escolha em Onde nasce, ou invoque um.', false, false);
}
/** Apaga o rascunho de vez. */
async function discard(t) {
	if (busy || !(await confirmDialog('Descartar este rascunho?', `${esc(nameOf(t.id))} é apagado de vez, com tudo o que você mudou nele. Não dá para desfazer.`, 'Descartar rascunho'))) return;
	busy = true;
	paint();
	try {
		await call(`descartar ${t.id}`, 15000);
		busy = false;
		gone(t.id);
		MobLive.sync(true);
		toast('Rascunho apagado.', 'ok');
	} catch (error) { toast(error.message || String(error), 'bad'); } finally { busy = false; paint(); }
}
/** O rascunho não existe mais: sai da lista e a aba fecha sem perguntar. */
function gone(id) {
	cat?.delete(id);
	edited.delete(id);
	const t = openTabs.find(x => x.id === id);
	if (t) { Object.assign(t, { draft: t.saved, draftA: t.savedA, draftE: t.savedE, draftL: t.savedL, art: null }); closeTab(t); }
	paintList(true);
}
async function loadHist() {
	const body = $('.me-hb'), t = act;
	if (!t) { body.replaceChildren(); return; }
	try {
		const got = JSON.parse(await call(`hist ${t.id}`)), ops = new Map();   // drops e atributos salvos juntos são uma linha só
		for (const [op, at, por, rows] of got.dr || []) ops.set(op, [op, at, por, rows.map(x => MobDropsPane.opText(x))]);
		for (const [op, at, por, x0, x1] of got.at || []) { const o = ops.get(op) || [op, at, por, []]; o[3] = [...MobAttrPane.histLines(x0, x1, t.ficha?.o || {}), ...o[3]]; ops.set(op, o); }
		for (const [op, at, por, x0, x1] of got.ex || []) { const o = ops.get(op) || [op, at, por, []]; o[3] = [...MobExtra.histLines(x0, x1, nameOf, mapDisplay), ...o[3]]; ops.set(op, o); }
		for (const [op, at, por, x0, x1] of got.lu || []) { const o = ops.get(op) || [op, at, por, []]; o[3] = [...MobLuta.histLines(x0, x1, MobSkillPane.words, t.ficha?.lu0 || ''), ...o[3]]; ops.set(op, o); }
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
function confirmDialog(title, text, ok, kind = 'danger') {
	return new Promise(resolve => {
		const box = dialog(`<h3>${title}</h3><p>${text}</p><div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn ${kind}" data-a="ok">${ok}</button></div>`, 'sm');
		dialogDone = resolve;
		box.addEventListener('click', e => { const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return; dialogDone = null; closeDialog(); resolve(a === 'ok'); });
	});
}
const help = () => dialog(`<h3>Editor de monstros</h3>
	<p>Muda a força e o que cada monstro solta, <b>sem reiniciar</b> nada. Vale na hora para todos, até para os monstros que já estão no mapa. Nenhum arquivo do jogo é editado: dá sempre para voltar ao original.</p>
	<p><b>Atributos:</b> embaixo de cada número aparece o que ele faz com o <b>seu</b> personagem. Em <b>Desafio</b> você diz o que quer (durar 60 s, tirar 20% do seu HP) e a janela acha os números. <b>Testar no Campo de Treino</b> põe o monstro na sua frente sem salvar nada; lá não cai loot. Bestiário, Álbum e Arsenal contam sempre pelo monstro original.</p>
	<p><b>Novo monstro:</b> copia um que existe ou começa do zero. Nasce como <b>rascunho</b>: mude tudo e teste no Campo de Treino; <b>Criar monstro…</b> põe no jogo e <b>Descartar rascunho</b> apaga de vez. Depois de criado, ele só aparece quando você invoca ou escolhe um mapa em <b>Onde nasce</b>, e não conta para Bestiário, Álbum nem Caçadas até você ligar. <b>Desativar</b> tira ele do jogo sem apagar nada.</p>
	<p><b>Aparência:</b> desenho de outro monstro, arquivo seu (.spr e .act), cor e tamanho. O desenho original do jogo nunca é mexido.</p>
	<p><b>Sons:</b> o que toca em cada pose e em que quadro. Use os de outro monstro ou um arquivo seu. Eles moram no desenho: trocar o desenho traz os sons do novo.</p>
	<p><b>Habilidades:</b> cada linha é uma frase: quando, o quê, em quem e com que frequência. Clique numa para mudar à direita. As do jogo que você tira ficam no fim, para devolver.</p>
	<p><b>Chefe e fases:</b> o monstro criado pode virar chefe ou MVP. As fases mudam força, tamanho, efeitos, fala e capangas quando o HP chega na porcentagem escolhida, em qualquer monstro.</p>
	<p><b>Chance:</b> é a que vale no jogo e não muda com as taxas do servidor. Equipamento cai no máximo 1 por abate, parte das vezes com afixos.</p>
	<p><b>Prêmio de MVP:</b> cada morte sorteia um prêmio, em ordem embaralhada. Em <b>Sorteios por morte</b> você escolhe mais de um para aquele MVP; o mesmo prêmio não sai duas vezes.</p>
	<p><b>A cada N abates:</b> quantos itens caem em média, quanto valem no NPC e o zeny que o próprio monstro dá. Escolha o N.</p>
	<p>É o mesmo cadastro da aba <b>Onde cai</b> do Editor de itens: o que você muda num aparece no outro. O Mercado Central não enxerga estas mudanças.</p>
	<div class="acts"><span class="grow"></span><button class="ui-btn" data-a="no">Fechar</button></div>`, 'sm').addEventListener('click', e => { if (e.target.closest('[data-a]')) closeDialog(); });

// ---------------------------------------------------------------- abrir, fechar, Esc
win.setTransport = fn => { ask = fn; MobLive.setTransport(fn); };
/** `@@event mobvisual`: nome ou desenho de algum monstro mudou. */
win.serverEvent = () => MobLive.sync(true);
/** Rascunho novo, daqui ou da ponte: entra na lista. O client já conhece o nome (MobLive.sync). */
win.created = function (f, name) {
	MobPicker.add({ id: f.id, name, lv: f.lv, race: f.race, ele: f.ele, eleLv: f.elv, size: f.size, boss: f.ch, maps: [], made: f.nv });
	edited.add(f.id);
	if (this.__active) paintList(true);
};
/** `@@event mobfase`: um monstro por perto mudou de fase. */
win.phaseEvent = text => MobLive.phase(text);
/** MapEngine, a cada mapa pronto: o teleporte desmonta tudo; a janela volta se estava aberta. */
win.mapReady = function () { MobLive.sync(); if (this.keepOpen && !this.__active && ItemEditLive.isGM()) this.append(); };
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
win.onRemove = function () { fichaPane?.stop(); visualPane?.stop(); soundPane?.stop(); };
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
			for (const id of prefs.open || []) if (cat.has(Number(id))) openTabs.push(blankTab(Number(id), false));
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
	const ctx = paneCtx = { $, $$, prefs, toast, refresh: () => paint(), esc, call, dialog, closeDialog, nameOf, visible, root: () => win.getRoot(), busy: () => busy, sel: () => act?.id || 0, ficha: () => act?.ficha || null, draft: () => act?.draft || '',
		write: text => { if (act) { act.draft = text; foot(); } }, attrs: () => act?.draftA || '', writeAttrs: text => { if (act) { act.draftA = text; foot(); } }, training, step: (line, text) => step(line, text, false, false),
		extra: () => act?.draftE || '', writeExtra: text => { if (act) { act.draftE = text; foot(); } }, luta: () => act?.draftL || '', savedLuta: () => act?.savedL || '', writeLuta: text => { if (act) { act.draftL = text; foot(); } }, type: () => bossPane?.type() || 0,
		art: () => act?.art || null, setArt: art => { if (act) act.art = art; },
		 mobs: () => [...(cat?.values() || [])], open: id => select(id, { keep: true }) };
	fichaPane = MobFichaPane.create(ctx);
	dropsPane = MobDropsPane.create(ctx);
	attrPane = MobAttrPane.create(ctx);
	visualPane = MobVisualPane.create(ctx);
	soundPane = MobSoundPane.create(ctx);
	wherePane = MobWherePane.create(ctx);
	skillPane = MobSkillPane.create(ctx);
	bossPane = MobBossPane.create(ctx);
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
	const make = base => NovoMonstro.open(ctx, { base, done: async (f, name) => {
		await MobLive.sync(true);   // o client passa a conhecer o nome e o desenho
		win.created(f, name);
		select(f.id, { tab: 'attr', keep: true });
		toast(`Rascunho de ${name} aberto. Só entra no jogo em Criar monstro…`, 'ok');
	} });
	$('.me-make').addEventListener('click', () => { if (cat) make(0); });
	$('.me-copy').addEventListener('click', () => { if (!cat || !act) return; if (dirty(act)) toast('O que você ainda não salvou neste monstro não vai para a cópia.', 'warn'); make(act.id); });
	$('.me-off').addEventListener('click', async () => {
		const t = act, off = t?.ficha?.nv === 1;
		if (t?.ficha?.nv === DRAFT) { discard(t); return; }
		if (!t?.ficha?.nv || (off && !(await confirmDialog('Desativar este monstro?', `${esc(nameOf(t.id))} some de todos os mapas agora. Nada é apagado: dá para reativar quando quiser.`, 'Desativar')))) return;
		if (t !== act) return;
		step(`${off ? 'desativar' : 'reativar'} ${t.id}`, off ? 'Desativado: saiu do jogo.' : 'Reativado: voltou aos mapas dele.', false, false);
	});
	$('.me-pub').addEventListener('click', publish);
	$('.me-studio').addEventListener('click', () => { if (act) MobStudio.send(act.id, { toast }).then(paint); });
	const later = () => { clearTimeout(timer); timer = setTimeout(() => paintList(), 150); };
	for (const c of ['.me-q', '.me-qm', '.me-lo', '.me-hi']) $(c).addEventListener('input', later);
	for (const c of ['.me-race', '.me-ele']) $(c).addEventListener('change', () => paintList());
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
	$('.me-discard').addEventListener('click', () => { if (act) { act.draft = act.saved; act.draftA = act.savedA; act.draftE = act.savedE; act.draftL = act.savedL; act.art = null; dropsPane.forget(); paint(); } });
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

window.addEventListener('ro-mobvisual', e => {   // nome ou desenho novo: a lista e o alto da ficha acompanham
	if (!cat) return;
	for (const id of e.detail.ids) if (MobLook.isMade(id) && !MobLook.get(id) && openTabs.some(t => t.id === id)) { if (win.__active) gone(id); else { openTabs = openTabs.filter(t => t.id !== id); if (act?.id === id) act = openTabs[0] || null; } }
	if (!win.__active) return;
	paintList(true);
	paintTabs();
	if (act && e.detail.ids.includes(act.id)) { $('.me-pic').dataset.id = ''; fichaPane?.stop(); }
	paint();
});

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
// Ctrl+S (#1168): só com esta janela na frente
const saveKey = Hotkeys.register({
	id: 'mobedit.save', label: 'Editor de monstros: salvar o monstro aberto', module: 'Editor de monstros', group: 'itens', default: { code: 'KeyS', ctrl: true },
	scope: 'window:MobEditorWindow', typing: true, priority: 10,
	run: () => {
		if (dlgOpen() || busy) return true;
		const back = UiTheme.commitField(win.getRoot());
		if (!act || !dirty(act)) toast(act ? 'Nada mudou neste monstro.' : 'Abra um monstro primeiro.', 'warn');
		else save().finally(back);
		return true;
	},
});
Hotkeys.register({ id: 'mobedit.open', label: 'Abrir o Editor de monstros (só GM)', module: 'Editor de monstros', group: 'itens', default: null, when: () => ItemEditLive.isGM(), run: () => { win.toggle(); return true; } });
(globalThis.__escTiles = globalThis.__escTiles || []).push(() => (ItemEditLive.isGM()
	? { id: 'mobedit', c: 'hunt', l: 'Editor de monstros', i: 'skull', kw: 'editor monstro mob drop mvp premio chance gm criar novo sprite desenho', note: 'Só GM', run: () => win.open() }
	: null));

globalThis.__mobEditor = { open: (id, tab) => win.open(id, tab), created: (f, name) => win.created(f, name), offer,
	/** A ponte trocou o desenho de um rascunho: a aba dele relê. */
	changed: id => { const t = openTabs.find(x => x.id === Number(id)); if (t && win.__active) load(t); } };
export default UIManager.addComponent(win);
