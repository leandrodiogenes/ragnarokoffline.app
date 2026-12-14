/**
 * Halloween Town nativa (épico 39, #538-#549): a noite do Casper sem diálogos de NPC.
 * Servidor: npc/native_mods/eventos/halloween/halloween.txt (patches/halloween/server), protocolo no cabeçalho dele.
 *   @hwui entrada | get | voar <lua> | voltar      →  "ok|..." ou "err|mensagem"
 *   "@@event halloween abrir | s <estado> | fala <chave> [extra] | doce <0-3> <quem> | resultado <...> | fim"
 * Peças comuns de evento (rastreador, falas, minimapa, caminho): UI/Components/EventKit/EventKit.js.
 * Janela: abas Noite (entrada no Casper de Niflheim), Roteiro e Diário; e a tela de resultado no fim da noite.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import DB from 'DB/DBManager.js';
import { mobName as baseMobName, fmt } from 'UI/Components/CacadasWindow/CacadasShared.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { createTracker, createSpeech, positionMode, portrait, setMarks, navTo, clock, el, hereMap, myPos } from 'UI/Components/EventKit/EventKit.js';
import { PESSOAS, HISTORIA, FALAS, falaVariavel, DOCES } from './HalloweenTexto.js';
import html from './HalloweenWindow.html?raw';
import css from './HalloweenWindow.css?raw';

const MAP = 'hw_town';
const MOD = '#f39a4c';
const LUAS = [null,
	{ name: 'Blue Moon', lv: '90+', min: 90, goals: [100, 150, 200], bosses: [1039, 1492, 1418], coins: 100, tickets: 333, eggs: 5, boxes: 1, zeny: 1500000 },
	{ name: 'Blood Moon', lv: '100–199', min: 100, goals: [150, 250, 400], bosses: [2483, 1832, 3029], coins: 200, tickets: 456, eggs: 10, boxes: 3, zeny: 3000000 },
	{ name: 'Eclipse', lv: '200+', min: 200, goals: [250, 400, 666], bosses: [20520, 20928, 20943], coins: 300, tickets: 666, eggs: 15, boxes: 5, zeny: 5000000,
		warn: 'Monstros de nível 200+ e chefes muito fortes. Leve consumíveis.' },
];
/** As 8 etapas do Roteiro e de que etapa do servidor cada uma vai até. */
const ROTEIRO = [
	{ until: 1, name: 'Horda 1', text: 'Fale com o Casper no portal. As abóboras se soltam e a primeira horda toma a cidade.' },
	{ until: 3, name: 'Chefe 1', text: 'A Blair espera no cemitério (202, 240). Falar com ela chama o primeiro chefe.' },
	{ until: 5, name: 'Horda 2', text: 'O Casper espera na casa dele (236, 229), depois do cemitério. A segunda horda começa.' },
	{ until: 7, name: 'Chefe 2', text: 'O Casper aparece ao seu lado. Falar com ele chama o segundo chefe.' },
	{ until: 9, name: 'Horda 3', text: 'A Blair espera na colina antiga (336, 328). Os mortos das hordas vagam pelo caminho.' },
	{ until: 12, name: 'Lanternas', text: 'O Casper manda você ao portal do céu. A Blair vira o chefe final, protegido até as 4 lanternas acenderem.' },
	{ until: 13, name: 'Blair', text: 'A alma limpa da Blair fica no portal. Fale com ela.' },
	{ until: 15, name: 'Baú', text: 'O líder abre o baú da Blair: todos recebem, e a tela de resultado mostra a nota da noite.' },
];
const LANTERNAS = [{ x: 253, y: 158, name: 'Oeste' }, { x: 269, y: 158, name: 'Leste' }, { x: 261, y: 150, name: 'Sul' }, { x: 261, y: 166, name: 'Norte' }];
/** Nome reserva dos chefes que a tabela de monstros do client não tem (o jogo mostrava "Monstro #20520"). */
const NOMES = { 20520: 'Chaos Baphomet', 20928: 'The One', 20943: 'Death Witch', 20420: 'Corrupted Wanderer', 20360: 'Mutant Plaga', 20367: 'Contaminated Raydric', 20616: 'Bone Ferus', 20920: 'Lavaeter', 20939: 'Lude Gal' };
const mobName = id => { const n = baseMobName(id); return /^Monstro #/.test(n) && NOMES[id] ? NOMES[id] : n; };
const COR = { casper: 0xf5d38b, blair: 0xc69cff, crianca: 0xf39a4c, lanterna: 0xffcc00, chefe: 0xff4040, destino: 0xffffff };   // tema: dado (marcas do minimapa)

const win = new GUIComponent('HalloweenWindow', css);
win.render = () => html;
const icon = new GUIComponent('HalloweenIcon', `:host{--ui-mod:${MOD};right:3px;top:380px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}`);
icon.render = () => '<button class="ui-hudbtn" title="Halloween Town"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M12 6c-1-2 0-3 2-4"/><ellipse style="stroke:var(--ui-mod)" cx="12" cy="14" rx="8" ry="7"/><path d="M9 12l1.5 1.5M15 12l-1.5 1.5M8.5 17c2 1.5 5 1.5 7 0"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;
const tracker = createTracker('HalloweenTracker', { mod: MOD });
const speech = createSpeech({ id: 'halloween' });

const prefs = Preferences.get('HalloweenWindow', { x: 220, y: 80, hotkey: null, w: 0, h: 0 }, 1.0);
let ask = null, tab = 'noite', entrada = null, moon = 0, showStory = false, busy = false;
let state = null, stateAt = 0, result = null, keepOpen = false, msgErr = '', jakk = null;

const root = () => win.getRoot();
const $ = sel => root()?.querySelector(sel);
const myCid = () => Number(Session.GID) || 0;   // char id (HC_NOTIFY_ZONESVR)
const isOwner = () => !!state && state.owner === myCid();
const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------- servidor
async function request(line) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask('hwui', line, 10000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return text.slice(cut + 1);
}
// Depois de uma troca de mapa o pedido pode sair no meio do carregamento e a resposta se perde (o usuário
// teleportou e voltou rápido: "Carregando..." e depois "no answer to @hwui"). Leituras (entrada, jakk) esperam o
// mapa assentar e tentam de novo; ações (voar, comprar...) nunca repetem sozinhas.
let readyAt = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const lost = error => /no answer|within \d+ ?ms|timeout/i.test(String(error?.message || error));
async function read(line) {
	for (let attempt = 0; ; attempt++) {
		const wait = readyAt - Date.now();
		if (wait > 0) await sleep(wait);
		try { return await request(line); } catch (error) {
			if (!lost(error) || attempt >= 2) throw error;
			await sleep(2000);
		}
	}
}
/** Linha de estado (cabeçalho do halloween.txt). */
function parseState(text) {
	const f = String(text || '').trim().split(' ');
	if (f.length < 23) return null;
	const pair = s => s === '-' ? null : s.split('.').map(Number);
	const kids = [...f[9]].map(Number);
	const out = f[10] === '-' ? [] : f[10].split(',').map(s => { const [c, x, y, left] = s.split('.').map(Number); return { c, x, y, left }; });
	return {
		stage: +f[0], tier: +f[1], rem: +f[2], horde: +f[3], goal: +f[4], k: f[5].split(',').map(Number), ids: f[6].split(',').map(Number),
		champs: +f[7], kids: +f[8], kid: kids, out, lit: +f[11], open: +f[12], hp: +f[13], boss: +f[14], dest: pair(f[15]),
		deaths: +f[16], elapsed: +f[17], bowls: +f[18], casper: pair(f[19]), blair: pair(f[20]), owner: +f[21], ownerName: f.slice(22).join(' '),
	};
}

// ---------------------------------------------------------------- rastreador
function trackerModel(s) {
	const lua = LUAS[s.tier] || LUAS[1], etapa = ROTEIRO.findIndex(r => s.stage <= r.until);
	const lead = isOwner() ? '' : ` (o líder, ${s.ownerName}, fala)`;
	const m = { head: `${lua.name} · Etapa ${etapa + 1} de 8`, time: clock(s.rem), buttons: [] };
	const go = (x, y, title, extra) => { m.callout = { x, y, title, extra }; m.buttons.push({ text: 'Mostrar caminho', pri: true, click: () => navTo(x, y, title) }); };
	const bossName = s.boss ? mobName(s.boss) : 'o chefe';
	if ([1, 5, 9].includes(s.stage)) {
		m.head = `${lua.name} · Horda ${s.horde} de 3`;
		m.goal = `Derrote ${s.goal} de cada`;
		m.bars = s.ids.map((id, i) => ({ label: mobName(id), value: s.k[i] || 0, max: s.goal }));
		m.note = s.champs ? `Jack-o'-Champions: ${s.champs} vivos (valem 10 cada)` : 'Jack-o\'-Champions: todos derrotados';
		const kid = s.out[0];
		if (kid) go(kid.x, kid.y, 'Uma criança está chorando', `some em ${clock(kid.left)}`);
	} else if (s.stage === 0) {
		m.goal = `Fale com o Casper${lead}`;
		m.sub = 'Ele solta as abóboras e a primeira horda começa.';
		if (s.casper) go(s.casper[0], s.casper[1], 'Casper');
	} else if (s.stage === 2) {
		m.goal = `Fale com a Blair no cemitério${lead}`;
		m.sub = 'A horda fugiu. Encontre a Blair para enfrentar o primeiro chefe.';
		m.next = [`Depois: ${mobName(lua.bosses[0])}`, 'Depois: a casa do Casper'];
		if (s.blair) go(s.blair[0], s.blair[1], 'Cemitério');
	} else if (s.stage === 3 || s.stage === 7) {
		m.head = `${lua.name} · Chefe ${s.stage === 3 ? 1 : 2}`;
		m.goal = `Derrote ${bossName}`;
		if (s.hp >= 0) m.boss = { name: bossName, pct: s.hp / 10 };
		if (s.dest) go(s.dest[0], s.dest[1], bossName);
	} else if (s.stage === 4) {
		m.goal = `Encontre o Casper na casa dele${lead}`;
		m.sub = 'Ele espera perto da casa velha, depois do cemitério.';
		m.next = ['Depois: a segunda horda'];
		go(236, 229, 'Casa do Casper');
	} else if (s.stage === 6 || s.stage === 10) {
		m.goal = `Fale com o Casper${lead}`;
		m.sub = s.stage === 6 ? 'A horda acabou. Ele apareceu ao seu lado.' : 'A última horda caiu. Ele apareceu ao seu lado.';
		m.next = [s.stage === 6 ? `Depois: ${mobName(lua.bosses[1])}` : 'Depois: a Blair no portal do céu'];
		if (s.casper) go(s.casper[0], s.casper[1], 'Casper');
	} else if (s.stage === 8) {
		m.goal = `Fale com a Blair na colina antiga${lead}`;
		m.sub = 'Os mortos das hordas vagam pelo caminho: dão moedas, mas não contam.';
		m.next = ['Depois: a terceira horda'];
		if (s.blair) go(s.blair[0], s.blair[1], 'Colina antiga');
	} else if (s.stage === 11) {
		m.goal = `Pare a Blair no portal do céu${lead}`;
		m.sub = 'Ela tenta escapar para Midgard.';
		m.next = [`Depois: ${mobName(lua.bosses[2])} e as 4 lanternas`];
		if (s.blair) go(s.blair[0], s.blair[1], 'Portal do céu');
	} else if (s.stage === 12) {
		m.head = `${lua.name} · Chefe final`;
		m.tiles = LANTERNAS.map((l, i) => ({ label: l.name, on: !!(s.lit & 1 << i), icon: '🎃' }));
		if (s.open > 0) {
			m.tone = 'ok';
			m.goal = 'Ataque agora!';
			m.goalTone = 'ok';
			m.sub = `O escudo volta em ${clock(s.open)}. Depois disso, acenda as lanternas de novo.`;
			m.progress = { value: s.open, max: 60, tone: 'ok' };
		} else {
			m.goal = 'Acenda as 4 lanternas';
			m.sub = 'Clique numa abóbora e fique parado 2 s. Com as 4 acesas, o escudo cai por 60 s.';
			m.tags = [{ text: 'Escudo ativo', tone: 'bad', extra: `${bossName} não recebe dano` }];
			// a lanterna apagada mais perto vira o destino (seta, distância e a rota automática do ⌖)
			const pos = myPos(), dark = LANTERNAS.filter((l, i) => !(s.lit & 1 << i));
			const next = pos ? dark.sort((a, b) => Math.hypot(a.x - pos[0], a.y - pos[1]) - Math.hypot(b.x - pos[0], b.y - pos[1]))[0] : dark[0];
			if (next) {
				m.callout = { x: next.x, y: next.y, title: `Lanterna ${next.name}` };
				m.buttons.push({ text: 'Próxima lanterna', pri: true, click: () => navTo(next.x, next.y, `Lanterna ${next.name}`) });
			}
		}
		if (s.hp >= 0) m.boss = { name: bossName, pct: s.hp / 10 };
	} else if (s.stage === 13) {
		m.goal = `Fale com a Blair no portal${lead}`;
		m.sub = 'Ela não é mais um monstro.';
		if (s.blair) go(s.blair[0], s.blair[1], 'Blair');
	} else if (s.stage === 14) {
		m.goal = isOwner() ? 'Abra o baú da Blair' : `${s.ownerName} abre o baú da Blair`;
		m.sub = 'Todos da noite recebem as recompensas.';
		if (s.dest) go(s.dest[0], s.dest[1], 'Baú da Blair');
	} else {
		m.goal = 'A noite acabou';
		m.buttons.push({ text: 'Voltar para Niflheim', pri: true, click: voltar });
	}
	if (s.stage >= 1) {
		m.chips = { label: `Crianças ${s.kids}/6`, items: s.kid.map((k, i) => ({ state: ['', 'out', 'found', 'lost'][k], text: ['?', '!', '✓', '×'][k], title: ['Ainda não apareceu', 'Perdida agora', 'Achada', 'Levada pelas sombras'][k] + ` (criança ${i + 1})` })) };
	}
	m.buttons.push({ text: 'Roteiro', click: () => openTab('roteiro') });
	return m;
}
function marks(s) {
	if (!s || hereMap() !== MAP) { setMarks('hwev', []); return; }
	const list = [];
	if (s.casper) list.push({ x: s.casper[0], y: s.casper[1], color: COR.casper });
	if (s.blair) list.push({ x: s.blair[0], y: s.blair[1], color: COR.blair });
	for (const k of s.out) list.push({ x: k.x, y: k.y, color: COR.crianca });
	if (s.stage === 12) LANTERNAS.forEach((l, i) => { if (!(s.lit & 1 << i)) list.push({ x: l.x, y: l.y, color: COR.lanterna }); });
	if ([3, 7, 12].includes(s.stage) && s.dest) list.push({ x: s.dest[0], y: s.dest[1], color: COR.chefe });
	if (s.stage === 4) list.push({ x: 236, y: 229, color: COR.destino });
	if (s.stage === 14 && s.dest) list.push({ x: s.dest[0], y: s.dest[1], color: COR.destino });
	setMarks('hwev', list);
}
function onState(s) {
	const before = state;
	state = s;
	stateAt = Date.now();
	if (hereMap() === MAP) { tracker.show(trackerModel(s)); marks(s); }
	if (win.__active && (tab === 'roteiro' || (tab === 'noite' && !before))) draw();
}
function endNight() {
	state = null;
	tracker.hide();
	setMarks('hwev', []);
	if (win.__active && tab !== 'fim') draw();
}

// ---------------------------------------------------------------- falas
function say(key, extra) {
	const ctx = { kids: state?.kids ?? 0, goal: state?.goal ?? 0, mobs: (state?.ids || []).filter(Boolean).map(mobName), mobName };
	let lines = falaVariavel(key, extra, ctx);
	if (!lines) {
		const f = FALAS[key];
		if (!f) return;
		const card = f.card ?? f.lines.length - 1;
		lines = f.lines.map((l, i) => typeof l === 'string' ? { p: f.p, where: f.where, text: l, card: i === card } : { where: f.where, ...l, card: i === card });
	}
	for (const l of lines) {
		const who = PESSOAS[l.p] || PESSOAS.narra;
		const name = l.p === 'heroi' ? (state?.ownerName || 'Herói') : who.who;
		speech.say({ who: name, portrait: who.portrait, tone: who.tone, text: l.text, where: l.where || '', quiet: !l.card, secs: l.secs });
	}
}

// ---------------------------------------------------------------- desenho
function openTab(t) { tab = t; if (!win.__active) win.open(t); else draw(); }
function setMsg(text, tone = '') { const m = $('.hw-msg'); if (m) { m.textContent = text; m.className = `hw-msg ${tone === 'bad' ? 'ui-down' : 'ui-muted'}`; } }
function btn(text, click, cls = 'ui-btn') { const b = el('button', cls, text); b.addEventListener('click', click); return b; }
function card(title, right) {
	const c = el('div', 'ui-card'), h = el('h3', 'ui-sec', title);
	if (right !== undefined) h.append(el('span', 'grow'), el('span', 'n', right));
	c.append(h);
	return c;
}
function kv(c, a, b) { const r = el('div', 'kv'); r.append(el('span', '', a), b instanceof Node ? b : el('span', '', b)); c.append(r); }

function draw() {
	if (!win.__active) return;
	const r = root();
	r.querySelector('.hw-tabs').hidden = tab === 'fim';
	r.querySelectorAll('.hw-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
	r.querySelectorAll('[data-for]').forEach(n => { n.hidden = n.dataset.for !== tab; });
	$('.ui-title-text').textContent = tab === 'fim' && result ? `A noite acabou · ${LUAS[result.tier]?.name || ''}` : 'Halloween Town';
	const acts = $('.hw-acts');
	acts.replaceChildren();
	if (tab === 'noite') drawNoite(acts);
	else if (tab === 'roteiro') drawRoteiro();
	else if (tab === 'diario') drawDiario();
	else if (tab === 'jakk') drawJakk(acts);
	else drawFim(acts);
}

function drawNoite(acts) {
	const box = $('.hw-noite');
	if (!entrada) {
		// sem resposta: mostra o erro e um botão para tentar de novo (nunca pede em laço)
		if (msgErr && !busy) { box.replaceChildren(el('div', 'ui-empty wait', msgErr)); acts.append(btn('Tentar de novo', () => { msgErr = ''; refresh(); }, 'ui-btn')); setMsg(''); return; }
		box.replaceChildren(el('div', 'ui-empty wait', 'Carregando...'));
		if (!busy) refresh();
		return;
	}
	const e = entrada, left = el('div'), side = el('div', 'side'), grid = el('div', 'ent');
	// história
	const story = el('div', 'ui-card story'), img = el('img'), txt = el('div');
	portrait('hw_casper.bmp').then(url => { img.src = url || ''; img.hidden = !url; });
	txt.append(el('p', '', 'A bruxa Blair quer que as sombras do Halloween engulam Midgard. O Casper leva você pelo portal para impedi-la: três hordas, três chefes, e ela no final.'));
	txt.append(btn(showStory ? 'Esconder a história' : 'Ler a história completa', () => { showStory = !showStory; draw(); }, 'more'));
	story.append(img, txt);
	left.append(story);
	if (showStory) { const h = el('div', 'ui-card history'); h.append(el('h3', 'ui-sec', 'A história do Casper')); for (const p of HISTORIA) h.append(el('p', '', p)); left.append(h); }
	// luas
	const moons = el('div', 'moons');
	for (let t = 1; t <= 3; t++) {
		const l = LUAS[t], open = t === 1 || e.re, b = el('button', `moon${moon === t ? ' on' : ''}${open && !e.run ? '' : ' off'}`);
		const mh = el('span', 'mh'), disc = el('span', `disc d-${t}`), tag = el('span', `ui-tag${e.lv < l.min ? ' bad' : ''}`, l.lv);
		mh.append(disc, document.createTextNode(l.name), tag);
		const ul = el('ul'), li1 = el('li'), li2 = el('li');
		li1.append('Hordas de ', el('b', '', l.goals.join(' / ')));
		li2.append(`Chefes: ${l.bosses.map(mobName).join(', ')}`);
		ul.append(li1, li2);
		b.append(mh, ul, el('span', 'ui-muted', `${l.coins} moedas · ${l.tickets} Halloween Tickets · ${l.boxes} Halloween Box`));
		if (!open) b.append(el('span', 'ui-muted', 'Só no Renewal'));
		else if (l.warn && moon === t) { const n = el('span', 'ui-note warn', l.warn); n.style.margin = '0'; b.append(n); }
		if (e.run === t) b.classList.add('on');
		b.addEventListener('click', () => { if (!open || e.run) return; moon = t; draw(); });
		moons.append(b);
	}
	left.append(moons);
	const how = card('Como é a noite', '90 min'), steps = el('div', 'steps-mini');
	for (const s of ROTEIRO) steps.append(el('span', '', s.name));
	how.append(steps, el('p', 'ui-muted', 'Extras: 6 crianças perdidas, 8 tigelas de doces, Jack-o\'-Champions (valem 10). Intervalo de 8 h depois de entrar.'));
	how.style.marginTop = 'var(--ui-gap)';
	left.append(how);
	// lado: sua noite, grupo, recordes
	const mine = card('Sua noite');
	const status = e.run ? (e.mine ? el('span', 'ui-tag ok', e.joined ? 'Na noite do grupo' : 'Grupo lá dentro') : el('span', 'ui-tag warn', 'Outro grupo voando'))
		: e.cd > 0 ? el('span', 'ui-tag warn', `Volte em ${clock(Math.ceil(e.cd / 60))} h`) : el('span', 'ui-tag ok', 'Pronto');
	kv(mine, 'Situação', status);
	if (e.run) kv(mine, 'Portal aberto por', `${clock(e.rem)}`);
	kv(mine, 'Seu recorde', e.myBest ? clock(e.myBest) : '—');
	kv(mine, 'Banco de moedas', fmt(e.coins));
	side.append(mine);
	if (e.party.length) {
		const g = card('Grupo', String(e.party.length)), ul = el('ul', 'ui-list party'), l = LUAS[e.run || moon];
		for (const [name, lv, on, leader] of e.party) {
			const li = el('li', 'ui-li', name), low = on && l && lv < l.min;
			li.append(el('small', low ? 'ui-down' : 'ui-muted', on ? `Lv ${lv}${leader ? ' · líder' : ''}${low ? ` · abaixo de ${l.min}` : ''}` : 'fora do jogo'));
			ul.append(li);
		}
		g.append(ul);
		side.append(g);
	}
	const rec = card('Recordes do servidor');
	e.best.forEach(([secs, grade, by], i) => { const v = el('span', '', secs ? `${clock(secs)} (${grade})` : '—'); if (by) v.title = by; kv(rec, LUAS[i + 1].name, v); });
	side.append(rec);
	grid.append(left, side);
	box.replaceChildren(grid);
	// rodapé
	if (hereMap() === MAP) {
		setMsg('Você já está em Halloween Town.');
		acts.append(btn('Ver o roteiro', () => openTab('roteiro'), 'ui-btn'));
		return;
	}
	const joined = e.run && e.mine && e.joined, toCasper = btn('Ir até o Casper', irCasper, 'ui-btn');
	toCasper.title = 'Teleporta você para o lado do Casper em Niflheim (185, 190).';
	acts.append(btn('Agora não', () => win.close(), 'ui-btn ghost'));
	if (joined) {
		// já entrou nesta noite: volta direto para Halloween Town, de qualquer lugar
		const back = btn('Voltar para a noite', voar, 'ui-btn pri');
		back.title = 'Você já entrou nesta noite: o botão leva direto para Halloween Town, sem gastar a entrada.';
		back.disabled = busy;
		setMsg(msgErr || `A noite do seu grupo está aberta (${clock(e.rem)} restantes). Você volta direto para Halloween Town.`, msgErr ? 'bad' : '');
		acts.append(back);
		return;
	}
	if (!e.near) {
		// longe do Casper: o principal é ir até ele
		toCasper.className = 'ui-btn pri';
		toCasper.disabled = busy;
		setMsg(msgErr || (e.run && e.mine ? 'A noite do seu grupo está aberta. Para entrar nela, vá até o Casper em Niflheim.' : 'Para abrir uma noite, vá até o Casper em Niflheim.'), msgErr ? 'bad' : '');
		acts.append(toCasper);
		return;
	}
	setMsg(msgErr || (e.run && e.mine ? 'A noite do seu grupo está aberta.' : e.leader ? (e.party.length ? 'Seu grupo entra falando com o Casper depois de você.' : '') : 'Só o líder do grupo abre o portal.'), msgErr ? 'bad' : '');
	const go = btn(e.run && e.mine ? 'Entrar na noite do grupo' : 'Voar para Halloween Town', voar, 'ui-btn pri');
	go.disabled = busy || (e.run && !e.mine) || (!e.run && (!moon || !e.leader || e.cd > 0));
	acts.append(go);
}

function drawRoteiro() {
	const box = $('.hw-roteiro'), s = state, ul = el('ul', 'steps');
	const now = s ? ROTEIRO.findIndex(r => s.stage <= r.until) : -1;
	ROTEIRO.forEach((r, i) => {
		const li = el('li', i < now || (s && s.stage >= 15) ? 'done' : i === now ? 'now' : ''), body = el('div');
		body.append(el('b', '', r.name), el('small', '', r.text));
		li.append(el('span', 'n', i < now ? '✓' : String(i + 1)), body, el('span', 'ui-muted', i === now ? 'agora' : ''));
		ul.append(li);
	});
	const panel = el('div', 'ui-card');
	panel.append(el('h3', 'ui-sec', s ? `${LUAS[s.tier]?.name || ''} · ${clock(s.rem)} restantes` : 'As etapas da noite'), ul);
	const extra = card('Extras');
	extra.append(el('p', '', 'Crianças perdidas: duas por horda, aos 30% e aos 70%. Ficam laranja no minimapa e somem em 4 minutos. Cada uma dá 10 moedas e abençoa o grupo; as seis dão mais uma Halloween Box no baú.'));
	extra.append(el('p', '', 'Tigelas de doces: 8 nas portas da cidade, uma batida cada. Doce, tesouro, um Jack-o\'-Champion escondido ou uma abóbora-bomba.'));
	extra.append(el('p', '', 'Jack-o\'-Champions: 2 de cada monstro por horda, coroados e com 6x a vida. Cada um conta 10 e dá 10 moedas.'));
	box.replaceChildren(panel, extra);
	setMsg(s ? (isOwner() ? 'Você conduz a história.' : `${s.ownerName} conduz a história.`) : 'Nenhuma noite aberta agora.');
}

function drawDiario() {
	const box = $('.hw-diario'), list = speech.diary(), place = btn('Ajustar as falas', () => positionMode([
		{ ...PESSOAS.casper, where: 'exemplo', text: 'É aqui que as falas aparecem, uma de cada vez. Arraste esta área para onde ela não atrapalha, e ajuste a largura e a letra na barra de baixo.' },
	]), 'ui-btn sm');
	place.title = 'Mostra a área das falas com dois exemplos: arraste a área e ajuste largura e letra. Cada tamanho de tela lembra o seu.';
	acts().append(place);
	if (!list.length) { box.replaceChildren(el('div', 'ui-empty wait', 'As falas da noite aparecem aqui.')); setMsg(''); return; }
	const panel = el('div', 'ui-panel diary');
	for (const e of list) {
		const row = el('div', 'entry'), face = el('div', 'face'), body = el('div'), who = el('b', '', e.who);
		if (e.portrait) { const img = el('img'); portrait(e.portrait).then(u => { img.src = u || ''; }); face.append(img); }
		if (e.tone) row.style.setProperty('--ev-tone', e.tone);
		if (e.where) who.append(el('small', '', e.where));
		body.append(who, el('p', '', e.text));
		row.append(face, body);
		panel.append(row);
	}
	box.replaceChildren(panel);
	panel.scrollTop = panel.scrollHeight;
	acts().append(btn('Limpar', () => { speech.clear(); draw(); }, 'ui-btn ghost sm'));
	setMsg(`${plural(list.length, 'fala', 'falas')} nesta sessão.`);
}
const acts = () => $('.hw-acts');

// ---------------------------------------------------------------- Jakk (#548): banco, tickets e loja
const itemName = id => DB.getItemInfo?.(id)?.identifiedDisplayName || `Item #${id}`;
function numBox(value, max) {
	const box = el('span', 'ui-num'), minus = el('button', '', '−'), input = el('input'), plus = el('button', '', '+');
	input.type = 'number'; input.min = 1; input.max = Math.max(1, max); input.value = Math.max(1, Math.min(value, max));
	const clamp = v => { input.value = Math.max(1, Math.min(max, Math.round(+v) || 1)); };
	minus.addEventListener('click', () => clamp(+input.value - 1));
	plus.addEventListener('click', () => clamp(+input.value + 1));
	input.addEventListener('change', () => clamp(input.value));
	box.append(minus, input, plus);
	return { box, get: () => +input.value };
}
async function jakkDo(line) {
	if (busy) return;
	busy = true;
	msgErr = '';
	try {
		const text = await (line === 'jakk' ? read(line) : request(line));
		if (text.startsWith('{')) jakk = JSON.parse(text);
	} catch (error) { msgErr = friendly(error); } finally { busy = false; if (win.__active && tab === 'jakk') draw(); }
}
function drawJakk(actsBox) {
	const box = $('.hw-jakk');
	if (!jakk) {
		if (msgErr && !busy) { box.replaceChildren(el('div', 'ui-empty wait', msgErr)); actsBox.append(btn('Tentar de novo', () => { msgErr = ''; jakkDo('jakk'); }, 'ui-btn')); setMsg(''); return; }
		box.replaceChildren(el('div', 'ui-empty wait', 'Carregando...'));
		if (!busy) jakkDo('jakk');
		return;
	}
	const j = jakk, head = el('div', 'ui-card jk-head'), img = el('img'), txt = el('div');
	portrait('hw_jakk.bmp').then(url => { img.src = url || ''; img.hidden = !url; });
	txt.append(el('b', '', 'Jakk, o Halloween Exchanger'), el('p', 'ui-muted', 'Doces ou travessuras! Os fantasmas da Blair largam Halloween Coins por toda a Halloween Town. Meus preços são em moedas, não em zeny.'));
	head.append(img, txt);
	const stat = (a, b) => { const s = el('div', 'ui-stat'); s.append(el('span', '', a), el('b', '', b)); return s; };
	// banco
	const bank = card('Banco de moedas'), big = el('div', 'jk-big');
	big.append(stat('Na mochila', fmt(j.carry)), stat('No banco', fmt(j.bank)));
	bank.append(big);
	const r1 = el('div', 'jk-row'), save = btn('Guardar tudo', () => jakkDo('guardar'), 'ui-btn');
	save.disabled = busy || j.carry < 1;
	save.title = 'As moedas da mochila vão para o banco (o banco não tem limite; uma pilha na mochila vai até 30.000).';
	r1.append(save);
	const can = Math.min(j.bank, j.room), take = numBox(Math.min(can, 1000), can), takeBtn = btn('Sacar', () => jakkDo(`sacar ${take.get()}`), 'ui-btn');
	takeBtn.disabled = busy || can < 1;
	r1.append(el('span', 'grow'), take.box, takeBtn);
	bank.append(r1, el('p', 'ui-muted', can < 1 ? (j.bank ? 'A mochila já tem 30.000 moedas.' : 'O banco está vazio.') : `Dá para sacar até ${fmt(can)}.`));
	// tickets
	const tk = card('Halloween Tickets → Cash Points'), big2 = el('div', 'jk-big'), maxCp = Math.floor(j.tickets / 3);
	big2.append(stat('Tickets', fmt(j.tickets)), stat('Seus Cash Points', fmt(j.cash)));
	tk.append(big2);
	const r2 = el('div', 'jk-row'), cp = numBox(maxCp, maxCp), swap = btn('Trocar', () => jakkDo(`trocar ${cp.get()}`), 'ui-btn pri');
	swap.disabled = busy || maxCp < 1;
	r2.append(el('span', 'ui-muted', '3 tickets = 1 CP'), el('span', 'grow'), cp.box, swap);
	tk.append(r2, el('p', 'ui-muted', maxCp < 1 ? 'Precisa de pelo menos 3. A Blair larga tickets quando cai.' : `Dá para trocar até ${fmt(maxCp)} Cash Points.`));
	// loja: compra direto aqui (a janela de loja do jogo não tinha tooltip, limitava a 9 linhas e anunciava "Point Shop List")
	const shop = card('Loja do Jakk', `${j.shop.length} prêmios · ${fmt(j.bank + j.carry)} moedas`), grid = el('div', 'jk-shop');
	for (const [id, cost] of j.shop) {
		const row = el('div', 'slot jk-item'), info = el('div', 'jk-info'), item = { ITID: id, IsIdentified: 1 };
		row.append(ItemSlot.create(item, { count: 0, note: () => `Preço: ${fmt(cost)} Halloween Coins` }));
		// nome em cima, preço embaixo (pedido do usuário)
		info.append(el('span', 'nm', itemName(id)), el('b', '', `${fmt(cost)} moedas`));
		const most = Math.max(0, Math.min(1000, Math.floor((j.bank + j.carry) / cost))), qty = numBox(1, Math.max(1, most));
		const buy = btn('Comprar', () => jakkDo(`comprar ${id} ${qty.get()}`), 'ui-btn sm pri');
		buy.disabled = busy || most < 1;
		buy.title = most < 1 ? `Faltam ${fmt(cost - j.bank - j.carry)} moedas` : `Até ${fmt(most)} com as suas moedas`;
		row.append(info, qty.box, buy);
		// tooltip do item na linha toda, não só no ícone
		ItemTooltip.attach(info, () => item, { note: () => `Preço: ${fmt(cost)} Halloween Coins` });
		grid.append(row);
	}
	shop.append(grid, el('p', 'ui-muted', 'Paga do banco de moedas; as moedas da mochila entram no banco antes da compra.'));
	shop.classList.add('jk-shopcard');
	const cols = el('div', 'jk');
	cols.append(bank, tk, shop);
	box.replaceChildren(head, cols);
	head.style.marginBottom = 'var(--ui-gap)';
	setMsg(msgErr || '', msgErr ? 'bad' : '');
	actsBox.append(btn('Atualizar', () => jakkDo('jakk'), 'ui-btn ghost'));
}

function drawFim(actsBox) {
	const box = $('.hw-fim'), r = result;
	if (!r) { box.replaceChildren(); return; }
	const top = el('div', 'fim'), grade = el('div', 'grade'), right = el('div'), score = el('div', 'score');
	grade.append(el('span', `g ${r.grade}`, r.grade), el('small', '', 'Nota da noite'));
	const stat = (a, b) => { const s = el('div', 'ui-stat'); s.append(el('span', '', a), el('b', '', b)); score.append(s); };
	stat('Tempo', clock(r.secs)); stat('Quedas', String(r.deaths)); stat('Crianças', `${r.kids}/6`); stat('Tigelas', `${r.bowls}/8`);
	right.append(score, el('p', 'ui-muted rules', 'S: sem quedas e até 35 min · A: até 2 quedas e 50 min · B: até 70 min'));
	if (r.server) right.append(el('div', 'ui-note ok rec', `Novo recorde do servidor na ${LUAS[r.tier]?.name}!`));
	else if (r.mine) right.append(el('div', 'ui-note ok rec', r.prev ? `Novo recorde pessoal (antes ${clock(r.prev)}).` : 'Seu primeiro recorde pessoal.'));
	top.append(grade, right);
	const got = card('Você recebeu'), loot = el('div', 'loot');
	const item = (id, n) => { const s = el('div', 'slot'), info = el('div'); s.append(ItemSlot.create({ ITID: id, IsIdentified: 1 }, { count: 0 })); info.append(el('b', '', fmt(n)), el('span', '', '')); s.append(info); loot.append(s); return info.lastChild; };
	const plain = (ic, n, label) => { const s = el('div', 'slot'), info = el('div'); s.append(el('span', 'ic', ic)); info.append(el('b', '', n), el('span', '', label)); s.append(info); loot.append(s); };
	const names = [[6658, r.coins, 'Halloween Coin'], [7941, r.tickets, 'Halloween Ticket'], [22669, r.boxes, 'Halloween Box'], [59920, r.eggs, 'Halloween Spooky Pack']];
	for (const [id, n, label] of names) if (n > 0) item(id, n).textContent = label;
	if (!r.coins && !r.tickets && !r.boxes && !r.eggs) got.append(el('p', 'ui-muted', 'Os itens da noite (moedas, tickets, caixas, Spooky Packs) vão só para o líder do grupo.'));
	plain('Z', fmt(r.zeny), 'Zeny');
	plain('✦', short(r.bexp), 'Base EXP');
	plain('✧', short(r.jexp), 'Job EXP');
	got.append(loot);
	got.style.marginTop = 'var(--ui-gap)';
	box.replaceChildren(top, got);
	setMsg('Halloween Tickets viram Cash Points com o Jakk em Niflheim (3 = 1 CP).');
	actsBox.append(btn('Diário', () => openTab('diario'), 'ui-btn ghost'), btn(isOwner() || !state ? 'Voltar para Niflheim (todos)' : 'Voltar para Niflheim', voltar, 'ui-btn pri'));
}
function short(n) {
	n = Number(n) || 0;
	if (n >= 1e9) return `${(n / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} bi`;
	if (n >= 1e6) return `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
	return fmt(n);
}

// ---------------------------------------------------------------- ações
async function refresh() {
	if (busy) return;
	busy = true;
	try {
		entrada = JSON.parse(await read('entrada'));
		msgErr = '';
		if (entrada.run) moon = entrada.run;
		else if (!moon) moon = [3, 2, 1].find(t => (t === 1 || entrada.re) && entrada.lv >= LUAS[t].min) || 1;
	} catch (error) { msgErr = friendly(error); } finally { busy = false; draw(); }
}
/** O servidor antigo (antes de reiniciar o app) não conhece "casper" nem a volta de longe: diz o que fazer. */
function friendly(error) {
	const text = String(error?.message || error);
	if (/Pedido desconhecido|Chegue perto do Casper em Niflheim para voar\.$/.test(text))
		return 'O servidor ainda está na versão anterior (feche e abra o app depois da noite). Por enquanto: @warp niflheim 185 188';
	if (lost(error)) return 'O servidor não respondeu (talvez por causa da troca de mapa). Clique em Tentar de novo.';
	return text;
}
async function voar() {
	if (busy) return;
	busy = true;
	msgErr = '';
	setMsg('Voando...');
	try {
		await request(`voar ${moon}`);
		win.close();
	} catch (error) { msgErr = friendly(error); } finally { busy = false; if (win.__active) draw(); }
}
async function irCasper() {
	if (busy) return;
	busy = true;
	msgErr = '';
	setMsg('Indo até o Casper...');
	try {
		await request('casper');
		entrada = null;   // a janela lê de novo depois da troca de mapa (icon.onAppend)
	} catch (error) { msgErr = friendly(error); } finally { busy = false; if (win.__active) draw(); }
}
async function voltar() {
	try { await request('voltar'); result = null; if (win.__active && tab === 'fim') win.close(); } catch (error) { setMsg(error.message, 'bad'); }
}

// ---------------------------------------------------------------- componente
win.setTransport = fn => { ask = fn; };
win.open = function (t) {
	keepOpen = true;
	if (t) tab = t;
	else if (hereMap() === MAP && state) tab = 'roteiro';
	if (!this.__active) this.append(); else draw();
	if (tab === 'noite') refresh();
};
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.serverEvent = function (text) {
	const line = String(text || '').trim(), sp = line.indexOf(' '), cmd = sp < 0 ? line : line.slice(0, sp), rest = sp < 0 ? '' : line.slice(sp + 1);
	if (cmd === 's') { const s = parseState(rest); if (s) onState(s); return; }
	if (cmd === 'abrir') { entrada = null; this.open('noite'); return; }
	if (cmd === 'jakk') { jakk = null; msgErr = ''; this.open('jakk'); return; }
	if (cmd === 'fala') { const [key, ...extra] = rest.split(' '); say(key, extra.join(' ')); if (win.__active && tab === 'diario') draw(); return; }
	if (cmd === 'doce') {
		const kind = +rest.split(' ')[0], who = rest.split(' ').slice(1).join(' ');
		speech.say({ ...PESSOAS.narra, text: (DOCES[kind] || DOCES[0])(who), where: 'tigela de doces', secs: 5 });
		return;
	}
	if (cmd === 'resultado') {
		const f = rest.split(' ');
		result = { tier: +f[0], secs: +f[1], deaths: +f[2], kids: +f[3], bowls: +f[4], grade: f[5], server: f[6] === '1', mine: f[7] === '1', prev: +f[8],
			coins: +f[9], tickets: +f[10], boxes: +f[11], eggs: +f[12], zeny: +f[13], bexp: +f[14], jexp: +f[15] };
		this.open('fim');
		return;
	}
	if (cmd === 'fim') { endNight(); if (win.__active && tab === 'fim') win.close(); }
};
win.init = function () {
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.hw-title');
	// tamanho escolhido pela pega do canto (CSS resize): lembrado; clique duplo no título volta ao padrão
	const frame = $('#HalloweenWindow');
	if (prefs.w) frame.style.width = `${prefs.w}px`;
	if (prefs.h) frame.style.height = `${prefs.h}px`;
	let sizing = false;
	frame.addEventListener('pointerdown', () => { sizing = true; });
	addEventListener('pointerup', () => {
		if (!sizing) return;
		sizing = false;
		const w = Math.round(frame.offsetWidth), h = Math.round(frame.offsetHeight);
		if (w !== prefs.w || h !== prefs.h) { prefs.w = w; prefs.h = h; prefs.save?.(); }
	});
	$('.hw-title').addEventListener('dblclick', () => { frame.style.width = ''; frame.style.height = ''; prefs.w = 0; prefs.h = 0; prefs.save?.(); });
	root().querySelectorAll('.hw-tabs button').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; msgErr = ''; if (tab === 'jakk') jakk = null; draw(); if (tab === 'noite' && !entrada) refresh(); }));
	$('.hw-close').addEventListener('click', () => this.close());
	$('.hw-help').addEventListener('click', () => { $('.hw-helpbox').hidden = false; });
	$('.hw-help-done').addEventListener('click', () => { $('.hw-helpbox').hidden = true; });
	speech.on(() => { if (win.__active && tab === 'diario') draw(); });
};
win.onAppend = draw;
win.onRemove = function () { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const help = $('.hw-helpbox');
	if (help && !help.hidden) help.hidden = true; else this.close();
	return false;
};
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
/** A HUD é remontada a cada mapa: o rastreador some fora do hw_town e a janela que estava aberta volta. */
icon.onAppend = function () {
	// troca de mapa: os dados da janela são relidos depois que o personagem entra no mapa
	readyAt = Date.now() + 2500;
	entrada = null;
	jakk = null;
	msgErr = '';
	if (keepOpen && !win.__active) win.append();
	else if (win.__active) draw();
	if (hereMap() !== MAP) { tracker.hide(); setMarks('hwev', []); }
	else if (state && Date.now() - stateAt < 5000) { tracker.show(trackerModel(state)); marks(state); }
};

export const halloweenIcon = UIManager.addComponent(icon);
export const halloweenTracker = tracker;
const hotkey = Hotkeys.register({
	id: 'halloween.open', label: 'Abrir a Halloween Town', module: 'Halloween Town', group: 'caca', icon: halloweenIcon,
	legacy: { prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});
void hotkey;
export default UIManager.addComponent(win);
