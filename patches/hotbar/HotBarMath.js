/**
 * UI/Components/ShortCut/HotBarMath.js — contas da barra de atalhos e da barra de buffs (épico 104, #1759 a #1761).
 *
 * Puro: sem import, sem DOM, sem localStorage. Usado pelo HotBar.js, pelo HotBarConfig.js e pelo BuffBar.js; testado em node (scripts/midgard/test-hotbar.mjs).
 *
 * Espaços (o que há em cada um é do personagem, no servidor):
 *   0-35   as quatro barras de 9 do jogo (F1-F9, 1-9 e duas sem tecla de fábrica no modo normal);
 *   36-37  a Barra de 2 slots do jogo (QuickSlot), que não é desta barra;
 *   38-49  três colunas a mais em cada barra: moram na segunda aba de atalhos do servidor (aba 1, posições 0 a 11);
 *   50     o atalho em destaque, no losango do meio (aba 1, posição 12);
 *   51-74  as colunas 13 a 18 de cada barra (aba 1, posições 13 a 36). A aba tem 38: sobra uma, e mais colunas pediriam mudar o servidor.
 * O espaço de cada coluna é fixo: mudar linhas ou colunas esconde e mostra, nunca troca um atalho de lugar.
 */

/** Lado do espaço, folga, e quanto a tecla embaixo pede a mais entre as linhas. */
export const S = 34, G = 4, TECLA = 9;
export const COLUNAS = [4, 18], LINHAS = 4, NATIVAS = 9;
export const EXTRA = 38, MEIO = 50, LONGE = 51, TOTAL = 75;
/** Qual barra do jogo é cada linha, da principal para fora. */
const ORDEM = { num: [1, 0, 2, 3], f: [0, 1, 2, 3] };

/** O espaço da coluna `c` da barra `b` do jogo. */
export const indice = (b, c) => (c < NATIVAS ? b * NATIVAS + c : c < 12 ? EXTRA + b * 3 + c - NATIVAS : LONGE + b * 6 + c - 12);
/** Barra do jogo (0 a 3) e coluna de um espaço; o do losango e os da Barra de 2 slots não têm. */
export function onde(i) {
	if (i >= 0 && i < 36) return { b: Math.floor(i / NATIVAS), c: i % NATIVAS };
	if (i >= EXTRA && i < MEIO) return { b: Math.floor((i - EXTRA) / 3), c: NATIVAS + (i - EXTRA) % 3 };
	if (i >= LONGE && i < TOTAL) return { b: Math.floor((i - LONGE) / 6), c: 12 + (i - LONGE) % 6 };
	return null;
}
/** Os espaços da mesma barra: soltar um atalho nela tira a outra cópia dele. */
export function mesmaBarra(i) {
	const o = onde(i);
	return o ? Array.from({ length: COLUNAS[1] }, (_, c) => indice(o.b, c)) : [i];
}
/** O registro de tecla de cada espaço (ShortCutControls e HotkeyHub: `nat.<nome>`). */
export const tecla = i => (i < 36 ? `F${Math.floor(i / 9) + 1}_${i % 9 + 1}` : i >= EXTRA && i < TOTAL ? `F5_${i - EXTRA + 1}` : '');
/** Aba e posição do servidor. */
export const noServidor = i => (i >= EXTRA ? { aba: 1, pos: i - EXTRA } : { aba: 0, pos: i });

// ---------------------------------------------------------------- configuração

export const OPCOES = {
	cresce: ['up', 'down'], linha: ['num', 'f'], meio: ['auto', 'ap', 'nada'], tecla: ['canto', 'baixo', 'off'], enf: ['asas', 'fio', 'nada'], cor: ['ouro', 'tema'],
	lugar: ['cima', 'solta', 'lado'], dir: ['h', 'v'], novas: ['up', 'down'], ini: ['meio', 'inicio', 'fim'], com: ['junto', 'linha', 'off'],
};
export const POR = [6, 24];
export const PADRAO = { cols: 12, rows: 2, cresce: 'up', linha: 'num', meio: 'auto', brilho: true, tecla: 'canto', enf: 'asas', cor: 'ouro', lado: true, trava: true, clique: false, fps: true,
	b: { lugar: 'cima', dir: 'h', por: 20, novas: 'up', ini: 'meio', com: 'junto', tempo: true, a: { h: 'C', dx: 0, v: 'M', dy: 0 }, t: { cima: 0, solta: 0, lado: 0 } } };
export const MODELOS = {
	seu: ['Seu ajuste', { cols: 12, rows: 1, meio: 'auto', tecla: 'canto', enf: 'asas', lado: true }],
	losango: ['Com losango', { cols: 12, rows: 2, meio: 'auto', tecla: 'baixo', enf: 'asas', lado: true }],
	compacta: ['Compacta', { cols: 6, rows: 2, meio: 'nada', tecla: 'baixo', enf: 'nada', lado: true }],
	linha: ['Uma linha', { cols: 10, rows: 1, meio: 'auto', tecla: 'baixo', enf: 'fio', lado: true }],
	hoje: ['9 × 2', { cols: 9, rows: 2, meio: 'nada', tecla: 'canto', enf: 'fio', lado: false }],
};

const inteiro = (v, [min, max], d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.max(min, Math.min(max, Math.round(Number(v)))) : d);
const um = (v, k, d) => (OPCOES[k].includes(v) ? v : d);
const sim = (v, d) => (typeof v === 'boolean' ? v : d);
/** Configuração completa e válida, sempre com os campos na mesma ordem (o WindowPlace compara pelo texto). */
export function limpa(c = {}, p = PADRAO) {
	const b = c.b || {}, q = p.b, a = b.a, t = b.t || {}, boa = a && 'LCR'.includes(a.h) && 'TMB'.includes(a.v) && Number.isFinite(a.dx) && Number.isFinite(a.dy);
	return {
		cols: inteiro(c.cols, COLUNAS, p.cols), rows: inteiro(c.rows, [0, LINHAS], p.rows), cresce: um(c.cresce, 'cresce', p.cresce), linha: um(c.linha, 'linha', p.linha), meio: um(c.meio, 'meio', p.meio),
		brilho: sim(c.brilho, p.brilho), tecla: um(c.tecla, 'tecla', p.tecla), enf: um(c.enf, 'enf', p.enf), cor: um(c.cor, 'cor', p.cor), lado: sim(c.lado, p.lado), trava: sim(c.trava, p.trava), clique: sim(c.clique, p.clique), fps: sim(c.fps, p.fps),
		b: { lugar: um(b.lugar, 'lugar', q.lugar), dir: um(b.dir, 'dir', q.dir), por: inteiro(b.por, POR, q.por), novas: um(b.novas, 'novas', q.novas), ini: um(b.ini, 'ini', q.ini), com: um(b.com, 'com', q.com), tempo: sim(b.tempo, q.tempo),
			a: boa ? { h: a.h, dx: Math.round(a.dx), v: a.v, dy: Math.round(a.dy) } : { ...q.a }, t: { cima: inteiro(t.cima, [0, 200], 0), solta: inteiro(t.solta, [0, 200], 0), lado: inteiro(t.lado, [0, 200], 0) } },
	};
}

// ---------------------------------------------------------------- barra de atalhos

const TRAVA = 24, LADO = 44, FPS = 52, VAO_FPS = 6;
/**
 * Onde fica cada peça, em px da barra a 100%, a partir do canto de cima à esquerda dela.
 * A barra é simétrica em volta do meio: centralizada na tela, o losango fica no centro. As linhas novas vão para cima ou para baixo da principal.
 * { w, h, slots: [{ i, x, y }], meio: { x, y, d } | null, trava, fps (52 × 20, à esquerda do cadeado) | null, auto, pot: { x, y } | null, fundos: [{ x, y, w, h }], fio, centro, esq, dir }
 */
export function lugares(c) {
	const { cols, cresce, meio, tecla: tk, lado } = c, rows = Math.max(1, c.rows), P = S + (tk === 'baixo' ? TECLA : G), sinal = cresce === 'up' ? -1 : 1, dois = Math.min(rows, 2);
	const tem = meio !== 'nada', d = tem ? (dois === 2 ? 2 * P + 20 : 80) : 0, vao = tem ? Math.round(d * .86) : 0, esq = Math.ceil(cols / 2);
	const cheia = cols * (S + G) - G, larg = tem ? cheia + vao + G : cheia, pes = tk === 'baixo' ? 6 : 0;
	const slots = [], fundos = [];
	for (let r = 0; r < rows; r++) {
		// só as duas primeiras linhas se abrem para o losango; da terceira em diante a linha é inteira
		const aberta = tem && r < 2, x0 = -(aberta ? larg : cheia) / 2, y = sinal * r * P - S / 2;
		for (let k = 0; k < cols; k++) slots.push({ i: indice(ORDEM[c.linha][r], k), x: x0 + k * (S + G) + (aberta && k >= esq ? vao + G : 0), y });
		fundos.push({ x: x0 - 2, y: y - 2, w: (aberta ? larg : cheia) + 4, h: P + 2 });
	}
	const cy = sinal * (dois - 1) * P / 2, mx = tem ? -larg / 2 + esq * (S + G) + vao / 2 : 0, autoLado = lado && meio !== 'auto', nLado = lado ? autoLado ? 2 : 1 : 0;
	const ys = slots.map(s => s.y), ladoY = cy - LADO / 2, topoSlots = Math.min(...ys), peSlots = Math.max(...ys) + S + pes, fio = Math.max(...ys) + S + (tk === 'baixo' ? 11 : 6);
	const alto = Math.min(topoSlots, tem ? cy - d / 2 : 0, nLado ? ladoY - 8 : 0), baixo = Math.max(peSlots, tem ? cy + d / 2 + 1 : 0, nLado ? ladoY + LADO + 2 : 0, c.enf === 'nada' ? 0 : fio + 3);
	// a coluna do meio pode não estar no centro da conta (número ímpar de colunas): a barra cresce para o lado menor
	const meia = Math.ceil(Math.max(larg / 2 + mx + TRAVA + (c.fps ? FPS + VAO_FPS : 0), larg / 2 - mx + nLado * (LADO + 2) + 4)), w = meia * 2, h = Math.ceil(baixo - alto), X = x => Math.round(x - mx + meia), Y = y => Math.round(y - alto);
	const caixa = f => ({ x: X(f.x), y: Y(f.y), w: Math.round(f.w), h: Math.round(f.h) });
	return {
		w, h, slots: slots.map(s => ({ i: s.i, x: X(s.x), y: Y(s.y) })), fundos: fundos.map(caixa),
		meio: tem ? { x: X(mx - d / 2), y: Y(cy - d / 2), d: Math.round(d) } : null, trava: { x: X(-larg / 2 - TRAVA), y: Y(-11) }, fps: c.fps ? { x: X(-larg / 2 - TRAVA - VAO_FPS - FPS), y: Y(-11) } : null,
		auto: autoLado ? { x: X(larg / 2 + 6), y: Y(ladoY) } : null, pot: lado ? { x: X(larg / 2 + 6 + (autoLado ? LADO + 2 : 0)), y: Y(ladoY) } : null,
		fio: { x1: X(-larg / 2 - 8), x2: X(larg / 2 + 8), y: Y(fio) }, centro: meia, esq: X(-larg / 2), dir: X(larg / 2),
	};
}

/**
 * Conta os quadros (#1798): chame a função a cada um, com o tempo em ms. Uma vez por segundo ela devolve { agora, menor } (o menor não conta os 5 primeiros
 * segundos); nas outras, null. Janela parada por mais de um segundo (minimizada, carregando) não entra na conta.
 */
export function medidor() {
	let ini = 0, desde = 0, antes = 0, n = 0, menor = Infinity;
	return t => {
		if (!ini || t < antes || t - antes > 1000) { ini = antes = t; desde ||= t; n = 0; return null; }
		antes = t;
		n++;
		if (t - ini < 1000) return null;
		const agora = Math.round(n * 1000 / (t - ini));
		ini = t;
		n = 0;
		if (t - desde > 5000) menor = Math.min(menor, agora);
		return { agora, menor: menor === Infinity ? null : menor };
	};
}

// ---------------------------------------------------------------- barra de buffs

/** Lado do ícone e passo entre eles (o tempo embaixo pede mais altura). */
export const B = 32;
/** Folga entre os espaços de comida e poção e os efeitos, para se ver onde um grupo acaba (#1797). */
export const FOLGA = 12;
export const passoBuff = tempo => ({ x: 36, y: tempo ? 47 : 36, col: 38, alto: tempo ? 44 : B });
/**
 * Lugar do buff `i` na linha: do começo, do fim, ou do meio para os lados (0, +1, −1, +2...). Do meio para os lados, um buff novo entra na ponta e
 * os que já estavam não se mexem. `miolo`: quantos lugares do meio já são dos espaços de comida.
 */
function passo(i, ini, por, miolo) {
	if (ini === 'inicio') return miolo + i;
	if (ini === 'fim') return -(miolo + i);
	if (miolo) return i % 2 ? -(miolo / 2 + .5 + (i - 1) / 2) : miolo / 2 + .5 + i / 2;
	return (i % 2 ? (i + 1) / 2 : -i / 2) - (por % 2 ? 0 : .5);
}
/**
 * [{ x, y }] de cada peça (primeiro os `com` espaços de comida, depois os `n` buffs), em volta de (0, 0). `novas`: -1 = as linhas novas vão para cima
 * (ou para a esquerda, em pé), 1 = para baixo (ou direita). `junto`: a comida divide a primeira linha com os buffs.
 */
export function lugarBuff({ com, n, dir, por, novas, ini, junto, tempo }) {
	const p = passoBuff(tempo), pos = [], poe = (linha, k, dl = 0, dk = 0) => pos.push(dir === 'h' ? { x: k * p.x + dk, y: novas * (linha * p.y + dl) } : { x: novas * (linha * p.col + dl), y: k * p.y + dk });
	for (let i = 0; i < com; i++) poe(0, ini === 'inicio' ? i : ini === 'fim' ? i - com + 1 : i - (com - 1) / 2);
	const cabe = com ? junto ? Math.max(0, por - com) : 0 : por;
	for (let i = 0; i < n; i++) {
		if (i < cabe) { const k = passo(i, ini, por, com); poe(0, k, 0, com ? Math.sign(k) * FOLGA : 0); continue; }
		const r = i - cabe;
		poe(1 + Math.floor(r / por), passo(r % por, ini, por, 0), com && !junto ? FOLGA : 0);
	}
	return pos;
}
/** Empurra (x, y) o mínimo para todas as peças caberem na tela W × H. `k`: tamanho da barra (1 = 100%). */
export function dentro(x, y, pos, k, alto, W, H, folga = 4) {
	if (!pos.length) return [x, y];
	const xs = pos.map(p => p.x), ys = pos.map(p => p.y);
	const eixo = (v, min, max, S) => Math.max(folga - min * k, Math.min(S - folga - max * k, v));
	return [Math.round(eixo(x, Math.min(...xs), Math.max(...xs) + B, W)), Math.round(eixo(y, Math.min(...ys), Math.max(...ys) + alto, H))];
}
/**
 * Lugar de cada elemento que fica: quem já tinha um continua nele, o buraco de quem saiu é tapado pelo da ponta, e o novo vai para a ponta.
 * Assim um efeito que acaba mexe em um ícone só, não na fila inteira.
 */
export function ordena(antes, agora) {
	const vivos = new Set(agora), lista = antes.map(e => (vivos.has(e) ? e : null)), tinha = new Set(lista);
	for (const e of agora) if (!tinha.has(e)) lista.push(e);
	for (let i = 0; i < lista.length; i++) {
		while (lista.length && lista[lista.length - 1] === null) lista.pop();
		if (i < lista.length && lista[i] === null) lista[i] = lista.pop();
	}
	return lista;
}
