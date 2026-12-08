/**
 * Poderes do Legado (DEC-26): textos e painel Configurar. Regras e valores em third-party/midgard/files/src/map/midgard/powers.hpp.
 * Mesma ordem do PATHS: [nome, texto com o valor, o que o número significa no painel, o que faz, título da coluna, valor curto].
 */
import { el } from 'UI/Components/CacadasWindow/CacadasShared.js';

const trade = lv => lv ? 5 + lv * 2 - (lv === 10 ? 1 : 0) : 0;   // % das skills Discount e Overcharge
export const POWERS = [
	['Lâmina perfurante', v => `Ignora ${v}% da DEF e MDEF`, '% da DEF e MDEF ignorada', 'ignora parte da defesa dos monstros', 'DEF ignorada', v => `${v}%`],
	['Guardião', v => `Resiste ${v}% a atordoar, congelar e mais 3`, '% de resistência a atordoar, congelar, petrificar, dormir e silenciar', 'resiste a atordoar, congelar, petrificar, dormir e silenciar', 'Resistência', v => `${v}%`],
	['Mente desperta', v => `SP natural +${v}%`, '% de SP natural', 'o SP volta mais rápido sozinho', 'SP natural', v => `+${v}%`],
	['Fluxo arcano', v => `Skills gastam ${v}% menos SP`, '% de SP a menos', 'as skills gastam menos SP', 'Custo de SP', v => `-${v}%`],
	['Overcharge', v => `Overcharge ${v}: vende a NPC por +${trade(v)}%`, 'nível da skill', 'vende mais caro para os NPCs', 'Venda', v => `+${trade(v)}%`],
	['Discount', v => `Discount ${v}: compra de NPC por -${trade(v)}%`, 'nível da skill', 'compra mais barato dos NPCs', 'Compra', v => `-${trade(v)}%`],
	['Bênção', v => `Cura 1% do HP a cada ${v} s`, 'segundos entre curas', 'cura 1% do HP sozinho', 'A cada', v => `${v} s`],
	['Força interior', v => `HP natural +${v}%`, '% de HP natural', 'o HP volta mais rápido sozinho', 'HP natural', v => `+${v}%`],
	['Olho de águia', v => `Alcance do ataque normal +${v}`, 'casas a mais', 'aumenta o alcance do ataque normal', 'Alcance', v => `+${v}`],
	['Ritmo', v => `Espera entre skills -${v}%`, '% de espera a menos', 'diminui a espera entre skills', 'Espera', v => `-${v}%`],
	['Golpe duplo', v => `Ataque duplo ${v}%, com qualquer arma`, '% de chance', 'chance de atacar duas vezes, com qualquer arma', 'Chance', v => `${v}%`],
	['Mão leve', v => `${v}% de chance de até 5.000 zeny por abate`, '% de chance', 'chance de até 5.000 zeny por abate', 'Chance', v => `${v}%`],
	['Passo leve', v => `Velocidade de movimento +${v}%`, '% de velocidade', 'você anda mais rápido', 'Velocidade', v => `+${v}%`],
	['Colheita de almas', v => `+${v} SP por monstro morto`, 'SP por abate', 'recupera SP a cada monstro morto', 'SP', v => `+${v}`],
	['Sombra', v => `Esquiva perfeita +${v}`, 'pontos de esquiva perfeita', 'chance de escapar de qualquer ataque normal', 'Esquiva perfeita', v => `+${v}`],
	['Mira letal', v => `P.ATK e S.MATK +${v}`, 'pontos', 'aumenta todo o dano físico e mágico', 'P.ATK e S.MATK', v => `+${v}`],
	['Segunda chance', v => `Não morre: volta com 50% do HP, a cada ${v} min`, 'minutos entre usos', 'em vez de morrer, volta com 50% do HP', 'A cada', v => `${v} min`],
	['Banquete', v => `Poções e comidas curam +${v}%`, '% de cura a mais', 'poções e comidas curam mais', 'Cura', v => `+${v}%`]
];

/** Painel Configurar (GM). hooks: request(linha), nameOf(caminho), saved() */
export function createPowerConfig(box, { request, nameOf, saved }) {
	let raw = null, edit = null;
	box.innerHTML = `<div class="lg-box lg-config-box" role="dialog" aria-label="Configurar poderes"><h3>Configurar poderes</h3><p>Vale na hora para todos os personagens. Desmarque um poder para desligá-lo.</p><div class="lg-config-list"></div>
<div class="lg-config-foot"><span class="lg-config-message" role="status"></span><button class="lg-config-default">Restaurar padrão</button><button class="lg-config-cancel">Cancelar</button><button class="lg-config-save lg-help-done">Salvar</button></div></div>`;
	const $ = sel => box.querySelector(sel);
	const wrong = (i, v) => !Number.isInteger(v) || v < raw.low[i] || v > raw.high[i];
	const changed = () => edit.filter((e, i) => e.on !== !!raw.on[i] || e.value.some((v, r) => v !== raw.now[i][r])).map(e => e.i);
	function check() {
		const bad = edit.some(e => e.value.some(v => wrong(e.i, v)));
		$('.lg-config-save').disabled = bad || !changed().length;
		$('.lg-config-message').textContent = bad ? 'Corrija os valores em vermelho.' : '';
	}
	function draw() {
		const table = el('table'), head = el('tr');
		head.append(...['', 'Classe', 'Poder', 'D', 'C', 'B', 'A', 'S', ''].map(t => el('th', '', t)));
		table.append(head, ...edit.map(({ i, on, value }) => {
			const row = el('tr', on ? '' : 'off'), tick = el('input'), power = el('td');
			tick.type = 'checkbox'; tick.checked = on; tick.title = 'Poder ligado';
			tick.addEventListener('change', () => { edit[i].on = tick.checked; row.className = tick.checked ? '' : 'off'; check(); });
			power.append(POWERS[i][0], el('small', '', `${POWERS[i][2]}, de ${raw.low[i]} a ${raw.high[i]}`));
			const cells = [tick, nameOf(i)].map(c => { const td = el('td'); td.append(c); return td; });
			row.append(...cells, power, ...value.map((v, r) => {
				const td = el('td'), input = el('input');
				Object.assign(input, { type: 'number', min: raw.low[i], max: raw.high[i], value: v });
				input.addEventListener('keydown', event => { if (event.key !== 'Escape') event.stopPropagation(); });
				input.addEventListener('input', () => { edit[i].value[r] = input.value === '' ? NaN : Number(input.value); input.classList.toggle('wrong', wrong(i, edit[i].value[r])); check(); });
				td.append(input);
				return td;
			}));
			const back = el('td'), button = el('button', '', 'Padrão');
			button.addEventListener('click', () => { edit[i] = { i, on: true, value: [...raw.def[i]] }; draw(); });
			back.append(button);
			row.append(back);
			return row;
		}));
		const top = $('.lg-config-list').scrollTop;
		$('.lg-config-list').replaceChildren(table);
		$('.lg-config-list').scrollTop = top;
		check();
	}
	const load = async () => { raw = await request('pcfg'); edit = raw.now.map((value, i) => ({ i, on: !!raw.on[i], value: [...value] })); };
	$('.lg-config-cancel').addEventListener('click', () => { box.hidden = true; });
	$('.lg-config-default').addEventListener('click', () => { edit = raw.def.map((value, i) => ({ i, on: true, value: [...value] })); draw(); });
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
	return { async open() { await load(); draw(); box.hidden = false; } };
}
