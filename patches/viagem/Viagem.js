/**
 * Viagem (épico 102): os dados e as ações, sem tela. Prévia aprovada: ro-source/docs/viagem/preview.html. Servidor: midgard/viagem.hpp.
 *
 * - Pontos e casa são da conta: @cdata, espaço `viagem` (`h` = casa, `p.<id>` = mapa~x~y~modo~grupo~ordem~tecla~nome). O localStorage é a cópia local.
 * - Onde você está, o farm da volta e os últimos lugares vêm do servidor (`@viagui estado`), pedidos a cada troca de mapa.
 * - Cada ponto é um registro do HotkeyHub (`viagem.p.<id>`), com a tecla guardada no próprio ponto.
 *
 *   import Viagem from 'UI/Components/ViagemWindow/Viagem.js';    // sem import: globalThis.__viagem
 *   Viagem.pts; Viagem.go(ponto); Viagem.back(); Viagem.saveHere(); Viagem.onChange(fn)
 */
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import DB from 'DB/DBManager.js';
import UIManager from 'UI/UIManager.js';
import ClientData from 'Plugins/Ragnarok/ClientData.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { normalizeHotkey } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import loadRetry from 'UI/Components/UiTheme/LoadRetry.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';

export const MAX_NAME = 40, MAX_PTS = 100, NEAR = 4;
const MAX_VALUE = 200;   // teto de um valor no @cdata
const NO_GROUP = { id: 0, n: 'Sem grupo', c: '#8d93a3' };   // tema: dado, como as cores dos grupos do Atlas
const pref = Preferences.get('Viagem', { data: {}, close: true, bot: true, pill: true }, 1.0);
const listeners = new Set(), registered = new Set();
let ask = null, loading = null, again = false, relight = null, busy = false;

const V = {
	pts: [], home: '', farm: null, trail: [], save: null, groups: [], dims: new Map(), map: '', ready: false, failed: '',
	pref, NO_GROUP,
};
const savePref = () => { try { pref.save(); } catch { /* armazenamento cheio */ } };
const emit = () => listeners.forEach(fn => { try { fn(); } catch (error) { console.error('[Viagem]', error); } });
V.onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
V.savePref = () => { savePref(); emit(); };

/** Aviso no alto da janela; com ela fechada, no topo da tela. */
V.say = (text, kind = 'ok', act = null) => {
	const win = UIManager.getComponent('ViagemWindow');
	if (win?.__active) UiTheme.winToast(win, text, kind, 0, act);
	else NotifyCenter.aviso({ icon: '⌖', title: 'Viagem', text });
};

// ---------------------------------------------------------------- mapas
export const curMap = () => String(MapRenderer.currentMap || '').replace(/\.gat$/i, '');
const NAMED = { arpg_hub: 'Hub' };   // mapa sem nome na tabela do jogo
export const mapTitle = map => DB.getMapName(`${map}.rsw`, '') || NAMED[map] || map;
export const cell = (x, y) => `${x}, ${y}`;
export function ago(s) {
	return s < 60 ? 'agora há pouco' : s < 3600 ? `há ${Math.floor(s / 60)} min` : s < 86400 ? `há ${Math.floor(s / 3600)} h` : s < 172800 ? 'ontem' : `há ${Math.floor(s / 86400)} dias`;
}
/** Onde você está agora: { map, x, y }. */
V.here = () => { const p = Session.Entity?.position || [0, 0]; return { map: curMap(), x: Math.round(p[0]), y: Math.round(p[1]) }; };
/** O mapa tem monstros (e não é cidade)? */
V.wild = map => !!V.dims.get(map)?.wild;
/** O nome que você deu a um lugar: o do ponto nesse mapa, o título do Atlas ou o nome do jogo. */
V.nameOf = map => V.pts.find(p => p.map === map)?.name || WorldData.title(map) || mapTitle(map);
V.groupOf = p => V.groups.find(g => g.id === p.g) || NO_GROUP;
/** A célula em que o ponto cai agora, ou null (ainda sem célula). "Onde parei": a última em que você esteve nesse mapa. */
V.cellOf = p => {
	const last = p.last && V.trail.find(t => t.map === p.map);
	return last ? [last.x, last.y] : p.x > 0 && p.y > 0 ? [p.x, p.y] : null;
};
V.isHere = p => { const h = V.here(), c = V.cellOf(p); return p.map === h.map && !!c && Math.hypot(c[0] - h.x, c[1] - h.y) < NEAR; };
V.homePt = () => V.pts.find(p => p.id === V.home) || null;
/** A casa como destino: o ponto escolhido ou, sem ele, o ponto de save. */
V.homeAt = () => {
	const p = V.homePt();
	if (p) { const c = V.cellOf(p); return { map: p.map, x: c?.[0] || 0, y: c?.[1] || 0, name: p.name, home: true }; }
	return V.save && { ...V.save, name: 'Ponto de save', home: true };
};
/** Para onde a ida e volta leva agora, ou null. */
V.backTo = () => (V.wild(curMap()) ? V.homeAt() : V.farm && { ...V.farm, name: V.nameOf(V.farm.map) });

// ---------------------------------------------------------------- pontos: gravar no localStorage e na conta
const enc = text => ClientData.pack(text).replace(/~/g, '%7E');
const keyText = k => (k ? `${k.alt ? 'a' : ''}${k.ctrl ? 'c' : ''}${k.shift ? 's' : ''}-${k.code}` : '-');
function keyOf(text) {
	const m = /^([acs]*)-([A-Za-z0-9]+)$/.exec(text);
	return m ? normalizeHotkey({ code: m[2], alt: m[1].includes('a'), ctrl: m[1].includes('c'), shift: m[1].includes('s') }) : null;
}
function pack(p, ord) {
	const head = [p.map, p.x, p.y, p.last ? 1 : 0, p.g, ord, keyText(p.key), ''].join('~');
	let name = [...p.name];
	while (head.length + enc(name.join('')).length > MAX_VALUE) name.pop();   // acento e símbolo ocupam 6 letras
	return head + enc(name.join(''));
}
function unpack(id, text) {
	const [map, x, y, last, g, ord, key, ...name] = String(text).split('~');
	if (!/^[a-z0-9_-]{1,15}$/.test(map || '')) return null;
	return { id, map, x: +x || 0, y: +y || 0, last: last === '1', g: +g || 0, ord: +ord || 0, key: keyOf(key || ''), name: ClientData.unpack(name.join('~')) || mapTitle(map) };
}
function readBack(data) {
	V.pts = Object.entries(data).filter(([k]) => /^p\.[a-z0-9]+$/.test(k)).map(([k, v]) => unpack(k.slice(2), v)).filter(Boolean)
		.sort((a, b) => a.ord - b.ord || (a.id < b.id ? -1 : 1));
	V.home = data.h || '';
	syncKeys();
}
/** Alguma coisa nos pontos mudou: grava aqui, na conta e avisa as telas. */
V.commit = () => {
	const data = {};
	V.pts.forEach((p, i) => { data[`p.${p.id}`] = pack(p, i); });
	if (V.homePt()) data.h = V.home;
	pref.data = data;
	savePref();
	ClientData.touch('viagem');
	syncKeys();
	emit();
};
ClientData.bind('viagem', {
	owner: () => Number(Session.AID) || 0,
	read: () => ({ ...pref.data }),
	apply(data) {
		pref.data = { ...data };
		savePref();
		readBack(pref.data);
		emit();
		if (V.pts.some(p => !V.dims.has(p.map))) V.load();
	},
});

/** Um registro no HotkeyHub por ponto; a tecla mora no ponto. */
function syncKeys() {
	const live = new Set(V.pts.map(p => p.id));
	for (const id of registered) if (!live.has(id)) { registered.delete(id); Hotkeys.unregister(`viagem.p.${id}`); }
	for (const { id } of V.pts) {
		if (registered.has(id)) continue;
		registered.add(id);
		const me = () => V.pts.find(p => p.id === id);
		Hotkeys.register({
			id: `viagem.p.${id}`, replace: true, label: () => `Ir para ${me()?.name || 'o ponto'}`, module: 'Viagem', group: 'midgard',
			store: { get: () => me()?.key || null, set: key => { const p = me(); if (p) { p.key = normalizeHotkey(key); V.commit(); } } },
			run: () => { const p = me(); if (!p) return false; V.go(p); return true; },
		});
	}
}
V.keyOf = id => Hotkeys.get(`viagem.p.${id}`);

const newId = () => { let id; do id = Date.now().toString(36).slice(-6) + Math.floor(Math.random() * 1296).toString(36).padStart(2, '0'); while (V.pts.some(p => p.id === id)); return id; };
/** Cria um ponto no fim da lista (sem gravar: chame commit). A primeira cidade gravada vira a casa. */
V.add = ({ map, x = 0, y = 0, name = '', g = 0, last = false, key = null }) => {
	const p = { id: newId(), map, x, y, name: ([...(name || WorldData.title(map) || mapTitle(map))].slice(0, MAX_NAME)).join(''), g, last, key: null, ord: V.pts.length };
	V.pts.push(p);
	if (!V.homePt() && !V.wild(map)) V.home = p.id;
	p.key = normalizeHotkey(key);
	return p;
};
V.remove = p => {
	const i = V.pts.indexOf(p);
	if (i < 0) return;
	V.pts.splice(i, 1);
	V.commit();
	V.say(`${p.name} removido.`, 'ok', { label: 'Desfazer', run: () => { V.pts.splice(Math.min(i, V.pts.length), 0, p); V.commit(); } });
};
V.full = () => { if (V.pts.length < MAX_PTS) return false; V.say(`Limite de ${MAX_PTS} pontos.`, 'warn'); return true; };
/** Grava a célula em que você está. Devolve o ponto novo, ou null (já gravado, instância). */
V.saveHere = () => {
	const h = V.here(), old = V.pts.find(V.isHere);
	if (!h.map || h.map.includes('@') || V.dims.get(h.map)?.ok === false) { V.say('Dentro de uma instância não dá para gravar: não há como voltar para ela.', 'warn'); return null; }
	if (old) { V.say(`Este lugar já está gravado: ${old.name}.`, 'warn'); return null; }
	if (V.full()) return null;
	const wanted = V.wild(h.map) ? /farm/i : /npc|cidade/i, p = V.add({ ...h, g: V.groups.find(g => wanted.test(g.n))?.id || 0 });
	V.commit();
	return p;
};

// ---------------------------------------------------------------- servidor
export async function request(line, timeout = 8000) {
	if (!ask) throw Error('Ponte com o servidor indisponível.');
	const text = String(await ask('viagui', line, timeout));
	if (text.startsWith('ok|')) return text.slice(3);
	throw Error(text.replace(/^err\|/, '') || 'Sem resposta do servidor.');
}
V.setTransport = fn => { ask = fn; };
async function read() {
	const need = [...new Set(V.pts.map(p => p.map))].filter(m => !V.dims.has(m)).slice(0, 150);
	const d = JSON.parse(await request(`estado ${need.join(',')}`.trim())), spot = ([map, x, y]) => ({ map, x, y });
	for (const [map, w, h, wild, ok] of d.d) V.dims.set(map, { w, h, wild: !!wild, ok: !!ok });
	V.farm = d.l ? { ...spot(d.l), secs: d.l[3], bot: !!d.l[4], at: Date.now() } : null;
	V.trail = d.t.map(t => ({ ...spot(t), secs: t[3], wild: !!t[4], at: Date.now() }));
	V.save = d.s[0] ? spot(d.s) : null;
	V.groups = d.g.map(([id, n, c]) => ({ id, n, c }));
	V.map = d.m[0];
	V.ready = true;
	V.failed = '';
}
/** Lê onde você está, o farm e o rastro. Dois pedidos juntos viram um e meio: o segundo espera o primeiro. */
V.load = () => {
	if (loading) { again = true; return loading; }
	loading = loadRetry(read, { onFail: error => { V.failed = error.message; } }).finally(() => {
		loading = null;
		emit();
		if (again) { again = false; V.load(); }
	});
	return loading;
};
/** A cada mapa montado (inclusive asa no mesmo mapa, que não muda nada aqui). */
V.entered = () => {
	const map = curMap();
	if (V.ready && V.map === map && !relight) return;
	V.map = map;
	V.load().then(() => {
		const r = relight;
		relight = null;
		if (r && r.map === curMap() && Date.now() < r.until && pref.bot) UIManager.getComponent('BotWindow')?.ligar?.();
	});
};
export const secsOf = o => o.secs + Math.round((Date.now() - o.at) / 1000);

async function travel(line) {
	if (busy) return null;
	busy = true;
	try {
		const answer = await request(line);
		const win = UIManager.getComponent('ViagemWindow');
		if (win?.__active && pref.close) win.close();
		return answer.split('|');
	} catch (error) { V.say(error.message, 'bad'); return null; } finally { busy = false; }
}
V.goCell = (map, x, y, last = false) => travel(`ir ${map} ${x} ${y} ${last ? 1 : 0}`);
V.go = p => V.goCell(p.map, p.x, p.y, p.last);
/** Ida e volta: quem decide é o servidor, pelo mapa em que você está de verdade. */
V.back = async () => {
	const p = V.homePt(), r = await travel(p ? `volta ${p.map} ${p.x} ${p.y} ${p.last ? 1 : 0}` : 'volta - 0 0 0');
	if (r?.[0] === 'farm' && r[4] === '1' && pref.bot) relight = { map: r[1], until: Date.now() + 60000 };
};

readBack(pref.data || {});
globalThis.__viagem = V;
export default V;
