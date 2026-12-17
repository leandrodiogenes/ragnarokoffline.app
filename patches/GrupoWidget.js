/**
 * Widget do grupo de personagens (épico 55, #799): troca de personagem com um clique, para os testes da F5.
 *
 * Mostra os personagens do grupo (nome, classe, nível, HP/SP, mapa, quem você controla). Clique num deles = trocar.
 * ＋ abre a lista dos personagens da conta principal fora do grupo (clique = carregar ao seu lado); ⤓ chama todos;
 * ✕ na linha tira aquele do jogo (salva antes). Abre e fecha em Esc → Personagem ou pelo atalho (Alt+Y).
 *
 * Servidor: módulo Midgard `grupo` (third-party/midgard/.../grupo.hpp), pela ponte @grupoui:
 *   estado · trocar <cid> · carregar <cid> · chamar · soltar <cid|todos>
 *   @@event grupoui mudou | ok <texto> | erro <texto>   (alguém entrou ou saiu; resultado de carregar: avisa e pede o estado)
 * Desempenho (DESEMPENHO.md): o estado só é pedido com o widget aberto, a cada 3 s (HP/SP dos outros), e a lista é refeita
 * só quando a resposta muda.
 * Vira a PartyBar da F6 (#792). Instalado por scripts/mochila/grupo.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import css from './GrupoWidget.css?raw';

const POLL = 3000;
// Posição: só pelo WindowPlace (âncora por tela, como as outras janelas). Aqui fica só se está aberto.
const prefs = Preferences.get('GrupoWidget', { open: false }, 1.0);
const save = () => prefs.save();
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const jobName = job => String(MonsterTable[job] || `Classe ${job}`);   // mesmo nome da janela Personagens
const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, Math.round((a / b) * 100))) : 0);

let ask = null, readyAt = 0, timer = null, last = '', state = null, adding = false, busy = false;

const widget = new GUIComponent('GrupoWidget', css);
// A barra é fixa (o arraste e o encaixe do WindowPlace pegam nela); só a lista e o painel de carregar são redesenhados.
widget.render = () => `<div id="GrupoWidget" hidden>
	<div class="gw-bar"><b>Grupo</b><span class="gw-n"></span><span class="grow"></span>
		<button data-a="add" title="Carregar um personagem da conta ao seu lado">＋</button>
		<button data-a="call" title="Chamar todos para o seu lado">⤓</button>
		<button data-a="close" title="Fechar (abre de novo em Esc → Personagem ou Alt+Y)">✕</button></div>
	<div class="gw-list"></div><div class="gw-add" hidden></div><div class="gw-foot" hidden></div></div>`;
widget.needFocus = false;
const box = () => widget.getRoot()?.querySelector('#GrupoWidget');

function rowMember(m, me) {
	const [cid, name, job, blvl, jlvl, hp, hpMax, sp, spMax, map, ctrl, dead] = m;
	const mine = cid === me;
	return `<div class="gw-m${mine ? ' me' : ''}${dead ? ' dead' : ''}" data-cid="${cid}" title="${mine ? 'Você está com este personagem' : `Trocar para ${esc(name)}`}">
		<div class="gw-l1"><b>${esc(name)}</b>${mine ? '<span class="ui-tag ac">você</span>' : ''}${dead ? '<span class="ui-tag bad">morto</span>' : ''}
			${mine ? '' : `<button class="gw-x" data-solta="${cid}" title="Tirar ${esc(name)} do jogo (salva antes)">✕</button>`}</div>
		<div class="gw-l2">${esc(jobName(job))} ${blvl}/${jlvl} · ${esc(map)}</div>
		<div class="ui-progress gw-hp" style="--v:${pct(hp, hpMax)}%" title="HP ${hp} / ${hpMax}"><i></i></div>
		<div class="ui-progress gw-sp" style="--v:${pct(sp, spMax)}%" title="SP ${sp} / ${spMax}"><i></i></div>
	</div>`;
}

function rowChar(c) {
	const [cid, name, job, blvl, online, pode] = c;
	const why = online ? 'já está no jogo' : !pode ? 'mesma conta de login de quem está no mapa: mova para conta ligada (tools/grupo_contas.py)' : '';
	return `<button class="gw-c" data-carrega="${cid}" ${why ? `disabled title="${esc(why)}"` : `title="Carregar ${esc(name)} ao seu lado"`}>
		<b>${esc(name)}</b><small>${esc(jobName(job))} ${blvl}</small></button>`;
}

function draw() {
	const b = box();
	if (!b) return;
	b.hidden = !prefs.open;
	if (b.hidden) return;
	const g = state?.g || [], c = state?.c || [];
	b.querySelector('.gw-n').textContent = g.length || '';
	b.querySelector('[data-a="add"]').classList.toggle('on', adding);
	const list = b.querySelector('.gw-list');
	const html = state ? g.map(m => rowMember(m, state.me)).join('') : '<div class="ui-sk gw-sk"></div><div class="ui-sk gw-sk"></div>';
	if (list.innerHTML !== html) list.innerHTML = html;
	const add = b.querySelector('.gw-add');
	add.hidden = !adding;
	if (adding) add.innerHTML = `<div class="gw-sec">Carregar ao seu lado</div>${c.length ? c.map(rowChar).join('') : '<div class="ui-empty">Nenhum outro personagem na conta.</div>'}`;
}

/**
 * Resultado de ação no rodapé do widget (pedido do usuário em 2026-12-17: o winToast cobria as linhas dos personagens).
 * Exceção registrada no UI-PADROES ("Aviso de resultado na janela"): widget pequeno sobre o jogo usa rodapé, que some em 6 s.
 */
let avisoTimer = null;
function aviso(texto, tipo) {
	const f = box()?.querySelector('.gw-foot');
	if (!f) return;
	f.textContent = texto;
	f.className = `gw-foot ${tipo}`;
	f.hidden = false;
	clearTimeout(avisoTimer);
	avisoTimer = setTimeout(() => { f.hidden = true; }, 6000);
}

async function pedir() {
	if (!ask || !prefs.open || !widget.__active || Date.now() < readyAt) return;
	let r = '';
	try { r = await ask('grupoui', 'estado', 8000); } catch { return; }
	if (!r.startsWith('ok|')) return;
	const body = r.slice(3);
	if (body === last) return;
	last = body;
	try { state = JSON.parse(body); } catch { return; }
	draw();
}

async function acao(line, okMsg) {
	if (!ask || busy) return;
	busy = true;
	let r = '';
	try { r = await ask('grupoui', line, 10000); } catch { r = 'err|O servidor não respondeu.'; } finally { busy = false; }
	const ok = r.startsWith('ok|');
	aviso(ok ? okMsg || r.slice(3) : r.slice(4) || 'Não deu certo.', ok ? 'ok' : 'bad');
	last = '';
	setTimeout(pedir, 600);
}

function syncTimer() {
	clearInterval(timer);
	timer = null;
	if (prefs.open && widget.__active) timer = setInterval(pedir, POLL);
}

function toggleOpen(on = !prefs.open) {
	prefs.open = on; save();
	draw();
	syncTimer();
	if (on) { last = ''; pedir(); }
}

widget.init = function () {
	this.draggable('.gw-bar');
	this._host.style.left = '12px';   // só a 1ª vez: depois vale a âncora do WindowPlace
	this._host.style.top = '180px';
	const r = this.getRoot();
	r.addEventListener('click', e => {
		const a = e.target.closest('[data-a]')?.dataset.a;
		if (a === 'close') return toggleOpen(false);
		if (a === 'add') { adding = !adding; draw(); return; }
		if (a === 'call') return acao('chamar');
		const solta = e.target.closest('[data-solta]')?.dataset.solta;
		if (solta) { e.stopPropagation(); return acao(`soltar ${solta}`); }
		const carrega = e.target.closest('[data-carrega]')?.dataset.carrega;
		if (carrega) { adding = false; return acao(`carregar ${carrega}`); }
		const m = e.target.closest('.gw-m');
		if (m && !m.classList.contains('me')) acao(`trocar ${m.dataset.cid}`, `Trocando para ${m.querySelector('b')?.textContent || ''}...`);
	});
};
widget.onAppend = function () {
	this._host.style.zIndex = '49';   // atrás de qualquer janela (elas começam em 50)
	readyAt = Date.now() + 2500;      // pedido feito no meio da troca de mapa se perde
	// Mantém a lista de antes (troca de personagem e teleporte remontam o widget): nada de skeleton a cada mapa.
	last = '';
	draw();
	syncTimer();
	setTimeout(pedir, 2600);
};
widget.onRemove = () => { clearInterval(timer); timer = null; };
/** `@@event grupoui mudou` (alguém entrou ou saiu) ou `ok <texto>` / `erro <texto>` (resultado de carregar): avisa e pede o estado. */
widget.serverEvent = function (text) {
	const t = String(text).trim();
	const m = /^(ok|erro) (.+)$/.exec(t);
	if (m && prefs.open && widget.__active) aviso(m[2], m[1] === 'ok' ? 'ok' : 'bad');
	if (t === 'mudou' || m) { last = ''; pedir(); }
};
/** GrupoTroca: a conexão passou para `gid`. A lista fica e só o "você" muda; o estado novo chega depois do mapa. */
widget.trocou = gid => { if (state && state.g.some(m => m[0] === gid)) { state = { ...state, me: gid }; last = ''; draw(); } };
widget.setTransport = fn => { ask = fn; };
widget.toggleOpen = () => toggleOpen();

(globalThis.__escTiles ||= []).push(() => ({
	id: 'grupo', c: 'char', l: 'Grupo de personagens', i: 'swap', kw: 'grupo party trocar personagem membros carregar teste',
	note: prefs.open ? 'Ligado' : '', run: () => toggleOpen(),
}));
Hotkeys.register({ id: 'grupo.toggle', label: 'Mostrar ou esconder o widget do grupo', module: 'Grupo de personagens', group: 'personagem',
	default: { code: 'KeyY', alt: true }, run: () => toggleOpen() });

export default UIManager.addComponent(widget);
