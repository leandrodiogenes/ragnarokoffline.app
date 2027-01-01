/**
 * UI/Components/UiTheme/UiTheme.js — tema global do client (épico 33, #443).
 *
 * - Põe os tokens (UiTokens.css) no <head> e o tema + opções do cartão Aparência no <html> (data-ui-*).
 * - Entrega o kit (UiKit.css): o GUIComponent põe UiTheme.kitStyle() entre o Common.css e a CSS de cada janela;
 *   host próprio (fora do GUIComponent) chama UiTheme.adopt(shadowRoot).
 * - Guarda as escolhas em Preferences 'UiTheme' (localStorage, entra nas cópias do launcher).
 *   Na primeira vez herda o tema que o jogador já tinha escolhido no menu Esc (MenuEsc.prefs.theme).
 * - Quem desenha com cor no JS/canvas: UiTheme.on(fn) para redesenhar e UiTheme.color('--ui-ac') para ler.
 * - Tooltip/aviso com a opção "Sempre escuros": UiTheme.surface(host) põe o tema certo no host.
 * - Chat com tema próprio (opção "Chat"): UiTheme.chatSurface(host) em cada host do chat.
 * - Editores de código com tema próprio (opção "Editores de código", #1035): UiTheme.codeSurface(el) em cada CodeArea.
 * - Tema por widget (#1775): UiTheme.widget(nome, host, base) no widget que nasce com tema próprio; os outros entram sozinhos ao ganhar uma escolha
 *   (setWidget). O jogador escolhe no botão direito do widget → Tema (UI/WidgetSize.js) ou em Esc → Janelas na tela.
 * - Família (#1775): `theme` diz escuro/claro/Windows; `skin` diz a família ('padrao' = Escuro e Claro, 'ouro' = Obsidiana e Marfim). A cor de destaque e a
 *   letra do título são guardadas por família: o padrão da família ouro é o dourado dela e o título serifado.
 * - Janelas clássicas do jogo (opção "Janelas clássicas", épico 38): o GUIComponent chama UiTheme.classic(componente);
 *   a pele mora no ClassicSkin.js/.css e só vale com data-classic no host.
 *
 * Não importa janela nenhuma (é importado pelo GUIComponent). Guia: UI-PADROES.md → "Tema e kit".
 */
import TOKENS from './UiTokens.css?raw';
import KIT from './UiKit.css?raw';
import Preferences from 'Core/Preferences.js';
import { winToast, winResult, clearWinToasts } from './UiToast.js';   // aviso de resultado na janela (#781); as prévias importam direto
import { winConfirm, gameConfirm } from './WinConfirm.js';   // confirmação na janela (#1282) ou por cima do jogo (#1809)
import { attach as classicAttach, watchClient as classicWatchClient } from './ClassicSkin.js';

/** Os quatro temas: [escuro ou claro, família, nome]. */
export const THEMES = { dark: ['dark', 'padrao', 'Escuro'], light: ['light', 'padrao', 'Claro'], obsidiana: ['dark', 'ouro', 'Obsidiana'], marfim: ['light', 'ouro', 'Marfim'] };
export const DEFAULTS = { theme: 'dark', skin: 'padrao', ident: 'strip', fs: 13, title: 'sans', dens: 'normal', tips: 'theme', sb: 'theme', chat: 'app', code: 'app', accent: 'theme', classic: 'theme' };
export const OPTIONS = {
	theme: [['dark', 'Escuro'], ['light', 'Claro'], ['auto', 'Seguir o Windows']],
	skin: [['padrao', 'Escuro e Claro'], ['ouro', 'Obsidiana e Marfim']],
	ident: [['none', 'Mesma para todos'], ['strip', 'Faixa no título'], ['accent', 'Destaque da janela']],
	fs: [[12, '12'], [13, '13'], [14, '14']],
	title: [['sans', 'Mesma fonte'], ['serif', 'Serifado']],
	dens: [['compact', 'Compacta'], ['normal', 'Normal']],
	tips: [['theme', 'Seguem o tema'], ['dark', 'Sempre escuros']],
	sb: [['theme', 'Do tema'], ['game', 'Do jogo']],
	chat: [['app', 'Segue o app'], ['dark', 'Escuro'], ['light', 'Claro'], ['obsidiana', 'Obsidiana'], ['marfim', 'Marfim']],
	code: [['app', 'Segue o app'], ['dark', 'Escuro'], ['light', 'Claro']],
	accent: [['theme', 'Do tema'], ['gold', 'Dourado'], ['blue', 'Azul'], ['green', 'Verde'], ['teal', 'Turquesa'],
		['purple', 'Roxo'], ['pink', 'Rosa'], ['red', 'Vermelho'], ['orange', 'Laranja']],
	classic: [['theme', 'Do tema'], ['game', 'Originais do jogo']],
};

const prefs = Preferences.get('UiTheme', { ...DEFAULTS, migrated: false }, 1.0);
if (!prefs.migrated) {
	// O tema morava nas preferências do menu Esc (épico 31). Lê sem depender do MenuEsc (que importa janelas).
	try {
		const old = JSON.parse(localStorage.getItem('MenuEsc') || 'null');
		if (old && (old.theme === 'light' || old.theme === 'dark')) prefs.theme = old.theme;
	} catch { /* sem preferência antiga */ }
	prefs.migrated = true;
	try { prefs.save(); } catch { /* sem localStorage */ }
}
for (const [k, v] of Object.entries(DEFAULTS)) {
	if (!OPTIONS[k].some(([o]) => String(o) === String(prefs[k]))) prefs[k] = v;
}

// Escolhas que cada família guarda para si: { accent, title } da família ouro em prefs.ouro (as da padrão continuam em prefs.accent e prefs.title).
const OURO = { accent: 'theme', title: 'serif' };
prefs.ouro = { ...OURO, ...(prefs.ouro || {}) };
for (const [k, v] of Object.entries(OURO)) if (!OPTIONS[k].some(([o]) => o === prefs.ouro[k])) prefs.ouro[k] = v;

// Tema escolhido para cada widget: { ShortCut: 'marfim', ... }; 'app' = igual às janelas; sem entrada = o de nascença do widget.
prefs.widgets = Object.fromEntries(Object.entries(prefs.widgets || {}).filter(([, v]) => v === 'app' || v in THEMES));

const listeners = new Set();
const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: light)') : null;
let preview = null; // opções aplicadas sem salvar (teste), por cima das salvas

function current() {
	const o = preview ? { ...prefs, ...preview } : prefs;
	return o.skin === 'ouro' ? { ...o, ...prefs.ouro, ...(preview || {}) } : o;
}
function resolved(o = current()) { return o.theme === 'auto' ? (media?.matches ? 'light' : 'dark') : o.theme; }

function ensureTokens() {
	if (typeof document === 'undefined' || document.getElementById('ui-theme-tokens')) return;
	const st = document.createElement('style');
	st.id = 'ui-theme-tokens';
	st.textContent = TOKENS;
	(document.head || document.documentElement).prepend(st);
}

function apply() {
	if (typeof document === 'undefined') return;
	ensureTokens();
	const o = current(), html = document.documentElement, d = html.dataset;
	d.uiTheme = resolved(o);
	d.uiSkin = o.skin;
	d.uiIdent = o.ident;
	d.uiTitle = o.title;
	d.uiDens = o.dens;
	d.uiTips = o.tips;
	d.uiSb = o.sb;
	d.uiAccent = o.accent; // cor de destaque (#464): paleta --acc-* no UiTokens.css
	html.style.setProperty('--ui-fs', `${Number(o.fs) || 13}px`);
	document.querySelectorAll('[data-ui-surface]').forEach(paintSurface);
	for (const host of chatHosts) paintChat(host);
	for (const el of codeHosts) paintCode(el);
	for (const host of widgetHosts.keys()) paintWidget(host);
	for (const host of classicHosts) paintClassic(host);
	for (const fn of listeners) { try { fn(state()); } catch (e) { console.error('[UiTheme]', e); } }
}

function paintSurface(host) {
	if (current().tips === 'dark') host.setAttribute('data-ui-theme', 'dark');
	else host.removeAttribute('data-ui-theme');
}

// Hosts do chat (janela principal e abas destacadas): tema próprio, opção "Chat" do Aparência (#477).
const chatHosts = new Set();
function chatTheme(o = current()) { return THEMES[o.chat]?.[0] || resolved(o); }
// Host fora da tela (aba destacada fechada) continua na lista: ao voltar já está no tema certo. São poucos.
function paintChat(host) { paintHost(host, current().chat); }

// Editores de código (CodeArea do kit, #1035): tema próprio, opção "Editores de código" do Aparência, como a do chat.
const codeHosts = new Set();
function codeTheme(o = current()) { return o.code === 'dark' || o.code === 'light' ? o.code : resolved(o); }
// O campo mora num shadow root, com uma cópia dos tokens: ali a família do <html> não chega pelo seletor e precisa estar no próprio elemento.
function paintCode(el) { el.setAttribute('data-ui-theme', codeTheme()); el.setAttribute('data-ui-skin', current().skin); }

/**
 * Põe um tema num host: uma chave de THEMES (escuro/claro, família, destaque e título dela), 'escuro' ou 'claro' (da família das janelas) ou 'app'
 * (igual às janelas). `escuro` = true não deixa ficar claro (texto solto sobre o jogo).
 */
function paintHost(host, v, escuro = false) {
	const o = current(), t = THEMES[v], own = t && (t[1] === 'ouro' ? prefs.ouro : prefs);
	const at = { theme: escuro ? 'dark' : t ? t[0] : v === 'escuro' ? 'dark' : v === 'claro' ? 'light' : resolved(o), skin: t?.[1], accent: own?.accent, title: own?.title };
	for (const [k, x] of Object.entries(at)) {
		if (x) { if (host.getAttribute(`data-ui-${k}`) !== x) host.setAttribute(`data-ui-${k}`, x); } else host.removeAttribute(`data-ui-${k}`);
	}
}
// Widgets com tema próprio (#1775): host -> { name, base, escuro }. Nome sem a versão (BasicInfoV5 é BasicInfo), como no WidgetSize.
const widgetHosts = new Map();
const widgetName = n => String(n || '').replace(/V\d+$/, '');
function paintWidget(host) {
	const w = widgetHosts.get(host);
	paintHost(host, prefs.widgets[w.name] || w.base, w.escuro);
	if (classicHosts.has(host)) paintClassic(host);
}

// Janelas clássicas do jogo com a pele do tema (épico 38): data-classic="dark|light" liga a pele; sem ele, original.
const classicHosts = new Set();
function paintClassic(host) {
	const o = current();
	if (o.classic === 'theme') host.setAttribute('data-classic', widgetHosts.has(host) ? host.getAttribute('data-ui-theme') : resolved(o)); else host.removeAttribute('data-classic');
	if (o.sb === 'theme') host.setAttribute('data-cs-sb', ''); else host.removeAttribute('data-cs-sb');
}

function state() { return { ...current(), resolved: resolved(), chatResolved: chatTheme(), codeResolved: codeTheme() }; }

/**
 * Campo numérico com máscara de milhar (1.234.567). O `value` do campo continua devolvendo só os dígitos ("1234567"),
 * então `+input.value` e `input.value = String(n)` seguem funcionando no código da janela. Vira type="text" com
 * teclado numérico; `max` (opcional) corta o que passar. Chamar de novo no mesmo campo não faz nada.
 */
const VALOR = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
const milhar = d => d.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
function numMask(input, opts = {}) {
	if (!input || input.__numMask) return input;
	input.__numMask = true;
	const max = opts.max ?? (input.max ? +input.max : 0);
	const inicial = VALOR.get.call(input).replace(/\D/g, '');
	input.type = 'text';
	input.inputMode = 'numeric';
	input.autocomplete = 'off';
	input.classList.add('ui-nummask');
	const limpa = t => {
		let d = String(t ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
		const m = input.__numMax ?? max;
		if (m && d && +d > m) d = String(m);
		return d;
	};
	Object.defineProperty(input, 'value', {
		configurable: true,
		get() { return VALOR.get.call(this).replace(/\D/g, ''); },
		set(v) { VALOR.set.call(this, milhar(limpa(v))); },
	});
	// "max" do campo continua valendo (a janela muda o teto da quantidade conforme o item)
	Object.defineProperty(input, 'max', {
		configurable: true,
		get() { return input.__numMax ? String(input.__numMax) : ''; },
		set(v) { input.__numMax = +v || 0; },
	});
	input.addEventListener('input', () => {
		const bruto = VALOR.get.call(input), pos = input.selectionStart ?? bruto.length;
		const antes = bruto.slice(0, pos).replace(/\D/g, '').length;   // dígitos à esquerda do cursor
		const novo = milhar(limpa(bruto));
		if (novo === bruto) return;
		VALOR.set.call(input, novo);
		let i = 0, n = 0;
		while (i < novo.length && n < antes) { if (/\d/.test(novo[i])) n++; i++; }
		input.setSelectionRange(i, i);
	}, true);   // antes dos ouvintes da janela: eles já leem o valor arrumado
	input.addEventListener('keydown', e => {
		if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
		e.preventDefault();
		const v = Math.max(+(opts.min ?? 0), (+input.value || 0) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 100 : 1));
		input.value = String(v);
		input.dispatchEvent(new Event('input', { bubbles: true }));
	});
	input.value = inicial;
	return input;
}

/** Folha do kit, criada na primeira janela (kitSheet). */
let kitSheetCache = null;

/**
 * Atalho de salvar (Ctrl+S, #1168): o campo que está sendo digitado só entrega o valor ao perder o foco (`change`). Isto entrega agora e
 * devolve o foco, sem rolar. Chame antes de conferir se há mudança. Devolve uma função para chamar depois de salvar: a tela desliga os campos
 * enquanto grava, e o cursor volta para onde estava (se o jogador não foi para outro campo).
 */
function commitField(root) {
	let el = root?.activeElement;
	while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
	if (!el?.blur || !el.matches?.('input, textarea, select, [contenteditable]')) return () => {};
	const back = () => { if (el.isConnected && !el.disabled && !root.activeElement) el.focus({ preventScroll: true }); };
	el.blur();
	back();
	return back;
}

/** Copia texto. Promise<boolean>. Sem a API de área de transferência, usa um textarea. */
function copyText(text) {
	const fallback = () => {
		const area = document.createElement('textarea');
		area.value = text;
		area.setAttribute('readonly', '');
		area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
		document.body.appendChild(area);
		area.select();
		let ok = false;
		try {
			ok = document.execCommand('copy');
		} catch (_e) {
			ok = false;
		}
		area.remove();
		return ok;
	};
	try {
		if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true, () => fallback());
	} catch (_e) {
		/* cai no textarea */
	}
	return Promise.resolve(fallback());
}

/** Copia uma imagem PNG. Promise<boolean>. Aceita a Promise dela: chame direto no clique e deixe carregar, senão o navegador recusa a cópia (#1859). */
function copyImage(png) {
	try {
		return navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]).then(() => true, () => false);
	} catch (_e) {
		return Promise.resolve(false);   // sem a API (endereço que não é deste PC)
	}
}

const UiTheme = {
	DEFAULTS,
	/** Copia um texto para a área de transferência: UiTheme.copyText(texto).then(ok => ...). */
	copyText,
	/** Copia uma imagem PNG (Blob ou Promise dele): UiTheme.copyImage(png).then(ok => ...). */
	copyImage,
	/** Antes de salvar por atalho: entrega o valor do campo que está com o foco (commitField no topo). */
	commitField,
	/** Máscara de milhar num campo de número: UiTheme.numMask(input, { max, min }). */
	numMask,
	/** Aviso de resultado na janela: UiTheme.winToast(MinhaJanela, 'Salvo.', 'ok' | 'bad' | 'warn'). Guia: UI-PADROES.md. */
	winToast,
	/** A janela está na tela? E `a` está na frente de `b`? Para decidir quem recebe um item quando duas janelas aceitam. */
	shown: c => !!(c?.__active && c._host?.isConnected && c._host.style.display !== 'none'),
	inFront(a, b) {
		const z = c => Number(c?._host?.style.zIndex) || 50;
		return z(a) !== z(b) ? z(a) > z(b) : !!(b._host.compareDocumentPosition(a._host) & Node.DOCUMENT_POSITION_FOLLOWING);
	},
	/** O mesmo, a partir do tom da mensagem da janela (#782): UiTheme.winResult(win, texto, 'good' | 'error' | 'warn' | 'info'); sem tom não mostra. */
	winResult,
	/** Confirmação dentro da janela: if (await UiTheme.winConfirm(MinhaJanela, { title, text, ok, danger })) { ... } */
	winConfirm,
	/** A mesma pergunta sem janela, por cima do jogo (#1809): await UiTheme.gameConfirm({ title, text, ok, alt }) -> true | 'alt' | false. */
	gameConfirm: opcoes => gameConfirm(opcoes, sombra => sombra.append(UiTheme.kitStyle())),
	/** Tira os avisos que ainda estão na janela. */
	clearWinToasts,
	OPTIONS,
	prefs,
	/** Opções salvas mais o tema já resolvido ('auto' vira 'dark'/'light'). */
	get: state,
	/** 'dark' | 'light' em uso agora. */
	theme: () => resolved(),
	/** 'padrao' | 'ouro' em uso agora. Só para quem desenha fora da CSS; janela lê tokens. */
	skin: () => current().skin,
	isLight: () => resolved() === 'light',
	/** Muda e salva uma ou mais opções: UiTheme.set({ theme: 'light' }). */
	set(changes) {
		for (const [k, v] of Object.entries(changes || {})) {
			if (!(k in DEFAULTS)) continue;
			const opt = OPTIONS[k].find(([o]) => String(o) === String(v));
			if (opt) (prefs.skin === 'ouro' && k in OURO ? prefs.ouro : prefs)[k] = opt[0];
		}
		prefs.save();
		apply();
	},
	/** Volta tudo ao padrão (o tema e a família ficam). */
	reset() { const { theme, skin } = prefs; Object.assign(prefs, DEFAULTS, { theme, skin, ouro: { ...OURO } }); prefs.save(); apply(); },
	/** Aplica sem salvar (teste/print); preview(null) volta às salvas. */
	preview(changes) { preview = changes ? { ...changes } : null; apply(); },
	/** Avisado a cada mudança (tema, letra, densidade...). Devolve a função que desliga. */
	on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
	/** Valor de um token no <html>, ou no elemento dado (que pode estar num host com tema próprio). */
	color(name, el) {
		try { return getComputedStyle(el || document.documentElement).getPropertyValue(name).trim(); } catch { return ''; }
	},
	/** Um <style> com o kit. O GUIComponent põe logo depois do Common.css do jogo e antes da CSS da janela (ordem que faz
	 *  a janela vencer o kit e o kit vencer o Common.css; ver o cabeçalho do UiKit.css). */
	kitStyle() {
		const st = document.createElement('style');
		st.setAttribute('data-ui-kit', '');
		st.textContent = KIT;
		return st;
	},
	/** O kit como CSSStyleSheet, uma só para todas as janelas: o GUIComponent adota as folhas (Common.css, kit, CSS da
	 *  janela, nessa ordem) quando o navegador deixa. */
	kitSheet() {
		if (!kitSheetCache) {
			kitSheetCache = new CSSStyleSheet();
			kitSheetCache.replaceSync(KIT);
		}
		return kitSheetCache;
	},
	/** Host próprio (fora do GUIComponent): põe o kit no começo do shadow root, antes da CSS do host. Idempotente. */
	adopt(root) {
		if (root && !root.querySelector?.('style[data-ui-kit]')) root.prepend(UiTheme.kitStyle());
		return root;
	},
	/** true se o tooltip/aviso está claro agora (tema claro e "Tooltips e avisos: Seguem o tema"). */
	tipLight() { const o = state(); return o.resolved === 'light' && o.tips !== 'dark'; },
	/**
	 * Cor que veio pensada para fundo escuro (cor de rank, de elemento, de grupo, de canal) lida num fundo claro:
	 * no claro escurece mantendo o matiz; no escuro devolve igual. { tip: true } usa o estado do tooltip (tipLight).
	 */
	ink(color, { tip = false } = {}) {
		const light = tip ? UiTheme.tipLight() : resolved() === 'light';
		const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(color || '').trim());
		if (!light || !m) return color;
		const h = m[1].length === 3 ? m[1].replace(/./g, c => c + c) : m[1];
		let [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
		const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
		const target = (max - min) < 0.12 ? 0.3 : 0.38;
		if (l <= target) return color;
		const k = target / l;
		return '#' + [r, g, b].map(v => Math.round(Math.min(1, v * k) * 255).toString(16).padStart(2, '0')).join('');
	},
	/** 'dark' | 'light' dos editores de código agora (opção "Editores de código": segue o app ou fixo). */
	codeTheme: () => codeTheme(),
	/**
	 * Editor de código (o CodeArea chama ao montar): o elemento ganha data-ui-theme com o tema dos editores e acompanha as
	 * mudanças. Os tokens do tema valem pelo seletor [data-ui-theme] (o CodeArea põe os blocos do UiTokens no root dele).
	 * Devolve a função que tira o elemento da lista (CodeArea.destroy).
	 */
	codeSurface(el) {
		if (!el) return () => {};
		codeHosts.add(el);
		paintCode(el);
		return () => codeHosts.delete(el);
	},
	THEMES,
	/**
	 * Widget com tema de nascença: `base` = 'app' (igual às janelas), 'escuro' ou 'claro' (da família das janelas) ou uma chave de THEMES. A escolha do
	 * jogador vence. `escuro` = true: nunca claro. Pode ser chamado a cada desenho: sem mudança não faz nada.
	 */
	widget(name, host, base = 'app', escuro = false) {
		const w = widgetHosts.get(host);
		if (!host || (w && w.base === base && w.escuro === escuro)) return host;
		widgetHosts.set(host, { name: widgetName(name), base, escuro });
		paintWidget(host);
		return host;
	},
	/** O tema que vale agora no widget: uma chave de THEMES ou 'app'. */
	widgetTheme(name) {
		const v = prefs.widgets[name] || [...widgetHosts.values()].find(w => w.name === name)?.base || 'app', ouro = current().skin === 'ouro';
		return v === 'escuro' ? (ouro ? 'obsidiana' : 'dark') : v === 'claro' ? (ouro ? 'marfim' : 'light') : v;
	},
	/** Muda e guarda o tema de um widget; null volta ao de nascença. `hosts`: os da janela dele que ainda não têm tema próprio. */
	setWidget(name, v, hosts = []) {
		if (v === 'app' || v in THEMES) prefs.widgets[name] = v; else delete prefs.widgets[name];
		prefs.save();
		for (const h of hosts) if (h && !widgetHosts.has(h)) widgetHosts.set(h, { name, base: 'app', escuro: false });
		for (const [h, w] of widgetHosts) if (w.name === name) paintWidget(h);
		for (const fn of listeners) { try { fn(state()); } catch (e) { console.error('[UiTheme]', e); } }
	},
	/** 'dark' | 'light' do chat agora (opção "Chat": segue o app ou fixo). */
	chatTheme: () => chatTheme(),
	/**
	 * Host do chat (principal ou aba destacada): ganha data-ui-theme com o tema do chat e acompanha as mudanças.
	 * O CSS do chat testa o tema com :host([data-ui-theme="light"]), nunca com o <html> (o app pode estar no outro tema).
	 */
	chatSurface(host) {
		if (!host) return host;
		chatHosts.add(host);
		paintChat(host);
		return host;
	},
	/**
	 * Janela clássica do jogo (chamado pelo GUIComponent depois de montar cada janela): se for clássica, ganha a pele do
	 * tema (ClassicSkin) e passa a seguir a opção "Janelas clássicas". Devolve true se ganhou.
	 */
	classic(comp) {
		// Toda janela passa aqui depois de montar: input marcado com data-ui-search vira o campo de busca do kit (#555).
		if (comp?._host && prefs.widgets[widgetName(comp.name)]) UiTheme.widget(comp.name, comp._host);   // widget com tema escolhido (#1775)
		try { UiTheme.searchAll(comp?._container); } catch (e) { console.error('[UiTheme] busca', comp?.name, e); }
		try {
			return classicAttach({ name: comp?.name, host: comp?._host, shadow: comp?._shadow, container: comp?._container },
				host => { classicHosts.add(host); paintClassic(host); });
		} catch (e) { console.error('[UiTheme] pele clássica', comp?.name, e); return false; }
	},
	/** O GUIComponent passa o Client quando carrega: a pele anota o nome do arquivo de cada imagem do jogo (data-cs-bm). */
	watchClient(Client) { try { classicWatchClient(Client); } catch (e) { console.error('[UiTheme] watchClient', e); } },
	/**
	 * Campo de busca do kit (o único: lupa, campo e "×" dentro de label.ui-search). Recebe o <input> já criado (com
	 * placeholder e listeners) e devolve o label; se o input já estiver na página, troca sozinho. Input criado por JS:
	 * insira o que esta função devolve. O "×" limpa e dispara 'input' (quem ouve o input não muda nada) e só aparece com
	 * texto (CSS :placeholder-shown, então vale também quando o código zera o value). { clear: false } = sem o "×".
	 * No HTML: <input data-ui-search> e o GUIComponent embrulha ao montar (searchAll). Guia: UI-PADROES.md → "Campo de busca".
	 */
	search(input, { clear = true } = {}) {
		if (!input) return input;
		if (input.parentElement?.classList.contains('ui-search')) return input.parentElement;
		const box = document.createElement('label');
		box.className = 'ui-search';
		box.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" stroke-width="1.6"/>'
			+ '<path d="M11 11l4 4" stroke="currentColor" stroke-width="1.6"/></svg>';
		if (!input.placeholder) input.placeholder = ' ';
		input.removeAttribute('data-ui-search');
		input.parentNode?.replaceChild(box, input);
		box.append(input);
		if (clear) {
			const clr = document.createElement('button');
			clr.type = 'button'; clr.className = 'clr'; clr.title = 'Limpar'; clr.textContent = '×';
			clr.addEventListener('mousedown', e => e.preventDefault()); // não tira o foco do campo
			clr.addEventListener('click', e => {
				e.preventDefault();
				input.value = '';
				input.dispatchEvent(new Event('input', { bubbles: true }));
				input.focus();
			});
			box.append(clr);
		}
		return box;
	},
	/** Embrulha todo <input data-ui-search> dentro de root (HTML da janela ou trecho montado depois por innerHTML). */
	searchAll(root) {
		root?.querySelectorAll?.('input[data-ui-search]').forEach(i => UiTheme.search(i));
		return root;
	},
	/** Host de tooltip/aviso/menu: segue a opção "Tooltips e avisos" (sempre escuros ou o tema). */
	surface(host) {
		if (!host) return host;
		host.setAttribute('data-ui-surface', '');
		paintSurface(host);
		return host;
	},
};

// Switch, caixa de marcar e botão de opção largam o foco depois do clique (#1736), em toda janela: com o foco preso neles, o jogo achava que
// o jogador estava digitando (atalhos mudos) e o espaço alternava a opção de novo. Quem chega pelo teclado (Tab, espaço) fica com o foco.
let byPointer = false;
window.addEventListener('pointerdown', () => { byPointer = true; }, true);
window.addEventListener('keydown', () => { byPointer = false; }, true);
window.addEventListener('click', event => {
	const input = event.composedPath()[0];
	if (byPointer && input?.tagName === 'INPUT' && (input.type === 'checkbox' || input.type === 'radio')) setTimeout(() => input.blur(), 0);
}, true);

media?.addEventListener?.('change', () => { if (current().theme === 'auto') apply(); });
// Janelas clássicas (épico 38): registra o nome de cada imagem do jogo o quanto antes. O GUIComponent também chama
// watchClient ao carregar as dependências, mas algumas janelas (Quests) carregam imagens antes disso.
import('Core/Client.js').then(m => classicWatchClient(m.default)).catch(() => { /* sem Client (página de teste) */ });
apply();
globalThis.__uiTheme = UiTheme;

export default UiTheme;
