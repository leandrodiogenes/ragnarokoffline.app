/**
 * Guia de Classe (épico 46, #608/#609/#615): janela do guia, widget na HUD e as mensagens de Feeling/Hatred.
 *
 * Tudo o que é de classe vem de GuiaFichas.js. Só existe para quem tem ficha: classe sem ficha não tem widget, nem botão na
 * HUD, nem cartão no Esc (HudButtonDock.register com when).
 * Servidor: @classeui state (midgard/classe.hpp) com os mapas do Feeling, os monstros do Hatred e o astro do dia.
 * Pacotes: 0x253 (ZC_STARPLACE) pergunta se registra o mapa do Feeling -> 0x254 (CZ_AGREE_STARPLACE); 0x20e (ZC_STARSKILL)
 * avisa o registro (0 Feeling registrado, 1 Feeling já existente, 10 Hatred registrado, 11 Hatred já existente, 30 Document;
 * 20 é a Taekwon Mission, que continua no Skill.js).
 * Ícone de skill: tooltip (SkillTooltip) e clique que abre a janela Habilidades na skill (__habilidades.show).
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import SK from 'DB/Skills/SkillConst.js';
import SkillInfo from 'DB/Skills/SkillInfo.js';
import Session from 'Engine/SessionStorage.js';
import Network from 'Network/NetworkManager.js';
import PACKET from 'Network/PacketStructure.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import StatusIcons from 'UI/Components/StatusIcons/StatusIcons.js';
import SkillTooltip from 'UI/Components/Tooltips/SkillTooltip.js';
import { history as dpsHistory } from 'UI/Components/DpsWindow/DpsMeter.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import loadRetry, { RETRY_TEXT } from 'UI/Components/UiTheme/LoadRetry.js';
import { fichaDoJob } from './GuiaFichas.js';
import css from './GuiaClasse.css?raw';
import widgetCss from './GuiaClasseWidget.css?raw';

const ASTRO = [['sun', 'Sol'], ['moon', 'Lua'], ['star', 'Estrela']];
const SYM = {
	sun: '<svg class="astro sun" viewBox="0 0 16 16"><circle cx="8" cy="8" r="3.4" fill="currentColor"/><g stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6L13 13M3 13l1.4-1.4M11.6 4.4L13 3"/></g></svg>',
	moon: '<svg class="astro moon" viewBox="0 0 16 16"><path d="M10.5 1.8A6.3 6.3 0 1 0 14.2 11 5.2 5.2 0 0 1 10.5 1.8z" fill="currentColor"/></svg>',
	star: '<svg class="astro star" viewBox="0 0 16 16"><path d="M8 1.2l2 4.3 4.7.5-3.5 3.2 1 4.6L8 11.5l-4.2 2.3 1-4.6L1.3 6l4.7-.5z" fill="currentColor"/></svg>',
};
const TIER = ['Aprendiz', '1ª classe', '2ª classe', '3ª classe', '4ª classe'];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const prefs = Preferences.get('GuiaClasse', { x: 200, y: 80, tab: 'como', wx: null, wy: 300, mini: false, off: [], show: true }, 1.0);
let ask = null, keepOpen = false, srv = null, ver = null, timer = null;

// ---------------------------------------------------------------- quem sou
const mine = () => fichaDoJob(Session.Entity?._job ?? -1);
const hereMap = () => String(MapRenderer.currentMap || '').replace(/\.(gat|rsw)$/i, '').toLowerCase();

// ---------------------------------------------------------------- skills: ícone, nome, tooltip e clique
const icons = new Map();
function iconUrl(id, redraw) {
	const hit = icons.get(id);
	if (hit !== undefined) return hit === 'loading' ? '' : hit || '';
	const file = SkillInfo[id]?.Name;
	if (!file) { icons.set(id, null); return ''; }
	icons.set(id, 'loading');
	Client.loadFile(`${DB.INTERFACE_PATH}item/${file}.bmp`, url => { icons.set(id, typeof url === 'string' ? url : null); redraw?.(); }, () => icons.set(id, null));
	const now = icons.get(id);   // já estava na memória: o retorno veio na hora (#558)
	return now === 'loading' ? '' : now || '';
}
const skillName = id => DB.getSkillName?.(id) || SkillInfo[id]?.SkillName || `Skill #${id}`;
let redrawAll = () => {};
/** Ícone (e nome) da skill com tooltip; clique abre a Habilidades nela. */
function sk(id, name = true) {
	const url = iconUrl(id, () => redrawAll());
	return `<span class="gc-sk" data-tip-skill="${id}" data-hab="${id}">${url ? `<img src="${url}" alt="">` : '<i></i>'}${name ? `<span>${esc(skillName(id))}</span>` : ''}</span>`;
}
/** Texto da ficha: {SKILL_CONST} vira referência de skill. */
const txt = s => String(s).replace(/\{([A-Z0-9_]+)\}/g, (m, k) => (SK[k] ? sk(SK[k]) : m));
function openSkill(id) {
	const h = globalThis.__habilidades;
	if (h?.show) h.show(id);
	else h?.open?.();
}
function wire(root) {
	SkillTooltip.delegate(root, '[data-tip-skill]', n => +n.dataset.tipSkill);
	root.addEventListener('click', e => {
		if (e.composedPath().some(x => x?.dataset && 'retry' in x.dataset)) { e.stopPropagation(); readServer(); drawWidget(); if (win.__active) drawGuide(); return; }
		const n = e.composedPath().find(x => x?.dataset?.hab);
		if (n) { e.stopPropagation(); openSkill(+n.dataset.hab); }
	});
}

// ---------------------------------------------------------------- servidor e estado da luta
let srvErr = false, srvAsk = 0;
/** Registros dos astros. Falhou: tenta de novo sozinho e, se não vier, o painel diz e deixa clicar (#947). */
async function readServer() {
	if (!ask || !mine()) return;
	const turn = ++srvAsk;
	srvErr = false;
	const got = await loadRetry(async () => {
		const text = String(await ask('classeui', 'state', 6000)), cut = text.indexOf('|');
		if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Sem resposta do servidor.');
		return JSON.parse(text.slice(cut + 1));
	}, { alive: () => turn === srvAsk && (widget.__active || win.__active), onFail: () => { srvErr = true; drawWidget(); if (win.__active) drawGuide(); } });
	if (got && turn === srvAsk) { srv = got; drawWidget(); if (win.__active) drawGuide(); }
}
// Status em você (para as correntes do Sky Emperor): o jogo avisa pelo StatusIcons.update.
const EFST = { RISING_SUN: 1385, NOON_SUN: 1386, SUNSET_SUN: 1387, RISING_MOON: 1388, MIDNIGHT_MOON: 1389, DAWN_MOON: 1390, SKY_ENCHANT: 1392 };
const mySc = new Map();   // efst -> fim (ms, Infinity)
const baseUpdate = StatusIcons.update;
StatusIcons.update = function (index, state, life, ...rest) {
	if (Object.values(EFST).includes(index)) {
		if (!state && (!life || life <= 0)) mySc.delete(index);
		else mySc.set(index, life === 9999 ? Infinity : Date.now() + (life || 0));
	}
	return baseUpdate.call(this, index, state, life, ...rest);
};
const left = efst => { const end = mySc.get(efst); if (!end) return 0; const s = (end - Date.now()) / 1000; if (s <= 0) { mySc.delete(efst); return 0; } return s; };

// ---------------------------------------------------------------- painéis do widget
function today() {
	if (srv?.day) return srv.day.map((d, i) => (d ? ASTRO[i][0] : null)).filter(Boolean);
	const d = new Date(), y = Math.floor((d - new Date(d.getFullYear(), 0, 1)) / 864e5);   // tm_yday (date.cpp)
	const out = [(y + 1) % 2 === 0 ? 'sun' : 'moon'];
	if ((y + 1) % 5 === 0) out.push('star');
	return out;
}
const PAINEIS = {
	cadeias: { nome: 'Cadeias Sol/Lua', render() {
		const sky = left(EFST.SKY_ENCHANT), free = sky > 0;
		// Com o Enchanting Sky os 4 finalizadores saem sem abrir: as fases não importam, uma linha basta.
		if (free) return `<div class="skyline">${sk(SK.SKE_ENCHANTING_SKY, false)}<div><b>Enchanting Sky</b>: Noon, Sunset, Midnight e Dawn livres</div>
			<span class="tm">${sky < 1e6 ? `${Math.ceil(sky)} s` : ''}</span></div>`;
		const row = (k, ic, st, ids) => {
			const cur = ids.findIndex(e => left(e) > 0), t = cur >= 0 ? left(ids[cur]) : 0;
			return `<div class="chain ${k}">${sk(ic, false)}<div class="pips${free ? ' free' : ''}">${st.map((s, i) => `<span class="${!free && cur >= i ? 'on' : ''}">${s}</span>`).join('')}</div>
				<span class="tm">${free ? 'livre' : cur >= 0 && t < 1e6 ? `${Math.ceil(t)} s` : '—'}</span></div>`;
		};
		const sun = [EFST.RISING_SUN, EFST.NOON_SUN, EFST.SUNSET_SUN].findIndex(e => left(e) > 0);
		const moon = [EFST.RISING_MOON, EFST.MIDNIGHT_MOON, EFST.DAWN_MOON].findIndex(e => left(e) > 0);
		const nS = free ? 'Noon ou Sunset' : sun < 0 ? 'Rising Sun (abrir)' : sun === 0 ? 'Noon Blast' : 'Noon ou Sunset';
		const nM = free ? 'Midnight ou Dawn' : moon < 0 ? 'Rising Moon (abrir)' : moon === 0 ? 'Midnight Kick' : 'Midnight ou Dawn';
		return row('sun', SK.SKE_RISING_SUN, ['Rising', 'Noon', 'Sunset'], [EFST.RISING_SUN, EFST.NOON_SUN, EFST.SUNSET_SUN])
			+ row('moon', SK.SKE_RISING_MOON, ['Rising', 'Midnight', 'Dawn'], [EFST.RISING_MOON, EFST.MIDNIGHT_MOON, EFST.DAWN_MOON])
			+ `<div class="next">Próximo: <b>${nS}</b> · <b>${nM}</b></div>`
			+ (free ? `<div class="next">${sk(SK.SKE_ENCHANTING_SKY, false)} <b>Enchanting Sky</b> ativo${sky < 1e6 ? ` · ${Math.ceil(sky)} s` : ''}</div>` : '');
	} },
	postura: { nome: 'Postura', render(key) {
		if (key === 'tk') return `<div class="next">${sk(SK.TK_STORMKICK, false)} Chute na janela do ataque básico, com a postura Ready ligada.</div>`;
		return `<div class="next">${sk(SK.SJ_UNIVERSESTANCE, false)} <b>Universe Stance</b> conta como Sol, Lua e Estrela.</div>`;
	} },
	missao: { nome: 'Taekwon Mission', render: () => `<div class="next">${sk(SK.TK_MISSION, false)} Use a skill para ver o alvo e o progresso.</div>` },
	astros: { nome: 'Astros e registros', extra: () => esc(hereMap()), render() {
		const out = today(), map = hereMap();
		let n = 0; { const d = new Date(), y = Math.floor((d - new Date(d.getFullYear(), 0, 1)) / 864e5); while ((y + 1 + n) % 5 !== 0) n++; }
		const head = `<div class="today">Hoje: ${out.map(k => `${SYM[k]} <b>${ASTRO.find(a => a[0] === k)[1]}</b>`).join(' + ')}${out.includes('star') ? '' : ` <span class="dim">· Estrela em ${n} dia${n > 1 ? 's' : ''}</span>`}</div>`;
		if (!srv) return head + (srvErr ? `<div class="dim" data-retry style="cursor:pointer">${RETRY_TEXT}</div>` : '<div class="dim">Lendo os registros…</div>');
		const rows = ASTRO.map(([k], i) => {
			const f = srv.feel[i] || '', h = srv.hate[i] || [-1, ''], here = f && f === map;
			return `<tr class="${here ? 'here' : ''}"><td class="a">${SYM[k]}</td><td>${f ? esc(f) : '<i class="empty">sem mapa</i>'}${here ? ' <span class="ui-tag ok">aqui</span>' : ''}</td>
				<td>${h[0] > 0 ? `<span data-tip-mob="${h[0]}">${esc(h[1])}</span>` : '<i class="empty">sem monstro</i>'}</td></tr>`;
		}).join('');
		const on = srv.feel.includes(map) || srv.miracle, day = ASTRO.some(([k], i) => out.includes(k) && (srv.feel[i] === map || srv.miracle));
		const chips = `<div class="chips"><span class="ui-tag ${on ? 'ok' : ''}">Warmth ${on ? '✓' : '✗'}</span><span class="ui-tag ${on ? 'ok' : ''}">Knowledge ${on ? '✓' : '✗'}</span>
			<span class="ui-tag ${day ? 'ok' : on ? 'warn' : ''}">Comfort ${day ? '✓' : on ? '✗ não é o dia' : '✗'}</span></div>`;
		const empty = ASTRO.filter((a, i) => !(srv.hate[i]?.[0] > 0));
		const need = { sun: 'monstro <b>pequeno</b>', moon: '<b>médio</b> com 6.000+ HP', star: '<b>grande</b> com 20.000+ HP' };
		const tip = prefs.tips !== false && empty.length ? `<div class="tip">${empty.map(([k, n]) => `${SYM[k]} Hatred ${k === 'sun' ? 'do' : 'da'} <b>${n}</b> vazio: ${need[k]}.`).join('<br>')}</div>` : '';
		return `${head}<table class="reg"><tbody><tr><td></td><td class="dim">Mapa (Feeling)</td><td class="dim">Monstro (Hatred)</td></tr>${rows}</tbody></table>${chips}${tip}`;
	} },
};

// ---------------------------------------------------------------- widget
const widget = new GUIComponent('GuiaClasseWidget', widgetCss);
widget.render = () => `<div id="GuiaClasseWidget" hidden><div class="wg-h"><span class="t"></span>
	<button class="ui-titlebtn" data-act="guide" title="Guia da classe">📖</button><button class="ui-titlebtn" data-act="cfg" title="Opções do widget">⚙</button>
	<button class="ui-titlebtn" data-act="mini" title="Compactar / expandir">▾</button></div><div class="wg-mini"></div><div class="wg-b"></div>
	<div class="ui-dialog" hidden><div class="box"><h3>Widget da classe</h3><div class="cfg"></div>
	<label class="ui-switch"><input type="checkbox" data-o="tips"><i></i>Lembretes de Hatred vazio</label>
	<div class="acts"><button class="ui-btn pri" data-act="cfgok">Fechar</button></div></div></div></div>`;
widget.needFocus = false;
const wr = () => widget.getRoot();
function drawWidget() {
	if (!widget.__active) return;
	const me = mine(), box = wr().querySelector('#GuiaClasseWidget');
	box.hidden = !me || !prefs.show;
	if (box.hidden) return;
	const { ficha, key } = me;
	box.classList.toggle('compact', !!prefs.mini);
	wr().querySelector('.t').innerHTML = `${sk(ficha.icone[key], false)}<span>${esc(ficha.classes[key].nome)}</span>`;
	const list = (ficha.paineis[key] || []).filter(p => !prefs.off.includes(p));
	wr().querySelector('.wg-b').innerHTML = list.map(p => `<div class="wg-s"><div class="k"><span>${PAINEIS[p].nome}</span><span>${PAINEIS[p].extra?.() || ''}</span></div>${PAINEIS[p].render(key)}</div>`).join('')
		|| '<div class="dim">Nenhum painel ligado (⚙).</div>';
	const out = today(), sky = left(EFST.SKY_ENCHANT);
	const dots = ids => `<span class="dot">${ids.map((e, i) => `<i class="${sky > 0 || ids.slice(i).some(x => left(x) > 0) ? 'on' : ''}"></i>`).join('')}</span>`;
	wr().querySelector('.wg-mini').innerHTML = (key === 'ske'
		? `${SYM.sun}${dots([EFST.RISING_SUN, EFST.NOON_SUN, EFST.SUNSET_SUN])} ${SYM.moon}${dots([EFST.RISING_MOON, EFST.MIDNIGHT_MOON, EFST.DAWN_MOON])}${sky > 0 ? ` <b class="sky">Sky ${sky < 1e6 ? Math.ceil(sky) + ' s' : ''}</b>` : ''} `
		: '') + `<span class="dim">hoje</span> ${out.map(k => SYM[k]).join('')}`;
}
redrawAll = () => { drawWidget(); if (win.__active) drawGuide(); };
widget.canStartDrag = event => !event.composedPath().some(n => n.tagName === 'BUTTON' || n.classList?.contains?.('gc-sk') || n.classList?.contains?.('ui-dialog'));
widget.init = function () {
	this.draggable('.wg-h');
	wire(wr());
	wr().addEventListener('click', e => {
		const act = e.target.closest?.('[data-act]')?.dataset.act;
		if (act === 'guide') win.open();
		if (act === 'mini') { prefs.mini = !prefs.mini; prefs.save(); drawWidget(); }
		if (act === 'cfg') {
			const me = mine();
			wr().querySelector('.cfg').innerHTML = (me?.ficha.paineis[me.key] || []).map(p => `<label class="ui-switch"><input type="checkbox" data-p="${p}" ${prefs.off.includes(p) ? '' : 'checked'}><i></i>${PAINEIS[p].nome}</label>`).join('');
			wr().querySelector('[data-o="tips"]').checked = prefs.tips !== false;
			wr().querySelector('.ui-dialog').hidden = false;
		}
		if (act === 'cfgok') wr().querySelector('.ui-dialog').hidden = true;
	});
	wr().addEventListener('change', e => {
		const p = e.target.dataset.p;
		if (p) prefs.off = e.target.checked ? prefs.off.filter(x => x !== p) : [...prefs.off, p];
		if (e.target.dataset.o === 'tips') prefs.tips = e.target.checked;
		prefs.save();
		drawWidget();
	});
};
// A HUD é remontada a cada mapa: relê os registros (o mapa mudou) e volta a desenhar.
widget.onAppend = function () {
	const { style } = this._host;
	style.zIndex = '49';   // atrás de qualquer janela (elas começam em 50)
	style.left = `${Math.max(0, Math.min(innerWidth - 340, prefs.wx ?? 16))}px`;
	style.top = `${Math.max(0, Math.min(innerHeight - 80, prefs.wy))}px`;
	clearInterval(timer);
	timer = setInterval(drawWidget, 500);
	drawWidget();
	readServer();   // na hora: a ponte segura o pedido feito no meio da troca de mapa (#947)
};
widget.onRemove = () => clearInterval(timer);
widget.onDragStop = function () { prefs.wx = this._host.offsetLeft; prefs.wy = this._host.offsetTop; prefs.save(); };

// ---------------------------------------------------------------- janela do guia
const win = new GUIComponent('GuiaClasseWindow', css);
win.render = () => `<div class="ui-win" id="GuiaClasse"><div class="ui-win-title gc-title"><span class="ui-title-text">Guia da classe</span>
	<button class="ui-titlebtn ui-x gc-close" title="Fechar (Esc)">×</button></div>
	<div class="gc-top"><span class="dim">Ver:</span><div class="gc-cls"></div></div><div class="ui-tabs gc-tabs"></div><div class="ui-win-body gc-body"></div></div>`;
const gr = () => win.getRoot();
function flow(passos) {
	return passos.map(p => {
		if (typeof p === 'number') return `<div class="st">${sk(p, false)}<span>${esc(skillName(p))}</span></div>`;
		if (String(p).startsWith('!')) { const id = +String(p).slice(1); return `<div class="st hl">${sk(id, false)}<span>${esc(skillName(id))}</span></div>`; }
		if (String(p).startsWith('#')) return `<div class="st txt">${esc(String(p).slice(1))}</div>`;
		return `<span class="ar">${esc(p)}</span>`;
	}).join('');
}
const card = (t, itens) => `<div class="ui-card"><h3 class="ui-sec">${esc(t)}</h3><div class="gc-cb"><ul>${itens.map(i => `<li>${txt(i)}</li>`).join('')}</ul></div></div>`;
function drawGuide() {
	if (!win.__active) return;
	const me = mine();
	if (!me) { gr().querySelector('.gc-body').innerHTML = '<div class="ui-empty">Sua classe ainda não tem guia.</div>'; return; }
	const { ficha } = me;
	if (!ficha.classes[ver]) ver = me.key;
	gr().querySelector('.ui-title-text').textContent = `Guia da classe: ${ficha.classes[ver].nome}`;
	gr().querySelector('.gc-cls').innerHTML = Object.entries(ficha.classes).map(([k, c]) => `<button data-ver="${k}" class="${k === ver ? 'on' : ''}">${esc(c.nome)}${k === me.key ? '<small>você</small>' : ''}</button>`).join('');
	const tabs = [['como', 'Como joga'], ['skills', 'Skills'], ['rot', 'Rotação'], ['bot', 'Auto Caça'], ['dano', 'Seu dano'],
		...ficha.extras.filter(x => x.classes.includes(ver)).map(x => [x.id, x.nome])];
	if (!tabs.some(t => t[0] === prefs.tab)) prefs.tab = 'como';
	gr().querySelector('.gc-tabs').innerHTML = tabs.map(([id, n]) => `<button data-tab="${id}" class="${id === prefs.tab ? 'on' : ''}">${n}</button>`).join('');
	let h = '';
	const tab = prefs.tab;
	if (tab === 'como') {
		const c = ficha.como[ver] || { nota: 'Ainda sem texto para esta classe.', cards: [] };
		h = `<div class="ui-note"><span>${txt(c.nota)}</span></div>${c.cards.length > 1 ? `<div class="two">${c.cards.slice(0, 2).map(x => card(...x)).join('')}</div>${c.cards.slice(2).map(x => card(...x)).join('')}` : c.cards.map(x => card(...x)).join('')}`;
	} else if (tab === 'skills') {
		h = `<div class="ui-panel"><table class="ui-table"><thead><tr><th>Skill</th><th>Pede</th></tr></thead><tbody>${(ficha.skills[ver] || []).map(([id, p]) => `<tr><td>${sk(id)}</td><td>${esc(p)}</td></tr>`).join('')}</tbody></table></div>
			<p class="src">Passe o mouse para ver o que a skill faz; clique para abrir em Habilidades.</p>`;
	} else if (tab === 'rot') {
		h = (ficha.rotacao[ver] || []).map(([t, passos, nota]) => `<div class="ui-card"><h3 class="ui-sec">${esc(t)}</h3><div class="gc-cb"><div class="flow">${flow(passos)}</div>${nota ? `<p class="dim">${esc(nota)}</p>` : ''}</div></div>`).join('')
			|| '<div class="ui-empty">Sem rotação para esta classe.</div>';
	} else if (tab === 'bot') {
		const b = ficha.bot[ver] || { sugere: [], faz: [] };
		h = `<div class="two">${card('O Sugerir monta', b.sugere)}${card('O que o bot faz sozinho', b.faz)}</div>`;
	} else if (tab === 'dano') {
		const t = dpsHistory().find(x => x.test) || dpsHistory()[0];
		if (!t || !t.skills?.length) h = '<div class="ui-empty">Nenhuma luta no Medidor de DPS com este personagem. Faça um teste no Campo de Treino.</div>';
		else {
			const sum = t.skills.reduce((n, [, d]) => n + d, 0) || 1;
			h = `<div class="ui-card"><h3 class="ui-sec">${esc(t.name)} <span class="n">${esc(t.test || 'luta')} · Medidor de DPS</span></h3><div class="gc-cb"><div class="bars">
				${t.skills.map(([id, d]) => { const v = Math.round(d / sum * 100); return `<div class="r">${id ? sk(id) : '<span>Ataque básico</span>'}<div class="ui-progress"><i style="--v:${v}%"></i></div><span>${v}%</span></div>`; }).join('')}
				<div class="tot"><span>Total</span><b>${Math.round(t.my / Math.max(1, t.secs)).toLocaleString('pt-BR')} de DPS</b></div></div></div></div>`;
		}
	} else {
		const x = ficha.extras.find(e => e.id === tab);
		h = x.blocos.map(([t, itens]) => card(t, itens)).join('');
	}
	gr().querySelector('.gc-body').innerHTML = h;
}
win.setTransport = fn => { ask = fn; };
win.open = function () { keepOpen = true; ver = mine()?.key || null; if (!this.__active) this.append(); else this.focus?.(); drawGuide(); readServer(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.init = function () {
	this._host.style.left = `${prefs.x}px`;
	this._host.style.top = `${prefs.y}px`;
	this.draggable('.gc-title');
	wire(gr());
	gr().querySelector('.gc-close').addEventListener('click', () => this.close());
	gr().addEventListener('click', e => {
		const v = e.target.closest?.('[data-ver]'); if (v) { ver = v.dataset.ver; drawGuide(); }
		const t = e.target.closest?.('.gc-tabs [data-tab]'); if (t) { prefs.tab = t.dataset.tab; prefs.save(); drawGuide(); }
	});
};
win.onAppend = drawGuide;
win.onKeyDown = function (event) { if (event.key !== 'Escape') return true; this.close(); return false; };
win.onRemove = function () { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save(); };

// ---------------------------------------------------------------- botão da HUD (só para quem tem ficha)
const icon = new GUIComponent('GuiaClasseIcon', ':host{--ui-mod:#d9a441;right:3px;top:380px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Guia da classe"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/><path style="stroke:var(--ui-gold)" d="M12 7l1.2 2.5 2.8.4-2 2 .5 2.8L12 13.4l-2.5 1.3.5-2.8-2-2 2.8-.4z"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () { if (keepOpen && !win.__active && mine()) win.append(); };

// ---------------------------------------------------------------- Feeling e Hatred (#615)
/**
 * Resultado da skill: chat (histórico) e aviso no topo da tela (#782): é algo do jogo, fora de uma janela
 * (UI-PADROES: "Aviso de resultado na janela" → "Qual aviso usar"). `ok`: registrou (verde).
 */
function say(text, ok = false) {
	ChatBox.addText(text, ChatBox.TYPE.ANNOUNCE, ChatBox.FILTER.PUBLIC_LOG, '#ffd56b');   // tema: dado (cor do anúncio no chat)
	NotifyCenter.aviso({ icon: '✦', title: 'Guia de Classe', text, cls: ok ? 'rank' : '' });
}
/** 0x253: o servidor pergunta se o mapa atual vira o lugar do astro. */
function starPlace(pkt) {
	const k = Math.max(0, Math.min(2, pkt.which | 0)), [, nome] = ASTRO[k], map = hereMap();
	UIManager.showPromptBox(`Registrar ${map} como o lugar ${k === 0 ? 'do' : 'da'} ${nome} (Feeling)? O registro só sai com o Document.`, 'ok', 'cancel', () => {
		const p = new PACKET.CZ.AGREE_STARPLACE();
		p.which = k;
		Network.sendPacket(p);
	}, () => {});
}
/** 0x20e: resultado do Feeling, do Hatred e do Document (a Taekwon Mission, 20, fica no Skill.js). */
function starSkill(pkt) {
	const k = Math.max(0, Math.min(2, pkt.star | 0)), [, nome] = ASTRO[k], de = k === 0 ? 'do' : 'da', name = String(pkt.monsterName || '').replace(/\.gat$/i, '');
	switch (pkt.result) {
		case 0: say(`Feeling ${de} ${nome}: ${name} registrado.`, true); break;
		case 1: say(`Feeling ${de} ${nome}: já é ${name} (o Document apaga para trocar).`); break;
		case 10: say(`Hatred ${de} ${nome}: ${name} registrado.`, true); break;
		case 11: say(`Hatred ${de} ${nome}: já é ${name} (o Document apaga para trocar).`); break;
		case 30: say('Document: registros apagados.'); break;
		default: return;
	}
	setTimeout(readServer, 300);
}
export const classeStar = { place: starPlace, skill: starSkill };

export const guiaClasseIcon = UIManager.addComponent(icon);
Hotkeys.register({
	id: 'classe.guia', label: 'Abrir o Guia da classe', module: 'Guia de Classe', group: 'personagem', icon: guiaClasseIcon,
	when: () => icon.__active && !!mine(), run: () => win.toggle(),
});
export const guiaClasseWidget = UIManager.addComponent(widget);
export const temFicha = () => !!mine();
export default UIManager.addComponent(win);
