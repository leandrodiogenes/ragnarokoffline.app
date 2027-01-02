/**
 * O que veio num baú de dungeon (#1883), igual no resultado da luta e na janela Dungeons. A CSS é o DungeonBau.css, somada à de quem usa.
 *
 *   enche(lista, itens, lugares)          lista: o elemento .bi; itens: [[item, quantos, brilho 0 a 2, 'reg' se entrou no Armário], ...] (o `it` do `@dungui bau`); o que sobra fica vazio
 *   const c = montar(win, { carta });     caixa por cima da janela: c.abrir(nome, resposta, temCarta)   c.fechar()   c.aberto()
 */
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { nome } from './DungeonPremios.js';

const novo = (tag, mais) => Object.assign(document.createElement(tag), mais);

export function enche(lista, itens, lugares) {
	lista.classList.toggle('muitos', lugares > 10);
	lista.replaceChildren(...Array.from({ length: lugares }, (_x, i) => {
		const x = itens?.[i], el = novo('div', { className: x ? `bx r${x[2]}` : 'bx vazio' });
		if (!x) return el;
		const s = novo('span', { className: 'dg-slot' }), t = novo('span', { className: 'tx' });
		ItemSlot.fill(s, x[0], { count: x[1], badges: false });
		t.append(novo('b', { textContent: nome(x[0]), title: nome(x[0]) }), novo('small', { textContent: x[3] === 'reg' ? 'entrou no Armário' : x[1] > 1 ? `${x[1]} unidades` : '' }));
		el.append(s, t);
		el.style.animationDelay = `${i * 90}ms`;
		return el;
	}));
}

/** A caixa nasce já com os itens, do tamanho final, e só sai quando o jogador fecha: o aviso que some não deixava ver o que veio. */
export function montar(win, { carta }) {
	const box = novo('div', { className: 'ui-dialog dg-veio', hidden: true });
	box.innerHTML = '<div class="box"><h3>O que veio no baú</h3><p></p><div class="bi"></div><div class="acts"><button class="ui-btn ghost" data-x="no">Fechar</button><button class="ui-btn pri" data-x="carta">Escolher carta</button></div></div>';
	win.getRoot().querySelector('#DungeonWindow').append(box);
	const fechar = () => { box.hidden = true; };
	box.addEventListener('click', event => {
		event.stopPropagation();
		const b = event.target.closest('[data-x]');
		if (b) fechar();
		if (b?.dataset.x === 'carta') carta();
	});
	return {
		abrir(titulo, r, temCarta) {
			box.querySelector('p').textContent = `${titulo}.${r.cheio ? ' A mochila encheu: o resto do baú continua guardado.' : ''}`;
			const c = box.querySelector('[data-x=carta]');
			c.disabled = !temCarta;
			c.title = temCarta ? 'Três cartas na mesa: fique com uma' : 'Não há carta na mesa';
			enche(box.querySelector('.bi'), r.it, r.it.length);
			box.hidden = false;
		},
		fechar, aberto: () => !box.hidden,
	};
}
