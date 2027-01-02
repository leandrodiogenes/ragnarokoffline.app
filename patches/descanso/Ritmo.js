/**
 * Renderer/Ritmo.js — o passo do desenho do mapa (Modo descanso, #1915). Instalado por scripts/mochila/descanso.py.
 *
 *   Ritmo.cada            0 = o normal (requestAnimationFrame e o limite de FPS); maior que 0 = um quadro a cada tantos ms
 *   Ritmo.muda(2000)      troca o passo; Ritmo.muda(0) volta ao normal na hora, sem esperar o quadro lento que faltava
 *   Ritmo.quadros         quantos quadros já rodaram (quem espera o mapa ficar pronto conta por aqui)
 *
 * Por que não parar de vez: é no quadro que o EntityManager tira da memória os monstros que morreram, que as filas do jogo (Events) andam e que os
 * números de dano vencem. Parado por horas, tudo isso se acumularia.
 * O Renderer chama `agenda` no lugar do requestAnimationFrame, `cancela` ao parar, e deixa a entrega de arquivos sem limite por quadro enquanto
 * `cada` > 0: com 4 ms a cada 2 s, os sprites de quem chega formariam fila e os monstros apareceriam aos poucos na volta.
 */
const Ritmo = {
	cada: 0,
	quadros: 0,
	timer: 0,
	cb: null,
	agenda(cb, raf) {
		this.quadros++;
		if (!this.cada) return raf(cb);
		this.cb = cb;
		clearTimeout(this.timer);
		this.timer = setTimeout(() => { this.timer = 0; this.cb = null; cb(performance.now()); }, this.cada);
		return 0;
	},
	muda(ms) {
		this.cada = ms;
		if (!this.timer) return;   // no passo normal, o próximo quadro já lê o valor novo
		clearTimeout(this.timer);
		this.timer = 0;
		const cb = this.cb;
		this.cb = null;
		if (cb) requestAnimationFrame(cb);
	},
	cancela() { clearTimeout(this.timer); this.timer = 0; this.cb = null; },
};
globalThis.__ritmo = Ritmo;
export default Ritmo;
