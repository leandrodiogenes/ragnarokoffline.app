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
 * Na barra de título, por padrão (#1027, #1032): o aviso aparece DENTRO do título da janela (`.ui-win-title`, `.titlebar` da
 * clássica ou o elemento marcado com `data-ui-toast-barra`), numa linha, no espaço entre o nome e os botões, sem cobrir o
 * conteúdo. Um aviso por vez (o novo troca o anterior). Janela sem título visível: no alto do conteúdo, por cima. Janela que
 * precisa do aviso no conteúdo mesmo tendo título: `data-ui-toast="conteudo"` na raiz.
 *
 * Sem dependências, de propósito: o mesmo código roda no jogo e nas prévias.
 */

/** Elemento que aparece na tela (o shadow root das janelas começa com `<style>`: aviso posto ali não é desenhado, #784). */
const desenhado = e => !!e && !['STYLE', 'LINK', 'SCRIPT', 'TEMPLATE'].includes(e.tagName);

/** O `.ui-win` da janela; janela clássica sem `.ui-win` (Kafra, Mochila): o primeiro elemento desenhado dela. */
export function janela(onde) {
	let x = onde;
	if (x && typeof x.getRoot === 'function') x = x.getRoot();          // GUIComponent -> shadow root
	if (!x) return null;
	if (!x.classList) return x.querySelector?.('.ui-win') || [...(x.children || [])].find(desenhado) || null;   // ShadowRoot
	if (x.classList.contains('ui-win')) return x;
	return x.closest?.('.ui-win') || x.querySelector?.('.ui-win') || x;
}

/** Barra de título: a do kit, a da janela clássica ou outra que a janela marcar com `data-ui-toast-barra` (título próprio, widget). */
const BARRA = '.ui-win-title, .titlebar, [data-ui-toast-barra]';
/** Filhos do título que não são o texto dele (botões, contadores, campos). */
const CONTROLE = 'button, input, select, .ui-titlebtn, .ui-iconbtn, ui-button';
const ICONE = '.ui-ico, svg, ui-image';
const LIVRE_MIN = 220;   // px: menos que isso depois do nome da janela e o aviso cobre o nome (some em segundos)

/**
 * Põe o aviso no espaço livre do título (#1032): entre o fim do nome da janela e o primeiro botão. Se ali não couber, cobre o
 * nome, mas nunca os botões (o × continua clicável). As medidas valem também quando a janela muda de largura: o nome fica preso
 * à esquerda e os botões à direita. Sem medida (janela ainda escondida) fica o padrão do CSS: centrado na barra.
 */
function encaixa(barra, host) {
	host.classList.remove('fit');
	host.style.left = host.style.right = '';
	const b = barra.getBoundingClientRect();
	if (!b.width || !barra.offsetWidth) return;
	const k = barra.offsetWidth / b.width;   // a janela pode estar em escala (zoom da interface)
	const css = getComputedStyle(barra);
	const visivel = e => e.getBoundingClientRect().width > 0;
	const filhos = [...barra.children].filter(e => e !== host && desenhado(e) && visivel(e));
	// botão, ou bloco com botão visível (`.right` da Mochila, `.sp-tb` da Kafra); o resto (nome, contador, espaçador) é o nome
	const controle = e => e.matches(CONTROLE) || [...e.querySelectorAll(CONTROLE)].some(visivel);
	const texto = filhos.find(e => !controle(e) && !e.matches(ICONE));
	const tx = texto?.getBoundingClientRect();
	let ini = b.left + (parseFloat(css.paddingLeft) || 0) / k;
	let fim = b.right - (parseFloat(css.paddingRight) || 0) / k;
	for (const e of filhos) {
		const r = e.getBoundingClientRect();
		if (controle(e) && (!tx || r.left >= tx.left)) fim = Math.min(fim, r.left);
	}
	if (tx) {
		ini = Math.max(ini, tx.left);
		let nome = tx.left;
		for (const e of filhos) {   // fim do texto escrito (o nome tem flex:1; o que conta é até onde vai a letra)
			const r = e.getBoundingClientRect();
			if (controle(e) || e.matches(ICONE) || r.left < tx.left || r.left >= fim) continue;
			const rg = document.createRange();
			rg.selectNodeContents(e);
			const c = rg.getBoundingClientRect();
			if (c.width) nome = Math.max(nome, Math.min(c.right, r.right));
		}
		nome = Math.min(nome, fim);
		if ((fim - nome) * k - 20 >= LIVRE_MIN) ini = nome + 12 / k;
	}
	if ((fim - ini) * k < 80) return;
	host.classList.add('fit');
	host.style.left = `${Math.round((ini - b.left) * k)}px`;
	host.style.right = `${Math.round((b.right - fim) * k + 8)}px`;
}

/**
 * O título da janela, onde o aviso vai (#1032, padrão do kit). Nada quando a janela pede o conteúdo (`data-ui-toast="conteudo"`
 * na raiz ou num elemento dela, como a marca da janela clássica) ou quando o título está escondido (aviso lá não seria visto).
 * Num `.ui-win`, só o título dele mesmo, não o de um `.ui-win` de dentro.
 */
function barraDe(raiz) {
	if (raiz.dataset?.uiToast === 'conteudo' || raiz.querySelector?.('[data-ui-toast="conteudo"]')) return null;
	const win = raiz.classList?.contains('ui-win') ? raiz : null;
	const barra = [...(raiz.querySelectorAll?.(BARRA) || [])].find(b => !win || b.closest('.ui-win') === win);
	if (!barra) return null;
	return barra.getClientRects().length || !raiz.getClientRects?.().length ? barra : null;
}

export function winToast(onde, texto, tipo = '', ms = 0, acao = null) {
	const raiz = janela(onde);
	if (!raiz || !texto) return;
	if (tipo === 'error') tipo = 'bad';
	const barra = barraDe(raiz);
	const dono = barra || raiz;
	let host = dono.querySelector(':scope > .ui-wtoast-host');
	if (!host) {
		host = document.createElement('div');
		host.className = barra ? 'ui-wtoast-host in-title' : 'ui-wtoast-host';
		dono.append(host);
	}
	if (barra) { host.replaceChildren(); encaixa(barra, host); }   // na barra cabe um só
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
	const tx = document.createElement('span');
	tx.className = 'ui-wtoast-tx';
	tx.textContent = texto;
	t.append(tx);
	if (barra) t.title = texto;   // no título o texto longo é cortado com "…" (o botão fica inteiro); o mouse mostra inteiro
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
