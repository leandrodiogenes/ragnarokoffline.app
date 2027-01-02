/** Shared layout for the compiled module shortcuts at the top of the HUD. */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import { hotkeyLabel, mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import DragSort from 'UI/Components/UiTheme/DragSort.js';
import WidgetSize from 'UI/WidgetSize.js';
import WindowPlace from 'UI/WindowPlace.js';
import { setupShadowCursorEvents } from 'UI/GUI/MouseMode.js';
import Uso from 'UI/Components/HudButtonDock/HudUso.js';
import { FORMAS, ANIMS, LADOS, LIMITES, PADRAO as LISTA_PADRAO, FORMA_CSS, RADIAL_CSS, ONDA_CSS, LOSANGO, limpa as limpaLista, celula, lugar, leitura, ocupa, resultado, guarda, longe, curta, centra } from 'UI/Components/HudButtonDock/HudLista.js';
import { RINGS, GEO, HALF, usedRing, placeFull, slotXY, isOff, escala, vagasEm, aneis, apara, estica, createLayer } from 'UI/Components/HudButtonDock/HudRadial.js';

const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const STEP = 52;            // grade antiga (só para migrar preferências velhas)
// Opção A (#561): cada botão é um tile com o nome embaixo; tecla no canto de cima à esquerda, selo/estado à direita.
const TILE_W = 70, TILE_H = 68, GAP = 6, ROUND = 56, LAUNCH = 66;   // LAUNCH: o losango do botão Atalhos, no meio do lugar do tile
const MAX_GRID = 30;        // colunas ou linhas da grade (Esc → Atalhos da HUD)
const STEP_X = TILE_W + GAP, STEP_Y = TILE_H + GAP;
// Nome curto no tile (o nome completo, o "label" do register, fica na dica e na configuração).
const SHORT = {
	BotIcon: 'Auto Caça', SeloWindowIcon: 'Selos', MercadoIcon: 'Mercado', AffixWorkshopIcon: 'Afixos', CacadasIcon: 'Caçadas',
	BountyIcon: 'Bounty', AutoSellIcon: 'Auto Sell', AutoStoreIcon: 'Auto Store', WarehouseManagerIcon: 'Kafra',
	ObservatorioIcon: 'Observatório', ReciclagemIcon: 'Reciclagem', CartasIcon: 'Cartas', ForjaIcon: 'Forja',
	BestiarioIcon: 'Bestiário', LegadoIcon: 'Legado', ArsenalIcon: 'Arsenal', CompendioIcon: 'Compêndio',
	GuiaQuestsIcon: 'Guia', AlbumIcon: 'Álbum', BossniaIcon: 'Bossnia', AtlasIcon: 'Atlas', ViagemIcon: 'Viagem', TreinoIcon: 'Treino',
	AlquimiaIcon: 'Alquimia', CozinhaIcon: 'Cozinha', ArmarioIcon: 'Armário', TudoIcon: 'Tudo', DescansoIcon: 'Descanso', AmbienteIcon: 'Ambiente', DungeonIcon: 'Dungeons', AtalhosIcon: 'Atalhos', MenuEscIcon: 'Menu Esc', GuiaClasseIcon: 'Classe',
};
// Vence a CSS de cada ícone (que desenha o botão de 43 px): só tamanho e posição; cor e borda continuam do kit (.ui-hudbtn).
// --hud-k: tamanho escolhido na Sempre aberta (#1783). O zoom é no conteúdo, e o host tem a medida final: letra nítida e sem brigar com o UIScale.
// Fica na raiz do componente, a única parte que todo ícone tem: só alguns embrulham o botão num #NomeIcon, os outros são o botão direto.
// --hud-w/--hud-h: a medida do formato escolhido na Sempre aberta (#1784, HudLista.js); nos outros modos vale a do tile.
const TILE_CSS = `:host{width:calc(var(--hud-w,${TILE_W}px)*var(--hud-k,1))!important;height:calc(var(--hud-h,${TILE_H}px)*var(--hud-k,1))!important}
.ui-component-root{zoom:var(--hud-k,1);position:relative}
[id$="Icon"]{position:relative!important;width:var(--hud-w,${TILE_W}px)!important;height:var(--hud-h,${TILE_H}px)!important}
button.ui-hudbtn{width:var(--hud-w,${TILE_W}px)!important;height:var(--hud-h,${TILE_H}px)!important;padding:17px 3px 5px!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:flex-start!important;gap:4px!important;border-radius:min(9px, var(--ui-r-max, 99px))!important}
button.ui-hudbtn>svg,button.ui-hudbtn>img{width:26px!important;height:26px!important;flex:none;object-fit:contain}
button.ui-hudbtn>svg[data-c]{width:21px!important;height:21px!important;margin:2.5px 0}
.ui-hudglyph{height:26px;font-size:22px;line-height:26px;color:var(--ui-gold);flex:none}
.ui-hudname{display:block;width:100%;text-align:center;font:600 10.5px/1.15 var(--ui-font);color:var(--ui-tx);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
.ui-hudkey{left:3px!important;top:3px!important;font-size:9.5px!important;box-shadow:none!important}
[id$="Icon"]>small{top:4px!important;right:4px!important;bottom:auto!important;min-width:17px!important;height:17px!important;line-height:15px!important;padding:0 4px!important;box-shadow:0 0 0 2px var(--ui-title-bg)!important}
[id$="Icon"]>small:empty{display:none!important}
.ui-hudname.long{font-size:9.5px;letter-spacing:-.2px}
[id$="Icon"]>i{top:6px!important;right:6px!important;bottom:auto!important;width:9px!important;height:9px!important;border:0!important;box-shadow:0 0 0 2px var(--ui-title-bg)!important}
:host([data-hud-round]){scale:var(--hud-rk,1);width:${ROUND}px!important;height:${ROUND}px!important}
:host([data-hud-round]) [id$="Icon"]{width:${ROUND}px!important;height:${ROUND}px!important}
:host([data-hud-round]) button.ui-hudbtn{width:${ROUND}px!important;height:${ROUND}px!important;border-radius:50%!important;padding:0!important;justify-content:center!important}
:host([data-hud-round]) .ui-hudname{position:absolute;top:${ROUND + 3}px;left:50%;width:84px;transform:translateX(-50%);padding:1px 4px;border-radius:min(6px, var(--ui-r-max, 99px));background:color-mix(in srgb,var(--ui-title-bg) 88%,transparent)}
:host([data-hud-round]) .ui-hudkey{left:-6px!important;top:-6px!important}
:host([data-hud-round]) [id$="Icon"]>small{right:-5px!important;top:-5px!important}
:host([data-hud-round]) [id$="Icon"]>i{right:2px!important;top:2px!important}
:host([data-hud-round]) button.ui-hudbtn{transition:transform .2s cubic-bezier(.2,.9,.3,1.2),box-shadow .2s,border-color .15s,filter .15s}
:host([data-hud-hot]) button.ui-hudbtn{transform:scale(1.16);border-color:var(--ui-ac)!important;box-shadow:var(--ui-shadow),0 0 0 4px var(--ui-ac-soft)!important}
:host([data-hud-press]) button.ui-hudbtn{border-color:var(--ui-ac)!important;box-shadow:var(--ui-shadow-sm),0 0 0 9px var(--ui-ac-soft)!important;transition:box-shadow .6s linear,border-color .15s}
:host([data-hud-saved]) button.ui-hudbtn{animation:hud-saved .6s ease-out var(--hud-d,0ms) both}
@keyframes hud-saved{0%{box-shadow:var(--ui-shadow-sm),0 0 0 0 var(--ui-ok)}100%{box-shadow:var(--ui-shadow-sm),0 0 0 14px transparent}}
${FORMA_CSS}
${RADIAL_CSS(ROUND)}
${ONDA_CSS}`;

/** Põe o ícone no formato tile (uma vez por montagem da janela do ícone): estilo, nome curto e caractere embrulhado. */
function tile(entry, curto) {
	const root = entry.icon.getRoot?.();
	const button = root?.querySelector?.('button.ui-hudbtn');
	if (!button) return;
	UiTheme.widget(NOME, entry.icon._host, 'app');
	if (!root.querySelector('style[data-hud-tile]')) {
		const st = document.createElement('style');
		st.dataset.hudTile = '';
		st.textContent = TILE_CSS;
		root.appendChild(st);
	}
	if (!button.querySelector('svg, img, .ui-hudglyph')) {
		const glyph = document.createElement('span');
		glyph.className = 'ui-hudglyph';
		glyph.textContent = button.textContent.trim();
		button.replaceChildren(glyph);
	}
	let name = button.querySelector('.ui-hudname');
	if (!name) {
		name = document.createElement('span');
		name.className = 'ui-hudname';
		button.append(name);
	}
	const short = curto || SHORT[entry.id] || entry.short || entry.label;
	if (name.textContent !== short) name.textContent = short;
	name.classList.toggle('long', name.textContent.length > 10);
	// o losango e o nome que aparece com o mouse em cima (só nos formatos sem nome); ficam fora do <button>, que é recortado na forma
	if (!button.parentElement.querySelector(':scope > .lq')) button.parentElement.insertAdjacentHTML('beforeend', `${LOSANGO}<span class="ui-hudtag"><b></b><em></em></span>`);
	centra(button.querySelector(':scope > svg'));
	// o botão Atalhos não é atalho da lista: o clique nele abre/fecha (toggleList), não pode também fechar
	if (entry.icon !== launcher && !button.dataset.hudPick) {
		button.dataset.hudPick = '1';
		// escolher um atalho com a lista aberta fecha a lista (menos com "Fixar aberta")
		button.addEventListener('click', () => {
			if (full) setTimeout(() => closeFull(), 0);
			else if (mode() !== 'open' && expanded && !prefs.pinOpen) setTimeout(() => collapse(), 0);
			else if (mode() === 'open' && cfg().sozinha && !ehFixo(entry.id)) setTimeout(() => abreLista(false), 0);
		});
		wireRound(entry);
		// soma dos selos no botão Atalhos (o próprio botão fica de fora: ele grava a soma, observá-lo seria um laço infinito)
		new MutationObserver(() => launcherBadge()).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
	}
}
const defaultCorner = 'top-right';
const defaultProfile = corner => ({
	anchorX: corner === 'top-right' ? 195 : 16,
	anchorY: corner.startsWith('top') ? 17 : 16,
	columns: 6, rows: 2, flow: 'rows', order: []
});
// Keep version 1 and migrate its active corner, including the earlier right/top
// layout, so an update never discards a player's existing settings.
const prefs = Preferences.get('HudButtonDock', { right: 455, top: 17, columns: 6, rows: 2, flow: 'rows', order: [] }, 1.0);

if (!prefs.profiles) {
	const hadCorner = CORNERS.includes(prefs.corner);
	const selected = hadCorner ? prefs.corner : defaultCorner;
	const oldColumns = prefs.flow === 'columns'
		? Math.ceil(9 / number(prefs.rows, 2, 1, 12))
		: number(prefs.columns, 6, 1, 12);
	prefs.profiles = Object.fromEntries(CORNERS.map(corner => [corner, defaultProfile(corner)]));
	prefs.profiles[selected] = {
		anchorX: hadCorner ? number(prefs.anchorX, defaultProfile(selected).anchorX, 0, 2400)
			: number(prefs.right, 455, 0, 2400) - (oldColumns - 1) * STEP,
		anchorY: hadCorner ? number(prefs.anchorY, defaultProfile(selected).anchorY, 0, 1600)
			: number(prefs.top, 17, 0, 1600),
		columns: number(prefs.columns, 6, 1, 12),
		rows: number(prefs.rows, 2, 1, 12),
		flow: prefs.flow === 'columns' ? 'columns' : 'rows',
		order: Array.isArray(prefs.order) ? [...prefs.order] : []
	};
	prefs.corner = selected;
	prefs.save();
}
const entries = new Map();

// ---------- catálogo (#1767) ----------
// Tudo o que o Menu Esc abre pode virar botão da HUD. Módulo tem ícone próprio (register); o resto (janelas do jogo, ajustes, módulos sem ícone) é um
// "extra": existe só como linha do catálogo até o jogador o pôr numa vaga ou na lista; aí ganha um ícone de verdade, igual aos outros, e entra em `entries`.
// Extra guarda no lugar das vagas o id do catálogo ('nat:Inventory:TOGGLE', 'gfx'...). Módulo novo não precisa de nada além do register.
let catalog = null;
const CORES = { char: '--ui-info', item: '--ui-gold', hunt: '--ui-bad', social: '--ui-ok', event: '--ui-warn', cfg: '--ui-tx-2' };
const CURTO = { 'Grupo de personagens': 'Equipe', 'Contador de Loot': 'Loot', 'Filtro de Loot': 'Filtro', 'Avisos do Mercado': 'Avisos', 'Editor de itens': 'Ed. itens', 'Editor de monstros': 'Ed. monstros',
	'Editor de NPCs': 'Ed. NPCs', 'Monstros do mapa': 'Mobs do mapa', 'MVPs por abates no mapa': 'Abates', 'Presença diária': 'Presença', 'Guia de aventura': 'Aventura', 'Banco (zeny)': 'Banco zeny', 'Mapa-múndi': 'Mapa',
	'Atalhos de teclado': 'Teclado', 'Janelas na tela': 'Janelas', 'Configurações salvas': 'Cópias', 'Números de dano': 'Dano', 'Nomes dos personagens': 'Nomes', 'Barra de atalhos': 'Barra', 'Cartões de EXP': 'Cartões',
	'Céu e nuvens': 'Céu', 'Preço da Caixa': 'Preço Caixa', 'Notificações': 'Notificar', 'Menu Esc': 'Ajuste Esc' };
/** O Menu Esc entrega a função que monta a lista de tudo ({ id, c, l, i, tecla, run }). */
function setCatalog(fn) { catalog = fn; setTimeout(layout, 0); }
function lerCatalogo() { try { return catalog?.() || []; } catch (error) { console.error('[HudButtonDock] catálogo', error); return []; } }
/** As figuras do Menu Esc (traço, 24×24), por nome: vêm dele para não haver import em círculo. */
function setFiguras(f) { figuras = f; }
const moduloDe = it => (it.id.startsWith('hud:') ? it.id.slice(4) : null);
/** Os extras do catálogo, por id. */
const extras = (list = lerCatalogo()) => new Map(list.filter(it => !moduloDe(it) && it.run).map(it => [it.id, it]));
const figura = it => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${figuras[it.i] || figuras.layout || ''}</svg>`;
let figuras = {};
const usados = () => [...new Set([...(prefs.radial?.full || []), ...(prefs.radial?.quarter || []), ...prefs.listas.open.shown, ...prefs.listas.grid.shown])].filter(id => id && !entries.has(id));
/** Cria o ícone dos extras pedidos (os que já existem ficam). */
function materializa(ids, defs) {
	let novos = 0;
	for (const id of ids) {
		const it = !entries.has(id) && (defs ||= extras()).get(id);
		if (!it) continue;
		const nome = `Hud_${id.replace(/\W+/g, '_')}_Icon`;
		const icon = UIManager.components?.[nome] || UIManager.addComponent(Object.assign(new GUIComponent(nome, `:host{--ui-mod:var(${CORES[it.c] || '--ui-gold'});width:${TILE_W}px;height:${TILE_H}px}`), {
			render: () => `<div id="${nome}"><button class="ui-hudbtn">${figura(it)}</button></div>`,
			needFocus: false, escapeManaged: false, mouseMode: GUIComponent.MouseMode.STOP,
			init() {
				const button = this.getRoot().querySelector('button');
				button.title = it.l;
				button.addEventListener('mousedown', event => event.stopImmediatePropagation());
				button.addEventListener('click', () => { const agora = extras().get(id); if (agora) agora.run(); });
			},
		}));
		if (it.tecla) Object.defineProperty(icon, 'hotkeyText', { get: it.tecla, configurable: true });
		entries.set(id, { id, icon, label: it.l, short: CURTO[it.l], cat: it.c, rank: 1000 + entries.size, extra: true });
		novos++;
	}
	return novos;
}

const panels = [];   // abas extras da janela: { label, build }

function profile() { return prefs.profiles[prefs.corner]; }

function number(value, fallback, min, max) {
	const n = Number(value);
	return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

// ---------- uma lista de botões por tipo de menu (#1783) ----------
// A Sempre aberta e a grade têm cada uma a sua: { order: ids na ordem do jogador, hidden: módulos escondidos, shown: extras do catálogo à mostra }. Os
// dois radiais guardam vagas (prefs.radial) e só usam a lista da grade para montar o padrão. Antes era uma lista só: as duas começam iguais a ela.
if (!prefs.listas?.open || !prefs.listas?.grid) {
	const antes = () => ({ order: [...(Array.isArray(profile().order) ? profile().order : [])], hidden: [...(prefs.hidden || [])], shown: [...(prefs.shown || [])] });
	prefs.listas = { open: antes(), grid: antes(), ...prefs.listas };
	prefs.save();
}
for (const l of [prefs.listas.open, prefs.listas.grid]) for (const k of ['order', 'hidden', 'shown']) if (!Array.isArray(l[k])) l[k] = [];
/** De quem é a lista em uso agora: 'open' ou 'grid'. As funções abaixo recebem outra em `q` para mexer nela sem trocar de modo. */
const qual = () => (mode() === 'open' ? 'open' : 'grid');
const ehExtra = id => (entries.has(id) ? !!entries.get(id).extra : !/Icon$/.test(id));

// when(): módulo que só vale para alguns personagens (guia de classe, épico 46). Falso = sem botão e sem cartão no Esc.
// Extra do catálogo nasce fora da lista: aparece quando está em `shown`.
const isHidden = (id, q = qual()) => (ehExtra(id) ? !prefs.listas[q].shown.includes(id) : prefs.listas[q].hidden.includes(id) || entries.get(id)?.when?.() === false);
function setHidden(id, hidden, q = qual()) {
	const l = prefs.listas[q], k = ehExtra(id) ? 'shown' : 'hidden', dentro = k === 'shown' ? !hidden : hidden;
	const ordem = visiveis(q);
	l[k] = l[k].filter(other => other !== id);
	if (dentro) l[k].push(id);
	if (!hidden) l.order = [...ordem.filter(x => x !== id), id];   // o que volta entra no fim
	if (q === 'open' && l.cel) delete l.cel[id];   // e, na lista com lugares guardados, na primeira vaga
	prefs.save();
	tentou = 0;
	layout();
}
/** Ids à mostra na lista `q`, na ordem. */
const visiveis = (q = qual()) => ordered(true, q).filter(e => !isHidden(e.id, q)).map(e => e.id);
/** Guarda a ordem nova dos que estão à mostra. */
function ordena(q, ids) { prefs.listas[q].order = [...ids]; prefs.save(); layout(); }

/** Os módulos, na ordem do jogador; `tudo` inclui os extras do catálogo que já têm ícone. Quem é de fora só recebe os módulos (o Menu Esc é que junta o resto). */
function ordered(tudo = false, q = qual()) {
	const saved = prefs.listas[q].order;
	return [...entries.values()].filter(e => (tudo || !e.extra) && (!e.when || e.when())).sort((a, b) => {
		const ai = saved.indexOf(a.id), bi = saved.indexOf(b.id);
		if (ai !== -1 && bi !== -1) return ai - bi;
		if (ai !== -1) return -1;
		if (bi !== -1) return 1;
		return a.rank - b.rank;
	});
}

// ---------- a Sempre aberta (#1784): formato, fixos e abrir/recolher. A conta mora no HudLista.js ----------
// Formato, animação e se está aberta: uma configuração por tela. Os botões, a ordem e os fixos (`prefs.listas.open.fixos`) são da conta, iguais em todas.
if (!prefs.lista) prefs.lista = { telas: {}, ultima: null };
const telaDe = () => WindowPlace.currentScreen() || 'geral';
const cfg = () => limpaLista({ ...LISTA_PADRAO, ...(prefs.lista.telas[telaDe()] || prefs.lista.ultima) });
function configura(novo) {
	const c = limpaLista({ ...cfg(), ...novo });
	prefs.lista.telas[telaDe()] = prefs.lista.ultima = c;
	prefs.save();
	layout();
}
const FIXOS = ['BotIcon', 'CacadasIcon', 'MercadoIcon', 'WarehouseManagerIcon', 'AtlasIcon', 'ViagemIcon'];
if (!Array.isArray(prefs.listas.open.fixos)) prefs.listas.open.fixos = [...FIXOS];
const ehFixo = id => prefs.listas.open.fixos.includes(id);
/** Onde um botão está na Sempre aberta: 'fora', 'recolhe' ou 'sempre'. */
const onde = id => (isHidden(id, 'open') ? 'fora' : ehFixo(id) ? 'sempre' : 'recolhe');
/** Muda isso. Fixo novo entra na ponta longe do Menu: os outros fixos continuam onde estão. */
function vai(id, para) {
	const l = prefs.listas.open;
	l.fixos = l.fixos.filter(x => x !== id);
	if (para === 'sempre') { if (longe(cfg().lado, prefs.corner.endsWith('right'), prefs.corner.startsWith('bottom')) === 0) l.fixos.unshift(id); else l.fixos.push(id); }
	if ((para === 'fora') !== isHidden(id, 'open')) setHidden(id, para === 'fora', 'open'); else { prefs.save(); layout(); }
}
/** Os botões à mostra na Sempre aberta, nos dois grupos dela. Sem recolher, todos são do segundo. */
function grupos() {
	const c = cfg(), vis = visiveis('open').filter(id => id !== doCanto(c)), fixos = c.recolhe ? prefs.listas.open.fixos.filter(id => vis.includes(id)) : [];
	const g = { fixos, resto: vis.filter(id => !fixos.includes(id)) };
	if (prefs.listas.open.cel) { const em = onde2(), ler = leitura(prefs.corner.endsWith('right'), prefs.corner.startsWith('bottom')).colunas; for (const l of Object.values(g)) l.sort((a, b) => (em[a] && em[b] ? ler(em[a], em[b]) : 0)); }
	return g;
}
/** A célula em que cada um está agora. */
function onde2() { const g = conta(), out = {}; g.ids.forEach((id, i) => { if (id) out[id] = celula(g.c.lado, g.p, i); }); return out; }
function guardaGrupos({ fixos, resto }) {
	const l = prefs.listas.open;
	if (l.cel) {   // com lugares guardados, muda quem está em cada lugar; os lugares e os vãos ficam
		const em = onde2(), ler = leitura(prefs.corner.endsWith('right'), prefs.corner.startsWith('bottom')).colunas;
		for (const ids of [fixos, resto]) { const cs = ids.map(id => em[id]).filter(Boolean).sort(ler); ids.forEach((id, i) => { if (cs[i]) l.cel[id] = cs[i]; }); }
	}
	if (cfg().recolhe) l.fixos = [...fixos, ...l.fixos.filter(id => !fixos.includes(id) && !resto.includes(id))];   // fixo que hoje não aparece (de outro personagem) continua fixo
	ordena('open', [...resto, ...fixos]);
}
/** Quem fica no canto: o botão que recolhe, ou o Menu Esc quando a lista não recolhe (se ele estiver na lista). */
const doCanto = c => (c.recolhe ? 'AtalhosIcon' : isHidden('MenuEscIcon', 'open') ? null : 'MenuEscIcon');
/** Tudo o que se precisa para desenhar a lista: configuração, formato, quem está em cada lugar e a conta de posição (px na tela, do canto). */
function conta(ids = null, auto = false) {
	const c = cfg(), forma = FORMAS[c.forma], k = tamanho(), active = profile(), corner = prefs.corner, dir = corner.endsWith('right'), baixo = corner.startsWith('bottom'), canto = doCanto(c);
	ids = (ids || visiveis('open')).filter(id => id !== canto && entries.get(id)?.icon._host);
	const l = prefs.listas.open, cel = auto ? null : l.cel || null, n = ids.length + (canto ? 1 : 0), linhas = active.flow === 'columns' ? number(active.rows, 2, 1, MAX_GRID) : 0, colunas = linhas ? 0 : number(active.columns, 6, 1, MAX_GRID);
	const p = Math.max(1, c.lado === 'linha' ? colunas || Math.ceil(n / linhas) : linhas || Math.ceil(n / colunas));
	const x = number(active.anchorX, defaultProfile(corner).anchorX, 0, 2400), y = number(active.anchorY, defaultProfile(corner).anchorY, 0, 1600);
	const em = i => lugar(forma, c.folga, celula(c.lado, p, i)).map((v, e) => v * k + (e ? y : x));
	const fixos = c.recolhe ? prefs.listas.open.fixos : [];
	const em1 = ocupa({ lado: c.lado, p, dir, baixo, canto, fixos, ids, cel, outra: l.outra || 0 });
	// total = botões; n = lugares, com os vãos; outra = fileiras (ou colunas) que há ou que o jogador quer
	return { c, forma, k, p, canto, dir, baixo, corner, em, total: n, n: em1.length, outra: Math.max(Math.ceil(em1.length / p), l.outra || 0), livre: !!cel, fixos, ids: em1, w: forma.w * k, h: forma.h * k };
}
/** O retângulo da lista inteira, aberta ou não: { w, h, x, y } a partir do canto. */
function caixa(g) {
	let w = 0, h = 0, x = Infinity, y = Infinity;
	for (let i = 0; i < g.n; i++) { if (!g.ids[i]) continue; const [a, b] = g.em(i); w = Math.max(w, a + g.w); h = Math.max(h, b + g.h); x = Math.min(x, a); y = Math.min(y, b); }
	return { x, y, w: w - x, h: h - y };
}
let animaAte = 0;   // até quando vale a animação do último clique; fora dele, arrumar a lista não anima nada
const recolhida = () => mode() === 'open' && cfg().recolhe && !cfg().aberta;
/** Abre ou recolhe a Sempre aberta, com a animação escolhida. */
function abreLista(sim) {
	const c = cfg();
	if (mode() !== 'open' || !c.recolhe || editing || c.aberta === sim) return;
	animaAte = performance.now() + c.vel + 80;
	configura({ aberta: sim });
}
/** Fixa quantos cabem na fileira (ou na coluna) do Menu, para incluir ou tirar botões não mudar a largura da lista. */
function firma() {
	const g = conta(), chave = g.c.lado === 'linha' ? 'columns' : 'rows';
	if (profile().flow === (chave === 'columns' ? 'rows' : 'columns') && profile()[chave] === g.p) return;
	Object.assign(profile(), { [chave]: Math.min(MAX_GRID, g.p), flow: chave === 'columns' ? 'rows' : 'columns' });
	prefs.save();
}

/** Quantas colunas ou linhas ('columns' | 'rows') a Sempre aberta tem. */
const dimensao = chave => { const g = conta(); return (chave === 'columns') === (g.c.lado === 'linha') ? g.p : g.outra; };
/**
 * Muda uma delas. A do lado do Menu manda na conta; a outra sai dela: pedir 4 linhas sem lugares guardados reparte os botões em 4; com lugares guardados, só abre
 * (ou tira) fileiras, e ninguém que caiba sai do lugar.
 */
function poeDimensao(chave, n) {
	const g = conta(), l = prefs.listas.open, minha = g.c.lado === 'linha' ? 'columns' : 'rows', flow = minha === 'columns' ? 'rows' : 'columns';
	n = number(n, g.p, 1, MAX_GRID);
	if (chave === minha) { if (!g.livre) l.outra = 0; update({ [minha]: n, flow }); return; }
	l.outra = n;
	update({ [minha]: !g.livre || n * g.p < g.total ? Math.min(MAX_GRID, Math.ceil(g.total / n)) : g.p, flow });
}

function shape(count) {
	if (mode() === 'open') { const g = conta(), a = Math.ceil(g.n / g.p); return g.c.lado === 'linha' ? { columns: g.p, rows: a } : { rows: g.p, columns: a }; }
	const active = profile();
	if (active.flow === 'columns') {
		const rows = number(active.rows, 2, 1, MAX_GRID);
		return { rows, columns: Math.ceil(count / rows) };
	}
	const columns = number(active.columns, 6, 1, MAX_GRID);
	return { columns, rows: Math.ceil(count / columns) };
}

// Modos (#579): "open" = sempre aberta (a grade fica na tela); "grid", "radial" (¼) e "full" (radial inteiro, épico 42) = só o
// botão Atalhos no canto, e a lista abre a partir dele. Botão fechado acima das janelas (1300, abaixo dos controles de toque);
// lista aberta na camada dos menus flutuantes (a do PopupMenu). Dica e cursor continuam por cima.
// O radial inteiro também abre no cursor em qualquer modo (tecla hud.radial, botão do meio, toque longo no botão Atalhos).
const MODES = ['open', 'grid', 'radial', 'full'];
const CANTOS = [['top-left', 'Superior esquerdo'], ['top-right', 'Superior direito'], ['bottom-left', 'Inferior esquerdo'], ['bottom-right', 'Inferior direito']];
const MODOS = [['open', 'Sempre aberta'], ['grid', 'Botão com grade'], ['radial', 'Botão com radial ¼'], ['full', 'Botão com radial inteiro']];
const mode = () => (MODES.includes(prefs.mode) ? prefs.mode : 'grid');
// HUD_Z: "Sempre aberta" (#1766). Só alguns ícones têm z-index na CSS deles; os outros ficavam atrás da tela do jogo e só a tecla aparecia.
// 49 é a camada dos outros widgets: na frente do jogo e atrás das janelas, que começam em 50.
const LAUNCH_Z = '1300', MENU_Z = '2147483100', HUD_Z = '49';
let expanded = !!prefs.pinOpen && mode() !== 'full';
let full = null;        // radial inteiro aberto: { req, center, hold, fromLauncher }
let editing = false;    // modo de edição dos radiais (a camada desenha cópias; os botões de verdade somem)
let closeToken = 0;

function place(host, corner, h, v, w, hgt) {
	const left = corner.endsWith('left'), top = corner.startsWith('top');
	host.style.left = left ? `${h}px` : 'auto';
	host.style.right = left ? 'auto' : `${h}px`;
	host.style.top = top ? `${v}px` : 'auto';
	host.style.bottom = top ? 'auto' : `${v}px`;
	host.style.width = `${w}px`;
	host.style.height = `${hgt}px`;
}

// ---------- vagas dos radiais (épico 42): prefs.radial = { v, full[], quarter[], known, fresh }; as listas vão até o último anel usado (#1811), no mínimo 42 e 31 ----------
function defaultSlots(kind) {
	const arr = Array(vagasEm(kind)).fill(null);
	ordered(true).filter(entry => !isHidden(entry.id)).slice(0, arr.length).forEach((entry, i) => { arr[i] = entry.id; });
	return arr;
}
/** Monta na 1ª vez (pela ordem/ocultar de hoje) e põe módulo novo em Disponíveis (nunca numa vaga). Só com a HUD montada. */
function radialData() {
	const ids = [...entries.values()].filter(e => !e.extra).map(e => e.id);
	let r = prefs.radial, changed = false;
	if (!r || r.v !== 1 || !(r.full?.length >= vagasEm('full')) || !(r.quarter?.length >= vagasEm('quarter'))) {
		r = prefs.radial = { v: 1, full: defaultSlots('full'), quarter: defaultSlots('quarter'), known: ids, fresh: [] };
		changed = true;
	} else {
		r.known = Array.isArray(r.known) ? r.known : [];
		r.fresh = Array.isArray(r.fresh) ? r.fresh : [];
		for (const id of ids) {
			if (r.known.includes(id)) continue;
			r.known.push(id);
			if (!r.full.includes(id) && !r.quarter.includes(id)) r.fresh.push(id);
			changed = true;
		}
	}
	if (changed) prefs.save();
	return r;
}
const slotsOf = kind => radialData()[kind].map(id => (id && entries.has(id) ? id : null));
/** "12 de 42 vagas", com as do anel que o jogador acrescentou. */
const contaVagas = kind => { const arr = slotsOf(kind); return [arr.filter(Boolean).length, vagasEm(kind, aneis(kind, arr, Boolean))]; };
const shortOf = entry => SHORT[entry.id] || entry.short || entry.label;
/** Nome curto de um atalho, pelo id do botão ou pelo nome inteiro: cabe embaixo do ícone (botões da HUD e fixados do Menu Esc). */
const curto = (id, nome) => SHORT[id] || entries.get(id)?.short || CURTO[nome] || nome;
const keyOf = entry => entry.icon.hotkeyText || (typeof entry.icon.hotkey === 'function' ? hotkeyLabel(entry.icon.hotkey(), '') : '');

/** Centro do botão Atalhos na tela, pelas margens do canto (vale mesmo sem o botão, no modo "Sempre aberta"). */
function launcherBox() {
	const corner = prefs.corner, active = profile();
	const x = number(active.anchorX, defaultProfile(corner).anchorX, 0, 2400);
	const y = number(active.anchorY, defaultProfile(corner).anchorY, 0, 1600);
	const left = corner.endsWith('left'), top = corner.startsWith('top');
	const lx = left ? x : window.innerWidth - x - TILE_W, ly = top ? y : window.innerHeight - y - TILE_H;
	return { cx: lx + TILE_W / 2, cy: ly + TILE_H / 2, sx: left ? 1 : -1, sy: top ? 1 : -1, left, top };
}

/** Fora da Sempre aberta: o botão em losango, com `lado` px (#1771). */
function losango(host, lado, ic, tc) {
	host.dataset.hudForma = 'losango';
	host.setAttribute('data-hud-los', '');
	for (const [n, v] of [['--hud-w', lado], ['--hud-h', lado], ['--hud-ic', ic], ['--hud-tc', tc]]) host.style.setProperty(n, `${v}px`);
}
function roundAt(host, p, delay, k = 1) {
	host.setAttribute('data-hud-round', '');
	host.style.setProperty('--hud-rk', String(k));
	losango(host, ROUND, 22, 9.5);
	place(host, 'top-left', p.x - ROUND / 2, p.y - ROUND / 2, ROUND, ROUND);
	host.style.setProperty('z-index', MENU_Z, 'important');
	host.dataset.hudDelay = String(delay);
}

// ---------- a HUD como widget (#1783): tamanho em % da Sempre aberta, lembrado por tela, e o tema de todos os botões ----------
const NOME = 'HudDock';
const tamanho = () => (mode() === 'open' ? WindowPlace.scale(NOME) / 100 : 1);
WidgetSize.adapt(NOME, { get: () => WindowPlace.scale(NOME), set: n => { WindowPlace.setScale(NOME, n); layout(); }, off: () => (mode() === 'open' ? '' : 'O tamanho vale para o modo Sempre aberta') });
WindowPlace.onChange(() => { if (mode() === 'open') layout(); });   // outra tela, outro tamanho

const listeners = new Set();
/** Avisado depois de cada arrumação da HUD (modo, canto, margens, atalho novo). Devolve a função que desliga. */
function onLayout(fn) { listeners.add(fn); return () => listeners.delete(fn); }
/**
 * A área da tela que a HUD ocupa o tempo todo, em px: { left, top, right, bottom }: o botão Atalhos ou, em "Sempre aberta", a grade
 * inteira. A lista que abre e fecha não conta. null = nada na tela. Para quem precisa desviar (barra de buffs, #1757).
 */
function area() {
	const { corner } = prefs, active = profile(), left = corner.endsWith('left'), top = corner.startsWith('top');
	let x = number(active.anchorX, defaultProfile(corner).anchorX, 0, 2400), y = number(active.anchorY, defaultProfile(corner).anchorY, 0, 1600), w = TILE_W, h = TILE_H;
	if (mode() === 'open') {
		// a lista inteira, mesmo recolhida: senão a barra de buffs andaria a cada clique no Menu
		const g = conta();
		if (!g.total || !g.ids.some(id => id && (id === 'AtalhosIcon' ? launcher : entries.get(id)?.icon)?.__active)) return null;
		({ x, y, w, h } = caixa(g));
	} else if (!launcher.__active) return null;
	const l = left ? x : innerWidth - x - w, a = top ? y : innerHeight - y - h;
	return { left: l, top: a, right: l + w, bottom: a + h };
}

/** Tira do botão o que é do formato da Sempre aberta. */
function tiraForma(host) {
	if (!host.hasAttribute('data-hud-forma')) return;
	for (const a of ['data-hud-forma', 'data-hud-los', 'data-hud-an', 'data-hud-rec', 'data-hud-fora', 'data-hud-alto']) host.removeAttribute(a);
	for (const v of ['--hud-k', '--hud-w', '--hud-h', '--hud-ic', '--hud-tc', '--hud-dur', '--hud-esp']) host.style.removeProperty(v);
}
/** O fundo opcional atrás da lista aberta. */
const placa = new GUIComponent('HudFundo', `:host{position:absolute;pointer-events:none;z-index:39!important}
#HudFundo{position:absolute;inset:0;background:color-mix(in srgb,var(--ui-bg) 55%,transparent);border:1px solid color-mix(in srgb,var(--ui-win-line) 45%,transparent)}`);
placa.render = () => '<div id="HudFundo"></div>';
placa.needFocus = false;
placa.escapeManaged = false;
UIManager.addComponent(placa);
function fundo(g) {
	if (!g) { if (placa.__active) placa.remove(); return; }
	if (!placa.__active) { try { placa.append(); } catch { return; } }
	UiTheme.widget(NOME, placa._host, 'app');
	const b = caixa(g);
	place(placa._host, g.corner, b.x - GAP, b.y - GAP, b.w + GAP * 2, b.h + GAP * 2);
}

// ---------- o canto continua à vista com o radial inteiro aberto (#1807) ----------
// Na Sempre aberta, os botões que vão para o radial são os mesmos da lista. Enquanto ele está aberto, cada um deixa no lugar uma cópia, que clica por ele.
// O botão do Menu não vai para o radial: fica o de verdade.
let copias = null;
const cantoFica = () => !!full && !editing && mode() === 'open';
function copiaDe(entry) {
	const h = entry.icon._host;
	if (!h?.isConnected || !h.shadowRoot || h.style.display === 'none' || h.hasAttribute('data-hud-fora')) return null;
	const no = document.createElement('div'), sr = no.attachShadow({ mode: 'open' });
	for (const a of h.attributes) if (a.name !== 'id') no.setAttribute(a.name, a.value);
	no.dataset.hudCopia = entry.id;
	no.setAttribute('data-ui-touch', '');
	sr.adoptedStyleSheets = [...(h.shadowRoot.adoptedStyleSheets || [])];
	for (const n of h.shadowRoot.childNodes) sr.append(n.cloneNode(true));
	// nada daqui chega ao mapa; o clique é o do botão de verdade, que abre a janela e fecha o radial
	for (const t of ['mousedown', 'mouseup', 'dblclick', 'contextmenu', 'pointerdown', 'pointerup', 'wheel', 'click']) no.addEventListener(t, e => { e.stopPropagation(); if (t === 'contextmenu') e.preventDefault(); if (t === 'click') activate(entry); });
	h.parentNode.append(no);
	try { setupShadowCursorEvents({ _container: sr.querySelector('.ui-component-root') || sr.lastElementChild }); } catch { /* sem o MouseMode: fica a seta */ }
	return no;
}
function tiraCopias() {
	for (const no of copias || []) { (no.shadowRoot.querySelector('.ui-component-root') || no.shadowRoot.lastElementChild)?.dispatchEvent(new Event('x_remove')); no.remove(); }
	copias = null;
}

function layout() {
	if (cantoFica() && !copias) copias = [...entries.values()].map(copiaDe).filter(Boolean);
	const out = arrange();
	if (copias && !cantoFica()) tiraCopias();
	for (const fn of listeners) { try { fn(); } catch (error) { console.error('[HudButtonDock]', error); } }
	return out;
}
function arrange() {
	const m = mode();
	ensureExtras();
	const corner = prefs.corner;
	const active = profile();
	const x = number(active.anchorX, defaultProfile(corner).anchorX, 0, 2400);
	const y = number(active.anchorY, defaultProfile(corner).anchorY, 0, 1600);
	const fan = launcher.getRoot?.()?.querySelector?.('.fan');
	if (fan) fan.hidden = true;
	// botão no canto (célula 0)
	const hosts = [...entries.values()].filter(entry => entry.icon._host);
	const fica = cantoFica();
	if (m !== 'open' || full || editing) for (const { icon } of fica ? hosts : [...hosts, { icon: launcher }]) if (icon._host) tiraForma(icon._host);
	if (m === 'open') {
		if (launcher.__active && !cfg().recolhe) launcher.remove();
		else if (launcher._host) launcher._host.style.display = editing ? 'none' : '';
	} else if (launcher._host) {
		launcher._host.style.display = '';
		place(launcher._host, corner, x + (TILE_W - LAUNCH) / 2, y + (TILE_H - LAUNCH) / 2, LAUNCH, LAUNCH);
		losango(launcher._host, LAUNCH, 24, 10);
		launcher._host.style.setProperty('z-index', LAUNCH_Z, 'important');
		launcher._host.toggleAttribute('data-open', expanded || !!full?.fromLauncher);
		tile({ icon: launcher, id: 'AtalhosIcon', label: 'Atalhos' });
		pintaLauncher(null);
	}
	if (!fica) fundo(null);
	// edição: a camada desenha cópias; os botões de verdade saem da tela
	if (editing) {
		for (const { icon } of hosts) icon._host.style.display = 'none';
		layer.showUse(null);
		return shape(0);
	}
	// radial inteiro aberto (em qualquer modo): os atalhos vão para as vagas em volta do centro
	if (full) {
		const arr = slotsOf('full');
		const R = RINGS.full[usedRing('full', arr, id => entries.has(id))].r, k = escala('full', R);
		full.center = placeFull(full.req, R, k);
		for (const entry of hosts) {
			const i = arr.indexOf(entry.id);
			entry.icon._host.style.display = i < 0 ? 'none' : '';
			if (i < 0) continue;
			tile(entry);
			roundAt(entry.icon._host, slotXY('full', i, full.center, null, k), GEO.full[i].ring * 45, k);
		}
		layer.showUse({ kind: 'full', center: full.center, req: full.req, R, k, label: id => {
			const entry = entries.get(id);
			return entry ? { full: entry.label, key: keyOf(entry) } : null;
		} });
		paintKeys();
		launcherBadge();
		return shape(arr.filter(Boolean).length);
	}
	if (m === 'open') {
		layer.showUse(null);
		for (const { id, icon } of entries.values()) if (icon._host) icon._host.style.display = isHidden(id) ? 'none' : '';
		const g = conta(), { c } = g, fecha = c.recolhe && !c.aberta, dist = g.ids.map((id, i) => !id ? 0 : Math.hypot(...g.em(i).map((v, e) => v - g.em(0)[e]))), maior = Math.max(1, ...dist);
		// a onda sai do Menu ao abrir e volta para ele ao recolher (recolher é mais curto: ninguém espera para ver sumir)
		const total = c.anim === 'nada' || performance.now() > animaAte ? 0 : c.vel * (fecha ? .7 : 1);
		const fundas = Math.max(0, ...g.ids.map((id, i) => (id ? celula(c.lado, g.p, i)[1] : 0)));
		g.ids.forEach((id, i) => {
			const entry = id === 'AtalhosIcon' ? { icon: launcher, id, label: 'Menu' } : entries.get(id), host = entry?.icon._host;
			if (!host) return;
			tile(entry, id === 'AtalhosIcon' ? 'Menu' : undefined);
			host.removeAttribute('data-hud-round');
			host.dataset.hudForma = c.forma;
			host.toggleAttribute('data-hud-los', !!g.forma.los);
			host.dataset.hudAn = c.anim;
			const some = c.recolhe && i > 0 && !g.fixos.includes(id), at = g.em(i), linha = celula(c.lado, g.p, i)[1];
			const vars = { '--hud-k': g.k, '--hud-w': `${g.forma.w}px`, '--hud-h': `${g.forma.h}px`, '--hud-ic': `${c.ic || g.forma.ic}px`, '--hud-tc': `${c.tc}px`,
				'--hud-dur': `${total * .55}ms`, '--hud-esp': `${total * .45 * (fecha ? 1 - dist[i] / maior : dist[i] / maior)}ms` };
			for (const [n, v] of Object.entries(vars)) if (host.style.getPropertyValue(n) !== String(v)) host.style.setProperty(n, String(v));
			// a fileira de cima na tela fica por cima: a plaquinha da tecla dela passa por cima da vizinha de baixo. Sempre abaixo das janelas (50).
			host.style.setProperty('z-index', String(Math.max(40, HUD_Z - (g.baixo ? fundas - linha : linha))));
			place(host, corner, at[0], at[1], g.w, g.h);
			host.toggleAttribute('data-hud-alto', (g.baixo ? innerHeight - at[1] - g.h : at[1]) < 34);
			host.toggleAttribute('data-hud-rec', some);
			host.toggleAttribute('data-hud-fora', some && fecha);
		});
		pintaLauncher(c.recolhe ? { fecha, n: fecha ? g.ids.filter((id, i) => id && i > 0 && !g.fixos.includes(id)).length : 0 } : null);
		fundo(c.fundo && !fecha ? g : null);
		paintKeys();
		launcherBadge();
		return shape(g.n);
	}
	// radial ¼ (vagas fixas salvas): só calcula com a lista aberta (a HUD já está montada)
	if (m === 'radial') {
		if (!expanded) {
			for (const { icon } of hosts) icon._host.style.display = 'none';
			layer.showUse(null);
			launcherBadge();
			return shape(0);
		}
		const arr = slotsOf('quarter'), L = launcherBox();
		const R = RINGS.quarter[usedRing('quarter', arr, id => entries.has(id))].r, k = escala('quarter', R, L);
		for (const entry of hosts) {
			const i = arr.indexOf(entry.id);
			const p = i < 0 ? null : slotXY('quarter', i, null, L, k);
			const show = p && !isOff('quarter', p, k);
			entry.icon._host.style.display = show ? '' : 'none';
			if (!show) continue;
			tile(entry);
			roundAt(entry.icon._host, p, GEO.quarter[i].ring * 45, k);
		}
		const fanR = (R + 72) * k;
		if (fan) {
			fan.hidden = false;
			Object.assign(fan.style, { width: `${fanR * 2}px`, height: `${fanR * 2}px`, left: `${LAUNCH / 2 - fanR}px`, top: `${LAUNCH / 2 - fanR}px` });
		}
		layer.showUse({ kind: 'quarter', L, R, k });
		paintKeys();
		launcherBadge();
		return shape(arr.filter(Boolean).length);
	}
	// grade a partir do botão
	layer.showUse(null);
	const list = ordered(true).filter(entry => !isHidden(entry.id));
	for (const { id, icon } of entries.values()) if (icon._host) icon._host.style.display = isHidden(id) || !expanded ? 'none' : '';
	const cols = Math.max(1, number(active.columns, 6, 1, MAX_GRID)), rws = Math.max(1, number(active.rows, 2, 1, MAX_GRID));
	list.forEach((entry, index) => {
		const { icon } = entry;
		if (!icon._host) return;
		tile(entry);
		if (expanded) icon._host.style.setProperty('z-index', MENU_Z, 'important'); else icon._host.style.removeProperty('z-index');
		icon._host.removeAttribute('data-hud-round');
		const k = index + 1;
		const col = active.flow === 'columns' ? Math.floor(k / rws) : k % cols;
		const row = active.flow === 'columns' ? k % rws : Math.floor(k / cols);
		place(icon._host, corner, x + col * STEP_X, y + row * STEP_Y, TILE_W, TILE_H);
		icon._host.dataset.hudDelay = String((col + row) * 18);
	});
	paintKeys();
	launcherBadge();
	return shape(list.length);
}

/** Abre a lista a partir do botão, com cada atalho saindo do centro dele. */
function cursorOnTop() {
	if (document.getElementById('hovercard-cursor-css')) return;
	const top = document.createElement('style');
	top.id = 'hovercard-cursor-css';
	top.textContent = 'body > .cursor { z-index: 2147483646 !important; }';
	document.head.append(top);
}

const visibleHosts = () => [...entries.values()].map(e => e.icon._host).filter(h => h && h.style.display !== 'none');
function flyOut(cx, cy) {
	for (const h of visibleHosts()) {
		const r = h.getBoundingClientRect();
		h.style.transition = 'none';
		h.style.transform = `translate(${cx - (r.left + r.width / 2)}px, ${cy - (r.top + r.height / 2)}px) scale(.3)`;
		h.style.opacity = '0';
		void h.offsetWidth;
		const d = `${h.dataset.hudDelay || 0}ms`;
		h.style.transition = `transform .22s cubic-bezier(.2, .8, .3, 1) ${d}, opacity .16s ease ${d}`;   // sem passar do ponto (o quique dava tontura)
		h.style.transform = '';
		h.style.opacity = '';
	}
}
function flyIn(cx, cy, done) {
	const hosts = visibleHosts();
	for (const h of hosts) {
		const r = h.getBoundingClientRect();
		h.style.transition = 'transform .16s ease-in, opacity .14s ease-in';
		h.style.transform = `translate(${cx - (r.left + r.width / 2)}px, ${cy - (r.top + r.height / 2)}px) scale(.3)`;
		h.style.opacity = '0';
	}
	const token = ++closeToken;
	setTimeout(() => {
		const reopened = token !== closeToken;   // reabriu antes de fechar: não corta a animação nova
		for (const h of hosts) if (!reopened || h.style.display === 'none') { h.style.transition = ''; h.style.transform = ''; h.style.opacity = ''; }
		if (reopened) return;
		done();
	}, 170);
}

function expand() {
	if (mode() === 'open' || expanded || editing) return;
	if (full) dropFull();
	expanded = true;
	closeToken++;
	cursorOnTop(); // a lista fica na camada dos menus (2147483100): o cursor do jogo (z 9999) sobe acima dela
	layout();
	const from = launcher._host?.getBoundingClientRect();
	if (from) flyOut(from.left + from.width / 2, from.top + from.height / 2);
}

/** Fecha a lista (volta para o botão). */
function collapse() {
	if (!expanded || editing) return;
	expanded = false;
	const from = launcher._host?.getBoundingClientRect();
	launcher._host?.toggleAttribute('data-open', false);
	if (from && mode() !== 'open') flyIn(from.left + from.width / 2, from.top + from.height / 2, () => layout());
	else layout();
}

function toggleList() {
	if (mode() === 'open' && !full) { abreLista(!cfg().aberta); return; }
	if (full) { closeFull(); return; }
	if (mode() === 'full') { openFull(launcherCenter(), { fromLauncher: true }); return; }
	if (expanded) collapse(); else expand();
}
function launcherCenter() {
	const r = launcher._host?.getBoundingClientRect();
	if (r && r.width) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
	const L = launcherBox();
	return { x: L.cx, y: L.cy };
}

// ---------- radial inteiro ----------
const inMap = () => [...entries.values()].some(e => e.icon !== menuIcon && e.icon.__active);
// onde o radial inteiro abre (#1814): no ponto pedido, como sempre foi, ou no meio da tela, venha de onde vier (tecla, botão do meio, botão Atalhos)
const ONDE_ABRE = { cursor: 'No cursor', centro: 'No centro da tela' };
const noCentro = () => prefs.radialEm === 'centro';
const meioDaTela = () => ({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
function escolheOnde(v) { prefs.radialEm = v === 'centro' ? 'centro' : 'cursor'; prefs.save(); if (full) closeFull(); }
/** Abre no ponto pedido (cursor, dedo ou botão) ou no centro da tela; hold = segurar e soltar em cima de um atalho escolhe. */
function openFull(req, { hold = false, code = null, fromLauncher = false } = {}) {
	if (editing || !inMap()) return;
	ensureExtras();
	if (expanded) { expanded = false; launcher._host?.toggleAttribute('data-open', false); }
	clearHot();
	// no centro, o ponteiro pode já estar em cima de um botão: segurar só escolhe depois que ele se mexe
	full = { req: noCentro() ? meioDaTela() : { x: req.x, y: req.y }, center: null, hold: hold ? { t: Date.now(), code, de: noCentro() ? { x: req.x, y: req.y } : null } : null, fromLauncher };
	closeToken++;
	cursorOnTop();
	layout();
	flyOut(full.center.x, full.center.y);
}
/** Fecha sem animação (outro radial vai abrir no lugar). */
function dropFull() {
	full = null;
	clearHot();
	layer.showUse(null);
}
function closeFull() {
	if (!full || editing) return;
	const c = full.center;
	full = null;
	clearHot();
	layer.showUse(null);
	launcher._host?.toggleAttribute('data-open', false);
	flyIn(c.x, c.y, () => layout());
}
function closeAny() { if (full) closeFull(); else collapse(); }
/** Esc → Atalhos da HUD → "Editar o radial": abre já em edição (o inteiro no meio da tela, o ¼ no canto). */
function openEdit(kind) {
	if (editing || !inMap()) return;
	if (kind === 'lista') { if (mode() !== 'open') update({ mode: 'open' }); firma(); clearTimeout(mostrando); }
	if (full) dropFull();
	if (expanded) { expanded = false; layout(); }
	cursorOnTop();
	layer.enterEdit(kind, null, { x: window.innerWidth / 2, y: window.innerHeight / 2 });
}

// o clique num botão da HUD, em qualquer modo, conta como uso da janela dele (#1812)
window.addEventListener('click', event => {
	const path = event.composedPath();
	for (const e of entries.values()) if (e.icon !== menuIcon && e.icon._host && path.includes(e.icon._host)) { Uso.conta(e.id); return; }
}, { capture: true, passive: true });

// segurar e soltar (tecla, botão do meio, toque longo): o atalho sob o ponteiro acende e é escolhido ao soltar
const pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
const hostAt = (x, y) => {
	const el = document.elementFromPoint(x, y);
	return [...entries.values()].find(e => e.icon._host && e.icon._host === el && el.style.display !== 'none') || null;
};
function clearHot() { for (const e of entries.values()) e.icon._host?.removeAttribute('data-hud-hot'); }
function hotAt(x, y) {
	const entry = hostAt(x, y);
	for (const e of entries.values()) e.icon._host?.toggleAttribute('data-hud-hot', e === entry);
	layer.hover(entry?.id || null);
	return entry;
}
function activate(entry) {
	const button = entry?.icon.getRoot?.()?.querySelector?.('button.ui-hudbtn');
	if (button) button.click();   // o clique do próprio botão abre a janela e fecha o radial
}
function releaseHold(x, y) {
	if (!full?.hold) return;
	const { t, de } = full.hold, long = Date.now() - t > 280 && !(de && Math.hypot((x ?? pointer.x) - de.x, (y ?? pointer.y) - de.y) < 12);
	const entry = x == null ? [...entries.values()].find(e => e.icon._host?.hasAttribute('data-hud-hot')) : hotAt(x, y);
	full.hold = null;
	clearHot();
	if (long && entry) activate(entry);   // segurou e soltou em cima: escolhe; tocou rápido: fica aberto
}
window.addEventListener('pointermove', event => {
	pointer.x = event.clientX;
	pointer.y = event.clientY;
	if (full?.hold && !editing) hotAt(event.clientX, event.clientY);
}, { capture: true, passive: true });
window.addEventListener('pointerup', event => { if (full?.hold) releaseHold(event.clientX, event.clientY); }, true);
window.addEventListener('keyup', event => { if (full?.hold?.code && event.code === full.hold.code) releaseHold(); }, true);
// botão do meio no mapa: abre (ou reabre) no cursor; segurar e soltar escolhe
window.addEventListener('mousedown', event => {
	if (event.button !== 1 || prefs.middle === false || editing) return;
	const target = event.composedPath()[0];
	// só o mapa: canvas dentro de janela (shadow root: visualizador de sprite, gráficos) não abre o radial (#919)
	if (target?.tagName !== 'CANVAS' || target.getRootNode() !== document) return;
	event.preventDefault();   // sem a rolagem automática do navegador
	if (full && noCentro()) { closeFull(); return; }   // no centro não há outro ponto para reabrir: fecha
	openFull({ x: event.clientX, y: event.clientY }, { hold: true });
}, true);
window.addEventListener('resize', () => { if (full && noCentro()) full.req = meioDaTela(); if (full || expanded) layout(); });

// ---------- segurar um atalho 0,6 s entra na edição com ele selecionado (mouse ou dedo) ----------
function wireRound(entry) {
	const host = entry.icon._host;
	if (!host || host.dataset.hudRound) return;
	host.dataset.hudRound = '1';
	let timer = 0;
	const stop = () => { clearTimeout(timer); timer = 0; host.removeAttribute('data-hud-press'); };
	host.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse' && full && !editing) layer.hover(entry.id); });
	host.addEventListener('pointerleave', () => { stop(); if (full) layer.hover(null); });
	host.addEventListener('pointerup', stop);
	host.addEventListener('pointercancel', stop);
	host.addEventListener('pointerdown', event => {
		const kind = full ? 'full' : (expanded && (mode() === 'radial' || mode() === 'full')) ? 'quarter' : null;
		if (!kind || editing || event.button > 0 || full?.hold) return;
		host.setAttribute('data-hud-press', '');
		timer = setTimeout(() => {
			stop();
			host.dataset.hudLp = '1';
			setTimeout(() => { delete host.dataset.hudLp; }, 1200);   // o soltar pode cair na cópia da edição, e o clique não vem
			layer.enterEdit(kind, entry.id);
		}, 600);
	});
	// o clique de soltar depois do "segurar" não abre a janela
	host.addEventListener('click', event => {
		if (!host.dataset.hudLp) return;
		delete host.dataset.hudLp;
		event.stopImmediatePropagation();
		event.preventDefault();
	}, true);
}

// Clique ou toque fora da lista fecha a lista e segue para onde foi (andar, atacar, outra janela continuam funcionando).
const mine = event => event.composedPath().some(n => n === launcher._host || copias?.includes(n) || n === layerHost() || [...entries.values()].some(e => e.icon._host === n));
window.addEventListener('pointerdown', event => {
	if (editing || mine(event)) return;
	if (full) { if (!(event.button === 1 && prefs.middle !== false)) closeFull(); return; }   // botão do meio reabre no novo ponto
	if (!expanded || mode() === 'open' || prefs.pinOpen) return;
	collapse();
}, true);
// Esc fecha a lista antes de qualquer janela (mesmo caminho do tooltip fixado); na edição, Esc = Cancelar.
(globalThis.__escapeLayers ||= []).push({ isOpen: () => editing || !!full || (expanded && mode() !== 'open'),
	close: () => { if (editing) layer.cancel(); else closeAny(); } });

/** Soma dos selos numéricos dos atalhos (ex.: Caçadas prontas) no botão fechado. */
function launcherBadge() {
	const badge = launcher.getRoot?.()?.querySelector?.('small');
	if (!badge) return;
	let sum = 0, ready = false;
	const aberta = mode() === 'open', some = recolhida();
	for (const { id, icon } of entries.values()) {
		if (isHidden(id) || (aberta && (!some || ehFixo(id)))) continue;   // na Sempre aberta só conta quem está recolhido
		const sm = icon.getRoot?.()?.querySelector?.('[id$="Icon"] > small');
		const n = Number.parseInt(sm?.textContent || '', 10);
		if (!sm || !Number.isFinite(n) || getComputedStyle(sm).display === 'none') continue;
		sum += n;
		if (sm.classList.contains('ready')) ready = true;
	}
	const text = sum ? String(sum) : '', cls = ready ? 'ready' : '';
	if (badge.textContent !== text) badge.textContent = text;   // só grava se mudou (sem mutação à toa)
	if (badge.className !== cls) badge.className = cls;
}

/**
 * Tecla de cada janela no próprio botão (selinho .ui-hudkey no canto de cima à esquerda) e na dica do mouse.
 * A janela informa a tecla com icon.hotkey = () => tecla; a HUD redesenha quando o HotkeyControl avisa 'ro-hotkey-changed'.
 */
function paintKeys() {
	for (const { icon } of [...entries.values(), { icon: launcher }]) {
		const button = icon.getRoot?.()?.querySelector?.('button.ui-hudbtn');
		if (!button) continue;
		const label = icon.hotkeyText || (typeof icon.hotkey === 'function' ? hotkeyLabel(icon.hotkey(), '') : '');
		let chip = button.parentElement.querySelector(':scope > .ui-hudkey');
		const tag = button.parentElement.querySelector(':scope > .ui-hudtag');
		if (tag) { const nome = (button.title || '').replace(/ \[[^\]]*\]$/, ''); if (tag.firstChild.textContent !== nome) tag.firstChild.textContent = nome; tag.lastChild.textContent = label ? ` · ${label}` : ''; }
		if (!label) { chip?.remove(); button.removeAttribute('aria-keyshortcuts'); continue; }
		if (!chip) {
			chip = document.createElement('b');
			chip.className = 'ui-hudkey';
			button.after(chip);
		}
		if (chip.textContent !== label) chip.textContent = label;
		if (chip.dataset.c !== curta(label)) chip.dataset.c = curta(label);
		button.setAttribute('aria-keyshortcuts', label);
		const base = (button.title || '').replace(/ \[[^\]]*\]$/, '');
		button.title = base ? `${base} [${label}]` : label;
	}
}
window.addEventListener('ro-hotkey-changed', () => setTimeout(paintKeys, 0));

// Botão "Atalhos" (abre a lista) e o atalho do Menu Esc (#579).
const LAUNCH_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true">' + [4, 12, 20].flatMap(cy => [4, 12, 20].map(cx =>
	`<rect x="${cx - 3}" y="${cy - 3}" width="6" height="6" rx="1.6" fill="var(--ui-ac)"/>`)).join('') + '</svg>';
/** O botão do canto, com o mesmo desenho em todo modo (#1808). Na Sempre aberta é o Menu, que recolhe e mostra a lista (e diz quantos estão escondidos); `null` = o Atalhos dos outros modos. */
function pintaLauncher(s) {
	const root = launcher.getRoot?.(), button = root?.querySelector('button.ui-hudbtn');
	if (!button) return;
	const tipo = !s ? 'atalhos' : s.fecha ? 'mostra' : 'recolhe';
	if (launcher._host.dataset.hudArte !== tipo) {
		launcher._host.dataset.hudArte = tipo;
		button.title = !s ? TITULO : s.fecha ? 'Mostrar todos os atalhos' : 'Recolher os atalhos';
	}
	const q = root.querySelector('.quantos'), n = s?.n ? `+${s.n}` : '';
	if (q.textContent !== n) q.textContent = n;
	if (s && button.title && s.fecha) button.title = button.title.replace(/^Mostrar.*?(?= \[|$)/, `Mostrar mais ${s.n} ${s.n === 1 ? 'atalho' : 'atalhos'}`);
}
const TITULO = 'Atalhos da HUD · segure (ou toque longo) para abrir o radial inteiro no ponteiro';
const launcher = new GUIComponent('AtalhosIcon', `:host{--ui-mod:var(--ui-ac);width:${TILE_W}px;height:${TILE_H}px}
#AtalhosIcon svg{transition:transform .25s}
:host([data-open]) #AtalhosIcon svg{transform:rotate(45deg)}
:host([data-open]) button.ui-hudbtn{border-color:var(--ui-ac);box-shadow:var(--ui-shadow-sm),0 0 0 3px var(--ui-ac-soft)}
:host([data-hud-press]) button.ui-hudbtn{border-color:var(--ui-ac);box-shadow:var(--ui-shadow-sm),0 0 0 12px var(--ui-ac-soft);transition:box-shadow .45s linear,border-color .15s}
#AtalhosIcon button{touch-action:none}
#AtalhosIcon>small{position:absolute;display:block;border-radius:min(9px, var(--ui-r-max, 99px));background:var(--ui-ac);color:var(--ui-on-ac);font:700 10px var(--ui-font);text-align:center;pointer-events:none}
#AtalhosIcon>small.ready{background:var(--ui-ok);color:var(--ui-on-mod)}
.quantos{position:absolute;left:5px;top:4px;z-index:2;font:700 10px/1 var(--ui-font);color:var(--ui-tx-2);font-variant-numeric:tabular-nums;pointer-events:none}
:host([data-hud-los]) .quantos{left:0;right:0;top:auto;bottom:5px;text-align:center;font-size:9px;color:var(--ui-tx)}
:host([data-hud-los]) .lq .fd{stroke:var(--ui-gold);stroke-width:2.4}:host([data-hud-forma]:not([data-hud-los])) button.ui-hudbtn{border-color:var(--ui-gold)!important}
.fan{position:absolute;z-index:-1;border-radius:50%;pointer-events:none;background:radial-gradient(circle,color-mix(in srgb,var(--ui-bg) 70%,transparent) 0%,color-mix(in srgb,var(--ui-bg) 45%,transparent) 70.5%,transparent 71%);backdrop-filter:blur(2px);-webkit-mask:radial-gradient(circle,#000 70.5%,transparent 71%);mask:radial-gradient(circle,#000 70.5%,transparent 71%)}`);
launcher.render = () => `<div id="AtalhosIcon"><div class="fan" hidden></div><button class="ui-hudbtn" title="${TITULO}">${LAUNCH_SVG}</button><small></small><span class="quantos"></span></div>`;
launcher.needFocus = false;
launcher.escapeManaged = false;
launcher.mouseMode = GUIComponent.MouseMode.STOP;
launcher.init = function () {
	const button = this.getRoot().querySelector('button');
	button.addEventListener('mousedown', event => event.stopImmediatePropagation());
	// clique: abre a lista do modo; segurar 0,45 s (mouse ou dedo): abre o radial inteiro no ponteiro (#593)
	let lp = null;
	const host = this._host;
	const clear = () => { if (lp) clearTimeout(lp.t); host.removeAttribute('data-hud-press'); };
	button.addEventListener('pointerdown', event => {
		if (editing || event.button > 0) return;
		const at = { x: event.clientX, y: event.clientY };
		host.setAttribute('data-hud-press', '');
		lp = { fired: false, t: setTimeout(() => { lp.fired = true; host.removeAttribute('data-hud-press'); openFull(at, { hold: true }); }, 450) };
	});
	button.addEventListener('pointerleave', () => { if (lp && !lp.fired) { clear(); lp = null; } });
	button.addEventListener('pointercancel', () => { clear(); lp = null; });
	button.addEventListener('pointerup', () => clear());
	button.addEventListener('contextmenu', event => { if (event.pointerType && event.pointerType !== 'mouse') event.preventDefault(); });   // no toque, segurar é o radial
	button.addEventListener('click', () => {
		const fired = lp?.fired;
		lp = null;
		if (!fired && !editing) toggleList();
	});
};
launcher.onAppend = function () { layout(); };
UIManager.addComponent(launcher);
// Tecla (#1785): uma só, sem padrão, e o jogador escolhe o que ela faz (`prefs.tecla`):
//   'radial' (de fábrica) abre o radial inteiro no cursor, em qualquer modo. Tocar deixa aberto; segurar, levar até o atalho e soltar já escolhe (#593).
//   'lista'  abre e recolhe a Sempre aberta. Fora dela, ou com ela sem recolher, não há o que recolher: abre o radial inteiro.
const TECLAS = { radial: 'O radial inteiro', lista: 'A lista Sempre aberta' };
const teclaDaLista = () => prefs.tecla === 'lista' && mode() === 'open' && cfg().recolhe;
function escolheTecla(v) { prefs.tecla = v === 'lista' ? 'lista' : 'radial'; prefs.save(); paintKeys(); }
const teclaRadial = Hotkeys.register({
	id: 'hud.radial', label: 'Atalhos da HUD: radial inteiro ou lista', module: 'Atalhos da HUD', group: 'interface', default: null,
	when: () => inMap() && !editing,
	run: event => {
		if (full) { closeFull(); return true; }
		if (teclaDaLista()) { abreLista(!cfg().aberta); return true; }
		openFull(pointer, { hold: true, code: event?.code || null });
		return true;
	},
});
launcher.hotkey = () => (mode() === 'full' || teclaDaLista() ? teclaRadial.key() : null);   // o botão do canto só mostra a tecla que age nele
// até a #1785 havia outra tecla, a do botão Atalhos: quem só tinha essa passa a tê-la no radial inteiro
if (!prefs.teclaUnica) {
	prefs.teclaUnica = true;
	const velha = Preferences.get('Hotkeys', { keys: {}, seen: {}, kc: {} }, 1.0).keys?.['hud.atalhos'];
	if (velha && !teclaRadial.key()) teclaRadial.set(velha);
	prefs.save();
}

// ---------- menu do botão direito (#1783) ----------
/** Muda um botão de lugar entre os que estão na tela. `d`: -1, 1, 'ini' ou 'fim'. */
function moveBotao(id, d, q = qual()) {
	const g = q === 'open' ? grupos() : null, vis = !g ? visiveis(q) : g.fixos.includes(id) ? g.fixos : g.resto, i = vis.indexOf(id);
	if (i < 0) return;
	const j = d === 'ini' ? 0 : d === 'fim' ? vis.length - 1 : Math.max(0, Math.min(vis.length - 1, i + d));
	vis.splice(i, 1);
	vis.splice(j, 0, id);
	if (g) guardaGrupos(g); else ordena(q, vis);
}
function menuEntries(entry) {
	const m = mode(), aberta = m === 'open', lista = aberta || m === 'grid', p = profile(), base = defaultProfile(prefs.corner), c = cfg();
	const eixo = (aberta ? c.lado === 'coluna' : p.flow === 'columns') ? 'rows' : 'columns';
	const passo = (chave, max, step) => ({ min: chave === eixo ? 1 : 0, max, step, base: base[chave], suffix: chave === eixo ? '' : ' px',
		get: () => (aberta && chave === eixo ? conta().p : number(profile()[chave], base[chave], 0, max)), set: n => update(chave === eixo ? { [chave]: n, flow: eixo === 'rows' ? 'columns' : 'rows' } : { [chave]: n }) });
	const vis = !entry ? [] : aberta ? Object.values(grupos()).find(l => l.includes(entry.id)) || [] : visiveis(), i = entry ? vis.indexOf(entry.id) : -1;
	const medida = (chave, step, suffix) => ({ min: LIMITES[chave][0], max: LIMITES[chave][1], step, base: LISTA_PADRAO[chave], suffix, get: () => cfg()[chave], set: n => configura({ [chave]: n }) });
	const liga = (chave, label, hint) => ({ label, hint, stay: true, checked: cfg()[chave], action: () => configura({ [chave]: !cfg()[chave] }) });
	return [
		{ title: entry ? entry.label : aberta ? 'Menu dos atalhos' : 'Atalhos da HUD' },
		aberta && !entry && c.recolhe && { label: c.aberta ? 'Recolher a lista' : 'Mostrar a lista inteira', icon: c.aberta ? '▾' : '▴', action: () => abreLista(!c.aberta) },
		aberta && entry && c.recolhe && entry.id !== doCanto(c) && { label: 'Sempre visível', checked: ehFixo(entry.id), action: () => vai(entry.id, ehFixo(entry.id) ? 'recolhe' : 'sempre') },
		aberta && { label: 'Editar a lista…', icon: '✎', action: () => openEdit('lista') },
		aberta && prefs.listas.open.cel && { label: 'Fechar os espaços vazios', icon: '▦', hint: 'Os fixos voltam para o lado do Menu e o resto se junta', action: () => junta() },
		aberta && !entry && { label: 'Abrir o Menu Esc', icon: '☰', action: () => abreEsc() },
		lista && i >= 0 && { label: 'Mudar de lugar', icon: '⇄', submenu: [['ini', 'Para o começo'], [-1, 'Um para trás'], [1, 'Um para a frente'], ['fim', 'Para o fim']]
			.map(([d, label]) => ({ label, disabled: d === 'ini' || d === -1 ? i === 0 : i === vis.length - 1, action: () => moveBotao(entry.id, d) })) },
		lista && entry && { label: 'Tirar da lista', icon: '✕', action: () => {
			setHidden(entry.id, true);
			try { NotifyCenter.aviso({ icon: '✓', title: 'Atalhos da HUD', text: `${entry.label} saiu da tela. Volta em ${aberta ? 'Editar a lista…' : 'Escolher os botões…'}`, cls: 'rank' }); } catch { /* sem central */ }
		} },
		(entry || aberta) && '-',
		{ label: 'Escolher os botões…', icon: '☷', action: () => settings.open('botoes') },
		!lista && { label: 'Editar o radial…', icon: '✎', action: () => openEdit(m === 'full' ? 'full' : 'quarter') },
		{ label: 'A tecla abre', icon: '⌨', note: Hotkeys.label(teclaRadial.key()) || 'sem tecla', submenu: () => Object.entries(TECLAS).map(([v, label]) => ({ label, stay: true, checked: (prefs.tecla || 'radial') === v, action: () => escolheTecla(v) })) },
		{ label: 'O radial inteiro abre', icon: '✥', submenu: () => Object.entries(ONDE_ABRE).map(([v, label]) => ({ label, stay: true, checked: noCentro() === (v === 'centro'), action: () => escolheOnde(v) })) },
		{ label: 'Modo', icon: '▤', submenu: MODOS.map(([v, label]) => ({ label, checked: m === v, action: () => update({ mode: v }) })) },
		// formato, animação e opções não fecham o menu: dá para ver e trocar de novo (#1788). Linha que não vale agora fica apagada, no mesmo lugar
		aberta && { label: 'Formato', icon: '◇', submenu: () => [...Object.entries(FORMAS).map(([v, f]) => ({ label: f.nome, stay: true, checked: cfg().forma === v, action: () => configura({ forma: v }) })), '-',
			{ label: 'Folga', disabled: !FORMAS[cfg().forma].los, hint: 'Entre os losangos', stepper: medida('folga', 1, ' px') }, { label: 'Ícone', stepper: { ...medida('ic', 1, ' px'), min: 14, base: FORMAS[cfg().forma].ic, get: () => cfg().ic || FORMAS[cfg().forma].ic } }, { label: 'Tecla', stepper: medida('tc', 1, ' px') }] },
		aberta && { label: 'Abrir e recolher', icon: '▾', submenu: () => {
			const c = cfg(), sem = { disabled: !c.recolhe };
			return [liga('recolhe', 'O Menu recolhe a lista'), { ...liga('sozinha', 'Recolher ao abrir uma janela'), ...sem }, liga('fundo', 'Fundo atrás dos botões'), '-',
				...Object.entries(LADOS).map(([v, label]) => ({ label: `Fixos: ${label.toLowerCase()}`, stay: true, ...sem, checked: c.lado === v, action: () => trocaLado(v) })), '-',
				...Object.entries(ANIMS).map(([v, label]) => ({ label: `Animação: ${label}`, stay: true, ...sem, checked: c.anim === v, action: () => { configura({ anim: v }); mostra(); } })),
				{ label: 'Duração', disabled: !c.recolhe || c.anim === 'nada', stepper: { ...medida('vel', 20, ' ms'), set: n => { configura({ vel: n }); mostra(); } } }];
		} },
		{ label: 'Canto da tela', icon: '◱', submenu: () => CANTOS.map(([v, label]) => ({ label, stay: 'tudo', checked: prefs.corner === v, action: () => update({ corner: v }) })) },
		...(aberta ? ['columns', 'rows'].map(k => ({ label: k === 'rows' ? 'Linhas' : 'Colunas', stepper: { min: 1, max: MAX_GRID, step: 1, get: () => dimensao(k), set: n => poeDimensao(k, n) } })) : []),
		m === 'grid' && { label: eixo === 'rows' ? 'Linhas' : 'Colunas', stepper: passo(eixo, MAX_GRID, 1) },
		{ label: 'Distância do lado', stepper: passo('anchorX', 2400, 5) },
		{ label: prefs.corner.startsWith('top') ? 'Distância do alto' : 'Distância de baixo', stepper: passo('anchorY', 1600, 5) },
		'-',
		...WidgetSize.entries(NOME),
	].filter(Boolean);
}
/** Volta à arrumação sem vãos: os fixos ao lado do Menu e o resto por cima, na ordem em que estão. */
function junta() { const g = grupos(), l = prefs.listas.open; l.cel = null; l.outra = 0; if (cfg().recolhe) l.fixos = [...g.fixos, ...l.fixos.filter(id => !g.fixos.includes(id))]; ordena('open', [...g.resto, ...g.fixos]); }
/** Fixos na fileira ou na coluna do Menu: guarda quantas cabem para a lista não mudar de largura depois. */
function trocaLado(lado) { const g = conta(), n = Math.ceil(g.n / g.p); if (g.c.lado !== lado && prefs.listas.open.outra) prefs.listas.open.outra = g.p; configura({ lado }); if (g.c.lado !== lado) update(lado === 'linha' ? { columns: n, flow: 'rows' } : { rows: n, flow: 'columns' }); }
/** Mostra a animação escolhida: recolhe e abre (ou o contrário) e volta como estava. */
let mostrando = 0;
function mostra() {
	const { aberta, vel, recolhe } = cfg();
	if (!recolhe || mode() !== 'open') return;
	clearTimeout(mostrando);
	abreLista(!aberta);
	mostrando = setTimeout(() => abreLista(aberta), vel + 250);
}
document.addEventListener('contextmenu', event => {
	if (event.defaultPrevented || editing) return;
	const path = event.composedPath(), entry = [...entries.values()].find(e => e.icon._host && path.includes(e.icon._host));
	if (!entry && !(launcher._host && path.includes(launcher._host))) return;
	event.preventDefault();
	if (full || (expanded && mode() !== 'open')) return;   // lista aberta por cima do jogo: o botão direito não abre outra camada
	PopupMenu.open(event.clientX, event.clientY, () => menuEntries(entry));
});

// folha com linhas: diferente dos pontinhos do botão do canto, que recolhe a lista (#1784)
const MENU_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16"/><path style="stroke:var(--ui-gold)" d="M8 9h8M8 12h8M8 15h5"/></svg>';
const menuIcon = new GUIComponent('MenuEscIcon', `:host{--ui-mod:#8a9ec6;width:${TILE_W}px;height:${TILE_H}px}`);
menuIcon.render = () => `<div id="MenuEscIcon"><button class="ui-hudbtn" title="Menu Esc">${MENU_SVG}</button></div>`;
menuIcon.needFocus = false;
menuIcon.escapeManaged = false;
menuIcon.mouseMode = GUIComponent.MouseMode.STOP;
menuIcon.hotkeyText = 'Esc';
const abreEsc = (esc = UIManager.getComponent('Escape')) => { if (esc?._host && esc._host.style.display === 'none') { esc._host.style.display = ''; esc.focus?.(); } };
menuIcon.init = function () {
	const button = this.getRoot().querySelector('button');
	button.addEventListener('mousedown', event => event.stopImmediatePropagation());
	button.addEventListener('click', () => {
		const esc = UIManager.getComponent('Escape');
		abreEsc(esc);
	});
};
UIManager.addComponent(menuIcon);

// Camada do radial inteiro e da edição das vagas (HudRadial.js, épico 42)
const layer = createLayer({
	// tudo o que pode ir para uma vaga: módulos e extras com ícone, mais os extras que ainda são só linha do catálogo
	items: () => {
		const list = lerCatalogo(), cat = new Map(list.map(it => [moduloDe(it) || it.id, it.c]));
		const vivos = ordered(true).map(entry => {
		const button = entry.icon.getRoot?.()?.querySelector?.('button.ui-hudbtn');
		const art = button?.querySelector?.('svg, img, .ui-hudglyph');
		if (art?.tagName === 'svg') centra(art);
		let mod = '';
		try { mod = entry.icon._host ? getComputedStyle(entry.icon._host).getPropertyValue('--ui-mod').trim() : ''; } catch { mod = ''; }
		return { id: entry.id, short: shortOf(entry), full: entry.label, key: keyOf(entry), mod, art: art ? art.cloneNode(true) : null, cat: entry.cat || cat.get(entry.id) || 'item' };
		});
		const resto = [...extras(list).values()].filter(it => !entries.has(it.id)).map(it => {
			const art = document.createElement('span');
			art.innerHTML = figura(it);
			return { id: it.id, short: CURTO[it.l] || it.l, full: it.l, key: it.tecla?.() || '', mod: `var(${CORES[it.c] || '--ui-gold'})`, art: art.firstElementChild, cat: it.c };
		});
		return [...vivos, ...resto];
	},
	/**
	 * A Sempre aberta em edição (#1784): os lugares 1, 2, 3... contados do Menu, com quem está em cada um e se é fixo, e onde cada lugar fica na tela
	 * (centro, em px). `ids`/`fixos` = outra lista no lugar da guardada (botão Padrão).
	 */
	lista: (ids = null, fixos = null) => {
		const g = conta(ids, !!ids), base = g.canto ? 1 : 0, usa = fixos || g.fixos;
		const quem = fixos ? ocupa({ lado: g.c.lado, p: g.p, dir: g.dir, baixo: g.baixo, canto: g.canto, fixos: usa, ids: g.ids.filter((id, i) => i >= base) }) : g.ids;
		const centro = i => { const [x, y] = g.em(i); return { x: g.dir ? innerWidth - x - g.w / 2 : x + g.w / 2, y: g.baixo ? innerHeight - y - g.h / 2 : y + g.h / 2 }; };
		return { ids: quem.slice(base), fixo: quem.slice(base).map(id => !!id && usa.includes(id)), outra: ids ? 0 : g.outra, eixo: g.c.lado === 'linha' ? 'Linhas' : 'Colunas', canto: g.canto, base, p: g.p, k: g.k, w: g.forma.w, h: g.forma.h, los: !!g.forma.los, forma: g.c.forma, ic: g.c.ic || g.forma.ic, recolhe: g.c.recolhe,
			centro: i => centro(i + base), menu: g.canto ? centro(0) : null, desenho: LAUNCH_SVG, altura: i => { const l = celula(g.c.lado, g.p, i + base)[1]; return g.baixo ? l : -l; } };
	},
	/** O que vem de fábrica: todos os módulos e os fixos de sempre. */
	listaPadrao: () => { const ids = ordered(true, 'open').filter(e => !e.extra).sort((a, b) => a.rank - b.rank).map(e => e.id); return { ids, fixos: FIXOS.filter(id => ids.includes(id)) }; },
	salvaLista: (vagas, antes, outra) => {
		const g = conta(), l = prefs.listas.open, novo = resultado({ lado: g.c.lado, p: g.p, dir: g.dir, baixo: g.baixo, base: g.canto ? 1 : 0 }, vagas, antes), dentro = new Set([...novo.fixos, ...novo.resto]);
		if (g.canto === 'MenuEscIcon') dentro.add(g.canto);
		const some = [...entries.values()].filter(e => !e.extra && !dentro.has(e.id) && (!e.when || e.when())).map(e => e.id);
		l.hidden = [...l.hidden.filter(id => !dentro.has(id) && !some.includes(id)), ...some];
		l.shown = [...dentro].filter(ehExtra);
		if (g.c.recolhe) l.fixos = novo.fixos;
		l.order = [...novo.resto, ...novo.fixos];
		// cada um fica onde foi deixado, com os vãos (#1787). Se ficou igual à arrumação sem vãos, não há lugar a guardar: quem entrar ou sair depois se ajeita sozinho
		const base = g.canto ? 1 : 0, ids = vagas.map(v => v.id), jeito = ocupa({ lado: g.c.lado, p: g.p, dir: g.dir, baixo: g.baixo, canto: g.canto, fixos: g.c.recolhe ? novo.fixos : [], ids: [...novo.resto, ...novo.fixos] }).slice(base);
		l.cel = ids.every((id, i) => (id || null) === (jeito[i] ?? null)) ? null : guarda({ lado: g.c.lado, p: g.p, base }, vagas);
		l.outra = l.cel ? outra : 0;
		prefs.save();
		tentou = 0;
		ensureExtras();
	},
	slots: kind => estica(kind, radialData()[kind]),
	defaults: kind => estica(kind, defaultSlots(kind)),
	fresh: () => [...(prefs.radial?.fresh || [])],
	save: (kind, arr) => {
		const r = radialData();
		r[kind] = apara(kind, arr.map(id => id || null), Boolean);
		r.fresh = [];
		prefs.save();
		tentou = 0;
		ensureExtras();
	},
	modules: kind => (kind === 'lista' ? ordered().map(e => e.id) : ordered().filter(e => !isHidden(e.id)).map(e => e.id)),
	trayAt: (kind, at) => { const k = kind === 'lista' ? 'trayLista' : 'tray'; if (at) { prefs[k] = at; prefs.save(); } return prefs[k] || null; },
	launcherBox,
	onEdit: (on, saved) => {
		editing = on;
		if (on) {
			if (full) full.hold = null;
			clearHot();
			for (const e of entries.values()) e.icon._host?.removeAttribute('data-hud-press');
			settings.__active && settings.remove();
			editGuard ||= Hotkeys.guard('hudRadialEdit', () => editing);
		} else {
			editGuard?.();
			editGuard = null;
		}
		layout();
		if (!on && saved && mode() !== 'open') {
			for (const h of visibleHosts()) {
				h.style.setProperty('--hud-d', `${h.dataset.hudDelay || 0}ms`);
				h.removeAttribute('data-hud-saved');
				void h.offsetWidth;
				h.setAttribute('data-hud-saved', '');
			}
			setTimeout(() => { for (const e of entries.values()) e.icon._host?.removeAttribute('data-hud-saved'); }, 1300);
		}
	},
	toast: text => { try { NotifyCenter.aviso({ icon: '✓', title: 'Atalhos da HUD', text, cls: 'rank' }); } catch { /* sem central */ } },
	closeUse: () => closeAny(),
	removed: () => { full = null; clearHot(); tiraCopias(); },
});
let editGuard = null;
const layerHost = () => UIManager.getComponent?.('HudRadial')?._host || null;

/** Botão e Menu entram junto com os atalhos (no mapa); o Menu é um atalho comum da lista. */
let mounting = false, tentou = 0, tentativas = 0;
function ensureExtras() {
	if (mounting || ![...entries.values()].some(e => e.icon !== menuIcon && e.icon.__active)) return; // só no mapa, com a HUD montada
	mounting = true;
	try {
		if (!entries.has('MenuEscIcon')) entries.set('MenuEscIcon', { id: 'MenuEscIcon', icon: menuIcon, label: 'Menu Esc', rank: 999 });
		if (!menuIcon.__active) menuIcon.append();
		// extra que o catálogo ainda não tem (janela que carrega depois, só de GM): tenta de novo algumas vezes, sem montar a lista a cada arrumação
		const faltam = usados();
		if (faltam.length && catalog && Date.now() - tentou > 2500) {
			tentou = Date.now();
			if (materializa(faltam) < faltam.length && tentativas++ < 4) setTimeout(layout, 3000);
		}
		for (const e of entries.values()) if (e.extra && !e.icon.__active) { e.icon.append(); tile(e); }
		if ((mode() !== 'open' || cfg().recolhe) && !launcher.__active) launcher.append();
	} catch { /* sem UI ainda */ } finally { mounting = false; }
}

/**
 * Botão da HUD em modo STOP: com o mouse em cima, o mapa deixa de ser o alvo e o cursor do jogo vira a "mão" dos botões.
 * Em CROSS (como os ícones nasciam) o jogo continuava lendo o chão por baixo e reescrevia o cursor a cada quadro.
 * O GUIComponent só lê o modo ao preparar o componente: se já foi preparado, aplica de novo.
 */
function stopMouse(icon) {
	if (icon.mouseMode === GUIComponent.MouseMode.STOP) return;
	icon.mouseMode = GUIComponent.MouseMode.STOP;
	if (icon._host && typeof icon._setupMouseMode === 'function' && !icon.__hudStop) {
		icon.__hudStop = true;
		icon._setupMouseMode();
	}
}

function register({ icon, label, rank = 100, when = null }) {
	if (!icon?.name || entries.has(icon.name)) return;
	stopMouse(icon);
	entries.set(icon.name, { id: icon.name, icon, label: label || icon.name, rank, when });
	const previousAppend = icon.onAppend;
	icon.onAppend = function (...args) {
		previousAppend?.apply(this, args);
		layout();
	};
	layout();
}

function update(values) {
	if (values.__janela && mode() === 'open' && ('columns' in values || 'rows' in values)) { poeDimensao('columns' in values ? 'columns' : 'rows', values.columns ?? values.rows); return; }
	delete values.__janela;
	if (CORNERS.includes(values.corner)) prefs.corner = values.corner;
	for (const [key, value] of Object.entries(values)) {
		if (key === 'mode' || key === 'pinOpen' || key === 'middle') prefs[key] = value;
		else if (key !== 'corner') profile()[key] = value;
	}
	if ('mode' in values || 'pinOpen' in values) {
		if (full) dropFull();
		expanded = !!prefs.pinOpen && mode() !== 'open' && mode() !== 'full';
		launcher._host?.style.removeProperty('display');
	}
	prefs.save();
	layout();
}

const css = `:host{width:860px;height:650px;left:220px;top:90px;--ui-mod:#7d8fb8}
#HudButtonSettings{height:100%;display:flex;flex-direction:column}
.tabs{padding:0 var(--ui-pad)}.tabs:empty{display:none}
.body{flex:1;min-height:0;overflow:auto;padding:var(--ui-pad);display:flex;flex-direction:column;gap:10px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:9px 12px}
.grid .ui-select,.grid .ui-input{width:100%}
.hint{margin:0;color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1px);line-height:1.35}
.body .ui-search{flex:none}
.botoes{overflow:hidden}.qual{align-self:flex-start}
.order{flex:1;min-height:0;overflow:auto;padding:2px 0}
.vagas{padding:26px 18px;display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center;color:var(--ui-tx-2)}
.entry[data-id]{cursor:grab}.entry .pega{flex:none;color:var(--ui-tx-3);letter-spacing:-2px;font-size:12px}
.ui-win{position:relative}
.entry{display:flex;align-items:center;gap:6px;min-height:34px;padding:2px 6px 2px 10px;border-bottom:1px solid var(--ui-line)}
.entry:last-child{border-bottom:0}.entry:hover{background:var(--ui-tile-h)}
.entry .ui-check{flex:1;min-width:0}
.entry .ui-iconbtn{width:26px;height:26px;font-size:13px}
.order .sec{padding:10px 10px 5px;color:var(--ui-tx-2);font-weight:600;font-size:calc(var(--ui-fs) - 1px)}
.entry .uso{flex:none;min-width:34px;text-align:right;color:var(--ui-gold);font:600 calc(var(--ui-fs) - 2px) var(--ui-font);font-variant-numeric:tabular-nums}
.entry .key{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.count{color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1px)}
[hidden]{display:none!important}
.check{display:flex;flex-direction:row;align-items:center;gap:7px;margin-bottom:12px}
/* cartões dos quatro tipos de menu */
.tipos{flex:none;display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.tipo{display:flex;flex-direction:column;align-items:center;gap:3px;padding:9px 6px 8px;border:1px solid var(--ui-line-2);border-radius:var(--ui-r-md);background:var(--ui-card-bg);color:var(--ui-tx);font:var(--ui-fs)/1.25 var(--ui-font);text-align:center;cursor:pointer}
.tipo svg{width:72px;height:44px;margin-bottom:3px;color:var(--ui-tx-3)}.tipo svg .v{fill:var(--ui-gold);stroke:var(--ui-gold)}
.tipo b{font-weight:600}.tipo small{color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1.5px)}
.tipo:hover{background:var(--ui-tile-h);border-color:var(--ui-ac-line)}.tipo.on{border-color:var(--ui-ac);box-shadow:inset 0 0 0 1px var(--ui-ac);background:var(--ui-ac-soft)}.tipo.on:hover{filter:var(--ui-hov-f)}
/* blocos com título; cada linha: o nome à esquerda e o controle à direita, sempre na mesma coluna */
.blocos{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;align-items:start}.blocos>div{display:flex;flex-direction:column;gap:10px;min-width:0}
.bloco{display:flex;flex-direction:column;padding:8px 12px 9px}.bloco h4{margin:0 0 3px;font:600 calc(var(--ui-fs) + 1px)/1.3 var(--ui-font);color:var(--ui-sec-tx)}
.ln{display:flex;align-items:center;gap:10px;min-height:34px}.ln>.nm{flex:1;min-width:0}.ln>.nm small{display:block;color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1.5px)}
.ln .ui-select{width:148px}.ln.largo .nm{flex:none}.ln.largo .ui-select{flex:1;width:auto}.ln .ui-num{flex:none}.ln .ui-num input{width:60px;padding:0 2px;appearance:textfield;-moz-appearance:textfield}.ln.apaga{opacity:.42;pointer-events:none}
.ln .ui-switch{flex:1}
.faixa{flex:none;padding:3px 12px;flex-direction:row;align-items:center;gap:8px}.faixa h4{margin:0}.faixa .soma{flex:1;color:var(--ui-tx-2)}
.cantos{flex:none;display:grid;grid-template-columns:repeat(2,34px);gap:3px;padding:3px;border:1px solid var(--ui-line-2);border-radius:var(--ui-r-sm);background:var(--ui-field)}
.cantos button{height:19px;padding:0;border:1px solid transparent;border-radius:var(--ui-r-sm);background:var(--ui-tile);cursor:pointer}.cantos button:hover{background:var(--ui-tile-h);border-color:var(--ui-ac-line)}
.cantos button.on{background:var(--ui-ac)}.cantos button.on:hover{filter:var(--ui-hov-f)}
.grava{display:inline-flex;gap:5px;flex:none}.grava .hk-record{min-width:112px}
.tecla-hint{min-height:5.4em;margin-top:4px}
.tres{flex:none}.tres button{padding:0 9px!important;min-height:24px;font-size:calc(var(--ui-fs) - 1.5px)}.entry .nome{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
`;
const limpo = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Janela Atalhos da HUD (#1815): Tipo de menu (os cartões e só as opções do tipo escolhido), Botões e Radial e tecla (o que vale em qualquer tipo).
const ponto = (x, y, l = 3.4, c = '') => `<path class="${c}" d="M${x} ${y - l}l${l} ${l}-${l} ${l}-${l}-${l}z"/>`;
const mini = dentro => `<svg viewBox="0 0 72 44" fill="currentColor" aria-hidden="true"><rect x=".5" y=".5" width="71" height="43" rx="2" fill="none" stroke="currentColor" opacity=".6"/>${dentro}</svg>`;
const roda = (n, r, x, y, de = 0, ate = Math.PI * 2, f = 0) => Array.from({ length: n }, (_, i) => { const a = de + (ate - de) * i / (n - f); return ponto((x + r * Math.cos(a)).toFixed(1), (y + r * Math.sin(a)).toFixed(1), 2.8); }).join('');
const TIPOS = {
	open: ['Sempre aberta', 'Os botões ficam na tela', mini([46, 54, 62].map(x => ponto(x, 27)).join('') + [42, 50, 58].map(x => ponto(x, 35)).join('') + ponto(66, 35, 3.8, 'v'))],
	grid: ['Grade', 'Um botão abre a grade', mini(`<rect x="33" y="8" width="33" height="22" rx="1.5" fill="none" stroke="currentColor"/>${[39.5, 49.5, 59.5].map(x => ponto(x, 14) + ponto(x, 24)).join('')}${ponto(64, 37, 3.8, 'v')}`)],
	radial: ['Radial ¼', 'Um botão abre no canto', mini(roda(3, 14, 64, 37, Math.PI, Math.PI * 1.5, 1) + roda(5, 25, 64, 37, Math.PI, Math.PI * 1.5, 1) + ponto(64, 37, 3.8, 'v'))],
	full: ['Radial inteiro', 'Um botão abre a roda', mini(roda(6, 8.5, 36, 22) + roda(12, 16.500, 36, 22) + ponto(64, 37, 3.8, 'v'))],
};
const ln = (nome, controle = '', cls = '') => `<div class="ln ${cls}">${controle ? `<span class="nm">${nome}</span>${controle}` : nome}</div>`;
const num = (attr, min, max, passo) => `<span class="ui-num"><button data-passo="-${passo}" tabindex="-1">−</button><input ${attr} type="number" min="${min}" max="${max}"><button data-passo="${passo}" tabindex="-1">+</button></span>`;
const escolha = (attr, lista) => `<span class="ui-select"><select ${attr}>${lista.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></span>`;
const liga = (attr, nome, dica = '') => `<label class="ui-switch"${dica ? ` title="${dica}"` : ''}><input type="checkbox" ${attr}><i></i>${nome}</label>`;
const ABAS = ['menu', 'botoes', 'radial'];   // settings.pick aceita o nome ou o número
const settings = new GUIComponent('HudButtonSettings', css);
settings.tab = 0;
settings.qual = null;
settings.render = () => `<section id="HudButtonSettings" class="ui-win ui-scope">
<div class="ui-win-title"><span class="ui-title-text">Atalhos da HUD</span><button class="close ui-titlebtn ui-x" title="Fechar (Esc)">×</button></div>
<div class="tabs ui-tabs"></div>
<div class="body tipo-menu"><div class="tipos">${MODOS.map(([v]) => `<button class="tipo" data-modo="${v}">${TIPOS[v][2]}<b>${TIPOS[v][0]}</b><small>${TIPOS[v][1]}</small></button>`).join('')}</div>
<section class="bloco ui-card faixa ln"><h4>Botões deste menu</h4><span class="soma"></span><button class="ui-btn sm escolhe">Escolher</button><button class="ui-btn sm edita-tela">Editar na tela</button></section>
<div class="blocos"><div>
<section class="bloco ui-card"><h4>Lugar na tela</h4>
${ln('Canto', `<span class="cantos">${CANTOS.map(([v, n]) => `<button data-canto="${v}" title="${n}" aria-label="${n}"></button>`).join('')}</span>`)}
${ln('<span class="x-label">Distância do lado</span>', num('name="anchorX"', 0, 2400, 5))}
${ln('<span class="y-label">Distância do alto</span>', num('name="anchorY"', 0, 1600, 5))}</section>
<section class="bloco ui-card de-grade"><h4>Tamanho</h4>
${ln('Colunas', num('name="columns"', 1, MAX_GRID, 1))}
${ln('Linhas', num('name="rows"', 1, MAX_GRID, 1))}
${ln('Encher', '<span class="ui-select"><select name="flow"><option value="rows">Linha por linha</option><option value="columns">Coluna por coluna</option></select></span>', 'so-grade')}</section>
</div><div>
<section class="bloco ui-card de-lista"><h4>Aparência</h4>
${ln('Formato', escolha('data-l="forma"', Object.entries(FORMAS).map(([v, f]) => [v, f.nome])), 'largo')}
${ln('Ícone', num('data-l="ic"', ...LIMITES.ic, 1))}
${ln('Tecla', num('data-l="tc"', ...LIMITES.tc, 1))}
${ln('Folga entre losangos', num('data-l="folga"', ...LIMITES.folga, 1), 'so-los')}
${ln(liga('data-l="fundo"', 'Fundo atrás dos botões'))}</section>
<section class="bloco ui-card de-botao"><h4>Abrir e fechar</h4>
<p class="hint">O botão Atalhos, no canto, abre o menu. Clique fora ou Esc fecha.</p>
${ln(liga('name="pinOpen"', 'Deixar sempre aberto', 'Fica aberto até fechar no botão ou no Esc'), '', 'pin-open')}</section>
</div><div>
<section class="bloco ui-card de-lista"><h4>Abrir e recolher</h4>
${ln(liga('data-l="recolhe"', 'O Menu recolhe a lista', 'O botão Menu, no canto, esconde e mostra os botões que não são fixos'))}
${ln(liga('data-l="sozinha"', 'Recolher ao abrir uma janela'), '', 'so-rec')}
${ln('Botões fixos', escolha('data-l="lado"', Object.entries(LADOS)), 'so-rec')}
${ln('Animação', escolha('data-l="anim"', Object.entries(ANIMS)), 'so-rec')}
${ln('Duração (ms)', num('data-l="vel"', ...LIMITES.vel, 20), 'so-rec so-anim')}</section>
</div></div></div>
<div class="body radial-tecla" hidden><p class="hint">Isto vale em qualquer tipo de menu.</p><div class="blocos">
<section class="bloco ui-card"><h4>Tecla dos atalhos</h4>
${ln('Tecla', '<span class="grava"><button class="hk1"></button><button class="hk2">✕</button></span>')}
${ln('Ela abre', escolha('name="tecla"', Object.entries(TECLAS)), 'largo')}
<p class="hint tecla-hint"></p></section>
<section class="bloco ui-card"><h4>Radial inteiro</h4>
${ln('Abre', `<span class="ui-seg onde-abre">${Object.entries(ONDE_ABRE).map(([v, n]) => `<button data-onde="${v}">${n}</button>`).join('')}</span>`)}
${ln(liga('name="middle"', 'O botão do meio do mouse também abre', 'No mapa. Segurar e soltar em cima de um atalho escolhe'))}
${ln('Botões <small class="sum-full"></small>', '<button class="ui-btn sm edit-full" title="Abre o radial inteiro já em edição">Editar na tela</button>')}</section>
<section class="bloco ui-card"><h4>Radial ¼</h4>
${ln('Botões <small class="sum-quarter"></small>', '<button class="ui-btn sm edit-quarter" title="Abre o radial ¼ já em edição">Editar na tela</button>')}</section></div></div>
<div class="body botoes" hidden><div class="ui-seg qual">${MODOS.map(([v, t]) => `<button data-q="${v}">${{ open: 'Sempre aberta', grid: 'Grade', radial: 'Radial ¼', full: 'Radial inteiro' }[v]}</button>`).join('')}</div>
<p class="hint diz"></p>
<input class="procura" data-ui-search placeholder="Buscar um botão…">
<div class="order ui-panel"></div></div>
<div class="foot ui-win-foot"><span class="count"></span><span class="grow"></span><button class="reset ui-btn"></button></div></section>`;
let gravador = null;   // o gravador da tecla, na aba Radial e tecla
/** As abas: os botões de cada tipo de menu, o lugar e as que outros módulos acrescentam (addPanel). */
function drawPanels(root) {
	const tabs = root.querySelector('.tabs'), list = [['Tipo de menu', root.querySelector('.tipo-menu')], ['Botões', root.querySelector('.botoes')], ['Radial e tecla', root.querySelector('.radial-tecla')]];
	for (const { label, build } of panels) {
		const body = document.createElement('div');
		body.className = 'body';
		body.append(build());
		root.querySelector('.foot').before(body);
		list.push([label, body]);
	}
	settings.pick = qual => {
		const index = typeof qual === 'string' ? Math.max(0, ABAS.indexOf(qual)) : qual;
		settings.tab = index;
		list.forEach(([, body], i) => { body.hidden = i !== index; tabs.children[i].className = i === index ? 'on' : ''; });
		root.querySelector('.foot').hidden = index > 1;
		gravador?.cancel();
		if (settings.__active) settings.refresh();
	};
	list.forEach(([label], i) => {
		const button = document.createElement('button');
		button.textContent = label;
		button.addEventListener('click', () => settings.pick(i));
		tabs.append(button);
	});
	settings.pick(0);
}
settings.init = function () {
	this.draggable('.ui-win-title');
	const root = this.getRoot();
	drawPanels(root);
	root.querySelector('.close').addEventListener('click', () => this.remove());
	root.querySelector('.edit-quarter').addEventListener('click', () => { this.remove(); openEdit('quarter'); });
	root.querySelector('.edit-full').addEventListener('click', () => { this.remove(); openEdit('full'); });
	root.querySelector('[name="tecla"]').addEventListener('change', event => { escolheTecla(event.target.value); this.refresh(); });
	root.querySelector('.onde-abre').addEventListener('click', event => { const b = event.target.closest('button'); if (b) { escolheOnde(b.dataset.onde); this.refresh(); } });
	root.querySelector('.edita-tela').addEventListener('click', () => { const m = mode(); this.remove(); openEdit(m === 'open' ? 'lista' : m === 'full' ? 'full' : 'quarter'); });
	root.querySelector('.escolhe').addEventListener('click', () => { this.qual = mode(); this.pick('botoes'); });
	root.querySelector('.tipos').addEventListener('click', event => { const b = event.target.closest('button'); if (b) { update({ mode: b.dataset.modo, __janela: true }); this.qual = mode(); this.refresh(); } });
	root.querySelector('.cantos').addEventListener('click', event => { const b = event.target.closest('button'); if (b) { update({ corner: b.dataset.canto, __janela: true }); this.refresh(); } });
	// − e + dos números: o mesmo caminho de digitar
	root.addEventListener('click', event => {
		const b = event.target.closest?.('[data-passo]'), campo = b?.parentNode.querySelector('input');
		if (!campo) return;
		campo.value = Math.max(Number(campo.min), Math.min(Number(campo.max), (Number(campo.value) || 0) + Number(b.dataset.passo)));
		campo.dispatchEvent(new Event('change', { bubbles: true }));
	});
	gravador = mountHotkeyControl({ root, record: root.querySelector('.hk1'), clear: root.querySelector('.hk2'), emptyLabel: 'sem tecla', get: teclaRadial.key, set: teclaRadial.set });
	window.addEventListener('ro-hotkey-changed', () => { if (this.__active) this.refresh(); });
	root.querySelector('.tipo-menu').addEventListener('change', event => {
		const k = event.target.dataset.l, v = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
		if (!k) return;
		if (k === 'lado') trocaLado(v); else configura({ [k]: v });
		if (k === 'anim' || k === 'vel') mostra();
		this.refresh();
	});
	for (const key of ['pinOpen', 'middle', 'flow', 'columns', 'rows', 'anchorX', 'anchorY']) {
		root.querySelector(`[name="${key}"]`).addEventListener('change', event => {
			const value = key === 'pinOpen' || key === 'middle' ? event.target.checked : key === 'flow' ? event.target.value : Number(event.target.value);
			const changed = { [key]: value, __janela: true };
			if (key === 'columns') changed.flow = 'rows';
			if (key === 'rows') changed.flow = 'columns';
			update(changed);
			this.refresh();
		});
	}
	root.querySelector('.procura').addEventListener('input', () => this.refresh());
	root.querySelector('.qual').addEventListener('click', event => { const b = event.target.closest('button'); if (b) { this.qual = b.dataset.q; this.refresh(); } });
	const box = root.querySelector('.order');
	const sorter = DragSort.attach(box, { item: '.entry[data-id]', layer: () => root.querySelector('.ui-win'), skip: 'button, .ui-check > i', drop: (id, alvo, depois) => {
		const por = l => l.splice(l.indexOf(alvo) + (depois ? 1 : 0), 0, id);
		if (this.qual === 'open') {
			// solto ao lado de um fixo, vira fixo; ao lado de um que recolhe, passa a recolher
			const g = grupos();
			g.fixos = g.fixos.filter(x => x !== id);
			g.resto = g.resto.filter(x => x !== id);
			por(g.fixos.includes(alvo) ? g.fixos : g.resto);
			guardaGrupos(g);
		} else {
			const vis = visiveis(this.qual).filter(x => x !== id);
			por(vis);
			ordena(this.qual, vis);
		}
		this.refresh();
	} });
	box.addEventListener('click', event => { if (sorter.moved()) { event.preventDefault(); event.stopPropagation(); } }, true);   // soltar em cima do nome não desmarca
	box.addEventListener('click', event => {
		const button = event.target.closest('button[data-move], button[data-edita], button[data-vai]');
		if (!button) return;
		if (button.dataset.vai) { vai(button.dataset.id, button.dataset.vai); this.refresh(); return; }
		if (button.dataset.edita) { this.remove(); openEdit(button.dataset.edita); return; }
		moveBotao(button.dataset.id, Number(button.dataset.move), this.qual);
		this.refresh();
	});
	this.solta = () => sorter.cancel();
	root.querySelector('.reset').addEventListener('click', () => {
		if (this.tab === 0) update(defaultProfile(prefs.corner));
		else if (this.qual === 'open' || this.qual === 'grid') { prefs.listas[this.qual] = { order: [], hidden: [], shown: [], ...(this.qual === 'open' ? { fixos: [...FIXOS], cel: null, outra: 0 } : {}) }; prefs.save(); layout(); }
		this.refresh();
	});
};
const tresDiz = (q, c, uso) => (q === 'open' && c.recolhe ? `O Menu, no canto, recolhe a lista; os de “Sempre” ficam à vista. ${uso}` : '');
settings.refresh = function () {
	const root = this.getRoot();
	const size = shape(visiveis().length);
	const active = profile();
	for (const b of root.querySelectorAll('.cantos button')) b.classList.toggle('on', b.dataset.canto === prefs.corner);
	for (const b of root.querySelectorAll('.tipo')) b.classList.toggle('on', b.dataset.modo === mode());
	root.querySelector('[name="pinOpen"]').checked = !!prefs.pinOpen;
	const radialMode = mode() === 'radial' || mode() === 'full';
	root.querySelector('.pin-open').hidden = mode() === 'full';
	const naTela = mode() === 'open', c = cfg();
	// só os blocos do tipo escolhido; o que não vale agora dentro de um bloco fica apagado, no mesmo lugar
	for (const n of root.querySelectorAll('.de-lista')) n.hidden = !naTela;
	root.querySelector('.de-botao').hidden = naTela;
	root.querySelector('.de-grade').hidden = radialMode;
	root.querySelector('.so-grade').hidden = naTela;
	root.querySelector('.edita-tela').hidden = mode() === 'grid';
	root.querySelector('.escolhe').hidden = radialMode;
	root.querySelector('.soma').textContent = radialMode ? (inMap() ? `${contaVagas(mode() === 'full' ? 'full' : 'quarter').join(' de ')} vagas` : '') : `${visiveis().length} na tela`;
	const apaga = (sel, sim) => { for (const n of root.querySelectorAll(sel)) n.classList.toggle('apaga', sim); for (const n of root.querySelectorAll(`${sel} :is(input, select, button)`)) n.disabled = sim; };
	apaga('.so-rec', !c.recolhe);
	apaga('.so-anim', !c.recolhe || c.anim === 'nada');
	apaga('.so-los', !FORMAS[c.forma].los);
	const t = Hotkeys.label(teclaRadial.key());
	root.querySelector('[name="tecla"]').value = prefs.tecla || 'radial';
	gravador?.refresh();
	root.querySelector('.tecla-hint').textContent = !t ? 'Clique em “sem tecla” e aperte a combinação que quer usar.' : prefs.tecla !== 'lista' ? `${t} abre o radial inteiro em qualquer tipo de menu. Segurar e soltar em cima de um atalho escolhe.`
		: teclaDaLista() ? `${t} abre e recolhe a lista, como o clique no Menu.` : `Agora não há lista que recolhe na tela: ${t} abre o radial inteiro.`;
	for (const n of root.querySelectorAll('[data-l]')) { const v = n.dataset.l === 'ic' ? c.ic || FORMAS[c.forma].ic : c[n.dataset.l]; if (n.type === 'checkbox') n.checked = v; else n.value = v; }
	for (const b of root.querySelectorAll('.onde-abre button')) b.classList.toggle('on', noCentro() === (b.dataset.onde === 'centro'));
	root.querySelector('[name="middle"]').checked = prefs.middle !== false;
	if (inMap()) {
		for (const kind of ['quarter', 'full']) {
			const [used, vagas] = contaVagas(kind), fresh = (prefs.radial?.fresh || []).length;
			root.querySelector(`.sum-${kind}`).textContent = `${used} de ${vagas} vagas` + (fresh ? ` · ${fresh} ${fresh === 1 ? 'novo' : 'novos'} em Disponíveis` : '');
		}
	}
	for (const key of ['flow', 'anchorX', 'anchorY']) root.querySelector(`[name="${key}"]`).value = active[key];
	root.querySelector('.x-label').textContent = `Distância da ${prefs.corner.endsWith('left') ? 'esquerda' : 'direita'}`;
	root.querySelector('.y-label').textContent = `Distância ${prefs.corner.startsWith('top') ? 'do alto' : 'de baixo'}`;
	root.querySelector('[name="columns"]').value = naTela ? dimensao('columns') : size.columns;
	root.querySelector('[name="rows"]').value = naTela ? dimensao('rows') : size.rows;
	const reset = root.querySelector('.reset'), conta = root.querySelector('.count');
	reset.disabled = false;
	reset.textContent = 'Restaurar lugar e tamanho';
	conta.textContent = radialMode ? (inMap() ? `Radial ${mode() === 'full' ? 'inteiro' : '¼'}: ${contaVagas(mode() === 'full' ? 'full' : 'quarter').join(' de ')} vagas` : '')
		: `${visiveis().length} botões · ${size.columns} colunas × ${size.rows} linhas`;
	if (this.tab !== 1) return;

	// aba Botões: cada tipo de menu com os seus
	const q = this.qual ||= mode(), radial = q === 'radial' || q === 'full', box = root.querySelector('.order'), termo = limpo(root.querySelector('.procura').value), rola = box.scrollTop;
	for (const b of root.querySelectorAll('.qual button')) b.classList.toggle('on', b.dataset.q === q);
	const uso = q === mode() ? 'É o menu em uso agora.' : `Agora você usa ${MODOS.find(([v]) => v === mode())[1]}; troque em Tipo de menu.`;
	root.querySelector('.diz').textContent = tresDiz(q, c, uso) || (radial ? `Cada radial tem as suas vagas. ${uso}` : `Esta lista é só da ${q === 'open' ? 'Sempre aberta' : 'Grade'}. ${uso}`);
	root.querySelector('.procura').disabled = radial;
	box.replaceChildren();
	reset.textContent = 'Restaurar esta lista';
	reset.disabled = radial;
	if (radial) {
		const kind = q === 'full' ? 'full' : 'quarter', d = document.createElement('div');
		d.className = 'vagas';
		d.innerHTML = `<div><b>${inMap() ? contaVagas(kind)[0] : 0}</b> de ${inMap() ? contaVagas(kind)[1] : vagasEm(kind)} vagas com botão</div><button class="ui-btn pri" data-edita="${kind}">Editar o radial ${kind === 'full' ? 'inteiro' : '¼'}</button><div>Arraste os botões da lista Disponíveis para as vagas, na ordem que quiser.</div>`;
		box.append(d);
		conta.textContent = '';
		return;
	}
	const uso1 = id => Uso.vezes(id), selo = id => Object.assign(document.createElement('span'), { className: 'uso', textContent: uso1(id) ? `${uso1(id)}×` : '', title: Uso.rotulo(id) });
	const linha = (id, label, key, index, n) => {
		if (termo && !limpo(label).includes(termo)) return;
		const line = document.createElement('div');
		line.className = 'entry';
		if (index >= 0 && !termo) line.dataset.id = id;
		if (index >= 0) line.append(Object.assign(document.createElement('span'), { className: 'pega', textContent: '⋮⋮', title: 'Arraste para mudar a ordem' }));
		if (tres) {
			const onde1 = onde(id), seg = document.createElement('div');
			line.append(Object.assign(document.createElement('span'), { className: 'nome', textContent: label, title: label }), selo(id));
			if (key) line.append(Object.assign(document.createElement('span'), { className: 'key', textContent: key }));
			seg.className = 'tres ui-seg';
			for (const [v, nome, dica] of [['fora', 'Fora', 'Não aparece na lista'], ['recolhe', 'Recolhe', 'Some e volta com o Menu'], ['sempre', 'Sempre', 'Fica sempre à vista, ao lado do Menu']]) {
				const b = Object.assign(document.createElement('button'), { textContent: nome, title: dica, className: onde1 === v ? 'on' : '' });
				b.dataset.vai = v;
				b.dataset.id = id;
				seg.append(b);
			}
			line.append(seg);
			box.append(line);
			return;
		}
		const check = document.createElement('label');
		check.className = 'ui-check';
		check.title = index >= 0 ? 'Tirar da tela' : 'Pôr na tela';
		const show = document.createElement('input');
		show.type = 'checkbox';
		show.checked = index >= 0;
		show.addEventListener('change', () => { setHidden(id, !show.checked, q); this.refresh(); });
		check.append(show, document.createElement('i'), document.createTextNode(label));
		line.append(check, selo(id));
		if (key) line.append(Object.assign(document.createElement('span'), { className: 'key', textContent: key }));
		if (index >= 0) {
			for (const [move, symbol, title] of [[-1, '↑', 'Subir'], [1, '↓', 'Descer']]) {
				const button = Object.assign(document.createElement('button'), { className: 'ui-iconbtn', textContent: symbol, title, disabled: !!termo || index + move < 0 || index + move >= n });
				button.dataset.move = move;
				button.dataset.id = id;
				line.append(button);
			}
		}
		box.append(line);
	};
	const secao = t => box.append(Object.assign(document.createElement('div'), { className: 'sec', textContent: t }));
	const vis = visiveis(q), nomes = new Intl.Collator('pt-BR'), tres = q === 'open' && c.recolhe, g = q === 'open' ? grupos() : null;
	const fora = [...ordered(true, q).filter(e => isHidden(e.id, q)).map(e => [e.id, e.label, keyOf(e)]), ...[...extras().values()].filter(it => !entries.has(it.id)).map(it => [it.id, it.l, it.tecla?.() || ''])].sort((a, b) => uso1(b[0]) - uso1(a[0]) || nomes.compare(a[1], b[1]));   // os que mais se abre primeiro: são os que fazem falta aqui
	const grupo = (titulo, l) => { secao(titulo); l.forEach((id, i) => { const e = entries.get(id); linha(id, e.label, keyOf(e), i, l.length); }); };
	if (tres) { grupo('Sempre à vista, ao lado do Menu', g.fixos); grupo('Recolhem com o Menu: arraste para mudar a ordem', g.resto); } else grupo('Na tela: arraste para mudar a ordem', g ? g.resto : vis);
	secao(`${tres ? 'Fora da lista' : 'Fora da tela: marque para pôr'} · primeiro os que você mais abre`);
	for (const [id, label, key] of fora) linha(id, label, key, -1);
	conta.textContent = `${vis.length} na tela · ${fora.length} fora`;
	box.scrollTop = rola;
};
/** 'botoes' = já na lista do menu em uso. */
settings.open = function (tela) {
	if (!this.__active) this.append();
	this.qual = mode();
	if (tela === 'botoes') this.pick('botoes'); else this.refresh();
	this.focus();
};
settings.onKeyDown = function (event) { if (event.key === 'Escape') { if (this.solta?.()) return false; this.remove(); return false; } return true; };

UIManager.addComponent(settings);
export { settings };
/** Aba extra na janela Atalhos da HUD; chame ao carregar o módulo, antes do prepare(). */
function addPanel(label, build) { panels.push({ label, build }); }
export default { tecla: escolheTecla, config: cfg, configura, abre: abreLista, onde, vai, editar: openEdit, conta, menuEntries: id => menuEntries(entries.get(id)), listas: () => prefs.listas, register, addPanel, layout, update, ordered: () => ordered(), curto, area, onLayout, setCatalog, setFiguras };
