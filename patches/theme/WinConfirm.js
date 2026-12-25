/**
 * Confirmação dentro da janela (kit `.ui-dialog`, UiKit.css), #1282. Guia: UI-PADROES.md → "Confirmação na janela".
 *
 *   if (await UiTheme.winConfirm(onde, { title, text, ok, cancel, danger })) { ... }
 *     onde   a janela (GUIComponent), o shadow root dela ou qualquer elemento dentro (como no winToast)
 *     title  a pergunta; text: uma frase ou uma lista (um parágrafo por linha); sempre texto, nunca HTML
 *     ok     o rótulo do botão que confirma (diga a ação: 'Descartar'); cancel: padrão 'Cancelar'; danger: botão vermelho
 *   Devolve true só no clique do botão de confirmar. Esc, clique fora, Cancelar e janela fechada devolvem false.
 *
 * Por cima do conteúdo, sem empurrar nada. Uma por vez: abrir outra cancela a anterior. O Esc fecha só a confirmação
 * (`globalThis.__escapeLayers`, lido pelo EscapeRouter), sem a janela precisar tratar.
 */
import { janela } from './UiToast.js';

let aberta = null;   // { over, fim }
(globalThis.__escapeLayers ||= []).push({
	isOpen: () => { if (aberta && !aberta.over.isConnected) aberta.fim(false); return !!aberta; },
	close: () => aberta?.fim(false),
});

export function winConfirm(onde, { title = 'Tem certeza?', text = '', ok = 'Confirmar', cancel = 'Cancelar', danger = false } = {}) {
	aberta?.fim(false);
	const raiz = janela(onde);
	if (!raiz) return Promise.resolve(false);
	return new Promise(resolve => {
		const el = (tag, cls, t) => { const n = document.createElement(tag); if (cls) n.className = cls; if (t) n.textContent = t; return n; };
		const over = el('div', 'ui-dialog'), box = el('div', 'box'), acts = el('div', 'acts');
		const nao = el('button', 'ui-btn ghost', cancel), sim = el('button', `ui-btn ${danger ? 'danger' : 'pri'}`, ok);
		nao.type = sim.type = 'button';
		box.setAttribute('role', 'alertdialog');
		acts.append(nao, sim);
		box.append(el('h3', '', title), ...[].concat(text).filter(Boolean).map(t => el('p', '', t)), acts);
		over.append(box);
		const fim = valor => {
			if (aberta?.over !== over) return;
			aberta = null;
			over.remove();
			resolve(valor);
		};
		aberta = { over, fim };
		nao.addEventListener('click', () => fim(false));
		sim.addEventListener('click', () => fim(true));
		// a janela embaixo não arrasta, não seleciona e não recebe tecla (o Esc é do EscapeRouter)
		for (const t of ['mousedown', 'mouseup', 'dblclick', 'contextmenu', 'keydown', 'keyup']) {
			over.addEventListener(t, e => { if (e.key !== 'Escape') e.stopPropagation(); if (t === 'contextmenu') e.preventDefault(); });
		}
		over.addEventListener('mousedown', e => { if (e.target === over) fim(false); });
		if (getComputedStyle(raiz).position === 'static') raiz.style.position = 'relative';
		raiz.append(over);
		nao.focus({ preventScroll: true });   // Enter sem querer cancela
	});
}
