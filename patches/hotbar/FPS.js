/**
 * UI/Components/FPS/FPS.js — no lugar do widget de FPS do jogo (#1798): o número fica na barra de atalhos, ao lado do cadeado (HotBar.js).
 *
 * Só guarda a mesma porta de antes, para o MapEngine e a opção "FPS Display" da janela de Gráficos: nada aqui vai para a tela.
 */
const barra = () => globalThis.__hotbar, ligado = () => !!barra()?.config().fps;

export default {
	prepare() {},
	append() {},
	toggle(on) { barra()?.configura({ fps: typeof on === 'boolean' ? on : !ligado() }); },
	/** A janela de Gráficos lê daqui se está ligado. */
	get _host() { return { style: { display: ligado() ? '' : 'none' } }; },
};
