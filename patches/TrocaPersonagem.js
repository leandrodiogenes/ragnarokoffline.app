/**
 * Troca rápida de personagem (épico 32: #433 lista, #434 janela, #435 entrar direto, #436 desenho). Prévia aprovada:
 * docs/troca-personagem/prototipo.html.
 *
 * - Lista: o CharEngine entrega a lista da seleção de personagem a cada entrada (setList). Os outros personagens não mudam enquanto
 *   estão fora; o atual é lido ao vivo da sessão.
 * - Entrar: manda o mesmo CZ_RESTART do Esc → Trocar personagem e registra um gancho na tela de seleção (UI/ScreenHooks.js). Na volta
 *   ao char-server o gancho esconde a CharSelect, acha o GID escolhido e aperta "jogar" sozinho. Qualquer imprevisto devolve a tela de
 *   seleção normal com o motivo.
 * - Recusa do servidor (ZC_RESTART_ACK 0: 10 s depois de combate) chega por onRestartAnswer (gancho no MapEngine) e vira a espera.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Renderer from 'Renderer/Renderer.js';
import Session from 'Engine/SessionStorage.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import DB from 'DB/DBManager.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import ScreenHooks from 'UI/ScreenHooks.js';
import ExitHooks from 'UI/ExitHooks.js';
import Escape from 'UI/Components/Escape/Escape.js';
import MenuEsc from 'UI/Components/MenuEsc/MenuEsc.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { screenToast } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { hotkeyTyping, mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { drawChar, loadChar, makeChar } from 'UI/Components/LegadoWindow/CharSprite.js';

const WAIT_S = 10;          // prevent_logout do servidor (conf/battle/player.conf)
const FRAME = 120;          // ms entre quadros dos desenhos
const STAT_KEYS = ['STR', 'AGI', 'VIT', 'INT', 'DEX', 'LUK'];
const TRAIT_KEYS = ['POW', 'STA', 'WIS', 'SPL', 'CON', 'CRT'];
/** 4ª classe (Dragon Knight 4252 … Spirit Handler 4308, com as bebês): mostra os traits mesmo zerados. */
const fourth = job => job >= 4252 && job <= 4320;

const prefs = Preferences.get('TrocaPersonagem', { x: -1, y: -1, hotkey: null, known: {}, max: {} }, 1.0);

// ---------------------------------------------------------------- lista da conta (#433)
// Quem existe na conta vem do servidor (`legui chars`, do Legado: lê a tabela `char`), porque a lista da seleção pode chegar
// incompleta: o auto-login entra assim que o personagem aparece, antes das outras páginas. Os detalhes que só a seleção tem
// (slot, zeny, último mapa, HP/SP, atributos) ficam guardados por conta, a cada personagem visto.
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
let ask = null;
let server = null, serverAt = 0;   // [{ gid, name, job, base, jl, look }] da última consulta
function copy(c) {
	return {
		gid: num(c.GID), slot: num(c.CharNum), name: String(c.name ?? ''), job: num(c.job), base: num(c.level), jl: num(c.joblevel),
		zeny: num(c.money), map: String(c.lastMap ?? c.mapName ?? '').replace(/\.(gat|rsw)$/i, ''),
		hp: [num(c.hp), num(c.maxhp)], sp: [num(c.sp), num(c.maxsp)], st: [c.Str, c.Agi, c.Vit, c.Int, c.Dex, c.Luk].map(num),
		del: Boolean(c.DeleteDate),
		look: {
			job: num(c.job), sex: num(c.sex), head: num(c.head), headpalette: num(c.headpalette), bodypalette: num(c.bodypalette),
			body: num(c.body), weapon: num(c.weapon), shield: num(c.shield), accessory: num(c.accessory), accessory2: num(c.accessory2),
			accessory3: num(c.accessory3), robe: num(c.Robe ?? c.robe),
		},
	};
}
const acct = () => String(Session.AID || 0);
function known() {
	if (!prefs.known || typeof prefs.known !== 'object') prefs.known = {};
	return (prefs.known[acct()] ||= {});
}
const maxSlots = () => num(prefs.max?.[acct()]);
/** Chamado pelo CharEngine ao escolher um personagem: guarda o que a seleção recebeu até ali. */
function setList(list, max) {
	if (!Array.isArray(list)) return;
	const k = known();
	for (const c of list.map(copy)) k[c.gid] = c;
	if (num(max)) { if (!prefs.max || typeof prefs.max !== 'object') prefs.max = {}; prefs.max[acct()] = Math.max(num(max), list.length); }
	prefs.save?.();
}
/** Personagem que o servidor conhece mas a seleção ainda não mostrou: sem slot, zeny, mapa, HP/SP e atributos. */
const blank = s => ({ gid: s.gid, slot: -1, name: s.name, job: s.job, base: s.base, jl: s.jl, zeny: null, map: '', hp: null, sp: null, st: null, tr: null, del: false, look: s.look });
function merged() {
	const k = known();
	const list = server
		? server.map(s => (s.full ? { ...s } : k[s.gid] ? { ...k[s.gid], name: s.name, job: s.job, base: s.base, jl: s.jl, look: s.look } : blank(s)))
		: Object.values(k);
	return list.sort((a, b) => (a.slot < 0) - (b.slot < 0) || a.slot - b.slot || b.base - a.base);
}
const lookOf = (v, i, pile) => ({ job: num(v[2]), sex: num(v[i]), head: num(v[i + 1]), headpalette: num(v[i + 2]), bodypalette: num(v[i + 3]), body: num(v[i + 4]),
	weapon: num(v[i + 5]), shield: num(v[i + 6]), accessory: num(v[i + 7]), accessory2: num(v[i + 8]), accessory3: num(v[i + 9]), robe: num(v[i + 10]), pile: String(pile || '') });
async function askJson(line) {
	const text = String(await ask('legui', line, 10000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1));
	return JSON.parse(text.slice(cut + 1) || '[]');
}
async function fetchServer() {
	if (!ask) return false;
	try {
		// roster (#438): tudo, inclusive traits. Linha: [[id, slot, classe, base, job, zeny, hp, hp máx, sp, sp máx, 6 atributos, 6 traits,
		// apagando, sexo, cabelo, cor do cabelo, cor da roupa, roupa, arma, escudo, baixo, topo, meio, capa], "mapa", "nome", "camadas do Armário"]
		const rows = await askJson('roster');
		server = rows.map(([v, map, name, pile]) => ({
			full: true, gid: num(v[0]), slot: num(v[1]), name: String(name), job: num(v[2]), base: num(v[3]), jl: num(v[4]), zeny: num(v[5]),
			hp: [num(v[6]), num(v[7])], sp: [num(v[8]), num(v[9])], st: v.slice(10, 16).map(num), tr: v.slice(16, 22).map(num), del: Boolean(v[22]),
			map: String(map || '').replace(/\.(gat|rsw)$/i, ''), look: lookOf(v, 23, pile),
		}));
	} catch {
		try {
			// Servidor sem o roster: só quem existe e a aparência (`legui chars`); o resto vem do que a seleção mostrou.
			const rows = await askJson('chars');
			// [caminho, nome, classe, [id, classe, base, job, sexo, cabelo, cor do cabelo, cor da roupa, roupa, arma, escudo, baixo, topo, meio, capa]]
			server = rows.map(([, name, , v, pile]) => ({
				gid: num(v[0]), name: String(name), job: num(v[1]), base: num(v[2]), jl: num(v[3]),
				look: { job: num(v[1]), sex: num(v[4]), head: num(v[5]), headpalette: num(v[6]), bodypalette: num(v[7]), body: num(v[8]), weapon: num(v[9]),
					shield: num(v[10]), accessory: num(v[11]), accessory2: num(v[12]), accessory3: num(v[13]), robe: num(v[14]), pile: String(pile || '') },
			}));
		} catch { return false; }
	}
	serverAt = Date.now();
	return true;
}
/** O personagem atual com os valores ao vivo. */
function live(c) {
	if (!c || c.gid !== num(Session.GID)) return c;
	const e = Session.Entity, out = { ...c };
	if (!e) return out;
	if (e.job != null) out.job = num(e.job);
	if (e.clevel) out.base = num(e.clevel);
	if (e.joblevel) out.jl = num(e.joblevel);
	if (Number.isFinite(Number(e.money))) out.zeny = num(e.money);
	const map = String(MapRenderer.currentMap || '').replace(/\.gat$/i, '');
	if (map) out.map = map;
	if (e.life?.hp_max) { out.hp = [num(e.life.hp), num(e.life.hp_max)]; out.sp = [num(e.life.sp), num(e.life.sp_max)]; }
	return out;
}
const chars = () => merged().map(live);
const jobName = job => String(MonsterTable[job] || `Classe ${job}`);
function mapName(map) {
	if (!map) return '—';
	try { return DB.getMapName(`${map}.rsw`, '') || map; } catch { return map; }
}
const fmt = n => num(n).toLocaleString('pt-BR');
const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

// ---------------------------------------------------------------- desenho dos personagens (#436)
const people = new Map();   // look -> { entity, ready, loading, retryAt }
let peopleN = 0;
function person(look) {
	const key = JSON.stringify(look);
	if (!people.has(key)) {
		const p = { entity: makeChar(look, `troca${peopleN++}`), ready: false, loading: false, retryAt: 0 };
		people.set(key, p);
		loadPerson(p);
	}
	return people.get(key);
}
function loadPerson(p) {
	p.loading = true;
	loadChar(p.entity).then(ok => { p.ready = ok; p.loading = false; p.retryAt = ok ? 0 : Date.now() + 2000; })
		.catch(() => { p.loading = false; p.retryAt = Date.now() + 2000; });
}
let figures = [];           // { canvas, person }
let lastFrame = 0;
function drawFigures(force) {
	const now = Date.now();
	if (!force && now - lastFrame < FRAME) return;
	lastFrame = now;
	for (const f of figures) {
		if (!f.canvas.isConnected) continue;
		if (f.person.ready) drawChar(f.canvas, f.person.entity, { action: 0, time: now });
		else if (!f.person.loading && now >= f.person.retryAt) loadPerson(f.person);
	}
}
function figure(look, w, h) {
	const canvas = document.createElement('canvas');
	canvas.width = w; canvas.height = h;
	figures.push({ canvas, person: person(look) });
	return canvas;
}

// ---------------------------------------------------------------- janela (#434)
const win = new GUIComponent('TrocaPersonagem', '');
let sel = -1;               // gid escolhido
let keyControl = null;
let phase = null;           // null | 'leaving' | 'select' | 'loading'
let target = null;          // personagem escolhido para entrar
let waitTimer = 0, ackTimer = 0, selTimer = 0, loadTimer = 0;
let unhook = null;

const root = () => win.getRoot();
const $ = s => root().querySelector(s);

win.render = () => `<style>${CSS}</style>
<div class="tp">
	<div class="wh" data-ui-toast-barra>
		<svg viewBox="0 0 24 24" class="ttl-ic" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17.5" cy="9" r="2.5"/><path d="M15 14.6c.8-.4 1.6-.6 2.5-.6 2.5 0 4.5 2 4.5 4.5"/></svg>
		<span class="ttl">Personagens</span><span class="cnt"></span><span class="sp"></span>
		<button class="ib close" title="Fechar (Esc)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
	</div>
	<div class="wb">
		<div class="left">
			<div class="wait">
				<div class="ring"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" fill="none" stroke="rgba(127,127,127,.25)" stroke-width="3"/><circle class="arc" cx="18" cy="18" r="15" fill="none" stroke="var(--ac)" stroke-width="3" stroke-dasharray="94.2" stroke-linecap="round"/></svg><b class="wait-n">10</b></div>
				<div class="t">Você está em combate.<small>O servidor só deixa trocar depois de ${WAIT_S} s sem atacar nem levar dano.</small></div>
				<label><input type="checkbox" class="wait-auto" checked> Trocar assim que liberar</label>
				<button class="btn wait-cancel">Cancelar</button>
			</div>
			<div class="grid"></div>
		</div>
		<div class="det"></div>
	</div>
	<div class="wf">
		<div class="help"><span><kbd>←↑→↓</kbd>escolhe</span><span><kbd>Enter</kbd>/ clique duplo entra</span><span><kbd>Esc</kbd>fecha</span></div>
		<span class="sp"></span>
		<span class="hk">Atalho <button class="hk-rec"></button><button class="hk-clr">Limpar</button></span>
		<button class="btn to-select" title="Para criar, apagar ou renomear">Tela de seleção</button>
	</div>
	<div class="dlg"><div class="box">
		<h4>Trocar mesmo assim?</h4>
		<p class="dlg-text"></p>
		<div class="row"><button class="btn dlg-no">Voltar</button><button class="btn pri dlg-yes">Trocar mesmo assim</button></div>
	</div></div>
</div>`;

function selected() { return chars().find(c => c.gid === sel) || null; }
function ensureSel() {
	const list = chars();
	if (list.some(c => c.gid === sel)) return;
	sel = (list.find(c => c.gid !== num(Session.GID)) || list[0])?.gid ?? -1;
}

function renderGrid() {
	figures = figures.filter(f => !f.canvas.closest?.('.grid'));
	const list = chars(), g = $('.grid'), cur = num(Session.GID);
	g.textContent = '';
	$('.cnt').textContent = maxSlots() ? `${list.length} / ${maxSlots()}` : `${list.length}`;
	if (!list.length) {
		g.innerHTML = '<div class="none">A lista aparece depois de passar pela tela de seleção de personagem uma vez.</div>';
		return;
	}
	for (const c of list) {
		const b = document.createElement('button');
		b.className = `ch${c.gid === sel ? ' sel' : ''}${c.gid === cur ? ' cur' : ''}`;
		b.dataset.gid = String(c.gid);
		b.draggable = true;   // #816: arrastar para ordenar (vale aqui, na seleção do login e na janela do Grupo)
		b.title = 'Clique: ver · Clique duplo: entrar · Arraste: mudar a ordem';
		const art = document.createElement('div');
		art.className = 'por';
		art.append(figure(c.look, 220, 200));
		b.append(art);
		b.insertAdjacentHTML('beforeend', `<div class="nm">${esc(c.name)}</div><div class="cl">${esc(jobName(c.job))}</div>
			<div class="lv">Nv ${c.base} / ${c.jl}</div>
			<div class="mp">${c.gid === cur ? '<b>● Jogando agora</b>' : c.del ? '<b class="bad">Será apagado</b>' : esc(mapName(c.map))}</div>`);
		g.append(b);
	}
	const free = Math.max(0, maxSlots() - list.length);
	if (free) g.insertAdjacentHTML('beforeend', `<button class="ch empty to-select"><div class="plus">+</div>${free} ${free === 1 ? 'vago' : 'vagos'}<br>criar na tela de seleção</button>`);
	drawFigures(true);
}
function renderDet() {
	figures = figures.filter(f => !f.canvas.closest?.('.det'));
	const c = selected(), d = $('.det');
	d.textContent = '';
	if (!c) return;
	const isCur = c.gid === num(Session.GID), busy = !!phase || waitTimer;
	const pct = ([a, b]) => (b ? Math.max(0, Math.min(100, Math.round(a / b * 100))) : 0);
	const big = document.createElement('div');
	big.className = 'big';
	const art = document.createElement('div');
	art.className = 'por';
	art.append(figure(c.look, 260, 220));
	big.append(art);
	big.insertAdjacentHTML('beforeend', `<div class="nm">${esc(c.name)}</div><div class="cl">${esc(jobName(c.job))}</div><div class="lv">Base ${c.base} · Job ${c.jl}</div>`);
	d.append(big);
	d.insertAdjacentHTML('beforeend', `
		${c.hp ? `<div class="bars">
			<div><div class="r"><span>HP</span><span>${fmt(c.hp[0])} / ${fmt(c.hp[1])}</span></div><div class="bar"><i style="width:${pct(c.hp)}%;background:var(--hp)"></i></div></div>
			<div><div class="r"><span>SP</span><span>${fmt(c.sp[0])} / ${fmt(c.sp[1])}</span></div><div class="bar"><i style="width:${pct(c.sp)}%;background:var(--spc)"></i></div></div>
		</div>` : ''}
		${c.st ? `<div class="stats">${STAT_KEYS.map((k, i) => `<div><span>${k}</span>${c.st[i]}</div>`).join('')}</div>` : ''}
		${c.tr && (fourth(c.job) || c.tr.some(Boolean)) ? `<div class="stats traits" title="Traits da 4ª classe">${TRAIT_KEYS.map((k, i) => `<div><span>${k}</span>${c.tr[i]}</div>`).join('')}</div>` : ''}
		${c.hp && c.st ? '' : '<div class="unk">HP, atributos e mapa aparecem depois que ele passar pela tela de seleção uma vez.</div>'}
		<div class="kv"><span>${isCur ? 'Está em' : 'Último mapa'}</span><b>${esc(mapName(c.map))}</b><span>Zeny</span><b>${c.zeny == null ? '—' : `${fmt(c.zeny)} z`}</b><span>Slot</span><b>${c.slot < 0 ? '—' : c.slot + 1}</b></div>
		<div class="sp"></div>
		<button class="btn pri go" ${isCur || busy || c.del ? 'disabled' : ''}>${phase === 'leaving' ? 'Saindo…' : isCur ? 'Você já está com este' : `Entrar como ${esc(c.name)}`}</button>
		<div class="hint">${isCur ? 'Escolha outro personagem na lista.' : c.del ? 'Marcado para ser apagado: cancele na tela de seleção.' : 'Carrega o mapa de novo, sem passar pela tela de seleção.'}</div>`);
	drawFigures(true);
}
function render() {
	if (!win.__active) return;
	ensureSel();
	const light = false /* tema global: tokens */;
	$('.tp').classList.toggle('light', light);
	root().querySelectorAll('.hk-record,.hk-clear').forEach(b => { b.dataset.hotkeyTheme = light ? 'light' : 'dark'; });
	renderGrid();
	renderDet();
}
function pick(gid) {
	if (!chars().some(c => c.gid === gid)) return;
	sel = gid;
	// Só troca a marcação: redesenhar a grade quebraria o clique duplo (o segundo clique cairia num cartão novo).
	root().querySelectorAll('.grid .ch[data-gid]').forEach(b => b.classList.toggle('sel', Number(b.dataset.gid) === sel));
	root().querySelector(`.grid .ch[data-gid="${sel}"]`)?.scrollIntoView({ block: 'nearest' });
	renderDet();
}
function move(step) {
	const list = chars();
	if (!list.length) return;
	const i = Math.max(0, list.findIndex(c => c.gid === sel));
	pick(list[Math.min(list.length - 1, Math.max(0, i + step))].gid);
}
function columns() {
	const g = $('.grid'), first = g.querySelector('.ch');
	return first ? Math.max(1, Math.round(g.clientWidth / (first.offsetWidth + 10))) : 4;
}

// ---------------------------------------------------------------- troca (#435)
function comp(name) { try { return UIManager.getComponent(name); } catch { return null; } }
function blockers() {
	const out = [];
	if (comp('Trade')?.__active) out.push('a troca com outro jogador');
	if (comp('ChatRoom')?.__active) out.push('a sala de chat');
	if (comp('Vending')?.isOpen === true) out.push('a sua loja');
	return out;
}
function tryEnter(confirmed = false) {
	const c = selected();
	if (!c || c.gid === num(Session.GID) || c.del || phase || waitTimer) return;
	const block = confirmed ? [] : blockers();
	if (block.length) {
		$('.dlg-text').textContent = `Ao trocar de personagem o servidor fecha ${block.join(' e ')}.`;
		$('.dlg').classList.add('on');
		return;
	}
	leave(c);
}
/** Guarda os valores atuais do personagem que sai (a lista nova só chega na volta ao char-server). */
function keepCurrent() {
	const c = merged().find(x => x.gid === num(Session.GID));
	if (c) { known()[c.gid] = live(c); prefs.save?.(); }
}
function leave(c) {
	target = c;
	phase = 'leaving';
	keepCurrent();
	arm();
	renderDet();
	ExitHooks.emit('charSelect', 'escape');
	Escape.onCharSelectionRequest();
	ackTimer = setTimeout(() => fail('O servidor não respondeu ao pedido de troca. Tente de novo.'), 6000);
}
function arm() {
	unhook?.();
	unhook = ScreenHooks.register('charSelect', hook);
}
function disarm() {
	clearTimeout(ackTimer); clearTimeout(selTimer); clearTimeout(loadTimer); clearTimeout(settleTimer);
	const off = unhook;
	unhook = null;
	phase = null;
	off?.();
}
function fail(text) {
	disarm();
	target = null;
	Overlay.hide();
	if (win.__active) { renderDet(); screenToast({ icon: '!', title: 'Troca de personagem', text }); }
}
/** MapEngine.onRestartAnswer: true = o servidor deixou sair. */
function onRestartAnswer(ok) {
	if (phase !== 'leaving') return;
	clearTimeout(ackTimer);
	if (!ok) {
		const who = target;
		disarm();
		target = who;
		startWait();
		return;
	}
	phase = 'select';
	Overlay.show(target, 1);
	selTimer = setTimeout(() => giveUp('a tela de seleção não abriu a tempo'), 20000);
}
function startWait() {
	let n = WAIT_S;
	if (!win.__active) win.open();
	const w = $('.wait'), arc = $('.wait .arc');
	w.classList.add('on');
	const tick = () => {
		$('.wait-n').textContent = n;
		arc.style.strokeDashoffset = String(94.2 * (1 - n / WAIT_S));
		if (n <= 0) {
			stopWait();
			if ($('.wait-auto').checked && target) { sel = target.gid; leave(target); } else render();
			return;
		}
		n--;
	};
	clearInterval(waitTimer);
	waitTimer = setInterval(tick, 1000);
	tick();
	renderDet();
}
function stopWait() {
	clearInterval(waitTimer);
	waitTimer = 0;
	if (win.__active) $('.wait').classList.remove('on');
}
/** Volta para a tela de seleção normal com o motivo. */
function giveUp(reason) {
	const who = target;
	disarm();
	target = null;
	Overlay.hide();
	UIManager.showMessageBox(`Não deu para entrar direto como ${who?.name || 'o personagem escolhido'}: ${reason}. Escolha na lista.`, 'ok');
}
// Gancho da tela de seleção: só fica registrado durante uma troca.
const hook = {
	name: 'TrocaPersonagem',
	show(ctx) {
		if (phase === 'loading') { giveUp('o servidor não deixou entrar com ele agora'); return; }
		if (phase !== 'select') return;
		clearTimeout(selTimer);
		Overlay.step(1);
		selTimer = setTimeout(() => giveUp('ele não veio na lista do servidor'), 8000);
		go(ctx);
	},
	update(ctx) { go(ctx); },
	hide() {},
};
// A lista chega em páginas: entra só quando ela para de crescer (SETTLE ms sem personagem novo), para a janela guardar a lista
// inteira. Achou o escolhido e nada mais chegou, entra; chegou mais, espera de novo.
const SETTLE = 500;
let settleTimer = 0;
function go(ctx) {
	if (phase !== 'select' || !target) return;
	clearTimeout(settleTimer);
	settleTimer = setTimeout(() => {
		if (phase !== 'select' || !ctx.enabled) return;
		const c = ctx.characters.find(x => num(x.GID) === target.gid);
		if (!c) return;
		if (c.DeleteDate) { giveUp('ele está marcado para ser apagado'); return; }
		phase = 'loading';
		clearTimeout(selTimer);
		ctx.select(num(c.CharNum));
		ctx.play();
		Overlay.step(2);
		loadTimer = setTimeout(() => { if (phase === 'loading') { disarm(); target = null; Overlay.hide(); } }, 90000);
	}, SETTLE);
}
/** MapEngine, mapa pronto (Escape.append): fim de uma troca. */
function onMapReady() {
	if (Date.now() - serverAt > 60000) setTimeout(() => fetchServer().then(ok => { if (ok && win.__active) render(); }), 3000);
	if (phase !== 'loading') return;
	const who = target;
	disarm();
	target = null;
	setTimeout(() => {
		Overlay.hide();
		if (who) screenToast({ icon: '⇄', title: `Agora com ${who.name}`, text: `${jobName(who.job)} · ${mapName(live(merged().find(c => c.gid === who.gid) || who).map)}` });
	}, 400);
}

// ---------------------------------------------------------------- tela "Entrando como X"
const Overlay = (() => {
	let host = null, sh = null, raf = 0, fig = null;
	const steps = () => [`Saindo com ${esc(Session.Entity?.display?.name || 'o personagem atual')}`, 'Servidor de personagens', `Carregando ${esc(mapName(target?.map))}`];
	function show(c, at) {
		hide();
		host = document.createElement('div');
		host.setAttribute('data-ui-touch', '');
		// Acima do fundo do login e do 3D, abaixo das janelas do jogo (avisos e o carregando do client continuam por cima).
		host.style.cssText = 'position:fixed;inset:0;z-index:45;';
		sh = host.attachShadow({ mode: 'open' });
		const light = false /* tema global: tokens */;
		sh.innerHTML = `<style>${OVERLAY_CSS}</style><div class="ov${light ? ' light' : ''}"><div class="card">
			<div class="por"></div>
			<h2>Entrando como <b>${esc(c.name)}</b></h2>
			<div class="sub">${esc(jobName(c.job))} · Nv ${c.base} / ${c.jl}</div>
			<ol>${steps().map(s => `<li><i></i>${s}</li>`).join('')}</ol>
			<div class="pb"><i></i></div></div></div>`;
		const canvas = document.createElement('canvas');
		canvas.width = 260; canvas.height = 230;
		sh.querySelector('.por').append(canvas);
		fig = { canvas, person: person(c.look) };
		document.body.appendChild(host);
		step(at);
		const loop = () => {
			if (!host) return;
			if (fig.person.ready) drawChar(fig.canvas, fig.person.entity, { action: 0, time: Date.now() });
			raf = requestAnimationFrame(loop);
		};
		raf = requestAnimationFrame(loop);
	}
	function step(at) {
		if (!sh) return;
		[...sh.querySelectorAll('li')].forEach((li, k) => {
			li.className = k < at ? 'ok' : k === at ? 'now' : '';
			li.querySelector('i').textContent = k < at ? '✓' : '';
		});
		sh.querySelector('.pb i').style.width = `${Math.round((at + 0.5) / 3 * 100)}%`;
	}
	function hide() {
		cancelAnimationFrame(raf);
		host?.remove();
		host = sh = fig = null;
	}
	return { show, step, hide };
})();

// ---------------------------------------------------------------- ciclo da janela
win.open = function () {
	if (!this.__active) this.append(); else this.focus?.();
	render();
	fetchServer().then(ok => { if (ok && this.__active) render(); });
};
win.close = function () { this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.onShortCut = function () { this.toggle(); };
win.init = function () {
	const host = this._host;
	host.setAttribute('data-ui-touch', '');
	this.draggable('.wh');
	const r = root();
	r.querySelector('.close').addEventListener('click', () => this.close());
	r.querySelector('.grid').addEventListener('click', event => {
		const b = event.target.closest('.ch[data-gid]');
		if (b) pick(Number(b.dataset.gid));
	});
	// #816: a ordem de todos os personagens, salva na conta principal (@grupoui ordem-conta); a seleção do login segue a mesma
	// Marca de onde cai (como os depósitos da Kafra, #239): uma linha antes ou depois do card, pela metade dele.
	let arrasta = 0, marca = null;
	const grid = r.querySelector('.grid');
	const limparMarca = () => grid.querySelectorAll('.ch.ins-antes, .ch.ins-depois').forEach(n => n.classList.remove('ins-antes', 'ins-depois'));
	grid.addEventListener('dragstart', e => { const b = e.target.closest?.('.ch[data-gid]'); if (!b) return; arrasta = Number(b.dataset.gid); marca = null; e.dataTransfer.effectAllowed = 'move'; b.classList.add('drag'); });
	grid.addEventListener('dragend', e => { e.target.closest?.('.ch')?.classList.remove('drag'); arrasta = 0; marca = null; limparMarca(); });
	grid.addEventListener('dragover', e => {
		const c = e.target.closest?.('.ch[data-gid]');
		if (!arrasta || !c) return;
		e.preventDefault();
		e.dataTransfer.dropEffect = 'move';
		const caixa = c.getBoundingClientRect(), depois = e.clientX > caixa.left + caixa.width / 2;
		if (marca?.card === c && marca.depois === depois) return;
		limparMarca();
		marca = { card: c, depois };
		if (Number(c.dataset.gid) !== arrasta) c.classList.add(depois ? 'ins-depois' : 'ins-antes');
	});
	grid.addEventListener('dragleave', e => { if (!grid.contains(e.relatedTarget)) { limparMarca(); marca = null; } });
	grid.addEventListener('drop', async e => {
		const alvo = marca?.card || e.target.closest?.('.ch[data-gid]');
		const depois = marca ? marca.depois : false;
		limparMarca();
		marca = null;
		if (!arrasta || !alvo) return;
		e.preventDefault();
		if (Number(alvo.dataset.gid) === arrasta) { arrasta = 0; return; }
		const ids = chars().map(c => c.gid).filter(id => id !== arrasta);
		const at = ids.indexOf(Number(alvo.dataset.gid));
		ids.splice(at < 0 ? ids.length : at + (depois ? 1 : 0), 0, arrasta);
		arrasta = 0;
		let r2 = '';
		try { r2 = String(await ask('grupoui', `ordem-conta ${ids.join(',')}`, 8000)); } catch { r2 = 'err|O servidor não respondeu.'; }
		if (r2.startsWith('ok')) { await fetchServer(); renderGrid(); }
		try { UiTheme.winToast(win, r2.slice(r2.indexOf('|') + 1), r2.startsWith('ok') ? 'ok' : 'bad'); } catch { /* sem tema */ }
	});
	r.querySelector('.grid').addEventListener('dblclick', event => {
		const b = event.target.closest('.ch[data-gid]');
		if (b) { pick(Number(b.dataset.gid)); tryEnter(); }
	});
	r.addEventListener('click', event => {
		if (event.target.closest('.go')) tryEnter();
		else if (event.target.closest('.to-select')) toSelect();
	});
	r.querySelector('.wait-cancel').addEventListener('click', () => { stopWait(); target = null; renderDet(); });
	r.querySelector('.dlg-no').addEventListener('click', () => $('.dlg').classList.remove('on'));
	r.querySelector('.dlg-yes').addEventListener('click', () => { $('.dlg').classList.remove('on'); tryEnter(true); });
	keyControl = mountHotkeyControl({
		root: r, record: r.querySelector('.hk-rec'), clear: r.querySelector('.hk-clr'), emptyLabel: 'Nenhum',
		theme: UiTheme.isLight() ? 'light' : 'dark',
		get: hotkey.key, set: hotkey.set,
	});
};
/** Caminho antigo: a tela de seleção (criar, apagar, renomear). */
function toSelect() {
	stopWait();
	win.close();
	ExitHooks.emit('charSelect', 'escape');
	Escape.onCharSelectionRequest();
}
win.onAppend = function () {
	const host = this._host;
	if (prefs.x < 0 || prefs.y < 0) {
		host.style.left = `${Math.max(0, (window.innerWidth - 1200) / 2)}px`;
		host.style.top = `${Math.max(0, (window.innerHeight - 780) / 2)}px`;
	} else {
		host.style.left = `${prefs.x}px`;
		host.style.top = `${prefs.y}px`;
	}
	Renderer.render(drawFigures);
	render();
};
win.onRemove = function () {
	Renderer.stop(drawFigures);
	figures = [];
	keyControl?.cancel?.();
	$('.dlg')?.classList.remove('on');
	stopWait();
	if (this._host?.offsetLeft != null) { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.(); }
};
win.onKeyDown = function (event) {
	if (event.key === 'Escape') {
		if ($('.dlg').classList.contains('on')) $('.dlg').classList.remove('on');
		else this.close();
		return false;
	}
	if (hotkeyTyping(event)) return true;
	if (event.key === 'Enter') { tryEnter(); return false; }
	const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns(), ArrowDown: columns() }[event.key];
	if (step) { move(step); return false; }
	return true;
};
// Atalho pelo hub (#570): só no mapa (o Escape está montado). prefs.hotkey segue como cópia.
const hotkey = Hotkeys.register({
	id: 'troca.open', label: 'Abrir Personagens (troca rápida)', module: 'Personagens', group: 'personagem',
	legacy: { prefs, field: 'hotkey' }, when: () => Boolean(Escape.__active), run: () => win.toggle(),
});

const CSS = `
:host{position:absolute}
.tp{--bg:color-mix(in srgb,var(--ui-bg) 96%,transparent);--bg2:color-mix(in srgb,var(--ui-bg) 93%,var(--ui-tx) 3%);--tile:var(--ui-tile);--tile-h:var(--ui-tile-h);--line:var(--ui-line);--line2:var(--ui-line-2);
	--tx:var(--ui-tx);--tx2:var(--ui-tx-2);--tx3:var(--ui-tx-3);--ac:var(--ui-ac);--ac2:var(--ui-ac-soft);--ok:var(--ui-ok);--bad:var(--ui-bad);--hp:var(--ui-ok);--spc:var(--ui-info);--cls:var(--ui-info);
	position:relative;width:1200px;height:780px;display:grid;grid-template-rows:auto 1fr auto;color:var(--tx);font:calc(var(--ui-fs) + 1px)/1.35 var(--ui-font);
	background:linear-gradient(180deg,var(--bg2),var(--bg));border:1px solid var(--ui-win-line);border-radius:min(14px, var(--ui-r-max, 99px));box-shadow:0 30px 80px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.06);overflow:hidden}
.tp *{box-sizing:border-box}
.tp button{font:inherit;color:inherit}
.tp kbd{font:600 calc(var(--ui-fs) - 3px)/1 var(--ui-font);border:1px solid var(--line2);border-radius:min(4px, var(--ui-r-max, 99px));padding:3px 5px;color:var(--tx2);background:var(--ui-field)}
.wh{display:flex;align-items:center;gap:10px;padding:10px 12px 10px 16px;border-bottom:1px solid var(--line);cursor:move;user-select:none}
.ttl-ic{width:18px;height:18px;color:var(--ac)}
.ttl{font-weight:600;font-size:calc(var(--ui-fs) + 2px)}
.cnt{color:var(--tx3);font-size:calc(var(--ui-fs) - 1px)}
.sp{flex:1}
.ib{width:30px;height:30px;border-radius:min(8px, var(--ui-r-max, 99px));border:1px solid var(--line);background:var(--tile);cursor:pointer;display:grid;place-items:center;color:var(--tx2)}
.ib:hover{background:var(--tile-h);color:var(--tx)}
.ib svg{width:15px;height:15px}
.wb{display:grid;grid-template-columns:1fr 300px;min-height:0}
.left{display:flex;flex-direction:column;min-height:0}
.grid{flex:1;min-height:0;padding:14px;overflow:auto;display:grid;grid-template-columns:repeat(5,1fr);gap:10px;align-content:start;scrollbar-width:thin;scrollbar-color:var(--ui-tx-3) transparent}
.none{grid-column:1/-1;padding:40px;text-align:center;color:var(--tx3)}
.ch{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;text-align:center;padding:8px 8px 10px;border-radius:min(11px, var(--ui-r-max, 99px));border:1px solid var(--line);background:var(--tile);cursor:pointer;min-width:0}
.ch:hover{background:var(--tile-h);border-color:var(--line2)}
.ch.sel{border-color:var(--ac);background:var(--ac2);box-shadow:0 0 0 1px var(--ac) inset}
.ch.sel:hover { filter: var(--ui-hov-f); }
.ch.drag{opacity:.4}
.ch.ins-antes::after,.ch.ins-depois::after{content:"";position:absolute;top:6px;bottom:6px;width:3px;border-radius:2px;background:var(--ac);box-shadow:0 0 8px var(--ac);pointer-events:none}
.ch.ins-antes::after{left:-2px}
.ch.ins-depois::after{right:-2px}
.por{position:relative;width:100%;height:164px;border-radius:min(8px, var(--ui-r-max, 99px));margin-bottom:6px;background:radial-gradient(ellipse 55% 40% at 50% 80%,color-mix(in srgb,var(--ui-info) 22%,transparent),transparent 72%),var(--ui-field)}
.por canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.ch.cur .por::after{content:"";position:absolute;left:8px;top:8px;width:10px;height:10px;border-radius:50%;background:var(--ok);box-shadow:0 0 0 2px rgba(0,0,0,.35),0 0 8px var(--ok)}
.nm{font-weight:600;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cl{color:var(--cls);font-weight:600;font-size:calc(var(--ui-fs) - 0.5px);font-family:var(--ui-font);max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lv{color:var(--tx2);font-size:calc(var(--ui-fs) - 1.5px);white-space:nowrap}
.mp{color:var(--tx3);font-size:calc(var(--ui-fs) - 1.5px);max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mp b{color:var(--ok);font-weight:600}
.mp b.bad{color:var(--bad)}
.ch.empty{justify-content:center;min-height:262px;border-style:dashed;color:var(--tx3);font-size:calc(var(--ui-fs) - 1px)}
.ch.empty .plus{font-size:calc(var(--ui-fs) + 13px);line-height:1;margin-bottom:6px;opacity:.6}
.det{border-left:1px solid var(--line);padding:14px 16px;display:flex;flex-direction:column;gap:10px;min-height:0;overflow:auto;background:var(--ui-field)}
.big{display:flex;flex-direction:column;align-items:center;text-align:center;gap:2px}
.det .por{height:178px}
.det .nm{font-size:calc(var(--ui-fs) + 4px);color:var(--ui-gold)}
.det .cl{font-size:calc(var(--ui-fs) + 1px)}
.det .lv{font-size:calc(var(--ui-fs) - 0.5px)}
.unk{color:var(--tx3);font-size:calc(var(--ui-fs) - 1px);text-align:center;padding:6px 4px;border:1px dashed var(--line2);border-radius:min(8px, var(--ui-r-max, 99px))}
.kv{display:grid;grid-template-columns:auto 1fr;gap:5px 12px;font-size:calc(var(--ui-fs) - 0.5px)}
.kv span{color:var(--tx3)}
.bars{display:grid;gap:7px;font-size:calc(var(--ui-fs) - 1.5px);color:var(--tx2)}
.bars .r{display:flex;justify-content:space-between}
.bar{height:7px;border-radius:4px;background:var(--ui-tile-h);overflow:hidden;margin-top:3px}
.bar i{display:block;height:100%;border-radius:min(4px, var(--ui-r-max, 99px))}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.stats div{border:1px solid var(--line);border-radius:min(8px, var(--ui-r-max, 99px));padding:5px 7px;display:flex;justify-content:space-between;font-size:calc(var(--ui-fs) - 1px);background:var(--tile)}
.stats div span{color:var(--tx3);font-size:calc(var(--ui-fs) - 2.5px);font-weight:600;letter-spacing:.04em}
.traits div{border-color:color-mix(in srgb,var(--ui-trait) 35%,transparent);background:color-mix(in srgb,var(--ui-trait) 7%,transparent)}
.traits div span{color:var(--ui-trait)}
.btn{height:34px;padding:0 14px;border-radius:9px;border:1px solid var(--line2);background:var(--tile);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:7px}
.btn:hover{background:var(--tile-h)}
.btn.pri{background:var(--ui-ac);border-color:var(--ui-ac);color:var(--ui-on-ac);font-weight:600}
.btn:disabled{opacity:.45;cursor:default}
.go{width:100%;height:40px;font-size:calc(var(--ui-fs) + 1px)}
.hint{color:var(--tx3);font-size:calc(var(--ui-fs) - 1.5px);text-align:center;margin-top:-4px}
.wf{display:flex;align-items:center;gap:12px;padding:9px 14px;border-top:1px solid var(--line);font-size:calc(var(--ui-fs) - 1px);color:var(--tx3)}
.help{display:flex;gap:12px;flex-wrap:wrap}
.help span{display:inline-flex;align-items:center;gap:5px}
.hk{display:inline-flex;align-items:center;gap:6px}
.hk .hk-record{min-width:80px}
.wait{display:none;align-items:center;gap:12px;margin:12px 14px 0;padding:10px 12px;border-radius:min(10px, var(--ui-r-max, 99px));border:1px solid color-mix(in srgb,var(--ui-ac) 45%,transparent);background:color-mix(in srgb,var(--ui-ac) 10%,transparent);font-size:var(--ui-fs)}
.wait.on{display:flex}
.ring{width:34px;height:34px;flex:none;position:relative}
.ring svg{width:34px;height:34px;transform:rotate(-90deg)}
.ring b{position:absolute;inset:0;display:grid;place-items:center;font-size:calc(var(--ui-fs) - 1px)}
.wait .t{flex:1}
.wait .t small{display:block;color:var(--tx2);font-size:calc(var(--ui-fs) - 1px)}
.wait label{font-size:calc(var(--ui-fs) - 1px);color:var(--tx2);display:flex;gap:5px;align-items:center;cursor:pointer}
.dlg{position:absolute;inset:0;z-index:100;display:none;place-items:center;background:var(--ui-scrim)}
.dlg.on{display:grid}
.dlg .box{width:400px;padding:18px;border-radius:min(12px, var(--ui-r-max, 99px));border:1px solid var(--line2);background:var(--ui-bg);box-shadow:0 20px 50px rgba(0,0,0,.5)}
.dlg h4{margin:0 0 6px;font-size:calc(var(--ui-fs) + 2px)}
.dlg p{margin:0 0 14px;color:var(--tx2);font-size:var(--ui-fs)}
.dlg .row{display:flex;justify-content:flex-end;gap:8px}
`;

const OVERLAY_CSS = `
.ov{position:fixed;inset:0;display:grid;place-items:center;font:calc(var(--ui-fs) + 1px)/1.35 var(--ui-font);color:var(--ui-tx);background:radial-gradient(ellipse at 50% 40%,var(--ui-bg) 0,var(--ui-panel) 70%);animation:in .3s}
.card{width:440px;text-align:center}
.por{position:relative;margin:0 auto 14px;width:220px;height:200px;border-radius:min(14px, var(--ui-r-max, 99px));background:radial-gradient(ellipse 55% 40% at 50% 80%,color-mix(in srgb,var(--ui-ac) 25%,transparent),transparent 72%)}
.por canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
h2{margin:0;font-size:calc(var(--ui-fs) + 9px);font-weight:600}
h2 b{color:var(--ui-gold)}
.sub{color:var(--ui-tx-2);margin-top:4px}
ol{list-style:none;padding:0;margin:22px auto 16px;width:300px;text-align:left;display:grid;gap:8px;font-size:var(--ui-fs);color:var(--ui-tx-3)}
li{display:flex;gap:9px;align-items:center}
li i{width:18px;height:18px;border-radius:50%;border:1.5px solid var(--ui-line-2);display:grid;place-items:center;font-style:normal;font-size:calc(var(--ui-fs) - 2px);flex:none}
li.now{color:var(--ui-tx)}
li.now i{border-color:var(--ui-ac);border-top-color:transparent;animation:spin .8s linear infinite}
li.ok{color:var(--ui-tx-2)}
li.ok i{background:var(--ui-ac);border-color:var(--ui-ac);color:var(--ui-on-ac)}
.pb{height:5px;border-radius:3px;background:var(--ui-tile-h);overflow:hidden;width:300px;margin:0 auto}
.pb i{display:block;height:100%;width:0;background:var(--ui-ac);transition:width .4s}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes in{from{opacity:0}}
`;

/**
 * Entrar direto com um personagem (#811, "Tornar líder" da janela do Grupo): abre esta janela nele e faz a troca rápida.
 * Personagem de conta ligada aparece na seleção numa vaga virtual; escolhê-la faz o char-server torná-lo líder (#812).
 */
win.entrarCom = async function (gid, { mesmo = false } = {}) {
	gid = num(gid);
	if (!gid || (gid === num(Session.GID) && !mesmo)) return false;
	this.open();
	if (!chars().some(c => c.gid === gid)) await fetchServer();
	if (!chars().some(c => c.gid === gid)) return false;
	pick(gid);
	if (gid === num(Session.GID)) leave(selected());   // #811: sair e voltar no mesmo (o char-server liga a conta na seleção)
	else tryEnter();
	return true;
};
win.setList = setList;
win.setTransport = fn => { ask = fn; };
win.onRestartAnswer = onRestartAnswer;
win.onMapReady = onMapReady;
export default UIManager.addComponent(win);
