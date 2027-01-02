/**
 * UI/WidgetSize.js — tamanho em % de cada widget da tela, lembrado por tamanho de tela (#1753), e o tema de cada um (#1775).
 *
 * O jogador muda clicando com o botão direito no widget (Tamanho: − 125% +) ou em Esc → Janelas na tela, que lista todos.
 * Quem guarda é o UI/WindowPlace.js (`Posicoes.telas[...].escalas`) e quem desenha é o UI/UIScale.js; aqui ficam a lista, o menu e
 * o clique direito. Janela comum (Mochila, Kafra, Mercado...) não entra: já muda de tamanho pelas bordas (WinResize).
 *
 * Widget novo:
 *   1. ponha o componente no SCALABLE do UIScale.js (o instalador dele) e em WIDGETS, com o nome que o jogador reconhece;
 *   2. toda conta que passa de pixels da tela para dentro do widget (clientX, getBoundingClientRect → width, colunas) divide por
 *      `component.scale`. O left/top do host é em pixels da tela e NÃO se divide;
 *   3. entradas próprias no menu do botão direito: `WidgetSize.extras.MeuWidget = () => [...]`;
 *   4. widget com clique direito próprio no fundo junta `...WidgetSize.entries('MeuWidget')` ao menu dele.
 * O tema (Igual às janelas, Escuro, Claro, Obsidiana, Marfim) entra sozinho em todo widget da lista e vale em todas as telas; quem guarda e pinta é o
 * UiTheme (`setWidget`). Para mudar as cores, o widget só precisa usar os tokens.
 * Widget que já guarda o próprio tamanho (barra do Grupo): WidgetSize.adapt(nome, { get, set, off }).
 */
import UIManager from 'UI/UIManager.js';
import WindowPlace from 'UI/WindowPlace.js';
import { SCALE, cleanScale } from 'UI/WindowPlaceMath.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';

/** Os widgets e o nome que o jogador reconhece, na ordem da lista de Esc → Janelas na tela. */
export const WIDGETS = Object.freeze({
	DadosBasicos: 'Dados básicos com retrato',
	BasicInfo: 'Informações básicas (janela do jogo)',
	ShortCut: 'Barra de atalhos',
	HudDock: 'Atalhos da HUD',
	GrupoWidget: 'Barra do Grupo',
	ResumoCaca: 'Resumo da Caça',
	LootCounter: 'Contador de Loot',
	LootFiltro: 'Filtro de Loot',
	DpsStrip: 'Faixa do DPS',
	AlvoWidget: 'Alvo do Auto Caça',
	StatusIcons: 'Barra de buffs',
	ViagemPilula: 'Pílula da Viagem',
	CacadasTracker: 'Caçadas',
	CacadasMvpTracker: 'MVPs favoritos',
	CacadasAbates: 'MVPs por abates',
	CacadasArena: 'Arena de MVPs',
	GuiaClasseWidget: 'Widget da classe',
	GuiaQuestsWidget: 'Guia de Quests',
	DungeonTrack: 'Dungeons',
	DungeonLuta: 'Luta da dungeon',
	HalloweenTracker: 'Halloween Town',
});
/** O nome de um elemento na lista: a janela do jogo tem versão no nome (BasicInfoV5 é BasicInfo). */
const nameOf = id => String(id).replace(/V\d+$/, '');
const own = new Map();   // widgets que guardam o próprio tamanho

/** `get()` devolve o tamanho em %, `set(n)` muda e guarda; `off()` devolve por que agora não dá para mudar, ou ''. */
export function adapt(name, { get, set, off = () => '' }) { own.set(name, { get, set, off }); }
export const get = name => own.get(name)?.get() ?? WindowPlace.scale(name);
export const off = name => own.get(name)?.off() || '';
export function set(name, value) {
	const n = cleanScale(value), o = own.get(name);
	if (n === get(name) || off(name)) return get(name);
	if (o) o.set(n); else WindowPlace.setScale(name, n);
	return get(name);
}
/** Todos de volta a 100%, nesta tela. */
export function resetAll() { for (const name of Object.keys(WIDGETS)) set(name, 100); }

/** Os temas que um widget pode ter: [chave, nome]. */
export const TEMAS = [['app', 'Igual às janelas'], ...Object.entries(UiTheme.THEMES).map(([k, t]) => [k, t[2]])];
export const theme = name => UiTheme.widgetTheme(name);
export function setTheme(name, v) {
	UiTheme.setWidget(name, v, Object.values(UIManager.components).filter(c => c?._host && nameOf(c.name) === name).map(c => c._host));
}

/** Entradas a mais no menu de um widget: `extras.MeuWidget = () => [...]`, antes das de tamanho (#1761). */
export const extras = {};
/** As entradas de tema e tamanho para o menu do botão direito (PopupMenu). */
export function entries(name) {
	return [
		...(extras[name]?.() || []),
		{ label: 'Tema', icon: '◐', submenu: () => TEMAS.map(([v, label]) => ({ label, checked: theme(name) === v, stay: true, action: () => setTheme(name, v) })) },
		{ label: 'Tamanho', disabled: !!off(name), hint: off(name), stepper: { ...SCALE, base: 100, suffix: '%', get: () => get(name), set: n => set(name, n) } },
		{ label: 'Tema e tamanho de todos os widgets…', icon: '▦', action: () => UIManager.getComponent('PosicoesWindow').open() },
	];
}

/** O menu do botão direito de um widget; `opts` = as do PopupMenu (`flip`: ao lado de um slot, #1921). */
export const menu = (name, x, y, opts) => PopupMenu.open(x, y, () => [{ title: WIDGETS[name] }, ...entries(name)], opts);

// Clique direito em qualquer widget da lista, onde ele não tem um menu próprio (quem tem para o evento ou chama preventDefault).
document.addEventListener('contextmenu', e => {
	if (e.defaultPrevented) return;
	const path = e.composedPath(), host = path.find(n => n.shadowRoot && Object.hasOwn(WIDGETS, nameOf(n.id)));
	if (!host || path[0].closest?.('input, textarea, select')) return;
	e.preventDefault();
	if (UIManager.components[host.id]?._cancelDrag) return;   // dedo parado no meio de um arraste
	menu(nameOf(host.id), e.clientX, e.clientY);
});

const WidgetSize = { WIDGETS, SCALE, adapt, get, set, off, resetAll, entries, menu, extras, TEMAS, theme, setTheme };
export default WidgetSize;
