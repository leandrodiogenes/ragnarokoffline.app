/**
 * UI/Components/HudButtonDock/HudUso.js — quantas vezes o jogador abriu cada janela (#1812), por qualquer caminho. A escolha dos botões da HUD mostra o número,
 * para lembrar do que se usa muito e ainda não está no menu.
 *
 *   conta(id)        o jogador abriu isto agora: id do catálogo do Menu Esc ('nat:Inventory:TOGGLE', 'gfx') ou do módulo ('ForjaIcon', com ou sem 'hud:')
 *   vezes(id)        quantas vezes; desde() = quando a contagem começou ('31/12/2026')
 *   rotulo(id)       'Aberto 12 vezes' | 'Ainda não aberto', para a dica
 *   setTeclas(fn)    quem sabe que registro de tecla é de qual janela (MenuEsc): fn() devolve Map(id do registro -> id do catálogo)
 *
 * De onde vem: clique no botão da HUD (HudButtonDock), cartão do Menu Esc (MenuEsc), tecla do hub ('ro-hotkey-run') e tecla do próprio jogo (BattleMode).
 * Um gesto que passa por dois deles conta uma vez só, e fechar a janela com a mesma tecla não conta. Guardado neste computador (Preferences 'HudUso').
 */
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import BattleMode from 'Controls/BattleMode.js';

const prefs = Preferences.get('HudUso', { n: {}, desde: 0 }, 1.0);
const limpo = id => String(id).replace(/^hud:/, '');
const JUNTO = 400, ESPERA = 160;   // ms: o mesmo gesto por dois caminhos; quando ver se a janela abriu ou fechou
const ultimo = new Map();

/** As janelas à vista agora. Ícones da HUD, o radial e o Menu Esc somem com qualquer escolha e não dizem nada. */
function abertas() {
	const s = new Set();
	for (const [nome, c] of Object.entries(UIManager.components || {})) if (c?.__active && c._host && c._host.style.display !== 'none' && nome !== 'Escape' && nome !== 'HudRadial' && !nome.endsWith('Icon')) s.add(nome);
	return s;
}
// a foto de antes do gesto: a captura na window vem antes de qualquer atalho e do clique do botão
let antes = new Set();
const foto = event => { if (!event.repeat) antes = abertas(); };
for (const t of ['keydown', 'pointerdown', 'click']) window.addEventListener(t, foto, { capture: true, passive: true });

export function conta(id) {
	const k = limpo(id), agora = performance.now(), era = antes;
	if (agora - (ultimo.get(k) ?? -1e9) < JUNTO) return;
	ultimo.set(k, agora);
	setTimeout(() => {
		const depois = abertas(), fechou = [...era].some(x => !depois.has(x)), abriu = [...depois].some(x => !era.has(x));
		if (fechou && !abriu) return;   // era para fechar
		prefs.desde ||= Date.now();
		prefs.n[k] = (prefs.n[k] || 0) + 1;
		prefs.save();
	}, ESPERA);
}
export const vezes = id => prefs.n[limpo(id)] || 0;
export const desde = () => (prefs.desde ? new Date(prefs.desde).toLocaleDateString('pt-BR') : '');
export const rotulo = id => { const n = vezes(id); return n ? `Aberto ${n} ${n === 1 ? 'vez' : 'vezes'}` : 'Ainda não aberto'; };

// ---------- teclas ----------
let teclas = null, mapa = new Map();
const semDono = new Set();   // registro que não abre janela (macro, ligar o bot...): não refaz o mapa a cada aperto
export function setTeclas(fn) { teclas = fn; ligaDoJogo(); }
function donoDa(reg) {
	if (!mapa.has(reg) && !semDono.has(reg)) {
		try { mapa = teclas?.() || mapa; } catch (error) { console.error('[HudUso]', error); }
		if (!mapa.has(reg)) semDono.add(reg);
	}
	return mapa.get(reg);
}
window.addEventListener('ro-hotkey-run', event => { const id = donoDa(event.detail?.id); if (id) conta(id); });
/** Os atalhos do próprio jogo (Alt+E, Alt+Q...) não passam pelo hub. Chamado com o client já carregado: aqui em cima o BattleMode ainda não existe (importação em círculo). */
let ligado = false;
function ligaDoJogo() {
	if (ligado) return;
	ligado = true;
	const processa = BattleMode.process;
	BattleMode.process = function (tecla) {
		const key = BattleMode.match(tecla), feito = processa.call(this, tecla);
		if (feito && key && key.component !== 'ShortCut') { const id = donoDa(`jogo:${key.component}:${key.cmd}`); if (id) conta(id); }
		return feito;
	};
}

export default { conta, vezes, desde, rotulo, setTeclas };
