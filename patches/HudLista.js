/**
 * UI/Components/HudButtonDock/HudLista.js — a conta e o desenho da lista "Sempre aberta" (#1784). Prévia aprovada: ro-source/docs/hud-nova/lista-recolhe.html.
 *
 * O Menu fica no canto; ao lado dele, os botões fixos (sempre à vista); o resto abre e recolhe por cima. Tudo aqui é conta pura, sem tela, menos
 * `centra`. Quem põe os botões no lugar é o HudButtonDock; quem edita as vagas é o HudRadial (tipo 'lista').
 *
 * Lugar k: contado a partir do canto (0 = Menu). Célula: [coluna, linha], também a partir do canto. O lugar de cada botão só depende dos fixos e do
 * formato, nunca de a lista estar aberta ou recolhida: abrir e fechar não move ninguém.
 */
/** Os formatos do botão. los = losango; meio = a fileira de cima entra no vão da de baixo; ic = tamanho de fábrica do desenho. */
export const FORMAS = Object.freeze({
	encaixe: { nome: 'Losangos desencontrados', w: 56, h: 56, ic: 21, los: true, meio: true },
	losango: { nome: 'Losangos alinhados', w: 56, h: 56, ic: 22, los: true },
	justo: { nome: 'Quadrado justo, com nome', w: 60, h: 56, ic: 24 },
	icone: { nome: 'Quadrado só com o ícone', w: 46, h: 46, ic: 26 },
	grande: { nome: 'Quadrado grande, com nome', w: 70, h: 68, ic: 22 },
});
export const ANIMS = Object.freeze({ onda: 'Onda', vira: 'Virar', traco: 'Traço', nada: 'Nenhuma' });
export const LADOS = Object.freeze({ linha: 'Na fileira do Menu', coluna: 'Na coluna do Menu' });
const VAO = 6;   // entre os quadrados; entre os losangos vale a folga escolhida

/** Uma configuração por tela. ic 0 = o tamanho de fábrica do formato. */
export const PADRAO = Object.freeze({ forma: 'encaixe', lado: 'linha', recolhe: true, aberta: true, sozinha: false, fundo: false, anim: 'onda', vel: 280, folga: 4, ic: 0, tc: 11 });
export const LIMITES = Object.freeze({ vel: [120, 700], folga: [0, 16], ic: [0, 34], tc: [8, 14] });
const VALE = { forma: FORMAS, anim: ANIMS, lado: LADOS };
export function limpa(c = {}) {
	const o = {};
	for (const [k, v] of Object.entries(PADRAO)) {
		const x = c?.[k];
		if (VALE[k]) o[k] = Object.hasOwn(VALE[k], x) ? x : v;
		else if (LIMITES[k]) o[k] = Number.isFinite(Number(x)) && x != null && x !== '' ? Math.max(LIMITES[k][0], Math.min(LIMITES[k][1], Number(x))) : v;
		else o[k] = typeof x === 'boolean' ? x : v;
	}
	if (o.ic && o.ic < 14) o.ic = 14;
	return o;
}

/** Célula do lugar k. `p` = quantos cabem na fileira do Menu (lado 'linha') ou na coluna dele (lado 'coluna'). */
export const celula = (lado, p, k) => (lado === 'linha' ? [k % p, Math.floor(k / p)] : [Math.floor(k / p), k % p]);
/** O contrário: o lugar k de uma célula. */
export const numero = (lado, p, [c, l]) => (lado === 'linha' ? l * p + c : c * p + l);
/** Distância do canto, em px sem escala, da ponta do botão mais perto do canto. */
export function lugar(F, folga, [c, l]) {
	const v = F.los ? folga : VAO;
	return F.meio ? [(c + (l % 2) / 2) * (F.w + v), l * (F.h + v) / 2] : [c * (F.w + v), l * (F.h + v)];
}
/** Comparações pela leitura na tela. dir/baixo: o canto é à direita / embaixo. */
export function leitura(dir, baixo) {
	const x = c => (dir ? -c[0] : c[0]), y = c => (baixo ? -c[1] : c[1]);
	return { colunas: (a, b) => x(a) - x(b) || y(a) - y(b), linhas: (a, b) => y(a) - y(b) || x(a) - x(b) };
}
/**
 * Quem fica em cada lugar: devolve ids[k]. `canto` = quem ocupa o canto (ou null: a lista começa nele). Os fixos vêm logo depois; na tela, cada grupo é
 * lido na ordem da lista (o resto em colunas, os fixos ao longo da fileira ou da coluna deles).
 *
 * Com `cel` (#1787) vale o lugar guardado de cada um, { id: [coluna, linha] }, e os vãos ficam (null em ids[k]). Quem não tem lugar, ou tem um que não cabe mais
 * (menos colunas ou linhas), vai para a primeira vaga; o guardado não se perde. `outra` = quantas fileiras (ou colunas) o jogador quer; 0 = quantas precisar.
 */
export function ocupa({ lado, p, dir, baixo, canto = null, fixos = [], ids, cel = null, outra = 0 }) {
	if (cel) {
		const out = canto ? [canto] : [], base = out.length, max = outra * p >= ids.length + base ? outra : Infinity, sem = [];
		for (const id of ids) {
			const c = cel[id], k = c ? numero(lado, p, c) : 0, cabe = c && (lado === 'linha' ? c[0] < p && c[1] < max : c[1] < p && c[0] < max);
			if (cabe && k >= base && out[k] === undefined) out[k] = id; else sem.push(id);
		}
		for (const id of sem) { let k = base; while (out[k] !== undefined) k++; out[k] = id; }
		return Array.from(out, x => x ?? null);
	}
	const out = canto ? [canto] : [], fx = fixos.filter(i => ids.includes(i)), rs = ids.filter(i => !fx.includes(i)), ler = leitura(dir, baixo);
	const grupo = (lista, ordem) => {
		const ini = out.length, ks = lista.map((_, i) => ini + i).sort((a, b) => ordem(celula(lado, p, a), celula(lado, p, b)));
		ks.forEach((k, i) => { out[k] = lista[i]; });
	};
	grupo(fx, lado === 'linha' ? ler.linhas : ler.colunas);
	grupo(rs, ler.colunas);
	return out;
}
/**
 * A lista depois da edição. vagas[k] = { id, fixo } dos lugares 1, 2, 3... (sem o Menu); `antes` = quantos fixos havia. Fixo novo entra na ponta longe do
 * Menu, para os que já estavam continuarem onde estão. Devolve { fixos, resto } na ordem de leitura.
 */
export function resultado({ lado, p, dir, baixo, base = 1 }, vagas, antes) {
	const ler = leitura(dir, baixo), lista = vagas.map((v, i) => ({ ...v, i, c: celula(lado, p, i + base) })).filter(v => v.id);
	const por = f => (a, b) => f(a.c, b.c), ids = l => l.map(v => v.id), fx = lista.filter(v => v.fixo);
	const velhos = ids(fx.filter(v => v.i < antes).sort(por(lado === 'linha' ? ler.linhas : ler.colunas))), novos = ids(fx.filter(v => v.i >= antes).sort(por(ler.colunas)));
	return { fixos: longe(lado, dir, baixo) === 0 ? [...novos, ...velhos] : [...velhos, ...novos], resto: ids(lista.filter(v => !v.fixo).sort(por(ler.colunas))) };
}
/** Os lugares guardados de uma lista editada: { id: [coluna, linha] }. vagas[k] = { id } dos lugares `base`, `base` + 1... */
export const guarda = ({ lado, p, base = 1 }, vagas) => Object.fromEntries(vagas.flatMap((v, i) => (v.id ? [[v.id, celula(lado, p, i + base)]] : [])));
/** De que lado da lista de fixos fica a ponta longe do Menu: 0 = começo, 1 = fim. */
export const longe = (lado, dir, baixo) => ((lado === 'linha' ? dir : baixo) ? 0 : 1);

/** Tecla abreviada, para caber na ponta do losango. */
export const curta = t => String(t || '').replace(/Shift\+/i, 'S+').replace(/Alt\+/i, 'A+').replace(/Ctrl\+/i, 'C+');

/** O losango: sombra, fundo com contorno, e o filete na cor do módulo. pathLength 1 = a animação Traço desenha o contorno de 0 a 1. */
export const LOSANGO = '<svg class="lq" viewBox="0 0 56 56" aria-hidden="true"><path class="sb" d="M28 3 55 30 28 57 1 30z"/><path class="fd" pathLength="1" d="M28 1 55 28 28 55 1 28z"/><path class="fi" d="M28 5 51 28 28 51 5 28z"/></svg>';

/**
 * Põe o desenho no centro e no mesmo tamanho dos outros: a área visível do SVG passa a ser um quadrado justo em volta do que está desenhado. Só mede o
 * que está na tela; devolve false se ainda não dá (chame de novo na próxima arrumação). Marca com data-c, que a CSS usa.
 */
export function centra(svg) {
	if (!svg || svg.dataset.c !== undefined) return true;
	let q;
	try { q = svg.getBBox(); } catch { return false; }
	if (!(q.width > 0 || q.height > 0)) return false;
	const traco = Math.max(0, ...[svg, ...svg.querySelectorAll('*')].map(n => { const s = getComputedStyle(n); return s.stroke === 'none' ? 0 : parseFloat(s.strokeWidth) || 0; }));
	const lado = Math.max(q.width, q.height) + traco;
	svg.setAttribute('viewBox', [q.x + q.width / 2 - lado / 2, q.y + q.height / 2 - lado / 2, lado, lado].map(n => Math.round(n * 100) / 100).join(' '));
	svg.dataset.c = '';
	return true;
}

/** Cores do losango, iguais no botão de verdade e na cópia da edição. */
export const LOSANGO_CSS = `.lq{position:absolute;inset:0;width:100%!important;height:100%!important;overflow:visible;pointer-events:none;filter:none!important;margin:0!important;transform:none!important}
.lq .sb{fill:rgba(0,0,0,.28)}.lq .fd{fill:var(--ui-bg);stroke:var(--ui-win-line);stroke-width:1.6}
.lq .fi{fill:none;stroke:color-mix(in srgb,var(--ui-mod,var(--ui-gold)) 60%,transparent);stroke-width:1}
.ui-hudkey{border:0!important;box-shadow:none!important;background:var(--ui-title-tx)!important;color:var(--ui-bg)!important;font-weight:700!important;padding:2px 4px!important;line-height:1!important;max-width:none!important}`;

/** Os formatos no botão de verdade: entra na folha de cada ícone, depois da do tile. O host recebe data-hud-forma e, no losango, data-hud-los. */
const F = s => `:host([data-hud-forma${s ? `="${s}"` : ''}])`, L = ':host([data-hud-los])';
export const FORMA_CSS = `.lq,.ui-hudtag{display:none}
${LOSANGO_CSS}
${F('')}{pointer-events:none}
${F('')} button.ui-hudbtn{pointer-events:auto;position:relative;z-index:1}
${F('')} :is(.ui-hudkey,small,i){z-index:2}
${F('')} button.ui-hudbtn>:is(svg,img){width:var(--hud-ic,22px)!important;height:var(--hud-ic,22px)!important;margin:0!important;filter:none!important}
${F('')} .ui-hudglyph{height:var(--hud-ic,22px);line-height:var(--hud-ic,22px);font-size:calc(var(--hud-ic,22px)*.9)}
${F('')} .ui-hudkey{left:0!important;top:0!important;font-size:var(--hud-tc,11px)!important}
${F('justo')} button.ui-hudbtn{padding:0 2px 4px!important;justify-content:flex-end!important;gap:2px!important}
${F('justo')} .ui-hudname{font-size:10px}${F('justo')} .ui-hudname.long{font-size:9px}
${F('icone')} button.ui-hudbtn{padding:0!important;justify-content:center!important}${F('icone')} .ui-hudname{display:none}
${F('icone')} [id$="Icon"]>i{top:auto!important;bottom:5px!important;right:5px!important}
${L} .lq{display:block}
${L} button.ui-hudbtn{padding:0!important;justify-content:center!important;border:0!important;background:none!important;box-shadow:none!important;filter:none!important;border-radius:0!important;clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}
${L} .ui-hudname{display:none}
${L} button.ui-hudbtn:hover~.lq .fd{stroke:var(--ui-gold);stroke-width:2.4;fill:color-mix(in srgb,var(--ui-gold) 14%,var(--ui-bg))}
${L} .ui-hudkey{left:50%!important;top:0!important;transform:translate(-50%,-35%)}
${F('encaixe')} .ui-hudkey{top:auto!important;bottom:1px!important;transform:translateX(-50%);font-size:0!important}
${F('encaixe')} .ui-hudkey::after{content:attr(data-c);font-size:var(--hud-tc,11px)}
${L} [id$="Icon"]>i{right:11px!important;top:13px!important;width:8px!important;height:8px!important}
${L} [id$="Icon"]>small{right:0!important;top:3px!important}
${L} button.ui-hudbtn:hover~.ui-hudtag,${F('icone')} button.ui-hudbtn:hover~.ui-hudtag{display:block}
.ui-hudtag{position:absolute;left:50%;bottom:calc(100% + 6px);transform:translateX(-50%);z-index:5;padding:3px 8px;white-space:nowrap;pointer-events:none;background:var(--ui-bg);color:var(--ui-tx);border:1px solid var(--ui-win-line);font:600 12px/1.2 var(--ui-font)}
.ui-hudtag em{font-style:normal;color:var(--ui-gold)}:host([data-hud-alto]) .ui-hudtag{bottom:auto;top:calc(100% + 8px)}
:host([data-hud-forma][data-hud-an]:hover){z-index:49!important}
/* fora da lista (radial, botão Atalhos): a plaquinha não aparece, o nome já está embaixo ou no meio do radial */
:host([data-hud-forma]:not([data-hud-an])) .ui-hudtag{display:none!important}`;

/**
 * O losango nos radiais e no botão Atalhos (#1771). O recorte do botão junta o losango e o nome embaixo dele: os dois são clicáveis e o canto do quadrado não.
 * `r` = lado do botão no radial, em px.
 */
const RL = ':host([data-hud-round][data-hud-los])', O = ':host([data-hud-los]:not([data-hud-an]))';
export const RADIAL_CSS = r => `${RL} button.ui-hudbtn{clip-path:polygon(${r / 2}px 0,${r}px ${r / 2}px,${r / 2}px ${r}px,${r / 2}px ${r + 2}px,${r + 16}px ${r + 2}px,${r + 16}px ${r + 22}px,-16px ${r + 22}px,-16px ${r + 2}px,${r / 2}px ${r + 2}px,${r / 2}px ${r}px,0 ${r / 2}px)}
${RL} .ui-hudname{display:block;border-radius:0;pointer-events:auto}
${RL} .ui-hudkey{left:50%!important;top:0!important}
${RL} :is(button.ui-hudbtn,.lq){transition:transform .2s cubic-bezier(.2,.9,.3,1.2)!important}
:host([data-hud-round][data-hud-los][data-hud-hot]) :is(button.ui-hudbtn,.lq){transform:scale(1.16)!important}
:host([data-hud-round][data-hud-los][data-hud-hot]) .lq .fd{stroke:var(--ui-gold);stroke-width:3;fill:color-mix(in srgb,var(--ui-gold) 20%,var(--ui-bg))}
${O} .lq .fd{transition:stroke-width .15s,fill .15s}
:host([data-hud-los][data-hud-press]:not([data-hud-an])) .lq .fd{stroke:var(--ui-ac)!important;stroke-width:7;transition:stroke-width .5s linear}
:host([data-hud-los][data-open]:not([data-hud-an])) .lq .fd{stroke:var(--ui-ac);fill:color-mix(in srgb,var(--ui-ac) 16%,var(--ui-bg))}
:host([data-hud-los][data-hud-saved]) .lq .fd{animation:hud-salvo .6s ease-out var(--hud-d,0ms) both}
@keyframes hud-salvo{0%{stroke:var(--ui-ok);stroke-width:7}}`;

/**
 * Abrir e recolher. Cada botão aparece no próprio lugar (nada escorrega nem quica: dava tontura no radial), em onda a partir do Menu. São transições: um
 * clique no meio volta dali mesmo. --hud-esp = a espera de cada um; --hud-dur = o tempo dele (0 fora do clique, para a troca de mapa não animar nada).
 */
const D = 'var(--hud-dur,0ms)', E = 'var(--hud-esp,0ms)', FORA = ':host([data-hud-fora])', T = ':host([data-hud-los][data-hud-an="traco"])';
export const ONDA_CSS = `:host([data-hud-rec]){transition:opacity ${D} ease-out ${E},scale ${D} cubic-bezier(.2,.7,.3,1) ${E},rotate ${D} ease-out ${E},visibility 0s ${E}}
${FORA}{opacity:0;visibility:hidden;transition:opacity ${D} ease-in ${E},scale ${D} ease-in ${E},rotate ${D} ease-in ${E},visibility 0s calc(${E} + ${D})}
${FORA} button.ui-hudbtn{pointer-events:none!important}
:host([data-hud-fora]:is([data-hud-an="onda"],[data-hud-an="traco"]:not([data-hud-los]))){scale:.55}
:host([data-hud-fora][data-hud-an="vira"]){rotate:y 90deg}
${T.replace(')', '[data-hud-rec])')} .fd{stroke-dasharray:1 1;stroke-dashoffset:0;transition:stroke-dashoffset ${D} ease-in-out ${E},fill-opacity calc(${D}*.6) linear calc(${E} + ${D}*.4)}
${T.replace(')', '[data-hud-fora])')} .fd{stroke-dashoffset:1;fill-opacity:0}
${T.replace(')', '[data-hud-rec])')} :is(button.ui-hudbtn,.ui-hudkey,.fi,.sb){transition:opacity calc(${D}*.6) linear calc(${E} + ${D}*.4)}
${T.replace(')', '[data-hud-fora])')} :is(button.ui-hudbtn,.ui-hudkey,.fi,.sb){opacity:0}`;
