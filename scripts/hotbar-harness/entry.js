import Configs from 'Core/Configs.js';
import PACKETVER from 'Network/PacketVerManager.js';
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import SkillInfo from 'DB/Skills/SkillInfo.js';
import StatusTable from 'DB/Status/StatusInfo.js';
import Mouse from 'Controls/MouseEventHandler.js';
import BattleMode from 'Controls/BattleMode.js';
import Session from 'Engine/SessionStorage.js';
import Renderer from 'Renderer/Renderer.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import UIManager from 'UI/UIManager.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WindowPlace from 'UI/WindowPlace.js';
import WidgetSize from 'UI/WidgetSize.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import ItemMenu from 'UI/Components/ItemMenu/ItemMenu.js';
import HubTeclas from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { installHotkeyCapture, isRecordingHotkey } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import Equipment from 'UI/Components/Equipment/Equipment.js';
import Resumo, { autoCaca } from 'UI/Components/ResumoCaca/ResumoCaca.js';
import ShortCut from 'UI/Components/ShortCut/ShortCut.js';
import HotBar from 'UI/Components/ShortCut/HotBar.js';
import * as M from 'UI/Components/ShortCut/HotBarMath.js';
import Config from 'UI/Components/ShortCut/HotBarConfig.js';
import Fps from 'UI/Components/FPS/FPS.js';
import StatusIcons from 'UI/Components/StatusIcons/StatusIcons.js';
import BuffBar from 'UI/Components/StatusIcons/BuffBar.js';
import Mesa, { SLOT } from 'UI/Components/CozinhaWindow/CozinhaMesa.js';
import BasicInfoV5 from 'UI/Components/BasicInfo/BasicInfoV5/BasicInfoV5.js';
import Dados from 'UI/Components/DadosBasicos/DadosBasicos.js';
import { lugar } from 'UI/Components/DadosBasicos/DadosBarra.js';
import ICONES from '../widgets-harness/icones.json';

Configs.set?.('packetver', 20221005);
PACKETVER.value = 20221005;
const espera = ms => new Promise(ok => setTimeout(ok, ms)), ids = Object.keys(ICONES).map(Number), D = window.HOTBAR;
const info = DB.getItemInfo.bind(DB);
DB.getItemInfo = id => (ICONES[id] ? { slotCount: 0, identifiedDisplayName: `Item ${id}`, unidentifiedDisplayName: `Item ${id}`, identifiedResourceName: `x${id}`, unidentifiedResourceName: `x${id}` } : info(id));
Client.loadFile = (nome, ok, nao) => {
	const id = /item\/x(\d+)\.bmp$/.exec(nome)?.[1], sk = /item\/([A-Za-z_]+)\.bmp$/.exec(nome)?.[1];
	if (ICONES[id]) ok?.(ICONES[id]); else if (sk) ok?.(`../../../docs/habilidades/icons/${sk.toLowerCase()}.png`); else if (/item\/x?\d*/.test(nome)) ok?.(D.seat[4].img); else nao?.('sem arquivo');
	return null;
};
Session.AID = 2000000; Session.GID = 150001;
Session.Entity = { job: 4257, _job: 4257, clevel: 260, sex: 1, weight: 100, max_weight: 9999, GID: 150001, position: [100, 100, 0], life: { ap: 140, ap_max: 200 } };
MapRenderer.currentMap = 'bl_depth2.gat';
const tela = () => { Renderer.width = Mouse.screen.width = innerWidth; Renderer.height = Mouse.screen.height = innerHeight; };
tela();
addEventListener('resize', () => { tela(); UIManager.fixResizeOverflow(innerWidth, innerHeight); });
const real = UIManager.getComponent.bind(UIManager);
UIManager.getComponent = n => { try { return real(n); } catch { return null; } };
UiTheme.apply?.();
Inventory.selectUIVersion?.();
Equipment.selectUIVersion?.();
const ui = Inventory.getUI();
ui.prepare?.();
ui.list.length = 0;
ids.forEach((id, i) => ui.list.push({ index: i + 2, ITID: id, count: [1, 25, 897, 5][i % 4], IsIdentified: 1, type: 2 }));
const T = window.T = { usados: [], pacotes: [], pedidos: [], erros: [], M, HotBar, ShortCut, StatusIcons, BuffBar, WindowPlace, WidgetSize, PopupMenu, Config, UiTheme, Mesa, BattleMode, autoCaca, UIManager, espera, Session };
addEventListener('error', e => T.erros.push(`${e.message} ${String(e.error?.stack).split('\n').slice(1, 5).join(' <')}`));
addEventListener('unhandledrejection', e => T.erros.push(String(e.reason?.stack || e.reason)));
Inventory.useItem = ui.useItem = it => T.usados.push(`item ${it.ITID}`);
ShortCut.useSkill = (id, lv) => T.usados.push(`skill ${id} ${lv}`);
ShortCut.getSkillById = id => ({ SKID: id, level: 10 });
ShortCut.onChange = (...a) => T.pacotes.push(a);
const servidor = async (cmd, linha) => {
	T.pedidos.push(`${cmd} ${linha}`);
	await espera(5);
	if (cmd === 'botui' && linha === 'get') return 'ok|{"st":{"on":0,"s":"desligado"}}';
	if (cmd === 'botui' && /^o(n|ff)$/.test(linha)) { T.bot({ on: linha === 'on' ? 1 : 0, s: linha === 'on' ? 'atacando' : 'desligado', cs: linha === 'on' ? 1 : 0 }); return 'ok|'; }
	return 'err|página de teste';
};
T.bot = d => Resumo.serverEvent(JSON.stringify(d));
Resumo.setTransport(servidor); StatusIcons.setTransport(servidor);

// ---------------------------------------------------------------- atalhos: 38 da primeira aba e 38 da segunda, como o servidor manda
const S = id => ({ isSkill: 1, ID: id, count: 5 }), I = id => ({ isSkill: 0, ID: id, count: 0 }), N = () => ({ isSkill: 0, ID: 0, count: 0 });
T.aba = () => { const a = Array.from({ length: 38 }, N); [I(ids[0]), I(ids[1]), S(5326), I(ids[2]), I(ids[3]), I(ids[4]), 0, 0, S(5330), S(5334), S(2233), S(5330), S(5002), S(46), S(45), 0, I(ids[5])].forEach((x, i) => { if (x) a[i] = x; }); for (let i = 18; i < 30; i++) a[i] = I(ids[6 + i % 12]); return a; };
T.aba1 = () => { const a = Array.from({ length: 38 }, N); a[3] = S(5332); a[4] = S(380); a[0] = I(ids[7]); a[12] = S(5329); return a; };
T.recebe = () => { ShortCut.setList(T.aba()); ShortCut.setExtra(T.aba1()); };
T.monta = () => { for (const c of [StatusIcons, ShortCut]) { c.prepare(); if (!c.__active) c.append(); } if (!Config.__loaded) Config.prepare(); T.recebe(); };
T.teleporte = () => { ShortCut.remove(); StatusIcons.remove(); T.monta(); };
const comIcone = Object.keys(StatusTable).map(Number).filter(i => StatusTable[i]?.icon && (i < 22900 || i > 22917));
D.buff.forEach((b, i) => { StatusTable[comIcone[i]].icon = b.img; });
for (let i = D.buff.length; i < 60; i++) StatusTable[comIcone[i]].icon = D.buff[i % D.buff.length].img;
T.buffIds = comIcone.slice(0, 60);
T.buffs = n => { T.buffIds.forEach((id, i) => { const tem = !!StatusIcons.look(id); if (i < n && !tem) StatusIcons.update(id, 1, [58, 29, 18, 9, 4, .9, .5][i % 7] * 60000, 3600000); if (i >= n && tem) StatusIcons.update(id, 0, 0); }); };
Mesa.read(Object.keys(SLOT).slice(0, 2).map(id => `${SLOT[id]}:${id}:${47 * 60000}:3600000`).join(','));
Renderer.tick = Date.now();
T.monta();
T.buffs(10);

// ---------------------------------------------------------------- mouse de mentira (os eventos que o jogo escuta)
const alvoEm = (x, y) => { let n = document.elementFromPoint(x, y); while (n?.shadowRoot) { const d = n.shadowRoot.elementFromPoint(x, y); if (!d || d === n) break; n = d; } return n; };
const manda = (n, tipo, x, y, mais = {}) => { Mouse.screen.x = x; Mouse.screen.y = y; const C = tipo.startsWith('pointer') ? PointerEvent : MouseEvent; const e = new C(tipo, { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerId: 1, ...mais }); if (!mais.button) Object.defineProperty(e, 'which', { value: 1 }); return n.dispatchEvent(e); };
const quadro = () => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
T.arrasta = async (n, x0, y0, x1, y1) => {
	manda(n, 'pointerdown', x0, y0); manda(n, 'mousedown', x0, y0); await quadro();
	for (let i = 1; i <= 6; i++) { const x = x0 + (x1 - x0) * i / 6, y = y0 + (y1 - y0) * i / 6, m = alvoEm(x, y) || document.body; manda(m, 'pointermove', x, y); manda(m, 'mousemove', x, y); await quadro(); }
	const f = alvoEm(x1, y1) || document.body;
	manda(f, 'pointerup', x1, y1); manda(f, 'mouseup', x1, y1); await espera(60);
};
T.alvoEm = alvoEm;
const vai = async (w, h) => { for (const [k, v] of [['innerWidth', w], ['innerHeight', h]]) Object.defineProperty(window, k, { value: v, configurable: true, writable: true }); tela(); UIManager.fixResizeOverflow(w, h); StatusIcons.onResize?.(); await espera(15); };
T.vai = vai;
const hb = s => ShortCut.getRoot().querySelector(s), hbs = s => [...ShortCut.getRoot().querySelectorAll(s)].filter(n => !n.hidden && n.getClientRects().length), rc = n => n.getBoundingClientRect();
const icones = () => [...StatusIcons.getRoot().querySelectorAll('.state, .bb-seat')].filter(n => n.getClientRects().length), slot = i => hb(`.container[data-index="${i}"]`);
const cruza = (a, b, e = 1) => a.left < b.right - e && b.left < a.right - e && a.top < b.bottom - e && b.top < a.bottom - e, perto = (a, b, d = 1.6) => Math.abs(a - b) <= d;
const noPe = async () => { const h = ShortCut._host, r = rc(h); h.style.left = `${(innerWidth - r.width) / 2}px`; h.style.top = `${innerHeight - r.height}px`; WindowPlace.dragStop(ShortCut, true, innerWidth, innerHeight); await espera(20); };
const mao = async (sel, x, y) => { const n = typeof sel === 'string' ? hb(sel) : sel, r = rc(n); await T.arrasta(n, r.left + r.width / 2, r.top + r.height / 2, r.left + r.width / 2 + x, r.top + r.height / 2 + y); };

/** Tudo da barra de atalhos e da barra de buffs. Devolve as falhas. */
T.testa = async () => {
	const falhas = [], ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); };
	T.casos = 0;
	const W0 = innerWidth, H0 = innerHeight, P = HotBar;
	T.bot({ on: 0, s: 'desligado', cs: 0 });
	P.padrao(); await noPe();

	// 1. lugar de tudo, em várias formas, tamanhos e telas: nada se cobre e nada sai da tela
	T.buffs(22);
	for (const [w, h] of [[1280, 720], [2560, 1369], [5120, 1392]]) {
		await vai(w, h); await noPe();
		for (const tam of [100, 150]) for (const rows of [1, 2, 4]) for (const meio of ['auto', 'ap', 'nada']) for (const cresce of ['up', 'down']) for (const lugar of ['cima', 'solta', 'lado']) {
			if (lugar === 'lado' && w < W0) continue;   // na lateral a barra usa a janela de verdade, maior que a simulada
			WidgetSize.set('ShortCut', tam);
			P.configura({ rows, meio, cresce, cols: 12 }, { lugar, ini: 'meio', com: rows === 4 ? 'linha' : 'junto', a: { h: 'C', dx: 0, v: 'T', dy: 90 } });
			await espera(2);
			const nome = `${w} ${tam}% ${rows}l ${meio} ${cresce} ${lugar}`, a = hbs('.container:not([data-index="50"])').map(rc), b = icones().map(rc);
			ck(`${nome}: dentro da tela`, [...a, ...b].every(r => r.left >= -1 && r.top >= -1 && r.right <= w + 1 && r.bottom <= h + 1), [...a, ...b].filter(r => !(r.left >= -1 && r.top >= -1 && r.right <= w + 1 && r.bottom <= h + 1)).slice(0, 2));
			const tudo = lugar === 'cima' ? [...a, ...b] : b;
			let bate = null;
			for (let i = 0; i < tudo.length && !bate; i++) for (let j = i + 1; j < tudo.length; j++) if (cruza(tudo[i], tudo[j])) { bate = [i, j, tudo[i], tudo[j]]; break; }
			ck(`${nome}: nada se cobre`, !bate, bate);
			ck(`${nome}: ${rows * 12} espaços`, a.length === rows * 12, a.length);
			const m = meio === 'nada' ? null : rc(hb(meio === 'auto' ? '.ac.meio' : '.ap-moldura')), c = m && (m.left + m.right) / 2;
			ck(`${nome}: losango no centro`, !m || perto(c, w / 2, 2), [c, w / 2]);
		}
		WidgetSize.set('ShortCut', 100);
	}
	await vai(W0, H0); P.padrao(); await noPe();

	// 2. presa no pé da tela, a linha principal não anda quando entram linhas para cima
	P.configura({ rows: 2 }); await espera(30);
	const y2 = rc(slot(9)).top;
	for (const rows of [3, 4, 2]) { P.configura({ rows }); await espera(30); ck(`${rows} linhas: a principal fica parada`, perto(rc(slot(9)).top, y2), [y2, rc(slot(9)).top]); }
	const x9 = rc(slot(9)).left; P.configura({ tecla: 'canto', enf: 'asas' }); ck('mesma coluna no mesmo lugar', perto(rc(slot(9)).left, x9), x9);

	// 3. atalhos: o que há em cada espaço não muda com as colunas; as colunas a mais vêm da segunda aba
	const tem = i => slot(i).getAttribute('data-tip-skill') || slot(i).querySelector('[data-tip-item]')?.dataset.tipItem || '';
	const antes = [...Array(36).keys(), 38, 41, 42, 50].map(tem);
	P.configura({ cols: 5 }); P.configura({ cols: 12 });
	ck('mudar as colunas não mexe nos atalhos', antes.join() === [...Array(36).keys(), 38, 41, 42, 50].map(tem).join(), antes);
	ck('segunda aba nos espaços a mais', tem(41) === '5332' && tem(42) === '380' && tem(50) === '5329' && !!tem(38), [tem(38), tem(41), tem(42), tem(50)]);
	T.usados.length = 0;
	const f1 = !!slot(0).querySelector('.icon');
	BattleMode.process(48); BattleMode.process(189); BattleMode.process(49); ShortCut.onShortCut({ cmd: 'EXECUTE50' });
	ck('teclas 0, - e 1, e o do losango', f1 && T.usados.join() === 'skill 5332 5,skill 380 5,skill 5334 5,skill 5329 5', T.usados);
	ck('rótulos das teclas', slot(9).dataset.k === '1' && slot(41).dataset.k === '0' && slot(0).dataset.k === 'F1', [slot(9).dataset.k, slot(41).dataset.k, slot(0).dataset.k]);

	// 4. soltar: a cópia da mesma barra sai, a de outra fica; e o pacote leva o espaço certo
	const solta = (i, data) => { const dt = new DataTransfer(); dt.setData('Text', JSON.stringify(data)); slot(i).dispatchEvent(new DragEvent('drop', { bubbles: true, composed: true, cancelable: true, dataTransfer: dt })); };
	T.pacotes.length = 0;
	solta(43, { type: 'skill', from: 'SkillList', data: { SKID: 5334, level: 5 } }); await espera(30);
	ck('soltar na coluna 12 tira a cópia da coluna 1', !slot(9).querySelector('.icon') && tem(43) === '5334' && T.pacotes.map(p => p[0]).join() === '9,43', T.pacotes);
	ck('espaço vazio sem dica da skill que saiu', !slot(9).hasAttribute('data-tip-skill'), '');
	ShortCut.removeAt(43); T.recebe();

	// 5. um clique ou dois, travada e destravada
	T.usados.length = 0;
	const clique = n => { n.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true })); }, dois = n => n.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true, cancelable: true }));
	clique(slot(10).querySelector('.icon')); const um0 = T.usados.length; dois(slot(10).querySelector('.icon'));
	ck('dois cliques, como sempre', um0 === 0 && T.usados.length === 1, T.usados);
	P.configura({ clique: true }); clique(slot(10).querySelector('.icon')); dois(slot(10).querySelector('.icon')); ck('com um clique, usa uma vez só', T.usados.length === 2, T.usados);
	P.configura({ clique: false });
	const h0 = rc(ShortCut._host), arrastaIcone = () => { const e = new DragEvent('dragstart', { bubbles: true, composed: true, cancelable: true, dataTransfer: new DataTransfer() }); slot(10).querySelector('.icon').dispatchEvent(e); slot(10).querySelector('.icon').dispatchEvent(new DragEvent('dragend', { bubbles: true, composed: true })); return e.defaultPrevented; };
	await mao(slot(17), -80, -120);
	ck('travada: a barra não anda', perto(rc(ShortCut._host).left, h0.left) && perto(rc(ShortCut._host).top, h0.top), rc(ShortCut._host));
	ck('travada: o ícone não sai', arrastaIcone(), '');
	clique(hb('.trava')); ck('o cadeado destrava', P.config().trava === false, '');
	ck('destravada: o ícone sai', !arrastaIcone(), '');
	await mao(slot(17), -80, -120);
	const h1 = rc(ShortCut._host);
	ck('destravada: a barra anda', perto(h1.left, h0.left - 80, 11) && perto(h1.top, h0.top - 120, 11), [h0, h1]);
	const b1 = icones().map(rc), topo = Math.max(...b1.map(r => r.bottom));
	ck('os buffs vão junto', topo <= h1.top + 6 && topo > h1.top - 40, [topo, h1.top]);
	await espera(200); T.teleporte(); await espera(60);
	ck('teleporte: no mesmo lugar', perto(rc(ShortCut._host).left, h1.left) && perto(rc(ShortCut._host).top, h1.top), [h1, rc(ShortCut._host)]);
	ck('teleporte: as linhas do jogo', ShortCut.getSize() === P.config().rows && JSON.parse(localStorage.getItem('ShortCut')).size === P.config().rows, localStorage.getItem('ShortCut'));
	P.configura({ trava: true });
	// na metade de cima da tela, os buffs vão para baixo dela
	ShortCut._host.style.top = '20px'; await espera(20);
	ck('barra no alto: buffs embaixo', Math.min(...icones().map(n => rc(n).top)) >= rc(ShortCut._host).bottom - 1, '');
	await noPe();

	// 6. F12 esconde e traz de volta; escondida não pega o mouse
	const cheio = [2, 3, 4, 0, 1, 2]; P.configura({ rows: 2 });
	for (const r of cheio.slice(1)) { ShortCut.onShortCut({ cmd: 'EXTEND' }); ck(`F12: ${r} linhas`, P.config().rows === r && ShortCut.getSize() === r, P.config().rows); if (!r) { await espera(10); const q = rc(ShortCut._host); ck('escondida: o clique é do jogo', !alvoEm(q.left + q.width / 2, q.top + q.height / 2)?.closest?.('#ShortCut'), ''); } }

	// 7. Auto Caça: estado, clique e os dois lugares
	const ac = () => hbs('[data-ac]')[0];
	for (const [cs, e, t] of [[1, 'on', 'AUTO'], [2, 'pausa', 'PAUSA'], [3, 'caido', 'CAÍDO'], [0, 'off', 'OFF']]) { T.bot({ on: cs ? 1 : 0, s: 'atacando', cs }); ck(`Auto Caça ${e}`, ac().dataset.e === e && ac().querySelector('.tx').textContent === t && hb('#ShortCut').dataset.auto === e, ac().dataset.e); }
	const q = rc(hb('.ac.meio')), alvo = alvoEm(q.left + q.width / 2, q.top + q.height * .3);
	T.pedidos.length = 0; clique(alvo); await espera(30); ck('clique no losango liga', T.pedidos.includes('botui on') && ac().dataset.e === 'on', T.pedidos); clique(alvo); await espera(30); ck('e desliga', ac().dataset.e === 'off', T.pedidos);
	ck('o canto do quadrado do losango é do espaço vizinho', alvoEm(rc(slot(14)).right - 1, rc(slot(14)).bottom - 2)?.closest('.container')?.dataset.index === '14', alvoEm(rc(slot(14)).right - 1, rc(slot(14)).bottom - 2)?.className);
	P.configura({ meio: 'nada' }); ck('sem losango, o botão vai para o lado', hbs('[data-ac]').length === 1 && ac().matches('.d'), hbs('[data-ac]').length);
	P.configura({ meio: 'ap' }); await espera(30); ck('atalho com AP', slot(50).getClientRects().length === 1 && hb('.ap-moldura').style.getPropertyValue('--ap') === '70', hb('.ap-moldura').style.cssText); P.configura({ meio: 'auto' });

	// 8. recarga: número só nas longas
	ShortCut.setSkillDelay(5330, 9000); ShortCut.setSkillDelay(2233, 400); await espera(80);
	const capa = i => slot(i).querySelector('.cooldown-overlay');
	ck('recarga longa mostra os segundos', capa(11)?.dataset.t === '9', capa(11)?.dataset.t); ck('a curta só escurece', !!capa(10) && !capa(10).dataset.t, capa(10)?.dataset.t);
	ShortCut.setSkillDelay(5330, 0); ck('recarga zerada some', !capa(11), '');

	// 9. buffs: novo na ponta sem mexer nos outros; quem sai mexe em um só
	for (const ini of ['meio', 'inicio', 'fim']) {
		P.configura({}, { lugar: 'cima', ini, com: 'junto', por: 20 }); T.buffs(7); await espera(40);
		const onde = () => new Map([...StatusIcons.getRoot().querySelectorAll('.state')].map(n => [n.dataset.icon, `${Math.round(rc(n).left)},${Math.round(rc(n).top)}`])), a = onde();
		StatusIcons.update(T.buffIds[7], 1, 6e5, 6e5); await espera(60);
		const b = onde(); ck(`${ini}: buff novo não mexe nos outros`, b.size === 8 && [...a].every(([k, v]) => b.get(k) === v), [[...a], [...b]]);
		StatusIcons.update(T.buffIds[2], 0, 0); await espera(30);
		const d = onde(), andou = [...d].filter(([k, v]) => b.get(k) !== v).length; ck(`${ini}: um que acaba mexe em um só`, d.size === 7 && andou === 1, andou);
		StatusIcons.update(T.buffIds[2], 1, 6e5, 6e5); T.buffs(7); await espera(30);
	}
	ck('tempo embaixo', [...StatusIcons.getRoot().querySelectorAll('.bb-tm')].filter(n => /^\d+[ms]$/.test(n.textContent)).length >= 7, '');
	// solta: arrasta por um ícone e volta no mesmo ponto; travada não
	P.configura({ trava: false }, { lugar: 'solta', dir: 'v', por: 8, ini: 'inicio', novas: 'up', a: { h: 'C', dx: 100, v: 'T', dy: 100 } }); T.buffs(12); await espera(40);
	const s0 = icones().map(rc)[0]; await mao(icones()[0], -200, 60); const s1 = icones().map(rc)[0];
	ck('solta: segue o mouse', perto(s1.left, s0.left - 200, 3) && perto(s1.top, s0.top + 60, 3), [s0, s1]);
	T.teleporte(); await espera(60); ck('solta: teleporte não anda', perto(icones().map(rc)[0].left, s1.left, 3), [s1, icones().map(rc)[0]]);
	P.configura({ trava: true }); await mao(icones()[0], 150, 0); ck('solta e travada: parada', perto(icones().map(rc)[0].left, s1.left, 3), icones().map(rc)[0]);
	// lateral: igual a antes desta tarefa
	P.configura({}, { lugar: 'lado' }); await espera(30);
	const l = [...StatusIcons.getRoot().querySelectorAll('.state')].map(rc), k = StatusIcons.scale, bs = rc(StatusIcons.getRoot().querySelector('.bb-seat'));
	ck('lateral: canto de sempre', perto(bs.right, W0 - 20) && perto(bs.top, 166) && l.length === 12 && perto(l[0].right, W0 - 20) && perto(l[0].top, 166 + (6 * 36 + 10) * k) && perto(l[1].top - l[0].top, 36 * k), [bs, l[0], l[1]]);
	P.padrao();

	// 10. cada tela com a sua
	await vai(1902, 991); P.configura({ cols: 8, rows: 3 }, { lugar: 'solta' }); const pequena = JSON.stringify(P.config());
	await vai(W0, H0); ck('a outra tela não mudou', P.config().cols === 12 && P.config().b.lugar === 'cima', P.config());
	await vai(1902, 991); ck('a pequena volta com a dela', JSON.stringify(P.config()) === pequena, P.config());
	await vai(W0, H0); P.poeIgual(true); P.configura({ cols: 9 }); await vai(1902, 991); ck('igual em todas', P.config().cols === 9 && P.config().b.lugar === 'cima', P.config()); P.poeIgual(false); await vai(W0, H0);
	// tela guardada antes desta barra: só tinha as linhas
	WindowPlace.state.telas['3000x1000'] = { usada: 1, janelas: {}, tamanhos: { ShortCut: { rows: 3 } }, escalas: { StatusIcons: 140 } };
	await vai(3000, 1000); await espera(30); ck('tela antiga: linhas ficam e o resto entra', P.config().rows === 3 && P.config().b.t.lado === 140 && WidgetSize.get('StatusIcons') === 85 && !!WindowPlace.state.telas['3000x1000'].tamanhos.ShortCut.b, [P.config(), WidgetSize.get('StatusIcons')]);
	P.configura({}, { lugar: 'lado' }); ck('de volta à lateral, o tamanho de antes', WidgetSize.get('StatusIcons') === 140, WidgetSize.get('StatusIcons')); P.configura({}, { lugar: 'cima' }); ck('e na barra, o dela', WidgetSize.get('StatusIcons') === 85, '');
	P.padrao(); ck('voltar ao padrão guarda o tamanho da lateral', P.config().b.t.lado === 140, P.config().b.t);
	await vai(W0, H0); P.padrao(); await noPe();

	// 11. a janela: nada anda ao mudar as opções, e cada controle muda a barra
	Config.open(); await espera(60);
	const linhas = () => JSON.stringify([...Config.getRoot().querySelectorAll('.ui-row, .ui-switch, .ui-card')].map(n => { const r = rc(n); return [r.left, r.top, r.width, r.height].map(Math.round); })), j0 = linhas(), bt = (k2, v) => Config.getRoot().querySelector(`[data-k="${k2}"][data-v="${v}"]`);
	for (const [k2, v] of [['rows', 3], ['meio', 'nada'], ['tecla', 'baixo'], ['enf', 'nada'], ['cor', 'tema'], ['cresce', 'down'], ['linha', 'f'], ['b.lugar', 'solta'], ['b.dir', 'v'], ['b.novas', 'down'], ['b.com', 'off'], ['b.ini', 'fim'], ['b.lugar', 'lado']]) { bt(k2, v).click(); const c = P.config(), agora = k2.startsWith('b.') ? c.b[k2.slice(2)] : c[k2]; ck(`janela: ${k2} = ${v}`, String(agora) === String(v) && bt(k2, v).classList.contains('on') && linhas() === j0, agora); }
	Config.getRoot().querySelector('[data-m="seu"]').click(); ck('modelo Seu ajuste', P.config().rows === 1 && P.config().meio === 'auto', P.config());
	Config.getRoot().querySelector('[data-a="padrao"]').click(); ck('voltar ao padrão', JSON.stringify(P.config()) === JSON.stringify(M.limpa({ ...M.PADRAO, b: { ...M.PADRAO.b, t: P.config().b.t } })), P.config());
	Config.close(); T.buffs(10);
	// centralizar embaixo: travada, em cada tela e em cada tamanho, e só nesta ou em todas
	const noCentro = () => { const r = rc(ShortCut._host), m = rc(hb('.meio')); return perto((r.left + r.right) / 2, innerWidth / 2) && perto((m.left + m.right) / 2, innerWidth / 2) && perto(r.bottom, innerHeight); };
	const fora = async () => { const h = ShortCut._host, r = rc(h); h.style.left = `${(innerWidth - r.width) / 2 + 110}px`; h.style.top = `${innerHeight - r.height - 60}px`; WindowPlace.dragStop(ShortCut, true, innerWidth, innerHeight); await espera(20); };
	P.configura({ trava: true });
	for (const [w, h] of [[1920, 1009], [2560, 1369]]) for (const tam of [100, 115, 165]) {
		await vai(w, h); WidgetSize.set('ShortCut', tam); await fora(); ck(`${w} ${tam}% estava fora do centro`, !noCentro());
		P.centraliza(); await espera(20); ck(`${w} ${tam}% no centro da base`, noCentro(), rc(ShortCut._host));
		T.teleporte(); await espera(40); ck(`${w} ${tam}% no centro depois do teleporte`, noCentro(), rc(ShortCut._host));
	}
	await vai(1920, 1009); await fora(); await vai(2560, 1369); P.centraliza(); await espera(20); await vai(1920, 1009); ck('só nesta tela', !noCentro(), rc(ShortCut._host));
	await fora(); await vai(2560, 1369); P.centraliza(true); await espera(20); await vai(1920, 1009); ck('em todas as telas', noCentro(), rc(ShortCut._host));
	await vai(3440, 1300); ck('tela nova já nasce no centro', noCentro(), rc(ShortCut._host));
	await vai(W0, H0); P.padrao(); await noPe();
	return [...falhas, ...T.erros];
};
/** Dados básicos presos à barra (#1769): nada se cruza em nenhum formato, e a barra de buffs desvia. Devolve as falhas. */
T.Dados = Dados; T.lugar = lugar;
T.testaDados = async ({ rapido = false } = {}) => {
	const falhas = [], ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); };
	T.casos = 0; T.erros.length = 0; document.documentElement.append(Object.assign(document.createElement('style'), { textContent: '' }));
	Session.Entity = { ...Session.Entity, display: { name: 'Dearlord' }, life: { hp: 133661, hp_max: 163001, sp: 8106, sp_max: 11580, ap: 120, ap_max: 200 } };
	T.monta(); if (!BasicInfoV5.__active) { BasicInfoV5.prepare(); BasicInfoV5.append(); } if (!Dados.__active) Dados.append();
	const num = (o = {}) => { for (const [k, x] of Object.entries({ name: 'Dearlord', job: 4257, blvl: 275, jlvl: 60, bexp: [2500, 10000], jexp: [63, 100], weight: [163990, 468300], zeny: 52226444, ...o })) BasicInfoV5.update(k, ...(Array.isArray(x) ? x : [x])); };
	num(); T.buffs(26); HotBar.padrao(); HotBar.centraliza(); await espera(60);
	const R = () => ShortCut.getRoot(), q = s => R().querySelector(`.presa ${s}`), ret = n => n.getBoundingClientRect(), cruza = (a, b, f = .6) => a.left < b.right - f && b.left < a.right - f && a.top < b.bottom - f && b.top < a.bottom - f;
	Dados.configura({ modo: 'canto' }); ck('no canto não há peça', !R().querySelector('.presa')); const semPeca = HotBar.ancora().topo;
	Dados.configura({ modo: 'barra' }); await espera(60);
	ck('a do jogo some', getComputedStyle(BasicInfoV5._host).display === 'none'); ck('a do canto some', Dados._host.style.display === 'none');
	ck('números', q('[data-b="hp"] em').textContent === '133.661 / 163.001' && q('[data-b="sp"] em').textContent === '8.106 / 11.580' && q('[data-n="base"] b').textContent === '275.250' && q('[data-n="classe"] b').textContent === '60.630' && q('.peso b').textContent === '35%' && q('.zeny b').textContent === '52.226.444', [q('.lado.esq').textContent, q('.lado.dir').textContent]);
	ck('a âncora sobe para os buffs', HotBar.ancora().topo < semPeca, [HotBar.ancora().topo, semPeca]);
	const formatos = []; for (const rows of [0, 1, 2, 3, 4]) for (const cresce of ['up', 'down']) for (const meio of ['auto', 'ap', 'nada']) for (const [cols, lado, tecla] of [[12, true, 'canto'], [9, false, 'baixo'], [4, true, 'baixo'], [18, true, 'canto'], [15, true, 'baixo']]) formatos.push({ rows, cresce, meio, cols, lado, tecla });
	for (const em of ['pe', 'topo']) for (const k of rapido ? [100] : [100, 140]) for (const f of formatos) {
		const nm = `${em} ${k}% ${Object.values(f)} `; WidgetSize.set('ShortCut', k); HotBar.configura(f, { lugar: 'cima' }); HotBar.centraliza(); if (em === 'topo') { ShortCut._host.style.top = '0px'; } await espera(0); await espera(0);
		const hp = ret(q('[data-b="hp"]')), sp = ret(q('[data-b="sp"]')), ap = ret(q('[data-b="ap"]')), e = ret(q('.lado.esq')), d = ret(q('.lado.dir')), meu = { hp, sp, ap, e, d }, vis = s => [...R().querySelectorAll(s)].filter(n => !n.hidden && getComputedStyle(n).visibility === 'visible').map(ret).filter(x => x.width);
		const outros = vis('.container:not([data-index="50"]), .trava, .d'); for (const [n, x] of Object.entries(meu)) ck(`${nm}${n} livre dos espaços e botões`, !outros.some(o => cruza(x, o, n === 'e' || n === 'd' ? 1.5 : .6)), [x, outros.find(o => cruza(x, o))]);
		ck(`${nm}as partes não se cruzam`, !cruza(hp, sp) && !cruza(hp, e) && !cruza(sp, d) && !cruza(sp, ap) && !cruza(ap, d), meu); const an = HotBar.ancora(); ck(`${nm}da ponta de um lado à do outro`, Math.abs(hp.left - an.esq) < 1.5 && Math.abs(sp.right - an.dir) < 1.5 && Math.abs((hp.right + sp.left) / 2 - an.centro) < 1.5, [hp, sp, an]);
		const los = vis('.ac.meio, .ap-moldura')[0]; if (los && f.rows) { const cx = (los.left + los.right) / 2, cy = (los.top + los.bottom) / 2, m = los.width / 2, s = k / 100, fora = [[hp.right, hp.top], [hp.right - 7 * s, hp.bottom], [sp.left, sp.top], [sp.left + 6 * s, sp.bottom], [ap.left, ap.top], [ap.left + 6 * s, ap.bottom]].every(([x, y]) => Math.abs(x - cx) + Math.abs(y - cy) >= m * .94); ck(`${nm}não entra no losango`, fora, [hp, los]); }
		ck(`${nm}na tela`, [hp, sp, ap, e, d].every(x => x.top >= -1 && x.bottom <= innerHeight + 1), [hp.top, d.bottom]);
		const b = [...StatusIcons.getRoot().querySelectorAll('.state,.bb-seat')].map(ret).filter(x => x.width); ck(`${nm}os buffs desviam`, b.length > 0 && !b.some(x => Object.values(meu).some(m => cruza(x, m))), b.length);
	}
	WidgetSize.set('ShortCut', 100); HotBar.configura({ rows: 2, cresce: 'up', meio: 'auto', cols: 12, lado: true, tecla: 'canto' }); HotBar.centraliza(); await espera(20);
	// número que muda, AP que some e zeny de um dígito não movem nada
	const onde = () => ['[data-b="hp"]', '[data-b="sp"]', '.lado.esq'].map(s => { const x = ret(q(s)); return s.includes('lado') ? Math.round(x.right) : `${Math.round(x.left)},${Math.round(x.top)},${Math.round(x.width)}`; }).join(' ') + ` ${Math.round(ret(q('.lado.dir')).left)}`; const antes = onde();
	num({ blvl: 9, bexp: [0, 0], zeny: 5, weight: [10, 100] }); Session.Entity.life = { hp: 20, hp_max: 100, sp: 0, sp_max: 0, ap: 0, ap_max: 0 }; num({ blvl: 9, bexp: [0, 0], zeny: 5 }); await espera(60);
	ck('nada sai do lugar', onde() === antes, [antes, onde()]); ck('sem AP a linha some', getComputedStyle(q('[data-b="ap"]')).visibility === 'hidden'); ck('pouca vida', q('[data-b="hp"]').classList.contains('pouco')); await espera(300); const i = ret(q('[data-b="hp"] > i')), s = ret(q('[data-b="hp"] s')); ck('a vida enche a partir do losango', Math.abs(s.right - i.right) < 1.5 && Math.abs(s.width - i.width * .2) < 1.5, [s.width, i.width]);
	Session.Entity.life = { hp: 133661, hp_max: 163001, sp: 8106, sp_max: 11580, ap: 120, ap_max: 200 }; num(); await espera(60);
	const zx = Math.round(ret(q('.zeny')).left); for (const v of [0, 7, 200]) { Session.Entity.life.ap = v; num(); await espera(60); const e = q('[data-b="ap"] em'), c = document.createRange(); c.selectNodeContents(e); const r = c.getBoundingClientRect(), b = ret(q('[data-b="ap"]')); ck(`AP ${v}: número dentro da linha`, e.textContent === `${v} / 200` && getComputedStyle(e).visibility === 'visible' && r.left > b.left && r.right < b.right && r.height <= b.height + 4 && Math.round(ret(q('.zeny')).left) === zx, [e.textContent, r, b]); }
	Session.Entity.life.ap = 120; num(); await espera(60);
	// menus, opções e mouse
	Dados.configura({ extra: false }); ck('AP continua sem peso e zeny', getComputedStyle(q('[data-b="ap"] em')).visibility === 'visible' && getComputedStyle(q('.zeny')).visibility === 'hidden'); ck('peso e zeny escondem sem mover', getComputedStyle(q('.extra')).visibility === 'hidden' && onde() === antes, onde()); Dados.configura({ extra: true, num: 'pct' }); ck('percentual', q('[data-b="hp"] em').textContent === '82%', q('[data-b="hp"] em').textContent); Dados.configura({ num: 'max' });
	q('[data-b="hp"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, clientX: 800, clientY: 400 })); await espera(30); const mh = document.getElementById('PopupMenuHost')?.shadowRoot.textContent || ''; ck('botão direito na peça', /Dados básicos/.test(mh) && /Lugar/.test(mh) && !/Nome e classe/.test(mh), mh.slice(0, 120)); PopupMenu.close();
	const lug = WidgetSize.entries('ShortCut').find(x => x.label === 'Dados básicos'); ck('no menu da barra', lug?.submenu.length === 4 && lug.submenu[1].checked); ck('entre as peças o clique é do jogo', (() => { const h = ret(q('[data-b="hp"]')), e = ret(q('.lado.esq')); return document.elementFromPoint((h.left + e.right) / 2, h.top + 8) !== ShortCut._host; })());
	T.teleporte(); Dados.remove(); Dados.append(); await espera(80); ck('depois do teleporte', !!q('[data-b="hp"]') && R().querySelectorAll('.presa').length === 1 && q('[data-b="hp"] em').textContent !== '');
	lug.submenu[0].action(); await espera(40); ck('volta para o canto', !R().querySelector('.presa') && Dados._host.style.display === '' && Math.abs(HotBar.ancora().topo - ret(ShortCut._host).top) < 1); lug.submenu[2].action(); await espera(60); const canto = s => Dados.getRoot().querySelector(s);
	ck('nos dois lugares', !!q('[data-b="hp"]') && Dados._host.style.display === '' && getComputedStyle(BasicInfoV5._host).display === 'none'); num(); Session.Entity.life = { ...Session.Entity.life, ap: 137, hp: 1000 }; num(); await espera(60);
	ck('os dois com os mesmos números', q('[data-b="ap"] em').textContent === '137 / 200' && canto('.apn').textContent === '137' && canto('.ap em').textContent === '' && q('[data-b="hp"] em').textContent === canto('.hp em').textContent && q('.zeny b').textContent === canto('.zeny b').textContent, [q('[data-b="ap"] em').textContent, canto('.apn').textContent]);
	T.teleporte(); Dados.remove(); Dados.append(); await espera(80); ck('nos dois depois do teleporte', !!q('[data-b="hp"]') && Dados._host.style.display === '' && canto('.apn').textContent === '137' && q('[data-b="ap"] em').textContent === '137 / 200');
	lug.submenu[3].action(); ck('a do jogo', getComputedStyle(BasicInfoV5._host).display !== 'none'); Dados.configura({ modo: 'barra' });
	return [...falhas, ...T.erros];
};
/** O selo do Auto Caça anda com a barra de HP do personagem (#1790). Devolve as falhas. */
T.testaSelo = () => {
	const falhas = [], ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); };
	T.casos = 0; const caixa = document.body.appendChild(document.createElement('div')), life = document.createElement('canvas'); caixa.append(life); life.width = 60; life.height = 13; Object.assign(life.style, { position: 'absolute', top: '0px', left: '0px' });
	const selo = () => caixa.querySelector('.rc-life-badge'), meu = { entity: Session.Entity };
	for (const [x, y] of [[400, 300], [401, 300], [120, 640], [900, 40]]) { life.style.transform = `translate3d(${x}px,${y}px,0)`; __lifeBadge(meu, life, true); const b = selo()?.getBoundingClientRect(), c = life.getBoundingClientRect(); ck(`em ${x}, ${y}`, b && Math.abs(b.left - c.right - 4) < 1 && Math.abs((b.top + b.bottom) / 2 - (c.top + c.bottom) / 2) < 2 && b.width > 10, [b, c]); }
	__lifeBadge({ entity: {} }, life, true); ck('barra de outro personagem não o leva', selo().getBoundingClientRect().left > 900); __lifeBadge(meu, null, false); ck('sem barra, some', selo().style.display === 'none'); __lifeBadge(meu, life, true); ck('e volta', selo().style.display === ''); caixa.remove();
	return falhas;
};
/** Item que acabou continua na barra, esmaecido (#1792). Devolve as falhas. */
T.testaFalta = async () => {
	const falhas = [], ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); };
	T.casos = 0; T.erros.length = 0; const guarda = ui.list.slice(); HotBar.configura({ rows: 4, cols: 12, clique: true, trava: true }); T.recebe(); await espera(80);
	const L = ShortCut.getList(), i = L.findIndex(s => s && !s.isSkill && s.ID === ids[0]), extra = L.findIndex((s, k) => k >= 38 && s && !s.isSkill && s.ID === ids[7]), ic = k => slot(k)?.querySelector('.icon'), falta = k => !!ic(k)?.classList.contains('falta'), qt = k => ic(k)?.querySelector('.amount').textContent, op = k => Number(getComputedStyle(ic(k).querySelector('.art')).opacity);
	const tira = async id => { const it = ui.list.find(x => x.ITID === id); ui.list.splice(ui.list.indexOf(it), 1); ui.onUpdateItem(id, 0); await espera(100); return it; }, poe = async it => { ui.list.push(it); ui.onUpdateItem(it.ITID, it.count); await espera(100); };
	ck('com o item, normal', i >= 0 && ic(i) && !falta(i) && op(i) === 1, i); T.pacotes.length = 0; T.usados.length = 0;
	let it = await tira(ids[0]); ck('acabou: continua no lugar', !!ic(i) && falta(i) && qt(i) === '0' && op(i) < .5 && ShortCut.getList()[i].ID === ids[0], [qt(i), falta(i)]); ck('nada foi avisado ao servidor', !T.pacotes.length, T.pacotes);
	const icone = ic(i); icone.click(); ShortCut.onShortCut({ cmd: `EXECUTE${i}` }); ck('usar o que acabou não faz nada', !T.usados.length, T.usados); ck('a dica do item continua', icone.getAttribute('data-tip-item') === String(ids[0]));
	icone.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, clientX: 600, clientY: 400 })); await espera(20); const mh = () => document.getElementById('PopupMenuHost')?.shadowRoot; ck('botão direito: menu do espaço', /Remover da barra/.test(mh()?.textContent || ''), mh()?.textContent.slice(0, 80)); PopupMenu.close();
	{   // arrastar o que acabou para um espaço vazio e de volta (#1799)
		HotBar.configura({ trava: false }); const vago = L.findIndex((s, k) => k < 36 && !s?.ID), leva = async (de, para) => { const dt = new DataTransfer(), ev = (no, tipo) => no.dispatchEvent(new DragEvent(tipo, { bubbles: true, composed: true, cancelable: true, dataTransfer: dt })); const o = ic(de); ev(o, 'dragstart'); const dado = dt.getData('Text'); ev(slot(para), 'dragover'); ev(slot(para), 'drop'); ev(o.isConnected ? o : document.body, 'dragend'); await espera(100); return dado; };
		const erros0 = T.erros.length, dado = await leva(i, vago); ck('arrastar o que acabou leva o atalho', dado.includes(String(ids[0])) && T.erros.length === erros0, [dado, T.erros.slice(erros0)]); ck('fica esmaecido no lugar novo', falta(vago) && qt(vago) === '0' && L[vago].ID === ids[0], [L[vago], falta(vago)]);
		if (vago !== i && ic(i)) ShortCut.removeAt(i); await leva(vago, i); ck('e volta', falta(i) && L[i].ID === ids[0], L[i]); if (ic(vago)) ShortCut.removeAt(vago); HotBar.configura({ trava: true });
	}
	T.teleporte(); await espera(120); ck('depois do teleporte continua', falta(i) && qt(i) === '0', [falta(i), qt(i)]);
	it.count = 12; await poe(it); ck('chegou mais: volta ao normal', !falta(i) && qt(i) === '12' && op(i) === 1 && slot(i).querySelectorAll('.icon').length === 1, [falta(i), qt(i)]); T.usados.length = 0; ShortCut.onShortCut({ cmd: `EXECUTE${i}` }); ck('e volta a usar', T.usados.length === 1, T.usados);
	// some e volta no mesmo instante (a mochila é refeita a cada mapa)
	ui.list.splice(ui.list.indexOf(it), 1); ui.onUpdateItem(ids[0], 0); ui.list.push(it); ui.onUpdateItem(ids[0], 12); await espera(120); ck('mochila refeita não esmaece', !falta(i) && qt(i) === '12', [falta(i), qt(i)]);
	const ex = await tira(ids[7]); ck('nas colunas a mais também', extra >= 38 && falta(extra) && qt(extra) === '0', extra); await poe(ex);
	// entrar no jogo: os atalhos chegam antes da mochila
	const todos = ui.list.splice(0); T.recebe(); await espera(200); ck('antes da mochila chegar, nada esmaecido', !hbs('.icon.falta').length, hbs('.icon.falta').length); ui.list.push(...todos); for (const x of todos) ui.onUpdateItem(x.ITID, x.count); await espera(1700); ck('com a mochila, tudo normal', !hbs('.icon.falta').length && qt(i) === '12', hbs('.icon.falta').length);
	// equipamento vestido sai da mochila, mas não acabou
	const eq = Equipment.getUI(), antes = eq.getEquippedItems; it = await tira(ids[0]); eq.getEquippedItems = () => [{ ITID: ids[0] }]; ShortCut.setElement(false, ids[0], 0); await espera(120); ck('vestido não esmaece', !falta(i) && !!ic(i) && qt(i) === '', [falta(i), qt(i)]); eq.getEquippedItems = antes;
	T.recebe(); await espera(120); T.pacotes.length = 0; ShortCut.removeAt(i); ck('tirar da barra esvazia e avisa', !ic(i) && T.pacotes.length === 1, T.pacotes);
	ck('habilidade nunca esmaece', hbs('.icon:not(.item)').length > 0 && !hbs('.icon.falta:not(.item)').length); ui.list.length = 0; ui.list.push(...guarda); it.count = 1; T.recebe(); HotBar.padrao(); await espera(60);
	return [...falhas, ...T.erros];
};
/** Arrastar esconde a dica do item e a da skill (#1794). Devolve as falhas. */
T.testaArrasto = async () => {
	const falhas = [], ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); };
	T.casos = 0; T.erros.length = 0; HotBar.configura({ rows: 2, cols: 12, trava: false }); T.recebe(); await espera(100);
	const L = ShortCut.getList(), it = slot(L.findIndex(s => s && !s.isSkill && s.ID === ids[0])).querySelector('.icon'), sk = slot(L.findIndex(s => s?.isSkill)).querySelector('.icon');
	const di = () => { const b = document.getElementById('ItemTooltip')?.shadowRoot.querySelector('.group'); return !!b && b.style.display === 'block'; }, ds = () => !!document.getElementById('HoverCard')?.shadowRoot.querySelector('.hc.on:not(.pin)');
	const ev = (no, tipo, buttons = 0) => { const r = no.getBoundingClientRect(), o = { bubbles: true, composed: true, cancelable: true, clientX: r.left + 9, clientY: r.top + 9, buttons, button: 0 }; no.dispatchEvent(tipo.startsWith('pointer') ? new PointerEvent(tipo, { ...o, pointerType: 'mouse' }) : tipo.startsWith('drag') || tipo === 'drop' ? new DragEvent(tipo, { ...o, dataTransfer: new DataTransfer() }) : new MouseEvent(tipo, o)); };
	const passa = (no, b = 0) => { ev(no, 'pointermove', b); ev(no, 'mouseover', b); ev(no, 'mousemove', b); }, aperta = no => { ev(no, 'pointerdown', 1); ev(no, 'mousedown', 1); }, solta = no => { ev(no, 'pointerup'); ev(no, 'mouseup'); }, sai = () => { passa(document.body); };
	for (const [nome, no, dica, outra] of [['item', it, di, sk], ['skill', sk, ds, it]]) {
		sai(); passa(no); ck(`${nome}: a dica abre`, dica()); aperta(no); if (nome === 'skill') ck('skill: some ao apertar', !dica()); passa(no.querySelector('.img'), 1); if (nome === 'skill') ck('skill: não reabre com o botão apertado', !dica());
		ev(no, 'dragstart', 1); ck(`${nome}: arrastando, some`, !di() && !ds()); passa(no.querySelector('.img'), 1); passa(outra, 1); ck(`${nome}: nenhuma abre no caminho`, !di() && !ds()); ev(no, 'dragend'); sai(); passa(no); ck(`${nome}: depois de soltar, volta`, dica());
		sai(); ev(no, 'dragstart', 1); passa(no); ck(`${nome}: sem dragend, o mouse solto libera`, dica()); ev(no, 'dragend'); sai();
	}
	HotBar.configura({ trava: true }); aperta(it); ev(it, 'dragstart', 1); solta(it); sai(); passa(it); ck('barra travada: a dica volta', di()); sai(); HotBar.padrao(); await espera(60);
	return [...falhas, ...T.erros];
};
/** Menu do botão direito no espaço: tecla, opções do item e remover (#1795). Devolve as falhas. */
T.testaEspaco = async () => {
	const falhas = [], ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); };
	HubTeclas.install(); installHotkeyCapture();
	const ret = n => n.getBoundingClientRect();
	T.casos = 0; T.erros.length = 0; HotBar.configura({ rows: 2, cols: 12, clique: false, trava: true }); T.recebe(); await espera(100); ItemMenu.registrar((it, onde) => [{ label: `extra ${onde}`, action() {} }], { lugar: 'meio' });
	const L = () => ShortCut.getList(), iItem = L().findIndex(s => s && !s.isSkill && s.ID === ids[1]), iSk = L().findIndex(s => s?.isSkill), iVazio = [...Array(9).keys()].find(k => !L()[k]?.ID), sh = () => document.getElementById('PopupMenuHost')?.shadowRoot, nivel = n => sh()?.querySelectorAll('.cm')[n], linhas = n => [...nivel(n)?.querySelectorAll('.mi') || []], acha = (n, re) => linhas(n).find(m => re.test(m.textContent));
	const abre = async (k, o = {}) => { const no = slot(k).querySelector('.icon .img, .icon') || slot(k), r = no.getBoundingClientRect(); no.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, clientX: r.left + 8, clientY: r.top + 8, button: 2, ...o })); await espera(20); }, entra = async m => { m.dispatchEvent(new MouseEvent('mouseenter')); await espera(10); };
	const tecla = async (code, o = {}) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true, ...o })); await espera(20); }, h = k => HubTeclas.get(`nat.${M.tecla(k)}`), caixa = n => { const r = ret(nivel(n)); return [r.left, r.top, r.width, r.height].map(Math.round).join(); };
	await abre(iItem); ck('item: abre o menu do espaço', PopupMenu.isOpen() && /slot/.test(nivel(0).querySelector('.t').textContent) && !!acha(0, /Tecla/) && !!acha(0, /Remover da barra/) && !!acha(0, /Barra de atalhos/), nivel(0)?.textContent); ck('cabe na tela e não cobre o mouse', ret(nivel(0)).bottom <= innerHeight && ret(nivel(0)).top >= 0, caixa(0));
	await entra(linhas(0)[0]); const sub = linhas(1).map(m => m.querySelector('.lb').textContent); ck('submenu do item', ['Ver detalhe', 'Usar', 'Favoritar', 'extra inventory', 'Guardar na Kafra', 'Regra de Auto Store…', 'Copiar'].every(x => sub.includes(x)), sub); ck('sem o que tira o item', !sub.some(x => /Descartar|Reciclar|Vender|lixo|Forja|Afixos/.test(x)), sub);
	T.usados.length = 0; acha(1, /^✋Usar/).click(); ck('Usar usa', T.usados.length === 1 && !PopupMenu.isOpen(), T.usados);
	// tecla
	await abre(iItem); const antes = h(iItem).key(), c0 = caixa(0), bt = () => sh().querySelector('.hk-record'), lp = () => sh().querySelector('.hk-clear'), av = () => sh().querySelector('.hk .av').textContent; ck('mostra a tecla de agora', bt().textContent === HubTeclas.label(antes, 'sem tecla'), bt().textContent);
	bt().click(); ck('gravando', isRecordingHotkey() && caixa(0) === c0, [c0, caixa(0)]); await tecla('F11', { ctrlKey: true }); ck('gravou', h(iItem).key()?.code === 'F11' && h(iItem).key().ctrl && bt().textContent === 'Ctrl+F11' && PopupMenu.isOpen(), [h(iItem).key(), bt().textContent]); ck('a barra mostra na hora', slot(iItem).dataset.k === 'C+F11', slot(iItem).dataset.k);
	bt().click(); await tecla('Escape'); ck('Esc só desiste da gravação', PopupMenu.isOpen() && !isRecordingHotkey() && h(iItem).key()?.code === 'F11'); PopupMenu.close();
	const outro = L().findIndex((s, k) => k < 9 && k !== iItem); h(outro).set({ code: 'F10', alt: false, ctrl: true, shift: false }); await abre(iItem); bt().click(); await tecla('F10', { ctrlKey: true }); ck('repetida: pergunta, sem mudar de tamanho', /já é de/.test(av()) && h(iItem).key().code === 'F11' && caixa(0) === c0, [av(), c0, caixa(0)]); bt().click(); ck('2º clique troca', h(iItem).key().code === 'F10' && !h(outro).key(), [h(iItem).key(), h(outro).key()]);
	lp().click(); ck('limpar', !h(iItem).key() && bt().textContent === 'sem tecla' && !slot(iItem).dataset.k && caixa(0) === c0, bt().textContent); bt().click(); PopupMenu.close(); ck('fechar o menu desiste da gravação', !isRecordingHotkey()); h(iItem).reset?.(); h(outro).reset?.();
	// skill, vazio, acabou, vestido, losango
	await abre(iSk); await entra(linhas(0)[0]); ck('skill: Usar e Ver descrição', !!acha(1, /Usar/) && !!acha(1, /Ver descrição/), nivel(1)?.textContent); PopupMenu.close();
	await abre(iVazio); ck('vazio: tecla e as da barra, sem Remover', !!acha(0, /Tecla/) && !acha(0, /Remover/) && !!acha(0, /Tema/), nivel(0)?.textContent); acha(0, /Travada/).click(); ck('opção da barra não fecha', PopupMenu.isOpen() && !HotBar.config().trava && sh().querySelectorAll('.hk-record').length === 1); PopupMenu.close();
	const ix = ui.list.findIndex(x => x.ITID === ids[1]), it = ui.list.splice(ix, 1)[0]; ui.onUpdateItem(ids[1], 0); await espera(120); await abre(iItem); await entra(linhas(0)[0]); ck('acabou: opções sem usar', /acabou/.test(linhas(0)[0].textContent) && !!acha(1, /extra slot/) && !acha(1, /Usar/), nivel(1)?.textContent); PopupMenu.close(); await abre(iItem, { shiftKey: true }); ck('Shift no que acabou abre o menu', PopupMenu.isOpen()); PopupMenu.close();
	const eq = Equipment.getUI(), eqs = eq.getEquippedItems; eq.getEquippedItems = () => [{ ...it, WearState: 2 }]; await abre(iItem); await entra(linhas(0)[0]); ck('vestido: Desequipar', !!acha(1, /Desequipar/) && !acha(1, /Kafra/), nivel(1)?.textContent); PopupMenu.close(); eq.getEquippedItems = eqs; ui.list.splice(ix, 0, it); ui.onUpdateItem(ids[1], it.count); await espera(100);
	HotBar.configura({ meio: 'ap' }); await espera(40); await abre(M.MEIO); ck('losango também tem', /losango/.test(nivel(0)?.querySelector('.t').textContent || '') && !!acha(0, /Tecla/), nivel(0)?.textContent); PopupMenu.close(); HotBar.configura({ meio: 'auto' });
	// remover
	T.pacotes.length = 0; await abre(iItem); acha(0, /Remover/).click(); ck('remover esvazia, avisa o servidor e deixa o item', !L()[iItem].ID && !slot(iItem).querySelector('.icon') && T.pacotes.length === 1 && ui.list.includes(it), T.pacotes); await abre(iItem); ck('depois, menu de vazio', !acha(0, /Remover/)); PopupMenu.close();
	await abre(iSk); acha(0, /Remover/).click(); ck('remover skill', !L()[iSk].ID && !slot(iSk).hasAttribute('data-tip-skill')); globalThis.__itemMenuExtras.pop(); T.recebe(); HotBar.padrao(); await espera(60);
	return [...falhas, ...T.erros];
};
/** Até 18 colunas (#1796). Devolve as falhas. */
T.testaColunas = async () => {
	const falhas = [], ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); };
	T.casos = 0; T.erros.length = 0; HotBar.padrao(); HotBar.configura({ rows: 4, cols: 18, trava: false }); const cheia = Array.from({ length: 38 }, (_, k) => (k < 37 ? { isSkill: true, ID: 46, count: k % 10 + 1 } : { isSkill: 0, ID: 0, count: 0 })), nada = Array.from({ length: 38 }, () => ({ isSkill: 0, ID: 0, count: 0 }));
	ShortCut.setList(nada); ShortCut.setExtra(cheia); await espera(150); const vis = () => [...ShortCut.getRoot().querySelectorAll('.container')].filter(n => !n.hidden), L = ShortCut.getList();
	ck('72 espaços à vista', vis().length === 72, vis().length); ck('cada posição do servidor no seu espaço', cheia.slice(0, 37).every((s, k) => L[38 + k].ID === 46 && L[38 + k].count === s.count)); ck('todos com ícone', vis().filter(n => Number(n.dataset.index) >= 38).every(n => n.querySelector('.icon')));
	const r = vis().map(n => n.getBoundingClientRect()); ck('nada se cobre', !r.some((a, i) => r.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)));
	T.pacotes.length = 0; ShortCut.removeAt(74); ck('o último avisa o servidor', T.pacotes.length === 1 && !L[74].ID, T.pacotes);
	HubTeclas.install(); const h = HubTeclas.get('nat.F5_37'), h1 = HubTeclas.get('nat.F5_14'); ck('teclas com o nome certo', h?.entry.label === 'Barra 4, slot 18' && h1?.entry.label === 'Barra 1, slot 13' && !h.key(), [h?.entry.label, h1?.entry.label]); h.set({ code: 'F9', alt: true, ctrl: false, shift: false }); await espera(30); ck('tecla aparece no espaço', vis().find(n => n.dataset.index === '74').dataset.k === 'A+F9', vis().find(n => n.dataset.index === '74').dataset.k); h.reset();
	ShortCut.setList(nada); ShortCut.setExtra(cheia); HotBar.configura({ cols: 12 }); await espera(40); ck('voltar a 12 só esconde', vis().length === 48 && L[60].ID === 46, vis().length); HotBar.configura({ cols: 18 }); await espera(40); ck('e o atalho está lá', vis().length === 72 && !!vis().find(n => n.dataset.index === '60').querySelector('.icon'));
	const no = vis().find(n => n.dataset.index === '74'), q = no.getBoundingClientRect(); no.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, clientX: q.left + 4, clientY: q.top + 4, button: 2 })); await espera(20); const sh = document.getElementById('PopupMenuHost').shadowRoot, barra = [...sh.querySelectorAll('.mi')].find(m => /Barra de atalhos/.test(m.textContent)); if (barra) { barra.dispatchEvent(new MouseEvent('mouseenter')); await espera(20); }
	const linha = re => [...sh.querySelectorAll('.mi.st')].find(m => re.test(m.textContent)), col = linha(/Colunas/), lin = linha(/Linhas/); ck('menu: Colunas e Linhas', col?.querySelector('output').textContent === '18' && col.querySelector('.up').disabled && lin?.querySelector('output').textContent === '4', sh.textContent.slice(-300)); col?.querySelector('.dn').click(); lin?.querySelector('.dn').click(); await espera(30); ck('muda na hora e o menu fica', HotBar.config().cols === 17 && HotBar.config().rows === 3 && PopupMenu.isOpen() && vis().length === 51, [HotBar.config().cols, vis().length]); PopupMenu.close();
	T.recebe(); HotBar.padrao(); await espera(60); return [...falhas, ...T.erros];
};
/** FPS na barra (#1798). Devolve as falhas. */
/** Botão direito nos buffs → Lugar: troca na hora e o menu continua aberto (#1788). */
T.testaLugar = async () => {
	const ruins = [], ck = (n, ok, x) => { T.casosLugar++; if (!ok) ruins.push([n, x]); }, passa = () => new Promise(r => setTimeout(r, 40)); T.casosLugar = 0;
	PopupMenu.open(600, 300, () => [{ title: 'Buffs' }, ...WidgetSize.entries('StatusIcons')]); await passa();
	const cms = () => [...document.getElementById('PopupMenuHost').shadowRoot.querySelectorAll('.cm')], linha = (c, x) => [...c.querySelectorAll('.mi')].find(n => n.textContent.includes(x)); linha(cms()[0], 'Lugar').click(); await passa();
	for (const x of ['Solta', 'Na lateral direita', 'Na barra de atalhos']) { linha(cms()[1], x).click(); await passa(); ck(`${x}: menu aberto`, cms().length === 2, cms().length); ck(`${x}: marcado, só ele`, /✓/.test(linha(cms()[1], x).textContent) && [...cms()[1].querySelectorAll('.mi')].filter(n => /✓/.test(n.textContent)).length === 1); }
	PopupMenu.close(); return ruins;
};
T.testaFps = async () => {
	const falhas = [], ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); }, r = Renderer, n = () => ShortCut.getRoot().querySelector('.fps'), f = () => r.renderCallbacks.find(x => x.name === 'quadro' || x.name.startsWith('quadro')), rc = x => x.getBoundingClientRect();
	T.casos = 0; T.erros.length = 0; HotBar.padrao(); const teto = r.frameLimit; r.frameLimit = 120; T.teleporte(); await espera(80); ck('ligado, contando uma vez só', !n().hidden && !!f() && r.renderCallbacks.filter(x => x === f()).length === 1, r.renderCallbacks.length);
	const passo = f(); r.stop(passo); let t = Math.max(r.tick, performance.now(), Date.now()) + 5000; const roda = (fps, s) => { for (let k = 0; k < fps * s; k++) { passo(t); t += 1000 / fps; } }, x0 = JSON.stringify(rc(n())); roda(120, 8); const alvo = Number(/de (\d+)/.exec(n().title)?.[1]) || 120; roda(alvo, 2); ck('no teto, sem cor', Math.abs(n().querySelector('b').textContent - alvo) <= 1 && !n().dataset.e && /Menor neste mapa/.test(n().title), [n().textContent, n().dataset.e, n().title]);
	roda(alvo / 2, 3); ck('metade: aviso', n().dataset.e === 'baixo', [n().textContent, n().dataset.e]); roda(alvo / 5, 3); ck('muito baixo', n().dataset.e === 'ruim', n().textContent); ck('nada sai do lugar', JSON.stringify(rc(n())) === x0, [x0, rc(n())]);
	r.render(passo); for (const [rows, cols] of [[1, 12], [2, 18], [4, 9]]) { HotBar.configura({ rows, cols }); await espera(30); const q = rc(n()), tr = rc(ShortCut.getRoot().querySelector('.trava')), sl = hbs('.container:not([hidden])').map(rc); ck(`${rows} × ${cols}: ao lado do cadeado, sem encostar`, q.right <= tr.left - 5 && Math.abs((q.top + q.bottom) - (tr.top + tr.bottom)) < 3 && q.left >= 0 && tr.right <= Math.min(...sl.map(s => s.left)) + 1 && n().scrollWidth <= n().clientWidth, [q, tr, n().scrollWidth]); }
	HotBar.configura({ fps: false }); ck('desligado: some e para de contar', n().hidden && !f()); HotBar.configura({ fps: true }); ck('ligado de novo', !n().hidden && !!f()); HotBar.configura({ rows: 0 }); ck('barra escondida não conta', !f()); HotBar.configura({ rows: 2, cols: 12 });
	Fps.toggle(false); ck('Gráficos desliga', !HotBar.config().fps && Fps._host.style.display === 'none'); Fps.toggle(true); ck('Gráficos liga', HotBar.config().fps && Fps._host.style.display === ''); ck('o widget do jogo não existe mais', !document.getElementById('FPS') && !UIManager.components.FPS);
	r.frameLimit = teto; HotBar.padrao(); return [...falhas, ...T.erros];
};
/** Arrastar move, em vez de copiar (#1800). Devolve as falhas. */
T.testaMove = async () => {
	const falhas = [], ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); };
	T.casos = 0; T.erros.length = 0; HotBar.configura({ rows: 4, cols: 18, trava: false }); T.recebe(); await espera(120);
	const L = ShortCut.getList(), ic = k => slot(k).querySelector('.icon'), foto = () => L.map(s => (s?.ID ? `${s.isSkill ? 's' : 'i'}${s.ID}` : '')), quantos = q => foto().filter(x => x === q).length;
	const leva = async (de, para) => { const dt = new DataTransfer(), ev = (no, tipo) => no.dispatchEvent(new DragEvent(tipo, { bubbles: true, composed: true, cancelable: true, dataTransfer: dt })), o = ic(de); T.pacotes.length = 0; ev(o, 'dragstart'); ev(slot(para), 'dragover'); ev(slot(para), 'drop'); if (o.isConnected) ev(o, 'dragend'); await espera(120); };
	const iItem = L.findIndex((s, k) => k < 9 && s?.ID && !s.isSkill && ic(k)), iSk = L.findIndex((s, k) => k < 36 && s?.isSkill && ic(k) && foto().filter(x => x === `s${s.ID}`).length === 1), vagos = [...Array(9).keys()].map(k => 27 + k).filter(k => !L[k]?.ID);
	ck('tem o que arrastar', iItem >= 0 && iSk >= 0 && vagos.length > 2, [iItem, iSk, vagos, foto()]);
	for (const [nome, de, para] of [['item para outra barra', iItem, vagos[0]], ['skill para outra barra', iSk, vagos[1]], ['item para a coluna 18', vagos[0], M.indice(3, 17)], ['skill para a coluna 13', vagos[1], M.indice(0, 12)]]) {
		const q = foto()[de], n = quantos(q); await leva(de, para); ck(`${nome}: saiu e chegou`, foto()[para] === q && !foto()[de] && !ic(de) && !!ic(para) && quantos(q) === n, [q, de, para, foto()[de], foto()[para]]); ck(`${nome}: servidor avisado dos dois`, T.pacotes.length === 2, T.pacotes); ck(`${nome}: sem dica no vazio`, !slot(de).hasAttribute('data-tip-skill'));
	}
	const a = M.indice(3, 17), b = M.indice(0, 12), qa = foto()[a], qb = foto()[b]; await leva(a, b); ck('em cima de outro: trocam', foto()[a] === qb && foto()[b] === qa && !!ic(a) && !!ic(b), [foto()[a], foto()[b]]); ck('a dica da skill vai junto', slot(a).hasAttribute('data-tip-skill') && !slot(b).hasAttribute('data-tip-skill'));
	const antes = foto().join(); await leva(a, a); ck('solto no mesmo lugar: nada muda', foto().join() === antes && !T.pacotes.length && !ic(a).classList.contains('hide'), T.pacotes);
	Renderer.tick = Date.now(); ShortCut.setSkillDelay(L[a].ID, 9000); await leva(a, vagos[0]); ck('a recarga vai com a skill', !!slot(vagos[0]).querySelector('.cooldown-overlay') && !slot(a).querySelector('.cooldown-overlay')); ShortCut.setSkillDelay(L[vagos[0]].ID, 0);
	const dt = new DataTransfer(); dt.setData('Text', JSON.stringify({ type: 'item', from: 'Inventory', data: { ITID: ids[3] } })); const n3 = quantos(`i${ids[3]}`); slot(vagos[2]).dispatchEvent(new DragEvent('drop', { bubbles: true, composed: true, cancelable: true, dataTransfer: dt })); await espera(80); ck('da mochila continua pondo', foto()[vagos[2]] === `i${ids[3]}` && quantos(`i${ids[3]}`) === n3 + 1, [foto()[vagos[2]], n3]);
	HotBar.padrao(); T.recebe(); await espera(60); return [...falhas, ...T.erros];
};
document.title = 'pronto';
