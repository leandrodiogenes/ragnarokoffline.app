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
import HudButtonDock, { settings } from 'UI/Components/HudButtonDock/HudButtonDock.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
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
const espera = ms => new Promise(ok => setTimeout(ok, ms));

// janelas do jogo de mentira, onde a de verdade não veio junto: só contam que abriram
const NATIVAS = ['Equipment', 'Inventory', 'TrocaPersonagem', 'WorldMap', 'PartyFriends', 'Guild', 'Emoticons', 'ChatRoomCreate', 'Navigation', 'Bank', 'Rodex', 'Achievement', 'CheckAttendance', 'Reputation', 'AdventureGuide'];
for (const n of NATIVAS) { UIManager.components[n] = { name: n, toggle() { T.abriu.push(n); }, ...(/Navigation|Rodex|Reputation|AdventureGuide/.test(n) ? {} : { onShortCut(k) { T.abriu.push(`${n}:${k.cmd}`); } }) }; }
// módulos de mentira, com os nomes de verdade; metade sem z-index na CSS deles, como no jogo (#1766)
const MODULOS = ['Auto Caça', 'Selos', 'Mercado Central', 'Oficina de afixos', 'Caçadas', 'Bounty', 'Auto Sell', 'Auto Store', 'Warehouse Manager · Kafra', 'Observatório', 'Central de Reciclagem', 'Oficina de Cartas', 'Forja', 'Bestiário',
	'Legado de classes', 'Arsenal', 'Compêndio', 'Guia de Quests', 'Álbum de Cartas', 'Bossnia', 'Atlas de mapas', 'Campo de Treino', 'Medidor de DPS', 'Alquimia', 'Cozinha', 'Armário de visuais', 'Banco de itens', 'Ferreiro', 'Tecelão', 'Dungeons', 'Tudo que eu tenho', 'Viagem', 'Halloween Town'];
T.mod = MODULOS.map((label, i) => {
	const n = `Mod${i}Icon`, c = new GUIComponent(n, `:host{${i % 2 ? 'z-index:60;' : ''}width:48px;height:48px}`);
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
Escape.prepare(); settings.prepare(); T.entra();

// ---------------------------------------------------------------- mouse de mentira
const manda = (n, tipo, x, y, mais = {}) => n.dispatchEvent(new (tipo.startsWith('pointer') ? PointerEvent : MouseEvent)(tipo, { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', ...mais }));
const meio = n => { const r = n.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const arrasta = async (n, x1, y1) => { const [x, y] = meio(n); manda(n, 'pointerdown', x, y); for (let i = 1; i <= 5; i++) { manda(n, 'pointermove', x + (x1 - x) * i / 5, y + (y1 - y) * i / 5, { buttons: 1 }); } manda(n, 'pointerup', x1, y1); await espera(320); };
const R = () => UIManager.components.HudRadial.getRoot(), rq = s => R().querySelector(s), rqs = s => [...R().querySelectorAll(s)];
// aba em segundo plano congela as transições, e as posições medidas ficariam no começo delas
const semAnimar = c => { const r = c?.getRoot?.(); if (r && !r.querySelector('[data-t]')) { const st = document.createElement('style'); st.dataset.t = ''; st.textContent = '*{transition:none!important;animation:none!important}'; r.append(st); } };
T.edita = async kind => { settings.append(); settings.refresh(); settings.qual = kind === 'full' ? 'full' : 'radial'; settings.pick(0); settings.getRoot().querySelector(`[data-edita="${kind}"]`).click(); semAnimar(UIManager.components.HudRadial); await espera(500); };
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
	HudButtonDock.update({ mode: 'open', columns: 6 }); await espera(50);
	const n0 = HudButtonDock.area(), marca = (id, q = 'open') => { settings.append(); settings.qual = q; settings.pick(0); const l = [...settings.getRoot().querySelectorAll('.entry')].find(e => e.querySelector('.ui-check')?.textContent.trim().startsWith(id)); const i = l?.querySelector('input'); if (i) { i.checked = !i.checked; i.dispatchEvent(new Event('change', { bubbles: true })); } return !!i; };
	ck('escondido até marcar', host('loot').style.display === 'none', host('loot').style.display);
	ck('linha na configuração', marca('Contador de Loot') && marca('Correio') && marca('Conquistas')); await espera(80);
	const vis = ['loot', 'nat:Rodex:TOGGLE', 'nat:Achievement:TOGGLE'].map(host); ck('na tela', vis.every(h => h?.style.display === '' && h.getBoundingClientRect().width === 70), vis.map(h => h?.style.cssText));
	const lugares = [...T.mod.map(c => c._host), ...vis, document.getElementById('MenuEscIcon')].map(h => { const q = h.getBoundingClientRect(); return `${q.left},${q.top}`; }); ck('um em cada lugar', new Set(lugares).size === lugares.length, lugares.length);
	ck('todos na mesma camada', [...T.mod.map(c => c._host), ...vis].every(h => getComputedStyle(h).zIndex === '49'));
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
	item('Mod4Icon', 'Esconder este botão').action(); await espera(30); ck('esconder', icone.style.display === 'none'); marca('Caçadas'); await espera(30); ck('volta pela lista', icone.style.display === ''); settings.remove?.();
	item('Mod4Icon', 'Tema').submenu.find(x => x.label === 'Marfim').action(); ck('tema em todos os botões', visiveis().every(h => h.dataset.uiSkin === 'ouro' && h.dataset.uiTheme === 'light')); item('Mod4Icon', 'Tema').submenu[0].action();
	// cada tipo de menu com os seus botões e a sua ordem
	const lista = q => { settings.append(); settings.qual = q; settings.pick(0); return [...settings.getRoot().querySelectorAll('.entry[data-id]')].map(e => e.dataset.id); };
	const g0 = lista('grid').join(), o0 = lista('open').join(), q0 = JSON.stringify(prefs().radial);
	ck('a lista abre na aba Botões, com quatro tipos', settings.getRoot().querySelectorAll('.qual button').length === 4 && !settings.getRoot().querySelector('.botoes').hidden);
	marca('Forja', 'open'); marca('Mochila', 'open'); await espera(30);
	ck('mudar a Sempre aberta não mexe na grade', lista('grid').join() === g0 && lista('open').join() !== o0 && lista('open').at(-1) === 'nat:Inventory:TOGGLE' && !lista('open').includes('Mod12Icon'), lista('open').slice(-3));
	marca('Bestiário', 'grid'); marca('Quests', 'grid'); await espera(30); const o1 = lista('open').join();
	ck('mudar a grade não mexe na Sempre aberta', !lista('grid').includes('Mod13Icon') && lista('grid').includes('nat:Quest:TOGGLE') && o1.includes('Mod13Icon') && !o1.includes('nat:Quest:TOGGLE'));
	ck('nem nos radiais', JSON.stringify(prefs().radial) === q0);
	settings.qual = 'grid'; settings.pick(0); settings.getRoot().querySelector('.entry[data-id] [data-move="1"]').click(); ck('a ordem também é de cada uma', lista('grid')[1] === g0.split(',')[0] && lista('open').join() === o1, lista('grid').slice(0, 3));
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
document.title = 'pronto';
