/**
 * UI/WindowStack.js — a ordem das janelas (quem está por cima) sobrevive à troca de mapa (#1366).
 *
 * Todo warp, inclusive no mesmo mapa, desmonta a interface (MapRenderer.setMap → UIManager.removeComponents) e o MapEngine a
 * remonta numa ordem fixa. Como o GUIComponent.append() termina com focus(), ficava por cima a última remontada, não a janela em uso.
 *
 *   - capture(components): antes de desmontar por troca de mapa, guarda a ordem das peças visíveis;
 *   - back(c): no fim do append(), no lugar do focus(): a janela que estava aberta volta ao lugar dela e devolve true;
 *   - holding(c): durante a remontagem, um focus() da própria janela que voltou não a leva para a frente;
 *   - ready(): o MapEngine terminou de remontar. Dali em diante só vale para quem volta atrasado (GRACE ms), e não logo depois
 *     de um clique ou tecla: aí foi o jogador que abriu, e a janela vai para a frente como sempre;
 *   - raised(c): o jogador trouxe a janela para a frente; quem voltar atrasado entra por baixo dela;
 *   - clear(): saída para a seleção de personagem ou login: nada a devolver.
 *
 * Janela que não estava aberta não é tocada (focus() normal). Nenhuma janela precisa de código próprio.
 * Instalado por scripts/mochila/window_stack.py. Teste: node scripts/midgard/test-window-stack.mjs. Sem import, de propósito.
 */
/** Quanto tempo depois do mapa pronto uma janela atrasada ainda volta ao lugar dela. */
export const GRACE = 10000;
/** Trava: se o mapa nunca ficar pronto (erro no carregamento), a ordem guardada deixa de valer. */
export const MAX_LOAD = 60000;
/** Abriu até este tempo depois de um clique ou tecla: foi o jogador. */
export const GESTURE = 400;
const BASE = 50;   // menor z-index das janelas (GUIComponent)

export function createWindowStack(now = () => Date.now()) {
	let order = [];              // hosts, de baixo para cima
	const rank = new Map();      // host → posição em `order`
	const pending = new Set();   // hosts que ainda não voltaram
	let until = 0, loading = false, gesture = -Infinity;

	const hostOf = c => c?._host || null;
	const zOf = host => parseInt(host.style.zIndex, 10) || BASE;
	function stackOf(components, except = null) {
		return Object.values(components || {})
			.filter((c, i, all) => c && c !== except && c.__active && c.needFocus && hostOf(c) && hostOf(c) !== hostOf(except) && all.indexOf(c) === i)
			.map((c, i) => ({ c, host: hostOf(c), z: zOf(hostOf(c)), i }))
			.sort((a, b) => a.z - b.z || (a.host.compareDocumentPosition?.(b.host) & 4 ? -1 : 0) || a.i - b.i);
	}
	function clear() {
		order = []; rank.clear(); pending.clear(); until = 0; loading = false;
	}
	const valid = () => {
		if (!order.length) return false;
		if (now() <= until) return true;
		clear();
		return false;
	};

	return {
		capture(components) {
			const hosts = stackOf(components).filter(e => e.host.style.display !== 'none').map(e => e.host);
			// outro teleporte antes de tudo voltar: quem ainda faltava continua ao lado do vizinho que tinha
			if (valid()) {
				order.forEach((host, i) => {
					if (!pending.has(host) || hosts.includes(host)) return;
					let at = -1;
					for (let j = i - 1; j >= 0 && at < 0; j--) at = hosts.indexOf(order[j]) + 1 || -1;
					for (let j = i + 1; j < order.length && at < 0; j++) at = hosts.indexOf(order[j]);
					hosts.splice(at < 0 ? hosts.length : at, 0, host);
				});
			}
			clear();
			order = hosts;
			hosts.forEach((host, i) => { rank.set(host, i); pending.add(host); });
			loading = true;
			until = now() + MAX_LOAD;
		},
		back(c, components) {
			const host = hostOf(c);
			if (!c.needFocus || !valid() || !pending.has(host)) return false;
			pending.delete(host);
			if (!loading && now() - gesture < GESTURE) { rank.delete(host); return false; }
			const mine = rank.get(host), others = stackOf(components, c);
			// logo acima do vizinho de baixo mais alto; sem nenhum, logo abaixo do primeiro que ficava por cima
			let at = others.findLastIndex(e => rank.get(e.host) < mine) + 1;
			if (!at) at = Math.max(0, others.findIndex(e => rank.has(e.host)));
			others.splice(at, 0, { c, host, z: zOf(host) });
			others.forEach((e, i) => { if (e.z !== BASE + i || e.c === c) c._setZIndex(e.c, BASE + i); });
			return true;
		},
		holding: c => loading && valid() && rank.has(hostOf(c)),
		raised(c) { rank.delete(hostOf(c)); },
		ready() { if (loading) { loading = false; until = now() + GRACE; } },
		gesture() { gesture = now(); },
		clear,
	};
}

const WindowStack = createWindowStack();
if (typeof window !== 'undefined') {
	for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => WindowStack.gesture(), true);
}
export default WindowStack;
