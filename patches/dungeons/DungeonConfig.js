/**
 * Configurar das dungeons próprias (#1486), só GM: números por dungeon e por dificuldade, e três que valem para todas.
 *
 *   const config = montar(win, { call, salvo });   call = o pedido ao @dungui; salvo() roda depois de gravar
 *   config.abrir(id)   config.aberto()   config.fechar()   fechar pergunta antes se houver mudança sem salvar
 *
 * O servidor manda o padrão, o valor de agora e os limites (`cfg`, dungeon_motor.hpp) e guarda só o que saiu do padrão (`cfgset`).
 * Dungeon nova aparece aqui sozinha. Chave nova: AJUSTES no dungeon_motor.cpp e uma linha em LINHAS.
 */
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { DIFS } from './DungeonNossas.js';

/** [título, [chave, nome, explicação, unidade, quanto vale 1 da tela no servidor]] */
export const LINHAS = [
	['A luta', [
		['vida', 'Vida do chefe', 'guardiões e escudo acompanham', 'bilhões', 1000],
		['tempo', 'Tempo para vencer', 'acabou, a dungeon é perdida', 'min', 60],
		['reviver', 'Chances de levantar', 'do grupo inteiro; 0 = ninguém levanta', 'vezes', 1],
		['coracao_vida', 'Vida da flor', 'quantos invasores ela aguenta', 'pontos', 1],
	]],
	['Os golpes', [
		['dano', 'Dano de todos os golpes', '100 é o normal; o que mata na hora não muda', '%', 1],
		['golpe', 'Golpe comum do chefe', 'da vida máxima de quem ele mira', '%', 1],
		['calor', 'Onda na sala toda', 'da vida máxima de cada um', '%', 1],
		['reacao', 'Tempo para sair da área', 'quanto a área no chão leva para encher', 's', 1000],
	]],
	['Monstros e prazos', [
		['ondas_vida', 'Vida dos monstros menores', 'das ondas e os ajudantes do chefe', '%', 1],
		['ondas_qtd', 'Quantidade por onda', '100 é o normal', '%', 1],
		['guarda', 'Vida dos guardiões e do escudo', 'além do que a vida do chefe já muda', '%', 1],
		['prazo', 'Prazo das mecânicas', 'mais alto é mais fácil', '%', 1],
	]],
];
export const GERAIS = [
	['vida_pct', 'Vida dos chefes', 'multiplica a de cada dungeon; vale na próxima luta', '%'],
	['dano_pct', 'Dano dos golpes', 'multiplica o de cada dungeon; vale na hora', '%'],
	['bot_ms', 'Atraso do Auto Caça', 'quanto ele demora para sair de uma área; vale na hora', 'ms'],
	['ab_vida', 'Abismo I: vida', 'sobre a do Pesadelo de cada dungeon', '%'],
	['ab_sobe', 'Abismo: vida a mais por nível', 'em cima da do nível anterior', '%'],
	['ab_tempo', 'Abismo: tempo da luta', 'sobre o do Pesadelo', '%'],
	['ab_reviver', 'Abismo: até que nível alguém levanta', 'daí em diante, quem cai não levanta', 'nível'],
	['ab_cica', 'Abismo: cicatriz', 'da vida máxima, por erro, até o fim da luta; 0 desliga', '%'],
	['ab_dupla', 'Abismo: duas mecânicas juntas', 'a partir deste nível; 11 desliga', 'nível'],
	['ab_arcano', 'Abismo: Arcanos', 'a carta de Tarô que muda a luta sai a partir deste nível; 11 desliga', 'nível'],
	['ab_bot', 'Abismo: atraso do Auto Caça', 'somado ao de cima, por nível; vale na hora', 'ms'],
];
const NUM = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2, useGrouping: false });
/** Número do servidor -> texto do campo. */
export const mostra = (n, peso = 1) => NUM.format(n / peso);
/** Texto do campo -> número do servidor; NaN se não for número. */
export const le = (t, peso = 1) => (/^\d+([.,]\d+)?$/.test(t.trim()) ? Math.round(Number(t.trim().replace(',', '.')) * peso) : NaN);
/** O texto do `cfgset` de uma dungeon: só o que saiu do padrão. v = { chave: [padrão ×3, agora ×3] } */
export const pedido = (off, v) => [...(off ? ['off=1'] : []), ...Object.entries(v).flatMap(([k, n]) => [0, 1, 2].filter(d => n[d + 3] !== n[d]).map(d => `${d}.${k}=${n[d + 3]}`))].join(';');

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const HTML = `<div class="box"><div class="dg-cf-main"><div class="dg-cf-list"></div><div class="dg-cf-pane"></div></div>
	<div class="acts"><span class="dg-cf-msg cut"></span><button class="ui-btn ghost dg-cf-def">Voltar ao padrão</button><button class="ui-btn ghost dg-cf-no">Cancelar</button><button class="ui-btn pri dg-cf-ok">Salvar</button></div></div>`;

export function montar(win, { call, salvo, premios = null }) {
	const box = document.createElement('div');
	box.className = 'ui-dialog dg-config';
	box.hidden = true;
	box.innerHTML = HTML;
	win.getRoot().querySelector('#DungeonWindow').append(box);
	const $ = s => box.querySelector(s);
	let cfg = null, sel = 0, antes = '', busy = false;
	const ruins = new Map();   // campo errado: 'id.chave.dif' -> texto digitado
	const foto = () => JSON.stringify([cfg.g, cfg.l]);
	const mudou = () => !!cfg && (ruins.size > 0 || foto() !== antes);
	const cur = () => cfg.l.find(x => x[0] === sel);
	const fora = d => Object.values(d[3]).reduce((n, v) => n + [0, 1, 2].filter(i => v[i + 3] !== v[i]).length, 0) + (d[2] ? 1 : 0);
	const foraGeral = () => Object.values(cfg.g).filter(([p, n]) => p !== n).length;

	function lista() {
		const linha = (id, nome, n, off) => `<button class="dg-cf-it ${id === sel ? 'on' : ''} ${off ? 'off' : ''}" data-cf="${id}"><span class="cut">${esc(nome)}</span><small title="${n ? 'Números fora do padrão' : ''}">${off ? 'desligada' : n || ''}</small></button>`;
		$('.dg-cf-list').innerHTML = (premios ? '<button class="ui-btn dg-cf-pr">Prêmios, dias e loja…</button>' : '') + linha(0, 'Todas as dungeons', foraGeral()) + cfg.l.map(d => linha(d[0], d[1], fora(d), d[2])).join('');
	}
	function rodape() {
		const [ruim] = ruins.keys(), msg = $('.dg-cf-msg'), d = cur(), n = sel ? fora(d) : foraGeral();
		if (ruim) {
			const [id, k] = ruim.split('.'), row = [...LINHAS.flatMap(x => x[1]), ...GERAIS].find(x => x[0] === k), peso = row[4] || 1, lim = cfg.k[k];
			msg.textContent = `${+id && +id !== sel ? `${cfg.l.find(x => x[0] === +id)[1]}: ` : ''}${row[1]} vai de ${mostra(lim[0], peso)} a ${mostra(lim[1], peso)}.`;
		} else msg.textContent = n ? `${n} ${n > 1 ? 'mudanças' : 'mudança'} em relação ao padrão.` : 'Tudo no padrão.';
		msg.classList.toggle('bad', !!ruim);
		$('.dg-cf-ok').disabled = !!ruim || busy || !mudou();
		$('.dg-cf-def').disabled = busy || !(n || [...ruins.keys()].some(k => k.startsWith(`${sel}.`)));
	}
	function campo(id, k, dif, valor, padrao, peso, nome) {
		const chave = `${id}.${k}.${dif}`, ruim = ruins.has(chave);
		return `<input class="ui-input ${ruim ? 'bad' : valor !== padrao ? 'mod' : ''}" inputmode="decimal" autocomplete="off" data-k="${chave}" value="${esc(ruim ? ruins.get(chave) : mostra(valor, peso))}" aria-label="${esc(nome)}" title="Padrão: ${mostra(padrao, peso)}">`;
	}
	function painel() {
		const pane = $('.dg-cf-pane'), d = cur(), y = pane.dataset.id === String(sel) ? pane.scrollTop : 0, lab = (n, t) => `<td><b>${n}</b><small>${t}</small></td>`;
		pane.dataset.id = sel;
		if (!sel) pane.innerHTML = `<div class="dg-cf-h"><h3>Todas as dungeons</h3></div><table class="dg-cf-t um"><tr class="cab"><th>Para as ${cfg.l.length} dungeons próprias</th><th>Valor</th><th>Padrão</th></tr>${
			GERAIS.map(([k, n, t, u]) => `<tr>${lab(n, t)}<td>${campo(0, k, 0, cfg.g[k][1], cfg.g[k][0], 1, n)}</td><td class="pad">${mostra(cfg.g[k][0])} ${u}</td></tr>`).join('')}</table>`;
		else pane.innerHTML = `<div class="dg-cf-h"><h3 class="cut">${esc(d[1])}</h3><label class="ui-switch"><input type="checkbox" data-on ${d[2] ? '' : 'checked'}><i></i>Dá para entrar</label></div><table class="dg-cf-t">${LINHAS.map(([t, rows]) => {
			const r = rows.filter(([k]) => d[3][k]);
			return r.length ? `<tr class="cab"><th>${t}</th>${DIFS.map(x => `<th>${x}</th>`).join('')}<th>Padrão</th></tr>${r.map(([k, n, s, u, peso]) => { const v = d[3][k], iguais = v[0] === v[1] && v[1] === v[2];
				return `<tr>${lab(n, s)}${DIFS.map((x, i) => `<td>${campo(sel, k, i, v[i + 3], v[i], peso, `${n}, ${x}`)}</td>`).join('')}<td class="pad">${(iguais ? [0] : [0, 1, 2]).map(i => mostra(v[i], peso)).join(' / ')} ${u}</td></tr>`; }).join('')}` : ''; }).join('')}</table>`;
		pane.scrollTop = y;
	}
	const desenha = () => { lista(); painel(); rodape(); };
	const some = () => { box.hidden = true; cfg = null; ruins.clear(); };
	async function fechar() {
		if (busy) return;
		if (mudou() && !await UiTheme.winConfirm(win, { title: 'Sair sem salvar?', text: 'O que você mudou nesta tela se perde.', ok: 'Sair sem salvar', cancel: 'Continuar aqui', danger: true })) return;
		some();
	}
	async function abrir(id) {
		if (busy) return;
		busy = true;
		try { cfg = await call('cfg'); } catch (error) { UiTheme.winToast(win, error.message, 'bad'); return; } finally { busy = false; }
		ruins.clear();
		antes = foto();
		sel = cfg.l.some(x => x[0] === id) ? id : 0;
		box.hidden = false;
		desenha();
	}
	async function salvar() {
		const [g0, l0] = JSON.parse(antes), g = Object.entries(cfg.g).filter(([k, v]) => v[1] !== g0[k][1]).map(([k, v]) => `${k}=${v[1]}`).join(';');
		const lista = cfg.l.filter((d, i) => JSON.stringify(d) !== JSON.stringify(l0[i]));
		busy = true;
		rodape();
		try {
			if (g) await call(`cfgset 0 ${g}`);
			for (const d of lista) await call(`cfgset ${d[0]} ${pedido(d[2], d[3])}`.trim());
			some();
			UiTheme.winToast(win, lista.length ? 'Salvo. Vale na próxima entrada e no "Tentar de novo".' : 'Salvo.', 'ok');
		} catch (error) { UiTheme.winToast(win, error.message, 'bad'); } finally { busy = false; if (cfg) rodape(); }
		salvo();
	}
	function padrao() {
		for (const k of [...ruins.keys()]) if (k.startsWith(`${sel}.`)) ruins.delete(k);
		if (!sel) for (const v of Object.values(cfg.g)) v[1] = v[0];
		else { const d = cur(); d[2] = 0; for (const v of Object.values(d[3])) for (const i of [0, 1, 2]) v[i + 3] = v[i]; }
		desenha();
	}
	box.addEventListener('click', event => {
		event.stopPropagation();   // clique fora não fecha: perderia o que foi digitado
		const b = event.target.closest('button');
		if (!b || b.disabled || !cfg) return;
		if (b.matches('.dg-cf-pr')) fechar().then(() => { if (box.hidden) premios(); });
		else if (b.dataset.cf) { sel = +b.dataset.cf; desenha(); }
		else if (b.matches('.dg-cf-no')) fechar();
		else if (b.matches('.dg-cf-def')) padrao();
		else if (b.matches('.dg-cf-ok')) salvar();
	});
	box.addEventListener('input', ({ target: t }) => {
		if (!cfg) return;
		if ('on' in t.dataset) cur()[2] = t.checked ? 0 : 1;
		else if (t.dataset.k) {
			const [, k, dif] = t.dataset.k.split('.'), peso = LINHAS.flatMap(x => x[1]).find(x => x[0] === k)?.[4] || 1, n = le(t.value, peso), [min, max] = cfg.k[k], v = sel ? cur()[3][k] : cfg.g[k], i = sel ? +dif + 3 : 1;
			const ruim = !(n >= min && n <= max);
			if (ruim) ruins.set(t.dataset.k, t.value); else { ruins.delete(t.dataset.k); v[i] = n; }
			t.className = `ui-input ${ruim ? 'bad' : n !== v[sel ? +dif : 0] ? 'mod' : ''}`;
		}
		lista(); rodape();
	});
	box.addEventListener('focusin', ({ target: t }) => { if (t.dataset?.k) t.select(); });
	return { abrir, fechar, some, aberto: () => !box.hidden };
}
