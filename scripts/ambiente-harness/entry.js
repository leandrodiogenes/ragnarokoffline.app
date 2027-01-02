// T.mapa('prt_fild08', x, y) abre um mapa com o personagem ali; T.anda(x, y); T.monstros(n) cerca de monstros. T.grupo = o estado de mentira do servidor.
import Thread from 'Core/Thread.js';
import Client from 'Core/Client.js';
import Session from 'Engine/SessionStorage.js';
import Renderer from 'Renderer/Renderer.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import EntityManager from 'Renderer/EntityManager.js';
import Entity from 'Renderer/Entity/Entity.js';
import Camera from 'Renderer/Camera.js';
import Altitude from 'Renderer/Map/Altitude.js';
import Mouse from 'Controls/MouseEventHandler.js';
import MapControl from 'Controls/MapControl.js';
import UIManager from 'UI/UIManager.js';
import GraphicsSettings from 'Preferences/Graphics.js';
import DB from 'DB/DBManager.js';
import Ambiente from 'Renderer/Ambiente/Ambiente.js';

const T = { espera: ms => new Promise(r => setTimeout(r, ms)), Renderer, MapRenderer, EntityManager, Session, Camera, Altitude, GraphicsSettings, UIManager, Mouse, DB, Ambiente };
globalThis.T = T;
await new Promise(ok => { Thread.hook('THREAD_READY', ok); Thread.init(); });
Renderer.init();
await new Promise(ok => { Client.onFilesLoaded = ok; Client.init([]); setTimeout(ok, 1500); });
await new Promise(ok => { DB.onReady = ok; try { DB.init(); } catch (e) { console.warn('DB', e); ok(); } setTimeout(ok, 15000); });
MapControl.init();
Session.Playing = true;
Session.AID = 1; Session.GID = 1;
Session.setServerTime(1000000);   // sem o relógio do servidor, quem anda pula direto para o destino

function pessoa() {
	const e = new Entity();
	e.set({ GID: 1, objecttype: Entity.TYPE_PC, job: 4054, sex: 1, head: 3, headpalette: 1, bodypalette: 0, speed: 150, PosDir: [0, 0, 0], name: 'Dearlord', hp: 90, maxhp: 100 });
	return e;
}
T.mapa = (nome, x, y) => new Promise(ok => {
	MapRenderer.onLoad = () => {
		const e = Session.Entity;
		e.position[0] = x; e.position[1] = y; e.position[2] = Altitude.getCellHeight(x, y);
		EntityManager.add(e);
		Camera.setTarget(e); Camera.init();
		ok(nome);
	};
	Session.Entity = pessoa();
	MapRenderer.currentMap = '';
	MapRenderer.setMap(`${nome}.gat`);
});
T.anda = (x, y) => { const e = Session.Entity; e.position[0] = x; e.position[1] = y; e.position[2] = Altitude.getCellHeight(x, y); };
T.caminha = (x, y) => { const e = Session.Entity; e.walkTo(Math.round(e.position[0]), Math.round(e.position[1]), x, y); };
let gid = 1000;
/** n monstros em volta, como se acabassem de chegar. */
T.monstros = (n, jobs = [1002, 1031, 1113, 1063, 1012, 1049, 1052, 1007, 1008, 1010]) => {
	const p = Session.Entity.position, feitos = [];
	for (let i = 0; i < n; i++) {
		const e = new Entity(), a = i * 2.4, r = 2 + Math.sqrt(i) * 1.5, x = Math.round(p[0] + Math.cos(a) * r), y = Math.round(p[1] + Math.sin(a) * r);
		e.set({ GID: ++gid, objecttype: Entity.TYPE_MOB, job: jobs[i % jobs.length], speed: 200, PosDir: [x, y, i % 8], name: `m${i}`, hp: 100, maxhp: 100 });
		EntityManager.add(e);
		feitos.push(e);
	}
	return feitos;
};
T.prontos = () => { let n = 0, t = 0; EntityManager.forEach(e => { if (e.objecttype === Entity.TYPE_MOB) { t++; if (e.files.body.spr) n++; } }); return [n, t]; };

// ---- interface: o Escape de mentira diz que estamos no mapa; o grupo responde daqui
T.membros = [[1, 'Dearlord', 4054, 250, 60, 9000, 10000, 700, 1000, 'prt_fild08', 1, 0, 0, '', null, 1, 0, 1000000, 210, 600, 3000, 9000, 0, 0, 0, 0, 1, '', 0, 200],
	[2, 'Emperor', 4239, 250, 60, 8200, 10000, 500, 1000, 'prt_fild08', 0, 0, 0, 'atacando', null, 1, 0, 500000, 190, 600, 3000, 9000, 0, 0, 0, 0, 2, '', 0, 200],
	[3, 'TiffaCura', 4063, 240, 55, 7600, 9000, 900, 1000, 'prt_fild08', 0, 0, 0, 'curando', null, 1, 0, 300000, 90, 600, 3000, 9000, 0, 0, 0, 0, 3, '', 0, 200],
	[4, 'Feiticeira', 4060, 235, 50, 5000, 8000, 1500, 2000, 'gef_dun02', 0, 0, 1, 'atacando', null, 1, 0, 300000, 90, 600, 3000, 9000, 3, 0, 0, 0, 4, '', 0, 200]];
T.caca = T.membros.map(m => [m[0], 1, 3600, 5e9, 1e9, 1000, 1, 250000, [[909, 50, 0], [969, 1, 0]]]);
T.log = [];
T.tique = () => { for (const c of T.caca) { c[2] += 5; c[3] += 3e7; c[5] += 3; c[7] += 900; c[8][0][1] += 2; } };
T.servidor = async (cmd, linha) => {
	T.log.push(`${cmd} ${linha}`);
	await T.espera(40);
	if (T.mudo) throw new Error('sem resposta');
	if (linha === 'caca') { T.tique(); return `ok|${JSON.stringify(T.caca)}`; }
	if (linha.startsWith('estado')) return `ok|${JSON.stringify({ me: 1, g: T.membros, mm: [], ms: [], mr: [], o: {} })}`;
	return 'ok|';
};
T.ui = async () => {
	const nativo = UIManager.components.Escape;
	if (nativo) { nativo.__active = true; nativo._host ||= document.createElement('div'); } else UIManager.components.Escape = { name: 'Escape', __active: true, _host: document.createElement('div') };
	await import('UI/Components/UiTheme/UiTheme.js');
	const { default: Grupo } = await import('UI/Components/GrupoWidget/GrupoWidget.js');
	const { default: Descanso, descansoIcon } = await import('UI/Components/Descanso/Descanso.js');
	const { default: Resumo } = await import('UI/Components/Descanso/DescansoResumo.js');
	const { install } = await import('Plugins/Ragnarok/HotkeyHub.mjs');
	install({});
	Grupo.setTransport((c, l) => T.servidor(c, l));
	const { default: janela, ambienteIcon } = await import('UI/Components/Ambiente/AmbienteWindow.js');
	for (const c of [descansoIcon, Resumo, janela, ambienteIcon]) c.prepare();
	descansoIcon.append(); ambienteIcon.append();
	T.janela = janela;
	Object.assign(T, { Descanso, Resumo, Grupo, icone: descansoIcon, r: () => document.querySelector('#Descanso')?.shadowRoot });
	return true;
};
document.title = 'pronto';
/** Recomeça num mapa com um clima: T.cena('prt_fild08', 170, 340, { clima: 'chuva' }). Espera o tempo pedido. */
T.cena = async (mapa, x, y, op = {}, ms = 1500, bichos = 8) => {
	Object.assign(Ambiente.O, { perfil: 'max', ...Ambiente.PERFIS.max, clima: 'sol', luz: 'dia', vento: 'calmo', ...op });
	await Promise.race([T.mapa(mapa, x, y), T.espera(12000)]);
	if (bichos) T.monstros(bichos);
	await T.espera(ms);
	return { ...Ambiente.agora(), gl: Renderer.getContext().getError(), erros: globalThis.__erros.slice(0, 3) };
};
/** Carrega o client inteiro (MapEngine e todas as janelas) e põe os dois botões na HUD: pega import quebrado, tecla repetida e a tecla de verdade. */
T.inteiro = async () => {
	await import('Engine/MapEngine.js');
	await T.ui();
	const { default: Dock } = await import('UI/Components/HudButtonDock/HudButtonDock.js');
	const { ambienteIcon } = await import('UI/Components/Ambiente/AmbienteWindow.js');
	Dock.register({ icon: T.icone, label: 'Modo descanso', rank: 30 });
	Dock.register({ icon: ambienteIcon, label: 'Ambiente', rank: 31 });
	const hk = globalThis.__hotkeys, pausa = { code: 'Pause', alt: false, ctrl: false, shift: false }, r = { tecla: hk.get('descanso.entrar')?.key?.(), donos: hk.usedBy(pausa, {}).map(e => e.id) };
	const aperta = async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Pause', code: 'Pause', bubbles: true, cancelable: true, composed: true })); await T.espera(900); return T.Descanso.ligado(); };
	r.entrou = await aperta(); r.saiu = !(await aperta());
	r.erros = globalThis.__erros.slice(0, 5);
	return r;
};
/** Marca um quadrado no chão em volta do personagem, como as áreas de perigo fazem: a grama precisa deitar. */
T.marca = async (on = true) => { const { show } = await import('UI/Components/MapaMonstros/AreasNoChao.js'), p = Session.Entity.position; show(on ? [{ x: Math.round(p[0]) + 7, y: Math.round(p[1]) - 2, rx: 5, ry: 5, color: '#ff5040', label: 'Perigo', strong: true }] : []); };
