/**
 * Baralho do Abismo (#1831): em cada vitória com baú, três cartas na mesa; o jogador fica com uma e as outras duas voltam ao baralho.
 * Contrato: dungeon_premio.hpp (`bar` no @dungui premios, `carta <item> <senha>`).
 *
 *   const b = montar(win, { dados, escolhe });     dados() = { f: [[[carta, raridade] x3], ...], q: [[pegas, ao todo] por raridade, 4] }; await escolhe(item) -> true se entregou
 *   b.abrir()   b.fechar()   b.aberto()   b.quantas()
 *
 * As cartas nascem viradas para baixo e viram uma a uma. A caixa tem sempre o mesmo tamanho: escolher e passar para a vitória seguinte não move nada.
 */
import { cardArt } from 'UI/Components/CacadasWindow/CacadasShared.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { nome } from './DungeonPremios.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const RAR = ['', 'Comum', 'Rara', 'Lendária', 'Proibida'];

export function montar(win, { dados, escolhe }) {
	const box = document.createElement('div');
	box.className = 'ui-dialog dg-mesa';
	box.hidden = true;
	box.innerHTML = `<div class="box"><div class="dg-mesa-h"><h3>Escolha uma carta</h3><span class="sm num dg-mesa-n"></span></div><p class="sm">As outras duas voltam ao baralho. Uma carta que você já pegou só volta a sair quando acabarem as novas.</p>
		<div class="dg-mesa-m"></div><div class="dg-mesa-q"></div><div class="acts"><button class="ui-btn ghost" data-x="no">Depois</button><button class="ui-btn pri" data-x="ok" disabled>Ficar com esta</button></div></div>`;
	win.getRoot().querySelector('#DungeonWindow').append(box);
	const $ = s => box.querySelector(s);
	let sel = 0, busy = false, mesa = '';
	const quantas = () => dados()?.f.length || 0;
	function desenha() {
		const d = dados(), tres = d?.f[0];
		if (!tres) { fechar(); return; }
		$('.dg-mesa-n').textContent = d.f.length > 1 ? `1 de ${d.f.length} vitórias` : '';
		$('.dg-mesa-q').textContent = `Já pegas: ${d.q.map(([n, t], i) => `${RAR[i + 1].toLowerCase()} ${n} de ${t}`).join(', ')}`;
		$('[data-x=ok]').disabled = !sel || busy;
		const chave = tres.map(x => x[0]).join();
		if (chave !== mesa) {
			mesa = chave;
			$('.dg-mesa-m').replaceChildren(...tres.map(([id, r], i) => {
				const b = document.createElement('button');
				b.className = `dg-mesa-c r${r}`;
				b.dataset.carta = id;
				b.style.setProperty('--i', i);
				b.innerHTML = `<span class="costas"></span><span class="frente"><span class="arte"></span><b>${esc(nome(id))}</b><small>${RAR[r]}</small></span>`;
				cardArt(id).then(url => { if (url) b.querySelector('.arte').style.backgroundImage = `url("${url}")`; });
				ItemTooltip.attach(b, id);
				return b;
			}));
		}
		for (const b of box.querySelectorAll('[data-carta]')) b.classList.toggle('on', +b.dataset.carta === sel);
	}
	const fechar = () => { box.hidden = true; sel = 0; mesa = ''; };
	box.addEventListener('click', async event => {
		event.stopPropagation();
		const c = event.target.closest('[data-carta]'), b = event.target.closest('[data-x]');
		if (c && !busy) { sel = +c.dataset.carta; desenha(); }
		else if (b?.dataset.x === 'no') fechar();
		else if (b && sel && !busy) {
			busy = true;
			desenha();
			const ok = await escolhe(sel);
			busy = false;
			if (ok) sel = 0;
			if (!box.hidden) desenha();
		}
	});
	return { abrir() { if (!quantas()) return; sel = 0; mesa = ''; box.hidden = false; desenha(); }, fechar, aberto: () => !box.hidden, quantas, desenha: () => { if (!box.hidden) desenha(); } };
}
