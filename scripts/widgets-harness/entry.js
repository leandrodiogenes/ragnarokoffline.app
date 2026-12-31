import Configs from 'Core/Configs.js';
import PACKETVER from 'Network/PacketVerManager.js';
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import Mouse from 'Controls/MouseEventHandler.js';
import Session from 'Engine/SessionStorage.js';
import Renderer from 'Renderer/Renderer.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import UIManager from 'UI/UIManager.js';
import UIScale from 'UI/UIScale.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WindowPlace from 'UI/WindowPlace.js';
import WidgetSize from 'UI/WidgetSize.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import Posicoes from 'UI/Components/PosicoesWindow/PosicoesWindow.js';
import Loot from 'UI/Components/LootCounter/LootCounter.js';
import * as FiltroMod from 'UI/Components/LootFiltro/LootFiltro.js';
import Resumo from 'UI/Components/ResumoCaca/ResumoCaca.js';
import { dpsStrip, dpsIcon } from 'UI/Components/DpsWindow/DpsWindow.js';
import Grupo, { configura } from 'UI/Components/GrupoWidget/GrupoWidget.js';
import Config from 'UI/Components/GrupoWidget/GrupoBarraConfig.js';
import Pilula from 'UI/Components/ViagemWindow/ViagemPilula.js';
import { cacadasTracker, cacadasMvpTracker, cacadasArena, cacadasAbates } from 'UI/Components/CacadasWindow/CacadasWindow.js';
import { abData } from 'UI/Components/CacadasWindow/CacadasAbates.js';
import { guiaClasseWidget } from 'UI/Components/GuiaClasse/GuiaClasse.js';
import { guiaQuestsWidget } from 'UI/Components/GuiaQuestsWindow/GuiaQuestsWindow.js';
import { dungeonTrack, dungeonLuta, dungeonIcon } from 'UI/Components/DungeonWindow/DungeonWindow.js';
import { halloweenTracker, halloweenIcon } from 'UI/Components/HalloweenWindow/HalloweenWindow.js';
import Alvo from 'UI/Components/AlvoWidget/AlvoWidget.js';
import StatusIcons from 'UI/Components/StatusIcons/StatusIcons.js';
import BuffBar from 'UI/Components/StatusIcons/BuffBar.js';
import StatusTable from 'DB/Status/StatusInfo.js';
import HudButtonDock from 'UI/Components/HudButtonDock/HudButtonDock.js';
import BasicInfo from 'UI/Components/BasicInfo/BasicInfoV5/BasicInfoV5.js';
import ShortCut from 'UI/Components/ShortCut/ShortCut.js';
import HotBar from 'UI/Components/ShortCut/HotBar.js';
import ICONES from './icones.json';

Configs.set?.('packetver', 20221005);
PACKETVER.value = 20221005;
const Filtro = FiltroMod.default, espera = ms => new Promise(ok => setTimeout(ok, ms)), ids = Object.keys(ICONES).map(Number);
const info = DB.getItemInfo.bind(DB);
DB.getItemInfo = id => (ICONES[id] ? { slotCount: 0, identifiedDisplayName: `Item ${id}`, unidentifiedDisplayName: `Item ${id}`, identifiedResourceName: `x${id}`, unidentifiedResourceName: `x${id}` } : info(id));
Client.loadFile = (nome, ok, nao) => { const id = /item\/x(\d+)\.bmp$/.exec(nome)?.[1]; if (ICONES[id]) ok?.(ICONES[id]); else nao?.('sem arquivo'); return null; };
Session.AID = 2000000; Session.GID = 150001;
Session.Entity = { job: 4302, _job: 4302, clevel: 260, sex: 1, weight: 100, max_weight: 9999, GID: 150001, position: [100, 100, 0] };
MapRenderer.currentMap = 'bl_depth2.gat';
const tela = () => { Renderer.width = Mouse.screen.width = innerWidth; Renderer.height = Mouse.screen.height = innerHeight; };
tela();
addEventListener('resize', () => { tela(); UIManager.fixResizeOverflow(innerWidth, innerHeight); });

// ---------------------------------------------------------------- dados de mentira
const look = (sexo, cab) => [sexo, cab, 0, 0, 0, 0, 0, 0, 0, 0, 0, ''];
const pessoa = (cid, nome, job, nv, hp, sp, l) => [cid, nome, job, nv, 60, hp, hp * 1.2, sp, sp, 'bl_depth2', 0, 0, 0, 'atacando Scorpion', l, 0, 0, 5e6, 112, 600, 1800, 10000, 0, 0, 3600, 0, cid + 7e6, '', 120, 200];
const g = [pessoa(150001, 'Dearlord', 4257, 275, 159000, 11000, look(1, 5)), pessoa(150010, 'TiffaCura', 4256, 259, 233000, 25000, look(0, 12)), pessoa(150008, 'Emperor', 4302, 266, 116000, 11000, look(1, 8)), pessoa(150009, 'Astra', 4255, 250, 90000, 30000, look(0, 3))];
const servidor = async (cmd, linha) => {
	await espera(10);
	if (cmd === 'grupoui') return 'ok|' + JSON.stringify({ me: 150001, v: 0, g, c: [], f: [], o: {}, mr: [], mm: [], ms: [], cm: {} });
	if (cmd === 'lootui') return linha.startsWith('get') ? 'ok|' + JSON.stringify({ s: Date.now() / 1000 - 3600, now: Date.now() / 1000, z: 125000, it: ids.map((id, i) => [id, (i * 37) % 900 + 1, 1002, 0, i, 100 + i, 0]), p: ids.slice(0, 2), g: [[ids[1], 500]], h: [] }) : 'ok|1';
	if (cmd === 'botui') return linha.startsWith('res-get') ? 'ok|' + JSON.stringify({ t: 5400, x: 9e9, j: 4e9, k: 1830, d: 2, it: ids.slice(0, 14).map((id, i) => [id, 40 + i, 0, 1002, 0, 500]), cs: [], mb: [[1002, 900]], zs: 5e6 }) : 'ok|';
	return 'err|página de teste';
};
const W = { BasicInfo, ShortCut, GrupoWidget: Grupo, ResumoCaca: Resumo, LootCounter: Loot, LootFiltro: Filtro, DpsStrip: dpsStrip, AlvoWidget: Alvo, StatusIcons, ViagemPilula: Pilula, CacadasTracker: cacadasTracker, CacadasMvpTracker: cacadasMvpTracker,
	CacadasAbates: cacadasAbates, CacadasArena: cacadasArena, GuiaClasseWidget: guiaClasseWidget, GuiaQuestsWidget: guiaQuestsWidget, DungeonTrack: dungeonTrack, DungeonLuta: dungeonLuta, HalloweenTracker: halloweenTracker };
const real = UIManager.getComponent.bind(UIManager);
UIManager.getComponent = n => { try { return real(n); } catch { return null; } };
UiTheme.apply?.();
for (const c of [Loot, Filtro, Resumo, Grupo]) c.setTransport?.(servidor);
abData.maps.set('bl_depth2', { m: 'bl_depth2', n: 1000, f: 640, meta: 100, rod: 1, c: 1, z: 0, t: [[1002, 80, 0, 0], [1113, 100, 0, 0], [1031, 35, 0, 0]], e: 0, em: 0, b: null, bs: [1086], ch: 0 });
const modelo = { head: 'Página de teste', time: '12:30', goal: 'Derrube os cinco guardiões', sub: 'Eles nascem nos cantos do mapa.', progress: { value: 2, max: 5 }, buttons: [{ text: 'Sair', click() {} }] };
const luta = { k: 'luta', id: 0, d: 1, st: 2, s: 0, e: 0, lim: 900, x: [3, 5], hp: 640, hp2: -1, esc: 0, piso: 0, ch: 0, mk: [], v: 5, g: g.map(m => [m[1], 88, 0, 0]), av: null, ca: 0, pz: 0, co: 0 };
const T = window.T = { W, UIScale, UIManager, WindowPlace, WidgetSize, PopupMenu, Posicoes, UiTheme, Config, configura, Mouse, Renderer, BuffBar, HudButtonDock, espera, erros: [] };
addEventListener('error', e => T.erros.push(`${e.message} ${String(e.error?.stack).split('\n').slice(1, 5).join(' <')}`));
const tenta = (nome, fn) => { try { return fn(); } catch (e) { T.erros.push(`${nome}: ${e.message}`); console.error(nome, e); } };
/** Põe na página os widgets de `nomes` (todos, se vazio), com conteúdo. */
T.monta = async (...nomes) => {
	for (const [n, c] of Object.entries(W)) {
		if (nomes.length && !nomes.includes(n)) { if (c.__active) tenta(n, () => c.remove()); continue; }
		tenta(n, () => { c.prepare(); if (!c.__active) c.append(); });
	}
	const tem = n => W[n].__active;
	if (tem('LootCounter')) tenta('loot', () => { if (!Loot.getRoot().querySelector('.lb')) Loot.toggleOpen(); });
	if (tem('LootFiltro')) tenta('filtro', () => FiltroMod.toggleOpen(true));
	if (tem('ResumoCaca')) tenta('resumo', () => { if (Resumo.getRoot().querySelector('#ResumoCaca').hidden) Resumo.toggleOpen(); Resumo.serverEvent(JSON.stringify({ on: 1, s: 'atacando', tg: 1002, t: 5400, x: 9e9, j: 4e9, k: 1830, d: 2, z: 5e6, dv: 3e6, rev: 2 })); });
	for (const n of ['DungeonTrack', 'HalloweenTracker']) if (tem(n)) tenta(n, () => W[n].show({ ...modelo, head: n }));
	if (tem('AlvoWidget')) tenta('alvo', () => Alvo.serverEvent('5 1002 120 1 5 3 640000 1000000 Poring'));
	
	if (tem('CacadasMvpTracker')) W.CacadasMvpTracker._host.style.display = '';
	for (const n of ['GuiaQuestsWidget', 'GuiaClasseWidget']) if (tem(n)) { const b = W[n].getRoot().querySelector(`#${n}`); if (b.hidden) { b.style.setProperty('display', 'block', 'important'); if (!b.childElementCount) b.innerHTML = '<div style="padding:20px 60px;background:var(--ui-bg);color:var(--ui-tx)">Quadro de teste</div>'; } }
	await espera(250);
};
Posicoes.prepare(); Config.prepare();
// estes testes são do tamanho dos widgets: barra de atalhos destravada e buffs na lateral (o resto é do hotbar-harness)
T.solta = () => HotBar.configura({ trava: false }, { lugar: 'lado' });

// ---------------------------------------------------------------- mouse de mentira (os eventos que o jogo escuta)
const alvoEm = (x, y) => { let n = document.elementFromPoint(x, y); while (n?.shadowRoot) { const d = n.shadowRoot.elementFromPoint(x, y); if (!d || d === n) break; n = d; } return n; };
const manda = (n, tipo, x, y, mais = {}) => { Mouse.screen.x = x; Mouse.screen.y = y; const C = tipo.startsWith('pointer') ? PointerEvent : MouseEvent; const e = new C(tipo, { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerId: 1, ...mais }); if (!mais.button) Object.defineProperty(e, 'which', { value: 1 }); return n.dispatchEvent(e); };
const quadro = () => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
T.arrasta = async (n, x0, y0, x1, y1) => {
	manda(n, 'pointerdown', x0, y0); manda(n, 'mousedown', x0, y0);
	await quadro();
	for (let i = 1; i <= 6; i++) { const x = x0 + (x1 - x0) * i / 6, y = y0 + (y1 - y0) * i / 6; const m = alvoEm(x, y) || document.body; manda(m, 'pointermove', x, y); manda(m, 'mousemove', x, y); await quadro(); }
	const f = alvoEm(x1, y1) || document.body;   // o de agora: um widget que se redesenha tira da página o elemento do começo
	manda(f, 'pointerup', x1, y1); manda(f, 'mouseup', x1, y1);
	await espera(60);
};
T.direito = (x, y) => manda(alvoEm(x, y), 'contextmenu', x, y, { button: 2 });
T.alvoEm = alvoEm;
T.pega = { BasicInfo: '.topbar', ShortCut: '#ShortCut', LootCounter: '.lb .t', LootFiltro: '.lf-bar .t', ResumoCaca: '.hd', DpsStrip: '.v', GrupoWidget: '.gn-z', ViagemPilula: '.go', CacadasTracker: '.ct-title', CacadasMvpTracker: '.mt-title', CacadasAbates: '.ab-title', CacadasArena: '.aw-title',
	GuiaClasseWidget: '.wg-h .t', GuiaQuestsWidget: '#GuiaQuestsWidget', DungeonTrack: '.hd .h', DungeonLuta: '.lt', HalloweenTracker: '.hd .h' };
const ret = c => { const r = c._host.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
T.ret = n => ret(W[n]);

/** Tudo que o tamanho não pode quebrar. Devolve as falhas. */
T.testa = async (...quais) => {
	const falhas = [], ck = (nome, ok, extra) => { if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); };
	let n = 0;
	const W0 = innerWidth, H0 = innerHeight, perto = (a, b, d = 1.6) => Math.abs(a - b) <= d;
	for (const [nome, c] of Object.entries(W).filter(([k]) => !quais.length || quais.includes(k))) {
		await T.monta(nome);
		if (nome === 'ShortCut' || nome === 'StatusIcons') { await T.monta('ShortCut', 'StatusIcons'); T.solta(); }
		WidgetSize.set(nome, 100);
		await espera(30);
		if (nome === 'AlvoWidget' || nome === 'StatusIcons') {   // lugar fixo
			const a = nome === 'AlvoWidget' ? ret(c) : c.getRoot().querySelector('.bb-seat').getBoundingClientRect();
			for (const p of [50, 150, 200]) {
				WidgetSize.set(nome, p);
				const b = nome === 'AlvoWidget' ? ret(c) : c.getRoot().querySelector('.bb-seat').getBoundingClientRect();
				n++;
				if (nome === 'AlvoWidget') ck(`${nome} ${p}% centro e topo parados`, perto((a.l + a.r) / 2, (b.l + b.r) / 2) && perto(a.t, b.t) && perto(b.w, a.w * p / 100), [a, b]);
				else ck(`${nome} ${p}% preso à direita`, perto(a.right, b.right) && perto(b.width, a.width * p / 100), [a, b]);
			}
			WidgetSize.set(nome, 100);
			continue;
		}
		const pega = () => { const q = c.getRoot().querySelector(T.pega[nome]).getBoundingClientRect(); const y = q.top + q.height / 2;
			for (let x = q.left + 4; x < q.right; x += 6) { const n = alvoEm(x, y); if (c.getRoot().contains(n) && !n.closest('button, .gc-sk, canvas, .ls, .resize, .close, .icon')) return [x, y]; }   // um ponto que arrasta
			return [q.left + 20, y]; };
		const leva = async (x, y) => { const r = ret(c), [px, py] = pega(); await T.arrasta(alvoEm(px, py), px, py, px + x - r.l, py + y - r.t); };
		const lugares = { 'canto de baixo à direita': [W0 - ret(c).w, H0 - ret(c).h], 'direita a 60': [W0 - ret(c).w - 60, 180], 'esquerda e topo': [40, 60] };
		for (const [onde, [x, y]] of Object.entries(lugares)) {
			await leva(x, y);
			ck(`${nome}: arrasta até ${onde}`, perto(ret(c).l, Math.max(0, x), 11) && (perto(ret(c).t, y, 11) || c === Loot || c === Filtro), [ret(c), x, y]);   // nesses dois a grade vira para o outro lado da barra
			const a = ret(c), dir = (a.l + a.r) / 2 > W0 / 2, corner = c.placeCorner === 'tr';
			for (const p of [150, 70, 100]) {
				WidgetSize.set(nome, p);
				await espera(20);
				const b = ret(c);
				n++;
				ck(`${nome} ${onde} ${p}%: preso à borda`, corner ? perto(a.r, b.r) || b.l < 1 : dir ? perto(a.r, b.r) : perto(a.l, b.l), [a, b]);
				ck(`${nome} ${onde} ${p}%: largura`, nome === 'GrupoWidget' || perto(b.w, a.w * p / 100, 2), [a.w, b.w]);
				ck(`${nome} ${onde} ${p}%: dentro da tela`, corner || (b.l >= -1 && b.r <= W0 + 1 && b.t >= -1 && (b.b <= H0 + 1 || b.h > H0)), b);
			}
			ck(`${nome} ${onde}: volta ao mesmo lugar`, perto(ret(c).l, a.l) && perto(ret(c).t, a.t), [a, ret(c)]);
		}
		// arrastar e remontar ampliado: segue o mouse e volta ao mesmo lugar no teleporte
		WidgetSize.set(nome, 130);
		await espera(20);
		const antes = ret(c), [px, py] = pega();
		await T.arrasta(alvoEm(px, py), px, py, px + 90, py + 70);
		const dep = ret(c);
		n++;
		ck(`${nome} 130%: segue o mouse`, perto(dep.l, antes.l + 90, 11) && perto(dep.t, antes.t + 70, 11), [antes, dep]);
		await espera(450);
		c.remove(); await T.monta(nome);
		ck(`${nome} 130%: teleporte não anda`, perto(ret(c).l, dep.l) && perto(ret(c).t, dep.t) && perto(ret(c).w, dep.w, 3), [dep, ret(c)]);
		WidgetSize.set(nome, 100);
	}
	T.casos = n;
	return [...falhas, ...T.erros];
};
/** Virar de lado e redimensionar ampliado, trocar de tela, posição fixa, menu, lista e o fator dos mods. */
T.testa2 = async () => {
	const falhas = [], ck = (nome, ok, extra) => { if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); }, perto = (a, b, d = 1.6) => Math.abs(a - b) <= d;
	let n = 0;
	const W0 = innerWidth, H0 = innerHeight, el = (c, s) => c.getRoot().querySelector(s), meio = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
	const poe = (c, x, y) => { c._host.style.left = `${x}px`; c._host.style.top = `${y}px`; c._host.offsetWidth; WindowPlace.dragStop(c, true, W0, H0); return espera(30); };
	for (const p of [100, 150]) {
		// a barra segue o mouse quando a grade vira, na ida e na volta
		for (const [c, sel, nome] of [[Loot, '.lb .m', 'LootCounter'], [Filtro, '.lf-bar .t', 'LootFiltro']]) {
			await T.monta(nome); WidgetSize.set(nome, p); await espera(30);
			for (const [y0, dy] of [[150, H0 - 400], [H0 - 300, 400 - H0]]) {
				await poe(c, 900, y0);
				const [x, y] = meio(el(c, sel));
				await T.arrasta(alvoEm(x, y), x, y, x + 40, y + dy);
				const [a, b] = meio(el(c, sel));
				n++; ck(`${nome} ${p}%: a barra fica sob o mouse ao virar (${dy > 0 ? 'desce' : 'sobe'})`, perto(a, x + 40, 3) && perto(b, y + dy, 3), [[x + 40, y + dy], [a, b]]);
			}
			// bordas: 3 colunas a mais, a outra borda parada
			await poe(c, 900, 300); await espera(450);
			for (const lado of ['r', 'l']) {
				const a = ret(c), [x, y] = meio(el(c, `[data-rz="${lado}"]`)), k = p / 100, d = 3 * 40 * k, quer = a.w + (lado === 'r' ? d : -d);   // direita: 3 colunas a mais; esquerda: 3 a menos
				await T.arrasta(alvoEm(x, y), x, y, x + d, y);
				const b = ret(c);
				n++; ck(`${nome} ${p}%: puxar a borda ${lado}`, perto(b.w, quer, 3) && (lado === 'r' ? perto(b.l, a.l) : perto(b.r, a.r)), [a, b, d]);
			}
			WidgetSize.set(nome, 100);
		}
		// Resumo da Caça: o canto puxado acompanha o mouse e a borda direita fica parada
		await T.monta('ResumoCaca'); WidgetSize.set('ResumoCaca', p); await espera(30);
		const res = el(Resumo, '#ResumoCaca');
		if (!res.classList.contains('full')) el(Resumo, '[data-size="full"]')?.click();
		await espera(80); await poe(Resumo, 900, 120); await espera(30);
		const rz = el(Resumo, '.rz');
		if (rz) {
			const a = ret(Resumo), [x, y] = meio(rz);
			await T.arrasta(alvoEm(x, y), x, y, x - 90, y + 60);
			const b = ret(Resumo);
			n++; ck(`ResumoCaca ${p}%: puxar o canto`, perto(b.w, a.w + 90, 3) && perto(b.r, a.r) && perto(b.h, a.h + 60, 3), [a, b]);
		} else ck('ResumoCaca sem pega', false, res.className);
		WidgetSize.set('ResumoCaca', 100);
	}
	// cada tela com o seu tamanho; quem não foi mexido fica igual
	await T.monta('LootCounter', 'DungeonTrack', 'AlvoWidget', 'DpsStrip');
	const larg = () => ['LootCounter', 'DungeonTrack', 'AlvoWidget', 'DpsStrip'].map(x => Math.round(ret(W[x]).w)), base = larg();
	WidgetSize.set('LootCounter', 150); WidgetSize.set('DungeonTrack', 120);
	const grande = larg(), vai = (w, h) => { for (const [k, v] of [['innerWidth', w], ['innerHeight', h]]) Object.defineProperty(window, k, { value: v, configurable: true, writable: true }); tela(); UIManager.fixResizeOverflow(w, h); };
	vai(1902, 991);
	n++; ck('tela nova começa com a última escolha', larg().join() === grande.join(), [grande, larg()]);
	WidgetSize.set('LootCounter', 80); WidgetSize.set('DungeonTrack', 100); WidgetSize.set('AlvoWidget', 70);
	const pequena = larg();
	vai(W0, H0); n++; ck('a tela grande volta com os tamanhos dela', larg().join() === grande.join(), [grande, larg()]);
	vai(1902, 991); n++; ck('a pequena também', larg().join() === pequena.join(), [pequena, larg()]);
	vai(W0, H0);
	// posição fixa: cresce no lugar, preso à referência mais próxima, e vale em todas
	WindowPlace.set({ on: false });
	await poe(Loot, W0 - ret(Loot).w - 30, 300);
	const f0 = ret(Loot); WidgetSize.set('LootCounter', 120); const f1 = ret(Loot);
	n++; ck('posição fixa: preso à direita', perto(f0.r, f1.r) && f1.w !== f0.w, [f0, f1]);
	WindowPlace.set({ on: true });
	WidgetSize.resetAll();
	n++; ck('todos a 100% volta ao tamanho de fábrica', larg().join() === base.join(), [base, larg()]);
	// o fator de um mod multiplica e não apaga a escolha
	WidgetSize.set('DpsStrip', 150); UIScale.set('DpsStrip', 2);
	n++; ck('mod: os dois se multiplicam', perto(ret(dpsStrip).w, base[3] * 3, 3), ret(dpsStrip)); UIScale.set('DpsStrip', 1);
	ck('mod de volta a 1: fica a escolha', perto(ret(dpsStrip).w, base[3] * 1.5, 3) && WidgetSize.get('DpsStrip') === 150, ret(dpsStrip));
	WidgetSize.set('DpsStrip', 100);
	// menu do botão direito: muda na hora, não fecha e não muda de tamanho nem de lugar
	const menu = () => document.getElementById('PopupMenuHost')?.shadowRoot.querySelector('.cm');
	for (const [nome, sel] of [['LootCounter', '.lb .t'], ['LootCounter', '.gw'], ['DpsStrip', '.v'], ['DungeonTrack', '.goal']]) {
		const [x, y] = meio(el(W[nome], sel));
		T.direito(x, y);
		const m = menu(), r = m?.getBoundingClientRect();
		n++;
		if (!m?.querySelector('.st')) { ck(`menu do ${nome} ${sel}`, false, m?.textContent); continue; }
		for (let i = 0; i < 6; i++) m.querySelector('.up').click();
		const q = menu()?.getBoundingClientRect();
		ck(`menu do ${nome} ${sel}: + seis vezes = 130%`, WidgetSize.get(nome) === 130 && m.querySelector('output').textContent === '130%', WidgetSize.get(nome));
		ck(`menu do ${nome} ${sel}: parado`, q && r.left === q.left && r.top === q.top && r.width === q.width && r.height === q.height, [r, q]);
		m.querySelector('.bk').click();
		ck(`menu do ${nome} ${sel}: ↺`, WidgetSize.get(nome) === 100 && m.querySelector('.bk').disabled, WidgetSize.get(nome));
		PopupMenu.close();
	}
	// barra do Grupo: o tamanho é o da configuração dela
	await T.monta('GrupoWidget');
	configura({ zoom: 160 });
	n++; ck('Grupo: a lista mostra o tamanho que já estava escolhido', WidgetSize.get('GrupoWidget') === 160, WidgetSize.get('GrupoWidget'));
	WidgetSize.set('GrupoWidget', 120);
	ck('Grupo: muda pela lista', W.GrupoWidget.placeSize.get().zoom === 120 && UIScale.of(Grupo) === 1, W.GrupoWidget.placeSize.get());
	configura({ d: 'classico' }); ck('Grupo clássico: desligado com o motivo', !!WidgetSize.off('GrupoWidget'), ''); configura({ d: 'e', zoom: 100 });
	// janela: mesma altura e lugar das linhas ao mudar
	Posicoes.open(); await espera(50);
	const linhas = () => JSON.stringify([...Posicoes.getRoot().querySelectorAll('.pw-sz')].map(x => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.width]; })), l0 = linhas();
	const row = Posicoes.getRoot().querySelector('[data-w="LootFiltro"]');
	row.querySelector('[data-s="1"]').click();
	n++; ck('janela: + muda e as linhas não andam', WidgetSize.get('LootFiltro') === 105 && row.querySelector('input').value === '105' && l0 === linhas(), WidgetSize.get('LootFiltro'));
	const i = row.querySelector('input'); i.value = '999'; i.dispatchEvent(new Event('change', { bubbles: true }));
	ck('janela: digitar passa pelo limite', WidgetSize.get('LootFiltro') === 200 && i.value === '200', i.value);
	Posicoes.getRoot().querySelector('.pw-size-all').click();
	ck('janela: Todos a 100%', WidgetSize.get('LootFiltro') === 100 && i.value === '100', i.value);
	Posicoes.close();
	T.casos2 = n;
	return [...falhas, ...T.erros];
};
/** Barra de buffs e botão Atalhos (#1757): nenhum ícone atrás dele, em nenhum tamanho, canto ou modo. */
const NA_HUD = [dpsIcon, halloweenIcon, dungeonIcon];
T.buffs = async (n = 40) => {
	const art = StatusTable[22917].icon, ids = Object.keys(StatusTable).map(Number).filter(i => StatusTable[i]?.icon && (i < 22900 || i > 22917)).slice(0, n);
	for (const i of ids) StatusTable[i].icon = art;
	await T.monta('StatusIcons', 'DpsStrip', 'ShortCut'); T.solta(); await espera(60);
	for (const i of NA_HUD) { i.prepare(); HudButtonDock.register({ icon: i, label: i.name.replace('Icon', '') }); if (!i.__active) i.append(); }
	for (const i of ids) StatusIcons.update(i, 1, 9e5, 9e5);
	await espera(500);
	return ids;
};
T.testa3 = async () => {
	const falhas = [], ck = (nome, ok, extra) => { if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); };
	let n = 0;
	const ids = await T.buffs(), root = StatusIcons.getRoot(), dock = HudButtonDock, caixas = () => [...root.querySelectorAll('.state,.bb-seat')].map(x => x.getBoundingClientRect());
	const cruza = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top, hud = () => [...document.querySelectorAll('#AtalhosIcon, #DpsIcon, #HalloweenIcon, #DungeonIcon, #MenuEscIcon')].filter(h => h.style.display !== 'none').map(h => h.getBoundingClientRect());
	ck('ícones na tela', root.querySelectorAll('.state').length > 35, root.querySelectorAll('.state').length);
	const confere = nome => {
		const c = caixas(), h = hud(), bate = c.filter(a => h.some(b => cruza(a, b)));
		n++; ck(`${nome}: nada atrás da HUD`, h.length && !bate.length, [h, bate.slice(0, 3)]);
		ck(`${nome}: um em cada lugar`, new Set(c.map(a => `${Math.round(a.left)},${Math.round(a.top)}`)).size === c.length, c.length);
		ck(`${nome}: dentro da tela`, c.every(a => a.left >= 0 && a.bottom <= innerHeight + 1), c.filter(a => a.left < 0 || a.bottom > innerHeight + 1).slice(0, 3));
	};
	for (const p of [100, 140, 200, 70]) {
		WidgetSize.set('StatusIcons', p);
		for (const m of [[15, 17], [15, 300], [60, 17]]) { dock.update({ mode: 'full', corner: 'bottom-right', anchorX: m[0], anchorY: m[1] }); confere(`${p}% margem ${m}`); }
		dock.update({ mode: 'open', anchorX: 15, anchorY: 17, columns: 2, rows: 2 }); ck('sempre aberta: os quatro e o Menu na tela', hud().length === 5, hud().length); confere(`${p}% sempre aberta`);
		dock.update({ mode: 'full', corner: 'bottom-left' }); confere(`${p}% outro canto`);
		ck(`${p}% outro canto: a altura toda`, StatusIcons.floor === 0, StatusIcons.floor);
	}
	// tirar um efeito e pôr outro respeita o mesmo limite
	WidgetSize.set('StatusIcons', 140); dock.update({ mode: 'full', corner: 'bottom-right', anchorX: 15, anchorY: 17 });
	StatusIcons.update(ids[3], 0, 0); StatusIcons.update(ids[3], 1, 9e5, 9e5); await espera(100); confere('tirar e pôr');
	T.casos3 = n;
	return [...falhas, ...T.erros];
};
/** O tema de cada widget (#1775): cinco escolhas em todos, com as janelas nos quatro temas, o menu do botão direito, a lista e o que fica guardado. */
const abreSub = e => (typeof e?.submenu === 'function' ? e.submenu() : e?.submenu);   // submenu em função (#1788)
T.testa4 = async () => {
	const falhas = [], ck = (nome, ok, extra) => { n++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); };
	let n = 0;
	const quatro = Object.entries(UiTheme.THEMES), tk = (h, t) => getComputedStyle(h).getPropertyValue(t).trim(), amostra = {};
	for (const nome of Object.keys(W)) WidgetSize.setTheme(nome, null);
	await T.monta();
	const sonda = document.createElement('div'); document.body.append(sonda);
	const TK = ['--ui-bg', '--ui-tx', '--ui-win-line', '--ui-r-md', '--ui-title-font'];
	for (const [k, [theme, skin]] of quatro) { UiTheme.set({ theme, skin }); amostra[k] = TK.map(t => tk(document.documentElement, t)).join('|'); }
	ck('os quatro temas são diferentes', new Set(Object.values(amostra)).size === 4, amostra);
	const le = nome => TK.map(t => tk(W[nome]._host, t)).join('|');
	for (const [app, [theme, skin]] of quatro) {
		UiTheme.set({ theme, skin });
		for (const nome of Object.keys(W)) {
			WidgetSize.setTheme(nome, 'app');
			ck(`${nome} igual às janelas (${app})`, le(nome) === amostra[app], [le(nome), amostra[app]]);
			for (const [k] of quatro) { WidgetSize.setTheme(nome, k); ck(`${nome} em ${k}, janelas em ${app}`, le(nome) === amostra[k] && WidgetSize.theme(nome) === k, [le(nome), amostra[k]]); }
			const h = W[nome]._host.getAttribute('data-classic');
			if (h) ck(`${nome}: pele clássica no tema dele`, h === 'light', h);
		}
		ck(`as janelas não mudam (${app})`, TK.map(t => tk(document.documentElement, t)).join('|') === amostra[app]);
	}
	// destaque: cada família tem o seu, também dentro do widget
	UiTheme.set({ theme: 'light', skin: 'ouro' }); UiTheme.set({ accent: 'theme' }); UiTheme.set({ skin: 'padrao' }); UiTheme.set({ accent: 'purple' });
	WidgetSize.setTheme('LootCounter', 'marfim'); const m = tk(W.LootCounter._host, '--acc-l'); WidgetSize.setTheme('LootCounter', 'light');
	ck('destaque por família', m === '' && tk(W.LootCounter._host, '--acc-l') === tk(document.documentElement, '--acc-l'), [m, tk(W.LootCounter._host, '--acc-l')]);
	UiTheme.set({ accent: 'theme' });
	// de nascença: a barra de atalhos é escura, da família das janelas
	WidgetSize.setTheme('ShortCut', null);
	for (const [skin, k] of [['padrao', 'dark'], ['ouro', 'obsidiana']]) { UiTheme.set({ theme: 'light', skin }); ck(`barra de nascença (${skin})`, le('ShortCut') === amostra[k] && WidgetSize.theme('ShortCut') === k, [le('ShortCut'), WidgetSize.theme('ShortCut')]); }
	// menu do botão direito: o item Tema aparece, marca o de agora e muda
	for (const nome of Object.keys(W)) {
		WidgetSize.setTheme(nome, 'obsidiana');
		const e = WidgetSize.entries(nome).find(x => x.label === 'Tema');
		ck(`${nome}: menu`, abreSub(e).length === 5 && abreSub(e).filter(x => x.checked).map(x => x.label).join() === 'Obsidiana', abreSub(e));
		abreSub(e)[4].action(); ck(`${nome}: o menu muda`, le(nome) === amostra.marfim, le(nome));
	}
	// teleporte, e a lista de Janelas na tela
	for (const c of Object.values(W)) c.remove();
	await T.monta();
	for (const nome of Object.keys(W)) ck(`${nome} depois do teleporte`, le(nome) === amostra.marfim, le(nome));
	const semTela = Object.keys(WidgetSize.WIDGETS).filter(x => !W[x]); for (const x of semTela) WidgetSize.setTheme(x, 'marfim');   // os que esta página não monta também estão na lista
	Posicoes.open(); await espera(60);
	const sel = [...Posicoes.getRoot().querySelectorAll('[data-tema]')];
	ck('a lista tem todos', sel.length === Object.keys(WidgetSize.WIDGETS).length && sel.every(s => s.value === 'marfim'), sel.map(s => s.value));
	sel[2].value = 'light'; sel[2].dispatchEvent(new Event('change', { bubbles: true })); ck('a lista muda', WidgetSize.theme(sel[2].dataset.tema) === 'light', sel[2].dataset.tema);
	Posicoes.getRoot().querySelector('.pw-theme-all').click(); ck('todos iguais às janelas', sel.every(s => s.value === 'app') && Object.keys(W).every(x => WidgetSize.theme(x) === 'app'), sel.map(s => s.value));
	Posicoes.remove(); sonda.remove();
	const g = JSON.parse(localStorage.UiTheme).widgets; ck('guardado', Object.values(g).every(v => v === 'app') && Object.keys(g).length === Object.keys(WidgetSize.WIDGETS).length, g);
	for (const nome of Object.keys(WidgetSize.WIDGETS)) WidgetSize.setTheme(nome, null);
	T.casos4 = n;
	return [...falhas, ...T.erros];
};
document.title = 'pronto';
