/**
 * Tela de morte (épico 31: #419, #420).
 *
 * Substitui o menu Esc que abria quando o personagem morria: as opções de reviver saem do menu e ganham esta tela. O Esc continua
 * abrindo o menu normal por cima (a tela some enquanto ele está aberto).
 *
 * - Reviver aqui: o servidor (pc_revive_item) aceita qualquer Token of Siegfried do grupo TOKEN_OF_SIEGFRIED (7621, 6293, 6316,
 *   25310) e, sem Token, o estado Luz da Regeneração do homúnculo (volta com parte do HP e sem SP). Recusa sob Hell Power.
 * - Campo de Treino (#1096): lá dentro o "Reviver aqui" vira "Renascer aqui", de graça (@treinoui renascer), no lugar da opção do
 *   Token, para não gastar o item sem querer. O mapa do client (guild_vs2) só levanta a suspeita; quem confirma é o servidor.
 * - Voltar ao ponto de retorno (CZ.RESTART) e Esperar ressurreição (recolhe a tela num aviso com "Opções").
 * - EXP perdida: medida no client, comparando a EXP de antes da morte com a de depois (o pacote da perda pode chegar antes ou
 *   depois do de morte; guardamos as últimas leituras).
 * - Pedir ressurreição ao grupo: uma linha no chat do grupo com o mapa e a posição.
 *
 * Camada própria no <body> (padrão "Camada sobre o jogo" do UI-PADROES). Instalada por scripts/mochila/menu_esc.py.
 */
import Session from 'Engine/SessionStorage.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import Renderer from 'Renderer/Renderer.js';
import DB from 'DB/DBManager.js';
import Network from 'Network/NetworkManager.js';
import PACKET from 'Network/PacketStructure.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import StatusIcons from 'UI/Components/StatusIcons/StatusIcons.js';
import BasicInfo from 'UI/Components/BasicInfo/BasicInfo.js';
import UIManager from 'UI/UIManager.js';
import MenuEsc, { svg } from './MenuEsc.js';
import { setupShadowCursorEvents } from 'UI/GUI/MouseMode.js';

export const TOKENS = [7621, 6293, 6316, 25310];
const SC_LIGHT_OF_REGENE = 580;
const SC_HELLPOWER = 304;

const fmt = n => Number(n).toLocaleString('pt-BR');
const pct = n => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** O que o servidor aceitaria para reviver no lugar agora. */
export function reviveInfo() {
	const pvp = Boolean(Session.IsPKZone || Session.IsSiegeMode || Session.IsEventPVPMode);
	let tokens = 0;
	for (const id of TOKENS) {
		try { tokens += Number(Inventory.getItemById(id)?.count) || 0; } catch { /* sem mochila */ }
	}
	const look = index => { try { return Boolean(StatusIcons.look?.(index)); } catch { return false; } };
	return { pvp, tokens, luz: look(SC_LIGHT_OF_REGENE), hell: look(SC_HELLPOWER) };
}

/** Pode reviver no lugar? (substitui o haveSiegfriedItem do Entity.js, #420) */
export function canReviveHere() {
	const r = reviveInfo();
	return !r.pvp && !r.hell && (r.tokens > 0 || r.luz);
}

// ---------------------------------------------------------------- EXP: últimas leituras, para saber quanto a morte tirou
const hist = [];
function readExp() {
	return { t: Date.now(), b: Number(BasicInfo.base_exp) || 0, j: Number(BasicInfo.job_exp) || 0 };
}
setInterval(() => {
	if (!Session.Entity) return;
	hist.push(readExp());
	while (hist.length > 12) hist.shift();
}, 400);

// ---------------------------------------------------------------- camada
let host = null, root = null, Esc = null, dead = false, waiting = false, deathAt = 0, base = null, expTimer = 0, partyAt = 0;
const $ = s => root?.querySelector(s);
// Campo de Treino (#1096): '' = não está lá; 'ver' = perguntando ao servidor; 'sim'; 'indo' = pedido de renascer enviado
let campo = '', campoErro = '';
const treino = () => { try { return UIManager.getComponent('TreinoWindow'); } catch { return null; } };
async function conferirCampo() {
	const morte = deathAt;
	let sim = false;
	try { sim = await treino().dentro(); } catch { /* sem resposta: fica a opção do Token */ }
	if (!dead || morte !== deathAt || campo !== 'ver') return;
	campo = sim ? 'sim' : '';
	renderOpts();
}
async function renascer() {
	if (campo !== 'sim') return;
	const morte = deathAt;
	campo = 'indo'; campoErro = '';
	renderOpts();
	try {
		await treino().renascer();
		if (dead && morte === deathAt) hideScreen();
	} catch (error) {
		if (!dead || morte !== deathAt) return;
		campo = 'sim';
		campoErro = error.message;
		renderOpts();
	}
}

let hooked = false;
function ensure() {
	if (!hooked) { hooked = true; MenuEsc.onToggle(open => { if (root) root.classList.toggle('menu', open); }); }
	if (host?.isConnected) return;
	host = document.createElement('div');
	host.id = 'TelaMorte';
	host.setAttribute('data-ui-touch', '');
	host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147482700;pointer-events:none';
	const sh = host.attachShadow({ mode: 'open' });
	const st = document.createElement('style');
	st.textContent = CSS;
	root = document.createElement('div');
	root.className = 'tm';
	root.innerHTML = `
		<div class="vig"></div>
		<div class="panel">
			<h1>Você morreu</h1>
			<div class="who"></div>
			<div class="pen wait">${svg('hourglass')}<span>Calculando a EXP perdida…</span></div>
			<div class="opts"></div>
			<div class="dlinks"><button data-d="party">Pedir ressurreição ao grupo</button><button data-d="menu">Menu (Esc)</button></div>
		</div>
		<div class="wpill"><span class="d"></span><span>Morto · esperando ressurreição</span><button class="btn" data-d="back">Opções</button></div>`;
	sh.append(st, root);
	setupShadowCursorEvents({ _container: root });   // a mão do jogo nos botões: a camada não é um componente
	for (const type of ['mousedown', 'mouseup', 'click', 'contextmenu', 'touchstart', 'touchend']) {
		root.addEventListener(type, event => event.stopPropagation());
	}
	root.addEventListener('click', event => {
		const el = event.target.closest('[data-d]');
		if (el && !el.classList.contains('off')) action(el.dataset.d);
	});
	document.body.append(host);
	if (!document.getElementById('hovercard-cursor-css')) {
		const top = document.createElement('style');
		top.id = 'hovercard-cursor-css';
		top.textContent = 'body > .cursor { z-index: 2147483646 !important; }';
		document.head.append(top);
	}
}

function where() {
	const map = String(MapRenderer.currentMap || '').replace(/\.gat$/i, '');
	let name = map;
	try { name = DB.getMapName(`${map}.rsw`, '') || map; } catch { /* nome cru */ }
	const p = Session.Entity?.position;
	return { map, name, pos: p ? `${Math.round(p[0])}, ${Math.round(p[1])}` : '' };
}

function renderOpts() {
	const r = reviveInfo();
	let here;
	const off = (nome, texto) => `<div class="opt here off"><span class="oi">${svg('revive')}</span><span class="ot"><b>${nome}</b><small>${texto}</small></span></div>`;
	if (campo === 'ver') {
		here = off('Reviver aqui', 'Conferindo o Campo de Treino…');
	} else if (campo === 'indo') {
		here = off('Renascer aqui', 'Renascendo…');
	} else if (campo === 'sim') {
		here = `<div class="opt here" data-d="campo"><span class="oi">${svg('revive')}</span><span class="ot"><b>Renascer aqui <span class="cnt">grátis</span></b>
			<small>${campoErro.replace(/[<&]/g, '') || 'Campo de Treino: volta onde caiu, com HP e SP cheios. Não gasta Token.'}</small></span><kbd>1</kbd></div>`;
	} else if (r.pvp) {
		here = '';
	} else if (r.hell) {
		here = `<div class="opt here off"><span class="oi">${svg('revive')}</span><span class="ot"><b>Reviver aqui</b><small>Não dá para reviver sob Hell Power.</small></span></div>`;
	} else if (r.tokens > 0) {
		here = `<div class="opt here" data-d="here"><span class="oi">${svg('revive')}</span><span class="ot"><b>Reviver aqui <span class="cnt">${fmt(r.tokens)} Token${r.tokens > 1 ? 's' : ''}</span></b>
			<small>Gasta 1 Token of Siegfried. Volta com HP e SP cheios.</small></span><kbd>1</kbd></div>`;
	} else if (r.luz) {
		here = `<div class="opt here" data-d="here"><span class="oi">${svg('revive')}</span><span class="ot"><b>Reviver aqui</b>
			<small>Luz da Regeneração do homúnculo. Volta com parte do HP e sem SP.</small></span><kbd>1</kbd></div>`;
	} else {
		here = `<div class="opt here off"><span class="oi">${svg('revive')}</span><span class="ot"><b>Reviver aqui</b><small>Precisa de um Token of Siegfried na mochila.</small></span></div>`;
	}
	$('.opts').innerHTML = `
		${r.pvp && !campo ? '<div class="auto">Neste mapa o servidor pode <b>te mandar de volta sozinho</b>. Não há Token aqui.</div>' : ''}
		<div class="list">${here}
		<div class="opt save" data-d="save"><span class="oi">${svg('flag')}</span><span class="ot"><b>Voltar ao ponto de retorno</b><small>O último lugar salvo na Kafra.</small></span><kbd>2</kbd></div>
		<div class="opt wait" data-d="wait"><span class="oi">${svg('hourglass')}</span><span class="ot"><b>Esperar ressurreição</b><small>Fecha esta tela; alguém pode usar Ressurreição ou Folha de Yggdrasil em você.</small></span><kbd>3</kbd></div>
		</div>`;
	$('[data-d="party"]').style.display = Session.hasParty ? '' : 'none';
}

// Perda de EXP: compara a maior leitura dos últimos segundos com a atual, por 3 s depois da morte.
function renderPenalty(final) {
	const now = readExp();
	const lostB = Math.max(0, base.b - now.b), lostJ = Math.max(0, base.j - now.j);
	const pen = $('.pen');
	if (!lostB && !lostJ) {
		if (!final) return;
		pen.className = 'pen safe';
		pen.innerHTML = `${svg('shieldok')}<span>Nenhuma EXP perdida</span>`;
		return;
	}
	const nb = Number(BasicInfo.base_exp_next) || 0, nj = Number(BasicInfo.job_exp_next) || 0;
	const parts = [];
	if (lostB) parts.push(`${nb > 0 ? `${pct(lostB / nb * 100)}% ` : ''}da EXP de base (${fmt(lostB)})`);
	if (lostJ) parts.push(`${nj > 0 ? `${pct(lostJ / nj * 100)}% ` : ''}da de classe (${fmt(lostJ)})`);
	pen.className = 'pen loss';
	pen.innerHTML = `${svg('down')}<span>Perdeu ${parts.join(' e ')}</span>`;
}

function setWaiting(v) {
	waiting = v;
	root.classList.toggle('waiting', v);
}

function action(d) {
	if (d === 'campo') { renascer(); return; }
	if (d === 'here') { hideScreen(); Esc?.onResurectionRequest?.(); return; }
	if (d === 'save') { hideScreen(); Esc?.onReturnSavePointRequest?.(); return; }
	if (d === 'wait') { setWaiting(true); return; }
	if (d === 'back') { setWaiting(false); renderOpts(); return; }
	if (d === 'menu') { MenuEsc.show(); return; }
	if (d === 'party') {
		if (!Session.hasParty || Date.now() - partyAt < 10000) return;
		partyAt = Date.now();
		const w = where();
		const pkt = new PACKET.CZ.REQUEST_CHAT_PARTY();
		pkt.msg = `${Session.Entity.display.name} : Preciso de ressurreição em ${w.name} (${w.map} ${w.pos})`;
		Network.sendPacket(pkt);
		const b = $('[data-d="party"]');
		b.textContent = 'Pedido enviado ao grupo';
		b.classList.add('off');
		setTimeout(() => { if (b.isConnected) { b.textContent = 'Pedir ressurreição ao grupo'; b.classList.remove('off'); } }, 10000);
	}
}

function onKey(event) {
	if (!dead || waiting || MenuEsc.isOpen() || event.altKey || event.ctrlKey || event.metaKey) return;
	const a = document.activeElement;
	if (a && (a.matches?.('input, textarea') || a.isContentEditable)) return;
	const d = { 1: 'here', 2: 'save', 3: 'wait' }[event.key];
	if (!d) return;
	const el = $(`.opts [data-d="${d}"]`) || (d === 'here' ? $('.opts [data-d="campo"]') : null);
	if (!el) return;
	event.preventDefault();
	event.stopImmediatePropagation();
	action(el.dataset.d);
}
window.addEventListener('keydown', onKey, true);

function setScene(on) {
	try { Renderer.canvas.style.filter = on ? 'grayscale(.85) brightness(.7)' : ''; } catch { /* sem cena */ }
}

function hideScreen() {
	dead = false;
	clearInterval(expTimer);
	setScene(false);
	if (root) { root.classList.remove('on', 'waiting', 'menu'); root.dispatchEvent(new Event('x_remove')); }
	waiting = false;
}

// ---------------------------------------------------------------- quem matou (#429)
// O servidor avisa com `@@event morte mob <id> <nome>` ou `@@event morte pc 0 <nome>` (obs_death do Midgard). O aviso pode chegar
// um pouco antes ou depois do pacote da morte: vale o que chegou até 5 s da morte. A linha `.who` é uma só nos dois casos.
let killer = null;   // { kind, name, t }
const KILLER_MS = 5000;
const escHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function renderWho() {
	if (!root) return;
	const w = where(), place = `em <b>${escHtml(w.name)}</b>${w.pos ? ` (${w.pos})` : ''}`;
	const k = killer && Math.abs(killer.t - deathAt) < KILLER_MS ? killer : null;
	$('.who').innerHTML = k ? `Derrotado por <b class="${k.kind}">${escHtml(k.name)}</b> ${place}` : place;
}
function onKiller(text) {
	const m = /^(mob|pc) (\d+) (.+)$/.exec(String(text || '').trim());
	if (!m) return;
	killer = { kind: m[1], name: m[3].slice(0, 60), t: Date.now() };
	if (dead) renderWho();
}

const TelaMorte = {
	/** Aviso do servidor de quem matou o personagem (ligado no ExtensionBridge pelo menu_esc.py). */
	killer: onKiller,
	/** O personagem morreu. `escape` é o componente Escape (callbacks de reviver e voltar). */
	show(escape) {
		Esc = escape;
		ensure();
		dead = true;
		deathAt = Date.now();
		const recent = hist.filter(h => deathAt - h.t < 4000);
		const pool = recent.length ? recent : [readExp()];
		base = { b: Math.max(...pool.map(h => h.b)), j: Math.max(...pool.map(h => h.j)) };
		renderWho();
		const w = where();
		$('.pen').className = 'pen wait';
		$('.pen').innerHTML = `${svg('hourglass')}<span>Calculando a EXP perdida…</span>`;
		campo = (w.map === 'guild_vs2' || /^\d+#/.test(w.map)) && treino()?.dentro ? 'ver' : '';
		campoErro = '';
		renderOpts();
		if (campo) conferirCampo();
		setWaiting(false);
		// tema: tokens globais (UiTheme), sem classe própria
		root.classList.toggle('menu', MenuEsc.isOpen());
		root.classList.add('on');
		setScene(true);
		clearInterval(expTimer);
		expTimer = setInterval(() => {
			const final = Date.now() - deathAt > 3000;
			renderPenalty(final);
			if (final) clearInterval(expTimer);
		}, 250);
	},
	/** Reviveu, trocou de mapa ou saiu do jogo. */
	hide: hideScreen,
	isDead: () => dead,
	reviveInfo,
	canReviveHere,
};
globalThis.__telaMorte = TelaMorte;   // o ExtensionBridge entrega o aviso de quem matou por aqui (#429)
export default TelaMorte;

const CSS = `
.tm{position:fixed;inset:0;display:none;pointer-events:none;font:calc(var(--ui-fs) + 1px)/1.35 var(--ui-font);color:var(--ui-tx); /* tema:sobre-o-jogo (texto direto sobre o jogo, claro nos dois temas) */
	--line:var(--ui-line);--line2:var(--ui-line-2);--tx:var(--ui-tx);--tx2:var(--ui-tx-2);--tx3:var(--ui-tx-3);--bad:var(--ui-bad)}
.tm.on{display:block}
.tm *{box-sizing:border-box}
.tm button{font:inherit;color:inherit}
.vig{position:absolute;inset:0;background:radial-gradient(ellipse at center,transparent 35%,rgba(70,0,0,.55) 100%)} /* tema:sobre-o-jogo */
.panel{position:absolute;left:50%;top:52%;transform:translate(-50%,-50%);width:min(620px,92vw);pointer-events:auto;text-align:center;transition:opacity .2s,transform .2s}
.tm.waiting .panel,.tm.menu .panel{opacity:0;transform:translate(-50%,-45%);pointer-events:none}
.tm.menu .wpill{display:none!important}
h1{margin:0;font:600 calc(var(--ui-fs) + 31px)/1.1 var(--ui-font);letter-spacing:.06em;color:#f2c9c9;text-shadow:0 2px 18px rgba(0,0,0,.8),0 0 30px rgba(200,40,40,.35)} /* tema:sobre-o-jogo */
.who{margin-top:8px;color:#d9d0d0;text-shadow:0 1px 4px #000} /* tema:sobre-o-jogo */
.who b{color:#fff} /* tema:sobre-o-jogo */
.who b.mob,.who b.pc{color:#ffb4b4} /* tema:sobre-o-jogo */
.pen{display:inline-flex;align-items:center;gap:8px;margin-top:12px;padding:6px 12px;border-radius:20px;font-size:calc(var(--ui-fs) - 0.5px);background:rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.12);min-height:30px} /* tema:sobre-o-jogo */
.pen.wait{color:#c9cfdb} /* tema:sobre-o-jogo */
.pen.safe{color:#a9efc4;border-color:rgba(95,211,141,.35)} /* tema:sobre-o-jogo */
.pen.loss{color:#ffc4c4;border-color:rgba(239,106,106,.35)} /* tema:sobre-o-jogo */
.pen svg{width:15px;height:15px;flex:none} /* tema:sobre-o-jogo */
.opts{margin-top:22px;text-align:left}
.list{display:grid;gap:10px}
.opt{display:flex;align-items:center;gap:14px;padding:14px 16px;border-radius:min(14px, var(--ui-r-max, 99px));cursor:pointer;background:var(--ui-panel);border:1px solid var(--line2);
	box-shadow:0 10px 30px rgba(0,0,0,.4);backdrop-filter:blur(10px);transition:border-color .12s,background .12s,transform .08s}
.opt:hover{border-color:color-mix(in srgb,var(--ui-ac) 55%,transparent);background:var(--ui-tile)}
.opt:active{transform:scale(.99)}
.opt .oi{width:44px;height:44px;border-radius:min(12px, var(--ui-r-max, 99px));display:grid;place-items:center;flex:none}
.opt .oi svg{width:24px;height:24px}
.opt .ot{flex:1;min-width:0}
.opt .ot b{display:block;font-size:calc(var(--ui-fs) + 2px);font-weight:600}
.opt .ot small{color:var(--tx2);font-size:calc(var(--ui-fs) - 0.5px)}
.opt kbd{color:var(--tx3);border:1px solid var(--line2);border-radius:min(5px, var(--ui-r-max, 99px));padding:4px 7px;font:600 calc(var(--ui-fs) - 2px)/1 var(--ui-font)}
.opt.here .oi{background:color-mix(in srgb,var(--ui-ok) 14%,transparent);color:var(--ui-ok)}
.opt.save .oi{background:color-mix(in srgb,var(--ui-ac) 14%,transparent);color:var(--ui-gold)}
.opt.wait .oi{background:color-mix(in srgb,var(--ui-info) 12%,transparent);color:var(--ui-info)}
.opt.off{opacity:.5;cursor:not-allowed}
.opt.off:hover{border-color:var(--line2);background:var(--ui-panel)}
.cnt{font-size:calc(var(--ui-fs) - 1px);color:var(--ui-ok);background:color-mix(in srgb,var(--ui-ok) 12%,transparent);border-radius:10px;padding:2px 8px;margin-left:6px;font-weight:600}
.auto{margin-bottom:10px;padding:12px 16px;border-radius:min(14px, var(--ui-r-max, 99px));background:var(--ui-panel);border:1px solid var(--line2);color:var(--tx2)}
.auto b{color:var(--tx)}
.dlinks{margin-top:14px;display:flex;justify-content:center;gap:16px;font-size:calc(var(--ui-fs) - 0.5px)} /* tema:sobre-o-jogo */
.dlinks button{background:none;border:0;color:#cfd3dc;cursor:pointer;text-shadow:0 1px 3px #000;padding:2px} /* tema:sobre-o-jogo */
.dlinks button:hover{color:#fff;text-decoration:underline} /* tema:sobre-o-jogo */
.dlinks button.off{color:#8fe0a9;cursor:default;text-decoration:none} /* tema:sobre-o-jogo */
.wpill{position:absolute;left:50%;top:120px;transform:translateX(-50%);pointer-events:auto;display:none;align-items:center;gap:12px;
	padding:8px 10px 8px 16px;border-radius:24px;background:var(--ui-panel);border:1px solid color-mix(in srgb,var(--ui-bad) 40%,transparent);box-shadow:0 10px 30px rgba(0,0,0,.45)}
.tm.waiting .wpill{display:flex}
.wpill .d{width:8px;height:8px;border-radius:50%;background:var(--bad);animation:pulse 1.4s infinite}
@keyframes pulse{50%{opacity:.3}}
.btn{height:30px;padding:0 12px;border-radius:9px;border:1px solid var(--line2);background:var(--ui-tile);cursor:pointer}
.btn:hover{background:var(--ui-tile-h)}
`;
