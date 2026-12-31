import Configs from 'Core/Configs.js';
import PACKETVER from 'Network/PacketVerManager.js';
import Client from 'Core/Client.js';
import Session from 'Engine/SessionStorage.js';
import Renderer from 'Renderer/Renderer.js';
import Mouse from 'Controls/MouseEventHandler.js';
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import Escape from 'UI/Components/Escape/Escape.js';
import MenuEsc from 'UI/Components/MenuEsc/MenuEsc.js';
import { installHotkeyCapture } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import HudUso from 'UI/Components/HudButtonDock/HudUso.js';
import BattleMode from 'Controls/BattleMode.js';
import HudButtonDock, { settings } from 'UI/Components/HudButtonDock/HudButtonDock.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import Cursor from 'UI/CursorManager.js';
import { ensureDeps } from 'UI/GUI/GUIDeps.js';
import JanelaHub from 'UI/Components/JanelaHub/JanelaHub.js';

Configs.set?.('packetver', 20221005); PACKETVER.value = 20221005;
for (const k of ['enableBank', 'enableAchievements', 'enableCheckAttendance']) Configs.set?.(k, true);
Client.loadFile = (n, ok, nao) => { nao?.('sem arquivo'); return null; };
Session.Entity = { job: 4257, clevel: 275, joblevel: 60, position: [100, 100, 0], display: { name: 'Dearlord' }, money: 52226444, life: {} };
const tela = () => { Renderer.width = Mouse.screen.width = innerWidth; Renderer.height = Mouse.screen.height = innerHeight; };
tela(); addEventListener('resize', tela);
const T = window.T = { UiTheme, Escape, MenuEsc, HudButtonDock, JanelaHub, UIManager, PopupMenu, settings, erros: [], abriu: [] };
addEventListener('error', e => T.erros.push(`${e.message} ${String(e.error?.stack).split('\n').slice(1, 4).join(' <')}`));
addEventListener('unhandledrejection', e => T.erros.push(String(e.reason?.stack || e.reason)));
T.Cursor = Cursor; T.Mouse = Mouse; ensureDeps();
const abreSub = e => (typeof e?.submenu === 'function' ? e.submenu() : e?.submenu);   // submenu em função (#1788)
const espera = ms => new Promise(ok => setTimeout(ok, ms));

// janelas do jogo de mentira, onde a de verdade não veio junto: só contam que abriram
const NATIVAS = ['Equipment', 'Inventory', 'TrocaPersonagem', 'WorldMap', 'PartyFriends', 'Guild', 'Emoticons', 'ChatRoomCreate', 'Navigation', 'Bank', 'Rodex', 'Achievement', 'CheckAttendance', 'Reputation', 'AdventureGuide'];
for (const n of NATIVAS) { UIManager.components[n] = { name: n, toggle() { T.abriu.push(n); }, ...(/Navigation|Rodex|Reputation|AdventureGuide/.test(n) ? {} : { onShortCut(k) { T.abriu.push(`${n}:${k.cmd}`); } }) }; }
// módulos de mentira, com os nomes de verdade; metade sem z-index na CSS deles, como no jogo (#1766)
const MODULOS = ['Auto Caça', 'Selos', 'Mercado Central', 'Oficina de afixos', 'Caçadas', 'Bounty', 'Auto Sell', 'Auto Store', 'Warehouse Manager · Kafra', 'Observatório', 'Central de Reciclagem', 'Oficina de Cartas', 'Forja', 'Bestiário',
	'Legado de classes', 'Arsenal', 'Compêndio', 'Guia de Quests', 'Álbum de Cartas', 'Bossnia', 'Atlas de mapas', 'Campo de Treino', 'Medidor de DPS', 'Alquimia', 'Cozinha', 'Armário de visuais', 'Banco de itens', 'Ferreiro', 'Tecelão', 'Dungeons', 'Tudo que eu tenho', 'Viagem', 'Halloween Town'];
T.mod = MODULOS.map((label, i) => {
	const n = `Mod${i}Icon`, c = new GUIComponent(n, `:host{${i % 2 ? 'z-index:60;' : ''}width:48px;height:48px}${i % 3 ? '' : 'svg{pointer-events:none}'}`);
	// no jogo há dois tipos: uns embrulham o botão num #NomeIcon, os outros são o botão direto (#1783: só o primeiro mudava de tamanho)
	const botao = `<button class="ui-hudbtn" title="${label}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><path d="M12 4v16M4 12h16"/></svg></button>`;
	c.render = () => i % 2 ? botao : `<div id="${n}">${botao}</div>`;
	c.init = function () { this.getRoot().querySelector('button').addEventListener('click', () => T.abriu.push(label)); };
	c.needFocus = false;
	UIManager.addComponent(c);
	HudButtonDock.register({ icon: c, label, rank: i + 1 });
	return c;
});
T.entra = () => { for (const c of T.mod) c.append(); if (!Escape.__active) { Escape.append(); Escape._host.style.display = 'none'; } };
T.teleporte = () => { for (const c of Object.values(UIManager.components)) if (c?.__active && c._host) c.remove(); T.entra(); };
(globalThis.__escTiles ||= []).push(() => ({ id: 'loot', c: 'item', l: 'Contador de Loot', i: 'bag', run: () => T.abriu.push('loot') }));
installHotkeyCapture();
Escape.prepare(); settings.prepare(); T.entra();

// ---------------------------------------------------------------- mouse de mentira
const manda = (n, tipo, x, y, mais = {}) => n.dispatchEvent(new (tipo.startsWith('pointer') ? PointerEvent : MouseEvent)(tipo, { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', ...mais }));
const meio = n => { const r = n.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const arrasta = async (n, x1, y1) => { const [x, y] = meio(n); manda(n, 'pointerdown', x, y); for (let i = 1; i <= 5; i++) { manda(n, 'pointermove', x + (x1 - x) * i / 5, y + (y1 - y) * i / 5, { buttons: 1 }); } manda(n, 'pointerup', x1, y1); await espera(320); };
const R = () => UIManager.components.HudRadial.getRoot(), rq = s => R().querySelector(s), rqs = s => [...R().querySelectorAll(s)];
// aba em segundo plano congela as transições, e as posições medidas ficariam no começo delas
const semAnimar = c => { const r = c?.getRoot?.(); if (r && !r.querySelector('[data-t]')) { const st = document.createElement('style'); st.dataset.t = ''; st.textContent = '*{transition:none!important;animation:none!important}'; r.append(st); } };
T.edita = async kind => { settings.append(); settings.refresh(); settings.qual = kind === 'full' ? 'full' : 'radial'; settings.pick('botoes'); settings.getRoot().querySelector(`[data-edita="${kind}"]`).click(); semAnimar(UIManager.components.HudRadial); await espera(500); };
const naLista = id => rqs('.tb').find(b => b.dataset.id === id), prefs = () => JSON.parse(localStorage.HudButtonDock || '{}');
const visivel = id => host(id) && host(id).style.display !== 'none', isShown = id => HudButtonDock.listas().grid.shown.includes(id) && !!host(id);
const host = id => { const e = UIManager.components[`Hud_${id.replace(/\W+/g, '_')}_Icon`]; return e?._host; };

/** Catálogo, lista Disponíveis, radiais e Sempre aberta. Devolve as falhas. */
T.testa = async () => {
	const falhas = [], ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); };
	T.casos = 0; T.abriu.length = 0;
	HudButtonDock.update({ mode: 'radial', corner: 'bottom-right', anchorX: 15, anchorY: 17 });
	ck('quem é de fora só recebe os módulos', HudButtonDock.ordered().length === MODULOS.length + 1, HudButtonDock.ordered().length);
	for (const kind of ['quarter', 'full']) {
		await T.edita(kind);
		const total = Number(rq('.tcount').textContent), tray = rq('.tray'), r = tray.getBoundingClientRect();
		ck(`${kind}: a lista cabe na tela`, r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, r);
		for (const id of ['nat:Inventory:TOGGLE', 'nat:Bank:TOGGLE', 'nat:Rodex:TOGGLE', 'nat:Navigation:TOGGLE', 'nat:Achievement:TOGGLE', 'nat:CheckAttendance:TOGGLE', 'nat:Reputation:TOGGLE', 'nat:AdventureGuide:TOGGLE', 'loot', 'look', 'gfx']) ck(`${kind}: tem ${id}`, !!naLista(id) || rqs('.it').some(x => x.dataset.id === id), total);
		// busca e categorias
		const b = rq('.busca'), poe = v => { b.value = v; b.dispatchEvent(new Event('input', { bubbles: true })); };
		poe('NAVEGACAO'); ck(`${kind}: busca sem acento`, rqs('.tb').length === 1 && rqs('.tb')[0].dataset.id === 'nat:Navigation:TOGGLE', rqs('.tb').map(x => x.dataset.id));
		poe('zzz'); ck(`${kind}: busca vazia avisa`, rq('.empty').classList.contains('show')); poe('');
		rq('[data-cat="cfg"]').click(); ck(`${kind}: categoria`, rqs('.tb').length > 5 && !naLista('nat:Bank:TOGGLE'), rqs('.tb').length); rq('[data-cat=""]').click();
		const antes = [r.width, r.height]; poe('ban'); const r2 = rq('.tray').getBoundingClientRect(); ck(`${kind}: filtrar não muda o tamanho`, r2.width === antes[0] && r2.height === antes[1], [antes, r2]); poe('');
		// mover pelo título e continuar lá na próxima vez
		await arrasta(rq('.tray .hd h3'), 420, 200); const at = rq('.tray').getBoundingClientRect();
		if (kind === 'quarter') { ck('a lista anda', Math.abs(at.left - r.left) > 20 && Math.abs(at.top - r.top) > 20, [r.left, at.left]); T.at = at; } else ck('a lista abre onde foi deixada', Math.abs(r.left - T.at.left) < 1 && Math.abs(r.top - T.at.top) < 1, [T.at.left, r.left]);
		// tirar pelo "−" e completar de novo
		const tira = () => { for (const n of [8, 9, 10, 11, 12]) rqs('.it.inslot').find(x => x.dataset.id === `Mod${n}Icon`)?.querySelector('.rm').click(); };
		tira(); const vazias = rqs('.slot.show.empty').length; ck(`${kind}: o − esvazia`, vazias >= 5 && !!naLista('Mod9Icon'), vazias);
		rq('.b-fill').click(); await espera(30); ck(`${kind}: Completar enche com módulos`, rqs('.slot.show.empty').length <= Math.max(0, vazias - 5) && !rqs('.it.inslot').some(x => /^nat:/.test(x.dataset.id)), rqs('.slot.show.empty').length);
		for (const n of [8, 9, 10, 11, 12]) rqs('.it.inslot').find(x => x.dataset.id === `Mod${n}Icon`)?.querySelector('.rm').click();
		await espera(300);
		// arrastar da lista para uma vaga vazia, trocar com uma ocupada e tirar
		const vaga = rqs('.slot.show.empty')[0], alvo = meio(vaga); await arrasta(naLista('nat:Bank:TOGGLE'), ...alvo);
		ck(`${kind}: foi para a vaga`, rqs('.it.inslot').some(x => x.dataset.id === 'nat:Bank:TOGGLE') && !naLista('nat:Bank:TOGGLE'));
		const cheia = rqs('.it.inslot.show').find(x => x.dataset.id === 'Mod2Icon'); await arrasta(naLista('nat:Rodex:TOGGLE'), ...meio(cheia));
		ck(`${kind}: ocupada troca e a outra volta para a lista`, rqs('.it.inslot').some(x => x.dataset.id === 'nat:Rodex:TOGGLE') && !!naLista('Mod2Icon'));
		const sai = rqs('.it.inslot.show').find(x => x.dataset.id === 'Mod3Icon'); await arrasta(sai, ...meio(rq('.tray .bd'))); ck(`${kind}: volta para a lista`, !!naLista('Mod3Icon'));
		// toque: marca e põe
		const li = naLista('loot'); li.scrollIntoView?.({ block: 'nearest' }); const [lx, ly] = meio(li); manda(li, 'pointerdown', lx, ly); manda(li, 'pointerup', lx, ly);
		const outra = rqs('.slot.show.empty')[0]; outra.click(); await espera(50); ck(`${kind}: toque e toque`, rqs('.it.inslot').some(x => x.dataset.id === 'loot'));
		rq('.b-save').click(); await espera(400);
		ck(`${kind}: guardado`, ['nat:Bank:TOGGLE', 'nat:Rodex:TOGGLE', 'loot'].every(id => prefs().radial[kind].includes(id)), prefs().radial[kind]);
		ck(`${kind}: ícone de verdade`, !!host('nat:Bank:TOGGLE')?.isConnected);
	}
	// abrir pelo radial ¼
	document.getElementById('AtalhosIcon').shadowRoot.querySelector('button').click(); await espera(400);
	const hb = host('nat:Bank:TOGGLE'); if (!hb) return [...falhas, ...T.erros]; ck('aparece no radial', hb.style.display !== 'none' && hb.style.width === '56px' && parseFloat(hb.style.left) > innerWidth / 2, hb.style.cssText);
	hb.shadowRoot.querySelector('button').click(); await espera(300); ck('abre o Banco', T.abriu.includes('Bank:TOGGLE'), T.abriu);
	MenuEsc.show(); await espera(80); const tl = [...Escape.getRoot().querySelectorAll('.tile')].map(x => x.dataset.id); ck('o Menu Esc mostra cada botão uma vez', tl.length > 60 && new Set(tl).size === tl.length && tl.includes('nat:Bank:TOGGLE') && !tl.includes('hud:nat:Bank:TOGGLE'), tl.length); MenuEsc.hide(); await espera(50);
	// sempre aberta: marcar na lista da configuração
	// os testes daqui valem para a lista que não recolhe, em quadrados grandes; a que recolhe tem os dela em T.testaLista (#1784)
	HudButtonDock.update({ mode: 'open', columns: 6 }); HudButtonDock.configura({ forma: 'grande', recolhe: false }); await espera(50);
	const n0 = HudButtonDock.area(), marca = (id, q = 'open') => { settings.append(); settings.qual = q; settings.pick('botoes'); const l = [...settings.getRoot().querySelectorAll('.entry')].find(e => e.querySelector('.ui-check')?.textContent.trim().startsWith(id)); const i = l?.querySelector('input'); if (i) { i.checked = !i.checked; i.dispatchEvent(new Event('change', { bubbles: true })); } return !!i; };
	ck('escondido até marcar', host('loot').style.display === 'none', host('loot').style.display);
	ck('linha na configuração', marca('Contador de Loot') && marca('Correio') && marca('Conquistas')); await espera(80);
	const vis = ['loot', 'nat:Rodex:TOGGLE', 'nat:Achievement:TOGGLE'].map(host); ck('na tela', vis.every(h => h?.style.display === '' && h.getBoundingClientRect().width === 70), vis.map(h => h?.style.cssText));
	const lugares = [...T.mod.map(c => c._host), ...vis, document.getElementById('MenuEscIcon')].map(h => { const q = h.getBoundingClientRect(); return `${q.left},${q.top}`; }); ck('um em cada lugar', new Set(lugares).size === lugares.length, lugares.length);
	ck('todos na mesma camada', [...T.mod.map(c => c._host), ...vis].every(h => getComputedStyle(h).zIndex >= 40 && getComputedStyle(h).zIndex <= 49));
	ck('a área cresce', HudButtonDock.area().top <= n0.top);
	settings.remove?.();
	// menu do botão direito, tamanho, colunas, lugar e tema (#1783)
	const icone = T.mod[4]._host, item = (id, l) => HudButtonDock.menuEntries(id).find(x => x.label === l), ret = h => h.getBoundingClientRect(), visiveis = () => [...T.mod.map(c => c._host), document.getElementById('MenuEscIcon'), ...['loot', 'nat:Rodex:TOGGLE', 'nat:Achievement:TOGGLE'].map(host)].filter(h => h.style.display !== 'none');
	const a100 = HudButtonDock.area(), r100 = ret(icone);
	for (const n of [150, 70, 200, 100]) {
		item('Mod4Icon', 'Tamanho').stepper.set(n); await espera(40);
		const r = ret(icone), a = HudButtonDock.area(), dentro = icone.shadowRoot.querySelector('button').getBoundingClientRect();
		ck(`${n}%: botão`, Math.abs(r.width - r100.width * n / 100) < 1 && Math.abs(dentro.width - r.width) < 1.5, [r.width, dentro.width]);
		ck(`${n}%: área`, Math.abs((a.right - a.left) - (a100.right - a100.left) * n / 100) < 2 && Math.abs(a.right - a100.right) < 1 && Math.abs(a.bottom - a100.bottom) < 1, [a, a100]);
		const fora = visiveis().filter(h => { const x = ret(h), y = ret(h.shadowRoot.querySelector('button')); return ['left', 'top', 'right', 'bottom'].some(k => Math.abs(x[k] - y[k]) > 1); });
		ck(`${n}%: todo botão do tamanho do seu lugar`, !fora.length, fora.map(h => h.id));
		const l = visiveis().map(ret); ck(`${n}%: ninguém por cima de ninguém`, l.every((x, i) => l.every((y, j) => i === j || x.right <= y.left + 1 || y.right <= x.left + 1 || x.bottom <= y.top + 1 || y.bottom <= x.top + 1)), l.length);
		ck(`${n}%: tudo dentro da área`, l.every(x => x.left >= a.left - 1 && x.right <= a.right + 1 && x.top >= a.top - 1 && x.bottom <= a.bottom + 1), a);
	}
	item('Mod4Icon', 'Colunas').stepper.set(12); await espera(30); ck('colunas', HudButtonDock.area().right - HudButtonDock.area().left > a100.right - a100.left, HudButtonDock.area()); item('Mod4Icon', 'Colunas').stepper.set(6);
	item('Mod4Icon', 'Mudar de lugar').submenu[0].action(); await espera(30); ck('para o começo', HudButtonDock.ordered()[0].id === 'Mod4Icon', HudButtonDock.ordered()[0].id);
	item('Mod4Icon', 'Mudar de lugar').submenu[2].action(); ck('um para a frente', HudButtonDock.ordered()[1].id === 'Mod4Icon', HudButtonDock.ordered().slice(0, 3).map(e => e.id));
	item('Mod4Icon', 'Mudar de lugar').submenu[3].action(); ck('para o fim', !item('Mod4Icon', 'Mudar de lugar').submenu[0].disabled && item('Mod4Icon', 'Mudar de lugar').submenu[3].disabled);
	item('Mod4Icon', 'Tirar da lista').action(); await espera(30); ck('esconder', icone.style.display === 'none'); marca('Caçadas'); await espera(30); ck('volta pela lista', icone.style.display === ''); settings.remove?.();
	abreSub(item('Mod4Icon', 'Tema')).find(x => x.label === 'Marfim').action(); ck('tema em todos os botões', visiveis().every(h => h.dataset.uiSkin === 'ouro' && h.dataset.uiTheme === 'light')); abreSub(item('Mod4Icon', 'Tema'))[0].action();
	// cada tipo de menu com os seus botões e a sua ordem
	const lista = q => { settings.append(); settings.qual = q; settings.pick('botoes'); return [...settings.getRoot().querySelectorAll('.entry[data-id]')].map(e => e.dataset.id); };
	const g0 = lista('grid').join(), o0 = lista('open').join(), q0 = JSON.stringify(prefs().radial);
	ck('a lista abre na aba Botões, com quatro tipos', settings.getRoot().querySelectorAll('.qual button').length === 4 && !settings.getRoot().querySelector('.botoes').hidden);
	marca('Forja', 'open'); marca('Mochila', 'open'); await espera(30);
	ck('mudar a Sempre aberta não mexe na grade', lista('grid').join() === g0 && lista('open').join() !== o0 && lista('open').at(-1) === 'nat:Inventory:TOGGLE' && !lista('open').includes('Mod12Icon'), lista('open').slice(-3));
	marca('Bestiário', 'grid'); marca('Quests', 'grid'); await espera(30); const o1 = lista('open').join();
	ck('mudar a grade não mexe na Sempre aberta', !lista('grid').includes('Mod13Icon') && lista('grid').includes('nat:Quest:TOGGLE') && o1.includes('Mod13Icon') && !o1.includes('nat:Quest:TOGGLE'));
	ck('nem nos radiais', JSON.stringify(prefs().radial) === q0);
	settings.qual = 'grid'; settings.pick('botoes'); settings.getRoot().querySelector('.entry[data-id] [data-move="1"]').click(); ck('a ordem também é de cada uma', lista('grid')[1] === g0.split(',')[0] && lista('open').join() === o1, lista('grid').slice(0, 3));
	const ls = lista('open'), el = i => settings.getRoot().querySelectorAll('.entry[data-id]')[i], r2 = el(2).getBoundingClientRect(); await arrasta(el(0).querySelector('.ui-check'), r2.left + 60, r2.bottom - 3);
	ck('arrastar muda a ordem', lista('open').slice(0, 3).join() === [ls[1], ls[2], ls[0]].join(), [ls.slice(0, 3), lista('open').slice(0, 3)]);
	ck('arrastar pelo nome não desmarca', lista('open').length === ls.length);
	HudButtonDock.update({ mode: 'grid' }); await espera(30); ck('na grade vale a dela', T.mod[13]._host.style.display === 'none' && isShown('nat:Quest:TOGGLE')); HudButtonDock.update({ mode: 'open' }); await espera(30); ck('e na Sempre aberta a dela', T.mod[12]._host.style.display === 'none' && T.mod[13]._host.style.display === '' && !visivel('nat:Quest:TOGGLE'));
	marca('Forja', 'open'); marca('Mochila', 'open'); marca('Bestiário', 'grid'); marca('Quests', 'grid'); settings.remove?.(); await espera(30);
	icone.shadowRoot.querySelector('button').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, clientX: 900, clientY: 400 })); await espera(60);
	const mh = document.getElementById('PopupMenuHost'), tm = mh?.shadowRoot.textContent || ''; ck('o botão direito abre o menu', /Caçadas/.test(tm) && /Tamanho/.test(tm) && /Escolher os botões/.test(tm), tm.slice(0, 200)); T.PopupMenu.close?.();
	HudButtonDock.update({ mode: 'radial' }); ck('no radial não há tamanho nem colunas', item(undefined, 'Tamanho').disabled && !item(undefined, 'Colunas') && !!item(undefined, 'Editar o radial…')); ck('fora da Sempre aberta o botão volta ao tamanho normal', icone.style.getPropertyValue('--hud-k') === ''); HudButtonDock.update({ mode: 'open' }); await espera(30);
	T.teleporte(); await espera(100); ck('depois do teleporte', vis.every((h, i) => ['loot', 'nat:Rodex:TOGGLE', 'nat:Achievement:TOGGLE'].map(host)[i]?.isConnected), 0);
	marca('Contador de Loot'); await espera(50); ck('desmarcar tira', host('loot').style.display === 'none');
	settings.remove?.();
	return [...falhas, ...T.erros];
};

/** A Sempre aberta que recolhe (#1784): lugar do Menu, fixos parados, formatos, animação, edição na tela e configuração. `{ rapido }` = menos formatos. */
T.testaLista = async ({ formas = ['encaixe', 'losango', 'justo', 'icone', 'grande'] } = {}) => {
	const falhas = [], D = HudButtonDock, ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); };
	T.casos = 0; T.abriu.length = 0; T.erros.length = 0;
	const ic = id => (id === 'AtalhosIcon' ? document.getElementById(id) : (T.mod.find(c => c.name === id)?._host || host(id) || document.getElementById(id)));
	const bt = h => h.shadowRoot.querySelector('button.ui-hudbtn'), ret = h => { const q = h.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom].map(v => Math.round(v * 10) / 10); }, menu = () => ic('AtalhosIcon');
	const fim = () => document.getAnimations().forEach(a => { try { a.finish(); } catch { /* infinita */ } });
	const some = id => getComputedStyle(ic(id)).visibility === 'hidden', na = () => D.conta().ids.slice(1), F0 = ['Mod2Icon', 'Mod5Icon', 'Mod8Icon', 'Mod11Icon'];
	const zera = () => { const l = D.listas().open; l.fixos = [...F0]; l.order = []; l.hidden = []; l.shown = []; l.cel = null; l.outra = 0; D.update({ mode: 'open', columns: 9, flow: 'rows', corner: 'bottom-right', anchorX: 15, anchorY: 17 }); D.configura({ forma: 'encaixe', lado: 'linha', recolhe: true, aberta: true, sozinha: false, fundo: false, anim: 'onda', vel: 280, folga: 4, ic: 0, tc: 11 }); };
	zera(); await espera(60);
	for (const forma of formas) for (const lado of ['linha', 'coluna']) for (const canto of ['bottom-right', 'top-left']) for (const k of [100, 140]) {
		const nm = `${forma}, ${lado}, ${canto}, ${k}% `, los = /losango|encaixe/.test(forma);
		D.update({ corner: canto, anchorX: 15, anchorY: 17, columns: 9, rows: 7, flow: lado === 'linha' ? 'rows' : 'columns' }); D.configura({ forma, lado, aberta: true }); D.menuEntries('Mod4Icon').find(x => x.label === 'Tamanho').stepper.set(k); fim();
		const ids = na(), pos = Object.fromEntries(['AtalhosIcon', ...ids].map(i => [i, ret(ic(i))])), m = pos.AtalhosIcon, w = m[2] - m[0];
		ck(`${nm}todos na lista`, ids.length === T.mod.length + 1, ids.length);
		ck(`${nm}Menu no canto`, (canto.endsWith('right') ? Math.abs(innerWidth - 15 - m[2]) < 1 : Math.abs(m[0] - 15) < 1) && (canto.startsWith('bottom') ? Math.abs(innerHeight - 17 - m[3]) < 1 : Math.abs(m[1] - 17) < 1), m);
		const l = Object.entries(pos), livre = (a, b) => (los ? Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) >= w - .6 : a[2] <= b[0] + .6 || b[2] <= a[0] + .6 || a[3] <= b[1] + .6 || b[3] <= a[1] + .6);
		ck(`${nm}ninguém em cima de ninguém`, l.every(([i, a]) => l.every(([j, b]) => i === j || livre(a, b))));
		ck(`${nm}todo botão do tamanho do lugar`, l.every(([i, a]) => ret(bt(ic(i))).every((v, e) => Math.abs(v - a[e]) < 1.2)), l.filter(([i, a]) => !ret(bt(ic(i))).every((v, e) => Math.abs(v - a[e]) < 1.2)).map(x => x[0]));
		const torto = l.filter(([i]) => { const s = bt(ic(i)).querySelector('svg'), g = s.getBBox(), c = s.getScreenCTM(), q = ic(i).getBoundingClientRect(); return Math.abs(c.a * (g.x + g.width / 2) + c.e - q.left - q.width / 2) > .8 || (!/justo|grande/.test(forma) && Math.abs(c.d * (g.y + g.height / 2) + c.f - q.top - q.height / 2) > .8); });
		ck(`${nm}ícones no centro`, !torto.length, torto.map(x => x[0]));
		if (los) ck(`${nm}o mouse vale na forma, não na caixa`, l.every(([i, a]) => document.elementFromPoint((a[0] + a[2]) / 2, a[1] + (a[3] - a[1]) * .25) === ic(i)) && document.elementFromPoint(m[0] + 2, m[1] + 2) !== menu());
		const a = D.area(); ck(`${nm}área`, l.every(([, q]) => q[0] >= a.left - 1 && q[1] >= a.top - 1 && q[2] <= a.right + 1 && q[3] <= a.bottom + 1), a);
		bt(menu()).click(); void menu().offsetWidth; const an = document.getAnimations().length; fim();
		ck(`${nm}recolhe com animação`, an >= ids.length - F0.length, an);
		ck(`${nm}só os fixos ficam`, ids.every(i => some(i) === !F0.includes(i)), ids.filter(some).length);
		ck(`${nm}ninguém saiu do lugar`, ['AtalhosIcon', ...F0].every(i => String(ret(ic(i))) === String(pos[i])));
		ck(`${nm}a área não muda`, JSON.stringify(D.area()) === JSON.stringify(a)); ck(`${nm}conta os escondidos`, menu().shadowRoot.querySelector('.quantos').textContent === `+${ids.length - F0.length}`);
		bt(menu()).click(); fim(); ck(`${nm}abre igual`, l.every(([i, q]) => !some(i) && String(ret(ic(i))) === String(q)));
	}
	// cliques seguidos, teleporte e tecla
	zera(); D.menuEntries('Mod4Icon').find(x => x.label === 'Tamanho').stepper.set(100); for (let i = 0; i < 5; i++) bt(menu()).click(); fim(); ck('cinco cliques: recolhida', some('Mod4Icon') && !some('Mod5Icon'));
	await espera(420); T.teleporte(); await espera(60); void menu().offsetWidth; ck('depois do teleporte continua recolhida, sem animar', some('Mod4Icon') && !some('Mod5Icon') && !document.getAnimations().length, document.getAnimations().length); D.abre(true); fim();
	for (const anim of ['vira', 'traco', 'nada']) { D.configura({ anim }); D.abre(false); void menu().offsetWidth; const n = document.getAnimations().length; fim(); ck(`${anim}: some`, some('Mod4Icon') && (anim === 'nada' ? n === 0 : n > 20), n); D.abre(true); fim(); ck(`${anim}: volta`, !some('Mod4Icon') && getComputedStyle(ic('Mod4Icon')).opacity === '1'); }
	D.configura({ anim: 'nada', sozinha: true }); bt(ic('Mod5Icon')).click(); await espera(30); ck('abrir um fixo não recolhe', !some('Mod4Icon')); bt(ic('Mod4Icon')).click(); await espera(30); ck('abrir outro recolhe', some('Mod4Icon') && T.abriu.includes(T.mod[4] && MODULOS[4])); D.configura({ sozinha: false, aberta: true });
	D.configura({ fundo: true }); ck('fundo atrás', !!document.getElementById('HudFundo') && getComputedStyle(document.getElementById('HudFundo')).zIndex === '39'); D.configura({ fundo: false }); ck('fundo sai', !document.getElementById('HudFundo'));
	// menu do botão direito
	const it = (id, l) => D.menuEntries(id).find(x => x.label === l);
	it('Mod4Icon', 'Sempre visível').action(); ck('fixa pelo menu', D.onde('Mod4Icon') === 'sempre'); const p5 = String(ret(ic('Mod5Icon'))); it('Mod4Icon', 'Sempre visível').action(); ck('solta, e os outros fixos ficam onde estavam', D.onde('Mod4Icon') === 'recolhe' && String(ret(ic('Mod5Icon'))) === p5);
	ck('o Menu tem o menu dele', !!it(undefined, 'Recolher a lista') && !!it(undefined, 'Editar a lista…') && !!it(undefined, 'Abrir o Menu Esc') && !!it(undefined, 'Formato')); ck('o canto não se fixa', D.onde('MenuEscIcon') === 'recolhe');
	// o selo do Menu soma os escondidos
	const selo = T.mod[9]._host.shadowRoot.querySelector('[id$="Icon"]') || T.mod[9]._host.shadowRoot.querySelector('.ui-component-root'); if (selo.id) { const s = document.createElement('small'); s.textContent = '3'; selo.append(s); D.abre(false); await espera(20); ck('aviso de escondido vai para o Menu', menu().shadowRoot.querySelector('small').textContent === '3'); D.abre(true); await espera(20); ck('aberta não repete', menu().shadowRoot.querySelector('small').textContent === ''); s.remove(); }
	// ------------------------------------------------ edição na tela
	await T.edita('full'); rq('.b-cancel').click(); await espera(30); const radial0 = JSON.stringify(prefs().radial.full);
	const el = id => R().querySelector(`.it.li.show[data-id="${id}"]`), vagas = () => rqs('.slot.li.show.empty'), c = n => { const q = n.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; };
	const solta = async (n, x1, y1) => { const [x, y] = c(n); manda(n, 'pointerdown', x, y); for (let i = 1; i <= 5; i++) manda(n, 'pointermove', x + (x1 - x) * i / 5, y + (y1 - y) * i / 5, { buttons: 1 }); manda(n, 'pointerup', x1, y1); await espera(20); fim(); };
	const toca = async n => { const [x, y] = c(n); manda(n, 'pointerdown', x, y); manda(n, 'pointerup', x, y); await espera(20); };
	for (const [forma, lado, canto] of [['encaixe', 'linha', 'bottom-right'], ['justo', 'linha', 'top-left'], ['losango', 'coluna', 'bottom-left']]) {
		const nm = `edição ${forma}, ${lado}, ${canto}: `; zera(); D.configura({ forma, lado, anim: 'nada' }); D.update({ corner: canto, anchorX: 15, anchorY: 17, columns: 9, rows: 7, flow: lado === 'linha' ? 'rows' : 'columns' });
		const pos = Object.fromEntries(['AtalhosIcon', ...na()].map(i => [i, ret(ic(i))])), g0 = JSON.stringify(D.listas().open);
		D.editar('lista'); await espera(30); semAnimar(UIManager.components.HudRadial); await espera(30); fim();
		ck(`${nm}entra`, R().querySelector('#HudRadial').classList.contains('editing')); ck(`${nm}as cópias ficam onde os botões estavam`, na().every(i => el(i) && ret(el(i)).every((v, e) => Math.abs(v - pos[i][e]) < 1.2)), na().filter(i => !el(i) || !ret(el(i)).every((v, e) => Math.abs(v - pos[i][e]) < 1.2)).slice(0, 4));
		ck(`${nm}os de verdade somem`, na().every(i => ic(i).style.display === 'none') && menu().style.display === 'none'); ck(`${nm}há vagas`, vagas().length >= 3, vagas().length); ck(`${nm}fixos marcados`, F0.every(i => el(i).classList.contains('fixo')) && !el('Mod4Icon').classList.contains('fixo'));
		const tr = rq('.tray').getBoundingClientRect(); ck(`${nm}Disponíveis na tela`, tr.left >= 0 && tr.right <= innerWidth && tr.top >= 0 && tr.bottom <= innerHeight, tr); ck(`${nm}salvar só com mudança`, rq('.b-save').disabled);
		const cob = na().filter(i => { const q = el(i).querySelector('.rm'), [x, y] = c(q); return R().elementFromPoint(x, y) !== q && !rq('.tray').contains(R().elementFromPoint(x, y)); }); ck(`${nm}todo − à mão`, !cob.length, cob);
		el('Mod9Icon').querySelector('.rm').click(); await espera(20); ck(`${nm}− tira`, !!naLista('Mod9Icon')); ck(`${nm}e ninguém se move`, na().filter(i => i !== 'Mod9Icon').every(i => ret(el(i)).every((v, e) => Math.abs(v - pos[i][e]) < 1.2)));
		await solta(naLista('nat:Bank:TOGGLE'), ...c(vagas()[0])); ck(`${nm}arrastar de Disponíveis põe`, !!el('nat:Bank:TOGGLE') && !naLista('nat:Bank:TOGGLE'));
		await toca(naLista('nat:Rodex:TOGGLE')); ck(`${nm}clique em Disponíveis põe`, !!el('nat:Rodex:TOGGLE'));
		const a = ret(el('Mod6Icon')), b = ret(el('Mod7Icon')); await solta(el('Mod6Icon'), ...c(el('Mod7Icon'))); await espera(30); fim(); ck(`${nm}arrastar troca`, ret(el('Mod6Icon')).every((v, e) => Math.abs(v - b[e]) < 1.2) && ret(el('Mod7Icon')).every((v, e) => Math.abs(v - a[e]) < 1.2), [a, b, ret(el('Mod6Icon'))]);
		await solta(naLista('loot'), ...c(el('Mod10Icon'))); await espera(30); ck(`${nm}em cima de um ocupado entra no lugar dele`, !!el('loot') && !!naLista('Mod10Icon'));
		await solta(el('Mod12Icon'), ...c(rq('.tray .bd'))); await espera(30); ck(`${nm}arrastar para fora tira`, !!naLista('Mod12Icon'));
		await toca(el('Mod4Icon')); ck(`${nm}clique fixa`, el('Mod4Icon').classList.contains('fixo'));
		ck(`${nm}nada gravado ainda`, JSON.stringify(D.listas().open) === g0); 
		rq('.b-save').click(); await espera(60); fim(); const l = D.listas().open; ck(`${nm}grava`, ['Mod9Icon', 'Mod10Icon', 'Mod12Icon'].every(i => l.hidden.includes(i)) && ['nat:Bank:TOGGLE', 'nat:Rodex:TOGGLE', 'loot'].every(i => l.shown.includes(i) && ic(i)?.isConnected && !some(i)), l);
		ck(`${nm}o fixo novo fica onde estava`, l.fixos.length === F0.length + 1 && l.fixos.includes('Mod4Icon') && String(ret(ic('Mod4Icon'))) === String(pos.Mod4Icon), [l.fixos, pos.Mod4Icon, ret(ic('Mod4Icon'))]); ck(`${nm}os fixos de antes não mudaram de lugar`, F0.every(i => String(ret(ic(i))) === String(pos[i])), F0.map(i => [pos[i], ret(ic(i))]));
		const g1 = JSON.stringify(D.listas().open); D.editar('lista'); await espera(30); el('Mod5Icon').querySelector('.rm').click(); rq('.b-cancel').click(); rq('.b-cancel').click(); await espera(30); ck(`${nm}cancelar não grava`, JSON.stringify(D.listas().open) === g1 && !some('Mod5Icon') && ic('Mod5Icon').style.display === '');
		D.editar('lista'); await espera(30); rq('.b-reset').click(); await espera(20); rq('.b-save').click(); await espera(40); ck(`${nm}Padrão não deixa lugar guardado`, D.listas().open.cel === null); ck(`${nm}Padrão volta todos`, !D.listas().open.hidden.length && !D.listas().open.shown.length && na().length === T.mod.length + 1, na().length);
		ck(`${nm}o radial não mudou`, JSON.stringify(prefs().radial?.full) === radial0);
	}
	// ------------------------------------------------ cada um fica onde foi deixado, com os vãos, e linhas à escolha (#1787)
	for (const [forma, lado, canto] of [['encaixe', 'linha', 'bottom-right'], ['grande', 'linha', 'top-left'], ['losango', 'coluna', 'bottom-left']]) {
		const nm = `lugares ${forma}, ${lado}, ${canto}: `; zera(); D.configura({ forma, lado, anim: 'nada' }); D.update({ corner: canto, anchorX: 15, anchorY: 17, columns: 12, rows: 7, flow: lado === 'linha' ? 'rows' : 'columns' });
		const N = na().filter(Boolean), todos = () => Object.fromEntries(['AtalhosIcon', ...D.conta().ids.slice(1).filter(Boolean)].map(i => [i, ret(ic(i)).join()]));
		D.editar('lista'); await espera(30); semAnimar(UIManager.components.HudRadial); await espera(30);
		const l0 = Number(rq('.grade output').textContent), v0 = vagas().length; rq('.mais1').click(); await espera(20); ck(`${nm}+ abre uma fileira`, Number(rq('.grade output').textContent) === l0 + 1 && vagas().length === v0 + D.conta().p, [l0, v0, vagas().length]);
		rq('.menos').click(); await espera(20); ck(`${nm}− tira a vazia`, Number(rq('.grade output').textContent) === l0 && rqs('.slot.li').length === rqs('.slot.li.show').length); rq('.mais1').click(); await espera(20);
		// três botões soltos na fileira de fora, separados
		const destino = [1, 4, 6].map(i => vagas()[vagas().length - i]).map(n => ret(n).join()), leva = ['Mod10Icon', 'Mod20Icon', 'Mod5Icon']; for (let i = 0; i < 3; i++) { await solta(el(leva[i]), ...c(rqs('.slot.li').find(n => ret(n).join() === destino[i]))); await espera(20); }
		const editado = Object.fromEntries(N.map(i => [i, ret(el(i)).join()])); ck(`${nm}soltos onde larguei`, leva.every((i, k) => editado[i] === destino[k]), [leva.map(i => editado[i]), destino]);
		rq('.b-save').click(); await espera(60); fim(); let p = todos(); const perto = (a, b) => a.split(',').every((v, i) => Math.abs(v - b.split(',')[i]) < 1.2); ck(`${nm}salvar guarda o lugar exato`, N.every(i => perto(p[i], editado[i])), N.filter(i => !perto(p[i], editado[i])).slice(0, 4).map(i => [i, p[i], editado[i]])); ck(`${nm}com os vãos`, D.conta().ids.includes(null));
		const g1 = JSON.stringify(p), igual = () => JSON.stringify(todos()) === g1; D.abre(false); fim(); ck(`${nm}recolhe só os que não são fixos`, some('Mod10Icon') && !some('Mod5Icon')); D.abre(true); fim(); ck(`${nm}abre igual`, igual()); T.teleporte(); await espera(60); ck(`${nm}depois do teleporte`, igual());
		D.editar('lista'); await espera(30); ck(`${nm}reabre como ficou`, N.every(i => perto(ret(el(i)).join(), editado[i])) && rq('.b-save').disabled); rq('.b-cancel').click(); await espera(30);
		const minha = lado === 'linha' ? 'Colunas' : 'Linhas', n0 = it(undefined, minha).stepper.get(); it(undefined, minha).stepper.set(n0 - 4); ck(`${nm}com menos ${minha.toLowerCase()} todos aparecem`, D.conta().ids.filter(Boolean).length === N.length + 1 && new Set(Object.values(todos())).size === N.length + 1); it(undefined, minha).stepper.set(n0); ck(`${nm}e voltam ao lugar`, igual());
		// tirar deixa o vão; pôr de volta usa a primeira vaga
		it('Mod7Icon', 'Tirar da lista').action(); await espera(20); p = todos(); ck(`${nm}tirar um não move os outros`, Object.entries(p).every(([i, v]) => v === JSON.parse(g1)[i])); D.vai('Mod7Icon', 'recolhe'); ck(`${nm}quem volta não empurra ninguém`, Object.entries(todos()).every(([i, v]) => i === 'Mod7Icon' || v === JSON.parse(g1)[i]));
		const a = todos(); it('Mod12Icon', 'Mudar de lugar').submenu[1].action(); const b = todos(), mudou = Object.keys(a).filter(i => a[i] !== b[i]); ck(`${nm}mudar de lugar troca dois`, mudou.length === 2 && mudou.includes('Mod12Icon') && a[mudou[0]] === b[mudou[1]], mudou);
		it(undefined, 'Fechar os espaços vazios').action(); fim(); ck(`${nm}fechar os espaços`, !D.conta().ids.includes(null) && D.listas().open.cel === null && F0.every(i => D.conta().ids.indexOf(i) <= F0.length));
	}
	zera(); D.configura({ anim: 'nada' }); for (const n of [2, 4, 5, 3]) { it(undefined, 'Linhas').stepper.set(n); ck(`${n} linhas`, Math.max(...na().map((_, i) => Math.floor((i + 1) / D.conta().p))) + 1 === n && it(undefined, 'Linhas').stepper.get() === n, [D.conta().p, D.conta().n]); }
	settings.append(); settings.pick('menu'); const camp = k => settings.getRoot().querySelector(`[name="${k}"]`); ck('linhas e colunas na janela', camp('rows').offsetWidth > 0 && camp('columns').offsetWidth > 0 && camp('rows').value === '3'); camp('rows').value = 4; camp('rows').dispatchEvent(new Event('change', { bubbles: true })); ck('linhas pela janela', D.conta().outra === 4 && camp('rows').value === '4', [D.conta().outra, camp('rows').value]); settings.remove?.();
	// ------------------------------------------------ o menu continua aberto ao trocar formato e animação (#1788)
	zera(); await espera(30); bt(ic('Mod5Icon')).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, clientX: 700, clientY: 500 })); await espera(30);
	const pm = () => [...document.getElementById('PopupMenuHost').shadowRoot.querySelectorAll('.cm')], op = (n, l) => [...pm()[n].querySelectorAll(':scope > .mi')].find(x => x.querySelector('.lb').textContent === l), marcado = (n, l) => op(n, l).querySelector('.ic').textContent === '✓';
	op(0, 'Formato').click(); const caixaM = pm()[1].getBoundingClientRect(); op(1, 'Quadrado justo, com nome').click(); ck('trocar o formato não fecha', pm().length === 2 && D.config().forma === 'justo' && marcado(1, 'Quadrado justo, com nome') && !marcado(1, 'Losangos desencontrados')); const cx2 = pm()[1].getBoundingClientRect(); ck('o menu não sai do lugar', caixaM.left === cx2.left && caixaM.top === cx2.top && Math.abs(caixaM.width - cx2.width) < 1 && caixaM.height === cx2.height, [caixaM, cx2]); ck('folga apagada no quadrado', op(1, 'Folga').classList.contains('off'));
	op(0, 'Abrir e recolher').click(); op(1, 'Animação: Virar').click(); ck('trocar a animação não fecha e já mostra', pm().length === 2 && marcado(1, 'Animação: Virar') && !D.config().aberta); await espera(620); fim(); ck('e a lista volta', D.config().aberta && pm().length === 2);
	op(1, 'Fundo atrás dos botões').click(); ck('liga e desliga com o menu aberto', marcado(1, 'Fundo atrás dos botões') && D.config().fundo); op(1, 'Fundo atrás dos botões').click(); op(0, 'Tema').click(); ck('tema', pm().length === 2); op(0, 'Editar a lista…').click(); await espera(40); ck('as outras opções fecham', !pm().length); rq('.b-cancel').click(); await espera(30);
	// a edição do radial continua a de antes
	await T.edita('full'); ck('o radial não herda a lista', !rqs('.li').length && rqs('.slot.show').length === 42 && /vagas/.test(rq('.cnt').textContent), rqs('.li').length); rq('.b-cancel').click(); await espera(30);
	// ------------------------------------------------ configuração
	zera(); settings.append(); settings.qual = 'open'; settings.pick('botoes'); const raiz = settings.getRoot(), lin = id => [...raiz.querySelectorAll('.entry')].find(e => e.querySelector(`[data-vai][data-id="${id}"]`)), poe3 = (id, v) => lin(id).querySelector(`[data-vai="${v}"]`).click();
	ck('três estados por botão', lin('Mod5Icon').querySelector('.on').textContent === 'Sempre' && lin('Mod4Icon').querySelector('.on').textContent === 'Recolhe'); poe3('Mod4Icon', 'sempre'); ck('Sempre', D.onde('Mod4Icon') === 'sempre' && D.listas().open.fixos[0] === 'Mod4Icon'); poe3('Mod4Icon', 'fora'); ck('Fora', D.onde('Mod4Icon') === 'fora' && ic('Mod4Icon').style.display === 'none'); poe3('Mod4Icon', 'recolhe'); ck('Recolhe', D.onde('Mod4Icon') === 'recolhe' && ic('Mod4Icon').style.display === '');
	poe3('nat:Bank:TOGGLE', 'sempre'); await espera(60); ck('extra direto para Sempre', D.onde('nat:Bank:TOGGLE') === 'sempre' && ic('nat:Bank:TOGGLE')?.isConnected && !some('nat:Bank:TOGGLE'), D.listas().open);
	settings.pick('menu'); const campo = k => raiz.querySelector(`[data-l="${k}"]`), poeC = (k, v) => { const n = campo(k); if (n.type === 'checkbox') n.checked = v; else n.value = v; n.dispatchEvent(new Event('change', { bubbles: true })); };
	ck('campos da lista à mostra', !raiz.querySelector('.de-lista').hidden && campo('forma').value === 'encaixe'); poeC('forma', 'icone'); ck('formato', D.config().forma === 'icone' && ic('Mod4Icon').dataset.hudForma === 'icone'); ck('folga só nos losangos', campo('folga').disabled); poeC('tc', '99'); ck('limite', D.config().tc === 14);
	poeC('lado', 'coluna'); ck('lado', D.config().lado === 'coluna' && D.conta().p > 1); poeC('recolhe', false); await espera(30); ck('sem recolher: o Menu Esc fica no canto e tudo aparece', D.conta().ids[0] === 'MenuEscIcon' && !document.getElementById('AtalhosIcon') && !some('Mod4Icon')); settings.remove?.();
	// ------------------------------------------------ a tecla é só do radial inteiro, em qualquer modo (#1785)
	const tecla = Hotkeys.get('hud.radial'), aperta = async () => { tecla.entry.run({ code: 'Backquote' }); dispatchEvent(new KeyboardEvent('keyup', { code: 'Backquote' })); await espera(260); fim(); }, redondos = () => Object.values(UIManager.components).filter(x => x?._host?.isConnected && x._host.hasAttribute('data-hud-round') && x._host.style.display !== 'none' && getComputedStyle(x._host).visibility === 'visible');
	ck('não há tecla para o botão do canto', !Hotkeys.get('hud.atalhos')); zera(); D.configura({ anim: 'onda' });
	for (const [nm, liga] of [['aberta', () => D.configura({ aberta: true })], ['recolhida', () => D.configura({ aberta: false })], ['sem recolher', () => D.configura({ recolhe: false })], ['grade', () => D.update({ mode: 'grid' })], ['radial ¼', () => D.update({ mode: 'radial' })], ['radial inteiro', () => D.update({ mode: 'full' })]]) {
		zera(); liga(); await espera(40); fim(); const foto = () => JSON.stringify([D.config(), Object.values(UIManager.components).filter(x => x?._host?.isConnected && /Icon$/.test(x.name)).map(x => [x.name, x._host.style.display, getComputedStyle(x._host).visibility, x._host.style.display === 'none' ? '' : ret(x._host).join()]).sort()]), antes = foto();
		await aperta(); const abertos = redondos(); ck(`${nm}: a tecla abre o radial inteiro`, abertos.length > 30 && abertos.every(x => x._host.style.width === '56px' && x._host.hasAttribute('data-hud-los') && !x._host.hasAttribute('data-hud-an')), abertos.length); ck(`${nm}: em círculo no cursor`, R().querySelector('.fan').classList.contains('show'));
		await aperta(); ck(`${nm}: fecha e tudo volta como estava`, !redondos().length && foto() === antes, redondos().length);
	}
	// escolha do que a tecla abre
	D.tecla('lista'); zera(); await espera(40); await aperta(); ck('tecla na lista: recolhe', !D.config().aberta && !redondos().length); await aperta(); ck('tecla na lista: abre', D.config().aberta && !redondos().length);
	tecla.set({ code: 'Backquote' }); await espera(30); ck('o Menu mostra a tecla', !!menu().shadowRoot.querySelector('.ui-hudkey')); D.configura({ recolhe: false }); await espera(30); await aperta(); ck('sem o que recolher, abre o radial', redondos().length > 30); await aperta();
	D.update({ mode: 'grid' }); await espera(40); await aperta(); ck('na grade também', redondos().length > 30); await aperta(); zera(); D.tecla('radial'); await espera(40); ck('no radial o Menu não mostra a tecla', !menu().shadowRoot.querySelector('.ui-hudkey')); await aperta(); ck('de volta ao radial', redondos().length > 30 && D.config().aberta); await aperta(); tecla.set(null);
	settings.append(); settings.pick('radial'); const sel = settings.getRoot().querySelector('[name="tecla"]'); sel.value = 'lista'; sel.dispatchEvent(new Event('change', { bubbles: true })); ck('escolha na janela', prefs().tecla === 'lista' && /recolhe a lista|sem tecla/.test(settings.getRoot().querySelector('.tecla-hint').textContent)); abreSub(it(undefined, 'A tecla abre'))[0].action(); ck('escolha no menu', prefs().tecla === 'radial'); settings.remove?.();
	zera(); await espera(40); return [...falhas, ...T.erros];
};
/** Radiais e botão Atalhos em losango (#1771) e o canto à vista com o radial aberto (#1807). Devolve as falhas. */
/** Quantas vezes cada janela foi aberta (#1812): pelos quatro caminhos, sem contar em dobro nem ao fechar, e o número na escolha dos botões. */
T.testaUso = async () => {
	const falhas = [], D = HudButtonDock, ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); }; T.casos = 0; T.erros.length = 0;
	const bt = h => h.shadowRoot.querySelector('button.ui-hudbtn');
	const n = id => HudUso.vezes(id), passa = () => espera(620);
	D.update({ mode: 'grid', corner: 'bottom-right' }); D.update({ mode: 'open' }); D.configura({ recolhe: false }); await espera(60);
	const m = T.mod[3], id = m.name, a0 = n(id); bt(m._host).click(); await passa(); ck('clique na HUD', n(id) === a0 + 1, [id, n(id)]);
	MenuEsc.show(); await espera(80); Escape.getRoot().querySelector(`.tile[data-id="hud:${id}"]`).click(); await passa(); ck('Menu Esc: conta uma vez só', n(id) === a0 + 2, n(id));
	MenuEsc.show(); await espera(80); Escape.getRoot().querySelector('.tile[data-id="gfx"]').click(); await passa(); ck('ajuste pelo Menu Esc', n('gfx') === 1, n('gfx'));
	const h = Hotkeys.list().find(x => x.id === 'esc.nat:Rodex:TOGGLE' || x.id === `esc.hud:${id}`), dono = h.id.replace(/^esc\.(hud:)?/, ''), b0 = n(dono); h.set({ code: 'KeyK', ctrl: true, alt: false, shift: true }); window.dispatchEvent(new CustomEvent('ro-hotkey-run', { detail: { id: h.id } })); await passa(); ck('tecla do hub', n(dono) === b0 + 1, [h.id, n(dono)]); h.set(null);
	window.dispatchEvent(new CustomEvent('ro-hotkey-run', { detail: { id: 'bot.toggle' } })); await passa(); ck('tecla que não abre janela não conta', !n('bot.toggle'));
	const c = UIManager.getComponent('Inventory'), era = c.onShortCut; c.onShortCut = () => {}; const match = BattleMode.match; BattleMode.match = () => ({ component: 'Inventory', cmd: 'TOGGLE' }); const gk = BattleMode.getKeyName; 
	for (let i = 0; i < 3; i++) { BattleMode.process(69); await passa(); } ck('atalho do jogo', n('nat:Inventory:TOGGLE') === 3 || !gk, n('nat:Inventory:TOGGLE')); BattleMode.match = match; c.onShortCut = era;
	// fechar com a mesma tecla não conta
	const w = { __active: true, _host: document.createElement('div') }; UIManager.components.JanelaFalsa = w; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK' })); w.__active = false; const g0 = n('gfx'); HudUso.conta('gfx'); await passa(); ck('fechou: não conta', n('gfx') === g0, n('gfx')); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK' })); w.__active = true; HudUso.conta('gfx'); await passa(); ck('abriu: conta', n('gfx') === g0 + 1, n('gfx')); delete UIManager.components.JanelaFalsa;
	// a escolha dos botões
	for (const k of ['full', 'quarter']) { await T.edita(k); const tb = rqs('.tb'), num = x => Number(x.querySelector('.uso')?.textContent.replace('×', '') || 0), l = tb.filter(x => !x.querySelector('.new')).map(num); ck(`${k}: número na lista`, naLista('gfx') && num(naLista('gfx')) === n('gfx'), num(naLista('gfx'))); ck(`${k}: mais usados primeiro`, l.every((v, i) => !i || l[i - 1] >= v) && l[0] > 0, l.slice(0, 8)); ck(`${k}: a dica diz`, /Aberto \d+ ve/.test(naLista('gfx').title)); const p = rq('.tray .hd p'); ck(`${k}: o texto cabe`, p.scrollWidth <= p.clientWidth + 1 && rq('.tray .rol').clientHeight > 130, rq('.tray .rol').clientHeight); rq('.b-cancel').click(); await espera(60); }
	settings.append(); for (const q of ['open', 'grid']) { settings.qual = q; settings.pick('botoes'); const r = settings.getRoot(), secs = [...r.querySelectorAll('.order .sec')], ult = secs[secs.length - 1], fora = []; for (let e = ult.nextElementSibling; e; e = e.nextElementSibling) fora.push(Number(e.querySelector('.uso').textContent.replace('×', '') || 0)); ck(`${q}: número e ordem no que está fora`, fora.length > 5 && fora[0] > 0 && fora.every((v, i) => !i || fora[i - 1] >= v), fora.slice(0, 8)); ck(`${q}: cabe na largura`, r.querySelector('.order').scrollWidth <= r.querySelector('.order').clientWidth + 1); } settings.remove();
	return [...falhas, ...T.erros.filter(e => !e.includes('QuickSlot'))];   // a janela Gráficos, aberta de verdade no teste, procura uma que a página não tem
};
/** Onde o radial inteiro abre (#1814): no cursor ou no centro da tela, por qualquer caminho. Devolve as falhas. */
T.testaCentro = async () => {
	const falhas = [], D = HudButtonDock, ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); }; T.casos = 0; T.erros.length = 0;
	const fim = () => document.getAnimations().forEach(a => { try { a.finish(); } catch { /* infinita */ } }), rd = () => Object.values(UIManager.components).filter(x => x?._host?.isConnected && x._host.hasAttribute('data-hud-round') && x._host.style.display !== 'none').map(x => x._host);
	const centro = () => { const q = rq('.fan').getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; }, perto = (x, y) => { const c = centro(); return Math.hypot(c[0] - x, c[1] - y) < 2; };
	const vai = (x, y) => window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true })), tecla = Hotkeys.get('hud.radial'), aperta = () => tecla.entry.run({ code: 'Backquote' }), solta = () => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Backquote' })), toca = async () => { aperta(); solta(); await espera(300); fim(); };
	const tela = document.createElement('canvas'); tela.style.cssText = 'position:fixed;inset:0;width:100%;height:100%'; document.body.prepend(tela); const meio = (x, y) => { tela.dispatchEvent(new PointerEvent('pointerdown', { button: 1, clientX: x, clientY: y, bubbles: true, composed: true })); tela.dispatchEvent(new MouseEvent('mousedown', { button: 1, clientX: x, clientY: y, bubbles: true, composed: true, cancelable: true })); window.dispatchEvent(new PointerEvent('pointerup', { button: 1, clientX: x, clientY: y, bubbles: true })); };
	const X = innerWidth / 2, Y = innerHeight / 2, px = X - 380, py = Y + 150, escolhe = async v => { settings.append(); settings.pick('radial'); settings.getRoot().querySelector(`[data-onde="${v}"]`).click(); await espera(20); ck(`${v}: marcado na janela`, settings.getRoot().querySelector('.onde-abre .on')?.dataset.onde === v && settings.getRoot().querySelectorAll('.onde-abre .on').length === 1); settings.remove(); };
	D.update({ mode: 'open', corner: 'bottom-right' }); await espera(40); vai(px, py);
	await toca(); ck('de fábrica: no cursor', perto(px, py), centro()); await toca(); ck('fechou', !rd().length);
	await escolhe('centro'); await toca(); ck('tecla: no centro', perto(X, Y), centro()); ck('sem a linha do deslocamento', !rq('.shift').classList.contains('show')); await toca();
	meio(px, py); await espera(300); fim(); ck('botão do meio: no centro', rd().length > 20 && perto(X, Y), centro()); meio(px, py); await espera(300); ck('botão do meio de novo: fecha', !rd().length, rd().length);
	D.update({ mode: 'full' }); await espera(40); document.getElementById('AtalhosIcon').shadowRoot.querySelector('button').click(); await espera(300); fim(); ck('botão Atalhos: no centro', perto(X, Y), centro()); await toca(); D.update({ mode: 'open' }); await espera(40);
	// segurar a tecla com o ponteiro parado em cima de um botão não escolhe; mexendo, escolhe
	await toca(); const alvo = rd()[4].getBoundingClientRect(), ax = alvo.left + 28, ay = alvo.top + 28; await toca(); vai(ax, ay); T.abriu.length = 0; aperta(); await espera(360); solta(); await espera(100); ck('segurou parado: fica aberto, sem escolher', rd().length > 20 && !T.abriu.length, T.abriu); await toca(); T.abriu.length = 0; vai(ax + 200, ay); aperta(); await espera(360); fim(); vai(ax, ay); solta(); await espera(100); ck('segurou e levou até o botão: escolhe', T.abriu.length === 1, T.abriu); await espera(300); fim(); if (rd().length) await toca();
	const sub = D.menuEntries().find(e => e.label === 'O radial inteiro abre').submenu(); ck('no menu do botão direito', sub.length === 2 && sub.every(x => x.stay) && sub[1].checked && !sub[0].checked, sub.map(x => x.checked)); sub[0].action(); ck('volta pelo menu', prefs().radialEm === 'cursor');
	vai(px, py); await toca(); ck('de volta ao cursor', perto(px, py), centro()); await toca(); tela.remove(); return [...falhas, ...T.erros];
};
/** A janela Atalhos da HUD (#1815): cada tipo com as suas opções, sem rolagem, e a marca de ligado longe da tecla. Devolve as falhas. */
T.testaJanela = async () => {
	const falhas = [], D = HudButtonDock, ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); }; T.casos = 0; T.erros.length = 0;
	const bt0 = h => h.shadowRoot.querySelector('button.ui-hudbtn');
	const fim = () => document.getAnimations().forEach(a => { try { a.finish(); } catch { /* infinita */ } }), cruza = (a, b) => a.left < b.right - .5 && b.left < a.right - .5 && a.top < b.bottom - .5 && b.top < a.bottom - .5;
	settings.append(); settings.pick('menu'); const r = settings.getRoot(), q = s => r.querySelector(s), qs = s => [...r.querySelectorAll(s)], ve = n => n.offsetWidth > 0, corpo = () => qs('.body').find(ve), titulos = () => qs('.bloco h4').filter(ve).map(x => x.textContent);
	ck('três abas', qs('.tabs button').slice(0, 3).map(b => b.textContent).join() === 'Tipo de menu,Botões,Radial e tecla', qs('.tabs button').map(b => b.textContent));
	const B = 'Botões deste menu', TEM = { open: [B, 'Lugar na tela', 'Tamanho', 'Aparência', 'Abrir e recolher'], grid: [B, 'Lugar na tela', 'Tamanho', 'Abrir e fechar'], radial: [B, 'Lugar na tela', 'Abrir e fechar'], full: [B, 'Lugar na tela', 'Abrir e fechar'] };
	for (const m of ['grid', 'radial', 'full', 'open']) {
		const lugar = qs('.tipo').map(b => Math.round(b.getBoundingClientRect().top)).join(); q(`[data-modo="${m}"]`).click(); await espera(30); fim();
		ck(`${m}: escolhido`, prefs().mode === m && qs('.tipo.on').length === 1 && q('.tipo.on').dataset.modo === m, prefs().mode); ck(`${m}: só as opções dele`, titulos().join() === TEM[m].join(), titulos()); ck(`${m}: os cartões não se mexem`, qs('.tipo').map(b => Math.round(b.getBoundingClientRect().top)).join() === lugar);
		ck(`${m}: sem rolagem`, corpo().scrollHeight <= corpo().clientHeight + 1 && corpo().scrollWidth <= corpo().clientWidth + 1, [corpo().scrollHeight, corpo().clientHeight]);
		ck(`${m}: controles alinhados à direita`, qs('.bloco').filter(ve).every(b => { const d = [...b.querySelectorAll('.ln')].filter(ve).filter(l => l.children.length > 1).map(l => Math.round(l.lastElementChild.getBoundingClientRect().right)); return new Set(d.filter((v, i) => ve([...b.querySelectorAll('.ln')].filter(ve).filter(l => l.children.length > 1)[i].lastElementChild))).size <= 1; }));
	}
	const campo = s => q(s), mais = s => campo(s).parentNode.querySelector('[data-passo]:last-child'), menos = s => campo(s).parentNode.querySelector('[data-passo]'); const x0 = Number(campo('[name="anchorX"]').value); mais('[name="anchorX"]').click(); ck('+ anda', Number(campo('[name="anchorX"]').value) === x0 + 5, campo('[name="anchorX"]').value); menos('[name="anchorX"]').click(); ck('− volta', Number(campo('[name="anchorX"]').value) === x0);
	q('[data-canto="top-left"]').click(); await espera(30); ck('canto', prefs().corner === 'top-left' && q('.cantos .on').dataset.canto === 'top-left' && /esquerda/.test(q('.x-label').textContent) && /alto/.test(q('.y-label').textContent), prefs().corner); q('[data-canto="bottom-right"]').click(); await espera(30);
	const alt = corpo().scrollHeight; D.configura({ recolhe: false }); settings.refresh(); ck('o que não vale fica apagado, no lugar', qs('.so-rec').every(n => n.classList.contains('apaga') && ve(n)) && campo('[data-l="lado"]').disabled && corpo().scrollHeight === alt, [corpo().scrollHeight, alt]); D.configura({ recolhe: true }); settings.refresh(); ck('e volta', !campo('[data-l="lado"]').disabled);
	q('.escolhe').click(); ck('Escolher leva aos botões deste menu', ve(q('.botoes')) && q('.qual .on').dataset.q === 'open'); settings.pick('radial'); ck('radial e tecla: sem rolagem', corpo().scrollHeight <= corpo().clientHeight + 1, corpo().scrollHeight);
	const tec = Hotkeys.get('hud.radial'), k0 = tec.key(); q('.hk1').click(); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', key: 'q', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })); await espera(60); ck('grava a tecla aqui', tec.key()?.code === 'KeyQ' && /Q/.test(q('.hk1').textContent) && /Q abre/.test(q('.tecla-hint').textContent), [tec.key(), q('.tecla-hint').textContent]); tec.set(k0); settings.remove();
	// trocar o canto pelo botão direito: o menu fica aberto e a distância diz o lado certo
	bt0(T.mod[4]._host).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, clientX: 700, clientY: 300 })); await espera(30); const pm = () => document.getElementById('PopupMenuHost').shadowRoot, cms = () => [...pm().querySelectorAll('.cm')], linha = (c, x) => [...c.querySelectorAll('.mi')].find(n => n.textContent.includes(x)); linha(cms()[0], 'Canto da tela').click(); await espera(30);
	for (const [nome, v, lado] of [['Superior esquerdo', 'top-left', 'Distância do alto'], ['Inferior direito', 'bottom-right', 'Distância de baixo']]) { linha(cms()[1], nome).click(); await espera(40); ck(`${nome}: menu aberto e marcado`, cms().length === 2 && prefs().corner === v && /✓/.test(linha(cms()[1], nome).textContent), [cms().length, prefs().corner]); ck(`${nome}: a linha da distância acompanha`, !!linha(cms()[0], lado) && !!linha(cms()[0], 'Canto da tela').classList.contains('open')); }
	PopupMenu.close();
	// a marca de ligado não cobre a tecla, em nenhum formato
	const m = T.mod[4], raiz = m._host.shadowRoot, i = raiz.querySelector('[id$="Icon"] > i') || raiz.querySelector('[id$="Icon"]').appendChild(document.createElement('i')); i.className = 'on'; if (!i.style.position) i.style.cssText = 'position:absolute;display:block'; m.hotkeyText = 'Ctrl+J';
	for (const forma of ['encaixe', 'losango', 'justo', 'icone', 'grande']) { D.update({ mode: 'open' }); D.configura({ forma, aberta: true }); D.layout(); await espera(40); fim(); const kk = raiz.querySelector('.ui-hudkey'); if (kk && kk.offsetWidth) ck(`${forma}: marca longe da tecla`, !cruza(i.getBoundingClientRect(), kk.getBoundingClientRect()), [i.getBoundingClientRect(), kk.getBoundingClientRect()]); }
	D.update({ mode: 'radial' }); await espera(40); document.getElementById('AtalhosIcon').shadowRoot.querySelector('button').click(); await espera(260); fim(); const kk = raiz.querySelector('.ui-hudkey'); ck('radial: marca longe da tecla', !kk || !cruza(i.getBoundingClientRect(), kk.getBoundingClientRect()), kk && [i.getBoundingClientRect(), kk.getBoundingClientRect()]); document.getElementById('AtalhosIcon').shadowRoot.querySelector('button').click(); await espera(260); delete m.hotkeyText; i.remove(); D.configura({ forma: 'encaixe' }); D.update({ mode: 'open' }); await espera(40);
	return [...falhas, ...T.erros];
};
/** O radial que cresce (#1811): arrastar para fora do último anel cria o próximo; em tela pequena ele encolhe. Devolve as falhas. */
T.testaCresce = async () => {
	const falhas = [], D = HudButtonDock, ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); }; T.casos = 0; T.erros.length = 0;
	const fim = () => document.getAnimations().forEach(a => { try { a.finish(); } catch { /* infinita */ } }), c = n => { const q = n.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; };
	const vagas = () => rqs('.slot.lz.show'), dentro = () => rqs('.it.lz.inslot.show'), pontos = () => dentro().map(n => c(n).map(Math.round).join()).sort().join(' '), rd = () => Object.values(UIManager.components).filter(x => x?._host?.isConnected && x._host.hasAttribute('data-hud-round') && x._host.style.display !== 'none').map(x => x._host);
	const meioDo = k => (k === 'full' ? c(rq('.hubtxt').parentNode.querySelector('.fan')) : (() => { const q = rq('.fan').getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; })());
	const INI = { full: [42, 3], quarter: [31, 5] }, raio = (k, a) => (k === 'full' ? 100 + 76 * a : 118 + 100 * a);
	const leva = async (n, passos, solta = true) => { const [x, y] = c(n); manda(n, 'pointerdown', x, y); for (const [a, b] of passos) { manda(n, 'pointermove', a, b, { buttons: 1 }); } await espera(20); if (solta) { manda(n, 'pointerup', ...passos[passos.length - 1]); await espera(30); fim(); } };
	D.update({ mode: 'full', corner: 'bottom-right', anchorX: 15, anchorY: 17 }); await espera(40);
	for (const k of ['full', 'quarter']) {
		await T.edita(k); fim(); const [n0, a0] = INI[k], base = vagas().length; ck(`${k}: começa como sempre`, base === n0, base);
		rq('.b-reset').click(); await espera(30); fim(); const o = meioDo(k), antes = pontos(), el = dentro()[1], ang = k === 'full' ? Math.PI : Math.PI * 1.25, em = r => [o[0] + r * Math.cos(ang), o[1] + r * Math.sin(ang)];
		await leva(el, [em(150), em(raio(k, a0 - 1))], false); ck(`${k}: dentro não cresce`, vagas().length === n0, vagas().length);
		const outros = dentro().filter(x => x !== el).map(n => c(n).map(Math.round).join()).join(' ');
		manda(el, 'pointermove', ...em(raio(k, a0 - 1) + 60), { buttons: 1 }); await espera(20); const cresceu = vagas().length; ck(`${k}: para fora nasce um anel`, cresceu > n0, cresceu); fim(); ck(`${k}: ninguém sai do lugar`, dentro().filter(x => x !== el).map(n => c(n).map(Math.round).join()).join(' ') === outros); ck(`${k}: o centro fica`, meioDo(k).every((v, i) => Math.abs(v - o[i]) < 1.5), [o, meioDo(k)]);
		manda(el, 'pointermove', ...em(raio(k, a0 - 1) - 20), { buttons: 1 }); await espera(20); ck(`${k}: voltou para dentro, some`, vagas().length === n0, vagas().length);
		manda(el, 'pointermove', ...em(raio(k, a0)), { buttons: 1 }); manda(el, 'pointerup', ...em(raio(k, a0))); await espera(30); fim(); ck(`${k}: solto fora, fica fora`, Math.abs(Math.hypot(c(el)[0] - o[0], c(el)[1] - o[1]) - raio(k, a0)) < 3, Math.hypot(c(el)[0] - o[0], c(el)[1] - o[1])); ck(`${k}: o anel continua`, vagas().length === cresceu, vagas().length);
		ck(`${k}: todas as vagas na tela`, vagas().every(v => { const q = v.getBoundingClientRect(); return q.left >= 0 && q.top >= 0 && q.right <= innerWidth && q.bottom <= innerHeight; }));
		await leva(dentro().find(x => x !== el), [em(raio(k, a0)), em(raio(k, a0) + 70)], false); ck(`${k}: cresce de novo a partir do novo`, vagas().length > cresceu, [vagas().length, cresceu]); manda(R(), 'x'); const seg = dentro().find(x => x.classList.contains('drag')) || rq('.it.drag'); manda(seg, 'pointercancel', 0, 0); await espera(30); fim(); ck(`${k}: desistiu, some`, vagas().length === cresceu, vagas().length);
		const id = el.dataset.id; rq('.b-save').click(); await espera(80); const g = prefs().radial[k]; ck(`${k}: guardou no anel novo`, g.indexOf(id) >= n0 && g.length === cresceu, [g.indexOf(id), g.length]);
		await T.edita(k); fim(); ck(`${k}: reabre com o anel`, vagas().length === cresceu && dentro().some(x => x.dataset.id === id), vagas().length);
		rqs('.it.lz.inslot').find(x => x.dataset.id === id).querySelector('.rm').click(); await espera(30); fim(); ck(`${k}: tirou o último, o anel some`, vagas().length === n0, vagas().length); rq('.b-cancel').click(); await espera(30); rq('.b-cancel').click(); await espera(60);
	}
	// da lista para fora, e o toque (marcar e tocar na vaga)
	await T.edita('full'); rq('.b-reset').click(); await espera(30); fim(); const o = meioDo('full'), tb = rqs('.tb')[0], [x, y] = c(tb), idT = tb.dataset.id; manda(tb, 'pointerdown', x, y); for (const [a, b] of [[x - 20, y], [o[0] + 60, o[1] - 335], [o[0], o[1] - 328]]) window.dispatchEvent(new PointerEvent('pointermove', { clientX: a, clientY: b, bubbles: true })); await espera(20); ck('da lista: cresce', vagas().length === 68, vagas().length); window.dispatchEvent(new PointerEvent('pointerup', { clientX: o[0], clientY: o[1] - 328, bubbles: true })); await espera(30); fim(); ck('da lista: fica no anel novo', dentro().some(e => e.dataset.id === idT), idT);
	rq('.b-reset').click(); await espera(30); const t0 = dentro()[0]; manda(t0, 'pointerdown', ...c(t0)); manda(t0, 'pointerup', ...c(t0)); await espera(30); ck('marcado: mostra o anel a mais', vagas().length === 68, vagas().length); vagas()[60].click(); await espera(30); fim(); ck('tocar na vaga nova leva', t0.dataset.slot === '60' && vagas().length === 68, t0.dataset.slot);
	rq('.b-save').click(); await espera(80);
	// usar: abre inteiro, dentro da tela, e clica
	const tecla = Hotkeys.get('hud.radial'), aperta = async () => { tecla.entry.run({ code: 'Backquote' }); dispatchEvent(new KeyboardEvent('keyup', { code: 'Backquote' })); await espera(260); fim(); };
	for (const [w, h] of [[2560, 1369], [1920, 1080], [1280, 720], [1024, 700]]) {
		const dw = Object.getOwnPropertyDescriptor(window, 'innerWidth'), dh = Object.getOwnPropertyDescriptor(window, 'innerHeight'); Object.defineProperty(window, 'innerWidth', { value: w, configurable: true }); Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
		await aperta(); const v = rd(), qs = v.map(n => n.getBoundingClientRect()); ck(`${w}x${h}: inteiro com todos na tela`, v.length > 30 && qs.every(q => q.left >= 0 && q.top >= 0 && q.right <= w && q.bottom <= h), [v.length, Math.max(...qs.map(q => q.bottom))]); const cs = qs.map(q => [q.left + q.width / 2, q.top + q.height / 2, q.width]); ck(`${w}x${h}: sem um em cima do outro`, cs.every((a, i) => cs.every((b, j) => i >= j || Math.hypot(a[0] - b[0], a[1] - b[1]) > a[2] * .98)), cs[0]);
		await aperta(); D.update({ mode: 'radial' }); await espera(40); document.getElementById('AtalhosIcon').shadowRoot.querySelector('button').click(); await espera(260); fim(); const q4 = rd().map(n => n.getBoundingClientRect()), total = prefs().radial.quarter.filter(Boolean).length; ck(`${w}x${h}: ¼ com todos na tela`, q4.length >= Math.min(total, 25) && q4.every(q => q.left >= -1 && q.top >= -1), [q4.length, total]); document.getElementById('AtalhosIcon').shadowRoot.querySelector('button').click(); await espera(260); D.update({ mode: 'full' }); await espera(40);
		Object.defineProperty(window, 'innerWidth', dw); Object.defineProperty(window, 'innerHeight', dh);
	}
	D.update({ mode: 'open' }); await espera(60); return [...falhas, ...T.erros];
};
T.testaRadial = async () => {
	const falhas = [], D = HudButtonDock, ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); }; T.casos = 0; T.abriu.length = 0; T.erros.length = 0;
	const fim = () => document.getAnimations().forEach(a => { try { a.finish(); } catch { /* infinita */ } }), tecla = Hotkeys.get('hud.radial'), aperta = async () => { tecla.entry.run({ code: 'Backquote' }); dispatchEvent(new KeyboardEvent('keyup', { code: 'Backquote' })); await espera(260); fim(); };
	const rd = () => Object.values(UIManager.components).filter(x => x?._host?.isConnected && x._host.hasAttribute('data-hud-round') && x._host.style.display !== 'none').map(x => x._host), cop = () => [...document.querySelectorAll('[data-hud-copia]')], menu = () => document.getElementById('AtalhosIcon'), rt = h => { const q = h.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom].map(Math.round).join(); }, bt = h => h.shadowRoot.querySelector('button.ui-hudbtn'), daLista = () => D.conta().ids.filter(Boolean).filter(id => id !== 'AtalhosIcon').map(id => T.mod.find(c => c.name === id)?._host || document.getElementById(id)).filter(h => h && getComputedStyle(h).visibility === 'visible' && h.style.display !== 'none');
	const vai = (x, y) => dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true }));
	for (const [nome, c] of [['aberta', { aberta: true }], ['recolhida', { aberta: false }], ['sem recolher', { recolhe: false }], ['quadrados', { forma: 'justo' }]]) for (const canto of ['bottom-right', 'top-left']) {
		D.update({ mode: 'open', columns: 9, flow: 'rows', corner: canto, anchorX: 15, anchorY: 17 }); D.configura({ forma: 'encaixe', lado: 'linha', recolhe: true, aberta: true, ...c }); await espera(40); fim(); vai(innerWidth / 2, innerHeight / 2);
		const antes = daLista().map(rt).sort().join(' '), m0 = menu() && rt(menu()), n = daLista().length; await aperta(); const nm = `${nome}, ${canto}: `;
		ck(`${nm}o radial abre`, rd().length > 30, rd().length); ck(`${nm}o canto fica igual`, cop().map(rt).sort().join(' ') === antes && cop().length === n, [cop().length, n]); ck(`${nm}o Menu fica`, c.recolhe === false ? !menu() : rt(menu()) === m0 && menu().style.display !== 'none', m0); ck(`${nm}cópia com desenho e nome`, cop().every(h => bt(h)?.querySelector('svg, img, .ui-hudglyph') && !h.id));
		await aperta(); ck(`${nm}fecha sem deixar cópia`, !cop().length && !rd().length && daLista().map(rt).sort().join(' ') === antes, cop().length);
	}
	D.configura({ forma: 'encaixe', recolhe: true, aberta: true }); D.update({ corner: 'bottom-right' }); await espera(40); fim();
	await aperta(); const alvo = cop()[5], rot = D.conta && T.mod.find(c => c.name === alvo.dataset.hudCopia); T.abriu.length = 0; for (const e of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) manda(bt(alvo), e, ...meio(alvo)); ck('clicar no canto abre a janela uma vez', T.abriu.length === 1, [T.abriu, rot?.name]); await espera(260); ck('e fecha o radial', !cop().length && !rd().length);
	await aperta(); let mapa = 0; const conta = () => mapa++; addEventListener('mousedown', conta); manda(bt(cop()[0]), 'mousedown', ...meio(cop()[0])); removeEventListener('mousedown', conta); ck('o clique no canto não chega ao mapa', !mapa); manda(bt(menu()), 'pointerdown', ...meio(menu())); manda(bt(menu()), 'pointerup', ...meio(menu())); manda(bt(menu()), 'click', ...meio(menu())); await espera(260); fim(); ck('o Menu fecha o radial e a lista não recolhe', !rd().length && D.config().aberta);
	await aperta(); T.teleporte(); await espera(300); ck('teleporte com o radial aberto não deixa cópia', !cop().length && !rd().length, cop().length); fim();
	// losango nos radiais
	for (const [modo, abre] of [['open', aperta], ['full', aperta], ['radial', async () => { bt(menu()).click(); await espera(260); fim(); }]]) {
		D.update({ mode: modo, corner: 'bottom-right' }); await espera(40); if (modo !== 'open') { const s = getComputedStyle(menu().shadowRoot.querySelector('.lq')).display; ck(`${modo}: botão Atalhos em losango`, menu().hasAttribute('data-hud-los') && s === 'block' && menu().getBoundingClientRect().width === 66, s); const L = menu().getBoundingClientRect(); ck(`${modo}: no centro do lugar de sempre`, Math.abs(innerWidth - 15 - 35 - (L.left + L.right) / 2) < 1 && Math.abs(innerHeight - 17 - 34 - (L.top + L.bottom) / 2) < 1, L); }
		await abre(); const v = rd(); ck(`${modo}: todos em losango, com nome`, v.length > 20 && v.every(h => getComputedStyle(h.shadowRoot.querySelector('.lq')).display === 'block' && getComputedStyle(h.shadowRoot.querySelector('.ui-hudname')).display === 'block' && getComputedStyle(h.shadowRoot.querySelector('.ui-hudtag')).display === 'none'), v.length);
		const h = v[3], q = h.getBoundingClientRect(), em = (x, y) => h.shadowRoot.elementFromPoint(q.left + x, q.top + y); ck(`${modo}: clica no losango e no nome, não no canto`, em(28, 28)?.closest?.('button') && em(28, 66)?.closest?.('button') && !em(3, 3)?.closest?.('button'), [em(28, 28)?.tagName, em(28, 66)?.tagName, em(3, 3)?.tagName]);
		h.setAttribute('data-hud-hot', ''); ck(`${modo}: aceso cresce`, bt(h).getBoundingClientRect().width > 56 || getComputedStyle(bt(h)).transform !== 'none', getComputedStyle(bt(h)).transform); h.removeAttribute('data-hud-hot');
		if (modo === 'radial') { bt(menu()).click(); await espera(260); } else await aperta();
	}
	D.update({ mode: 'grid' }); await espera(40); bt(menu()).click(); await espera(300); fim(); const g = T.mod[0]._host; ck('grade: os botões continuam em quadro com nome', !g.hasAttribute('data-hud-los') && !g.hasAttribute('data-hud-round') && g.getBoundingClientRect().width === 70, g.getBoundingClientRect().width); bt(menu()).click(); await espera(260);
	await T.edita('full'); ck('edição do inteiro em losango', rqs('.it.lz.inslot').length > 20 && rqs('.it.lz').every(n => n.querySelector('.lq')) && rqs('.slot.lz').every(n => n.querySelector('.lq')), rqs('.it.lz.inslot').length); rq('.b-cancel').click(); await espera(60);
	// o mesmo desenho no botão do canto, em todo modo (#1808)
	const pontos = () => menu().shadowRoot.querySelectorAll('button > svg').length === 1 && menu().shadowRoot.querySelectorAll('button > svg rect').length === 9, q9 = () => menu().shadowRoot.querySelector('.quantos').textContent;
	for (const modo of ['grid', 'radial', 'full', 'open']) { D.update({ mode: modo }); await espera(40); ck(`${modo}: nove pontinhos`, pontos()); }
	D.configura({ aberta: true }); await espera(40); fim(); ck('aberta: pontinhos, sem número', pontos() && !q9() && /Recolher/.test(bt(menu()).title), [q9(), bt(menu()).title]); const r0 = rt(menu()); bt(menu()).click(); await espera(300); fim(); ck('recolhida: pontinhos e quantos faltam', pontos() && /^\+\d+$/.test(q9()) && /Mostrar mais/.test(bt(menu()).title) && rt(menu()) === r0, [q9(), bt(menu()).title]);
	const c9 = menu().shadowRoot.querySelector('.quantos').getBoundingClientRect(), s9 = menu().shadowRoot.querySelector('button > svg').getBoundingClientRect(); ck('o número não cobre o desenho', c9.top >= s9.bottom - 1, [c9.top, s9.bottom]); bt(menu()).click(); await espera(300); fim();
	HudButtonDock.editar('lista'); await espera(80); ck('na edição também', rq('.it.canto')?.querySelectorAll('rect').length === 9); rq('.b-cancel').click(); await espera(60);
	D.update({ mode: 'open' }); await espera(60); return [...falhas, ...T.erros];
};
document.title = 'pronto';
