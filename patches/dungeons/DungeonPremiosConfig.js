/**
 * Configurar prêmios das dungeons (#1524), só GM: dias da semana e limites, chances, loja, Provações e o que vem em cada baú. Abre pelo Configurar das dungeons.
 *
 *   const c = montar(win, { call, nomes, salvo });   c.abrir()   c.aberto()   c.fechar()   c.some()
 *
 * Contrato: `pcfg` e `pcfgset` (dungeon_premio.hpp). O servidor guarda só o que muda; chances em décimos de %, aqui em %.
 */
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import ItemPicker from 'UI/Components/ItemEditor/ItemPicker.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { DIFS, GRAUS, nome } from './DungeonPremios.js';
import { ROMANOS } from './DungeonNossas.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
/** [chave, nome, casas usadas (null = "não sai")]. As de chance têm peso 10. */
const BAU = [['mat', 'Material do ofício', 1], ['seal', 'Dungeon Seals', 1], ['estrela', 'Starfall Ore (só nas dez dungeons novas)', 1], ['uso', 'Consumíveis sorteados', 1], ['vis', 'Visual, %', 10], ['eq0', 'Peça Normal, %', 10], ['eq1', 'Peça Difícil, %', 10, 1], ['eq2', 'Peça do Pesadelo, %', 10, 2],
	['carta1', 'Carta do Difícil, %', 10, 1], ['carta2', 'Carta do Pesadelo, %', 10, 2], ['propria', 'Carta própria do chefe, %', 10, 2]];
const SOLTOS = [
	['O resto do baú', [['rara', 0, 'Do visual do Pesadelo, quantos são o raro, %', 10], ['coracao', 0, 'Nightmare Heart por dia', 1], ['afixo', 0, 'Afixos da peça: tier 1 a 6, 0 = sem', 1]]],
	['Loja', [['preco', 0, 'Peça Normal', 1], ['preco', 1, 'Peça Difícil', 1], ['preco', 2, 'Peça do Pesadelo', 1], ['preco_vis', 0, 'Visual', 1], ['preco_vis', 1, 'Visual raro', 1], ['preco_vit', 0, 'Visual da vitrine', 1], ['oferta', 0, 'Desconto das peças da semana, %', 1], ['preco_mat', 0, 'Material', 1], ['preco_passe', 0, 'Dungeon Pass', 1], ['loja_eq', 0, 'Equipamentos por semana', 1], ['loja_mat', 0, 'Materiais por semana', 1]]],
	['Baú da semana', [['semana', 0, 'Dungeons diferentes para vencer', 1], ['semana_mat', 0, 'Materiais, se escolher material', 1]]],
	['Abismo', [['ab_rara', 0, 'Baralho: cada carta rara, do IV em diante, %', 10], ['ab_rara', 1, 'Baralho: cada carta lendária, do VIII em diante, %', 10], ['ab_rara', 2, 'Baralho: cada carta proibida, só no X, %', 10]]],
	['Provações', [['p_carta', 3, 'Carta da classe no grau IV, %', 10], ['p_carta', 4, 'Carta da classe no grau V, %', 10], ['p_dia', 0, 'Baús por dia, por personagem', 1], ['p_sem', 0, 'Baús por semana, por personagem', 1], ['p_vida', 0, 'Vida dos chefes, %', 1], ['mao', 0, 'Sem Auto Caça: Marcas a mais, %', 1], ['mao_vida', 0, 'Sem Auto Caça: vida do chefe, %', 1], ['mao_tempo', 0, 'Sem Auto Caça: tempo da luta, %', 1], ['mao_aviso', 0, 'Sem Auto Caça: tempo para sair dos golpes, %', 1]]],
];
const LISTAS = [['eq', 0, 'Peças do Normal'], ['eq', 1, 'Peças do Difícil'], ['eq', 2, 'Peças do Pesadelo'], ['ca', 0, 'Cartas do Difícil'], ['ca', 1, 'Cartas do Pesadelo'], ['vis', -1, 'Visuais'], ['raro', -1, 'Visual raro, só no Pesadelo']];
const ABAS = [['dias', 'Dias e limites'], ['bau', 'Chances'], ['resto', 'Loja e Provações'], ['itens', 'O que vem no baú'], ['vida', 'Vida das Provações']];
const NUM = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, useGrouping: false });
const texto = b => `eq0=${b.eq[0]};eq1=${b.eq[1]};eq2=${b.eq[2]};ca0=${b.ca[0]};ca1=${b.ca[1]};vis=${b.vis};raro=${b.raro || ''}`;

export function montar(win, { call, nomes, salvo }) {
	const box = document.createElement('div'), pick = document.createElement('div');
	box.className = 'ui-dialog dg-config dg-pcf';
	pick.className = 'ui-dialog dg-pick';
	box.hidden = pick.hidden = true;
	box.innerHTML = `<div class="box"><div class="ui-tabs dg-pcf-abas">${ABAS.map(([k, n]) => `<button data-pa="${k}">${n}</button>`).join('')}</div><div class="dg-cf-pane"></div>
		<div class="acts"><span class="dg-cf-msg cut"></span><button class="ui-btn ghost" data-x="pad">Voltar ao padrão</button><button class="ui-btn ghost" data-x="no">Cancelar</button><button class="ui-btn pri" data-x="ok">Salvar</button></div></div>`;
	pick.innerHTML = `<style>${ItemPicker.CSS}</style><div class="box"><h3 class="tt"></h3>${ItemPicker.HTML}<div class="acts"><button class="ui-btn ghost" data-x="pno">Cancelar</button><button class="ui-btn pri" data-x="pok">Incluir</button></div></div>`;
	win.getRoot().querySelector('#DungeonWindow').append(box, pick);
	const $ = s => box.querySelector(s);
	let cfg = null, antes = '', aba = 'dias', sel = 0, busy = false, escolhe = null, alvo = null;
	const ruins = new Map();
	const mudou = () => !!cfg && (ruins.size > 0 || JSON.stringify(cfg) !== antes);
	const campo = (k, i, peso, off = false) => {
		if (off) return '<span class="sm">não sai</span>';
		const id = `${k}.${i}.${peso}`, ruim = ruins.has(id), v = cfg.c[k][i], p = cfg.p[k][i];
		return `<input class="ui-input ${ruim ? 'bad' : v !== p ? 'mod' : ''}" inputmode="decimal" autocomplete="off" data-n="${id}" value="${esc(ruim ? ruins.get(id) : NUM.format(v / peso))}" title="Padrão: ${NUM.format(p / peso)}">`;
	};
	const VER = {
		dias: () => `<table class="dg-cf-t dg-pcf-d"><tr><th>Dungeon</th>${DIAS.map(d => `<th>${d}</th>`).join('')}<th>Baús por dia</th><th>Por semana</th></tr>${cfg.d.map((d, r) => `<tr><td><b>${esc(nomes(d[0]))}</b></td>${DIAS.map((_n, k) => `<td><label class="ui-check"><input type="checkbox" data-dia="${r}.${k}" ${d[1] >> k & 1 ? 'checked' : ''}><i></i></label></td>`).join('')}${[2, 3].map(k => `<td><input class="ui-input ${ruins.has(`d.${r}.${k}`) ? 'bad' : ''}" inputmode="numeric" autocomplete="off" data-lim="${r}.${k}" value="${esc(ruins.get(`d.${r}.${k}`) ?? d[k])}"></td>`).join('')}</tr>`).join('')}</table>
			<p class="sm">Dungeon sem nenhum dia marcado fica fechada; o GM entra sempre. A vida, o tempo e o dano de cada uma ficam no Configurar das dungeons.</p>`,
		bau: () => `<table class="dg-cf-t"><tr><th>O que vem no baú</th>${DIFS.map(d => `<th>${d}</th>`).join('')}<th></th></tr>${BAU.map(([k, n, peso, min = 0]) => `<tr><td><b>${n}</b></td>${DIFS.map((_d, i) => `<td>${campo(k, i, peso, i < min)}</td>`).join('')}<td></td></tr>`).join('')}</table>
			<table class="dg-cf-t dg-pcf-g"><tr><th>Provações</th>${GRAUS.map(g => `<th>Grau ${g}</th>`).join('')}</tr><tr><td><b>Marcas por baú</b></td>${GRAUS.map((_g, i) => `<td>${campo('marcas', i, 1)}</td>`).join('')}</tr></table>
			${cfg.c.ab_sigil ? `<table class="dg-cf-t dg-pcf-ab"><tr><th>Abismo, a mais no baú</th>${ROMANOS.map(r => `<th>${r}</th>`).join('')}</tr>${[['ab_sigil', nome(59778), 1], ['ab_heart', nome(59779), 1], ['ab_crown', nome(59780), 1], ['ab_achado', 'Achado do Encantador, %', 10]].filter(([k]) => cfg.c[k]).map(([k, n, peso]) => `<tr><td><b>${esc(n)}</b></td>${ROMANOS.map((_r, i) => `<td>${campo(k, i, peso)}</td>`).join('')}</tr>`).join('')}</table>` : ''}`,
		vida: () => `<p class="sm">Cada Provação tem a vida dela, por cima da "Vida dos chefes" de Loja e Provações, que vale para todas. 100% é o padrão; vale na próxima entrada.</p><div class="dgp-g3">${(cfg.v || []).map((v, r) => `<label class="dgp-it"><span class="tx"><b class="cut">${esc(v[1])}</b><span class="cut sm">${esc(nomes(v[0]))}</span></span><input class="ui-input ${ruins.has(`v.${r}`) ? 'bad' : v[2] !== 100 ? 'mod' : ''}" inputmode="numeric" autocomplete="off" data-vida="${r}" value="${esc(ruins.get(`v.${r}`) ?? v[2])}" title="Padrão: 100"></label>`).join('')}</div>`,
		resto: () => SOLTOS.map(([t, l]) => `<h4 class="gap">${t}</h4><div class="dgp-g3">${l.map(([k, i, n, peso]) => `<label class="dgp-it"><span class="tx">${n}</span>${campo(k, i, peso)}</label>`).join('')}</div>`).join(''),
		itens: () => { const id = cfg.d[sel][0], b = cfg.it[id];
			return `<div class="dg-pcf-quem"><span class="ui-select"><select data-qual>${cfg.d.map((d, r) => `<option value="${r}" ${r === sel ? 'selected' : ''}>${esc(nomes(d[0]))}</option>`).join('')}</select></span><span class="sm">O material e a carta do chefe são fixos.</span></div>${LISTAS.map(([k, i, n]) => { const l = k === 'raro' ? (b.raro ? [b.raro] : []) : i < 0 ? b[k] : b[k][i];
				return `<h4 class="gap">${n} <button class="ui-btn sm" data-mais="${k}.${i}">Incluir…</button></h4><div class="dgp-g3 dg-pcf-l">${l.map(x => `<div class="dgp-it"><span class="dg-slot" data-slot="${x}"></span><span class="tx"><b class="cut">${esc(nome(x))}</b><span class="cut sm">${x}</span></span><button class="ui-btn sm ghost" data-tira="${k}.${i}.${x}" title="Tirar do baú">×</button></div>`).join('') || '<span class="sm">Nenhum: esta parte não sai no baú.</span>'}</div>`; }).join('')}`; },
	};
	function rodape() {
		const [ruim] = ruins.keys(), msg = $('.dg-cf-msg');
		let t = mudou() ? 'Há mudanças para salvar.' : 'Nada mudou.';
		if (ruim) { const [k, , peso] = ruim.split('.'), l = k === 'd' ? [0, 99] : k === 'v' ? [10, 1000] : cfg.l[k], w = k === 'd' || k === 'v' ? 1 : +peso; t = `Este número vai de ${NUM.format(l[0] / w)} a ${NUM.format(l[1] / w)}.`; }
		msg.textContent = t;
		msg.classList.toggle('bad', !!ruim);
		$('[data-x=ok]').disabled = !!ruim || busy || !mudou();
	}
	function desenha() {
		const pane = $('.dg-cf-pane'), y = pane.dataset.aba === aba ? pane.scrollTop : 0;
		pane.dataset.aba = aba;
		for (const b of box.querySelectorAll('[data-pa]')) b.classList.toggle('on', b.dataset.pa === aba);
		pane.innerHTML = VER[aba]();
		pane.scrollTop = y;
		for (const s of pane.querySelectorAll('[data-slot]')) ItemSlot.fill(s, +s.dataset.slot, { count: 0, badges: false });
		rodape();
	}
	const some = () => { box.hidden = pick.hidden = true; cfg = null; ruins.clear(); };
	async function fechar() {
		if (!pick.hidden) { pick.hidden = true; return; }
		if (busy) return;
		if (mudou() && !await UiTheme.winConfirm(win, { title: 'Sair sem salvar?', text: 'O que você mudou nesta tela se perde.', ok: 'Sair sem salvar', cancel: 'Continuar aqui', danger: true })) return;
		some();
	}
	async function abrir() {
		if (busy) return;
		busy = true;
		try { cfg = await call('pcfg'); } catch (error) { UiTheme.winToast(win, error.message, 'bad'); return; } finally { busy = false; }
		ruins.clear();
		antes = JSON.stringify(cfg);
		box.hidden = false;
		desenha();
	}
	async function salvar() {
		const a = JSON.parse(antes), l = Object.keys(cfg.c).filter(k => `${cfg.c[k]}` !== `${a.c[k]}`).map(k => `${k}=${cfg.c[k]}`);
		cfg.d.forEach((d, i) => { if (d[1] !== a.d[i][1]) l.push(`dia_${d[0]}=${d[1]}`); if (d[2] !== a.d[i][2] || d[3] !== a.d[i][3]) l.push(`lim_${d[0]}=${d[2]},${d[3]}`); });
		(cfg.v || []).forEach((v, i) => { if (v[2] !== a.v[i][2]) l.push(`vida_${v[0]}=${v[2]}`); });
		busy = true;
		rodape();
		try {
			if (l.length) await call(`pcfgset ${l.join(';')}`);
			for (const id of Object.keys(cfg.it)) if (texto(cfg.it[id]) !== texto(a.it[id])) await call(`pcfgset it_${id}=${texto(cfg.it[id])}`);
			some();
			UiTheme.winToast(win, 'Salvo. Já vale para os próximos baús.', 'ok');
		} catch (error) { UiTheme.winToast(win, error.message, 'bad'); } finally { busy = false; if (cfg) rodape(); }
		salvo();
	}
	function padrao() {
		if (aba === 'itens') { const id = cfg.d[sel][0]; cfg.it[id] = structuredClone(cfg.ip[id]); }
		else if (aba === 'vida') cfg.v?.forEach(v => { v[2] = 100; });
		else if (aba === 'dias') cfg.d.forEach(d => { d[1] = d[4]; d[2] = 2; d[3] = d[4] === 127 ? 14 : 4; });
		else for (const k of aba === 'bau' ? [...BAU.map(x => x[0]), 'marcas'] : SOLTOS.flatMap(x => x[1].map(y => y[0]))) cfg.c[k] = [...cfg.p[k]];
		ruins.clear();
		desenha();
	}
	const lista = (k, i) => { const b = cfg.it[cfg.d[sel][0]]; return k === 'raro' ? (b.raro ? [b.raro] : []) : i < 0 ? b[k] : b[k][i]; };
	const poe = (k, i, l) => { const b = cfg.it[cfg.d[sel][0]]; if (k === 'raro') b.raro = l.at(-1) || 0; else if (i < 0) b[k] = l; else b[k][i] = l; };
	box.addEventListener('click', event => {
		event.stopPropagation();
		const b = event.target.closest('button');
		if (!b || b.disabled || !cfg) return;
		const d = b.dataset;
		if (d.pa) { aba = d.pa; desenha(); }
		else if (d.tira) { const [k, i, x] = d.tira.split('.'); poe(k, +i, lista(k, +i).filter(y => y !== +x)); desenha(); }
		else if (d.mais) {
			const [k, i] = d.mais.split('.');
			alvo = [k, +i];
			pick.hidden = false;
			pick.querySelector('.tt').textContent = `${LISTAS.find(x => x[0] === k && x[1] === +i)[2]}: ${nomes(cfg.d[sel][0])}`;
			escolhe = ItemPicker.attach(pick, { taken: id => (lista(...alvo).includes(id) ? 'já está' : ''), one: k === 'raro' });
			escolhe.focus?.();
		} else if (d.x === 'no') fechar(); else if (d.x === 'pad') padrao(); else if (d.x === 'ok') salvar();
	});
	pick.addEventListener('click', event => {
		event.stopPropagation();
		const x = event.target.closest('[data-x]')?.dataset.x;
		if (!x) return;
		if (x === 'pok' && escolhe) { poe(...alvo, [...lista(...alvo), ...escolhe.chosen]); desenha(); }
		pick.hidden = true;
	});
	box.addEventListener('input', ({ target: t }) => {
		if (!cfg) return;
		if (t.dataset.dia) { const [r, k] = t.dataset.dia.split('.').map(Number); cfg.d[r][1] = t.checked ? cfg.d[r][1] | 1 << k : cfg.d[r][1] & ~(1 << k); }
		else if ('qual' in t.dataset) { sel = +t.value; desenha(); return; }
		else if (t.dataset.lim) { const [r, k] = t.dataset.lim.split('.').map(Number), ok = /^\d{1,2}$/.test(t.value.trim()); if (ok) { cfg.d[r][k] = +t.value; ruins.delete(`d.${r}.${k}`); } else ruins.set(`d.${r}.${k}`, t.value); t.classList.toggle('bad', !ok); }
		else if (t.dataset.vida) { const r = +t.dataset.vida, n = /^\d{2,4}$/.test(t.value.trim()) ? +t.value.trim() : NaN, ok = n >= 10 && n <= 1000; if (ok) { cfg.v[r][2] = n; ruins.delete(`v.${r}`); } else ruins.set(`v.${r}`, t.value); t.className = `ui-input ${!ok ? 'bad' : n !== 100 ? 'mod' : ''}`; }
		else if (t.dataset.n) {
			const [k, i, peso] = t.dataset.n.split('.'), v = /^\d+([.,]\d)?$/.test(t.value.trim()) ? Math.round(Number(t.value.trim().replace(',', '.')) * peso) : NaN, ok = v >= cfg.l[k][0] && v <= cfg.l[k][1];
			if (ok) { cfg.c[k][i] = v; ruins.delete(t.dataset.n); } else ruins.set(t.dataset.n, t.value);
			t.className = `ui-input ${!ok ? 'bad' : v !== cfg.p[k][i] ? 'mod' : ''}`;
		}
		rodape();
	});
	return { abrir, fechar, some, aberto: () => !box.hidden };
}
