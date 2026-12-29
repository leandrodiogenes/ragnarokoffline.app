/**
 * UI/Components/UiTheme/SteadyList.js — lista que muda sozinha (loot, preço, venda) sem mexer embaixo do mouse, componente do kit (#1628).
 *
 *   import SteadyList from 'UI/Components/UiTheme/SteadyList.js';
 *   const list = SteadyList.attach(caixa, {
 *     area: caixaQueRola,              // onde o mouse conta como "em cima" (padrão: a própria caixa)
 *     key: e => e.id,                  // o que identifica um registro
 *     make: e => elemento,             // monta a linha uma vez; ela é reaproveitada enquanto existir
 *     update: (el, e) => {},           // valores novos no MESMO elemento (escreva só o que mudou)
 *     gone: (el, key) => {},           // o registro saiu dos dados, mas a linha ainda está na tela: desligue os botões dela
 *     busy: () => false,               // true segura a lista mesmo sem o mouse em cima (botão esperando o 2º clique, ação em curso)
 *     empty: () => 'Nada aqui.',       // texto (ou função) da lista vazia
 *   });
 *   list.top(cabecalho, ...);          // elementos fixos antes das linhas
 *   list.set(registros);               // mudança AUTOMÁTICA, na ordem ideal: nenhuma linha sai do lugar
 *   list.set(registros, true);         // o JOGADOR pediu (ordenar, buscar, filtrar, abrir): arruma a ordem na hora
 *   list.release();                    // o `busy` acabou: arruma se havia o que arrumar e o mouse já saiu
 *   list.el(key) / list.held() / list.clear()
 *
 * Na mudança automática: os valores mudam no lugar, quem saiu dos dados fica na linha dele (`gone`) e quem chegou vai para o FIM
 * (com o mouse em cima ou `busy`, espera). A ordem se acerta quando o mouse sai da lista. Assim o clique nunca cai na linha errada.
 */
export function attach(box, { area = box, key = e => e.id, make, update = null, gone = null, busy = () => false, empty = '' } = {}) {
	const rows = new Map();   // key -> elemento, na ordem da tela
	const none = document.createElement('div');
	none.className = 'ui-empty';
	let fixed = [], want = [], dirty = false;

	const held = () => busy() || area.matches(':hover');
	/** Põe na página só o que está fora do lugar: quem já está certo não é tocado (hover, foco e rolagem ficam). */
	function place() {
		if (!rows.size) none.textContent = typeof empty === 'function' ? empty() : empty;
		const all = rows.size ? [...fixed, ...rows.values()] : [none];
		const stay = new Set(all);
		for (const n of [...box.children]) if (!stay.has(n)) n.remove();
		let at = box.firstChild;
		for (const n of all) { if (n === at) at = at.nextSibling; else box.insertBefore(n, at); }
	}
	function row(e) {
		const k = key(e);
		let el = rows.get(k);
		if (!el) el = make(e);
		update?.(el, e);
		return el;
	}
	function tidy() {
		const next = want.map(e => [key(e), row(e)]);
		rows.clear();
		for (const [k, el] of next) rows.set(k, el);
		dirty = false;
		place();
	}
	function set(entries, now = false) {
		want = entries;
		if (now || !rows.size) { tidy(); return; }
		const seen = new Set(), hold = held();
		let grew = false;
		for (const e of entries) {
			const k = key(e);
			seen.add(k);
			if (rows.has(k)) row(e);
			else if (!hold) { rows.set(k, row(e)); grew = true; }
		}
		for (const [k, el] of rows) if (!seen.has(k)) gone?.(el, k);
		if (grew) place();
		const order = [...rows.keys()];
		dirty = order.length !== entries.length || entries.some((e, i) => key(e) !== order[i]);
	}
	const release = () => { if (dirty && !held()) tidy(); };
	area.addEventListener('mouseleave', release);
	return {
		set, release, held,
		top(...nodes) { fixed = nodes; if (rows.size) place(); },
		el: k => rows.get(k),
		clear() { want = []; rows.clear(); dirty = false; box.replaceChildren(); },
	};
}

const SteadyList = { attach };
export default SteadyList;
