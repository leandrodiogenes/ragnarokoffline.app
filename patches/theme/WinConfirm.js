/**
 * Confirmação dentro da janela (kit `.ui-dialog`, UiKit.css), #1282. Guia: UI-PADROES.md → "Confirmação na janela".
 *
 *   if (await UiTheme.winConfirm(onde, { title, text, ok, cancel, danger })) { ... }
 *     onde   a janela (GUIComponent), o shadow root dela ou qualquer elemento dentro (como no winToast)
 *     title  a pergunta; text: uma frase ou uma lista (um parágrafo por linha); sempre texto, nunca HTML
 *     ok     o rótulo do botão que confirma (diga a ação: 'Descartar'); cancel: padrão 'Cancelar'; danger: botão vermelho
 *     alt    um terceiro botão, no meio (#1809): outra resposta que também segue em frente; devolve 'alt'
 *     corpo  um elemento pronto (campos, opções) entre o texto e os botões (#1819); quem chama lê o que foi escolhido
 *     nota   uma linha apagada em cima dos botões; confirma: async () => motivo. Com motivo a pergunta fica aberta e a nota vira ele, em
 *            vermelho, no mesmo lugar (duas linhas já reservadas); '' = confirma e fecha
 *   Devolve true só no clique do botão de confirmar. Esc, clique fora, Cancelar e janela fechada devolvem false.
 *
 * Pergunta sem janela aberta (tecla, widget pequeno): `UiTheme.gameConfirm({ ... })` (#1809), as mesmas opções, por cima do jogo todo.
 *
 * Por cima do conteúdo, sem empurrar nada. Uma por vez: abrir outra cancela a anterior. O Esc fecha só a confirmação
 * (`globalThis.__escapeLayers`, lido pelo EscapeRouter), sem a janela precisar tratar.
 */
import { janela } from './UiToast.js';

let aberta = null;   // { over, fim }
(globalThis.__escapeLayers ||= []).push({
	isOpen: () => { if (aberta && !aberta.over.isConnected) aberta.fim(false); return !!aberta && !globalThis.__popupMenu?.isOpen?.(); },   // menu aberto por cima: o Esc é dele
	close: () => aberta?.fim(false),
});

export function winConfirm(onde, { title = 'Tem certeza?', text = '', ok = 'Confirmar', cancel = 'Cancelar', alt = '', danger = false, corpo = null, nota = '', confirma = null } = {}) {
	aberta?.fim(false);
	const raiz = janela(onde);
	if (!raiz) return Promise.resolve(false);
	return new Promise(resolve => {
		const el = (tag, cls, t) => { const n = document.createElement(tag); if (cls) n.className = cls; if (t) n.textContent = t; return n; };
		const over = el('div', 'ui-dialog'), box = el('div', alt || corpo ? 'box larga' : 'box'), acts = el('div', 'acts');
		const nao = el('button', 'ui-btn ghost', cancel), sim = el('button', `ui-btn ${danger ? 'danger' : 'pri'}`, ok);
		nao.type = sim.type = 'button';
		box.setAttribute('role', 'alertdialog');
		const outro = alt ? el('button', 'ui-btn', alt) : null;
		if (outro) outro.type = 'button';
		acts.append(...[nao, outro, sim].filter(Boolean));
		box.append(el('h3', '', title), ...[].concat(text).filter(Boolean).map(t => el('p', '', t)));
		if (corpo) box.append(corpo);
		const pe = nota || confirma ? el('p', 'nota', nota) : null;
		if (pe) box.append(pe);
		// mexeu nas opções: o motivo em vermelho já não vale
		for (const t of corpo && pe ? ['change', 'click'] : []) corpo.addEventListener(t, () => { pe.textContent = nota; pe.classList.remove('ruim'); });
		box.append(acts);
		over.append(box);
		const fim = valor => {
			if (aberta?.over !== over) return;
			aberta = null;
			over.remove();
			resolve(valor);
		};
		aberta = { over, fim };
		nao.addEventListener('click', () => fim(false));
		sim.addEventListener('click', async () => {
			if (!confirma) return fim(true);
			sim.disabled = true;
			const motivo = await Promise.resolve().then(confirma).catch(() => 'O servidor não respondeu.');
			sim.disabled = false;
			if (!motivo) return fim(true);
			pe.textContent = motivo;
			pe.classList.add('ruim');
		});
		outro?.addEventListener('click', () => fim('alt'));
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

/** A mesma pergunta por cima do jogo, sem janela: camada própria no <body>. `folha(sombra, host)` põe o kit nela (quem passa é o UiTheme). */
export async function gameConfirm(opcoes, folha) {
	const host = document.createElement('div');
	host.id = 'GameConfirmHost';
	host.setAttribute('data-ui-touch', '');
	host.style.cssText = 'position:fixed;inset:0;z-index:2147482850';
	const sombra = host.attachShadow({ mode: 'open' }), palco = document.createElement('div');
	palco.style.cssText = 'position:absolute;inset:0';
	folha?.(sombra, host);
	sombra.append(palco);
	// o jogo escuta o mouse na window: o clique aqui não pode andar nem atacar
	for (const t of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'pointerdown', 'pointerup', 'wheel']) host.addEventListener(t, e => e.stopPropagation());
	document.body.append(host);
	if (!document.getElementById('hovercard-cursor-css')) {   // a seta do jogo por cima da camada (mesma regra do HoverCard)
		const st = document.createElement('style');
		st.id = 'hovercard-cursor-css';
		st.textContent = 'body > .cursor { z-index: 2147483646 !important; }';
		document.head.append(st);
	}
	try { return await winConfirm(palco, opcoes); } finally { host.remove(); }
}
