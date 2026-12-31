/**
 * CodeArea — campo de código com cores, números de linha e autocompletar, componente do kit (#1034). Sobre o CodeMirror 6
 * (vendor/codemirror.js, MIT; receita em vendor/README.md). Primeiro uso: os scripts da aba Bônus do Editor de itens.
 *
 *   import CodeArea from 'UI/Components/UiTheme/CodeArea.js';
 *   const ed = CodeArea.attach(caixa, {
 *     value: '', placeholder: '(vazio)', lang: 'rathena',          // única linguagem por enquanto: script do rAthena
 *     onChange: text => ..., onFocus: () => ...,
 *     completions: () => [{ label: 'bAtkRate', detail: 'bonus bAtkRate,n;', info: 'ATK + n%', apply: 'bonus bAtkRate,n;', type: 'bonus' }],
 *   });
 *   ed.value                 // texto atual
 *   ed.set(text)             // troca o texto (sem chamar onChange; o Ctrl+Z não volta para o anterior)
 *   ed.insert(text)          // no cursor, no lugar da seleção (chama onChange)
 *   ed.selectLine(n)         // seleciona a linha n (1 = primeira) e rola só o editor até ela
 *   ed.markError(n)          // pinta a linha n de erro (0 tira)
 *   ed.setDisabled(bool)     // só leitura e apagado
 *   ed.setPlaceholder(text)  ed.focus()  ed.destroy()
 *
 * - Tema: a opção "Editores de código" de Esc → Aparência → Sobre o jogo (segue o app, escuro ou claro; #1035).
 * - Cores só por tokens do tema, no estilo do VS Code: palavra-chave (if, else) --ui-trait,
 *   comando (bonus, getrefine) --ui-warn, bônus (bAtkRate) --ui-info, constante (Ele_Fire) verde-azulado (mistura de --ui-info e --ui-ok),
 *   número --ui-ok, texto entre aspas --ui-bad, comentário --ui-tx-3, variável --ui-tx-2.
 * - Teclas digitadas aqui não vão para o jogo (como num <textarea>); o Esc fecha primeiro a lista de sugestões e só depois chega à
 *   janela. Atalhos da janela no HotkeyHub (Ctrl+W, Ctrl+Tab) continuam valendo.
 * - Funciona dentro do shadow root das janelas (o CodeMirror põe a CSS dele no root do campo).
 * - Tab indenta (Shift+Tab tira); Ctrl+Espaço abre as sugestões; Ctrl+Z / Ctrl+Y desfazem e refazem.
 * - Ctrl+F (com o foco no campo) abre a busca e troca do próprio campo, por cima do texto (não empurra nada), em português;
 *   Enter/Shift+Enter passam, Esc fecha (o campo é uma camada do EscapeRouter, globalThis.__escapeLayers). Quem tem um Ctrl+F da janela no HotkeyHub devolve false quando o foco está num CodeArea
 *   (CodeArea.hasFocus(root)) para a tecla chegar aqui.
 * Visual: `.ui-code` no UiKit.css (borda, fundo, foco e a linha de erro).
 */
import {
	EditorState, StateEffect, StateField, Compartment, EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter,
	drawSelection, placeholder as cmPlaceholder, Decoration, defaultKeymap, history, historyKeymap, indentWithTab, StreamLanguage,
	syntaxHighlighting, HighlightStyle, bracketMatching, indentOnInput, autocompletion, completionKeymap, completionStatus, closeCompletion, closeBrackets,
	closeBracketsKeymap, search, searchKeymap, searchPanelOpen, closeSearchPanel, highlightSelectionMatches, tags,
} from './vendor/codemirror.js';
import UiTheme from './UiTheme.js';
import TOKENS from './UiTokens.css?raw';

// Tema próprio dos editores (#1035): o campo ganha data-ui-theme (UiTheme.codeSurface) e os blocos de tema do UiTokens entram
// uma vez no root dele (o seletor do <head> não entra no shadow root das janelas).
const THEMES = String(TOKENS).slice(Math.max(0, String(TOKENS).indexOf('[data-ui-theme="dark"]')));
const withThemes = new WeakSet();
function themeRoot(root) {
	if (!root || withThemes.has(root)) return;
	withThemes.add(root);
	const st = document.createElement('style');
	st.dataset.codeThemes = '';
	st.textContent = THEMES;
	(root === document ? document.head : root).append(st);
}

// ---------------------------------------------------------------- linguagem: script do rAthena (item, NPC)
const KW = new Set(['if', 'else', 'for', 'while', 'do', 'end', 'return', 'break', 'continue', 'switch', 'case', 'default', 'goto', 'function',
	'callsub', 'callfunc', 'set', 'setarray', 'cleararray', 'copyarray', 'freeloop', 'true', 'false']);
const rathena = StreamLanguage.define({
	name: 'rathena',
	startState: () => ({ comment: false }),
	token(stream, st) {
		if (st.comment) {
			if (stream.skipTo('*/')) { stream.next(); stream.next(); st.comment = false; } else stream.skipToEnd();
			return 'cmt';
		}
		if (stream.eatSpace()) return null;
		if (stream.match('//')) { stream.skipToEnd(); return 'cmt'; }
		if (stream.match('/*')) { st.comment = true; return 'cmt'; }
		if (stream.match(/^"(?:[^"\\]|\\.)*"?/)) return 'str';
		if (stream.match(/^0x[0-9a-fA-F]+/) || stream.match(/^\d+/)) return 'num';
		if (stream.match(/^(?:\.@|\.|@|\$@|\$|#{1,2}|')[A-Za-z_]\w*\$?/)) return 'var';
		if (stream.match(/^[A-Za-z_]\w*\$?/)) {
			const w = stream.current();
			if (KW.has(w)) return 'kw';
			if (/^b[A-Z]\w*$/.test(w)) return 'bonus';
			if (/[A-Z]/.test(w) && /_/.test(w)) return 'const';   // Ele_Fire, RC_DemiHuman, HAT_EF_X, SC_ENDURE
			if (/^[a-z][a-z0-9_]*$/.test(w)) return 'cmd';         // bonus, autobonus, sc_start, getrefine...
			return null;
		}
		stream.next();
		return null;
	},
	tokenTable: {
		kw: tags.keyword, cmd: tags.function(tags.variableName), bonus: tags.propertyName, const: tags.constant(tags.name),
		var: tags.special(tags.variableName), num: tags.number, str: tags.string, cmt: tags.comment,
	},
	languageData: { commentTokens: { line: '//', block: { open: '/*', close: '*/' } }, closeBrackets: { brackets: ['(', '[', '{', '"'] } },
});
const LANGS = { rathena };

const colors = HighlightStyle.define([
	// nada da cor de destaque (--ui-ac): ela é escolha do jogador e no claro cai no mesmo azul dos bônus
	{ tag: tags.keyword, color: 'var(--ui-trait)', fontWeight: '600' },
	{ tag: tags.function(tags.variableName), color: 'var(--ui-warn)' },
	{ tag: tags.propertyName, color: 'var(--ui-info)' },
	{ tag: tags.constant(tags.name), color: 'color-mix(in srgb, var(--ui-info) 50%, var(--ui-ok))' },
	{ tag: tags.special(tags.variableName), color: 'var(--ui-tx-2)', fontStyle: 'italic' },
	{ tag: tags.number, color: 'var(--ui-ok)' },
	{ tag: tags.string, color: 'var(--ui-bad)' },
	{ tag: tags.comment, color: 'var(--ui-tx-3)', fontStyle: 'italic' },
]);
const theme = EditorView.theme({
	'&': { height: '100%', color: 'var(--ui-tx)', backgroundColor: 'transparent', fontSize: 'calc(var(--ui-fs) - 1px)' },
	'&.cm-focused': { outline: 'none' },
	'.cm-scroller': { fontFamily: 'var(--ui-mono)', lineHeight: '1.45', overflow: 'auto' },
	'.cm-content': { caretColor: 'var(--ui-ac)', padding: '4px 0' },
	'.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--ui-ac)' },
	'&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'var(--ui-sel)' },
	'.cm-gutters': { backgroundColor: 'var(--ui-well)', color: 'var(--ui-tx-3)', borderRight: '1px solid var(--ui-line)' },
	'.cm-lineNumbers .cm-gutterElement': { minWidth: '2.6ch', padding: '0 6px 0 4px', fontVariantNumeric: 'tabular-nums' },
	'.cm-activeLine': { backgroundColor: 'var(--ui-tile-h)' },
	'.cm-activeLineGutter': { backgroundColor: 'var(--ui-tile-h)', color: 'var(--ui-tx-2)' },
	'.cm-matchingBracket, &.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--ui-ac-soft)', outline: '1px solid var(--ui-ac-line)' },
	'.cm-nonmatchingBracket': { color: 'var(--ui-bad)' },
	'.cm-placeholder': { color: 'var(--ui-tx-3)' },
	'.cm-errLine': { backgroundColor: 'color-mix(in srgb, var(--ui-bad) 18%, transparent)', boxShadow: 'inset 3px 0 0 var(--ui-bad)' },
	'.cm-tooltip': { backgroundColor: 'var(--ui-menu-bg)', color: 'var(--ui-tx)', border: '1px solid var(--ui-line-2)', borderRadius: 'var(--ui-r-sm)', boxShadow: 'var(--ui-shadow)' },
	'.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--ui-mono)', maxHeight: '14em' },
	'.cm-tooltip-autocomplete > ul > li': { padding: '2px 8px' },
	'.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--ui-sel)', color: 'var(--ui-tx)' },
	'.cm-completionDetail': { color: 'var(--ui-tx-3)', fontStyle: 'normal', marginLeft: '8px' },
	'.cm-completionMatchedText': { color: 'var(--ui-ac)', textDecoration: 'none' },
	'.cm-tooltip.cm-completionInfo': { maxWidth: '320px', padding: '6px 8px', whiteSpace: 'pre-wrap', fontFamily: 'var(--ui-font)' },
	// busca: por cima do texto, no canto (como o TextFind), nunca uma faixa que empurra as linhas
	'.cm-panels': { position: 'absolute', top: '6px', right: '18px', left: 'auto', zIndex: '100', backgroundColor: 'var(--ui-panel)', color: 'var(--ui-tx)',
		border: '1px solid var(--ui-line-2)', borderRadius: 'var(--ui-r-md)', boxShadow: 'var(--ui-shadow)', maxWidth: 'calc(100% - 30px)' },
	'.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--ui-line-2)' },
	'.cm-search': { padding: '6px', display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center', fontFamily: 'var(--ui-font)', fontSize: 'calc(var(--ui-fs) - 1px)' },
	'.cm-search br': { flexBasis: '100%', height: 0 },
	'.cm-search .cm-textfield': { background: 'var(--ui-field)', color: 'var(--ui-tx)', border: '1px solid var(--ui-line-2)', borderRadius: 'var(--ui-r-sm)', padding: '2px 6px', margin: 0, width: '150px' },
	'.cm-search .cm-button': { background: 'var(--ui-btn-bg)', backgroundImage: 'none', color: 'var(--ui-tx)', border: '1px solid var(--ui-line-2)', borderRadius: 'var(--ui-r-sm)', padding: '1px 7px', margin: 0 },
	'.cm-search label': { display: 'inline-flex', alignItems: 'center', gap: '3px', color: 'var(--ui-tx-2)', margin: 0 },
	'.cm-search button[name=close]': { color: 'var(--ui-tx-3)', background: 'none', border: 0, fontSize: 'calc(var(--ui-fs) + 2px)', cursor: 'pointer', padding: '0 4px' },
	'.cm-searchMatch': { backgroundColor: 'color-mix(in srgb, var(--ui-warn) 30%, transparent)', borderRadius: '2px' },
	'.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'color-mix(in srgb, var(--ui-ac) 55%, transparent)', boxShadow: '0 0 0 1px var(--ui-ac)' },
	'.cm-selectionMatch': { backgroundColor: 'var(--ui-ac-soft)' },
});
// textos da busca (e de outros pedaços do CodeMirror) em português
const PT = EditorState.phrases.of({
	'Find': 'Buscar', 'Replace': 'Trocar por', 'next': 'próximo', 'previous': 'anterior', 'all': 'todos', 'match case': 'maiúsc./minúsc.',
	'regexp': 'regex', 'by word': 'palavra inteira', 'replace': 'trocar', 'replace all': 'trocar todos', 'close': 'fechar',
	'current match': 'achado atual', 'on line': 'na linha', 'replaced match on line $': 'trocado na linha $', 'replaced $ matches': '$ trocados',
	'Go to line': 'Ir para a linha', 'go': 'ir', 'Control character': 'Caractere de controle',
});

/** Rolar até o cursor: só o próprio editor. O CodeMirror rolaria também os pais até a página, e rolar a página do jogo deixa a tela
 *  torta (faixa preta embaixo, clique desalinhado; #1005, UI-PADROES → "Proibido"). */
const scrollOnlyHere = EditorView.scrollHandler.of((view, range, opt) => {
	const sc = view.scrollDOM, b = sc.getBoundingClientRect();
	const blk = view.lineBlockAt(range.head);
	const top = view.documentTop + blk.top, bottom = top + blk.height, m = opt?.yMargin ?? 5;
	if (opt?.y === 'center') sc.scrollTop += (top + bottom) / 2 - (b.top + b.height / 2);
	else if (top < b.top + m) sc.scrollTop -= b.top + m - top;
	else if (bottom > b.bottom - m) sc.scrollTop += bottom - (b.bottom - m);
	// de lado: pela coluna (fonte monoespaçada). coordsAtPos não pode ser lido aqui (o CodeMirror está no meio da medição).
	const line = view.state.doc.lineAt(range.head);
	const col = [...line.text.slice(0, range.head - line.from)].reduce((n, ch) => (ch === '\t' ? n + 4 - (n % 4) : n + 1), 0);
	const x = view.contentDOM.getBoundingClientRect().left + 6 + col * view.defaultCharacterWidth;
	const gut = view.dom.querySelector('.cm-gutters')?.getBoundingClientRect().width || 0;
	if (x < b.left + gut + 8) sc.scrollLeft -= b.left + gut + 8 - x;
	else if (x > b.right - 16) sc.scrollLeft += x - (b.right - 16);
	return true;
});

// ---------------------------------------------------------------- linha de erro
const setErr = StateEffect.define();
const errField = StateField.define({
	create: () => Decoration.none,
	update(deco, tr) {
		for (const e of tr.effects) {
			if (!e.is(setErr)) continue;
			const n = e.value;
			if (!n || n > tr.state.doc.lines) return Decoration.none;
			return Decoration.set([Decoration.line({ class: 'cm-errLine' }).range(tr.state.doc.line(n).from)]);
		}
		return tr.docChanged ? Decoration.none : deco;   // mexeu no texto: o erro era da versão validada
	},
	provide: f => EditorView.decorations.from(f),
});

export function attach(box, { value = '', placeholder = '', lang = 'rathena', onChange = () => {}, onFocus = () => {}, completions = null } = {}) {
	if (!box) return null;
	box.classList.add('ui-code');
	box.replaceChildren();
	themeRoot(box.getRootNode());
	const untheme = UiTheme.codeSurface(box);
	let silent = false;
	const editable = new Compartment(), ph = new Compartment();
	const source = completions && (ctx => {
		const w = ctx.matchBefore(/[A-Za-z_][\w]*/);
		if (!w || (w.from === w.to && !ctx.explicit)) return null;
		const list = completions() || [];
		return { from: w.from, options: list, validFor: /^\w*$/ };
	});
	const view = new EditorView({
		root: box.getRootNode(),
		parent: box,
		state: EditorState.create({
			doc: String(value ?? ''),
			extensions: [
				lineNumbers(), highlightActiveLineGutter(), highlightActiveLine(), drawSelection(), history(), indentOnInput(), bracketMatching(),
				closeBrackets(), EditorState.tabSize.of(4), LANGS[lang] || [], syntaxHighlighting(colors), theme, PT, errField, scrollOnlyHere,
				search({ top: true }), highlightSelectionMatches(),
				source ? autocompletion({ override: [source], icons: false }) : [],
				keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...completionKeymap, indentWithTab]),
				editable.of(EditorView.editable.of(true)), ph.of(placeholder ? cmPlaceholder(placeholder) : []),
				// avisa depois do ciclo do CodeMirror: quem ouve pode mexer no campo de novo (set, markError) sem erro
				EditorView.updateListener.of(u => {
					if (u.docChanged && !silent) queueMicrotask(() => onChange(view.state.doc.toString()));
					if (u.focusChanged && u.view.hasFocus) queueMicrotask(onFocus);
				}),
			],
		}),
	});
	// como num <textarea>: a tecla fica no campo (o personagem não anda, o atalho do jogo não dispara). O Esc com a lista de
	// sugestões ou a busca aberta só fecha a lista/busca; sem elas, sobe para a janela fechar.
	// O estado é lido ANTES de o CodeMirror tratar a tecla (captura): o campo da busca fecha o painel no próprio keydown e, na
	// subida, o painel já não estava mais aberto e o Esc chegava à janela, que fechava junto.
	let escOwn = false;
	view.dom.addEventListener('keydown', e => {
		if (e.key === 'Escape') escOwn = !!completionStatus(view.state) || searchPanelOpen(view.state);
	}, true);
	view.dom.addEventListener('keydown', e => {
		if (e.key !== 'Escape' || escOwn) e.stopPropagation();
		escOwn = false;
	});
	// No jogo o Esc nem chega aqui: o EscapeRouter o pega em captura na window. Por isso o campo entra na lista de camadas do
	// roteador (globalThis.__escapeLayers, passo 0): com o foco nele e a busca ou as sugestões abertas, o Esc fecha só essas.
	const layer = {
		isOpen: () => box.isConnected && box.contains(box.getRootNode().activeElement)
			&& (!!completionStatus(view.state) || searchPanelOpen(view.state)),
		close: () => {
			if (completionStatus(view.state)) closeCompletion(view);
			else closeSearchPanel(view);
			view.focus();
		},
	};
	(globalThis.__escapeLayers = globalThis.__escapeLayers || []).push(layer);
	const unlayer = () => { const l = globalThis.__escapeLayers || []; const i = l.indexOf(layer); if (i >= 0) l.splice(i, 1); };
	const api = {
		view,
		get value() { return view.state.doc.toString(); },
		set(text) {
			const t = String(text ?? '');
			if (t === view.state.doc.toString()) return;
			silent = true;
			view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: t }, effects: setErr.of(0) });
			silent = false;
		},
		insert(text) {
			const { from, to } = view.state.selection.main;
			view.dispatch({ changes: { from, to, insert: String(text) }, selection: { anchor: from + String(text).length }, scrollIntoView: true });
			view.focus();
		},
		selectLine(n) {
			const doc = view.state.doc;
			if (!n || n > doc.lines) return;
			const line = doc.line(n);
			view.dispatch({ selection: { anchor: line.from, head: line.to }, effects: EditorView.scrollIntoView(line.from, { y: 'center' }) });
			view.focus();
		},
		markError(n) { view.dispatch({ effects: setErr.of(Number(n) || 0) }); },
		setDisabled(off) {
			box.classList.toggle('off', !!off);
			view.dispatch({ effects: editable.reconfigure(EditorView.editable.of(!off)) });
		},
		setPlaceholder(text) { view.dispatch({ effects: ph.reconfigure(text ? cmPlaceholder(text) : []) }); },
		focus() { view.focus(); },
		destroy() { view.destroy(); untheme(); unlayer(); box.removeAttribute('data-ui-theme'); box.removeAttribute('data-ui-skin'); box.classList.remove('ui-code'); },
	};
	return api;
}

/** O foco está num CodeArea dentro de `root` (shadow root da janela ou document)? Para o Ctrl+F da janela ceder a tecla. */
export function hasFocus(root = document) {
	const a = root?.activeElement;
	return !!a && !!a.closest?.('.ui-code');
}

export default { attach, hasFocus };
