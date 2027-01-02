/**
 * Poderes do Legado (DEC-26): textos e painel Configurar. Regras e valores em third-party/midgard/files/src/map/midgard/powers.hpp.
 * Mesma ordem dos efeitos do servidor (DEFAULTS em powers.cpp), agrupados por caminho; um caminho pode ter vários (DEC-33).
 * [nome, texto com o valor, o que o número significa no painel, o que faz, título curto, valor curto, caminho].
 */
import { el } from 'UI/Components/CacadasWindow/CacadasShared.js';

const trade = lv => lv ? 5 + lv * 2 - (lv === 10 ? 1 : 0) : 0;   // % das skills Discount e Overcharge
const yes = v => v ? 'Sim' : '-';
export const POWERS = [
	['Lâmina perfurante', v => `Ignora ${v}% da DEF e MDEF`, '% da DEF e MDEF ignorada', 'ignora parte da defesa dos monstros', 'DEF ignorada', v => `${v}%`, 0],
	['Guardião', v => `Resiste ${v}% a atordoar, congelar e mais 3`, '% de resistência a atordoar, congelar, petrificar, dormir e silenciar', 'resiste a atordoar, congelar, petrificar, dormir e silenciar', 'Resistência', v => `${v}%`, 1],
	['Conjuração rápida', v => `Conjuração variável -${v}%`, '% de conjuração variável a menos', 'conjura mais rápido', 'Conjuração', v => `-${v}%`, 2],
	['Poder arcano', v => `MATK +${v}%`, '% de MATK', 'aumenta o MATK', 'MATK', v => `+${v}%`, 2],
	['Mente desperta', v => `SP natural +${v}%`, '% de SP natural', 'o SP volta mais rápido sozinho', 'SP natural', v => `+${v}%`, 2],
	['Fluxo arcano', v => `Skills gastam ${v}% menos SP`, '% de SP a menos', 'as skills gastam menos SP', 'Custo de SP', v => `-${v}%`, 3],
	['Fluxo constante', v => `Conjuração fixa -${v}%`, '% de conjuração fixa a menos (não soma com itens: vale o maior)', 'diminui a conjuração fixa', 'Conjuração fixa', v => `-${v}%`, 3],
	['Overcharge', v => `Overcharge ${v}: vende a NPC por +${trade(v)}%`, 'nível da skill', 'vende mais caro para os NPCs', 'Venda', v => `+${trade(v)}%`, 4],
	['Mãos de mestre', v => v ? 'Equipamento não quebra' : '', '1 = ligado neste rank', 'o equipamento não quebra', 'Inquebrável', yes, 4],
	['Mestre ferreiro', v => v ? 'Ferreiro em qualquer lugar, com qualquer personagem' : '', '1 = ligado neste rank', 'todo personagem da conta usa a fornalha e faz peças sem precisar do NPC ferreiro por perto', 'Ferreiro', yes, 4],
	['Discount', v => `Discount ${v}: compra de NPC por -${trade(v)}%`, 'nível da skill', 'compra mais barato dos NPCs', 'Compra', v => `-${trade(v)}%`, 5],
	['Pele química', v => v ? 'Imune a strip' : '', '1 = ligado neste rank', 'ninguém tira seu equipamento (strip)', 'Sem strip', yes, 5],
	['Mestre alquimista', v => v > 1 ? 'Alquimia liberada para qualquer classe, em qualquer lugar' : v ? 'Alquimia liberada para qualquer classe, perto do alquimista' : '', '1 = ligado neste rank', 'todo personagem da conta usa a janela de Alquimia, com as skills no máximo; num nível mais alto, sem precisar do NPC (níveis exatos: Alquimia → Configurar)', 'Alquimia', yes, 5],
	['Bênção', v => `Cura 1% do HP a cada ${v} s`, 'segundos entre curas', 'cura 1% do HP sozinho', 'A cada', v => `${v} s`, 6],
	['Graça', v => `Cura recebida +${v}%`, '% de cura recebida', 'as curas que você recebe curam mais', 'Cura recebida', v => `+${v}%`, 7],
	['Penitente', v => `Dano de chefes e MVPs -${v}%`, '% de dano de chefes e MVPs a menos', 'chefes e MVPs causam menos dano', 'Dano de chefes', v => `-${v}%`, 7],
	['Firmeza', v => v ? 'Não trava ao apanhar' : '', '1 = ligado neste rank', 'golpes recebidos não travam o movimento (Endure)', 'Sem pancada', yes, 7],
	['Raiz', v => v ? 'Não é empurrado' : '', '1 = ligado neste rank', 'skills e ataques não te empurram', 'Sem empurrão', yes, 7],
	['Olho do falcão', v => `Acerto garantido ${v}%`, '% de chance de acertar sem olhar a esquiva', 'chance de acertar ignorando a esquiva', 'Acerto garantido', v => `${v}%`, 8],
	['Tiro certeiro', v => `Dano à distância +${v}%`, '% de dano à distância', 'mais dano à distância', 'Dano à distância', v => `+${v}%`, 8],
	['Garra', v => `Dano crítico +${v}%`, '% de dano crítico', 'críticos causam mais dano', 'Dano crítico', v => `+${v}%`, 8],
	['Ritmo', v => `Espera entre skills -${v}%`, '% de espera a menos', 'diminui a espera entre skills', 'Espera', v => `-${v}%`, 9],
	['Golpe duplo', v => `Ataque duplo ${v}%, com qualquer arma`, '% de chance', 'chance de atacar duas vezes, com qualquer arma', 'Chance', v => `${v}%`, 10],
	['Mão leve', v => `${v}% de chance de até 5.000 zeny por abate`, '% de chance', 'chance de até 5.000 zeny por abate', 'Chance', v => `${v}%`, 11],
	['Passo leve', v => `Velocidade de movimento +${v}%`, '% de velocidade', 'você anda mais rápido', 'Velocidade', v => `+${v}%`, 12],
	['Colheita de almas', v => `+${v} SP por monstro morto`, 'SP por abate', 'recupera SP a cada monstro morto', 'SP', v => `+${v}`, 13],
	['Sombra', v => `Esquiva perfeita +${v}`, 'pontos de esquiva perfeita', 'chance de escapar de qualquer ataque normal', 'Esquiva perfeita', v => `+${v}`, 14],
	['Mira letal', v => `P.ATK e S.MATK +${v}`, 'pontos', 'aumenta todo o dano físico e mágico', 'P.ATK e S.MATK', v => `+${v}`, 15],
	['Segunda chance', v => `Não morre: volta com 50% do HP, a cada ${v} min`, 'minutos entre usos', 'em vez de morrer, volta com 50% do HP', 'A cada', v => `${v} min`, 16],
	['Banquete', v => `Poções e comidas curam +${v}%`, '% de cura a mais', 'poções e comidas curam mais', 'Cura', v => `+${v}%`, 17]
];
/** Efeitos de um caminho (índices em POWERS). */
export const powersOf = path => POWERS.map((p, i) => p[6] === path ? i : -1).filter(i => i >= 0);

/** Painel Configurar (GM). hooks: request(linha), nameOf(caminho), saved() */
export function createPowerConfig(box, { request, nameOf, saved }) {
	let raw = null, edit = null, only = null;   // only = caminho aberto pela caneta do cartão; null = todos
	box.innerHTML = `<div class="lg-box lg-config-box" role="dialog" aria-label="Configurar poderes"><h3>Configurar poderes</h3><p>Vale na hora para todos os personagens. Desmarque um efeito para desligá-lo; valores fora do padrão ficam em destaque.</p><div class="lg-config-list"></div>
<div class="lg-config-foot"><span class="lg-config-message" role="status"></span><button class="lg-config-default">Restaurar padrão</button><button class="lg-config-cancel">Cancelar</button><button class="lg-config-save lg-help-done">Salvar</button></div></div>`;
	const $ = sel => box.querySelector(sel);
	const wrong = (i, v) => !Number.isInteger(v) || v < raw.low[i] || v > raw.high[i];
	const changed = () => edit.filter((e, i) => e.on !== !!raw.on[i] || e.value.some((v, r) => v !== raw.now[i][r])).map(e => e.i);
	function check() {
		const bad = edit.some(e => e.value.some(v => wrong(e.i, v)));
		$('.lg-config-save').disabled = bad || !changed().length;
		$('.lg-config-message').textContent = bad ? 'Corrija os valores em vermelho.' : '';
	}
	const RANK = ['D', 'C', 'B', 'A', 'S'];
	const toggle = i => raw.low[i] === 0 && raw.high[i] === 1;   // efeito de ligar: 1 = ligado naquele rank
	const stop = event => { if (event.key !== 'Escape') event.stopPropagation(); };
	/** Uma linha por efeito: liga/desliga, nome (o que o número significa embaixo) e os 5 ranks. */
	function line(i) {
		const { on, value } = edit[i], row = el('div', `lg-cfg-row${on ? '' : ' off'}`), tick = el('input'), name = el('div', 'lg-cfg-name');
		tick.type = 'checkbox'; tick.checked = on; tick.title = 'Efeito ligado';
		tick.addEventListener('change', () => { edit[i].on = tick.checked; row.classList.toggle('off', !tick.checked); check(); });
		name.append(el('b', '', POWERS[i][0]), el('small', '', toggle(i) ? POWERS[i][3] : POWERS[i][2]));
		name.title = `${POWERS[i][0]}: ${POWERS[i][3]}`;
		row.append(tick, name);
		if (toggle(i)) {
			// Começa num rank e vale dali para cima; "nunca" zera todos.
			const pick = el('select', 'lg-cfg-from'), first = value.indexOf(1);
			[...RANK.map((r, k) => [k, `A partir do rank ${r}`]), [5, 'Nunca']].forEach(([k, text]) => { const o = el('option', '', text); o.value = k; pick.append(o); });
			pick.value = first < 0 ? 5 : first;
			pick.classList.toggle('custom', value.join() !== raw.def[i].join());
			pick.addEventListener('keydown', stop);
			pick.addEventListener('change', () => { const k = Number(pick.value); edit[i].value = RANK.map((_, r) => r >= k ? 1 : 0); pick.classList.toggle('custom', edit[i].value.join() !== raw.def[i].join()); check(); });
			row.append(pick);
			return row;
		}
		row.append(...value.map((v, r) => {
			const input = el('input', 'ui-input');
			Object.assign(input, { type: 'number', min: raw.low[i], max: raw.high[i], value: v, title: `Rank ${RANK[r]}: de ${raw.low[i]} a ${raw.high[i]} (padrão ${raw.def[i][r]})` });
			input.classList.toggle('custom', v !== raw.def[i][r]);
			input.addEventListener('keydown', stop);
			input.addEventListener('input', () => {
				const n = edit[i].value[r] = input.value === '' ? NaN : Number(input.value);
				input.classList.toggle('wrong', wrong(i, n));
				input.classList.toggle('custom', n !== raw.def[i][r]);
				check();
			});
			return input;
		}));
		return row;
	}
	/** Um cartão por classe: nome uma vez, cabeçalho D a S e os efeitos dela. */
	function draw() {
		const grid = el('div', 'lg-cfg-grid'), paths = only === null ? [...new Set(POWERS.map(p => p[6]))] : [only];
		grid.append(...paths.map(path => {
			const list = edit.filter(e => POWERS[e.i][6] === path).map(e => e.i), card = el('section', 'lg-cfg-class'), head = el('div', 'lg-cfg-head'), reset = el('button', 'ui-btn', 'Padrão');
			reset.title = 'Volta os valores desta classe ao padrão';
			reset.addEventListener('click', () => { for (const i of list) edit[i] = { i, on: true, value: [...raw.def[i]] }; draw(); });
			head.append(el('b', '', nameOf(path)), ...RANK.map(r => el('span', '', r)), reset);
			card.append(head, ...list.map(line));
			return card;
		}));
		const top = $('.lg-config-list').scrollTop;
		$('.lg-config-list').replaceChildren(grid);
		$('.lg-config-list').scrollTop = top;
		check();
	}
	const load = async () => { raw = await request('pcfg'); edit = raw.now.map((value, i) => ({ i, on: !!raw.on[i], value: [...value] })); };
	$('.lg-config-cancel').addEventListener('click', () => { box.hidden = true; });
	$('.lg-config-default').addEventListener('click', () => {
		edit = edit.map(e => only === null || POWERS[e.i][6] === only ? { i: e.i, on: true, value: [...raw.def[e.i]] } : e);
		draw();
	});
	$('.lg-config-save').addEventListener('click', async () => {
		$('.lg-config-save').disabled = true;
		try {
			for (const i of changed()) await request(`pset ${[i, edit[i].on ? 1 : 0, ...edit[i].value].join(',')}`);
			box.hidden = true;
			saved();
		} catch (error) {
			// Parte pode ter sido salva: mostra o que está valendo e mantém o que foi digitado.
			const typed = edit;
			try { await load(); edit = typed; draw(); } catch (_e) { /* sem resposta: fica como estava */ }
			$('.lg-config-message').textContent = error.message;
		}
	});
	/** open() = todas as classes; open(caminho) = janela pequena só com aquela classe (caneta do cartão). */
	return {
		async open(path = null) {
			await load();
			only = path;
			$('.lg-config-box').classList.toggle('one', only !== null);
			$('h3').textContent = only === null ? 'Configurar poderes' : `Poderes: ${nameOf(only)}`;
			$('.lg-config-default').textContent = only === null ? 'Restaurar padrão' : 'Padrão desta classe';
			draw();
			box.hidden = false;
		}
	};
}
