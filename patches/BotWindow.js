/**
 * UI/Components/BotWindow/BotWindow.js — a janela do Auto Caça (bot nativo).
 *
 * O cérebro é o módulo C++ do map-server (third-party/autocaca, comando @botui).
 * A janela só edita a configuração (um rascunho; Salvar manda tudo de uma vez e o
 * servidor valida tudo-ou-nada, com a revisão para não sobrescrever uma mudança feita
 * em outro lugar) e mostra o que o bot está fazendo (o servidor empurra o status a
 * cada 1 s por `@@event botui` enquanto a janela está aberta).
 *
 *   @botui <id> get                       -> ok|{rev, town, cfg, mobs, st}
 *   @botui <id> set <rev> semdano=0;rota=1;ign=1002,1063
 *                                         -> ok|{...} | erro|motivo | conflito|{...}
 *   @botui <id> on | off                  -> ok|{...} | erro|motivo
 *   @botui <id> menu 1|0                  -> ok  (liga/desliga o status ao vivo)
 *
 * Também exporta o BotIcon: botão fixo na HUD (à esquerda do de Caçadas), com um
 * ponto verde quando o bot está ligado. `@bot janela` no chat abre a janela.
 * Instalado por scripts/mochila/bot.py. Doc: ro-source/BOT-PROJECT.md (F3).
 */
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import Preferences from 'Core/Preferences.js';
import Renderer from 'Renderer/Renderer.js';
import Entity from 'Renderer/Entity/Entity.js';
import SpriteRenderer from 'Renderer/SpriteRenderer.js';
import Camera from 'Renderer/Camera.js';
import MonsterNameTable from 'DB/Monsters/MonsterNameTable.js';
import html from './BotWindow.html?raw';
import css from './BotWindow.css?raw';

const CMD = 'botui';
const BotWindow = new GUIComponent('BotWindow', css);
BotWindow.render = () => html;

const prefs = Preferences.get('BotWindow', { x: 220, y: 70, tab: 'cacada' }, 1.0);

// Abas que ainda não existem: em que fase chegam e o que vão ter.
const SOON = {
	ataque: ['Ataque — fase F4', 'Habilidades em rodízio, nível de uso, condições (HP do alvo, nº de inimigos), skill de área sem pegar monstro ignorado, guardar SP para os buffs. Hoje o bot usa o ataque básico.'],
	suporte: ['Suporte — fase F6', 'Buffs mantidos e curas por limiar, em você, no grupo, no líder ou no homúnculo.'],
	sobrevivencia: ['Sobrevivência — fase F5', 'Poção de HP e SP por limiar (automática ou escolhida) e sentar para descansar.'],
	consumiveis: ['Consumíveis — fase F5', 'Poções de velocidade, itens que tiram status, bônus de EXP e Asa de Mosca (fugir de MVP, vida baixa, cercado, sem monstro).'],
	coleta: ['Coleta — fase F8', 'Pegar os itens do chão fora da luta, com raio e lista de ignorados; respeitando a trava de itens e o auto-sell.'],
	grupo: ['Grupo — fase F6', 'Postura (tanque, corpo a corpo, distância, suporte) e cooperação com os companheiros.'],
	perfis: ['Perfis — fase F9', 'Configurações nomeadas por personagem: salvar, renomear, carregar e excluir.']
};

// Códigos de estado do servidor -> [o que aparece, a explicação].
const STATES = {
	desligado: ['Desligado', 'O bot está desligado: você controla o personagem. Ligue o Auto Caça para ele voltar a agir.'],
	'procurando-alvo': ['Procurando alvo', 'O bot está olhando em volta e ainda não escolheu um monstro.'],
	patrulhando: ['Indo até os monstros', 'Nenhum monstro da lista na tela: o bot anda até o próximo monstro vivo do mapa pelo caminho mais curto.'],
	'indo-ate-alvo': ['Indo até {alvo}', 'O bot escolheu {alvo} e está andando até ele.'],
	atacando: ['Atacando {alvo}', 'O bot está lutando contra {alvo}.'],
	'alvo-inalcancavel': ['Alvo fora de alcance', 'O monstro escolhido não tinha caminho (ou o bot não conseguiu acertá-lo). Ele procura outro.'],
	'alvo-imune': ['Alvo imune ao seu ataque', 'O elemento do seu ataque não fere esse monstro. O bot procura outro; ligue "Atacar mesmo sem causar dano" para bater assim mesmo.'],
	'sem-alvo-valido': ['Sem alvo válido', 'Nenhum monstro serve agora: estão desmarcados, com outro jogador ou com outro bot. Revise a lista ou mude de mapa.'],
	'suspenso-manual': ['Pausado: você está no comando', 'Você mexeu no personagem, então o bot esperou. Ele volta sozinho 3 s depois do seu último comando.'],
	explorando: ['Explorando (teste)', 'Modo de teste @bot explorar: anda até os monstros sem atacar.'],
	'indo-ponto': ['Indo para um ponto (teste)', 'Modo de teste @bot ir.']
};

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
let ask = null;
let server = null;          // última resposta completa do servidor
let draft = null;           // { semdano, rota, ign: Set }
let live = null;            // último status (get ou @@event)
let busy = false;
let tab = prefs.tab || 'cacada';
const sprites = new Map();  // mob id -> { entity, canvas }

const root = () => BotWindow.getRoot();
const $ = s => root()?.querySelector(s);
const mobName = id => MonsterNameTable[id] || `Monstro #${id}`;

function el(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

function message(text, kind) {
	const m = $('.bw-msg');
	if (!m) return;
	m.textContent = text || '';
	m.className = `bw-msg ${kind || ''}`;
}

async function request(verb, text, timeout = 6000) {
	if (!ask) throw new Error('Ponte com o servidor indisponível.');
	const raw = await ask(CMD, text ? `${verb} ${text}` : verb, timeout);
	const bar = raw.indexOf('|');
	const kind = bar < 0 ? raw : raw.slice(0, bar);
	const rest = bar < 0 ? '' : raw.slice(bar + 1);
	let data = null;
	if (rest.startsWith('{')) {
		try { data = JSON.parse(rest); } catch { data = null; }
	}
	return { kind, data, text: rest };
}

// ---------------------------------------------------------------------------
// Rascunho
// ---------------------------------------------------------------------------
function draftFrom(cfg) {
	return { semdano: !!cfg?.semdano, rota: !!cfg?.rota, ign: new Set((cfg?.ign || []).map(Number)) };
}

function isDirty() {
	if (!server || !draft) return false;
	const s = draftFrom(server.cfg);
	if (s.semdano !== draft.semdano || s.rota !== draft.rota || s.ign.size !== draft.ign.size) return true;
	for (const id of draft.ign) if (!s.ign.has(id)) return true;
	return false;
}

function accept(data, { keepDraft = false } = {}) {
	if (!data) return;
	server = data;
	live = data.st || live;
	if (!keepDraft || !draft) draft = draftFrom(data.cfg);
	draw();
}

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------
function drawTabs() {
	root().querySelectorAll('.bw-nav button').forEach(b => {
		b.classList.toggle('on', b.dataset.tab === tab);
		b.classList.toggle('soon', !!SOON[b.dataset.tab]);
	});
	const pane = SOON[tab] ? 'soon' : tab;
	root().querySelectorAll('.bw-pane').forEach(p => p.classList.toggle('on', p.dataset.pane === pane));
	if (SOON[tab]) {
		$('.bw-soon-title').textContent = SOON[tab][0];
		$('.bw-soon-text').textContent = SOON[tab][1];
	}
}

function spriteFor(id) {
	let s = sprites.get(id);
	if (!s) {
		const entity = new Entity();
		entity.set({ GID: `autocaca_${id}`, objecttype: Entity.TYPE_MOB, job: id, action: 0, direction: 0, hideShadow: true });
		const canvas = el('canvas');
		canvas.width = 88;
		canvas.height = 88;
		s = { entity, canvas };
		sprites.set(id, s);
	}
	return s;
}

function drawMobs() {
	const box = $('.bw-mobs');
	box.replaceChildren();
	const mobs = (server?.mobs || []).map(([id, alive, lv, mvp]) => ({ id, alive, lv, mvp: !!mvp }));
	if (!mobs.length) {
		box.append(el('div', 'bw-empty', server?.town ? 'Cidade: o bot não caça aqui.' : 'Nenhum monstro neste mapa.'));
		return;
	}
	mobs.sort((a, b) => (a.mvp - b.mvp) || a.lv - b.lv || mobName(a.id).localeCompare(mobName(b.id)));
	for (const mob of mobs) {
		const card = el('label', 'bw-mob');
		const check = el('input');
		check.type = 'checkbox';
		const text = el('div', 'bw-mob-text');
		text.append(el('b', '', mobName(mob.id)));
		if (mob.mvp) {
			card.classList.add('mvp');
			check.disabled = true;
			text.append(el('small', 'mvp', 'MVP · nunca é alvo'));
		} else {
			const on = !draft.ign.has(mob.id);
			check.checked = on;
			card.classList.toggle('off', !on);
			text.append(el('small', '', `Nv ${mob.lv} · ${mob.alive} vivo${mob.alive === 1 ? '' : 's'}`));
			check.addEventListener('change', () => {
				if (check.checked) draft.ign.delete(mob.id); else draft.ign.add(mob.id);
				card.classList.toggle('off', !check.checked);
				drawFoot();
			});
		}
		card.title = `${mobName(mob.id)} · #${mob.id}`;
		card.append(check, spriteFor(mob.id).canvas, text);
		box.append(card);
	}
}

function fill(template, alvo) {
	return template.replace(/\{alvo\}/g, alvo || 'o monstro');
}

function since(ms) {
	const s = Math.floor((ms || 0) / 1000);
	const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
	return h ? `${h} h ${m} min` : m ? `${m} min ${r} s` : `${r} s`;
}

function drawLive() {
	const st = live || { on: 0, s: 'desligado' };
	const alvo = st.t ? mobName(st.t) : '';
	const [label, why] = STATES[st.s] || [st.s, ''];
	const on = !!st.on;
	$('.bw-dot').className = `bw-dot ${on ? (st.s === 'suspenso-manual' ? 'paused' : 'on') : ''}`;
	$('.bw-live-text').textContent = fill(label, alvo);
	$('.bw-adv-state').textContent = fill(label, alvo);
	$('.bw-adv-why').textContent = fill(why, alvo);
	$('.bw-adv-since').textContent = on ? `Ligado há ${since(st.up)}.` : 'Bot desligado.';
	const set = (sel, v) => { $(sel).textContent = String(v ?? 0); };
	set('.bw-s-k', st.k);
	set('.bw-s-d', st.d);
	set('.bw-s-p', st.p);
	set('.bw-s-r', st.r);
	set('.bw-s-st', st.st);
	$('.bw-s-pos').textContent = st.m ? `${st.m} (${st.x}, ${st.y})` : '—';
	$('.bw-map').textContent = st.m || server?.map || '—';
	const sw = $('.bw-on');
	if (!busy) sw.checked = on;
	sw.disabled = busy || (!!server?.town && !on);
	sw.closest('label').title = server?.town && !on ? 'Cidade: o bot não liga aqui.' : 'Liga e desliga o bot';
	BotIcon.update(on, st.s);
}

function drawFoot() {
	const dirty = isDirty();
	$('.bw-save').disabled = busy || !dirty;
	$('.bw-discard').disabled = busy || !dirty;
	if (dirty && !busy && !$('.bw-msg').classList.contains('error')) message('Alterações não salvas.');
}

function draw() {
	if (!BotWindow.__active || !draft) return;
	drawTabs();
	$('.bw-semdano').checked = draft.semdano;
	$('.bw-rota').checked = draft.rota;
	drawMobs();
	drawLive();
	drawFoot();
}

// O sprite de cada monstro, desenhado a cada quadro enquanto a aba Caçada está à vista.
function renderSprites() {
	if (!BotWindow.__active || tab !== 'cacada') return;
	const cameraDirection = Camera.direction;
	Camera.direction = 0;
	try {
		for (const { entity, canvas } of sprites.values()) {
			if (!canvas.isConnected) continue;
			const ctx = canvas.getContext('2d');
			ctx.clearRect(0, 0, canvas.width, canvas.height);
			SpriteRenderer.bind2DContext(ctx, canvas.width / 2, canvas.height - 6);
			entity.renderEntity(ctx);
		}
	} catch {
		// sprite ainda carregando: tenta no próximo quadro
	} finally {
		Camera.direction = cameraDirection;
	}
}

// ---------------------------------------------------------------------------
// Ações
// ---------------------------------------------------------------------------
async function load(quiet) {
	try {
		const r = await request('get');
		if (r.kind !== 'ok') throw new Error(r.text || 'Resposta inesperada.');
		accept(r.data);
		if (!quiet) message('');
	} catch (e) {
		message(`${e.message} Feche e abra a janela para tentar de novo.`, 'error');
	}
}

async function save() {
	if (!isDirty() || busy) return true;
	busy = true;
	drawFoot();
	message('Salvando...');
	try {
		const body = `semdano=${draft.semdano ? 1 : 0};rota=${draft.rota ? 1 : 0};ign=${[...draft.ign].join(',')}`;
		const r = await request('set', `${server.rev} ${body}`);
		busy = false;
		if (r.kind === 'ok') {
			accept(r.data);
			message('Salvo.', 'ok');
			return true;
		}
		if (r.kind === 'conflito') {
			accept(r.data);
			message('A configuração mudou em outro lugar (ex.: pelo chat). Recarreguei a versão do servidor; refaça a mudança.', 'error');
			return false;
		}
		message(r.text || 'Não foi possível salvar.', 'error');
		return false;
	} catch (e) {
		busy = false;
		message(e.message, 'error');
		return false;
	} finally {
		busy = false;
		drawFoot();
	}
}

async function toggleOn(want) {
	if (busy) return;
	if (want && isDirty() && !(await save())) {
		drawLive();
		return;
	}
	busy = true;
	message(want ? 'Ligando...' : 'Desligando...');
	try {
		const r = await request(want ? 'on' : 'off');
		busy = false;
		if (r.kind === 'ok') {
			accept(r.data, { keepDraft: true });
			message(want ? 'Bot ligado.' : 'Bot desligado.', 'ok');
		} else {
			message(r.text || 'Não foi possível.', 'error');
		}
	} catch (e) {
		message(e.message, 'error');
	} finally {
		busy = false;
		drawLive();
		drawFoot();
	}
}

// ---------------------------------------------------------------------------
// Ciclo de vida
// ---------------------------------------------------------------------------
BotWindow.setTransport = fn => { ask = fn; };

/** `@@event botui <json>`: status ao vivo, ou {"open":1} (@bot janela). */
BotWindow.serverEvent = function (text) {
	let data;
	try { data = JSON.parse(text); } catch { return; }
	if (data.open) { this.open(); return; }
	live = data;
	if (this.__active) drawLive();
	else BotIcon.update(!!data.on, data.s);
};

BotWindow.open = async function () {
	if (!this.__active) this.append();
	message('Carregando...');
	await load();
	request('menu', '1').catch(() => {});
};

BotWindow.toggle = function () { if (this.__active) this.remove(); else this.open(); };

BotWindow.init = function () {
	this._host.style.left = `${prefs.x}px`;
	this._host.style.top = `${prefs.y}px`;
	this.draggable('.bw-titlebar');
	$('.bw-close').addEventListener('click', () => this.remove());
	root().querySelectorAll('.bw-nav button').forEach(b => b.addEventListener('click', () => {
		tab = b.dataset.tab;
		prefs.tab = tab;
		prefs.save?.();
		drawTabs();
	}));
	$('.bw-on').addEventListener('change', e => toggleOn(e.target.checked));
	$('.bw-semdano').addEventListener('change', e => { draft.semdano = e.target.checked; drawFoot(); });
	$('.bw-rota').addEventListener('change', e => { draft.rota = e.target.checked; drawFoot(); });
	root().querySelectorAll('[data-all]').forEach(b => b.addEventListener('click', () => {
		const all = b.dataset.all === '1';
		for (const [id, , , mvp] of server?.mobs || []) {
			if (mvp) continue;
			if (all) draft.ign.delete(id); else draft.ign.add(id);
		}
		draw();
	}));
	$('.bw-save').addEventListener('click', save);
	$('.bw-discard').addEventListener('click', () => {
		draft = draftFrom(server?.cfg);
		message('Alterações descartadas.');
		draw();
	});
};

BotWindow.onAppend = function () {
	Renderer.render(renderSprites);
};

BotWindow.onKeyDown = function (event) {
	if (event.key === 'Escape') { this.remove(); return false; }
	return true;
};

BotWindow.onRemove = function () {
	Renderer.stop(renderSprites);
	request('menu', '0').catch(() => {});
	if (isDirty()) draft = draftFrom(server?.cfg);  // fechar sem salvar = descartar
	prefs.x = this._host.offsetLeft;
	prefs.y = this._host.offsetTop;
	prefs.save?.();
};

globalThis.__botWindow = BotWindow;

// ---------------------------------------------------------------------------
// Ícone fixo na HUD (à esquerda do de Caçadas)
// ---------------------------------------------------------------------------
const iconCss = `:host{right:299px;top:17px;width:48px;height:48px;z-index:60}
#BotIcon{position:relative;width:48px;height:48px}
#BotIcon button{width:43px;height:43px;padding:0;border:1px solid #b89149;border-radius:8px;background:linear-gradient(#2c3f5a,#22262d);cursor:pointer;box-shadow:0 2px 6px #0008;display:flex;align-items:center;justify-content:center}
#BotIcon button:hover{border-color:#ffe1a0;background:linear-gradient(#3b5578,#2b3038)}
#BotIcon svg{width:30px;height:30px;pointer-events:none;filter:drop-shadow(0 1px 1px #000)}
#BotIcon i{position:absolute;right:3px;bottom:3px;width:11px;height:11px;border-radius:50%;background:#5b5f66;border:1px solid #111;pointer-events:none}
#BotIcon i.on{background:#43b05c;box-shadow:0 0 6px #5fe07a}
#BotIcon i.paused{background:#d9a43a;box-shadow:0 0 6px #e2c46c}`;
// Arte própria: espada na diagonal dentro de uma seta circular (automático).
const ICON_SVG = '<svg viewBox="0 0 32 32" aria-hidden="true">'
	+ '<path d="M26 9.5A11.5 11.5 0 1 0 27.5 18" fill="none" stroke="#f2c96b" stroke-width="2.4" stroke-linecap="round"/>'
	+ '<path d="M27.5 4.5v6h-6" fill="none" stroke="#f2c96b" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'
	+ '<path d="M20.5 9.5l-9 9" stroke="#ffe7a8" stroke-width="2.6" stroke-linecap="round"/>'
	+ '<path d="M10 17l5 5M9.5 22.5l-2 2" stroke="#ffe7a8" stroke-width="2.2" stroke-linecap="round"/>'
	+ '</svg>';
const BotIcon = new GUIComponent('BotIcon', iconCss);
BotIcon.render = () => `<div id="BotIcon"><button title="Auto Caça">${ICON_SVG}</button><i></i></div>`;
BotIcon.needFocus = false;
BotIcon.mouseMode = GUIComponent.MouseMode.CROSS;
let iconTimer = null;
let iconState = { on: false, s: 'desligado' };
BotIcon.init = function () {
	const button = this.getRoot().querySelector('button');
	button.addEventListener('mousedown', event => event.stopImmediatePropagation());
	button.addEventListener('click', () => BotWindow.toggle());
};
BotIcon.update = function (on, s) {
	iconState = { on: !!on, s: s || iconState.s };
	const dot = this.getRoot?.()?.querySelector('i');
	if (!dot) return;
	dot.className = iconState.on ? (iconState.s === 'suspenso-manual' ? 'paused' : 'on') : '';
	const label = (STATES[iconState.s] || ['Desligado'])[0].replace(/\{alvo\}/g, 'o monstro');
	this.getRoot().querySelector('button').title = iconState.on ? `Auto Caça: ${label}` : 'Auto Caça (desligado)';
};
// A cada mapa pronto o ícone volta; pergunta o estado um pouco depois (o servidor ainda está no warp)
// e reabre o status ao vivo se a janela continuar aberta.
BotIcon.onAppend = function () {
	this.update(iconState.on, iconState.s);
	clearTimeout(iconTimer);
	iconTimer = setTimeout(async () => {
		try {
			const r = await request('get', '', 6000);
			if (r.kind !== 'ok') return;
			if (BotWindow.__active) {
				accept(r.data, { keepDraft: isDirty() });
				request('menu', '1').catch(() => {});
			} else {
				server = r.data;
				live = r.data.st;
				BotIcon.update(!!live?.on, live?.s);
			}
		} catch {
			// sem resposta: o próximo mapa tenta de novo
		}
	}, 2500);
};

export const botIcon = UIManager.addComponent(BotIcon);
export default UIManager.addComponent(BotWindow);
