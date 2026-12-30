import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import Session from 'Engine/SessionStorage.js';
import Renderer from 'Renderer/Renderer.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import UIManager from 'UI/UIManager.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import ClientData from 'Plugins/Ragnarok/ClientData.mjs';
import Hotkeys, { install } from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { installHotkeyCapture } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import { installEscapeRouter } from 'Plugins/Ragnarok/EscapeRouter.mjs';
import win, { viagemIcon } from 'UI/Components/ViagemWindow/ViagemWindow.js';
import Pill from 'UI/Components/ViagemWindow/ViagemPilula.js';
import V from 'UI/Components/ViagemWindow/Viagem.js';
import Roda from 'UI/Components/ViagemWindow/ViagemRoda.js';

const M = window.MAPAS, TOWN = new Set(['arpg_hub', 'moc_para01', 'prontera', 'hw_town', 'geffen_in']);
Client.loadFile = (path, ok, bad) => { const m = /map\/(.*)\.bmp$/.exec(path)?.[1]; if (M[m]?.img) ok(M[m].img); else bad?.(); };
DB.getMapName = (map, other) => M[map.replace('.rsw', '')]?.name || other;
Renderer.width = window.innerWidth; Renderer.height = window.innerHeight;
Session.AID = 2000000; Session.GID = 150000;
Session.Entity = { position: [214, 96, 0], GID: 150000 };
MapRenderer.currentMap = 'abyss_04.gat';

// ---------------------------------------------------------------- servidor de mentira: as mesmas regras do viagem.cpp
const rows = { get viagem() { return JSON.parse(localStorage.getItem('teste_cdata') || '{}'); }, set viagem(v) { localStorage.setItem('teste_cdata', JSON.stringify(v)); } };
let trail = [];
const wild = m => !!M[m] && !TOWN.has(m), cur = () => MapRenderer.currentMap.replace('.gat', ''), wait = ms => new Promise(ok => setTimeout(ok, ms));
window.PEDIDOS = []; window.BOT = 1; window.LIGOU = 0; window.FALHAR = 0;
function warp(map, x, y) {
	const [ox, oy] = Session.Entity.position;
	if (map !== cur()) trail = [{ map: cur(), x: ox, y: oy, at: Date.now(), bot: window.BOT }, ...trail.filter(t => t.map !== cur())].slice(0, 30);
	setTimeout(() => {   // a troca de mapa desmonta tudo e monta de novo
		UIManager.removeComponents?.();
		MapRenderer.currentMap = `${map}.gat`;
		Session.Entity.position = [x || 77, y || 88, 0];
		document.querySelector('#onde').textContent = `${map} ${Session.Entity.position.slice(0, 2)}`;
		Pill.append(); viagemIcon.append();
	}, 40);
}
window.warp = warp;
async function server(name, line) {
	const [verb, ...a] = line.split(' ');
	window.PEDIDOS.push(`${name} ${line}`);
	await wait(30);
	if (window.FALHAR > 0) { window.FALHAR--; throw Error('Sem resposta do servidor.'); }
	if (name === 'cdata') {
		const d = rows.viagem;
		if (a[0] !== 'viagem') return 'ok|{}';
		if (verb === 'set') for (let i = 1; i < a.length; i += 2) { if (a[i + 1].length > 200 || !/^[a-zA-Z0-9._\-:/%~!*(),#@]+$/.test(a[i + 1])) return 'err|valor'; d[a[i]] = a[i + 1]; }
		if (verb === 'del') for (const k of a.slice(1)) delete d[k];
		rows.viagem = d;
		return verb === 'get' ? `ok|${JSON.stringify(d)}` : 'ok|1';
	}
	if (name === 'atlasui') return `ok|${JSON.stringify({ titles: [['ch1zero1', 'XP 260+', ''], ['abyss_04', 'Farm dinheiro', '']], favs: [['ch1zero1', 0, 2, 0, []], ['ra_san05', 0, 1, 0, []], ['arpg_hub', 0, 5, 0, []], ['sumiu', 0, 1, 1, []]], groups: [], recent: [] })}`;
	const secs = t => Math.round((Date.now() - t.at) / 1000), farm = trail.find(t => wild(t.map)), [x, y] = Session.Entity.position;
	if (verb === 'estado') {
		const maps = new Set([...(a[0] || '').split(',').filter(Boolean), ...trail.map(t => t.map), cur(), 'prontera']);
		return `ok|${JSON.stringify({ m: [cur(), x, y, +wild(cur())], l: farm ? [farm.map, farm.x, farm.y, secs(farm), farm.bot] : null, t: trail.map(t => [t.map, t.x, t.y, secs(t), +wild(t.map)]), s: ['prontera', 156, 191],
			g: [[1, 'Farm', '#e0a33a'], [2, 'Upar', '#3cb5a0'], [4, 'NPCs', '#9a7be0'], [5, 'Custom', '#5aa0e0']], d: [...maps].map(m => (M[m] ? [m, M[m].w, M[m].h, +wild(m), 1] : [m, 0, 0, 0, 0])) })}`;
	}
	if (verb === 'perto') return `ok|${a[1]}|${a[2]}`;
	if (verb === 'ir' || verb === 'volta') {
		let [map, px, py, last] = [a[0], +a[1], +a[2], a[3] === '1'], head = '', tail = '';
		if (verb === 'volta') {
			if (wild(cur())) { head = 'casa|'; tail = '|0'; if (map === '-') [map, px, py] = ['prontera', 156, 191]; } else {
				if (!farm) return 'err|Ainda não há lugar para voltar: saia de um mapa com monstros primeiro.';
				[map, px, py, last] = [farm.map, farm.x, farm.y, false]; head = 'farm|'; tail = `|${farm.bot}`;
			}
		}
		if (!M[map]) return 'err|Esse mapa não existe neste servidor ou não aceita teleporte.';
		const t = last && trail.find(o => o.map === map);
		if (t) [px, py] = [t.x, t.y];
		warp(map, px, py);
		return `ok|${head}${map}|${px}|${py}${tail}`;
	}
	return 'err|Pedido desconhecido.';
}
install({ frontmost: () => (win.__active ? 'ViagemWindow' : null) });
installHotkeyCapture();
window.addEventListener('keydown', e => {   // o papel do EscapeRouter
	if (e.key !== 'Escape') return;
	const layer = (globalThis.__escapeLayers || []).find(l => l.isOpen());
	if (layer) { layer.close(); e.stopImmediatePropagation(); }
}, true);
win.setTransport(server);
ClientData.setTransport(server);
UiTheme.apply?.();
const esc = Hotkeys.list().filter(h => /^viagem\./.test(h.id)).length;
// o hub só age no mapa: finge o menu Esc montado
const real = UIManager.getComponent.bind(UIManager);
const FAKE = { Escape: { __active: true }, BotWindow: { ligar() { window.LIGOU++; } } };
UIManager.getComponent = name => FAKE[name] || real(name);
win.prepare(); viagemIcon.prepare(); Pill.prepare();
document.querySelector('#onde').textContent = 'abyss_04 214,96';
Pill.append(); viagemIcon.append();
ClientData.enterMap();
window.H = { win, V, Roda, Pill, Hotkeys, ClientData, UIManager, Session, MapRenderer, UiTheme, rows, esc, trail: () => trail, warp };
