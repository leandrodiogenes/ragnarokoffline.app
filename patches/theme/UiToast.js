/**
 * Aviso de resultado dentro da janela (kit `.ui-wtoast`, UiKit.css), #781. Guia: UI-PADROES.md → "Aviso de resultado na janela".
 *
 * Toda tela que responde a uma ação do jogador (salvou, comprou, anunciou, deu erro, faltou marcar algo) mostra o resultado
 * aqui, no alto da própria janela, perto de onde ele está olhando. Rodapé/barra de status sozinha passa despercebida.
 *
 *   UiTheme.winToast(onde, texto, tipo, ms)     (no jogo; as prévias em docs/ importam este arquivo direto)
 *     onde  a janela (GUIComponent: `MinhaJanela`), o shadow root dela, o elemento `.ui-win` ou qualquer elemento dentro
 *     tipo  'ok' | 'bad' (ou 'error') | 'warn' | '' (informação)
 *     ms    quanto fica (padrão 4 s; erro 7 s). Clique fecha. No máximo 3 de uma vez; texto igual ao último só renova o tempo.
 *     acao  opcional, um botão no aviso: { label: 'Desfazer', run: () => ... } (#1027). Clicar nele roda e fecha; com botão o
 *           aviso fica 8 s se `ms` não disser outra coisa.
 *
 * No título da janela (#1027): com `data-ui-toast="titulo"` na raiz da janela (o `.ui-win` ou o primeiro elemento da janela
 * clássica), o aviso aparece DENTRO da barra de título (`.ui-win-title` ou `.titlebar`), centrado e numa linha, em vez de
 * cobrir o conteúdo. Um aviso por vez (o novo troca o anterior). Janela que não tem a marca continua como antes.
 *
 * Sem dependências, de propósito: o mesmo código roda no jogo e nas prévias.
 */

/** Elemento que aparece na tela (o shadow root das janelas começa com `<style>`: aviso posto ali não é desenhado, #784). */
const desenhado = e => !!e && !['STYLE', 'LINK', 'SCRIPT', 'TEMPLATE'].includes(e.tagName);

/** O `.ui-win` da janela; janela clássica sem `.ui-win` (Kafra, Mochila): o primeiro elemento desenhado dela. */
function janela(onde) {
	let x = onde;
	if (x && typeof x.getRoot === 'function') x = x.getRoot();          // GUIComponent -> shadow root
	if (!x) return null;
	if (!x.classList) return x.querySelector?.('.ui-win') || [...(x.children || [])].find(desenhado) || null;   // ShadowRoot
	if (x.classList.contains('ui-win')) return x;
	return x.closest?.('.ui-win') || x.querySelector?.('.ui-win') || x;
}

export function winToast(onde, texto, tipo = '', ms = 0, acao = null) {
	const raiz = janela(onde);
	if (!raiz || !texto) return;
	if (tipo === 'error') tipo = 'bad';
	// a marca fica na raiz da janela ou num elemento dela (janela clássica: o shadow root começa com um invólucro)
	const marcada = raiz.dataset?.uiToast === 'titulo' ? raiz : raiz.querySelector?.('[data-ui-toast="titulo"]');
	const barra = marcada ? marcada.querySelector('.ui-win-title, .titlebar') : null;
	const dono = barra || raiz;
	let host = dono.querySelector(':scope > .ui-wtoast-host');
	if (!host) {
		host = document.createElement('div');
		host.className = barra ? 'ui-wtoast-host in-title' : 'ui-wtoast-host';
		dono.append(host);
	}
	if (barra) host.replaceChildren();   // na barra cabe um só
	const tempo = ms || (acao ? 8000 : tipo === 'bad' ? 7000 : 4000);
	const fecha = t => { clearTimeout(t.__fim); t.classList.add('out'); setTimeout(() => t.remove(), 260); };
	const ultimo = host.lastElementChild;
	if (!acao && ultimo && ultimo.textContent === texto && ultimo.dataset.tipo === tipo && !ultimo.classList.contains('out')) {
		clearTimeout(ultimo.__fim);
		ultimo.__fim = setTimeout(() => fecha(ultimo), tempo);
		return;
	}
	const t = document.createElement('div');
	t.className = `ui-wtoast ${tipo}`;
	t.dataset.tipo = tipo;
	t.setAttribute('role', tipo === 'bad' ? 'alert' : 'status');
	t.textContent = texto;
	t.addEventListener('click', () => fecha(t));
	if (acao?.label && typeof acao.run === 'function') {
		const b = document.createElement('button');
		b.type = 'button';
		b.className = 'ui-wtoast-act';
		b.textContent = acao.label;
		b.addEventListener('mousedown', e => e.stopPropagation());
		b.addEventListener('click', e => { e.stopPropagation(); fecha(t); acao.run(); });
		t.append(b);
	}
	host.append(t);
	while (host.children.length > 3) host.firstElementChild.remove();
	t.__fim = setTimeout(() => fecha(t), tempo);
}

/**
 * Atalho para a função de mensagem que a janela já tem (rodapé, `setMessage(texto, tom)`), #782: mostra o aviso só quando o tom
 * diz que é resultado de ação. Tons aceitos: 'ok'/'good' (deu certo), 'bad'/'error' (falhou), 'warn' (faltou algo), 'info'
 * (informação neutra). Sem tom ou outro tom ('', 'muted'...) = progresso, contagem ou estado: não mostra nada.
 *
 *   function setMessage(text, tone = '') { ...rodapé...; UiTheme.winResult(win, text, tone); }
 */
const TONS = { ok: 'ok', good: 'ok', bad: 'bad', error: 'bad', warn: 'warn', info: '' };

export function winResult(onde, texto, tom) {
	if (texto && Object.hasOwn(TONS, tom)) winToast(onde, texto, TONS[tom]);
}

/** Tira os avisos que ainda estão na janela (ex.: ao fechar ou trocar de aba, se a tela quiser limpar). */
export function clearWinToasts(onde) {
	const raiz = janela(onde);
	raiz?.querySelector(':scope > .ui-wtoast-host')?.replaceChildren();
	raiz?.querySelector('.ui-win-title > .ui-wtoast-host, .titlebar > .ui-wtoast-host')?.replaceChildren();
}

export default { winToast, winResult, clearWinToasts };
