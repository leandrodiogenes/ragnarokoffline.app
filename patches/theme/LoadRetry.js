/**
 * UI/Components/UiTheme/LoadRetry.js — pedir ao servidor com nova tentativa (#947).
 *
 * Para toda tela ou widget que mostra "Carregando…" enquanto espera o servidor: sem isto, um pedido que falha (ou se perde)
 * deixava a tela presa nesse texto até o próximo mapa. Regra: `DESEMPENHO.md` → "Carregando tem de ter saída".
 *
 *   import loadRetry from 'UI/Components/UiTheme/LoadRetry.js';
 *   erro = '';
 *   const dado = await loadRetry(() => pedir(), { alive: () => janela.__active, onFail: e => { erro = e.message; desenhar(); } });
 *   if (dado) { ... }
 *
 * - chama `fn()`; se lançar ou rejeitar, espera `wait` ms e tenta de novo, até `tries` tentativas ao todo;
 * - `alive()` falso (janela fechada, widget escondido) para em silêncio: resolve `null`, sem chamar `onFail`;
 * - esgotou: chama `onFail(erro)` e resolve `null`. Nunca rejeita: quem chama não precisa de `catch`.
 * - Não espere "o mapa assentar" antes de pedir (`setTimeout(…, 2500)`, `readyAt`): a ponte já segura o pedido feito no meio
 *   da troca de mapa. Peça na hora.
 * Na falha, a tela troca o "Carregando…" por um texto com saída ("Sem resposta do servidor. Clique para tentar de novo ↻"),
 * no mesmo lugar e do mesmo tamanho (nada empurra a tela).
 */
export default async function loadRetry(fn, { tries = 3, wait = 4000, alive = () => true, onFail = null } = {}) {
	let last = null;
	for (let i = 0; i < tries; i++) {
		if (i) await new Promise(done => setTimeout(done, wait));
		if (!alive()) return null;
		try { return await fn(); } catch (error) { last = error; }
	}
	if (alive() && onFail) onFail(last || Error('Sem resposta do servidor.'));
	return null;
}
/** Texto padrão da falha, para o lugar do "Carregando…". */
export const RETRY_TEXT = 'Sem resposta do servidor. Clique aqui para tentar de novo ↻';
